// Отправка каруселей в Telegram через Bot API. Токен — только из окружения (TELEGRAM_BOT_TOKEN).
import { logUsage } from './store.js';
import { UserError } from './sc.js';

const token = () => process.env.TELEGRAM_BOT_TOKEN || '';
export const configured = () => !!token();

async function call(method, body) {
  if (!token()) throw new UserError('Не задан TELEGRAM_BOT_TOKEN — добавьте токен бота в .env', 500);
  const isForm = body instanceof FormData;
  let r;
  try {
    r = await fetch(`${process.env.TELEGRAM_API || 'https://api.telegram.org'}/bot${token()}/${method}`, {
      method: 'POST', body: isForm ? body : JSON.stringify(body || {}),
      headers: isForm ? undefined : { 'content-type': 'application/json' },
      signal: AbortSignal.timeout(120000)
    });
  } catch (e) {
    console.error('Telegram: нет ответа', method, e?.cause?.code || e?.message);
    throw new UserError('Telegram не ответил. Проверьте интернет на Mac и попробуйте ещё раз', 502);
  }
  const j = await r.json().catch(() => null);
  if (!j?.ok && j?.parameters?.migrate_to_chat_id) {
    const e = new UserError('Группа стала супергруппой', 400); e.migrateTo = j.parameters.migrate_to_chat_id; throw e;
  }
  if (!j?.ok) {
    const d = j?.description || 'HTTP ' + r.status;
    console.error('Telegram', method, r.status, d);
    if (r.status === 401 || r.status === 404) throw new UserError('Telegram не принял токен бота — проверьте TELEGRAM_BOT_TOKEN', 502);
    if (r.status === 409) throw new UserError('У этого бота уже работает другая программа (webhook). Создайте отдельного бота для «Каруселей»', 502);
    if (r.status === 403) throw new UserError('Бот не может писать в этот чат — добавьте бота в группу (или нажмите «Start» в боте)', 400);
    if (r.status === 400 && /chat not found/i.test(d)) throw new UserError('Telegram не нашёл группу — проверьте TELEGRAM_CHAT_ID и что бот добавлен в группу', 400);
    if (r.status === 429) throw new UserError('Telegram просит подождать — попробуйте через минуту', 503);
    throw new UserError('Telegram: ' + d, 502);
  }
  return j.result;
}

let me = null;
export async function bot() { me ||= await call('getMe'); return me; }

/** Куда отправлять: TELEGRAM_CHAT_ID из .env, иначе найденная группа (куда добавили бота), иначе личка после «Start» */
export async function findTarget() {
  const ups = await call('getUpdates', { limit: 100, allowed_updates: ['message', 'my_chat_member'] });
  let found = null;
  for (const u of ups) {
    const mc = u.my_chat_member;
    if (mc && ['group', 'supergroup'].includes(mc.chat.type)) {
      found = ['member', 'administrator'].includes(mc.new_chat_member?.status) ? { chatId: mc.chat.id, title: mc.chat.title, type: 'group' } : (found?.chatId === mc.chat.id ? null : found);
    }
    const m = u.message;
    if (m?.migrate_to_chat_id && found?.chatId === m.chat.id) found = { ...found, chatId: m.migrate_to_chat_id };
    if (m && ['group', 'supergroup'].includes(m.chat.type) && !found) found = { chatId: m.chat.id, title: m.chat.title, type: 'group' };
    if (m?.chat?.type === 'private' && /^\/start\b/.test(m.text || '') && !found) found = { chatId: m.chat.id, title: [m.chat.first_name, m.chat.last_name].filter(Boolean).join(' '), type: 'private' };
  }
  return found;
}
export async function chatInfo(chatId) {
  const c = await call('getChat', { chat_id: chatId });
  return { chatId: c.id, title: c.title || [c.first_name, c.last_name].filter(Boolean).join(' ') || c.username || String(c.id), type: c.type === 'private' ? 'private' : 'group' };
}

/** Делит слайды на альбомы: в альбоме 2–10 файлов, поровну, чтобы не было альбома из одного */
function chunks(n) {
  if (n <= 10) return [n];
  const k = Math.ceil(n / 10), base = Math.floor(n / k), extra = n % k;
  return Array.from({ length: k }, (_, i) => base + (i < extra ? 1 : 0));
}

/** pngs: [{name, buf}], asFiles: true — без сжатия (документами) */
export async function sendCarousel({ chatId, pngs, asFiles, caption, header }) {
  const type = asFiles ? 'document' : 'photo';
  if (header) await call('sendMessage', { chat_id: chatId, text: header });
  let i = 0;
  for (const size of chunks(pngs.length)) {
    const part = pngs.slice(i, i + size); i += size;
    const fd = new FormData();
    fd.append('chat_id', String(chatId));
    if (part.length === 1) {
      fd.append(type, new Blob([part[0].buf], { type: 'image/png' }), part[0].name);
      await call(asFiles ? 'sendDocument' : 'sendPhoto', fd);
    } else {
      fd.append('media', JSON.stringify(part.map((_, k) => ({ type, media: `attach://f${k}` }))));
      part.forEach((p, k) => fd.append(`f${k}`, new Blob([p.buf], { type: 'image/png' }), p.name));
      await call('sendMediaGroup', fd);
    }
  }
  const text = String(caption || '').trim();
  if (text) for (let p = 0; p < text.length; p += 4000) await call('sendMessage', { chat_id: chatId, text: text.slice(p, p + 4000) });
  logUsage({ kind: 'telegram', what: type, units: pngs.length });
}
