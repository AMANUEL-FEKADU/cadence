import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ─── Configuration ────────────────────────────────────────────────────────────
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const TELEGRAM_BOT_TOKEN = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
const RAW_BOT_USERNAME = (process.env.TELEGRAM_BOT_USERNAME || '').trim().replace(/^@/, '');
const CRON_SECRET = (process.env.CRON_SECRET || '').trim();
const TELEGRAM_WEBHOOK_SECRET = (
  process.env.TELEGRAM_WEBHOOK_SECRET ||
  (TELEGRAM_BOT_TOKEN
    ? crypto.createHmac('sha256', TELEGRAM_BOT_TOKEN).update('cadence-webhook-v1').digest('hex').slice(0, 32)
    : '')
).trim();
const APP_URL = (process.env.APP_URL || '').trim().replace(/\/$/, '');
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const STORE_PATH = path.join(DATA_DIR, 'cadence-store.json');
const SESSION_COOKIE = 'cadence_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const LOGIN_CODE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const MAX_HABITS_PER_USER = 200;

let cachedBotUsername = RAW_BOT_USERNAME;

// ─── Types (plain erasable TS for Node 22 compatibility) ──────────────────────
type HabitCategory =
  | 'Health'
  | 'Focus'
  | 'Learning'
  | 'Fitness'
  | 'Mindfulness'
  | 'Personal'
  | 'Other';
type TimeOfDay = 'morning' | 'afternoon' | 'evening' | 'anytime';
type HabitType = 'boolean' | 'quantity';
type HabitFrequency = 'daily' | 'weekdays' | 'weekends' | 'custom';

interface StoredUser {
  id: string; // e.g. "tg_123456789"
  telegramId: number;
  chatId: number;
  firstName: string;
  username: string;
  photoUrl: string;
  createdAt: string;
  lastLoginAt: string;
}

interface StoredHabit {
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
  customDays: number[];
  reminderEnabled: boolean;
  reminderTime: string;
  reminderMessage: string;
  archived: boolean;
  order: number;
  createdDate: string;
}

interface StoredLogEntry {
  value: number;
  status: 'done' | 'skipped';
  note: string;
}

interface StoredMonthLog {
  userId: string;
  monthKey: string;
  entries: Record<string, StoredLogEntry>;
  dailyNotes: Record<string, string>;
}

interface StoredSettings {
  userId: string;
  displayName: string;
  theme: 'dark' | 'light';
  weekStartsOn: 0 | 1;
  remindersEnabled: boolean;
  soundEnabled: boolean;
  defaultReminderTime: string;
  heatmapRange: '90' | '180' | '365';
  timezone: string;
}

interface StoredSession {
  tokenHash: string;
  userId: string;
  expiresAt: number;
  createdAt: number;
}

interface LoginChallenge {
  code: string;
  status: 'pending' | 'verified';
  userId: string | null;
  expiresAt: number;
}

interface PendingSnooze {
  userId: string;
  habitId: string;
  dateKey: string;
  fireAt: number;
}

interface StoreData {
  users: Record<string, StoredUser>;
  settings: Record<string, StoredSettings>;
  habits: Record<string, StoredHabit[]>;
  months: Record<string, Record<string, StoredMonthLog>>;
  sessions: Record<string, StoredSession>;
  loginChallenges: Record<string, LoginChallenge>;
  firedReminders: Record<string, string>; // key -> YYYY-MM-DD
  snoozes: PendingSnooze[];
}

