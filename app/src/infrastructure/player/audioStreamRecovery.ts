import {
  AudioStreamRecoveryController,
  type AudioStreamRecoveryAdapter,
} from "../../application/audioStreamRecoveryController";
import { bilibiliBridge } from "../bilibili/bridge";
import type { AudioPlaybackInfo, AudioStream } from "../bilibili/types";

export class HtmlAudioRecoveryLoadError extends Error {
  constructor() {
    super("Temporary audio URL failed before loadedmetadata");
    this.name = "HtmlAudioRecoveryLoadError";
  }
}

export class HtmlAudioStreamRecoveryAdapter
  implements AudioStreamRecoveryAdapter
{
  private activeGeneration = 0;
  private cancelPendingLoad: (() => void) | null = null;

  constructor(private readonly audio: HTMLAudioElement) {}

  activateGeneration(generation: number): void {
    this.activeGeneration = generation;
    this.cancelPendingLoad?.();
    this.cancelPendingLoad = null;
  }

  loadTemporaryUrlAndWaitForMetadata(request: {
    readonly generation: number;
    readonly url: string;
  }): Promise<"loadedmetadata" | "stale"> {
    if (request.generation !== this.activeGeneration) {
      return Promise.resolve("stale");
    }
    this.cancelPendingLoad?.();
    return new Promise((resolve, reject) => {
      let settled = false;
      const cleanup = () => {
        this.audio.removeEventListener("loadedmetadata", onLoadedMetadata);
        this.audio.removeEventListener("error", onError);
        if (this.cancelPendingLoad === cancel) {
          this.cancelPendingLoad = null;
        }
      };
      const finish = (result: "loadedmetadata" | "stale") => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(result);
      };
      const cancel = () => finish("stale");
      const onLoadedMetadata = () => finish(
        request.generation === this.activeGeneration
          ? "loadedmetadata"
          : "stale",
      );
      const onError = () => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new HtmlAudioRecoveryLoadError());
      };
      this.cancelPendingLoad = cancel;
      this.audio.addEventListener("loadedmetadata", onLoadedMetadata, {
        once: true,
      });
      this.audio.addEventListener("error", onError, { once: true });
      this.audio.src = request.url;
      this.audio.load();
    });
  }

  restoreInternalPositionMillis(request: {
    readonly generation: number;
    readonly positionMillis: number;
  }): "restored" | "stale" {
    if (request.generation !== this.activeGeneration) return "stale";
    this.audio.currentTime = request.positionMillis / 1_000;
    return "restored";
  }

  async play(request: {
    readonly generation: number;
  }): Promise<"playing" | "stale"> {
    if (request.generation !== this.activeGeneration) return "stale";
    await this.audio.play();
    return request.generation === this.activeGeneration ? "playing" : "stale";
  }
}

export function createBilibiliAudioStreamRecoveryController(
  audio: HTMLAudioElement,
  selectStream: (playback: AudioPlaybackInfo) => AudioStream = (playback) => playback.streams[0],
): AudioStreamRecoveryController {
  return new AudioStreamRecoveryController(
    {
      async resolveAudio(request) {
        const playback = await bilibiliBridge.resolveAudio(request);
        const selected = selectStream(playback);
        return { ...playback, streams: selected ? [selected] : [] };
      },
    },
    new HtmlAudioStreamRecoveryAdapter(audio),
  );
}
