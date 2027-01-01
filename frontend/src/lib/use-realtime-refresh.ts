"use client";

import { useEffect, useRef } from "react";
import { subscribeDataRealtime } from "./realtime";

export function useRealtimeRefresh(refresh: () => void) {
  const refreshRef = useRef(refresh);
  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const scheduleRefresh = () => {
      if (document.visibilityState !== "visible") return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        if (document.visibilityState === "visible") refreshRef.current();
      }, 250);
    };

    const unsubscribe = subscribeDataRealtime(scheduleRefresh, scheduleRefresh);
    document.addEventListener("visibilitychange", scheduleRefresh);
    return () => {
      unsubscribe();
      document.removeEventListener("visibilitychange", scheduleRefresh);
      if (timer) clearTimeout(timer);
    };
  }, []);
}
