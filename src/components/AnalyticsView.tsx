import { useMemo, useState } from 'react';
import {
  HABIT_CATEGORIES,
  Habit,
  MonthLog,
  STREAK_MILESTONES,
  WEEKDAY_SHORT,
} from '../types';
import { addDays, getDayOfWeek, getTodayKey } from '../lib/dates';
import { computeHabitStats, getDaySummary } from '../lib/streaks';

interface AnalyticsViewProps {
  habits: Habit[];
  months: Record<string, MonthLog>;
  onInspectHabit: (habit: Habit) => void;
}

type SortKey = 'currentStreak' | 'longestStreak' | 'rate30d' | 'totalCompleted';

export function AnalyticsView({
  habits,
  months,
  onInspectHabit,
}: AnalyticsViewProps) {
  const [sortKey, setSortKey] = useState<SortKey>('rate30d');
  const todayKey = getTodayKey();
  const activeHabits = useMemo(() => habits.filter((h) => !h.archived), [habits]);

  // 12-week completion trend
  const weeklyTrend = useMemo(() => {
    const weeks: { label: string; pct: number; completed: number; scheduled: number }[] = [];
    for (let w = 11; w >= 0; w--) {
      const end = addDays(todayKey, -w * 7);
      let completed = 0;
      let scheduled = 0;
      for (let d = 6; d >= 0; d--) {
        const dk = addDays(end, -d);
        const s = getDaySummary(activeHabits, months, dk);
        completed += s.completedCount;
        scheduled += Math.max(0, s.scheduledCount - s.skippedCount);
      }
      const pct = scheduled > 0 ? Math.round((completed / scheduled) * 100) : 0;
      weeks.push({
        label: end.slice(5),
        pct,
        completed,
        scheduled,
      });
    }
    return weeks;
  }, [activeHabits, months, todayKey]);

  // Day-of-week consistency over last 90 days
  const weekdayBreakdown = useMemo(() => {
    const totals = Array.from({ length: 7 }, () => ({ completed: 0, scheduled: 0 }));
    for (let i = 0; i < 90; i++) {
      const dk = addDays(todayKey, -i);
      const dow = getDayOfWeek(dk);
      const s = getDaySummary(activeHabits, months, dk);
      totals[dow].completed += s.completedCount;
      totals[dow].scheduled += Math.max(0, s.scheduledCount - s.skippedCount);
    }
    const order = [1, 2, 3, 4, 5, 6, 0];
    return order.map((dow) => {
      const t = totals[dow];
      return {
        day: WEEKDAY_SHORT[dow],
        pct: t.scheduled > 0 ? Math.round((t.completed / t.scheduled) * 100) : 0,
        completed: t.completed,
      };
    });
  }, [activeHabits, months, todayKey]);

  // Category performance
  const categoryStats = useMemo(() => {
    return HABIT_CATEGORIES.map((cat) => {
      const list = activeHabits.filter((h) => h.category === cat);
      if (list.length === 0) return null;
      const statsList = list.map((h) => computeHabitStats(h, months, todayKey));
      const avg30 = Math.round(
        statsList.reduce((acc, s) => acc + s.rate30d, 0) / statsList.length
      );
      const totalLogs = statsList.reduce((acc, s) => acc + s.totalCompleted, 0);
      const bestStreak = Math.max(...statsList.map((s) => s.longestStreak));
      return { category: cat, count: list.length, avg30, totalLogs, bestStreak };
    }).filter(Boolean) as {
      category: string;
      count: number;
      avg30: number;
      totalLogs: number;
      bestStreak: number;
    }[];
  }, [activeHabits, months, todayKey]);

  // Per-habit leaderboard
  const leaderboard = useMemo(() => {
    return activeHabits
      .map((habit) => ({
        habit,
        stats: computeHabitStats(habit, months, todayKey),
      }))
      .sort((a, b) => b.stats[sortKey] - a.stats[sortKey]);
  }, [activeHabits, months, sortKey, todayKey]);

  const bestStreakOverall = useMemo(
    () =>
      leaderboard.reduce(
        (max, item) => Math.max(max, item.stats.longestStreak, item.stats.currentStreak),
        0
      ),
    [leaderboard]
  );

  if (activeHabits.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-[#1E242D] bg-white dark:bg-[#12161B] p-12 text-center">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          No analytics yet
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Create and complete a few habits to unlock weekly trends, weekday patterns, and streak milestones.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-cadence-in">
      {/* Top 2 Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* 12-Week Trend */}
        <section className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-[#1E242D] bg-white dark:bg-[#12161B] p-5 sm:p-6">
          <div className="flex items-baseline justify-between gap-2 mb-5">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                12-Week Completion Trend
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Rolling weekly completion rate across all scheduled habits
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-emerald-600 dark:text-emerald-400">
              Latest: {weeklyTrend[weeklyTrend.length - 1]?.pct ?? 0}%
            </span>
          </div>

          <div className="h-48 flex items-end justify-between gap-1.5 sm:gap-2.5 pt-4 border-b border-slate-200 dark:border-[#1E242D]">
            {weeklyTrend.map((wk, idx) => (
              <div
                key={`${wk.label}-${idx}`}
                className="flex-1 flex flex-col items-center justify-end h-full group"
              >
                <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 tabular-nums opacity-0 group-hover:opacity-100 transition-opacity mb-1">
                  {wk.pct}%
                </span>
                <div
                  title={`Week ending ${wk.label}: ${wk.completed}/${wk.scheduled} (${wk.pct}%)`}
                  style={{ height: `${Math.max(4, wk.pct)}%` }}
                  className={`w-full rounded-t-md transition-all duration-300 ${
                    idx === weeklyTrend.length - 1
                      ? 'bg-emerald-500'
                      : wk.pct >= 75
                      ? 'bg-emerald-600/80 dark:bg-emerald-500/75 group-hover:bg-emerald-500'
                      : wk.pct >= 45
                      ? 'bg-emerald-600/45 dark:bg-emerald-500/40 group-hover:bg-emerald-500/70'
                      : 'bg-slate-300 dark:bg-[#262E3A] group-hover:bg-slate-400'
                  }`}
                />
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between gap-1.5 sm:gap-2.5 mt-2">
            {weeklyTrend.map((wk, idx) => (
              <span
                key={`lbl-${wk.label}-${idx}`}
                className="flex-1 text-center font-mono text-[10px] text-slate-400 dark:text-slate-500 truncate"
              >
                {idx % 2 === 0 || idx === weeklyTrend.length - 1 ? wk.label : ''}
              </span>
            ))}
          </div>
        </section>

        {/* Weekday Consistency */}
        <section className="rounded-xl border border-slate-200 dark:border-[#1E242D] bg-white dark:bg-[#12161B] p-5 sm:p-6">
          <div className="mb-5">
            <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              By Day of Week
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Consistency over the last 90 days
            </p>
          </div>
          <div className="space-y-3">
            {weekdayBreakdown.map((row) => (
              <div key={row.day} className="flex items-center gap-3">
                <span className="w-8 text-xs font-medium text-slate-600 dark:text-slate-300">
                  {row.day}
                </span>
                <div className="flex-1 h-2.5 rounded-full bg-slate-100 dark:bg-[#1E242D] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                    style={{ width: `${row.pct}%`, opacity: Math.max(0.35, row.pct / 100) }}
                  />
                </div>
                <span className="w-10 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                  {row.pct}%
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Category Table + Streak Milestones */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Category Performance */}
        <section className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-[#1E242D] bg-white dark:bg-[#12161B] overflow-hidden">
          <div className="px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-[#1E242D]">
            <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Category Breakdown
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#1E242D] text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="text-left px-5 sm:px-6 py-3 font-medium">Category</th>
                  <th className="text-right px-4 py-3 font-medium">Habits</th>
                  <th className="text-right px-4 py-3 font-medium">30-Day Rate</th>
                  <th className="text-right px-4 py-3 font-medium">Best Streak</th>
                  <th className="text-right px-5 sm:px-6 py-3 font-medium">Total Logs</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#1E242D]">
                {categoryStats.map((row) => (
                  <tr
                    key={row.category}
                    className="hover:bg-slate-50 dark:hover:bg-[#171C23] transition-colors"
                  >
                    <td className="px-5 sm:px-6 py-3 font-medium text-slate-900 dark:text-slate-100">
                      {row.category}
                    </td>
                    <td className="text-right px-4 py-3 font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {row.count}
                    </td>
                    <td className="text-right px-4 py-3 font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                      {row.avg30}%
                    </td>
                    <td className="text-right px-4 py-3 font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {row.bestStreak}d
                    </td>
                    <td className="text-right px-5 sm:px-6 py-3 font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {row.totalLogs}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Streak Milestones */}
        <section className="rounded-xl border border-slate-200 dark:border-[#1E242D] bg-white dark:bg-[#12161B] p-5 sm:p-6">
          <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Streak Milestones
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-4">
            Best individual habit streak: <span className="font-mono">{bestStreakOverall}d</span>
          </p>
          <div className="space-y-2.5">
            {STREAK_MILESTONES.map((m) => {
              const reached = bestStreakOverall >= m;
              const pct = Math.min(100, Math.round((bestStreakOverall / m) * 100));
              return (
                <div key={m} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span
                      className={
                        reached
                          ? 'font-medium text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }
                    >
                      {m} days
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-slate-400">
                      {reached ? 'Unlocked' : `${pct}%`}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-100 dark:bg-[#1E242D] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        reached ? 'bg-emerald-500' : 'bg-slate-400 dark:bg-slate-600'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Habit Leaderboard */}
      <section className="rounded-xl border border-slate-200 dark:border-[#1E242D] bg-white dark:bg-[#12161B] overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-[#1E242D]">
          <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Habit Performance Leaderboard
          </h2>
          <div className="flex items-center gap-1 p-0.5 rounded-lg border border-slate-200 dark:border-[#262E3A] bg-slate-100 dark:bg-[#0B0D10]">
            {(
              [
                { id: 'rate30d', label: '30d Rate' },
                { id: 'currentStreak', label: 'Streak' },
                { id: 'longestStreak', label: 'Best' },
                { id: 'totalCompleted', label: 'Total' },
              ] as { id: SortKey; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSortKey(opt.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  sortKey === opt.id
                    ? 'bg-white dark:bg-[#1E242D] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-[#1E242D] text-xs text-slate-500 dark:text-slate-400">
                <th className="text-left px-5 sm:px-6 py-3 font-medium">Habit</th>
                <th className="text-right px-4 py-3 font-medium">Current</th>
                <th className="text-right px-4 py-3 font-medium">Best</th>
                <th className="text-right px-4 py-3 font-medium">7d</th>
                <th className="text-right px-4 py-3 font-medium">30d</th>
                <th className="text-right px-5 sm:px-6 py-3 font-medium">Logs</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-[#1E242D]">
              {leaderboard.map(({ habit, stats }) => (
                <tr
                  key={habit.id}
                  onClick={() => onInspectHabit(habit)}
                  className="hover:bg-slate-50 dark:hover:bg-[#171C23] transition-colors cursor-pointer"
                >
                  <td className="px-5 sm:px-6 py-3">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: habit.color }}
                      />
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {habit.name}
                      </span>
                      <span className="text-xs text-slate-400 hidden sm:inline">
                        {habit.category}
                      </span>
                    </div>
                  </td>
                  <td className="text-right px-4 py-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {stats.currentStreak}d
                  </td>
                  <td className="text-right px-4 py-3 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {stats.longestStreak}d
                  </td>
                  <td className="text-right px-4 py-3 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    {stats.rate7d}%
                  </td>
                  <td className="text-right px-4 py-3 font-mono tabular-nums font-medium text-emerald-600 dark:text-emerald-400">
                    {stats.rate30d}%
                  </td>
                  <td className="text-right px-5 sm:px-6 py-3 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {stats.totalCompleted}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
