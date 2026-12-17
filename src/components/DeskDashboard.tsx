"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import {
  App,
  Badge,
  Button,
  Card,
  Empty,
  InputNumber,
  Listy,
  Segmented,
  Statistic,
  Switch,
  Tag,
  Typography,
} from "antd";
import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  ColumnHeightOutlined,
  LinkOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
import ActivityCharts from "./ActivityCharts";
import {
  displayToMm,
  formatDisplayNumber,
  limitsEnabled,
  type HoldDirection,
  type DeskUnit,
} from "@/lib/desk";
import { useDesk } from "@/lib/use-desk";
import styles from "./DeskDashboard.module.css";

const { Text } = Typography;

export default function DeskDashboard() {
  const desk = useDesk();
  const { message, modal } = App.useApp();
  const {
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
    autoConnect,
  } = desk;

  const [minInput, setMinInput] = useState<number | null>(null);
  const [maxInput, setMaxInput] = useState<number | null>(null);

  const connected = status?.connected ?? false;
  const unit: DeskUnit = settings?.unit ?? status?.unit ?? "cm";
  const hasHeight = connected && !!status?.height;
  const heightText = hasHeight ? formatDisplayNumber(status!.height!, unit) : "--";
  const limitsOn = limitsEnabled(settings);
  const limitsHint = limitsOn ? "Both limits are active." : "Set a min and max to turn the limit on.";

  const connectionLabel =
    connecting ? "Connecting..." : status === null ? "Checking..." : connected ? "Connected" : "Disconnected";
  const badgeStatus = connecting || status === null ? "processing" : connected ? "success" : "default";

  const heightNote = connecting
    ? "Connecting to the desk..."
    : !connected
      ? "Not connected yet - trying again automatically."
      : hasHeight
        ? "Live from the desk controller"
        : "Connected - waiting for a height reading...";

  const today = activity?.today ?? { sit_count: 0, stand_count: 0, transitions: 0 };
  const daily = activity?.daily_stats ?? [];
  const hourly = activity?.hourly_distribution ?? [];
  const recent = activity?.recent ?? [];

  const minPlaceholder = settings?.min_mm != null ? formatDisplayNumber(settings.min_mm, unit) : "--";
  const maxPlaceholder = settings?.max_mm != null ? formatDisplayNumber(settings.max_mm, unit) : "--";

  const settingsHint = connecting
    ? "Connecting to the desk - settings are locked until it is ready."
    : !connected
      ? "Waiting for the desk connection - settings are locked."
      : settingsBusy
        ? "Talking to the desk..."
        : !settingsLoaded
          ? "Waiting for a stable height reading before loading settings..."
          : limitsHint;

  const directionLocked =
    settingsBusy || connecting || !connected || !settingsLoaded || steppingDirection !== null;
  const movementHint = limitsOn
    ? "Click an arrow for one step, or press and hold to move; release to stop. Movement stops at your configured height limit."
    : "Click an arrow for one step, or press and hold to move; release to stop. Height limits are off - only the desk's own limits apply.";

  const handleUnitChange = async (next: DeskUnit) => {
    if (next === unit || settingsDisabled) return;
    const ok = await setUnit(next);
    if (ok) {
      // A typed number would mean something different in the new unit.
      setMinInput(null);
      setMaxInput(null);
    }
  };

  const handleRefresh = async () => {
    const ok = await refreshSettings();
    if (ok) message.success("Settings refreshed.");
    else message.error("Could not refresh settings.");
  };

  const handleSave = () => {
    if (!settings) return;
    const effectiveMin = minInput === null ? settings.min_mm : displayToMm(minInput, unit);
    const effectiveMax = maxInput === null ? settings.max_mm : displayToMm(maxInput, unit);

    if (effectiveMin === null || effectiveMax === null) {
      message.warning("Enter a min and max height.");
      return;
    }
    if (effectiveMin >= effectiveMax) {
      message.warning("Min must be below max.");
      return;
    }
    if (effectiveMin < 300 || effectiveMax > 2000) {
      message.warning("Heights must be between 30 and 200 cm.");
      return;
    }

    const minText = formatDisplayNumber(effectiveMin, unit);
    const maxText = formatDisplayNumber(effectiveMax, unit);
    modal.confirm({
      title: `Save height limits ${minText}-${maxText} ${unit}?`,
      content:
        "The desk will travel to the min and max heights to store them, then return. Make sure the desk is clear and nobody is in the way.",
      okText: "Save & move desk",
      cancelText: "Cancel",
      onOk: async () => {
        const ok = await saveLimits(effectiveMin, effectiveMax);
        if (ok) {
          setMinInput(null);
          setMaxInput(null);
          message.success("Height limits saved.");
        }
      },
    });
  };

  const handleToggleLimits = (nextOn: boolean) => {
    if (nextOn) {
      handleSave();
      return;
    }
    modal.confirm({
      title: "Turn the height limit off?",
      content: "This clears both the minimum and maximum height limits.",
      okText: "Turn off",
      okButtonProps: { danger: true },
      cancelText: "Cancel",
      onOk: async () => {
        const ok = await clearLimits();
        if (ok) message.success("Height limit turned off.");
      },
    });
  };

  const pressRef = useRef<{ direction: HoldDirection; timer: number | null } | null>(null);
  const releaseRef = useRef<{ end: () => void; abort: () => void }>({
    end: () => undefined,
    abort: () => undefined,
  });

  const endPress = useCallback(() => {
    const press = pressRef.current;
    if (!press) return;
    pressRef.current = null;
    if (press.timer !== null) {
      window.clearTimeout(press.timer);
      // Released before the hold threshold: one tick = smallest move unit.
      stepHold(press.direction);
    } else {
      stopHold();
    }
  }, [stepHold, stopHold]);

  const abortPress = useCallback(() => {
    const press = pressRef.current;
    if (!press) return;
    pressRef.current = null;
    if (press.timer !== null) window.clearTimeout(press.timer);
    else stopHold();
  }, [stopHold]);

  useEffect(() => {
    releaseRef.current = { end: endPress, abort: abortPress };
  }, [endPress, abortPress]);

  useEffect(() => {
    const release = () => releaseRef.current.end();
    const abort = () => releaseRef.current.abort();
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") abort();
    };
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", abort);
    window.addEventListener("blur", abort);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", abort);
      window.removeEventListener("blur", abort);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      abort();
    };
  }, []);

  const beginPress = useCallback(
    (direction: HoldDirection) => {
      if (directionLocked || pressRef.current !== null) return;
      const press = { direction, timer: null as number | null };
      press.timer = window.setTimeout(() => {
        if (pressRef.current !== press) return;
        press.timer = null;
        startHold(direction);
      }, 300);
      pressRef.current = press;
    },
    [directionLocked, startHold],
  );

  const holdHandlers = (direction: HoldDirection) => ({
    onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      event.preventDefault();
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Pointer capture is best-effort; the window pointerup listener is a fallback.
      }
      beginPress(direction);
    },
    onPointerUp: () => endPress(),
    onPointerCancel: () => abortPress(),
    onLostPointerCapture: () => abortPress(),
    onBlur: () => abortPress(),
    onKeyDown: (event: ReactKeyboardEvent<HTMLButtonElement>) => {
      if (event.key !== " " && event.key !== "Enter") return;
      event.preventDefault();
      if (!event.repeat) beginPress(direction);
    },
    onKeyUp: (event: ReactKeyboardEvent<HTMLButtonElement>) => {
      if (event.key === " " || event.key === "Enter") endPress();
    },
    onContextMenu: (event: ReactMouseEvent<HTMLButtonElement>) => event.preventDefault(),
  });

  return (
    <div className={styles.page}>
      <div className={styles.shell}>
        <header className={styles.header}>
          <div className={styles.brand}>
            <div className={styles.brandMark}>
              <ColumnHeightOutlined />
            </div>
            <div>
              <div className={styles.brandName}>StandDesk</div>
              <div className={styles.brandSub}>Control panel</div>
            </div>
          </div>

          <div className={styles.headerMeta}>
            {status?.variant ? <Tag className={styles.variantTag}>{status.variant}</Tag> : null}
            <Badge status={badgeStatus} text={<span className={styles.statusText}>{connectionLabel}</span>} />
            {status !== null && !connected && !connecting ? (
              <Button size="small" icon={<LinkOutlined />} onClick={() => void autoConnect()}>
                Connect now
              </Button>
            ) : null}
          </div>
        </header>

        <section className={styles.topGrid}>
          <Card className={styles.heightCard}>
            <div>
              <Text className={styles.eyebrow}>Current height</Text>
              <div className={styles.heightRow}>
                <span className={styles.heightNumber}>{heightText}</span>
                <span className={styles.heightUnit}>{unit}</span>
              </div>
            </div>
            <Text type="secondary" className={styles.heightNote}>
              {heightNote}
            </Text>
          </Card>

          <div className={styles.statsGrid}>
            <Card className={styles.statCard}>
              <Statistic title="Sit today" value={today.sit_count} />
            </Card>
            <Card className={styles.statCard}>
              <Statistic title="Stand today" value={today.stand_count} />
            </Card>
            <Card className={styles.statCard}>
              <Statistic title="Transitions" value={today.transitions} />
            </Card>
          </div>
        </section>

        <div className={styles.columns}>
          <div className={styles.stack}>
            <Card title="Desk controls" className={styles.controlCard}>
              <div className={styles.controlStack}>
                <div className={styles.directionButtons}>
                  <Button
                    type="primary"
                    size="large"
                    icon={<ArrowUpOutlined />}
                    className={holdingDirection === "up" ? styles.held : ""}
                    disabled={directionLocked || (holdingDirection !== null && holdingDirection !== "up")}
                    {...holdHandlers("up")}
                  >
                    Up
                  </Button>
                  <Button
                    type="primary"
                    size="large"
                    icon={<ArrowDownOutlined />}
                    className={holdingDirection === "down" ? styles.held : ""}
                    disabled={directionLocked || (holdingDirection !== null && holdingDirection !== "down")}
                    {...holdHandlers("down")}
                  >
                    Down
                  </Button>
                </div>

                <Text type="secondary" className={styles.controlHint}>
                  {movementHint}
                </Text>
              </div>
            </Card>

            <Card
              title="Desk settings"
              className={`${styles.settingsCard} ${settingsDisabled ? styles.dimmed : ""}`}
              extra={
                <Button
                  type="text"
                  size="small"
                  icon={<ReloadOutlined />}
                  onClick={() => void handleRefresh()}
                  disabled={settingsDisabled}
                >
                  Refresh
                </Button>
              }
            >
              <div className={styles.settingsRow}>
                <Text className={styles.settingsLabel}>Display units</Text>
                <Segmented
                  value={unit}
                  disabled={settingsDisabled}
                  options={[
                    { label: "cm", value: "cm" },
                    { label: "in", value: "in" },
                  ]}
                  onChange={(value) => void handleUnitChange(value as DeskUnit)}
                />
              </div>

              <div className={styles.settingsRow}>
                <Text className={styles.settingsLabel}>Height limit</Text>
                <div className={styles.switchControl}>
                  <span className={styles.switchState}>{limitsOn ? "On" : "Off"}</span>
                  <Switch
                    checked={limitsOn}
                    disabled={settingsDisabled}
                    onChange={(checked) => handleToggleLimits(checked)}
                  />
                </div>
              </div>

              <div className={styles.limitFields}>
                <div className={styles.field}>
                  <label htmlFor="limit-min" className={styles.fieldLabel}>
                    Min
                  </label>
                  <div className={styles.fieldControl}>
                    <InputNumber<number>
                      id="limit-min"
                      aria-label="Minimum height"
                      value={minInput}
                      onChange={(value) => setMinInput(typeof value === "number" ? value : null)}
                      placeholder={minPlaceholder}
                      disabled={settingsDisabled}
                      controls={false}
                      step={0.1}
                    />
                    <span className={styles.fieldUnit}>{unit}</span>
                  </div>
                </div>
                <div className={styles.field}>
                  <label htmlFor="limit-max" className={styles.fieldLabel}>
                    Max
                  </label>
                  <div className={styles.fieldControl}>
                    <InputNumber<number>
                      id="limit-max"
                      aria-label="Maximum height"
                      value={maxInput}
                      onChange={(value) => setMaxInput(typeof value === "number" ? value : null)}
                      placeholder={maxPlaceholder}
                      disabled={settingsDisabled}
                      controls={false}
                      step={0.1}
                    />
                    <span className={styles.fieldUnit}>{unit}</span>
                  </div>
                </div>
              </div>

              <Button
                type="primary"
                block
                className={styles.saveButton}
                disabled={settingsDisabled}
                onClick={handleSave}
              >
                Save
              </Button>

              <Text type="secondary" className={styles.settingsNote}>
                {settingsHint}
              </Text>
            </Card>
          </div>

          <div className={styles.stack}>
            <ActivityCharts daily={daily} hourly={hourly} />

            <Card title="Recent activity" className={styles.activityCard}>
              {recent.length === 0 ? (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No activity recorded yet" />
              ) : (
                <Listy
                  items={recent}
                  rowKey={(item) => `${item.timestamp}-${item.position}`}
                  virtual={false}
                  itemRender={(item) => (
                    <div className={styles.recentItem}>
                      <div className={styles.recentRow}>
                        <span className={styles.recentMain}>
                          <Tag color={item.position === "sit" ? "blue" : "green"}>{item.position}</Tag>
                          <Text>{item.time}</Text>
                        </span>
                        <Text type="secondary">{item.date}</Text>
                      </div>
                    </div>
                  )}
                />
              )}
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
