# Folder to PPTX 1.3 — Mobile streaming-save update

This update is based on the uploaded Folder-to-PPTX 1.2 source.

## What changed
- Keeps the existing zip.js streaming PowerPoint builder.
- Keeps one-at-a-time MP4 processing and the presentation title field.
- Uses the native `showSaveFilePicker()` API when available.
- If that API is unavailable, tries StreamSaver.js, which pipes the generated ZIP stream through a service worker to the browser's download manager.
- Does NOT fall back to building one huge Blob in memory. If the browser cannot support streaming, the app displays a clear error instead of risking another memory crash.
- The StreamSaver library is loaded before the app module.

## Update GitHub Pages
Replace/add these files in the repository root:
1. `index.html` (replace)
2. `styles.css` (replace)
3. `app-v1.3.js` (add)

Remove the old `app.js`, `app-v1.2.js`, and other old app script files if they are no longer referenced. Commit the changes, wait for GitHub Pages to deploy, then close and reopen the site.

## Test on Markvia
1. Open the published HTTPS GitHub Pages site.
2. Select two small MP4 files.
3. Enter a presentation title.
4. Tap Create and save PPTX.
5. Check the browser Downloads area or Android Downloads folder.
6. Keep the page open until the app says the PowerPoint was created.

## Important limitations
- StreamSaver uses a service worker and a hosted MITM helper page. Some privacy-focused, embedded, or nonstandard browsers may block service workers, popups, or cross-origin communication.
- The StreamSaver CDN and zip.js CDN both require an internet connection to load their libraries. Video files themselves are processed locally and are not uploaded.
- Low-memory streaming is attempted; there is intentionally no Blob-based fallback.
- If Markvia blocks the service-worker download flow, this cannot be solved reliably by changing only the download button. Use a browser with working service workers and web streams (for example current Chrome), or use a native app / server-side conversion.
- Keep the tab open until the download completes; leaving the page can interrupt a StreamSaver download.
- Embedded playback compatibility still needs testing in PowerPoint on the intended devices. H.264/AAC MP4 is recommended.

References:
- StreamSaver project: https://github.com/jimmywarting/StreamSaver.js/
- StreamSaver docs: https://jimmywarting.github.io/StreamSaver.js/
