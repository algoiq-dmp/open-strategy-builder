/**
 * Rich pure-JS PDF renderer for Strategy Quality & Safety testing reports.
 *
 * No external binary or npm dependency: everything is emitted as PDF 1.4
 * vector operators (rectangles, lines, text, charts). The report keeps the
 * complete Markdown narrative while adding:
 *   - an executive dashboard page with KPI cards and vector charts
 *     (health components, test outcome distribution, module pass rates,
 *     execution latency percentiles),
 *   - styled section headings, wrapped body text and real Markdown tables with
 *     repeated headers across page breaks,
 *   - page footers with page numbers.
 */

import { brandPdfHeaderOps } from '../../common/brand-pdf';
import type { ReportFacts, TestCaseResult } from './strategy-testing.types';

type Rgb = [number, number, number];

const PAGE_W = 595;
const PAGE_H = 842;
const MARGIN = 36;
const CONTENT_W = PAGE_W - MARGIN * 2;
const HEADER_TOP = 834;
const CONTENT_TOP = 792;
const CONTENT_BOTTOM = 52;

const C = {
  navy: [0.06, 0.17, 0.36] as Rgb,
  navySoft: [0.14, 0.28, 0.5] as Rgb,
  gold: [0.83, 0.64, 0.25] as Rgb,
  slate: [0.28, 0.34, 0.43] as Rgb,
  muted: [0.48, 0.53, 0.6] as Rgb,
  grid: [0.84, 0.87, 0.91] as Rgb,
  panel: [0.965, 0.972, 0.98] as Rgb,
  panelAlt: [0.94, 0.955, 0.975] as Rgb,
  white: [1, 1, 1] as Rgb,
  black: [0, 0, 0] as Rgb,
  success: [0.11, 0.56, 0.36] as Rgb,
  danger: [0.78, 0.2, 0.2] as Rgb,
  warning: [0.82, 0.57, 0.12] as Rgb,
  info: [0.2, 0.45, 0.75] as Rgb,
};

function n(value: number): string {
  return (Math.round(value * 100) / 100).toFixed(2).replace(/\.?0+$/, '') || '0';
}

