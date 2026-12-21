"use strict";

const rowsElement = document.getElementById("request-rows");
const emptyState = document.getElementById("empty-state");
const endpointSearch = document.getElementById("endpoint-search");
const resultFilter = document.getElementById("result-filter");
const statusFilter = document.getElementById("status-filter");
const dialog = document.getElementById("detail-dialog");
const monitoredSite = document.getElementById("monitored-site");
let history = [];
let targetTabId = null;

function sendMessage(message) {
  return new Promise(function (resolve, reject) {
    chrome.runtime.sendMessage(message, function (response) {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      resolve(response);
    });
  });
}

function currentEntries() {
  return history.filter(function (entry) {
    return entry.tabId === targetTabId;
  }).sort(function (a, b) {
    return b.startedAt - a.startedAt;
  });
}

function selectedEntries() {
  const query = endpointSearch.value.trim().toLowerCase();
  const result = resultFilter.value;
  const status = statusFilter.value;
  return currentEntries().filter(function (entry) {
    return (!query || entry.url.toLowerCase().includes(query)) &&
      (result === "all" || entry.result === result) &&
      (status === "all" || String(entry.statusCode) === status);
  });
}

function formatTime(timestamp) {
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? "Unavailable" : date.toLocaleString();
}

function addCell(row, text, className, title) {
  const cell = document.createElement("td");
  if (className) cell.className = className;
  if (title) cell.title = title;
  cell.textContent = text;
  row.appendChild(cell);
  return cell;
}

function renderStatusFilter(entries) {
  const selected = statusFilter.value;
  const codes = Array.from(new Set(entries.map(function (entry) {
    return String(entry.statusCode || 0);
  }))).sort(function (a, b) {
    return Number(a) - Number(b);
  });

  statusFilter.replaceChildren(new Option("All status codes", "all"));
  codes.forEach(function (code) {
    const label = code === "0" ? "Network error" : code;
    statusFilter.add(new Option(label, code));
  });
  statusFilter.value = codes.includes(selected) ? selected : "all";
}

function showDetails(entry) {
  const labels = [
    ["Result", entry.result === "success" ? "SUCCESS" : "FAILED"],
    ["Request URL", entry.url],
    ["Method", entry.method],
    ["Status code", entry.statusCode || "Unavailable"],
    ["Status text", entry.statusText || "Response details unavailable"],
    ["Response time", entry.responseTime + " ms"],
    ["Request type", entry.requestType],
    ["Timestamp", formatTime(entry.startedAt)],
    ["Failure details", entry.failureReason || "None"]
  ];

  document.getElementById("detail-title").textContent = entry.method + " request";
  const fields = document.getElementById("detail-fields");
  fields.replaceChildren();
  labels.forEach(function (item) {
    const term = document.createElement("dt");
    term.textContent = item[0];
    const definition = document.createElement("dd");
    definition.textContent = String(item[1]);
    fields.append(term, definition);
  });
  if (!dialog.open) dialog.showModal();
}

