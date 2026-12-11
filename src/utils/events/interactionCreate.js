const {
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
    ChannelType,
    PermissionFlagsBits
} = require('discord.js');
const { generateTicketTranscript } = require('../utils/transcript');
const { generateTicketTranscript } = require('../utils/transcript');
const db = require('../utils/database');
const config = require('../../config.json');

module.exports = {
    name: 'interactionCreate',
    async execute(interaction, client) {
        // 1. COMANDOS SLASH
        if (interaction.isChatInputCommand()) {
            const command = client.commands.get(interaction.commandName);
            if (!command) return;
            try {
                await command.execute(interaction);
            } catch (error) {
                console.error(error);
                await interaction.reply({ content: '❌ Erro ao executar comando.', ephemeral: true });
            }
        }

        // 2. MENU DE SELEÇÃO -> ABRE O MODAL (MOTIVO ANTES DE ABRIR)
        if (interaction.isStringSelectMenu() && interaction.customId === 'ticket_category_select') {
            const category = interaction.values[0];

            // Verifica se o usuário já tem ticket aberto
            const existingTicket = await db.get(`user_ticket_${interaction.user.id}`);
            if (existingTicket) {
                const channel = interaction.guild.channels.cache.get(existingTicket);
                if (channel) {
                    return interaction.reply({
                        content: `❌ Você já possui um ticket aberto em ${channel}! Feche-o antes de abrir outro.`,
                        ephemeral: true
                    });
                }
            }

            const modal = new ModalBuilder()
                .setCustomId(`modal_open_ticket_${category}`)
                .setTitle('Informações do Atendimento');

            const reasonInput = new TextInputBuilder()
                .setCustomId('ticket_reason')
                .setLabel('Qual o motivo de abrir este ticket?')
                .setPlaceholder('Descreva detalhadamente sua dúvida, problema ou pedido...')
                .setStyle(TextInputStyle.Paragraph)
                .setMinLength(10)
                .setMaxLength(1000)
                .setRequired(true);

            const row = new ActionRowBuilder().addComponents(reasonInput);
            modal.addComponents(row);

            await interaction.showModal(modal);
        }

        // 3. ENVIO DO MODAL -> CRIAÇÃO DO CANAL DE TICKET
        if (interaction.isModalSubmit() && interaction.customId.startsWith('modal_open_ticket_')) {
            await interaction.deferReply({ ephemeral: true });

            const category = interaction.customId.replace('modal_open_ticket_', '');
            const reason = interaction.fields.getTextInputValue('ticket_reason');

            // Contador global de tickets para numeração (ex: ticket-0001)
            let ticketCount = (await db.get('ticket_count')) || 0;
            ticketCount++;
            await db.set('ticket_count', ticketCount);
            const formattedNumber = String(ticketCount).padStart(4, '0');

            const categoryNames = {
                suporte: '🛠️ Suporte Geral',
                financeiro: '💳 Financeiro / Compras',
                denuncia: '🚨 Denúncias'
            };

            const ticketChannel = await interaction.guild.channels.create({
                name: `${category}-${formattedNumber}`,
                type: ChannelType.GuildText,
                parent: config.ticketCategoryId,
                permissionOverwrites: [
                    {
                        id: interaction.guild.id,
                        deny: [PermissionFlagsBits.ViewChannel]
                    },
                    {
                        id: interaction.user.id,
                        allow: [
                            PermissionFlagsBits.ViewChannel,
                            PermissionFlagsBits.SendMessages,
                            PermissionFlagsBits.AttachFiles,
                            PermissionFlagsBits.ReadMessageHistory
                        ]
                    },
                    {
                        id: config.staffRoleId,
                        allow: [
                            PermissionFlagsBits.ViewChannel,
                            PermissionFlagsBits.SendMessages,
                            PermissionFlagsBits.AttachFiles,
                            PermissionFlagsBits.ReadMessageHistory,
                            PermissionFlagsBits.ManageMessages
                        ]
                    }
                ]
            });

            // Salva dados do ticket no banco
            const ticketData = {
                id: formattedNumber,
                channelId: ticketChannel.id,
                ownerId: interaction.user.id,
                category: categoryNames[category] || category,
                reason: reason,
                claimedBy: null,
                createdAt: Date.now(),
                lastPing: 0
            };

            await db.set(`ticket_${ticketChannel.id}`, ticketData);
            await db.set(`user_ticket_${interaction.user.id}`, ticketChannel.id);

            const controlEmbed = new EmbedBuilder()
                .setColor(config.embedColor)
                .setTitle(`🎫 Ticket #${formattedNumber} — ${ticketData.category}`)
                .setDescription(
                    `Olá ${interaction.user}, nossa equipe já foi notificada e atenderá você em breve.\n\n` +
                    `**👤 Aberto por:** ${interaction.user} (\`${interaction.user.id}\`)\n` +
                    `**👮 Assumido por:** *Ninguém ainda*\n\n` +
                    `**📝 Motivo informado:**\n\`\`\`${reason}\`\`\``
                )
                .setFooter({ text: 'Use os botões abaixo para gerenciar o atendimento.' })
                .setTimestamp();

            const controlButtons = new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId('ticket_claim')
                    .setLabel('Assumir Ticket')
                    .setEmoji('🙋‍♂️')
                    .setStyle(ButtonStyle.Success),
                new ButtonBuilder()
                    .setCustomId('ticket_ping_staff')
                    .setLabel('Chamar Staff')
                    .setEmoji('🔔')
                    .setStyle(ButtonStyle.Secondary),
                new ButtonBuilder()
                    .setCustomId('ticket_close')
                    .setLabel('Fechar Ticket')
                    .setEmoji('🔒')
                    .setStyle(ButtonStyle.Danger)
            );

            await ticketChannel.send({
                content: `${interaction.user} | <@&${config.staffRoleId}>`,
                embeds: [controlEmbed],
                components: [controlButtons]
            });

            // Log de Abertura
            const logChannel = interaction.guild.channels.cache.get(config.logsChannelId);
            if (logChannel) {
                const openLogEmbed = new EmbedBuilder()
                    .setColor('#2ECC71')
                    .setTitle('🟢 Novo Ticket Aberto')
                    .addFields(
                        { name: 'Ticket', value: `#${formattedNumber} (${ticketChannel})`, inline: true },
                        { name: 'Categoria', value: ticketData.category, inline: true },
                        { name: 'Autor', value: `${interaction.user.tag} (${interaction.user.id})`, inline: false },
                        { name: 'Motivo', value: reason, inline: false }
                    )
                    .setTimestamp();
                await logChannel.send({ embeds: [openLogEmbed] });
            }

            await interaction.editReply({
                content: `✅ Seu ticket foi criado com sucesso! Acesse: ${ticketChannel}`
            });
        }

        // 4. GERENCIAMENTO DOS BOTÕES DENTRO DO TICKET
        if (interaction.isButton()) {
            const ticketData = await db.get(`ticket_${interaction.channel.id}`);
            if (!ticketData) return;

            const isStaff = interaction.member.roles.cache.has(config.staffRoleId) || 
                            interaction.member.permissions.has(PermissionFlagsBits.Administrator);

            // --- BOTÃO: ASSUMIR TICKET (CLAIM) ---
            if (interaction.customId === 'ticket_claim') {
                if (!isStaff) {
                    return interaction.reply({ content: '❌ Apenas membros da equipe podem assumir tickets.', ephemeral: true });
                }

                if (ticketData.claimedBy) {
                    return interaction.reply({ content: `⚠️ Este ticket já foi assumido por <@${ticketData.claimedBy}>.`, ephemeral: true });
                }

                ticketData.claimedBy = interaction.user.id;
                await db.set(`ticket_${interaction.channel.id}`, ticketData);

                // Atualiza o Embed principal
                const updatedEmbed = EmbedBuilder.from(interaction.message.embeds[0])
                    .setDescription(
                        `Olá <@${ticketData.ownerId}>, você está sendo atendido por ${interaction.user}.\n\n` +
                        `**👤 Aberto por:** <@${ticketData.ownerId}> (\`${ticketData.ownerId}\`)\n` +
                        `**👮 Assumido por:** ${interaction.user} (\`${interaction.user.tag}\`)\n\n` +
                        `**📝 Motivo informado:**\n\`\`\`${ticketData.reason}\`\`\``
                    );

                // Desabilita o botão de assumir
                const updatedRow = ActionRowBuilder.from(interaction.message.components[0]);
                updatedRow.components[0].setDisabled(true).setLabel('Assumido');

                await interaction.update({ embeds: [updatedEmbed], components: [updatedRow] });

                await interaction.channel.send({
                    embeds: [
                        new EmbedBuilder()
                            .setColor('#3498DB')
                            .setDescription(`🙋‍♂️ O atendente ${interaction.user} assumiu este ticket e conduzirá o suporte.`)
                    ]
                });
            }

            // --- BOTÃO: CHAMAR STAFF (COM COOLDOWN DE 5 MIN) ---
            if (interaction.customId === 'ticket_ping_staff') {
                const cooldown = 5 * 60 * 1000; // 5 minutos
                const now = Date.now();

                if (now - ticketData.lastPing < cooldown) {
                    const remaining = Math.ceil((cooldown - (now - ticketData.lastPing)) / 60000);
                    return interaction.reply({
                        content: `⏳ Aguarde **${remaining} minuto(s)** antes de chamar a equipe novamente.`,
                        ephemeral: true
                    });
                }

                ticketData.lastPing = now;
                await db.set(`ticket_${interaction.channel.id}`, ticketData);

                const targetMention = ticketData.claimedBy ? `<@${ticketData.claimedBy}>` : `<@&${config.staffRoleId}>`;

                await interaction.reply({
                    content: `🔔 ${targetMention}, o usuário <@${ticketData.ownerId}> está solicitando atenção neste ticket!`
                });
            }

            // --- BOTÃO: FECHAR TICKET + TRANSCRIPT HTML + LOGS ---
            const attachment = await generateTicketTranscript(interaction.channel, ticketData.id); {
                await interaction.reply('🔒 Salvando histórico de mensagens e encerrando o ticket em 5 segundos...');

                // Gera o arquivo HTML completo (estilo Ticket Tool)
                const attachment = await discordTranscripts.createTranscript(interaction.channel, {
                    limit: -1,
                    returnType: 'attachment',
                    filename: `transcript-${ticketData.id}.html`,
                    saveImages: true,
                    poweredBy: false
                });

                const logChannel = interaction.guild.channels.cache.get(config.logsChannelId);
                const closeLogEmbed = new EmbedBuilder()
                    .setColor('#E74C3C')
                    .setTitle(`🔴 Ticket #${ticketData.id} Encerrado`)
                    .addFields(
                        { name: 'Categoria', value: ticketData.category, inline: true },
                        { name: 'Aberto por', value: `<@${ticketData.ownerId}>`, inline: true },
                        { name: 'Assumido por', value: ticketData.claimedBy ? `<@${ticketData.claimedBy}>` : 'Ninguém', inline: true },
                        { name: 'Fechado por', value: `${interaction.user.tag}`, inline: true },
                        { name: 'Motivo Original', value: ticketData.reason, inline: false }
                    )
                    .setTimestamp();

                // Envia nos logs do servidor
                if (logChannel) {
                    await logChannel.send({ embeds: [closeLogEmbed], files: [attachment] });
                }

                // Tenta enviar uma cópia na DM do cliente (diferencial comercial)
                try {
                    const owner = await client.users.fetch(ticketData.ownerId);
                    await owner.send({
                        content: `📄 Seu ticket **#${ticketData.id}** em **${interaction.guild.name}** foi encerrado. Segue abaixo a cópia completa da conversa:`,
                        embeds: [closeLogEmbed],
                        files: [attachment]
                    });
                } catch (err) {
                    // Ignora caso o usuário tenha DM fechada
                }

                // Limpa do banco de dados
                await db.delete(`ticket_${interaction.channel.id}`);
                await db.delete(`user_ticket_${ticketData.ownerId}`);

                setTimeout(() => {
                    interaction.channel.delete().catch(() => {});
                }, 5000);
            }
        }
    }
};
