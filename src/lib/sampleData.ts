import { Habit, MonthLog } from '../types';
import { addDays, entryKey, getMonthKey, getTodayKey } from './dates';
import { isHabitScheduled } from './streaks';

/** Deterministic pseudo-random generator so sample heatmap looks organic and consistent */
function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function createSampleDataset(userId = 'local'): {
  habits: Habit[];
  months: Record<string, MonthLog>;
} {
  const today = getTodayKey();
  const yearAgo = addDays(today, -360);

  const habits: Habit[] = [
    {
      id: 'hab_deepwork',
      userId,
      name: 'Deep Work Session',
      description: '90 minutes of uninterrupted focus on the highest-leverage task.',
      category: 'Focus',
      color: '#10B981',
      timeOfDay: 'morning',
      type: 'quantity',
      targetValue: 90,
      unit: 'min',
      frequency: 'weekdays',
      customDays: [1, 2, 3, 4, 5],
      reminderEnabled: true,
      reminderTime: '08:30',
      reminderMessage: 'Close Slack and begin your 90-minute focus block.',
      archived: false,
      order: 0,
      createdDate: yearAgo,
    },
    {
      id: 'hab_workout',
      userId,
      name: 'Strength & Mobility',
      description: '45 minutes resistance training or kettlebell conditioning.',
      category: 'Fitness',
      color: '#3B82F6',
      timeOfDay: 'afternoon',
      type: 'boolean',
      targetValue: 1,
      unit: '',
      frequency: 'custom',
      customDays: [1, 3, 5, 6],
      reminderEnabled: true,
      reminderTime: '17:30',
      reminderMessage: 'Time to move — lace up and start your session.',
      archived: false,
      order: 1,
      createdDate: yearAgo,
    },
    {
      id: 'hab_reading',
      userId,
      name: 'Read Non-Fiction',
      description: 'Active reading with brief margin notes.',
      category: 'Learning',
      color: '#8B5CF6',
      timeOfDay: 'evening',
      type: 'quantity',
      targetValue: 25,
      unit: 'pages',
      frequency: 'daily',
      customDays: [],
      reminderEnabled: true,
      reminderTime: '21:15',
      reminderMessage: 'Phone away — read 25 pages before sleep.',
      archived: false,
      order: 2,
      createdDate: yearAgo,
    },
    {
      id: 'hab_hydration',
      userId,
      name: 'Daily Hydration',
      description: 'Drink 8 glasses of water spread across the day.',
      category: 'Health',
      color: '#06B6D4',
      timeOfDay: 'anytime',
      type: 'quantity',
      targetValue: 8,
      unit: 'glasses',
      frequency: 'daily',
      customDays: [],
      reminderEnabled: true,
      reminderTime: '13:00',
      reminderMessage: 'Midday check: refill your water bottle.',
      archived: false,
      order: 3,
      createdDate: yearAgo,
    },
    {
      id: 'hab_meditation',
      userId,
      name: 'Morning Breathwork',
      description: 'Quiet 10-minute seated mindfulness session.',
      category: 'Mindfulness',
      color: '#F59E0B',
      timeOfDay: 'morning',
      type: 'quantity',
      targetValue: 10,
      unit: 'min',
      frequency: 'daily',
      customDays: [],
      reminderEnabled: true,
      reminderTime: '07:15',
      reminderMessage: 'Ten calm minutes before checking your phone.',
      archived: false,
      order: 4,
      createdDate: yearAgo,
    },
    {
      id: 'hab_journal',
      userId,
      name: 'Evening Reflection',
      description: 'Write three lines on what went well and tomorrow’s priority.',
      category: 'Personal',
      color: '#F43F5E',
      timeOfDay: 'evening',
      type: 'boolean',
      targetValue: 1,
      unit: '',
      frequency: 'daily',
      customDays: [],
      reminderEnabled: true,
      reminderTime: '22:00',
      reminderMessage: 'Close the loop on today with a quick reflection.',
      archived: false,
      order: 5,
      createdDate: addDays(today, -240),
    },
  ];

  const months: Record<string, MonthLog> = {};
  const rand = seededRand(20261228);

  const sampleNotes: Record<string, string> = {
    [addDays(today, -1)]: 'Strong focus in the morning block. Reading chapter 6 took less effort than expected.',
    [addDays(today, -3)]: 'Sore from Friday session, kept intensity lighter and hit mobility work.',
    [addDays(today, -7)]: 'Cleared the whole checklist before 9 PM. Great momentum heading into the week.',
  };

  let cursor = yearAgo;
  let dayIdx = 0;
  while (cursor <= today) {
    const mk = getMonthKey(cursor);
    if (!months[mk]) {
      months[mk] = {
        userId,
        monthKey: mk,
        entries: {},
        dailyNotes: {},
      };
    }

    if (sampleNotes[cursor]) {
      months[mk].dailyNotes[cursor.slice(8, 10)] = sampleNotes[cursor];
    }

    // Create natural rhythm: slightly stronger consistency in recent 45 days + realistic dips
    const daysAgo = 360 - dayIdx;
    const wave = Math.sin(dayIdx / 18) * 0.14 + Math.cos(dayIdx / 47) * 0.08;
    const recencyBoost = daysAgo < 30 ? 0.14 : 0;

    for (const h of habits) {
      if (cursor < h.createdDate) continue;
      if (!isHabitScheduled(h, cursor)) continue;

      // Leave today partially complete so user can immediately interact with live toggles!
      if (cursor === today) {
        if (h.id === 'hab_meditation') {
          months[mk].entries[entryKey(h.id, cursor)] = { value: 10, status: 'done', note: '' };
        } else if (h.id === 'hab_hydration') {
          months[mk].entries[entryKey(h.id, cursor)] = { value: 5, status: 'done', note: '' };
        } else if (h.id === 'hab_deepwork') {
          months[mk].entries[entryKey(h.id, cursor)] = { value: 90, status: 'done', note: 'Finished architecture spec' };
        }
        continue;
      }

      const baseProb =
        h.id === 'hab_hydration'
          ? 0.86
          : h.id === 'hab_deepwork'
          ? 0.78
          : h.id === 'hab_meditation'
          ? 0.74
          : h.id === 'hab_reading'
          ? 0.71
          : h.id === 'hab_workout'
          ? 0.68
          : 0.66;

      // Force a crisp active streak over the last 12 days for core habits
      const streakLock =
        daysAgo >= 1 &&
        daysAgo <= 12 &&
        (h.id === 'hab_hydration' || h.id === 'hab_meditation' || h.id === 'hab_reading');

      const prob = Math.min(0.96, Math.max(0.25, baseProb + wave + recencyBoost));
      const roll = rand();

      if (streakLock || roll < prob) {
        months[mk].entries[entryKey(h.id, cursor)] = {
          value: h.type === 'quantity' ? h.targetValue : 1,
          status: 'done',
          note: '',
        };
      } else if (roll < prob + 0.04) {
        months[mk].entries[entryKey(h.id, cursor)] = {
          value: 0,
          status: 'skipped',
          note: 'Travel / recovery day',
        };
      } else if (h.type === 'quantity' && roll < prob + 0.14) {
        const partial = Math.max(1, Math.round(h.targetValue * (0.3 + rand() * 0.45)));
        months[mk].entries[entryKey(h.id, cursor)] = {
          value: partial,
          status: 'done',
          note: '',
        };
      }
    }

    cursor = addDays(cursor, 1);
    dayIdx++;
  }

  return { habits, months };
}
