// Картинки для слайдов: стоковые фото Pexels и генерация OpenAI. Ключи — только из окружения.
import fs from 'node:fs';
import path from 'node:path';
import { logUsage, id } from './store.js';
import { UserError } from './sc.js';

/* ---------- Стоковые фото: Pixabay (по умолчанию) или Pexels ---------- */
export const stockProvider = () => process.env.PIXABAY_API_KEY ? 'Pixabay' : process.env.PEXELS_API_KEY ? 'Pexels' : null;
// Результаты поиска храним сутки (требование Pixabay), заодно «Другое фото» не тратит запросы
const cache = new Map();
const DAY = 24 * 3600 * 1000;
export async function stockSearch(query, orientation = 'landscape') {
  const prov = stockProvider();
  if (!prov) throw new UserError('Не задан ключ стока (PIXABAY_API_KEY) — стоковые фото выключены', 500);
  const q = String(query || '').trim().slice(0, 100);
  if (!q) throw new UserError('Пустой запрос для поиска фото');
  const ck = prov + '|' + q + '|' + orientation;
  const hit = cache.get(ck);
  if (hit && Date.now() - hit.t < DAY) return hit.list;
  const list = prov === 'Pixabay' ? await pixabay(q, orientation) : await pexels(q, orientation);
  cache.set(ck, { t: Date.now(), list });
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  return list;
}
async function get(url, headers, name) {
  let r;
  try { r = await fetch(url, { headers, signal: AbortSignal.timeout(20000) }); }
  catch (e) { console.error(name + ': нет ответа', e?.cause?.code || e?.message); throw new UserError(name + ' не ответил. Попробуйте ещё раз', 502); }
  logUsage({ kind: 'stock', what: name, units: 1 });
  if (r.status === 401 || r.status === 403 || r.status === 400 && name === 'Pixabay') {
    const t = await r.text(); console.error(name, r.status, t.slice(0, 200));
    if (/key/i.test(t) || r.status !== 400) throw new UserError(name + ' отклонил ключ — проверьте его в .env', 502);
    throw new UserError(name + ': неверный запрос', 400);
  }
  if (r.status === 429) throw new UserError('Лимит ' + name + ' исчерпан. Подождите минуту', 503);
  if (!r.ok) { console.error(name, r.status, (await r.text()).slice(0, 200)); throw new UserError(name + ' вернул ошибку ' + r.status, 502); }
  return r.json();
}
async function pixabay(q, o) {
  const url = new URL('https://pixabay.com/api/');
  url.searchParams.set('key', process.env.PIXABAY_API_KEY); url.searchParams.set('q', q);
  url.searchParams.set('image_type', 'photo'); url.searchParams.set('per_page', '20'); url.searchParams.set('safesearch', 'true');
  if (o === 'landscape') url.searchParams.set('orientation', 'horizontal');
  if (o === 'portrait') url.searchParams.set('orientation', 'vertical');
  const j = await get(url, {}, 'Pixabay');
  return (j.hits || []).map(h => ({ url: h.largeImageURL, thumb: h.webformatURL, author: h.user, link: h.pageURL, alt: h.tags || '' })).filter(p => p.url);
}
async function pexels(q, o) {
  const url = new URL('https://api.pexels.com/v1/search');
  url.searchParams.set('query', q); url.searchParams.set('per_page', '15');
  if (['landscape', 'portrait', 'square'].includes(o)) url.searchParams.set('orientation', o);
  const j = await get(url, { Authorization: process.env.PEXELS_API_KEY }, 'Pexels');
  return (j.photos || []).map(p => ({ url: p.src?.large2x || p.src?.large, thumb: p.src?.medium, author: p.photographer, link: p.url, alt: p.alt || '' })).filter(p => p.url);
}
/** Выбранное фото скачиваем к себе: Pixabay запрещает постоянные ссылки на свои картинки */
const STOCK_HOSTS = /(^|\.)(pixabay\.com|pexels\.com)$/i;
export async function saveStock(url, mediaDir) {
  let u; try { u = new URL(url); } catch { throw new UserError('Неверная ссылка на фото'); }
  if (u.protocol !== 'https:' || !STOCK_HOSTS.test(u.hostname)) throw new UserError('Фото можно сохранять только со стока');
  const r = await fetch(u, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(30000) }).catch(() => null);
  if (!r?.ok) throw new UserError('Не удалось скачать фото со стока', 502);
  const type = (r.headers.get('content-type') || '').split(';')[0];
  const ext = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg';
  const name = id() + '.' + ext;
  fs.writeFileSync(path.join(mediaDir, name), Buffer.from(await r.arrayBuffer()));
  return { url: '/media/' + name };
}

/* ---------- OpenAI: генерация ---------- */
export async function generateImage({ prompt, orientation = 'landscape', bw = false, mediaDir }) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new UserError('Не задан OPENAI_API_KEY — генерация картинок выключена', 500);
  const p = String(prompt || '').trim().slice(0, 1500);
  if (!p) throw new UserError('Нет описания для картинки');
  const size = orientation === 'portrait' ? '1024x1536' : orientation === 'square' ? '1024x1024' : '1536x1024';
  const model = process.env.IMAGE_MODEL || 'gpt-image-1-mini';
  const body = {
    model, size, n: 1, quality: process.env.IMAGE_QUALITY || 'medium', output_format: 'jpeg',
    prompt: `${p}. Photorealistic editorial photo for an Instagram carousel, natural light, clean composition${bw ? ', black and white' : ''}. No text, no letters, no logos, no watermarks.`
  };
  let r;
  try {
    r = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST', headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(180000)
    });
  } catch (e) { console.error('OpenAI images: нет ответа', e?.cause?.code || e?.message); throw new UserError('Генератор картинок не ответил. Попробуйте ещё раз', 502); }
  const j = await r.json().catch(() => null);
  if (!r.ok) {
    console.error('OpenAI images', model, r.status, JSON.stringify(j?.error || j).slice(0, 300));
    if (r.status === 401) throw new UserError('OpenAI отклонил ключ — проверьте OPENAI_API_KEY', 502);
    if (r.status === 429) throw new UserError('OpenAI: лимит или закончились деньги на счёте — проверьте platform.openai.com', 503);
    if (r.status === 400 && /safety|moderation|content_policy/i.test(JSON.stringify(j))) throw new UserError('Генератор отказался рисовать эту сцену. Поправьте описание или возьмите сток', 400);
    if (r.status === 403 && /verif/i.test(JSON.stringify(j))) throw new UserError('OpenAI требует подтвердить организацию для этой модели (platform.openai.com → Settings → Organization)', 502);
    throw new UserError('Генератор картинок вернул ошибку ' + r.status, 502);
  }
  const b64 = j?.data?.[0]?.b64_json;
  if (!b64) throw new UserError('Генератор не вернул картинку', 502);
  logUsage({ kind: 'image', what: model, units: 1, inTok: j.usage?.input_tokens || 0, outTok: j.usage?.output_tokens || 0 });
  const name = id() + '.jpg';
  fs.writeFileSync(path.join(mediaDir, name), Buffer.from(b64, 'base64'));
  return { url: '/media/' + name };
}
