// bot/news/arcNewsWatcher.js
const fs = require("fs");
const path = require("path");
const cheerio = require("cheerio");
const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require("discord.js");

const NEWS_URL = "https://arcraiders.com/news";
const STATE_PATH = path.join(__dirname, "..", "data", "arc_news_state.json");

function readState() {
  try {
    return JSON.parse(fs.readFileSync(STATE_PATH, "utf8"));
  } catch {
    return { lastUrl: null };
  }
}

function writeState(state) {
  fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2), "utf8");
}

async function fetchHtml(url) {
  // Node 18+ hat fetch global. Wenn du <18 nutzt, siehe Hinweis unten.
  const res = await fetch(url, {
    headers: { "user-agent": "HavenBoardBot/1.0 (+discord)" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return await res.text();
}

function absoluteUrl(href) {
  if (!href) return null;
  if (href.startsWith("http")) return href;
  if (href.startsWith("/")) return `https://arcraiders.com${href}`;
  return `https://arcraiders.com/${href}`;
}

async function getLatestPost() {
  const html = await fetchHtml(NEWS_URL);
  const $ = cheerio.load(html);

  // Erster Link, der nach /news/... aussieht
  let firstHref = null;

  $("a").each((_, a) => {
    const href = $(a).attr("href");
    if (href && href.startsWith("/news/") && href.split("/").length >= 3) {
      firstHref = href;
      return false;
    }
  });

  const url = absoluteUrl(firstHref);
  if (!url) return null;

  const postHtml = await fetchHtml(url);
  const $$ = cheerio.load(postHtml);

  const title =
    $$('meta[property="og:title"]').attr("content") ||
    $$("h1").first().text().trim() ||
    "ARC Raiders News";

  const desc =
    $$('meta[property="og:description"]').attr("content") ||
    $$('meta[name="description"]').attr("content") ||
    "";

  const image = $$('meta[property="og:image"]').attr("content") || null;

  return { url, title, desc, image };
}

async function postToDiscord(client, post) {
  const channelId = process.env.ARC_NEWS_CHANNEL_ID;
  if (!channelId) throw new Error("ARC_NEWS_CHANNEL_ID missing in .env");

  const channel = await client.channels.fetch(channelId);
  if (!channel) throw new Error("ARC news channel not found");

  const embed = new EmbedBuilder()
    .setTitle(post.title)
    .setURL(post.url)
    .setDescription(post.desc ? post.desc.slice(0, 3500) : "")
    .setFooter({ text: "Official ARC Raiders News" });

  if (post.image) embed.setImage(post.image);

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setLabel("Open")
      .setStyle(ButtonStyle.Link)
      .setURL(post.url)
  );

  await channel.send({ embeds: [embed], components: [row] });
}

function startArcNewsWatcher(client) {
  const minutes = Number(process.env.ARC_NEWS_POLL_MINUTES || 30);
  const intervalMs = Math.max(5, minutes) * 60 * 1000;

  const tick = async () => {
    try {
      console.log("[arc-news] tick");

      const state = readState();
      const latest = await getLatestPost();
      if (!latest) {
        console.log("[arc-news] no latest post found");
        return;
      }

      console.log("[arc-news] latest:", latest.url, "last:", state.lastUrl);

      // Wenn gleich, nichts tun
      if (state.lastUrl === latest.url) return;

      // Erster Lauf: nur merken, nicht posten
      if (!state.lastUrl) {
        writeState({ lastUrl: latest.url });
        console.log("[arc-news] first run: stored latest, no post");
        return;
      }

      // Neuer Post: posten + merken
      await postToDiscord(client, latest);
      writeState({ lastUrl: latest.url });
      console.log("[arc-news] posted + stored");
    } catch (e) {
      console.error("[arc-news] error:", e.message);
    }
  };

  // Wichtig: Start nur hier drin, nicht beim Datei-Import
  tick();
  setInterval(tick, intervalMs);
}

module.exports = { startArcNewsWatcher };

/*
Wenn du Node < 18 nutzt, installiere:
  npm i node-fetch
und ersetze fetchHtml() durch:
  const fetch = (...args) => import("node-fetch").then(({ default: fetch }) => fetch(...args));
*/
