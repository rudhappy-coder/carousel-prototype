// Шрифты, которые умеет рисовать рендер (все с кириллицей, лежат локально через @fontsource).
// ИИ выбирает из этого списка ближайший к референсу.
export const FONTS = [
  { name: 'Inter', pkg: 'inter', css: "'Inter',sans-serif", kind: 'нейтральный гротеск' },
  { name: 'Manrope', pkg: 'manrope', css: "'Manrope',sans-serif", kind: 'геометричный гротеск, мягкий' },
  { name: 'Montserrat', pkg: 'montserrat', css: "'Montserrat',sans-serif", kind: 'широкий геометричный гротеск' },
  { name: 'Golos Text', pkg: 'golos-text', css: "'Golos Text',sans-serif", kind: 'современный гротеск' },
  { name: 'Rubik', pkg: 'rubik', css: "'Rubik',sans-serif", kind: 'скруглённый гротеск' },
  { name: 'Unbounded', pkg: 'unbounded', css: "'Unbounded',sans-serif", kind: 'очень широкий акцидентный гротеск' },
  { name: 'Oswald', pkg: 'oswald', css: "'Oswald',sans-serif", kind: 'узкий высокий гротеск' },
  { name: 'EB Garamond', pkg: 'eb-garamond', css: "'EB Garamond',serif", kind: 'классическая антиква' },
  { name: 'Cormorant Garamond', pkg: 'cormorant-garamond', css: "'Cormorant Garamond',serif", kind: 'изящная контрастная антиква' },
  { name: 'Playfair Display', pkg: 'playfair-display', css: "'Playfair Display',serif", kind: 'контрастная модная антиква' },
  { name: 'Lora', pkg: 'lora', css: "'Lora',serif", kind: 'мягкая книжная антиква' },
  { name: 'PT Serif', pkg: 'pt-serif', css: "'PT Serif',serif", kind: 'строгая антиква' },
  { name: 'Roboto Slab', pkg: 'roboto-slab', css: "'Roboto Slab',serif", kind: 'брусковая' },
  { name: 'Caveat', pkg: 'caveat', css: "'Caveat',cursive", kind: 'рукописный' }
];
export const FONT_NAMES = FONTS.map(f => f.name);
export const fontCss = name => (FONTS.find(f => f.name === name) || FONTS[0]).css;
