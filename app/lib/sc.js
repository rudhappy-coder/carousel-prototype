// Клиент ScrapeCreators (парсер Instagram). Ключ — только из переменной окружения.
import { logUsage } from './store.js';

const BASE = 'https://api.scrapecreators.com';

export class UserError extends Error {
  constructor(msg, status = 400) { super(msg); this.status = status; this.user = true; }
}

async function call(pathname, params) {
  const key = process.env.SCRAPECREATORS_API_KEY;
  if (!key) throw new UserError('На сервере не задан ключ SCRAPECREATORS_API_KEY', 500);
  const url = new URL(pathname, BASE);
  for (const [k, v] of Object.entries(params)) if (v != null) url.searchParams.set(k, v);
  let res;
  try {
    res = await fetch(url, { headers: { 'x-api-key': key }, signal: AbortSignal.timeout(60000) });
  } catch (e) {
    console.error('ScrapeCreators: нет ответа', pathname, e?.cause?.code || e?.message);
    throw new UserError('Парсер Instagram не ответил. Попробуйте ещё раз через минуту', 502);
  }
  logUsage({ kind: 'parser', what: pathname, units: 1 });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = null; }
  if (!res.ok || !json || json.success === false) console.error('ScrapeCreators', pathname, res.status, text.slice(0, 300));
  if (res.status === 401 || res.status === 403) throw new UserError('Парсер Instagram отклонил ключ — проверьте SCRAPECREATORS_API_KEY', 502);
  if (res.status === 402) throw new UserError('На счёте ScrapeCreators закончились кредиты', 502);
  if (res.status === 404) throw new UserError('Пост или аккаунт не найден. Он закрытый или ссылка неверная', 404);
  if (!res.ok || !json) throw new UserError(`Парсер Instagram вернул ошибку (${res.status})`, 502);
  if (json.success === false) throw new UserError(json.message || json.error || 'Парсер Instagram не смог прочитать данные', 502);
  return json;
}

export function normHandle(s) {
  return String(s || '').trim()
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, '')
    .replace(/^@/, '').replace(/[/?#].*$/, '').toLowerCase();
}

const firstUrl = c => c?.image_versions2?.candidates?.[0]?.url || c?.display_url || c?.thumbnail_url || null;

/** Пост по ссылке: текст подписи, автор, картинки слайдов. */
export async function getPost(url) {
  const j = await call('/v1/instagram/post', { url, trim: 'false' });
  const m = j?.data?.xdt_shortcode_media || j?.xdt_shortcode_media || j?.data?.shortcode_media || j?.data;
  if (!m || typeof m !== 'object') throw new UserError('Не удалось прочитать пост по ссылке', 502);
  const kids = m.edge_sidecar_to_children?.edges?.map(e => e.node) || [];
  const nodes = kids.length ? kids : [m];
  return {
    author: m.owner?.username || '',
    caption: m.edge_media_to_caption?.edges?.[0]?.node?.text || '',
    likes: m.edge_media_preview_like?.count ?? m.edge_liked_by?.count ?? null,
    comments: m.edge_media_to_parent_comment?.count ?? m.edge_media_to_comment?.count ?? null,
    images: nodes.filter(n => !n.is_video || n.display_url).map(n => n.display_url).filter(Boolean).slice(0, 20),
    alts: nodes.map(n => n.accessibility_caption || '').slice(0, 20),
    isVideo: !kids.length && !!m.is_video,
    duration: m.video_duration || null
  };
}

/** Профиль: аватар, био, последние посты с подписями. */
export async function getProfile(handle) {
  const j = await call('/v1/instagram/profile', { handle: normHandle(handle) });
  const u = j?.data?.user || j?.user;
  if (!u) throw new UserError('Аккаунт не найден', 404);
  const posts = (u.edge_owner_to_timeline_media?.edges || []).map(e => e.node).map(n => ({
    code: n.shortcode,
    caption: n.edge_media_to_caption?.edges?.[0]?.node?.text || '',
    likes: n.edge_liked_by?.count ?? n.edge_media_preview_like?.count ?? 0,
    comments: n.edge_media_to_comment?.count ?? 0
  }));
  return {
    nick: u.username || normHandle(handle),
    fullName: u.full_name || '',
    bio: u.biography || '',
    followers: u.edge_followed_by?.count ?? null,
    pic: u.profile_pic_url_hd || u.profile_pic_url || null,
    isPrivate: !!u.is_private,
    posts
  };
}

/** Последние посты аккаунта для парсера (одна страница, ~12 постов). */
export async function getUserPosts(handle) {
  const j = await call('/v2/instagram/user/posts', { handle: normHandle(handle) });
  const items = j?.items || j?.data?.items || [];
  return items.map(it => {
    const car = it.carousel_media || [];
    const type = it.media_type === 8 || car.length ? 'carousel' : it.media_type === 2 ? 'video' : 'image';
    return {
      code: it.code || it.shortcode,
      url: `https://www.instagram.com/p/${it.code || it.shortcode}/`,
      caption: it.caption?.text || '',
      likes: it.like_count ?? 0,
      comments: it.comment_count ?? 0,
      plays: it.play_count ?? it.ig_play_count ?? it.view_count ?? null,
      takenAt: it.taken_at ? it.taken_at * 1000 : (it.created_at ? Date.parse(it.created_at) : null),
      type,
      slides: car.length || it.carousel_media_count || 1,
      thumb: firstUrl(car[0]) || firstUrl(it)
    };
  }).filter(p => p.code);
}

/** Расшифровка речи из видео (Reels). До 2 минут — 1 кредит; длиннее — только если TRANSCRIBE_LONG=1 (платно). */
export async function getTranscript(url) {
  try {
    const j = await call('/v2/instagram/media/transcript', {
      url, cache_max_age: '30d',
      allow_long_transcription: process.env.TRANSCRIBE_LONG === '1' ? 'true' : 'false'
    });
    return (j?.transcripts || []).map(t => t.text || '').filter(Boolean).join('\n').trim();
  } catch (e) {
    console.error('Транскрипция не удалась', e?.message);
    return '';
  }
}
