require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const multer = require('multer');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const axios = require('axios');
const fs = require('fs');

const db = require('./database');
const { startBot, notifyNewModel, createTicketNotification, notifyPurchase } = require('./bot');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'fallback_secret';

// Ensure directories exist
const publicUploads = path.join(__dirname, 'public', 'uploads');
const secureUploads = path.join(__dirname, 'secure_uploads');
if (!fs.existsSync(publicUploads)) fs.mkdirSync(publicUploads, { recursive: true });
if (!fs.existsSync(secureUploads)) fs.mkdirSync(secureUploads, { recursive: true });

// Configurações do Express
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// Configuração do Multer (Upload de Imagens e .rbxm)
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        if (file.fieldname === 'rbxm_file') {
            cb(null, secureUploads);
        } else {
            cb(null, publicUploads);
        }
    },
    filename: function (req, file, cb) {
        cb(null, Date.now() + '-' + Math.round(Math.random() * 1E9) + path.extname(file.originalname));
    }
});
const upload = multer({ storage: storage });

// Middleware de Autenticação genérico
const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) return res.sendStatus(401);

    jwt.verify(token, JWT_SECRET, (err, user) => {
        if (err) return res.sendStatus(403);
        req.user = user;
        next();
    });
};

// Middleware para Vendedor, Founder e Developer
const authenticateSeller = (req, res, next) => {
    authenticateToken(req, res, () => {
        const r = req.user?.role;
        if (!req.user || !r || (r !== 'seller' && r !== 'founder' && r !== 'developer')) {
            return res.status(403).json({ error: 'Acesso restrito a membros da equipa.' });
        }
        next();
    });
};

// Middleware para Fundador e Developer (Acesso Total)
const authenticateFounder = (req, res, next) => {
    authenticateToken(req, res, () => {
        const r = req.user?.role;
        if (!req.user || (r !== 'founder' && r !== 'developer')) {
            return res.status(403).json({ error: 'Acesso restrito a fundadores ou developers.' });
        }
        next();
    });
};

// --- ROTAS DA API ---

// 1. Login Admin/Seller
app.post('/api/login', (req, res) => {
    const { username, password } = req.body;
    db.get("SELECT * FROM users WHERE username = ?", [username], async (err, user) => {
        if (err) return res.status(500).json({ error: 'Erro no servidor' });
        if (!user) return res.status(401).json({ error: 'Credenciais inválidas' });

        const match = await bcrypt.compare(password, user.password);
        if (match) {
            const token = jwt.sign({ id: user.id, username: user.username, role: user.role || 'seller' }, JWT_SECRET, { expiresIn: '12h' });
            res.json({ token, role: user.role || 'seller' });
        } else {
            res.status(401).json({ error: 'Credenciais inválidas' });
        }
    });
});

// 2. Listar todos os modelos (Público)
app.get('/api/models', (req, res) => {
    db.all("SELECT * FROM models ORDER BY created_at DESC", [], (err, rows) => {
        if (err) return res.status(500).json({ error: 'Erro ao buscar modelos' });
        res.json(rows);
    });
});

app.get('/api/models/:id', (req, res) => {
    const id = req.params.id;
    db.get("SELECT * FROM models WHERE id = ?", [id], (err, model) => {
        if (err) return res.status(500).json({ error: 'Erro ao buscar modelo' });
        if (!model) return res.status(404).json({ error: 'Modelo não encontrado' });
        
        db.all("SELECT image_url, is_cover FROM model_images WHERE model_id = ?", [id], (err, images) => {
            if (err) return res.status(500).json({ error: 'Erro ao buscar imagens do modelo' });
            model.images = images;
            res.json(model);
        });
    });
});

