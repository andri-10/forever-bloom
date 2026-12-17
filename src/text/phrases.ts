import translations from '../data/translations.json';
import fontMap from '../generated/fontMap.json';

export interface Phrase {
  lang: string;
  text: string;
  script: string;
  rtl: boolean;
  /** CSS font-family alias that holds this script's glyphs. */
  font: string;
}

const map = fontMap as Record<string, string>;

export const PHRASES: Phrase[] = (translations as Array<Omit<Phrase, 'font' | 'rtl'> & { rtl?: boolean }>).map(
  (t) => ({ ...t, rtl: !!t.rtl, font: map[t.script] ?? 'FB Sans' }),
);

/** Every font alias used, so we can wait for them before drawing the atlas. */
export const FONT_FAMILIES = [...new Set(PHRASES.map((p) => p.font))];
