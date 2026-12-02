export type ScoringThemeMode = 'light' | 'dark' | 'sunlight';

export interface TeamContrastToken {
  accentHex: string;
  pillBgHex: string;
  pillFgHex: string;
  contrastRatio: number;
}

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map(c => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function toHex([r, g, b]: [number, number, number]): string {
  return (
    '#' +
    [r, g, b]
      .map(v =>
        Math.max(0, Math.min(255, Math.round(v)))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

export function getRelativeLuminance([r, g, b]: [number, number, number]): number {
  const [rs, gs, bs] = [r, g, b].map(c => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * (rs ?? 0) + 0.7152 * (gs ?? 0) + 0.0722 * (bs ?? 0);
}

export function getHexContrastRatio(hex1: string, hex2: string): number {
  const l1 = getRelativeLuminance(parseHex(hex1));
  const l2 = getRelativeLuminance(parseHex(hex2));
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function blendWith(
  rgb: [number, number, number],
  target: [number, number, number],
  t: number,
): [number, number, number] {
  return [
    rgb[0] + (target[0] - rgb[0]) * t,
    rgb[1] + (target[1] - rgb[1]) * t,
    rgb[2] + (target[2] - rgb[2]) * t,
  ];
}

/**
 * Guarantees WCAG 2.1 AA contrast (>= 4.5:1) for team code badges and >= 3:1 accent visibility
 * across light, dark, and outdoor sunlight modes for any owner-supplied team color.
 */
export function getTeamContrastToken(
  rawHex: string | undefined,
  theme: ScoringThemeMode,
): TeamContrastToken {
  const fallback = theme === 'dark' ? '#34D399' : '#15803D';
  const input = rawHex && /^#[0-9a-f]{3,6}$/i.test(rawHex.trim()) ? rawHex.trim() : fallback;
  let rgb = parseHex(input);

  const white = '#FFFFFF';
  const black = '#0F172A';
  const surfaceHex = theme === 'dark' ? '#0B1220' : '#FFFFFF';
  const targetMinBarContrast = theme === 'sunlight' ? 4.5 : 3.0;

  // Ensure the accent bar / indicator contrasts against the active scoreboard surface
  for (let i = 0; i < 8; i++) {
    const hex = toHex(rgb);
    if (getHexContrastRatio(hex, surfaceHex) >= targetMinBarContrast) break;
    rgb =
      theme === 'dark' ? blendWith(rgb, [255, 255, 255], 0.22) : blendWith(rgb, [0, 0, 0], 0.22);
  }

  let accentHex = toHex(rgb);

  // Choose guaranteed >= 4.5:1 foreground on the solid pill background (prefer darkening/brightening pill if needed)
  let pillRgb = rgb;
  const pillFgHex =
    getHexContrastRatio(toHex(pillRgb), white) >= getHexContrastRatio(toHex(pillRgb), black)
      ? white
      : black;

  for (let i = 0; i < 10; i++) {
    const bgHex = toHex(pillRgb);
    if (getHexContrastRatio(bgHex, pillFgHex) >= 4.5) break;
    pillRgb =
      pillFgHex === white
        ? blendWith(pillRgb, [0, 0, 0], 0.2)
        : blendWith(pillRgb, [255, 255, 255], 0.2);
  }

  const pillBgHex = toHex(pillRgb);
  if (theme === 'sunlight') {
    // In outdoor sunlight mode keep accent bars deep enough against chalk white
    accentHex = pillBgHex;
  }

  return {
    accentHex,
    pillBgHex,
    pillFgHex,
    contrastRatio: Number(getHexContrastRatio(pillBgHex, pillFgHex).toFixed(2)),
  };
}
