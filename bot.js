require('dotenv').config();
const { Client, GatewayIntentBits, EmbedBuilder, REST, Routes, PermissionsBitField } = require('discord.js');
const db = require('./database');

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages
    ]
});

// Comandos
const commands = [
    {
        name: 'modelos',
        description: 'Consulta todos os modelos disponíveis no PT MODS.',
    },
    {
        name: 'meus_produtos',
        description: 'Vê os modelos que compraste.',
    },
    {
        name: 'dar_produto',
        description: 'Adiciona um produto à conta de um membro (Apenas Admin).',
        default_member_permissions: '8', // ADMINISTRATOR
        options: [
            {
                name: 'utilizador',
                description: 'O utilizador que comprou o produto',
                type: 6, // USER
                required: true
            },
            {
                name: 'modelo_id',
                description: 'O ID do modelo (visível no comando /modelos)',
                type: 4, // INTEGER
                required: true
            }
        ]
    }
];

client.once('ready', async () => {
    console.log(`Bot do Discord conectado como ${client.user.tag}`);

    const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
    try {
        console.log('A registar comandos (/) ...');
        await rest.put(
            Routes.applicationCommands(process.env.DISCORD_CLIENT_ID),
            { body: commands }
        );
        console.log('Comandos (/) registados com sucesso.');
    } catch (error) {
        console.error('Erro ao registar comandos do Discord:', error);
    }
});

client.on('interactionCreate', async interaction => {
    if (!interaction.isChatInputCommand()) return;

    if (interaction.commandName === 'modelos') {
        db.all("SELECT * FROM models ORDER BY created_at DESC", [], (err, rows) => {
            if (err) return interaction.reply({ content: 'Erro ao buscar os modelos.', ephemeral: true });
            if (rows.length === 0) return interaction.reply({ content: 'Nenhum modelo disponível no momento.', ephemeral: true });

            const embed = new EmbedBuilder()
                .setTitle('🛒 Modelos Disponíveis - PT MODS')
                .setColor(0x00AE86)
                .setDescription('Aqui estão os modelos atualmente à venda no nosso site:');

            rows.forEach(model => {
                const priceText = model.price_robux > 0 ? `${model.price_robux} Robux` : 'Grátis';
                embed.addFields({
                    name: `[ID: ${model.id}] 📦 ${model.name}`,
                    value: `**Preço:** ${priceText}\n**Descrição:** ${model.description.substring(0, 50)}...\n[Comprar com Robux](${model.roblox_link})`,
                    inline: false
                });
            });

            interaction.reply({ embeds: [embed] });
        });
    }

    if (interaction.commandName === 'meus_produtos') {
        const userId = interaction.user.id;
        db.all(`
            SELECT m.name, m.description 
            FROM purchases p 
            JOIN models m ON p.model_id = m.id 
            WHERE p.discord_user_id = ?
        `, [userId], (err, rows) => {
            if (err) return interaction.reply({ content: 'Erro ao buscar os teus produtos.', ephemeral: true });
            if (rows.length === 0) return interaction.reply({ content: 'Ainda não tens nenhum produto comprado registado.', ephemeral: true });

            const embed = new EmbedBuilder()
                .setTitle('🎒 Os Teus Produtos')
                .setColor(0x3498db)
                .setDescription('Aqui estão os produtos que compraste:');

            rows.forEach(model => {
                embed.addFields({
                    name: `📦 ${model.name}`,
                    value: model.description.substring(0, 100) + '...',
                    inline: false
                });
            });

            interaction.reply({ embeds: [embed], ephemeral: true });
        });
    }

    if (interaction.commandName === 'dar_produto') {
        const targetUser = interaction.options.getUser('utilizador');
        const modelId = interaction.options.getInteger('modelo_id');

        db.get("SELECT name FROM models WHERE id = ?", [modelId], (err, row) => {
            if (err || !row) return interaction.reply({ content: 'Modelo não encontrado com esse ID.', ephemeral: true });
            
            db.run("INSERT INTO purchases (discord_user_id, model_id) VALUES (?, ?)", [targetUser.id, modelId], function(err) {
                if (err) return interaction.reply({ content: 'Erro ao atribuir produto.', ephemeral: true });
                
                interaction.reply({ content: `✅ O produto **${row.name}** foi atribuído a ${targetUser.tag} com sucesso!` });
                
                // Tentar enviar DM ao utilizador
                targetUser.send(`🎉 Parabéns! O produto **${row.name}** foi adicionado à tua conta. Podes usar \`/meus_produtos\` no servidor para o ver.`).catch(() => {});
            });
        });
    }
});

