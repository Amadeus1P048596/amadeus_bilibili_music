import type { AudioPlaybackInfo, AudioStream } from "../bilibili";

export type AudioQualityPreference = "auto" | "hi_res" | "192k" | "132k" | "64k";
export type AudioQualityKind = Exclude<AudioQualityPreference, "auto">;

const STORAGE_KEY = "amadeus.audio-quality.v1";
const streamIdByQuality: Record<AudioQualityKind, number> = {
  hi_res: 30251,
  "192k": 30280,
  "132k": 30232,
  "64k": 30216,
};
const automaticOrder: readonly AudioQualityKind[] = ["hi_res", "192k", "132k", "64k"];

export interface SelectedAudioStream {
  readonly stream: AudioStream;
  readonly actualQuality: AudioQualityKind;
  readonly fellBack: boolean;
}

export function selectPreferredAudioStream(
  playback: AudioPlaybackInfo,
  preference: AudioQualityPreference,
): SelectedAudioStream {
  const order = preference === "auto"
    ? automaticOrder
    : [preference, ...automaticOrder.filter((quality) => quality !== preference)];
  for (const quality of order) {
    const stream = playback.streams.find(({ id }) => id === streamIdByQuality[quality]);
    if (stream) return { stream, actualQuality: quality, fellBack: preference !== "auto" && quality !== preference };
  }
  const stream = [...playback.streams].sort((left, right) => right.bandwidth - left.bandwidth)[0];
  if (!stream) throw new Error("Playback response contains no audio stream");
  return { stream, actualQuality: "132k", fellBack: preference !== "auto" };
}

export const audioQualityLabel = (quality: AudioQualityPreference | AudioQualityKind): string => ({
  auto: "自动最佳",
  hi_res: "Hi-Res",
  "192k": "192K",
  "132k": "132K",
  "64k": "64K",
})[quality];

export function createAudioQualityPreference(storage: Pick<Storage, "getItem" | "setItem"> | null = safeStorage()) {
  return {
    read(): AudioQualityPreference {
      try {
        const value = storage?.getItem(STORAGE_KEY);
        return value === "hi_res" || value === "192k" || value === "132k" || value === "64k" ? value : "auto";
      } catch { return "auto"; }
    },
    write(value: AudioQualityPreference): void {
      try { storage?.setItem(STORAGE_KEY, value); } catch { /* Playback must not depend on preference persistence. */ }
    },
  };
}

function safeStorage(): Storage | null {
  try { return typeof window === "undefined" ? null : window.localStorage; } catch { return null; }
}
