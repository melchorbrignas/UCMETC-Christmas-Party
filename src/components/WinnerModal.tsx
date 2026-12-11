import { useEffect } from 'react';
import confetti from 'canvas-confetti';
import {
  Camera,
  FileSpreadsheet,
  Play,
  Trophy,
  X,
} from 'lucide-react';
import type { WinnerRecord } from '../types/raffle';
import {
  downloadWinnerCertificatePng,
  exportWinnersToCsv,
  exportWinnersToExcel,
} from '../utils/export';
import { RunnerPortraitCanvas } from './RunnerPortraitCanvas';

interface WinnerModalProps {
  winner: WinnerRecord;
  allWinners: WinnerRecord[];
  onPrepareNextRound: () => void;
  onClose: () => void;
}

export function WinnerModal({
  winner,
  allWinners,
  onPrepareNextRound,
  onClose,
}: WinnerModalProps) {
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const colors = ['#F59E0B', '#10B981', '#38BDF8', '#F43F5E', '#FFFFFF'];

    // Immediate center burst
    void confetti({
      particleCount: 95,
      spread: 80,
      origin: { y: 0.55 },
      colors,
    });

    // Side stadium fireworks bursts
    const t1 = window.setTimeout(() => {
      void confetti({
        particleCount: 55,
        angle: 60,
        spread: 60,
        origin: { x: 0.08, y: 0.65 },
        colors,
      });
      void confetti({
        particleCount: 55,
        angle: 120,
        spread: 60,
        origin: { x: 0.92, y: 0.65 },
        colors,
      });
    }, 320);

    const t2 = window.setTimeout(() => {
      void confetti({
        particleCount: 65,
        spread: 110,
        origin: { y: 0.35 },
        colors,
      });
    }, 780);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [winner.id]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="winner-modal-title"
    >
      <div className="relative w-full max-w-xl bg-[#131C31] border border-amber-500/40 rounded-xl shadow-2xl overflow-hidden">
        {/* Top Championship Gold Bar */}
        <div className="h-1.5 w-full bg-gradient-to-r from-amber-500 via-yellow-300 to-emerald-500" />

        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white rounded-md transition-colors cursor-pointer"
          aria-label="Close winner announcement"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="p-6 sm:p-8 flex flex-col items-center text-center">
          <div className="inline-flex items-center gap-2 text-amber-400 font-display text-lg font-bold tracking-widest uppercase">
            <Trophy className="w-5 h-5" />
            <span>Official Race Winner · Round {winner.round}</span>
          </div>

          <div className="my-4 flex items-center justify-center">
            <RunnerPortraitCanvas appearance={winner.appearance} size={136} />
          </div>

          <h2
            id="winner-modal-title"
            className="font-display text-4xl sm:text-5xl font-extrabold text-white tracking-tight uppercase break-words max-w-full"
            style={{ textWrap: 'balance' }}
          >
            {winner.participantName}
          </h2>

          <p className="mt-2 text-sm text-slate-400 tabular-nums">
            Bib #{winner.appearance.bibNumber} · Beat {Math.max(0, winner.totalEligible - 1)} other runner{winner.totalEligible - 1 === 1 ? '' : 's'} · {new Date(winner.wonAt).toLocaleString()}
          </p>

          {/* Export & Screenshot Actions */}
          <div className="mt-6 w-full grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => downloadWinnerCertificatePng(winner)}
              className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 bg-[#0B1120] hover:bg-slate-800 border border-white/15 text-slate-100 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              <Camera className="w-4 h-4 text-amber-400" />
              Save Screenshot
            </button>

            <button
              type="button"
              onClick={() => exportWinnersToExcel(allWinners)}
              className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 bg-[#0B1120] hover:bg-slate-800 border border-white/15 text-slate-100 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
              Save Excel
            </button>

            <button
              type="button"
              onClick={() => exportWinnersToCsv(allWinners)}
              className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 bg-[#0B1120] hover:bg-slate-800 border border-white/15 text-slate-100 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 text-sky-400" />
              Save CSV
            </button>
          </div>

          {/* Primary Continuation Action */}
          <div className="mt-5 w-full flex flex-col sm:flex-row items-center gap-3 pt-5 border-t border-white/10">
            <button
              type="button"
              onClick={onPrepareNextRound}
              className="w-full sm:flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              Prepare Next Round
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-full sm:w-auto px-5 py-3 bg-transparent hover:bg-white/5 text-slate-300 border border-white/10 font-medium text-sm rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              Keep View on Track
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