const notifyNewModel = async (modelName, modelDescription, price, imageUrl, robloxLink) => {
    try {
        const channelId = process.env.DISCORD_NOTIFICATION_CHANNEL_ID;
        if (!channelId) return;

        const channel = await client.channels.fetch(channelId);
        if (channel) {
            const embed = new EmbedBuilder()
                .setTitle('🎉 Novo Modelo Adicionado! 🎉')
                .setColor(0xFFD700)
                .setDescription(`O modelo **${modelName}** acaba de ser adicionado à loja!`)
                .addFields(
                    { name: 'Descrição', value: modelDescription || 'Sem descrição.' },
                    { name: 'Preço', value: `${price} Robux`, inline: true },
                    { name: 'Comprar (Robux)', value: `[Link do Roblox](${robloxLink})`, inline: true }
                );

            if (imageUrl) {
                embed.setImage(`http://localhost:3000${imageUrl}`);
            }

            channel.send({ embeds: [embed] });
        }
    } catch (error) {
        console.error('Erro ao enviar notificação:', error);
    }
};

const createTicketNotification = async (discordUsername, modelName, loginAccount) => {
    try {
        const channelId = process.env.DISCORD_NOTIFICATION_CHANNEL_ID; // Podia ser um canal específico de tickets
        if (!channelId) return;

        const channel = await client.channels.fetch(channelId);
        if (channel) {
            const embed = new EmbedBuilder()
                .setTitle('🎫 Novo Pedido de Compra (Dinheiro)')
                .setColor(0xE74C3C)
                .setDescription(`Um cliente preencheu o formulário no site para comprar por dinheiro real.`)
                .addFields(
                    { name: 'Utilizador do Discord', value: discordUsername, inline: true },
                    { name: 'Conta no Site', value: loginAccount || 'Não Informada', inline: true },
                    { name: 'Modelo Desejado', value: modelName, inline: true }
                )
                .setFooter({ text: 'Entre em contacto com o utilizador para finalizar a venda.' });

            channel.send({ embeds: [embed] });
        }
    } catch (error) {
        console.error('Erro ao notificar ticket:', error);
    }
};

const notifyPurchase = async (robloxUsername, modelName) => {
    try {
        const channelId = process.env.DISCORD_NOTIFICATION_CHANNEL_ID;
        if (!channelId) return;

        const channel = await client.channels.fetch(channelId);
        if (channel) {
            const embed = new EmbedBuilder()
                .setTitle('💰 Nova Compra Confirmada!')
                .setColor(0x00FF00) // Green
                .setDescription(`O utilizador Roblox **${robloxUsername}** verificou a gamepass e transferiu o modelo **${modelName}**!`)
                .setTimestamp();

            channel.send({ embeds: [embed] });
        }
    } catch (error) {
        console.error('Erro ao enviar notificação de compra:', error);
    }
};

const startBot = () => {
    if (process.env.DISCORD_TOKEN && process.env.DISCORD_TOKEN !== 'O_TEU_TOKEN_DO_DISCORD_AQUI') {
        client.login(process.env.DISCORD_TOKEN).catch(err => console.error("Erro no login do bot Discord:", err));
    } else {
        console.log("Token do Discord não configurado. O Bot não será iniciado.");
    }
};

module.exports = { startBot, notifyNewModel, createTicketNotification, notifyPurchase };
