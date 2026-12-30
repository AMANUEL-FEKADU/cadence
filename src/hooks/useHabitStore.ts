import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_SETTINGS,
  detectBrowserTimezone,
  Habit,
  HabitDraft,
  LogEntry,
  MonthLog,
  TelegramConfig,
  TelegramUser,
  UserSettings,
} from '../types';
import { apiRequest } from '../lib/api';
import {
  entryKey,
  generateId,
  getDayPart,
  getMonthKey,
  getTodayKey,
} from '../lib/dates';
import { createSampleDataset } from '../lib/sampleData';
import { playGentleChime } from '../lib/sound';

const LS_HABITS = 'cadence_habits_v1';
const LS_MONTHS = 'cadence_months_v1';
const LS_SETTINGS = 'cadence_settings_v1';
const LS_THEME = 'cadence_theme';
const LS_SAMPLE_FLAG = 'cadence_is_sample_v1';

function loadLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function saveLocal(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota issues
  }
}

export function useHabitStore() {
  const [user, setUser] = useState<TelegramUser | null>(null);
  const [telegramConfig, setTelegramConfig] = useState<TelegramConfig>({
    telegramConfigured: false,
    botUsername: null,
    webhookCapable: false,
    mode: 'unconfigured',
  });
  const [authReady, setAuthReady] = useState(false);
  const [dataLoading, setDataLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isSampleMode, setIsSampleMode] = useState<boolean>(() =>
    loadLocal<boolean>(LS_SAMPLE_FLAG, false)
  );
  const [hasLocalHabitsToImport, setHasLocalHabitsToImport] = useState(false);

  const [habits, setHabits] = useState<Habit[]>([]);
  const [months, setMonths] = useState<Record<string, MonthLog>>({});
  const [settings, setSettings] = useState<UserSettings>(() => {
    const saved = loadLocal<UserSettings>(LS_SETTINGS, DEFAULT_SETTINGS);
    const savedTheme = (() => {
      try {
        return localStorage.getItem(LS_THEME) === 'light' ? 'light' : 'dark';
      } catch {
        return 'dark';
      }
    })();
    return {
      ...DEFAULT_SETTINGS,
      ...saved,
      theme: savedTheme,
      timezone: saved.timezone || detectBrowserTimezone(),
    };
  });

  const [toast, setToast] = useState<{ id: number; message: string; undo?: () => void } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, undo?: () => void) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), message, undo });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, undo ? 5000 : 3200);
  }, []);

  // Apply theme class to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(LS_THEME, settings.theme);
    } catch {
      // Ignore
    }
  }, [settings.theme]);

  // Helper to hydrate local preview dataset
  const loadLocalMode = useCallback(() => {
    const existingHabits = loadLocal<Habit[] | null>(LS_HABITS, null);
    const existingMonths = loadLocal<Record<string, MonthLog> | null>(LS_MONTHS, null);
    if (existingHabits && existingMonths) {
      setHabits(existingHabits);
      setMonths(existingMonths);
      setIsSampleMode(loadLocal<boolean>(LS_SAMPLE_FLAG, false));
    } else {
      const sample = createSampleDataset('local');
      setHabits(sample.habits);
      setMonths(sample.months);
      setIsSampleMode(true);
      saveLocal(LS_HABITS, sample.habits);
      saveLocal(LS_MONTHS, sample.months);
      saveLocal(LS_SAMPLE_FLAG, true);
    }
    setHasLocalHabitsToImport(false);
    setDataLoading(false);
  }, []);

  // Helper to hydrate authenticated Telegram account data from server
  const loadServerData = useCallback(
    async (knownUser?: TelegramUser) => {
      setDataLoading(true);
      try {
        const res = await apiRequest<{
          user: TelegramUser;
          settings: UserSettings;
          habits: Habit[];
          months: Record<string, MonthLog>;
        }>('/api/data');
        setUser(knownUser || res.user);
        setHabits(res.habits || []);
        setMonths(res.months || {});
        setIsSampleMode(false);
        const browserTz = detectBrowserTimezone();
        const mergedSettings: UserSettings = {
          ...DEFAULT_SETTINGS,
          ...res.settings,
          timezone:
            res.settings.timezone && res.settings.timezone !== 'UTC'
              ? res.settings.timezone
              : browserTz,
        };
        setSettings(mergedSettings);
        // Sync browser timezone automatically so Telegram reminders fire at the user's real local time
        if (res.settings.timezone !== mergedSettings.timezone) {
          void apiRequest('/api/settings', {
            method: 'PUT',
            body: JSON.stringify({ timezone: mergedSettings.timezone }),
          });
        }

        const localHabits = loadLocal<Habit[]>(LS_HABITS, []);
        const localIsSample = loadLocal<boolean>(LS_SAMPLE_FLAG, false);
        setHasLocalHabitsToImport(
          (res.habits || []).length === 0 && localHabits.length > 0 && !localIsSample
        );
      } catch {
        setUser(null);
        loadLocalMode();
      } finally {
        setDataLoading(false);
      }
    },
    [loadLocalMode]
  );

  // Boot: load Telegram config & current session
  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const cfg = await apiRequest<TelegramConfig>('/api/config');
        if (active) setTelegramConfig(cfg);
      } catch {
        // Backend config optional fallback
      }
      try {
        const me = await apiRequest<{ user: TelegramUser | null }>('/api/auth/me');
        if (!active) return;
        if (me.user) {
          await loadServerData(me.user);
        } else {
          loadLocalMode();
        }
      } catch {
        if (!active) return;
        loadLocalMode();
      } finally {
        if (active) setAuthReady(true);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [loadLocalMode, loadServerData]);

  const persistLocalHabits = useCallback(
    (next: Habit[]) => {
      if (!user) saveLocal(LS_HABITS, next);
    },
    [user]
  );

  const persistLocalMonths = useCallback(
    (next: Record<string, MonthLog>) => {
      if (!user) saveLocal(LS_MONTHS, next);
    },
    [user]
  );

  const syncMonthToServer = useCallback(
    async (monthKey: string, bucket: MonthLog) => {
      if (!user) return;
      setIsSyncing(true);
      try {
        await apiRequest(`/api/months/${encodeURIComponent(monthKey)}`, {
          method: 'PUT',
          body: JSON.stringify({
            entries: bucket.entries,
            dailyNotes: bucket.dailyNotes,
          }),
        });
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not sync check-in');
      } finally {
        setIsSyncing(false);
      }
    },
    [showToast, user]
  );

  const updateSettings = useCallback(
    async (patch: Partial<UserSettings>) => {
      let merged: UserSettings = DEFAULT_SETTINGS;
      setSettings((prev) => {
        merged = { ...prev, ...patch };
        saveLocal(LS_SETTINGS, merged);
        return merged;
      });
      if (user) {
        try {
          await apiRequest('/api/settings', {
            method: 'PUT',
            body: JSON.stringify(patch),
          });
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Could not save settings');
        }
      }
    },
    [showToast, user]
  );

  const createHabit = useCallback(
    async (draft: HabitDraft) => {
      const uid = user?.id ?? 'local';
      const newHabit: Habit = {
        id: generateId('hab'),
        userId: uid,
        name: draft.name.trim().slice(0, 80),
        description: draft.description.trim().slice(0, 240),
        category: draft.category,
        color: draft.color,
        timeOfDay: draft.timeOfDay,
        type: draft.type,
        targetValue: draft.type === 'quantity' ? Math.max(1, Math.min(10000, draft.targetValue)) : 1,
        unit: draft.type === 'quantity' ? draft.unit.trim().slice(0, 24) : '',
        frequency: draft.frequency,
        customDays: draft.frequency === 'custom' ? draft.customDays : [],
        reminderEnabled: draft.reminderEnabled,
        reminderTime: draft.reminderEnabled ? draft.reminderTime : '',
        reminderMessage: draft.reminderMessage.trim().slice(0, 140),
        archived: false,
        order: habits.length,
        createdDate: getTodayKey(),
      };

      const nextHabits = [...habits, newHabit];
      setHabits(nextHabits);
      persistLocalHabits(nextHabits);
      showToast(`Created "${newHabit.name}"`);

      if (user) {
        setIsSyncing(true);
        try {
          await apiRequest('/api/habits', {
            method: 'POST',
            body: JSON.stringify(newHabit),
          });
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Could not save habit');
        } finally {
          setIsSyncing(false);
        }
      }
      return newHabit;
    },
    [habits, persistLocalHabits, showToast, user]
  );

  const updateHabit = useCallback(
    async (habitId: string, patch: Partial<Habit>) => {
      const nextHabits = habits.map((h) => (h.id === habitId ? { ...h, ...patch } : h));
      setHabits(nextHabits);
      persistLocalHabits(nextHabits);

      if (user) {
        setIsSyncing(true);
        try {
          await apiRequest(`/api/habits/${encodeURIComponent(habitId)}`, {
            method: 'PATCH',
            body: JSON.stringify(patch),
          });
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Could not update habit');
        } finally {
          setIsSyncing(false);
        }
      }
    },
    [habits, persistLocalHabits, showToast, user]
  );

  const deleteHabit = useCallback(
    async (habitId: string) => {
      const target = habits.find((h) => h.id === habitId);
      const nextHabits = habits.filter((h) => h.id !== habitId);
      setHabits(nextHabits);
      persistLocalHabits(nextHabits);
      if (target) showToast(`Deleted "${target.name}"`);

      if (user) {
        setIsSyncing(true);
        try {
          await apiRequest(`/api/habits/${encodeURIComponent(habitId)}`, {
            method: 'DELETE',
          });
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Could not delete habit');
        } finally {
          setIsSyncing(false);
        }
      }
    },
    [habits, persistLocalHabits, showToast, user]
  );

  const duplicateHabit = useCallback(
    async (habitId: string) => {
      const src = habits.find((h) => h.id === habitId);
      if (!src) return;
      await createHabit({
        name: `${src.name} (Copy)`.slice(0, 80),
        description: src.description,
        category: src.category,
        color: src.color,
        timeOfDay: src.timeOfDay,
        type: src.type,
        targetValue: src.targetValue,
        unit: src.unit,
        frequency: src.frequency,
        customDays: [...src.customDays],
        reminderEnabled: src.reminderEnabled,
        reminderTime: src.reminderTime,
        reminderMessage: src.reminderMessage,
      });
    },
    [createHabit, habits]
  );

  const moveHabit = useCallback(
    async (habitId: string, direction: 'up' | 'down') => {
      const activeList = habits.filter((h) => !h.archived).sort((a, b) => a.order - b.order);
      const idx = activeList.findIndex((h) => h.id === habitId);
      if (idx === -1) return;
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= activeList.length) return;

      const a = activeList[idx];
      const b = activeList[swapIdx];
      const nextHabits = habits
        .map((h) => {
          if (h.id === a.id) return { ...h, order: swapIdx };
          if (h.id === b.id) return { ...h, order: idx };
          return h;
        })
        .sort((x, y) => x.order - y.order);
      setHabits(nextHabits);
      persistLocalHabits(nextHabits);

      if (user) {
        try {
          await apiRequest('/api/habits/reorder', {
            method: 'POST',
            body: JSON.stringify({ orderIds: nextHabits.map((h) => h.id) }),
          });
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Could not reorder habits');
        }
      }
    },
    [habits, persistLocalHabits, showToast, user]
  );

  const setEntry = useCallback(
    async (habitId: string, dateKey: string, nextEntry: LogEntry | null, silent = false) => {
      const mk = getMonthKey(dateKey);
      const ek = entryKey(habitId, dateKey);
      const uid = user?.id ?? 'local';

      const prevBucket: MonthLog = months[mk] ?? {
        userId: uid,
        monthKey: mk,
        entries: {},
        dailyNotes: {},
      };
      const prevEntry = prevBucket.entries[ek] ?? null;

      const nextEntries = { ...prevBucket.entries };
      if (nextEntry === null) {
        delete nextEntries[ek];
      } else {
        nextEntries[ek] = {
          value: nextEntry.value,
          status: nextEntry.status,
          note: (nextEntry.note || '').slice(0, 300),
        };
      }

      const nextBucket: MonthLog = {
        userId: uid,
        monthKey: mk,
        entries: nextEntries,
        dailyNotes: prevBucket.dailyNotes,
      };
      const nextMonths = { ...months, [mk]: nextBucket };
      setMonths(nextMonths);
      persistLocalMonths(nextMonths);

      if (!silent) {
        const habit = habits.find((h) => h.id === habitId);
        if (nextEntry?.status === 'done' && habit) {
          const isCompleteNow =
            habit.type === 'boolean' ? true : nextEntry.value >= habit.targetValue;
          if (isCompleteNow && settings.soundEnabled) {
            playGentleChime('check');
          }
          if (isCompleteNow && !prevEntry) {
            showToast(`Completed "${habit.name}"`, () => {
              void setEntry(habitId, dateKey, prevEntry, true);
            });
          }
        } else if (nextEntry?.status === 'skipped' && habit) {
          showToast(`Skipped "${habit.name}" (streak preserved)`, () => {
            void setEntry(habitId, dateKey, prevEntry, true);
          });
        }
      }

      if (user) {
        await syncMonthToServer(mk, nextBucket);
      }
    },
    [habits, months, persistLocalMonths, settings.soundEnabled, showToast, syncMonthToServer, user]
  );

  const toggleHabit = useCallback(
    async (habitId: string, dateKey: string) => {
      const habit = habits.find((h) => h.id === habitId);
      if (!habit) return;
      const mk = getMonthKey(dateKey);
      const existing = months[mk]?.entries[entryKey(habitId, dateKey)] ?? null;
      const currentlyDone =
        existing?.status === 'done' &&
        (habit.type === 'boolean' || existing.value >= habit.targetValue);

      if (currentlyDone) {
        await setEntry(habitId, dateKey, null, true);
        showToast(`Unchecked "${habit.name}"`, () => {
          void setEntry(habitId, dateKey, existing, true);
        });
      } else {
        await setEntry(habitId, dateKey, {
          value: habit.type === 'quantity' ? habit.targetValue : 1,
          status: 'done',
          note: existing?.note ?? '',
        });
      }
    },
    [habits, months, setEntry, showToast]
  );

  const adjustHabitValue = useCallback(
    async (habitId: string, dateKey: string, delta: number) => {
      const habit = habits.find((h) => h.id === habitId);
      if (!habit) return;
      const mk = getMonthKey(dateKey);
      const existing = months[mk]?.entries[entryKey(habitId, dateKey)] ?? null;
      const currentVal = existing?.status === 'done' ? existing.value : 0;
      const nextVal = Math.max(0, Math.min(10000, currentVal + delta));

      if (nextVal === 0) {
        await setEntry(habitId, dateKey, null, true);
      } else {
        await setEntry(habitId, dateKey, {
          value: nextVal,
          status: 'done',
          note: existing?.note ?? '',
        });
      }
    },
    [habits, months, setEntry]
  );

  const toggleSkipHabit = useCallback(
    async (habitId: string, dateKey: string) => {
      const mk = getMonthKey(dateKey);
      const existing = months[mk]?.entries[entryKey(habitId, dateKey)] ?? null;
      if (existing?.status === 'skipped') {
        await setEntry(habitId, dateKey, null, true);
      } else {
        await setEntry(habitId, dateKey, {
          value: 0,
          status: 'skipped',
          note: existing?.note ?? '',
        });
      }
    },
    [months, setEntry]
  );

  const saveDailyNote = useCallback(
    async (dateKey: string, text: string) => {
      const mk = getMonthKey(dateKey);
      const dayPart = getDayPart(dateKey);
      const uid = user?.id ?? 'local';
      const prevBucket: MonthLog = months[mk] ?? {
        userId: uid,
        monthKey: mk,
        entries: {},
        dailyNotes: {},
      };
      const clean = text.slice(0, 500);
      if ((prevBucket.dailyNotes[dayPart] ?? '') === clean) return;

      const nextNotes = { ...prevBucket.dailyNotes };
      if (!clean.trim()) {
        delete nextNotes[dayPart];
      } else {
        nextNotes[dayPart] = clean;
      }

      const nextBucket: MonthLog = {
        userId: uid,
        monthKey: mk,
        entries: prevBucket.entries,
        dailyNotes: nextNotes,
      };
      const nextMonths = { ...months, [mk]: nextBucket };
      setMonths(nextMonths);
      persistLocalMonths(nextMonths);

      if (user) {
        await syncMonthToServer(mk, nextBucket);
      }
    },
    [months, persistLocalMonths, syncMonthToServer, user]
  );

  const importBackupData = useCallback(
    async (
      importedHabits: Habit[],
      importedMonths: Record<string, MonthLog>,
      mode: 'merge' | 'replace'
    ) => {
      const uid = user?.id ?? 'local';
      if (!user) {
        const normalizedHabits = importedHabits.map((h, i) => ({
          ...h,
          userId: uid,
          order: mode === 'merge' ? habits.length + i : i,
        }));
        let finalHabits: Habit[];
        let finalMonths: Record<string, MonthLog>;
        if (mode === 'replace') {
          finalHabits = normalizedHabits;
          finalMonths = importedMonths;
        } else {
          const existingIds = new Set(habits.map((h) => h.id));
          finalHabits = [...habits, ...normalizedHabits.filter((h) => !existingIds.has(h.id))];
          finalMonths = { ...months };
          for (const [mk, b] of Object.entries(importedMonths)) {
            finalMonths[mk] = {
              userId: uid,
              monthKey: mk,
              entries: { ...(finalMonths[mk]?.entries || {}), ...b.entries },
              dailyNotes: { ...(finalMonths[mk]?.dailyNotes || {}), ...b.dailyNotes },
            };
          }
        }
        setHabits(finalHabits);
        setMonths(finalMonths);
        setIsSampleMode(false);
        saveLocal(LS_HABITS, finalHabits);
        saveLocal(LS_MONTHS, finalMonths);
        saveLocal(LS_SAMPLE_FLAG, false);
        showToast(`Imported ${importedHabits.length} habits`);
        return;
      }

      setIsSyncing(true);
      try {
        const res = await apiRequest<{ habits: Habit[]; months: Record<string, MonthLog> }>(
          '/api/sync/import',
          {
            method: 'POST',
            body: JSON.stringify({ mode, habits: importedHabits, months: importedMonths }),
          }
        );
        setHabits(res.habits);
        setMonths(res.months);
        setHasLocalHabitsToImport(false);
        showToast(`Synced ${importedHabits.length} habits to your Telegram account`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Import failed');
      } finally {
        setIsSyncing(false);
      }
    },
    [habits, months, showToast, user]
  );

  const importLocalToAccount = useCallback(async () => {
    if (!user) return;
    const localHabits = loadLocal<Habit[]>(LS_HABITS, []);
    const localMonths = loadLocal<Record<string, MonthLog>>(LS_MONTHS, {});
    if (localHabits.length === 0) return;
    await importBackupData(localHabits, localMonths, 'merge');
  }, [importBackupData, user]);

  const loadSampleData = useCallback(async () => {
    const uid = user?.id ?? 'local';
    const sample = createSampleDataset(uid);
    if (!user) {
      setHabits(sample.habits);
      setMonths(sample.months);
      setIsSampleMode(true);
      saveLocal(LS_HABITS, sample.habits);
      saveLocal(LS_MONTHS, sample.months);
      saveLocal(LS_SAMPLE_FLAG, true);
      showToast('Loaded sample habits & 1-year heatmap');
      return;
    }
    await importBackupData(sample.habits, sample.months, 'merge');
  }, [importBackupData, showToast, user]);

  const clearAllData = useCallback(async () => {
    setHabits([]);
    setMonths({});
    setIsSampleMode(false);
    if (!user) {
      saveLocal(LS_HABITS, []);
      saveLocal(LS_MONTHS, {});
      saveLocal(LS_SAMPLE_FLAG, false);
      showToast('Cleared all habits and history');
      return;
    }
    setIsSyncing(true);
    try {
      await apiRequest('/api/data/clear', { method: 'POST' });
      showToast('Cleared account habit data');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not clear data');
    } finally {
      setIsSyncing(false);
    }
  }, [showToast, user]);

  const handleTelegramSignedIn = useCallback(
    async (nextUser: TelegramUser) => {
      showToast(`Signed in as ${nextUser.firstName}`);
      await loadServerData(nextUser);
    },
    [loadServerData, showToast]
  );

  const handleSignOut = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Proceed to local mode even if logout request had a network glitch
    }
    setUser(null);
    loadLocalMode();
    showToast('Signed out — switched to local mode');
  }, [loadLocalMode, showToast]);

  const sendTestTelegramReminder = useCallback(async () => {
    await apiRequest('/api/telegram/test', { method: 'POST' });
  }, []);

  const setupTelegramWebhook = useCallback(async () => {
    return apiRequest<{ ok: boolean; webhookUrl: string }>('/api/telegram/setup-webhook', {
      method: 'POST',
    });
  }, []);

  return {
    user,
    telegramConfig,
    authReady,
    dataLoading,
    isSyncing,
    isSampleMode,
    hasLocalHabitsToImport,
    habits,
    months,
    settings,
    toast,
    dismissToast: () => setToast(null),
    showToast,
    updateSettings,
    createHabit,
    updateHabit,
    deleteHabit,
    duplicateHabit,
    moveHabit,
    setEntry,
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
  };
}
