// Все обращения к Claude API. Ответы — строго структурированные (через инструмент), чтобы
// сервер получал JSON, а не свободный текст.
import Anthropic from '@anthropic-ai/sdk';
import { logUsage } from './store.js';
import { UserError } from './sc.js';
import { FONTS, FONT_NAMES, fontCss } from './fonts.js';

const MODEL = () => process.env.CLAUDE_MODEL || 'claude-sonnet-5-5';
let client = null;
function ai() {
  if (!process.env.ANTHROPIC_API_KEY) throw new UserError('На сервере не задан ключ ANTHROPIC_API_KEY', 500);
  client ||= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  return client;
}

async function ask({ what, system, content, tool, maxTokens = 4000 }) {
  // Модель отвечает вызовом инструмента (это даёт JSON по схеме). Принудительный tool_choice
  // поддерживают не все модели, поэтому просим об этом в инструкции и при необходимости повторяем.
  const sys = `${system}\n\nОтвечай только вызовом инструмента «${tool.name}» с заполненными полями, без текста вне него.`;
  let messages = [{ role: 'user', content }];
  for (let attempt = 0; attempt < 2; attempt++) {
    let r;
    try {
      r = await ai().messages.create({ model: MODEL(), max_tokens: maxTokens, system: sys, tools: [tool], tool_choice: { type: 'auto' }, messages });
    } catch (e) {
      console.error('Claude API error', what, MODEL(), e?.status, e?.message);
      if (e?.status === 401) throw new UserError('Claude API отклонил ключ — проверьте ANTHROPIC_API_KEY', 502);
      if (e?.status === 404) throw new UserError(`Claude API не знает модель «${MODEL()}» — проверьте CLAUDE_MODEL в .env`, 502);
      if (e?.status === 400 && /credit|balance/i.test(e?.message || '')) throw new UserError('На счёте Claude API закончились деньги — пополните баланс в console.anthropic.com', 502);
      if (e?.status === 429 || e?.status === 529) throw new UserError('ИИ сейчас перегружен. Попробуйте через минуту', 503);
      throw new UserError('ИИ не ответил. Попробуйте ещё раз', 502);
    }
    logUsage({ kind: 'ai', what, inTok: r.usage?.input_tokens || 0, outTok: r.usage?.output_tokens || 0, model: MODEL() });
    const block = r.content.find(b => b.type === 'tool_use' && b.name === tool.name);
    if (block) return block.input;
    // запасной путь: модель прислала JSON текстом
    const text = r.content.filter(b => b.type === 'text').map(b => b.text).join('\n');
    const m = text.match(/\{[\s\S]*\}/);
    if (m) { try { return JSON.parse(m[0]); } catch { /* повторим */ } }
    console.error('Claude: нет вызова инструмента', what, r.stop_reason, text.slice(0, 200));
    messages = [...messages, { role: 'assistant', content: r.content.length ? r.content : [{ type: 'text', text: '…' }] },
      { role: 'user', content: `Нужен ответ вызовом инструмента «${tool.name}». Вызови его сейчас.` }];
  }
  throw new UserError('ИИ вернул ответ не в том формате. Попробуйте ещё раз', 502);
}

/* ---------- картинки для vision ---------- */
const MEDIA = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
export function imgBlock(buf, type) {
  const t = MEDIA.includes(type) ? type : 'image/jpeg';
  return { type: 'image', source: { type: 'base64', media_type: t, data: buf.toString('base64') } };
}
export async function fetchImage(url) {
  const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error('image ' + r.status);
  const buf = Buffer.from(await r.arrayBuffer());
  return { buf, type: (r.headers.get('content-type') || 'image/jpeg').split(';')[0] };
}

