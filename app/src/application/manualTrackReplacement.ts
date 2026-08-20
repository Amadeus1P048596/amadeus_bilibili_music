import {
  replaceTrackInAggregate,
  type MusicLibraryAggregate,
} from "./musicLibraryAggregate";
import {
  replaceTrackInCurrentPlaylist,
  type ReplaceTrackApplicationState,
} from "./replaceTrackInCurrentPlaylist";
import type { PlaylistEntryId, PlaylistId } from "../domain/playlist";
import type { Track } from "../domain/track";

export interface UserSelectedBilibiliSource {
  readonly selectionKind: "user_selected";
  readonly bvid: string;
  readonly cid: string;
}

export interface ManualTrackReplacementState<
  PlaybackHistory,
  RecommendationFeedback,
> {
  readonly aggregate: MusicLibraryAggregate;
  readonly playbackHistoryByTrackId: ReplaceTrackApplicationState<
    PlaybackHistory,
    RecommendationFeedback
  >["playbackHistoryByTrackId"];
  readonly recommendationFeedbackByTrackId: ReplaceTrackApplicationState<
    PlaybackHistory,
    RecommendationFeedback
  >["recommendationFeedbackByTrackId"];
}

export class InvalidManualTrackReplacementSelectionError extends Error {
  constructor(readonly reason: "missing_source" | "source_mismatch") {
    super(`Invalid manual track replacement selection: ${reason}`);
    this.name = "InvalidManualTrackReplacementSelectionError";
  }
}

export class ManualTrackReplacementInvariantError extends Error {
  constructor() {
    super("Manual track replacement did not create the requested playlist entry");
    this.name = "ManualTrackReplacementInvariantError";
  }
}

export class LikedPlaylistTrackReplacementNotAllowedError extends Error {
  constructor() {
    super("A replacement Track cannot inherit membership in the liked playlist");
    this.name = "LikedPlaylistTrackReplacementNotAllowedError";
  }
}

export function applyUserSelectedTrackReplacement<
  PlaybackHistory,
  RecommendationFeedback,
>(
  state: ManualTrackReplacementState<
    PlaybackHistory,
    RecommendationFeedback
  >,
  input: {
    readonly playlistId: PlaylistId;
    readonly replacedEntryId: PlaylistEntryId;
    readonly replacementEntryId: PlaylistEntryId;
    readonly selectedSource: UserSelectedBilibiliSource;
    readonly replacementTrack: Track;
  },
): ManualTrackReplacementState<PlaybackHistory, RecommendationFeedback> {
  const targetPlaylist = state.aggregate.library.playlists.find(
    ({ id }) => id === input.playlistId,
  );
  if (targetPlaylist?.kind === "liked") {
    throw new LikedPlaylistTrackReplacementNotAllowedError();
  }
  assertSelectedSource(input.selectedSource, input.replacementTrack);
  const replacedAggregate = replaceTrackInAggregate(state.aggregate, {
    playlistId: input.playlistId,
    replacedEntryId: input.replacedEntryId,
    replacementEntryId: input.replacementEntryId,
    replacementTrack: input.replacementTrack,
  });
  if (replacedAggregate === state.aggregate) return state;

  const replacementEntry = replacedAggregate.library.entries.find(
    (entry) =>
      entry.playlistId === input.playlistId &&
      entry.id === input.replacementEntryId,
  );
  if (!replacementEntry) throw new ManualTrackReplacementInvariantError();

  const isolatedReplacement = replaceTrackInCurrentPlaylist(
    {
      library: state.aggregate.library,
      playbackHistoryByTrackId: state.playbackHistoryByTrackId,
      recommendationFeedbackByTrackId: state.recommendationFeedbackByTrackId,
    },
    {
      playlistId: input.playlistId,
      replacedEntryId: input.replacedEntryId,
      replacementTrackId: replacementEntry.trackId,
      replacementEntryId: input.replacementEntryId,
    },
  );

  return {
    aggregate: {
      ...replacedAggregate,
      library: isolatedReplacement.library,
    },
    playbackHistoryByTrackId: isolatedReplacement.playbackHistoryByTrackId,
    recommendationFeedbackByTrackId:
      isolatedReplacement.recommendationFeedbackByTrackId,
  };
}

function assertSelectedSource(
  selection: UserSelectedBilibiliSource,
  replacementTrack: Track,
): void {
  if (!selection.bvid.trim() || !selection.cid.trim()) {
    throw new InvalidManualTrackReplacementSelectionError("missing_source");
  }
  if (
    selection.selectionKind !== "user_selected" ||
    selection.bvid !== replacementTrack.bvid ||
    selection.cid !== replacementTrack.cid
  ) {
    throw new InvalidManualTrackReplacementSelectionError("source_mismatch");
  }
}
