'use strict';
const $ = id => document.getElementById(id);
const stage=$('stage'), frame=$('frame'), source=$('source'), output=$('decoded');
const preview=document.querySelector('.preview'), modes=[...document.querySelectorAll('[data-mode]')];
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
const icons={
  live:'M3 8V4h4m10 0h4v4m0 8v4h-4M7 20H3v-4 M2 12h20',
  switch:'M2 11a10 10 0 0 1 17-6l2 3 M21 3v5h-5 M22 13a10 10 0 0 1-17 6l-2-3 M3 21v-5h5',
  light:'M13 2 4 14h7l-1 8 10-13h-7z',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2m0 3v.1',
  camera:'M4 6h3l2-3h6l2 3h3q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V8q0-2 2-2 M16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  photo:'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2 M3 17l5-5 4 4 5-6 4 5 M10 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0',
  split:'M12 2v20 M8 5H4v14h4 M16 5h4v14h-4',turn:'M3 4v6h6 M3 10a9 9 0 1 1 2 9',
  crop:'M6 2v14a2 2 0 0 0 2 2h14 M2 6h14a2 2 0 0 1 2 2v14',
  expand:'M3 9V3h6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6',
  collapse:'M9 3v6H3 M21 9h-6V3 M15 21v-6h6 M3 15h6v6',
  drag:'M9 8l-4 4 4 4 M15 8l4 4-4 4',minus:'M5 12h14',plus:'M5 12h14 M12 5v14',
  check:'M4 12l5 5L20 6',settings:'M3 6h4m4 0h10M7 4v4h4V4z M3 17h10m4 0h4 M13 15v4h4v-4z',
  reset:'M4 4v6h6 M4 10a8.5 8.5 0 1 1 1.8 8',auto:'M3 19l13-13 3 3L6 22z M12 10l3 3 M6 2v6 M3 5h6 M19 14v6 M16 17h6 M20 2v2 M19 3h2',
  save:'M12 3v12m-5-5 5 5 5-5 M4 15v4q0 2 2 2h12q2 0 2-2v-4',
  shield:'M12 2 4 5v6q0 7 8 11 8-4 8-11V5z M8.5 12l2.5 2.5 5-5',
  sample:'m12 3 10 5-10 5L2 8z M2 12l10 5 10-5 M2 16l10 5 10-5',
  close:'M5 5l14 14 M19 5 5 19',share:'M12 15V2 M8 6l4-4 4 4 M7 10H4v11h16V10h-3',
  period:'M3 6v12M9 6v12M15 6v12M21 6v12',angle:'M20 19H3L15 4 M10 11q4 3 4 8',
  phase:'M2 12q5-16 10 0t10 0',strength:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M12 2v20M16 5v14M19 8v8'
};
function icon(key) {
  return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+icons[key]+'"/></svg>';
}
document.querySelectorAll('[data-icon]').forEach(e=>e.insertAdjacentHTML('afterbegin',icon(e.dataset.icon)));

let timer;
function notify(message) {
  clearTimeout(timer);
  $('toast').textContent=message; $('toast').hidden=false;
  timer=setTimeout(()=>$('toast').hidden=true,4000);
}

// Procedural fixture. Only the encoded pixels enter the analysis pipeline.
function example() {
  const paper=document.createElement('canvas');
  paper.width=960; paper.height=600;
  const ctx=paper.getContext('2d',{willReadFrequently:true});
  ctx.fillStyle='white'; ctx.fillRect(0,0,960,600);
  ctx.fillStyle='#000'; ctx.strokeStyle='#000'; ctx.lineWidth=13;
  ctx.lineJoin='round'; ctx.lineCap='round';
  ctx.save(); ctx.translate(335,285); ctx.rotate(-1.02);
  ctx.beginPath();
  ctx.arc(128,0,81,0,Math.PI*2);
  ctx.moveTo(173,0); ctx.arc(128,0,45,0,Math.PI*2);
  ctx.stroke();
  ctx.beginPath(); ctx.moveTo(47,-17);ctx.lineTo(-202,-17);
  ctx.lineTo(-202,58);ctx.lineTo(-165,58);ctx.lineTo(-165,17);
  ctx.lineTo(-135,17);ctx.lineTo(-135,48);ctx.lineTo(-99,48);
  ctx.lineTo(-99,17);ctx.lineTo(47,17);ctx.closePath();ctx.stroke();
  ctx.fillRect(9,-36,14,72); ctx.fillRect(-21,-36,14,72);
  ctx.restore();
  ctx.beginPath();
  for (const [x,y,r] of [[169,216,26],[417,385,18],[286,102,15]]) {
    ctx.moveTo(x-r,y);ctx.lineTo(x+r,y);ctx.moveTo(x,y-r);ctx.lineTo(x,y+r);
  }
  ctx.stroke();
  ctx.font='bold 105px "Songti SC", "SimSun", serif';
  ctx.fillText('钥匙在',504,273); ctx.fillText('书架上',504,413);
  const image=ctx.getImageData(0,0,960,600), data=image.data;
  for(let i=0;i<data.length;i+=4) {
    const x=(i/4)%960, y=Math.floor(i/3840);
    const flip=data[i]<128?-1:1;
    const m=Math.cos(2*Math.PI*((.857*x+.515*y)/8.4+.000002*(x-480)**2))*flip;
    const light=clamp(.5+1.9*m,0,1);
    data[i]=31+222*light; data[i+1]=53+198*light; data[i+2]=90+151*light;
  }
  ctx.putImageData(image,0,0);
  return paper;
}

