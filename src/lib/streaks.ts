import { Habit, HabitStats, LogEntry, MonthLog } from '../types';
import {
  addDays,
  entryKey,
  getDayOfWeek,
  getMonthKey,
  getTodayKey,
} from './dates';

/** Check if a habit is scheduled on a given YYYY-MM-DD date */
export function isHabitScheduled(habit: Habit, dateKey: string): boolean {
  const dow = getDayOfWeek(dateKey);
  switch (habit.frequency) {
    case 'daily':
      return true;
    case 'weekdays':
      return dow >= 1 && dow <= 5;
    case 'weekends':
      return dow === 0 || dow === 6;
    case 'custom':
      return habit.customDays.length === 0 ? true : habit.customDays.includes(dow);
    default:
      return true;
  }
}

/** Retrieve an entry from the monthly bucket map */
export function getLogEntry(
  months: Record<string, MonthLog>,
  habitId: string,
  dateKey: string
): LogEntry | null {
  const mk = getMonthKey(dateKey);
  const bucket = months[mk];
  if (!bucket) return null;
  return bucket.entries[entryKey(habitId, dateKey)] ?? null;
}

/** Retrieve a daily reflection note from the monthly bucket map */
export function getDailyNote(
  months: Record<string, MonthLog>,
  dateKey: string
): string {
  const mk = getMonthKey(dateKey);
  const bucket = months[mk];
  if (!bucket) return '';
  return bucket.dailyNotes[dateKey.slice(8, 10)] ?? '';
}

/** Is a habit considered completed on a given date? */
export function isEntryComplete(habit: Habit, entry: LogEntry | null): boolean {
  if (!entry) return false;
  if (entry.status === 'skipped') return false;
  if (habit.type === 'quantity') {
    return entry.value >= habit.targetValue;
  }
  return entry.status === 'done' || entry.value >= 1;
}

/** Is a habit skipped / frozen on a given date? */
export function isEntrySkipped(entry: LogEntry | null): boolean {
  return entry?.status === 'skipped';
}

/** Compute progress ratio [0..1] for a habit on a given date */
export function getHabitProgress(habit: Habit, entry: LogEntry | null): number {
  if (!entry || entry.status === 'skipped') return 0;
  if (habit.type === 'boolean') {
    return entry.status === 'done' || entry.value >= 1 ? 1 : 0;
  }
  return Math.min(1, Math.max(0, entry.value / Math.max(1, habit.targetValue)));
}

/** Summary of all active habits scheduled for a single day */
export interface DaySummary {
  dateKey: string;
  scheduledCount: number;
  completedCount: number;
  skippedCount: number;
  ratio: number; // 0..1
  level: 0 | 1 | 2 | 3 | 4; // GitHub-style intensity 0..4
  completedHabits: Habit[];
  missedHabits: Habit[];
}

export function getDaySummary(
  habits: Habit[],
  months: Record<string, MonthLog>,
  dateKey: string,
  filterHabitId?: string | null
): DaySummary {
  const targetHabits = habits.filter((h) => {
    if (h.archived) return false;
    if (filterHabitId && h.id !== filterHabitId) return false;
    if (dateKey < h.createdDate) return false;
    return isHabitScheduled(h, dateKey);
  });

  const completedHabits: Habit[] = [];
  const missedHabits: Habit[] = [];
  let skippedCount = 0;

  for (const h of targetHabits) {
    const entry = getLogEntry(months, h.id, dateKey);
    if (isEntryComplete(h, entry)) {
      completedHabits.push(h);
    } else if (isEntrySkipped(entry)) {
      skippedCount++;
    } else {
      missedHabits.push(h);
    }
  }

  const effectiveScheduled = Math.max(0, targetHabits.length - skippedCount);
  const completedCount = completedHabits.length;

  let ratio = 0;
  if (filterHabitId && targetHabits.length === 1) {
    const entry = getLogEntry(months, targetHabits[0].id, dateKey);
    ratio = getHabitProgress(targetHabits[0], entry);
  } else if (effectiveScheduled > 0) {
    ratio = completedCount / effectiveScheduled;
  } else if (completedCount > 0) {
    ratio = 1;
  }

  let level: 0 | 1 | 2 | 3 | 4 = 0;
  if (ratio > 0 && ratio < 0.26) level = 1;
  else if (ratio >= 0.26 && ratio < 0.56) level = 2;
  else if (ratio >= 0.56 && ratio < 0.85) level = 3;
  else if (ratio >= 0.85) level = 4;

  return {
    dateKey,
    scheduledCount: targetHabits.length,
    completedCount,
    skippedCount,
    ratio,
    level,
    completedHabits,
    missedHabits,
  };
}

