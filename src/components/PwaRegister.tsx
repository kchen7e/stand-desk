"use client";

import { useEffect } from "react";

const STANDARD_WIDTH = 1280;
const STANDARD_HEIGHT = 820;
const WINDOW_SIZED_KEY = "standdesk:pwa-window-sized-v1";

function isStandaloneDisplay(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches;
}

export default function PwaRegister() {
  // The manifest cannot set a window size. On the first standalone launch only,
  // request a standard desktop window; afterwards the browser remembers any
  // resize the user makes.
  useEffect(() => {
    // The Chromium extension opens a popup that also reports standalone mode;
    // it sets its own window size, so do not override it with the PWA default.
    if (new URLSearchParams(window.location.search).get("source") === "extension") return;
    if (!isStandaloneDisplay()) return;
    try {
      if (window.localStorage.getItem(WINDOW_SIZED_KEY)) return;
      window.localStorage.setItem(WINDOW_SIZED_KEY, "1");
    } catch {
      // Storage unavailable: still apply the standard size for this launch.
    }

    const { screen } = window;
    const { availLeft = 0, availTop = 0 } = screen as Screen & {
      availLeft?: number;
      availTop?: number;
    };
    const width = Math.min(STANDARD_WIDTH, screen.availWidth - 48);
    const height = Math.min(STANDARD_HEIGHT, screen.availHeight - 48);
    const left = availLeft + Math.max(0, Math.round((screen.availWidth - width) / 2));
    const top = availTop + Math.max(0, Math.round((screen.availHeight - height) / 2));
    window.resizeTo(width, height);
    window.moveTo(left, top);
  }, []);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    const register = () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((error) => {
        console.warn("StandDesk PWA service worker registration failed", error);
      });
    };

    if (document.readyState === "complete") {
      register();
      return;
    }

    window.addEventListener("load", register, { once: true });
    return () => window.removeEventListener("load", register);
  }, []);

  return null;
}
