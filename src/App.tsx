import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  Check,
  Download,
  Keyboard,
  LayoutGrid,
  ListChecks,
  LogOut,
  Moon,
  Plus,
  Search,
  Send,
  Calendar,
  Sun,
  X,
} from 'lucide-react';
import {
  ActiveView,
  HABIT_CATEGORIES,
  Habit,
  HabitCategory,
  HabitDraft,
  HeatmapRange,
  TimeOfDay,
  WEEKDAY_SHORT,
} from './types';
import {
  addDays,
  formatLongDate,
  formatShortDate,
  getTodayKey,
} from './lib/dates';
import {
  computeGlobalOverviewStats,
  computeHabitStats,
  getDailyNote,
  getDaySummary,
  getLogEntry,
  isHabitScheduled,
} from './lib/streaks';
import { playGentleChime } from './lib/sound';
import { useHabitStore } from './hooks/useHabitStore';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ContributionHeatmap } from './components/ContributionHeatmap';
import { HabitRow } from './components/HabitRow';
import { HabitModal } from './components/HabitModal';
import { DayInspectorDrawer } from './components/DayInspectorDrawer';
import { HabitDetailDrawer } from './components/HabitDetailDrawer';
import { FocusTimerModal } from './components/FocusTimerModal';
import { ExportModal } from './components/ExportModal';
import { AnalyticsView } from './components/AnalyticsView';
import { RemindersView } from './components/RemindersView';
import { HabitsManageView } from './components/HabitsManageView';
import { TelegramAuthModal } from './components/TelegramAuthModal';

const LS_FIRED_REMINDERS = 'cadence_fired_reminders_v1';

const NAV_ITEMS: { id: ActiveView; label: string; icon: typeof LayoutGrid }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid },
  { id: 'habits', label: 'Habits', icon: ListChecks },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'reminders', label: 'Reminders', icon: Bell },
];

