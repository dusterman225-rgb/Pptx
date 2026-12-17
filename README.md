# Folder to PPTX 1.1 — Low-memory Web Edition

Static GitHub Pages app. Creates a PowerPoint locally and streams its ZIP package directly to a user-selected output file.

## Deploy
1. Replace the old repository files with `index.html`, `styles.css`, `app.js`, and this README.
2. Commit to `main`.
3. Confirm GitHub Pages is set to `main` / `/ (root)` under Settings → Pages.
4. Reload the published site. If the old version remains, clear the site's cache or hard-refresh.

## Changes in 1.1
- Presentation title field. The title appears on each slide, is stored in document properties, and becomes the suggested `.pptx` filename.
- Uses zip.js streaming output and adds MP4 files sequentially through `BlobReader`.
- No full archive Blob is created in RAM.
- No video thumbnail decoding or canvas conversion.
- Uses the browser Save File dialog. No high-memory fallback is attempted if streaming save is unavailable.

## Browser / memory notes
- Use a current Chrome browser that supports `showSaveFilePicker()` and `FileSystemWritableFileStream`.
- zip.js is loaded from jsDelivr, so internet access is needed to load the library.
- Files are not uploaded. No backend, analytics, accounts, or ads are included.
- Streaming substantially reduces peak memory use, but does not guarantee that every device can handle arbitrarily large files. Allow free storage space approximately equal to the combined input video size plus overhead.
- MP4 playback depends on the PowerPoint client and codecs. H.264 video with AAC audio is recommended. Test on target devices.
- This starter build has not been certified across all PowerPoint clients.

References: https://developer.chrome.com/docs/capabilities/web-apis/file-system-access and https://gildas-lormeau.github.io/zip.js/
