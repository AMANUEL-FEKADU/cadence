import {
  BackupPayload,
  HABIT_CATEGORIES,
  Habit,
  MonthLog,
  UserSettings,
  WEEKDAY_SHORT,
} from '../types';
import { addDays, formatLongDate, getTodayKey } from './dates';
import { computeHabitStats, getLogEntry, isEntryComplete } from './streaks';

function downloadBlob(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeCsvCell(value: string | number | boolean): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/** 1. Export full lossless JSON backup */
export function exportJsonBackup(
  settings: UserSettings,
  habits: Habit[],
  months: Record<string, MonthLog>
): void {
  const payload: BackupPayload = {
    app: 'cadence-habit-tracker',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings,
    habits,
    months,
  };
  const dateStamp = getTodayKey();
  downloadBlob(
    JSON.stringify(payload, null, 2),
    `cadence-backup-${dateStamp}.json`,
    'application/json;charset=utf-8'
  );
}

/** 2. Export Habit Summary CSV (streaks, rates, totals, schedule) */
export function exportSummaryCsv(
  habits: Habit[],
  months: Record<string, MonthLog>
): void {
  const today = getTodayKey();
  const headers = [
    'Habit Name',
    'Category',
    'Time of Day',
    'Type',
    'Target',
    'Unit',
    'Frequency',
    'Current Streak (days)',
    'Longest Streak (days)',
    '7-Day Rate (%)',
    '30-Day Rate (%)',
    '90-Day Rate (%)',
    'All-Time Rate (%)',
    'Total Completed',
    'Total Skipped',
    'Reminder Time',
    'Archived',
    'Start Date',
  ];

  const rows = habits.map((h) => {
    const s = computeHabitStats(h, months, today);
    return [
      h.name,
      h.category,
      h.timeOfDay,
      h.type,
      h.targetValue,
      h.unit,
      h.frequency,
      s.currentStreak,
      s.longestStreak,
      s.rate7d,
      s.rate30d,
      s.rate90d,
      s.rateAll,
      s.totalCompleted,
      s.totalSkipped,
      h.reminderEnabled ? h.reminderTime : '',
      h.archived ? 'Yes' : 'No',
      h.createdDate,
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  const csv = [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
  downloadBlob(csv, `cadence-summary-${today}.csv`, 'text/csv;charset=utf-8');
}

/** 3. Export flat Daily Check-in Log CSV (ideal for Excel / Sheets / analytics) */
export function exportLogsCsv(
  habits: Habit[],
  months: Record<string, MonthLog>,
  daysBack = 365
): void {
  const today = getTodayKey();
  const start = addDays(today, -(daysBack - 1));
  const headers = ['Date', 'Habit', 'Category', 'Status', 'Value', 'Target', 'Unit', 'Note'];

  const rows: string[] = [];
  let cursor = start;
  while (cursor <= today) {
    for (const h of habits) {
      const entry = getLogEntry(months, h.id, cursor);
      if (!entry) continue;
      rows.push(
        [
          cursor,
          h.name,
          h.category,
          entry.status,
          entry.value,
          h.targetValue,
          h.unit,
          entry.note || '',
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }
    cursor = addDays(cursor, 1);
  }

  const csv = [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
  downloadBlob(csv, `cadence-logs-${today}.csv`, 'text/csv;charset=utf-8');
}

/** 4. Build Markdown report string */
export function buildMarkdownReport(
  habits: Habit[],
  months: Record<string, MonthLog>
): string {
  const today = getTodayKey();
  const active = habits.filter((h) => !h.archived);

  const lines: string[] = [
    `# Cadence Habit Report`,
    `Generated on ${formatLongDate(today)}`,
    ``,
    `| Habit | Category | Current Streak | Best Streak | 30-Day Rate | Total Logs |`,
    `| :--- | :--- | ---: | ---: | ---: | ---: |`,
  ];

  for (const h of active) {
    const s = computeHabitStats(h, months, today);
    lines.push(
      `| ${h.name} | ${h.category} | ${s.currentStreak}d | ${s.longestStreak}d | ${s.rate30d}% | ${s.totalCompleted} |`
    );
  }

  lines.push(``, `## Recent 7-Day Snapshot`, ``);
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(today, -(6 - i)));
  lines.push(
    `| Habit | ${weekDays.map((d) => d.slice(5)).join(' | ')} |`,
    `| :--- | ${weekDays.map(() => ':---:').join(' | ')} |`
  );
  for (const h of active) {
    const marks = weekDays.map((d) => {
      const entry = getLogEntry(months, h.id, d);
      if (isEntryComplete(h, entry)) return 'Done';
      if (entry?.status === 'skipped') return 'Skip';
      return '—';
    });
    lines.push(`| ${h.name} | ${marks.join(' | ')} |`);
  }

  return lines.join('\n');
}

export function exportMarkdownReport(
  habits: Habit[],
  months: Record<string, MonthLog>
): void {
  const md = buildMarkdownReport(habits, months);
  downloadBlob(md, `cadence-report-${getTodayKey()}.md`, 'text/markdown;charset=utf-8');
}

/** 5. Export RFC 5545 .ics calendar file for recurring daily habit reminders */
export function exportRemindersIcs(habits: Habit[]): number {
  const withReminders = habits.filter(
    (h) => !h.archived && h.reminderEnabled && /^\d{2}:\d{2}$/.test(h.reminderTime)
  );
  if (withReminders.length === 0) return 0;

  const icsDayCodes = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  const now = new Date();
  const stampDate = now.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const todayCompact = getTodayKey().replace(/-/g, '');

  const events: string[] = [];
  for (const h of withReminders) {
    const [hh, mm] = h.reminderTime.split(':');
    const endHour = String((Number(hh) + (Number(mm) >= 45 ? 1 : 0)) % 24).padStart(2, '0');
    const endMin = String((Number(mm) + 15) % 60).padStart(2, '0');

    let rrule = 'FREQ=DAILY';
    if (h.frequency === 'weekdays') {
      rrule = 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR';
    } else if (h.frequency === 'weekends') {
      rrule = 'FREQ=WEEKLY;BYDAY=SA,SU';
    } else if (h.frequency === 'custom' && h.customDays.length > 0) {
      rrule = `FREQ=WEEKLY;BYDAY=${h.customDays.map((d) => icsDayCodes[d]).join(',')}`;
    }

    const summary = `Habit: ${h.name}`.replace(/[,;\\]/g, ' ');
    const description = (h.reminderMessage || h.description || `Daily reminder for ${h.name}`)
      .replace(/\r?\n/g, ' ')
      .replace(/[,;\\]/g, ' ');

    events.push(
      [
        'BEGIN:VEVENT',
        `UID:${h.id}@cadence.app`,
        `DTSTAMP:${stampDate}`,
        `DTSTART:${todayCompact}T${hh}${mm}00`,
        `DTEND:${todayCompact}T${endHour}${endMin}00`,
        `RRULE:${rrule}`,
        `SUMMARY:${summary}`,
        `DESCRIPTION:${description}`,
        'BEGIN:VALARM',
        'TRIGGER:-PT0M',
        'ACTION:DISPLAY',
        `DESCRIPTION:${summary}`,
        'END:VALARM',
        'END:VEVENT',
      ].join('\r\n')
    );
  }

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Cadence//Habit Tracker//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...events,
    'END:VCALENDAR',
  ].join('\r\n');

  downloadBlob(ics, `cadence-reminders-${getTodayKey()}.ics`, 'text/calendar;charset=utf-8');
  return withReminders.length;
}

/** 6. Strict parser/validator for imported JSON backups */
export interface ParsedImportResult {
  valid: boolean;
  error?: string;
  habits?: Habit[];
  months?: Record<string, MonthLog>;
  settings?: Partial<UserSettings>;
  entryCount?: number;
}

export function parseBackupJson(rawText: string): ParsedImportResult {
  try {
    const data = JSON.parse(rawText);
    if (!data || typeof data !== 'object') {
      return { valid: false, error: 'Invalid JSON file format.' };
    }
    if (!Array.isArray(data.habits)) {
      return { valid: false, error: 'Backup is missing a valid habits array.' };
    }

    const validHabits: Habit[] = [];
    for (const raw of data.habits.slice(0, 200)) {
      if (!raw || typeof raw.name !== 'string' || !raw.name.trim()) continue;
      const category = HABIT_CATEGORIES.includes(raw.category) ? raw.category : 'Personal';
      const id =
        typeof raw.id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(raw.id)
          ? raw.id
          : `hab_${Math.random().toString(36).slice(2, 12)}`;
      validHabits.push({
        id,
        userId: typeof raw.userId === 'string' ? raw.userId : 'local',
        name: raw.name.trim().slice(0, 80),
        description: typeof raw.description === 'string' ? raw.description.slice(0, 240) : '',
        category,
        color:
          typeof raw.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.color)
            ? raw.color
            : '#10B981',
        timeOfDay: ['morning', 'afternoon', 'evening', 'anytime'].includes(raw.timeOfDay)
          ? raw.timeOfDay
          : 'anytime',
        type: raw.type === 'quantity' ? 'quantity' : 'boolean',
        targetValue:
          typeof raw.targetValue === 'number' && raw.targetValue >= 1
            ? Math.min(10000, Math.round(raw.targetValue))
            : 1,
        unit: typeof raw.unit === 'string' ? raw.unit.slice(0, 24) : '',
        frequency: ['daily', 'weekdays', 'weekends', 'custom'].includes(raw.frequency)
          ? raw.frequency
          : 'daily',
        customDays: Array.isArray(raw.customDays)
          ? raw.customDays
              .filter((d: unknown) => typeof d === 'number' && d >= 0 && d <= 6)
              .slice(0, 7)
          : [],
        reminderEnabled: Boolean(raw.reminderEnabled),
        reminderTime:
          typeof raw.reminderTime === 'string' &&
          /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(raw.reminderTime)
            ? raw.reminderTime
            : '',
        reminderMessage:
          typeof raw.reminderMessage === 'string' ? raw.reminderMessage.slice(0, 140) : '',
        archived: Boolean(raw.archived),
        order: typeof raw.order === 'number' ? raw.order : validHabits.length,
        createdDate:
          typeof raw.createdDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.createdDate)
            ? raw.createdDate
            : getTodayKey(),
      });
    }

    const months: Record<string, MonthLog> = {};
    let entryCount = 0;
    if (data.months && typeof data.months === 'object') {
      for (const [mk, bucket] of Object.entries(data.months as Record<string, any>)) {
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mk) || !bucket || typeof bucket !== 'object') {
          continue;
        }
        const cleanEntries: Record<string, { value: number; status: 'done' | 'skipped'; note: string }> = {};
        if (bucket.entries && typeof bucket.entries === 'object') {
          for (const [ek, ev] of Object.entries(bucket.entries as Record<string, any>)) {
            if (!ev || typeof ev !== 'object') continue;
            cleanEntries[ek] = {
              value: typeof ev.value === 'number' ? ev.value : 1,
              status: ev.status === 'skipped' ? 'skipped' : 'done',
              note: typeof ev.note === 'string' ? ev.note.slice(0, 300) : '',
            };
            entryCount++;
          }
        }
        const cleanNotes: Record<string, string> = {};
        if (bucket.dailyNotes && typeof bucket.dailyNotes === 'object') {
          for (const [dk, dv] of Object.entries(bucket.dailyNotes as Record<string, any>)) {
            if (/^(0[1-9]|[12][0-9]|3[01])$/.test(dk) && typeof dv === 'string') {
              cleanNotes[dk] = dv.slice(0, 500);
            }
          }
        }
        months[mk] = {
          userId: 'local',
          monthKey: mk,
          entries: cleanEntries,
          dailyNotes: cleanNotes,
        };
      }
    }

    return {
      valid: true,
      habits: validHabits,
      months,
      settings: data.settings && typeof data.settings === 'object' ? data.settings : undefined,
      entryCount,
    };
  } catch {
    return { valid: false, error: 'Could not parse JSON. Make sure you selected a valid Cadence backup file.' };
  }
}

export function formatScheduleLabel(habit: Habit): string {
  switch (habit.frequency) {
    case 'daily':
      return 'Every day';
    case 'weekdays':
      return 'Mon–Fri';
    case 'weekends':
      return 'Sat–Sun';
    case 'custom':
      if (habit.customDays.length === 0) return 'Every day';
      return habit.customDays
        .slice()
        .sort((a, b) => a - b)
        .map((d) => WEEKDAY_SHORT[d])
        .join(', ');
    default:
      return 'Every day';
  }
}
