export interface RunnerAppearance {
  jerseyColor: string;
  jerseyAccent: string;
  shortsColor: string;
  skinColor: string;
  hairColor: string;
  hairStyle: 'short' | 'spiky' | 'bob' | 'ponytail' | 'afro' | 'cap';
  bibNumber: number;
}

export interface Participant {
  id: string;
  name: string;
  createdAt: number;
  appearance: RunnerAppearance;
}

export interface WinnerRecord {
  id: string;
  round: number;
  participantId: string;
  participantName: string;
  wonAt: string;
  totalEligible: number;
  appearance: RunnerAppearance;
}

export interface RaffleSettings {
  preventDuplicates: boolean;
  removePreviousWinners: boolean;
  soundEnabled: boolean;
  raceDurationSeconds: number;
  eligibleFromRound: number;
  manuallyExcludedIds: string[];
  manuallyIncludedIds: string[];
}

export type RaceStatus =
  | 'IDLE'
  | 'COUNTDOWN'
  | 'RACING'
  | 'PAUSED'
  | 'FINISHED';

export type AppView = 'RACE' | 'PARTICIPANTS' | 'HISTORY';

export interface BackupPayload {
  version: 1;
  exportedAt: string;
  roundNumber: number;
  participants: Participant[];
  winners: WinnerRecord[];
  settings: RaffleSettings;
}