/* ---------- общие куски промптов ---------- */
const SLIDE_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['k', 'l', 'a', 'b', 'c', 'ph', 'q', 'prompt'],
  properties: {
    k: { type: 'string', enum: ['cover', 'slide', 'accent', 'cta'], description: 'Тип: Обложка, Слайд, Акцент (одна сильная мысль/цитата), Призыв' },
    l: { type: 'string', enum: ['text', 'textL', 'photo', 'photoW', 'photoBg', 'two', 'quote', 'quoteL'], description: 'Раскладка. accent → quote/quoteL. Остальные → text/textL (без фото) или photo/photoW/photoBg/two (с фото)' },
    a: { type: 'string', description: 'Начало заголовка (обычный текст), 1–5 слов; весь заголовок a+b — до 45 знаков' },
    b: { type: 'string', description: 'Окончание заголовка — выделенная акцентом часть, 1–4 слова' },
    c: { type: 'string', description: 'Основной текст слайда: до 160 знаков (на обложке до 90, на слайде с фото до 120); пусто для акцента. Можно *курсив* и _подчёркивание_' },
    ph: { type: 'string', description: 'Что за фото тут уместно (короткая подсказка по-русски), или пусто, если раскладка без фото' },
    q: { type: 'string', description: 'Для раскладок с фото: запрос для поиска стокового фото на английском, 2–4 слова (конкретный предмет или сцена). Иначе пусто' },
    prompt: { type: 'string', description: 'Для раскладок с фото: описание сцены для генерации фото на английском, 1–2 предложения, без текста на картинке. Иначе пусто' }
  }
};

function profileText(p) {
  if (!p?.cards) return '';
  const c = p.cards;
  return [
    p.nick && `Ник: @${p.nick}`, p.topic && `Тема: ${p.topic}`,
    c.me && `Кто автор: ${c.me}`, c.about && `О чём пишет: ${c.about}`, c.who && `Для кого: ${c.who}`,
    c.why && `Зачем: ${c.why}`, c.how && `Как пишет (тон): ${c.how}`, c.det && `Детали: ${c.det}`
  ].filter(Boolean).join('\n');
}

const TONES = {
  'Экспертный': 'экспертный: уверенно, по делу, с конкретикой и терминами без перегруза',
  'Простой': 'простой: разговорно, короткие фразы, как объясняют другу',
  'Дерзкий': 'дерзкий: смело, провокационно, с сильными заголовками, без грубости',
  'Мой стиль': 'в стиле автора блога — строго по карточке «Как пишет» и с учётом его ЦА и целей'
};

/* ---------- 1. Профиль блога ---------- */
export async function analyzeProfile(prof, topic) {
  const posts = prof.posts.filter(p => p.caption).slice(0, 12)
    .map((p, i) => `#${i + 1} (♥${p.likes}, 💬${p.comments})\n${p.caption.slice(0, 1500)}`).join('\n\n---\n\n');
  return ask({
    what: 'profile',
    system: 'Ты контент-стратег Instagram. Пишешь по-русски, коротко и конкретно, без воды и канцелярита. Опираешься только на данные — не выдумываешь факты об авторе.',
    content: [{ type: 'text', text:
`Проанализируй блог, чтобы потом ИИ писал тексты каруселей в стиле автора.

Аккаунт: @${prof.nick}${prof.fullName ? ` (${prof.fullName})` : ''}
Подписчиков: ${prof.followers ?? 'неизвестно'}
Био: ${prof.bio || '—'}
Тема со слов автора: ${topic || '—'}

Последние посты:
${posts || '(подписей нет)'}

Заполни карточки. Если данных для «Кто я» или «Детали» нет — оставь пустую строку и добавь ключ в adds.` }],
    tool: {
      name: 'profile', description: 'Портрет блога',
      input_schema: {
        type: 'object', additionalProperties: false,
        required: ['topic', 'me', 'about', 'who', 'why', 'how', 'det', 'adds', 'tips'],
        properties: {
          topic: { type: 'string', description: 'Тема блога в 2–4 словах' },
          me: { type: 'string', description: 'Кто автор: профессия, опыт, экспертиза (1–2 предложения) или пусто' },
          about: { type: 'string', description: 'О чём пишет: темы, рубрики, подход (1–2 предложения)' },
          who: { type: 'string', description: 'Для кого: ЦА и их боли (1–2 предложения)' },
          why: { type: 'string', description: 'Зачем: цель блога, куда ведёт читателя (1–2 предложения)' },
          how: { type: 'string', description: 'Как: ты/вы, тон, длина абзацев, приёмы, чего избегает (2–3 предложения)' },
          det: { type: 'string', description: 'Детали: факты, цифры, кейсы из постов или пусто' },
          adds: { type: 'array', items: { type: 'string', enum: ['me', 'det'] } },
          tips: { type: 'array', items: { type: 'string' }, description: '2–4 совета, что дописать в профиль, чтобы тексты были точнее' }
        }
      }
    }
  });
}

