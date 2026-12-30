/** Gentle synthesized Web Audio chime for reminders and focus timer completion */
export function playGentleChime(type: 'check' | 'reminder' | 'timer' = 'check'): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, start: number, duration: number, gainPeak: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + start);
      gain.gain.setValueAtTime(0.0001, now + start);
      gain.gain.exponentialRampToValueAtTime(gainPeak, now + start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + start);
      osc.stop(now + start + duration + 0.02);
    };

    if (type === 'check') {
      playTone(587.33, 0, 0.12, 0.045); // D5
      playTone(880, 0.05, 0.18, 0.035); // A5
    } else if (type === 'reminder') {
      playTone(523.25, 0, 0.25, 0.06); // C5
      playTone(659.25, 0.12, 0.3, 0.06); // E5
      playTone(783.99, 0.26, 0.45, 0.05); // G5
    } else {
      playTone(440, 0, 0.35, 0.07);
      playTone(554.37, 0.16, 0.35, 0.07);
      playTone(659.25, 0.32, 0.6, 0.07);
    }

    setTimeout(() => {
      void ctx.close();
    }, 1500);
  } catch {
    // AudioContext blocked or unavailable; ignore gracefully
  }
}