function render() {
  const entries = currentEntries();
  renderStatusFilter(entries);

  document.getElementById("total-count").textContent = String(entries.length);
  document.getElementById("success-count").textContent = String(entries.filter(function (entry) {
    return entry.result === "success";
  }).length);
  document.getElementById("failed-count").textContent = String(entries.filter(function (entry) {
    return entry.result !== "success";
  }).length);
  document.getElementById("slow-count").textContent = String(entries.filter(function (entry) {
    return entry.responseTime > 1000;
  }).length);

  const shown = selectedEntries();
  rowsElement.replaceChildren();
  shown.forEach(function (entry) {
    const row = document.createElement("tr");
    const resultCell = document.createElement("td");
    const badge = document.createElement("span");
    badge.className = "result-badge " + entry.result;
    badge.textContent = entry.result === "success" ? "Success" : "Failed";
    resultCell.appendChild(badge);
    row.appendChild(resultCell);

    addCell(row, entry.url, "endpoint-cell", entry.url);
    addCell(row, entry.method, "method");
    addCell(row, entry.statusCode ? String(entry.statusCode) : "ERR", "status-code " + entry.result);
    addCell(row, entry.responseTime + " ms", "response-time" + (entry.responseTime > 1000 ? " slow" : ""));
    addCell(row, entry.requestType || "Fetch / XMLHttpRequest");
    addCell(row, formatTime(entry.startedAt));

    const actionCell = document.createElement("td");
    const viewButton = document.createElement("button");
    viewButton.className = "view-button";
    viewButton.type = "button";
    viewButton.textContent = "Details";
    viewButton.addEventListener("click", function () {
      showDetails(entry);
    });
    actionCell.appendChild(viewButton);
    row.appendChild(actionCell);
    rowsElement.appendChild(row);
  });

  emptyState.style.display = entries.length === 0 ? "block" : "none";
  if (entries.length > 0 && shown.length === 0) {
    emptyState.style.display = "block";
    emptyState.querySelector("strong").textContent = "No matching requests";
    emptyState.querySelector("span").textContent = "Try changing the search or filters.";
  } else {
    emptyState.querySelector("strong").textContent = "No API requests yet";
    emptyState.querySelector("span").textContent =
      "Keep this website active and use it normally. Requests will appear here.";
  }
  document.getElementById("last-updated").textContent =
    entries.length ? "Updated " + new Date().toLocaleTimeString() : "";
}

function exportCsv() {
  const entries = selectedEntries();
  if (!entries.length) {
    window.alert("There are no requests to export with the current filters.");
    return;
  }

  const columns = [
    ["Request URL", "url"],
    ["Method", "method"],
    ["Status Code", "statusCode"],
    ["Result", "result"],
    ["Response Time (ms)", "responseTime"],
    ["Failure Details", "failureReason"],
    ["Timestamp", "timestamp"],
    ["Request Type", "requestType"]
  ];
  function csvValue(value) {
    return '"' + String(value == null ? "" : value).replace(/"/g, '""') + '"';
  }
  const lines = [
    columns.map(function (column) { return csvValue(column[0]); }).join(",")
  ];
  entries.forEach(function (entry) {
    lines.push(columns.map(function (column) {
      return csvValue(entry[column[1]]);
    }).join(","));
  });

  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const downloadUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = downloadUrl;
  link.download = "api-monitor-" + new Date().toISOString().replace(/[:.]/g, "-") + ".csv";
  link.click();
  URL.revokeObjectURL(downloadUrl);
}

async function loadTarget() {
  try {
    const response = await sendMessage({ type: "GET_MONITORED_TAB" });
    const tab = response && response.tab;
    targetTabId = tab ? tab.id : null;
    monitoredSite.textContent = tab
      ? "Monitoring: " + (tab.title || tab.url)
      : "No website selected — open a website and click the API Monitor icon.";
    monitoredSite.title = tab ? tab.url : "";
    render();
  } catch (error) {
    monitoredSite.textContent = "Could not load the monitored website.";
  }
}

function loadHistory() {
  ApiMonitorStorage.readHistory().then(function (items) {
    history = items;
    render();
  }).catch(function (error) {
    console.error("API Monitor could not load history:", error);
    monitoredSite.textContent = "Could not load local monitoring history.";
  });
}

endpointSearch.addEventListener("input", render);
resultFilter.addEventListener("change", render);
statusFilter.addEventListener("change", render);
document.getElementById("export-csv").addEventListener("click", exportCsv);
document.getElementById("close-details").addEventListener("click", function () {
  dialog.close();
});
document.getElementById("clear-history").addEventListener("click", async function () {
  if (!window.confirm("Clear all locally stored API monitoring history?")) return;
  try {
    const response = await sendMessage({ type: "CLEAR_HISTORY" });
    if (!response || !response.ok) throw new Error("Could not clear monitoring history.");
  } catch (error) {
    window.alert(error.message);
  }
});

chrome.storage.onChanged.addListener(function (changes, areaName) {
  if (areaName === "local" && changes[ApiMonitorStorage.HISTORY_KEY]) {
    history = changes[ApiMonitorStorage.HISTORY_KEY].newValue || [];
    render();
  }
  if (areaName === "local" && changes[ApiMonitorStorage.TARGET_KEY]) {
    loadTarget();
  }
});

loadTarget();
loadHistory();
