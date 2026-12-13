'use strict';

(() => {
  const info=$('installInfo'), dialog=$('installDialog');
  const standalone=()=>navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  let registration, promptEvent, activeReady=false, reloading=false;
  const supported=window.isSecureContext && 'serviceWorker' in navigator && location.protocol!=='file:';
  info.hidden=false;
  info.onclick=()=>{
    dialog.showModal();
    if(registration?.active)verify();
  };

  function show(state,message) {
    const update=registration?.waiting && registration.active;
    info.dataset.state=update?'update':state;
    $('cacheStatus').textContent=message;
    $('installLabel').textContent=update?'更新':standalone()?
      (state==='ready'?'可离线':'离线设置'):(navigator.onLine?'安装':'离线状态');
    info.title=message;
    $('steps').hidden=standalone()||!supported;
    $('applyRelease').hidden=$('newRelease').hidden=!update;
    $('offlineRetry').hidden=!supported||state!=='failed'||!!update;
    $('installApp').hidden=!promptEvent||standalone()||!activeReady;
  }
  function readyStatus(){
    show('ready',navigator.onLine?'可离线使用':'可离线使用 · 当前无网络');
  }
  function failed(){
    activeReady=false;
    show('failed','离线文件未就绪，请联网后重试');
  }
  async function verify(repair=false){
    const active=registration?.active;
    if(!active)return;
    const response=await new Promise(resolve=>{
      const channel=new MessageChannel();
      const timeout=setTimeout(()=>{channel.port1.close();resolve(null);},repair?30000:5000);
      channel.port1.onmessage=e=>{
        clearTimeout(timeout);
        channel.port1.close();resolve(e.data);
      };
      try { active.postMessage(repair?'repair':'verify',[channel.port2]); }
      catch {clearTimeout(timeout);channel.port1.close();resolve(null);}
    });
    if(active!==registration.active)return;
    activeReady=!!response?.ready;
    if(activeReady) readyStatus();
    else failed();
  }
  function track(worker){
    if(!worker)return;
    worker.addEventListener('statechange',()=>{
      if(worker.state==='activated') verify();
      if(worker.state==='installed'||worker.state==='redundant'){
        // The browser updates registration.waiting after the state transition.
        setTimeout(()=>{
          if(registration.active)verify();
          else if(worker.state==='redundant')failed();
        },0);
      }
    });
  }
  async function register(){
    show('loading','正在准备离线文件…');
    try {
      registration=await navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'});
      registration.onupdatefound=()=>track(registration.installing);
      track(registration.installing);
      if(registration.active) await verify();
      else navigator.serviceWorker.ready.then(()=>verify());
    } catch { failed(); }
  }

  if(!supported){
    show('failed','请在支持离线功能的浏览器中打开 HTTPS 站点');
    return;
  }
  window.addEventListener('beforeinstallprompt',event=>{
    event.preventDefault();promptEvent=event;
    if(activeReady)readyStatus();
  });
  window.addEventListener('appinstalled',()=>{
    promptEvent=null;$('installApp').hidden=true;
  });
  $('installApp').onclick=async()=>{
    if(!promptEvent)return;
    const prompt=promptEvent; promptEvent=null;
    $('installApp').hidden=true;
    await prompt.prompt();
  };
  $('offlineRetry').onclick=async()=>{
    if(!registration?.active)return register();
    show('loading','正在重新准备离线文件…');
    await verify(true);
  };
  $('applyRelease').onclick=()=>{
    if(!registration?.waiting){location.reload();return;}
    reloading=true;
    $('applyRelease').disabled=true;
    registration.waiting.postMessage('activate');
  };
  navigator.serviceWorker.addEventListener('controllerchange',()=>{
    if(reloading)location.reload();
    else verify();
  });
  window.addEventListener('offline',()=>{if(activeReady)readyStatus();});
  window.addEventListener('online',()=>{
    if(activeReady)readyStatus();
    if(registration)registration.update().catch(()=>{});
    else register();
  });
  window.addEventListener('pageshow',event=>{if(event.persisted)verify();});
  register();
})();
