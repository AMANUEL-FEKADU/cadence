import { useMemo, useState } from 'react';
import { Calendar, Check, Clock, Globe, Send, Volume2, VolumeX } from 'lucide-react';
import { Habit, MonthLog, TelegramConfig, TelegramUser, UserSettings } from '../types';
import { formatTime12h, getTodayKey } from '../lib/dates';
import { getLogEntry, isEntryComplete, isHabitScheduled } from '../lib/streaks';
import { exportRemindersIcs, formatScheduleLabel } from '../lib/exportUtils';
import { playGentleChime } from '../lib/sound';

const COMMON_TIMEZONES = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Europe/Paris',
  'Africa/Addis_Ababa',
  'Africa/Nairobi',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
];

interface RemindersViewProps {
  user: TelegramUser | null;
  telegramConfig: TelegramConfig;
  habits: Habit[];
  months: Record<string, MonthLog>;
  settings: UserSettings;
  snoozedMap: Record<string, number>;
  onOpenTelegramAuth: () => void;
  onSendTestTelegram: () => Promise<void>;
  onSetupWebhook: () => Promise<{ ok: boolean; webhookUrl: string }>;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onUpdateHabit: (habitId: string, patch: Partial<Habit>) => void;
  onToggleHabitToday: (habitId: string) => void;
  onSnoozeHabit: (habitId: string, minutes: number) => void;
  onToast: (msg: string) => void;
}

