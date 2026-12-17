export type Tier = 'high' | 'medium' | 'low';

export interface Quality {
  tier: Tier;
  maxPixelRatio: number;
  bloom: boolean;
  textBudget: number;
  stars: number;
  sparkles: number;
  petals: number;
}

const PRESETS: Record<Tier, Omit<Quality, 'tier'>> = {
  high: { maxPixelRatio: 2, bloom: true, textBudget: 1, stars: 1100, sparkles: 220, petals: 34 },
  medium: { maxPixelRatio: 1.75, bloom: true, textBudget: 1, stars: 800, sparkles: 150, petals: 26 },
  low: { maxPixelRatio: 1.25, bloom: false, textBudget: 0.8, stars: 450, sparkles: 80, petals: 14 },
};

/** A conservative first guess; the render loop refines it from real frame times. */
export function detectQuality(): Quality {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const coarse = matchMedia('(pointer: coarse)').matches;
  const cores = nav.hardwareConcurrency || 4;
  const mem = nav.deviceMemory ?? 4;
  const forced = new URLSearchParams(location.search).get('quality') as Tier | null;
  let tier: Tier = coarse ? 'medium' : 'high';
  if (cores <= 4 || mem <= 2) tier = 'low';
  if (forced && forced in PRESETS) tier = forced;
  return { tier, ...PRESETS[tier] };
}

export const prefersReducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
