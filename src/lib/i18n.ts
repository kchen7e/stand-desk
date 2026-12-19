export type Language = "en" | "zh";

const en = {
  "meta.title": "StandDesk Control",

  "header.controlPanel": "Control Panel",
  "header.connected": "Connected",
  "header.connecting": "Connecting…",
  "header.checking": "Checking…",
  "header.disconnected": "Disconnected",
  "header.connectNow": "Connect Now",
  "header.switchLanguage": "Switch to Chinese",
  "language.english": "English",
  "language.chinese": "中文",
  "unit.cm": "cm",
  "unit.in": "in",

  "height.title": "Current Height",
  "height.live": "Live from the desk controller",
  "height.connecting": "Connecting to the desk…",
  "height.checking": "Checking the desk connection…",
  "height.notConnected": "Not connected — use Connect Now to connect.",
  "height.waiting": "Connected — waiting for a height reading…",

  "posture.sitting": "Sitting",
  "posture.standing": "Standing",
  "posture.above": "Above the Sit / Stand Line",
  "posture.below": "Below the Sit / Stand Line",

  "controls.title": "Desk Controls",
  "controls.up": "Up",
  "controls.down": "Down",
  "controls.hintOn":
    "Click for one step; hold to move; release to stop. Stops at your height limit.",
  "controls.hintOff":
    "Click for one step; hold to move; release to stop. Height limits are off.",

  "charts.dailyTitle": "Daily Activity",
  "charts.hourlyTitle": "Hourly Distribution",
  "charts.stand": "Stand",
  "charts.sit": "Sit",
  "charts.minuteUnit": "min",
  "charts.hourUnit": "h",
  "charts.hourSuffix": "h",
  "charts.dailyEmpty": "No activity recorded yet.",
  "charts.weeklyTitle": "Weekly Activity ({month})",
  "charts.weeklyActivity": "Weekly Activity",
  "charts.showWeekly": "Show Weekly Activity",
  "charts.showDaily": "Show Daily Activity",
  "charts.weeklyEmpty": "No activity recorded this month yet.",
  "charts.monthlyTitle": "Monthly Activity ({year})",
  "charts.monthlyActivity": "Monthly Activity",
  "charts.showMonthly": "Show Monthly Activity",
  "charts.monthlyEmpty": "No activity recorded this year yet.",
  "charts.yearlyTitle": "Yearly Activity",
  "charts.yearlyActivity": "Yearly Activity",
  "charts.showYearly": "Show Yearly Activity",
  "charts.yearlyEmpty": "No activity recorded yet.",
  "charts.recentEmpty": "No recent activity recorded yet.",
  "charts.recentActivity": "Recent Activity",
  "charts.hourlyDistribution": "Hourly Distribution",
  "charts.showRecent": "Show Recent Activity",
  "charts.showHourly": "Show Hourly Distribution",

  "weekday.sun": "Sun",
  "weekday.mon": "Mon",
  "weekday.tue": "Tue",
  "weekday.wed": "Wed",
  "weekday.thu": "Thu",
  "weekday.fri": "Fri",
  "weekday.sat": "Sat",

  "settings.title": "Desk Settings",
  "settings.refresh": "Refresh",
  "settings.displayUnits": "Display Units",
  "settings.sitStandLine": "Sit / Stand Line",
  "settings.lineHint":
    "Heights below the line count as Sit; heights at or above count as Stand. Leaving this field saves the line and recalculates all activity.",
  "settings.showSettings": "Show Desk Settings",
  "settings.showControls": "Show Desk Controls",
  "settings.lineHintAria": "About the Sit / Stand Line",
  "settings.heightLimits": "Height Limits",
  "settings.min": "Min",
  "settings.max": "Max",
  "settings.on": "On",
  "settings.off": "Off",
  "settings.save": "Save",
  "settings.saveLimits": "Save limits",
  "settings.sitStandLineAria": "Sit / Stand Line",
  "settings.minAria": "Minimum Height",
  "settings.maxAria": "Maximum Height",
  "settings.hintBothLimits": "Height limits are active.",
  "settings.hintSetLimits": "Turn on Height Limits to edit and save the minimum and maximum.",
  "settings.hintConnecting":
    "Connecting to the desk — settings are locked until it is ready.",
  "settings.hintWaitingConnection": "Waiting for the desk connection — settings are locked.",
  "settings.hintTalking": "Talking to the desk…",
  "settings.hintWaitingStable":
    "Waiting for a stable height reading before loading settings…",
  "settings.dataTitle": "Data Import & Export",
  "settings.dataHint":
    "Export a single SQLite backup of this desk and its activity, or merge a same-desk earlier backup into this data.",
  "settings.dataHintAria": "About data import and export",
  "settings.exportData": "Export database",
  "settings.importData": "Import database",
  "settings.exportAction": "Export",
  "settings.importAction": "Import",
  "settings.importConfirmTitle": "Merge database into current data?",
  "settings.importConfirmBody":
    "Merge “{file}” into your current data? Existing records are kept and matching height samples are skipped.",
  "settings.importConfirm": "Merge database",
  "settings.importing": "Importing…",

  "modal.saveTitle": "Save Height Limits?",
  "modal.saveContent":
    "The desk will travel to the minimum and maximum heights ({min}–{max} {unit}) to store the limits, then return. Make sure the area around the desk is clear and nobody is in the way.",
  "modal.saveContentWithLine":
    "The Sit / Stand Line will be saved at {threshold} {unit}. The desk will then travel to the minimum and maximum heights ({min}–{max} {unit}) to store the limits, then return. Make sure the area around the desk is clear and nobody is in the way.",
  "modal.saveOk": "Save & Move Desk",
  "modal.cancel": "Cancel",
  "modal.turnOffTitle": "Turn Height Limits Off?",
  "modal.turnOffContent": "This clears both the minimum and maximum height limits.",
  "modal.turnOffOk": "Turn Off",

  "toast.settingsRefreshed": "Settings refreshed.",
  "toast.refreshFailed": "Could not refresh settings.",
  "toast.enterMinMax": "Enter a minimum and a maximum height.",
  "toast.minBelowMax": "The minimum must be below the maximum.",
  "toast.heightRange": "Heights must be between 30 and 200 cm.",
  "toast.lineRange": "The Sit / Stand Line must be between 30 and 200 cm.",
  "toast.lineSaved": "Sit / Stand Line saved.",
  "toast.heightLimitsSaved": "Height limits saved.",
  "toast.settingsSaved": "Settings saved.",
  "toast.heightLimitsOff": "Height limits turned off.",
  "toast.importSuccess": "Import complete: {added} activity samples added, {skipped} duplicates skipped.",
  "toast.importFailed": "Could not import the database.",
  "toast.exportFailed": "Could not export the database.",
  "toast.importActivityRefreshFailed":
    "Import succeeded, but the activity view could not refresh. Reload the page to see the merged data.",

  "errors.settingsRejected": "The desk rejected that settings change.",
  "errors.serviceUnreachable": "Could not reach the desk service.",
  "errors.startMoving": "Could not start moving.",
  "errors.moveDesk": "Could not move the desk.",
  "errors.updateLine": "Could not update the Sit / Stand Line.",
  "errors.invalidDirection": "Invalid direction.",
  "errors.couldNotConnect": "Could not connect to the desk.",
  "errors.unknownAction": "Unknown action.",
  "errors.invalidUnit": "Invalid unit.",
  "errors.savingLimits": "Height limits are being saved.",
  "errors.enterMinMax": "Enter a minimum and a maximum height.",
  "errors.unknownCommand": "Unknown command.",
  "errors.connectPowered":
    "Could not connect to the desk. Make sure it is powered on.",
  "errors.enterLineHeight": "Enter a height for the Sit / Stand Line.",
  "errors.lineRange": "The Sit / Stand Line must be between 30 and 200 cm.",
  "errors.notConnected": "Not connected to the desk.",
  "errors.alreadyMoving": "The desk is already moving.",
  "errors.noHeightReading": "No height reading from the desk yet.",
  "errors.limitsNotLoaded": "Height limits are not loaded yet.",
  "errors.maxLimitReached": "Maximum height limit reached.",
  "errors.minLimitReached": "Minimum height limit reached.",
  "errors.savingLimitsAgain": "Height limits are already being saved.",
  "errors.limitsOutOfRange":
    "Height limits must be between 30 and 200 cm, with the minimum below the maximum.",
  "errors.cancelled": "Cancelled.",
  "errors.minNotReached": "The desk did not reach the new minimum height.",
  "errors.maxNotReached": "The desk did not reach the new maximum height.",
  "errors.deskNotFound":
    "Desk not found. Make sure it is powered on and press a button on the desk to wake it.",
};

