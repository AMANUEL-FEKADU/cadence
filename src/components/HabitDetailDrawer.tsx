import { useMemo, useState } from 'react';
import { Archive, Edit3, Trash2, X, RotateCcw } from 'lucide-react';
import { Habit, MonthLog, STREAK_MILESTONES } from '../types';
import { formatShortDate, formatTime12h, getTodayKey, addDays } from '../lib/dates';
import { computeHabitStats, getLogEntry } from '../lib/streaks';
import { formatScheduleLabel } from '../lib/exportUtils';
import { ContributionHeatmap } from './ContributionHeatmap';

interface HabitDetailDrawerProps {
  habit: Habit | null;
  allHabits: Habit[];
  months: Record<string, MonthLog>;
  weekStartsOn: 0 | 1;
  onClose: () => void;
  onEdit: (habit: Habit) => void;
  onToggleArchive: (habitId: string, archived: boolean) => void;
  onDelete: (habitId: string) => void;
  onInspectDay: (dateKey: string) => void;
}

export function HabitDetailDrawer({
  habit,
  allHabits,
  months,
  weekStartsOn,
  onClose,
  onEdit,
  onToggleArchive,
  onDelete,
  onInspectDay,
}: HabitDetailDrawerProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);

  const stats = useMemo(
    () => (habit ? computeHabitStats(habit, months, getTodayKey()) : null),
    [habit, months]
  );

  const recentNotes = useMemo(() => {
    if (!habit) return [];
    const items: { dateKey: string; note: string; status: string }[] = [];
    const today = getTodayKey();
    for (let i = 0; i < 60; i++) {
      const dk = addDays(today, -i);
      const e = getLogEntry(months, habit.id, dk);
      if (e && e.note && e.note.trim()) {
        items.push({ dateKey: dk, note: e.note, status: e.status });
      }
      if (items.length >= 6) break;
    }
    return items;
  }, [habit, months]);

  if (!habit || !stats) return null;

  const nextMilestone =
    STREAK_MILESTONES.find((m) => m > stats.currentStreak) ??
    STREAK_MILESTONES[STREAK_MILESTONES.length - 1];
  const milestonePct = Math.min(100, Math.round((stats.currentStreak / nextMilestone) * 100));

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[2px]"
      onClick={() => {
        setConfirmDelete(false);
        onClose();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`${habit.name} details`}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl h-full flex flex-col border-l border-slate-200 dark:border-[#1E242D] bg-white dark:bg-[#12161B] shadow-2xl animate-cadence-drawer"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-slate-200 dark:border-[#1E242D]">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <span
                className="w-3 h-3 rounded-sm shrink-0"
                style={{ backgroundColor: habit.color }}
              />
              <h2 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100 truncate">
                {habit.name}
              </h2>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
              <span>{habit.category}</span>
              <span aria-hidden="true">·</span>
              <span>{formatScheduleLabel(habit)}</span>
              {habit.type === 'quantity' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {habit.targetValue} {habit.unit}/day
                  </span>
                </>
              )}
              {habit.reminderEnabled && habit.reminderTime && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    Reminder {formatTime12h(habit.reminderTime)}
                  </span>
                </>
              )}
            </div>
            {habit.description && (
              <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                {habit.description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              setConfirmDelete(false);
              onClose();
            }}
            aria-label="Close drawer"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1E242D] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto cadence-scroll p-6 space-y-6">
          {/* 4-Metric KPI Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Current Streak', value: `${stats.currentStreak}d` },
              { label: 'Best Streak', value: `${stats.longestStreak}d` },
              { label: '30-Day Rate', value: `${stats.rate30d}%` },
              { label: 'Total Logs', value: String(stats.totalCompleted) },
            ].map((m) => (
              <div
                key={m.label}
                className="rounded-lg border border-slate-200 dark:border-[#1E242D] bg-slate-50 dark:bg-[#0B0D10] p-3"
              >
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {m.label}
                </div>
                <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {m.value}
                </div>
              </div>
            ))}
          </div>

          {/* Dedicated Single-Habit Heatmap */}
          <ContributionHeatmap
            habits={allHabits}
            months={months}
            range="180"
            onRangeChange={() => undefined}
            weekStartsOn={weekStartsOn}
            selectedHabitId={habit.id}
            onSelectHabitFilter={() => undefined}
            onInspectDay={(dk) => onInspectDay(dk)}
            compact
            hideControls
          />

          {/* Completion Rates Breakdown */}
          <div className="space-y-3">
            <h3 className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Consistency by Timeframe
            </h3>
            <div className="space-y-2.5">
              {[
                { label: 'Last 7 days', pct: stats.rate7d },
                { label: 'Last 30 days', pct: stats.rate30d },
                { label: 'Last 90 days', pct: stats.rate90d },
                { label: 'All time', pct: stats.rateAll },
              ].map((row) => (
                <div key={row.label} className="flex items-center gap-3">
                  <span className="w-24 text-xs text-slate-600 dark:text-slate-400 shrink-0">
                    {row.label}
                  </span>
                  <div className="flex-1 h-2 rounded-full bg-slate-200 dark:bg-[#1E242D] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${row.pct}%`,
                        backgroundColor: habit.color,
                      }}
                    />
                  </div>
                  <span className="w-10 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                    {row.pct}%
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Next Streak Milestone */}
          <div className="rounded-lg border border-slate-200 dark:border-[#1E242D] bg-slate-50 dark:bg-[#0B0D10] p-4 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-600 dark:text-slate-300 font-medium">
                Next milestone: {nextMilestone}-day streak
              </span>
              <span className="font-mono tabular-nums text-slate-500">
                {stats.currentStreak}/{nextMilestone}
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-200 dark:bg-[#1E242D] overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{ width: `${milestonePct}%`, backgroundColor: habit.color }}
              />
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {nextMilestone - stats.currentStreak > 0
                ? `${nextMilestone - stats.currentStreak} more day${
                    nextMilestone - stats.currentStreak === 1 ? '' : 's'
                  } to reach this milestone.`
                : 'Highest tracked milestone achieved.'}
            </div>
          </div>

          {/* Recent Notes */}
          {recentNotes.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Recent Notes
              </h3>
              <div className="divide-y divide-slate-200 dark:divide-[#1E242D] rounded-lg border border-slate-200 dark:border-[#1E242D]">
                {recentNotes.map((n) => (
                  <div key={n.dateKey} className="px-3.5 py-2.5 text-xs">
                    <div className="font-mono text-[11px] text-slate-400">
                      {formatShortDate(n.dateKey)} · {n.status}
                    </div>
                    <p className="mt-0.5 text-slate-700 dark:text-slate-300">{n.note}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-4 border-t border-slate-200 dark:border-[#1E242D] bg-slate-50/70 dark:bg-[#0E1217]">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onEdit(habit)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#262E3A] bg-white dark:bg-[#12161B] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E242D] transition-colors cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Edit
            </button>
            <button
              type="button"
              onClick={() => {
                onToggleArchive(habit.id, !habit.archived);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#262E3A] bg-white dark:bg-[#12161B] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E242D] transition-colors cursor-pointer"
            >
              {habit.archived ? (
                <>
                  <RotateCcw className="w-3.5 h-3.5" />
                  Restore
                </>
              ) : (
                <>
                  <Archive className="w-3.5 h-3.5" />
                  Archive
                </>
              )}
            </button>
          </div>

          {confirmDelete ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-rose-500">Delete permanently?</span>
              <button
                type="button"
                onClick={() => {
                  onDelete(habit.id);
                  setConfirmDelete(false);
                  onClose();
                }}
                className="px-3 py-1.5 text-xs font-medium rounded-lg bg-rose-600 hover:bg-rose-500 text-white cursor-pointer"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="px-2 py-1.5 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
