import { describe, expect, it, vi } from "vitest";

import {
  applySystemPlayerControl,
  configureSystemMenuBarPlayer,
  getSystemPlayerState,
  parseSystemPlayerStateUpdate,
  parseSystemPlayerControlEvent,
  subscribeToSystemPlayerControls,
  subscribeToSystemPlayerState,
  sendSystemPlayerControl,
  SYSTEM_PLAYER_CONTROL_EVENT,
  SystemPlayerControlContractError,
  SystemMediaControlsCommandError,
  SystemMediaControlsContractError,
  SystemMediaControlsProtocolError,
  type ListenForSystemPlayerControl,
  updateSystemPlayerState,
} from "../systemControls";

describe("system player controls", () => {
  it.each(["previous", "play", "pause", "toggle_playback", "next"] as const)(
    "accepts the Rust %s event contract",
    (control) => {
      expect(parseSystemPlayerControlEvent({ control })).toEqual({ control });
    },
  );

  it("rejects extra or unknown fields without echoing their contents", () => {
    const marker = "secret-must-not-be-echoed";

    for (const payload of [
      { control: "seek" },
      { control: "previous", secret: marker },
    ]) {
      const error = (() => {
        try {
          parseSystemPlayerControlEvent(payload);
        } catch (value) {
          return value;
        }
      })();
      expect(error).toBeInstanceOf(SystemPlayerControlContractError);
      expect((error as Error).message).not.toContain(marker);
    }
  });

  it("subscribes to the single shared event and exposes only the typed control", async () => {
    let emitPayload: ((payload: unknown) => void) | undefined;
    let subscribedEventName: string | undefined;
    const unlisten = vi.fn();
    const listenForControl: ListenForSystemPlayerControl = async (
      eventName,
      handler,
    ) => {
      subscribedEventName = eventName;
      emitPayload = handler;
      return unlisten;
    };
    const onControl = vi.fn();

    const returnedUnlisten = await subscribeToSystemPlayerControls(
      onControl,
      vi.fn(),
      listenForControl,
    );
    if (!emitPayload) throw new Error("test listener was not registered");
    emitPayload({ control: "next" });

    expect(subscribedEventName).toBe(SYSTEM_PLAYER_CONTROL_EVENT);
    expect(onControl).toHaveBeenCalledWith("next");
    expect(returnedUnlisten).toBe(unlisten);
  });

  it("reports an invalid runtime event without calling the player", async () => {
    let emitPayload: ((payload: unknown) => void) | undefined;
    const unlisten: () => void = vi.fn();
    const listenForControl: ListenForSystemPlayerControl = async (
      _eventName,
      handler,
    ) => {
      emitPayload = handler;
      return unlisten;
    };
    const onControl = vi.fn();
    const onContractError = vi.fn();

    await subscribeToSystemPlayerControls(
      onControl,
      onContractError,
      listenForControl,
    );
    if (!emitPayload) throw new Error("test listener was not registered");
    emitPayload({ control: "seek" });

    expect(onControl).not.toHaveBeenCalled();
    expect(onContractError).toHaveBeenCalledWith(
      expect.any(SystemPlayerControlContractError),
    );
  });

  it("routes controls through the player update port without storing player state", () => {
    const player = {
      previousTrack: vi.fn(),
      play: vi.fn(),
      pause: vi.fn(),
      togglePlayback: vi.fn(),
      nextTrack: vi.fn(),
    };

    applySystemPlayerControl("previous", player);
    applySystemPlayerControl("play", player);
    applySystemPlayerControl("pause", player);
    applySystemPlayerControl("toggle_playback", player);
    applySystemPlayerControl("next", player);

    expect(player.previousTrack).toHaveBeenCalledOnce();
    expect(player.play).toHaveBeenCalledOnce();
    expect(player.pause).toHaveBeenCalledOnce();
    expect(player.togglePlayback).toHaveBeenCalledOnce();
    expect(player.nextTrack).toHaveBeenCalledOnce();
  });

  it("updates native metadata and playback without a seek position", async () => {
    const invoke = vi.fn().mockResolvedValue({ updated: true });
    const update = {
      metadata: {
        title: "Song",
        artist: "Artist",
        album: "Album",
        durationMillis: 180_000,
      },
      playbackState: "playing" as const,
    };

    await updateSystemPlayerState(update, invoke);

    expect(invoke).toHaveBeenCalledWith("system_player_update_state", {
      update,
    });
    expect(JSON.stringify(invoke.mock.calls)).not.toContain("positionMillis");
  });

  it("rejects seek/progress and extra metadata fields before invoke", async () => {
    const invoke = vi.fn();
    const invalid = {
      metadata: {
        title: "Song",
        artist: "Artist",
        album: null,
        durationMillis: 1,
      },
      playbackState: "playing",
      positionMillis: 1,
    };

    expect(() => parseSystemPlayerStateUpdate(invalid)).toThrow(
      SystemMediaControlsContractError,
    );
    await expect(
      updateSystemPlayerState(invalid as never, invoke),
    ).rejects.toBeInstanceOf(SystemMediaControlsContractError);
    expect(invoke).not.toHaveBeenCalled();
  });

  it("preserves typed native errors and rejects malformed error payloads", async () => {
    const unavailable = vi.fn().mockRejectedValue({
      kind: "capability_unavailable",
    });
    const malformed = vi.fn().mockRejectedValue({
      kind: "native_update_failed",
      operation: "set_metadata",
      secret: "must-not-cross",
    });
    const update = { metadata: null, playbackState: "stopped" as const };

    await expect(updateSystemPlayerState(update, unavailable)).rejects.toBeInstanceOf(
      SystemMediaControlsCommandError,
    );
    const error = await updateSystemPlayerState(update, malformed).catch(
      (value) => value,
    );
    expect(error).toBeInstanceOf(SystemMediaControlsProtocolError);
    expect(String(error)).not.toContain("must-not-cross");
  });

  it("configures the explicit menu bar mode and reduced-motion state", async () => {
    const invoke = vi.fn().mockResolvedValue({ updated: true });
    await configureSystemMenuBarPlayer(
      { mode: "resident", reduceMotion: true },
      invoke,
    );
    expect(invoke).toHaveBeenCalledWith("system_player_configure_menu_bar", {
      configuration: { mode: "resident", reduceMotion: true },
    });
  });

  it("reads and subscribes to the shared now-playing state", async () => {
    const update = {
      metadata: {
        title: "Song",
        artist: "Artist",
        album: null,
        durationMillis: 123,
      },
      playbackState: "paused" as const,
    };
    const invoke = vi.fn().mockResolvedValue(update);
    await expect(getSystemPlayerState(invoke)).resolves.toEqual(update);

    let emitPayload: ((payload: unknown) => void) | undefined;
    const onState = vi.fn();
    await subscribeToSystemPlayerState(
      onState,
      vi.fn(),
      async (_eventName, handler) => {
        emitPayload = handler;
        const unlisten: () => void = vi.fn();
        return unlisten;
      },
    );
    if (!emitPayload) throw new Error("test state listener was not registered");
    emitPayload(update);
    expect(onState).toHaveBeenCalledWith(update);
  });

  it("sends a typed control from the mini player without storing state", async () => {
    const invoke = vi.fn().mockResolvedValue({ emitted: true });
    await sendSystemPlayerControl("next", invoke);
    expect(invoke).toHaveBeenCalledWith("system_player_control", {
      control: "next",
    });
  });
});
