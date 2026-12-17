# Folder to PPTX 2.3 — Android / Via download diagnostics and fallback

## What changed
- The service worker now distinguishes a genuinely missing OPFS file (404) from a storage/runtime failure (500), and returns the actual error text.
- The app checks the service-worker download URL with a lightweight HEAD request before showing it as the primary download.
- A second **Alternate download** link is prepared from the already-created OPFS `File` object. It references the disk-backed file through an object URL; it does not rebuild the PPTX or copy the whole presentation into a JavaScript array.
- The service worker URL is versioned (`sw.js?v=2.3.0`) so the browser is prompted to update its cached worker.

## Install on GitHub Pages
Replace these files in the same published folder: `index.html`, `styles.css`, `sw.js`, and `app-v2.3.js`. Delete older `app-v*.js` and `app.js` files. Commit/publish, then close the old tab and reopen the HTTPS site. Test with one small MP4 first.

## How to test
1. Select one small MP4 and create the presentation.
2. If the primary **Download** link appears, try it first.
3. If Via reports a download error, return to the page and tap **Alternate download**.
4. If the app reports an HTTP status/error, send that exact text or a screenshot.

## Verification and limits
JavaScript syntax and ZIP packaging are checked. The app has not been certified on the user's Via Browser/device. The alternate object URL is a disk-backed `File` reference, not an in-memory copy, but Via's download manager may still reject object URLs; this is why both paths are provided rather than promising either path works on every WebView.