// 3. Adicionar novo modelo (Sellers/Founders)
app.post('/api/admin/models', authenticateSeller, upload.fields([{ name: 'images', maxCount: 10 }, { name: 'rbxm_file', maxCount: 1 }]), (req, res) => {
    const { name, description, price_robux, gamepass_id, cover_index } = req.body;
    
    const rbxm_file = req.files['rbxm_file'] ? req.files['rbxm_file'][0] : null;
    const images = req.files['images'] || [];

    if (!name || !price_robux || !gamepass_id || !rbxm_file || images.length === 0) {
        return res.status(400).json({ error: 'Campos obrigatórios: nome, preço, gamepass_id, ficheiro .rbxm e pelo menos uma imagem.' });
    }

    const rbxm_file_url = rbxm_file.filename; 

    const coverIdx = parseInt(cover_index) || 0;
    const coverImageUrl = `/uploads/${images[coverIdx].filename}`;

    db.run(
        "INSERT INTO models (name, description, price_robux, image_url, gamepass_id, rbxm_file_url) VALUES (?, ?, ?, ?, ?, ?)",
        [name, description, price_robux, coverImageUrl, gamepass_id, rbxm_file_url],
        function(err) {
            if (err) return res.status(500).json({ error: 'Erro ao adicionar modelo' });
            
            const modelId = this.lastID;

            const stmt = db.prepare("INSERT INTO model_images (model_id, image_url, is_cover) VALUES (?, ?, ?)");
            images.forEach((img, idx) => {
                stmt.run(modelId, `/uploads/${img.filename}`, idx === coverIdx ? 1 : 0);
            });
            stmt.finalize();
            
            notifyNewModel(name, description, price_robux, coverImageUrl, `https://www.roblox.com/game-pass/${gamepass_id}`);

            res.status(201).json({ id: modelId, message: 'Modelo adicionado com sucesso!' });
        }
    );
});

// 4. Remover modelo (Sellers/Founders)
app.delete('/api/admin/models/:id', authenticateSeller, (req, res) => {
    const id = req.params.id;
    db.run("DELETE FROM models WHERE id = ?", [id], function(err) {
        if (err) return res.status(500).json({ error: 'Erro ao deletar modelo' });
        if (this.changes === 0) return res.status(404).json({ error: 'Modelo não encontrado' });
        res.json({ message: 'Modelo deletado com sucesso!' });
    });
});

// --- ROTAS GESTÃO DA EQUIPA (FOUNDER ONLY) ---

app.get('/api/admin/users', authenticateFounder, (req, res) => {
    db.all("SELECT id, username, role FROM users", [], (err, rows) => {
        if (err) return res.status(500).json({ error: 'Erro ao buscar utilizadores' });
        res.json(rows);
    });
});

app.post('/api/admin/users', authenticateFounder, async (req, res) => {
    const { username, password, role } = req.body;
    if (!username || !password || !role) return res.status(400).json({ error: 'Faltam dados.' });
    if (role !== 'seller' && role !== 'founder' && role !== 'developer') return res.status(400).json({ error: 'Role inválida.' });

    try {
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);
        
        db.run("INSERT INTO users (username, password, role) VALUES (?, ?, ?)", [username, hashedPassword, role], function(err) {
            if (err) {
                if (err.message.includes('UNIQUE')) return res.status(400).json({ error: 'Username já existe.' });
                return res.status(500).json({ error: 'Erro ao criar utilizador.' });
            }
            res.status(201).json({ message: 'Utilizador criado com sucesso!' });
        });
    } catch (e) {
        res.status(500).json({ error: 'Erro interno.' });
    }
});

app.delete('/api/admin/users/:id', authenticateFounder, (req, res) => {
    const id = req.params.id;
    if (id == req.user.id) return res.status(400).json({ error: 'Não podes eliminar a tua própria conta.' });
    
    db.run("DELETE FROM users WHERE id = ?", [id], function(err) {
        if (err) return res.status(500).json({ error: 'Erro ao eliminar utilizador' });
        if (this.changes === 0) return res.status(404).json({ error: 'Utilizador não encontrado' });
        res.json({ message: 'Utilizador eliminado com sucesso!' });
    });
});

// --- ROTA DE LOGS DE COMPRAS (FOUNDER/DEVELOPER) ---

app.get('/api/admin/logs', authenticateFounder, (req, res) => {
    const query = `
        SELECT 
            p.id as purchase_id, 
            p.purchase_date,
            p.roblox_user_id,
            m.name as model_name,
            m.price_robux,
            rp.discord_username,
            rp.email
        FROM purchases p
        JOIN models m ON p.model_id = m.id
        LEFT JOIN roblox_profiles rp ON p.roblox_user_id = rp.roblox_id
        ORDER BY p.purchase_date DESC
    `;

    db.all(query, [], (err, rows) => {
        if (err) return res.status(500).json({ error: 'Erro ao buscar logs de compras.' });
        res.json(rows);
    });
});

