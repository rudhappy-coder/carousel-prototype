// Простое хранилище в JSON-файле: один пользователь, небольшие объёмы.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DATA_DIR = process.env.DATA_DIR || path.resolve('data');
const FILE = path.join(DATA_DIR, 'db.json');

const EMPTY = {
  profile: null,      // { nick, topic, img, fullName, bio, followers, cards:{...}, adds:[], tips:[] }
  templates: [],      // [{ id, n, d, th:'cus', v:{...}, spec:{...}, created }]
  tracked: [],        // [{ nick, added, lastFetch, error }]
  posts: {},          // { [nick]: [ {code,url,caption,likes,comments,plays,takenAt,type,thumb,images[]} ] }
  telegram: null,     // { chatId, name, bot, connected }
  usage: []           // [{ ts, kind:'parser'|'ai', what, units, inTok, outTok }]
};

let db = null;

export function load() {
  if (db) return db;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  try { db = { ...structuredClone(EMPTY), ...JSON.parse(fs.readFileSync(FILE, 'utf8')) }; }
  catch { db = structuredClone(EMPTY); }
  return db;
}

let timer = null;
export function save() {
  clearTimeout(timer);
  timer = setTimeout(flush, 200);
}
export function flush() {
  if (!db) return;
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db));
  fs.renameSync(tmp, FILE);
}

export const id = () => crypto.randomBytes(6).toString('hex');

export function logUsage(entry) {
  const d = load();
  d.usage.push({ ts: Date.now(), ...entry });
  if (d.usage.length > 20000) d.usage.splice(0, d.usage.length - 20000);
  save();
}
