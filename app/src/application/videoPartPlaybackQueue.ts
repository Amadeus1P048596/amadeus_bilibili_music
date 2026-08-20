import {
  createPlayerQueue,
  type PlayerQueueState,
} from "./playerQueue";

export interface VideoPartQueueEntry<TVideo, TPage> {
  readonly id: string;
  readonly video: TVideo;
  readonly page: TPage;
}

export interface VideoPartPlaybackQueue<TVideo, TPage> {
  readonly entries: readonly VideoPartQueueEntry<TVideo, TPage>[];
  readonly state: PlayerQueueState<string>;
}

export function videoPartQueueEntryId(bvid: string, cid: number): string {
  return `bilibili-part:${bvid}:${cid}`;
}

export function appendVideoPartsToPlaybackQueue<TVideo, TPage>(
  existingEntries: readonly VideoPartQueueEntry<TVideo, TPage>[],
  additions: readonly VideoPartQueueEntry<TVideo, TPage>[],
  selectedEntryId: string,
): VideoPartPlaybackQueue<TVideo, TPage> {
  const entries: VideoPartQueueEntry<TVideo, TPage>[] = [];
  const seenIds = new Set<string>();

  for (const entry of [...existingEntries, ...additions]) {
    if (seenIds.has(entry.id)) continue;
    seenIds.add(entry.id);
    entries.push(entry);
  }

  if (!seenIds.has(selectedEntryId)) {
    throw new Error("selected video part must be present in the playback queue");
  }

  return {
    entries,
    state: createPlayerQueue(
      entries.map(({ id }) => id),
      selectedEntryId,
    ),
  };
}

export function appendVideoPartsKeepingCurrent<TVideo, TPage>(
  queue: VideoPartPlaybackQueue<TVideo, TPage>,
  additions: readonly VideoPartQueueEntry<TVideo, TPage>[],
): VideoPartPlaybackQueue<TVideo, TPage> {
  const currentId = queue.state.trackIds[queue.state.currentIndex];
  if (!currentId) throw new Error("playback queue current entry is missing");
  return appendVideoPartsToPlaybackQueue(queue.entries, additions, currentId);
}

export function insertVideoPartsNext<TVideo, TPage>(
  queue: VideoPartPlaybackQueue<TVideo, TPage>,
  additions: readonly VideoPartQueueEntry<TVideo, TPage>[],
): VideoPartPlaybackQueue<TVideo, TPage> {
  const currentId = queue.state.trackIds[queue.state.currentIndex];
  if (!currentId) throw new Error("playback queue current entry is missing");
  const additionIds = new Set(additions.map(({ id }) => id));
  const retained = queue.entries.filter(({ id }) => !additionIds.has(id));
  const currentIndex = retained.findIndex(({ id }) => id === currentId);
  if (currentIndex < 0) throw new Error("playback queue current entry is missing");
  const entries = [
    ...retained.slice(0, currentIndex + 1),
    ...additions.filter(({ id }, index, all) => all.findIndex((entry) => entry.id === id) === index),
    ...retained.slice(currentIndex + 1),
  ];
  return appendVideoPartsToPlaybackQueue([], entries, currentId);
}
