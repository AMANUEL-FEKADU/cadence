import {
  Check,
  Minus,
  Plus,
  SkipForward,
  Timer,
  BarChart2,
  Edit3,
} from 'lucide-react';
import { Habit, HabitStats, LogEntry } from '../types';
import { formatTime12h } from '../lib/dates';
import { getHabitProgress, isEntryComplete, isEntrySkipped } from '../lib/streaks';

interface HabitRowProps {
  habit: Habit;
  entry: LogEntry | null;
  stats: HabitStats;
  shortcutIndex?: number;
  isScheduledToday: boolean;
  onToggle: () => void;
  onAdjustValue: (delta: number) => void;
  onToggleSkip: () => void;
  onStartTimer: () => void;
  onInspectHabit: () => void;
  onEditHabit: () => void;
}

export function HabitRow({
  habit,
  entry,
  stats,
  shortcutIndex,
  isScheduledToday,
  onToggle,
  onAdjustValue,
  onToggleSkip,
  onStartTimer,
  onInspectHabit,
  onEditHabit,
}: HabitRowProps) {
  const completed = isEntryComplete(habit, entry);
  const skipped = isEntrySkipped(entry);
  const currentValue = entry?.status === 'done' ? entry.value : 0;
  const progress = getHabitProgress(habit, entry);
  const isTimed =
    habit.type === 'quantity' &&
    /^(min|mins|minute|minutes|m|hr|hrs|hour|hours)$/i.test(habit.unit.trim());

  const stepAmount =
    habit.type === 'quantity'
      ? habit.targetValue >= 60
        ? 15
        : habit.targetValue >= 20
        ? 5
        : 1
      : 1;

  return (
    <div
      className={`group flex flex-col sm:flex-row sm:items-center gap-3 px-4 py-3.5 transition-colors duration-150 ${
        completed
          ? 'bg-emerald-500/[0.03] dark:bg-emerald-500/[0.04]'
          : skipped
          ? 'bg-amber-500/[0.03] dark:bg-amber-500/[0.04]'
          : 'hover:bg-slate-50 dark:hover:bg-[#171C23]'
      }`}
    >
      {/* Left: Tactile Check / Ring + Name + Clean Unboxed Metadata */}
      <div className="flex items-center gap-3.5 min-w-0 flex-1">
        <button
          type="button"
          onClick={onToggle}
          aria-label={completed ? `Mark ${habit.name} incomplete` : `Complete ${habit.name}`}
          className={`relative w-10 h-10 min-w-[40px] rounded-xl flex items-center justify-center transition-all duration-150 active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 cursor-pointer ${
            completed
              ? 'text-white shadow-xs animate-cadence-pop'
              : skipped
              ? 'border border-amber-500/50 text-amber-500 bg-amber-500/10'
              : 'border border-slate-300 dark:border-[#2C3542] text-transparent hover:border-emerald-500/70 dark:hover:border-emerald-500/70 bg-white dark:bg-[#0B0D10]'
          }`}
          style={
            completed
              ? { backgroundColor: habit.color }
              : undefined
          }
        >
          {completed ? (
            <Check className="w-5 h-5 stroke-[2.5]" />
          ) : skipped ? (
            <SkipForward className="w-4 h-4" />
          ) : (
            <span
              className="w-2.5 h-2.5 rounded-full opacity-50 group-hover:opacity-100 transition-opacity"
              style={{ backgroundColor: habit.color }}
            />
          )}
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onInspectHabit}
              className={`text-left text-sm font-medium tracking-tight truncate transition-colors cursor-pointer hover:text-emerald-600 dark:hover:text-emerald-400 ${
                completed
                  ? 'text-slate-500 dark:text-slate-400 line-through decoration-slate-400/60'
                  : skipped
                  ? 'text-slate-500 dark:text-slate-400'
                  : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {habit.name}
            </button>
            {shortcutIndex !== undefined && shortcutIndex < 9 && (
              <span className="hidden lg:inline-block font-mono text-[10px] text-slate-400 dark:text-slate-600 select-none">
                [{shortcutIndex + 1}]
              </span>
            )}
          </div>

          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
            <span>{habit.category}</span>
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {stats.currentStreak}d streak
            </span>
            {habit.reminderEnabled && habit.reminderTime && (
              <>
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {formatTime12h(habit.reminderTime)}
                </span>
              </>
            )}
            {!isScheduledToday && (
              <>
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                <span className="text-slate-400 dark:text-slate-500">Rest day</span>
              </>
            )}
            {skipped && (
              <>
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                <span className="text-amber-600 dark:text-amber-400">Skipped</span>
              </>
            )}
          </div>

          {/* Slim inline progress bar for quantifiable habits */}
          {habit.type === 'quantity' && (
            <div className="mt-2 flex items-center gap-2.5 max-w-[260px]">
              <div className="flex-1 h-1.5 rounded-full bg-slate-200/80 dark:bg-[#1E242D] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-200 ease-out"
                  style={{
                    width: `${Math.round(progress * 100)}%`,
                    backgroundColor: completed ? habit.color : habit.color,
                    opacity: completed ? 1 : 0.85,
                  }}
                />
              </div>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                {currentValue}/{habit.targetValue} {habit.unit}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Right: Quantity Stepper + Functional Actions */}
      <div className="flex items-center justify-end gap-1.5 sm:pl-2 shrink-0">
        {habit.type === 'quantity' && (
          <div className="flex items-center rounded-lg border border-slate-200 dark:border-[#262E3A] bg-white dark:bg-[#0B0D10] overflow-hidden mr-1">
            <button
              type="button"
              onClick={() => onAdjustValue(-stepAmount)}
              disabled={currentValue <= 0}
              aria-label={`Decrease ${habit.name}`}
              className="w-8 h-8 flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1E242D] disabled:opacity-30 transition-colors cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 font-mono text-xs font-medium text-slate-700 dark:text-slate-200 tabular-nums min-w-[36px] text-center">
              {currentValue}
            </span>
            <button
              type="button"
              onClick={() => onAdjustValue(stepAmount)}
              aria-label={`Increase ${habit.name}`}
              className="w-8 h-8 flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1E242D] transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="flex items-center gap-0.5 sm:opacity-60 sm:group-hover:opacity-100 transition-opacity">
          {isTimed && (
            <button
              type="button"
              onClick={onStartTimer}
              title="Start focus timer"
              aria-label={`Start timer for ${habit.name}`}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-slate-100 dark:hover:bg-[#1E242D] transition-colors cursor-pointer"
            >
              <Timer className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onToggleSkip}
            title={skipped ? 'Undo skip' : 'Skip day (freeze streak)'}
            aria-label={skipped ? `Undo skip for ${habit.name}` : `Skip ${habit.name} to preserve streak`}
            className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
              skipped
                ? 'text-amber-500 bg-amber-500/10'
                : 'text-slate-500 hover:text-amber-500 hover:bg-slate-100 dark:hover:bg-[#1E242D]'
            }`}
          >
            <SkipForward className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onInspectHabit}
            title="View history & stats"
            aria-label={`Inspect ${habit.name}`}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1E242D] transition-colors cursor-pointer"
          >
            <BarChart2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onEditHabit}
            title="Edit habit"
            aria-label={`Edit ${habit.name}`}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1E242D] transition-colors cursor-pointer"
          >
            <Edit3 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
