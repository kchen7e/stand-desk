import type { DeskStatus } from "@/lib/desk";

type StatusListener = (status: DeskStatus) => void;

interface DeskEventsGlobal {
  __standDeskStatusListeners?: Set<StatusListener>;
  __standDeskLastStatusKey?: string;
}

const globalForEvents = globalThis as typeof globalThis & DeskEventsGlobal;

function statusListeners(): Set<StatusListener> {
  if (!globalForEvents.__standDeskStatusListeners) {
    globalForEvents.__standDeskStatusListeners = new Set();
  }
  return globalForEvents.__standDeskStatusListeners;
}

/** Subscribe an SSE connection to in-process desk status broadcasts. */
export function subscribeDeskStatus(listener: StatusListener): () => void {
  const listeners = statusListeners();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Broadcast the runtime state whenever it actually changes (skip duplicates). */
export function emitDeskStatus(status: DeskStatus): void {
  const key = JSON.stringify([status.connected, status.height, status.variant, status.unit]);
  if (globalForEvents.__standDeskLastStatusKey === key) return;
  globalForEvents.__standDeskLastStatusKey = key;

  for (const listener of [...statusListeners()]) {
    try {
      listener(status);
    } catch (error) {
      console.error("Desk status listener failed:", error);
    }
  }
}