/* ---------- 2. Рерайт: забрать текст и смысл поста ---------- */
export async function extractPost({ images, caption, alts, transcript, isVideo }) {
  const content = [];
  if (isVideo) {
    if (images[0]) { content.push({ type: 'text', text: 'Обложка видео:' }); content.push(images[0]); }
    content.push({ type: 'text', text:
`Это видео (Reels) из Instagram. Нужно превратить его в текст для карусели.
${transcript ? `Расшифровка речи из видео:\n${transcript.slice(0, 12000)}\n` : 'Расшифровки речи нет.\n'}${caption ? `Подпись к видео:\n${caption.slice(0, 3000)}\n` : ''}
Разложи содержание видео на 6–10 слайдов карусели: первый — cover (главная мысль, цепляющий заголовок), последний — cta, на каждом слайде одна мысль.
Бери мысли, факты, цифры и примеры автора близко к оригиналу, без пересказа «от себя» и без новых фактов. Убери слова-паразиты, приветствия и призывы подписаться.
Раздели каждый заголовок на a (начало) и b (выделенный конец), основной текст — в c (до 160 знаков).
Определи смысл видео одним-двумя предложениями.` });
  } else {
  images.slice(0, 20).forEach((im, i) => { content.push({ type: 'text', text: `Слайд ${i + 1}:` }); content.push(im); });
  content.push({ type: 'text', text:
`Это карусель из Instagram${images.length ? '' : ' (картинок нет, только подпись)'}.
${caption ? `Подпись к посту:\n${caption.slice(0, 3000)}\n` : ''}${alts?.some(Boolean) ? `Автоописания картинок: ${alts.filter(Boolean).join(' | ').slice(0, 1500)}\n` : ''}
Считай текст с каждого слайда дословно (без ников, номеров страниц и служебных надписей), раздели заголовок на две части (a — начало, b — выделенный акцентом конец; если акцента не видно — последние 1–3 слова) и основной текст (c).
Если на картинках текста нет — собери слайды из подписи.
Определи смысл поста одним-двумя предложениями.` });
  }
  return ask({
    what: 'extract-post', maxTokens: 6000,
    system: 'Ты точно распознаёшь текст со скриншотов Instagram-каруселей. Ничего не придумываешь и не переписываешь на этом шаге.',
    content,
    tool: {
      name: 'post', description: 'Текст карусели по слайдам',
      input_schema: {
        type: 'object', additionalProperties: false, required: ['meaning', 'slides'],
        properties: {
          meaning: { type: 'string' },
          slides: {
            type: 'array', minItems: 1, maxItems: 20,
            items: {
              type: 'object', additionalProperties: false, required: ['t', 'a', 'b', 'c', 'photo'],
              properties: {
                t: { type: 'string', enum: ['cover', 'text', 'photo', 'quote', 'cta'] },
                a: { type: 'string' }, b: { type: 'string' }, c: { type: 'string' },
                photo: { type: 'boolean', description: 'Есть ли на слайде фото/иллюстрация' }
              }
            }
          }
        }
      }
    }
  });
}

