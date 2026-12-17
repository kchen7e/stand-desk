"use client";

import { App } from "antd";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  mergeActivityDelta,
  postJson,
  type ActivityData,
  type ActivityDelta,
  type ActivityUpdateResponse,
  type ConnectResponse,
  type DeskSettings,
  type DeskStatus,
  type DeskUnit,
  type HoldDirection,
  type MoveResponse,
  type SettingsAction,
  type SettingsResponse,
} from "./desk";

const AUTO_CONNECT_RETRY_MS = 10_000;
const SETTINGS_STABLE_MS = 5_000;

interface DeskSnapshot {
  status: DeskStatus;
  activity: ActivityData;
}

/**
 * Client-side state for the desk dashboard.
 *
 * The page opens one Server-Sent Events stream at /api/events. That stream sends
 * one initial full snapshot, pushes status changes as BLE notifications arrive,
 * and sends incremental activity deltas (changed days/hours only). The hook
 * does not poll /api/status or /api/activity.
 */
export function useDesk() {
  const { message } = App.useApp();

  const [status, setStatus] = useState<DeskStatus | null>(null);
  const [activity, setActivity] = useState<ActivityData | null>(null);
  const [settings, setSettings] = useState<DeskSettings | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [holdingDirection, setHoldingDirection] = useState<HoldDirection | null>(null);
  const [steppingDirection, setSteppingDirection] = useState<HoldDirection | null>(null);

  const ref = useRef({
    connected: false,
    connecting: false,
    settingsBusy: false,
    settingsLoaded: false,
    lastAttempt: 0,
    lastHeight: null as number | null,
    lastHeightChange: 0,
  });
  const holdRef = useRef<HoldDirection | null>(null);
  const holdQueue = useRef<Promise<void>>(Promise.resolve());
  const pendingSteps = useRef(0);

  const settingsRequest = useCallback(
    async (payload: SettingsAction, quiet = false): Promise<boolean> => {
      if (ref.current.settingsBusy) return false;
      ref.current.settingsBusy = true;
      setSettingsBusy(true);
      try {
        const data = await postJson<SettingsResponse>("/api/settings", payload);
        if (data.settings) setSettings(data.settings);
        if (data.success) return true;
        if (!quiet) message.error(data.error || "The desk rejected that settings change.");
        return false;
      } catch (error) {
        console.error("Settings request failed", error);
        if (!quiet) message.error("Could not reach the desk service.");
        return false;
      } finally {
        ref.current.settingsBusy = false;
        setSettingsBusy(false);
      }
    },
    [message],
  );

  /** Apply a status snapshot from the SSE snapshot or a pushed status event. */
  const acceptStatus = useCallback((next: DeskStatus) => {
    ref.current.connected = next.connected;
    setStatus(next);

    if (next.height !== ref.current.lastHeight) {
      ref.current.lastHeight = next.height;
      ref.current.lastHeightChange = Date.now();
    }

    if (!next.connected && ref.current.settingsLoaded) {
      ref.current.settingsLoaded = false;
      setSettingsLoaded(false);
    }
  }, []);

  const autoConnect = useCallback(async () => {
    if (ref.current.connected || ref.current.connecting || ref.current.settingsBusy) return;
    ref.current.connecting = true;
    setConnecting(true);
    ref.current.lastAttempt = Date.now();
    try {
      const result = await postJson<ConnectResponse>("/api/connect");
      if (!result.success) console.warn("Auto-connect did not succeed", result.error);
    } catch (error) {
      console.error("Auto-connect request failed", error);
    } finally {
      ref.current.connecting = false;
      setConnecting(false);
    }
  }, []);

  /**
   * The SSE snapshot/status events replace the old 1 s poll. Once the height has
   * been stable for 5 s, read the desk settings once via the settings endpoint.
   */
  useEffect(() => {
    if (!status?.connected || status.height == null || settingsLoaded) return;
    const elapsed = Date.now() - ref.current.lastHeightChange;
    const delay = Math.max(0, SETTINGS_STABLE_MS - elapsed);
    const timer = window.setTimeout(() => {
      if (
        !ref.current.connected ||
        ref.current.settingsLoaded ||
        ref.current.settingsBusy ||
        ref.current.lastHeight == null ||
        Date.now() - ref.current.lastHeightChange < SETTINGS_STABLE_MS
      ) {
        return;
      }
      ref.current.settingsLoaded = true;
      setSettingsLoaded(true);
      void settingsRequest({ action: "refresh" }, true);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [status, settingsLoaded, settingsBusy, settingsRequest]);

  /** Retry the initial connection while disconnected, at most every 10 s. */
  useEffect(() => {
    if (status === null || status.connected || connecting) return;
    const delay =
      ref.current.lastAttempt === 0
        ? 0
        : Math.max(0, AUTO_CONNECT_RETRY_MS - (Date.now() - ref.current.lastAttempt));
    const timer = window.setTimeout(() => void autoConnect(), delay);
    return () => window.clearTimeout(timer);
  }, [status, connecting, settingsBusy, autoConnect]);

  /** One EventSource for all live updates: snapshot, status and activity deltas. */
  useEffect(() => {
    const source = new EventSource("/api/events");

    const parse = <T,>(event: Event): T | null => {
      try {
        return JSON.parse((event as MessageEvent<string>).data) as T;
      } catch (error) {
        console.error("Could not parse desk event:", error);
        return null;
      }
    };

    const onSnapshot = (event: Event) => {
      const snapshot = parse<DeskSnapshot>(event);
      if (!snapshot) return;
      setActivity(snapshot.activity);
      acceptStatus(snapshot.status);
    };
    const onStatus = (event: Event) => {
      const next = parse<DeskStatus>(event);
      if (next) acceptStatus(next);
    };
    const onActivityDelta = (event: Event) => {
      const delta = parse<ActivityDelta>(event);
      if (!delta) return;
      setActivity((previous) => (previous ? mergeActivityDelta(previous, delta) : previous));
    };

    source.addEventListener("snapshot", onSnapshot);
    source.addEventListener("status", onStatus);
    source.addEventListener("activity_delta", onActivityDelta);
    source.onerror = () => {
      // EventSource reconnects automatically; the next snapshot resynchronises.
    };

    return () => {
      source.removeEventListener("snapshot", onSnapshot);
      source.removeEventListener("status", onStatus);
      source.removeEventListener("activity_delta", onActivityDelta);
      source.close();
    };
  }, [acceptStatus]);

  const startHold = useCallback(
    (direction: HoldDirection) => {
      if (ref.current.settingsBusy) return;
      if (holdRef.current !== null) return;

      holdRef.current = direction;
      setHoldingDirection(direction);

      // Serialise requests so a quick tap can never deliver "stop" before "start".
      holdQueue.current = holdQueue.current.then(async () => {
        if (holdRef.current !== direction) return;
        try {
          const data = await postJson<MoveResponse>("/api/move", {
            action: "start",
            direction,
          });
          if (!data.success) {
            if (holdRef.current === direction) {
              holdRef.current = null;
              setHoldingDirection(null);
            }
            message.error(data.error || "Could not start moving.");
          }
        } catch (error) {
          console.error("Could not start moving", error);
          if (holdRef.current === direction) {
            holdRef.current = null;
            setHoldingDirection(null);
          }
          message.error("Could not reach the desk service.");
        }
      });
    },
    [message],
  );

  const stopHold = useCallback(() => {
    if (holdRef.current === null) return;
    holdRef.current = null;
    setHoldingDirection(null);
    holdQueue.current = holdQueue.current.then(async () => {
      try {
        await postJson<MoveResponse>("/api/move", { action: "stop" });
      } catch (error) {
        console.error("Could not stop the desk hold", error);
      }
    });
  }, []);

  const stepHold = useCallback(
    (direction: HoldDirection) => {
      if (ref.current.settingsBusy) return;
      if (holdRef.current !== null) return;

      pendingSteps.current += 1;
      setSteppingDirection(direction);
      holdQueue.current = holdQueue.current.then(async () => {
        try {
          const data = await postJson<MoveResponse>("/api/move", {
            action: "step",
            direction,
          });
          if (!data.success) message.error(data.error || "Could not move the desk.");
        } catch (error) {
          console.error("Single-step move failed", error);
          message.error("Could not reach the desk service.");
        } finally {
          pendingSteps.current -= 1;
          if (pendingSteps.current === 0) setSteppingDirection(null);
        }
      });
    },
    [message],
  );

  const setUnit = useCallback(
    (unit: DeskUnit) => settingsRequest({ action: "set_unit", unit }),
    [settingsRequest],
  );

  const saveLimits = useCallback(
    (minMm: number, maxMm: number) =>
      settingsRequest({ action: "save_limits", min_mm: minMm, max_mm: maxMm }),
    [settingsRequest],
  );

  const clearLimits = useCallback(
    () => settingsRequest({ action: "clear_limits" }),
    [settingsRequest],
  );

  const refreshSettings = useCallback(
    () => settingsRequest({ action: "refresh" }, true),
    [settingsRequest],
  );

  const saveSitStandLine = useCallback(
    async (thresholdMm: number): Promise<boolean> => {
      try {
        const data = await postJson<ActivityUpdateResponse>("/api/activity", {
          threshold_mm: thresholdMm,
        });
        if (data.activity) setActivity(data.activity);
        if (data.success) return true;
        message.error(data.error || "Could not update the sit/stand line.");
        return false;
      } catch (error) {
        console.error("Could not update the sit/stand line", error);
        message.error("Could not reach the desk service.");
        return false;
      }
    },
    [message],
  );

  const settingsDisabled =
    !status?.connected ||
    connecting ||
    settingsBusy ||
    !settingsLoaded ||
    holdingDirection !== null ||
    steppingDirection !== null;

  return {
    status,
    activity,
    settings,
    connecting,
    settingsBusy,
    settingsLoaded,
    holdingDirection,
    steppingDirection,
    settingsDisabled,
    startHold,
    stopHold,
    stepHold,
    setUnit,
    saveLimits,
    clearLimits,
    refreshSettings,
    saveSitStandLine,
    autoConnect,
  };
}
