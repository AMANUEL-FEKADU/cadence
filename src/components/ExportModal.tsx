import { ChangeEvent, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  Copy,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  Printer,
  Upload,
  X,
} from 'lucide-react';
import { Habit, MonthLog, UserSettings } from '../types';
import {
  buildMarkdownReport,
  exportJsonBackup,
  exportLogsCsv,
  exportMarkdownReport,
  exportRemindersIcs,
  exportSummaryCsv,
  parseBackupJson,
  ParsedImportResult,
} from '../lib/exportUtils';

interface ExportModalProps {
  open: boolean;
  habits: Habit[];
  months: Record<string, MonthLog>;
  settings: UserSettings;
  onClose: () => void;
  onImport: (habits: Habit[], months: Record<string, MonthLog>, mode: 'merge' | 'replace') => void;
  onToast: (msg: string) => void;
}

export function ExportModal({
  open,
  habits,
  months,
  settings,
  onClose,
  onImport,
  onToast,
}: ExportModalProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<'export' | 'import'>('export');
  const [copiedMd, setCopiedMd] = useState(false);
  const [parsed, setParsed] = useState<ParsedImportResult | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');

  const totalEntries = useMemo(() => {
    return Object.values(months).reduce(
      (sum, bucket) => sum + Object.keys(bucket.entries || {}).length,
      0
    );
  }, [months]);

  if (!open) return null;

  const handleCopyMarkdown = async () => {
    const md = buildMarkdownReport(habits, months);
    try {
      await navigator.clipboard.writeText(md);
      setCopiedMd(true);
      onToast('Markdown report copied to clipboard');
      setTimeout(() => setCopiedMd(false), 2000);
    } catch {
      onToast('Clipboard access unavailable — use Download instead');
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = parseBackupJson(String(reader.result || ''));
      setParsed(result);
    };
    reader.readAsText(file);
  };

  const handleConfirmImport = () => {
    if (!parsed?.valid || !parsed.habits || !parsed.months) return;
    onImport(parsed.habits, parsed.months, importMode);
    setParsed(null);
    if (fileRef.current) fileRef.current.value = '';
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
        aria-label="Export and backup data"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-[#262E3A] bg-white dark:bg-[#12161B] shadow-2xl overflow-hidden animate-cadence-modal"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-[#1E242D]">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Data Export &amp; Backup
            </h2>
            <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {habits.length} habits · {totalEntries} check-in records
            </p>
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

        {/* Mode Switch */}
        <div className="px-6 pt-4">
          <div className="grid grid-cols-2 p-1 rounded-lg border border-slate-200 dark:border-[#262E3A] bg-slate-100 dark:bg-[#0B0D10]">
            <button
              type="button"
              onClick={() => setTab('export')}
              className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                tab === 'export'
                  ? 'bg-white dark:bg-[#1E242D] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Export Data
            </button>
            <button
              type="button"
              onClick={() => setTab('import')}
              className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                tab === 'import'
                  ? 'bg-white dark:bg-[#1E242D] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Import Backup
            </button>
          </div>
        </div>

        {tab === 'export' ? (
          <div className="p-6 space-y-2.5">
            {/* JSON */}
            <button
              type="button"
              onClick={() => {
                exportJsonBackup(settings, habits, months);
                onToast('Downloaded JSON backup');
              }}
              className="w-full flex items-center justify-between gap-4 p-3.5 rounded-lg border border-slate-200 dark:border-[#1E242D] bg-slate-50/60 dark:bg-[#0B0D10] hover:border-emerald-500/50 transition-colors text-left cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <FileJson className="w-5 h-5 text-emerald-500 shrink-0" />
                <div>
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    Full JSON Backup
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Lossless backup of habits, check-in history, notes, and settings.
                  </div>
                </div>
              </div>
              <Download className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            {/* Summary CSV */}
            <button
              type="button"
              onClick={() => {
                exportSummaryCsv(habits, months);
                onToast('Downloaded Summary CSV');
              }}
              className="w-full flex items-center justify-between gap-4 p-3.5 rounded-lg border border-slate-200 dark:border-[#1E242D] bg-slate-50/60 dark:bg-[#0B0D10] hover:border-emerald-500/50 transition-colors text-left cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <FileSpreadsheet className="w-5 h-5 text-sky-500 shrink-0" />
                <div>
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    Habit Summary CSV
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Streaks, completion rates, totals, and schedules for spreadsheets.
                  </div>
                </div>
              </div>
              <Download className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            {/* Daily Logs CSV */}
            <button
              type="button"
              onClick={() => {
                exportLogsCsv(habits, months, 365);
                onToast('Downloaded Daily Logs CSV');
              }}
              className="w-full flex items-center justify-between gap-4 p-3.5 rounded-lg border border-slate-200 dark:border-[#1E242D] bg-slate-50/60 dark:bg-[#0B0D10] hover:border-emerald-500/50 transition-colors text-left cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <FileSpreadsheet className="w-5 h-5 text-cyan-500 shrink-0" />
                <div>
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    Daily Check-in Logs CSV
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Flat row-by-row history (past 365 days) for Excel or data analysis.
                  </div>
                </div>
              </div>
              <Download className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            {/* Markdown */}
            <div className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-slate-200 dark:border-[#1E242D] bg-slate-50/60 dark:bg-[#0B0D10]">
              <div className="flex items-center gap-3 min-w-0">
                <FileText className="w-5 h-5 text-violet-500 shrink-0" />
                <div>
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    Markdown Report
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Clean table snapshot ready for Notion, Obsidian, or GitHub.
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyMarkdown}
                  className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-[#262E3A] text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-[#1E242D] inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedMd ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedMd ? 'Copied' : 'Copy'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    exportMarkdownReport(habits, months);
                    onToast('Downloaded Markdown report');
                  }}
                  aria-label="Download Markdown report"
                  className="p-1.5 rounded-md border border-slate-200 dark:border-[#262E3A] text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white dark:hover:bg-[#1E242D] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* ICS + Print */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  const count = exportRemindersIcs(habits);
                  if (count === 0) {
                    onToast('No active habits have reminder times enabled');
                  } else {
                    onToast(`Exported ${count} recurring reminders (.ics)`);
                  }
                }}
                className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border border-slate-200 dark:border-[#262E3A] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E242D] transition-colors cursor-pointer"
              >
                <Calendar className="w-4 h-4 text-amber-500" />
                Calendar Reminders (.ics)
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  setTimeout(() => window.print(), 150);
                }}
                className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border border-slate-200 dark:border-[#262E3A] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E242D] transition-colors cursor-pointer"
              >
                <Printer className="w-4 h-4 text-slate-400" />
                Print / Save PDF
              </button>
            </div>
          </div>
        ) : (
          <div className="p-6 space-y-4">
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="w-full py-8 px-4 rounded-xl border-2 border-dashed border-slate-300 dark:border-[#262E3A] hover:border-emerald-500/60 bg-slate-50/50 dark:bg-[#0B0D10] flex flex-col items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Upload className="w-6 h-6 text-slate-400" />
              <div className="text-sm font-medium text-slate-700 dark:text-slate-200">
                Choose a Cadence JSON backup file
              </div>
              <div className="text-xs text-slate-500">
                Validates schema before importing
              </div>
            </button>

            {parsed && !parsed.valid && (
              <div className="px-3.5 py-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs text-rose-600 dark:text-rose-400">
                {parsed.error}
              </div>
            )}

            {parsed && parsed.valid && (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 space-y-3">
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Ready to import{' '}
                  <span className="font-mono">{parsed.habits?.length ?? 0}</span> habits and{' '}
                  <span className="font-mono">{parsed.entryCount ?? 0}</span> logs.
                </div>
                <div className="flex items-center gap-4 text-xs text-slate-700 dark:text-slate-300">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="importMode"
                      checked={importMode === 'merge'}
                      onChange={() => setImportMode('merge')}
                    />
                    Merge with existing
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="importMode"
                      checked={importMode === 'replace'}
                      onChange={() => setImportMode('replace')}
                    />
                    Replace current data
                  </label>
                </div>
                <button
                  type="button"
                  onClick={handleConfirmImport}
                  className="w-full py-2 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer"
                >
                  Confirm Import
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
