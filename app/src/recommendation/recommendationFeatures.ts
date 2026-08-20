import type { Track } from "../domain/track";
import type { RecommendationExclusion } from "../domain/recommendationExclusion";

export type RecommendationFeatureKey = string;
export type RecommendationFeatureVector = Readonly<
  Record<RecommendationFeatureKey, number>
>;

const NORMALIZED_TITLE_SEGMENT = /\p{Script=Han}+|[\p{L}\p{N}]+/gu;
const HAN_SEGMENT = /^\p{Script=Han}+$/u;

export function normalizedTitleTokens(title: string): readonly string[] {
  const normalized = title.normalize("NFKC").toLocaleLowerCase("und");
  const tokens = new Set<string>();
  for (const segment of normalized.match(NORMALIZED_TITLE_SEGMENT) ?? []) {
    if (!HAN_SEGMENT.test(segment)) {
      tokens.add(segment);
      continue;
    }

    const characters = [...segment];
    for (const character of characters) tokens.add(character);
    for (let index = 0; index + 1 < characters.length; index += 1) {
      tokens.add(`${characters[index]}${characters[index + 1]}`);
    }
  }
  return [...tokens].sort();
}

export function recommendationFeaturesForTrack(
  track: Track,
): RecommendationFeatureVector {
  const features: Record<string, number> = {
    [`track:${track.id}`]: 1,
    [`uploader:${track.bilibiliSnapshot.uploaderMid}`]: 1,
  };
  for (const token of normalizedTitleTokens(track.bilibiliSnapshot.title)) {
    features[`title:${token}`] = 1;
  }
  return features;
}

export function recommendationFeaturesForExclusion(
  exclusion: RecommendationExclusion,
): RecommendationFeatureVector | null {
  if (!exclusion.blocked || !exclusion.features) return null;
  const features: Record<string, number> = {
    [`track:${exclusion.id}`]: 1,
    [`uploader:${exclusion.features.uploaderMid}`]: 1,
  };
  for (const token of normalizedTitleTokens(exclusion.features.title)) {
    features[`title:${token}`] = 1;
  }
  return features;
}
