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
  SwapOutlined,
} from "@ant-design/icons";
import { DailyActivityChart, HourlyDistributionChart } from "./ActivityCharts";
import PostureIcon, { type DeskPosture } from "./PostureIcon";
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
    saveSitStandLine,
    autoConnect,
  } = desk;

  const [minInput, setMinInput] = useState<number | null>(null);
  const [maxInput, setMaxInput] = useState<number | null>(null);
  const [lineInput, setLineInput] = useState<number | null>(null);
  const [dailyFlipped, setDailyFlipped] = useState(false);

  const connected = status?.connected ?? false;
  const unit: DeskUnit = settings?.unit ?? status?.unit ?? "cm";
  const hasHeight = connected && !!status?.height;
  const heightText = hasHeight ? formatDisplayNumber(status!.height!, unit) : "--";
  const limitsOn = limitsEnabled(settings);
  const limitsHint = limitsOn ? "Both limits are active." : "Set a min and max to turn the limit on.";
  const posture: DeskPosture | null =
    hasHeight && activity
      ? status!.height! >= activity.sit_stand_threshold_mm
        ? "standing"
        : "sitting"
      : null;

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

  const daily = activity?.daily_stats ?? [];
  const hourly = activity?.hourly_distribution ?? [];
  const recent = activity?.recent ?? [];

  const minPlaceholder = settings?.min_mm != null ? formatDisplayNumber(settings.min_mm, unit) : "--";
  const maxPlaceholder = settings?.max_mm != null ? formatDisplayNumber(settings.max_mm, unit) : "--";
  const linePlaceholder =
    activity != null ? formatDisplayNumber(activity.sit_stand_threshold_mm, unit) : "--";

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
    ? "Click for one step, hold to move, release to stop. Stops at your height limit."
    : "Click for one step, hold to move, release to stop. Height limits are off.";

  const handleUnitChange = async (next: DeskUnit) => {
    if (next === unit || settingsDisabled) return;
    const ok = await setUnit(next);
    if (ok) {
      // A typed number would mean something different in the new unit.
      setMinInput(null);
      setMaxInput(null);
      setLineInput(null);
    }
  };

  const handleRefresh = async () => {
    const ok = await refreshSettings();
    if (ok) message.success("Settings refreshed.");
    else message.error("Could not refresh settings.");
  };

  const handleSave = (forceLimits = false) => {
    if (!settings) return;
    const effectiveMin = minInput === null ? settings.min_mm : displayToMm(minInput, unit);
    const effectiveMax = maxInput === null ? settings.max_mm : displayToMm(maxInput, unit);
    const effectiveThreshold = lineInput === null ? null : displayToMm(lineInput, unit);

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
    if (effectiveThreshold !== null && (effectiveThreshold < 300 || effectiveThreshold > 2000)) {
      message.warning("The sit/stand line must be between 30 and 200 cm.");
      return;
    }

    // A line-only change is local; there is no need to run the desk travel
    // routine meant for storing height limits.
    if (!forceLimits && effectiveThreshold !== null && minInput === null && maxInput === null) {
      void (async () => {
        const ok = await saveSitStandLine(effectiveThreshold);
        if (ok) {
          setLineInput(null);
          message.success("Sit/stand line saved.");
        }
      })();
      return;
    }

    const minText = formatDisplayNumber(effectiveMin, unit);
    const maxText = formatDisplayNumber(effectiveMax, unit);
    const thresholdText = effectiveThreshold === null ? null : formatDisplayNumber(effectiveThreshold, unit);
    modal.confirm({
      title: "Save desk settings?",
      content:
        thresholdText === null
          ? `The desk will travel to the min and max heights (${minText}-${maxText} ${unit}) to store them, then return. Make sure the desk is clear and nobody is in the way.`
          : `The sit/stand line will be saved at ${thresholdText} ${unit}. The desk will then travel to the min and max heights (${minText}-${maxText} ${unit}) to store them, then return. Make sure the desk is clear and nobody is in the way.`,
      okText: "Save & move desk",
      cancelText: "Cancel",
      onOk: async () => {
        if (effectiveThreshold !== null) {
          const thresholdOk = await saveSitStandLine(effectiveThreshold);
          if (!thresholdOk) return;
        }
        const ok = await saveLimits(effectiveMin, effectiveMax);
        if (ok) {
          setMinInput(null);
          setMaxInput(null);
          setLineInput(null);
          message.success(effectiveThreshold === null ? "Height limits saved." : "Settings saved.");
        }
      },
    });
  };

  const handleToggleLimits = (nextOn: boolean) => {
    if (nextOn) {
      handleSave(true);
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
          <Card className={styles.primaryGroup}>
            <Card
              className={styles.heightCard}
              title={<span className={styles.eyebrow}>Current height</span>}
            >
              {posture ? (
                <span
                  className={`${styles.posture} ${
                    posture === "standing" ? styles.postureStanding : styles.postureSitting
                  }`}
                  title={
                    posture === "standing"
                      ? "Above the sit/stand line"
                      : "Below the sit/stand line"
                  }
                >
                  <PostureIcon posture={posture} size={22} />
                  {posture === "standing" ? "Standing" : "Sitting"}
                </span>
              ) : null}
              <div className={styles.heightRow}>
                <span className={styles.heightNumber}>{heightText}</span>
                <span className={styles.heightUnit}>{unit}</span>
              </div>
              <Text type="secondary" className={styles.heightNote}>
                {heightNote}
              </Text>
            </Card>

            <Card title="Desk Controls" className={styles.controlCard}>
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
                    <span className={styles.directionLabel}>Up</span>
                  </Button>
                  <Button
                    type="primary"
                    size="large"
                    icon={<ArrowDownOutlined />}
                    className={holdingDirection === "down" ? styles.held : ""}
                    disabled={directionLocked || (holdingDirection !== null && holdingDirection !== "down")}
                    {...holdHandlers("down")}
                  >
                    <span className={styles.directionLabel}>Down</span>
                  </Button>
                </div>

                <Text type="secondary" className={styles.controlHint}>
                  {movementHint}
                </Text>
              </div>
            </Card>
          </Card>

          <div className={`${styles.dailyFlip} ${dailyFlipped ? styles.flipped : ""}`}>
            <div className={styles.flipInner}>
              <div
                className={`${styles.flipFace} ${styles.flipFront}`}
                aria-hidden={dailyFlipped}
                onClick={() => setDailyFlipped(true)}
              >
                <DailyActivityChart
                  daily={daily}
                  className={styles.dailyCard}
                  extra={
                    <button
                      type="button"
                      className={styles.flipHint}
                      aria-label="Show recent activity"
                      tabIndex={dailyFlipped ? -1 : 0}
                      onClick={(event) => {
                        event.stopPropagation();
                        setDailyFlipped(true);
                      }}
                    >
                      <span className={styles.flipHintLabel}>Recent activity</span> <SwapOutlined />
                    </button>
                  }
                />
              </div>

              <div
                className={`${styles.flipFace} ${styles.flipBack}`}
                aria-hidden={!dailyFlipped}
                onClick={() => setDailyFlipped(false)}
              >
                <Card
                  title="Recent activity"
                  className={`${styles.chartCard} ${styles.recentCard}`}
                  extra={
                    <button
                      type="button"
                      className={styles.flipHint}
                      aria-label="Show daily activity"
                      tabIndex={dailyFlipped ? 0 : -1}
                      onClick={(event) => {
                        event.stopPropagation();
                        setDailyFlipped(false);
                      }}
                    >
                      <span className={styles.flipHintLabel}>Daily activity</span> <SwapOutlined />
                    </button>
                  }
                >
                  {recent.length === 0 ? (
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No activity recorded yet" />
                  ) : (
                    <div
                      className={styles.recentScroll}
                      onClick={(event) => event.stopPropagation()}
                    >
                      <Listy
                        items={recent}
                        rowKey={(item) => `${item.timestamp}-${item.position}`}
                        virtual={false}
                        itemRender={(item) => (
                          <div className={styles.recentItem}>
                            <div className={styles.recentRow}>
                              <span className={styles.recentMain}>
                                <Tag color={item.position === "sit" ? "blue" : "green"}>
                                  {item.position === "sit" ? "Sit" : "Stand"}
                                </Tag>
                                <Text>{item.time}</Text>
                              </span>
                              <Text type="secondary">{item.date}</Text>
                            </div>
                          </div>
                        )}
                      />
                    </div>
                  )}
                </Card>
              </div>
            </div>
          </div>
        </section>

        <div className={styles.columns}>
          <div className={styles.stack}>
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
                <Text className={styles.settingsLabel}>Sit / stand line</Text>
                <div className={styles.lineControl}>
                  <InputNumber<number>
                    className={styles.lineInput}
                    aria-label="Sit/stand height line"
                    value={lineInput}
                    onChange={(value) => setLineInput(typeof value === "number" ? value : null)}
                    placeholder={linePlaceholder}
                    controls={false}
                    step={0.1}
                    disabled={settingsDisabled}
                  />
                  <span className={styles.fieldUnit}>{unit}</span>
                </div>
              </div>
              <Text type="secondary" className={styles.lineHint}>
                Below the line is Sit, at or above is Stand. Save applies this line and recalculates all activity.
              </Text>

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
                onClick={() => handleSave()}
              >
                Save
              </Button>

              <Text type="secondary" className={styles.settingsNote}>
                {settingsHint}
              </Text>
            </Card>
          </div>

          <div className={styles.stack}>
            <HourlyDistributionChart hourly={hourly} />
          </div>
        </div>
      </div>
    </div>
  );
}
