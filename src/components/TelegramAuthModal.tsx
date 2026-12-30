import { useEffect, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, RefreshCw, Send, X } from 'lucide-react';
import { TelegramConfig, TelegramUser } from '../types';
import { apiRequest } from '../lib/api';

interface TelegramAuthModalProps {
  open: boolean;
  config: TelegramConfig;
  onClose: () => void;
  onSuccess: (user: TelegramUser) => void;
}

interface StartResponse {
  code: string;
  botUsername: string;
  deepLink: string;
  command: string;
  expiresAt: number;
}

export function TelegramAuthModal({
  open,
  config,
  onClose,
  onSuccess,
}: TelegramAuthModalProps) {
  const [challenge, setChallenge] = useState<StartResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [expired, setExpired] = useState(false);
  const startedRef = useRef(false);

  const startLogin = async () => {
    setLoading(true);
    setError('');
    setExpired(false);
    try {
      const data = await apiRequest<StartResponse>('/api/auth/telegram/start', {
        method: 'POST',
      });
      setChallenge(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start Telegram sign-in.');
      setChallenge(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) {
      startedRef.current = false;
      setChallenge(null);
      setError('');
      setExpired(false);
      return;
    }
    if (
      config.telegramConfigured &&
      config.mode !== 'webhook-remote' &&
      !startedRef.current
    ) {
      startedRef.current = true;
      void startLogin();
    }
  }, [config.mode, config.telegramConfigured, open]);

  // Poll every 2 seconds for bot verification
  useEffect(() => {
    if (!open || !challenge || expired) return;
    let active = true;

    const timer = window.setInterval(async () => {
      try {
        const res = await apiRequest<{ status: 'pending' | 'verified' | 'expired'; user?: TelegramUser }>(
          `/api/auth/telegram/poll/${encodeURIComponent(challenge.code)}`
        );
        if (!active) return;
        if (res.status === 'verified' && res.user) {
          window.clearInterval(timer);
          onSuccess(res.user);
          onClose();
        } else if (res.status === 'expired') {
          setExpired(true);
          window.clearInterval(timer);
        }
      } catch {
        if (!active) return;
        setExpired(true);
        window.clearInterval(timer);
      }
    }, 2000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [challenge, expired, onClose, onSuccess, open]);

  if (!open) return null;

  const safeDeepLink =
    challenge && /^https:\/\/t\.me\/[a-zA-Z0-9_]+\?start=login_[a-f0-9]+$/.test(challenge.deepLink)
      ? challenge.deepLink
      : '';

  const copyCommand = async () => {
    if (!challenge) return;
    try {
      await navigator.clipboard.writeText(challenge.command);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Sign in with Telegram"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-xl border border-slate-200 dark:border-[#262E3A] bg-white dark:bg-[#12161B] shadow-2xl overflow-hidden animate-cadence-modal"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-[#1E242D]">
          <div className="flex items-center gap-2.5">
            <Send className="w-4 h-4 text-sky-500" />
            <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Sign in with Telegram
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-[#1E242D] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {!config.telegramConfigured ? (
            <div className="space-y-4">
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Connect your Telegram bot in server secrets to enable passwordless sign-in and automated daily reminders.
              </p>

              <ol className="space-y-3 text-xs text-slate-600 dark:text-slate-400 list-decimal list-inside">
                <li>
                  Open <span className="font-mono text-slate-800 dark:text-slate-200">@BotFather</span> in Telegram, run{' '}
                  <span className="font-mono text-slate-800 dark:text-slate-200">/newbot</span>, and copy the bot token and username.
                </li>
                <li>
                  Open <span className="font-medium text-slate-800 dark:text-slate-200">Settings → Secrets</span> (or your local <span className="font-mono">.env</span>) and add:
                  <div className="mt-2 p-3 rounded-lg border border-slate-200 dark:border-[#262E3A] bg-slate-50 dark:bg-[#0B0D10] font-mono text-[11px] text-slate-700 dark:text-slate-300 space-y-1">
                    <div>TELEGRAM_BOT_TOKEN</div>
                    <div>TELEGRAM_BOT_USERNAME</div>
                    <div>CRON_SECRET <span className="text-slate-400">(optional, for external cron)</span></div>
                  </div>
                </li>
                <li>
                  Restart the server, then return here to sign in directly with your bot.
                </li>
              </ol>

              <button
                type="button"
                onClick={onClose}
                className="w-full py-2.5 text-xs font-medium rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 transition-opacity cursor-pointer"
              >
                Got it
              </button>
            </div>
          ) : config.mode === 'webhook-remote' ? (
            <div className="space-y-4">
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Your Telegram bot is currently linked to your published app. Open your published app URL to sign in with Telegram so both environments don&apos;t compete for bot updates.
              </p>
              {config.remoteWebhookHost && /^[a-zA-Z0-9.-]+$/.test(config.remoteWebhookHost) && (
                <a
                  href={`https://${config.remoteWebhookHost}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full h-11 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors"
                >
                  Open Published App
                  <ExternalLink className="w-3.5 h-3.5 opacity-80" />
                </a>
              )}
              <button
                type="button"
                onClick={onClose}
                className="w-full py-2.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#262E3A] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E242D] transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          ) : (
            <>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                One tap in Telegram signs you in, syncs your habits across devices, and activates scheduled reminders with inline <strong>Done</strong> and <strong>Snooze</strong> buttons. No email or password needed.
              </p>

              {error && (
                <div className="px-3.5 py-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs text-rose-600 dark:text-rose-400">
                  {error}
                </div>
              )}

              {loading ? (
                <div className="py-8 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
                  <RefreshCw className="w-5 h-5 animate-spin text-sky-500" />
                  <span>Generating one-time login link...</span>
                </div>
              ) : expired ? (
                <div className="py-4 text-center space-y-3">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    That sign-in code expired.
                  </p>
                  <button
                    type="button"
                    onClick={() => void startLogin()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 text-white cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Generate New Link
                  </button>
                </div>
              ) : challenge ? (
                <div className="space-y-4">
                  <a
                    href={safeDeepLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full h-11 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors"
                  >
                    <Send className="w-4 h-4" />
                    Open @{challenge.botUsername}
                    <ExternalLink className="w-3.5 h-3.5 opacity-80" />
                  </a>

                  <div className="rounded-lg border border-slate-200 dark:border-[#1E242D] bg-slate-50 dark:bg-[#0B0D10] p-3.5 space-y-2">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Or send this one-time command to @{challenge.botUsername}:
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <code className="font-mono text-xs text-slate-800 dark:text-slate-200 truncate">
                        {challenge.command}
                      </code>
                      <button
                        type="button"
                        onClick={() => void copyCommand()}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-[#262E3A] text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-[#1E242D] shrink-0 cursor-pointer"
                      >
                        {copiedCmd ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-500" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            Copy
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400 pt-1">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-sky-500" />
                    <span>Waiting for confirmation in Telegram...</span>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
