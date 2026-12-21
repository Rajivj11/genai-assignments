"use strict";

const siteStatus = document.getElementById("site-status");
const openButton = document.getElementById("open-dashboard");
const errorMessage = document.getElementById("error-message");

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

async function initializePopup() {
  try {
    const tabs = await new Promise(function (resolve, reject) {
      chrome.tabs.query({ active: true, lastFocusedWindow: true }, function (result) {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve(result);
      });
    });

    const activeTab = tabs[0];
    if (!activeTab || !/^https?:\/\//i.test(activeTab.url || "")) {
      siteStatus.textContent = "Open an HTTP or HTTPS website to begin.";
      openButton.disabled = true;
      return;
    }

    siteStatus.textContent = activeTab.title || activeTab.url;
    const response = await sendMessage({
      type: "SET_MONITORED_TAB",
      tabId: activeTab.id
    });
    if (!response || !response.ok) {
      throw new Error(response && response.error ? response.error : "Could not start monitoring.");
    }
  } catch (error) {
    siteStatus.textContent = "Could not identify the active website.";
    errorMessage.textContent = error.message;
    errorMessage.hidden = false;
  }
}

openButton.addEventListener("click", function () {
  chrome.tabs.create({ url: chrome.runtime.getURL("dashboard.html") });
  window.close();
});

initializePopup();
