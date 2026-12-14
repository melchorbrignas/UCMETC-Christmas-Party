import type {
  BackupPayload,
  Participant,
  RaffleSettings,
  WinnerRecord,
} from '../types/raffle';
import { createRunnerAppearance, generateId } from './random';

const KEYS = {
  PARTICIPANTS: 'grr_participants_v1',
  WINNERS: 'grr_winners_v1',
  SETTINGS: 'grr_settings_v1',
  ROUND: 'grr_round_v1',
};

export const DEFAULT_SETTINGS: RaffleSettings = {
  preventDuplicates: true,
  removePreviousWinners: true,
  soundEnabled: true,
  raceDurationSeconds: 11,
  eligibleFromRound: 1,
  manuallyExcludedIds: [],
  manuallyIncludedIds: [],
};

const SAMPLE_NAMES = [
  'Elena Rostova',
  'Marcus Vance',
  'Sofia Alvarez',
  'Kenji Takahashi',
  'Amara Okafor',
  'Liam O’Connor',
  'Priya Patel',
  'Noah Lindqvist',
  'Chloe Beaumont',
  'Mateo Silva',
  'Hannah Kim',
  'David Kowalski',
];

export function createSampleParticipants(): Participant[] {
  const now = Date.now();
  return SAMPLE_NAMES.map((name, index) => {
    const id = generateId();
    return {
      id,
      name,
      createdAt: now + index,
      appearance: createRunnerAppearance(`${name}-${index}`, index + 1),
    };
  });
}

export function loadParticipants(): Participant[] {
  try {
    const raw = localStorage.getItem(KEYS.PARTICIPANTS);
    if (!raw) {
      const seeded = createSampleParticipants();
      saveParticipants(seeded);
      return seeded;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item, idx) => ({
      id: String(item.id || generateId()),
      name: String(item.name || '').trim(),
      createdAt: Number(item.createdAt || Date.now()),
      appearance:
        item.appearance ||
        createRunnerAppearance(String(item.name || idx), idx + 1),
    }));
  } catch {
    return createSampleParticipants();
  }
}

export function saveParticipants(participants: Participant[]): void {
  try {
    localStorage.setItem(KEYS.PARTICIPANTS, JSON.stringify(participants));
  } catch {
    // Ignore quota errors gracefully
  }
}

export function loadWinners(): WinnerRecord[] {
  try {
    const raw = localStorage.getItem(KEYS.WINNERS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveWinners(winners: WinnerRecord[]): void {
  try {
    localStorage.setItem(KEYS.WINNERS, JSON.stringify(winners));
  } catch {
    // Ignore quota errors gracefully
  }
}

export function loadSettings(): RaffleSettings {
  try {
    const raw = localStorage.getItem(KEYS.SETTINGS);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: RaffleSettings): void {
  try {
    localStorage.setItem(KEYS.SETTINGS, JSON.stringify(settings));
  } catch {
    // Ignore quota errors gracefully
  }
}

export function loadRoundNumber(): number {
  try {
    const raw = localStorage.getItem(KEYS.ROUND);
    if (!raw) return 1;
    const n = Number(raw);
    return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1;
  } catch {
    return 1;
  }
}

export function saveRoundNumber(round: number): void {
  try {
    localStorage.setItem(KEYS.ROUND, String(round));
  } catch {
    // Ignore quota errors gracefully
  }
}

export function createBackupPayload(
  participants: Participant[],
  winners: WinnerRecord[],
  settings: RaffleSettings,
  roundNumber: number
): BackupPayload {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    roundNumber,
    participants,
    winners,
    settings,
  };
}

export function parseBackupPayload(jsonText: string): BackupPayload {
  const data = JSON.parse(jsonText);
  if (
    !data ||
    typeof data !== 'object' ||
    !Array.isArray(data.participants) ||
    !Array.isArray(data.winners)
  ) {
    throw new Error('Invalid backup file format.');
  }
  return {
    version: 1,
    exportedAt: String(data.exportedAt || new Date().toISOString()),
    roundNumber: Math.max(1, Number(data.roundNumber) || 1),
    participants: data.participants.map((p: Participant, idx: number) => ({
      id: String(p.id || generateId()),
      name: String(p.name || '').trim(),
      createdAt: Number(p.createdAt || Date.now()),
      appearance:
        p.appearance || createRunnerAppearance(String(p.name || idx), idx + 1),
    })),
    winners: data.winners,
    settings: { ...DEFAULT_SETTINGS, ...(data.settings || {}) },
  };
}
