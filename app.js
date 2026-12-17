const videoInput = document.getElementById("videoFiles");
const folderInput = document.getElementById("folderFiles");
const createBtn = document.getElementById("createBtn");
const fileSummary = document.getElementById("fileSummary");
const fileList = document.getElementById("fileList");
const statusEl = document.getElementById("status");
const progressBar = document.getElementById("progressBar");

let selectedFiles = [];

function setStatus(message, progress) {
  statusEl.textContent = message;
  if (typeof progress === "number") progressBar.style.width = `${Math.max(0, Math.min(100, progress))}%`;
}
function acceptFiles(fileListLike) {
  selectedFiles = Array.from(fileListLike || [])
    .filter(f => f.name.toLowerCase().endsWith(".mp4") || f.type === "video/mp4")
    .sort((a,b) => a.name.localeCompare(b.name, undefined, {numeric:true, sensitivity:"base"}));
  fileList.innerHTML = "";
  selectedFiles.forEach(file => {
    const li = document.createElement("li");
    const mb = (file.size / 1048576).toFixed(1);
    li.textContent = `${file.name} (${mb} MB)`;
    fileList.appendChild(li);
  });
  const total = selectedFiles.reduce((n,f)=>n+f.size,0);
  fileSummary.textContent = selectedFiles.length
    ? `${selectedFiles.length} MP4 video(s) selected · ${(total/1073741824).toFixed(2)} GB total`
    : "No MP4 videos found in that selection.";
  createBtn.disabled = selectedFiles.length === 0;
  setStatus("Ready when you are.", 0);
}
videoInput.addEventListener("change", e => acceptFiles(e.target.files));
folderInput.addEventListener("change", e => acceptFiles(e.target.files));

