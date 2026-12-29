"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { analyticsOptOut, postActivity } from "@/lib/product-analytics";

const storageKey = "denominated.presence.v1";
const minute = 60_000;

export function Presence() {
  const path = usePathname();
  useEffect(() => {
    if (path.startsWith("/admin") || analyticsOptOut()) return;
    let active = Date.now();
    let sent = 0;
    function pulse() {
      const now = Date.now();
      if (document.visibilityState !== "visible" || now - active >= minute ||
          now - sent < minute || analyticsOptOut()) return;
      try {
        const stored = localStorage.getItem(storageKey);
        const [timestamp, previous] = stored?.split(":") ?? [];
        const age = now - Number(timestamp);
        if (previous && age >= 0 && age < minute) return;
        const id = previous && age >= 0 && age < 5 * minute ? previous : crypto.randomUUID();
        localStorage.setItem(storageKey, now + ":" + id);
        sent = now;
        postActivity({ event: "presence", id });
      } catch {
        // Do not count an unidentifiable browser once per heartbeat.
      }
    }
    function interact() {
      active = Date.now();
      pulse();
    }
    pulse();
    const timer = window.setInterval(pulse, minute);
    const events = ["pointerdown", "keydown", "scroll", "visibilitychange"];
    for (const event of events) document.addEventListener(event, interact, { passive: true });
    return () => {
      window.clearInterval(timer);
      for (const event of events) document.removeEventListener(event, interact);
    };
  }, [path]);
  return null;
}