// ─── Persistent Atomic JSON Store ─────────────────────────────────────────────
const VALID_CATEGORIES = new Set<string>([
  'Health', 'Focus', 'Learning', 'Fitness', 'Mindfulness', 'Personal', 'Other',
]);
const VALID_TOD = new Set<string>(['morning', 'afternoon', 'evening', 'anytime']);
const VALID_FREQ = new Set<string>(['daily', 'weekdays', 'weekends', 'custom']);
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const MONTH_KEY_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const DATE_KEY_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function createEmptyStore(): StoreData {
  return {
    users: {},
    settings: {},
    habits: {},
    months: {},
    sessions: {},
    loginChallenges: {},
    firedReminders: {},
    snoozes: [],
  };
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadStore(): StoreData {
  ensureDataDir();
  if (!fs.existsSync(STORE_PATH)) {
    return createEmptyStore();
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    return {
      ...createEmptyStore(),
      ...parsed,
      users: parsed.users && typeof parsed.users === 'object' ? parsed.users : {},
      settings: parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {},
      habits: parsed.habits && typeof parsed.habits === 'object' ? parsed.habits : {},
      months: parsed.months && typeof parsed.months === 'object' ? parsed.months : {},
      sessions: parsed.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {},
      loginChallenges:
        parsed.loginChallenges && typeof parsed.loginChallenges === 'object'
          ? parsed.loginChallenges
          : {},
      firedReminders:
        parsed.firedReminders && typeof parsed.firedReminders === 'object'
          ? parsed.firedReminders
          : {},
      snoozes: Array.isArray(parsed.snoozes) ? parsed.snoozes : [],
    };
  } catch {
    return createEmptyStore();
  }
}

let store: StoreData = loadStore();
let saveScheduled = false;

function flushStore(): void {
  try {
    ensureDataDir();
    const tmpPath = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
    fs.renameSync(tmpPath, STORE_PATH);
  } catch (err) {
    console.error('Failed to persist store:', err);
  }
}

function scheduleSave(): void {
  if (saveScheduled) return;
  saveScheduled = true;
  setTimeout(() => {
    saveScheduled = false;
    flushStore();
  }, 150);
}

function pruneExpired(): void {
  const now = Date.now();
  let dirty = false;
  for (const [k, s] of Object.entries(store.sessions)) {
    if (s.expiresAt <= now) {
      delete store.sessions[k];
      dirty = true;
    }
  }
  for (const [code, ch] of Object.entries(store.loginChallenges)) {
    if (ch.expiresAt <= now) {
      delete store.loginChallenges[code];
      dirty = true;
    }
  }
  if (dirty) scheduleSave();
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function timingSafeMatch(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  return req.secure || proto === 'https';
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  if (isHttpsRequest(req)) {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=None; Partitioned`
    );
  } else {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax`
    );
  }
}

function clearSessionCookie(req: Request, res: Response): void {
  if (isHttpsRequest(req)) {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
    );
  } else {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`
    );
  }
}

function createSession(userId: string): string {
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(token);
  store.sessions[tokenHash] = {
    tokenHash,
    userId,
    createdAt: Date.now(),
    expiresAt: Date.now() + SESSION_TTL_MS,
  };
  scheduleSave();
  return token;
}

function getAuthenticatedUser(req: Request): StoredUser | null {
  pruneExpired();
  let token = '';
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  }
  if (!token) {
    const cookies = parseCookies(req.headers.cookie);
    token = cookies[SESSION_COOKIE] || '';
  }
  if (!token) return null;
  const session = store.sessions[hashToken(token)];
  if (!session || session.expiresAt <= Date.now()) return null;
  return store.users[session.userId] || null;
}

/** Verify CSRF protection on cookie-authenticated mutating routes */
function isValidCsrf(req: Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return true;
  if (req.headers.authorization?.startsWith('Bearer ')) return true;
  if (req.headers['x-requested-with'] === 'cadence-app') return true;
  const origin = req.headers.origin;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) return true;
    } catch {
      return false;
    }
  }
  return false;
}

// ─── Timezone & Date Helpers ──────────────────────────────────────────────────
function isValidTimezone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function getLocalClock(timezone: string, now: Date = new Date()): {
  dateKey: string;
  monthKey: string;
  dayPart: string;
  hhmm: string;
  dow: number;
} {
  const safeTz = isValidTimezone(timezone) ? timezone : 'UTC';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hour12: false,
  }).formatToParts(now);

  const pick = (type: string) => parts.find((p) => p.type === type)?.value || '';
  const y = pick('year');
  const m = pick('month');
  const d = pick('day');
  let h = pick('hour');
  if (h === '24') h = '00';
  const min = pick('minute');
  const wdMap: Record<string, number> = {
    Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
  };
  return {
    dateKey: `${y}-${m}-${d}`,
    monthKey: `${y}-${m}`,
    dayPart: d,
    hhmm: `${h}:${min}`,
    dow: wdMap[pick('weekday')] ?? 0,
  };
}

function isHabitScheduledOnDow(habit: StoredHabit, dow: number): boolean {
  if (habit.frequency === 'weekdays') return dow >= 1 && dow <= 5;
  if (habit.frequency === 'weekends') return dow === 0 || dow === 6;
  if (habit.frequency === 'custom') {
    return habit.customDays.length === 0 ? true : habit.customDays.includes(dow);
  }
  return true;
}

function isHabitCompleteOnDate(userId: string, habit: StoredHabit, dateKey: string): boolean {
  const mk = dateKey.slice(0, 7);
  const ek = `${habit.id}_${dateKey.slice(8, 10)}`;
  const entry = store.months[userId]?.[mk]?.entries?.[ek];
  if (!entry || entry.status === 'skipped') return false;
  return habit.type === 'quantity' ? entry.value >= habit.targetValue : entry.status === 'done';
}

function setHabitEntry(
  userId: string,
  habitId: string,
  dateKey: string,
  entry: StoredLogEntry | null
): void {
  const mk = dateKey.slice(0, 7);
  const ek = `${habitId}_${dateKey.slice(8, 10)}`;
  if (!store.months[userId]) store.months[userId] = {};
  if (!store.months[userId][mk]) {
    store.months[userId][mk] = { userId, monthKey: mk, entries: {}, dailyNotes: {} };
  }
  if (entry === null) {
    delete store.months[userId][mk].entries[ek];
  } else {
    store.months[userId][mk].entries[ek] = {
      value: Number.isFinite(entry.value) ? Math.max(0, Math.min(10000, entry.value)) : 1,
      status: entry.status === 'skipped' ? 'skipped' : 'done',
      note: typeof entry.note === 'string' ? entry.note.slice(0, 300) : '',
    };
  }
  scheduleSave();
}

function sanitizeHabitInput(raw: Record<string, unknown>, userId: string, idOverride?: string): StoredHabit | null {
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 80) : '';
  if (!name) return null;
  const idCandidate = idOverride || (typeof raw.id === 'string' ? raw.id : '');
  const id = SAFE_ID_RE.test(idCandidate)
    ? idCandidate
    : `hab_${crypto.randomBytes(6).toString('hex')}`;
  const category = VALID_CATEGORIES.has(String(raw.category))
    ? (String(raw.category) as HabitCategory)
    : 'Personal';
  const timeOfDay = VALID_TOD.has(String(raw.timeOfDay))
    ? (String(raw.timeOfDay) as TimeOfDay)
    : 'anytime';
  const frequency = VALID_FREQ.has(String(raw.frequency))
    ? (String(raw.frequency) as HabitFrequency)
    : 'daily';
  const type: HabitType = raw.type === 'quantity' ? 'quantity' : 'boolean';
  const rawTarget = Number(raw.targetValue);
  const targetValue =
    type === 'quantity' && Number.isFinite(rawTarget)
      ? Math.max(1, Math.min(10000, Math.round(rawTarget)))
      : 1;
  const customDays = Array.isArray(raw.customDays)
    ? raw.customDays
        .filter((d): d is number => typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 6)
        .slice(0, 7)
    : [];
  const rawReminderTime = typeof raw.reminderTime === 'string' ? raw.reminderTime.trim() : '';
  const reminderTime = TIME_RE.test(rawReminderTime) ? rawReminderTime : '';
  const rawColor = typeof raw.color === 'string' ? raw.color.trim() : '';
  const color = HEX_COLOR_RE.test(rawColor) ? rawColor : '#10B981';
  const rawCreated = typeof raw.createdDate === 'string' ? raw.createdDate : '';
  const todayKey = getLocalClock('UTC').dateKey;
  const createdDate = DATE_KEY_RE.test(rawCreated) ? rawCreated : todayKey;
  const order = typeof raw.order === 'number' && Number.isFinite(raw.order)
    ? Math.max(0, Math.min(100000, raw.order))
    : 0;

  return {
    id,
    userId,
    name,
    description: typeof raw.description === 'string' ? raw.description.trim().slice(0, 240) : '',
    category,
    color,
    timeOfDay,
    type,
    targetValue,
    unit: type === 'quantity' && typeof raw.unit === 'string' ? raw.unit.trim().slice(0, 24) : '',
    frequency,
    customDays: frequency === 'custom' ? customDays : [],
    reminderEnabled: Boolean(raw.reminderEnabled && reminderTime),
    reminderTime,
    reminderMessage:
      typeof raw.reminderMessage === 'string' ? raw.reminderMessage.trim().slice(0, 140) : '',
    archived: Boolean(raw.archived),
    order,
    createdDate,
  };
}

function getDefaultSettings(user: StoredUser): StoredSettings {
  return {
    userId: user.id,
    displayName: user.firstName || user.username || '',
    theme: 'dark',
    weekStartsOn: 1,
    remindersEnabled: true,
    soundEnabled: true,
    defaultReminderTime: '09:00',
    heatmapRange: '365',
    timezone: 'UTC',
  };
}

function upsertTelegramUser(profile: {
  id: number;
  chatId: number;
  first_name?: string;
  username?: string;
  photo_url?: string;
}): StoredUser {
  const userId = `tg_${profile.id}`;
  const nowIso = new Date().toISOString();
  const existing = store.users[userId];
  const user: StoredUser = {
    id: userId,
    telegramId: profile.id,
    chatId: profile.chatId,
    firstName: String(profile.first_name || existing?.firstName || 'Cadence User').slice(0, 80),
    username: String(profile.username || existing?.username || '').slice(0, 64),
    photoUrl:
      typeof profile.photo_url === 'string' && /^https?:\/\//i.test(profile.photo_url)
        ? profile.photo_url.slice(0, 300)
        : existing?.photoUrl || '',
    createdAt: existing?.createdAt || nowIso,
    lastLoginAt: nowIso,
  };
  store.users[userId] = user;
  if (!store.settings[userId]) {
    store.settings[userId] = getDefaultSettings(user);
  }
  if (!store.habits[userId]) {
    store.habits[userId] = [];
  }
  if (!store.months[userId]) {
    store.months[userId] = {};
  }
  scheduleSave();
  return user;
}

// ─── Telegram Bot API Helpers ─────────────────────────────────────────────────
async function telegramApi<T = unknown>(
  method: string,
  payload?: Record<string, unknown>
): Promise<{ ok: boolean; result?: T; description?: string }> {
  if (!TELEGRAM_BOT_TOKEN) {
    return { ok: false, description: 'TELEGRAM_BOT_TOKEN is not configured.' };
  }
  try {
    const resp = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {}),
    });
    return (await resp.json()) as { ok: boolean; result?: T; description?: string };
  } catch (err) {
    return { ok: false, description: err instanceof Error ? err.message : 'Telegram request failed' };
  }
}

async function resolveBotUsername(): Promise<string> {
  if (cachedBotUsername) return cachedBotUsername;
  if (!TELEGRAM_BOT_TOKEN) return '';
  const me = await telegramApi<{ username?: string }>('getMe');
  if (me.ok && me.result?.username) {
    cachedBotUsername = me.result.username;
  }
  return cachedBotUsername;
}

function buildHabitReminderKeyboard(habitId: string, dateKey: string) {
  return {
    inline_keyboard: [
      [
        { text: '✅ Mark Done', callback_data: `cb:done:${habitId}:${dateKey}` },
        { text: '⏰ Snooze 15m', callback_data: `cb:snooze:${habitId}:${dateKey}` },
      ],
      [{ text: '⏭ Skip Day (Freeze)', callback_data: `cb:skip:${habitId}:${dateKey}` }],
    ],
  };
}

function computeSimpleStreak(userId: string, habit: StoredHabit, todayKey: string): number {
  let streak = 0;
  let cursor = new Date(`${todayKey}T12:00:00Z`);
  for (let i = 0; i < 400; i++) {
    const dk = cursor.toISOString().slice(0, 10);
    if (dk < habit.createdDate) break;
    const mk = dk.slice(0, 7);
    const ek = `${habit.id}_${dk.slice(8, 10)}`;
    const entry = store.months[userId]?.[mk]?.entries?.[ek];
    const done =
      entry &&
      entry.status !== 'skipped' &&
      (habit.type === 'quantity' ? entry.value >= habit.targetValue : entry.status === 'done');
    const skipped = entry?.status === 'skipped';
    const scheduled = isHabitScheduledOnDow(habit, cursor.getUTCDay());

    if (done) {
      streak++;
    } else if (skipped) {
      // preserves streak
    } else if (scheduled && dk !== todayKey) {
      break;
    }
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return streak;
}

function escapeTelegramText(text: string): string {
  return text.replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c] || c));
}

async function sendHabitReminder(
  user: StoredUser,
  habit: StoredHabit,
  dateKey: string,
  prefix = '⏰'
): Promise<boolean> {
  const goal =
    habit.type === 'quantity' ? ` (${habit.targetValue} ${habit.unit || 'units'})` : '';
  const body = habit.reminderMessage
    ? escapeTelegramText(habit.reminderMessage)
    : `Time for your scheduled check-in.`;
  const text = `${prefix} <b>${escapeTelegramText(habit.name)}</b>${escapeTelegramText(goal)}\n${body}`;
  const res = await telegramApi('sendMessage', {
    chat_id: user.chatId,
    text,
    parse_mode: 'HTML',
    reply_markup: buildHabitReminderKeyboard(habit.id, dateKey),
  });
  return Boolean(res.ok);
}

// ─── Incoming Telegram Update Handler (shared by Webhook & Polling) ───────────
interface TelegramUpdate {
  update_id: number;
  message?: {
    chat: { id: number; type: string };
    from?: { id: number; first_name?: string; username?: string };
    text?: string;
  };
  callback_query?: {
    id: string;
    from: { id: number; first_name?: string; username?: string };
    data?: string;
    message?: { chat: { id: number }; message_id: number; text?: string };
  };
}

async function handleTelegramUpdate(update: TelegramUpdate): Promise<void> {
  // 1. Handle inline reminder buttons
  if (update.callback_query) {
    const cq = update.callback_query;
    const data = cq.data || '';
    const userId = `tg_${cq.from.id}`;
    const user = store.users[userId];
    if (!user) {
      await telegramApi('answerCallbackQuery', {
        callback_query_id: cq.id,
        text: 'Please sign in to Cadence first.',
        show_alert: true,
      });
      return;
    }

    const parts = data.split(':');
    if (parts[0] === 'cb' && parts.length === 4) {
      const action = parts[1];
      const habitId = parts[2];
      const dateKey = parts[3];
      const habit = (store.habits[userId] || []).find((h) => h.id === habitId);
      if (!habit || !DATE_KEY_RE.test(dateKey)) {
        await telegramApi('answerCallbackQuery', {
          callback_query_id: cq.id,
          text: 'Habit not found.',
        });
        return;
      }

      if (action === 'done') {
        setHabitEntry(userId, habitId, dateKey, {
          value: habit.type === 'quantity' ? habit.targetValue : 1,
          status: 'done',
          note: '',
        });
        const streak = computeSimpleStreak(userId, habit, dateKey);
        await telegramApi('answerCallbackQuery', {
          callback_query_id: cq.id,
          text: `Marked done! ${streak}d streak.`,
        });
        if (cq.message) {
          await telegramApi('editMessageText', {
            chat_id: cq.message.chat.id,
            message_id: cq.message.message_id,
            text: `✅ <b>${escapeTelegramText(habit.name)}</b> — completed (${streak}d streak)`,
            parse_mode: 'HTML',
          });
        }
        return;
      }

      if (action === 'skip') {
        setHabitEntry(userId, habitId, dateKey, {
          value: 0,
          status: 'skipped',
          note: 'Skipped via Telegram',
        });
        await telegramApi('answerCallbackQuery', {
          callback_query_id: cq.id,
          text: 'Day skipped — streak preserved.',
        });
        if (cq.message) {
          await telegramApi('editMessageText', {
            chat_id: cq.message.chat.id,
            message_id: cq.message.message_id,
            text: `⏭ <b>${escapeTelegramText(habit.name)}</b> — skipped (streak preserved)`,
            parse_mode: 'HTML',
          });
        }
        return;
      }

      if (action === 'snooze') {
        store.snoozes.push({
          userId,
          habitId,
          dateKey,
          fireAt: Date.now() + 15 * 60 * 1000,
        });
        scheduleSave();
        await telegramApi('answerCallbackQuery', {
          callback_query_id: cq.id,
          text: 'Snoozed for 15 minutes.',
        });
        if (cq.message) {
          await telegramApi('editMessageText', {
            chat_id: cq.message.chat.id,
            message_id: cq.message.message_id,
            text: `⏰ <b>${escapeTelegramText(habit.name)}</b> — snoozed for 15 minutes`,
            parse_mode: 'HTML',
          });
        }
        return;
      }
    }

    await telegramApi('answerCallbackQuery', { callback_query_id: cq.id });
    return;
  }

  // 2. Handle bot commands
  const msg = update.message;
  if (!msg?.text || !msg.from || msg.chat.type !== 'private') return;

  const text = msg.text.trim();
  const [commandRaw, argRaw] = text.split(/\s+/, 2);
  const command = commandRaw.toLowerCase().split('@')[0];
  const arg = (argRaw || '').trim();

  if (command === '/start') {
    if (arg.startsWith('login_')) {
      const code = arg.slice(6);
      pruneExpired();
      const challenge = store.loginChallenges[code];
      if (!challenge || challenge.expiresAt <= Date.now()) {
        console.warn(`Telegram login challenge missing/expired (${code.slice(0, 4)}...)`);
        await telegramApi('sendMessage', {
          chat_id: msg.chat.id,
          text: 'That sign-in link has expired. Return to Cadence and click Sign in with Telegram to generate a fresh link.',
        });
        return;
      }
      const user = upsertTelegramUser({
        id: msg.from.id,
        chatId: msg.chat.id,
        first_name: msg.from.first_name,
        username: msg.from.username,
      });
      challenge.status = 'verified';
      challenge.userId = user.id;
      flushStore();
      console.log(`Telegram login challenge verified (${code.slice(0, 4)}...)`);

      await telegramApi('sendMessage', {
        chat_id: msg.chat.id,
        text: `✅ Signed in to <b>Cadence</b> as ${escapeTelegramText(user.firstName)}.\n\nReturn to your browser tab — you are now connected and will receive daily reminders right here.\n\nCommands: /today · /streaks · /help`,
        parse_mode: 'HTML',
      });
      return;
    }

    // Plain /start without login code
    upsertTelegramUser({
      id: msg.from.id,
      chatId: msg.chat.id,
      first_name: msg.from.first_name,
      username: msg.from.username,
    });
    const appHint = APP_URL ? `\nOpen Cadence: ${APP_URL}` : '';
    await telegramApi('sendMessage', {
      chat_id: msg.chat.id,
      text: `Welcome to <b>Cadence</b>! Your Telegram account is linked for habit check-ins and reminders.${appHint}\n\nCommands:\n/today — view & complete today's habits\n/streaks — check your active streaks\n/help — command guide`,
      parse_mode: 'HTML',
    });
    return;
  }

  const userId = `tg_${msg.from.id}`;
  const user = store.users[userId];
  if (!user) {
    await telegramApi('sendMessage', {
      chat_id: msg.chat.id,
      text: 'Send /start or click Sign in with Telegram inside Cadence first.',
    });
    return;
  }

  const settings = store.settings[userId] || getDefaultSettings(user);
  const clock = getLocalClock(settings.timezone);
  const activeHabits = (store.habits[userId] || []).filter((h) => !h.archived);

  if (command === '/today') {
    const scheduled = activeHabits.filter((h) => isHabitScheduledOnDow(h, clock.dow));
    if (scheduled.length === 0) {
      await telegramApi('sendMessage', {
        chat_id: msg.chat.id,
        text: 'No habits scheduled for today. Open Cadence to add your first habit!',
      });
      return;
    }
    const lines = scheduled.map((h) => {
      const done = isHabitCompleteOnDate(userId, h, clock.dateKey);
      const streak = computeSimpleStreak(userId, h, clock.dateKey);
      return `${done ? '✅' : '▫️'} <b>${escapeTelegramText(h.name)}</b> · ${streak}d streak`;
    });
    const pending = scheduled.filter((h) => !isHabitCompleteOnDate(userId, h, clock.dateKey));
    const keyboard = pending.slice(0, 6).map((h) => [
      { text: `Done: ${h.name.slice(0, 28)}`, callback_data: `cb:done:${h.id}:${clock.dateKey}` },
    ]);
    await telegramApi('sendMessage', {
      chat_id: msg.chat.id,
      text: `<b>Today (${clock.dateKey})</b>\n${lines.join('\n')}`,
      parse_mode: 'HTML',
      reply_markup: keyboard.length > 0 ? { inline_keyboard: keyboard } : undefined,
    });
    return;
  }

  if (command === '/streaks') {
    if (activeHabits.length === 0) {
      await telegramApi('sendMessage', {
        chat_id: msg.chat.id,
        text: 'No active habits yet.',
      });
      return;
    }
    const lines = activeHabits
      .map((h) => ({ name: h.name, streak: computeSimpleStreak(userId, h, clock.dateKey) }))
      .sort((a, b) => b.streak - a.streak)
      .map((x) => `• <b>${escapeTelegramText(x.name)}</b>: ${x.streak} day${x.streak === 1 ? '' : 's'}`);
    await telegramApi('sendMessage', {
      chat_id: msg.chat.id,
      text: `<b>Active Streaks</b>\n${lines.join('\n')}`,
      parse_mode: 'HTML',
    });
    return;
  }

  if (command === '/help') {
    await telegramApi('sendMessage', {
      chat_id: msg.chat.id,
      text: `<b>Cadence Bot Commands</b>\n/today — check today's habits with quick Done buttons\n/streaks — view current streaks\n/help — show this message`,
      parse_mode: 'HTML',
    });
  }
}

