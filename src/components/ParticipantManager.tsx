import { useRef, useState } from 'react';
import {
  Check,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import type { Participant, RaffleSettings } from '../types/raffle';
import { parseParticipantNamesFromFile } from '../utils/export';

interface ParticipantManagerProps {
  participants: Participant[];
  eligibleIds: Set<string>;
  previousWinnerIds: Set<string>;
  settings: RaffleSettings;
  isRaceLocked: boolean;
  onAddParticipants: (names: string[]) => { added: number; skippedDuplicates: number };
  onEditParticipant: (id: string, newName: string) => boolean;
  onDeleteParticipant: (id: string) => void;
  onClearAllParticipants: () => void;
  onLoadSampleRoster: () => void;
  onTogglePreventDuplicates: () => void;
  onAllowAllEligible: () => void;
  onToggleParticipantEligibility: (id: string) => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => Promise<void>;
}

export function ParticipantManager({
  participants,
  eligibleIds,
  previousWinnerIds,
  settings,
  isRaceLocked,
  onAddParticipants,
  onEditParticipant,
  onDeleteParticipant,
  onClearAllParticipants,
  onLoadSampleRoster,
  onTogglePreventDuplicates,
  onAllowAllEligible,
  onToggleParticipantEligibility,
  onExportBackup,
  onImportBackup,
}: ParticipantManagerProps) {
  const [singleName, setSingleName] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [showBulkPaste, setShowBulkPaste] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  const notify = (type: 'success' | 'error', message: string) => {
    setFeedback({ type, message });
    setTimeout(() => {
      setFeedback((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  };

  const handleSingleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = singleName.trim();
    if (!trimmed) return;
    const result = onAddParticipants([trimmed]);
    if (result.added > 0) {
      setSingleName('');
      notify('success', `Added "${trimmed}" to the race roster.`);
    } else if (result.skippedDuplicates > 0) {
      notify('error', `"${trimmed}" is already registered (duplicates disabled).`);
    }
  };

  const handleBulkPasteSubmit = () => {
    const lines = bulkText
      .split(/\r?\n|,/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    if (lines.length === 0) {
      notify('error', 'Enter at least one name to add.');
      return;
    }
    const result = onAddParticipants(lines);
    setBulkText('');
    setShowBulkPaste(false);
    notify(
      'success',
      `Added ${result.added} participant${result.added === 1 ? '' : 's'}${
        result.skippedDuplicates > 0
          ? ` (${result.skippedDuplicates} duplicate${
              result.skippedDuplicates === 1 ? '' : 's'
            } skipped)`
          : ''
      }.`
    );
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const names = await parseParticipantNamesFromFile(file);
      if (names.length === 0) {
        notify('error', 'No participant names were found in that file.');
        return;
      }
      const result = onAddParticipants(names);
      notify(
        'success',
        `Imported ${result.added} participant${result.added === 1 ? '' : 's'} from ${
          file.name
        }${
          result.skippedDuplicates > 0
            ? ` (${result.skippedDuplicates} duplicates skipped)`
            : ''
        }.`
      );
    } catch {
      notify('error', 'Could not read that file. Please upload a valid .xlsx, .xls, or .csv file.');
    }
  };

  const handleBackupUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      await onImportBackup(file);
      notify('success', 'Backup restored successfully.');
    } catch {
      notify('error', 'Invalid backup JSON file.');
    }
  };

  const startEditing = (p: Participant) => {
    setEditingId(p.id);
    setEditingName(p.name);
  };

  const saveEditing = () => {
    if (!editingId) return;
    const trimmed = editingName.trim();
    if (!trimmed) {
      notify('error', 'Participant name cannot be empty.');
      return;
    }
    const ok = onEditParticipant(editingId, trimmed);
    if (!ok) {
      notify('error', `"${trimmed}" already exists in the roster.`);
      return;
    }
    setEditingId(null);
    setEditingName('');
  };

  const filtered = participants.filter((p) =>
    p.name.toLowerCase().includes(searchQuery.trim().toLowerCase())
  );

  const ineligibleCount = Math.max(0, participants.length - eligibleIds.size);

  return (
    <div className="flex flex-col gap-6 h-full min-h-0 max-w-6xl w-full mx-auto">
      {/* Top Action Bar & Summary */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/10">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-wide text-white uppercase">
            Participant Roster
          </h2>
          <p className="text-sm text-slate-400 mt-0.5 tabular-nums">
            {participants.length} registered · {eligibleIds.size} eligible for next race
            {previousWinnerIds.size > 0
              ? ` · ${previousWinnerIds.size} previous winner${
                  previousWinnerIds.size === 1 ? '' : 's'
                }`
              : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2.5 text-sm text-slate-300 cursor-pointer select-none px-3 py-2 rounded-md border border-white/10 bg-[#131C31] hover:border-white/20 transition-colors">
            <input
              type="checkbox"
              checked={settings.preventDuplicates}
              onChange={onTogglePreventDuplicates}
              disabled={isRaceLocked}
              className="accent-amber-500 w-4 h-4 rounded"
            />
            <span className="whitespace-nowrap">Prevent duplicate names</span>
          </label>

          <button
            type="button"
            onClick={onExportBackup}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-200 bg-[#131C31] border border-white/10 rounded-md hover:border-white/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4 text-slate-400" />
            Backup JSON
          </button>

          <button
            type="button"
            disabled={isRaceLocked}
            onClick={() => backupInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-200 bg-[#131C31] border border-white/10 rounded-md hover:border-white/25 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-4 h-4 text-slate-400" />
            Restore Backup
          </button>
          <input
            ref={backupInputRef}
            type="file"
            accept=".json"
            onChange={handleBackupUpload}
            className="hidden"
          />
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          role="status"
          className={`flex items-center justify-between gap-4 px-4 py-2.5 rounded-md border text-sm ${
            feedback.type === 'success'
              ? 'bg-emerald-950/60 border-emerald-500/35 text-emerald-200'
              : 'bg-rose-950/60 border-rose-500/35 text-rose-200'
          }`}
        >
          <span>{feedback.message}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-current opacity-70 hover:opacity-100 cursor-pointer"
            aria-label="Dismiss message"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Entry & Bulk Upload Strip */}
      <div className="bg-[#131C31] border border-white/10 rounded-lg p-4 flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <form onSubmit={handleSingleSubmit} className="flex-1 min-w-[260px] flex gap-2">
            <input
              type="text"
              value={singleName}
              onChange={(e) => setSingleName(e.target.value)}
              disabled={isRaceLocked}
              placeholder="Enter participant full name..."
              className="flex-1 bg-[#0B1120] border border-white/15 rounded-md px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
            />
            <button
              type="submit"
              disabled={isRaceLocked || singleName.trim().length === 0}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-semibold text-sm rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Participant
            </button>
          </form>

          <button
            type="button"
            disabled={isRaceLocked}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-semibold text-sm rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Import Excel / CSV
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleFileUpload}
            className="hidden"
          />

          <button
            type="button"
            disabled={isRaceLocked}
            onClick={() => setShowBulkPaste((v) => !v)}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 bg-[#0B1120] hover:bg-slate-800 disabled:opacity-40 text-slate-200 border border-white/15 font-medium text-sm rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Bulk Paste
          </button>
        </div>

        {showBulkPaste && (
          <div className="flex flex-col gap-3 pt-3 border-t border-white/10">
            <label className="text-xs font-medium text-slate-400">
              Paste names separated by new lines or commas
            </label>
            <textarea
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              rows={4}
              placeholder={'Alice Johnson\nBob Martinez\nCharlie Kim'}
              className="w-full bg-[#0B1120] border border-white/15 rounded-md p-3 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowBulkPaste(false)}
                className="px-3.5 py-2 text-sm text-slate-300 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleBulkPasteSubmit}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm rounded-md cursor-pointer"
              >
                Add List
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Table Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search participants..."
            className="w-full bg-[#131C31] border border-white/10 rounded-md pl-9 pr-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isRaceLocked || ineligibleCount === 0}
            onClick={() => {
              onAllowAllEligible();
              notify(
                'success',
                `Made all ${ineligibleCount} ineligible participant${
                  ineligibleCount === 1 ? '' : 's'
                } eligible for the next race.`
              );
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-300 bg-emerald-950/50 border border-emerald-500/35 rounded-md hover:bg-emerald-900/50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
          >
            <UserCheck className="w-3.5 h-3.5" />
            Allow All Eligible{ineligibleCount > 0 ? ` (${ineligibleCount})` : ''}
          </button>

          <button
            type="button"
            disabled={isRaceLocked}
            onClick={() => {
              onLoadSampleRoster();
              notify('success', 'Loaded sample 12-runner roster.');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-300 bg-[#131C31] border border-white/10 rounded-md hover:border-white/25 disabled:opacity-40 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Load Sample Roster
          </button>

          {participants.length > 0 && !confirmClear && (
            <button
              type="button"
              disabled={isRaceLocked}
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-300 bg-[#131C31] border border-rose-500/25 rounded-md hover:bg-rose-950/50 disabled:opacity-40 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear All
            </button>
          )}

          {confirmClear && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onClearAllParticipants();
                  setConfirmClear(false);
                  notify('success', 'All participants cleared.');
                }}
                className="px-3 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-md cursor-pointer"
              >
                Confirm Clear ({participants.length})
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="px-3 py-2 text-xs text-slate-300 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Participant Table */}
      <div className="flex-1 min-h-[240px] bg-[#131C31] border border-white/10 rounded-lg overflow-hidden flex flex-col">
        <div className="overflow-auto flex-1">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-[#0F172A] border-b border-white/10 text-xs font-semibold text-slate-400">
              <tr>
                <th className="py-3 px-4 w-20">Bib</th>
                <th className="py-3 px-4">Participant Name</th>
                <th className="py-3 px-4 w-72">Race Status</th>
                <th className="py-3 px-4 w-28 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-12 text-center text-slate-400">
                    {participants.length === 0
                      ? 'No participants registered yet. Add a name above or import an Excel/CSV file.'
                      : 'No participants match your search.'}
                  </td>
                </tr>
              ) : (
                filtered.map((p) => {
                  const isEditing = editingId === p.id;
                  const isEligible = eligibleIds.has(p.id);
                  const hasWon = previousWinnerIds.has(p.id);

                  return (
                    <tr
                      key={p.id}
                      className="hover:bg-white/[0.03] transition-colors"
                    >
                      <td className="py-2.5 px-4 font-mono-tabular text-slate-300">
                        <span className="inline-flex items-center gap-2">
                          <span
                            className="w-3 h-3 rounded-sm shrink-0"
                            style={{ backgroundColor: p.appearance.jerseyColor }}
                            aria-hidden="true"
                          />
                          #{p.appearance.bibNumber}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 font-medium text-white">
                        {isEditing ? (
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={editingName}
                              onChange={(e) => setEditingName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') saveEditing();
                                if (e.key === 'Escape') setEditingId(null);
                              }}
                              autoFocus
                              className="bg-[#0B1120] border border-amber-500 rounded px-2.5 py-1 text-sm text-white focus:outline-none w-full max-w-xs"
                            />
                            <button
                              type="button"
                              onClick={saveEditing}
                              className="p-1.5 text-emerald-400 hover:text-emerald-300 cursor-pointer"
                              aria-label="Save name"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
                              aria-label="Cancel edit"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          p.name
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          {isEligible ? (
                            <span className="text-emerald-400 font-medium">
                              Eligible{hasWon ? ' · Previous winner' : ''}
                            </span>
                          ) : (
                            <span className="text-slate-400">
                              Not Eligible{hasWon ? ' · Previous winner' : ''}
                            </span>
                          )}
                          <button
                            type="button"
                            disabled={isRaceLocked}
                            onClick={() => onToggleParticipantEligibility(p.id)}
                            className={`px-2 py-0.5 text-[11px] font-medium rounded border transition-colors whitespace-nowrap cursor-pointer disabled:opacity-35 ${
                              isEligible
                                ? 'border-white/15 text-slate-400 hover:text-white hover:border-white/30'
                                : 'border-emerald-500/40 text-emerald-300 bg-emerald-950/40 hover:bg-emerald-900/50'
                            }`}
                          >
                            {isEligible ? 'Exclude' : 'Make Eligible'}
                          </button>
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            disabled={isRaceLocked || isEditing}
                            onClick={() => startEditing(p)}
                            className="p-1.5 text-slate-400 hover:text-white disabled:opacity-30 rounded transition-colors cursor-pointer"
                            aria-label={`Edit ${p.name}`}
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={isRaceLocked}
                            onClick={() => onDeleteParticipant(p.id)}
                            className="p-1.5 text-slate-400 hover:text-rose-400 disabled:opacity-30 rounded transition-colors cursor-pointer"
                            aria-label={`Delete ${p.name}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
