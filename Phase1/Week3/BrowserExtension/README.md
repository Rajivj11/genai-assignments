# API Monitor

API Monitor is a Manifest V3 browser extension for monitoring Fetch and XMLHttpRequest calls made by the monitored website. It runs in Chrome and Microsoft Edge and stores request metadata locally in `chrome.storage.local`.

## Features

- Captures request URL, method, HTTP status, result, response time, timestamp, and Fetch/XMLHttpRequest type.
- Highlights failed and slow (> 1,000 ms) requests.
- Includes endpoint search, result/status filters, request details, CSV export, and history clearing.
- Monitors the selected active website tab. Open the extension popup on another website to switch the monitored tab.
- Stores at most 1,000 recent requests.

The extension does **not** read request/response bodies, cookies, or request/response headers. It sanitizes URL credentials, fragments, and query parameters whose names suggest credentials or tokens before storing or displaying URLs. The browser does not expose response bodies through `webRequest`; response details in the dashboard are limited to available HTTP status text and network error metadata.

## Load in Google Chrome

1. Save or extract this project folder on your computer.
2. Open `chrome://extensions`.
3. Turn on **Developer mode**.
4. Select **Load unpacked** and choose the folder containing `manifest.json`.
5. Pin **API Monitor** if desired.
6. Open an HTTP or HTTPS website and select the extension icon. The popup selects that tab for monitoring.
7. Select **Open dashboard**. Keep the website tab active and use the website normally; requests appear in the dashboard.

## Load in Microsoft Edge

1. Open `edge://extensions`.
2. Turn on **Developer mode**.
3. Select **Load unpacked** and choose the folder containing `manifest.json`.
4. Open an HTTP or HTTPS website and select the API Monitor icon to monitor it.
5. Open the dashboard and use the website normally.

If you open another website tab, the extension switches monitoring to that active website. Extension pages such as the dashboard do not replace the monitored website.

## Test successful and failed calls

1. Open an HTTP or HTTPS website and select the API Monitor icon.
2. Open the dashboard and leave the monitored website available in another tab.
3. To generate controlled requests, open the monitored website's Developer Tools **Console** (or use an existing test page) and run:

   ```js
   fetch("https://httpbin.org/status/200");
   fetch("https://httpbin.org/status/401");
   fetch("https://httpbin.org/status/500");
   fetch("https://httpbin.org/delay/2");
   ```

   These calls generate successful, unauthorized, server-error, and slow responses when `httpbin.org` is reachable and the test page's cross-origin policy permits them. Alternatively, test the website's own API endpoints; the extension observes calls initiated by page code, not URLs typed directly into the address bar.

4. Return to the dashboard. Verify the status, result color, response time, request type, and timestamp. Select **Details** to inspect the available failure information.
5. Try endpoint search, both filters, **Export CSV**, and **Clear history**.

Calls blocked by CORS or browser policy may report a network error rather than an HTTP response because the page cannot read an HTTP status in that situation. `webRequest` may still provide status or network-error metadata when the browser exposes it.

## Permissions

- `storage`: store local monitoring history and the selected tab.
- `tabs`: identify the active website tab and follow tab changes.
- `webRequest`: observe XMLHttpRequest/fetch network lifecycle metadata and response status without reading headers or bodies.
- HTTP/HTTPS host permissions: allow the content instrumentation and `webRequest` listeners to operate on websites. The service worker filters recorded events to the monitored tab.

Data is not sent to an external server. History is local to the browser profile and can be removed with **Clear history** or by uninstalling the extension.
