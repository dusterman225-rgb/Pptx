"use strict";
/*
 Folder to PPTX 2.0  —  zero dependencies, constant memory.

 • A PPTX is a ZIP. This file contains a tiny streaming ZIP writer (store-only, ZIP64-capable).
   Each MP4 is read in 2 MB slices, CRC'd, written straight to disk, and released.
   Peak RAM is a few MB no matter how many GB of video you add.
 • Save target:
     - Desktop Chrome/Edge: native "Save as" dialog, writes directly to the chosen file.
     - Android / iOS / Firefox / Safari: writes into the browser's private disk storage (OPFS)
       from a background worker, then hands you a normal download of that disk-backed file.
 • No CDN, no service worker, no third-party libraries.
*/

const $ = id => document.getElementById(id);
const videoInput = $("videoFiles"), folderInput = $("folderFiles"), titleInput = $("deckTitle"),
  createBtn = $("createBtn"), cancelBtn = $("cancelBtn"), fileSummary = $("fileSummary"),
  fileList = $("fileList"), statusEl = $("status"), progressBar = $("progressBar"), dlLink = $("dlLink"), fallbackLink = $("fallbackLink"), altBtn = $("altBtn");

const CHUNK = 2 * 1024 * 1024;                 // read/write slice size (the only large buffer in play)
const PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
const enc = new TextEncoder();
let selectedFiles = [], skippedNote = "", cancelled = false, running = false, fallbackObjectUrl = null;

const status = (msg, pct) => {
  statusEl.textContent = msg;
  if (typeof pct === "number") progressBar.style.width = Math.max(0, Math.min(100, pct)) + "%";
};
const fmtSize = b => b >= 1073741824 ? (b / 1073741824).toFixed(2) + " GB" : (b / 1048576).toFixed(1) + " MB";

/* ---------------- file selection ---------------- */

function selectFiles(list) {
  const all = Array.from(list || []).filter(f => /\.mp4$/i.test(f.name) || f.type === "video/mp4");
  const empty = all.filter(f => f.size === 0).length;
  selectedFiles = all.filter(f => f.size > 0)
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
  skippedNote = empty ? ` (${empty} empty file${empty > 1 ? "s" : ""} skipped)` : "";
  fileList.replaceChildren();
  let total = 0;
  for (const f of selectedFiles) {
    total += f.size;
    const li = document.createElement("li");
    li.textContent = `${f.name} (${fmtSize(f.size)})`;
    fileList.append(li);
  }
  fileSummary.textContent = selectedFiles.length
    ? `${selectedFiles.length} MP4 video${selectedFiles.length > 1 ? "s" : ""} · ${fmtSize(total)} total${skippedNote}`
    : "No MP4 videos found.";
  createBtn.disabled = !selectedFiles.length || running;
  altBtn.disabled = createBtn.disabled;
  hideDownload();
  status("Ready when you are.", 0);
}
videoInput.addEventListener("change", e => selectFiles(e.target.files));
folderInput.addEventListener("change", e => selectFiles(e.target.files));
addEventListener("dragover", e => e.preventDefault());
addEventListener("drop", e => {
  e.preventDefault();
  if (!running && e.dataTransfer && e.dataTransfer.files.length) selectFiles(e.dataTransfer.files);
});

/* ---------------- CRC-32 (slicing-by-4) ---------------- */

