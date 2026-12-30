import { useEffect, useMemo, useRef, useState } from 'react';
import { Habit, HeatmapRange, MonthLog, WEEKDAY_SHORT } from '../types';
import {
  buildHeatmapGrid,
  formatShortDate,
  getTodayKey,
} from '../lib/dates';
import {
  DaySummary,
  getDailyNote,
  getDaySummary,
} from '../lib/streaks';

interface ContributionHeatmapProps {
  habits: Habit[];
  months: Record<string, MonthLog>;
  range: HeatmapRange;
  onRangeChange: (next: HeatmapRange) => void;
  weekStartsOn: 0 | 1;
  selectedHabitId: string | null;
  onSelectHabitFilter: (habitId: string | null) => void;
  onInspectDay: (dateKey: string) => void;
  compact?: boolean;
  hideControls?: boolean;
}

/** Mix a hex color against a base surface for single-habit custom heatmaps */
function getCustomLevelStyle(
  level: 0 | 1 | 2 | 3 | 4,
  hexColor: string | null
): React.CSSProperties {
  if (!hexColor || level === 0) {
    const vars = [
      'var(--heat-0)',
      'var(--heat-1)',
      'var(--heat-2)',
      'var(--heat-3)',
      'var(--heat-4)',
    ];
    return {
      backgroundColor: vars[level],
      boxShadow: 'inset 0 0 0 1px var(--heat-border)',
    };
  }
  const opacities = [0, 0.25, 0.48, 0.74, 1];
  return {
    backgroundColor: hexColor,
    opacity: opacities[level],
    boxShadow: 'inset 0 0 0 1px var(--heat-border)',
  };
}

