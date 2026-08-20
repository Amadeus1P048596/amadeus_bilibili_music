export type PlaybackMode = "order" | "shuffle" | "repeat-one";

export interface QueueRandomSource {
  /** Returns one finite random unit in the half-open interval [0, 1). */
  nextUnit(): number;
}

export interface ShuffleSessionState {
  /** Indexes that were actually selected for playback in this shuffle session. */
  readonly historyIndexes: readonly number[];
  /** Current position in historyIndexes; previous/next can navigate real history. */
  readonly historyCursor: number;
  /** Queue indexes already considered in the current shuffle traversal. */
  readonly visitedIndexes: readonly number[];
}

export interface PlayerQueueState<TrackId extends string = string> {
  readonly trackIds: readonly TrackId[];
  readonly currentIndex: number;
  readonly mode: PlaybackMode;
  readonly shuffleSession: ShuffleSessionState | null;
}

export interface QueueSelection<TrackId extends string = string> {
  readonly state: PlayerQueueState<TrackId>;
  readonly selectedTrackId: TrackId | null;
}

export type AutomaticQueueStopReason =
  | "queue-ended"
  | "no-playable-track"
  | null;

export interface AutomaticQueueSelection<TrackId extends string = string>
  extends QueueSelection<TrackId> {
  readonly skippedTrackIds: readonly TrackId[];
  readonly stopReason: AutomaticQueueStopReason;
}

export class InvalidPlayerQueueError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidPlayerQueueError";
  }
}

export function createPlayerQueue<TrackId extends string>(
  trackIds: readonly TrackId[],
  currentTrackId: TrackId,
): PlayerQueueState<TrackId> {
  if (new Set(trackIds).size !== trackIds.length) {
    throw new InvalidPlayerQueueError("queue track ids must be unique");
  }
  const currentIndex = trackIds.indexOf(currentTrackId);
  if (currentIndex < 0) {
    throw new InvalidPlayerQueueError(
      "current track must be present in the queue",
    );
  }
  return {
    trackIds: [...trackIds],
    currentIndex,
    mode: "order",
    shuffleSession: null,
  };
}

export function setPlaybackMode<TrackId extends string>(
  state: PlayerQueueState<TrackId>,
  mode: PlaybackMode,
): PlayerQueueState<TrackId> {
  if (state.mode === mode) return state;
  return mode === "shuffle"
    ? {
        ...state,
        mode,
        shuffleSession: createShuffleSession(state.currentIndex),
      }
    : { ...state, mode, shuffleSession: null };
}

/** Selects a concrete queue row. Direct unavailable-track behavior stays above this state machine. */
export function selectQueueTrack<TrackId extends string>(
  state: PlayerQueueState<TrackId>,
  selectedIndex: number,
): QueueSelection<TrackId> {
  assertQueueIndex(state, selectedIndex, "queue selection");
  return selectQueueIndex(state, selectedIndex);
}

/**
 * Selects a physical adjacent item. It never wraps and does not inspect source
 * availability; manual invalid-source behavior belongs to the playback layer.
 */
export function selectAdjacentTrack<TrackId extends string>(
  state: PlayerQueueState<TrackId>,
  direction: -1 | 1,
): QueueSelection<TrackId> {
  const targetIndex = state.currentIndex + direction;
  return state.trackIds[targetIndex] === undefined
    ? { state, selectedTrackId: null }
    : selectQueueIndex(state, targetIndex);
}

/** Manual previous follows actual shuffle history; other modes use the physical previous item. */
export function selectPreviousTrack<TrackId extends string>(
  state: PlayerQueueState<TrackId>,
): QueueSelection<TrackId> {
  if (state.mode !== "shuffle") return selectAdjacentTrack(state, -1);
  const session = requiredShuffleSession(state);
  if (session.historyCursor === 0) return { state, selectedTrackId: null };

  const historyCursor = session.historyCursor - 1;
  const selectedIndex = session.historyIndexes[historyCursor];
  if (selectedIndex === undefined) {
    throw new InvalidPlayerQueueError("shuffle history cursor is invalid");
  }
  return {
    state: {
      ...state,
      currentIndex: selectedIndex,
      shuffleSession: { ...session, historyCursor },
    },
    selectedTrackId: state.trackIds[selectedIndex] ?? null,
  };
}

