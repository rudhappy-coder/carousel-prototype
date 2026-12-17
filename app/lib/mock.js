// Демо-режим (MOCK=1): без внешних API, чтобы проверить интерфейс и рендер.
import { toTemplate } from './ai.js';
const wait = ms => new Promise(r => setTimeout(r, ms));

export const sc = {
  async getPost() {
    await wait(600);
    return { author: 'demo_author', caption: 'Демо-подпись к посту про нейросети.', images: [], alts: [], likes: 1200, comments: 85 };
  },
  async getTranscript() { await wait(300); return 'Демо-расшифровка видео: три способа отдать рутину нейросети.'; },
  async getProfile(h) {
    await wait(500);
    return { nick: h, fullName: 'Демо Аккаунт', bio: 'Пишу про нейросети для бизнеса', followers: 12400, pic: null, posts: [{ caption: 'Пост 1', likes: 100, comments: 5 }] };
  },
  async getUserPosts(h) {
    await wait(400);
    const now = Date.now();
    return Array.from({ length: 8 }, (_, i) => ({
      code: `${h}${i}`, url: `https://www.instagram.com/p/${h}${i}/`, caption: `Демо-карусель ${i + 1} от @${h}: как нейросети забирают рутину`,
      likes: i === 2 ? 4200 : 300 + i * 40, comments: i === 2 ? 310 : 12 + i, plays: null, takenAt: now - i * 86400000 * 2,
      type: 'carousel', slides: 7, thumb: null
    }));
  }
};

const SRC = [
  { t: 'cover', a: 'Как работают', b: 'нейросети для дела', c: 'Без терминов и иллюзий о цифровом разуме.', photo: true },
  { t: 'text', a: 'Модель не думает,', b: 'она предсказывает', c: 'Она подбирает самое вероятное продолжение текста — отсюда и сила, и ошибки.', photo: false },
  { t: 'photo', a: 'Первичная обработка', b: 'входящей информации', c: 'Суть длинных писем, расшифровка звонков, повторяющиеся проблемы в отзывах.', photo: true },
  { t: 'quote', a: 'Нейросеть окупается,', b: 'когда забирает рутину', c: '', photo: false },
  { t: 'photo', a: 'Черновики', b: 'для контента', c: 'Структуру отчёта или десяток тем — за минуту.', photo: true },
  { t: 'text', a: 'Конфиденциальность:', b: 'осторожно', c: 'Пароли и отчёты в публичные чаты не отправляйте.', photo: false },
  { t: 'cta', a: 'Какие задачи уже', b: 'закрывают нейронки у вас?', c: 'Напишите в комментариях.', photo: false }
];

export const ai = {
  async analyzeProfile() {
    await wait(1500);
    return {
      topic: 'Нейросети для бизнеса', me: '',
      about: 'Практическое применение нейросетей в работе: обзоры сервисов, связки, автоматизация рутины.',
      who: 'Предприниматели и маркетологи, которые хотят экономить время с ИИ без технических деталей.',
      why: 'Показывать реальный опыт и вовлекать в обсуждение в комментариях.',
      how: 'На «вы», дружелюбно и без канцелярита. Короткие абзацы, примеры из жизни, вопрос в конце.',
      det: '', adds: ['me', 'det'],
      tips: ['Напишите, кем вы работаете и в чём ваша экспертиза.', 'Добавьте 2–3 кейса с цифрами.']
    };
  },
  async extractPost() { await wait(1200); return { meaning: 'Нейросеть полезна бизнесу, когда забирает рутину. Начинать — с одной задачи.', slides: SRC }; },
  async extractTemplate() {
    await wait(1200);
    return toTemplate({ name: 'Зелёный минимал', head_font: 'Montserrat', head_weight: 700, head_size: 96, head_upper: false, body_font: 'Inter', body_size: 40,
      bg: '#0F2A24', ink: '#F1EEE6', accent: '#E9B949', marker: '#2F6B5A', accent_style: 'color', padding: 90, align: 'left',
      photo_filter: 'color', photo_shape: 'rounded', font_exact: false, font_seen: 'похож на Gilroy', grid: 'Слева · 1 колонка' });
  },
  async buildCarousel({ count }) {
    await wait(1500);
    const L = ['photo', 'text', 'photoW', 'quote', 'textL', 'two', 'photo', 'text', 'photoBg', 'textL'];
    const slides = Array.from({ length: count }, (_, i) => {
      const k = i === 0 ? 'cover' : i === count - 1 ? 'cta' : i === 3 ? 'accent' : 'slide';
      const l = k === 'accent' ? 'quote' : k === 'cta' ? 'text' : k === 'cover' ? 'photo' : L[i % L.length];
      return { k, l, a: k === 'cover' ? 'Нейросеть в бизнесе:' : `Мысль ${i + 1}`, b: k === 'cover' ? 'без магии' : 'с акцентом', c: k === 'accent' ? '' : 'Демо-текст слайда: две-три строки по делу.', ph: l.startsWith('text') || l.startsWith('quote') ? '' : 'Фото по теме', q: 'office laptop', prompt: 'A person working on a laptop in a bright office' };
    });
    return { series: 'Нейросети для бизнеса', slides, caption: 'Демо-подпись.\n\n#нейросети #бизнес' };
  },
  async redoCarousel({ slides, scope }) { await wait(800); return { slides: slides.map((s, i) => ({ a: 'Новый ' + (i + 1), b: 'вариант', c: scope === 'heads' ? s.c : 'Переписанный демо-текст.' })) }; },
  async photoPlan({ slides }) { await wait(300); return { items: slides.map(() => ({ q: 'office laptop', prompt: 'A person working on a laptop in a bright office' })) }; },
  async headVariants() { await wait(400); return { variants: [{ a: 'Честно:', b: 'без магии' }, { a: 'Хватит бояться', b: 'нейросетей' }, { a: 'Где ИИ', b: 'реально полезен' }] }; }
};

export const photos = {
  async stockSearch(q) {
    await wait(300);
    return Array.from({ length: 6 }, (_, i) => ({ url: `/demo-photo.svg?${encodeURIComponent(q)}&${i}`, thumb: `/demo-photo.svg?${i}`, author: 'Demo ' + (i + 1), link: 'https://www.pexels.com', alt: q }));
  },
  async saveStock(url) { return { url }; },
  stockProvider: () => 'Pixabay',
  async generateImage() { await wait(800); return { url: '/demo-photo.svg?ai=' + Date.now() }; }
};
