document.addEventListener('DOMContentLoaded', () => {
    // Determine which page we are on
    const path = window.location.pathname;
    
    if (path.includes('/admin/login.html')) {
        setupLoginPage();
    } else {
        // Protect all other admin pages
        checkAuth();
        setupGlobalAdmin();
        
        if (path.includes('/admin/models.html')) {
            setupModelsPage();
        } else if (path.includes('/admin/team.html')) {
            setupTeamPage();
        } else if (path.includes('/admin/logs.html')) {
            setupLogsPage();
        }
    }
});

// --- GLOBAL AUTHENTICATION ---

function checkAuth() {
    const token = localStorage.getItem('admin_token');
    
    if (!token) {
        window.location.href = '/admin/login.html';
        return;
    }

    const role = localStorage.getItem('admin_role');
    const greeting = document.getElementById('user-greeting');
    if (greeting) {
        if (role === 'founder') greeting.innerText = 'Olá, Fundador!';
        else if (role === 'developer') greeting.innerText = 'Olá, Developer!';
        else greeting.innerText = 'Olá, Vendedor!';
    }

    // Show team/logs menu only for founders and developers
    const menuTeam = document.getElementById('menu-team');
    if (menuTeam) {
        menuTeam.style.display = (role === 'founder' || role === 'developer') ? 'block' : 'none';
    }
    const menuLogs = document.getElementById('menu-logs');
    if (menuLogs) {
        menuLogs.style.display = (role === 'founder' || role === 'developer') ? 'block' : 'none';
    }
}

function setupGlobalAdmin() {
    const logoutBtn = document.getElementById('logout-btn');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', (e) => {
            e.preventDefault();
            localStorage.removeItem('admin_token');
            localStorage.removeItem('admin_role');
            window.location.href = '/admin/login.html';
        });
    }
}

// --- LOGIN PAGE LOGIC ---

function setupLoginPage() {
    const loginForm = document.getElementById('login-form');
    if (loginForm) {
        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const username = document.getElementById('username').value;
            const password = document.getElementById('password').value;
            const errorMsg = document.getElementById('login-error');
            const submitBtn = loginForm.querySelector('button[type="submit"]');

            try {
                submitBtn.innerText = 'A entrar...';
                submitBtn.disabled = true;

                const res = await fetch('/api/login', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ username, password })
                });
                
                const data = await res.json();
                
                if (res.ok) {
                    localStorage.setItem('admin_token', data.token);
                    localStorage.setItem('admin_role', data.role);
                    window.location.href = '/admin/index.html';
                } else {
                    errorMsg.innerText = data.error || 'Erro no login.';
                    submitBtn.innerText = 'Entrar';
                    submitBtn.disabled = false;
                }
            } catch (error) {
                errorMsg.innerText = 'Erro de conexão.';
                submitBtn.innerText = 'Entrar';
                submitBtn.disabled = false;
            }
        });
    }
}

// --- MODELS PAGE LOGIC ---

function setupModelsPage() {
    const addModelForm = document.getElementById('add-model-form');
    if (addModelForm) {
        addModelForm.addEventListener('submit', handleAddModel);
    }
    
    const modelImages = document.getElementById('model-images');
    if (modelImages) {
        modelImages.addEventListener('change', handleImagePreviews);
    }

    fetchAdminModels();
}

function handleImagePreviews(e) {
    const files = e.target.files;
    const container = document.getElementById('image-previews');
    const coverIndexInput = document.getElementById('cover-index');
    container.innerHTML = '';
    
    Array.from(files).forEach((file, index) => {
        const reader = new FileReader();
        reader.onload = (ev) => {
            const img = document.createElement('img');
            img.src = ev.target.result;
            img.style.width = '100px';
            img.style.height = '100px';
            img.style.objectFit = 'cover';
            img.style.cursor = 'pointer';
            img.style.border = index === 0 ? '3px solid var(--primary)' : '3px solid transparent';
            img.style.borderRadius = '8px';
            
            img.addEventListener('click', () => {
                coverIndexInput.value = index;
                Array.from(container.children).forEach(child => child.style.borderColor = 'transparent');
                img.style.borderColor = 'var(--primary)';
            });
            
            container.appendChild(img);
        };
        reader.readAsDataURL(file);
    });
    coverIndexInput.value = 0;
}

