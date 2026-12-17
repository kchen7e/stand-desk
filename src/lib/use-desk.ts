"use client";

import { App } from "antd";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  getJson,
  postJson,
  type ActivityData,
  type ActivityUpdateResponse,
  type CommandResponse,
  type ConnectResponse,
  type DeskCommand,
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

/**
 * Client-side state machine for the desk dashboard.
 *
 * The Next backend owns the BLE connection. This hook polls the status,
 * auto-connects on page load with a 10 s retry, waits for a stable height
 * before reading settings, refreshes activity, and exposes the hold/step,
 * settings and threshold actions.
 */
export function useDesk() {
  const { message } = App.useApp();

  const [status, setStatus] = useState<DeskStatus | null>(null);
  const [activity, setActivity] = useState<ActivityData | null>(null);
  const [settings, setSettings] = useState<DeskSettings | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [activeCommand, setActiveCommand] = useState<DeskCommand | null>(null);
  const [holdingDirection, setHoldingDirection] = useState<HoldDirection | null>(null);
  const [steppingDirection, setSteppingDirection] = useState<HoldDirection | null>(null);

  // Mutable mirrors for the async polling loop (avoids stale closures).
  const ref = useRef({
    connected: false,
    connecting: false,
    settingsBusy: false,
    settingsLoaded: false,
    commandBusy: false,
    lastAttempt: 0,
    lastHeight: null as number | null,
    lastHeightChange: 0,
    pollInFlight: false,
  });
  const holdRef = useRef<HoldDirection | null>(null);
  const holdQueue = useRef<Promise<void>>(Promise.resolve());
  const pendingSteps = useRef(0);

  const loadActivity = useCallback(async () => {
    try {
      setActivity(await getJson<ActivityData>("/api/activity"));
    } catch (error) {
      console.error("Failed to read desk activity", error);
    }
  }, []);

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

  const pollStatus = useCallback(async (): Promise<DeskStatus | null> => {
    try {
      const next = await getJson<DeskStatus>("/api/status");
      ref.current.connected = next.connected;
      setStatus(next);

      if (next.height !== ref.current.lastHeight) {
        ref.current.lastHeight = next.height;
        ref.current.lastHeightChange = Date.now();
      }

      if (!next.connected) {
        if (ref.current.settingsLoaded) {
          ref.current.settingsLoaded = false;
          setSettingsLoaded(false);
        }
      } else if (
        !ref.current.settingsLoaded &&
        !ref.current.commandBusy &&
        next.height != null &&
        Date.now() - ref.current.lastHeightChange > SETTINGS_STABLE_MS
      ) {
        // The desk has been still for a while: read its settings once.
        ref.current.settingsLoaded = true;
        setSettingsLoaded(true);
        void settingsRequest({ action: "refresh" }, true);
      }

      return next;
    } catch (error) {
      console.error("Failed to read desk status", error);
      return null;
    }
  }, [settingsRequest]);

  const autoConnect = useCallback(async () => {
    if (
      ref.current.connected ||
      ref.current.connecting ||
      ref.current.commandBusy ||
      ref.current.settingsBusy
    ) {
      return;
    }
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
      await pollStatus();
    }
  }, [pollStatus]);

  const sendCommand = useCallback(
    async (command: DeskCommand): Promise<boolean> => {
      if (ref.current.commandBusy) return false;
      if (ref.current.settingsBusy && command !== "stop") return false;
      if (holdRef.current !== null) return false;

      ref.current.commandBusy = true;
      setActiveCommand(command);
      try {
        const data = await postJson<CommandResponse>("/api/command", { command });
        if (!data.success) {
          message.error(data.error || "The desk did not accept that command.");
          return false;
        }
        await pollStatus();
        if (command === "sit" || command === "stand") {
          window.setTimeout(() => void loadActivity(), 500);
        }
        return true;
      } catch (error) {
        console.error("Desk command failed", error);
        message.error("Could not reach the desk service.");
        return false;
      } finally {
        ref.current.commandBusy = false;
        setActiveCommand(null);
      }
    },
    [loadActivity, message, pollStatus],
  );

  const startHold = useCallback(
    (direction: HoldDirection) => {
      if (ref.current.commandBusy || ref.current.settingsBusy) return;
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
      await pollStatus();
    });
  }, [pollStatus]);

  const stepHold = useCallback(
    (direction: HoldDirection) => {
      if (ref.current.commandBusy || ref.current.settingsBusy) return;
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
        await pollStatus();
      });
    },
    [message, pollStatus],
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

  useEffect(() => {
    let stopped = false;

    const tick = async () => {
      if (stopped || ref.current.pollInFlight) return;
      ref.current.pollInFlight = true;
      try {
        const next = await pollStatus();
        if (stopped) return;
        if (
          !next?.connected &&
          !ref.current.connecting &&
          !ref.current.commandBusy &&
          !ref.current.settingsBusy &&
          Date.now() - ref.current.lastAttempt >= AUTO_CONNECT_RETRY_MS
        ) {
          void autoConnect();
        }
      } finally {
        ref.current.pollInFlight = false;
      }
    };

    void (async () => {
      const next = await pollStatus();
      if (stopped) return;
      void loadActivity();
      if (!next?.connected) void autoConnect();
    })();

    const timer = window.setInterval(() => void tick(), 1000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [autoConnect, loadActivity, pollStatus]);

  // While held, poll faster so the displayed height follows the movement.
  useEffect(() => {
    if (!holdingDirection) return;
    const id = window.setInterval(() => void pollStatus(), 200);
    return () => window.clearInterval(id);
  }, [holdingDirection, pollStatus]);

  // Time totals are derived server-side from SQLite samples; refresh them
  // periodically so posture changes and elapsed time show up without a reload.
  useEffect(() => {
    const id = window.setInterval(() => void loadActivity(), 2500);
    return () => window.clearInterval(id);
  }, [loadActivity]);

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
    activeCommand,
    holdingDirection,
    steppingDirection,
    settingsDisabled,
    sendCommand,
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