export function ContributionHeatmap({
  habits,
  months,
  range,
  onRangeChange,
  weekStartsOn,
  selectedHabitId,
  onSelectHabitFilter,
  onInspectDay,
  compact = false,
  hideControls = false,
}: ContributionHeatmapProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [hoverInfo, setHoverInfo] = useState<{
    summary: DaySummary;
    note: string;
    x: number;
    y: number;
  } | null>(null);

  const todayKey = getTodayKey();
  const activeHabits = useMemo(() => habits.filter((h) => !h.archived), [habits]);
  const filteredHabit = useMemo(
    () => (selectedHabitId ? activeHabits.find((h) => h.id === selectedHabitId) ?? null : null),
    [activeHabits, selectedHabitId]
  );

  const rangeNum = Number(range);
  const columns = useMemo(
    () => buildHeatmapGrid(rangeNum, weekStartsOn, todayKey),
    [rangeNum, weekStartsOn, todayKey]
  );

  const summaries = useMemo(() => {
    const map = new Map<string, DaySummary>();
    let totalCompleted = 0;
    let totalActiveDays = 0;
    let perfectDays = 0;

    for (const col of columns) {
      for (const cell of col.cells) {
        if (cell.isOutOfRange) continue;
        const s = getDaySummary(activeHabits, months, cell.dateKey, selectedHabitId);
        map.set(cell.dateKey, s);
        totalCompleted += s.completedCount;
        if (s.completedCount > 0) totalActiveDays++;
        if (s.scheduledCount > 0 && s.ratio >= 1) perfectDays++;
      }
    }
    return { map, totalCompleted, totalActiveDays, perfectDays };
  }, [activeHabits, columns, months, selectedHabitId]);

  // Auto-scroll to today on narrow viewports
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollLeft = scrollRef.current.scrollWidth;
    }
  }, [range]);

  const weekdayLabels = useMemo(() => {
    const order =
      weekStartsOn === 1
        ? [1, 2, 3, 4, 5, 6, 0]
        : [0, 1, 2, 3, 4, 5, 6];
    return order.map((d) =>
      d === 1 || d === 3 || d === 5 ? WEEKDAY_SHORT[d] : ''
    );
  }, [weekStartsOn]);

  const cellSize = compact ? 11 : range === '90' ? 16 : range === '180' ? 14 : 13;
  const gapSize = compact ? 3 : 3;

  const accentHex = filteredHabit?.color ?? null;

  return (
    <section className="rounded-xl border border-slate-200 dark:border-[#1E242D] bg-white dark:bg-[#12161B] p-5 sm:p-6">
      {/* Header Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
            <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Consistency Heatmap
            </h2>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {summaries.totalCompleted} check-ins
            </span>
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {summaries.totalActiveDays} active days
            </span>
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {summaries.perfectDays} perfect
            </span>
          </div>
        </div>

        {!hideControls && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Habit filter select */}
            <select
              value={selectedHabitId ?? 'all'}
              onChange={(e) =>
                onSelectHabitFilter(e.target.value === 'all' ? null : e.target.value)
              }
              aria-label="Filter heatmap by habit"
              className="h-8 px-2.5 pr-7 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#262E3A] bg-slate-50 dark:bg-[#0B0D10] text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            >
              <option value="all">All Habits ({activeHabits.length})</option>
              {activeHabits.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>

            {/* Range segmented control */}
            <div className="flex items-center p-0.5 rounded-lg border border-slate-200 dark:border-[#262E3A] bg-slate-100 dark:bg-[#0B0D10]">
              {(['90', '180', '365'] as HeatmapRange[]).map((r) => {
                const active = range === r;
                const label = r === '90' ? '3M' : r === '180' ? '6M' : '1Y';
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => onRangeChange(r)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-white dark:bg-[#1E242D] text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Heatmap Grid */}
      <div
        ref={scrollRef}
        className="overflow-x-auto cadence-scroll pb-2 -mx-1 px-1"
      >
        <div className="inline-flex flex-col min-w-max">
          {/* Month labels row */}
          <div className="flex mb-1.5" style={{ paddingLeft: 32 }}>
            {columns.map((col, ci) => (
              <div
                key={`m-${ci}`}
                style={{
                  width: cellSize,
                  marginRight: ci === columns.length - 1 ? 0 : gapSize,
                }}
                className="relative h-3.5 text-[10px] font-medium text-slate-500 dark:text-slate-400 select-none overflow-visible"
              >
                {col.monthLabel && (
                  <span className="absolute left-0 top-0 whitespace-nowrap">
                    {col.monthLabel}
                  </span>
                )}
              </div>
            ))}
          </div>

          {/* Weekday axis + Columns */}
          <div className="flex">
            {/* Weekday labels */}
            <div
              className="flex flex-col justify-between pr-2 text-[10px] font-medium text-slate-400 dark:text-slate-500 select-none shrink-0"
              style={{ width: 32, height: 7 * cellSize + 6 * gapSize }}
            >
              {weekdayLabels.map((lbl, idx) => (
                <div
                  key={idx}
                  style={{ height: cellSize, lineHeight: `${cellSize}px` }}
                  className="text-right"
                >
                  {lbl}
                </div>
              ))}
            </div>

            {/* Weeks */}
            <div className="flex" style={{ gap: gapSize }}>
              {columns.map((col, ci) => (
                <div key={`w-${ci}`} className="flex flex-col" style={{ gap: gapSize }}>
                  {col.cells.map((cell) => {
                    if (cell.isOutOfRange) {
                      return (
                        <div
                          key={cell.dateKey}
                          style={{ width: cellSize, height: cellSize }}
                          className="rounded-[2.5px] opacity-0 pointer-events-none"
                          aria-hidden="true"
                        />
                      );
                    }

                    const summary = summaries.map.get(cell.dateKey);
                    const level = summary?.level ?? 0;
                    const isToday = cell.dateKey === todayKey;

                    return (
                      <button
                        key={cell.dateKey}
                        type="button"
                        onClick={() => onInspectDay(cell.dateKey)}
                        onMouseEnter={(e) => {
                          if (!summary) return;
                          const rect = e.currentTarget.getBoundingClientRect();
                          setHoverInfo({
                            summary,
                            note: getDailyNote(months, cell.dateKey),
                            x: rect.left + rect.width / 2,
                            y: rect.top,
                          });
                        }}
                        onMouseLeave={() => setHoverInfo(null)}
                        onFocus={(e) => {
                          if (!summary) return;
                          const rect = e.currentTarget.getBoundingClientRect();
                          setHoverInfo({
                            summary,
                            note: getDailyNote(months, cell.dateKey),
                            x: rect.left + rect.width / 2,
                            y: rect.top,
                          });
                        }}
                        onBlur={() => setHoverInfo(null)}
                        aria-label={`${formatShortDate(cell.dateKey)}: ${summary?.completedCount ?? 0} of ${summary?.scheduledCount ?? 0} habits completed`}
                        style={{
                          width: cellSize,
                          height: cellSize,
                          ...getCustomLevelStyle(level, accentHex),
                        }}
                        className={`rounded-[3px] transition-transform duration-150 ease-out hover:scale-125 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 cursor-pointer ${
                          isToday ? 'ring-1 ring-slate-900 dark:ring-slate-100 ring-offset-1 ring-offset-white dark:ring-offset-[#12161B]' : ''
                        }`}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Footer: Legend + Hint */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <span>Click any square to inspect, backfill, or add a note for that day.</span>
        <div className="flex items-center gap-1.5 select-none">
          <span>Less</span>
          {([0, 1, 2, 3, 4] as const).map((lvl) => (
            <span
              key={lvl}
              style={{
                width: 11,
                height: 11,
                ...getCustomLevelStyle(lvl, accentHex),
              }}
              className="inline-block rounded-[2.5px]"
            />
          ))}
          <span>More</span>
        </div>
      </div>

      {/* Floating Tooltip */}
      {hoverInfo && (
        <div
          className="fixed z-50 pointer-events-none px-3 py-2 rounded-lg border border-slate-200 dark:border-[#2C3542] bg-white/95 dark:bg-[#0E1217]/95 backdrop-blur-sm shadow-lg text-xs max-w-[240px]"
          style={{
            left: Math.min(window.innerWidth - 135, Math.max(135, hoverInfo.x)),
            top: Math.max(16, hoverInfo.y - 10),
            transform: 'translate(-50%, -100%)',
          }}
        >
          <div className="flex items-center justify-between gap-3 font-medium text-slate-900 dark:text-slate-100">
            <span>{formatShortDate(hoverInfo.summary.dateKey)}</span>
            <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
              {Math.round(hoverInfo.summary.ratio * 100)}%
            </span>
          </div>
          <div className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {hoverInfo.summary.completedCount} / {hoverInfo.summary.scheduledCount} completed
            {hoverInfo.summary.skippedCount > 0 && ` · ${hoverInfo.summary.skippedCount} skipped`}
          </div>
          {hoverInfo.summary.completedHabits.length > 0 && (
            <div className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-300 truncate">
              {hoverInfo.summary.completedHabits.slice(0, 3).map((h) => h.name).join(', ')}
              {hoverInfo.summary.completedHabits.length > 3 &&
                ` +${hoverInfo.summary.completedHabits.length - 3}`}
            </div>
          )}
          {hoverInfo.note && (
            <div className="mt-1 pt-1 border-t border-slate-200 dark:border-[#1E242D] text-[11px] italic text-slate-500 dark:text-slate-400 line-clamp-2">
              “{hoverInfo.note}”
            </div>
          )}
        </div>
      )}
    </section>
  );
}
