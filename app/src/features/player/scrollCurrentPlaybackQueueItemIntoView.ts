const CURRENT_PLAYBACK_QUEUE_ITEM_SELECTOR =
  '.queue-track-item[aria-current="true"]';

export function scrollCurrentPlaybackQueueItemIntoView(
  queuePanel: HTMLElement,
): void {
  queuePanel
    .querySelector<HTMLElement>(CURRENT_PLAYBACK_QUEUE_ITEM_SELECTOR)
    ?.scrollIntoView({
      behavior: "auto",
      block: "center",
      inline: "nearest",
    });
}