/** Calculate comprehensive streak & completion rate metrics for a single habit */
export function computeHabitStats(
  habit: Habit,
  months: Record<string, MonthLog>,
  todayKey: string = getTodayKey()
): HabitStats {
  const startKey = habit.createdDate <= todayKey ? habit.createdDate : todayKey;

  let currentStreak = 0;
  let longestStreak = 0;
  let totalCompleted = 0;
  let totalSkipped = 0;
  let lastCompletedDate: string | null = null;

  // Walk backwards for current streak (skip days freeze streak; today is grace day if not done yet)
  let cursor = todayKey;
  let steps = 0;
  while (cursor >= startKey && steps <= 1200) {
    const scheduled = isHabitScheduled(habit, cursor);
    const entry = getLogEntry(months, habit.id, cursor);
    const done = isEntryComplete(habit, entry);
    const skipped = isEntrySkipped(entry);

    if (done) {
      currentStreak++;
      if (!lastCompletedDate) lastCompletedDate = cursor;
    } else if (skipped) {
      // Streak freeze: preserves streak without incrementing
    } else if (scheduled) {
      if (cursor === todayKey) {
        // Grace period for today so yesterday's active streak isn't prematurely zeroed
      } else {
        break;
      }
    }
    cursor = addDays(cursor, -1);
    steps++;
  }

  // Walk forward from createdDate to compute longest streak, totals, and last completed date
  let run = 0;
  let schedAll = 0;
  let doneAll = 0;

  let sched7 = 0;
  let done7 = 0;
  let sched30 = 0;
  let done30 = 0;
  let sched90 = 0;
  let done90 = 0;

  const d7Start = addDays(todayKey, -6);
  const d30Start = addDays(todayKey, -29);
  const d90Start = addDays(todayKey, -89);

  cursor = startKey;
  steps = 0;
  while (cursor <= todayKey && steps <= 1200) {
    const scheduled = isHabitScheduled(habit, cursor);
    const entry = getLogEntry(months, habit.id, cursor);
    const done = isEntryComplete(habit, entry);
    const skipped = isEntrySkipped(entry);

    if (done) {
      totalCompleted++;
      lastCompletedDate = cursor;
    }
    if (skipped) {
      totalSkipped++;
    }

    if (scheduled) {
      if (skipped) {
        // Freeze day doesn't break longest streak or count against denominator
      } else {
        schedAll++;
        if (done) {
          doneAll++;
          run++;
          if (run > longestStreak) longestStreak = run;
        } else {
          // Do not penalize today for streak if incomplete
          if (cursor !== todayKey) {
            run = 0;
          }
        }

        if (cursor >= d7Start) {
          sched7++;
          if (done) done7++;
        }
        if (cursor >= d30Start) {
          sched30++;
          if (done) done30++;
        }
        if (cursor >= d90Start) {
          sched90++;
          if (done) done90++;
        }
      }
    } else if (done) {
      // Bonus off-day completion still extends streak
      run++;
      if (run > longestStreak) longestStreak = run;
    }

    cursor = addDays(cursor, 1);
    steps++;
  }

  return {
    currentStreak,
    longestStreak,
    rate7d: sched7 > 0 ? Math.round((done7 / sched7) * 100) : 0,
    rate30d: sched30 > 0 ? Math.round((done30 / sched30) * 100) : 0,
    rate90d: sched90 > 0 ? Math.round((done90 / sched90) * 100) : 0,
    rateAll: schedAll > 0 ? Math.round((doneAll / schedAll) * 100) : 0,
    totalCompleted,
    totalSkipped,
    totalScheduled30d: sched30,
    lastCompletedDate,
  };
}

/** Global cross-habit streak: consecutive days where >= 1 scheduled habit was completed (or perfect day optional) */
export function computeGlobalOverviewStats(
  habits: Habit[],
  months: Record<string, MonthLog>,
  todayKey: string = getTodayKey()
) {
  const active = habits.filter((h) => !h.archived);

  let activeStreak = 0;
  let longestStreak = 0;
  let totalCheckIns = 0;
  let perfectDays30 = 0;
  let sumRate30 = 0;
  let countDays30 = 0;

  if (active.length === 0) {
    return {
      activeStreak: 0,
      longestStreak: 0,
      rate30d: 0,
      totalCheckIns: 0,
      perfectDays30: 0,
      bestHabitStreak: 0,
    };
  }

  const earliest = active.reduce(
    (min, h) => (h.createdDate < min ? h.createdDate : min),
    todayKey
  );

  // Best individual habit streak
  const bestHabitStreak = active.reduce((max, h) => {
    const s = computeHabitStats(h, months, todayKey);
    return Math.max(max, s.currentStreak, s.longestStreak);
  }, 0);

  // Backward scan for current active streak (>= 1 habit completed per day)
  let cursor = todayKey;
  let steps = 0;
  while (cursor >= earliest && steps <= 730) {
    const sum = getDaySummary(active, months, cursor);
    if (sum.completedCount > 0) {
      activeStreak++;
    } else if (sum.scheduledCount > 0 && sum.skippedCount === sum.scheduledCount) {
      // All habits frozen today
    } else if (sum.scheduledCount > 0 && cursor !== todayKey) {
      break;
    }
    cursor = addDays(cursor, -1);
    steps++;
  }

  // Forward scan for longest active streak, total check-ins, and 30-day metrics
  const d30Start = addDays(todayKey, -29);
  let run = 0;
  cursor = earliest;
  steps = 0;
  while (cursor <= todayKey && steps <= 730) {
    const sum = getDaySummary(active, months, cursor);
    totalCheckIns += sum.completedCount;

    if (sum.completedCount > 0) {
      run++;
      if (run > longestStreak) longestStreak = run;
    } else if (cursor !== todayKey && sum.scheduledCount > 0) {
      if (sum.skippedCount < sum.scheduledCount) {
        run = 0;
      }
    }

    if (cursor >= d30Start && sum.scheduledCount - sum.skippedCount > 0) {
      sumRate30 += sum.ratio;
      countDays30++;
      if (sum.ratio >= 1) perfectDays30++;
    }

    cursor = addDays(cursor, 1);
    steps++;
  }

  return {
    activeStreak,
    longestStreak,
    rate30d: countDays30 > 0 ? Math.round((sumRate30 / countDays30) * 100) : 0,
    totalCheckIns,
    perfectDays30,
    bestHabitStreak,
  };
}