// --- ROTAS DO PERFIL ---

app.get('/api/profile', authenticateToken, (req, res) => {
    const robloxId = req.user.roblox_id;
    if (!robloxId) return res.status(403).json({ error: 'Sessão inválida.' });

    db.get("SELECT email, discord_username FROM roblox_profiles WHERE roblox_id = ?", [robloxId], (err, row) => {
        if (err) return res.status(500).json({ error: 'Erro ao buscar perfil.' });
        res.json(row || { email: '', discord_username: '' });
    });
});

app.post('/api/profile', authenticateToken, (req, res) => {
    const robloxId = req.user.roblox_id;
    const { email, discord_username } = req.body;

    if (!robloxId) return res.status(403).json({ error: 'Sessão inválida.' });

    db.run(
        "INSERT INTO roblox_profiles (roblox_id, email, discord_username) VALUES (?, ?, ?) ON CONFLICT(roblox_id) DO UPDATE SET email = excluded.email, discord_username = excluded.discord_username",
        [robloxId, email, discord_username],
        function(err) {
            if (err) return res.status(500).json({ error: 'Erro ao atualizar perfil.' });
            res.json({ message: 'Perfil atualizado com sucesso!' });
        }
    );
});

// --- ROTA DE TICKET ---

app.post('/api/ticket', authenticateToken, (req, res) => {
    const { modelName } = req.body;
    const robloxId = req.user.roblox_id;
    
    if (!modelName || !robloxId) {
        return res.status(400).json({ error: 'Faltam dados do utilizador ou modelo.' });
    }

    // Buscar o Discord associado
    db.get("SELECT email, discord_username FROM roblox_profiles WHERE roblox_id = ?", [robloxId], (err, row) => {
        const discordUser = row && row.discord_username ? row.discord_username : 'Não Configurado';
        const emailUser = row && row.email ? row.email : 'Não Configurado';
        
        const loginAccountInfo = `Roblox: ${req.user.username}\nEmail: ${emailUser}\nDiscord: ${discordUser}`;
        
        createTicketNotification(discordUser, modelName, loginAccountInfo);
        res.json({ message: 'Ticket aberto com sucesso! Um administrador irá contactar-te no Discord configurado no Perfil.' });
    });
});

// --- ROTAS ROBLOX OAUTH2 ---

app.get('/api/auth/roblox/url', (req, res) => {
    const clientId = process.env.ROBLOX_CLIENT_ID;
    const baseUrl = process.env.BASE_URL || `http://localhost:${PORT}`;
    const redirectUri = encodeURIComponent(`${baseUrl}/auth-callback.html`);
    const scope = 'openid profile';
    const url = `https://apis.roblox.com/oauth/v1/authorize?client_id=${clientId}&redirect_uri=${redirectUri}&scope=${scope}&response_type=code&step=accountConfirm`;
    res.json({ url });
});

app.post('/api/auth/roblox/callback', async (req, res) => {
    const { code } = req.body;
    try {
        const params = new URLSearchParams();
        params.append('client_id', process.env.ROBLOX_CLIENT_ID);
        params.append('client_secret', process.env.ROBLOX_CLIENT_SECRET);
        params.append('grant_type', 'authorization_code');
        params.append('code', code);
        
        const tokenResponse = await axios.post('https://apis.roblox.com/oauth/v1/token', params.toString(), {
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
        });
        
        const { access_token } = tokenResponse.data;
        
        const userInfo = await axios.get('https://apis.roblox.com/oauth/v1/userinfo', {
            headers: { Authorization: `Bearer ${access_token}` }
        });

        const robloxUser = {
            id: userInfo.data.sub,
            username: userInfo.data.preferred_username,
            profile: userInfo.data.profile
        };

        const token = jwt.sign({ roblox_id: robloxUser.id, username: robloxUser.username }, JWT_SECRET, { expiresIn: '7d' });

        res.json({ token, user: robloxUser });
    } catch (e) {
        console.error('OAuth Error:', e.response ? e.response.data : e.message);
        res.status(500).json({ error: 'Erro ao autenticar com Roblox' });
    }
});

