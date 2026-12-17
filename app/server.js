// «Карусели» — MVP. Один пользователь, вход по секретной ссылке.
import express from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import JSZip from 'jszip';
import { load, save, flush, id, logUsage } from './lib/store.js';
import * as realSc from './lib/sc.js';
import * as realAi from './lib/ai.js';
import * as mock from './lib/mock.js';
import { FONTS } from './lib/fonts.js';
import { renderSlides, closeRenderer } from './lib/render.js';
import * as realPhotos from './lib/photos.js';
import * as tg from './lib/tg.js';

const { UserError, normHandle } = realSc;
const MOCK = process.env.MOCK === '1';
const sc = MOCK ? mock.sc : realSc;
const ai = MOCK ? mock.ai : realAi;
const photos = MOCK ? mock.photos : realPhotos;
const PORT = +process.env.PORT || 3000;
const TOKEN = process.env.ACCESS_TOKEN || '';
const DATA_DIR = process.env.DATA_DIR || path.resolve('data');
const MEDIA_DIR = path.join(DATA_DIR, 'media');
fs.mkdirSync(MEDIA_DIR, { recursive: true });
if (!TOKEN) { console.error('Задайте ACCESS_TOKEN (длинная случайная строка) в .env'); process.exit(1); }

const db = load();
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 12 * 1024 * 1024, files: 20 } });
const ah = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/* ---------- вход по ссылке с ключом ---------- */
const COOKIE = 'cr_k';
const sig = crypto.createHash('sha256').update('carousels:' + TOKEN).digest('hex');
const cookieOf = req => Object.fromEntries((req.headers.cookie || '').split(';').map(c => c.trim().split('=')).filter(x => x[0]))[COOKIE];
app.use((req, res, next) => {
  if (req.query.k) {
    if (req.query.k === TOKEN) {
      res.setHeader('Set-Cookie', `${COOKIE}=${sig}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${req.secure ? '; Secure' : ''}`);
      return res.redirect('/');
    }
    return res.status(403).send(page('Ключ не подошёл', 'Проверьте ссылку для входа.'));
  }
  if (cookieOf(req) === sig || req.path === '/health') return next();
  if (req.path.startsWith('/api/')) return res.status(401).json({ error: 'Нужно войти по ссылке с ключом' });
  res.status(401).send(page('Нужен вход', 'Откройте сервис по своей ссылке с ключом — её выдаёт администратор.'));
});
function page(h, p) {
  return `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Карусели</title><body style="font:16px system-ui;display:flex;min-height:90vh;align-items:center;justify-content:center;text-align:center;background:#F3F2EF;color:#16151A"><div><h1 style="font-size:22px">${h}</h1><p style="color:#5E5C64">${p}</p></div>`;
}
app.get('/health', (req, res) => res.json({ ok: true, mock: MOCK }));
// журнал запросов к API: метод, путь, статус, время, текст ошибки — для диагностики
app.use('/api', (req, res, next) => {
  const t = Date.now();
  res.on('finish', () => console.log(`${new Date().toISOString()} ${req.method} ${req.baseUrl}${req.path} ${res.statusCode} ${Date.now() - t}ms${res.locals.err ? ' — ' + res.locals.err : ''}`));
  next();
});

/* ---------- статика ---------- */
const NM = path.resolve('node_modules');
app.use('/fonts', express.static(path.join(NM, '@fontsource'), { maxAge: '30d', immutable: true }));
app.use('/vendor/jszip.min.js', (req, res) => res.sendFile(path.join(NM, 'jszip/dist/jszip.min.js')));
const fontsCss = FONTS.flatMap(f => {
  const dir = path.join(NM, '@fontsource', f.pkg);
  return ['400', '500', '600', '700', '800', '400-italic'].filter(w => fs.existsSync(path.join(dir, w + '.css'))).map(w => `@import url('/fonts/${f.pkg}/${w}.css');`);
}).join('\n');
app.get('/fonts.css', (req, res) => res.type('css').set('Cache-Control', 'public, max-age=86400').send(fontsCss));
app.use('/media', express.static(MEDIA_DIR, { maxAge: '365d', immutable: true }));
app.use(express.static(path.resolve('public'), { index: 'index.html' }));
app.use(express.json({ limit: '2mb' }));

