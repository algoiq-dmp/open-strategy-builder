/**
 * ALGO STRATEGY FACTORY by ALGO IQ — vector brand helpers for generated
 * server-side reports (Markdown + pure-JS PDF).
 *
 * The PDF mark is drawn with native PDF path operators (no external image
 * dependency), mirroring the frontend Modular Blocks mark.
 */

export const BRAND_NAME = 'ALGO STRATEGY FACTORY';
export const BRAND_TAGLINE = 'by ALGO IQ';

const HEX = {
  coolTop: '#24508c',
  coolLeft: '#123362',
  coolRight: '#173f75',
  goldTop: '#f0d07a',
  goldLeft: '#d2a340',
  goldRight: '#ddb14e',
} as const;

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const MARK_FACES: Array<{ color: keyof typeof HEX; points: Array<[number, number]> }> = [
  { color: 'coolTop', points: [[95, 8.12], [137.02, 32], [95, 55.88], [52.98, 32]] },
  { color: 'coolLeft', points: [[51.99, 33.64], [94.01, 57.52], [94.01, 103.36], [51.99, 79.48]] },
  { color: 'goldRight', points: [[95.99, 57.52], [138.01, 33.64], [138.01, 79.48], [95.99, 103.36]] },
  { color: 'coolTop', points: [[49, 82.12], [91.02, 106], [49, 129.88], [6.98, 106]] },
  { color: 'coolLeft', points: [[5.99, 107.64], [48.01, 131.52], [48.01, 177.36], [5.99, 153.48]] },
  { color: 'coolRight', points: [[49.99, 131.52], [92.01, 107.64], [92.01, 153.48], [49.99, 177.36]] },
  { color: 'goldTop', points: [[141, 82.12], [183.02, 106], [141, 129.88], [98.98, 106]] },
  { color: 'goldLeft', points: [[97.99, 107.64], [140.01, 131.52], [140.01, 177.36], [97.99, 153.48]] },
  { color: 'goldRight', points: [[141.99, 131.52], [184.01, 107.64], [184.01, 153.48], [141.99, 177.36]] },
];

function n(value: number): string {
  return value.toFixed(2).replace(/\.?0+$/, '') || '0';
}

/**
 * Draws the three-cube mark + wordmark header at the top of a PDF page
 * (sizes chosen for A4 595x842pt with 36pt margins). Resets fill to black.
 */
export function brandPdfHeaderOps(left = 36, top = 834, size = 20): string {
  const scale = size / 190;
  const ops: string[] = [];
  for (const face of MARK_FACES) {
    const [r, g, b] = rgb(HEX[face.color]);
    ops.push(`${n(r)} ${n(g)} ${n(b)} rg`);
    face.points.forEach(([sx, sy], idx) => {
      const x = left + sx * scale;
      const y = top - sy * scale;
      ops.push(`${n(x)} ${n(y)} ${idx === 0 ? 'm' : 'l'}`);
    });
    ops.push('h f');
  }
  const textX = left + size + 7;
  const textY = top - size * 0.72;
  ops.push('BT');
  ops.push('/F1 9 Tf');
  ops.push(`0.06 0.17 0.36 rg`);
  ops.push(`${n(textX)} ${n(textY)} Td`);
  ops.push(`(${BRAND_NAME}) Tj`);
  ops.push('0.66 0.53 0.24 rg');
  ops.push(`(${BRAND_TAGLINE}) Tj`);
  ops.push('ET');
  ops.push('0 0 0 rg');
  return ops.join('\n');
}

/** Brand header lines for generated Markdown reports. */
export function brandMarkdownLines(): string[] {
  return [`**${BRAND_NAME}** — ${BRAND_TAGLINE}`, ''];
}
