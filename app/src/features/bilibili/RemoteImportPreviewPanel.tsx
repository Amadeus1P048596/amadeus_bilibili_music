import type { ReactNode } from "react";

import type {
  RemoteImportPreviewPlan,
  RemoteImportPreviewSource,
  RemoteImportPreviewState,
} from "./useRemoteImportPreview";
import { sameRemoteImportPreviewSource } from "./useRemoteImportPreview";

interface RemoteImportPreviewPanelProps {
  readonly expectedSource: RemoteImportPreviewSource;
  readonly state: RemoteImportPreviewState;
}

export function RemoteImportPreviewPanel({
  expectedSource,
  state,
}: RemoteImportPreviewPanelProps) {
  if (state.phase === "idle") return null;
  const actualSource = state.phase === "complete" ? state.result.source : state.source;
  if (!sameRemoteImportPreviewSource(expectedSource, actualSource)) return null;

  if (state.phase === "collecting") {
    return (
      <PreviewProgress
        title="正在扫描远端整表"
        detail="阶段 1/2"
      />
    );
  }

  if (state.phase === "planning") {
    return (
      <PreviewProgress
        title="正在展开全部有效分 P"
        detail={`阶段 2/2 · ${state.pagesRead} 页、${state.itemsRead} 项`}
      />
    );
  }

  if (state.phase === "error") {
    return (
      <PreviewIssue
        title="无法生成整表预览"
        detail="读取或解析过程中发生错误，请稍后重试。"
      />
    );
  }

  const { result } = state;
  return (
    <>
      <div className="result-provenance" aria-live="polite">
        <strong>导入预览 · {result.pagesRead} 页</strong>
        <span>{result.itemsRead} 项</span>
      </div>
      {result.scanFailure ? (
        <PreviewIssue
          title="整表扫描未完成"
          detail={result.scanFailure.message}
          extra={`失败前已读取 ${result.pagesRead} 页、${result.itemsRead} 项。`}
        />
      ) : null}
      {result.plan ? <ImportPlanPreview plan={result.plan} /> : null}
    </>
  );
}

function PreviewProgress({
  title,
  detail,
}: {
  readonly title: string;
  readonly detail: string;
}) {
  return (
    <div className="empty-state" aria-live="polite">
      <span className="state-spinner" />
      <h2>{title}</h2>
      <p>{detail}</p>
    </div>
  );
}

function PreviewIssue({
  title,
  detail,
  extra,
}: {
  readonly title: string;
  readonly detail: string;
  readonly extra?: ReactNode;
}) {
  return (
    <div className="actionable-state" role="status">
      <span className="state-symbol">!</span>
      <div>
        <strong>{title}</strong>
        <p>{detail}</p>
        {extra ? <small>{extra}</small> : null}
      </div>
    </div>
  );
}

function ImportPlanPreview({
  plan,
}: {
  readonly plan: RemoteImportPreviewPlan;
}) {
  return (
    <>
      <div className="result-provenance">
        <strong>规划出 {plan.successes.length} 首有效分 P</strong>
        <span>{plan.failures.length} 个失败项</span>
      </div>
      {plan.successes.length ? (
        <details>
          <summary>查看规划歌曲（{plan.successes.length}）</summary>
          <ol>
            {plan.successes.map((track) => (
              <li key={track.id}>
                {track.title} · P{track.pageNumber}{" "}
                {track.pageTitle} · {track.bvid}/{track.cid}
              </li>
            ))}
          </ol>
        </details>
      ) : null}
      {plan.failures.length ? (
        <div className="actionable-state" role="status">
          <span className="state-symbol">!</span>
          <div>
            <strong>失败明细（{plan.failures.length}）</strong>
            <details open>
              <summary>查看全部失败原因</summary>
              <ol>
                {plan.failures.map((failure, index) => (
                  <li key={`${failure.kind}:${index}`}>
                    {failure.message}
                  </li>
                ))}
              </ol>
            </details>
          </div>
        </div>
      ) : null}
    </>
  );
}
