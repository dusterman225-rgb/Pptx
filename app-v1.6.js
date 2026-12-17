import { ZipWriter, BlobReader } from "https://cdn.jsdelivr.net/npm/@zip.js/zip.js@2.7.57/+esm";

// Folder-to-PPTX 1.6: normalize browser save destinations into a real Web WritableStream.

const videoInput=document.getElementById("videoFiles"), folderInput=document.getElementById("folderFiles"), titleInput=document.getElementById("deckTitle"), createBtn=document.getElementById("createBtn"), fileSummary=document.getElementById("fileSummary"), fileList=document.getElementById("fileList"), statusEl=document.getElementById("status"), progressBar=document.getElementById("progressBar");
let selectedFiles=[];
function status(message,p){statusEl.textContent=message;if(typeof p==="number")progressBar.style.width=`${Math.max(0,Math.min(100,p))}%`;}
function selectFiles(list){selectedFiles=Array.from(list||[]).filter(f=>f.name.toLowerCase().endsWith(".mp4")||f.type==="video/mp4").sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true,sensitivity:"base"}));fileList.replaceChildren();let total=0;for(const f of selectedFiles){total+=f.size;const li=document.createElement("li");li.textContent=`${f.name} (${(f.size/1048576).toFixed(1)} MB)`;fileList.append(li);}fileSummary.textContent=selectedFiles.length?`${selectedFiles.length} MP4 video(s) · ${(total/1073741824).toFixed(2)} GB total`:"No MP4 videos found.";createBtn.disabled=!selectedFiles.length;status("Ready when you are.",0);}
videoInput.addEventListener("change",e=>selectFiles(e.target.files));folderInput.addEventListener("change",e=>selectFiles(e.target.files));
const esc=s=>String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;");
const videoTitle=n=>n.replace(/\.mp4$/i,"").replace(/[_-]+/g," ").replace(/\s+/g," ").trim()||"Untitled video";
const safeName=n=>(n||"Video presentation").replace(/[<>:"/\\|?*\x00-\x1F]+/g,"_").trim().slice(0,100)||"Video presentation";
const rels=items=>`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.map(x=>`<Relationship Id="${x.id}" Type="${x.type}" Target="${x.target}"/>`).join("")}</Relationships>`;
async function addText(zip,path,text){await zip.add(path,new Blob([text],{type:"application/xml"}));}
const slideXml=(name,deck)=>`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
<p:sp><p:nvSpPr><p:cNvPr id="2" name="Presentation title"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="457200" y="80000"/><a:ext cx="11277600" cy="350000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="1100"><a:solidFill><a:srgbClr val="687A96"/></a:solidFill></a:rPr><a:t>${esc(deck)}</a:t></a:r></a:p></p:txBody></p:sp>
<p:sp><p:nvSpPr><p:cNvPr id="3" name="Video title"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="457200" y="390000"/><a:ext cx="11277600" cy="700000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="2600" b="1"><a:solidFill><a:srgbClr val="172338"/></a:solidFill></a:rPr><a:t>${esc(name)}</a:t></a:r></a:p></p:txBody></p:sp>
<p:pic><p:nvPicPr><p:cNvPr id="4" name="Embedded video: ${esc(name)}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr><a:videoFile r:link="rId2"/><p14:media r:embed="rId3"/></p:nvPr></p:nvPicPr><p:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="900000" y="1350000"/><a:ext cx="10300000" cy="5700000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="101827"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr></p:pic></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
// Minimal shared 1x1 JPEG poster. Avoids decoding or rasterizing each source video.
const poster=Uint8Array.from(atob("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCdAB//2Q=="),c=>c.charCodeAt(0));
function normalizeOutputStream(destination){
 if(!destination) throw new Error("The browser did not provide a save destination.");
 let sink;
 if(typeof destination.getWriter==="function"){
  sink=destination.getWriter();
 }else if(typeof destination.write==="function"){
  // FileSystemWritableFileStream exposes write/close/abort directly,
  // unlike a standard WritableStream which exposes getWriter().
  sink=destination;
 }else{
  throw new Error("The selected download destination is not writable in this browser.");
 }
 const output=new WritableStream({
  write(chunk){return sink.write(chunk);},
  close(){return typeof sink.close==="function"?sink.close():Promise.resolve();},
  abort(reason){return typeof sink.abort==="function"?sink.abort(reason):Promise.resolve();}
 });
 return {writable:output,size:0};
}
async function build(files,deck,destination){
 const zipOutput=normalizeOutputStream(destination);
 const zip=new ZipWriter(zipOutput,{bufferedWrite:false,useWebWorkers:false});
 await addText(zip,"[Content_Types].xml",`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="mp4" ContentType="video/mp4"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>${files.map((_,i)=>`<Override PartName="/ppt/slides/slide${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join("")}</Types>`);
 await addText(zip,"_rels/.rels",rels([{id:"rId1",type:"http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument",target:"ppt/presentation.xml"},{id:"rId2",type:"http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties",target:"docProps/core.xml"}]));
 await addText(zip,"docProps/core.xml",`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${esc(deck)}</dc:title><dc:creator>Folder to PPTX</dc:creator></cp:coreProperties>`);
 await addText(zip,"ppt/presentation.xml",`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${files.map((_,i)=>`<p:sldId id="${256+i}" r:id="rId${i+2}"/>`).join("")}</p:sldIdLst><p:sldSz cx="12192000" cy="6858000" type="screen16x9"/><p:notesSz cx="6858000" cy="9144000"/><p:defaultTextStyle/></p:presentation>`);
 await addText(zip,"ppt/_rels/presentation.xml.rels",rels([{id:"rId1",type:"http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster",target:"slideMasters/slideMaster1.xml"},...files.map((_,i)=>({id:`rId${i+2}`,type:"http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide",target:`slides/slide${i+1}.xml`}))]));
 await addText(zip,"ppt/slideMasters/slideMaster1.xml",`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld><p:clrMap accent1="4472C4" accent2="ED7D31" accent3="A5A5A5" accent4="FFC000" accent5="5B9BD5" accent6="70AD47" bg1="lt1" bg2="lt2" tx1="dk1" tx2="dk2" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="1" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>`);
 await addText(zip,"ppt/slideMasters/_rels/slideMaster1.xml.rels",rels([{id:"rId1",type:"http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout",target:"../slideLayouts/slideLayout1.xml"},{id:"rId2",type:"http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme",target:"../theme/theme1.xml"}]));
 await addText(zip,"ppt/slideLayouts/slideLayout1.xml",`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1"><p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`);
 await addText(zip,"ppt/slideLayouts/_rels/slideLayout1.xml.rels",rels([{id:"rId1",type:"http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster",target:"../slideMasters/slideMaster1.xml"}]));
 await addText(zip,"ppt/theme/theme1.xml",`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Vyqil"><a:themeElements><a:clrScheme name="Vyqil"><a:dk1><a:srgbClr val="172338"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="101827"/></a:dk2><a:lt2><a:srgbClr val="F3F6FB"/></a:lt2><a:accent1><a:srgbClr val="4472C4"/></a:accent1><a:accent2><a:srgbClr val="ED7D31"/></a:accent2><a:accent3><a:srgbClr val="A5A5A5"/></a:accent3><a:accent4><a:srgbClr val="FFC000"/></a:accent4><a:accent5><a:srgbClr val="5B9BD5"/></a:accent5><a:accent6><a:srgbClr val="70AD47"/></a:accent6><a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme><a:fontScheme name="Vyqil"><a:majorFont><a:latin typeface="Arial"/></a:majorFont><a:minorFont><a:latin typeface="Arial"/></a:minorFont></a:fontScheme><a:fmtScheme name="Vyqil"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`);
 await addText(zip,"ppt/theme/_rels/theme1.xml.rels",rels([]));
 await zip.add("ppt/media/poster.jpg",new Blob([poster],{type:"image/jpeg"}));
 for(let i=0;i<files.length;i++){
  const n=i+1,f=files[i];
  await addText(zip,`ppt/slides/slide${n}.xml`,slideXml(videoTitle(f.name),deck));
  await addText(zip,`ppt/slides/_rels/slide${n}.xml.rels`,rels([{id:"rId1",type:"http://schemas.openxmlformats.org/officeDocument/2006/relationships/image",target:"../media/poster.jpg"},{id:"rId2",type:"http://schemas.openxmlformats.org/officeDocument/2006/relationships/video",target:`../media/video${n}.mp4`},{id:"rId3",type:"http://schemas.microsoft.com/office/2007/relationships/media",target:`../media/video${n}.mp4`}]));
  status(`Streaming video ${n} of ${files.length}: ${f.name}`,Math.round(n/files.length*98));
  await zip.add(`ppt/media/video${n}.mp4`,new BlobReader(f),{level:0});
 }
 await zip.close();
}
async function createStreamingWritable(filename){
 const saver=window.streamSaver;
 if(!saver || typeof saver.createWriteStream!=="function"){
  throw new Error("The streaming download library did not load. Check your internet connection, then reload the page.");
 }
 if(!("serviceWorker" in navigator) || !window.isSecureContext){
  throw new Error("This browser does not support secure service-worker downloads, which are required for low-memory saving.");
 }
 if(typeof WritableStream==="undefined" || typeof ReadableStream==="undefined"){
  throw new Error("This browser is missing the web-stream features required for low-memory saving.");
 }
 saver.mitm="https://jimmywarting.github.io/StreamSaver.js/mitm.html";
 return saver.createWriteStream(filename);
}

createBtn.addEventListener("click",async()=>{
 if(!selectedFiles.length)return;
 const deck=titleInput.value.trim()||"Video presentation";
 const filename=`${safeName(deck)}.pptx`;
 const isAndroid=/Android/i.test(navigator.userAgent);

 createBtn.disabled=true;
 videoInput.disabled=true;
 folderInput.disabled=true;
 titleInput.disabled=true;

 let writable=null;
 try{
  if(isAndroid){
   // Avoid Android browser implementations that expose showSaveFilePicker
   // but reject the request with AbortError.
   status("Preparing phone download…",0);
   writable=await createStreamingWritable(filename);
   status("Creating presentation and streaming it to Downloads…",0);
  }else if(typeof window.showSaveFilePicker==="function"){
   status("Choose where to save your presentation…",0);
   const handle=await window.showSaveFilePicker({
    suggestedName:filename,
    types:[{description:"PowerPoint presentation",accept:{"application/vnd.openxmlformats-officedocument.presentationml.presentation":[".pptx"]}}]
   });
   writable=await handle.createWritable();
   status("Creating presentation…",0);
  }else{
   writable=await createStreamingWritable(filename);
   status("Creating presentation and streaming download…",0);
  }

  await build(selectedFiles,deck,writable);
  status("PowerPoint created. Check your browser's Downloads or selected save location.",100);
 }catch(e){
  console.error(e);
  try{await writable?.abort?.(e);}catch{}
  const message=e?.message||String(e);
  if(e?.name==="AbortError"){
   status("The browser stopped the save operation before the file was created. Try again and allow downloads if prompted.",0);
  }else{
   status(`Could not create the presentation: ${message}`,0);
  }
 }finally{
  createBtn.disabled=!selectedFiles.length;
  videoInput.disabled=false;
  folderInput.disabled=false;
  titleInput.disabled=false;
 }
});
