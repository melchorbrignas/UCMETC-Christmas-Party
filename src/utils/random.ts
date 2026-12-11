import type { RunnerAppearance } from '../types/raffle';

const JERSEY_PALETTES = [
  { jersey: '#E11D48', accent: '#FDA4AF', shorts: '#1E293B' },
  { jersey: '#2563EB', accent: '#93C5FD', shorts: '#0F172A' },
  { jersey: '#059669', accent: '#6EE7B7', shorts: '#1E293B' },
  { jersey: '#D97706', accent: '#FDE68A', shorts: '#1E293B' },
  { jersey: '#7C3AED', accent: '#C4B5FD', shorts: '#0F172A' },
  { jersey: '#0891B2', accent: '#67E8F9', shorts: '#1E293B' },
  { jersey: '#EA580C', accent: '#FED7AA', shorts: '#0F172A' },
  { jersey: '#DB2777', accent: '#F9A8D4', shorts: '#1E293B' },
  { jersey: '#4F46E5', accent: '#A5B4FC', shorts: '#0F172A' },
  { jersey: '#65A30D', accent: '#BEF264', shorts: '#1E293B' },
  { jersey: '#0D9488', accent: '#5EEAD4', shorts: '#0F172A' },
  { jersey: '#B45309', accent: '#FCD34D', shorts: '#1E293B' },
];

const SKIN_TONES = [
  '#FDE2C8',
  '#F5CBA7',
  '#E0AC69',
  '#C68642',
  '#8D5524',
  '#5C381B',
];

const HAIR_COLORS = [
  '#1C1917',
  '#3F2305',
  '#713F12',
  '#CA8A04',
  '#9A3412',
  '#475569',
];

const HAIR_STYLES: RunnerAppearance['hairStyle'][] = [
  'short',
  'spiky',
  'bob',
  'ponytail',
  'afro',
  'cap',
];

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function createRunnerAppearance(seed: string, bibNumber: number): RunnerAppearance {
  const h = hashString(seed);
  const palette = JERSEY_PALETTES[h % JERSEY_PALETTES.length];
  const skinColor = SKIN_TONES[(h >>> 4) % SKIN_TONES.length];
  const hairColor = HAIR_COLORS[(h >>> 8) % HAIR_COLORS.length];
  const hairStyle = HAIR_STYLES[(h >>> 12) % HAIR_STYLES.length];

  return {
    jerseyColor: palette.jersey,
    jerseyAccent: palette.accent,
    shortsColor: palette.shorts,
    skinColor,
    hairColor,
    hairStyle,
    bibNumber,
  };
}

/**
 * Cryptographically uniform random integer in [0, maxExclusive)
 * using rejection sampling to eliminate modulo bias.
 */
export function secureRandomIndex(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  const maxUint32 = 0xffffffff;
  const limit = maxUint32 - (maxUint32 % maxExclusive);
  const buf = new Uint32Array(1);
  let value: number;
  do {
    crypto.getRandomValues(buf);
    value = buf[0];
  } while (value >= limit);
  return value % maxExclusive;
}

export function pickFairWinner<T>(items: T[]): T | null {
  if (items.length === 0) return null;
  const idx = secureRandomIndex(items.length);
  return items[idx];
}

export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
