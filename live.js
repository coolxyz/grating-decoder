'use strict';

// Keep the camera lifetime separate from the photo editor. Only a deliberate
// freeze replaces the editor's image. The worker processes one frame at a time.
(() => {
  const dialog=$('viewer'), video=$('video'), feed=$('feed'), region=$('region');
  const overlay=$('overlay'), signal=$('signal'), extent=$('extent');
  const small=document.createElement('canvas');
  const sample=small.getContext('2d',{willReadFrequently:true});
  let current, facing='environment', centerX=.5, centerY=.5, moving;
  let processing=false;

  function status(text) {
    if(signal.textContent!==text) signal.textContent=text;
  }
  function canvasSize(canvas,w,h) {
    if(canvas.width!==w) canvas.width=w;
    if(canvas.height!==h) canvas.height=h;
  }
  function clearResult(s) {
    s.lastTime=0;
    s.fps=0;
    overlay.hidden=true;
    region.classList.remove('good');
    $('rate').textContent='';
    s.ready=false;
  }
  function release() {
    const s=current;
    current=null;
    moving=null;
    if(s) {
      clearTimeout(s.timer);
      clearTimeout(s.startTimeout);
      clearTimeout(s.expire);
      if(s.callback!=null) video.cancelVideoFrameCallback?.(s.callback);
      s.stream?.getTracks().forEach(track=>track.stop());
      clearResult(s);
    }
    video.pause();
    video.srcObject=null;
    region.hidden=true;
    $('torch').hidden=true;
    $('torch').setAttribute('aria-pressed','false');
  }
  function leave() {
    release();
    if(dialog.open) dialog.close();
  }
  function fail(s,text) {
    if(current!==s) return;
    release();
    $('reason').textContent=text;
    $('cameraError').hidden=false;
    $('console').hidden=true;
    $('flip').disabled=true;
  }
  const messages={
    NotAllowedError:'相机访问未获允许。请在浏览器的网站设置中允许相机，再重新尝试。',
    NotFoundError:'没有找到摄像头。可先导入书页照片。',
    NotReadableError:'无法读取摄像头，请关闭可能占用相机的应用后重试。',
    OverconstrainedError:'相机不支持当前取景设置。请尝试切换设备或导入照片。'
  };
  async function start() {
    release();
    $('toast').hidden=true;
    if(!dialog.open) dialog.showModal();
    const s=current={version:0, pending:document.createElement('canvas'),
      last:document.createElement('canvas'), raw:false, fps:0, budget:210000};
    $('console').hidden=false;
    $('cameraError').hidden=true;
    $('raw').setAttribute('aria-pressed','false');
    $('raw').querySelector('span').textContent='看原图';
    $('flip').disabled=$('freeze').disabled=$('raw').disabled=extent.disabled=true;
    status('正在打开摄像头…');
    if(!window.isSecureContext || !navigator.mediaDevices?.getUserMedia)
      return fail(s,'请用 Safari 打开 HTTPS 页面并允许相机访问。本地文件预览或普通 HTTP 页面可能无法启动相机。');
    try {
      const stream=await navigator.mediaDevices.getUserMedia({
        audio:false, video:{facingMode:{ideal:facing},width:{ideal:1920},height:{ideal:1080},frameRate:{ideal:30}}
      });
      if(current!==s) {
        stream.getTracks().forEach(track=>track.stop());
        return;
      }
      s.stream=stream;
      const track=s.track=stream.getVideoTracks()[0];
      track.onended=()=>fail(s,'摄像头连接已中断，请重新打开。');
      track.onmute=()=>{
        if(current!==s) return;
        s.version++;clearResult(s);$('freeze').disabled=true;status('相机暂停，等待恢复…');
      };
      const caps=track.getCapabilities?.()||{};
      const continuous={};
      for(const key of ['focusMode','exposureMode','whiteBalanceMode'])
        if(caps[key]?.includes('continuous')) continuous[key]='continuous';
      if(Object.keys(continuous).length && track.applyConstraints)
        track.applyConstraints({advanced:[continuous]}).catch(()=>{});
      $('torch').hidden=!caps.torch;
      s.startTimeout=setTimeout(()=>fail(s,'未收到相机画面，请检查权限或重新尝试。'),9000);
      video.muted=true;video.srcObject=stream;
      await video.play();
      if(current!==s) return;
      if(track.readyState==='ended') return fail(s,'相机已断开，请重试。');
      $('flip').disabled=$('raw').disabled=extent.disabled=false;
      const actual=track.getSettings?.().facingMode;
      if(actual && actual!==facing) {
        facing=actual;
        $('flip').disabled=true;
        status('当前只有一个可用镜头');
      }
      centerX=centerY=.5;
      position();
      schedule(s);
    } catch(err) {
      fail(s,messages[err.name]||'相机无法启动，请重新尝试，或使用拍照和导入功能。');
    }
  }

  // Coordinates are in the camera's intrinsic raster, independent of CSS scaling.
  function position() {
    const s=current,w=video.videoWidth,h=video.videoHeight;
    if(!s?.stream||!w||!h)return;
    const scale=Math.min($('finder').clientWidth/w,$('finder').clientHeight/h);
    feed.style.width=w*scale+'px'; feed.style.height=h*scale+'px';
    const cw=Math.round(w*extent.value/100), ch=Math.round(h*extent.value/100);
    const x=clamp(Math.round(centerX*w-cw/2),0,w-cw);
    const y=clamp(Math.round(centerY*h-ch/2),0,h-ch);
    Object.assign(region.style,{left:100*x/w+'%',top:100*y/h+'%',width:100*cw/w+'%',height:100*ch/h+'%'});
    region.hidden=false;
    if(s.box && s.box.x===x && s.box.y===y && s.box.w===cw && s.box.h===ch && s.videoWidth===w && s.videoHeight===h) return;
    s.budget=210000;s.misses=0;
    s.videoWidth=w;s.videoHeight=h;s.box={x,y,w:cw,h:ch};
    s.version++;
    clearResult(s);
    $('freeze').disabled=true;
    status('请将斜线区域对准取景框');
  }

  function schedule(s,delay=0) {
    if(current!==s)return;
    s.timer=setTimeout(()=>{
      if(current!==s)return;
      if(video.requestVideoFrameCallback) {
        s.callback=video.requestVideoFrameCallback(()=>{s.callback=null;processFrame(s);});
      } else processFrame(s);
    },delay);
  }

  function capture(canvas,box) {
    canvasSize(canvas,box.w,box.h);
    canvas.getContext('2d').drawImage(video,box.x,box.y,box.w,box.h,0,0,box.w,box.h);
  }

  async function processFrame(s) {
    if(current!==s)return;
    if(processing || video.readyState<2 || s.track.muted) return schedule(s,60);
    if(!s.box||video.videoWidth!==s.videoWidth||video.videoHeight!==s.videoHeight)position();
    if(!s.box)return schedule(s,60);
    clearTimeout(s.startTimeout);
    processing=true;
    const startTime=performance.now(), version=s.version, box=s.box;
    const ratio=Math.min(1,Math.sqrt(s.budget/(box.w*box.h)));
    try {
      capture(s.pending,box);
      canvasSize(small,Math.round(box.w*ratio),Math.round(box.h*ratio));
      sample.drawImage(s.pending,0,0,small.width,small.height);
      const result=await compute('live',small);
      if(current!==s||version!==s.version)return;
      const now=performance.now(), cost=now-startTime;
      $('freeze').disabled=false;
      clearTimeout(s.expire);
      s.expire=setTimeout(()=>{
        if(current!==s || version!==s.version)return;
        s.version++;
        clearResult(s);$('freeze').disabled=true;status('等待新画面…');
      },Math.max(1300,cost*4));
      if(!result.pixels) {
        // A downsampled frame can alias fine lines. Temporarily inspect a denser
        // raster before concluding the sensor itself cannot resolve the pattern.
        if(result.retry && ratio<.94 && s.budget<350000) s.budget=390000;
        else if(++s.misses>=4) {s.budget=210000;s.misses=0;}
        clearResult(s);status(result.hint);
        return;
      }
      s.misses=0;
      // Keep exactly the sensor crop behind the displayed result for freezing.
      [s.last,s.pending]=[s.pending,s.last];
      s.ready=true;
      canvasSize(overlay,small.width,small.height);
      paint(result.pixels,overlay);
      overlay.hidden=s.raw;
      region.classList.add('good');
      const instant=1000/(now-s.lastTime);
      s.fps=s.lastTime?(s.fps ? .7*s.fps+.3*instant:instant):0;
      s.lastTime=now;
      const fps=s.fps>0?' · '+Math.round(s.fps)+' 帧/秒':'';
      $('rate').textContent=(result.period/ratio).toFixed(2)+' px · '+result.angle.toFixed(1)+'°'+fps;
      status(s.raw?'原图预览':'已检测到光栅');
      // Reduce work only when the observed stripe pitch can afford downsampling.
      if(cost>155 && result.period>4.6 && s.budget>125000) s.budget=Math.round(s.budget*.85);
      else if(result.period<3.4 && s.budget<320000 && ratio<1) s.budget=Math.round(s.budget*1.18);
    } catch(err) {
      if(current===s && version===s.version) {
        clearResult(s);$('freeze').disabled=true;status('画面不清晰，请调整取景框或拍照');
      }
    } finally {
      processing=false;
      const target=s.ready?72:150;
      schedule(s,Math.max(0,target-(performance.now()-startTime)));
    }
  }

  function freeze() {
    const s=current;
    if(!s?.box || $('freeze').disabled)return;
    if(!s.ready||s.raw) {
      try { capture(s.last,s.box); }
      catch { status('请稍候，等待相机恢复');return; }
    }
    const still=s.last;
    leave();
    full=still;rect=total();demo=false;
    $('name').textContent='相机定格';
    setSplit(50);analyze();
  }
  function updateExtent() {
    $('extentValue').value=extent.value+'%';
    extent.style.setProperty('--pct',(extent.value-30)/.7+'%');
    position();
  }
  extent.oninput=updateExtent;updateExtent();
  new ResizeObserver(position).observe($('finder'));
  video.onresize=position;
  feed.onpointerdown=e=>{
    if(!e.isPrimary||!current?.box)return;
    const r=feed.getBoundingClientRect();
    const inside=region.contains(e.target);
    const box=current.box;
    const x=inside?(box.x+box.w/2)/video.videoWidth:(e.clientX-r.left)/r.width;
    const y=inside?(box.y+box.h/2)/video.videoHeight:(e.clientY-r.top)/r.height;
    moving={x,y,r,startX:e.clientX,startY:e.clientY};
    feed.setPointerCapture(e.pointerId);
    if(!inside){centerX=x;centerY=y;position();}
  };
  feed.onpointermove=e=>{
    if(!moving||!feed.hasPointerCapture(e.pointerId))return;
    centerX=clamp(moving.x+(e.clientX-moving.startX)/moving.r.width,0,1);
    centerY=clamp(moving.y+(e.clientY-moving.startY)/moving.r.height,0,1);
    position();
  };
  feed.onlostpointercapture=()=>{moving=null;};
  $('live').onclick=$('retry').onclick=start;
  $('leave').onclick=leave;
  $('flip').onclick=()=>{facing=facing==='environment'?'user':'environment';start();};
  $('freeze').onclick=freeze;
  $('raw').onclick=()=>{
    const s=current;
    if(!s)return;
    s.raw=!s.raw;
    $('raw').setAttribute('aria-pressed',s.raw);
    $('raw').querySelector('span').textContent=s.raw?'看解密':'看原图';
    overlay.hidden=s.raw||!s.ready;
    if(s.ready)status(s.raw?'原图预览':'已检测到光栅');
  };
  $('torch').onclick=async()=>{
    const s=current, torch=$('torch').getAttribute('aria-pressed')!=='true';
    try {
      await s.track.applyConstraints({advanced:[{torch}]});
      if(current===s)$('torch').setAttribute('aria-pressed',torch);
    } catch { if(current===s)$('torch').hidden=true; }
  };
  $('pickInstead').onclick=()=>{leave();$('open').click();};
  dialog.oncancel=e=>{e.preventDefault();leave();};
  dialog.onclose=()=>{if(!dialog.open)release();};
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&dialog.open)leave();});
  window.addEventListener('pagehide',leave);
})();
