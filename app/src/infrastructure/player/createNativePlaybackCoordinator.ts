import { NativePlaybackCoordinator } from "../../application/nativePlaybackCoordinator";
import { bilibiliBridge } from "../bilibili";
import { selectPreferredAudioStream } from "./audioQualityPreference";
import { nativePlaybackBridge } from "./nativePlayback";

/** Wires application playback semantics to the concrete Tauri bridges. */
export function createNativePlaybackCoordinator(): NativePlaybackCoordinator {
  return new NativePlaybackCoordinator(
    bilibiliBridge,
    nativePlaybackBridge,
    selectPreferredAudioStream,
  );
}
