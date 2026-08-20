import { describe, expect, it } from "vitest";
import {
  appendVideoPartsKeepingCurrent,
  appendVideoPartsToPlaybackQueue,
  insertVideoPartsNext,
  videoPartQueueEntryId,
} from "../videoPartPlaybackQueue";

type Entry = {
  readonly id: string;
  readonly video: { readonly bvid: string };
  readonly page: { readonly cid: number };
};

function entry(bvid: string, cid: number): Entry {
  return {
    id: videoPartQueueEntryId(bvid, cid),
    video: { bvid },
    page: { cid },
  };
}

describe("video part playback queue", () => {
  it("keeps existing order, appends Bilibili part order and selects the requested part", () => {
    const first = entry("BV-existing", 1);
    const second = entry("BV-new", 2);
    const third = entry("BV-new", 3);

    const queue = appendVideoPartsToPlaybackQueue(
      [first],
      [second, third],
      second.id,
    );

    expect(queue.entries).toEqual([first, second, third]);
    expect(queue.state.trackIds).toEqual([first.id, second.id, third.id]);
    expect(queue.state.currentIndex).toBe(1);
  });

  it("deduplicates the same bvid and cid without changing its first position", () => {
    const first = entry("BV-same", 10);
    const duplicate = entry("BV-same", 10);
    const next = entry("BV-same", 11);

    const queue = appendVideoPartsToPlaybackQueue(
      [first],
      [duplicate, next],
      next.id,
    );

    expect(queue.entries).toEqual([first, next]);
  });

  it("rejects a selected part that was not added", () => {
    expect(() =>
      appendVideoPartsToPlaybackQueue(
        [entry("BV-a", 1)],
        [],
        videoPartQueueEntryId("BV-a", 2),
      ),
    ).toThrow("selected video part must be present");
  });

  it("appends entries while retaining the current item", () => {
    const first = entry("BV-a", 1);
    const current = entry("BV-b", 2);
    const added = entry("BV-c", 3);
    const queue = appendVideoPartsToPlaybackQueue([first, current], [], current.id);

    const result = appendVideoPartsKeepingCurrent(queue, [added]);

    expect(result.entries).toEqual([first, current, added]);
    expect(result.state.trackIds[result.state.currentIndex]).toBe(current.id);
  });

  it("moves an existing or new entry directly after the current item", () => {
    const first = entry("BV-a", 1);
    const current = entry("BV-b", 2);
    const later = entry("BV-c", 3);
    const added = entry("BV-d", 4);
    const queue = appendVideoPartsToPlaybackQueue([first, current, later], [], current.id);

    const result = insertVideoPartsNext(queue, [later, added]);

    expect(result.entries).toEqual([first, current, later, added]);
    expect(result.state.trackIds[result.state.currentIndex]).toBe(current.id);
  });
});
