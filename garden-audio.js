(() => {
  'use strict';
  const settings = window.gzAudio = {enabled:false};
  const src = 'xr/world/assets/audio/music.mp3';
  const vr = document.currentScript.hasAttribute('data-world');
  const album = document.currentScript.hasAttribute('data-album');
  const get = k => {try{return sessionStorage.getItem(k)}catch{return null}};
  const put = (k,v) => {try{sessionStorage.setItem(k,v)}catch{}};
  // Music is opt-in: a first visit stays silent until the visitor enables it.
  settings.enabled = get('gz-muted') === '0';
  settings.offset = Number(get('gz-song-position')) || 0;
  let resume, button, song, leaving=false;
  function render(){
    if(!button)return;
    button.textContent=album?(settings.enabled?'Mute music':'Play music'):(settings.enabled?'♫  Music on':'♫  Music off');
    button.setAttribute('aria-pressed',String(settings.enabled));
    button.setAttribute('aria-label',settings.enabled?'Mute music':'Play music');
  }
  settings.set = on => {
    settings.enabled=on;put('gz-muted',on?'0':'1');
    if(song&&!on)song.pause();
    if(vr && settings.gain) settings.gain.gain.setTargetAtTime(on && settings.vrActive ? .38 : 0, settings.ctx.currentTime, .18);
    if(on)resume();
    render();
  };
  if(vr){
    const ctx=settings.ctx=new (window.AudioContext||window.webkitAudioContext)();
    const gain=settings.gain=ctx.createGain();
    gain.gain.value=0;
    gain.connect(ctx.destination);
    settings.vrActive=false;
    let musicBuffer=null;
    const startTrack=()=>{
      if(!settings.vrActive || !settings.enabled || !musicBuffer || settings.node || ctx.state==='closed')return;
      const node=settings.node=ctx.createBufferSource();
      node.loop=true;node.buffer=musicBuffer;node.connect(gain);
      settings.start=ctx.currentTime;
      node.start(0,settings.offset%musicBuffer.duration);
    };
    resume=()=>{
      if(!settings.enabled || !settings.vrActive || ctx.state==='closed')return;
      if(ctx.state!=='running')ctx.resume().then(startTrack).catch(()=>{});
      else startTrack();
    };
    // Decode early for loading performance, but never start playback until immersive VR begins.
    settings.track=fetch(src).then(r=>{if(!r.ok)throw Error('music unavailable');return r.arrayBuffer()})
      .then(bytes=>ctx.decodeAudioData(bytes)).then(buffer=>{musicBuffer=buffer;startTrack();return buffer;}).catch(()=>null);
    settings.activateWorldAudio=()=>{settings.vrActive=true;resume();};
    settings.deactivateWorldAudio=()=>{
      if(settings.node){
        try{settings.offset=(settings.offset+ctx.currentTime-(settings.start||ctx.currentTime))%settings.node.buffer.duration;settings.node.stop();}catch{}
        settings.node=null;
      }
      settings.vrActive=false;
      if(ctx.state==='running')ctx.suspend().catch(()=>{});
    };
    ctx.addEventListener('statechange',()=>{if(ctx.state==='interrupted'&&!document.hidden)resume()});
  }else{
    song=settings.song=new Audio();
    song.loop=true;song.preload='auto';song.volume=.32;
    song.addEventListener('loadedmetadata',()=>{
      if(settings.offset && isFinite(song.duration))song.currentTime=settings.offset%song.duration;
    });
    song.src=src;
    resume=()=>{
      if(!settings.enabled||document.hidden||leaving)return;
      if(song.paused)song.play().catch(()=>{});
    };
    function duck(){
      const competing=Array.from(document.querySelectorAll('audio,video')).some(m=>!m.paused&&!m.muted&&m.volume>0&&!m.ended);
      song.volume=competing ? .035 : .32;
    }
    for(const ev of ['play','pause','ended','volumechange'])document.addEventListener(ev,duck,true);
    function mount(){
      button=document.getElementById(album?'audio':'gardenMusic');
      if(!button)return;
      button.onclick=()=>settings.set(!settings.enabled);
      render();resume();
    }
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
  }
  for(const event of ['pointerdown','pointerup','touchend','keydown','click','pageshow']){
    window.addEventListener(event,e=>{
      if(event==='pageshow')leaving=false;
      if(e.target?.closest?.('#gardenMusic,#audio,#soundBtn,#sSound,#sMusic'))return;
      resume();
    },{capture:true,passive:true});
  }
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)resume()});
  window.addEventListener('pagehide',()=>{
    leaving=true;
    if(song){put('gz-song-position',String(song.currentTime));song.pause()}
    if(vr){
      if(settings.node)put('gz-song-position',String((settings.offset+settings.ctx.currentTime-settings.start)%settings.node.buffer.duration));
      settings.deactivateWorldAudio?.();
    }
  });
  resume();
})();
