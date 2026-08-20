import type { Track } from "../domain/track";
import { recommendationSongIdentityForTitle } from "./recommendationSearchQuery";
import {
  RADIO_CANDIDATE_RESERVOIR_SCHEMA_VERSION,
  type RadioCandidateReservoirV1,
} from "./ports/radioCandidateReservoir";

export const RADIO_RESERVOIR_LOW_WATERMARK = 30 as const;
export const RADIO_RESERVOIR_TARGET_SIZE = 90 as const;
export const RADIO_RESERVOIR_RECENT_WINDOW = 50 as const;
export const RADIO_UGC_SEASON_RECENT_WINDOW = 20 as const;
export const RADIO_MAX_TRACKS_PER_UGC_SEASON_IN_WINDOW = 2 as const;

export function createRadioCandidateReservoir(input: {
  readonly generationDateKey: string;
  readonly observedAt: string;
  readonly candidates: readonly Track[];
  readonly previous?: RadioCandidateReservoirV1 | null;
}): RadioCandidateReservoirV1 {
  const replacingGeneration = input.previous?.generationDateKey !== input.generationDateKey;
  const recentSources = new Set(input.previous?.recentSourceKeys ?? []);
  const candidates = uniqueTracksBySource([
    ...input.candidates,
    ...(replacingGeneration ? [] : input.previous?.candidates ?? []),
  ]).filter((track) => !recentSources.has(sourceKey(track))).slice(0, RADIO_RESERVOIR_TARGET_SIZE);
  return {
    schemaVersion: RADIO_CANDIDATE_RESERVOIR_SCHEMA_VERSION,
    generationDateKey: input.generationDateKey,
    createdAt: replacingGeneration ? input.observedAt : input.previous?.createdAt ?? input.observedAt,
    lastRefilledAt: input.observedAt,
    candidates,
    recentSourceKeys: (input.previous?.recentSourceKeys ?? []).slice(-RADIO_RESERVOIR_RECENT_WINDOW),
    recentSongIdentities: (input.previous?.recentSongIdentities ?? []).slice(-RADIO_RESERVOIR_RECENT_WINDOW),
    recentSeasonIds: (input.previous?.recentSeasonIds ?? []).slice(-RADIO_UGC_SEASON_RECENT_WINDOW),
    dailyDateKey: replacingGeneration ? null : input.previous?.dailyDateKey ?? null,
    dailySourceKeys: replacingGeneration ? [] : input.previous?.dailySourceKeys ?? [],
  };
}

export function radioReservoirEligibleCount(
  reservoir: RadioCandidateReservoirV1,
): number {
  const recent = new Set(reservoir.recentSourceKeys);
  const daily = new Set(reservoir.dailySourceKeys);
  return reservoir.candidates.filter(
    (track) => !recent.has(sourceKey(track)) && !daily.has(sourceKey(track)),
  ).length;
}

export function radioReservoirNeedsRefill(
  reservoir: RadioCandidateReservoirV1,
): boolean {
  return radioReservoirEligibleCount(reservoir) < RADIO_RESERVOIR_LOW_WATERMARK;
}

export function recordRadioReservoirSelection(
  reservoir: RadioCandidateReservoirV1,
  track: Track,
): RadioCandidateReservoirV1 {
  return {
    ...reservoir,
    candidates: reservoir.candidates.filter(
      (candidate) => sourceKey(candidate) !== sourceKey(track),
    ),
    recentSourceKeys: appendWindow(reservoir.recentSourceKeys, sourceKey(track)),
    recentSongIdentities: appendWindow(
      reservoir.recentSongIdentities,
      recommendationSongIdentityForTitle(track.bilibiliSnapshot.title),
    ),
    recentSeasonIds: track.ugcSeasonId == null
      ? reservoir.recentSeasonIds
      : [...reservoir.recentSeasonIds, track.ugcSeasonId].slice(-RADIO_UGC_SEASON_RECENT_WINDOW),
  };
}

export function recordReservoirDailySelection(
  reservoir: RadioCandidateReservoirV1,
  localDateKey: string,
  tracks: readonly Track[],
): RadioCandidateReservoirV1 {
  return {
    ...reservoir,
    dailyDateKey: localDateKey,
    dailySourceKeys: tracks.map(sourceKey),
  };
}

export function radioEligibleCandidates(
  reservoir: RadioCandidateReservoirV1,
): readonly Track[] {
  const recentSources = new Set(reservoir.recentSourceKeys);
  const recentSongs = new Set(reservoir.recentSongIdentities);
  const daily = new Set(reservoir.dailySourceKeys);
  const recentSeasonCounts = reservoir.recentSeasonIds.reduce((counts, seasonId) => {
    counts.set(seasonId, (counts.get(seasonId) ?? 0) + 1);
    return counts;
  }, new Map<number, number>());
  const sourceEligible = reservoir.candidates.filter(
    (track) => !recentSources.has(sourceKey(track)) && !daily.has(sourceKey(track)) &&
      (track.ugcSeasonId == null || (recentSeasonCounts.get(track.ugcSeasonId) ?? 0) < RADIO_MAX_TRACKS_PER_UGC_SEASON_IN_WINDOW),
  );
  const songEligible = sourceEligible.filter(
    (track) => !recentSongs.has(recommendationSongIdentityForTitle(track.bilibiliSnapshot.title)),
  );
  return songEligible.length > 0 ? songEligible : sourceEligible;
}

export function sourceKey(source: { readonly bvid: string; readonly cid: string }): string {
  return `${source.bvid}\0${source.cid}`;
}

function uniqueTracksBySource(tracks: readonly Track[]): readonly Track[] {
  const unique = new Map<string, Track>();
  for (const track of tracks) {
    const key = sourceKey(track);
    if (!unique.has(key)) unique.set(key, track);
  }
  return [...unique.values()];
}

function appendWindow(values: readonly string[], value: string): readonly string[] {
  return [...values.filter((candidate) => candidate !== value), value]
    .slice(-RADIO_RESERVOIR_RECENT_WINDOW);
}
