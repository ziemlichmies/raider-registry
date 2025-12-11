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

const TAG_FACES = {
  friendly:   "(＾◡＾)",
  helpful:    "(＋‿＋)",
  fairfight:  "(ง •̀_•́)ง",
  unknown:    "(・・?)",
  business:   "(￣ー￣)ゞ",
  rat:        "/:3",
  shootfirst: "(◎_◎;)",
  exitcamp:   "┐(￣ヘ￣)┌",
};

const TAG_COLORS = {
  friendly:   0x7CFFB2,
  helpful:    0x7CFFB2,
  fairfight:  0x7CFFB2,
  unknown:    0xB8C0C8,
  business:   0xB8C0C8,
  rat:        0xFF7C7C,
  shootfirst: 0xFF7C7C,
  exitcamp:   0xFF7C7C,
};

const TAG_STATUS = {
  friendly:   "STATUS: GREEN // COOPERATIVE",
  helpful:    "STATUS: GREEN // SUPPORTIVE",
  fairfight:  "STATUS: GREEN // HONORABLE",
  unknown:    "STATUS: GREY  // UNKNOWN",
  business:   "STATUS: GREY  // NEUTRAL DEALER",
  rat:        "STATUS: RED   // OPPORTUNISTIC",
  shootfirst: "STATUS: RED   // HIGH RISK",
  exitcamp:   "STATUS: RED   // EXTRACTION CAMPER",
};


const NOTE_MAX = 60;
const COOLDOWN_HOURS = 24;

function hoursBetween(a, b) {
  return Math.abs(a - b) / (1000 * 60 * 60);
}

function channelGate(interaction) {
  const required = process.env.ECHO_CHANNEL_ID;
  if (!required) return null;
  if (interaction.channelId !== required) {
    return "Bitte nutze diesen Command im Echo-Channel.";
  }
  return null;
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName("echo")
    .setDescription("Raider-Echos verwalten")
    .addSubcommand((sub) =>
      sub
        .setName("add")
        .setDescription("Ein Echo hinzufügen")
        .addStringOption((opt) =>
          opt.setName("raider").setDescription("Raider-Name").setRequired(true)
        )
        .addStringOption((opt) =>
          opt
            .setName("tag")
            .setDescription("Tag")
            .setRequired(true)
            .addChoices(...ALLOWED_TAGS.map((t) => ({ name: t, value: t })))
        )
        .addStringOption((opt) =>
          opt
            .setName("notiz")
            .setDescription("Kurze Notiz (max. 60 Zeichen)")
            .setRequired(false)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName("remove")
        .setDescription("Dein letztes Echo zu einem Raider entfernen")
        .addStringOption((opt) =>
          opt.setName("raider").setDescription("Raider-Name").setRequired(true)
        )
    ),

  async execute(interaction) {
    const gateMsg = channelGate(interaction);
    if (gateMsg) return interaction.reply({ content: gateMsg, ephemeral: true });

    const sub = interaction.options.getSubcommand();
    const userId = interaction.user.id;

    if (sub === "add") {
      const raiderRaw = interaction.options.getString("raider", true);
      const tag = interaction.options.getString("tag", true);
      const noteRaw = interaction.options.getString("notiz") || "";

      const raider = raiderRaw.trim();
      const note = noteRaw.trim();

      if (!raider) {
        return interaction.reply({ content: "Raider-Name fehlt.", ephemeral: true });
      }

      if (note.length > NOTE_MAX) {
        return interaction.reply({
          content: `Notiz zu lang. Max. ${NOTE_MAX} Zeichen.`,
          ephemeral: true,
        });
      }

      const echoes = loadEchoes();
      const now = Date.now();

      const last = [...echoes]
        .reverse()
        .find(
          (e) =>
            e.userId === userId &&
            (e.raider || "").toLowerCase() === raider.toLowerCase()
        );

      if (last && hoursBetween(now, last.ts) < COOLDOWN_HOURS) {
        return interaction.reply({
          content: "Cooldown aktiv: 1 Echo pro Raider alle 24h.",
          ephemeral: true,
        });
      }

// Haven-Style Auto-Post ins Ledger (clean, ohne Gesichter)
try {
  const ledgerChannelId = process.env.LEDGER_CHANNEL_ID;
  if (ledgerChannelId) {
    const ledgerChannel = await interaction.client.channels.fetch(ledgerChannelId);
    if (ledgerChannel) {
      const { EmbedBuilder } = require("discord.js");

      const color = TAG_COLORS[tag] || 0xB8C0C8;
      const status = TAG_STATUS[tag] || "STATUS: GREY  // UNCLASSIFIED";

      const lines = [
        "< LEDGE // ECHO REPORT >",
        "------------------------",
        `RAIDER: ${raider}`,
        `TAG:    ${tag.toUpperCase()}`,
        `NOTE:   ${note || "—"}`,
        "",
        status,
        "------------------------",
      ].join("\n");

      const embed = new EmbedBuilder()
        .setColor(color)
        .setTitle("📡 Haven Echo Received")
        .setDescription("```" + "\n" + lines + "\n" + "```")
        .setFooter({ text: `Eingereicht von ${interaction.user.username}` })
        .setTimestamp();

      await ledgerChannel.send({ embeds: [embed] });
    }
  }
} catch (err) {
  console.error("Ledger Auto-Post Fehler:", err);
}





      echoes.push({ raider, tag, note, userId, ts: now });
      saveEchoes(echoes);

      return interaction.reply({
        content: `Echo gespeichert für **${raider}** mit **${tag}**.`,
        ephemeral: true,
      });
    }

    if (sub === "remove") {
      const raiderRaw = interaction.options.getString("raider", true);
      const raider = raiderRaw.trim();

      const echoes = loadEchoes();
      let idx = -1;

      for (let i = echoes.length - 1; i >= 0; i--) {
        const e = echoes[i];
        if (
          e.userId === userId &&
          (e.raider || "").toLowerCase() === raider.toLowerCase()
        ) {
          idx = i;
          break;
        }
      }

      if (idx === -1) {
        return interaction.reply({
          content: "Kein passendes Echo von dir gefunden.",
          ephemeral: true,
        });
      }

      echoes.splice(idx, 1);
      saveEchoes(echoes);

      return interaction.reply({
        content: `Dein letztes Echo zu **${raider}** wurde entfernt.`,
        ephemeral: true,
      });
    }
  },
};