const T = new Uint32Array(1024);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
  T[n] = c;
}
for (let n = 0; n < 256; n++) {
  let c = T[n];
  for (let k = 1; k < 4; k++) { c = T[c & 255] ^ (c >>> 8); T[k * 256 + n] = c; }
}
function crc32(prev, buf) {
  if (buf.byteOffset & 3) buf = buf.slice();
  let c = ~prev;
  const n = buf.length, n4 = n & ~3, w = new Uint32Array(buf.buffer, buf.byteOffset, n4 >> 2);
  for (let j = 0; j < w.length; j++) {
    c ^= w[j];
    c = T[768 + (c & 255)] ^ T[512 + ((c >>> 8) & 255)] ^ T[256 + ((c >>> 16) & 255)] ^ T[c >>> 24];
  }
  for (let i = n4; i < n; i++) c = T[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return ~c >>> 0;
}

/* ---------------- write targets ---------------- */

// Native file (File System Access API). Positional writes keep us independent of cursor state.
class FsSink {
  constructor(w) { this.w = w; this.opfs = false; }
  async write(pos, u8) { await this.w.write({ type: "write", position: pos, data: u8 }); }
  close() { return this.w.close(); }
  async abort() { try { await this.w.abort(); } catch {} }
}

// Browser-private disk file written from a worker (sync access handle), works on Android/iOS/Firefox/Safari.
const WORKER_SRC = `
let h=null;
onmessage=async e=>{const m=e.data;try{
 if(m.op==="open"){const r=await navigator.storage.getDirectory();const f=await r.getFileHandle(m.name,{create:true});h=await f.createSyncAccessHandle();h.truncate(0);}
 else if(m.op==="write"){const u=new Uint8Array(m.buf,m.off,m.len);const n=h.write(u,{at:m.at});if(n!==m.len)throw new Error("Not enough free storage space.");postMessage({id:m.id,buf:m.buf},[m.buf]);return;}
 else if(m.op==="close"){h.flush();h.close();h=null;}
 else if(m.op==="abort"){try{h&&h.close();}catch(_){}h=null;}
 postMessage({id:m.id});
}catch(err){postMessage({id:m.id,err:(err&&err.name==="QuotaExceededError")?"Not enough free storage space.":String(err&&err.message||err)});}};`;

class OpfsSink {
  constructor(name) { this.name = name; this.opfs = true; this.id = 0; this.pending = new Map(); }
  async open() {
    this.worker = new Worker(URL.createObjectURL(new Blob([WORKER_SRC], { type: "text/javascript" })));
    this.worker.onmessage = e => {
      const p = this.pending.get(e.data.id); if (!p) return;
      this.pending.delete(e.data.id);
      e.data.err ? p.reject(new Error(e.data.err)) : p.resolve(e.data.buf);
    };
    this.worker.onerror = e => { for (const p of this.pending.values()) p.reject(new Error(e.message || "Storage worker failed")); this.pending.clear(); };
    await this.call({ op: "open", name: this.name });
    return this;
  }
  call(msg, transfer) {
    return new Promise((resolve, reject) => {
      msg.id = ++this.id; this.pending.set(msg.id, { resolve, reject });
      this.worker.postMessage(msg, transfer || []);
    });
  }
  // Transfers the buffer to the worker and resolves with it again (reused for the next read).
  write(pos, u8) {
    return this.call({ op: "write", at: pos, buf: u8.buffer, off: u8.byteOffset, len: u8.byteLength }, [u8.buffer]);
  }
  async close() { await this.call({ op: "close" }); this.worker.terminate(); }
  async abort() { try { await this.call({ op: "abort" }); } catch {} this.worker.terminate(); await removeOpfs(this.name); }
}


// Compatibility fallback: same OPFS disk file, but uses the asynchronous
// FileSystemWritableFileStream on the main thread when WebView blocks the
// dedicated-worker synchronous access handle. Positional writes are required
// because the ZIP writer patches CRC fields after each MP4 has streamed.
class OpfsStreamSink {
  constructor(name) { this.name = name; this.opfs = true; }
  async open() {
    const root = await navigator.storage.getDirectory();
    this.handle = await root.getFileHandle(this.name, { create: true });
    this.writer = await this.handle.createWritable({ keepExistingData: false });
    return this;
  }
  async write(pos, bytes) {
    await this.writer.write({ type: "write", position: pos, data: bytes });
  }
  close() { return this.writer.close(); }
  async abort() {
    try { await this.writer?.abort(); } catch {}
    await removeOpfs(this.name);
  }
}

async function removeOpfs(name) {
  try { const r = await navigator.storage.getDirectory(); await r.removeEntry(name); } catch {}
}
async function cleanOpfs() {
  try {
    const r = await navigator.storage.getDirectory(), names = [];
    for await (const [n] of r.entries()) if (/\.pptx$/i.test(n)) names.push(n);
    for (const n of names) await r.removeEntry(n);
  } catch {}
}

/* ---------------- streaming ZIP writer (store only) ---------------- */

const setU64 = (v, o, n) => { v.setUint32(o, n % 4294967296, true); v.setUint32(o + 4, Math.floor(n / 4294967296), true); };
const D32 = 0xFFFFFFFF;

class Zip {
  constructor(sink) {
    this.sink = sink; this.pos = 0; this.entries = [];
    const d = new Date();
    this.dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    this.dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  }
  async raw(u8) { const n = u8.length, back = await this.sink.write(this.pos, u8); this.pos += n; return back; }
  localHeader(nb, size, crc) {
    const z = size >= D32, extra = z ? 20 : 0;
    const b = new Uint8Array(30 + nb.length + extra), v = new DataView(b.buffer);
    v.setUint32(0, 0x04034b50, true); v.setUint16(4, z ? 45 : 20, true); v.setUint16(6, 0x0800, true);
    v.setUint16(10, this.dosTime, true); v.setUint16(12, this.dosDate, true); v.setUint32(14, crc, true);
    v.setUint32(18, z ? D32 : size, true); v.setUint32(22, z ? D32 : size, true);
    v.setUint16(26, nb.length, true); v.setUint16(28, extra, true); b.set(nb, 30);
    if (z) { const o = 30 + nb.length; v.setUint16(o, 1, true); v.setUint16(o + 2, 16, true); setU64(v, o + 4, size); setU64(v, o + 12, size); }
    return b;
  }
  async addBytes(name, u8) {
    const nb = enc.encode(name), crc = crc32(0, u8), size = u8.length, offset = this.pos;   // read length BEFORE the buffer is handed off
    await this.raw(this.localHeader(nb, size, crc));
    await this.raw(u8);
    this.entries.push({ nb, crc, size, offset });
  }
  addText(name, text) { return this.addBytes(name, enc.encode(text)); }
  async addFile(name, file, onBytes) {
    const nb = enc.encode(name), size = file.size, offset = this.pos;
    await this.raw(this.localHeader(nb, size, 0));          // CRC patched after streaming
    let crc = 0, done = 0, buf = new ArrayBuffer(CHUNK), reader = null;
    try { reader = file.stream().getReader({ mode: "byob" }); } catch { reader = null; }   // fall back to slice() if unsupported
    try {
      while (done < size) {
        if (cancelled) throw Object.assign(new Error("Cancelled"), { name: "AbortError" });
        const want = Math.min(CHUNK, size - done);
        let u8;
        if (reader) {
          const r = await reader.read(new Uint8Array(buf, 0, want));   // fills our one reusable buffer
          if (r.done) break;
          u8 = r.value;
        } else {
          u8 = new Uint8Array(await file.slice(done, done + want).arrayBuffer());
        }
        if (!u8.length) break;
        crc = crc32(crc, u8);
        done += u8.length;
        const n = u8.length, owner = u8.buffer, back = await this.raw(u8);   // writer may hand the buffer back
        buf = back instanceof ArrayBuffer && back.byteLength >= CHUNK ? back : (owner.byteLength >= CHUNK && !owner.detached ? owner : new ArrayBuffer(CHUNK));
        onBytes(n);
      }
    } finally { try { await reader?.cancel(); } catch {} }
    if (done !== size) throw new Error(`"${file.name}" changed or became unreadable while saving.`);
    const p = new Uint8Array(4); new DataView(p.buffer).setUint32(0, crc, true);
    await this.sink.write(offset + 14, p);
    this.entries.push({ nb, crc, size, offset });
  }
  async finish() {
    const cdStart = this.pos, parts = [];
    for (const e of this.entries) {
      const zs = e.size >= D32, zo = e.offset >= D32, cnt = (zs ? 2 : 0) + (zo ? 1 : 0), extra = cnt ? 4 + 8 * cnt : 0;
      const b = new Uint8Array(46 + e.nb.length + extra), v = new DataView(b.buffer);
      v.setUint32(0, 0x02014b50, true); v.setUint16(4, 45, true); v.setUint16(6, cnt ? 45 : 20, true);
      v.setUint16(8, 0x0800, true); v.setUint16(12, this.dosTime, true); v.setUint16(14, this.dosDate, true);
      v.setUint32(16, e.crc, true); v.setUint32(20, zs ? D32 : e.size, true); v.setUint32(24, zs ? D32 : e.size, true);
      v.setUint16(28, e.nb.length, true); v.setUint16(30, extra, true); v.setUint32(42, zo ? D32 : e.offset, true);
      b.set(e.nb, 46);
      if (extra) {
        let o = 46 + e.nb.length; v.setUint16(o, 1, true); v.setUint16(o + 2, 8 * cnt, true); o += 4;
        if (zs) { setU64(v, o, e.size); setU64(v, o + 8, e.size); o += 16; }
        if (zo) setU64(v, o, e.offset);
      }
      parts.push(b);
    }
    const cdSize = parts.reduce((s, p) => s + p.length, 0), n = this.entries.length;
    const z64 = this.pos + cdSize >= D32 || n >= 0xFFFF;
    const tail = new Uint8Array(cdSize + (z64 ? 56 + 20 : 0) + 22), v = new DataView(tail.buffer);
    let o = 0; for (const p of parts) { tail.set(p, o); o += p.length; }
    if (z64) {
      const eocd64At = cdStart + cdSize;
      v.setUint32(o, 0x06064b50, true); setU64(v, o + 4, 44); v.setUint16(o + 12, 45, true); v.setUint16(o + 14, 45, true);
      setU64(v, o + 24, n); setU64(v, o + 32, n); setU64(v, o + 40, cdSize); setU64(v, o + 48, cdStart); o += 56;
      v.setUint32(o, 0x07064b50, true); setU64(v, o + 8, eocd64At); v.setUint32(o + 16, 1, true); o += 20;
    }
    v.setUint32(o, 0x06054b50, true); v.setUint16(o + 8, Math.min(n, 0xFFFF), true); v.setUint16(o + 10, Math.min(n, 0xFFFF), true);
    v.setUint32(o + 12, cdSize, true); v.setUint32(o + 16, z64 ? D32 : cdStart, true);
    await this.raw(tail);
  }
}

/* ---------------- MP4 size probe (reads only the small "moov" header box) ---------------- */

function eachBox(v, s, e, cb) {
  while (s + 8 <= e) {
    let len = v.getUint32(s), hdr = 8;
    if (len === 1) { len = v.getUint32(s + 8) * 4294967296 + v.getUint32(s + 12); hdr = 16; }
    else if (len === 0) len = e - s;
    if (len < hdr || s + len > e) break;
    const t = String.fromCharCode(v.getUint8(s + 4), v.getUint8(s + 5), v.getUint8(s + 6), v.getUint8(s + 7));
    if (cb(t, s + hdr, s + len) === true) return true;
    s += len;
  }
  return false;
}
async function videoSize(file) {
  try {
    let off = 0;
    while (off + 8 <= file.size) {
      const h = new DataView(await file.slice(off, off + 16).arrayBuffer());
      let len = h.getUint32(0), hdr = 8;
      const type = String.fromCharCode(h.getUint8(4), h.getUint8(5), h.getUint8(6), h.getUint8(7));
      if (len === 1) { len = h.getUint32(8) * 4294967296 + h.getUint32(12); hdr = 16; }
      else if (len === 0) len = file.size - off;
      if (len < hdr) break;
      if (type === "moov") {
        if (len - hdr > 48 * 1048576) return null;
        const buf = await file.slice(off + hdr, off + len).arrayBuffer(), v = new DataView(buf);
        let res = null;
        eachBox(v, 0, buf.byteLength, (t, s, e) => {
          if (t !== "trak") return;
          return eachBox(v, s, e, (t2, cs) => {
            if (t2 !== "tkhd") return;
            const ver = v.getUint8(cs), m = cs + (ver === 1 ? 52 : 40), w = v.getUint32(m + 36) / 65536, hh = v.getUint32(m + 40) / 65536;
            if (!(w > 0 && hh > 0)) return;                    // audio tracks have 0x0
            const rot = v.getInt32(m) === 0 && v.getInt32(m + 16) === 0;   // 90° / 270°
            res = rot ? { w: hh, h: w } : { w, h: hh };
            return true;
          });
        });
        return res;
      }
      off += len;
    }
  } catch {}
  return null;
}

/* ---------------- PPTX parts ---------------- */

const NS_A = "http://schemas.openxmlformats.org/drawingml/2006/main",
  NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
  NS_P = "http://schemas.openxmlformats.org/presentationml/2006/main",
  RT = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/",
  XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const esc = s => String(s).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const rels = items => XML + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.map(([id, type, target]) => `<Relationship Id="${id}" Type="${type}" Target="${target}"/>`).join("")}</Relationships>`;
const slideTitle = n => n.replace(/\.mp4$/i, "").trim() || "Untitled video";
const safeName = n => (n || "Video presentation").replace(/[<>:"/\\|?*\x00-\x1F]+/g, "_").trim().slice(0, 100) || "Video presentation";

const SW = 12192000, SH = 6858000;
const AREA = { x: 609600, y: 1234440, w: 10972800, h: 5212080 };      // where the video sits (below the title)
function fit(vw, vh) {
  const s = Math.min(AREA.w / vw, AREA.h / vh), w = Math.round(vw * s), h = Math.round(vh * s);
  return { x: AREA.x + Math.round((AREA.w - w) / 2), y: AREA.y + Math.round((AREA.h - h) / 2), w, h };
}

const GRP = `<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>`;
const TITLE_PH = text => `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Title 1"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/><a:t>${text}</a:t></a:r></a:p></p:txBody></p:sp>`;

