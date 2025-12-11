require("dotenv").config();

const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");

const app = express();
app.use(cors());

const WEB_DIR = path.join(__dirname, "..", "web");
const DATA_FILE = process.env.ECHOES_PATH;
const DAYS_ACTIVE = 30;

const withinDays = (ts, days) =>
  Date.now() - ts <= days * 24 * 60 * 60 * 1000;

const POS_TAGS = ["friendly", "helpful", "fairfight"];
const NEU_TAGS = ["unknown", "business"];
const NEG_TAGS = ["rat", "shootfirst", "exitcamp"];

function classifyTag(tag) {
  if (POS_TAGS.includes(tag)) return "pos";
  if (NEU_TAGS.includes(tag)) return "neu";
  if (NEG_TAGS.includes(tag)) return "neg";
  return "neu";
}


function readEchoes() {
  try {
    const raw = fs.readFileSync(DATA_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.error("Failed to read echoes:", err.message);
    return [];
  }
}

// Recent Echos
app.get("/api/echoes/recent", (req, res) => {
  const echoes = readEchoes()
    .filter((e) => withinDays(e.ts, DAYS_ACTIVE))
    .sort((a, b) => b.ts - a.ts)
    .slice(0, 10);

  res.json(echoes);
});

app.get("/api/health", (req, res) => {
  const info = {
    status: "ok",
    time: new Date().toISOString(),
  };

  try {
    const echoes = readEchoes();
    info.echoCount = echoes.length;
  } catch (err) {
    info.status = "error";
    info.error = "echoes_read_failed";
  }

  res.json(info);
});


// Hot Names (muss vor :name stehen)
app.get("/api/raiders/hot", (req, res) => {
  const days = Number(req.query.days || 7);
  const echoes = readEchoes().filter((e) => withinDays(e.ts, days));

  const map = new Map();
  for (const e of echoes) {
    const name = (e.raider || "").trim();
    if (!name) continue;
    map.set(name, (map.get(name) || 0) + 1);
  }

  const hot = [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([raider, count]) => ({ raider, count }));

  res.json({ days, hot });
});

// Tag-Radar (7 und 30 Tage)
app.get("/api/tags/summary", (req, res) => {
  const echoes = readEchoes();

  const buckets = {
    7:  { pos: 0, neu: 0, neg: 0, total: 0 },
    30: { pos: 0, neu: 0, neg: 0, total: 0 },
  };

  for (const e of echoes) {
    if (!e.ts || !e.tag) continue;

    const cls = classifyTag(e.tag);
    const ts = e.ts;

    if (withinDays(ts, 7)) {
      buckets[7][cls]++;
      buckets[7].total++;
    }

    if (withinDays(ts, 30)) {
      buckets[30][cls]++;
      buckets[30].total++;
    }
  }

  res.json({
    d7: buckets[7],
    d30: buckets[30],
  });
});


// Raider Detail
app.get("/api/raiders/:name", (req, res) => {
  const name = (req.params.name || "").toLowerCase();

  const list = readEchoes()
    .filter((e) => withinDays(e.ts, DAYS_ACTIVE))
    .filter((e) => (e.raider || "").toLowerCase() === name);

  res.json(list);
});

// Web ausliefern
app.use("/", express.static(WEB_DIR));
app.get("/", (req, res) => {
  res.sendFile(path.join(WEB_DIR, "index.html"));
});

const PORT = Number(process.env.PORT || 3001);
app.listen(PORT, () => {
  console.log("Dashboard läuft auf Port", PORT);
  console.log("Echoes file:", DATA_FILE);
});