// Classic scripts also work from a local file, where workers may be unavailable.
let worker, fallbackModel, requestID=0;
const requests=new Map();
if(window.Worker) {
  const inline=$('inline-core');
  let url;
  try {
    if(inline) {
      url=URL.createObjectURL(new Blob([inline.textContent],{type:'text/javascript'}));
      worker=new Worker(url);
    } else if(location.protocol!=='file:') worker=new Worker('decoder.js');
  } catch { worker=null; }
  finally { if(url)URL.revokeObjectURL(url); }
}
function finish({id,error,...result}) {
  const entry=requests.get(id);
  if(!entry) return;
  requests.delete(id);
  if(error) entry.reject(Error(error)); else entry.resolve(result);
}
if(worker) {
  worker.onmessage=e=>finish(e.data);
  worker.onerror=()=>{
    worker.terminate(); worker=null;
    for(const id of requests.keys()) finish({id,error:'已切换到本地兼容模式，请重新分析。'});
  };
}
function compute(action,canvas,settings) {
  const id=++requestID, w=canvas?.width, h=canvas?.height;
  let gray;
  if(canvas) {
    const rgba=canvas.getContext('2d').getImageData(0,0,w,h).data;
    gray=new Uint8Array(w*h);
    for(let i=0,j=0;i<gray.length;i++,j+=4)
      gray[i]=(77*rgba[j]+150*rgba[j+1]+29*rgba[j+2]+128)>>8;
  }
  return new Promise((resolve,reject)=>{
    requests.set(id,{resolve,reject});
    if(worker) worker.postMessage({id,action,gray,w,h,settings},gray?[gray.buffer]:[]);
    else setTimeout(()=>{
      try {
        if(action==='live') return finish({id,...Decoder.live(gray,w,h)});
        if(action==='locate') return finish({id,box:Decoder.locate(gray,w,h)});
        if(action==='analyze') fallbackModel=Decoder.analyze(gray,w,h);
        const {period,angle,fitted}=fallbackModel;
        finish({id,period,angle,fitted,pixels:Decoder.render(fallbackModel,settings)});
      } catch(err) { finish({id,error:err.message}); }
    },20);
  });
}