// --- ROTA DE DOWNLOAD DO .RBXM ---

app.get('/api/models/:id/download', authenticateToken, async (req, res) => {
    const modelId = req.params.id;
    const robloxUserId = req.user.roblox_id;

    if (!robloxUserId) return res.status(403).json({ error: 'Apenas para contas Roblox autenticadas.' });

    db.get("SELECT * FROM models WHERE id = ?", [modelId], async (err, model) => {
        if (err || !model) return res.status(404).json({ error: 'Modelo não encontrado.' });
        if (!model.gamepass_id) return res.status(400).json({ error: 'Este modelo não tem gamepass configurada.' });

        try {
            const invRes = await axios.get(`https://inventory.roblox.com/v1/users/${robloxUserId}/items/GamePass/${model.gamepass_id}/is-owned`);
            
            if (invRes.data === true) {
                // Registar compra
                db.run("INSERT INTO purchases (roblox_user_id, model_id) VALUES (?, ?)", [robloxUserId, modelId]);
                
                if (notifyPurchase) notifyPurchase(req.user.username, model.name);

                const filePath = path.join(__dirname, 'secure_uploads', model.rbxm_file_url);
                res.download(filePath, `${model.name.replace(/[^a-zA-Z0-9]/g, '_')}.rbxm`);
            } else {
                res.status(403).json({ error: 'Não possuis a Gamepass necessária. Compra primeiro no Roblox!' });
            }
        } catch (error) {
            console.error(error);
            res.status(500).json({ error: 'Erro ao verificar inventário no Roblox.' });
        }
    });
});

// --- ROTA DE INVENTÁRIO (MEUS PRODUTOS) ---

app.get('/api/user/purchases', authenticateToken, (req, res) => {
    const robloxId = req.user.roblox_id;
    const customerEmail = req.user.customer_email;

    if (!robloxId && !customerEmail) {
        return res.status(403).json({ error: 'Sessão inválida.' });
    }

    let query = `
        SELECT m.id, m.name, m.description, m.price_robux, m.image_url, m.gamepass_id, m.rbxm_file_url 
        FROM purchases p 
        JOIN models m ON p.model_id = m.id 
        WHERE 
    `;
    let params = [];

    if (robloxId) {
        query += `p.roblox_user_id = ?`;
        params.push(robloxId);
    }

    // A pessoa pode ter ambos os logins em momentos diferentes, por agora assumimos que cada login vê as suas compras.
    // Se eles quiserem unificar, teríamos de ter uma tabela User unificada.

    db.all(query, params, (err, rows) => {
        if (err) return res.status(500).json({ error: 'Erro ao buscar inventário.' });
        
        // Remove duplicates if any (due to multiple purchases of same item)
        const uniqueModels = [];
        const seen = new Set();
        for (const row of rows) {
            if (!seen.has(row.id)) {
                seen.add(row.id);
                uniqueModels.push(row);
            }
        }
        
        res.json(uniqueModels);
    });
});

// --- ROTA DE DOWNLOAD DO .RBXM DIRETO DO INVENTARIO ---

app.get('/api/user/download/:id', authenticateToken, (req, res) => {
    const modelId = req.params.id;
    const robloxId = req.user.roblox_id;
    const customerEmail = req.user.customer_email;

    let query = `SELECT m.name, m.rbxm_file_url FROM purchases p JOIN models m ON p.model_id = m.id WHERE p.model_id = ? AND `;
    let params = [modelId];

    if (robloxId) {
        query += `p.roblox_user_id = ?`;
        params.push(robloxId);
    }

    db.get(query, params, (err, row) => {
        if (err || !row) return res.status(403).json({ error: 'Não possuis este modelo no teu inventário.' });
        
        const filePath = path.join(__dirname, 'secure_uploads', row.rbxm_file_url);
        res.download(filePath, `${row.name.replace(/[^a-zA-Z0-9]/g, '_')}.rbxm`);
    });
});

// Config endpoints
app.get('/api/config', (req, res) => {
    res.json({ discordTicketLink: process.env.DISCORD_TICKET_LINK || '#' });
});

// Iniciar Servidor
app.listen(PORT, () => {
    console.log(`Servidor rodando em http://localhost:${PORT}`);
    startBot();
});