/* ---------- 3. Шаблон: стиль референса в JSON ---------- */
export async function extractTemplate({ images }) {
  const content = [];
  images.slice(0, 6).forEach((im, i) => { content.push({ type: 'text', text: `Слайд ${i + 1}:` }); content.push(im); });
  content.push({ type: 'text', text:
`Разбери дизайн этой Instagram-карусели как шаблон. Текст и смысл не важны — только стиль.
Размеры давай в пикселях для слайда 1080×1350.
Шрифт выбери из списка ближайший по характеру:
${FONTS.map(f => `- ${f.name} — ${f.kind}`).join('\n')}
Если шрифт на референсе явно другой — укажи в font_seen, на что он похож, и поставь font_exact=false.` });
  const t = await ask({
    what: 'extract-template',
    system: 'Ты арт-директор. Точно снимаешь параметры дизайна: цвета в HEX, кегли, поля, выравнивание.',
    content,
    tool: {
      name: 'template', description: 'Шаблон дизайна карусели',
      input_schema: {
        type: 'object', additionalProperties: false,
        required: ['name', 'head_font', 'head_weight', 'head_size', 'head_upper', 'body_font', 'body_size', 'bg', 'ink', 'accent', 'marker', 'accent_style', 'padding', 'align', 'photo_filter', 'photo_shape', 'font_exact', 'font_seen', 'grid'],
        properties: {
          name: { type: 'string', description: 'Короткое название стиля по-русски, 2–3 слова' },
          head_font: { type: 'string', enum: FONT_NAMES }, head_weight: { type: 'integer', enum: [400, 500, 600, 700, 800] },
          head_size: { type: 'integer', description: 'Кегль заголовка, px при ширине 1080' },
          head_upper: { type: 'boolean', description: 'Заголовки капслоком' },
          body_font: { type: 'string', enum: FONT_NAMES }, body_size: { type: 'integer', description: 'Кегль основного текста, px при ширине 1080' },
          bg: { type: 'string', description: 'Фон, #RRGGBB' }, ink: { type: 'string', description: 'Основной текст, #RRGGBB' },
          accent: { type: 'string', description: 'Акцентный цвет (кавычки, выделения, детали), #RRGGBB' },
          marker: { type: 'string', description: 'Цвет маркера/подложки выделенных слов, #RRGGBB' },
          accent_style: { type: 'string', enum: ['marker', 'color', 'italic'], description: 'Как выделены ключевые слова заголовка: маркером-подложкой, цветом или курсивом' },
          padding: { type: 'integer', description: 'Поля слайда, px при ширине 1080' },
          align: { type: 'string', enum: ['left', 'center'] },
          photo_filter: { type: 'string', enum: ['bw', 'color'] },
          photo_shape: { type: 'string', enum: ['frame', 'rounded', 'round', 'full'], description: 'frame — фото в белой рамке, rounded — скруглённые углы, round — круг, full — на всю ширину без рамки' },
          font_exact: { type: 'boolean' }, font_seen: { type: 'string' },
          grid: { type: 'string', description: 'Сетка в 2–5 словах, например «Центр · 1 колонка»' }
        }
      }
    }
  });
  return toTemplate(t);
}