export type MessageKey = keyof typeof en;

const zh: Record<MessageKey, string> = {
  "meta.title": "StandDesk 控制面板",

  "header.controlPanel": "控制面板",
  "header.connected": "已连接",
  "header.connecting": "连接中…",
  "header.checking": "检查中…",
  "header.disconnected": "未连接",
  "header.connectNow": "立即连接",
  "header.switchLanguage": "切换到英文",
  "language.english": "English",
  "language.chinese": "中文",
  "unit.cm": "厘米",
  "unit.in": "英寸",

  "height.title": "当前高度",
  "height.live": "实时读取自升降桌控制器",
  "height.connecting": "正在连接升降桌…",
  "height.checking": "正在检查升降桌连接…",
  "height.notConnected": "未连接 — 请点击“立即连接”。",
  "height.waiting": "已连接 — 正在等待高度读数…",

  "posture.sitting": "坐姿",
  "posture.standing": "站姿",
  "posture.above": "高于坐站分界线",
  "posture.below": "低于坐站分界线",

  "controls.title": "升降桌控制",
  "controls.up": "上升",
  "controls.down": "下降",
  "controls.hintOn":
    "单击移动一步；按住持续移动；松开停止。到达高度限制时停止。",
  "controls.hintOff":
    "单击移动一步；按住持续移动；松开停止。高度限制已关闭。",

  "charts.dailyTitle": "每日活动",
  "charts.hourlyTitle": "每小时活动分布",
  "charts.stand": "站立",
  "charts.sit": "坐下",
  "charts.minuteUnit": "分钟",
  "charts.hourUnit": "小时",
  "charts.hourSuffix": "时",
  "charts.dailyEmpty": "尚未记录任何活动。",
  "charts.weeklyTitle": "每周活动（{month}）",
  "charts.weeklyActivity": "每周活动",
  "charts.showWeekly": "显示每周活动",
  "charts.showDaily": "显示每日活动",
  "charts.weeklyEmpty": "本月尚未记录任何活动。",
  "charts.monthlyTitle": "每月活动（{year}）",
  "charts.monthlyActivity": "每月活动",
  "charts.showMonthly": "显示每月活动",
  "charts.monthlyEmpty": "今年尚未记录任何活动。",
  "charts.yearlyTitle": "每年活动",
  "charts.yearlyActivity": "每年活动",
  "charts.showYearly": "显示每年活动",
  "charts.yearlyEmpty": "尚未记录任何活动。",
  "charts.recentEmpty": "尚未记录最近活动。",
  "charts.recentActivity": "最近活动",
  "charts.hourlyDistribution": "每小时活动分布",
  "charts.showRecent": "显示最近活动",
  "charts.showHourly": "显示每小时活动分布",

  "weekday.sun": "周日",
  "weekday.mon": "周一",
  "weekday.tue": "周二",
  "weekday.wed": "周三",
  "weekday.thu": "周四",
  "weekday.fri": "周五",
  "weekday.sat": "周六",

  "settings.title": "升降桌设置",
  "settings.refresh": "刷新",
  "settings.displayUnits": "显示单位",
  "settings.sitStandLine": "坐站分界线",
  "settings.lineHint":
    "低于分界线的计为坐，等于或高于分界线的计为站。离开此输入框会保存分界线并重新计算所有活动。",
  "settings.showSettings": "显示升降桌设置",
  "settings.showControls": "显示升降桌控制",
  "settings.lineHintAria": "关于坐站分界线",
  "settings.heightLimits": "高度限制",
  "settings.min": "最低",
  "settings.max": "最高",
  "settings.on": "开",
  "settings.off": "关",
  "settings.save": "保存",
  "settings.saveLimits": "保存限制",
  "settings.sitStandLineAria": "坐站分界线",
  "settings.minAria": "最低高度",
  "settings.maxAria": "最高高度",
  "settings.hintBothLimits": "高度限制已启用",
  "settings.hintSetLimits": "开启高度限制后即可编辑并保存最低和最高高度。",
  "settings.hintConnecting": "正在连接升降桌 — 就绪前设置已锁定。",
  "settings.hintWaitingConnection": "正在等待升降桌连接 — 设置已锁定。",
  "settings.hintTalking": "正在与升降桌通信…",
  "settings.hintWaitingStable": "正在等待稳定的高度读数以加载设置…",
  "settings.dataTitle": "数据导入与导出",
  "settings.dataHint": "导出此升降桌的单个 SQLite 备份，或将同一升降桌的此前的备份合并到当前数据中。",
  "settings.dataHintAria": "关于数据导入与导出",
  "settings.exportData": "导出数据库",
  "settings.importData": "导入数据库",
  "settings.exportAction": "导出",
  "settings.importAction": "导入",
  "settings.importConfirmTitle": "将数据库合并到当前数据？",
  "settings.importConfirmBody":
    "将“{file}”合并到当前数据？现有记录会保留，重复的高度采样会被跳过。",
  "settings.importConfirm": "合并数据库",
  "settings.importing": "正在导入…",

  "modal.saveTitle": "保存高度限制？",
  "modal.saveContent":
    "升降桌将移动到最低和最高高度（{min}–{max} {unit}）以保存限制，然后返回。请确保升降桌周围区域清空，且无人阻挡。",
  "modal.saveContentWithLine":
    "坐站分界线将保存为 {threshold} {unit}。升降桌随后将移动到最低和最高高度（{min}–{max} {unit}）以保存限制，然后返回。请确保升降桌周围区域清空，且无人阻挡。",
  "modal.saveOk": "保存并移动升降桌",
  "modal.cancel": "取消",
  "modal.turnOffTitle": "关闭高度限制？",
  "modal.turnOffContent": "这将清除最低和最高高度限制。",
  "modal.turnOffOk": "关闭",

  "toast.settingsRefreshed": "设置已刷新。",
  "toast.refreshFailed": "无法刷新设置。",
  "toast.enterMinMax": "请输入最低和最高高度。",
  "toast.minBelowMax": "最低高度必须低于最高高度。",
  "toast.heightRange": "高度必须在 30 到 200 厘米之间。",
  "toast.lineRange": "坐站分界线必须在 30 到 200 厘米之间。",
  "toast.lineSaved": "坐站分界线已保存。",
  "toast.heightLimitsSaved": "高度限制已保存。",
  "toast.settingsSaved": "设置已保存。",
  "toast.heightLimitsOff": "高度限制已关闭。",
  "toast.importSuccess": "导入完成：新增 {added} 条活动记录，跳过 {skipped} 条重复记录。",
  "toast.importFailed": "无法导入数据库。",
  "toast.exportFailed": "无法导出数据库。",
  "toast.importActivityRefreshFailed": "导入成功，但活动视图无法刷新。请重新加载页面查看合并后的数据。",

  "errors.settingsRejected": "升降桌拒绝了该设置更改。",
  "errors.serviceUnreachable": "无法连接升降桌服务。",
  "errors.startMoving": "无法开始移动。",
  "errors.moveDesk": "无法移动升降桌。",
  "errors.updateLine": "无法更新坐站分界线。",
  "errors.invalidDirection": "无效的移动方向。",
  "errors.couldNotConnect": "无法连接到升降桌。",
  "errors.unknownAction": "未知操作。",
  "errors.invalidUnit": "无效的单位。",
  "errors.savingLimits": "正在保存高度限制。",
  "errors.enterMinMax": "请输入最低和最高高度。",
  "errors.unknownCommand": "未知命令。",
  "errors.connectPowered": "无法连接到升降桌。请确认已接通电源。",
  "errors.enterLineHeight": "请输入坐站分界线的高度。",
  "errors.lineRange": "坐站分界线必须在 30 到 200 厘米之间。",
  "errors.notConnected": "未连接到升降桌。",
  "errors.alreadyMoving": "升降桌正在移动。",
  "errors.noHeightReading": "尚未收到升降桌的高度读数。",
  "errors.limitsNotLoaded": "尚未加载高度限制。",
  "errors.maxLimitReached": "已达到最高高度限制。",
  "errors.minLimitReached": "已达到最低高度限制。",
  "errors.savingLimitsAgain": "正在保存高度限制。",
  "errors.limitsOutOfRange":
    "高度限制必须在 30 到 200 厘米之间，且最低高度必须低于最高高度。",
  "errors.cancelled": "已取消。",
  "errors.minNotReached": "升降桌未到达新的最低高度。",
  "errors.maxNotReached": "升降桌未到达新的最高高度。",
  "errors.deskNotFound":
    "未找到升降桌。请确认已接通电源，并按下升降桌上的按钮将其唤醒。",
};

