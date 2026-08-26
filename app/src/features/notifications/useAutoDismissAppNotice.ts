import { useEffect, useRef } from "react";

import {
  appNoticeAutoDismissMillis,
  type AppNotice,
} from "./appNotice";

export function useAutoDismissAppNotice(
  notice: AppNotice | null,
  dismiss: () => void,
): void {
  const dismissRef = useRef(dismiss);
  dismissRef.current = dismiss;

  useEffect(() => {
    const dismissAfterMillis = appNoticeAutoDismissMillis(notice);
    if (dismissAfterMillis === null) return;

    const timer = window.setTimeout(() => dismissRef.current(), dismissAfterMillis);
    return () => window.clearTimeout(timer);
  }, [notice]);
}