function slideXml(title, box) {
  const sz = title.length <= 40 ? 2800 : title.length <= 60 ? 2200 : 1800;
  return XML + `<p:sld xmlns:a="${NS_A}" xmlns:r="${NS_R}" xmlns:p="${NS_P}"><p:cSld><p:spTree>${GRP}`
    + `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Title 1"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr><a:normAutofit/></a:bodyPr><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="${sz}" dirty="0"/><a:t>${esc(title)}</a:t></a:r></a:p></p:txBody></p:sp>`
    + `<p:pic><p:nvPicPr><p:cNvPr id="3" name="${esc(title)}.mp4" descr="Video: ${esc(title)}"><a:hlinkClick r:id="" action="ppaction://media"/></p:cNvPr><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr><a:videoFile r:link="rId2"/><p:extLst><p:ext uri="{DAA4B4D4-6D71-4841-9C94-3DE7FCFB9230}"><p14:media xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" r:embed="rId3"/></p:ext></p:extLst></p:nvPr></p:nvPicPr>`
    + `<p:blipFill><a:blip r:embed="rId4"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${box.x}" y="${box.y}"/><a:ext cx="${box.w}" cy="${box.h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`
    + `</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
}

const ACCENTS = ["4472C4", "ED7D31", "A5A5A5", "FFC000", "5B9BD5", "70AD47"];
const themeXml = () => XML + `<a:theme xmlns:a="${NS_A}" name="Folder to PPTX"><a:themeElements><a:clrScheme name="Folder to PPTX"><a:dk1><a:srgbClr val="172338"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="101827"/></a:dk2><a:lt2><a:srgbClr val="F3F6FB"/></a:lt2>${ACCENTS.map((c, i) => `<a:accent${i + 1}><a:srgbClr val="${c}"/></a:accent${i + 1}>`).join("")}<a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme><a:fontScheme name="Folder to PPTX"><a:majorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Folder to PPTX"><a:fillStyleLst>${'<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${[6350, 12700, 19050].map(w => `<a:ln w="${w}" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/></a:ln>`).join("")}</a:lnStyleLst><a:effectStyleLst>${"<a:effectStyle><a:effectLst/></a:effectStyle>".repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${'<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;

const masterXml = () => XML + `<p:sldMaster xmlns:a="${NS_A}" xmlns:r="${NS_R}" xmlns:p="${NS_P}"><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>${GRP}`
  + `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Title Placeholder 1"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="609600" y="228600"/><a:ext cx="10972800" cy="822960"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr vert="horz" lIns="91440" tIns="45720" rIns="91440" bIns="45720" anchor="ctr"><a:normAutofit/></a:bodyPr><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/><a:t>Click to edit Master title style</a:t></a:r></a:p></p:txBody></p:sp>`
  + `</p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>`
  + `<p:txStyles><p:titleStyle><a:lvl1pPr algn="l" rtl="0"><a:defRPr sz="2800" b="1" kern="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mj-lt"/><a:ea typeface="+mj-ea"/><a:cs typeface="+mj-cs"/></a:defRPr></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr marL="0" indent="0"><a:defRPr sz="1800" kern="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/></a:defRPr></a:lvl1pPr></p:bodyStyle><p:otherStyle><a:defPPr><a:defRPr lang="en-US"/></a:defPPr><a:lvl1pPr marL="0"><a:defRPr sz="1800" kern="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/></a:defRPr></a:lvl1pPr></p:otherStyle></p:txStyles></p:sldMaster>`;

const layoutXml = () => XML + `<p:sldLayout xmlns:a="${NS_A}" xmlns:r="${NS_R}" xmlns:p="${NS_P}" type="titleOnly" preserve="1"><p:cSld name="Title Only"><p:spTree>${GRP}${TITLE_PH("Click to edit Master title style")}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;

// Fallback poster: valid 1x1 dark PNG (stretched by PowerPoint). Used only if canvas is unavailable.
const FALLBACK_PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGMQkFAHAACLAFC6vEf/AAAAAElFTkSuQmCC"), c => c.charCodeAt(0));
async function posterPng(w, h) {
  try {
    const big = Math.max(w, h), W = Math.max(2, Math.round(320 * w / big)), H = Math.max(2, Math.round(320 * h / big));
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d"), r = Math.min(W, H) * 0.16, cx = W / 2, cy = H / 2;
    g.fillStyle = "#101827"; g.fillRect(0, 0, W, H);
    g.fillStyle = "#91aaff"; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#101827"; g.beginPath(); g.moveTo(cx - r * 0.3, cy - r * 0.5); g.lineTo(cx - r * 0.3, cy + r * 0.5); g.lineTo(cx + r * 0.6, cy); g.fill();
    const blob = await new Promise(res => c.toBlob(res, "image/png"));
    c.width = c.height = 0;
    return blob ? new Uint8Array(await blob.arrayBuffer()) : FALLBACK_PNG.slice();
  } catch { return FALLBACK_PNG.slice(); }
}

/* ---------------- build ---------------- */

async function build(files, deck, sink, onProgress) {
  const zip = new Zip(sink), N = files.length;
  const total = files.reduce((s, f) => s + f.size, 0);
  let written = 0, lastTick = 0;

  await zip.addText("[Content_Types].xml", XML + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="mp4" ContentType="video/mp4"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>${files.map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join("")}</Types>`);
  await zip.addText("_rels/.rels", rels([["rId1", RT + "officeDocument", "ppt/presentation.xml"], ["rId2", "http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties", "docProps/core.xml"]]));
  await zip.addText("docProps/core.xml", XML + `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(deck)}</dc:title><dc:creator>Folder to PPTX</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().replace(/\.\d+Z$/, "Z")}</dcterms:created></cp:coreProperties>`);
  await zip.addText("ppt/presentation.xml", XML + `<p:presentation xmlns:a="${NS_A}" xmlns:r="${NS_R}" xmlns:p="${NS_P}"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${files.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 3}"/>`).join("")}</p:sldIdLst><p:sldSz cx="${SW}" cy="${SH}"/><p:notesSz cx="6858000" cy="9144000"/><p:defaultTextStyle><a:defPPr><a:defRPr lang="en-US"/></a:defPPr></p:defaultTextStyle></p:presentation>`);
  await zip.addText("ppt/_rels/presentation.xml.rels", rels([["rId1", RT + "slideMaster", "slideMasters/slideMaster1.xml"], ["rId2", RT + "theme", "theme/theme1.xml"], ...files.map((_, i) => [`rId${i + 3}`, RT + "slide", `slides/slide${i + 1}.xml`])]));
  await zip.addText("ppt/theme/theme1.xml", themeXml());
  await zip.addText("ppt/slideMasters/slideMaster1.xml", masterXml());
  await zip.addText("ppt/slideMasters/_rels/slideMaster1.xml.rels", rels([["rId1", RT + "slideLayout", "../slideLayouts/slideLayout1.xml"], ["rId2", RT + "theme", "../theme/theme1.xml"]]));
  await zip.addText("ppt/slideLayouts/slideLayout1.xml", layoutXml());
  await zip.addText("ppt/slideLayouts/_rels/slideLayout1.xml.rels", rels([["rId1", RT + "slideMaster", "../slideMasters/slideMaster1.xml"]]));

  for (let i = 0; i < N; i++) {
    if (cancelled) throw Object.assign(new Error("Cancelled"), { name: "AbortError" });
    const n = i + 1, f = files[i], title = slideTitle(f.name);
    const dim = (await videoSize(f)) || { w: 16, h: 9 };
    await zip.addText(`ppt/slides/slide${n}.xml`, slideXml(title, fit(dim.w, dim.h)));
    await zip.addText(`ppt/slides/_rels/slide${n}.xml.rels`, rels([["rId1", RT + "slideLayout", "../slideLayouts/slideLayout1.xml"], ["rId2", RT + "video", `../media/media${n}.mp4`], ["rId3", "http://schemas.microsoft.com/office/2007/relationships/media", `../media/media${n}.mp4`], ["rId4", RT + "image", `../media/poster${n}.png`]]));
    await zip.addBytes(`ppt/media/poster${n}.png`, await posterPng(dim.w, dim.h));
    await zip.addFile(`ppt/media/media${n}.mp4`, f, len => {
      written += len;
      const now = performance.now();
      if (now - lastTick > 250 || written === total) {
        lastTick = now;
        const pct = written / total * 99;
        onProgress(`Video ${n} of ${N}: ${f.name} · ${fmtSize(written)} of ${fmtSize(total)}`, pct);
      }
    });
  }
  await zip.finish();
}

/* ---------------- UI flow ---------------- */

async function swReady() {
  if (!("serviceWorker" in navigator) || !window.isSecureContext) {
    throw new Error("This browser cannot run the required secure download service. Open the site using its HTTPS GitHub Pages address.");
  }
  const swUrl = new URL("./sw.js?v=2.3.0", location.href);
  const scopeUrl = new URL("./", location.href);
  await navigator.serviceWorker.register(swUrl.href, { scope: scopeUrl.pathname });
  await navigator.serviceWorker.ready;

  // An active service worker is not necessarily controlling the page that
  // registered it. A download URL will fail until this page is controlled.
  if (!navigator.serviceWorker.controller) {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        navigator.serviceWorker.removeEventListener("controllerchange", changed);
        reject(new Error("The download service installed, but this page is not controlled yet. Reload this page once, then create the presentation again."));
      }, 10000);
      function changed() {
        clearTimeout(timer);
        navigator.serviceWorker.removeEventListener("controllerchange", changed);
        resolve();
      }
      navigator.serviceWorker.addEventListener("controllerchange", changed);
    });
  }
  if (!navigator.serviceWorker.controller) {
    throw new Error("The download service is not controlling this page. Reload and try again.");
  }
  return true;
}
function hideDownload() {
  dlLink.style.display = "none";
  fallbackLink.style.display = "none";
  if (fallbackObjectUrl) {
    URL.revokeObjectURL(fallbackObjectUrl);
    fallbackObjectUrl = null;
  }
}
// Native "Save as" dialog whenever the browser offers it (desktop AND Android Chrome). Otherwise / on request: disk-backed download.
const useNativePicker = force => !force && typeof window.showSaveFilePicker === "function" && !/[?&]opfs\b/.test(location.search);
const setLocked = on => {
  running = on;
  createBtn.disabled = on || !selectedFiles.length;
  altBtn.disabled = createBtn.disabled;
  cancelBtn.style.display = on ? "inline-flex" : "none";
  for (const el of [videoInput, folderInput, titleInput]) el.disabled = on;
};
const beforeUnload = e => { e.preventDefault(); e.returnValue = ""; };

cancelBtn.addEventListener("click", () => { cancelled = true; status("Cancelling…"); });

createBtn.addEventListener("click", () => start(false));
altBtn.addEventListener("click", () => start(true));
async function start(forceDownloadMethod) {
  if (!selectedFiles.length || running) return;
  const files = selectedFiles.slice(), deck = titleInput.value.trim() || "Video presentation";
  const filename = safeName(deck) + ".pptx", tmpName = `deck-${Date.now()}.pptx`;
  cancelled = false; hideDownload(); setLocked(true);
  let sink = null, wake = null, swOk = false;
  try {
    if (useNativePicker(forceDownloadMethod)) {
      status("Choose where to save your presentation…", 0);
      const handle = await window.showSaveFilePicker({ suggestedName: filename, types: [{ description: "PowerPoint presentation", accept: { [PPTX_MIME]: [".pptx"] } }] });
      sink = new FsSink(await handle.createWritable());
    } else {
      const missing = [];
      if (!window.isSecureContext) missing.push("secure https page (this page is loaded from " + location.protocol + "//)");
      if (!(navigator.storage && navigator.storage.getDirectory)) missing.push("private disk storage (OPFS)");
      if (!window.Worker) missing.push("background workers");
      if (missing.length) throw new Error("Cannot save large files safely: this browser/page lacks " + missing.join(", ") + ". [v2.2 · " + navigator.userAgent + "]");
      status("Preparing storage…", 0);
      await cleanOpfs();
      const need = files.reduce((s, f) => s + f.size, 0) + 5 * 1048576;
      try { const { quota, usage } = await navigator.storage.estimate(); if (quota && quota - usage < need) throw new Error(`Not enough free browser storage: about ${fmtSize(need)} needed, ${fmtSize(Math.max(0, quota - usage))} available. Free up space on the device and try again.`); }
      catch (e) { if (/Not enough/.test(e.message)) throw e; }
      // Prefer the fast synchronous OPFS worker. If Via/WebView blocks
      // createSyncAccessHandle(), retry with the standard asynchronous writer.
      try {
        sink = await new OpfsSink(tmpName).open();
      } catch (workerError) {
        console.warn("OPFS worker writer unavailable; trying stream writer:", workerError);
        try {
          sink = await new OpfsStreamSink(tmpName).open();
        } catch (streamError) {
          throw new Error(
            "This browser exposes private storage but could not open either supported disk writer. " +
            "Worker writer: " + (workerError?.message || workerError) +
            " | Stream writer: " + (streamError?.message || streamError) +
            ". No videos were uploaded or changed. Please send this complete message."
          );
        }
      }
      swOk = await swReady();
    }
    try { wake = await navigator.wakeLock?.request("screen"); } catch {}
    addEventListener("beforeunload", beforeUnload);
    status("Creating presentation…", 0);
    await build(files, deck, sink, status);
    await sink.close();
    const opfs = sink.opfs; sink = null;
    if (opfs) {
      const root = await navigator.storage.getDirectory();
      const file = await (await root.getFileHandle(tmpName)).getFile();
      // Prepare a disk-backed File URL as a fallback. This references the OPFS
      // file; it does not read the entire presentation into a JavaScript buffer.
      fallbackObjectUrl = URL.createObjectURL(file);
      fallbackLink.href = fallbackObjectUrl;
      fallbackLink.download = filename;
      fallbackLink.textContent = `Alternate download (${fmtSize(file.size)})`;
      fallbackLink.style.display = "inline-flex";

      if (!swOk || !navigator.serviceWorker.controller) {
        dlLink.style.display = "none";
        status("Presentation created. The browser download service is unavailable; use Alternate download below.", 100);
      } else {
        // Probe the exact service-worker route before exposing it as the primary link.
        const downloadUrl = new URL(`__dl/${encodeURIComponent(tmpName)}`, location.href);
        downloadUrl.searchParams.set("name", filename);
        const probe = await fetch(downloadUrl.href, { method: "HEAD", cache: "no-store" });
        if (probe.ok) {
          dlLink.href = downloadUrl.href;
          dlLink.removeAttribute("download");
          dlLink.style.display = "inline-flex";
          dlLink.textContent = `Download ${filename} (${fmtSize(file.size)})`;
          status("Presentation created. Try Download first; Alternate download is available if Via rejects it.", 100);
        } else {
          const detail = (await probe.text()).slice(0, 240);
          dlLink.style.display = "none";
          status(`Presentation created, but the download service check failed (HTTP ${probe.status}). ${detail || "Use Alternate download below."}`, 100);
        }
      }
    } else {
      status("Saved. Your PowerPoint is in the location you chose.", 100);
    }
  } catch (e) {
    console.error(e);
    try { await sink?.abort(); } catch {}
    if (e?.name === "AbortError") status(cancelled ? "Cancelled. No file was created." : "Save cancelled or blocked by the browser. Tap Create and save to try again, or use “Save using download instead”.", 0);
    else status(`Could not create the presentation: ${e?.message || e}`, 0);
  } finally {
    removeEventListener("beforeunload", beforeUnload);
    try { await wake?.release(); } catch {}
    setLocked(false);
  }
}

cleanOpfs();
