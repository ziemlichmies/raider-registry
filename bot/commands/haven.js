const {
  SlashCommandBuilder,
  EmbedBuilder,
  PermissionsBitField,
} = require("discord.js");
const { loadEchoes } = require("../storage");

const POS_TAGS = ["friendly", "helpful", "fairfight"];
const NEU_TAGS = ["unknown", "business"];
const NEG_TAGS = ["rat", "shootfirst", "exitcamp"];

function classifyTag(tag) {
  if (POS_TAGS.includes(tag)) return "pos";
  if (NEU_TAGS.includes(tag)) return "neu";
  if (NEG_TAGS.includes(tag)) return "neg";
  return "neu";
}

function withinDays(ts, days) {
  return Date.now() - ts <= days * 24 * 60 * 60 * 1000;
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName("haven")
    .setDescription("Haven Board Tools")
    .addSubcommand(sub =>
      sub
        .setName("status")
        .setDescription("Zeigt den Status des Haven Board Bots")
    )
    .addSubcommand(sub =>
      sub
        .setName("weekly")
        .setDescription("Postet einen Wochenbericht ins Ledger (nur Mods)")
    ),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();

    if (sub === "status") {
      console.log("[Haven] /haven status received");

      let echoCount = 0;
      let status = "ok";

      try {
        const echoes = loadEchoes();
        echoCount = echoes.length;
      } catch (err) {
        console.error("[Haven] loadEchoes failed:", err);
        status = "error";
      }

      const ping = interaction.client.ws.ping;

      return interaction.reply({
        content:
          `Haven Status: **${status}**\n` +
          `Echos im Speicher: **${echoCount}**\n` +
          `Ping: **${ping}ms**`,
        ephemeral: true,
      });
    }

    if (sub === "weekly") {
      // nur Mods/Admins
      if (
        !interaction.memberPermissions ||
        !interaction.memberPermissions.has(
          PermissionsBitField.Flags.ManageGuild
        )
      ) {
        return interaction.reply({
          content: "Dieser Befehl ist nur für Mods/Admins.",
          ephemeral: true,
        });
      }

      console.log("[Haven] /haven weekly received");

      let echoes;
      try {
        echoes = loadEchoes();
      } catch (err) {
        console.error("[Haven] loadEchoes failed:", err);
        return interaction.reply({
          content: "Konnte Echos nicht laden.",
          ephemeral: true,
        });
      }

      const last7 = echoes.filter(e => withinDays(e.ts, 7));
      if (!last7.length) {
        return interaction.reply({
          content: "Keine Echos in den letzten 7 Tagen.",
          ephemeral: true,
        });
      }

      // Tag-Klassen zählen
      const bucket = { pos: 0, neu: 0, neg: 0, total: 0 };
      const raiderCount = new Map();

      for (const e of last7) {
        if (!e.tag) continue;
        const cls = classifyTag(e.tag);
        bucket[cls]++;
        bucket.total++;

        const name = (e.raider || "").trim();
        if (!name) continue;
        raiderCount.set(name, (raiderCount.get(name) || 0) + 1);
      }

      const pct = (n) =>
        bucket.total ? Math.round((n / bucket.total) * 100) : 0;

      const topRaiders = [...raiderCount.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5);

      const topLines = topRaiders
        .map(([name, count], idx) => `${idx + 1}. ${name} (${count})`)
        .join("\n");

      const descLines = [
        "HAVEN WEEKLY BULLETIN (7 TAGE)",
        "────────────────────────",
        `Gesamt-Echos: ${bucket.total}`,
        "",
        `freundlich: ${pct(bucket.pos)}%`,
        `neutral:    ${pct(bucket.neu)}%`,
        `riskant:    ${pct(bucket.neg)}%`,
        "────────────────────────",
        topRaiders.length ? "Top Raider (nach Echos):" : "Keine Raider-Statistik.",
        topLines || "",
      ].join("\n");

      const embed = new EmbedBuilder()
        .setColor(0x7cffe0)
        .setTitle("Haven Weekly Bulletin")
        .setDescription("```" + "\n" + descLines + "\n" + "```")
        .setTimestamp();

      const ledgerId = process.env.LEDGER_CHANNEL_ID;
      if (!ledgerId) {
        console.error("[Haven] LEDGER_CHANNEL_ID fehlt");
        return interaction.reply({
          content: "LEDGER_CHANNEL_ID ist nicht gesetzt.",
          ephemeral: true,
        });
      }

      const ledgerChannel = await interaction.client.channels.fetch(ledgerId);
      if (!ledgerChannel) {
        console.error("[Haven] Ledger-Channel nicht gefunden");
        return interaction.reply({
          content: "Ledger-Channel nicht gefunden.",
          ephemeral: true,
        });
      }

      await ledgerChannel.send({ embeds: [embed] });

      return interaction.reply({
        content: "Weekly Bulletin im Ledger gepostet.",
        ephemeral: true,
      });
    }
  },
};