// ─── Scheduled Reminder Dispatcher ────────────────────────────────────────────
async function dispatchDueReminders(): Promise<{ sent: number; snoozedSent: number }> {
  if (!TELEGRAM_BOT_TOKEN) return { sent: 0, snoozedSent: 0 };
  const nowMs = Date.now();
  let sent = 0;
  let snoozedSent = 0;

  // 1. Fire expired snoozes
  const remainingSnoozes: PendingSnooze[] = [];
  for (const sn of store.snoozes) {
    if (sn.fireAt <= nowMs) {
      const user = store.users[sn.userId];
      const habit = (store.habits[sn.userId] || []).find((h) => h.id === sn.habitId && !h.archived);
      if (user && habit && !isHabitCompleteOnDate(user.id, habit, sn.dateKey)) {
        const ok = await sendHabitReminder(user, habit, sn.dateKey, '🔔 Snooze up:');
        if (ok) snoozedSent++;
      }
    } else {
      remainingSnoozes.push(sn);
    }
  }
  if (remainingSnoozes.length !== store.snoozes.length) {
    store.snoozes = remainingSnoozes;
    scheduleSave();
  }

  // 2. Fire scheduled daily reminders matching user's local clock
  for (const user of Object.values(store.users)) {
    const settings = store.settings[user.id];
    if (settings && !settings.remindersEnabled) continue;
    const clock = getLocalClock(settings?.timezone || 'UTC');
    const habits = store.habits[user.id] || [];

    for (const h of habits) {
      if (h.archived || !h.reminderEnabled || !h.reminderTime) continue;
      if (!isHabitScheduledOnDow(h, clock.dow)) continue;
      if (h.reminderTime !== clock.hhmm) continue;
      if (isHabitCompleteOnDate(user.id, h, clock.dateKey)) continue;

      const fireKey = `${user.id}_${clock.dateKey}_${h.id}_${h.reminderTime}`;
      if (store.firedReminders[fireKey]) continue;

      const ok = await sendHabitReminder(user, h, clock.dateKey);
      if (ok) {
        store.firedReminders[fireKey] = clock.dateKey;
        sent++;
        scheduleSave();
      }
    }
  }

  return { sent, snoozedSent };
}

