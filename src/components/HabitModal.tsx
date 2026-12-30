import { FormEvent, useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  HABIT_CATEGORIES,
  HABIT_COLOR_SWATCHES,
  Habit,
  HabitCategory,
  HabitDraft,
  HabitFrequency,
  HabitType,
  TIME_OF_DAY_OPTIONS,
  TimeOfDay,
  WEEKDAY_INITIAL,
} from '../types';

interface HabitModalProps {
  open: boolean;
  editingHabit: Habit | null;
  defaultReminderTime: string;
  onClose: () => void;
  onSave: (draft: HabitDraft, editingId?: string) => void;
}

export function HabitModal({
  open,
  editingHabit,
  defaultReminderTime,
  onClose,
  onSave,
}: HabitModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<HabitCategory>('Focus');
  const [color, setColor] = useState(HABIT_COLOR_SWATCHES[0].hex);
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('morning');
  const [type, setType] = useState<HabitType>('boolean');
  const [targetValue, setTargetValue] = useState(30);
  const [unit, setUnit] = useState('min');
  const [frequency, setFrequency] = useState<HabitFrequency>('daily');
  const [customDays, setCustomDays] = useState<number[]>([1, 3, 5]);
  const [reminderEnabled, setReminderEnabled] = useState(false);
  const [reminderTime, setReminderTime] = useState(defaultReminderTime || '09:00');
  const [reminderMessage, setReminderMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingHabit) {
      setName(editingHabit.name);
      setDescription(editingHabit.description);
      setCategory(editingHabit.category);
      setColor(editingHabit.color);
      setTimeOfDay(editingHabit.timeOfDay);
      setType(editingHabit.type);
      setTargetValue(editingHabit.targetValue);
      setUnit(editingHabit.unit || 'min');
      setFrequency(editingHabit.frequency);
      setCustomDays(editingHabit.customDays.length ? editingHabit.customDays : [1, 3, 5]);
      setReminderEnabled(editingHabit.reminderEnabled);
      setReminderTime(editingHabit.reminderTime || defaultReminderTime || '09:00');
      setReminderMessage(editingHabit.reminderMessage);
    } else {
      setName('');
      setDescription('');
      setCategory('Focus');
      setColor(HABIT_COLOR_SWATCHES[0].hex);
      setTimeOfDay('morning');
      setType('boolean');
      setTargetValue(20);
      setUnit('min');
      setFrequency('daily');
      setCustomDays([1, 3, 5]);
      setReminderEnabled(true);
      setReminderTime(defaultReminderTime || '09:00');
      setReminderMessage('');
    }
    setError('');
  }, [defaultReminderTime, editingHabit, open]);

  if (!open) return null;

  const toggleDay = (d: number) => {
    setCustomDays((prev) =>
      prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort((a, b) => a - b)
    );
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Please enter a habit name.');
      return;
    }
    if (type === 'quantity' && (!Number.isFinite(targetValue) || targetValue < 1 || targetValue > 10000)) {
      setError('Target value must be between 1 and 10,000.');
      return;
    }
    if (frequency === 'custom' && customDays.length === 0) {
      setError('Select at least one day for a custom schedule.');
      return;
    }
    if (reminderEnabled && !/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(reminderTime)) {
      setError('Please enter a valid reminder time (HH:MM).');
      return;
    }

    onSave(
      {
        name: name.trim().slice(0, 80),
        description: description.trim().slice(0, 240),
        category,
        color,
        timeOfDay,
        type,
        targetValue: type === 'quantity' ? Math.round(targetValue) : 1,
        unit: type === 'quantity' ? unit.trim().slice(0, 24) : '',
        frequency,
        customDays: frequency === 'custom' ? customDays : [],
        reminderEnabled,
        reminderTime: reminderEnabled ? reminderTime : '',
        reminderMessage: reminderMessage.trim().slice(0, 140),
      },
      editingHabit?.id
    );
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="habit-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto cadence-scroll rounded-xl border border-slate-200 dark:border-[#262E3A] bg-white dark:bg-[#12161B] shadow-2xl animate-cadence-modal"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-[#1E242D]">
          <h2
            id="habit-modal-title"
            className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100"
          >
            {editingHabit ? 'Edit Habit' : 'New Habit'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1E242D] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {error && (
            <div className="px-3.5 py-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs font-medium text-rose-600 dark:text-rose-400">
              {error}
            </div>
          )}

          {/* Name */}
          <div className="space-y-1.5">
            <label htmlFor="habit-name" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Habit name
            </label>
            <input
              id="habit-name"
              type="text"
              maxLength={80}
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Read 25 pages, Morning run, Deep work"
              className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-[#262E3A] bg-slate-50 dark:bg-[#0B0D10] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
          </div>

          {/* Description */}
          <div className="space-y-1.5">
            <label htmlFor="habit-desc" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Cue or note <span className="text-slate-400 font-normal">(optional)</span>
            </label>
            <input
              id="habit-desc"
              type="text"
              maxLength={240}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="After morning coffee, sit at my desk with phone in another room."
              className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-[#262E3A] bg-slate-50 dark:bg-[#0B0D10] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
          </div>

          {/* Category & Time of day */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="habit-category" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Category
              </label>
              <select
                id="habit-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as HabitCategory)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-[#262E3A] bg-slate-50 dark:bg-[#0B0D10] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              >
                {HABIT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="habit-tod" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Time of day
              </label>
              <select
                id="habit-tod"
                value={timeOfDay}
                onChange={(e) => setTimeOfDay(e.target.value as TimeOfDay)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-[#262E3A] bg-slate-50 dark:bg-[#0B0D10] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              >
                {TIME_OF_DAY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Color picker */}
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Accent color
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {HABIT_COLOR_SWATCHES.map((sw) => {
                const selected = color.toLowerCase() === sw.hex.toLowerCase();
                return (
                  <button
                    key={sw.hex}
                    type="button"
                    title={sw.name}
                    aria-label={`Color ${sw.name}`}
                    onClick={() => setColor(sw.hex)}
                    className={`w-7 h-7 rounded-lg transition-transform cursor-pointer ${
                      selected
                        ? 'scale-110 ring-2 ring-offset-2 ring-slate-900 dark:ring-slate-100 ring-offset-white dark:ring-offset-[#12161B]'
                        : 'hover:scale-105 opacity-80 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: sw.hex }}
                  />
                );
              })}
            </div>
          </div>

          {/* Tracking Type */}
          <div className="space-y-2.5">
            <span className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Tracking goal
            </span>
            <div className="grid grid-cols-2 p-1 rounded-lg border border-slate-200 dark:border-[#262E3A] bg-slate-100 dark:bg-[#0B0D10]">
              <button
                type="button"
                onClick={() => setType('boolean')}
                className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  type === 'boolean'
                    ? 'bg-white dark:bg-[#1E242D] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Simple Check-in
              </button>
              <button
                type="button"
                onClick={() => setType('quantity')}
                className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  type === 'quantity'
                    ? 'bg-white dark:bg-[#1E242D] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Measurable Target
              </button>
            </div>

            {type === 'quantity' && (
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label htmlFor="habit-target" className="block text-[11px] text-slate-500 mb-1">
                    Daily target
                  </label>
                  <input
                    id="habit-target"
                    type="number"
                    min={1}
                    max={10000}
                    value={targetValue}
                    onChange={(e) => setTargetValue(Number(e.target.value))}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-[#262E3A] bg-slate-50 dark:bg-[#0B0D10] font-mono text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                </div>
                <div>
                  <label htmlFor="habit-unit" className="block text-[11px] text-slate-500 mb-1">
                    Unit
                  </label>
                  <input
                    id="habit-unit"
                    type="text"
                    maxLength={24}
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    placeholder="min, pages, glasses"
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-[#262E3A] bg-slate-50 dark:bg-[#0B0D10] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Schedule Frequency */}
          <div className="space-y-2">
            <span className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Schedule
            </span>
            <div className="grid grid-cols-4 p-1 rounded-lg border border-slate-200 dark:border-[#262E3A] bg-slate-100 dark:bg-[#0B0D10] gap-0.5">
              {(
                [
                  { id: 'daily', label: 'Daily' },
                  { id: 'weekdays', label: 'Weekdays' },
                  { id: 'weekends', label: 'Weekends' },
                  { id: 'custom', label: 'Custom' },
                ] as { id: HabitFrequency; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFrequency(opt.id)}
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    frequency === opt.id
                      ? 'bg-white dark:bg-[#1E242D] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {frequency === 'custom' && (
              <div className="flex items-center justify-between gap-1.5 pt-1">
                {[1, 2, 3, 4, 5, 6, 0].map((d) => {
                  const active = customDays.includes(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => toggleDay(d)}
                      className={`flex-1 h-9 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                        active
                          ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'border-slate-200 dark:border-[#262E3A] text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {WEEKDAY_INITIAL[d]}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Daily Reminder */}
          <div className="pt-3 border-t border-slate-200 dark:border-[#1E242D] space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-medium text-slate-700 dark:text-slate-200">
                  Daily reminder
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Receive a prompt at your scheduled time.
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={reminderEnabled}
                onClick={() => setReminderEnabled((v) => !v)}
                className={`relative w-10 h-6 rounded-full transition-colors cursor-pointer ${
                  reminderEnabled ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-[#262E3A]'
                }`}
              >
                <span
                  className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white transition-transform ${
                    reminderEnabled ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {reminderEnabled && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="habit-rtime" className="block text-[11px] text-slate-500 mb-1">
                    Time
                  </label>
                  <input
                    id="habit-rtime"
                    type="time"
                    value={reminderTime}
                    onChange={(e) => setReminderTime(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-[#262E3A] bg-slate-50 dark:bg-[#0B0D10] font-mono text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="habit-rmsg" className="block text-[11px] text-slate-500 mb-1">
                    Message <span className="text-slate-400">(optional)</span>
                  </label>
                  <input
                    id="habit-rmsg"
                    type="text"
                    maxLength={140}
                    value={reminderMessage}
                    onChange={(e) => setReminderMessage(e.target.value)}
                    placeholder="Time for your daily session."
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-[#262E3A] bg-slate-50 dark:bg-[#0B0D10] text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#262E3A] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1E242D] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer"
            >
              {editingHabit ? 'Save Changes' : 'Create Habit'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