let full, rect, draft, demo=false, busy=false, valid=false, mode='split', split=35;
let zoom=1, panX=0, panY=0, base, settings, pending=false, rendering=false, revision=0;
const fields=[
  ['period','光栅周期','px',2.4,25.6,.001,3],
  ['angle','光栅角度','°',-90,90,.01,2],
  ['phase','相位','°',-180,180,1,0],
  ['strength','增强强度','%',0,200,1,0]
];
function lock() {
  const off=busy||!!draft||!valid;
  for(const e of document.querySelectorAll('#sliders input,#reset,#save,#modes button')) e.disabled=off;
  for(const id of ['auto','turn','crop','camera','open','demo','live']) $(id).disabled=busy||!!draft;
  for(const id of ['plus','minus','fit']) $(id).disabled=!!draft;
  $('busy').hidden=!busy;
  $('save').disabled=off||rendering;
}
for(const [key,title,unit,min,max,step] of fields) {
  const row=document.createElement('div');
  row.className='field';
  row.innerHTML='<label>'+icon(key)+title+'<span class="value"><input type="number" id="'+key+'" min="'+min+'" max="'+max+'" step="'+step+'" inputmode="decimal">'+unit+'</span></label>'+
    '<input id="'+key+'Range" type="range" aria-label="'+title+'" step="any" min="'+min+'" max="'+max+'">';
  $('sliders').appendChild(row);
  const number=$(key), range=$(key+'Range');
  range.oninput=()=>adjust(key,+range.value);
  number.onchange=()=>adjust(key,number.value===''?settings[key]:clamp(+number.value,min,max));
  number.onkeydown=e=>{if(e.key==='Enter')number.blur();};
  range.onkeydown=e=>{
    if(e.key==='ArrowLeft'||e.key==='ArrowRight') {
      e.preventDefault();
      adjust(key,clamp(settings[key]+(e.key==='ArrowRight'?step:-step),min,max));
    }
  };
}
function syncControls() {
  for(const [key,,,min,max,,digits] of fields) {
    const value=settings[key], range=$(key+'Range');
    $(key).value=value.toFixed(digits);
    // Center fine adjustment on the estimate. Number fields cover the full range.
    const span=key==='period'?base.period*.016:key==='angle'?1.2:Infinity;
    const center=Math.abs(value-base[key])<=span?base[key]:value;
    if(document.activeElement!==range || value<+range.min || value>+range.max) {
      range.min=Math.min(value,Math.max(min,center-span));
      range.max=Math.max(value,Math.min(max,center+span));
    }
    range.value=value;
    range.style.setProperty('--pct',100*(value-range.min)/(range.max-range.min)+'%');
  }
}
function adjust(key,value) {
  if(!valid||busy||draft)return;
  settings[key]=value;
  if(mode==='source') display('result');
  syncControls(); refresh();
}
async function refresh() {
  pending=true;
  if(rendering) return;
  rendering=true;lock();
  try {
    while(pending && valid && !busy && !draft) {
      pending=false;
      const version=revision;
      const result=await compute('render',null,{...settings});
      if(version===revision&&!pending) paint(result.pixels);
    }
  } catch(err) {notify(err.message);}
  finally {rendering=false;lock();}
}
function paint(pixels,target=output) {
  const ctx=target.getContext('2d'), data=ctx.createImageData(target.width,target.height);
  for(let i=0,j=0;i<pixels.length;i++,j+=4) {
    const v=pixels[i];
    data.data[j]=data.data[j+1]=data.data[j+2]=v; data.data[j+3]=255;
  }
  ctx.putImageData(data,0,0);
}
function display(next) {
  mode=next; stage.dataset.mode=mode;
  modes.forEach(e=>e.setAttribute('aria-pressed',e.dataset.mode===mode));
}
modes.forEach(e=>e.onclick=()=>display(e.dataset.mode));
$('reset').onclick=()=>{ settings={...base};syncControls();refresh();notify('已恢复自动参数'); };

