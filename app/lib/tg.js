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
  if (!j?.ok) {
    const d = j?.description || 'HTTP ' + r.status;
    console.error('Telegram', method, r.status, d);
    if (r.status === 401 || r.status === 404) throw new UserError('Telegram не принял токен бота — проверьте TELEGRAM_BOT_TOKEN', 502);
    if (r.status === 409) throw new UserError('У этого бота уже работает другая программа (webhook). Создайте отдельного бота для «Каруселей»', 502);
    if (r.status === 403) throw new UserError('Бот не может написать вам — откройте бота и нажмите «Start» (или разблокируйте его)', 400);
    if (r.status === 429) throw new UserError('Telegram просит подождать — попробуйте через минуту', 503);
    throw new UserError('Telegram: ' + d, 502);
  }
  return j.result;
}

let me = null;
export async function bot() { me ||= await call('getMe'); return me; }

/** Находит чат, где владелец нажал «Start», и запоминает его */
export async function connect() {
  const b = await bot();
  const ups = await call('getUpdates', { limit: 100, allowed_updates: ['message'] });
  const msg = [...ups].reverse().map(u => u.message).find(m => m?.chat?.type === 'private' && /^\/start\b/.test(m.text || ''));
  if (!msg) throw new UserError(`Откройте бота @${b.username}, нажмите «Start» и затем снова «Подключить»`, 400);
  const last = ups[ups.length - 1]?.update_id;
  if (last != null) await call('getUpdates', { offset: last + 1, limit: 1 }).catch(() => {}); // помечаем прочитанными
  await call('sendMessage', { chat_id: msg.chat.id, text: 'Готово! Сюда будут приходить ваши карусели.' });
  return { chatId: msg.chat.id, name: [msg.chat.first_name, msg.chat.last_name].filter(Boolean).join(' ') || msg.chat.username || '', bot: b.username, connected: Date.now() };
}

/** Делит слайды на альбомы: в альбоме 2–10 файлов, поровну, чтобы не было альбома из одного */
function chunks(n) {
  if (n <= 10) return [n];
  const k = Math.ceil(n / 10), base = Math.floor(n / k), extra = n % k;
  return Array.from({ length: k }, (_, i) => base + (i < extra ? 1 : 0));
}

/** pngs: [{name, buf}], asFiles: true — без сжатия (документами) */
export async function sendCarousel({ chatId, pngs, asFiles, caption }) {
  const type = asFiles ? 'document' : 'photo';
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