/**
 * Manual next replays an already-recorded forward history item when present;
 * otherwise shuffle chooses a not-yet-visited item for the current traversal.
 */
export function selectNextTrack<TrackId extends string>(
  state: PlayerQueueState<TrackId>,
  randomSource: QueueRandomSource,
): QueueSelection<TrackId> {
  if (state.mode !== "shuffle") return selectAdjacentTrack(state, 1);

  const forwardSelection = selectForwardShuffleHistory(state);
  if (forwardSelection) return forwardSelection;

  const shuffleSelection = selectRandomShuffleTrack(
    state,
    randomSource,
    () => true,
  );
  return {
    state: shuffleSelection.state,
    selectedTrackId: shuffleSelection.selectedTrackId,
  };
}

export function selectManualPlayableTrack<TrackId extends string>(
  state: PlayerQueueState<TrackId>,
  direction: -1 | 1,
  input: {
    readonly randomSource: QueueRandomSource;
    readonly isTrackPlayable: (trackId: TrackId) => boolean;
  },
): AutomaticQueueSelection<TrackId> {
  let currentState = state;
  const skippedTrackIds: TrackId[] = [];
  for (let attempts = 0; attempts < state.trackIds.length; attempts += 1) {
    const selection = direction === -1
      ? selectPreviousTrack(currentState)
      : selectNextTrack(currentState, input.randomSource);
    if (selection.selectedTrackId === null) {
      return {
        state: currentState,
        selectedTrackId: null,
        skippedTrackIds,
        stopReason: "queue-ended",
      };
    }
    currentState = selection.state;
    if (input.isTrackPlayable(selection.selectedTrackId)) {
      return {
        ...selection,
        skippedTrackIds,
        stopReason: null,
      };
    }
    skippedTrackIds.push(selection.selectedTrackId);
  }
  return {
    state: currentState,
    selectedTrackId: null,
    skippedTrackIds,
    stopReason: "no-playable-track",
  };
}

/** Backward-compatible explicit shuffle choice; queue-row point-play should prefer selectQueueTrack. */
export function selectShuffleTrack<TrackId extends string>(
  state: PlayerQueueState<TrackId>,
  selectedIndex: number,
): QueueSelection<TrackId> {
  assertQueueIndex(state, selectedIndex, "shuffle selection");
  return selectQueueIndex(state, selectedIndex);
}

/**
 * Legacy availability-agnostic natural-end transition. New integrations should
 * use advanceAfterNaturalEnd so unavailable automatic candidates are reported.
 */
export function selectAfterNaturalEnd<TrackId extends string>(
  state: PlayerQueueState<TrackId>,
): QueueSelection<TrackId> {
  if (state.mode === "repeat-one") {
    return {
      state,
      selectedTrackId: state.trackIds[state.currentIndex] ?? null,
    };
  }
  if (state.mode === "order") return selectAdjacentTrack(state, 1);
  return { state, selectedTrackId: null };
}

/**
 * Advances after a natural media-ended event. Only this automatic transition
 * skips non-playable sources; direct and manual selections remain visible to
 * the playback layer so it can stop and explain the selected source failure.
 */
export function advanceAfterNaturalEnd<TrackId extends string>(
  state: PlayerQueueState<TrackId>,
  input: {
    readonly randomSource: QueueRandomSource;
    readonly isTrackPlayable: (trackId: TrackId) => boolean;
  },
): AutomaticQueueSelection<TrackId> {
  if (state.mode === "repeat-one") {
    return {
      state,
      selectedTrackId: state.trackIds[state.currentIndex] ?? null,
      skippedTrackIds: [],
      stopReason: null,
    };
  }
  if (state.mode === "order") {
    return advanceOrderAfterNaturalEnd(state, input.isTrackPlayable);
  }

  const forwardSelection = selectPlayableForwardShuffleHistory(
    state,
    input.isTrackPlayable,
  );
  if (forwardSelection.selectedTrackId !== null) return forwardSelection;

  const randomSelection = selectRandomShuffleTrack(
    forwardSelection.state,
    input.randomSource,
    input.isTrackPlayable,
    new Set(forwardSelection.skippedTrackIds),
  );
  return {
    ...randomSelection,
    skippedTrackIds: [
      ...forwardSelection.skippedTrackIds,
      ...randomSelection.skippedTrackIds,
    ],
  };
}

