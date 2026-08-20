import { useEffect, useRef } from "react";
import type { VideoPage, VideoSearchItem } from "../../infrastructure/bilibili";

interface VideoPartSelectionDialogProps {
  readonly video: VideoSearchItem;
  readonly pages: readonly Pick<VideoPage, "cid" | "page" | "part" | "durationSeconds">[];
  readonly busyCid: number | "all" | null;
  readonly onPlayAll: () => void;
  readonly onPlayPart: (page: Pick<VideoPage, "cid" | "page" | "part" | "durationSeconds">) => void;
  readonly onClose: () => void;
}

function formatPartDuration(durationSeconds: number): string {
  const minutes = Math.floor(durationSeconds / 60);
  const seconds = durationSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function VideoPartSelectionDialog({
  video,
  pages,
  busyCid,
  onPlayAll,
  onPlayPart,
  onClose,
}: VideoPartSelectionDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    return () => {
      if (dialog.open && typeof dialog.close === "function") dialog.close();
    };
  }, []);
  const requestClose = () => {
    const dialog = dialogRef.current;
    if (dialog?.open && typeof dialog.close === "function") dialog.close();
    else onClose();
  };
  return (
    <dialog
      ref={dialogRef}
      className="video-part-page-dialog"
      aria-labelledby="video-part-page-title"
      onClose={onClose}
      onCancel={(event) => {
        event.preventDefault();
        requestClose();
      }}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) requestClose();
      }}
    >
      <section
        className="video-part-page"
      >
        <header className="video-part-page-header">
          <button className="video-part-back" type="button" onClick={requestClose} autoFocus>
            <span aria-hidden="true">←</span> 返回
          </button>
          <div>
            <span className="section-kicker">多分 P · {pages.length} 首</span>
            <h1 id="video-part-page-title">{video.title}</h1>
            <p>{video.uploaderName}</p>
          </div>
          <button
            className="video-part-play-all"
            type="button"
            disabled={busyCid !== null}
            onClick={onPlayAll}
          >
            <span className="video-part-play-icon" aria-hidden="true">▶</span>
            <span>
              <strong>{busyCid === "all" ? "正在准备第一首…" : "播放所有分 P"}</strong>
              <small>按原顺序建立当前队列</small>
            </span>
          </button>
        </header>

        <div className="video-part-page-list-heading" aria-hidden="true">
          <span>章节</span><span>曲目</span><span>时长</span><span>播放</span>
        </div>
        <ol className="video-part-page-list">
          {pages.map((page) => {
            const isBusy = busyCid === page.cid;
            return (
              <li key={page.cid}>
                <button
                  type="button"
                  disabled={busyCid !== null}
                  onClick={() => onPlayPart(page)}
                  aria-label={`播放 P${page.page} ${page.part || "未命名分 P"}`}
                >
                  <span className="video-part-number">P{String(page.page).padStart(2, "0")}</span>
                  <span className="video-part-title">
                    <strong>{page.part || `P${page.page}`}</strong>
                  </span>
                  <span className="video-part-duration">{formatPartDuration(page.durationSeconds)}</span>
                  <span className="video-part-row-play" aria-hidden="true">{isBusy ? "…" : "▶"}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </section>
    </dialog>
  );
}