function pdfEscape(text: string): string {
  // Helvetica standard encoding: keep printable ASCII, replace other glyphs.
  const ascii = text.replace(/[^\x20-\x7E]/g, (ch) => {
    if (ch === '\u2013' || ch === '\u2014') return '-';
    if (ch === '\u2192') return '->';
    if (ch === '\u2265') return '>=';
    if (ch === '\u2264') return '<=';
    if (ch === '\u00b7') return '-';
    return '?';
  });
  return ascii.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function stripInlineMarkdown(text: string): string {
  return String(text ?? '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/`(.+?)`/g, '$1')
    .replace(/\u2192/g, '->')
    .replace(/\u2265/g, '>=')
    .replace(/\u2264/g, '<=')
    .replace(/\u2013|\u2014/g, '-');
}

/** Approximate character capacity for the built-in Type1 fonts. */
function maxChars(width: number, size: number, mono = false): number {
  const avg = mono ? size * 0.6 : size * 0.505;
  return Math.max(8, Math.floor(width / avg));
}

function wrapText(text: string, width: number, size: number, mono = false): string[] {
  const max = maxChars(width, size, mono);
  const raw = String(text ?? '').replace(/\t/g, '    ');
  if (raw.length <= max) return [raw];
  const words = raw.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    if (!word) continue;
    if (word.length > max) {
      if (line) {
        lines.push(line);
        line = '';
      }
      for (let i = 0; i < word.length; i += max) lines.push(word.slice(i, i + max));
      continue;
    }
    const candidate = line ? `${line} ${word}` : word;
    if (candidate.length <= max) {
      line = candidate;
    } else {
      if (line) lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines.length > 0 ? lines : [''];
}

class Canvas {
  pages: string[][] = [];
  current: string[] = [];
  y = CONTENT_TOP;

  startPage() {
    this.current = [];
    this.pages.push(this.current);
    this.current.push(brandPdfHeaderOps(MARGIN, HEADER_TOP, 20));
    this.line(MARGIN, 806, PAGE_W - MARGIN, 806, C.grid, 0.6);
    this.rect(MARGIN, 802, 42, 1.8, C.gold);
    this.y = CONTENT_TOP;
  }

  ensure(height: number): boolean {
    if (this.y - height < CONTENT_BOTTOM) {
      this.startPage();
      return true;
    }
    return false;
  }

  rect(x: number, y: number, w: number, h: number, fill: Rgb, radius = 0, stroke?: Rgb) {
    const [r, g, b] = fill;
    if (radius > 0) {
      // Rounded rectangle path using cubic curves.
      const k = 0.5523 * radius;
      this.current.push(`q ${n(r)} ${n(g)} ${n(b)} rg`);
      this.current.push(`${n(x + radius)} ${n(y)} m`);
      this.current.push(`${n(x + w - radius)} ${n(y)} l`);
      this.current.push(`${n(x + w - radius + k)} ${n(y)} ${n(x + w)} ${n(y + radius - k)} ${n(x + w)} ${n(y + radius)} c`);
      this.current.push(`${n(x + w)} ${n(y + h - radius)} l`);
      this.current.push(`${n(x + w)} ${n(y + h - radius + k)} ${n(x + w - radius + k)} ${n(y + h)} ${n(x + w - radius)} ${n(y + h)} c`);
      this.current.push(`${n(x + radius)} ${n(y + h)} l`);
      this.current.push(`${n(x + radius - k)} ${n(y + h)} ${n(x)} ${n(y + h - radius + k)} ${n(x)} ${n(y + h - radius)} c`);
      this.current.push(`${n(x)} ${n(y + radius)} l`);
      this.current.push(`${n(x)} ${n(y + radius - k)} ${n(x + radius - k)} ${n(y)} ${n(x + radius)} ${n(y)} c`);
      this.current.push('h f');
      if (stroke) this.current.push(`${n(stroke[0])} ${n(stroke[1])} ${n(stroke[2])} RG 0.6 w ${n(x)} ${n(y)} ${n(w)} ${n(h)} re S`);
      this.current.push('Q');
      return;
    }
    this.current.push(`q ${n(r)} ${n(g)} ${n(b)} rg ${n(x)} ${n(y)} ${n(w)} ${n(h)} re f Q`);
    if (stroke) {
      this.line(x, y, x + w, y, stroke, 0.5);
      this.line(x, y + h, x + w, y + h, stroke, 0.5);
      this.line(x, y, x, y + h, stroke, 0.5);
      this.line(x + w, y, x + w, y + h, stroke, 0.5);
    }
  }

  line(x1: number, y1: number, x2: number, y2: number, color: Rgb, width = 0.6) {
    this.current.push(`${n(color[0])} ${n(color[1])} ${n(color[2])} RG ${n(width)} w ${n(x1)} ${n(y1)} m ${n(x2)} ${n(y2)} l S`);
  }

  text(text: string, x: number, y: number, opts: { font?: 'F1' | 'F2' | 'F3'; size?: number; color?: Rgb } = {}) {
    const font = opts.font ?? 'F1';
    const size = opts.size ?? 9;
    const color = opts.color ?? C.black;
    const str = pdfEscape(text);
    if (!str) return;
    this.current.push(`BT /${font} ${n(size)} Tf ${n(color[0])} ${n(color[1])} ${n(color[2])} rg 1 0 0 1 ${n(x)} ${n(y)} Tm (${str}) Tj ET`);
  }

  paragraph(text: string, opts: { size?: number; lead?: number; font?: 'F1' | 'F2' | 'F3'; color?: Rgb; x?: number; width?: number; indent?: number } = {}) {
    const size = opts.size ?? 8.6;
    const lead = opts.lead ?? size + 3.2;
    const x = opts.x ?? MARGIN + (opts.indent ?? 0);
    const width = opts.width ?? CONTENT_W - (opts.indent ?? 0);
    const lines = wrapText(text, width, size, opts.font === 'F3');
    this.ensure(lines.length * lead + 2);
    for (const line of lines) {
      if (this.y - lead < CONTENT_BOTTOM) this.startPage();
      this.text(line, x, this.y, { font: opts.font ?? 'F1', size, color: opts.color ?? C.slate });
      this.y -= lead;
    }
  }
}

interface ChartItem {
  label: string;
  value: number;
  max?: number;
  display?: string;
  color?: Rgb;
}

function drawPanel(canvas: Canvas, title: string, x: number, y: number, w: number, h: number) {
  canvas.rect(x, y, w, h, C.panel, 6, C.grid);
  canvas.text(title, x + 10, y + h - 16, { font: 'F2', size: 9, color: C.navy });
  canvas.line(x + 10, y + h - 21, x + w - 10, y + h - 21, C.grid, 0.5);
}

function drawHorizontalBars(
  canvas: Canvas,
  x: number,
  topY: number,
  w: number,
  h: number,
  items: ChartItem[],
  defaultColor: Rgb,
) {
  if (items.length === 0) {
    canvas.text('No data', x, topY - 14, { size: 7.5, color: C.muted });
    return;
  }
  const rowH = Math.min(18, h / Math.max(1, items.length));
  const labelW = Math.min(96, w * 0.38);
  const valueW = 34;
  const barX = x + labelW + 4;
  const barW = Math.max(10, w - labelW - valueW - 8);
  const barH = Math.min(8, rowH * 0.52);
  items.forEach((item, index) => {
    const rowY = topY - index * rowH;
    const label = item.label.length > 22 ? `${item.label.slice(0, 21)}...` : item.label;
    canvas.text(label, x, rowY - barH + 1, { size: 6.6, color: C.slate });
    const max = item.max && item.max > 0 ? item.max : Math.max(1, ...items.map((i) => i.value));
    const ratio = Math.max(0, Math.min(1, item.value / max));
    canvas.rect(barX, rowY - barH, barW, barH, C.panelAlt, 2);
    if (ratio > 0) canvas.rect(barX, rowY - barH, Math.max(2, barW * ratio), barH, item.color ?? defaultColor, 2);
    const display = item.display ?? String(Math.round(item.value * 10) / 10);
    canvas.text(display, barX + barW + 6, rowY - barH + 0.5, { font: 'F2', size: 6.8, color: C.navy });
  });
}

function drawStackedBar(
  canvas: Canvas,
  x: number,
  topY: number,
  w: number,
  segments: Array<{ label: string; value: number; color: Rgb }>,
) {
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  const barH = 14;
  if (total <= 0) {
    canvas.text('No test cases', x, topY - 10, { size: 7, color: C.muted });
    return;
  }
  let cursor = x;
  for (const seg of segments) {
    const width = (seg.value / total) * w;
    if (width <= 0) continue;
    canvas.rect(cursor, topY - barH, width, barH, seg.color);
    if (width > 24) {
      canvas.text(`${seg.value}`, cursor + 4, topY - barH + 4, { font: 'F2', size: 7, color: C.white });
    }
    cursor += width;
  }
  let legendX = x;
  let legendY = topY - barH - 14;
  for (const seg of segments) {
    const text = `${seg.label}: ${seg.value} (${Math.round((seg.value / total) * 100)}%)`;
    const span = text.length * 3.7 + 20;
    if (legendX + span > x + w) {
      legendX = x;
      legendY -= 12;
    }
    canvas.rect(legendX, legendY - 1, 7, 7, seg.color, 1);
    canvas.text(text, legendX + 11, legendY, { size: 6.4, color: C.slate });
    legendX += span;
  }
}

function summarizeCases(cases: TestCaseResult[]) {
  const counts = { PASS: 0, FAIL: 0, PENDING: 0, SKIPPED: 0 } as Record<string, number>;
  for (const c of cases) {
    const status = String(c.status ?? '').toUpperCase();
    if (counts[status] !== undefined) counts[status] += 1;
  }
  const byModule = new Map<string, { total: number; passed: number }>();
  for (const c of cases) {
    const mod = String(c.module ?? 'OTHER');
    const entry = byModule.get(mod) ?? { total: 0, passed: 0 };
    entry.total += 1;
    if (String(c.status).toUpperCase() === 'PASS') entry.passed += 1;
    byModule.set(mod, entry);
  }
  return { counts, byModule };
}

function drawDashboardPage(canvas: Canvas, facts: ReportFacts) {
  const s = facts.strategy ?? {};
  const cases = facts.testCases ?? [];
  const { counts, byModule } = summarizeCases(cases);
  const healthScore = Number(facts.health?.healthScore ?? 0);
  const passed = counts.PASS;
  const failed = counts.FAIL;
  const criticalFailures = cases.filter((c) => String(c.status).toUpperCase() === 'FAIL' && String(c.severity).toUpperCase() === 'CRITICAL').length;

  canvas.startPage();

  // Title block.
  canvas.text('Strategy First-Time Test Report', MARGIN, canvas.y, { font: 'F2', size: 17, color: C.navy });
  canvas.y -= 18;
  const title = String(s.name ?? s.id ?? 'Strategy');
  const titleLines = wrapText(title, CONTENT_W, 12);
  for (const line of titleLines) {
    canvas.text(line, MARGIN, canvas.y, { font: 'F2', size: 12, color: C.navySoft });
    canvas.y -= 15;
  }
  const meta = [
    `Strategy ID: ${s.id ?? '-'}`,
    `Version: ${s.version ?? '-'}`,
    `Run: ${facts.run?.id ?? '-'}`,
    `Report: ${facts.reportVersion}`,
    `Generated: ${facts.generatedAt}`,
  ].join('  |  ');
  canvas.paragraph(meta, { size: 7.4, lead: 10, color: C.muted, font: 'F3' });
  canvas.y -= 4;

  // KPI cards.
  const cards = [
    { label: 'HEALTH SCORE', value: `${Math.round(healthScore * 10) / 10}/100`, sub: facts.health?.criticalOverride ? 'Critical override active' : 'Weighted quality score', accent: healthScore >= 85 ? C.success : healthScore >= 60 ? C.warning : C.danger },
    { label: 'TEST CASES', value: String(cases.length), sub: `${passed} passed / ${counts.PENDING} pending`, accent: C.info },
    { label: 'FAILED TESTS', value: String(failed), sub: `${cases.filter((c) => c.severity === 'HIGH' && c.status === 'FAIL').length} high severity`, accent: failed === 0 ? C.success : C.danger },
    { label: 'CRITICAL FAILURES', value: String(criticalFailures), sub: `Signature violation: ${facts.safetyResult?.loopPreventionPassed ? 'none' : 'detected'}`, accent: criticalFailures === 0 ? C.success : C.danger },
  ];
  const gap = 10;
  const cardW = (CONTENT_W - gap * (cards.length - 1)) / cards.length;
  const cardH = 54;
  const cardTop = canvas.y;
  cards.forEach((card, i) => {
    const x = MARGIN + i * (cardW + gap);
    canvas.rect(x, cardTop - cardH, cardW, cardH, C.panel, 5, C.grid);
    canvas.rect(x, cardTop - cardH, 4, cardH, card.accent);
    canvas.text(card.label, x + 10, cardTop - 14, { font: 'F2', size: 6.6, color: C.muted });
    canvas.text(card.value, x + 10, cardTop - 33, { font: 'F2', size: 15, color: C.navy });
    canvas.text(card.sub, x + 10, cardTop - 45, { size: 6.1, color: C.muted });
  });
  canvas.y = cardTop - cardH - 12;

  // Main charts row: health components + outcome distribution.
  const leftW = 242;
  const rightX = MARGIN + leftW + 12;
  const rightW = CONTENT_W - leftW - 12;
  const topRowH = 200;
  const topRowBottom = canvas.y - topRowH;

  drawPanel(canvas, 'Health Score Components', MARGIN, topRowBottom, leftW, topRowH);
  const components: ChartItem[] = (facts.health?.breakdown ?? []).map((b) => ({
    label: String(b.label ?? b.key ?? ''),
    value: Number(b.percent ?? 0),
    max: 100,
    display: `${b.percent ?? 0}%`,
    color: Number(b.percent ?? 0) >= 85 ? C.success : Number(b.percent ?? 0) >= 60 ? C.warning : C.danger,
  }));
  drawHorizontalBars(canvas, MARGIN + 10, topRowBottom + topRowH - 32, leftW - 20, topRowH - 44, components, C.navySoft);

  drawPanel(canvas, 'Test Outcomes', rightX, topRowBottom, rightW, 92);
  drawStackedBar(canvas, rightX + 10, topRowBottom + 64, rightW - 20, [
    { label: 'PASS', value: counts.PASS, color: C.success },
    { label: 'FAIL', value: counts.FAIL, color: C.danger },
    { label: 'PENDING', value: counts.PENDING, color: C.warning },
    { label: 'SKIPPED', value: counts.SKIPPED, color: C.muted },
  ]);

  const modulePanelY = topRowBottom + 100;
  const modulePanelH = 100;
  drawPanel(canvas, 'Module Pass Rates', rightX, modulePanelY, rightW, modulePanelH);
  const moduleItems: ChartItem[] = Array.from(byModule.entries()).map(([mod, v]) => ({
    label: mod.replace(/_/g, ' '),
    value: v.total > 0 ? Math.round((v.passed / v.total) * 100) : 0,
    max: 100,
    display: `${v.passed}/${v.total}`,
    color: v.passed === v.total ? C.success : C.danger,
  }));
  drawHorizontalBars(canvas, rightX + 10, modulePanelY + modulePanelH - 30, rightW - 20, modulePanelH - 36, moduleItems, C.info);

  canvas.y = topRowBottom - 12;

  // Latency chart.
  const latH = 88;
  const latBottom = canvas.y - latH;
  drawPanel(canvas, 'Execution Latency Overview', MARGIN, latBottom, CONTENT_W, latH);
  const lat = facts.metrics?.executionLatencyMs;
  const latencyItems: ChartItem[] = lat
    ? [
        { label: 'Average', value: Number(lat.avg ?? 0), display: `${Number(lat.avg ?? 0).toFixed(2)} ms`, color: C.info },
        { label: 'p50', value: Number(lat.p50 ?? 0), display: `${Number(lat.p50 ?? 0).toFixed(2)} ms`, color: C.info },
        { label: 'p95', value: Number(lat.p95 ?? 0), display: `${Number(lat.p95 ?? 0).toFixed(2)} ms`, color: C.warning },
        { label: 'p99', value: Number(lat.p99 ?? 0), display: `${Number(lat.p99 ?? 0).toFixed(2)} ms`, color: Number(lat.p99 ?? 0) <= 25 ? C.success : C.danger },
        { label: 'Max', value: Number(lat.max ?? 0), display: `${Number(lat.max ?? 0).toFixed(2)} ms`, color: C.navySoft },
      ]
    : [];
  drawHorizontalBars(canvas, MARGIN + 12, latBottom + latH - 32, CONTENT_W - 24, latH - 44, latencyItems, C.info);
  canvas.y = latBottom - 12;

  // Release summary panel.
  const approval = facts.approval as any;
  const releaseStatus = String(approval?.releaseStatus ?? facts.run?.releaseStatus ?? 'TESTING');
  const summaryH = 76;
  const summaryBottom = canvas.y - summaryH;
  canvas.rect(MARGIN, summaryBottom, CONTENT_W, summaryH, C.panelAlt, 6, C.grid);
  canvas.rect(MARGIN, summaryBottom, 4, summaryH, releaseStatus === 'LIVE_APPROVED' ? C.success : releaseStatus === 'BLOCKED' ? C.danger : C.gold);
  canvas.text('Release Summary', MARGIN + 12, summaryBottom + summaryH - 17, { font: 'F2', size: 9, color: C.navy });
  const summaryLines = [
    `Release status: ${releaseStatus}   |   Trigger: ${facts.run?.trigger ?? '-'} (scope ${facts.run?.scope ?? 'ALL'})`,
    `Config hash: ${String(facts.run?.configHash ?? '-').slice(0, 72)}`,
    `Open bugs: ${(facts.bugs ?? []).filter((b) => !['RESOLVED', 'CLOSED'].includes(String(b.status ?? 'OPEN').toUpperCase())).length}   |   Safety loop prevention: ${facts.safetyResult?.loopPreventionPassed ? 'PASS' : 'FAIL'}   |   Duplicate order protection: ${facts.safetyResult?.duplicateOrderPreventionPassed ? 'PASS' : 'FAIL'}`,
  ];
  summaryLines.forEach((line, idx) => {
    canvas.text(line.length > 116 ? `${line.slice(0, 113)}...` : line, MARGIN + 12, summaryBottom + summaryH - 34 - idx * 13, { size: 7.4, color: C.slate });
  });
}

/** Draws a Markdown table block with repeated header across page breaks. */
function drawTableBlock(canvas: Canvas, rows: string[]) {
  const parsed = rows
    .map((row) => {
      const trimmed = row.trim().replace(/^\|/, '').replace(/\|$/, '');
      const cells: string[] = [];
      let cur = '';
      for (let i = 0; i < trimmed.length; i++) {
        if (trimmed[i] === '\\' && trimmed[i + 1] === '|') {
          cur += '|';
          i += 1;
        } else if (trimmed[i] === '|') {
          cells.push(cur.trim());
          cur = '';
        } else {
          cur += trimmed[i];
        }
      }
      cells.push(cur.trim());
      return cells;
    })
    .filter((cells) => !cells.every((cell) => /^:?-{3,}:?$/.test(cell) || cell === ''));
  if (parsed.length === 0) return;
  const colCount = Math.max(...parsed.map((r) => r.length));
  const widths = Array.from({ length: colCount }, () => (CONTENT_W - 2) / colCount);
  const fontSize = colCount >= 6 ? 5.8 : 6.5;
  const lineH = fontSize + 2;
  const pad = 3;

  const drawRow = (cells: string[], header: boolean) => {
    const wrapped = Array.from({ length: colCount }, (_, i) =>
      wrapText(stripInlineMarkdown(cells[i] ?? ''), widths[i] - pad * 2, fontSize, true),
    );
    const lines = Math.max(1, ...wrapped.map((w) => w.length));
    const rowH = lines * lineH + pad * 2;
    if (canvas.y - rowH < CONTENT_BOTTOM) {
      canvas.startPage();
      drawTableBlockHeader(canvas, parsed[0], widths, fontSize, lineH, pad, drawRow);
      return;
    }
    const top = canvas.y;
    if (header) {
      canvas.rect(MARGIN, top - rowH, CONTENT_W, rowH, C.navySoft);
    } else {
      canvas.rect(MARGIN, top - rowH, CONTENT_W, rowH, C.white);
      canvas.line(MARGIN, top - rowH, MARGIN + CONTENT_W, top - rowH, C.grid, 0.4);
    }
    let x = MARGIN;
    wrapped.forEach((cellLines, ci) => {
      const color = header ? C.white : C.slate;
      cellLines.forEach((line, li) => {
        canvas.text(line, x + pad, top - pad - fontSize - li * lineH + 1, { font: 'F3', size: fontSize, color });
      });
      if (ci > 0) canvas.line(x, top, x, top - rowH, header ? C.white : C.grid, 0.4);
      x += widths[ci];
    });
    canvas.y = top - rowH;
  };

  drawRow(parsed[0], true);
  for (let i = 1; i < parsed.length; i++) drawRow(parsed[i], false);
}

function drawTableBlockHeader(
  canvas: Canvas,
  header: string[],
  widths: number[],
  fontSize: number,
  lineH: number,
  pad: number,
  _drawRow: (cells: string[], header: boolean) => void,
) {
  const wrapped = widths.map((w, i) => wrapText(stripInlineMarkdown(header[i] ?? ''), w - pad * 2, fontSize, true));
  const lines = Math.max(1, ...wrapped.map((w) => w.length));
  const rowH = lines * lineH + pad * 2;
  const top = canvas.y;
  canvas.rect(MARGIN, top - rowH, CONTENT_W, rowH, C.navySoft);
  let x = MARGIN;
  wrapped.forEach((cellLines, ci) => {
    cellLines.forEach((line, li) => {
      canvas.text(line, x + pad, top - pad - fontSize - li * lineH + 1, { font: 'F3', size: fontSize, color: C.white });
    });
    if (ci > 0) canvas.line(x, top, x, top - rowH, C.white, 0.4);
    x += widths[ci];
  });
  canvas.y = top - rowH;
}

function renderMarkdownBody(canvas: Canvas, markdown: string) {
  const lines = markdown.split(/\r?\n/);
  let start = lines.findIndex((line) => /^##\s+1\./.test(line));
  if (start < 0) start = 0;
  canvas.startPage();
  let i = start;
  while (i < lines.length) {
    const line = lines[i];
    if (line.startsWith('|')) {
      // Collect a whole table (may contain blank-free consecutive pipe rows).
      const block: string[] = [];
      while (i < lines.length && lines[i].startsWith('|')) {
        block.push(lines[i]);
        i += 1;
      }
      drawTableBlock(canvas, block);
      canvas.y -= 4;
      continue;
    }
    if (line.startsWith('### ')) {
      canvas.y -= 4;
      const text = stripInlineMarkdown(line.slice(4));
      canvas.ensure(26);
      canvas.text(text, MARGIN, canvas.y, { font: 'F2', size: 9.6, color: C.navySoft });
      canvas.y -= 14;
      i += 1;
      continue;
    }
    if (line.startsWith('## ')) {
      const text = stripInlineMarkdown(line.slice(3));
      canvas.ensure(40);
      if (canvas.y < CONTENT_TOP - 4) canvas.y -= 7;
      canvas.rect(MARGIN, canvas.y - 4, 18, 2, C.gold);
      canvas.text(text, MARGIN, canvas.y - 16, { font: 'F2', size: 11.6, color: C.navy });
      canvas.line(MARGIN, canvas.y - 21, MARGIN + CONTENT_W, canvas.y - 21, C.grid, 0.5);
      canvas.y -= 30;
      i += 1;
      continue;
    }
    if (line.startsWith('# ')) {
      const text = stripInlineMarkdown(line.slice(2));
      canvas.ensure(30);
      canvas.text(text, MARGIN, canvas.y, { font: 'F2', size: 14, color: C.navy });
      canvas.y -= 20;
      i += 1;
      continue;
    }
    if (line.trim() === '') {
      canvas.y -= 4;
      i += 1;
      continue;
    }
    if (/^\s*[-*]\s+/.test(line)) {
      const text = stripInlineMarkdown(line.replace(/^\s*[-*]\s+/, ''));
      canvas.paragraph(`\u2022 ${text}`, { indent: 8, size: 8.4, lead: 11, color: C.slate });
      i += 1;
      continue;
    }
    const text = stripInlineMarkdown(line);
    canvas.paragraph(text, { size: 8.4, lead: 11, color: C.slate });
    i += 1;
  }
}

function assemblePdf(pages: string[][]): Buffer {
  // Object order: 1 Catalog, 2 Pages, 3 F1 Helvetica, 4 F2 Helvetica-Bold,
  // 5 F3 Courier, then Page + Contents pairs starting at object 6.
  const objects: string[] = [];
  objects.push('<< /Type /Catalog /Pages 2 0 R >>');
  const kids = pages.map((_, idx) => `${6 + idx * 2} 0 R`).join(' ');
  objects.push(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>');

  pages.forEach((ops, idx) => {
    const contentNum = 7 + idx * 2;
    const stream = ops.join('\n');
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${contentNum} 0 R >>`,
    );
    objects.push(`<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`);
  });

  const chunks: string[] = ['%PDF-1.4\n'];
  const offsets: number[] = [0];
  let offset = Buffer.byteLength(chunks[0], 'latin1');
  objects.forEach((body, idx) => {
    const objText = `${idx + 1} 0 obj\n${body}\nendobj\n`;
    offsets.push(offset);
    chunks.push(objText);
    offset += Buffer.byteLength(objText, 'latin1');
  });
  const xrefOffset = offset;
  const xrefLines = ['xref', `0 ${objects.length + 1}`, '0000000000 65535 f '];
  for (let i = 1; i <= objects.length; i++) xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n `);
  chunks.push(`${xrefLines.join('\n')}\n`);
  chunks.push(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);
  return Buffer.from(chunks.join(''), 'latin1');
}

export function buildRichTestReportPdf(facts: ReportFacts, markdown: string): Buffer {
  const canvas = new Canvas();
  drawDashboardPage(canvas, facts);
  renderMarkdownBody(canvas, markdown);

  // Append footer to every page after the page count is known.
  const total = canvas.pages.length;
  const strategyId = String(facts.strategy?.id ?? '-').slice(0, 42);
  const reportVersion = String(facts.reportVersion ?? 'v1');
  canvas.pages.forEach((ops, index) => {
    ops.push(`${n(C.slate[0])} ${n(C.slate[1])} ${n(C.slate[2])} RG 0.5 w ${MARGIN} 34 m ${PAGE_W - MARGIN} 34 l S`);
    const footer = `ALGO STRATEGY FACTORY  |  Strategy Test Report ${reportVersion}  |  ${strategyId}  |  Page ${index + 1} of ${total}`;
    ops.push(
      `BT /F1 7 Tf ${n(C.muted[0])} ${n(C.muted[1])} ${n(C.muted[2])} rg 1 0 0 1 ${MARGIN} 22 Tm (${pdfEscape(footer)}) Tj ET`,
    );
  });

  return assemblePdf(canvas.pages);
}
