import QRCode from "qrcode";
import { useEffect, useRef, useState } from "react";

import {
  bilibiliBridge,
  type QrLoginStatus,
  type QrLoginTicket,
} from "../../infrastructure/bilibili";
import { type ActionableError, presentBilibiliError } from "./errorPresentation";

type QrLoginPhase =
  | "idle"
  | "creating"
  | "waiting"
  | "expired"
  | "authenticated"
  | "error";

export interface QrLoginState {
  readonly phase: QrLoginPhase;
  readonly status?: QrLoginStatus;
  readonly qrDataUrl?: string;
  readonly message?: string;
  readonly error?: ActionableError;
}

const initialState: QrLoginState = { phase: "idle" };
const POLL_DELAY_MILLIS = 2_000;

export function useQrLogin(enabled: boolean) {
  const [state, setState] = useState<QrLoginState>(initialState);
  const [ticket, setTicket] = useState<QrLoginTicket | null>(null);
  const requestGeneration = useRef(0);

  const start = async () => {
    const generation = requestGeneration.current + 1;
    requestGeneration.current = generation;
    setTicket(null);
    setState({ phase: "creating" });

    try {
      const createdTicket = await bilibiliBridge.createQrLogin();
      const qrDataUrl = await QRCode.toDataURL(createdTicket.url, {
        errorCorrectionLevel: "M",
        margin: 1,
        width: 240,
        color: { dark: "#17181cff", light: "#ffffffff" },
      });
      if (requestGeneration.current !== generation) return;
      setTicket(createdTicket);
      setState({
        phase: "waiting",
        status: "waiting_for_scan",
        qrDataUrl,
        message: "请使用哔哩哔哩客户端扫码",
      });
    } catch (error) {
      if (requestGeneration.current !== generation) return;
      setState({ phase: "error", error: presentBilibiliError(error) });
    }
  };

  useEffect(() => {
    if (!enabled || state.phase !== "waiting" || !ticket) return;

    let cancelled = false;
    let timer: number | undefined;

    const poll = async () => {
      try {
        const result = await bilibiliBridge.pollQrLogin({
          qrcodeKey: ticket.qrcodeKey,
        });
        if (cancelled) return;

        if (result.status === "authenticated") {
          setState({
            phase: "authenticated",
            status: result.status,
            message: result.message || "登录成功",
          });
          return;
        }
        if (result.status === "expired") {
          setState({
            phase: "expired",
            status: result.status,
            message: result.message || "二维码已过期",
          });
          return;
        }

        setState((current) => ({
          ...current,
          status: result.status,
          message:
            result.status === "waiting_for_confirmation"
              ? "已扫码，请在手机上确认"
              : "请使用哔哩哔哩客户端扫码",
        }));
        timer = window.setTimeout(poll, POLL_DELAY_MILLIS);
      } catch (error) {
        if (cancelled) return;
        setState({ phase: "error", error: presentBilibiliError(error) });
      }
    };

    timer = window.setTimeout(poll, POLL_DELAY_MILLIS);
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [enabled, state.phase, ticket]);

  const reset = () => {
    requestGeneration.current += 1;
    setTicket(null);
    setState(initialState);
  };

  return { state, start, reset };
}
