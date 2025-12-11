const fs = require("fs");
const path = require("path");

const DATA_DIR = path.join(__dirname, "data");
const FILE = path.join(DATA_DIR, "echoes.json");

function ensureFile() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR);
  if (!fs.existsSync(FILE)) fs.writeFileSync(FILE, "[]", "utf8");
}

function loadEchoes() {
  ensureFile();
  const raw = fs.readFileSync(FILE, "utf8");
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveEchoes(echoes) {
  ensureFile();
  const tmp = FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(echoes, null, 2), "utf8");
  fs.renameSync(tmp, FILE);
}

module.exports = { loadEchoes, saveEchoes };
