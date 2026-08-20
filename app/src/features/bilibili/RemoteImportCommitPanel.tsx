import { type FormEvent, useState } from "react";

import type { Playlist } from "../../domain/playlist";
import type { RemoteImportCommitState } from "./useRemoteImportCommit";
import type { RemoteImportPreviewPlan } from "./useRemoteImportPreview";

interface RemoteImportCommitPanelProps {
  readonly plan: RemoteImportPreviewPlan;
  readonly playlists: readonly Playlist[];
  readonly state: RemoteImportCommitState;
  readonly disabled: boolean;
  readonly onStart: (playlistId: string) => void;
  readonly onCreateAndStart: (name: string) => void;
  readonly onCancel: () => void;
  readonly onRetryFailures: () => void;
}

export function RemoteImportCommitPanel({
  plan,
  playlists,
  state,
  disabled,
  onStart,
  onCreateAndStart,
  onCancel,
  onRetryFailures,
}: RemoteImportCommitPanelProps) {
  const [newPlaylistName, setNewPlaylistName] = useState("");
  if (state.phase === "running") {
    return (
      <div className="actionable-state" aria-live="polite">
        <span className="state-spinner" />
        <div>
          <strong>{state.retrying ? "正在重试失败项" : "正在写入目标歌单"}</strong>
          <p>
            已处理 {state.progress.completed} / {state.progress.total} 首有效分 P
          </p>
          <small>待执行 {state.progress.pending} · 当前失败 {state.progress.failures}</small>
          <small>取消只停止尚未执行的项目，已经成功的项目会保留。</small>
        </div>
        <button className="secondary-button" onClick={onCancel}>取消未执行项</button>
      </div>
    );
  }

  if (state.phase === "complete") {
    const unavailableFailures = state.planningFailures.filter(
      ({ category }) => category === "unavailable",
    );
    const planningRequestFailures = state.planningFailures.filter(
      ({ category }) => category === "request_failed",
    );
    const retryableCount =
      planningRequestFailures.length + state.result.requestFailures.length;
    return (
      <div className="actionable-state" aria-live="polite">
        <span className="state-symbol">✓</span>
        <div>
          <strong>批量导入结果</strong>
          <p>
            成功 {state.result.added.length} · 重复 {state.result.duplicates.length} ·
            失效 {unavailableFailures.length} · 请求失败 {retryableCount}
          </p>
          {state.result.cancelled.length ? (
            <small>已取消 {state.result.cancelled.length} 个尚未执行项。</small>
          ) : null}
          {unavailableFailures.length ? (
            <FailureDetails title="失效明细" messages={unavailableFailures.map(({ message }) => message)} />
          ) : null}
          {planningRequestFailures.length ? (
            <FailureDetails title="远端请求失败" messages={planningRequestFailures.map(({ message }) => message)} />
          ) : null}
          {state.result.requestFailures.length ? (
            <FailureDetails
              title="本地写入失败"
              messages={state.result.requestFailures.map(
                ({ track }) => `${track.bilibiliSnapshot.title} · 未能写入目标歌单，请检查同步目录后重试。`,
              )}
            />
          ) : null}
        </div>
        {retryableCount ? (
          <button className="secondary-button" onClick={onRetryFailures}>
            仅重试失败项
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="actionable-state" aria-live="polite">
      <span className="state-symbol">+</span>
      <div>
        <strong>将全部有效分 P 加入本地歌单</strong>
        <p>{plan.successes.length} 首可导入 · {plan.failures.length} 项不可用</p>
      </div>
      <div>
        {playlists.map((playlist) => (
          <button
            key={playlist.id}
            className="secondary-button"
            disabled={disabled || !plan.successes.length}
            onClick={() => onStart(playlist.id)}
          >
            导入到 {playlist.name}
          </button>
        ))}
        <form
          className="global-search"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            const name = newPlaylistName.trim();
            if (!name) return;
            onCreateAndStart(name);
          }}
        >
          <input
            value={newPlaylistName}
            onChange={(event) => setNewPlaylistName(event.target.value)}
            placeholder="新歌单名称"
            aria-label="批量导入的新歌单名称"
          />
          <button
            className="secondary-button"
            type="submit"
            disabled={disabled || !plan.successes.length || !newPlaylistName.trim()}
          >
            新建并导入
          </button>
        </form>
      </div>
    </div>
  );
}

function FailureDetails({
  title,
  messages,
}: {
  readonly title: string;
  readonly messages: readonly string[];
}) {
  return (
    <details>
      <summary>{title}（{messages.length}）</summary>
      <ol>{messages.map((message, index) => <li key={`${index}:${message}`}>{message}</li>)}</ol>
    </details>
  );
}
