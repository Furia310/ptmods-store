document.addEventListener('DOMContentLoaded', () => {
    checkAuthStatus();
    fetchModels();
    setupModal();
    fetchConfig();
});

function checkAuthStatus() {
    const robloxToken = localStorage.getItem('roblox_token');
    const robloxUsername = localStorage.getItem('roblox_username');
    
    const authContainer = document.getElementById('roblox-auth-container');
    
    if (robloxToken && robloxUsername) {
        if (authContainer) {
            authContainer.innerHTML = `
                <a href="/inventario.html" class="btn btn-secondary" style="padding: 5px 15px; margin-right: 15px; font-size: 0.85rem;">🎒 Meu Inventário</a>
                <a href="/perfil.html" class="btn btn-primary" style="padding: 5px 15px; margin-right: 15px; font-size: 0.85rem; background: var(--secondary);">⚙️ Perfil</a>
                <span style="color: var(--accent-color); font-weight: bold; margin-right: 15px;">Olá, ${robloxUsername}!</span>
                <button class="btn btn-primary" style="padding: 5px 10px; font-size: 0.8rem; background: var(--border);" onclick="logoutCustomer()">Sair</button>
            `;
        }
    } else {
        if (authContainer) {
            authContainer.innerHTML = `<a href="/login.html" class="btn btn-primary" style="padding: 8px 15px; font-size: 0.9rem;">Entrar com Roblox</a>`;
        }
    }
}

function logoutCustomer() {
    localStorage.removeItem('roblox_token');
    localStorage.removeItem('roblox_username');
    localStorage.removeItem('customer_token');
    localStorage.removeItem('customer_email');
    window.location.href = '/';
}

async function loginRoblox() {
    try {
        const res = await fetch('/api/auth/roblox/url');
        const data = await res.json();
        if (data.url) {
            window.location.href = data.url;
        }
    } catch (e) {
        alert('Erro ao ligar ao Roblox.');
    }
}

// kept for compatibility if needed elsewhere
function logoutRoblox() {
    logoutCustomer();
}

async function fetchConfig() {
    try {
        const res = await fetch('/api/config');
        const config = await res.json();
        const navLink = document.getElementById('ticket-link-nav');
        if (navLink) {
            navLink.href = config.discordTicketLink;
        }
    } catch (e) {
        console.error(e);
    }
}

async function fetchModels() {
    const container = document.getElementById('models-container');
    try {
        const response = await fetch('/api/models');
        const models = await response.json();
        
        container.innerHTML = ''; 

        if (models.length === 0) {
            container.innerHTML = '<p>Nenhum modelo disponível no momento.</p>';
            return;
        }

        models.forEach(model => {
            const priceText = model.price_robux > 0 ? `${model.price_robux} R$` : 'Grátis';
            const imgUrl = model.image_url ? model.image_url : 'https://via.placeholder.com/300x200?text=Sem+Imagem';
            
            const card = document.createElement('div');
            card.className = 'model-card';
            card.innerHTML = `
                <a href="/product.html?id=${model.id}">
                    <img src="${imgUrl}" alt="${model.name}" class="model-img">
                </a>
                <div class="model-info">
                    <h3>${model.name}</h3>
                    <p>${model.description}</p>
                    <div class="model-price"><span class="robux-icon"></span> ${priceText}</div>
                    <div class="model-actions">
                        <a href="/product.html?id=${model.id}" class="btn btn-primary" style="width: 100%; text-align: center;">Ver Detalhes</a>
                    </div>
                </div>
            `;
            container.appendChild(card);
        });

    } catch (error) {
        console.error('Erro ao buscar modelos:', error);
        container.innerHTML = '<p>Erro ao carregar os modelos. Tenta novamente mais tarde.</p>';
    }
}

async function downloadModel(modelId, btnElement) {
    const token = localStorage.getItem('roblox_token');
    if (!token) {
        alert('Precisas de fazer Login com o Roblox primeiro (Botão no topo)!');
        return;
    }

    const originalText = btnElement.innerText;
    btnElement.innerText = 'A verificar...';
    btnElement.disabled = true;

    try {
        const res = await fetch(`/api/models/${modelId}/download`, {
            headers: {
                'Authorization': `Bearer ${token}`
            }
        });

        if (res.ok) {
            // Initiate file download
            const blob = await res.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.style.display = 'none';
            a.href = url;
            
            // Get filename from Content-Disposition if available, or fallback
            const contentDisposition = res.headers.get('Content-Disposition');
            let filename = 'modelo.rbxm';
            if (contentDisposition && contentDisposition.indexOf('attachment') !== -1) {
                const filenameRegex = /filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/;
                const matches = filenameRegex.exec(contentDisposition);
                if (matches != null && matches[1]) { 
                    filename = matches[1].replace(/['"]/g, '');
                }
            }
            
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            window.URL.revokeObjectURL(url);
            alert('Download iniciado! Muito obrigado pela tua compra.');
        } else {
            const data = await res.json();
            alert(data.error || 'Erro ao efetuar o download.');
        }
    } catch (e) {
        console.error(e);
        alert('Erro de conexão ao servidor.');
    } finally {
        btnElement.innerText = originalText;
        btnElement.disabled = false;
    }
}

// Modal Logic
const modal = document.getElementById('ticket-modal');
const closeModalBtn = document.querySelector('.close-modal');
const ticketForm = document.getElementById('ticket-form');
const ticketStatus = document.getElementById('ticket-status');
const modalModelName = document.getElementById('modal-model-name');

function setupModal() {
    closeModalBtn.addEventListener('click', closeModal);
    window.addEventListener('click', (e) => {
        if (e.target === modal) {
            closeModal();
        }
    });

    ticketForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const modelName = modalModelName.value;
        const submitBtn = document.getElementById('modal-submit-btn');
        submitBtn.disabled = true;
        submitBtn.innerText = 'A enviar...';

        try {
            const token = localStorage.getItem('roblox_token');
            if (!token) {
                ticketStatus.innerText = 'Tens de fazer Login com Roblox primeiro!';
                ticketStatus.style.color = '#ff4444';
                return;
            }

            const res = await fetch('/api/ticket', {
                method: 'POST',
                headers: { 
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}` 
                },
                body: JSON.stringify({ modelName: modelName })
            });
            const data = await res.json();
            
            ticketStatus.innerText = data.message || data.error;
            ticketStatus.style.color = res.ok ? 'var(--primary-color)' : '#ff4444';
            
            if (res.ok) {
                setTimeout(() => {
                    closeModal();
                }, 3000);
            }
        } catch (error) {
            ticketStatus.innerText = 'Erro de conexão.';
            ticketStatus.style.color = '#ff4444';
        } finally {
            submitBtn.disabled = false;
            submitBtn.innerText = 'Abrir Ticket';
        }
    });
}

function openModal(modelName) {
    modalModelName.value = modelName;
    ticketStatus.innerText = '';
    modal.style.display = 'flex';
}

function closeModal() {
    modal.style.display = 'none';
}