function xmlEscape(s) {
  return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;");
}
function titleFromName(name) {
  return name.replace(/\.mp4$/i,"").replace(/[_-]+/g," ").replace(/\s+/g," ").trim() || "Untitled video";
}
function safeName(name) {
  return name.replace(/[^a-zA-Z0-9._-]+/g,"_").replace(/^\.+/,"") || "video.mp4";
}
function rels(items) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.map(x=>`<Relationship Id="${x.id}" Type="${x.type}" Target="${x.target}"/>`).join("")}</Relationships>`;
}
function slideXml(title, posterRid, videoRid, mediaRid) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main">
<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
<p:sp><p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="457200" y="180000"/><a:ext cx="11277600" cy="850000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:pPr algn="l"/><a:r><a:rPr lang="en-US" sz="2600" b="1"><a:solidFill><a:srgbClr val="172338"/></a:solidFill></a:rPr><a:t>${xmlEscape(title)}</a:t></a:r><a:endParaRPr lang="en-US"/></a:p></p:txBody></p:sp>
<p:pic><p:nvPicPr><p:cNvPr id="3" name="Embedded video: ${xmlEscape(title)}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr><a:videoFile r:link="${videoRid}"/><p14:media r:embed="${mediaRid}"/></p:nvPr></p:nvPicPr><p:blipFill><a:blip r:embed="${posterRid}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="900000" y="1350000"/><a:ext cx="10300000" cy="5700000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="101827"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr></p:pic>
</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
}
async function makePoster(file) {
  const fallback = new Blob([new Uint8Array([0xff,0xd8,0xff,0xd9])], {type:"image/jpeg"});
  return new Promise(resolve => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.preload = "metadata"; v.muted = true; v.playsInline = true;
    let finished = false;
    const done = async () => {
      if (finished) return; finished = true;
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 1280; canvas.height = 720;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#101827"; ctx.fillRect(0,0,1280,720);
        if (v.videoWidth && v.videoHeight) {
          const scale = Math.min(1280/v.videoWidth,720/v.videoHeight);
          const w=v.videoWidth*scale,h=v.videoHeight*scale;
          ctx.drawImage(v,(1280-w)/2,(720-h)/2,w,h);
        }
        canvas.toBlob(blob => { URL.revokeObjectURL(url); resolve(blob || fallback); }, "image/jpeg", .82);
      } catch { URL.revokeObjectURL(url); resolve(fallback); }
    };
    v.addEventListener("loadedmetadata", () => {
      try { v.currentTime = Math.min(.5, Math.max(0, v.duration/10)); } catch { done(); }
    }, {once:true});
    v.addEventListener("seeked", done, {once:true});
    v.addEventListener("error", done, {once:true});
    setTimeout(done, 3500);
    v.src = url;
  });
}
async function buildPptx(files) {
  const zip = new JSZip();
  const slideCount = files.length;
  const presRels = [];
  const slideIds = [];
  const contentOverrides = [];
  const slideSize = {cx:12192000, cy:6858000};

  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="mp4" ContentType="video/mp4"/>
<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
${files.map((_,i)=>`<Override PartName="/ppt/slides/slide${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join("")}
</Types>`);
  zip.file("_rels/.rels", rels([{id:"rId1",type:"http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument",target:"ppt/presentation.xml"}]));
  zip.file("ppt/presentation.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${files.map((_,i)=>`<p:sldId id="${256+i}" r:id="rId${i+2}"/>`).join("")}</p:sldIdLst><p:sldSz cx="${slideSize.cx}" cy="${slideSize.cy}" type="screen16x9"/><p:notesSz cx="6858000" cy="9144000"/><p:defaultTextStyle/></p:presentation>`);
  files.forEach((_,i)=>presRels.push({id:`rId${i+2}`,type:"http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide",target:`slides/slide${i+1}.xml`}));
  presRels.unshift({id:"rId1",type:"http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster",target:"slideMasters/slideMaster1.xml"});
  zip.file("ppt/_rels/presentation.xml.rels", rels(presRels));
  zip.file("ppt/slideMasters/slideMaster1.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld><p:clrMap accent1="4472C4" accent2="ED7D31" accent3="A5A5A5" accent4="FFC000" accent5="5B9BD5" accent6="70AD47" bg1="lt1" bg2="lt2" tx1="dk1" tx2="dk2" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="1" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>`);
  zip.file("ppt/slideMasters/_rels/slideMaster1.xml.rels", rels([{id:"rId1",type:"http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout",target:"../slideLayouts/slideLayout1.xml"},{id:"rId2",type:"http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme",target:"../theme/theme1.xml"}]));
  zip.file("ppt/slideLayouts/slideLayout1.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1"><p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`);
  zip.file("ppt/slideLayouts/_rels/slideLayout1.xml.rels", rels([{id:"rId1",type:"http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster",target:"../slideMasters/slideMaster1.xml"}]));
  zip.file("ppt/theme/theme1.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Vyqil"><a:themeElements><a:clrScheme name="Vyqil"><a:dk1><a:srgbClr val="172338"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="101827"/></a:dk2><a:lt2><a:srgbClr val="F3F6FB"/></a:lt2><a:accent1><a:srgbClr val="4472C4"/></a:accent1><a:accent2><a:srgbClr val="ED7D31"/></a:accent2><a:accent3><a:srgbClr val="A5A5A5"/></a:accent3><a:accent4><a:srgbClr val="FFC000"/></a:accent4><a:accent5><a:srgbClr val="5B9BD5"/></a:accent5><a:accent6><a:srgbClr val="70AD47"/></a:accent6><a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme><a:fontScheme name="Vyqil"><a:majorFont><a:latin typeface="Aptos Display"/></a:majorFont><a:minorFont><a:latin typeface="Aptos"/></a:minorFont></a:fontScheme><a:fmtScheme name="Vyqil"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`);
  zip.file("ppt/theme/_rels/theme1.xml.rels", rels([]));

  for (let i=0;i<files.length;i++) {
    const file=files[i], n=i+1, poster=await makePoster(file);
    const mediaName=`video${n}.mp4`, posterName=`poster${n}.jpg`;
    zip.file(`ppt/media/${mediaName}`, file, {binary:true,compression:"STORE"});
    zip.file(`ppt/media/${posterName}`, poster, {binary:true,compression:"STORE"});
    zip.file(`ppt/slides/slide${n}.xml`, slideXml(titleFromName(file.name), "rId1", "rId2", "rId3"));
    zip.file(`ppt/slides/_rels/slide${n}.xml.rels`, rels([
      {id:"rId1",type:"http://schemas.openxmlformats.org/officeDocument/2006/relationships/image",target:`../media/${posterName}`},
      {id:"rId2",type:"http://schemas.openxmlformats.org/officeDocument/2006/relationships/video",target:`../media/${mediaName}`},
      {id:"rId3",type:"http://schemas.microsoft.com/office/2007/relationships/media",target:`../media/${mediaName}`}
    ]));
    setStatus(`Preparing slide ${n} of ${files.length}: ${file.name}`, Math.round((n/files.length)*70));
  }
  setStatus("Packaging PowerPoint file…", 78);
  return await zip.generateAsync({type:"blob",compression:"STORE"}, meta => {
    setStatus(`Packaging PowerPoint file… ${Math.round(meta.percent)}%`, 78 + Math.round(meta.percent*.22));
  });
}
createBtn.addEventListener("click", async () => {
  if (!selectedFiles.length) return;
  createBtn.disabled=true; videoInput.disabled=true; folderInput.disabled=true;
  try {
    const pptx=await buildPptx(selectedFiles);
    const base=(selectedFiles.length===1 ? titleFromName(selectedFiles[0].name) : "video_presentation").replace(/[^a-z0-9_-]+/gi,"_");
    const url=URL.createObjectURL(pptx);
    const a=document.createElement("a"); a.href=url; a.download=`${base}.pptx`; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
    setStatus("PowerPoint created. Check your Downloads folder.",100);
  } catch(err) {
    console.error(err);
    setStatus(`Could not create the presentation: ${err.message || err}`);
  } finally {
    createBtn.disabled=selectedFiles.length===0; videoInput.disabled=false; folderInput.disabled=false;
  }
});
