import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Socket } from "socket.io-client";
import {
  connectNotificationSocket,
  expireSession,
  getSession,
  refreshAccessToken,
} from "./auth";

type RealtimeStatus = "connected" | "connecting" | "disconnected";
type RealtimeContextValue = { socket: Socket | null; status: RealtimeStatus; active: boolean };

const RealtimeContext = createContext<RealtimeContextValue | null>(null);

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [status, setStatus] = useState<RealtimeStatus>("disconnected");
  const [active, setActive] = useState(false);

  useEffect(() => {
    let currentSocket: Socket | null = null;
    let refreshInFlight = false;
    let retryTimer: number | undefined;

    const clearSocket = () => {
      if (retryTimer !== undefined) window.clearTimeout(retryTimer);
      retryTimer = undefined;
      currentSocket?.disconnect();
      currentSocket = null;
      setSocket(null);
      setStatus("disconnected");
      setActive(false);
    };

    const refreshAndReconnect = async () => {
      if (!currentSocket || refreshInFlight || !getSession()) return;
      refreshInFlight = true;
      try {
        const token = await refreshAccessToken();
        if (!token) {
          expireSession();
          return;
        }
        if (currentSocket && getSession()) {
          setStatus("connecting");
          currentSocket.connect();
        }
      } catch {
        if (currentSocket && getSession()) {
          if (retryTimer !== undefined) window.clearTimeout(retryTimer);
          retryTimer = window.setTimeout(() => {
            void refreshAndReconnect();
          }, 5000);
        }
      } finally {
        refreshInFlight = false;
      }
    };

    const connect = () => {
      if (!getSession()) {
        clearSocket();
        return;
      }
      if (currentSocket) return;

      const activeSocket = connectNotificationSocket();
      currentSocket = activeSocket;
      setSocket(activeSocket);
      setActive(true);
      setStatus("connecting");

      activeSocket.on("connect", () => {
        if (currentSocket !== activeSocket) return;
        if (retryTimer !== undefined) window.clearTimeout(retryTimer);
        retryTimer = undefined;
        setStatus("connected");
        window.dispatchEvent(new Event("pulsework:reconnected"));
      });
      activeSocket.on("connect_error", (error: Error) => {
        if (currentSocket !== activeSocket) return;
        setStatus("disconnected");
        if (/session is invalid|account is unavailable|log in/i.test(error.message)) {
          void refreshAndReconnect();
        } else if (/authentication storage is unavailable/i.test(error.message)) {
          retryTimer = window.setTimeout(() => {
            if (currentSocket === activeSocket && getSession()) {
              setStatus("connecting");
              activeSocket.connect();
            }
          }, 5000);
        }
      });
      activeSocket.on("disconnect", (reason) => {
        if (currentSocket !== activeSocket) return;
        setStatus("disconnected");
        if (reason === "io server disconnect" && getSession()) {
          void refreshAndReconnect();
        }
      });
      activeSocket.connect();
    };

    const onSessionChanged = () => {
      if (getSession()) connect();
      else clearSocket();
    };
    const onStorageChanged = (event: StorageEvent) => {
      if (event.key === "pulseworks.token" || event.key === "pulseworks.session") {
        onSessionChanged();
      }
    };

    connect();
    window.addEventListener("pulsework:session-changed", onSessionChanged);
    window.addEventListener("storage", onStorageChanged);
    return () => {
      window.removeEventListener("pulsework:session-changed", onSessionChanged);
      window.removeEventListener("storage", onStorageChanged);
      clearSocket();
    };
  }, []);

  return (
    <RealtimeContext.Provider value={{ socket, status, active }}>
      {children}
    </RealtimeContext.Provider>
  );
}

export function useRealtime() {
  const context = useContext(RealtimeContext);
  if (!context) throw new Error("useRealtime must be used within RealtimeProvider.");
  return context;
}

export function RealtimeStatusIndicator() {
  const { status, active } = useRealtime();
  if (!active) return null;

  const label = status === "connected"
    ? "Live updates connected"
    : status === "connecting"
      ? "Connecting to live updates"
      : "Live updates offline";
  const indicatorClass = status === "connected"
    ? "bg-emerald-500"
    : status === "connecting"
      ? "bg-amber-500"
      : "bg-slate-400";

  return (
    <div
      className="fixed bottom-4 right-4 z-50 flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-sm"
      role="status"
      aria-live="polite"
    >
      <span className={`h-2 w-2 rounded-full ${indicatorClass}`} aria-hidden="true" />
      {label}
    </div>
  );
}
