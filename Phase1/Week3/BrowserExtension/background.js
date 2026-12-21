"use strict";

importScripts("storage.js");

const requestById = new Map();
let monitoredTabId = null;
let storageQueue = Promise.resolve();

function enqueueStorage(operation) {
  const result = storageQueue.then(operation);
  storageQueue = result.catch(function (error) {
    console.error("API Monitor could not update local history:", error);
  });
  return result;
}

function isWebUrl(value) {
  return typeof value === "string" && /^https?:\/\//i.test(value);
}

function updateMonitoredTab(tabId, url) {
  if (!Number.isInteger(tabId) || !isWebUrl(url)) {
    return;
  }
  monitoredTabId = tabId;
  enqueueStorage(function () {
    return ApiMonitorStorage.setTargetTabId(tabId);
  }).catch(function () {});
}

function normalizeMethod(method) {
  return typeof method === "string" ? method.toUpperCase() : "UNKNOWN";
}

function statusFailureReason(statusCode, statusText, error) {
  if (error) {
    if (error.indexOf("ABORT") !== -1 || error.indexOf("CANCEL") !== -1) {
      return "Request was aborted.";
    }
    return "Network request failed or was blocked (" + error + ").";
  }
  if (statusCode >= 400 && statusText) {
    return statusText;
  }
  if (statusCode >= 400) {
    return "Response details unavailable.";
  }
  return "";
}

function makeRecord(details, statusCode, statusText, error, source, requestType) {
  const startedAt = Number(details.startedAt) || Number(details.timeStamp) || Date.now();
  const completedAt = Number(details.completedAt) || Date.now();
  const networkError = error || "";
  const normalizedStatus = Number(statusCode) || 0;
  return {
    id: details.id,
    tabId: details.tabId,
    url: ApiMonitorStorage.sanitizeUrl(details.url),
    method: normalizeMethod(details.method),
    statusCode: normalizedStatus,
    statusText: statusText || "",
    responseTime: Math.max(0, Math.round(completedAt - startedAt)),
    startedAt: startedAt,
    timestamp: new Date(startedAt).toISOString(),
    requestType: requestType || "Fetch / XMLHttpRequest",
    error: networkError,
    result: ApiMonitorStorage.isSuccess(normalizedStatus, networkError) ? "success" : "failed",
    failureReason: statusFailureReason(normalizedStatus, statusText, networkError),
    source: source
  };
}

function saveRecord(record) {
  return enqueueStorage(function () {
    return ApiMonitorStorage.readHistory().then(function (history) {
      ApiMonitorStorage.upsertHistory(history, record);
      return ApiMonitorStorage.writeHistory(history);
    });
  }).catch(function () {});
}

function finishWebRequest(requestId, statusCode, statusText, error, completedAt) {
  const request = requestById.get(requestId);
  if (!request) {
    return;
  }
  requestById.delete(requestId);
  saveRecord(makeRecord({
    id: "web-" + requestId,
    tabId: request.tabId,
    url: request.url,
    method: request.method,
    startedAt: request.startedAt,
    completedAt: completedAt
  }, statusCode, statusText, error, "webRequest", request.requestType));
}

function onBeforeRequest(details) {
  if (details.tabId < 0 || details.tabId !== monitoredTabId ||
      details.type !== "xmlhttprequest" || !isWebUrl(details.url)) {
    return;
  }

  requestById.set(details.requestId, {
    tabId: details.tabId,
    url: details.url,
    method: details.method,
    startedAt: details.timeStamp,
    requestType: "Fetch / XMLHttpRequest"
  });
}

function onCompleted(details) {
  if (details.tabId !== monitoredTabId) {
    requestById.delete(details.requestId);
    return;
  }
  finishWebRequest(
    details.requestId,
    details.statusCode,
    details.statusLine ? details.statusLine.replace(/^\S+\s+\d+\s*/, "") : "",
    "",
    details.timeStamp
  );
}

function onErrorOccurred(details) {
  if (details.tabId !== monitoredTabId) {
    requestById.delete(details.requestId);
    return;
  }
  finishWebRequest(
    details.requestId,
    0,
    "",
    details.error || "Network error",
    details.timeStamp
  );
}

