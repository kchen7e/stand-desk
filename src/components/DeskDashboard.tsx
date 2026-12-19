"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ChangeEvent as ReactChangeEvent,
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
  Tooltip,
  Typography,
} from "antd";
import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  ColumnHeightOutlined,
  DownloadOutlined,
  InfoCircleOutlined,
  LinkOutlined,
  ReloadOutlined,
  SwapOutlined,
  TranslationOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import {
  DailyActivityChart,
  HourlyDistributionChart,
  MonthlyActivityChart,
  SIT_COLOUR,
  STAND_COLOUR,
  WeeklyActivityChart,
  YearlyActivityChart,
} from "./ActivityCharts";
import PostureIcon, { type DeskPosture } from "./PostureIcon";
import {
  displayToMm,
  formatDisplayNumber,
  limitsEnabled,
  type ActivityImportResponse,
  type HoldDirection,
  type DeskUnit,
} from "@/lib/desk";
import { useDesk } from "@/lib/use-desk";
import { getTranslator, type Language } from "@/lib/i18n";
import styles from "./DeskDashboard.module.css";

const { Text } = Typography;

/** Recent Activity tags use the same Sit/Stand colours as the chart legends. */
function recentPositionStyle(position: "sit" | "stand") {
  const colour = position === "sit" ? SIT_COLOUR : STAND_COLOUR;
  return { color: colour, backgroundColor: `${colour}24` };
}

