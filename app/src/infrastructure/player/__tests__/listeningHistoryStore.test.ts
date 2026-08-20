import { describe, expect, it } from "vitest";
import { createListeningHistoryStore } from "../listeningHistoryStore";

const storage = () => {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
};

const track = (cid: string, uploaderMid = 1) => ({
  bvid: "BV-album", cid, aid: 1, videoTitle: "合集", partTitle: `歌曲${cid}`, pageNumber: Number(cid) + 1,
  uploaderMid, uploaderName: `UP${uploaderMid}`, durationSeconds: 180, description: "", publishedAt: 0, coverUrl: "",
});

describe("listening history store", () => {
  it("keeps one recent row per source and caps the list at 100", () => {
    const store = createListeningHistoryStore(storage());
    for (let index = 0; index < 105; index += 1) {
      store.recordPlaybackStart(track(String(index)), `2026-08-17T00:${String(index % 60).padStart(2, "0")}:00Z`);
    }
    store.recordPlaybackStart(track("50"), "2026-08-17T12:00:00Z");
    expect(store.read().recentTracks).toHaveLength(100);
    expect(store.read().recentTracks[0].cid).toBe("50");
    expect(store.read().recentTracks.filter(({ cid }) => cid === "50")).toHaveLength(1);
  });

  it("aggregates duration and qualified plays by track, video and uploader", () => {
    const store = createListeningHistoryStore(storage());
    store.recordProgress({ snapshot: track("1"), localDate: "2026-08-17", playedDurationMillis: 12_000, qualifiedPlayIncrement: 1 });
    store.recordProgress({ snapshot: track("2"), localDate: "2026-08-17", playedDurationMillis: 8_000, qualifiedPlayIncrement: 0 });
    const stats = store.statistics("7d", "2026-08-17");
    expect(stats.totalPlayedDurationMillis).toBe(20_000);
    expect(stats.totalQualifiedPlayCount).toBe(1);
    expect(stats.byVideo[0]).toMatchObject({ key: "BV-album", playedDurationMillis: 20_000 });
    expect(stats.byUploader[0]).toMatchObject({ key: "1", playedDurationMillis: 20_000 });
    expect(stats.byTrack).toHaveLength(2);
  });
});