function CadenceApp() {
  const store = useHabitStore();
  const {
    user,
    telegramConfig,
    dataLoading,
    isSyncing,
    isSampleMode,
    hasLocalHabitsToImport,
    habits,
    months,
    settings,
    toast,
    dismissToast,
    showToast,
    updateSettings,
    createHabit,
    updateHabit,
    deleteHabit,
    duplicateHabit,
    moveHabit,
    toggleHabit,
    adjustHabitValue,
    toggleSkipHabit,
    saveDailyNote,
    loadSampleData,
    clearAllData,
    importBackupData,
    importLocalToAccount,
    handleTelegramSignedIn,
    handleSignOut,
    sendTestTelegramReminder,
    setupTelegramWebhook,
  } = store;

  const todayKey = getTodayKey();
  const [view, setView] = useState<ActiveView>('overview');
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);
  const [heatmapHabitFilter, setHeatmapHabitFilter] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<HabitCategory | 'All'>('All');
  const [todFilter, setTodFilter] = useState<TimeOfDay | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showUnscheduled, setShowUnscheduled] = useState(false);

  // Modals & Drawers
  const [habitModalOpen, setHabitModalOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);
  const [inspectDateKey, setInspectDateKey] = useState<string | null>(null);
  const [inspectHabitId, setInspectHabitId] = useState<string | null>(null);
  const [timerHabit, setTimerHabit] = useState<Habit | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [telegramAuthOpen, setTelegramAuthOpen] = useState(false);
  const [snoozedMap, setSnoozedMap] = useState<Record<string, number>>({});
  const [dailyNoteDraft, setDailyNoteDraft] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);

  const activeHabits = useMemo(
    () => habits.filter((h) => !h.archived).sort((a, b) => a.order - b.order),
    [habits]
  );

  const inspectedHabit = useMemo(
    () => (inspectHabitId ? habits.find((h) => h.id === inspectHabitId) ?? null : null),
    [habits, inspectHabitId]
  );

  // Keep daily quick note synced when switching date
  useEffect(() => {
    setDailyNoteDraft(getDailyNote(months, selectedDate));
  }, [months, selectedDate]);

  // Global overview metrics
  const globalStats = useMemo(
    () => computeGlobalOverviewStats(activeHabits, months, todayKey),
    [activeHabits, months, todayKey]
  );

  // Selected date summary for progress ring
  const selectedDaySummary = useMemo(
    () => getDaySummary(activeHabits, months, selectedDate),
    [activeHabits, months, selectedDate]
  );

  // Horizontal 7-day strip ending today
  const weekStrip = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(todayKey, -(6 - i))),
    [todayKey]
  );

  // Filtered habits for daily checklist
  const visibleHabits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeHabits.filter((h) => {
      if (categoryFilter !== 'All' && h.category !== categoryFilter) return false;
      if (todFilter !== 'all' && h.timeOfDay !== todFilter) return false;
      if (q && !h.name.toLowerCase().includes(q) && !h.category.toLowerCase().includes(q)) {
        return false;
      }
      if (!showUnscheduled && !isHabitScheduled(h, selectedDate)) return false;
      return true;
    });
  }, [activeHabits, categoryFilter, searchQuery, selectedDate, showUnscheduled, todFilter]);

  const unscheduledCount = useMemo(
    () => activeHabits.filter((h) => !isHabitScheduled(h, selectedDate)).length,
    [activeHabits, selectedDate]
  );

  // Local reminder fallback only when signed out (when signed in, the Telegram bot dispatches reminders)
  useEffect(() => {
    if (!settings.remindersEnabled || user) return;

    const checkReminders = () => {
      const now = new Date();
      const dateStr = getTodayKey();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

      let fired: Record<string, string> = {};
      try {
        fired = JSON.parse(localStorage.getItem(LS_FIRED_REMINDERS) || '{}');
      } catch {
        fired = {};
      }

      for (const h of activeHabits) {
        if (!h.reminderEnabled || !h.reminderTime) continue;
        if (!isHabitScheduled(h, dateStr)) continue;
        const entry = getLogEntry(months, h.id, dateStr);
        if (entry?.status === 'done' && (h.type === 'boolean' || entry.value >= h.targetValue)) {
          continue;
        }
        const snoozedUntil = snoozedMap[h.id];
        if (snoozedUntil && Date.now() < snoozedUntil) continue;

        const fireKey = `${dateStr}_${h.id}_${h.reminderTime}`;
        const matchesTime = hhmm === h.reminderTime;
        const snoozeJustExpired = snoozedUntil && Date.now() >= snoozedUntil;

        if ((matchesTime && !fired[fireKey]) || snoozeJustExpired) {
          fired[fireKey] = '1';
          try {
            localStorage.setItem(LS_FIRED_REMINDERS, JSON.stringify(fired));
          } catch {
            // Ignore
          }
          if (snoozeJustExpired) {
            setSnoozedMap((prev) => {
              const next = { ...prev };
              delete next[h.id];
              return next;
            });
          }

          if (settings.soundEnabled) playGentleChime('reminder');
          const msg = h.reminderMessage || `Reminder: ${h.name}`;
          showToast(msg);
        }
      }
    };

    checkReminders();
    const timer = window.setInterval(checkReminders, 30000);
    return () => window.clearInterval(timer);
  }, [activeHabits, months, settings.remindersEnabled, settings.soundEnabled, showToast, snoozedMap, user]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        setHabitModalOpen(false);
        setInspectDateKey(null);
        setInspectHabitId(null);
        setTimerHabit(null);
        setExportOpen(false);
        setShortcutsOpen(false);
        setTelegramAuthOpen(false);
        return;
      }

      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;

      const k = e.key.toLowerCase();
      if (k === 'n') {
        e.preventDefault();
        setEditingHabit(null);
        setHabitModalOpen(true);
      } else if (k === 'd') {
        e.preventDefault();
        void updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' });
      } else if (k === 'e') {
        e.preventDefault();
        setExportOpen(true);
      } else if (e.key === '/') {
        e.preventDefault();
        setView('overview');
        setTimeout(() => searchInputRef.current?.focus(), 40);
      } else if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
      } else if (view === 'overview' && /^[1-9]$/.test(e.key)) {
        const idx = Number(e.key) - 1;
        const targetHabit = visibleHabits[idx];
        if (targetHabit) {
          e.preventDefault();
          void toggleHabit(targetHabit.id, selectedDate);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedDate, settings.theme, toggleHabit, updateSettings, view, visibleHabits]);

  const handleSaveHabitModal = async (draft: HabitDraft, editingId?: string) => {
    if (editingId) {
      await updateHabit(editingId, draft);
      showToast(`Updated "${draft.name}"`);
    } else {
      await createHabit(draft);
    }
  };

  // SVG progress ring math
  const ringPct = Math.round(selectedDaySummary.ratio * 100);
  const ringRadius = 26;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - selectedDaySummary.ratio);

  const toggleTheme = () => {
    void updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' });
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-[#0B0D10] dark:text-slate-100 transition-colors duration-150">
      {/* ─── Top Bar (Strict 3-Zone Contract) ─── */}
      <header className="sticky top-0 z-30 h-14 border-b border-slate-200 dark:border-[#1E242D] bg-white/90 dark:bg-[#0B0D10]/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Single wordmark */}
          <button
            type="button"
            onClick={() => setView('overview')}
            className="text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            Cadence
          </button>

          {/* Zone 2: Clean single-line text nav links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {NAV_ITEMS.map((item) => {
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setView(item.id)}
                  className={`relative py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'text-slate-900 dark:text-white'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute left-0 right-0 -bottom-[17px] h-[2px] bg-emerald-500" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => {
                setEditingHabit(null);
                setHabitModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98]"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
              New Habit
            </button>
          </div>
        </div>
      </header>

      {/* ─── Main Viewport ─── */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-6 pb-24 md:pb-12 space-y-6">
        {/* Workspace Toolbar (Date + Utility Controls) */}
        <div className="no-print flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              {view === 'overview' && 'Daily Tracker'}
              {view === 'habits' && 'Habit Library'}
              {view === 'analytics' && 'Analytics & Insights'}
              {view === 'reminders' && 'Daily Reminders'}
            </h1>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {formatLongDate(todayKey)}
              {isSyncing && ' · Saving...'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Export */}
            <button
              type="button"
              onClick={() => setExportOpen(true)}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200 dark:border-[#262E3A] bg-white dark:bg-[#12161B] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-[#364152] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-slate-400" />
              Export
            </button>

            {/* Shortcuts */}
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              title="Keyboard shortcuts (?)"
              aria-label="Keyboard shortcuts"
              className="hidden sm:inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 dark:border-[#262E3A] bg-white dark:bg-[#12161B] text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer"
            >
              <Keyboard className="w-3.5 h-3.5" />
            </button>

            {/* Theme toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              title={`Switch to ${settings.theme === 'dark' ? 'light' : 'dark'} mode (D)`}
              aria-label={`Switch to ${settings.theme === 'dark' ? 'light' : 'dark'} mode`}
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 dark:border-[#262E3A] bg-white dark:bg-[#12161B] text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer"
            >
              {settings.theme === 'dark' ? (
                <Sun className="w-3.5 h-3.5" />
              ) : (
                <Moon className="w-3.5 h-3.5" />
              )}
            </button>

            {/* Telegram Account / Sync */}
            {user ? (
              <div className="inline-flex items-center gap-2 h-8 pl-2.5 pr-1.5 rounded-lg border border-slate-200 dark:border-[#262E3A] bg-white dark:bg-[#12161B] text-xs">
                <Send className="w-3 h-3 text-sky-500 shrink-0" />
                <span className="text-slate-600 dark:text-slate-300 truncate max-w-[130px]">
                  {user.username ? `@${user.username}` : user.firstName}
                </span>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  title="Sign out"
                  aria-label="Sign out"
                  className="p-1 rounded text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setTelegramAuthOpen(true)}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200 dark:border-[#262E3A] bg-white dark:bg-[#12161B] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-sky-500/60 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Send className="w-3.5 h-3.5 text-sky-500" />
                Telegram Sign In
              </button>
            )}
          </div>
        </div>

        {/* Subtle Preview Banner when signed out with sample data */}
        {!user && isSampleMode && !dataLoading && (
          <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-[#1E242D] bg-white dark:bg-[#12161B] text-xs text-slate-600 dark:text-slate-400">
            <span>
              Viewing local sample data with 1 year of history. Sign in via Telegram bot to sync across devices and receive daily reminders.
            </span>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setTelegramAuthOpen(true)}
                className="font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
              >
                Sign in with Telegram
              </button>
              <button
                type="button"
                onClick={() => void clearAllData()}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                Start blank
              </button>
            </div>
          </div>
        )}

        {/* Offer importing local habits after first Telegram sign-in */}
        {user && hasLocalHabitsToImport && !dataLoading && (
          <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-2.5 rounded-lg border border-sky-500/30 bg-sky-500/10 text-xs text-slate-700 dark:text-slate-200">
            <span>
              We found habits saved locally in this browser. Import them into your Telegram account?
            </span>
            <button
              type="button"
              onClick={() => void importLocalToAccount()}
              className="font-medium text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap cursor-pointer self-start sm:self-auto"
            >
              Import local habits
            </button>
          </div>
        )}

        {/* Loading State */}
        {dataLoading ? (
          <div className="space-y-5 animate-pulse">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="h-20 rounded-xl border border-slate-200 dark:border-[#1E242D] bg-white dark:bg-[#12161B]"
                />
              ))}
            </div>
            <div className="h-44 rounded-xl border border-slate-200 dark:border-[#1E242D] bg-white dark:bg-[#12161B]" />
            <div className="h-64 rounded-xl border border-slate-200 dark:border-[#1E242D] bg-white dark:bg-[#12161B]" />
          </div>
        ) : (
          <>
            {/* ═══ OVERVIEW VIEW ═══ */}
            {view === 'overview' && (
              <div className="space-y-6 animate-cadence-in">
                {/* Empty State when account has no habits */}
                {activeHabits.length === 0 ? (
                  <section className="rounded-xl border border-slate-200 dark:border-[#1E242D] bg-white dark:bg-[#12161B] py-16 px-6 text-center space-y-4">
                    <div className="max-w-md mx-auto space-y-2">
                      <h2 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                        Build your daily rhythm
                      </h2>
                      <p className="text-sm text-slate-500 dark:text-slate-400">
                        Add your first habit to start tracking streaks, daily reminders, and your year-long contribution heatmap.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingHabit(null);
                          setHabitModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        Create First Habit
                      </button>
                      <button
                        type="button"
                        onClick={() => void loadSampleData()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-[#262E3A] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E242D] transition-colors cursor-pointer"
                      >
                        <Calendar className="w-4 h-4 text-emerald-500" />
                        Load Sample Habits
                      </button>
                    </div>
                  </section>
                ) : (
                  <>
                    {/* 4-Column Compact KPI Strip */}
                    <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                      {[
                        {
                          label: 'Active Streak',
                          value: `${globalStats.activeStreak}d`,
                          sub: `Best run: ${globalStats.longestStreak}d`,
                        },
                        {
                          label: 'Best Habit Streak',
                          value: `${globalStats.bestHabitStreak}d`,
                          sub: 'Longest individual chain',
                        },
                        {
                          label: '30-Day Rate',
                          value: `${globalStats.rate30d}%`,
                          sub: `${globalStats.perfectDays30} perfect days`,
                        },
                        {
                          label: 'Total Check-ins',
                          value: globalStats.totalCheckIns.toLocaleString(),
                          sub: `${activeHabits.length} active habits`,
                        },
                      ].map((kpi) => (
                        <div
                          key={kpi.label}
                          className="rounded-xl border border-slate-200 dark:border-[#1E242D] bg-white dark:bg-[#12161B] px-4 py-3.5"
                        >
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {kpi.label}
                          </div>
                          <div className="mt-1 font-mono text-2xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-white">
                            {kpi.value}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                            {kpi.sub}
                          </div>
                        </div>
                      ))}
                    </section>

                    {/* GitHub-Style Contribution Heatmap */}
                    <ContributionHeatmap
                      habits={habits}
                      months={months}
                      range={settings.heatmapRange}
                      onRangeChange={(next: HeatmapRange) =>
                        void updateSettings({ heatmapRange: next })
                      }
                      weekStartsOn={settings.weekStartsOn}
                      selectedHabitId={heatmapHabitFilter}
                      onSelectHabitFilter={setHeatmapHabitFilter}
                      onInspectDay={(dk) => setInspectDateKey(dk)}
                    />

                    {/* Daily Check-In Workspace */}
                    <section className="rounded-xl border border-slate-200 dark:border-[#1E242D] bg-white dark:bg-[#12161B] overflow-hidden">
                      {/* Progress Ring + 7-Day Horizontal Scroller */}
                      <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-[#1E242D] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                        <div className="flex items-center gap-4">
                          {/* Circular Progress Ring */}
                          <div className="relative w-16 h-16 shrink-0 flex items-center justify-center">
                            <svg width="64" height="64" className="-rotate-90">
                              <circle
                                cx="32"
                                cy="32"
                                r={ringRadius}
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="5"
                                className="text-slate-200 dark:text-[#1E242D]"
                              />
                              <circle
                                cx="32"
                                cy="32"
                                r={ringRadius}
                                fill="none"
                                stroke="#10B981"
                                strokeWidth="5"
                                strokeLinecap="round"
                                strokeDasharray={ringCircumference}
                                strokeDashoffset={ringOffset}
                                className="transition-[stroke-dashoffset] duration-300 ease-out"
                              />
                            </svg>
                            <span className="absolute font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                              {ringPct}%
                            </span>
                          </div>

                          <div>
                            <div className="flex items-center gap-2">
                              <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                                {selectedDate === todayKey
                                  ? 'Today'
                                  : formatShortDate(selectedDate)}
                              </h2>
                              {selectedDate !== todayKey && (
                                <button
                                  type="button"
                                  onClick={() => setSelectedDate(todayKey)}
                                  className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                                >
                                  Jump to today
                                </button>
                              )}
                            </div>
                            <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                              {selectedDaySummary.completedCount} of{' '}
                              {selectedDaySummary.scheduledCount} scheduled completed
                              {selectedDaySummary.skippedCount > 0 &&
                                ` · ${selectedDaySummary.skippedCount} skipped`}
                            </p>
                          </div>
                        </div>

                        {/* Interactive 7-Day Date Strip */}
                        <div className="flex items-center gap-1 overflow-x-auto cadence-scroll pb-0.5">
                          {weekStrip.map((dk) => {
                            const active = dk === selectedDate;
                            const isToday = dk === todayKey;
                            const sum = getDaySummary(activeHabits, months, dk);
                            const dayNum = dk.slice(8, 10);
                            const dowLabel =
                              WEEKDAY_SHORT[new Date(dk + 'T12:00:00').getDay()].slice(0, 3);

                            return (
                              <button
                                key={dk}
                                type="button"
                                onClick={() => setSelectedDate(dk)}
                                className={`flex flex-col items-center justify-center min-w-[46px] py-1.5 px-2 rounded-lg border transition-colors cursor-pointer shrink-0 ${
                                  active
                                    ? 'border-emerald-500 bg-emerald-600 text-white'
                                    : 'border-transparent hover:bg-slate-100 dark:hover:bg-[#1A2029] text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                <span
                                  className={`text-[10px] font-medium ${
                                    active ? 'text-emerald-100' : 'text-slate-400'
                                  }`}
                                >
                                  {isToday ? 'Now' : dowLabel}
                                </span>
                                <span className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                                  {dayNum}
                                </span>
                                <span
                                  className="mt-1 h-1 w-5 rounded-full overflow-hidden"
                                  style={{
                                    backgroundColor: active
                                      ? 'rgba(255,255,255,0.28)'
                                      : 'var(--heat-0)',
                                  }}
                                >
                                  <span
                                    className="block h-full rounded-full"
                                    style={{
                                      width: `${Math.round(sum.ratio * 100)}%`,
                                      backgroundColor: active ? '#FFFFFF' : '#10B981',
                                    }}
                                  />
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Filter Bar */}
                      <div className="px-4 sm:px-5 py-3 border-b border-slate-200 dark:border-[#1E242D] bg-slate-50/60 dark:bg-[#0E1217] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2 overflow-x-auto cadence-scroll">
                          <div className="relative w-44 sm:w-48 shrink-0">
                            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                              ref={searchInputRef}
                              type="text"
                              value={searchQuery}
                              onChange={(e) => setSearchQuery(e.target.value)}
                              placeholder="Search (/)"
                              aria-label="Search habits"
                              className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-slate-200 dark:border-[#262E3A] bg-white dark:bg-[#0B0D10] text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                            />
                          </div>

                          <select
                            value={categoryFilter}
                            onChange={(e) =>
                              setCategoryFilter(e.target.value as HabitCategory | 'All')
                            }
                            aria-label="Filter by category"
                            className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-[#262E3A] bg-white dark:bg-[#0B0D10] text-xs text-slate-700 dark:text-slate-200 shrink-0"
                          >
                            <option value="All">All categories</option>
                            {HABIT_CATEGORIES.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>

                          <select
                            value={todFilter}
                            onChange={(e) =>
                              setTodFilter(e.target.value as TimeOfDay | 'all')
                            }
                            aria-label="Filter by time of day"
                            className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-[#262E3A] bg-white dark:bg-[#0B0D10] text-xs text-slate-700 dark:text-slate-200 shrink-0"
                          >
                            <option value="all">Any time</option>
                            <option value="morning">Morning</option>
                            <option value="afternoon">Afternoon</option>
                            <option value="evening">Evening</option>
                            <option value="anytime">Flexible</option>
                          </select>
                        </div>

                        {unscheduledCount > 0 && (
                          <button
                            type="button"
                            onClick={() => setShowUnscheduled((v) => !v)}
                            className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-slate-200 whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
                          >
                            {showUnscheduled
                              ? 'Hide rest-day habits'
                              : `Show ${unscheduledCount} rest-day habit${
                                  unscheduledCount === 1 ? '' : 's'
                                }`}
                          </button>
                        )}
                      </div>

                      {/* Habits Checklist */}
                      {visibleHabits.length === 0 ? (
                        <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                          No habits scheduled match your current filters.
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-200 dark:divide-[#1E242D]">
                          {visibleHabits.map((h, idx) => (
                            <HabitRow
                              key={h.id}
                              habit={h}
                              entry={getLogEntry(months, h.id, selectedDate)}
                              stats={computeHabitStats(h, months, todayKey)}
                              shortcutIndex={idx}
                              isScheduledToday={isHabitScheduled(h, selectedDate)}
                              onToggle={() => void toggleHabit(h.id, selectedDate)}
                              onAdjustValue={(delta) =>
                                void adjustHabitValue(h.id, selectedDate, delta)
                              }
                              onToggleSkip={() =>
                                void toggleSkipHabit(h.id, selectedDate)
                              }
                              onStartTimer={() => setTimerHabit(h)}
                              onInspectHabit={() => setInspectHabitId(h.id)}
                              onEditHabit={() => {
                                setEditingHabit(h);
                                setHabitModalOpen(true);
                              }}
                            />
                          ))}
                        </div>
                      )}

                      {/* Quick Daily Reflection Bar */}
                      <div className="px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-[#1E242D] bg-slate-50/40 dark:bg-[#0E1217] flex items-center gap-3">
                        <span className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                          Daily note
                        </span>
                        <input
                          type="text"
                          maxLength={500}
                          value={dailyNoteDraft}
                          onChange={(e) => setDailyNoteDraft(e.target.value)}
                          onBlur={() => void saveDailyNote(selectedDate, dailyNoteDraft)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.currentTarget.blur();
                              showToast('Saved daily note');
                            }
                          }}
                          placeholder={`Capture a quick reflection for ${
                            selectedDate === todayKey ? 'today' : formatShortDate(selectedDate)
                          }...`}
                          className="flex-1 bg-transparent text-xs text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none"
                        />
                        {dailyNoteDraft.trim() && (
                          <button
                            type="button"
                            onClick={() => {
                              void saveDailyNote(selectedDate, dailyNoteDraft);
                              showToast('Saved daily note');
                            }}
                            className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap cursor-pointer"
                          >
                            Save
                          </button>
                        )}
                      </div>
                    </section>
                  </>
                )}
              </div>
            )}

            {/* ═══ HABITS LIBRARY VIEW ═══ */}
            {view === 'habits' && (
              <HabitsManageView
                habits={habits}
                months={months}
                onCreateNew={() => {
                  setEditingHabit(null);
                  setHabitModalOpen(true);
                }}
                onEdit={(h) => {
                  setEditingHabit(h);
                  setHabitModalOpen(true);
                }}
                onDuplicate={(id) => void duplicateHabit(id)}
                onMove={(id, dir) => void moveHabit(id, dir)}
                onToggleArchive={(id, archived) => {
                  void updateHabit(id, { archived });
                  showToast(archived ? 'Habit archived' : 'Habit restored');
                }}
                onDelete={(id) => void deleteHabit(id)}
                onInspect={(h) => setInspectHabitId(h.id)}
              />
            )}

            {/* ═══ ANALYTICS VIEW ═══ */}
            {view === 'analytics' && (
              <AnalyticsView
                habits={habits}
                months={months}
                onInspectHabit={(h) => setInspectHabitId(h.id)}
              />
            )}

            {/* ═══ REMINDERS VIEW ═══ */}
            {view === 'reminders' && (
              <RemindersView
                user={user}
                telegramConfig={telegramConfig}
                habits={habits}
                months={months}
                settings={settings}
                snoozedMap={snoozedMap}
                onOpenTelegramAuth={() => setTelegramAuthOpen(true)}
                onSendTestTelegram={sendTestTelegramReminder}
                onSetupWebhook={setupTelegramWebhook}
                onUpdateSettings={(patch) => void updateSettings(patch)}
                onUpdateHabit={(id, patch) => void updateHabit(id, patch)}
                onToggleHabitToday={(id) => void toggleHabit(id, todayKey)}
                onSnoozeHabit={(id, mins) =>
                  setSnoozedMap((prev) => ({
                    ...prev,
                    [id]: Date.now() + mins * 60 * 1000,
                  }))
                }
                onToast={(msg) => showToast(msg)}
              />
            )}
          </>
        )}
      </main>

      {/* Mobile Bottom Tab Bar (Compact h-14, respects <= 15% mobile sticky cap) */}
      <nav
        aria-label="Mobile navigation"
        className="no-print md:hidden fixed bottom-0 left-0 right-0 z-30 h-14 border-t border-slate-200 dark:border-[#1E242D] bg-white/95 dark:bg-[#0B0D10]/95 backdrop-blur-md grid grid-cols-4"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                active
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* ─── Modals & Drawers ─── */}
      <HabitModal
        open={habitModalOpen}
        editingHabit={editingHabit}
        defaultReminderTime={settings.defaultReminderTime}
        onClose={() => {
          setHabitModalOpen(false);
          setEditingHabit(null);
        }}
        onSave={(draft, id) => void handleSaveHabitModal(draft, id)}
      />

      <DayInspectorDrawer
        dateKey={inspectDateKey}
        habits={habits}
        months={months}
        onClose={() => setInspectDateKey(null)}
        onChangeDate={(dk) => setInspectDateKey(dk)}
        onToggleHabit={(hid, dk) => void toggleHabit(hid, dk)}
        onToggleSkip={(hid, dk) => void toggleSkipHabit(hid, dk)}
        onSaveDailyNote={(dk, text) => void saveDailyNote(dk, text)}
      />

      <HabitDetailDrawer
        habit={inspectedHabit}
        allHabits={habits}
        months={months}
        weekStartsOn={settings.weekStartsOn}
        onClose={() => setInspectHabitId(null)}
        onEdit={(h) => {
          setInspectHabitId(null);
          setEditingHabit(h);
          setHabitModalOpen(true);
        }}
        onToggleArchive={(id, archived) => {
          void updateHabit(id, { archived });
          showToast(archived ? 'Habit archived' : 'Habit restored');
        }}
        onDelete={(id) => void deleteHabit(id)}
        onInspectDay={(dk) => {
          setInspectHabitId(null);
          setInspectDateKey(dk);
        }}
      />

      <FocusTimerModal
        habit={timerHabit}
        soundEnabled={settings.soundEnabled}
        onClose={() => setTimerHabit(null)}
        onCompleteHabit={(hid) => void toggleHabit(hid, selectedDate)}
      />

      <ExportModal
        open={exportOpen}
        habits={habits}
        months={months}
        settings={settings}
        onClose={() => setExportOpen(false)}
        onImport={(impH, impM, mode) => void importBackupData(impH, impM, mode)}
        onToast={(msg) => showToast(msg)}
      />

      <TelegramAuthModal
        open={telegramAuthOpen}
        config={telegramConfig}
        onClose={() => setTelegramAuthOpen(false)}
        onSuccess={(u) => void handleTelegramSignedIn(u)}
      />

      {/* Keyboard Shortcuts Modal */}
      {shortcutsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
          onClick={() => setShortcutsOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Keyboard shortcuts"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-[#262E3A] bg-white dark:bg-[#12161B] shadow-2xl p-5 animate-cadence-modal"
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Keyboard Shortcuts
              </h2>
              <button
                type="button"
                onClick={() => setShortcutsOpen(false)}
                aria-label="Close shortcuts"
                className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-[#1E242D] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2.5 text-xs">
              {[
                { key: '1–9', desc: 'Toggle habit 1 through 9 for selected day' },
                { key: 'N', desc: 'Create a new habit' },
                { key: 'D', desc: 'Toggle dark / light mode' },
                { key: 'E', desc: 'Open export & backup modal' },
                { key: '/', desc: 'Focus habit search' },
                { key: '?', desc: 'Show this cheat sheet' },
                { key: 'Esc', desc: 'Close any open modal or drawer' },
              ].map((s) => (
                <div key={s.key} className="flex items-center justify-between gap-4">
                  <span className="text-slate-600 dark:text-slate-300">{s.desc}</span>
                  <kbd className="px-2 py-0.5 font-mono text-[11px] rounded border border-slate-200 dark:border-[#262E3A] bg-slate-100 dark:bg-[#0B0D10] text-slate-700 dark:text-slate-200 shrink-0">
                    {s.key}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Action / Undo Toast */}
      {toast && (
        <div
          key={toast.id}
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-16 md:bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-[#2C3542] bg-white/95 dark:bg-[#161C24]/95 backdrop-blur-md shadow-xl text-xs font-medium text-slate-900 dark:text-slate-100 animate-cadence-in max-w-[92vw]"
        >
          <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
          <span className="truncate">{toast.message}</span>
          {toast.undo && (
            <button
              type="button"
              onClick={() => {
                toast.undo?.();
                dismissToast();
              }}
              className="text-emerald-600 dark:text-emerald-400 hover:underline font-semibold whitespace-nowrap cursor-pointer"
            >
              Undo
            </button>
          )}
          <button
            type="button"
            onClick={dismissToast}
            aria-label="Dismiss notification"
            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <CadenceApp />
    </ErrorBoundary>
  );
}