const MESSAGES: Record<Language, Record<MessageKey, string>> = { en, zh };

export type Translator = (
  key: MessageKey,
  params?: Record<string, string | number>,
) => string;

export function getTranslator(language: Language): Translator {
  const messages = MESSAGES[language];
  return (key, params) => {
    let text = messages[key];
    if (params) {
      for (const [name, value] of Object.entries(params)) {
        text = text.replaceAll(`{${name}}`, String(value));
      }
    }
    return text;
  };
}

/** Map backend error strings to dictionary keys so known errors can be localised. */
const SERVER_MESSAGE_KEYS: Record<string, MessageKey> = {
  "Invalid direction.": "errors.invalidDirection",
  "Could not connect to the desk.": "errors.couldNotConnect",
  "Unknown action.": "errors.unknownAction",
  "Invalid unit.": "errors.invalidUnit",
  "Height limits are being saved.": "errors.savingLimits",
  "Enter a minimum and a maximum height.": "errors.enterMinMax",
  "Unknown command.": "errors.unknownCommand",
  "Could not connect to the desk. Make sure it is powered on.": "errors.connectPowered",
  "Enter a height for the Sit / Stand Line.": "errors.enterLineHeight",
  "The Sit / Stand Line must be between 30 and 200 cm.": "errors.lineRange",
  "Not connected to the desk.": "errors.notConnected",
  "The desk is already moving.": "errors.alreadyMoving",
  "No height reading from the desk yet.": "errors.noHeightReading",
  "Height limits are not loaded yet.": "errors.limitsNotLoaded",
  "Maximum height limit reached.": "errors.maxLimitReached",
  "Minimum height limit reached.": "errors.minLimitReached",
  "Height limits are already being saved.": "errors.savingLimitsAgain",
  "Height limits must be between 30 and 200 cm, with the minimum below the maximum.":
    "errors.limitsOutOfRange",
  "Cancelled.": "errors.cancelled",
  "The desk did not reach the new minimum height.": "errors.minNotReached",
  "The desk did not reach the new maximum height.": "errors.maxNotReached",
  "Desk not found. Make sure it is powered on and press a button on the desk to wake it.":
    "errors.deskNotFound",
};

export function localizeServerMessage(
  message: string | undefined,
  t: Translator,
  fallbackKey: MessageKey,
): string {
  if (!message) return t(fallbackKey);
  const key = SERVER_MESSAGE_KEYS[message];
  return key ? t(key) : message;
}
