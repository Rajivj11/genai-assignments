/* Shared storage helpers for the service worker and extension pages. */
(function (root) {
  "use strict";

  const HISTORY_KEY = "apiMonitorHistory";
  const TARGET_KEY = "apiMonitorTargetTabId";
  const MAX_RECORDS = 1000;
  const SENSITIVE_PARAMETER = /(token|password|passwd|secret|authorization|auth|api[_-]?key|(^|[_-])key$|session|credential|signature|(^|[_-])jwt$|(^|[_-])code$)/i;

  function sanitizeUrl(value) {
    try {
      const url = new URL(value);
      if (url.protocol !== "http:" && url.protocol !== "https:") {
        return "Unavailable";
      }

      url.username = "";
      url.password = "";
      url.hash = "";
      Array.from(url.searchParams.keys()).forEach(function (name) {
        if (SENSITIVE_PARAMETER.test(name)) {
          url.searchParams.set(name, "[REDACTED]");
        }
      });
      return url.toString();
    } catch (error) {
      return "Unavailable";
    }
  }

  function readHistory() {
    return new Promise(function (resolve, reject) {
      chrome.storage.local.get(HISTORY_KEY, function (result) {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve(Array.isArray(result[HISTORY_KEY]) ? result[HISTORY_KEY] : []);
      });
    });
  }

  function writeHistory(history) {
    return new Promise(function (resolve, reject) {
      chrome.storage.local.set(
        { [HISTORY_KEY]: history.slice(-MAX_RECORDS) },
        function () {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
            return;
          }
          resolve();
        }
      );
    });
  }

  function getTargetTabId() {
    return new Promise(function (resolve, reject) {
      chrome.storage.local.get(TARGET_KEY, function (result) {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve(Number.isInteger(result[TARGET_KEY]) ? result[TARGET_KEY] : null);
      });
    });
  }

  function setTargetTabId(tabId) {
    return new Promise(function (resolve, reject) {
      chrome.storage.local.set({ [TARGET_KEY]: tabId }, function () {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve();
      });
    });
  }

  function isSuccess(statusCode, error) {
    return !error && statusCode >= 200 && statusCode < 400;
  }

  function upsertHistory(history, incoming) {
    let index = history.findIndex(function (item) {
      return item.id === incoming.id;
    });

    if (index < 0 && incoming.source) {
      let closestDifference = 250;
      history.forEach(function (item, candidateIndex) {
        const alreadyHasSource = item.sources && item.sources[incoming.source];
        if (alreadyHasSource ||
            item.tabId !== incoming.tabId ||
            item.method !== incoming.method ||
            item.url !== incoming.url) {
          return;
        }

        const difference = Math.abs(item.startedAt - incoming.startedAt);
        if (difference < closestDifference) {
          closestDifference = difference;
          index = candidateIndex;
        }
      });
    }

    if (index < 0) {
      const created = Object.assign({}, incoming, {
        sources: incoming.source ? { [incoming.source]: true } : {}
      });
      delete created.source;
      history.push(created);
      return created;
    }

    const updated = Object.assign({}, history[index], incoming);
    updated.sources = Object.assign({}, history[index].sources || {});
    if (incoming.source) {
      updated.sources[incoming.source] = true;
    }
    if (incoming.source === "webRequest" && history[index].sources &&
        history[index].sources.content) {
      updated.requestType = history[index].requestType;
      if (history[index].error) {
        updated.error = history[index].error;
        updated.failureReason = history[index].failureReason;
        updated.result = "failed";
      }
    }
    if (incoming.source === "content" && history[index].sources &&
        history[index].sources.webRequest && incoming.error) {
      if (history[index].statusCode > 0) {
        updated.statusCode = history[index].statusCode;
        updated.statusText = history[index].statusText;
      }
      if (history[index].error) {
        updated.error = history[index].error;
        updated.failureReason = history[index].failureReason;
      }
      updated.result = "failed";
    }
    delete updated.source;
    history[index] = updated;
    return updated;
  }

  root.ApiMonitorStorage = {
    HISTORY_KEY: HISTORY_KEY,
    TARGET_KEY: TARGET_KEY,
    MAX_RECORDS: MAX_RECORDS,
    sanitizeUrl: sanitizeUrl,
    readHistory: readHistory,
    writeHistory: writeHistory,
    getTargetTabId: getTargetTabId,
    setTargetTabId: setTargetTabId,
    isSuccess: isSuccess,
    upsertHistory: upsertHistory
  };
})(typeof self !== "undefined" ? self : window);