function createShuffleSession(currentIndex: number): ShuffleSessionState {
  return {
    historyIndexes: [currentIndex],
    historyCursor: 0,
    visitedIndexes: [currentIndex],
  };
}

function requiredShuffleSession<TrackId extends string>(
  state: PlayerQueueState<TrackId>,
): ShuffleSessionState {
  if (!state.shuffleSession) {
    throw new InvalidPlayerQueueError(
      "shuffle mode requires an active shuffle session",
    );
  }
  return state.shuffleSession;
}

function assertQueueIndex<TrackId extends string>(
  state: PlayerQueueState<TrackId>,
  selectedIndex: number,
  subject: string,
): void {
  if (!Number.isInteger(selectedIndex) || selectedIndex < 0) {
    throw new InvalidPlayerQueueError(
      `${subject} must be a non-negative integer index`,
    );
  }
  if (state.trackIds[selectedIndex] === undefined) {
    throw new InvalidPlayerQueueError(
      `${subject} must refer to an item in the queue`,
    );
  }
}

function selectQueueIndex<TrackId extends string>(
  state: PlayerQueueState<TrackId>,
  selectedIndex: number,
  visitedIndexes?: ReadonlySet<number>,
): QueueSelection<TrackId> {
  const selectedTrackId = state.trackIds[selectedIndex];
  if (selectedTrackId === undefined) {
    throw new InvalidPlayerQueueError("selected queue index is invalid");
  }
  if (state.mode !== "shuffle") {
    return {
      state: { ...state, currentIndex: selectedIndex },
      selectedTrackId,
    };
  }

  const session = requiredShuffleSession(state);
  const historyIndexes = session.historyIndexes.slice(
    0,
    session.historyCursor + 1,
  );
  if (historyIndexes[historyIndexes.length - 1] !== selectedIndex) {
    historyIndexes.push(selectedIndex);
  }
  const visited = new Set(visitedIndexes ?? session.visitedIndexes);
  visited.add(selectedIndex);
  return {
    state: {
      ...state,
      currentIndex: selectedIndex,
      shuffleSession: {
        historyIndexes,
        historyCursor: historyIndexes.length - 1,
        visitedIndexes: [...visited].sort((left, right) => left - right),
      },
    },
    selectedTrackId,
  };
}

function selectForwardShuffleHistory<TrackId extends string>(
  state: PlayerQueueState<TrackId>,
): QueueSelection<TrackId> | null {
  const session = requiredShuffleSession(state);
  const historyCursor = session.historyCursor + 1;
  const selectedIndex = session.historyIndexes[historyCursor];
  if (selectedIndex === undefined) return null;
  return {
    state: {
      ...state,
      currentIndex: selectedIndex,
      shuffleSession: { ...session, historyCursor },
    },
    selectedTrackId: state.trackIds[selectedIndex] ?? null,
  };
}

function selectPlayableForwardShuffleHistory<TrackId extends string>(
  state: PlayerQueueState<TrackId>,
  isTrackPlayable: (trackId: TrackId) => boolean,
): AutomaticQueueSelection<TrackId> {
  const session = requiredShuffleSession(state);
  const skippedTrackIds: TrackId[] = [];

  for (
    let historyCursor = session.historyCursor + 1;
    historyCursor < session.historyIndexes.length;
    historyCursor += 1
  ) {
    const selectedIndex = session.historyIndexes[historyCursor];
    const selectedTrackId =
      selectedIndex === undefined ? undefined : state.trackIds[selectedIndex];
    if (selectedTrackId === undefined) {
      throw new InvalidPlayerQueueError("shuffle history contains an invalid index");
    }
    if (!isTrackPlayable(selectedTrackId)) {
      skippedTrackIds.push(selectedTrackId);
      continue;
    }
    return {
      state: {
        ...state,
        currentIndex: selectedIndex,
        shuffleSession: { ...session, historyCursor },
      },
      selectedTrackId,
      skippedTrackIds,
      stopReason: null,
    };
  }

  return {
    state,
    selectedTrackId: null,
    skippedTrackIds,
    stopReason: "no-playable-track",
  };
}

