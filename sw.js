// Serves the finished PPTX from browser-private disk storage as a real HTTP download
// (download managers handle this far better than blob: links). Same-origin, no network.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url), i = u.pathname.indexOf("/__dl/");
  if (i < 0) return;
  e.respondWith((async () => {
    try {
      const tmp = decodeURIComponent(u.pathname.slice(i + 6)), name = u.searchParams.get("name") || "presentation.pptx";
      const root = await navigator.storage.getDirectory();
      const f = await (await root.getFileHandle(tmp)).getFile();
      const ascii = name.replace(/[^\x20-\x7E]|["\\]/g, "_");
      return new Response(f.stream(), { headers: {
        "Content-Type": "application/octet-stream",
        "Content-Length": String(f.size),
        "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
        "Cache-Control": "no-store"
      } });
    } catch (err) {
      return new Response("File not found: " + (err && err.message), { status: 404 });
    }
  })());
});
