# Folder to PPTX 1.4 — Android save-flow repair

This update is based on the supplied 1.3 project.

## Why 1.3 showed “Save cancelled”
The previous code selected `showSaveFilePicker()` whenever the browser exposed that function. Some Android browsers expose the API but reject the actual save request with `AbortError`. Version 1.4 no longer chooses that path on Android.

## What changed
- Detects Android browsers.
- On Android, uses StreamSaver streaming download first instead of the native save picker.
- On desktop, keeps the native save picker where available.
- Keeps zip.js and the existing sequential MP4-to-PPTX streaming builder.
- Does not build one giant Blob as a fallback.
- Gives clearer errors if StreamSaver, service workers, or Web Streams are unavailable.
- Uses a new JavaScript filename and version query to avoid stale cache.

## GitHub Pages update
Replace `index.html`, `styles.css`, and `README.md`, and add `app-v1.4.js` to the repository root. Delete the older app script files if they are no longer referenced. Commit and wait for Pages to deploy. Then close Markvia completely, reopen it, and reload the site.

## Test
Start with two small MP4s. Enter a presentation title and tap Create and save. Keep the page open. Check Markvia's download list and Android Downloads.

## Important compatibility note
StreamSaver relies on service workers, Web Streams, secure HTTPS, and a helper page. Some mobile browsers may block this mechanism. If Markvia blocks it, the app will now report the specific missing capability rather than silently generating a large in-memory file. Streaming reduces memory use but cannot guarantee support on every browser/device. Actual playback compatibility still needs testing in PowerPoint.
