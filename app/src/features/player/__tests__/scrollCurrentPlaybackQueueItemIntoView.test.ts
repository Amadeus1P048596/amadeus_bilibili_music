// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";

import { scrollCurrentPlaybackQueueItemIntoView } from "../scrollCurrentPlaybackQueueItemIntoView";

describe("scrollCurrentPlaybackQueueItemIntoView", () => {
  it("centers the current queue item without moving focus to it", () => {
    const panel = document.createElement("div");
    panel.tabIndex = -1;
    const previous = document.createElement("button");
    previous.className = "queue-track-item";
    const current = document.createElement("button");
    current.className = "queue-track-item";
    current.setAttribute("aria-current", "true");
    const next = document.createElement("button");
    next.className = "queue-track-item";
    panel.append(previous, current, next);
    document.body.append(panel);
    panel.focus();
    const scrollIntoView = vi.fn();
    Object.defineProperty(current, "scrollIntoView", {
      configurable: true,
      value: scrollIntoView,
    });

    scrollCurrentPlaybackQueueItemIntoView(panel);

    expect(scrollIntoView).toHaveBeenCalledWith({
      behavior: "auto",
      block: "center",
      inline: "nearest",
    });
    expect(document.activeElement).toBe(panel);
  });

  it("does nothing when the queue has no current item", () => {
    const panel = document.createElement("div");
    const item = document.createElement("button");
    item.className = "queue-track-item";
    const scrollIntoView = vi.fn();
    Object.defineProperty(item, "scrollIntoView", {
      configurable: true,
      value: scrollIntoView,
    });
    panel.append(item);

    scrollCurrentPlaybackQueueItemIntoView(panel);

    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});
