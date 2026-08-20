import { describe, expect, it, vi } from "vitest";
import type { AudioPlaybackInfo } from "../../bilibili";
import { createAudioQualityPreference, selectPreferredAudioStream } from "../audioQualityPreference";

const playback = (ids: readonly number[]): AudioPlaybackInfo => ({
  bvid: "BV1", cid: 1, quality: 64, format: "dash", durationMillis: 1,
  streams: ids.map((id, index) => ({ id, baseUrl: `http://127.0.0.1/${id}`, backupUrls: [], bandwidth: (index + 1) * 100, mimeType: "audio/mp4", codecs: "test" })),
});

describe("audio quality preference", () => {
  it("selects by semantic quality instead of response order", () => {
    expect(selectPreferredAudioStream(playback([30232, 30216, 30280]), "auto").stream.id).toBe(30280);
    expect(selectPreferredAudioStream(playback([30232, 30251, 30280]), "auto").stream.id).toBe(30251);
  });

  it("falls back without blocking playback", () => {
    const selected = selectPreferredAudioStream(playback([30232, 30280]), "hi_res");
    expect(selected.stream.id).toBe(30280);
    expect(selected.fellBack).toBe(true);
  });

  it("persists only the local preference and tolerates storage failure", () => {
    const values = new Map<string, string>();
    const preference = createAudioQualityPreference({
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => { values.set(key, value); },
    });
    preference.write("192k");
    expect(preference.read()).toBe("192k");
    expect(() => createAudioQualityPreference({ getItem: vi.fn(() => { throw new Error(); }), setItem: vi.fn(() => { throw new Error(); }) }).write("hi_res")).not.toThrow();
  });
});
