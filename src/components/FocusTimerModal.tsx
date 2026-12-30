import { useEffect, useState } from 'react';
import { Check, Pause, Play, RotateCcw, X } from 'lucide-react';
import { Habit } from '../types';
import { playGentleChime } from '../lib/sound';

interface FocusTimerModalProps {
  habit: Habit | null;
  soundEnabled: boolean;
  onClose: () => void;
  onCompleteHabit: (habitId: string) => void;
}

const PRESETS = [10, 15, 25, 45, 60];

export function FocusTimerModal({
  habit,
  soundEnabled,
  onClose,
  onCompleteHabit,
}: FocusTimerModalProps) {
  const [durationMin, setDurationMin] = useState(25);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    if (!habit) return;
    let initial = 25;
    if (habit.type === 'quantity' && /min/i.test(habit.unit)) {
      initial = Math.min(120, Math.max(1, habit.targetValue));
    } else if (habit.type === 'quantity' && /hr|hour/i.test(habit.unit)) {
      initial = Math.min(120, Math.max(15, habit.targetValue * 60));
    }
    setDurationMin(initial);
    setSecondsLeft(initial * 60);
    setRunning(false);
    setFinished(false);
  }, [habit]);

  useEffect(() => {
    if (!running || !habit) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          setFinished(true);
          if (soundEnabled) playGentleChime('timer');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [habit, running, soundEnabled]);

  if (!habit) return null;

  const totalSec = durationMin * 60;
  const pct = totalSec > 0 ? 1 - secondsLeft / totalSec : 0;
  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;

  const radius = 84;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - pct);

  const selectPreset = (m: number) => {
    setRunning(false);
    setFinished(false);
    setDurationMin(m);
    setSecondsLeft(m * 60);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Focus timer"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-[#262E3A] bg-white dark:bg-[#12161B] shadow-2xl p-6 animate-cadence-modal"
      >
        <div className="flex items-start justify-between gap-2 mb-5">
          <div className="min-w-0">
            <div className="text-xs text-slate-500 dark:text-slate-400">Focus Timer</div>
            <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100 truncate">
              {habit.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close timer"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-[#1E242D] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Circular SVG Ring */}
        <div className="relative flex items-center justify-center my-4">
          <svg width="200" height="200" className="-rotate-90">
            <circle
              cx="100"
              cy="100"
              r={radius}
              fill="none"
              stroke="currentColor"
              strokeWidth="6"
              className="text-slate-200 dark:text-[#1E242D]"
            />
            <circle
              cx="100"
              cy="100"
              r={radius}
              fill="none"
              stroke={habit.color}
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              className="transition-[stroke-dashoffset] duration-500 ease-linear"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-mono text-4xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-slate-100">
              {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
            </span>
            <span className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {finished ? 'Session complete' : running ? 'In progress' : 'Ready'}
            </span>
          </div>
        </div>

        {/* Duration Presets */}
        <div className="flex items-center justify-center gap-1.5 my-5">
          {PRESETS.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => selectPreset(m)}
              className={`px-2.5 py-1 text-xs font-mono rounded-md border transition-colors cursor-pointer ${
                durationMin === m
                  ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-[#262E3A] text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {m}m
            </button>
          ))}
        </div>

        {/* Controls */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setRunning(false);
              setFinished(false);
              setSecondsLeft(durationMin * 60);
            }}
            aria-label="Reset timer"
            className="w-10 h-10 rounded-lg border border-slate-200 dark:border-[#262E3A] flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1E242D] cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setRunning((r) => !r)}
            className="flex-1 h-10 rounded-lg flex items-center justify-center gap-2 text-sm font-medium bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer"
          >
            {running ? (
              <>
                <Pause className="w-4 h-4" />
                Pause
              </>
            ) : (
              <>
                <Play className="w-4 h-4" />
                {secondsLeft < totalSec && !finished ? 'Resume' : 'Start'}
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              onCompleteHabit(habit.id);
              onClose();
            }}
            title="Mark habit complete"
            className="h-10 px-3 rounded-lg border border-slate-200 dark:border-[#262E3A] flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E242D] cursor-pointer"
          >
            <Check className="w-4 h-4 text-emerald-500" />
            Log
          </button>
        </div>
      </div>
    </div>
  );
}
