// bot/news/steamPatchWatcher.js
const fs = require("fs");
const path = require("path");
const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require("discord.js");

const STATE_PATH = path.join(__dirname, "..", "data", "steam_patch_state.json");

function readState() {
  try {
    return JSON.parse(fs.readFileSync(STATE_PATH, "utf8"));
  } catch {
    return { lastGid: null };
  }
}

function writeState(state) {
  fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2), "utf8");
}

async function fetchJson(url) {
  const res = await fetch(url, { headers: { "user-agent": "HavenBoardBot/1.0 (+discord)" } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return await res.json();
}

function isPatchNote(item) {
  const t = (item?.title || "").toLowerCase();
  // funktioniert gut, weil Embark die Patchnotes i.d.R. so betitelt
  return t.includes("patch") || t.includes("patch notes") || t.includes("update");
}

function cleanSteamText(input = "") {
  let s = String(input);

  // 1) HTML raus
  s = s.replace(/<[^>]+>/g, " ");

  // 2) Steam-BBCode grob in Text umwandeln
  // Zeilenumbrüche/Absätze
  s = s.replace(/\[\/?p\]/gi, "\n\n");
  s = s.replace(/\[br\]/gi, "\n");

  // Listen
  s = s.replace(/\[\/?list\]/gi, "\n");
  s = s.replace(/\[\*\]/g, "• ");

  // Häufige Tags entfernen, Inhalt behalten wo sinnvoll
  // [url=...]text[/url] -> text (URL kommt eh als Button/Link)
  s = s.replace(/\[url=[^\]]+\]([\s\S]*?)\[\/url\]/gi, "$1");
  s = s.replace(/\[url\]([\s\S]*?)\[\/url\]/gi, "$1");

  // [h1]..[/h1], [b]..[/b], [i]..[/i], [u]..[/u], [code]..[/code], [quote]..[/quote]
  s = s.replace(/\[(\/?)(h\d|b|i|u|code|quote)\]/gi, "");

  // Alles andere an [tag] oder [/tag] entfernen
  s = s.replace(/\[\/?[a-z0-9=_":#;.,\-\s]+\]/gi, " ");

  // 3) Aufräumen
  s = s.replace(/[ \t]+\n/g, "\n");
  s = s.replace(/\n{3,}/g, "\n\n");
  s = s.replace(/[ \t]{2,}/g, " ");
  s = s.trim();

  return s;
}


async function getLatestPatchNote(appId) {
  // Steamworks Web API: ISteamNews/GetNewsForApp
  // feeds=steam_community_announcements liefert Steam-Ankündigungen (inkl. Patch Notes).
  const url =
    `https://api.steampowered.com/ISteamNews/GetNewsForApp/v0002/` +
    `?appid=${encodeURIComponent(appId)}` +
    `&count=20&maxlength=0&format=json&feeds=steam_community_announcements`;

  const data = await fetchJson(url);
  const items = data?.appnews?.newsitems || [];
  const patch = items.find(isPatchNote) || null;
  if (!patch) return null;

  return {
    gid: patch.gid,
    title: patch.title,
    url: patch.url,
    dateUnix: patch.date,
    contents: patch.contents,
  };
}

async function postToDiscord(client, patch) {
  const channelId = process.env.ARC_NEWS_CHANNEL_ID; // gleicher Channel wie arc-news
  if (!channelId) throw new Error("ARC_NEWS_CHANNEL_ID missing in .env");

  const channel = await client.channels.fetch(channelId);
  if (!channel) throw new Error("News channel not found");

const text = cleanSteamText(patch.contents);
const lines = text.split("\n").map(l => l.trim()).filter(Boolean);
const desc = lines.slice(0, 10).join("\n").slice(0, 1200);

  const date = patch.dateUnix ? new Date(patch.dateUnix * 1000) : null;

  const embed = new EmbedBuilder()
    .setTitle(`Steam Patch: ${patch.title}`)
    .setURL(patch.url)
    .setDescription(desc || "")
    .setFooter({ text: "Steam News Hub (official)" });

  if (date) embed.setTimestamp(date);

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setLabel("Open on Steam")
      .setStyle(ButtonStyle.Link)
      .setURL(patch.url)
  );

  await channel.send({ embeds: [embed], components: [row] });
}

function startSteamPatchWatcher(client) {
  const appId = process.env.STEAM_APP_ID || "1808500";
  const minutes = Number(process.env.STEAM_PATCH_POLL_MINUTES || 30);
  const intervalMs = Math.max(5, minutes) * 60 * 1000;

  const tick = async () => {
    try {
      console.log("[steam-patch] tick");

      const state = readState();
      const latest = await getLatestPatchNote(appId);
      if (!latest) {
        console.log("[steam-patch] no patch note found in latest items");
        return;
      }

      console.log("[steam-patch] latest:", latest.gid, "last:", state.lastGid);

      if (state.lastGid === latest.gid) return;

      // erster Lauf: nur merken
      if (!state.lastGid) {
        writeState({ lastGid: latest.gid });
        console.log("[steam-patch] first run: stored, no post");
        return;
      }

      // speichern vor dem Post verhindert Duplikate bei Crash nach dem Senden
      writeState({ lastGid: latest.gid });
      await postToDiscord(client, latest);
      console.log("[steam-patch] posted");
    } catch (e) {
      console.error("[steam-patch] error:", e.message);
    }
  };

  tick();
  setInterval(tick, intervalMs);
}

module.exports = { startSteamPatchWatcher };