function advanceOrderAfterNaturalEnd<TrackId extends string>(
  state: PlayerQueueState<TrackId>,
  isTrackPlayable: (trackId: TrackId) => boolean,
): AutomaticQueueSelection<TrackId> {
  const skippedTrackIds: TrackId[] = [];
  for (let index = state.currentIndex + 1; index < state.trackIds.length; index += 1) {
    const trackId = state.trackIds[index];
    if (trackId === undefined) continue;
    if (!isTrackPlayable(trackId)) {
      skippedTrackIds.push(trackId);
      continue;
    }
    const selection = selectQueueIndex(state, index);
    return { ...selection, skippedTrackIds, stopReason: null };
  }
  return {
    state,
    selectedTrackId: null,
    skippedTrackIds,
    stopReason: "queue-ended",
  };
}

function selectRandomShuffleTrack<TrackId extends string>(
  state: PlayerQueueState<TrackId>,
  randomSource: QueueRandomSource,
  isTrackPlayable: (trackId: TrackId) => boolean,
  excludedTrackIds: ReadonlySet<TrackId> = new Set(),
): AutomaticQueueSelection<TrackId> {
  const session = requiredShuffleSession(state);
  const attemptedIndexes = new Set(
    state.trackIds
      .map((trackId, index) => ({ trackId, index }))
      .filter(({ trackId }) => excludedTrackIds.has(trackId))
      .map(({ index }) => index),
  );
  const skippedTrackIds: TrackId[] = [];
  let visitedIndexes = new Set(session.visitedIndexes);
  let candidateIndexes = unvisitedQueueIndexes(state, visitedIndexes);

  while (true) {
    if (candidateIndexes.length === 0) {
      visitedIndexes = new Set([state.currentIndex]);
      candidateIndexes = state.trackIds
        .map((_, index) => index)
        .filter(
          (index) =>
            index !== state.currentIndex && !attemptedIndexes.has(index),
        );
    }

    if (candidateIndexes.length === 0) {
      const currentTrackId = state.trackIds[state.currentIndex];
      if (
        currentTrackId !== undefined &&
        !attemptedIndexes.has(state.currentIndex) &&
        isTrackPlayable(currentTrackId)
      ) {
        const selection = selectQueueIndex(
          state,
          state.currentIndex,
          new Set([state.currentIndex]),
        );
        return { ...selection, skippedTrackIds, stopReason: null };
      }
      if (
        currentTrackId !== undefined &&
        !attemptedIndexes.has(state.currentIndex)
      ) {
        skippedTrackIds.push(currentTrackId);
      }
      return {
        state,
        selectedTrackId: null,
        skippedTrackIds,
        stopReason: "no-playable-track",
      };
    }

    const candidateOffset = randomCandidateOffset(
      randomSource,
      candidateIndexes.length,
    );
    const [selectedIndex] = candidateIndexes.splice(candidateOffset, 1);
    if (selectedIndex === undefined) {
      throw new InvalidPlayerQueueError("shuffle candidate selection failed");
    }
    attemptedIndexes.add(selectedIndex);
    visitedIndexes.add(selectedIndex);
    const selectedTrackId = state.trackIds[selectedIndex];
    if (selectedTrackId === undefined) {
      throw new InvalidPlayerQueueError("shuffle candidate index is invalid");
    }
    if (!isTrackPlayable(selectedTrackId)) {
      skippedTrackIds.push(selectedTrackId);
      continue;
    }

    const selection = selectQueueIndex(state, selectedIndex, visitedIndexes);
    return { ...selection, skippedTrackIds, stopReason: null };
  }
}

function unvisitedQueueIndexes<TrackId extends string>(
  state: PlayerQueueState<TrackId>,
  visitedIndexes: ReadonlySet<number>,
): number[] {
  return state.trackIds
    .map((_, index) => index)
    .filter((index) => !visitedIndexes.has(index));
}

function randomCandidateOffset(
  randomSource: QueueRandomSource,
  candidateCount: number,
): number {
  const randomUnit = randomSource.nextUnit();
  if (!Number.isFinite(randomUnit) || randomUnit < 0 || randomUnit >= 1) {
    throw new InvalidPlayerQueueError(
      "queue random source must return a finite value in [0, 1)",
    );
  }
  return Math.floor(randomUnit * candidateCount);
}
