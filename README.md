# Folder to PPTX 1.6 — browser save-stream adapter

## What changed

The app now normalizes the browser's save destination before giving it to zip.js:

- StreamSaver returns a Web `WritableStream`, which is consumed through `getWriter()`.
- The File System Access API returns a `FileSystemWritableFileStream`, which exposes `write()`, `close()`, and `abort()` directly.
- Version 1.6 adapts either destination into a fresh standard `WritableStream` and passes zip.js a complete `WritableWriter` object with its own writable `size` field.

This removes the assumption that all browser save APIs return the same stream interface. If the browser returns no usable destination, the app now reports that specific problem before ZIP generation.

Video entries remain sequential and use `BlobReader` so the complete MP4 files and complete PPTX are not accumulated in JavaScript memory.

## Update GitHub Pages

1. Extract this ZIP.
2. Replace `index.html`, `styles.css`, and `README.md`.
3. Add `app-v1.6.js`.
4. Delete older `app-v1.x.js` files if present.
5. Commit.
6. Close Markvia fully, reopen the website, and reload.

## Verification

The JavaScript passes Node syntax validation and the ZIP package passes archive integrity validation. This environment cannot run Markvia on your phone, so a real-device test is still required.
