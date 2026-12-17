# Folder to PPTX 2.2 — Via WebView fix

## Important repair
Version 2.1 removed the `dlAlt` link from index.html but the JavaScript still attempted to access it. That null reference could stop the file-selection/download UI. Version 2.2 removes those stale references.

## Download path
The finished presentation is stored in OPFS and served by the same-origin service worker as an attachment. The PPTX is not converted into a Blob URL for download. The only Blob URL used is an internal worker script URL, not the presentation download.

## Install
Replace `index.html`, `styles.css`, `sw.js`, and `app-v2.2.js` in the GitHub Pages directory. Delete all older `app-v*.js` files and the old `app.js`. Commit changes. Open the exact HTTPS GitHub Pages site, reload it, then test with one small MP4 first.

## Verification
JavaScript syntax and ZIP archive integrity are checked. This is not a real-device Via download certification. If Via still reports "processing blob", capture a screenshot of the exact message and the address bar so we can distinguish a stale page, browser download UI, or the app's own status.
