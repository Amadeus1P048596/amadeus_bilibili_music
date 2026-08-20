import {
  replaceTrackInPlaylist,
  type MusicLibrary,
  type PlaylistEntryId,
  type PlaylistId,
} from "../domain/playlist";
import type { TrackId } from "../domain/track";

export interface ReplaceTrackApplicationState<
  PlaybackHistory,
  RecommendationFeedback,
> {
  readonly library: MusicLibrary;
  readonly playbackHistoryByTrackId: ReadonlyMap<TrackId, PlaybackHistory>;
  readonly recommendationFeedbackByTrackId: ReadonlyMap<
    TrackId,
    RecommendationFeedback
  >;
}

export function replaceTrackInCurrentPlaylist<
  PlaybackHistory,
  RecommendationFeedback,
>(
  state: ReplaceTrackApplicationState<
    PlaybackHistory,
    RecommendationFeedback
  >,
  input: {
    readonly playlistId: PlaylistId;
    readonly replacedEntryId: PlaylistEntryId;
    readonly replacementTrackId: TrackId;
    readonly replacementEntryId: PlaylistEntryId;
  },
): ReplaceTrackApplicationState<PlaybackHistory, RecommendationFeedback> {
  return {
    ...state,
    library: replaceTrackInPlaylist(state.library, input),
  };
}
