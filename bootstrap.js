/* global APP_SHUTDOWN, ChromeUtils, Ci, Services, Zotero */

"use strict";

const MENU_ID = "browser-tabs-menuitem";
const STYLE_ID = "browser-tabs-styles";
const DEFAULT_HOME = "https://www.google.com/";
const SEARCH_URL = "https://www.google.com/search?q=";

let rootURI;
const windowStates = new Map();

function install() {}
function uninstall() {}

function startup({ rootURI: pluginRootURI }) {
  rootURI = pluginRootURI;
  for (const win of Zotero.getMainWindows()) {
    attachToWindow(win);
  }
}

function shutdown(_data, reason) {
  if (reason === APP_SHUTDOWN) return;
  for (const win of Zotero.getMainWindows()) {
    detachFromWindow(win);
  }
  windowStates.clear();
  rootURI = undefined;
}

function onMainWindowLoad({ window }) {
  attachToWindow(window);
}

function onMainWindowUnload({ window }) {
  detachFromWindow(window);
}

function attachToWindow(win) {
  if (!win || windowStates.has(win) || !win.Zotero_Tabs) return;

  const state = {
    tabs: new Map(),
    menuItem: null,
    keyHandler: null,
  };
  windowStates.set(win, state);

  injectStyles(win);
  installMenuItem(win, state);

  state.keyHandler = (event) => {
    if (event.defaultPrevented || event.repeat) return;
    if (event.altKey && event.ctrlKey && !event.metaKey && event.key.toLowerCase() === "b") {
      event.preventDefault();
      openBrowserTab(win, DEFAULT_HOME);
    }
  };
  win.addEventListener("keydown", state.keyHandler, true);
}

function detachFromWindow(win) {
  const state = windowStates.get(win);
  if (!state) return;

  win.removeEventListener("keydown", state.keyHandler, true);
  state.menuItem?.remove();

  const tabIDs = Array.from(state.tabs.keys());
  if (tabIDs.length) {
    try {
      win.Zotero_Tabs.close(tabIDs);
    }
    catch (error) {
      Zotero.logError(error);
    }
  }

  win.document.getElementById(STYLE_ID)?.remove();
  windowStates.delete(win);
}

function injectStyles(win) {
  const doc = win.document;
  if (doc.getElementById(STYLE_ID)) return;

  const style = doc.createElementNS("http://www.w3.org/1999/xhtml", "style");
  style.id = STYLE_ID;
  style.textContent = `
    .browser-tabs-root {
      min-width: 0;
      min-height: 0;
      background: var(--material-background, Canvas);
      color: var(--fill-primary, CanvasText);
    }
    .browser-tabs-toolbar {
      gap: 4px;
      padding: 6px 8px;
      border-bottom: 1px solid var(--fill-quinary, color-mix(in srgb, CanvasText 18%, transparent));
      background: var(--material-toolbar, Canvas);
      align-items: center;
    }
    .browser-tabs-toolbar toolbarbutton {
      min-width: 30px;
      min-height: 28px;
      margin: 0;
      padding: 2px 6px;
      font-size: 15px;
    }
    .browser-tabs-address {
      min-width: 120px;
      height: 28px;
      box-sizing: border-box;
      border: 1px solid var(--fill-quinary, color-mix(in srgb, CanvasText 22%, transparent));
      border-radius: 6px;
      padding: 3px 9px;
      color: inherit;
      background: var(--material-background, Field);
      font: menu;
    }
    .browser-tabs-address:focus {
      outline: 2px solid var(--accent-blue, AccentColor);
      outline-offset: -1px;
    }
    .browser-tabs-browser {
      min-width: 0;
      min-height: 0;
    }
  `;
  doc.documentElement.appendChild(style);
}

function installMenuItem(win, state) {
  const doc = win.document;
  const popup = doc.getElementById("menu_ToolsPopup");
  if (!popup || doc.getElementById(MENU_ID)) return;

  const menuItem = doc.createXULElement("menuitem");
  menuItem.id = MENU_ID;
  menuItem.setAttribute("label", "打开浏览器标签页");
  menuItem.setAttribute("keytext", "Ctrl+Alt+B");
  menuItem.addEventListener("command", () => openBrowserTab(win, DEFAULT_HOME));

  const pluginsItem = doc.getElementById("menu_addons");
  popup.insertBefore(menuItem, pluginsItem || null);
  state.menuItem = menuItem;
}

function openBrowserTab(win, initialURL = DEFAULT_HOME) {
  const state = windowStates.get(win);
  if (!state) return;

  let tabID;
  const { id, container } = win.Zotero_Tabs.add({
    type: "browser",
    title: "浏览器",
    data: {
      icon: rootURI + "icons/logo-48.png",
    },
    select: true,
    onClose: () => destroyBrowserTab(win, tabID),
  });
  tabID = id;

  const tab = createBrowserUI(win, id, container);
  state.tabs.set(id, tab);
  navigate(win, tab, initialURL);
}

