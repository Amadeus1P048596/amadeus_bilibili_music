export type AppNoticeLevel = "success" | "info" | "warning" | "error";

export interface AppNoticeContent {
  readonly title: string;
  readonly detail: string;
  readonly action: string;
}

export interface AppNotice extends AppNoticeContent {
  readonly level: AppNoticeLevel;
}

export const APP_NOTICE_AUTO_DISMISS_MILLIS = {
  success: 2_200,
  info: 4_000,
  warning: 8_000,
  error: null,
} as const satisfies Readonly<Record<AppNoticeLevel, number | null>>;

export function appNotice(
  level: AppNoticeLevel,
  content: AppNoticeContent,
): AppNotice {
  return { ...content, level };
}

export function appNoticeAutoDismissMillis(
  notice: AppNotice | null,
): number | null {
  return notice === null ? null : APP_NOTICE_AUTO_DISMISS_MILLIS[notice.level];
}
