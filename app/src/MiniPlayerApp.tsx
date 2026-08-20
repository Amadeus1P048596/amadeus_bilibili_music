import { useEffect, useState } from "react";

import {
  getSystemPlayerState,
  sendSystemPlayerControl,
  subscribeToSystemPlayerState,
  type SystemPlayerControl,
  type SystemPlayerStateUpdate,
} from "./infrastructure/player/systemControls";
import "./MiniPlayerApp.css";

const stoppedState: SystemPlayerStateUpdate = {
  metadata: null,
  playbackState: "stopped",
};

export default function MiniPlayerApp() {
  const [state, setState] = useState<SystemPlayerStateUpdate>(stoppedState);
  const [controlPending, setControlPending] = useState<SystemPlayerControl | null>(null);
  const [announcement, setAnnouncement] = useState("");

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void getSystemPlayerState()
      .then((nextState) => {
        if (!disposed) setState(nextState);
      })
      .catch(() => undefined);
    void subscribeToSystemPlayerState(
      (nextState) => {
        if (!disposed) setState(nextState);
      },
      () => undefined,
    ).then((stopListening) => {
      if (disposed) stopListening();
      else unlisten = stopListening;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  const invokeControl = async (control: SystemPlayerControl) => {
    if (controlPending !== null) return;
    setControlPending(control);
    setAnnouncement("");
    try {
      await sendSystemPlayerControl(control);
    } catch {
      setAnnouncement("操作失败，请在主窗口重试");
    } finally {
      setControlPending(null);
    }
  };

  const metadata = state.metadata;
  const toggleControl = state.playbackState === "playing" ? "pause" : "play";
  return (
    <main className="mini-player" aria-label="Amadeus 迷你播放器">
      <div className="mini-player-track">
        <div className="mini-player-cover" aria-hidden="true">
          {metadata?.title.slice(0, 1) || "A"}
        </div>
        <div className="mini-player-copy">
          <strong>{metadata?.title ?? "尚未播放"}</strong>
          <span>{metadata?.artist ?? "从 Amadeus 选择一首歌曲"}</span>
        </div>
      </div>
      <div className="mini-player-controls">
        <button
          type="button"
          aria-label="上一首"
          disabled={!metadata || controlPending !== null}
          onClick={() => void invokeControl("previous")}
        >
          <ControlIcon name="previous" />
        </button>
        <button
          type="button"
          className="is-primary"
          aria-label={toggleControl === "pause" ? "暂停" : "播放"}
          disabled={!metadata || controlPending !== null}
          onClick={() => void invokeControl(toggleControl)}
        >
          <ControlIcon name={toggleControl} />
        </button>
        <button
          type="button"
          aria-label="下一首"
          disabled={!metadata || controlPending !== null}
          onClick={() => void invokeControl("next")}
        >
          <ControlIcon name="next" />
        </button>
      </div>
      <span className="mini-player-sr-only" role="status">{announcement}</span>
    </main>
  );
}

function ControlIcon({ name }: { readonly name: "previous" | "play" | "pause" | "next" }) {
  if (name === "play") {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 11 7-11 7Z" /></svg>;
  }
  if (name === "pause") {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zm6 0h4v14h-4z" /></svg>;
  }
  if (name === "previous") {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5h2v14H6zm12 1-8 6 8 6z" /></svg>;
  }
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 5h2v14h-2zM6 6l8 6-8 6z" /></svg>;
}
