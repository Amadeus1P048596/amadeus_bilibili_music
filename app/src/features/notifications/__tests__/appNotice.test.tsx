// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  APP_NOTICE_AUTO_DISMISS_MILLIS,
  appNotice,
} from "../appNotice";
import { useAutoDismissAppNotice } from "../useAutoDismissAppNotice";

const content = {
  title: "提醒标题",
  detail: "提醒详情",
  action: "后续动作",
};

describe("app notice auto dismissal", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ["success", APP_NOTICE_AUTO_DISMISS_MILLIS.success],
    ["info", APP_NOTICE_AUTO_DISMISS_MILLIS.info],
    ["warning", APP_NOTICE_AUTO_DISMISS_MILLIS.warning],
  ] as const)("dismisses %s notices after the level duration", (level, duration) => {
    vi.useFakeTimers();
    const dismiss = vi.fn();
    renderHook(() => useAutoDismissAppNotice(appNotice(level, content), dismiss));

    act(() => vi.advanceTimersByTime(duration - 1));
    expect(dismiss).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(dismiss).toHaveBeenCalledTimes(1);
  });

  it("keeps errors visible until the user dismisses them", () => {
    vi.useFakeTimers();
    const dismiss = vi.fn();
    renderHook(() => useAutoDismissAppNotice(appNotice("error", content), dismiss));

    act(() => vi.advanceTimersByTime(60_000));
    expect(dismiss).not.toHaveBeenCalled();
  });

  it("restarts the timer when a newer notice replaces the current one", () => {
    vi.useFakeTimers();
    const dismiss = vi.fn();
    const first = appNotice("info", { ...content, title: "第一条" });
    const second = appNotice("info", { ...content, title: "第二条" });
    const { rerender } = renderHook(
      ({ notice }) => useAutoDismissAppNotice(notice, dismiss),
      { initialProps: { notice: first } },
    );

    act(() => vi.advanceTimersByTime(APP_NOTICE_AUTO_DISMISS_MILLIS.info - 1));
    rerender({ notice: second });
    act(() => vi.advanceTimersByTime(APP_NOTICE_AUTO_DISMISS_MILLIS.info - 1));
    expect(dismiss).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(dismiss).toHaveBeenCalledTimes(1);
  });
});
