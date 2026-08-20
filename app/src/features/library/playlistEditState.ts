export interface PlaylistEditState {
  readonly playlistId: string;
  readonly originalEntryIds: readonly string[];
  readonly orderedEntryIds: readonly string[];
  readonly selectedEntryIds: ReadonlySet<string>;
  readonly removedEntryIds: ReadonlySet<string>;
  readonly grabbedEntryId: string | null;
}

export function createPlaylistEditState(
  playlistId: string,
  entryIds: readonly string[],
): PlaylistEditState {
  assertUniqueEntryIds(entryIds);
  return {
    playlistId,
    originalEntryIds: [...entryIds],
    orderedEntryIds: [...entryIds],
    selectedEntryIds: new Set(),
    removedEntryIds: new Set(),
    grabbedEntryId: null,
  };
}

export function togglePlaylistEditSelection(
  state: PlaylistEditState,
  entryId: string,
): PlaylistEditState {
  requireVisibleEntry(state, entryId);
  const selectedEntryIds = new Set(state.selectedEntryIds);
  if (selectedEntryIds.has(entryId)) selectedEntryIds.delete(entryId);
  else selectedEntryIds.add(entryId);
  return { ...state, selectedEntryIds };
}

export function stageSelectedPlaylistEntriesForRemoval(
  state: PlaylistEditState,
): PlaylistEditState {
  if (!state.selectedEntryIds.size) return state;
  const removedEntryIds = new Set(state.removedEntryIds);
  for (const entryId of state.selectedEntryIds) removedEntryIds.add(entryId);
  return {
    ...state,
    orderedEntryIds: state.orderedEntryIds.filter((entryId) => !removedEntryIds.has(entryId)),
    selectedEntryIds: new Set(),
    removedEntryIds,
    grabbedEntryId: null,
  };
}

export function movePlaylistEditEntry(
  state: PlaylistEditState,
  entryId: string,
  beforeEntryId: string | null,
): PlaylistEditState {
  requireVisibleEntry(state, entryId);
  if (beforeEntryId === entryId) return state;
  if (beforeEntryId !== null) requireVisibleEntry(state, beforeEntryId);
  const withoutMoved = state.orderedEntryIds.filter((candidate) => candidate !== entryId);
  const insertionIndex = beforeEntryId === null
    ? withoutMoved.length
    : withoutMoved.indexOf(beforeEntryId);
  const orderedEntryIds = [
    ...withoutMoved.slice(0, insertionIndex),
    entryId,
    ...withoutMoved.slice(insertionIndex),
  ];
  return sameOrder(state.orderedEntryIds, orderedEntryIds)
    ? state
    : { ...state, orderedEntryIds };
}

export function movePlaylistEditEntryByOffset(
  state: PlaylistEditState,
  entryId: string,
  offset: -1 | 1,
): PlaylistEditState {
  requireVisibleEntry(state, entryId);
  const index = state.orderedEntryIds.indexOf(entryId);
  const targetIndex = index + offset;
  if (targetIndex < 0 || targetIndex >= state.orderedEntryIds.length) return state;
  const orderedEntryIds = [...state.orderedEntryIds];
  orderedEntryIds.splice(index, 1);
  orderedEntryIds.splice(targetIndex, 0, entryId);
  return { ...state, orderedEntryIds };
}

export function setPlaylistEditGrabbedEntry(
  state: PlaylistEditState,
  entryId: string | null,
): PlaylistEditState {
  if (entryId !== null) requireVisibleEntry(state, entryId);
  return state.grabbedEntryId === entryId ? state : { ...state, grabbedEntryId: entryId };
}

export function playlistEditHasChanges(state: PlaylistEditState): boolean {
  return state.removedEntryIds.size > 0 || !sameOrder(
    state.originalEntryIds,
    state.orderedEntryIds,
  );
}

function requireVisibleEntry(state: PlaylistEditState, entryId: string): void {
  if (!state.orderedEntryIds.includes(entryId)) {
    throw new Error(`Playlist edit entry is not visible: ${entryId}`);
  }
}

function assertUniqueEntryIds(entryIds: readonly string[]): void {
  if (new Set(entryIds).size !== entryIds.length) {
    throw new Error("Playlist edit entry ids must be unique");
  }
}

function sameOrder(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}
