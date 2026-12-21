"use strict";

(function () {
  const CHANNEL = "__API_MONITOR_BRIDGE__";
  let sequence = 0;
  let bridgeReady = false;
  const queuedEvents = [];

  function emit(payload) {
    const event = Object.assign({ channel: "API_MONITOR_EVENT" }, payload);
    if (!bridgeReady) {
      if (queuedEvents.length < 100) {
        queuedEvents.push(event);
      }
      return;
    }
    window.postMessage(event, location.origin);
  }

  window.addEventListener("message", function (event) {
    if (event.source !== window || event.origin !== location.origin ||
        !event.data || event.data.channel !== CHANNEL || event.data.type !== "READY") {
      return;
    }
    bridgeReady = true;
    while (queuedEvents.length) {
      window.postMessage(queuedEvents.shift(), location.origin);
    }
  });

  function requestId() {
    sequence += 1;
    return Date.now().toString(36) + "-" + sequence.toString(36);
  }

  function asUrl(input) {
    try {
      if (typeof input === "string") return new URL(input, location.href).href;
      if (input && typeof input.url === "string") return new URL(input.url, location.href).href;
    } catch (error) {
      return "";
    }
    return "";
  }

  const originalFetch = window.fetch;
  if (typeof originalFetch === "function") {
    window.fetch = function (input, init) {
      const id = requestId();
      const startedAt = Date.now();
      const url = asUrl(input);
      const method = (init && init.method) ||
        (input && input.method) || "GET";
      const result = originalFetch.apply(this, arguments);
      return result.then(function (response) {
        emit({
          requestId: id,
          url: url,
          method: method,
          requestType: "Fetch",
          startedAt: startedAt,
          completedAt: Date.now(),
          statusCode: response.status,
          statusText: response.statusText || ""
        });
        return response;
      }, function (error) {
        emit({
          requestId: id,
          url: url,
          method: method,
          requestType: "Fetch",
          startedAt: startedAt,
          completedAt: Date.now(),
          statusCode: 0,
          error: error && error.name === "AbortError" ? "aborted" : "network"
        });
        throw error;
      });
    };
  }

  const xhrOpen = XMLHttpRequest.prototype.open;
  const xhrSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url) {
    this.__apiMonitorRequest = {
      requestId: requestId(),
      method: method || "GET",
      url: asUrl(url)
    };
    return xhrOpen.apply(this, arguments);
  };

  XMLHttpRequest.prototype.send = function () {
    const request = this.__apiMonitorRequest || {
      requestId: requestId(),
      method: "UNKNOWN",
      url: ""
    };
    const startedAt = Date.now();
    let finished = false;
    const xhr = this;

    function complete(error) {
      if (finished) return;
      finished = true;
      emit({
        requestId: request.requestId,
        url: request.url,
        method: request.method,
        requestType: "XMLHttpRequest",
        startedAt: startedAt,
        completedAt: Date.now(),
        statusCode: error ? 0 : (Number(xhr.status) || 0),
        statusText: error ? "" : (xhr.statusText || ""),
        error: error || ""
      });
    }

    this.addEventListener("loadend", function () {
      complete(xhr.status === 0 ? "network" : "");
    }, { once: true });
    this.addEventListener("abort", function () {
      complete("aborted");
    }, { once: true });
    this.addEventListener("error", function () {
      complete("network");
    }, { once: true });

    return xhrSend.apply(this, arguments);
  };
})();
