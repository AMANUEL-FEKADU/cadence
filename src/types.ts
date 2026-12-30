export type HabitCategory =
  | 'Health'
  | 'Focus'
  | 'Learning'
  | 'Fitness'
  | 'Mindfulness'
  | 'Personal'
  | 'Other';

export type TimeOfDay = 'morning' | 'afternoon' | 'evening' | 'anytime';
export type HabitType = 'boolean' | 'quantity';
export type HabitFrequency = 'daily' | 'weekdays' | 'weekends' | 'custom';
export type HeatmapRange = '90' | '180' | '365';
export type ThemeMode = 'dark' | 'light';
export type ActiveView = 'overview' | 'habits' | 'analytics' | 'reminders';
export type EntryStatus = 'done' | 'skipped' | 'none';

export interface TelegramUser {
  id: string;
  telegramId: number;
  chatId: number;
  firstName: string;
  username: string;
  photoUrl: string;
  createdAt: string;
  lastLoginAt: string;
}

export interface TelegramConfig {
  telegramConfigured: boolean;
  botUsername: string | null;
  webhookCapable: boolean;
  mode: 'polling' | 'webhook' | 'webhook-remote' | 'unconfigured';
  remoteWebhookHost?: string | null;
}

export interface Habit {
  id: string;
  userId: string;
  name: string;
  description: string;
  category: HabitCategory;
  color: string;
  timeOfDay: TimeOfDay;
  type: HabitType;
  targetValue: number;
  unit: string;
  frequency: HabitFrequency;
  customDays: number[]; // 0 = Sun, 1 = Mon, ... 6 = Sat
  reminderEnabled: boolean;
  reminderTime: string; // HH:MM or ''
  reminderMessage: string;
  archived: boolean;
  order: number;
  createdDate: string; // YYYY-MM-DD
}

export interface LogEntry {
  value: number;
  status: 'done' | 'skipped';
  note: string;
}

export interface MonthLog {
  userId: string;
  monthKey: string; // YYYY-MM
  entries: Record<string, LogEntry>; // key: `${habitId}_${DD}`
  dailyNotes: Record<string, string>; // key: `DD`
}

export interface UserSettings {
  userId: string;
  displayName: string;
  theme: ThemeMode;
  weekStartsOn: 0 | 1;
  remindersEnabled: boolean;
  soundEnabled: boolean;
  defaultReminderTime: string; // HH:MM
  heatmapRange: HeatmapRange;
  timezone: string;
}

export interface HabitDraft {
  name: string;
  description: string;
  category: HabitCategory;
  color: string;
  timeOfDay: TimeOfDay;
  type: HabitType;
  targetValue: number;
  unit: string;
  frequency: HabitFrequency;
  customDays: number[];
  reminderEnabled: boolean;
  reminderTime: string;
  reminderMessage: string;
}

export interface HabitStats {
  currentStreak: number;
  longestStreak: number;
  rate7d: number;
  rate30d: number;
  rate90d: number;
  rateAll: number;
  totalCompleted: number;
  totalSkipped: number;
  totalScheduled30d: number;
  lastCompletedDate: string | null;
}

export interface BackupPayload {
  app: 'cadence-habit-tracker';
  version: number;
  exportedAt: string;
  settings: UserSettings;
  habits: Habit[];
  months: Record<string, MonthLog>;
}

export const HABIT_CATEGORIES: HabitCategory[] = [
  'Health',
  'Focus',
  'Learning',
  'Fitness',
  'Mindfulness',
  'Personal',
  'Other',
];

export const TIME_OF_DAY_OPTIONS: { value: TimeOfDay; label: string }[] = [
  { value: 'morning', label: 'Morning' },
  { value: 'afternoon', label: 'Afternoon' },
  { value: 'evening', label: 'Evening' },
  { value: 'anytime', label: 'Anytime' },
];

export const HABIT_COLOR_SWATCHES: { hex: string; name: string }[] = [
  { hex: '#10B981', name: 'Emerald' },
  { hex: '#22C55E', name: 'Green' },
  { hex: '#06B6D4', name: 'Cyan' },
  { hex: '#3B82F6', name: 'Blue' },
  { hex: '#8B5CF6', name: 'Violet' },
  { hex: '#F59E0B', name: 'Amber' },
  { hex: '#F43F5E', name: 'Rose' },
  { hex: '#64748B', name: 'Slate' },
];

export function detectBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export const DEFAULT_SETTINGS: UserSettings = {
  userId: 'local',
  displayName: '',
  theme: 'dark',
  weekStartsOn: 1,
  remindersEnabled: true,
  soundEnabled: true,
  defaultReminderTime: '09:00',
  heatmapRange: '365',
  timezone: detectBrowserTimezone(),
};

export const STREAK_MILESTONES = [7, 14, 30, 60, 100, 180, 365];

export const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WEEKDAY_INITIAL = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
export const MONTH_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];