async function fetchAdminModels() {
    const container = document.getElementById('admin-models-list');
    if (!container) return;
    
    container.innerHTML = 'Carregando...';

    try {
        const res = await fetch('/api/models');
        const models = await res.json();

        container.innerHTML = '';
        if (models.length === 0) {
            container.innerHTML = '<p>Nenhum modelo cadastrado.</p>';
            return;
        }

        models.forEach(model => {
            const div = document.createElement('div');
            div.className = 'data-item';
            div.innerHTML = `
                <div class="data-item-info">
                    <strong>${model.name}</strong>
                    <span>ID ${model.id} • ${model.price_robux} R$</span>
                </div>
                <button class="btn btn-danger btn-delete" data-id="${model.id}" style="padding: 8px 16px;">Eliminar</button>
            `;
            container.appendChild(div);
        });

        document.querySelectorAll('.btn-delete').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const id = e.target.getAttribute('data-id');
                if (confirm('Tens a certeza que queres eliminar este modelo?')) {
                    await deleteModel(id);
                }
            });
        });
    } catch (e) {
        container.innerHTML = '<p style="color:red;">Erro ao carregar modelos.</p>';
    }
}

async function handleAddModel(e) {
    e.preventDefault();
    
    const name = document.getElementById('model-name').value;
    const desc = document.getElementById('model-desc').value;
    const price = document.getElementById('model-price').value;
    const gamepassId = document.getElementById('model-gamepass').value;
    const coverIndex = document.getElementById('cover-index').value;
    
    const imageFiles = document.getElementById('model-images').files;
    const rbxmFile = document.getElementById('model-rbxm').files[0];
    const statusMsg = document.getElementById('add-status');
    const submitBtn = document.querySelector('#add-model-form button[type="submit"]');

    const formData = new FormData();
    formData.append('name', name);
    formData.append('description', desc);
    formData.append('price_robux', price);
    formData.append('gamepass_id', gamepassId);
    formData.append('cover_index', coverIndex);
    
    if (rbxmFile) formData.append('rbxm_file', rbxmFile);
    Array.from(imageFiles).forEach(file => formData.append('images', file));

    const token = localStorage.getItem('admin_token');

    try {
        statusMsg.innerText = 'Adicionando...';
        statusMsg.style.color = '#fff';
        submitBtn.disabled = true;

        const res = await fetch('/api/admin/models', {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}` },
            body: formData
        });

        const data = await res.json();

        if (res.ok) {
            statusMsg.innerText = data.message;
            statusMsg.style.color = 'var(--primary)';
            document.getElementById('add-model-form').reset();
            document.getElementById('image-previews').innerHTML = '';
            fetchAdminModels();
        } else {
            statusMsg.innerText = data.error || 'Erro ao adicionar modelo.';
            statusMsg.style.color = '#ff4444';
        }
    } catch (error) {
        statusMsg.innerText = 'Erro de conexão.';
        statusMsg.style.color = '#ff4444';
    } finally {
        submitBtn.disabled = false;
    }
}

async function deleteModel(id) {
    const token = localStorage.getItem('admin_token');
    try {
        const res = await fetch(`/api/admin/models/${id}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${token}` }
        });
        
        if (res.ok) {
            fetchAdminModels();
        } else {
            alert('Erro ao eliminar modelo.');
        }
    } catch (error) {
        alert('Erro de conexão.');
    }
}

// --- TEAM MANAGEMENT PAGE LOGIC (FOUNDERS ONLY) ---

function setupTeamPage() {
    const role = localStorage.getItem('admin_role');
    const founderContent = document.getElementById('founder-only-content');
    const noAccessContent = document.getElementById('no-access-content');

    if (role === 'founder' || role === 'developer') {
        founderContent.style.display = 'block';
        noAccessContent.style.display = 'none';
        
        document.getElementById('add-user-form').addEventListener('submit', handleAddUser);
        fetchAdminUsers();
    } else {
        founderContent.style.display = 'none';
        noAccessContent.style.display = 'block';
    }
}

async function fetchAdminUsers() {
    const container = document.getElementById('admin-users-list');
    if (!container) return;
    
    container.innerHTML = 'Carregando...';
    const token = localStorage.getItem('admin_token');

    try {
        const res = await fetch('/api/admin/users', {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const users = await res.json();

        container.innerHTML = '';
        if (users.length === 0) {
            container.innerHTML = '<p>Nenhum utilizador encontrado.</p>';
            return;
        }

        users.forEach(user => {
            let roleName = 'Vendedor';
            let roleColor = 'var(--text-muted)';
            if (user.role === 'founder') { roleName = 'Fundador'; roleColor = '#facc15'; } // yellow
            else if (user.role === 'developer') { roleName = 'Developer'; roleColor = 'var(--primary)'; } // red

            const div = document.createElement('div');
            div.className = 'data-item';
            div.innerHTML = `
                <div class="data-item-info">
                    <strong>${user.username}</strong>
                    <span style="color: ${roleColor}; font-weight: 600;">[${roleName}]</span> <span>• ID ${user.id}</span>
                </div>
                <button class="btn btn-danger user-delete-btn" data-id="${user.id}" style="padding: 8px 16px;">Remover</button>
            `;
            container.appendChild(div);
        });

        document.querySelectorAll('.user-delete-btn').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const id = e.target.getAttribute('data-id');
                if (confirm('Tens a certeza que queres revogar o acesso deste utilizador?')) {
                    await deleteUser(id);
                }
            });
        });
    } catch (e) {
        container.innerHTML = '<p style="color:red;">Erro ao carregar equipa.</p>';
    }
}

async function handleAddUser(e) {
    e.preventDefault();
    
    const username = document.getElementById('new-user-name').value;
    const password = document.getElementById('new-user-pass').value;
    const role = document.getElementById('new-user-role').value;
    const statusMsg = document.getElementById('user-status');
    const submitBtn = document.querySelector('#add-user-form button[type="submit"]');
    const token = localStorage.getItem('admin_token');

    try {
        statusMsg.innerText = 'Criando conta...';
        statusMsg.style.color = '#fff';
        submitBtn.disabled = true;

        const res = await fetch('/api/admin/users', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ username, password, role })
        });

        const data = await res.json();

        if (res.ok) {
            statusMsg.innerText = data.message;
            statusMsg.style.color = 'var(--primary)';
            document.getElementById('add-user-form').reset();
            fetchAdminUsers();
        } else {
            statusMsg.innerText = data.error || 'Erro ao adicionar membro.';
            statusMsg.style.color = '#ff4444';
        }
    } catch (error) {
        statusMsg.innerText = 'Erro de conexão.';
        statusMsg.style.color = '#ff4444';
    } finally {
        submitBtn.disabled = false;
    }
}

async function deleteUser(id) {
    const token = localStorage.getItem('admin_token');
    try {
        const res = await fetch(`/api/admin/users/${id}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${token}` }
        });
        
        const data = await res.json();
        if (res.ok) {
            fetchAdminUsers();
        } else {
            alert(data.error || 'Erro ao eliminar membro.');
        }
    } catch (error) {
        alert('Erro de conexão.');
    }
}

// --- LOGS PAGE LOGIC (FOUNDERS / DEVELOPERS ONLY) ---

function setupLogsPage() {
    const role = localStorage.getItem('admin_role');
    const content = document.getElementById('restricted-content');
    const noAccess = document.getElementById('no-access-content');

    if (role === 'founder' || role === 'developer') {
        content.style.display = 'block';
        noAccess.style.display = 'none';
        fetchLogs();
    } else {
        content.style.display = 'none';
        noAccess.style.display = 'block';
    }
}

async function fetchLogs() {
    const tbody = document.getElementById('logs-tbody');
    if (!tbody) return;
    
    tbody.innerHTML = '<tr><td colspan="5">Carregando logs...</td></tr>';
    const token = localStorage.getItem('admin_token');

    try {
        const res = await fetch('/api/admin/logs', {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const logs = await res.json();

        tbody.innerHTML = '';
        if (logs.length === 0) {
            tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: var(--text-muted);">Nenhuma compra registada.</td></tr>';
            return;
        }

        logs.forEach(log => {
            const date = new Date(log.purchase_date).toLocaleString('pt-PT');
            let userDisplay = '<span style="color: var(--text-muted);">Não vinculado</span>';
            
            if (log.discord_username || log.email) {
                userDisplay = `
                    ${log.discord_username ? `<strong>Discord:</strong> ${log.discord_username}<br>` : ''}
                    ${log.email ? `<strong>Email:</strong> ${log.email}` : ''}
                `;
            }

            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>#${log.purchase_id}</td>
                <td>${date}</td>
                <td><span class="badge">${log.model_name}</span> (${log.price_robux} R$)</td>
                <td>${log.roblox_user_id || '-'}</td>
                <td>${userDisplay}</td>
            `;
            tbody.appendChild(tr);
        });
    } catch (e) {
        tbody.innerHTML = '<tr><td colspan="5" style="color:red;">Erro ao carregar os logs.</td></tr>';
    }
}
