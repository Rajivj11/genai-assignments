"use strict";

const BRIDGE_CHANNEL = "__API_MONITOR_BRIDGE__";
const EVENT_CHANNEL = "API_MONITOR_EVENT";

window.addEventListener("message", function (event) {
  if (event.source !== window || event.origin !== location.origin ||
      !event.data || event.data.channel !== EVENT_CHANNEL) {
    return;
  }

  const data = event.data;
  if (typeof data.url !== "string" ||
      !/^https?:\/\//i.test(data.url) ||
      typeof data.requestId !== "string" ||
      typeof data.startedAt !== "number") {
    return;
  }

  chrome.runtime.sendMessage({
    type: "API_MONITOR_EVENT",
    channel: EVENT_CHANNEL,
    requestId: data.requestId,
    url: data.url,
    method: typeof data.method === "string" ? data.method : "UNKNOWN",
    requestType: data.requestType === "Fetch" ? "Fetch" : "XMLHttpRequest",
    startedAt: data.startedAt,
    completedAt: Number(data.completedAt) || Date.now(),
    statusCode: Number(data.statusCode) || 0,
    statusText: typeof data.statusText === "string" ? data.statusText : "",
    error: data.error === "aborted" ? "aborted" :
      (data.error ? "network" : "")
  }, function () {
    if (chrome.runtime.lastError) {
      console.warn("API Monitor could not relay request metadata:", chrome.runtime.lastError.message);
    }
  });
});

window.postMessage({ channel: BRIDGE_CHANNEL, type: "READY" }, location.origin);
