import { useMemo, useState } from 'react';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Copy,
  Edit3,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { Habit, MonthLog } from '../types';
import { formatTime12h, getTodayKey } from '../lib/dates';
import { computeHabitStats } from '../lib/streaks';
import { formatScheduleLabel } from '../lib/exportUtils';

interface HabitsManageViewProps {
  habits: Habit[];
  months: Record<string, MonthLog>;
  onCreateNew: () => void;
  onEdit: (habit: Habit) => void;
  onDuplicate: (habitId: string) => void;
  onMove: (habitId: string, direction: 'up' | 'down') => void;
  onToggleArchive: (habitId: string, archived: boolean) => void;
  onDelete: (habitId: string) => void;
  onInspect: (habit: Habit) => void;
}

export function HabitsManageView({
  habits,
  months,
  onCreateNew,
  onEdit,
  onDuplicate,
  onMove,
  onToggleArchive,
  onDelete,
  onInspect,
}: HabitsManageViewProps) {
  const [showArchived, setShowArchived] = useState(false);
  const [query, setQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const todayKey = getTodayKey();

  const activeCount = useMemo(() => habits.filter((h) => !h.archived).length, [habits]);
  const archivedCount = useMemo(() => habits.filter((h) => h.archived).length, [habits]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return habits
      .filter((h) => Boolean(h.archived) === showArchived)
      .filter((h) =>
        !q
          ? true
          : h.name.toLowerCase().includes(q) || h.category.toLowerCase().includes(q)
      )
      .sort((a, b) => a.order - b.order);
  }, [habits, query, showArchived]);

  return (
    <div className="space-y-5 animate-cadence-in">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center p-0.5 rounded-lg border border-slate-200 dark:border-[#262E3A] bg-slate-100 dark:bg-[#0B0D10] w-fit">
          <button
            type="button"
            onClick={() => setShowArchived(false)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              !showArchived
                ? 'bg-white dark:bg-[#1E242D] text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            Active ({activeCount})
          </button>
          <button
            type="button"
            onClick={() => setShowArchived(true)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              showArchived
                ? 'bg-white dark:bg-[#1E242D] text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            Archived ({archivedCount})
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search habits..."
              className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 dark:border-[#262E3A] bg-white dark:bg-[#12161B] text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
          </div>
          <button
            type="button"
            onClick={onCreateNew}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Habit
          </button>
        </div>
      </div>

      {/* Table */}
      <section className="rounded-xl border border-slate-200 dark:border-[#1E242D] bg-white dark:bg-[#12161B] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
              {showArchived ? 'No archived habits' : 'No habits match your search'}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {showArchived
                ? 'Archived habits preserve their complete heatmap history and can be restored anytime.'
                : 'Try adjusting your search or create a new habit.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-[#1E242D]">
            {filtered.map((h, idx) => {
              const s = computeHabitStats(h, months, todayKey);
              const confirming = confirmDeleteId === h.id;

              return (
                <div
                  key={h.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50 dark:hover:bg-[#171C23] transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onInspect(h)}
                    className="flex items-center gap-3 min-w-0 text-left flex-1 cursor-pointer"
                  >
                    <span
                      className="w-3 h-3 rounded-sm shrink-0"
                      style={{ backgroundColor: h.color }}
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {h.name}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                        <span>{h.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatScheduleLabel(h)}</span>
                        {h.type === 'quantity' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {h.targetValue} {h.unit}
                            </span>
                          </>
                        )}
                        {h.reminderEnabled && h.reminderTime && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {formatTime12h(h.reminderTime)}
                            </span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{s.rate30d}% (30d)</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{s.currentStreak}d streak</span>
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0 pl-6 sm:pl-0">
                    {!showArchived && !query && (
                      <>
                        <button
                          type="button"
                          onClick={() => onMove(h.id, 'up')}
                          disabled={idx === 0}
                          title="Move up"
                          aria-label={`Move ${h.name} up`}
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1E242D] disabled:opacity-25 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onMove(h.id, 'down')}
                          disabled={idx === filtered.length - 1}
                          title="Move down"
                          aria-label={`Move ${h.name} down`}
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1E242D] disabled:opacity-25 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => onEdit(h)}
                      title="Edit"
                      aria-label={`Edit ${h.name}`}
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1E242D] cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDuplicate(h.id)}
                      title="Duplicate"
                      aria-label={`Duplicate ${h.name}`}
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1E242D] cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleArchive(h.id, !h.archived)}
                      title={h.archived ? 'Restore' : 'Archive'}
                      aria-label={h.archived ? `Restore ${h.name}` : `Archive ${h.name}`}
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-amber-500 hover:bg-slate-100 dark:hover:bg-[#1E242D] cursor-pointer"
                    >
                      {h.archived ? (
                        <RotateCcw className="w-3.5 h-3.5" />
                      ) : (
                        <Archive className="w-3.5 h-3.5" />
                      )}
                    </button>

                    {confirming ? (
                      <div className="flex items-center gap-1 ml-1">
                        <button
                          type="button"
                          onClick={() => {
                            onDelete(h.id);
                            setConfirmDeleteId(null);
                          }}
                          className="px-2 py-1 text-[11px] font-medium rounded-md bg-rose-600 text-white cursor-pointer"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1 text-[11px] text-slate-500 cursor-pointer"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(h.id)}
                        title="Delete"
                        aria-label={`Delete ${h.name}`}
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