export default function DeskDashboard() {
  const [language, setLanguage] = useState<Language>("en");
  const t = useMemo(() => getTranslator(language), [language]);
  const desk = useDesk(t);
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
    refreshActivity,
    autoConnect,
  } = desk;

  const [minInput, setMinInput] = useState<number | null>(null);
  const [maxInput, setMaxInput] = useState<number | null>(null);
  const [lineInput, setLineInput] = useState<number | null>(null);
  const [hourlyFlipped, setHourlyFlipped] = useState(false);
  const [dailyFlipped, setDailyFlipped] = useState(false);
  const [monthlyFlipped, setMonthlyFlipped] = useState(false);
  const [settingsFlipped, setSettingsFlipped] = useState(false);
  const [dataAction, setDataAction] = useState<"export" | "import" | null>(null);
  const dataBusy = dataAction !== null;
  const importInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    document.documentElement.lang = language === "zh" ? "zh-CN" : "en-GB";
    document.title = t("meta.title");
  }, [language, t]);

  const connected = status?.connected ?? false;
  const unit: DeskUnit = settings?.unit ?? status?.unit ?? "cm";
  const unitLabel = t(unit === "cm" ? "unit.cm" : "unit.in");
  const hasHeight = connected && !!status?.height;
  const heightText = hasHeight ? formatDisplayNumber(status!.height!, unit) : "--";
  const limitsOn = limitsEnabled(settings);
  const limitsHint = limitsOn ? t("settings.hintBothLimits") : t("settings.hintSetLimits");
  const posture: DeskPosture | null =
    hasHeight && activity
      ? status!.height! >= activity.sit_stand_threshold_mm
        ? "standing"
        : "sitting"
      : null;

  const connectionLabel = connecting
    ? t("header.connecting")
    : status === null
      ? t("header.checking")
      : connected
        ? t("header.connected")
        : t("header.disconnected");
  const badgeStatus = connecting || status === null ? "processing" : connected ? "success" : "default";

  const heightNote = connecting
    ? t("height.connecting")
    : status === null
      ? t("height.checking")
      : !connected
        ? t("height.notConnected")
        : hasHeight
          ? t("height.live")
          : t("height.waiting");

  const daily = activity?.daily_stats ?? [];
  const weekly = activity?.weekly_stats ?? [];
  const monthly = activity?.monthly_stats ?? [];
  const yearly = activity?.yearly_stats ?? [];
  const hourly = activity?.hourly_distribution ?? [];
  const recent = activity?.recent ?? [];

  const minPlaceholder = settings?.min_mm != null ? formatDisplayNumber(settings.min_mm, unit) : "--";
  const maxPlaceholder = settings?.max_mm != null ? formatDisplayNumber(settings.max_mm, unit) : "--";
  const linePlaceholder =
    activity != null ? formatDisplayNumber(activity.sit_stand_threshold_mm, unit) : "--";

  const settingsHint = connecting
    ? t("settings.hintConnecting")
    : !connected
      ? t("settings.hintWaitingConnection")
      : settingsBusy
        ? t("settings.hintTalking")
        : !settingsLoaded
          ? t("settings.hintWaitingStable")
          : limitsHint;

  const directionLocked =
    settingsBusy || connecting || !connected || !settingsLoaded || steppingDirection !== null;
  const movementHint = limitsOn ? t("controls.hintOn") : t("controls.hintOff");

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
    if (ok) message.success(t("toast.settingsRefreshed"));
    else message.error(t("toast.refreshFailed"));
  };

  const handleSaveLine = async () => {
    if (lineInput === null) return;
    const effectiveThreshold = displayToMm(lineInput, unit);
    if (effectiveThreshold < 300 || effectiveThreshold > 2000) {
      message.warning(t("toast.lineRange"));
      return;
    }
    if (activity && Math.round(activity.sit_stand_threshold_mm) === effectiveThreshold) {
      setLineInput(null);
      return;
    }
    const ok = await saveSitStandLine(effectiveThreshold);
    if (ok) {
      setLineInput(null);
      message.success(t("toast.lineSaved"));
    }
  };

  const handleSaveLimits = () => {
    if (!settings) return;
    const effectiveMin = minInput === null ? settings.min_mm : displayToMm(minInput, unit);
    const effectiveMax = maxInput === null ? settings.max_mm : displayToMm(maxInput, unit);

    if (effectiveMin === null || effectiveMax === null) {
      message.warning(t("toast.enterMinMax"));
      return;
    }
    if (effectiveMin >= effectiveMax) {
      message.warning(t("toast.minBelowMax"));
      return;
    }
    if (effectiveMin < 300 || effectiveMax > 2000) {
      message.warning(t("toast.heightRange"));
      return;
    }

    const minText = formatDisplayNumber(effectiveMin, unit);
    const maxText = formatDisplayNumber(effectiveMax, unit);
    modal.confirm({
      title: t("modal.saveTitle"),
      content: t("modal.saveContent", { min: minText, max: maxText, unit: unitLabel }),
      okText: t("modal.saveOk"),
      cancelText: t("modal.cancel"),
      onOk: async () => {
        const ok = await saveLimits(effectiveMin, effectiveMax);
        if (ok) {
          setMinInput(null);
          setMaxInput(null);
          message.success(t("toast.heightLimitsSaved"));
        }
      },
    });
  };

  const handleToggleLimits = (nextOn: boolean) => {
    if (nextOn) {
      handleSaveLimits();
      return;
    }
    modal.confirm({
      title: t("modal.turnOffTitle"),
      content: t("modal.turnOffContent"),
      okText: t("modal.turnOffOk"),
      okButtonProps: { danger: true },
      cancelText: t("modal.cancel"),
      onOk: async () => {
        const ok = await clearLimits();
        if (ok) {
          setMinInput(null);
          setMaxInput(null);
          message.success(t("toast.heightLimitsOff"));
        }
      },
    });
  };

  const handleExport = async () => {
    if (dataBusy) return;
    setDataAction("export");
    try {
      const response = await fetch("/api/data/export", { cache: "no-store" });
      if (!response.ok) throw new Error(`Export failed with ${response.status}`);
      const blob = await response.blob();
      const disposition = response.headers.get("content-disposition") ?? "";
      const filename = /filename="([^"]+)"/.exec(disposition)?.[1] ?? "standdesk-backup.db";
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
    } catch (error) {
      console.error("Database export failed", error);
      message.error(t("toast.exportFailed"));
    } finally {
      setDataAction(null);
    }
  };

  const handleImportFile = (event: ReactChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || dataBusy) return;

    modal.confirm({
      title: t("settings.importConfirmTitle"),
      content: t("settings.importConfirmBody", { file: file.name }),
      okText: t("settings.importConfirm"),
      cancelText: t("modal.cancel"),
      onOk: async () => {
        setDataAction("import");
        try {
          const body = new FormData();
          body.append("file", file);
          const response = await fetch("/api/data/import", { method: "POST", body });
          let result: ActivityImportResponse | null = null;
          try {
            result = (await response.json()) as ActivityImportResponse;
          } catch {
            // handled below with the generic import error
          }
          if (!response.ok || !result?.success) {
            message.error(result?.error ?? t("toast.importFailed"));
            return;
          }

          const summary = result.summary;
          if (summary) {
            message.success(
              t("toast.importSuccess", {
                added: summary.activity_added,
                skipped: summary.activity_skipped,
              }),
            );
          }
          if (!(await refreshActivity())) {
            message.warning(t("toast.importActivityRefreshFailed"));
          }
        } catch (error) {
          console.error("Database import failed", error);
          message.error(t("toast.importFailed"));
        } finally {
          setDataAction(null);
        }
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
    onClick: (event: ReactMouseEvent<HTMLButtonElement>) => event.stopPropagation(),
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
              <div className={styles.brandMeta}>
                <div className={styles.brandSub}>{t("header.controlPanel")}</div>
                <Button
                  type="text"
                  size="small"
                  icon={<TranslationOutlined />}
                  className={styles.languageToggle}
                  onClick={() => setLanguage((current) => (current === "en" ? "zh" : "en"))}
                  aria-label={t("header.switchLanguage")}
                  title={t("header.switchLanguage")}
                >
                  {t(language === "en" ? "language.english" : "language.chinese")}
                </Button>
              </div>
            </div>
          </div>

          <div className={styles.headerMeta}>
            {status?.variant ? <Tag className={styles.variantTag}>{status.variant}</Tag> : null}
            <Badge status={badgeStatus} text={<span className={styles.statusText}>{connectionLabel}</span>} />
            {status !== null && !connected && !connecting ? (
              <Button size="small" icon={<LinkOutlined />} onClick={() => void autoConnect()}>
                {t("header.connectNow")}
              </Button>
            ) : null}
          </div>
        </header>

        <section className={styles.topGrid}>
          <div className={`${styles.settingsFlip} ${settingsFlipped ? styles.flipped : ""}`}>
            <div className={styles.flipInner}>
              <div
                className={`${styles.flipFace} ${styles.flipFront}`}
                aria-hidden={settingsFlipped}
                inert={settingsFlipped}
                onClick={() => setSettingsFlipped(true)}
              >
                <Card className={styles.primaryGroup}>
                  <Card
                    className={styles.heightCard}
                    title={<span className={styles.eyebrow}>{t("height.title")}</span>}
                  >
                    {posture ? (
                      <span
                        className={`${styles.posture} ${
                          posture === "standing" ? styles.postureStanding : styles.postureSitting
                        }`}
                        title={t(posture === "standing" ? "posture.above" : "posture.below")}
                      >
                        <PostureIcon posture={posture} size={22} />
                        {t(posture === "standing" ? "posture.standing" : "posture.sitting")}
                      </span>
                    ) : null}
                    <div className={styles.heightRow}>
                      <span
                  className={`${styles.heightNumber} ${
                    heightText.length >= 5 ? styles.heightNumberCompact : ""
                  }`}
                >
                  {heightText}
                </span>
                      <span className={styles.heightUnit}>{unitLabel}</span>
                    </div>
                    <Text type="secondary" className={styles.heightNote}>
                      {heightNote}
                    </Text>
                  </Card>

                  <Card
                    title={t("controls.title")}
                    className={styles.controlCard}
                    extra={
                      <button
                        type="button"
                        className={styles.flipHint}
                        aria-label={t("settings.showSettings")}
                        title={t("settings.showSettings")}
                        tabIndex={settingsFlipped ? -1 : 0}
                        onClick={(event) => {
                          event.stopPropagation();
                          setSettingsFlipped(true);
                        }}
                      >
                        <span className={styles.flipHintLabel}>{t("settings.title")}</span> <SwapOutlined />
                      </button>
                    }
                  >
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
                          <span className={styles.directionLabel}>{t("controls.up")}</span>
                        </Button>
                        <Button
                          type="primary"
                          size="large"
                          icon={<ArrowDownOutlined />}
                          className={holdingDirection === "down" ? styles.held : ""}
                          disabled={directionLocked || (holdingDirection !== null && holdingDirection !== "down")}
                          {...holdHandlers("down")}
                        >
                          <span className={styles.directionLabel}>{t("controls.down")}</span>
                        </Button>
                      </div>

                      <Text type="secondary" className={styles.controlHint}>
                        {movementHint}
                      </Text>
                    </div>
                  </Card>
                </Card>
              </div>

              <div
                className={`${styles.flipFace} ${styles.flipBack}`}
                aria-hidden={!settingsFlipped}
                inert={!settingsFlipped}
                onClick={() => setSettingsFlipped(false)}
              >
                <Card
                  title={t("settings.title")}
                  className={`${styles.settingsBackCard} ${settingsDisabled ? styles.dimmed : ""}`}
                  extra={
                    <span
                      className={styles.cardHeadActions}
                      onClick={(event) => event.stopPropagation()}
                    >
                      <Button
                        type="text"
                        size="small"
                        icon={<ReloadOutlined />}
                        onClick={() => void handleRefresh()}
                        disabled={settingsDisabled}
                      >
                        {t("settings.refresh")}
                      </Button>
                      <button
                        type="button"
                        className={styles.flipHint}
                        aria-label={t("settings.showControls")}
                        title={t("settings.showControls")}
                        tabIndex={settingsFlipped ? 0 : -1}
                        onClick={(event) => {
                          event.stopPropagation();
                          setSettingsFlipped(false);
                        }}
                      >
                        <span className={styles.flipHintLabel}>{t("controls.title")}</span> <SwapOutlined />
                      </button>
                    </span>
                  }
                >
                  <div
                    className={styles.settingsScroll}
                    onClick={(event) => event.stopPropagation()}
                  >
                    <div className={styles.settingsContent}>
                      <div className={styles.settingsUnit}>
                    <div className={styles.settingsRow}>
                      <Text className={styles.settingsLabel}>{t("settings.displayUnits")}</Text>
                      <Segmented
                        value={unit}
                        disabled={settingsDisabled}
                        options={[
                          { label: t("unit.cm"), value: "cm" },
                          { label: t("unit.in"), value: "in" },
                        ]}
                        onChange={(value) => void handleUnitChange(value as DeskUnit)}
                      />
                    </div>

                    <div className={styles.settingsRow}>
                      <span className={styles.settingsLabelRow}>
                        <Text className={styles.settingsLabel}>{t("settings.sitStandLine")}</Text>
                        <Tooltip title={t("settings.lineHint")} trigger={["hover", "focus"]}>
                          <button
                            type="button"
                            className={styles.infoHint}
                            aria-label={t("settings.lineHintAria")}
                          >
                            <InfoCircleOutlined />
                          </button>
                        </Tooltip>
                      </span>
                      <div className={styles.lineControl}>
                        <InputNumber<number>
                          className={styles.lineInput}
                          aria-label={t("settings.sitStandLineAria")}
                          value={lineInput}
                          onChange={(value) => setLineInput(typeof value === "number" ? value : null)}
                          onBlur={() => void handleSaveLine()}
                          onPressEnter={() => void handleSaveLine()}
                          placeholder={linePlaceholder}
                          controls={false}
                          step={0.1}
                          disabled={settingsDisabled}
                        />
                        <span className={styles.fieldUnit}>{unitLabel}</span>
                      </div>
                    </div>
                    <div className={styles.settingsRow}>
                      <Text className={styles.settingsLabel}>{t("settings.heightLimits")}</Text>
                      <div className={styles.switchControl}>
                        <span className={styles.switchState}>{limitsOn ? t("settings.on") : t("settings.off")}</span>
                        <Switch
                          checked={limitsOn}
                          disabled={settingsDisabled}
                          onChange={(checked) => handleToggleLimits(checked)}
                        />
                      </div>
                    </div>

                    {limitsOn ? (
                      <div className={styles.limitBundle}>
                        <div className={styles.limitFields}>
                          <div className={styles.field}>
                            <label htmlFor="limit-min" className={styles.fieldLabel}>
                              {t("settings.min")}
                            </label>
                            <div className={styles.fieldControl}>
                              <InputNumber<number>
                                id="limit-min"
                                aria-label={t("settings.minAria")}
                                value={minInput}
                                onChange={(value) => setMinInput(typeof value === "number" ? value : null)}
                                placeholder={minPlaceholder}
                                disabled={settingsDisabled}
                                controls={false}
                                step={0.1}
                              />
                              <span className={styles.fieldUnit}>{unitLabel}</span>
                            </div>
                          </div>
                          <div className={styles.field}>
                            <label htmlFor="limit-max" className={styles.fieldLabel}>
                              {t("settings.max")}
                            </label>
                            <div className={styles.fieldControl}>
                              <InputNumber<number>
                                id="limit-max"
                                aria-label={t("settings.maxAria")}
                                value={maxInput}
                                onChange={(value) => setMaxInput(typeof value === "number" ? value : null)}
                                placeholder={maxPlaceholder}
                                disabled={settingsDisabled}
                                controls={false}
                                step={0.1}
                              />
                              <span className={styles.fieldUnit}>{unitLabel}</span>
                            </div>
                          </div>
                        </div>
                        <Button
                          type="primary"
                          className={styles.limitSaveButton}
                          disabled={settingsDisabled}
                          onClick={() => handleSaveLimits()}
                        >
                          {t("settings.saveLimits")}
                        </Button>
                      </div>
                    ) : null}

                    <Text type="secondary" className={styles.settingsNote}>
                      {settingsHint}
                    </Text>
                      </div>

                    <div className={styles.dataUnit}>
                      <span className={styles.settingsLabelRow}>
                        <Text className={styles.settingsLabel}>{t("settings.dataTitle")}</Text>
                        <Tooltip title={t("settings.dataHint")} trigger={["hover", "focus"]}>
                          <button
                            type="button"
                            className={styles.infoHint}
                            aria-label={t("settings.dataHintAria")}
                          >
                            <InfoCircleOutlined />
                          </button>
                        </Tooltip>
                      </span>
                      <div className={styles.dataActions}>
                        <Button
                          icon={<DownloadOutlined />}
                          loading={dataAction === "export"}
                          disabled={dataBusy && dataAction !== "export"}
                          aria-label={t("settings.exportData")}
                          title={t("settings.exportData")}
                          onClick={() => void handleExport()}
                        >
                          {t("settings.exportAction")}
                        </Button>
                        <Button
                          icon={<UploadOutlined />}
                          loading={dataAction === "import"}
                          disabled={dataBusy && dataAction !== "import"}
                          aria-label={t("settings.importData")}
                          title={t("settings.importData")}
                          onClick={() => importInputRef.current?.click()}
                        >
                          {dataAction === "import" ? t("settings.importing") : t("settings.importAction")}
                        </Button>
                        <input
                          ref={importInputRef}
                          type="file"
                          className={styles.dataFileInput}
                          accept=".db,.sqlite,.sqlite3,application/vnd.sqlite3,application/octet-stream"
                          onChange={handleImportFile}
                        />
                      </div>
                    </div>
                    </div>
                  </div>
                </Card>
              </div>
            </div>
          </div>

          <div className={`${styles.hourlyFlip} ${hourlyFlipped ? styles.flipped : ""}`}>
            <div className={styles.flipInner}>
              <div
                className={`${styles.flipFace} ${styles.flipFront}`}
                aria-hidden={hourlyFlipped}
                onClick={() => setHourlyFlipped(true)}
              >
                <HourlyDistributionChart
                  hourly={hourly}
                  t={t}
                  className={styles.hourlyTopCard}
                  extra={
                    <button
                      type="button"
                      className={styles.flipHint}
                      aria-label={t("charts.showRecent")}
                      title={t("charts.showRecent")}
                      tabIndex={hourlyFlipped ? -1 : 0}
                      onClick={(event) => {
                        event.stopPropagation();
                        setHourlyFlipped(true);
                      }}
                    >
                      <span className={styles.flipHintLabel}>{t("charts.recentActivity")}</span> <SwapOutlined />
                    </button>
                  }
                />
              </div>

              <div
                className={`${styles.flipFace} ${styles.flipBack}`}
                aria-hidden={!hourlyFlipped}
                onClick={() => setHourlyFlipped(false)}
              >
                <Card
                  title={t("charts.recentActivity")}
                  className={`${styles.chartCard} ${styles.recentCard}`}
                  extra={
                    <button
                      type="button"
                      className={styles.flipHint}
                      aria-label={t("charts.showHourly")}
                      title={t("charts.showHourly")}
                      tabIndex={hourlyFlipped ? 0 : -1}
                      onClick={(event) => {
                        event.stopPropagation();
                        setHourlyFlipped(false);
                      }}
                    >
                      <span className={styles.flipHintLabel}>{t("charts.hourlyDistribution")}</span> <SwapOutlined />
                    </button>
                  }
                >
                  {recent.length === 0 ? (
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("charts.recentEmpty")} />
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
                              <span className={styles.recentLabel}>
                                <Tag style={recentPositionStyle(item.position)}>
                                  <PostureIcon
                                    posture={item.position === "sit" ? "sitting" : "standing"}
                                    size={14}
                                  />
                                  {item.position === "sit" ? t("charts.sit") : t("charts.stand")}
                                </Tag>
                              </span>
                              <Text className={styles.recentTime}>{item.time}</Text>
                              <Text type="secondary" className={styles.recentDate}>
                                {item.date}
                              </Text>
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

        <div className={styles.activityRow}>
          <div className={`${styles.activityFlip} ${dailyFlipped ? styles.flipped : ""}`}>
            <div className={styles.flipInner}>
              <div
                className={`${styles.flipFace} ${styles.flipFront}`}
                aria-hidden={dailyFlipped}
                onClick={() => setDailyFlipped(true)}
              >
                <DailyActivityChart
                  daily={daily}
                  t={t}
                  extra={
                    <button
                      type="button"
                      className={styles.flipHint}
                      aria-label={t("charts.showWeekly")}
                      title={t("charts.showWeekly")}
                      tabIndex={dailyFlipped ? -1 : 0}
                      onClick={(event) => {
                        event.stopPropagation();
                        setDailyFlipped(true);
                      }}
                    >
                      <span className={styles.flipHintLabel}>{t("charts.weeklyActivity")}</span>{" "}
                      <SwapOutlined />
                    </button>
                  }
                />
              </div>

              <div
                className={`${styles.flipFace} ${styles.flipBack}`}
                aria-hidden={!dailyFlipped}
                onClick={() => setDailyFlipped(false)}
              >
                <WeeklyActivityChart
                  weekly={weekly}
                  t={t}
                  language={language}
                  extra={
                    <button
                      type="button"
                      className={styles.flipHint}
                      aria-label={t("charts.showDaily")}
                      title={t("charts.showDaily")}
                      tabIndex={dailyFlipped ? 0 : -1}
                      onClick={(event) => {
                        event.stopPropagation();
                        setDailyFlipped(false);
                      }}
                    >
                      <span className={styles.flipHintLabel}>{t("charts.dailyTitle")}</span>{" "}
                      <SwapOutlined />
                    </button>
                  }
                />
              </div>
            </div>
          </div>

          <div className={`${styles.activityFlip} ${monthlyFlipped ? styles.flipped : ""}`}>
            <div className={styles.flipInner}>
              <div
                className={`${styles.flipFace} ${styles.flipFront}`}
                aria-hidden={monthlyFlipped}
                onClick={() => setMonthlyFlipped(true)}
              >
                <MonthlyActivityChart
                  monthly={monthly}
                  t={t}
                  language={language}
                  extra={
                    <button
                      type="button"
                      className={styles.flipHint}
                      aria-label={t("charts.showYearly")}
                      title={t("charts.showYearly")}
                      tabIndex={monthlyFlipped ? -1 : 0}
                      onClick={(event) => {
                        event.stopPropagation();
                        setMonthlyFlipped(true);
                      }}
                    >
                      <span className={styles.flipHintLabel}>{t("charts.yearlyActivity")}</span>{" "}
                      <SwapOutlined />
                    </button>
                  }
                />
              </div>

              <div
                className={`${styles.flipFace} ${styles.flipBack}`}
                aria-hidden={!monthlyFlipped}
                onClick={() => setMonthlyFlipped(false)}
              >
                <YearlyActivityChart
                  yearly={yearly}
                  t={t}
                  extra={
                    <button
                      type="button"
                      className={styles.flipHint}
                      aria-label={t("charts.showMonthly")}
                      title={t("charts.showMonthly")}
                      tabIndex={monthlyFlipped ? 0 : -1}
                      onClick={(event) => {
                        event.stopPropagation();
                        setMonthlyFlipped(false);
                      }}
                    >
                      <span className={styles.flipHintLabel}>{t("charts.monthlyActivity")}</span>{" "}
                      <SwapOutlined />
                    </button>
                  }
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
