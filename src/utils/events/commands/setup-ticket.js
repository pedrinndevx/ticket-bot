const { 
    SlashCommandBuilder, 
    EmbedBuilder, 
    ActionRowBuilder, 
    StringSelectMenuBuilder, 
    PermissionFlagsBits 
} = require('discord.js');
const config = require('../../config.json');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('setup-ticket')
        .setDescription('Envia o painel profissional de atendimento neste canal.')
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

    async execute(interaction) {
        const embed = new EmbedBuilder()
            .setColor(config.embedColor)
            .setTitle(`🎫 Central de Atendimento — ${config.companyName}`)
            .setDescription(
                'Precisa de ajuda, suporte técnico ou deseja realizar uma compra?\n\n' +
                '**Como funciona:**\n' +
                '1. Selecione a categoria desejada no menu abaixo.\n' +
                '2. Preencha o formulário informando o motivo do contato.\n' +
                '3. Um canal privado será aberto para você e nossa equipe.\n\n' +
                '⚠️ *Evite abrir tickets sem necessidade. Todos os atendimentos são gravados.*'
            )
            .setFooter({ text: `${config.companyName} • Sistema de Suporte`, iconURL: interaction.guild.iconURL() })
            .setTimestamp();

        const selectMenu = new StringSelectMenuBuilder()
            .setCustomId('ticket_category_select')
            .setPlaceholder('Selecione o departamento de atendimento...')
            .addOptions([
                {
                    label: 'Suporte Geral',
                    description: 'Dúvidas, problemas técnicos ou ajuda na comunidade.',
                    value: 'suporte',
                    emoji: '🛠️'
                },
                {
                    label: 'Financeiro / Compras',
                    description: 'Pagamentos, planos VIP, reembolsos ou parcerias.',
                    value: 'financeiro',
                    emoji: '💳'
                },
                {
                    label: 'Denúncias',
                    description: 'Reportar quebra de regras ou comportamento inadequado.',
                    value: 'denuncia',
                    emoji: '🚨'
                }
            ]);

        const row = new ActionRowBuilder().addComponents(selectMenu);

        await interaction.channel.send({ embeds: [embed], components: [row] });
        await interaction.reply({ content: '✅ Painel de tickets enviado com sucesso!', ephemeral: true });
    }
};
