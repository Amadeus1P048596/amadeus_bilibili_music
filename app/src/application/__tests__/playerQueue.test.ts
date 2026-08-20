import { describe, expect, it } from "vitest";

import {
  advanceAfterNaturalEnd,
  createPlayerQueue,
  InvalidPlayerQueueError,
  selectAdjacentTrack,
  selectAfterNaturalEnd,
  selectNextTrack,
  selectManualPlayableTrack,
  selectPreviousTrack,
  selectQueueTrack,
  setPlaybackMode,
  type QueueRandomSource,
} from "../playerQueue";

describe("player queue", () => {
  it("selects physical adjacent items without wrapping", () => {
    const queue = createPlayerQueue(["a", "b", "c"], "b");

    expect(selectAdjacentTrack(queue, -1).selectedTrackId).toBe("a");
    expect(selectAdjacentTrack(queue, 1).selectedTrackId).toBe("c");
    const first = selectAdjacentTrack(queue, -1).state;
    expect(selectAdjacentTrack(first, -1)).toEqual({
      state: first,
      selectedTrackId: null,
    });
  });

  it("keeps the three playback modes mutually exclusive", () => {
    const order = createPlayerQueue(["a", "b"], "a");
    const shuffle = setPlaybackMode(order, "shuffle");
    const repeatOne = setPlaybackMode(shuffle, "repeat-one");

    expect(shuffle.mode).toBe("shuffle");
    expect(shuffle.shuffleSession).toEqual({
      historyIndexes: [0],
      historyCursor: 0,
      visitedIndexes: [0],
    });
    expect(repeatOne.mode).toBe("repeat-one");
    expect(repeatOne.shuffleSession).toBeNull();
    expect(setPlaybackMode(repeatOne, "order").mode).toBe("order");
  });

  it("stops order playback at the queue tail", () => {
    const queue = createPlayerQueue(["a", "b"], "b");

    expect(
      advanceAfterNaturalEnd(queue, {
        randomSource: randomSource(0),
        isTrackPlayable: () => true,
      }),
    ).toEqual({
      state: queue,
      selectedTrackId: null,
      skippedTrackIds: [],
      stopReason: "queue-ended",
    });
  });

  it("applies repeat-one only to natural end while manual controls stay adjacent", () => {
    const queue = setPlaybackMode(
      createPlayerQueue(["a", "b", "c"], "b"),
      "repeat-one",
    );

    expect(selectAfterNaturalEnd(queue).selectedTrackId).toBe("b");
    expect(selectPreviousTrack(queue).selectedTrackId).toBe("a");
    expect(selectNextTrack(queue, randomSource(0)).selectedTrackId).toBe("c");
  });

  it("visits every shuffle item before starting another traversal", () => {
    const initial = setPlaybackMode(
      createPlayerQueue(["a", "b", "c"], "a"),
      "shuffle",
    );
    const second = selectNextTrack(initial, randomSource(0));
    const third = selectNextTrack(second.state, randomSource(0));
    const nextTraversal = selectNextTrack(third.state, randomSource(0));

    expect([
      initial.trackIds[initial.currentIndex],
      second.selectedTrackId,
      third.selectedTrackId,
    ]).toEqual(["a", "b", "c"]);
    expect(nextTraversal.selectedTrackId).toBe("a");
    expect(nextTraversal.state.shuffleSession?.historyIndexes).toEqual([
      0, 1, 2, 0,
    ]);
  });

  it("uses real shuffle history for previous and forward navigation", () => {
    const initial = setPlaybackMode(
      createPlayerQueue(["a", "b", "c"], "a"),
      "shuffle",
    );
    const third = selectNextTrack(initial, randomSource(0.99));
    const second = selectNextTrack(third.state, randomSource(0));
    const previousThird = selectPreviousTrack(second.state);
    const previousFirst = selectPreviousTrack(previousThird.state);
    const forwardThird = selectNextTrack(previousFirst.state, randomSource(0));

    expect([third.selectedTrackId, second.selectedTrackId]).toEqual(["c", "b"]);
    expect(previousThird.selectedTrackId).toBe("c");
    expect(previousFirst.selectedTrackId).toBe("a");
    expect(forwardThird.selectedTrackId).toBe("c");
    expect(forwardThird.state.shuffleSession?.historyIndexes).toEqual([0, 2, 1]);
  });

  it("records direct queue point-play in shuffle history without choosing availability policy", () => {
    const initial = setPlaybackMode(
      createPlayerQueue(["a", "b", "c"], "a"),
      "shuffle",
    );
    const selected = selectQueueTrack(initial, 2);

    expect(selected.selectedTrackId).toBe("c");
    expect(selected.state.shuffleSession).toEqual({
      historyIndexes: [0, 2],
      historyCursor: 1,
      visitedIndexes: [0, 2],
    });
  });

  it("skips and reports unavailable order candidates during automatic continuation", () => {
    const queue = createPlayerQueue(["a", "missing", "c"], "a");

    expect(
      advanceAfterNaturalEnd(queue, {
        randomSource: randomSource(0),
        isTrackPlayable: (trackId) => trackId !== "missing",
      }),
    ).toEqual({
      state: { ...queue, currentIndex: 2 },
      selectedTrackId: "c",
      skippedTrackIds: ["missing"],
      stopReason: null,
    });
  });

  it("skips and reports unavailable shuffle choices before selecting a playable item", () => {
    const queue = setPlaybackMode(
      createPlayerQueue(["a", "missing", "c"], "a"),
      "shuffle",
    );
    const selection = advanceAfterNaturalEnd(queue, {
      randomSource: randomSource(0, 0),
      isTrackPlayable: (trackId) => trackId !== "missing",
    });

    expect(selection.selectedTrackId).toBe("c");
    expect(selection.skippedTrackIds).toEqual(["missing"]);
    expect(selection.stopReason).toBeNull();
    expect(selection.state.shuffleSession).toEqual({
      historyIndexes: [0, 2],
      historyCursor: 1,
      visitedIndexes: [0, 1, 2],
    });
  });

  it("reports when shuffle cannot find any playable source", () => {
    const queue = setPlaybackMode(
      createPlayerQueue(["a", "b"], "a"),
      "shuffle",
    );
    const selection = advanceAfterNaturalEnd(queue, {
      randomSource: randomSource(0),
      isTrackPlayable: () => false,
    });

    expect(selection.selectedTrackId).toBeNull();
    expect(selection.skippedTrackIds).toEqual(["b", "a"]);
    expect(selection.stopReason).toBe("no-playable-track");
  });

  it("rejects invalid queues, indexes and random source values", () => {
    expect(() => createPlayerQueue(["a", "a"], "a")).toThrow(
      InvalidPlayerQueueError,
    );
    expect(() => createPlayerQueue(["a"], "missing")).toThrow(
      InvalidPlayerQueueError,
    );
    expect(() => selectQueueTrack(createPlayerQueue(["a"], "a"), 1)).toThrow(
      InvalidPlayerQueueError,
    );
    const shuffle = setPlaybackMode(
      createPlayerQueue(["a", "b"], "a"),
      "shuffle",
    );
    expect(() => selectNextTrack(shuffle, randomSource(1))).toThrow(
      InvalidPlayerQueueError,
    );
  });

  it("skips non-playable tracks during manual next and previous selection", () => {
    const queue = createPlayerQueue(["a", "blocked-b", "c", "blocked-d", "e"], "c");
    expect(selectManualPlayableTrack(queue, -1, {
      randomSource: randomSource(0),
      isTrackPlayable: (trackId) => !trackId.startsWith("blocked"),
    })).toEqual(expect.objectContaining({
      selectedTrackId: "a",
      skippedTrackIds: ["blocked-b"],
    }));
    expect(selectManualPlayableTrack(queue, 1, {
      randomSource: randomSource(0),
      isTrackPlayable: (trackId) => !trackId.startsWith("blocked"),
    })).toEqual(expect.objectContaining({
      selectedTrackId: "e",
      skippedTrackIds: ["blocked-d"],
    }));
  });
});

function randomSource(...values: readonly number[]): QueueRandomSource {
  let index = 0;
  return {
    nextUnit() {
      const value = values[index];
      index += 1;
      return value ?? 0;
    },
  };
}
