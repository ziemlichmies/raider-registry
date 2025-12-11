const { SlashCommandBuilder } = require("discord.js");
const { loadEchoes, saveEchoes } = require("../storage");

const ALLOWED_TAGS = [
  "friendly",
  "helpful",
  "fairfight",
  "unknown",
  "business",
  "rat",
  "shootfirst",
  "exitcamp",
];

const TAG_ORDER = [
  "friendly",
  "helpful",
  "fairfight",
  "unknown",
  "business",
  "rat",
  "shootfirst",
  "exitcamp",
];

const DAYS_ACTIVE = 30;

function channelGate(interaction) {
  const required = process.env.LEDGER_CHANNEL_ID;
  if (!required) return null;
  if (interaction.channelId !== required) {
    return "Bitte nutze diesen Command im Ledger-Channel.";
  }
  return null;
}

function withinDays(ts, days) {
  const now = Date.now();
  const ms = days * 24 * 60 * 60 * 1000;
  return now - ts <= ms;
}

function bar(pct) {
  const blocks = Math.round(pct / 10);
  return "█".repeat(blocks) + "░".repeat(10 - blocks);
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName("ledger")
    .setDescription("Raider-Registry anzeigen")
    .addSubcommand((sub) =>
      sub
        .setName("raider")
        .setDescription("Profil eines Raiders anzeigen")
        .addStringOption((opt) =>
          opt.setName("name").setDescription("Raider-Name").setRequired(true)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName("recent")
        .setDescription("Neueste Echos (letzte 30 Tage)")
    )
    .addSubcommand((sub) =>
      sub
        .setName("top")
        .setDescription("Top Raider für einen Tag (letzte 30 Tage)")
        .addStringOption((opt) =>
          opt
            .setName("tag")
            .setDescription("Tag")
            .setRequired(true)
            .addChoices(...ALLOWED_TAGS.map((t) => ({ name: t, value: t })))
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName("clear")
        .setDescription("Löscht alle Echos (nur Mods)")
    ),

  async execute(interaction) {
    const gateMsg = channelGate(interaction);
    if (gateMsg) return interaction.reply({ content: gateMsg, ephemeral: true });

    const sub = interaction.options.getSubcommand();
    const echoes = loadEchoes().filter((e) => withinDays(e.ts, DAYS_ACTIVE));

    if (sub === "raider") {
      const nameRaw = interaction.options.getString("name", true);
      const name = nameRaw.trim();

      const list = echoes.filter(
        (e) => (e.raider || "").toLowerCase() === name.toLowerCase()
      );

      if (list.length === 0) {
        return interaction.reply({
          content: `Keine Echos für **${name}** in den letzten ${DAYS_ACTIVE} Tagen.`,
          ephemeral: true,
        });
      }

      const counts = Object.fromEntries(ALLOWED_TAGS.map((t) => [t, 0]));
      for (const e of list) counts[e.tag] = (counts[e.tag] || 0) + 1;

      const total = list.length;
      const sorted = [...TAG_ORDER];

      const top3Notes = list
        .filter((e) => e.note)
        .slice(-10)
        .reverse()
        .map((e) => `• ${e.note}`)
        .slice(0, 3);

      const lines = sorted
        .filter((t) => counts[t] > 0)
        .map((t) => {
          const c = counts[t];
          const pct = Math.round((c / total) * 100);
          return `${t.padEnd(11)} ${bar(pct)} ${pct}% (${c})`;
        });

      const lastTs = Math.max(...list.map((e) => e.ts));
      const lastDate = new Date(lastTs).toLocaleString("de-DE");

      const msg =
        `**${name}**\n` +
        `Echos (letzte ${DAYS_ACTIVE} Tage): **${total}**\n` +
        `Letztes Echo: **${lastDate}**\n\n` +
        lines.join("\n") +
        (top3Notes.length ? `\n\n**Notizen**\n${top3Notes.join("\n")}` : "");

      return interaction.reply({ content: msg, ephemeral: false });
    }

    if (sub === "top") {
      const tag = interaction.options.getString("tag", true);
      const filtered = echoes.filter((e) => e.tag === tag);

      if (filtered.length === 0) {
        return interaction.reply({
          content: `Keine Echos für Tag **${tag}** in den letzten ${DAYS_ACTIVE} Tagen.`,
          ephemeral: true,
        });
      }

      const byRaider = new Map();
      for (const e of filtered) {
        const key = e.raider;
        byRaider.set(key, (byRaider.get(key) || 0) + 1);
      }

      const top = [...byRaider.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10);

      const msg =
        `**Top Raider für Tag: ${tag}** (letzte ${DAYS_ACTIVE} Tage)\n` +
        top.map(([r, c], i) => `${i + 1}. **${r}** — ${c}`).join("\n");

      return interaction.reply({ content: msg, ephemeral: false });
    }

    if (sub === "recent") {
      const recent = [...echoes].sort((a, b) => b.ts - a.ts).slice(0, 10);

      if (recent.length === 0) {
        return interaction.reply({
          content: `Keine aktuellen Echos in den letzten ${DAYS_ACTIVE} Tagen.`,
          ephemeral: true,
        });
      }

      const msg =
        `**Neueste Echos** (letzte ${DAYS_ACTIVE} Tage)\n` +
        recent
          .map((e) => {
            const d = new Date(e.ts).toLocaleString("de-DE");
            return `• **${e.raider}** — ${e.tag}${
              e.note ? ` — „${e.note}“` : ""
            } (${d})`;
          })
          .join("\n");

      return interaction.reply({ content: msg, ephemeral: false });
    }

    if (sub === "clear") {
      const perms = interaction.memberPermissions;
      const isMod =
        perms?.has("Administrator") || perms?.has("ManageGuild");

      if (!isMod) {
        return interaction.reply({
          content: "Nur Mods können das Ledger löschen.",
          ephemeral: true,
        });
      }

      saveEchoes([]);
      return interaction.reply({ content: "Ledger wurde geleert. ✅" });
    }
  },
};
