// Картинки для слайдов: стоковые фото Pexels и генерация OpenAI. Ключи — только из окружения.
import fs from 'node:fs';
import path from 'node:path';
import { logUsage, id } from './store.js';
import { UserError } from './sc.js';

/* ---------- Pexels ---------- */
const cache = new Map(); // запрос → результаты (на время работы сервера), чтобы «Другое фото» не тратило запросы
export async function stockSearch(query, orientation = 'landscape') {
  const key = process.env.PEXELS_API_KEY;
  if (!key) throw new UserError('Не задан PEXELS_API_KEY — стоковые фото выключены', 500);
  const q = String(query || '').trim().slice(0, 100);
  if (!q) throw new UserError('Пустой запрос для поиска фото');
  const ck = q + '|' + orientation;
  if (cache.has(ck)) return cache.get(ck);
  const url = new URL('https://api.pexels.com/v1/search');
  url.searchParams.set('query', q); url.searchParams.set('per_page', '15');
  if (['landscape', 'portrait', 'square'].includes(orientation)) url.searchParams.set('orientation', orientation);
  let r;
  try { r = await fetch(url, { headers: { Authorization: key }, signal: AbortSignal.timeout(20000) }); }
  catch (e) { console.error('Pexels: нет ответа', e?.cause?.code || e?.message); throw new UserError('Pexels не ответил. Попробуйте ещё раз', 502); }
  logUsage({ kind: 'stock', what: 'pexels', units: 1 });
  if (r.status === 401 || r.status === 403) throw new UserError('Pexels отклонил ключ — проверьте PEXELS_API_KEY', 502);
  if (r.status === 429) throw new UserError('Лимит Pexels исчерпан (200 запросов в час). Попробуйте позже', 503);
  if (!r.ok) { console.error('Pexels', r.status, (await r.text()).slice(0, 200)); throw new UserError('Pexels вернул ошибку ' + r.status, 502); }
  const j = await r.json();
  const list = (j.photos || []).map(p => ({ url: p.src?.large2x || p.src?.large, thumb: p.src?.medium, author: p.photographer, link: p.url, alt: p.alt || '' })).filter(p => p.url);
  cache.set(ck, list);
  if (cache.size > 300) cache.delete(cache.keys().next().value);
  return list;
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
