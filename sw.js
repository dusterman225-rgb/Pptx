// Same-origin attachment endpoint for the OPFS presentation.
// Return diagnostic HTTP 500 responses for storage/runtime errors; reserve 404
// for a genuinely absent file so the browser notification is meaningful.
self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  const marker = "/__dl/";
  const at = url.pathname.lastIndexOf(marker);
  if (at < 0) return;

  event.respondWith((async () => {
    let fileName = "";
    try {
      fileName = decodeURIComponent(url.pathname.slice(at + marker.length));
      if (!fileName || fileName.includes("/") || fileName.includes("\\")) {
        return new Response("Invalid download file name.", { status: 400 });
      }
      if (!self.navigator?.storage?.getDirectory) {
        return new Response("This service worker cannot access Origin Private File System storage.", { status: 501 });
      }
      const root = await self.navigator.storage.getDirectory();
      let handle;
      try {
        handle = await root.getFileHandle(fileName);
      } catch (error) {
        if (error?.name === "NotFoundError") {
          return new Response(`PPTX file not found in OPFS: ${fileName}`, { status: 404 });
        }
        throw error;
      }
      const file = await handle.getFile();
      const displayName = url.searchParams.get("name") || "presentation.pptx";
      const ascii = displayName.replace(/[^\x20-\x7E]|["\\]/g, "_");
      const headers = {
        "Content-Type": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "Content-Length": String(file.size),
        "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(displayName)}`,
        "Cache-Control": "no-store"
      };
      if (event.request.method === "HEAD") return new Response(null, { status: 200, headers });
      if (event.request.method !== "GET") return new Response("Method not allowed.", { status: 405 });
      return new Response(file.stream(), { status: 200, headers });
    } catch (error) {
      const message = `${error?.name || "Error"}: ${error?.message || String(error)}`;
      return new Response(`Download service error: ${message}`, {
        status: 500,
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }
      });
    }
  })());
});
