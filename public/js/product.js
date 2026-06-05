document.addEventListener('DOMContentLoaded', () => {
    const urlParams = new URLSearchParams(window.location.search);
    const modelId = urlParams.get('id');

    if (!modelId) {
        document.getElementById('product-content').innerHTML = '<h2>Modelo não encontrado.</h2>';
        return;
    }

    fetchProduct(modelId);
});

async function fetchProduct(id) {
    const container = document.getElementById('product-content');
    try {
        const response = await fetch(`/api/models/${id}`);
        
        if (!response.ok) {
            container.innerHTML = '<h2>Modelo não encontrado ou erro de servidor.</h2>';
            return;
        }

        const model = await response.json();
        renderProduct(model, container);
    } catch (error) {
        console.error('Erro ao buscar modelo:', error);
        container.innerHTML = '<h2>Erro de conexão. Tenta novamente.</h2>';
    }
}

function renderProduct(model, container) {
    const priceText = model.price_robux > 0 ? `${model.price_robux} R$` : 'Grátis';
    
    // Sort images so cover is first
    const sortedImages = model.images && model.images.length > 0 
        ? model.images.sort((a, b) => b.is_cover - a.is_cover) 
        : [{ image_url: model.image_url || 'https://via.placeholder.com/600x400?text=Sem+Imagem' }];

    const coverUrl = sortedImages[0].image_url;

    let thumbnailsHtml = '';
    sortedImages.forEach((img, idx) => {
        thumbnailsHtml += `<img src="${img.image_url}" class="thumbnail ${idx === 0 ? 'active' : ''}" onclick="changeMainImage(this, '${img.image_url}')">`;
    });

    container.innerHTML = `
        <div class="product-gallery">
            <img src="${coverUrl}" alt="${model.name}" class="main-image" id="main-product-image">
            <div class="thumbnails">
                ${thumbnailsHtml}
            </div>
        </div>
        <div class="product-details">
            <h1>${model.name}</h1>
            <div class="product-price">
                <span class="robux-icon"></span> ${priceText}
            </div>
            <div class="product-desc">
                ${model.description.replace(/\n/g, '<br>')}
            </div>
            
            <div class="purchase-actions">
                <div class="row">
                    <a href="https://www.roblox.com/game-pass/${model.gamepass_id}" target="_blank" class="btn btn-primary">1. Comprar Gamepass</a>
                    <button class="btn btn-secondary btn-money" onclick="openProductModal('${model.name.replace(/'/g, "\\'")}')">Outros Métodos (€)</button>
                </div>
                <button class="btn btn-download" style="width: 100%; padding: 15px; font-size: 1.1rem; margin-top: 10px;" onclick="downloadProductModel(${model.id}, this)">
                    2. Verificar Compra & Download
                </button>
            </div>
        </div>
    `;
}

function changeMainImage(thumbElement, src) {
    document.getElementById('main-product-image').src = src;
    
    // Remove active class from all
    const thumbnails = document.querySelectorAll('.thumbnail');
    thumbnails.forEach(t => t.classList.remove('active'));
    
    // Add active to clicked
    thumbElement.classList.add('active');
}

// Reuse download logic from main.js but scoped here for the product page
async function downloadProductModel(modelId, btnElement) {
    const token = localStorage.getItem('roblox_token');
    if (!token) {
        alert('Precisas de fazer Login com o Roblox primeiro (Botão no topo)!');
        return;
    }

    const originalText = btnElement.innerText;
    btnElement.innerText = 'A verificar no Roblox...';
    btnElement.disabled = true;

    try {
        const robloxUser = localStorage.getItem('roblox_username');
        const customerEmail = localStorage.getItem('customer_email');
        const loginAccount = robloxUser ? `Roblox: ${robloxUser}` : (customerEmail ? `Email: ${customerEmail}` : 'Visitante (Sem Login)');

        const res = await fetch('/api/ticket', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
                discordUsername: username, 
                modelName: modelName,
                loginAccount: loginAccount
            })
        });
        const data = await res.json();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.style.display = 'none';
        a.href = url;

        const downloadRes = await fetch(`/api/models/${modelId}/download`, {
            headers: {
                'Authorization': `Bearer ${token}`
            }
        });

        if (downloadRes.ok) {
            const blob = await downloadRes.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.style.display = 'none';
            a.href = url;
            
            const contentDisposition = downloadRes.headers.get('Content-Disposition');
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
            alert('Download autorizado e iniciado! Muito obrigado pela tua compra na PT MODS.');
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

// Redefine openModal logic here so it works even if main.js is slightly different in how it sets it up
function openProductModal(modelName) {
    if (typeof openModal === 'function') {
        openModal(modelName);
    }
}
