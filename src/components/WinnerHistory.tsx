import { useState } from 'react';
import { Download, FileSpreadsheet, ImageDown, Trash2 } from 'lucide-react';
import type { WinnerRecord } from '../types/raffle';
import {
  downloadWinnerCertificatePng,
  exportWinnersToCsv,
  exportWinnersToExcel,
} from '../utils/export';

interface WinnerHistoryProps {
  winners: WinnerRecord[];
  onDeleteWinner: (id: string) => void;
  onClearHistory: () => void;
}

export function WinnerHistory({
  winners,
  onDeleteWinner,
  onClearHistory,
}: WinnerHistoryProps) {
  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <div className="flex flex-col gap-6 h-full min-h-0 max-w-6xl w-full mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/10">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-wide text-white uppercase">
            Winner History
          </h2>
          <p className="text-sm text-slate-400 mt-0.5 tabular-nums">
            {winners.length} recorded raffle finish{winners.length === 1 ? '' : 'es'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={winners.length === 0}
            onClick={() => exportWinnersToCsv(winners)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-200 bg-[#131C31] border border-white/10 rounded-md hover:border-white/25 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4 text-slate-400" />
            Export CSV
          </button>

          <button
            type="button"
            disabled={winners.length === 0}
            onClick={() => exportWinnersToExcel(winners)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Export Excel
          </button>

          {winners.length > 0 && !confirmReset && (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-rose-300 bg-[#131C31] border border-rose-500/25 rounded-md hover:bg-rose-950/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              Clear History
            </button>
          )}

          {confirmReset && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onClearHistory();
                  setConfirmReset(false);
                }}
                className="px-3 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-md cursor-pointer"
              >
                Confirm Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-3 py-2 text-xs text-slate-300 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="flex-1 min-h-[260px] bg-[#131C31] border border-white/10 rounded-lg overflow-hidden flex flex-col">
        <div className="overflow-auto flex-1">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-[#0F172A] border-b border-white/10 text-xs font-semibold text-slate-400">
              <tr>
                <th className="py-3 px-4 w-24">Round</th>
                <th className="py-3 px-4">Winner Name</th>
                <th className="py-3 px-4 w-36">Field Size</th>
                <th className="py-3 px-4 w-56">Date & Time</th>
                <th className="py-3 px-4 w-32 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-sm">
              {winners.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400">
                    No winners recorded yet. Start a raffle race to crown your first winner.
                  </td>
                </tr>
              ) : (
                winners.map((w) => (
                  <tr
                    key={w.id}
                    className="hover:bg-white/[0.03] transition-colors"
                  >
                    <td className="py-3 px-4 font-mono-tabular font-bold text-amber-400">
                      Round {w.round}
                    </td>
                    <td className="py-3 px-4 font-semibold text-white">
                      <span className="inline-flex items-center gap-2.5">
                        <span
                          className="w-3 h-3 rounded-sm shrink-0"
                          style={{ backgroundColor: w.appearance.jerseyColor }}
                          aria-hidden="true"
                        />
                        {w.participantName}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-slate-300">
                      {w.totalEligible} runners
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-xs text-slate-300">
                      {new Date(w.wonAt).toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => downloadWinnerCertificatePng(w)}
                          className="p-1.5 text-slate-400 hover:text-amber-400 rounded transition-colors cursor-pointer"
                          aria-label={`Save winner card for ${w.participantName}`}
                          title="Save Winner Photo-Finish PNG"
                        >
                          <ImageDown className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteWinner(w.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-400 rounded transition-colors cursor-pointer"
                          aria-label={`Remove round ${w.round} record`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
