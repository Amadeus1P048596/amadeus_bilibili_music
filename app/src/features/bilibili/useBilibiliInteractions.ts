import { useCallback, useRef, useState } from "react";

import {
  bilibiliBridge,
  type CoinVideoRequest,
  type SetUploaderFollowRequest,
  type SetVideoLikeRequest,
  type UploaderFollowResult,
  type VideoCoinResult,
  type VideoLikeResult,
} from "../../infrastructure/bilibili";
import {
  type ActionableError,
  presentBilibiliWriteError,
} from "./errorPresentation";

export type BilibiliInteractionOperation =
  | "video_like"
  | "video_coin"
  | "uploader_follow";

export type BilibiliInteractionResult =
  | { readonly operation: "video_like"; readonly result: VideoLikeResult }
  | { readonly operation: "video_coin"; readonly result: VideoCoinResult }
  | { readonly operation: "uploader_follow"; readonly result: UploaderFollowResult };

export type BilibiliInteractionState =
  | { readonly phase: "idle" }
  | {
      readonly phase: "submitting";
      readonly operation: BilibiliInteractionOperation;
      readonly target: string;
    }
  | { readonly phase: "success"; readonly receipt: BilibiliInteractionResult }
  | {
      readonly phase: "error";
      readonly operation: BilibiliInteractionOperation;
      readonly error: ActionableError;
    };

export interface BilibiliInteractionGateway {
  setVideoLike(request: SetVideoLikeRequest): Promise<VideoLikeResult>;
  coinVideo(request: CoinVideoRequest): Promise<VideoCoinResult>;
  setUploaderFollow(request: SetUploaderFollowRequest): Promise<UploaderFollowResult>;
}

export function useBilibiliInteractions(
  gateway: BilibiliInteractionGateway = bilibiliBridge,
) {
  const [state, setState] = useState<BilibiliInteractionState>({ phase: "idle" });
  const inFlight = useRef(false);
  const generation = useRef(0);

  const execute = useCallback(
    async <TResult,>(
      operation: BilibiliInteractionOperation,
      target: string,
      request: () => Promise<TResult>,
      receipt: (result: TResult) => BilibiliInteractionResult,
    ): Promise<TResult> => {
      if (inFlight.current) {
        throw new Error("A Bilibili interaction is already in progress");
      }
      inFlight.current = true;
      const requestGeneration = generation.current + 1;
      generation.current = requestGeneration;
      setState({ phase: "submitting", operation, target });
      try {
        const result = await request();
        if (generation.current === requestGeneration) {
          setState({ phase: "success", receipt: receipt(result) });
        }
        return result;
      } catch (error) {
        if (generation.current === requestGeneration) {
          setState({
            phase: "error",
            operation,
            error: presentBilibiliWriteError(error),
          });
        }
        throw error;
      } finally {
        inFlight.current = false;
      }
    },
    [],
  );

  const setVideoLike = useCallback(
    (request: SetVideoLikeRequest): Promise<VideoLikeResult> =>
      execute(
        "video_like",
        request.bvid,
        () => gateway.setVideoLike(request),
        (result) => ({ operation: "video_like", result }),
      ),
    [execute, gateway],
  );

  const coinVideo = useCallback(
    (request: CoinVideoRequest): Promise<VideoCoinResult> =>
      execute(
        "video_coin",
        request.bvid,
        () => gateway.coinVideo(request),
        (result) => ({ operation: "video_coin", result }),
      ),
    [execute, gateway],
  );

  const setUploaderFollow = useCallback(
    (request: SetUploaderFollowRequest): Promise<UploaderFollowResult> =>
      execute(
        "uploader_follow",
        String(request.uploaderMid),
        () => gateway.setUploaderFollow(request),
        (result) => ({ operation: "uploader_follow", result }),
      ),
    [execute, gateway],
  );

  const reset = useCallback(() => {
    generation.current += 1;
    setState({ phase: "idle" });
  }, []);

  return { state, setVideoLike, coinVideo, setUploaderFollow, reset };
}
