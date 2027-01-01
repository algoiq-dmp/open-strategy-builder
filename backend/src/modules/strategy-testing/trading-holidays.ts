import * as fs from 'fs';
import * as path from 'path';

/**
 * P2-04: NSE trading-holiday calendar for automatic morning checks.
 *
 * Built-in holidays mirror Kuber Alpha's TradingCalendarService default (NSE
 * circular NSE/FAOP/71777 dated 12 Dec 2025) for 2026. Future years can be
 * supplied without code changes via STRATEGY_TESTING_TRADING_HOLIDAYS_FILE, a
 * JSON file containing either:
 *   { "holidays": [{ "date": "2027-01-26", "description": "Republic Day" }] }
 * or
 *   { "holidays": { "2027-01-26": "Republic Day" } }
 * Also supports an optional "coveredYears" array for documentation; unknown
 * years are not treated as holidays (automatic checks continue on weekdays and
 * fail closed on stale data) until the owner supplies the next year's list.
 *
 * Manual morning checks are never skipped by this helper; it only prevents
 * automatic checks from recording false FAILED rows on known exchange holidays.
 */

export interface TradingHolidayEntry {
  date: string; // YYYY-MM-DD (IST calendar date)
  description: string;
}

export interface TradingHolidayEvaluation {
  isHoliday: boolean;
  reason?: 'MARKET_HOLIDAY';
  description?: string;
  source: 'builtin' | 'config' | 'none';
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// NSE F&O trading holidays 2026 (NSE circular NSE/FAOP/71777, 12 Dec 2025).
export const NSE_HOLIDAYS_2026: TradingHolidayEntry[] = [
  { date: '2026-01-26', description: 'Republic Day' },
  { date: '2026-03-03', description: 'Holi' },
  { date: '2026-03-26', description: 'Shri Ram Navami' },
  { date: '2026-03-31', description: 'Shri Mahavir Jayanti' },
  { date: '2026-04-03', description: 'Good Friday' },
  { date: '2026-04-14', description: 'Dr. Baba Saheb Ambedkar Jayanti' },
  { date: '2026-05-01', description: 'Maharashtra Day' },
  { date: '2026-05-28', description: 'Bakri Id' },
  { date: '2026-06-26', description: 'Muharram' },
  { date: '2026-09-14', description: 'Ganesh Chaturthi' },
  { date: '2026-10-02', description: 'Mahatma Gandhi Jayanti' },
  { date: '2026-10-20', description: 'Dussehra' },
  { date: '2026-11-10', description: 'Diwali-Balipratipada' },
  { date: '2026-11-24', description: 'Prakash Gurpurb Sri Guru Nanak Dev' },
  { date: '2026-12-25', description: 'Christmas' },
];

function parseHolidayFile(filePath: string): TradingHolidayEntry[] {
  try {
    const full = path.resolve(filePath);
    if (!fs.existsSync(full)) return [];
    const parsed = JSON.parse(fs.readFileSync(full, 'utf8'));
    const raw = parsed?.holidays;
    const entries: TradingHolidayEntry[] = [];
    if (Array.isArray(raw)) {
      for (const item of raw) {
        const date = String(item?.date ?? '').trim();
        if (!DATE_RE.test(date)) continue;
        entries.push({ date, description: String(item?.description ?? 'Exchange holiday').trim() || 'Exchange holiday' });
      }
    } else if (raw && typeof raw === 'object') {
      for (const [dateKey, value] of Object.entries(raw)) {
        const date = String(dateKey ?? '').trim();
        if (!DATE_RE.test(date)) continue;
        const description =
          typeof value === 'string'
            ? value.trim()
            : String((value as any)?.description ?? '').trim();
        entries.push({ date, description: description || 'Exchange holiday' });
      }
    }
    return entries;
  } catch {
    // Invalid/unreadable override is ignored; built-in calendar remains active.
    return [];
  }
}

export function getNseHolidayEntries(env: NodeJS.ProcessEnv = process.env): {
  entries: TradingHolidayEntry[];
  source: 'builtin' | 'config';
} {
  const configuredPath = String(env.STRATEGY_TESTING_TRADING_HOLIDAYS_FILE ?? '').trim();
  const configured = configuredPath ? parseHolidayFile(configuredPath) : [];
  if (configured.length > 0) {
    // Config entries extend/override by date while keeping built-in 2026 dates.
    const byDate = new Map<string, TradingHolidayEntry>();
    for (const entry of NSE_HOLIDAYS_2026) byDate.set(entry.date, entry);
    for (const entry of configured) byDate.set(entry.date, entry);
    return { entries: Array.from(byDate.values()), source: 'config' };
  }
  return { entries: NSE_HOLIDAYS_2026, source: 'builtin' };
}

/** Evaluates an IST calendar date (YYYY-MM-DD) against the NSE holiday calendar. */
export function evaluateNseTradingHoliday(
  dateIst: string,
  env: NodeJS.ProcessEnv = process.env,
): TradingHolidayEvaluation {
  const { entries, source } = getNseHolidayEntries(env);
  const match = entries.find((entry) => entry.date === dateIst);
  if (match) {
    return {
      isHoliday: true,
      reason: 'MARKET_HOLIDAY',
      description: match.description,
      source,
    };
  }
  return { isHoliday: false, source: 'none' };
}
