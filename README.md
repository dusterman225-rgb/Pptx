# Folder to PPTX 1.5 — Android streaming writer fix

## What was actually fixed

Version 1.4 passed the browser's raw `WritableStream` directly into zip.js.
The zip.js writer interface also requires a writable `size` field. The app now
passes the explicit writer object `{ writable: destinationStream, size: 0 }`.
This addresses the reported `Cannot set properties of undefined (setting 'size')`
failure at ZIP writer initialization.

The app continues to process the selected MP4 files sequentially and streams
the resulting PPTX directly to the destination. It does not build the entire
PPTX as a Blob in memory.

## Update GitHub Pages

1. Download and extract this ZIP.
2. In your GitHub repository, replace `index.html`, `styles.css`, and `README.md`.
3. Add the new file `app-v1.5.js`.
4. Delete the old `app-v1.1.js`, `app-v1.2.js`, `app-v1.3.js`, and `app-v1.4.js`
   files if they are present (do not delete unrelated files).
5. Commit the changes.
6. Open the site in Markvia and reload it. If the old page remains cached, close
   that tab completely and open the site again.

## Important verification note

The reported ZIP-writer initialization defect is fixed in the source. This
package has passed JavaScript syntax validation and ZIP archive integrity
validation. It has not been executed on your specific phone/browser, so device
download compatibility and playback in PowerPoint still need a real-device test.

## Requirements

- Secure HTTPS origin
- Internet connection to load zip.js and StreamSaver
- Browser support for service workers and Web Streams for Android streaming
- MP4 files; H.264 video with AAC audio is recommended for PowerPoint playback