// Keep the original upload in one bounded canvas, never resample a previous crop.
function total() {return {x:0,y:0,w:full.width,h:full.height};}
function drawSource(box) {
  const ratio=Math.min(1,Math.sqrt(1350000/(box.w*box.h)));
  source.width=Math.round(box.w*ratio); source.height=Math.round(box.h*ratio);
  const ctx=source.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(full,box.x,box.y,box.w,box.h,0,0,source.width,source.height);
  $('size').textContent=source.width+' × '+source.height+' px';
  frame.classList.toggle('demo',demo&&!draft);
  fit();
}
async function analyze(auto=false,view='result') {
  busy=true;valid=false;pending=false;revision++;lock();display('source');
  for (const [key] of fields) $(key).value='';
  try {
    if(auto) {
      rect=total();
      drawSource(rect);
      const {box}=await compute('locate',full);
      if(box) rect=box;
      else throw Error('暂时无法定位光栅，请在照片上框出斜线区域。');
    }
    drawSource(rect);
    output.width=source.width;output.height=source.height;
    const result=await compute('analyze',source);
    base={period:result.period,angle:result.angle,phase:0,strength:100};
    settings={...base}; syncControls();paint(result.pixels);
    valid=true;display(view);
    if(!result.fitted&&!demo) notify('已使用全局频率。若有宽条纹，请扩大选区。');
  } catch(err) {
    beginCrop();notify(err.message);
  } finally {busy=false;lock();}
}
async function load(file) {
  if(busy||draft) return;
  busy=true;lock();
  let url;
  try {
    if(!file) {
      full=example();demo=true;
    } else {
      const img=new Image();
      url=URL.createObjectURL(file);
      const readImage=src=>new Promise((ok,fail)=>{
        img.onload=ok;
        img.onerror=()=>fail(Error('浏览器无法读取此照片，请尝试 JPEG 或 PNG。'));
        img.src=src;
      });
      try {
        await readImage(url);
      } catch(error) {
        // Some WebKit builds intermittently fail to resolve a local blob URL.
        // Cap the extra memory needed for the fallback data URL.
        if(file.size>16*1024*1024 || !/^image\/(png|jpeg|webp)$/i.test(file.type)) throw error;
        const dataURL=await new Promise((ok,fail)=>{
          const reader=new FileReader();
          reader.onload=()=>ok(reader.result);
          reader.onerror=()=>fail(error);
          reader.readAsDataURL(file);
        });
        await readImage(dataURL);
      }
      const w=img.naturalWidth,h=img.naturalHeight;
      if(Math.min(w,h)<64) throw Error('图片太小，请使用清晰的原始照片。');
      const ratio=Math.min(1,3000/Math.max(w,h),Math.sqrt(5400000/(w*h)));
      if(Math.min(w,h)*ratio<64) throw Error('照片过窄，请先裁剪到光栅附近。');
      const temp=document.createElement('canvas');
      temp.width=Math.round(w*ratio);temp.height=Math.round(h*ratio);
      const ctx=temp.getContext('2d',{willReadFrequently:true});
      ctx.fillStyle='white';ctx.fillRect(0,0,temp.width,temp.height);
      ctx.drawImage(img,0,0,temp.width,temp.height);
      full=temp;demo=false;
    }
    $('name').textContent=file?file.name:'示例光栅';
    $('toast').hidden=true;
    rect=total();setSplit(24);
    await analyze(!demo,demo?'split':'result');
  } catch(err) {notify(err.message);}
  finally {if(url) URL.revokeObjectURL(url);busy=false;lock();}
}
$('auto').onclick=()=>analyze(!demo);
$('demo').onclick=()=>load();
for(const [button,input] of [['open','file'],['camera','capture']]) {
  $(button).onclick=()=>$(input).click();
  $(input).onchange=()=>{
    const file=$(input).files[0];
    $(input).value='';
    if(file)load(file);
  };
}
$('turn').onclick=()=>{
  const rotated=document.createElement('canvas');
  rotated.width=full.height; rotated.height=full.width;
  const ctx=rotated.getContext('2d',{willReadFrequently:true});
  ctx.translate(0,rotated.height);ctx.rotate(-Math.PI/2);ctx.drawImage(full,0,0);
  rect={x:rect.y,y:full.width-rect.x-rect.w,w:rect.h,h:rect.w};
  full=rotated;
  analyze(false,mode==='source'?'result':mode);
};
function layout() {
  const gap=stage.clientWidth<520?32:76;
  const scale=zoom*Math.min((stage.clientWidth-gap)/source.width,(stage.clientHeight-gap)/source.height);
  const w=source.width*scale,h=source.height*scale;
  const mx=Math.max(0,(w-stage.clientWidth)/2),my=Math.max(0,(h-stage.clientHeight)/2);
  panX=clamp(panX,-mx,mx);panY=clamp(panY,-my,my);
  Object.assign(frame.style,{width:w+'px',height:h+'px',left:'calc(50% + '+panX+'px)',top:'calc(50% + '+panY+'px)'});
  stage.classList.toggle('interactive',zoom>1);
  $('fit').textContent=Math.round(zoom*100)+'%';
}
function fit() {zoom=1;panX=panY=0;layout();}
$('fit').onclick=fit;
$('plus').onclick=()=>{zoom=Math.min(5,zoom*1.25);layout();};
$('minus').onclick=()=>{zoom=Math.max(1,zoom/1.25);layout();};
function expand() {
  const big=preview.classList.toggle('big');
  $('expand').innerHTML=icon(big?'collapse':'expand');
  const title=big?'收起预览':'放大预览';
  $('expand').title=title;$('expand').setAttribute('aria-label',title);
  layout();
}
$('expand').onclick=expand;
new ResizeObserver(layout).observe(stage);
let priorMode;
function beginCrop() {
  priorMode=mode;
  draft=valid?{...rect}:{x:Math.round(full.width*.1),y:Math.round(full.height*.1),w:Math.round(full.width*.8),h:Math.round(full.height*.8)};
  display('source');drawSource(total());
  stage.classList.add('cropping');
  $('box').hidden=$('cropTools').hidden=false;
  document.querySelector('.zoom').hidden=true;
  showBox();lock();
}
function showBox() {
  const {x,y,w,h}=draft;
  Object.assign($('box').style,{left:x/full.width*100+'%',top:y/full.height*100+'%',width:w/full.width*100+'%',height:h/full.height*100+'%'});
  $('apply').disabled=w<64||h<64;
  $('size').textContent=w+' × '+h+' px';
}
function endCrop(apply) {
  if(!draft)return;
  if(apply) rect=draft;
  draft=null;
  $('box').hidden=$('cropTools').hidden=true;
  document.querySelector('.zoom').hidden=false;
  stage.classList.remove('cropping');
  if(apply) analyze();
  else {drawSource(rect);display(valid?priorMode:'source');lock();if(valid)refresh();}
}
$('crop').onclick=beginCrop;
$('all').onclick=()=>{draft=total();showBox();};
$('apply').onclick=()=>endCrop(true);$('cancel').onclick=()=>endCrop(false);
document.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||document.querySelector('dialog[open]'))return;
  if(draft)endCrop(false);else if(preview.classList.contains('big'))expand();
});
function setSplit(v) {
  split=clamp(v,0,100);frame.style.setProperty('--split',split+'%');
  $('divider').setAttribute('aria-valuenow',Math.round(split));
}
$('divider').onkeydown=e=>{
  if(e.key==='ArrowLeft'||e.key==='ArrowRight') {
    e.preventDefault();setSplit(split+(e.key==='ArrowRight'?2:-2));
  }
};
let drag;
function point(e) {
  const r=frame.getBoundingClientRect();
  return [clamp(Math.round((e.clientX-r.left)/r.width*full.width),0,full.width),
          clamp(Math.round((e.clientY-r.top)/r.height*full.height),0,full.height)];
}
stage.onpointerdown=e=>{
  if(!e.isPrimary||busy||e.button!==0)return;
  const [x,y]=point(e);
  let type;
  if(draft) type=e.target.dataset.corner||(e.target===$('box')?'move':'new');
  else if(e.target.closest('#divider')) type='split';
  else if(zoom>1) type='pan';
  else return;
  drag={type,x,y,initial:{...draft},ox:panX-e.clientX,oy:panY-e.clientY};
  stage.setPointerCapture(e.pointerId);
};
stage.onpointermove=e=>{
  if(!drag||!stage.hasPointerCapture(e.pointerId))return;
  const {type,initial:b}=drag, [x,y]=point(e);
  if(type==='split') return setSplit(x/full.width*100);
  if(type==='pan') {panX=e.clientX+drag.ox;panY=e.clientY+drag.oy;layout();return;}
  if(!draft)return;
  if(type==='move') {
    draft.x=clamp(b.x+x-drag.x,0,full.width-b.w);
    draft.y=clamp(b.y+y-drag.y,0,full.height-b.h);
  } else {
    const ax=type==='new'?drag.x:b.x+(type.endsWith('w')?b.w:0);
    const ay=type==='new'?drag.y:b.y+(type.startsWith('n')?b.h:0);
    draft={x:Math.min(ax,x),y:Math.min(ay,y),w:Math.abs(ax-x),h:Math.abs(ay-y)};
  }
  showBox();
};
stage.onlostpointercapture=()=>{drag=null;};

$('help').onclick=()=>$('guide').showModal();
document.querySelectorAll('[data-close]').forEach(e=>e.onclick=()=>e.closest('dialog').close());
let downloadURL,exportFile;
$('save').onclick=()=>{
  output.toBlob(blob=>{
    if(!blob)return notify('生成图片失败，请缩小选区后重试。');
    if(downloadURL)URL.revokeObjectURL(downloadURL);
    downloadURL=URL.createObjectURL(blob);
    $('download').href=$('png').src=downloadURL;
    exportFile=new File([blob],'grating-decoded.png',{type:'image/png'});
    $('share').hidden=!navigator.canShare?.({files:[exportFile]});
    $('export').querySelector('p').textContent='长按图片保存，或选择下方操作。';
    $('export').showModal();
  },'image/png');
};
$('share').onclick=async()=>{
  try {await navigator.share({files:[exportFile]});}
  catch(err) {if(err.name!=='AbortError')$('export').querySelector('p').textContent='无法启动系统分享，请长按图片或下载 PNG。';}
};
load();
