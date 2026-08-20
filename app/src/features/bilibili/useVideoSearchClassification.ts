import { useEffect, useMemo, useRef, useState } from "react";
import {
  classifyVideoSearchResult,
  type ClassifiedSearchAlbum,
  type ClassifiedSearchSong,
} from "../../application/searchResultClassification";
import {
  bilibiliBridge,
  type VideoContextResult,
  type VideoSearchItem,
} from "../../infrastructure/bilibili";

const CLASSIFICATION_CONCURRENCY = 4;

type ClassificationRecord =
  | { readonly video: VideoSearchItem; readonly phase: "loading" }
  | {
      readonly video: VideoSearchItem;
      readonly phase: "success";
      readonly songs: readonly ClassifiedSearchSong[];
      readonly album: ClassifiedSearchAlbum | null;
      readonly context: VideoContextResult;
    }
  | { readonly video: VideoSearchItem; readonly phase: "error" };

export interface VideoSearchClassificationState {
  readonly records: readonly ClassificationRecord[];
  readonly songs: readonly ClassifiedSearchSong[];
  readonly albums: readonly ClassifiedSearchAlbum[];
  readonly seasonContexts: readonly VideoContextResult[];
  readonly failedVideos: readonly VideoSearchItem[];
  readonly completedCount: number;
  readonly totalCount: number;
}

export function useVideoSearchClassification(input: {
  readonly query: string;
  readonly page: number;
  readonly videos: readonly VideoSearchItem[];
}) {
  const generationRef = useRef(0);
  const inputRef = useRef(input);
  inputRef.current = input;
  const [records, setRecords] = useState<readonly ClassificationRecord[]>([]);
  const inputKey = `${input.page}\u0000${input.query}\u0000${input.videos.map(({ bvid }) => bvid).join("\u0001")}`;

  useEffect(() => {
    const generation = generationRef.current + 1;
    generationRef.current = generation;
    const uniqueVideos = input.videos.filter(
      (video, index) => input.videos.findIndex(({ bvid }) => bvid === video.bvid) === index,
    );
    setRecords(uniqueVideos.map((video) => ({ video, phase: "loading" })));
    let nextIndex = 0;

    const worker = async () => {
      while (nextIndex < uniqueVideos.length) {
        const index = nextIndex;
        nextIndex += 1;
        await classifyOne(uniqueVideos[index], input.query, generation);
      }
    };
    void Promise.all(
      Array.from(
        { length: Math.min(CLASSIFICATION_CONCURRENCY, uniqueVideos.length) },
        worker,
      ),
    );
    return () => {
      if (generationRef.current === generation) generationRef.current += 1;
    };
  }, [inputKey]);

  const classifyOne = async (
    video: VideoSearchItem,
    query: string,
    generation: number,
  ) => {
    try {
      const context = await bilibiliBridge.getVideoContext({ bvid: video.bvid });
      if (generationRef.current !== generation) return;
      const classified = classifyVideoSearchResult(video, context.pages, query);
      setRecords((current) => current.map((record) =>
        record.video.bvid === video.bvid
          ? { video, phase: "success", ...classified, context }
          : record,
      ));
    } catch {
      if (generationRef.current !== generation) return;
      setRecords((current) => current.map((record) =>
        record.video.bvid === video.bvid
          ? { video, phase: "error" }
          : record,
      ));
    }
  };

  const retry = async (video: VideoSearchItem) => {
    const generation = generationRef.current;
    const currentInput = inputRef.current;
    if (!currentInput.videos.some(({ bvid }) => bvid === video.bvid)) return;
    setRecords((current) => current.map((record) =>
      record.video.bvid === video.bvid
        ? { video, phase: "loading" }
        : record,
    ));
    await classifyOne(video, currentInput.query, generation);
  };

  const state = useMemo<VideoSearchClassificationState>(() => ({
    records,
    songs: records.flatMap((record) =>
      record.phase === "success" ? record.songs : [],
    ),
    albums: records.flatMap((record) =>
      record.phase === "success" && record.album ? [record.album] : [],
    ),
    seasonContexts: records.flatMap((record) =>
      record.phase === "success" && record.context.season ? [record.context] : [],
    ).filter((context, index, all) => all.findIndex((candidate) => candidate.season?.id === context.season?.id) === index),
    failedVideos: records.flatMap((record) =>
      record.phase === "error" ? [record.video] : [],
    ),
    completedCount: records.filter(({ phase }) => phase !== "loading").length,
    totalCount: records.length,
  }), [records]);

  return { state, retry };
}
