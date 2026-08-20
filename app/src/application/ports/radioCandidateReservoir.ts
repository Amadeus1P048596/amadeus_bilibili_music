import type { Track } from "../../domain/track";

export const RADIO_CANDIDATE_RESERVOIR_SCHEMA_VERSION = 1 as const;

export interface RadioCandidateReservoirV1 {
  readonly schemaVersion: typeof RADIO_CANDIDATE_RESERVOIR_SCHEMA_VERSION;
  readonly generationDateKey: string;
  readonly createdAt: string;
  readonly lastRefilledAt: string;
  readonly candidates: readonly Track[];
  readonly recentSourceKeys: readonly string[];
  readonly recentSongIdentities: readonly string[];
  readonly recentSeasonIds: readonly number[];
  readonly dailyDateKey: string | null;
  readonly dailySourceKeys: readonly string[];
}

export interface RadioCandidateReservoirStore {
  read(): Promise<RadioCandidateReservoirV1 | null>;
  write(reservoir: RadioCandidateReservoirV1): Promise<void>;
}