/* Картинки Instagram через свой сервер: CDN не отдаёт их в чужой браузер и в рендер */
const IMG_HOSTS = /(^|\.)(cdninstagram\.com|fbcdn\.net|pexels\.com|pixabay\.com)$/i;
app.get('/api/img', ah(async (req, res) => {
  let u; try { u = new URL(String(req.query.u)); } catch { return res.sendStatus(400); }
  if (u.protocol !== 'https:' || !IMG_HOSTS.test(u.hostname)) return res.sendStatus(400);
  const r = await fetch(u, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(20000) }).catch(() => null);
  if (!r?.ok) return res.sendStatus(404);
  res.set('Content-Type', r.headers.get('content-type') || 'image/jpeg').set('Cache-Control', 'private, max-age=86400');
  res.send(Buffer.from(await r.arrayBuffer()));
}));
const px = u => u ? '/api/img?u=' + encodeURIComponent(u) : null;

/* Загрузка своих фото для слайдов (хранятся на сервере, чтобы попасть в экспорт) */
app.post('/api/media', upload.single('file'), ah(async (req, res) => {
  const f = req.file;
  if (!f || !/^image\/(jpeg|png|webp|gif)$/.test(f.mimetype)) throw new UserError('Нужна картинка JPG, PNG или WebP');
  const name = id() + '.' + ({ 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' }[f.mimetype] || 'jpg');
  fs.writeFileSync(path.join(MEDIA_DIR, name), f.buffer);
  res.json({ url: '/media/' + name });
}));

/* ---------- источник: ссылка или скриншоты → картинки для vision ---------- */
async function readSource(req, maxImgs, opts = {}) {
  const url = String(req.body?.url || '').trim();
  if (url) {
    if (!/instagram\.com\/(p|reel|reels)\/[\w-]+/i.test(url)) throw new UserError('Нужна ссылка вида instagram.com/p/…');
    const post = await sc.getPost(url);
    const images = [];
    for (const u of post.images.slice(0, maxImgs)) {
      try { const { buf, type } = await realAi.fetchImage(u); images.push(realAi.imgBlock(buf, type)); } catch { /* пропускаем битую картинку */ }
    }
    // видео: расшифровываем речь, иначе карусель собирается только из короткой подписи
    const transcript = post.isVideo && opts.transcribe ? await sc.getTranscript(url) : '';
    if (!images.length && !post.caption && !transcript) throw new UserError('В посте нет ни картинок, ни подписи, ни речи');
    return { via: 'link', url, author: post.author, caption: post.caption, alts: post.alts, images, thumbs: post.images.slice(0, 3).map(px), count: post.images.length, isVideo: post.isVideo, transcript, duration: post.duration };
  }
  const files = req.files || [];
  if (!files.length) throw new UserError('Пришлите ссылку на пост или скриншоты');
  const bad = files.find(f => !/^image\//.test(f.mimetype));
  if (bad) throw new UserError('Скриншоты должны быть картинками (JPG, PNG, HEIC не поддерживается)');
  return { via: 'shots', images: files.slice(0, maxImgs).map(f => realAi.imgBlock(f.buffer, f.mimetype)), caption: '', alts: [], thumbs: [], count: files.length };
}

/* ---------- 1. Профиль ---------- */
app.get('/api/fonts', (req, res) => res.json(FONTS.map(f => ({ name: f.name, css: f.css, kind: f.kind }))));
app.get('/api/profile', (req, res) => res.json(db.profile || null));
app.post('/api/profile/lookup', ah(async (req, res) => {
  const nick = normHandle(req.body.nick);
  if (!nick) throw new UserError('Введите ник');
  const p = await sc.getProfile(nick);
  if (p.isPrivate) throw new UserError('Аккаунт закрыт — анализ возможен только для открытых');
  res.json({ nick: p.nick, fullName: p.fullName, pic: px(p.pic), followers: p.followers });
}));
app.post('/api/profile/analyze', ah(async (req, res) => {
  const nick = normHandle(req.body.nick);
  const p = await sc.getProfile(nick);
  const r = await ai.analyzeProfile(p, req.body.topic);
  const { adds, tips, topic, ...cards } = r;
  db.profile = { nick: p.nick, fullName: p.fullName, pic: px(p.pic), followers: p.followers, topic: req.body.topic || topic, img: db.profile?.img || null, cards, adds, tips, analyzed: Date.now() };
  save(); res.json(db.profile);
}));
app.put('/api/profile', (req, res) => {
  if (!db.profile) db.profile = { nick: '', cards: {}, adds: [], tips: [] };
  const b = req.body || {};
  if (typeof b.topic === 'string') db.profile.topic = b.topic.slice(0, 200);
  if (b.cards && typeof b.cards === 'object') for (const k of ['me', 'about', 'who', 'why', 'how', 'det']) if (typeof b.cards[k] === 'string') db.profile.cards[k] = b.cards[k].slice(0, 2000);
  if (Array.isArray(b.adds)) db.profile.adds = b.adds.filter(x => x === 'me' || x === 'det');
  if (typeof b.img === 'string' && /^\/media\/[\w.]+$/.test(b.img)) db.profile.img = b.img;
  save(); res.json(db.profile);
});
app.delete('/api/profile', (req, res) => { db.profile = null; save(); res.json({ ok: true }); });

/* ---------- 2. Рерайт: забрать текст ---------- */
app.post('/api/post/parse', upload.array('files', 20), ah(async (req, res) => {
  const s = await readSource(req, 20, { transcribe: true });
  const r = await ai.extractPost(s);
  const slides = (r.slides || []).filter(x => (x.a || x.b || x.c));
  if (!slides.length) throw new UserError('Не нашёл текста в посте. Попробуйте скриншоты');
  res.json({ via: s.via, url: s.url || '', author: s.author || '', caption: s.caption || '', thumbs: s.thumbs, count: s.count, meaning: r.meaning, slides, isVideo: !!s.isVideo, transcribed: !!s.transcript, duration: s.duration || null });
}));

/* ---------- 3. Шаблоны ---------- */
app.get('/api/templates', (req, res) => res.json(db.templates));
app.post('/api/templates/parse', upload.array('files', 6), ah(async (req, res) => {
  const s = await readSource(req, 6);
  if (!s.images.length) throw new UserError('Для шаблона нужны картинки слайдов');
  const t = await ai.extractTemplate(s);
  res.json({ ...t, via: s.via, thumbs: s.thumbs });
}));
const cleanV = v => {
  const hex = (x, d) => /^#[0-9a-f]{6}$/i.test(x || '') ? x : d;
  const f = n => FONTS.find(x => x.name === n) || FONTS[0];
  const num = (x, a, b, d) => Number.isFinite(+x) ? Math.min(b, Math.max(a, +x)) : d;
  return {
    bg: hex(v.bg, '#FFFFFF'), ink: hex(v.ink, '#16151A'), mk: hex(v.mk, '#F2C27B'), acc: hex(v.acc, '#C8440F'),
    fn: f(v.fn).name, font: f(v.fn).css, w: [400, 500, 600, 700, 800].includes(+v.w) ? +v.w : 700, upper: !!v.upper,
    hs: num(v.hs, 11, 40, 24), bfn: f(v.bfn).name, bfont: f(v.bfn).css, bs: num(v.bs, 7, 17, 12.5), pad: num(v.pad, 8, 45, 20),
    align: v.align === 'left' ? 'left' : 'center', ms: ['marker', 'color', 'italic'].includes(v.ms) ? v.ms : 'marker',
    pf: v.pf === 'color' ? 'color' : 'bw', shape: ['frame', 'rounded', 'round', 'full'].includes(v.shape) ? v.shape : 'frame'
  };
};
app.post('/api/templates', (req, res) => {
  const b = req.body || {};
  const n = String(b.n || '').trim().slice(0, 60);
  if (!n) throw new UserError('Назовите шаблон');
  const t = { id: id(), n, d: String(b.d || '').slice(0, 80), th: 'cus', v: cleanV(b.v || {}), spec: b.spec || {}, created: Date.now() };
  db.templates.push(t); save(); res.json(t);
});
app.put('/api/templates/:id', (req, res) => {
  const t = db.templates.find(x => x.id === req.params.id);
  if (!t) return res.status(404).json({ error: 'Шаблон не найден' });
  if (req.body.n) t.n = String(req.body.n).trim().slice(0, 60);
  if (req.body.v) t.v = cleanV(req.body.v);
  save(); res.json(t);
});
app.delete('/api/templates/:id', (req, res) => { db.templates = db.templates.filter(x => x.id !== req.params.id); save(); res.json({ ok: true }); });

/* ---------- 4. Сборка ---------- */
const TONE_OK = ['Мой стиль', 'Экспертный', 'Простой', 'Дерзкий'];
app.post('/api/carousel/build', ah(async (req, res) => {
  const { src, meaning, caption, tone, series } = req.body || {};
  if (!Array.isArray(src) || !src.length) throw new UserError('Сначала заберите текст поста на шаге 1');
  const count = Math.min(12, Math.max(3, +req.body.count || 7));
  const t = TONE_OK.includes(tone) ? tone : 'Экспертный';
  const r = await ai.buildCarousel({ src: src.slice(0, 20), meaning, caption, tone: t, count, profile: t === 'Мой стиль' ? db.profile : null, series });
  res.json(r);
}));
app.post('/api/carousel/redo', ah(async (req, res) => {
  const { slides, scope, tone, meaning } = req.body || {};
  if (!Array.isArray(slides) || !slides.length) throw new UserError('Нет слайдов');
  const r = await ai.redoCarousel({ slides: slides.slice(0, 20), scope: scope === 'heads' ? 'heads' : 'text', tone, meaning, profile: tone === 'Мой стиль' ? db.profile : null });
  res.json(r);
}));
app.post('/api/carousel/variant', ah(async (req, res) => {
  const { slide, tone, meaning } = req.body || {};
  if (!slide) throw new UserError('Нет слайда');
  res.json(await ai.headVariants({ slide, tone, meaning }));
}));

/* ---------- Фото для слайдов: сток и генерация ---------- */
const ORI = ['landscape', 'portrait', 'square'];
app.post('/api/photos/plan', ah(async (req, res) => {
  const { slides, meaning } = req.body || {};
  if (!Array.isArray(slides) || !slides.length) throw new UserError('Нет слайдов');
  res.json(await ai.photoPlan({ slides: slides.slice(0, 20), meaning }));
}));
app.post('/api/photos/stock', ah(async (req, res) => {
  const list = await photos.stockSearch(req.body?.q, ORI.includes(req.body?.o) ? req.body.o : 'landscape');
  // url — оригинал (для сохранения), thumb — превью через свой сервер
  res.json({ provider: photos.stockProvider(), photos: list.map(p => ({ ...p, thumb: MOCK ? p.thumb : px(p.thumb) })) });
}));
app.post('/api/photos/save', ah(async (req, res) => res.json(await photos.saveStock(String(req.body?.url || ''), MEDIA_DIR))));
app.post('/api/photos/gen', ah(async (req, res) => {
  res.json(await photos.generateImage({ prompt: req.body?.prompt, orientation: ORI.includes(req.body?.o) ? req.body.o : 'landscape', bw: !!req.body?.bw, mediaDir: MEDIA_DIR }));
}));
app.get('/api/photos/status', (req, res) => res.json({ stock: !!photos.stockProvider(), provider: photos.stockProvider(), ai: MOCK || !!process.env.OPENAI_API_KEY }));

/* ---------- 5. Экспорт PNG ---------- */
async function renderBody(body) {
  const { slides, tpl, series, nick, mk, only } = body || {};
  if (!Array.isArray(slides) || !slides.length || !tpl?.th) throw new UserError('Нечего экспортировать');
  const okImg = u => !u || /^\/(media\/[\w.]+|api\/img\?u=|demo-photo\.svg)/.test(u);
  if (slides.some(s => !okImg(s.img) || !okImg(s.img2))) throw new UserError('Фото слайдов должны быть загружены в сервис');
  const list = only != null ? [{ ...slides[only], __i: +only }] : slides;
  let pngs;
  try {
    pngs = await renderSlides({
      base: `http://127.0.0.1:${PORT}`, cookie: { name: COOKIE, value: sig }, slides: list,
      tpl: tpl.th === 'cus' ? { th: 'cus', v: cleanV(tpl.v || {}) } : { th: String(tpl.th).replace(/\W/g, '') },
      o: { series, nick, mk, total: slides.length }
    });
  } catch (e) {
    console.error('render', e);
    throw new UserError('Не удалось нарисовать слайды. Попробуйте ещё раз', 500);
  }
  logUsage({ kind: 'render', what: 'png', units: pngs.length });
  return pngs.map((buf, i) => ({ name: `slide-${String((list[i].__i ?? i) + 1).padStart(2, '0')}.png`, buf }));
}
app.post('/api/export', ah(async (req, res) => {
  const files = await renderBody(req.body);
  const pngs = files.map(f => f.buf), list = files;
  if (req.query.format === 'zip') {
    const zip = new JSZip();
    files.forEach(f => zip.file(f.name, f.buf));
    if (req.body.caption) zip.file('caption.txt', req.body.caption);
    const buf = await zip.generateAsync({ type: 'nodebuffer' });
    return res.type('application/zip').set('Content-Disposition', 'attachment; filename="carousel.zip"').send(buf);
  }
  res.json({ files: files.map(f => ({ name: f.name, data: f.buf.toString('base64') })) });
}));

/* ---------- Telegram: бот и группа задаются в .env, в интерфейсе — только кнопка «Отправить» ---------- */
async function tgTarget(detect) {
  if (MOCK) return { chatId: 1, title: 'Карусели · тест', type: 'group' };
  const envId = (process.env.TELEGRAM_CHAT_ID || '').trim();
  if (envId) {
    if (db.telegram?.chatId == envId && db.telegram?.title) return db.telegram;
    try { db.telegram = await tg.chatInfo(envId); } catch (e) { if (detect) throw e; db.telegram = { chatId: envId, title: '', type: 'group' }; }
    save(); return db.telegram;
  }
  if (db.telegram?.chatId) return db.telegram;
  if (!detect) return null;
  const t = await tg.findTarget();
  if (!t) throw new UserError(`Добавьте бота @${(await tg.bot()).username} в группу (или укажите TELEGRAM_CHAT_ID в .env) и попробуйте снова`, 400);
  db.telegram = t; save(); return t;
}
app.get('/api/telegram', ah(async (req, res) => {
  const ok = MOCK || tg.configured();
  if (!ok) return res.json({ configured: false });
  const b = MOCK ? { username: 'karuseli_demo_bot' } : await tg.bot().catch(() => null);
  const t = await tgTarget(false).catch(() => null);
  res.json({ configured: true, bot: b?.username || null, target: t ? { title: t.title, type: t.type } : null });
}));
app.post('/api/telegram/send', ah(async (req, res) => {
  if (!MOCK && !tg.configured()) throw new UserError('Не задан TELEGRAM_BOT_TOKEN — добавьте токен бота в .env');
  const t = await tgTarget(true);
  const files = await renderBody({ ...req.body, only: req.body.only ?? null });
  const header = req.body.title ? `Новая карусель: ${String(req.body.title).slice(0, 200)}` : '';
  if (!MOCK) {
    const send = chatId => tg.sendCarousel({ chatId, pngs: files, asFiles: !!req.body.asFiles, caption: req.body.caption, header });
    try { await send(t.chatId); }
    catch (e) { if (!e.migrateTo) throw e; db.telegram = { ...t, chatId: e.migrateTo }; save(); await send(e.migrateTo); }
  }
  res.json({ ok: true, sent: files.length, to: t.title });
}));
app.delete('/api/telegram', (req, res) => { db.telegram = null; save(); res.json({ ok: true }); });

/* ---------- 6. Парсер: отслеживание аккаунтов ---------- */
function median(a) { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; }
function feed() {
  const out = [];
  for (const t of db.tracked) {
    const posts = db.posts[t.nick] || [];
    const er = p => p.likes + p.comments * 3;
    const med = median(posts.map(er)) || 1;
    for (const p of posts) out.push({ ...p, nick: t.nick, thumb: px(p.thumb), score: +(er(p) / med).toFixed(1), viral: posts.length >= 4 && er(p) >= med * 2 });
  }
  return out;
}
async function refresh(nick) {
  const t = db.tracked.find(x => x.nick === nick);
  if (!t) return;
  try {
    const posts = await sc.getUserPosts(nick);
    const old = new Map((db.posts[nick] || []).map(p => [p.code, p]));
    for (const p of posts) old.set(p.code, p);
    db.posts[nick] = [...old.values()].sort((a, b) => (b.takenAt || 0) - (a.takenAt || 0)).slice(0, 60);
    t.lastFetch = Date.now(); t.error = null;
  } catch (e) { t.error = e.user ? e.message : 'Ошибка сбора'; }
  save();
}
app.get('/api/tracked', (req, res) => res.json({ tracked: db.tracked, feed: feed() }));
app.post('/api/tracked', ah(async (req, res) => {
  const nick = normHandle(req.body.nick);
  if (!nick || !/^[\w.]{1,30}$/.test(nick)) throw new UserError('Введите ник или ссылку на профиль');
  if (!db.tracked.some(t => t.nick === nick)) {
    if (db.tracked.length >= 50) throw new UserError('Можно отслеживать до 50 аккаунтов');
    db.tracked.push({ nick, added: Date.now(), lastFetch: null, error: null });
    await refresh(nick);
  }
  res.json({ tracked: db.tracked, feed: feed() });
}));
app.delete('/api/tracked/:nick', (req, res) => {
  db.tracked = db.tracked.filter(t => t.nick !== req.params.nick); delete db.posts[req.params.nick]; save();
  res.json({ tracked: db.tracked, feed: feed() });
});
let refreshing = false;
async function refreshAll() {
  if (refreshing) return; refreshing = true;
  try { for (const t of [...db.tracked]) await refresh(t.nick); } finally { refreshing = false; }
}
app.post('/api/tracked/refresh', ah(async (req, res) => { await refreshAll(); res.json({ tracked: db.tracked, feed: feed() }); }));
const HOURS = Math.max(1, +process.env.PARSER_EVERY_HOURS || 12);
setInterval(refreshAll, HOURS * 3600 * 1000).unref();

/* ---------- расходы ---------- */
app.get('/api/usage', (req, res) => {
  const since = Date.now() - (+req.query.days || 30) * 86400000;
  const u = db.usage.filter(x => x.ts >= since);
  const ai = u.filter(x => x.kind === 'ai');
  res.json({
    days: +req.query.days || 30,
    parserRequests: u.filter(x => x.kind === 'parser').length,
    aiCalls: ai.length, inTokens: ai.reduce((a, x) => a + (x.inTok || 0), 0), outTokens: ai.reduce((a, x) => a + (x.outTok || 0), 0),
    carousels: ai.filter(x => x.what === 'build').length,
    pngs: u.filter(x => x.kind === 'render').reduce((a, x) => a + (x.units || 0), 0),
    stockRequests: u.filter(x => x.kind === 'stock').length,
    aiImages: u.filter(x => x.kind === 'image').length
  });
});

/* ---------- ошибки ---------- */
app.use('/api', (req, res) => res.status(404).json({ error: 'Нет такого адреса' }));
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'Файл больше 12 МБ' : 'До 20 скриншотов за раз' });
  res.locals.err = err.message;
  if (err.user) return res.status(err.status || 400).json({ error: err.message });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Слишком большой запрос' });
  console.error(err);
  res.status(500).json({ error: 'Что-то пошло не так на сервере. Попробуйте ещё раз' });
});

process.on('unhandledRejection', e => console.error('unhandledRejection', e));
process.on('uncaughtException', e => console.error('uncaughtException', e));
console.log('Ключи:', 'ScrapeCreators', process.env.SCRAPECREATORS_API_KEY ? 'есть' : 'НЕТ', '· Claude', process.env.ANTHROPIC_API_KEY ? 'есть' : 'НЕТ', '· Сток', realPhotos.stockProvider() || 'нет', '· OpenAI', process.env.OPENAI_API_KEY ? 'есть' : 'нет', '· Telegram', tg.configured() ? 'бот есть' + (process.env.TELEGRAM_CHAT_ID ? ', группа задана' : ', группа — автопоиск') : 'нет', '· модель', process.env.CLAUDE_MODEL || 'claude-sonnet-5-5');
const server = app.listen(PORT, () => console.log(`Карусели: http://localhost:${PORT}/?k=<ACCESS_TOKEN>${MOCK ? '  (демо-режим MOCK=1)' : ''}`));
const stop = async () => { flush(); await closeRenderer(); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); };
process.on('SIGTERM', stop); process.on('SIGINT', stop);
