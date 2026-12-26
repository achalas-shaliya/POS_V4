"use client";

import { useEffect } from "react";

export function ServiceWorkerRegister() {
  useEffect(() => {
    if (!window.isSecureContext || !("serviceWorker" in navigator)) return;

    void navigator.serviceWorker
      .register("/service-worker.js", { scope: "/", updateViaCache: "none" })
      .catch((error: unknown) => {
        console.warn("Service worker registration failed", error);
      });
  }, []);

  return null;
}