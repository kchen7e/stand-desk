const APP_URL = "http://localhost:3000/";
const WINDOW_SIZE = { width: 1280, height: 820 };
const WINDOW_KEY = "standDeskWindowId";

async function openStandDesk() {
  const stored = await chrome.storage.session.get(WINDOW_KEY);
  const windowId = stored[WINDOW_KEY];

  if (typeof windowId === "number") {
    try {
      await chrome.windows.update(windowId, { focused: true });
      return;
    } catch {
      // The previous StandDesk window was closed; fall through and create one.
    }
  }

  const created = await chrome.windows.create({
    url: APP_URL,
    type: "popup",
    width: WINDOW_SIZE.width,
    height: WINDOW_SIZE.height,
    focused: true,
  });
  if (created?.id !== undefined) {
    await chrome.storage.session.set({ [WINDOW_KEY]: created.id });
  }
}

chrome.action.onClicked.addListener(() => {
  void openStandDesk();
});

chrome.windows.onRemoved.addListener(async (windowId) => {
  const stored = await chrome.storage.session.get(WINDOW_KEY);
  if (stored[WINDOW_KEY] === windowId) {
    await chrome.storage.session.remove(WINDOW_KEY);
  }
});