function correlateContentEvent(message, sender) {
  const tabId = sender.tab && sender.tab.id;
  if (!Number.isInteger(tabId) || tabId !== monitoredTabId ||
      !message || message.channel !== "API_MONITOR_EVENT") {
    return;
  }

  const startedAt = Number(message.startedAt);
  const completedAt = Number(message.completedAt) || Date.now();
  const statusCode = Number(message.statusCode) || 0;
  const statusText = typeof message.statusText === "string" ? message.statusText : "";
  const error = message.error === "aborted" ? "ERR_ABORTED" :
    (message.error ? "ERR_FAILED" : "");

  const record = makeRecord({
    id: "page-" + String(message.requestId || ""),
    tabId: tabId,
    url: message.url,
    method: message.method,
    startedAt: startedAt,
    completedAt: completedAt
  }, statusCode, statusText, error, "content", message.requestType);

  saveRecord(record);
}

chrome.webRequest.onBeforeRequest.addListener(
  onBeforeRequest,
  { urls: ["http://*/*", "https://*/*"], types: ["xmlhttprequest"] }
);
chrome.webRequest.onCompleted.addListener(
  onCompleted,
  { urls: ["http://*/*", "https://*/*"], types: ["xmlhttprequest"] }
);
chrome.webRequest.onErrorOccurred.addListener(
  onErrorOccurred,
  { urls: ["http://*/*", "https://*/*"], types: ["xmlhttprequest"] }
);

chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
  if (!message || typeof message.type !== "string") {
    return false;
  }

  if (message.type === "API_MONITOR_EVENT") {
    correlateContentEvent(message, sender);
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === "SET_MONITORED_TAB") {
    const tabId = Number(message.tabId);
    chrome.tabs.get(tabId, function (tab) {
      if (chrome.runtime.lastError || !tab || !isWebUrl(tab.url)) {
        sendResponse({ ok: false, error: "Select an open HTTP or HTTPS website first." });
        return;
      }
      updateMonitoredTab(tab.id, tab.url);
      sendResponse({ ok: true, tabId: tab.id, url: tab.url });
    });
    return true;
  }

  if (message.type === "GET_MONITORED_TAB") {
    ApiMonitorStorage.getTargetTabId().then(function (tabId) {
      if (tabId === null) {
        sendResponse({ ok: true, tab: null });
        return;
      }
      chrome.tabs.get(tabId, function (tab) {
        if (chrome.runtime.lastError || !tab || !isWebUrl(tab.url)) {
          sendResponse({ ok: true, tab: null });
          return;
        }
        sendResponse({ ok: true, tab: { id: tab.id, url: tab.url, title: tab.title } });
      });
    }).catch(function (error) {
      sendResponse({ ok: false, error: error.message });
    });
    return true;
  }

  if (message.type === "CLEAR_HISTORY") {
    enqueueStorage(function () {
      return ApiMonitorStorage.writeHistory([]);
    }).then(function () {
      sendResponse({ ok: true });
    }).catch(function (error) {
      sendResponse({ ok: false, error: error.message });
    });
    return true;
  }

  return false;
});

chrome.tabs.onActivated.addListener(function (activeInfo) {
  chrome.tabs.get(activeInfo.tabId, function (tab) {
    if (!chrome.runtime.lastError && tab && isWebUrl(tab.url)) {
      updateMonitoredTab(tab.id, tab.url);
    }
  });
});

chrome.tabs.onUpdated.addListener(function (tabId, changeInfo, tab) {
  if (changeInfo.url && tab.active && isWebUrl(changeInfo.url)) {
    updateMonitoredTab(tabId, changeInfo.url);
  }
});

chrome.tabs.onRemoved.addListener(function (tabId) {
  if (tabId === monitoredTabId) {
    monitoredTabId = null;
    enqueueStorage(function () {
      return ApiMonitorStorage.setTargetTabId(null);
    }).catch(function () {});
  }
});

ApiMonitorStorage.getTargetTabId().then(function (tabId) {
  monitoredTabId = tabId;
  chrome.tabs.query({ active: true, lastFocusedWindow: true }, function (tabs) {
    if (tabs.length && isWebUrl(tabs[0].url)) {
      updateMonitoredTab(tabs[0].id, tabs[0].url);
    }
  });
}).catch(function (error) {
  console.error("API Monitor could not restore the monitored tab:", error);
});
