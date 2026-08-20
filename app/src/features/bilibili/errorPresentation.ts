import { isBilibiliError } from "../../infrastructure/bilibili";

export interface ActionableError {
  readonly title: string;
  readonly detail: string;
  readonly action: string;
}

export function presentBilibiliError(error: unknown): ActionableError {
  if (!isBilibiliError(error)) {
    return {
      title: "客户端没有收到可识别的响应",
      detail: "这次请求没有返回 Amadeus 已知的错误结构。",
      action: "关闭后重试；如果持续出现，请记录当前操作。",
    };
  }

  switch (error.kind) {
    case "invalid_input":
      return {
        title: "请求内容不完整",
        detail: `${error.field}：${error.message}`,
        action: "检查输入后重新提交。",
      };
    case "authentication_required":
      return {
        title: "需要登录 B 站账号",
        detail: error.message,
        action: "重新扫码登录后再试。",
      };
    case "csrf":
      return {
        title: "B 站登录校验已失效",
        detail: error.message,
        action: "重新扫码登录后，再由你主动重试这次操作。",
      };
    case "network":
      return {
        title: "无法连接 B 站",
        detail: error.message,
        action: "检查网络连接后重试。",
      };
    case "http_status":
      if (error.status === 412) {
        return {
          title: "B 站暂时没有接受这次请求",
          detail: "B 站返回了 HTTP 412；仅凭该状态无法判断是频率、校验还是其他原因。",
          action: "请稍后手动重试，不要连续点击；若其他登录功能也失败，再检查账号状态。",
        };
      }
      return {
        title: "B 站暂时拒绝了请求",
        detail: `${error.capability} 返回 HTTP ${error.status}。`,
        action: "稍后重试；不要连续频繁请求。",
      };
    case "remote":
      return {
        title: "B 站没有完成请求",
        detail: `${error.message || "远端返回错误"}（${error.code}）`,
        action: "确认账号状态后重试。",
      };
    case "verification_required":
      return {
        title: "B 站要求额外验证",
        detail: "B 站没有返回所需数据，而是要求完成额外的安全校验。",
        action: "请稍后手动重试，不要连续点击。",
      };
    case "capability_unavailable":
      return {
        title: "当前能力暂不可用",
        detail: error.reason,
        action: "稍后重试，或先使用仍可用的其他入口。",
      };
    case "contract_changed":
      return {
        title: "B 站接口发生了变化",
        detail: error.message,
        action: "停止重试并更新 Amadeus 后再试。",
      };
    case "credential_storage":
      return {
        title: "无法安全保存 B 站登录状态",
        detail: `${error.operation}：${error.reason}`,
        action: "检查系统凭据存储权限；不要改用明文保存。",
      };
  }
}

/**
 * Mutation requests can reach Bilibili even when the response is lost or no
 * longer matches the local contract. Those failures must not invite a blind
 * retry, especially for non-compensatable coin operations.
 */
export function presentBilibiliWriteError(error: unknown): ActionableError {
  if (
    !isBilibiliError(error) ||
    error.kind === "network" ||
    error.kind === "http_status" ||
    error.kind === "contract_changed"
  ) {
    return {
      title: "B 站操作结果未确认",
      detail: "请求可能已经送达，但 Amadeus 没有取得可确认的成功或失败回执。",
      action: "请先在 B 站页面核对实际状态；确认未生效后再手动重试，投币不要连续提交。",
    };
  }
  return presentBilibiliError(error);
}

export function presentAudioElementError(): ActionableError {
  return {
    title: "音频流无法继续播放",
    detail: "本机回环播放会话没有取得可播放的媒体数据；上游临时地址可能已失效，或当前系统不支持该音频格式。",
    action: "手动重试当前歌曲或换一个视频；Amadeus 不会下载或永久保存音频。",
  };
}
