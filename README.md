# Folder to PPTX 2.0 — Android WebView compatibility update

A lightweight, browser-only MP4-to-PowerPoint generator. It creates one slide per MP4 and embeds each original MP4 in the PPTX. Files are processed sequentially; the complete video collection and complete presentation are never assembled in JavaScript memory.

## What changed in 2.0

- Keeps the existing fast OPFS worker writer as the preferred disk-writing method.
- Adds a second OPFS writer using the standard asynchronous `FileSystemWritableFileStream`.
- If the worker's `createSyncAccessHandle()` path is unavailable or blocked by Android WebView, the app automatically retries using the asynchronous writer.
- Both writers support positional writes, which the ZIP writer needs to patch CRC values after streaming each MP4.
- Improves the error message if both disk-writing paths fail.
- Uses a new script filename (`app-v2.0.js`) to avoid stale cached JavaScript.

## Install on GitHub Pages

1. Extract this ZIP.
2. Upload/replace `index.html`, `styles.css`, `sw.js`, and `README.md` in the same GitHub Pages folder.
3. Add `app-v2.0.js`.
4. Delete old `app-v*.js` files.
5. Commit the changes.
6. In Via, close the site tab, reopen the website, and reload it. If the old page remains, clear the site's cached files in Via and reload.

Do not rename `app-v2.0.js`: `index.html` references that exact filename.

## Use

1. Enter the presentation title.
2. Choose MP4 videos. On Android, select files using the system file picker. Multi-select is supported when the picker offers it.
3. Tap **Create and save**.
4. Keep Via open and the screen awake until creation finishes.
5. Tap **Download** if the browser does not automatically start the download.

## Storage and memory

The app writes the PPTX to browser-private disk storage (OPFS), not to a giant in-memory Blob. It checks available storage before building. The browser must support OPFS and at least one of the two disk-writing APIs. The app never uploads selected videos.

## Validation performed

- JavaScript syntax checked with Node.js.
- ZIP source package integrity checked.
- The fallback is selected automatically if the worker writer fails to initialize.
- This environment cannot emulate Via's Android WebView or confirm a device download. A real-device test is still required.
- Embedded MP4 playback should be tested in Microsoft PowerPoint. H.264 video with AAC audio is recommended.

## Important limitations

- A browser may impose its own download restrictions or storage quota.
- Large presentations require free browser storage roughly equal to the total selected video size (and possibly temporary overhead from the browser's writable-file implementation).
- If both OPFS writer paths fail, the app reports the underlying browser errors rather than silently switching to a RAM-heavy Blob build.
