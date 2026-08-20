// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VideoPartSelectionDialog } from "../VideoPartSelectionDialog";

afterEach(cleanup);

const video = {
  bvid: "BV1gq4y167mq",
  aid: 1,
  title: "多分 P 音乐合集",
  uploaderName: "测试 UP 主",
  uploaderMid: 2,
  durationText: "10:00",
  coverUrl: "",
  description: "",
  publishedAt: 0,
};

const pages = [
  {
    cid: 101,
    page: 1,
    part: "第一首",
    durationSeconds: 125,
    dimension: { width: 1920, height: 1080, rotate: 0 },
  },
  {
    cid: 102,
    page: 2,
    part: "第二首",
    durationSeconds: 186,
    dimension: { width: 1920, height: 1080, rotate: 0 },
  },
] as const;

describe("VideoPartSelectionDialog", () => {
  it("offers play-all first and sends a concrete part immediately", () => {
    const onPlayAll = vi.fn();
    const onPlayPart = vi.fn();
    render(
      <VideoPartSelectionDialog
        video={video}
        pages={pages}
        busyCid={null}
        onPlayAll={onPlayAll}
        onPlayPart={onPlayPart}
        onClose={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /播放所有分 P/ }));
    expect(onPlayAll).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole("button", { name: "播放 P2 第二首" }));
    expect(onPlayPart).toHaveBeenCalledWith(pages[1]);
    expect(screen.getByText("03:06")).not.toBeNull();
  });

  it("closes from the backdrop but not from the dialog surface", () => {
    const onClose = vi.fn();
    const { container } = render(
      <VideoPartSelectionDialog
        video={video}
        pages={pages}
        busyCid={null}
        onPlayAll={vi.fn()}
        onPlayPart={vi.fn()}
        onClose={onClose}
      />,
    );
    const backdrop = container.querySelector(".video-part-page-dialog");
    screen.getByRole("dialog");
    const surface = container.querySelector(".video-part-page");
    expect(backdrop).not.toBeNull();
    expect(surface).not.toBeNull();

    fireEvent.pointerDown(surface!);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.pointerDown(backdrop!);
    expect(onClose).toHaveBeenCalledOnce();
  });
});
