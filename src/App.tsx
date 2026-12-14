import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  UserCheck,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ParticipantManager } from './components/ParticipantManager';
import { RaceTrackCanvas } from './components/RaceTrackCanvas';
import { WinnerHistory } from './components/WinnerHistory';
import { WinnerModal } from './components/WinnerModal';
import type {
  AppView,
  Participant,
  RaceStatus,
  RaffleSettings,
  WinnerRecord,
} from './types/raffle';
import { stadiumAudio } from './utils/audio';
import {
  createRunnerAppearance,
  generateId,
  pickFairWinner,
} from './utils/random';
import {
  createBackupPayload,
  createSampleParticipants,
  loadParticipants,
  loadRoundNumber,
  loadSettings,
  loadWinners,
  parseBackupPayload,
  saveParticipants,
  saveRoundNumber,
  saveSettings,
  saveWinners,
} from './utils/storage';

export default function App() {
  const [participants, setParticipants] = useState<Participant[]>(() =>
    loadParticipants()
  );
  const [winners, setWinners] = useState<WinnerRecord[]>(() => loadWinners());
  const [settings, setSettings] = useState<RaffleSettings>(() => loadSettings());
  const [roundNumber, setRoundNumber] = useState<number>(() => loadRoundNumber());

  const [activeView, setActiveView] = useState<AppView>('RACE');
  const [raceStatus, setRaceStatus] = useState<RaceStatus>('IDLE');
  const [countdownText, setCountdownText] = useState<string | null>(null);
  const [lockedWinnerId, setLockedWinnerId] = useState<string | null>(null);
  const [activeWinnerModal, setActiveWinnerModal] =
    useState<WinnerRecord | null>(null);
  const [resetVersion, setResetVersion] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const rootContainerRef = useRef<HTMLDivElement | null>(null);
  const countdownTimersRef = useRef<number[]>([]);
  const modalTimerRef = useRef<number | null>(null);
  const activeRoundRef = useRef<number>(roundNumber);
  const eligibleSnapshotCountRef = useRef<number>(0);

  // Sync audio engine & localStorage persistence
  useEffect(() => {
    stadiumAudio.setEnabled(settings.soundEnabled);
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    saveParticipants(participants);
  }, [participants]);

  useEffect(() => {
    saveWinners(winners);
  }, [winners]);

  useEffect(() => {
    saveRoundNumber(roundNumber);
  }, [roundNumber]);

  // Listen for browser fullscreen state changes
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const previousWinnerIds = useMemo(
    () => new Set(winners.map((w) => w.participantId)),
    [winners]
  );

  const latestWinRoundByParticipant = useMemo(() => {
    const map = new Map<string, number>();
    for (const w of winners) {
      const prevRound = map.get(w.participantId) ?? 0;
      if (w.round > prevRound) {
        map.set(w.participantId, w.round);
      }
    }
    return map;
  }, [winners]);

  const eligibleParticipants = useMemo(() => {
    const excludedSet = new Set(settings.manuallyExcludedIds ?? []);
    const includedSet = new Set(settings.manuallyIncludedIds ?? []);
    const eligibleFrom = settings.eligibleFromRound ?? 1;

    return participants.filter((p) => {
      if (excludedSet.has(p.id)) return false;
      if (!settings.removePreviousWinners) return true;
      const lastWinRound = latestWinRoundByParticipant.get(p.id);
      if (lastWinRound === undefined) return true;
      if (lastWinRound < eligibleFrom) return true;
      return includedSet.has(p.id);
    });
  }, [
    latestWinRoundByParticipant,
    participants,
    settings.eligibleFromRound,
    settings.manuallyExcludedIds,
    settings.manuallyIncludedIds,
    settings.removePreviousWinners,
  ]);

  const eligibleIds = useMemo(
    () => new Set(eligibleParticipants.map((p) => p.id)),
    [eligibleParticipants]
  );

  const ineligibleCount = Math.max(
    0,
    participants.length - eligibleParticipants.length
  );

  // Keep track runners stable during an active/finished race until reset
  const [raceRosterSnapshot, setRaceRosterSnapshot] = useState<Participant[] | null>(
    null
  );
  const trackParticipants = raceRosterSnapshot ?? eligibleParticipants;

  useEffect(() => {
    if (raceStatus === 'RACING' && settings.soundEnabled) {
      stadiumAudio.startRaceAmbience(trackParticipants.length);
    } else {
      stadiumAudio.stopRaceAmbience();
    }
    return () => {
      stadiumAudio.stopRaceAmbience();
    };
  }, [raceStatus, settings.soundEnabled, trackParticipants.length]);

  const isRaceLocked =
    raceStatus === 'COUNTDOWN' ||
    raceStatus === 'RACING' ||
    raceStatus === 'PAUSED';

  const clearScheduledTimers = useCallback(() => {
    for (const id of countdownTimersRef.current) {
      window.clearTimeout(id);
    }
    countdownTimersRef.current = [];
    if (modalTimerRef.current !== null) {
      window.clearTimeout(modalTimerRef.current);
      modalTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearScheduledTimers();
  }, [clearScheduledTimers]);

  const handleStartRaffle = useCallback(() => {
    if (isRaceLocked || eligibleParticipants.length === 0) return;

    // Ensure user is on Race Track view
    setActiveView('RACE');
    setActiveWinnerModal(null);
    clearScheduledTimers();

    // FAIRNESS: Cryptographically select the winner BEFORE race & countdown begin
    const chosenWinner = pickFairWinner(eligibleParticipants);
    if (!chosenWinner) return;

    // Snapshot roster & round for this draw so nothing mid-race can alter the pool
    setRaceRosterSnapshot(eligibleParticipants);
    eligibleSnapshotCountRef.current = eligibleParticipants.length;
    activeRoundRef.current = roundNumber;
    setLockedWinnerId(chosenWinner.id);
    setResetVersion((v) => v + 1);
    setRaceStatus('COUNTDOWN');

    // 3, 2, 1, GO! sequence
    setCountdownText('3');
    stadiumAudio.playCountdownBeep(3);

    countdownTimersRef.current.push(
      window.setTimeout(() => {
        setCountdownText('2');
        stadiumAudio.playCountdownBeep(2);
      }, 850),
      window.setTimeout(() => {
        setCountdownText('1');
        stadiumAudio.playCountdownBeep(1);
      }, 1700),
      window.setTimeout(() => {
        setCountdownText('GO!');
        stadiumAudio.playStartPistol();
        setRaceStatus('RACING');
      }, 2550),
      window.setTimeout(() => {
        setCountdownText(null);
      }, 3150)
    );
  }, [clearScheduledTimers, eligibleParticipants, isRaceLocked, roundNumber]);

  const handlePauseOrResume = useCallback(() => {
    if (raceStatus === 'RACING') {
      setRaceStatus('PAUSED');
      stadiumAudio.playUiTick();
    } else if (raceStatus === 'PAUSED') {
      setRaceStatus('RACING');
      stadiumAudio.playUiTick();
    }
  }, [raceStatus]);

  const handleResetRace = useCallback(() => {
    clearScheduledTimers();
    setCountdownText(null);
    setLockedWinnerId(null);
    setRaceRosterSnapshot(null);
    setActiveWinnerModal(null);
    setRaceStatus('IDLE');
    setResetVersion((v) => v + 1);
    stadiumAudio.playUiTick();
  }, [clearScheduledTimers]);

  const handleSlowMoStart = useCallback(() => {
    stadiumAudio.playSlowMoPulse();
  }, []);

  const handleWinnerCrossed = useCallback((winner: Participant) => {
    setRaceStatus('FINISHED');
    stadiumAudio.playVictoryFanfare();

    const record: WinnerRecord = {
      id: generateId(),
      round: activeRoundRef.current,
      participantId: winner.id,
      participantName: winner.name,
      wonAt: new Date().toISOString(),
      totalEligible: Math.max(1, eligibleSnapshotCountRef.current),
      appearance: winner.appearance,
    };

    setWinners((prev) => [record, ...prev]);
    setRoundNumber((r) => r + 1);
    setSettings((prev) => ({
      ...prev,
      manuallyIncludedIds: (prev.manuallyIncludedIds ?? []).filter(
        (id) => id !== winner.id
      ),
    }));

    modalTimerRef.current = window.setTimeout(() => {
      setActiveWinnerModal(record);
    }, 650);
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        const target = rootContainerRef.current ?? document.documentElement;
        await target.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore gracefully if sandboxed iframe restricts fullscreen
    }
  }, []);

  const handleToggleSound = useCallback(() => {
    setSettings((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }));
  }, []);

  const handleToggleRemovePrevious = useCallback(() => {
    if (isRaceLocked) return;
    setSettings((prev) => ({
      ...prev,
      removePreviousWinners: !prev.removePreviousWinners,
    }));
  }, [isRaceLocked]);

  const handleAllowAllEligible = useCallback(() => {
    if (isRaceLocked) return;
    setSettings((prev) => ({
      ...prev,
      eligibleFromRound: roundNumber,
      manuallyExcludedIds: [],
      manuallyIncludedIds: [],
    }));
    if (raceStatus === 'FINISHED') {
      setRaceRosterSnapshot(null);
      setRaceStatus('IDLE');
      setResetVersion((v) => v + 1);
    }
    stadiumAudio.playUiTick();
  }, [isRaceLocked, raceStatus, roundNumber]);

  const handleToggleParticipantEligibility = useCallback(
    (id: string) => {
      if (isRaceLocked) return;
      const currentlyEligible = eligibleIds.has(id);
      setSettings((prev) => {
        const excluded = new Set(prev.manuallyExcludedIds ?? []);
        const included = new Set(prev.manuallyIncludedIds ?? []);
        if (currentlyEligible) {
          excluded.add(id);
          included.delete(id);
        } else {
          excluded.delete(id);
          included.add(id);
        }
        return {
          ...prev,
          manuallyExcludedIds: Array.from(excluded),
          manuallyIncludedIds: Array.from(included),
        };
      });
      if (raceStatus === 'FINISHED') {
        setRaceRosterSnapshot(null);
        setRaceStatus('IDLE');
        setResetVersion((v) => v + 1);
      }
      stadiumAudio.playUiTick();
    },
    [eligibleIds, isRaceLocked, raceStatus]
  );

  // Keyboard shortcuts for smooth live event operation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'Space' && activeView === 'RACE') {
        if (raceStatus === 'RACING' || raceStatus === 'PAUSED') {
          e.preventDefault();
          handlePauseOrResume();
        }
      } else if (e.key === 'm' || e.key === 'M') {
        handleToggleSound();
      } else if (e.key === 'f' || e.key === 'F') {
        void handleToggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeView,
    handlePauseOrResume,
    handleToggleFullscreen,
    handleToggleSound,
    raceStatus,
  ]);

  // Participant CRUD handlers
  const handleAddParticipants = useCallback(
    (names: string[]) => {
      let added = 0;
      let skippedDuplicates = 0;

      setParticipants((prev) => {
        const existingLower = new Set(prev.map((p) => p.name.toLowerCase()));
        let nextBib =
          prev.reduce((max, p) => Math.max(max, p.appearance.bibNumber), 0) + 1;
        const additions: Participant[] = [];

        for (const raw of names) {
          const clean = raw.trim();
          if (!clean) continue;
          const lower = clean.toLowerCase();
          if (settings.preventDuplicates && existingLower.has(lower)) {
            skippedDuplicates++;
            continue;
          }
          existingLower.add(lower);
          const id = generateId();
          additions.push({
            id,
            name: clean,
            createdAt: Date.now() + added,
            appearance: createRunnerAppearance(`${clean}-${id}`, nextBib),
          });
          nextBib++;
          added++;
        }

        return [...prev, ...additions];
      });

      return { added, skippedDuplicates };
    },
    [settings.preventDuplicates]
  );

  const handleEditParticipant = useCallback(
    (id: string, newName: string) => {
      const clean = newName.trim();
      if (!clean) return false;

      if (settings.preventDuplicates) {
        const conflict = participants.some(
          (p) => p.id !== id && p.name.toLowerCase() === clean.toLowerCase()
        );
        if (conflict) return false;
      }

      setParticipants((prev) =>
        prev.map((p) => (p.id === id ? { ...p, name: clean } : p))
      );
      return true;
    },
    [participants, settings.preventDuplicates]
  );

  const handleDeleteParticipant = useCallback((id: string) => {
    setParticipants((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const handleClearAllParticipants = useCallback(() => {
    setParticipants([]);
  }, []);

  const handleLoadSampleRoster = useCallback(() => {
    setParticipants(createSampleParticipants());
  }, []);

  const handleExportBackup = useCallback(() => {
    const payload = createBackupPayload(
      participants,
      winners,
      settings,
      roundNumber
    );
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ucmetc-raffle-2026-backup-round-${roundNumber}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [participants, roundNumber, settings, winners]);

  const handleImportBackup = useCallback(async (file: File) => {
    const text = await file.text();
    const restored = parseBackupPayload(text);
    setParticipants(restored.participants);
    setWinners(restored.winners);
    setSettings(restored.settings);
    setRoundNumber(restored.roundNumber);
    setRaceRosterSnapshot(null);
    setRaceStatus('IDLE');
    setResetVersion((v) => v + 1);
  }, []);

  return (
    <div
      ref={rootContainerRef}
      className="h-screen w-full flex flex-col bg-[#0B1120] text-slate-100 overflow-hidden select-none"
    >
      {/* Top Broadcast Header */}
      <header className="shrink-0 h-16 px-4 sm:px-6 border-b border-white/10 bg-[#0F172A] flex items-center justify-between gap-6">
        {/* Zone 1: Brand Title */}
        <button
          type="button"
          onClick={() => setActiveView('RACE')}
          className="font-display text-2xl sm:text-[26px] font-extrabold tracking-wider text-white uppercase whitespace-nowrap shrink-0 cursor-pointer hover:text-amber-400 transition-colors"
        >
          UCMETC RAFFLE 2026
        </button>

        {/* Zone 2: Clean Single-Line Navigation */}
        <nav
          className="flex items-center gap-6 h-full"
          aria-label="Application sections"
        >
          {(
            [
              { id: 'RACE', label: 'Race Track' },
              { id: 'PARTICIPANTS', label: 'Participants' },
              { id: 'HISTORY', label: 'Winner History' },
            ] as const
          ).map((tab) => {
            const active = activeView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveView(tab.id)}
                className={`relative h-full inline-flex items-center text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active ? 'text-amber-400' : 'text-slate-400 hover:text-white'
                }`}
              >
                {tab.label}
                {active && (
                  <span
                    className="absolute bottom-0 inset-x-0 h-0.5 bg-amber-400"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Unboxed Live Broadcast Scoreboard Metrics */}
        <div className="hidden md:flex items-center gap-5 text-xs sm:text-sm font-mono-tabular whitespace-nowrap shrink-0">
          <div className="flex items-baseline gap-1.5">
            <span className="text-slate-400 font-sans text-xs">Participants</span>
            <span className="font-bold text-white">
              {eligibleParticipants.length}
              {settings.removePreviousWinners &&
              eligibleParticipants.length !== participants.length
                ? `/${participants.length}`
                : ''}
            </span>
          </div>
          <span className="text-white/20" aria-hidden="true">
            ·
          </span>
          <div className="flex items-baseline gap-1.5">
            <span className="text-slate-400 font-sans text-xs">Winners</span>
            <span className="font-bold text-emerald-400">{winners.length}</span>
          </div>
          <span className="text-white/20" aria-hidden="true">
            ·
          </span>
          <div className="flex items-baseline gap-1.5">
            <span className="text-slate-400 font-sans text-xs">Round</span>
            <span className="font-bold text-amber-400">#{roundNumber}</span>
          </div>
        </div>
      </header>

      {/* Center Content Area */}
      <main className="flex-1 min-h-0 flex flex-col p-3 sm:p-4 overflow-hidden">
        {activeView === 'RACE' && (
          <div className="flex-1 min-h-0 flex flex-col">
            <RaceTrackCanvas
              participants={trackParticipants}
              raceStatus={raceStatus}
              lockedWinnerId={lockedWinnerId}
              raceDurationSeconds={settings.raceDurationSeconds}
              resetVersion={resetVersion}
              countdownText={countdownText}
              onSlowMoStart={handleSlowMoStart}
              onWinnerCrossed={handleWinnerCrossed}
              onElapsedChange={setElapsedSeconds}
            />
          </div>
        )}

        {activeView === 'PARTICIPANTS' && (
          <div className="flex-1 min-h-0 overflow-y-auto py-2 px-1">
            <ParticipantManager
              participants={participants}
              eligibleIds={eligibleIds}
              previousWinnerIds={previousWinnerIds}
              settings={settings}
              isRaceLocked={isRaceLocked}
              onAddParticipants={handleAddParticipants}
              onEditParticipant={handleEditParticipant}
              onDeleteParticipant={handleDeleteParticipant}
              onClearAllParticipants={handleClearAllParticipants}
              onLoadSampleRoster={handleLoadSampleRoster}
              onTogglePreventDuplicates={() =>
                setSettings((prev) => ({
                  ...prev,
                  preventDuplicates: !prev.preventDuplicates,
                }))
              }
              onAllowAllEligible={handleAllowAllEligible}
              onToggleParticipantEligibility={handleToggleParticipantEligibility}
              onExportBackup={handleExportBackup}
              onImportBackup={handleImportBackup}
            />
          </div>
        )}

        {activeView === 'HISTORY' && (
          <div className="flex-1 min-h-0 overflow-y-auto py-2 px-1">
            <WinnerHistory
              winners={winners}
              onDeleteWinner={(id) =>
                setWinners((prev) => prev.filter((w) => w.id !== id))
              }
              onClearHistory={() => setWinners([])}
            />
          </div>
        )}
      </main>

      {/* Bottom Broadcast Control Deck */}
      <footer className="shrink-0 px-4 sm:px-6 py-3 border-t border-white/10 bg-[#0F172A] flex flex-wrap items-center justify-between gap-3">
        {/* Primary Race Controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={isRaceLocked || eligibleParticipants.length === 0}
            onClick={handleStartRaffle}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-display text-lg font-extrabold tracking-wide uppercase rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            START RAFFLE
          </button>

          <button
            type="button"
            disabled={raceStatus !== 'RACING' && raceStatus !== 'PAUSED'}
            onClick={handlePauseOrResume}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#131C31] hover:bg-slate-800 disabled:opacity-35 border border-white/15 text-white font-semibold text-sm rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {raceStatus === 'PAUSED' ? (
              <>
                <Play className="w-4 h-4 text-emerald-400 fill-current" />
                RESUME RACE
              </>
            ) : (
              <>
                <Pause className="w-4 h-4 text-amber-400" />
                PAUSE RACE
              </>
            )}
          </button>

          <button
            type="button"
            disabled={raceStatus === 'IDLE' && elapsedSeconds === 0}
            onClick={handleResetRace}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#131C31] hover:bg-slate-800 disabled:opacity-35 border border-white/15 text-slate-200 font-semibold text-sm rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4 text-slate-300" />
            RESET RACE
          </button>

          <button
            type="button"
            onClick={() => setActiveView('PARTICIPANTS')}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#131C31] hover:bg-slate-800 border border-white/15 text-slate-200 font-semibold text-sm rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Users className="w-4 h-4 text-sky-400" />
            MANAGE PARTICIPANTS
          </button>
        </div>

        {/* Presentation & Rule Controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          <label
            className={`inline-flex items-center gap-2 px-3.5 py-2.5 bg-[#131C31] border rounded-md text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
              isRaceLocked
                ? 'opacity-45 cursor-not-allowed border-white/10'
                : settings.removePreviousWinners
                ? 'border-emerald-500/40 text-emerald-300 cursor-pointer hover:border-emerald-400/60'
                : 'border-white/15 text-slate-300 cursor-pointer hover:border-white/30'
            }`}
          >
            <input
              type="checkbox"
              checked={settings.removePreviousWinners}
              disabled={isRaceLocked}
              onChange={handleToggleRemovePrevious}
              className="accent-emerald-500 w-4 h-4 rounded"
            />
            <span>REMOVE PREVIOUS WINNERS</span>
          </label>

          {ineligibleCount > 0 && (
            <button
              type="button"
              disabled={isRaceLocked}
              onClick={handleAllowAllEligible}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 bg-emerald-950/60 hover:bg-emerald-900/60 disabled:opacity-40 border border-emerald-500/40 text-emerald-300 font-semibold text-xs sm:text-sm rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <UserCheck className="w-4 h-4" />
              ALLOW ALL ELIGIBLE ({ineligibleCount})
            </button>
          )}

          <button
            type="button"
            onClick={handleToggleSound}
            aria-pressed={settings.soundEnabled}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 bg-[#131C31] hover:bg-slate-800 border border-white/15 text-slate-200 font-semibold text-xs sm:text-sm rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {settings.soundEnabled ? (
              <>
                <Volume2 className="w-4 h-4 text-emerald-400" />
                SOUND ON
              </>
            ) : (
              <>
                <VolumeX className="w-4 h-4 text-slate-400" />
                SOUND OFF
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleToggleFullscreen}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 bg-[#131C31] hover:bg-slate-800 border border-white/15 text-slate-200 font-semibold text-xs sm:text-sm rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="w-4 h-4 text-amber-400" />
                EXIT FULL SCREEN
              </>
            ) : (
              <>
                <Maximize2 className="w-4 h-4 text-slate-300" />
                FULL SCREEN
              </>
            )}
          </button>
        </div>
      </footer>

      {/* Winner Celebration Overlay */}
      {activeWinnerModal && (
        <WinnerModal
          winner={activeWinnerModal}
          allWinners={winners}
          onPrepareNextRound={handleResetRace}
          onClose={() => setActiveWinnerModal(null)}
        />
      )}
    </div>
  );
}