export function RemindersView({
  user,
  telegramConfig,
  habits,
  months,
  settings,
  snoozedMap,
  onOpenTelegramAuth,
  onSendTestTelegram,
  onSetupWebhook,
  onUpdateSettings,
  onUpdateHabit,
  onToggleHabitToday,
  onSnoozeHabit,
  onToast,
}: RemindersViewProps) {
  const [sendingTest, setSendingTest] = useState(false);
  const [settingWebhook, setSettingWebhook] = useState(false);

  const todayKey = getTodayKey();
  const activeHabits = useMemo(() => habits.filter((h) => !h.archived), [habits]);

  const sortedAgenda = useMemo(() => {
    return activeHabits
      .slice()
      .sort((a, b) => {
        const ta = a.reminderEnabled && a.reminderTime ? a.reminderTime : '99:99';
        const tb = b.reminderEnabled && b.reminderTime ? b.reminderTime : '99:99';
        return ta.localeCompare(tb);
      });
  }, [activeHabits]);

  const nowHHMM = useMemo(() => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }, []);

  const tzOptions = useMemo(() => {
    const list = new Set([settings.timezone || 'UTC', ...COMMON_TIMEZONES]);
    return Array.from(list);
  }, [settings.timezone]);

  const handleSendTest = async () => {
    if (settings.soundEnabled) playGentleChime('reminder');
    if (!user) {
      onToast('Sign in with Telegram first to send a live bot reminder');
      return;
    }
    setSendingTest(true);
    try {
      await onSendTestTelegram();
      onToast('Test reminder sent to your Telegram chat');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not send Telegram test');
    } finally {
      setSendingTest(false);
    }
  };

  const handleRegisterWebhook = async () => {
    setSettingWebhook(true);
    try {
      const res = await onSetupWebhook();
      onToast(`Webhook registered: ${res.webhookUrl}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not register webhook');
    } finally {
      setSettingWebhook(false);
    }
  };

  const enabledCount = activeHabits.filter((h) => h.reminderEnabled && h.reminderTime).length;

  return (
    <div className="space-y-6 animate-cadence-in">
      {/* Telegram Bot Control Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <section className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-[#1E242D] bg-white dark:bg-[#12161B] p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <Send className="w-4 h-4 text-sky-500" />
                <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                  Telegram Bot Reminders
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {user ? (
                  <>
                    Linked to{' '}
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {user.username ? `@${user.username}` : user.firstName}
                    </span>{' '}
                    · {enabledCount} scheduled reminder{enabledCount === 1 ? '' : 's'} with inline Done, Skip, and Snooze buttons.
                  </>
                ) : (
                  <>
                    Connect your Telegram bot to receive scheduled habit reminders and mark them done straight inside Telegram.
                  </>
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!user ? (
                <button
                  type="button"
                  onClick={onOpenTelegramAuth}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 text-white transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  Connect Telegram
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={sendingTest}
                    onClick={() => void handleSendTest()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 text-white disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {sendingTest ? 'Sending...' : 'Send Test'}
                  </button>
                  {telegramConfig.webhookCapable && (
                    <button
                      type="button"
                      disabled={settingWebhook}
                      onClick={() => void handleRegisterWebhook()}
                      className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#262E3A] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E242D] disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {settingWebhook ? 'Syncing...' : 'Sync Webhook'}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-200 dark:border-[#1E242D]">
            {/* Master toggle */}
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                  Reminders
                </div>
                <div className="text-[11px] text-slate-500">
                  {settings.remindersEnabled ? 'Active' : 'Paused'}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.remindersEnabled}
                onClick={() => onUpdateSettings({ remindersEnabled: !settings.remindersEnabled })}
                className={`relative w-10 h-6 rounded-full transition-colors cursor-pointer ${
                  settings.remindersEnabled ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-[#262E3A]'
                }`}
              >
                <span
                  className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white transition-transform ${
                    settings.remindersEnabled ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* Sound toggle */}
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                  In-app chime
                </div>
                <div className="text-[11px] text-slate-500">
                  {settings.soundEnabled ? 'Soft chime on' : 'Muted'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onUpdateSettings({ soundEnabled: !settings.soundEnabled })}
                aria-label="Toggle reminder sound"
                className={`w-10 h-8 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                  settings.soundEnabled
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                    : 'border-slate-200 dark:border-[#262E3A] text-slate-400'
                }`}
              >
                {settings.soundEnabled ? (
                  <Volume2 className="w-4 h-4" />
                ) : (
                  <VolumeX className="w-4 h-4" />
                )}
              </button>
            </div>

            {/* Timezone */}
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="reminder-tz"
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-800 dark:text-slate-200 shrink-0"
              >
                <Globe className="w-3.5 h-3.5 text-slate-400" />
                TZ
              </label>
              <select
                id="reminder-tz"
                value={settings.timezone || 'UTC'}
                onChange={(e) => onUpdateSettings({ timezone: e.target.value })}
                className="h-8 px-2 max-w-[165px] rounded-lg border border-slate-200 dark:border-[#262E3A] bg-slate-50 dark:bg-[#0B0D10] text-xs text-slate-800 dark:text-slate-200 truncate"
              >
                {tzOptions.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-[#1E242D] flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
            <span>
              Bot commands: <span className="font-mono text-slate-700 dark:text-slate-300">/today</span>,{' '}
              <span className="font-mono text-slate-700 dark:text-slate-300">/streaks</span>,{' '}
              <span className="font-mono text-slate-700 dark:text-slate-300">/help</span>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Mode:{' '}
              {!telegramConfig.telegramConfigured
                ? 'Awaiting bot token in Secrets'
                : telegramConfig.mode === 'webhook-remote'
                ? 'webhook (linked to published app)'
                : telegramConfig.mode}
            </span>
          </div>
        </section>

        {/* Calendar Sync Bonus Card */}
        <section className="rounded-xl border border-slate-200 dark:border-[#1E242D] bg-white dark:bg-[#12161B] p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100">
              <Calendar className="w-4 h-4 text-emerald-500" />
              <h2 className="text-sm font-semibold tracking-tight">
                Calendar Backup (.ics)
              </h2>
            </div>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Prefer OS-level alerts alongside Telegram? Export recurring calendar events for every active habit reminder in one click.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              const count = exportRemindersIcs(habits);
              if (count === 0) onToast('Enable a reminder time on at least one habit first');
              else onToast(`Exported ${count} reminders to .ics file`);
            }}
            className="w-full py-2.5 px-4 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#262E3A] bg-slate-50 dark:bg-[#0B0D10] hover:border-emerald-500/50 text-slate-800 dark:text-slate-100 transition-colors cursor-pointer"
          >
            Download Calendar Reminders
          </button>
        </section>
      </div>

      {/* Chronological Agenda */}
      <section className="rounded-xl border border-slate-200 dark:border-[#1E242D] bg-white dark:bg-[#12161B] overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-[#1E242D] flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Habit Reminder Schedule
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Default time:{' '}
              <span className="font-mono">{formatTime12h(settings.defaultReminderTime)}</span>
            </p>
          </div>
          <input
            type="time"
            aria-label="Default reminder time"
            value={settings.defaultReminderTime}
            onChange={(e) => onUpdateSettings({ defaultReminderTime: e.target.value })}
            className="h-8 px-2 rounded-lg border border-slate-200 dark:border-[#262E3A] bg-slate-50 dark:bg-[#0B0D10] font-mono text-xs text-slate-800 dark:text-slate-200"
          />
        </div>

        {sortedAgenda.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No active habits yet. Create a habit to configure its Telegram reminder.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-[#1E242D]">
            {sortedAgenda.map((h) => {
              const entry = getLogEntry(months, h.id, todayKey);
              const done = isEntryComplete(h, entry);
              const scheduled = isHabitScheduled(h, todayKey);
              const overdue =
                scheduled &&
                !done &&
                h.reminderEnabled &&
                h.reminderTime &&
                h.reminderTime < nowHHMM;
              const snoozedUntil = snoozedMap[h.id];
              const isSnoozed = snoozedUntil && snoozedUntil > Date.now();

              return (
                <div
                  key={h.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 sm:px-6 py-3.5 hover:bg-slate-50 dark:hover:bg-[#171C23] transition-colors"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => onToggleHabitToday(h.id)}
                      aria-label={done ? `Undo ${h.name}` : `Complete ${h.name}`}
                      className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                        done
                          ? 'text-white'
                          : 'border border-slate-300 dark:border-[#2C3542] text-transparent hover:border-emerald-500'
                      }`}
                      style={done ? { backgroundColor: h.color } : undefined}
                    >
                      <Check className="w-4 h-4 stroke-[2.5]" />
                    </button>

                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {h.name}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                        <span>{formatScheduleLabel(h)}</span>
                        {h.reminderEnabled && h.reminderTime && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {formatTime12h(h.reminderTime)}
                            </span>
                          </>
                        )}
                        {done && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-emerald-600 dark:text-emerald-400">
                              Done today
                            </span>
                          </>
                        )}
                        {overdue && !isSnoozed && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-600 dark:text-amber-400">Due now</span>
                          </>
                        )}
                        {isSnoozed && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-sky-600 dark:text-sky-400">Snoozed 15m</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0 pl-11 sm:pl-0">
                    {scheduled && !done && h.reminderEnabled && (
                      <button
                        type="button"
                        onClick={() => {
                          onSnoozeHabit(h.id, 15);
                          onToast(`Snoozed "${h.name}" for 15 minutes`);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-[#262E3A] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1E242D] cursor-pointer"
                      >
                        <Clock className="w-3 h-3" />
                        15m
                      </button>
                    )}

                    <input
                      type="time"
                      aria-label={`Reminder time for ${h.name}`}
                      value={h.reminderTime || settings.defaultReminderTime}
                      disabled={!h.reminderEnabled}
                      onChange={(e) =>
                        onUpdateHabit(h.id, {
                          reminderTime: e.target.value,
                          reminderEnabled: true,
                        })
                      }
                      className="h-8 px-2 rounded-lg border border-slate-200 dark:border-[#262E3A] bg-slate-50 dark:bg-[#0B0D10] font-mono text-xs text-slate-800 dark:text-slate-200 disabled:opacity-40"
                    />

                    <button
                      type="button"
                      role="switch"
                      aria-checked={h.reminderEnabled}
                      aria-label={`Toggle reminder for ${h.name}`}
                      onClick={() =>
                        onUpdateHabit(h.id, {
                          reminderEnabled: !h.reminderEnabled,
                          reminderTime: h.reminderTime || settings.defaultReminderTime,
                        })
                      }
                      className={`relative w-10 h-6 rounded-full transition-colors cursor-pointer ${
                        h.reminderEnabled ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-[#262E3A]'
                      }`}
                    >
                      <span
                        className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white transition-transform ${
                          h.reminderEnabled ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </button>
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
