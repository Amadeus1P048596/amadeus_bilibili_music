import { describe, expect, it, vi } from "vitest";

import { HtmlAudioStreamRecoveryAdapter } from "../audioStreamRecovery";

describe("HtmlAudioStreamRecoveryAdapter", () => {
  it("waits for loadedmetadata before allowing an internal position restore", async () => {
    const audio = fakeAudio();
    const adapter = new HtmlAudioStreamRecoveryAdapter(audio.element);
    adapter.activateGeneration(1);

    const loaded = adapter.loadTemporaryUrlAndWaitForMetadata({
      generation: 1,
      url: "https://example.invalid/temporary-audio",
    });
    expect(audio.element.src).toBe("https://example.invalid/temporary-audio");
    expect(audio.element.load).toHaveBeenCalledTimes(1);

    audio.dispatch("loadedmetadata");
    await expect(loaded).resolves.toBe("loadedmetadata");
    expect(
      adapter.restoreInternalPositionMillis({
        generation: 1,
        positionMillis: 12_500,
      }),
    ).toBe("restored");
    expect(audio.element.currentTime).toBe(12.5);
    await expect(adapter.play({ generation: 1 })).resolves.toBe("playing");
  });

  it("cancels a pending metadata wait when a new generation starts", async () => {
    const audio = fakeAudio();
    const adapter = new HtmlAudioStreamRecoveryAdapter(audio.element);
    adapter.activateGeneration(1);
    const oldLoad = adapter.loadTemporaryUrlAndWaitForMetadata({
      generation: 1,
      url: "https://example.invalid/old",
    });

    adapter.activateGeneration(2);

    await expect(oldLoad).resolves.toBe("stale");
    expect(
      adapter.restoreInternalPositionMillis({
        generation: 1,
        positionMillis: 1_000,
      }),
    ).toBe("stale");
  });
});

function fakeAudio(): {
  readonly element: HTMLAudioElement;
  readonly dispatch: (name: "loadedmetadata" | "error") => void;
} {
  const listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();
  const value = {
    src: "",
    currentTime: 0,
    load: vi.fn(),
    play: vi.fn(async () => undefined),
    addEventListener: vi.fn(
      (name: string, listener: EventListenerOrEventListenerObject) => {
        const registered = listeners.get(name) ?? new Set();
        registered.add(listener);
        listeners.set(name, registered);
      },
    ),
    removeEventListener: vi.fn(
      (name: string, listener: EventListenerOrEventListenerObject) => {
        listeners.get(name)?.delete(listener);
      },
    ),
  };
  return {
    element: value as unknown as HTMLAudioElement,
    dispatch(name) {
      for (const listener of [...(listeners.get(name) ?? [])]) {
        if (typeof listener === "function") listener(new Event(name));
        else listener.handleEvent(new Event(name));
      }
    },
  };
}
