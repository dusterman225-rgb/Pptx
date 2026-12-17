# Folder to PPTX 2.1 — Android WebView download reliability

## What changed
- Registers the same-origin service worker before creating the PPTX.
- Waits until the service worker actually controls the current page.
- Serves the completed OPFS file through a same-origin response with `Content-Disposition: attachment`.
- Removes the Blob URL download fallback, which is unreliable in some Android WebViews and can be problematic for very large outputs.
- The app now creates the file first and displays a Download button for the user to tap. It does not rely on an automatic synthetic click.

## Install
Replace `index.html`, `styles.css`, `sw.js`, and the JavaScript file with these files. Delete old `app-v*.js` files. Commit to GitHub Pages. Open the HTTPS site and reload once after installing so the service worker can take control.

Files:
- index.html
- styles.css
- app-v2.1.js
- sw.js
- README.md

## Limits
This still depends on Via allowing service workers and OPFS on the HTTPS origin. No browser-only website can force a browser download manager to save a file if the browser itself blocks downloads. The app reports that condition before processing the videos.