// ─── Telegram Transport (Webhook in Production, Safe Polling in Local Dev) ─────
let pollingActive = false;
let webhookRegistered = false;
let remoteWebhookHost: string | null = null;
let lastUpdateOffset = 0;

function isPublicWebhookUrl(url: string): boolean {
  return (
    url.startsWith('https://') &&
    !url.includes('localhost') &&
    !url.includes('127.0.0.1') &&
    !url.includes('ais-dev-')
  );
}

function extractSafeHostname(url: string): string | null {
  try {
    const parsed = new URL(url);
    return /^[a-zA-Z0-9.-]+$/.test(parsed.hostname) ? parsed.hostname : null;
  } catch {
    return null;
  }
}

async function checkRemoteWebhook(): Promise<string | null> {
  const info = await telegramApi<{ url?: string }>('getWebhookInfo');
  if (info.ok && info.result?.url) {
    return extractSafeHostname(info.result.url);
  }
  return null;
}

async function registerTelegramWebhook(): Promise<{ ok: boolean; webhookUrl?: string; error?: string }> {
  if (!TELEGRAM_BOT_TOKEN) {
    return { ok: false, error: 'TELEGRAM_BOT_TOKEN is not configured.' };
  }
  if (!isPublicWebhookUrl(APP_URL)) {
    return { ok: false, error: 'APP_URL must be a public HTTPS URL to register a Telegram webhook.' };
  }
  const webhookUrl = `${APP_URL}/api/telegram/webhook`;
  const result = await telegramApi('setWebhook', {
    url: webhookUrl,
    secret_token: TELEGRAM_WEBHOOK_SECRET,
    allowed_updates: ['message', 'callback_query'],
  });
  if (!result.ok) {
    return { ok: false, error: result.description || 'Failed to register webhook.' };
  }
  pollingActive = false;
  webhookRegistered = true;
  remoteWebhookHost = null;
  return { ok: true, webhookUrl };
}

