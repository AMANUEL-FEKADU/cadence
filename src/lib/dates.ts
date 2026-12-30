import { MONTH_SHORT, WEEKDAY_SHORT } from '../types';

/** Format a local Date object to YYYY-MM-DD without UTC timezone drift */
export function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Parse YYYY-MM-DD into a local midnight Date */
export function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 0);
}

/** Extract YYYY-MM from YYYY-MM-DD */
export function getMonthKey(dateKey: string): string {
  return dateKey.slice(0, 7);
}

/** Extract DD from YYYY-MM-DD */
export function getDayPart(dateKey: string): string {
  return dateKey.slice(8, 10);
}

/** Build the map key used inside MonthLog.entries */
export function entryKey(habitId: string, dateKey: string): string {
  return `${habitId}_${getDayPart(dateKey)}`;
}

/** Today's local YYYY-MM-DD string */
export function getTodayKey(): string {
  return toDateKey(new Date());
}

/** Shift a date key by delta days */
export function addDays(dateKey: string, delta: number): string {
  const d = parseDateKey(dateKey);
  d.setDate(d.getDate() + delta);
  return toDateKey(d);
}

/** Difference in calendar days (a - b) */
export function diffDays(a: string, b: string): number {
  const da = parseDateKey(a);
  const db = parseDateKey(b);
  return Math.round((da.getTime() - db.getTime()) / 86400000);
}

/** Day of week 0=Sun..6=Sat */
export function getDayOfWeek(dateKey: string): number {
  return parseDateKey(dateKey).getDay();
}

/** Human-friendly display date e.g. "Mon, Dec 28" */
export function formatShortDate(dateKey: string): string {
  const d = parseDateKey(dateKey);
  return `${WEEKDAY_SHORT[d.getDay()]}, ${MONTH_SHORT[d.getMonth()]} ${d.getDate()}`;
}

/** Human-friendly full date e.g. "Monday, December 28, 2026" */
export function formatLongDate(dateKey: string): string {
  const d = parseDateKey(dateKey);
  return d.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

/** Format HH:MM (24h) into "9:00 AM" */
export function formatTime12h(timeStr: string): string {
  if (!timeStr || !/^\d{2}:\d{2}$/.test(timeStr)) return '';
  const [hStr, mStr] = timeStr.split(':');
  const h = Number(hStr);
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${mStr} ${period}`;
}

/** Get the last N month keys including the current month */
export function getRecentMonthKeys(count = 13): string[] {
  const now = new Date();
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    keys.push(`${y}-${m}`);
  }
  return keys;
}

/** Get a rolling list of YYYY-MM-DD keys ending at endKey (inclusive) */
export function getDateRangeKeys(days: number, endKey: string = getTodayKey()): string[] {
  const result: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    result.push(addDays(endKey, -i));
  }
  return result;
}

export interface HeatmapCell {
  dateKey: string;
  dayOfWeek: number;
  isFuture: boolean;
  isOutOfRange: boolean;
}

export interface HeatmapWeekColumn {
  cells: HeatmapCell[];
  monthLabel: string | null;
}

/**
 * Builds GitHub-style vertical week columns aligned to weekStartsOn (0=Sun, 1=Mon).
 */
export function buildHeatmapGrid(
  rangeDays: number,
  weekStartsOn: 0 | 1 = 1,
  endKey: string = getTodayKey()
): HeatmapWeekColumn[] {
  const rangeStart = addDays(endKey, -(rangeDays - 1));
  const startDate = parseDateKey(rangeStart);
  const startOffset = (startDate.getDay() - weekStartsOn + 7) % 7;
  const gridStart = addDays(rangeStart, -startOffset);

  const endDate = parseDateKey(endKey);
  const endOffset = (weekStartsOn + 6 - endDate.getDay() + 7) % 7;
  const gridEnd = addDays(endKey, endOffset);

  const columns: HeatmapWeekColumn[] = [];
  let cursor = gridStart;
  let lastMonthLabeled = -1;

  while (cursor <= gridEnd) {
    const cells: HeatmapCell[] = [];
    let colMonthLabel: string | null = null;

    for (let row = 0; row < 7; row++) {
      const d = parseDateKey(cursor);
      const isFuture = cursor > endKey;
      const isOutOfRange = cursor < rangeStart || isFuture;

      if (d.getDate() <= 7 && !isOutOfRange && d.getMonth() !== lastMonthLabeled) {
        // Place label cleanly on the first week containing the start of a month
        colMonthLabel = MONTH_SHORT[d.getMonth()];
        lastMonthLabeled = d.getMonth();
      } else if (columns.length === 0 && row === 6 && !colMonthLabel) {
        const firstInRange = parseDateKey(rangeStart);
        colMonthLabel = MONTH_SHORT[firstInRange.getMonth()];
        lastMonthLabeled = firstInRange.getMonth();
      }

      cells.push({
        dateKey: cursor,
        dayOfWeek: d.getDay(),
        isFuture,
        isOutOfRange,
      });
      cursor = addDays(cursor, 1);
    }

    columns.push({ cells, monthLabel: colMonthLabel });
  }

  // Prevent colliding month labels in the first two columns
  if (columns.length >= 2 && columns[0].monthLabel && columns[1].monthLabel) {
    columns[0].monthLabel = null;
  }

  return columns;
}

/** Generate a safe URL/Firestore-friendly ID */
export function generateId(prefix = 'hab'): string {
  const rand =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${rand}`;
}
