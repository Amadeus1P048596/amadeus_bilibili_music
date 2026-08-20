import { useCallback, useRef, useState } from "react";

import {
  executeRemotePlaylistImport,
  type RemotePlaylistImportExecutionResult,
  type RemotePlaylistImportProgress,
} from "../../application/remotePlaylistImportExecutor";
import type { Track } from "../../domain/track";
import type {
  RemoteImportPreviewFailure,
  RemoteImportPreviewPlan,
} from "./useRemoteImportPreview";

export type RemoteImportCommitState =
  | { readonly phase: "idle" }
  | {
      readonly phase: "running";
      readonly playlistId: string;
      readonly progress: RemotePlaylistImportProgress;
      readonly retrying: boolean;
    }
  | {
      readonly phase: "complete";
      readonly playlistId: string;
      readonly result: RemotePlaylistImportExecutionResult;
      readonly planningFailures: readonly RemoteImportPreviewFailure[];
    };

interface RemoteImportCommitPorts {
  readonly addTrackToPlaylist: (
    track: Track,
    playlistId: string,
  ) => Promise<boolean>;
  readonly retryPlanningFailures: (
    failures: readonly RemoteImportPreviewFailure[],
  ) => Promise<RemoteImportPreviewPlan>;
}

export class RemoteImportRetryPlanningError extends Error {
  constructor() {
    super("Failed to rebuild retryable remote import items");
    this.name = "RemoteImportRetryPlanningError";
  }
}

export function useRemoteImportCommit(ports: RemoteImportCommitPorts) {
  const [state, setState] = useState<RemoteImportCommitState>({ phase: "idle" });
  const portsRef = useRef(ports);
  const cancellationRef = useRef(false);
  const generationRef = useRef(0);
  portsRef.current = ports;

  const run = useCallback(
    async (
      tracks: readonly Track[],
      playlistId: string,
      retrying: boolean,
      generation: number,
    ): Promise<RemotePlaylistImportExecutionResult> => {
      setState({
        phase: "running",
        playlistId,
        progress: { completed: 0, total: tracks.length, pending: tracks.length, failures: 0 },
        retrying,
      });
      return executeRemotePlaylistImport(
        tracks,
        playlistId,
        { addTrackToPlaylist: portsRef.current.addTrackToPlaylist },
        {
          isCancellationRequested: () => cancellationRef.current,
        },
        (progress) => {
          if (generationRef.current !== generation) return;
          setState({ phase: "running", playlistId, progress, retrying });
        },
      );
    },
    [],
  );

  const start = useCallback(
    async (plan: RemoteImportPreviewPlan, playlistId: string) => {
      const generation = generationRef.current + 1;
      generationRef.current = generation;
      cancellationRef.current = false;
      const result = await run(
        plan.successes.map(({ track }) => track),
        playlistId,
        false,
        generation,
      );
      if (generationRef.current !== generation) return;
      setState({
        phase: "complete",
        playlistId,
        result,
        planningFailures: plan.failures,
      });
    },
    [run],
  );

  const retryFailures = useCallback(async () => {
    if (state.phase !== "complete") return;
    const previous = state;
    const generation = generationRef.current + 1;
    generationRef.current = generation;
    cancellationRef.current = false;
    setState({
      phase: "running",
      playlistId: previous.playlistId,
      progress: { completed: 0, total: previous.result.requestFailures.length, pending: previous.result.requestFailures.length, failures: 0 },
      retrying: true,
    });
    const retryablePlanningFailures = previous.planningFailures.filter(
      ({ category }) => category === "request_failed",
    );
    const retainedPlanningFailures = previous.planningFailures.filter(
      ({ category }) => category !== "request_failed",
    );

    let retriedPlan: RemoteImportPreviewPlan;
    try {
      retriedPlan = await portsRef.current.retryPlanningFailures(
        retryablePlanningFailures,
      );
    } catch {
      if (generationRef.current === generation) setState(previous);
      throw new RemoteImportRetryPlanningError();
    }
    if (generationRef.current !== generation) return;
    const retriedTracks = [
      ...previous.result.requestFailures.map(({ track }) => track),
      ...retriedPlan.successes.map(({ track }) => track),
    ];
    const retriedResult = await run(
      uniqueTracksBySource(retriedTracks),
      previous.playlistId,
      true,
      generation,
    );
    if (generationRef.current !== generation) return;
    setState({
      phase: "complete",
      playlistId: previous.playlistId,
      result: {
        added: [...previous.result.added, ...retriedResult.added],
        duplicates: [
          ...previous.result.duplicates,
          ...retriedResult.duplicates,
        ],
        requestFailures: retriedResult.requestFailures,
        cancelled: retriedResult.cancelled,
      },
      planningFailures: [
        ...retainedPlanningFailures,
        ...retriedPlan.failures,
      ],
    });
  }, [run, state]);

  const cancel = useCallback(() => {
    cancellationRef.current = true;
  }, []);

  const reset = useCallback(() => {
    generationRef.current += 1;
    cancellationRef.current = true;
    setState({ phase: "idle" });
  }, []);

  return { state, start, retryFailures, cancel, reset };
}

function uniqueTracksBySource(tracks: readonly Track[]): readonly Track[] {
  const seen = new Set<string>();
  return tracks.filter((track) => {
    const key = `${track.bvid}\u0000${track.cid}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
