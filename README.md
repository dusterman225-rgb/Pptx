# Folder to PPTX 1.0 — Web Edition

A static, browser-based app intended for GitHub Pages. It selects MP4 files and builds a `.pptx` package locally in the browser. No application server or account is required.

## Deploy to GitHub Pages

1. Create a new GitHub repository, for example `folder-to-pptx`.
2. Upload `index.html`, `styles.css`, and `app.js` to the repository root.
3. Open **Settings → Pages**.
4. Under Build and deployment, choose **Deploy from a branch**.
5. Select the `main` branch and `/ (root)`, then Save.
6. Wait for GitHub Pages to publish the site and open the URL it provides.

## Use

- On Android, open the Pages URL in Chrome or another modern browser.
- Tap **Choose MP4 videos** and select the videos in the Android file picker.
- On desktop, use **Choose folder** if your browser supports the `webkitdirectory` folder picker, or choose multiple videos.
- Tap **Create PowerPoint**. The `.pptx` downloads to the device.

## Technical notes and limitations

- The app has no backend and does not upload selected video files.
- JSZip is loaded from jsDelivr CDN, so the first page load needs an internet connection. For a fully self-contained/offline deployment, vendor JSZip locally and update `index.html`.
- Mobile browsers do not consistently expose directory selection. Multi-file selection is the reliable fallback.
- Large MP4 files can exceed browser/device memory or download limits. This version stores video entries without recompressing them, but still has to package the resulting PPTX in browser memory.
- The app does not transcode video. H.264/AAC MP4 is the recommended compatibility target.
- Embedded-video playback depends on PowerPoint's support for the generated Open XML media relationships and on the target PowerPoint client. Test with sample files on Android PowerPoint and desktop PowerPoint before production use.
- This is a starter implementation, not a certified or fully compatibility-tested release.

## Privacy

Selected files are read by the browser and packaged locally. No video upload endpoint, analytics, account, or advertising code is included. The JSZip library is downloaded from jsDelivr when the page loads.