function createBrowserUI(win, tabID, container) {
  const doc = win.document;
  const root = doc.createXULElement("vbox");
  root.classList.add("browser-tabs-root");
  root.setAttribute("flex", "1");

  const toolbar = doc.createXULElement("hbox");
  toolbar.classList.add("browser-tabs-toolbar");
  toolbar.setAttribute("align", "center");

  const back = makeButton(doc, "←", "后退");
  const forward = makeButton(doc, "→", "前进");
  const reload = makeButton(doc, "↻", "刷新");
  const home = makeButton(doc, "⌂", "主页");
  const external = makeButton(doc, "↗", "在系统浏览器中打开");

  const address = doc.createElementNS("http://www.w3.org/1999/xhtml", "input");
  address.className = "browser-tabs-address";
  address.type = "text";
  address.setAttribute("aria-label", "地址或搜索内容");
  address.setAttribute("placeholder", "输入网址或搜索内容");
  address.style.flex = "1";

  toolbar.append(back, forward, reload, home, address, external);

  const browser = doc.createXULElement("browser");
  browser.classList.add("browser-tabs-browser");
  browser.setAttribute("flex", "1");
  browser.setAttribute("type", "content");
  browser.setAttribute("remote", "false");
  browser.setAttribute("maychangeremoteness", "true");
  browser.setAttribute("messagemanagergroup", "browser-tabs");

  root.append(toolbar, browser);
  container.appendChild(root);

  const tab = {
    id: tabID,
    browser,
    address,
    back,
    forward,
    reload,
    loading: false,
    progressListener: null,
  };

  back.addEventListener("command", () => {
    if (browser.canGoBack) browser.goBack();
  });
  forward.addEventListener("command", () => {
    if (browser.canGoForward) browser.goForward();
  });
  reload.addEventListener("command", () => {
    if (tab.loading) browser.stop();
    else browser.reload();
  });
  home.addEventListener("command", () => navigate(win, tab, DEFAULT_HOME));
  external.addEventListener("command", () => {
    const url = getCurrentHTTPURL(browser);
    if (url) Zotero.launchURL(url);
  });
  address.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    navigate(win, tab, address.value);
  });
  address.addEventListener("focus", () => address.select());

  browser.addEventListener("pagetitlechanged", () => updateTitle(win, tab));

  tab.progressListener = makeProgressListener(win, tab);
  browser.webProgress.addProgressListener(
    tab.progressListener,
    Ci.nsIWebProgress.NOTIFY_LOCATION | Ci.nsIWebProgress.NOTIFY_STATE_ALL,
  );
  updateNavigationState(tab);
  return tab;
}

function makeButton(doc, label, title) {
  const button = doc.createXULElement("toolbarbutton");
  button.setAttribute("label", label);
  button.setAttribute("title", title);
  return button;
}

function makeProgressListener(win, tab) {
  return {
    onLocationChange(_webProgress, _request, location) {
      if (location?.spec) tab.address.value = location.spec;
      updateNavigationState(tab);
      updateTitle(win, tab);
    },
    onStateChange(webProgress, _request, stateFlags) {
      if (!webProgress.isTopLevel) return;
      const wpl = Ci.nsIWebProgressListener;
      if (stateFlags & wpl.STATE_START) {
        tab.loading = true;
        tab.reload.setAttribute("label", "×");
        tab.reload.setAttribute("title", "停止");
      }
      if (stateFlags & wpl.STATE_STOP) {
        tab.loading = false;
        tab.reload.setAttribute("label", "↻");
        tab.reload.setAttribute("title", "刷新");
        updateNavigationState(tab);
        updateTitle(win, tab);
      }
    },
    QueryInterface: ChromeUtils.generateQI([
      "nsIWebProgressListener",
      "nsISupportsWeakReference",
    ]),
  };
}

function navigate(win, tab, rawValue) {
  const url = normalizeAddress(rawValue);
  tab.address.value = url;
  try {
    tab.browser.loadURI(Services.io.newURI(url), {
      triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
    });
  }
  catch (error) {
    Zotero.logError(error);
    Services.prompt.alert(win, "浏览器标签页", `无法打开网页：${url}`);
  }
}

function normalizeAddress(rawValue) {
  const value = String(rawValue || "").trim();
  if (!value) return DEFAULT_HOME;

  if (/^https?:\/\//i.test(value)) return value;
  if (/^[\w.-]+(?::\d+)?(?:[/?#].*)?$/u.test(value) && (value.includes(".") || value.startsWith("localhost"))) {
    return "https://" + value;
  }
  return SEARCH_URL + encodeURIComponent(value);
}

function getCurrentHTTPURL(browser) {
  try {
    const url = browser.currentURI?.spec;
    return /^https?:\/\//i.test(url) ? url : null;
  }
  catch (_error) {
    return null;
  }
}

function updateNavigationState(tab) {
  tab.back.disabled = !tab.browser.canGoBack;
  tab.forward.disabled = !tab.browser.canGoForward;
}

function updateTitle(win, tab) {
  const title = String(tab.browser.contentTitle || "").trim();
  let fallback = "浏览器";
  try {
    fallback = tab.browser.currentURI?.host || fallback;
  }
  catch (_error) {}
  win.Zotero_Tabs.rename(tab.id, title || fallback);
}

function destroyBrowserTab(win, tabID) {
  if (!tabID) return;
  const state = windowStates.get(win);
  const tab = state?.tabs.get(tabID);
  if (!tab) return;

  try {
    tab.browser.webProgress.removeProgressListener(tab.progressListener);
  }
  catch (_error) {}
  try {
    tab.browser.stop();
  }
  catch (_error) {}
  state.tabs.delete(tabID);
}