async function initTelegramTransport(): Promise<void> {
  if (!TELEGRAM_BOT_TOKEN) return;
  const usePollingEnv = process.env.TELEGRAM_USE_POLLING;
  const webhookCapable = isPublicWebhookUrl(APP_URL);

  // In production on a public HTTPS URL, register the webhook automatically.
  if (IS_PROD && webhookCapable && usePollingEnv !== 'true') {
    const reg = await registerTelegramWebhook();
    if (reg.ok) {
      console.log(`Telegram webhook registered for ${extractSafeHostname(APP_URL) || 'APP_URL'}.`);
    } else {
      console.warn(`Telegram webhook auto-registration failed: ${reg.error}`);
    }
    return;
  }

  if (usePollingEnv === 'false' || (usePollingEnv !== 'true' && webhookCapable)) {
    return;
  }

  await startTelegramPolling();
}

async function startTelegramPolling(): Promise<void> {
  if (!TELEGRAM_BOT_TOKEN || pollingActive) return;

  // Never delete or hijack an existing webhook (e.g. from the published Cloud Run app).
  const existingHost = await checkRemoteWebhook();
  if (existingHost) {
    remoteWebhookHost = existingHost;
    console.log(
      `Telegram bot already has an active webhook on ${existingHost}; skipping dev polling.`
    );
    return;
  }

  pollingActive = true;
  remoteWebhookHost = null;
  console.log('Telegram bot running in long-polling mode.');

  const loop = async () => {
    while (pollingActive) {
      try {
        const res = await telegramApi<TelegramUpdate[]>('getUpdates', {
          offset: lastUpdateOffset,
          timeout: 20,
          allowed_updates: ['message', 'callback_query'],
        });
        if (res.ok && Array.isArray(res.result)) {
          for (const upd of res.result) {
            lastUpdateOffset = Math.max(lastUpdateOffset, upd.update_id + 1);
            await handleTelegramUpdate(upd);
          }
        } else {
          const desc = (res.description || '').toLowerCase();
          if (desc.includes('webhook') || desc.includes('conflict')) {
            const activeHost = await checkRemoteWebhook();
            if (activeHost) {
              remoteWebhookHost = activeHost;
              pollingActive = false;
              console.log(
                `Telegram webhook activated on ${activeHost}; stopping dev polling.`
              );
              return;
            }
          }
          await new Promise((r) => setTimeout(r, 4000));
        }
      } catch {
        await new Promise((r) => setTimeout(r, 4000));
      }
    }
  };
  void loop();
}

