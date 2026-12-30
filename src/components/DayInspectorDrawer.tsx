import { useEffect, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, SkipForward, X } from 'lucide-react';
import { Habit, MonthLog } from '../types';
import { addDays, formatLongDate, getTodayKey } from '../lib/dates';
import {
  getDailyNote,
  getDaySummary,
  getLogEntry,
  isEntryComplete,
  isEntrySkipped,
  isHabitScheduled,
} from '../lib/streaks';

interface DayInspectorDrawerProps {
  dateKey: string | null;
  habits: Habit[];
  months: Record<string, MonthLog>;
  onClose: () => void;
  onChangeDate: (nextKey: string) => void;
  onToggleHabit: (habitId: string, dateKey: string) => void;
  onToggleSkip: (habitId: string, dateKey: string) => void;
  onSaveDailyNote: (dateKey: string, text: string) => void;
}

export function DayInspectorDrawer({
  dateKey,
  habits,
  months,
  onClose,
  onChangeDate,
  onToggleHabit,
  onToggleSkip,
  onSaveDailyNote,
}: DayInspectorDrawerProps) {
  const [noteDraft, setNoteDraft] = useState('');

  useEffect(() => {
    if (!dateKey) return;
    setNoteDraft(getDailyNote(months, dateKey));
  }, [dateKey, months]);

  if (!dateKey) return null;

  const todayKey = getTodayKey();
  const activeHabits = habits.filter((h) => !h.archived);
  const summary = getDaySummary(activeHabits, months, dateKey);
  const isToday = dateKey === todayKey;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Inspect day"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md h-full flex flex-col border-l border-slate-200 dark:border-[#1E242D] bg-white dark:bg-[#12161B] shadow-2xl animate-cadence-drawer"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-[#1E242D]">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {formatLongDate(dateKey)}
              </h2>
            </div>
            <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {summary.completedCount} / {summary.scheduledCount} completed ·{' '}
              {Math.round(summary.ratio * 100)}%
              {isToday ? ' · Today' : ''}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onChangeDate(addDays(dateKey, -1))}
              aria-label="Previous day"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-[#1E242D] cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onChangeDate(addDays(dateKey, 1))}
              disabled={dateKey >= todayKey}
              aria-label="Next day"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-[#1E242D] disabled:opacity-30 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close day inspector"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-[#1E242D] ml-1 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto cadence-scroll p-5 space-y-6">
          {/* Habits list */}
          <div className="space-y-2">
            <h3 className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Habit Check-ins
            </h3>
            {activeHabits.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No active habits tracked yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-[#1E242D] rounded-xl border border-slate-200 dark:border-[#1E242D] overflow-hidden">
                {activeHabits.map((h) => {
                  const entry = getLogEntry(months, h.id, dateKey);
                  const done = isEntryComplete(h, entry);
                  const skipped = isEntrySkipped(entry);
                  const scheduled = isHabitScheduled(h, dateKey);

                  return (
                    <div
                      key={h.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-white dark:bg-[#0E1217]"
                    >
                      <button
                        type="button"
                        onClick={() => onToggleHabit(h.id, dateKey)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <span
                          className={`w-6 h-6 rounded-md flex items-center justify-center transition-colors shrink-0 ${
                            done
                              ? 'text-white'
                              : skipped
                              ? 'border border-amber-500/60 bg-amber-500/10 text-amber-500'
                              : 'border border-slate-300 dark:border-[#2C3542]'
                          }`}
                          style={done ? { backgroundColor: h.color } : undefined}
                        >
                          {done && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                          {!done && skipped && <SkipForward className="w-3 h-3" />}
                        </span>
                        <div className="min-w-0">
                          <div
                            className={`text-sm truncate ${
                              done
                                ? 'text-slate-500 dark:text-slate-400 line-through'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {h.name}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {h.category}
                            {!scheduled ? ' · Unscheduled' : ''}
                            {skipped ? ' · Skipped' : ''}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => onToggleSkip(h.id, dateKey)}
                        title={skipped ? 'Remove skip' : 'Skip day (freeze streak)'}
                        className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                          skipped
                            ? 'text-amber-600 dark:text-amber-400 bg-amber-500/10'
                            : 'text-slate-400 hover:text-amber-500 hover:bg-slate-100 dark:hover:bg-[#1E242D]'
                        }`}
                      >
                        {skipped ? 'Skipped' : 'Skip'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Daily Reflection Note */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="day-note-input"
                className="text-xs font-medium text-slate-500 dark:text-slate-400"
              >
                Daily Reflection Note
              </label>
              <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                {noteDraft.length}/500
              </span>
            </div>
            <textarea
              id="day-note-input"
              rows={5}
              maxLength={500}
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              onBlur={() => onSaveDailyNote(dateKey, noteDraft)}
              placeholder="Write a brief reflection about your consistency, energy, or blockers on this day..."
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-[#262E3A] bg-slate-50 dark:bg-[#0B0D10] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 resize-none"
            />
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-slate-400">
                Saves automatically when you leave the field.
              </span>
              <button
                type="button"
                onClick={() => onSaveDailyNote(dateKey, noteDraft)}
                className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                Save note
              </button>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