const hex = (s, d) => (/^#[0-9a-f]{6}$/i.test(s || '') ? s : d);
const K = 1080 / 305; // рендер рисует слайд шириной 305 px, экспорт — 1080 px
export function toTemplate(t) {
  return {
    th: 'cus',
    v: {
      bg: hex(t.bg, '#FFFFFF'), ink: hex(t.ink, '#16151A'), mk: hex(t.marker, '#F2C27B'), acc: hex(t.accent, '#C8440F'),
      font: fontCss(t.head_font), fn: t.head_font, w: t.head_weight || 700, upper: !!t.head_upper,
      hs: +(Math.min(140, Math.max(40, t.head_size || 84)) / K).toFixed(1),
      bfont: fontCss(t.body_font), bfn: t.body_font,
      bs: +(Math.min(60, Math.max(24, t.body_size || 42)) / K).toFixed(1),
      pad: Math.round(Math.min(160, Math.max(30, t.padding || 72)) / K),
      align: t.align === 'left' ? 'left' : 'center',
      ms: t.accent_style || 'marker', pf: t.photo_filter === 'color' ? 'color' : 'bw', shape: t.photo_shape || 'frame'
    },
    spec: { exact: t.font_exact !== false, seen: t.font_seen || '', grid: t.grid || '', headPx: t.head_size, bodyPx: t.body_size, padPx: t.padding },
    suggest: t.name || ''
  };
}

/* ---------- 4. Сборка карусели ---------- */
export async function buildCarousel({ src, meaning, tone, count, profile, caption, series }) {
  const srcText = src.map((s, i) => `${i + 1}. [${s.t}] ${s.a} ${s.b}${s.c ? ' — ' + s.c : ''}`).join('\n');
  const prof = profileText(profile);
  return ask({
    what: 'build', maxTokens: 6000,
    system: `Ты сильный SMM-копирайтер. Пишешь по-русски тексты для Instagram-каруселей.
Правила: не копируешь формулировки оригинала — пересказываешь своими словами; не искажаешь факты и цифры; не выдумываешь новых фактов, цифр и кейсов; заголовки короткие и цепляющие; на слайде одна мысль.`,
    content: [{ type: 'text', text:
`Перепиши карусель.
Смысл оригинала: ${meaning || '—'}
Текст оригинала по слайдам:
${srcText}
${caption ? `\nПодпись оригинала (для контекста): ${caption.slice(0, 1500)}\n` : ''}
Тон: ${TONES[tone] || TONES['Экспертный']}.
${prof ? `\nПрофиль автора, для которого пишем:\n${prof}\n` : ''}
Сделай ровно ${count} слайдов: первый — cover (обложка с фото), последний — cta (призыв к действию: вопрос в комментарии/сохранить), 1 слайд — accent с сильной мыслью, остальные — slide. Чередуй раскладки с фото и без.
Название серии для подвала слайдов: 2–4 слова${series ? ` (сейчас: «${series}»)` : ''}.
Подпись к посту: 2–4 коротких абзаца и 3–5 хэштегов.` }],
    tool: {
      name: 'carousel', description: 'Готовая карусель',
      input_schema: {
        type: 'object', additionalProperties: false, required: ['series', 'slides', 'caption'],
        properties: {
          series: { type: 'string' },
          slides: { type: 'array', minItems: count, maxItems: count, items: SLIDE_SCHEMA },
          caption: { type: 'string' }
        }
      }
    }
  });
}

export async function redoCarousel({ slides, scope, tone, profile, meaning }) {
  const cur = slides.map((s, i) => `${i + 1}. [${s.k}] a="${s.a}" b="${s.b}" c="${s.c || ''}"`).join('\n');
  const prof = profileText(profile);
  return ask({
    what: 'redo-' + scope, maxTokens: 6000,
    system: 'Ты сильный SMM-копирайтер. Пишешь по-русски. Не выдумываешь факты и цифры.',
    content: [{ type: 'text', text:
`Вот текущая карусель (${slides.length} слайдов):
${cur}
Смысл: ${meaning || '—'}
Тон: ${TONES[tone] || TONES['Экспертный']}.
${prof ? `Профиль автора:\n${prof}\n` : ''}
${scope === 'heads' ? 'Перепиши только заголовки (a и b) — по-другому, сильнее. Основной текст c верни без изменений.' : 'Перепиши весь текст заново, другими словами и подачей, сохранив смысл каждого слайда.'}
Заголовок (a+b) — до 45 знаков, текст c — до 160 знаков.
Верни ровно ${slides.length} слайдов в том же порядке.` }],
    tool: {
      name: 'texts', description: 'Новые тексты слайдов',
      input_schema: {
        type: 'object', additionalProperties: false, required: ['slides'],
        properties: { slides: { type: 'array', minItems: slides.length, maxItems: slides.length, items: {
          type: 'object', additionalProperties: false, required: ['a', 'b', 'c'],
          properties: { a: { type: 'string' }, b: { type: 'string' }, c: { type: 'string' } } } } }
      }
    }
  });
}

export async function headVariants({ slide, tone, meaning }) {
  return ask({
    what: 'variant', maxTokens: 800,
    system: 'Ты пишешь цепкие заголовки для слайдов Instagram по-русски.',
    content: [{ type: 'text', text:
`Слайд: «${slide.a} ${slide.b}». Текст слайда: ${slide.c || '—'}. Смысл поста: ${meaning || '—'}. Тон: ${TONES[tone] || TONES['Экспертный']}.
Дай 3 других варианта заголовка, каждый разбей на a (начало) и b (выделенный конец).` }],
    tool: {
      name: 'heads', description: 'Варианты заголовка',
      input_schema: { type: 'object', additionalProperties: false, required: ['variants'], properties: {
        variants: { type: 'array', minItems: 3, maxItems: 3, items: { type: 'object', additionalProperties: false, required: ['a', 'b'], properties: { a: { type: 'string' }, b: { type: 'string' } } } } } }
    }
  });
}

/* ---------- 5. Фото: запросы для стока и описания для генерации ---------- */
export async function photoPlan({ slides, meaning }) {
  const list = slides.map((s, i) => `${i + 1}. «${s.a} ${s.b}» ${s.c || ''}`).join('\n');
  return ask({
    what: 'photo-plan', maxTokens: 2500,
    system: 'Ты фоторедактор Instagram-блога. Подбираешь к слайдам карусели фото по смыслу: конкретные сцены и предметы, без абстракций.',
    content: [{ type: 'text', text: `Смысл поста: ${meaning || '—'}\nСлайды:\n${list}\n\nДля каждого слайда дай запрос для поиска стокового фото (английский, 2–4 слова) и описание сцены для генерации фото (английский, 1–2 предложения, без текста на картинке). Порядок — как у слайдов.` }],
    tool: {
      name: 'photos', description: 'Фото к слайдам',
      input_schema: { type: 'object', additionalProperties: false, required: ['items'], properties: {
        items: { type: 'array', minItems: slides.length, maxItems: slides.length, items: {
          type: 'object', additionalProperties: false, required: ['q', 'prompt'], properties: { q: { type: 'string' }, prompt: { type: 'string' } } } } } }
    }
  });
}