// ─── Verify Telegram Login Widget HMAC Signature ──────────────────────────────
function verifyTelegramWidgetPayload(data: Record<string, unknown>): boolean {
  if (!TELEGRAM_BOT_TOKEN) return false;
  const receivedHash = typeof data.hash === 'string' ? data.hash : '';
  const authDate = Number(data.auth_date);
  if (!receivedHash || !Number.isFinite(authDate)) return false;
  // Require auth_date within last 5 minutes
  if (Math.abs(Date.now() / 1000 - authDate) > 300) return false;

  const checkArr: string[] = [];
  for (const [k, v] of Object.entries(data)) {
    if (k === 'hash' || v === undefined || v === null) continue;
    checkArr.push(`${k}=${String(v)}`);
  }
  checkArr.sort();
  const dataCheckString = checkArr.join('\n');
  const secretKey = crypto.createHash('sha256').update(TELEGRAM_BOT_TOKEN).digest();
  const computed = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');
  return timingSafeMatch(computed, receivedHash);
}

// ─── Express App ──────────────────────────────────────────────────────────────
async function bootstrap() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  // Public runtime config (never exposes secrets)
  app.get('/api/config', async (_req: Request, res: Response) => {
    const botUsername = TELEGRAM_BOT_TOKEN ? await resolveBotUsername() : '';
    const webhookCapable = isPublicWebhookUrl(APP_URL);
    const mode = !TELEGRAM_BOT_TOKEN
      ? 'unconfigured'
      : webhookRegistered
      ? 'webhook'
      : pollingActive
      ? 'polling'
      : remoteWebhookHost
      ? 'webhook-remote'
      : webhookCapable
      ? 'webhook'
      : 'unconfigured';
    res.json({
      telegramConfigured: Boolean(TELEGRAM_BOT_TOKEN),
      botUsername: botUsername || null,
      webhookCapable,
      mode,
      remoteWebhookHost: mode === 'webhook-remote' ? remoteWebhookHost : null,
    });
  });

  // Telegram Webhook Receiver (verified via secret token header)
  app.post('/api/telegram/webhook', async (req: Request, res: Response) => {
    if (!TELEGRAM_BOT_TOKEN) {
      res.status(503).json({ error: 'Telegram bot not configured' });
      return;
    }
    const headerSecret = String(req.headers['x-telegram-bot-api-secret-token'] || '');
    if (!TELEGRAM_WEBHOOK_SECRET || !timingSafeMatch(headerSecret, TELEGRAM_WEBHOOK_SECRET)) {
      res.status(401).json({ error: 'Invalid webhook secret' });
      return;
    }
    try {
      await handleTelegramUpdate(req.body as TelegramUpdate);
    } catch (err) {
      console.error('Webhook update error:', err);
    }
    res.json({ ok: true });
  });

  // Protected Cron Endpoint (for external schedulers like Cloud Scheduler / cron-job.org)
  app.post('/api/cron/reminders', async (req: Request, res: Response) => {
    if (!CRON_SECRET) {
      res.status(503).json({ error: 'CRON_SECRET is not configured' });
      return;
    }
    const authHeader = String(req.headers.authorization || '');
    const expected = `Bearer ${CRON_SECRET}`;
    if (!timingSafeMatch(authHeader, expected)) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const result = await dispatchDueReminders();
    res.json({ ok: true, ...result });
  });

  // Auth: start one-time Telegram Bot deep-link login
  app.post('/api/auth/telegram/start', async (req: Request, res: Response) => {
    if (!TELEGRAM_BOT_TOKEN) {
      res.status(503).json({ error: 'Telegram bot token is not configured in server secrets.' });
      return;
    }
    if (!isValidCsrf(req)) {
      res.status(403).json({ error: 'Invalid request origin' });
      return;
    }
    const botUsername = await resolveBotUsername();
    if (!botUsername) {
      res.status(503).json({ error: 'Could not determine bot username. Set TELEGRAM_BOT_USERNAME in Secrets.' });
      return;
    }
    pruneExpired();
    const code = crypto.randomBytes(12).toString('hex');
    const expiresAt = Date.now() + LOGIN_CODE_TTL_MS;
    store.loginChallenges[code] = {
      code,
      status: 'pending',
      userId: null,
      expiresAt,
    };
    flushStore();
    console.log(`Telegram login challenge created (${code.slice(0, 4)}...)`);

    res.json({
      code,
      botUsername,
      deepLink: `https://t.me/${botUsername}?start=login_${code}`,
      command: `/start login_${code}`,
      expiresAt,
    });
  });

  // Auth: poll login status
  app.get('/api/auth/telegram/poll/:code', (req: Request, res: Response) => {
    const code = String(req.params.code || '');
    if (!/^[a-f0-9]{24}$/.test(code)) {
      res.status(400).json({ error: 'Invalid login code' });
      return;
    }
    pruneExpired();
    const challenge = store.loginChallenges[code];
    if (!challenge) {
      res.status(404).json({ status: 'expired' });
      return;
    }
    if (challenge.status !== 'verified' || !challenge.userId) {
      res.json({ status: 'pending' });
      return;
    }
    const user = store.users[challenge.userId];
    if (!user) {
      res.status(404).json({ status: 'expired' });
      return;
    }
    // Consume one-time code immediately
    delete store.loginChallenges[code];
    const token = createSession(user.id);
    setSessionCookie(req, res, token);
    res.json({ status: 'verified', user });
  });

  // Auth: optional Telegram Login Widget HMAC verification
  app.post('/api/auth/telegram/widget', (req: Request, res: Response) => {
    if (!TELEGRAM_BOT_TOKEN) {
      res.status(503).json({ error: 'Telegram bot not configured' });
      return;
    }
    if (!isValidCsrf(req)) {
      res.status(403).json({ error: 'Invalid request origin' });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    if (!verifyTelegramWidgetPayload(body)) {
      res.status(401).json({ error: 'Invalid Telegram authentication signature' });
      return;
    }
    const tgId = Number(body.id);
    if (!Number.isInteger(tgId) || tgId <= 0) {
      res.status(400).json({ error: 'Invalid Telegram user ID' });
      return;
    }
    const user = upsertTelegramUser({
      id: tgId,
      chatId: tgId,
      first_name: typeof body.first_name === 'string' ? body.first_name : undefined,
      username: typeof body.username === 'string' ? body.username : undefined,
      photo_url: typeof body.photo_url === 'string' ? body.photo_url : undefined,
    });
    const token = createSession(user.id);
    setSessionCookie(req, res, token);
    res.json({ user });
  });

  // Auth: current user
  app.get('/api/auth/me', (req: Request, res: Response) => {
    const user = getAuthenticatedUser(req);
    res.json({ user });
  });

  // Auth: sign out
  app.post('/api/auth/logout', (req: Request, res: Response) => {
    if (!isValidCsrf(req)) {
      res.status(403).json({ error: 'Invalid request origin' });
      return;
    }
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[SESSION_COOKIE];
    if (token) {
      delete store.sessions[hashToken(token)];
      scheduleSave();
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // Auth guard middleware for protected routes
  const requireAuth = (req: Request, res: Response, next: NextFunction) => {
    if (!isValidCsrf(req)) {
      res.status(403).json({ error: 'Invalid request origin' });
      return;
    }
    const user = getAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    (req as Request & { cadenceUser: StoredUser }).cadenceUser = user;
    next();
  };

  // Fetch all authenticated user data
  app.get('/api/data', requireAuth, (req: Request, res: Response) => {
    const user = (req as Request & { cadenceUser: StoredUser }).cadenceUser;
    const settings = store.settings[user.id] || getDefaultSettings(user);
    const habits = (store.habits[user.id] || []).slice().sort((a, b) => a.order - b.order);
    const months = store.months[user.id] || {};
    res.json({ user, settings, habits, months });
  });

  // Update settings
  app.put('/api/settings', requireAuth, (req: Request, res: Response) => {
    const user = (req as Request & { cadenceUser: StoredUser }).cadenceUser;
    const prev = store.settings[user.id] || getDefaultSettings(user);
    const raw = (req.body || {}) as Record<string, unknown>;
    const tz =
      typeof raw.timezone === 'string' && isValidTimezone(raw.timezone)
        ? raw.timezone
        : prev.timezone;
    const next: StoredSettings = {
      userId: user.id,
      displayName:
        typeof raw.displayName === 'string'
          ? raw.displayName.trim().slice(0, 80)
          : prev.displayName,
      theme: raw.theme === 'light' ? 'light' : raw.theme === 'dark' ? 'dark' : prev.theme,
      weekStartsOn: raw.weekStartsOn === 0 ? 0 : raw.weekStartsOn === 1 ? 1 : prev.weekStartsOn,
      remindersEnabled:
        typeof raw.remindersEnabled === 'boolean' ? raw.remindersEnabled : prev.remindersEnabled,
      soundEnabled:
        typeof raw.soundEnabled === 'boolean' ? raw.soundEnabled : prev.soundEnabled,
      defaultReminderTime:
        typeof raw.defaultReminderTime === 'string' && TIME_RE.test(raw.defaultReminderTime)
          ? raw.defaultReminderTime
          : prev.defaultReminderTime,
      heatmapRange: ['90', '180', '365'].includes(String(raw.heatmapRange))
        ? (String(raw.heatmapRange) as '90' | '180' | '365')
        : prev.heatmapRange,
      timezone: tz,
    };
    store.settings[user.id] = next;
    scheduleSave();
    res.json({ settings: next });
  });

  // Create habit
  app.post('/api/habits', requireAuth, (req: Request, res: Response) => {
    const user = (req as Request & { cadenceUser: StoredUser }).cadenceUser;
    const list = store.habits[user.id] || [];
    if (list.length >= MAX_HABITS_PER_USER) {
      res.status(400).json({ error: `Maximum of ${MAX_HABITS_PER_USER} habits reached.` });
      return;
    }
    const clean = sanitizeHabitInput((req.body || {}) as Record<string, unknown>, user.id);
    if (!clean) {
      res.status(400).json({ error: 'Valid habit name is required.' });
      return;
    }
    if (list.some((h) => h.id === clean.id)) {
      clean.id = `hab_${crypto.randomBytes(6).toString('hex')}`;
    }
    clean.order = list.length;
    store.habits[user.id] = [...list, clean];
    scheduleSave();
    res.status(201).json({ habit: clean });
  });

  // Update habit
  app.patch('/api/habits/:id', requireAuth, (req: Request, res: Response) => {
    const user = (req as Request & { cadenceUser: StoredUser }).cadenceUser;
    const habitId = String(req.params.id || '');
    const list = store.habits[user.id] || [];
    const idx = list.findIndex((h) => h.id === habitId);
    if (idx === -1) {
      res.status(404).json({ error: 'Habit not found' });
      return;
    }
    const existing = list[idx];
    const merged = { ...existing, ...((req.body || {}) as Record<string, unknown>) };
    const clean = sanitizeHabitInput(merged, user.id, existing.id);
    if (!clean) {
      res.status(400).json({ error: 'Invalid habit fields' });
      return;
    }
    // Preserve immutable creation date
    clean.createdDate = existing.createdDate;
    list[idx] = clean;
    store.habits[user.id] = list;
    scheduleSave();
    res.json({ habit: clean });
  });

  // Batch reorder habits
  app.post('/api/habits/reorder', requireAuth, (req: Request, res: Response) => {
    const user = (req as Request & { cadenceUser: StoredUser }).cadenceUser;
    const orderIds = Array.isArray(req.body?.orderIds) ? (req.body.orderIds as unknown[]) : null;
    if (!orderIds) {
      res.status(400).json({ error: 'orderIds array required' });
      return;
    }
    const orderMap = new Map<string, number>();
    orderIds.forEach((id, i) => {
      if (typeof id === 'string') orderMap.set(id, i);
    });
    const list = (store.habits[user.id] || []).map((h) =>
      orderMap.has(h.id) ? { ...h, order: orderMap.get(h.id)! } : h
    );
    list.sort((a, b) => a.order - b.order);
    store.habits[user.id] = list;
    scheduleSave();
    res.json({ habits: list });
  });

  // Delete habit
  app.delete('/api/habits/:id', requireAuth, (req: Request, res: Response) => {
    const user = (req as Request & { cadenceUser: StoredUser }).cadenceUser;
    const habitId = String(req.params.id || '');
    const list = store.habits[user.id] || [];
    store.habits[user.id] = list.filter((h) => h.id !== habitId);
    scheduleSave();
    res.json({ ok: true });
  });

  // Save/update a monthly check-in bucket
  app.put('/api/months/:monthKey', requireAuth, (req: Request, res: Response) => {
    const user = (req as Request & { cadenceUser: StoredUser }).cadenceUser;
    const monthKey = String(req.params.monthKey || '');
    if (!MONTH_KEY_RE.test(monthKey)) {
      res.status(400).json({ error: 'Invalid monthKey' });
      return;
    }
    const rawEntries = req.body?.entries;
    const rawNotes = req.body?.dailyNotes;
    const cleanEntries: Record<string, StoredLogEntry> = {};
    if (rawEntries && typeof rawEntries === 'object') {
      const pairs = Object.entries(rawEntries as Record<string, unknown>).slice(0, 1000);
      for (const [k, v] of pairs) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
        if (!v || typeof v !== 'object') continue;
        const entry = v as Record<string, unknown>;
        cleanEntries[k] = {
          value:
            typeof entry.value === 'number' && Number.isFinite(entry.value)
              ? Math.max(0, Math.min(10000, entry.value))
              : 1,
          status: entry.status === 'skipped' ? 'skipped' : 'done',
          note: typeof entry.note === 'string' ? entry.note.slice(0, 300) : '',
        };
      }
    }
    const cleanNotes: Record<string, string> = {};
    if (rawNotes && typeof rawNotes === 'object') {
      const pairs = Object.entries(rawNotes as Record<string, unknown>).slice(0, 31);
      for (const [k, v] of pairs) {
        if (/^(0[1-9]|[12]\d|3[01])$/.test(k) && typeof v === 'string') {
          cleanNotes[k] = v.slice(0, 500);
        }
      }
    }

    if (!store.months[user.id]) store.months[user.id] = {};
    const bucket: StoredMonthLog = {
      userId: user.id,
      monthKey,
      entries: cleanEntries,
      dailyNotes: cleanNotes,
    };
    store.months[user.id][monthKey] = bucket;
    scheduleSave();
    res.json({ month: bucket });
  });

  // Bulk import / sync (for backup restore or importing local habits after sign-in)
  app.post('/api/sync/import', requireAuth, (req: Request, res: Response) => {
    const user = (req as Request & { cadenceUser: StoredUser }).cadenceUser;
    const mode = req.body?.mode === 'replace' ? 'replace' : 'merge';
    const rawHabits = Array.isArray(req.body?.habits) ? (req.body.habits as Record<string, unknown>[]) : [];
    const rawMonths =
      req.body?.months && typeof req.body.months === 'object'
        ? (req.body.months as Record<string, Record<string, unknown>>)
        : {};

    const cleanedHabits: StoredHabit[] = [];
    for (const rh of rawHabits.slice(0, MAX_HABITS_PER_USER)) {
      const c = sanitizeHabitInput(rh, user.id);
      if (c) cleanedHabits.push(c);
    }

    if (mode === 'replace') {
      store.habits[user.id] = cleanedHabits.map((h, i) => ({ ...h, order: i }));
      store.months[user.id] = {};
    } else {
      const existing = store.habits[user.id] || [];
      const existingIds = new Set(existing.map((h) => h.id));
      const merged = [
        ...existing,
        ...cleanedHabits
          .filter((h) => !existingIds.has(h.id))
          .map((h, i) => ({ ...h, order: existing.length + i })),
      ].slice(0, MAX_HABITS_PER_USER);
      store.habits[user.id] = merged;
    }

    if (!store.months[user.id]) store.months[user.id] = {};
    for (const [mk, b] of Object.entries(rawMonths)) {
      if (!MONTH_KEY_RE.test(mk) || !b || typeof b !== 'object') continue;
      const prev = store.months[user.id][mk] || {
        userId: user.id,
        monthKey: mk,
        entries: {},
        dailyNotes: {},
      };
      const nextEntries: Record<string, StoredLogEntry> =
        mode === 'replace' ? {} : { ...prev.entries };
      if (b.entries && typeof b.entries === 'object') {
        for (const [ek, ev] of Object.entries(b.entries as Record<string, unknown>).slice(0, 1000)) {
          if (ek === '__proto__' || ek === 'constructor' || ek === 'prototype') continue;
          if (!ev || typeof ev !== 'object') continue;
          const obj = ev as Record<string, unknown>;
          nextEntries[ek] = {
            value: typeof obj.value === 'number' && Number.isFinite(obj.value) ? obj.value : 1,
            status: obj.status === 'skipped' ? 'skipped' : 'done',
            note: typeof obj.note === 'string' ? obj.note.slice(0, 300) : '',
          };
        }
      }
      const nextNotes: Record<string, string> =
        mode === 'replace' ? {} : { ...prev.dailyNotes };
      if (b.dailyNotes && typeof b.dailyNotes === 'object') {
        for (const [dk, dv] of Object.entries(b.dailyNotes as Record<string, unknown>).slice(0, 31)) {
          if (/^(0[1-9]|[12]\d|3[01])$/.test(dk) && typeof dv === 'string') {
            nextNotes[dk] = dv.slice(0, 500);
          }
        }
      }
      store.months[user.id][mk] = {
        userId: user.id,
        monthKey: mk,
        entries: nextEntries,
        dailyNotes: nextNotes,
      };
    }

    scheduleSave();
    res.json({
      habits: store.habits[user.id],
      months: store.months[user.id],
    });
  });

  // Clear all data for authenticated user
  app.post('/api/data/clear', requireAuth, (req: Request, res: Response) => {
    const user = (req as Request & { cadenceUser: StoredUser }).cadenceUser;
    store.habits[user.id] = [];
    store.months[user.id] = {};
    scheduleSave();
    res.json({ ok: true });
  });

  // Send a live test reminder to the user's Telegram chat
  app.post('/api/telegram/test', requireAuth, async (req: Request, res: Response) => {
    if (!TELEGRAM_BOT_TOKEN) {
      res.status(503).json({ error: 'TELEGRAM_BOT_TOKEN is not configured.' });
      return;
    }
    const user = (req as Request & { cadenceUser: StoredUser }).cadenceUser;
    const settings = store.settings[user.id] || getDefaultSettings(user);
    const clock = getLocalClock(settings.timezone);
    const sampleHabit = (store.habits[user.id] || []).find((h) => !h.archived);

    if (sampleHabit) {
      const ok = await sendHabitReminder(user, sampleHabit, clock.dateKey, '🧪 Test:');
      if (!ok) {
        res.status(502).json({ error: 'Telegram could not deliver the message. Send /start to your bot first.' });
        return;
      }
    } else {
      const r = await telegramApi('sendMessage', {
        chat_id: user.chatId,
        text: '🧪 <b>Cadence Test Reminder</b>\nYour Telegram bot reminders are working!',
        parse_mode: 'HTML',
      });
      if (!r.ok) {
        res.status(502).json({ error: r.description || 'Could not deliver Telegram test message.' });
        return;
      }
    }
    res.json({ ok: true });
  });

  // Register HTTPS webhook with Telegram API
  app.post('/api/telegram/setup-webhook', requireAuth, async (_req: Request, res: Response) => {
    const result = await registerTelegramWebhook();
    if (!result.ok) {
      const status =
        result.error === 'TELEGRAM_BOT_TOKEN is not configured.'
          ? 503
          : result.error?.startsWith('APP_URL')
          ? 400
          : 502;
      res.status(status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, webhookUrl: result.webhookUrl });
  });

  // Mount Vite middleware in dev, static dist in production
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Cadence server listening on http://0.0.0.0:${PORT}`);
    if (TELEGRAM_BOT_TOKEN) {
      void initTelegramTransport();
      setInterval(() => {
        void dispatchDueReminders();
      }, 30000);
    }
  });
}

void bootstrap();
