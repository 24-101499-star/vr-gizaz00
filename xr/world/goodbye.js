import * as T from 'three';
import {groundAt} from './player.js';
const key='gz-legacy-1';
export function memory(){try{return JSON.parse(localStorage.getItem(key))||{}}catch{return {}}}
export function remember(fields){try{localStorage.setItem(key,JSON.stringify({...memory(),...fields}))}catch{}}
const lines=[
 ['فاكر أول مرة دخلت من البوابة دي؟','Remember the first time you came through that gate?'],
 ['كنت جاي تتفرج على الحيوانات، ودلوقتي بقيت تعرف حكايتهم.','You came to see the animals. Now you know their stories.'],
 ['أنا قضيت عمري هنا. كل شجرة في المكان ده ليّا معاها ذكرى.','I spent my life here. Every tree holds a memory for me.'],
 ['المفتاح بقى معاك. خلّي بالك منهم بعدي.','The key is yours now. Look after them for me.'],
 ['وابقى تعالى زورني تاني.','Come back and see me again.'],
 ['مع السلامة يا صاحبي.','Goodbye, my friend.']
];
function speak(G,pair,done,silent=false){
 const [ar,en]=pair, delay=Math.max(2200,ar.length*85);
 G.ui.sub(en,delay/1000+1);
 const syn=window.speechSynthesis, voices=syn?.getVoices()||[];
 const voice=voices.find(v=>/^ar[-_]EG/i.test(v.lang))||voices.find(v=>/^ar/i.test(v.lang));
 let called=false, timer;
 const end=()=>{if(called)return;called=true;clearTimeout(timer);done()};
 timer=setTimeout(end,delay);
 if(!silent&&G.sound.enabled&&G.sound.narrateOn&&voice){
   const u=new SpeechSynthesisUtterance(ar);u.voice=voice;u.lang=voice.lang;u.rate=.94;u.pitch=.88;
   u.onend=end;u.onerror=()=>{};clearTimeout(timer);timer=setTimeout(end,delay+3500);
   try{syn.speak(u)}catch{}
 }
}
export function welcome(S,next){
 if(!memory().finished){next();return}
 S.keeper.talkT=3.5;speak(S.G,['إيه ده، إنت رجعت؟ وحشتني يا صاحبي!','You came back! I missed you, my friend.'],next);
}
export function farewell(S){
 const G=S.G,K=S.keeper;
 if(G.quests.state.rec.length<10){S.step='collect';K.stay(true);G.ui.toast('The key is yours','Complete your field guide','Follow the arrow and hold Q on each species. Then return to the gate.');return}
 S.step='d-farewell';K.stay(true);
 if(!G.player.xr){G.player.setPose(K.pos.x,K.pos.z-2.9,Math.PI);K.heading=Math.PI;K.root.rotation.y=Math.PI}
 G.waypoint=null;
 const mg=G.sound.musicGain;mg.gain.setTargetAtTime(.1,G.sound.ctx.currentTime,.4);
 let i=0;
 const next=()=>{
   if(S.step!=='d-farewell')return;
   if(i===lines.length){
     K.root.visible=false;K.waving=false;K.talkT=0;
     S.step='d-end';S.flags.final=true;S.plaque.visible=true;
     S.complete('dawn',null);G.journal.give(true);G.journal.unlock(4);
     G.journal.toggle(true);G.journal.setSpread(4);
     mg.gain.setTargetAtTime(G.sound.musicOn ? .5 : 0,G.sound.ctx.currentTime,.7);
     remember({farewell:true});
     
     G.ui.sub(G.player.xr?'Leave VR to open the 1891 gate on your screen.':'Press Enter to turn the key and travel to 1891.',9);
     return
   }
   K.talkT=9;K.waving=i>=4;
   const lineIndex=i++;
   speak(G,lines[lineIndex],next,lineIndex===lines.length-1);
 };next();
}
export function flock(S,dt){
 const G=S.G,show=S.act==='dawn'&&(S.step==='d-walk'||S.step==='d-give'||S.step==='d-farewell'||(S.step==='collect'&&G.quests.state.rec.length===10));
 if(!show){if(S.flutter)S.flutter.visible=false;return}
 if(!S.flutter){
   S.flutter=new T.Group();G.scene.add(S.flutter);
   const shape=new T.Shape();shape.moveTo(0,0);shape.bezierCurveTo(.09,.17,.19,.1,.09,.01);shape.bezierCurveTo(.15,-.08,.04,-.11,0,0);
   const wing=new T.ShapeGeometry(shape),mat=new T.MeshBasicMaterial({color:0xffce64,side:T.DoubleSide,toneMapped:false});
   for(let i=0;i<9;i++){
     const b=new T.Group();for(let k of [-1,1]){const m=new T.Mesh(wing,mat);m.scale.x=k;b.add(m)}S.flutter.add(b)
   }
 }
 S.flutter.visible=true;
 const p=G.player.pos,k=S.keeper.pos,dx=k.x-p.x,dz=k.z-p.z,D=Math.max(.1,Math.hypot(dx,dz));
 S.flutter.children.forEach((b,i)=>{
   const t=S.t+i*9.71,a=(t*.23+i/9)%1,w=Math.min(13,D)*a/D;
   b.position.set(p.x+dx*w+Math.cos(t*1.7)*1.25,p.y+1.1+.45*Math.sin(t*2),p.z+dz*w+Math.sin(t)*.75);
   b.rotation.set(.4,Math.atan2(dx,dz),.24*Math.sin(t*2));
   b.children[0].rotation.y=.95*Math.sin(t*29);b.children[1].rotation.y=-b.children[0].rotation.y
 })
}
export function wave(K,dt){
 if(!K.waving)return;
 const arm=K.model.getObjectByName('Bip01_R_UpperArm'),elbow=K.model.getObjectByName('Bip01_R_Forearm'),hand=K.model.getObjectByName('Bip01_R_Hand');
 if(!arm||!elbow||!hand)return;
 K.wt=(K.wt||0)+dt;
 const w=Math.min(1,K.wt*2),v=new T.Vector3(),q=new T.Quaternion();
 function aim(a,b,x,y,z){
   const from=b.getWorldPosition(v).clone().sub(a.getWorldPosition(v)).normalize();
   const to=new T.Vector3(x,y,z).normalize().applyQuaternion(K.root.quaternion);
   const rot=q.setFromUnitVectors(from,to).multiply(a.getWorldQuaternion(new T.Quaternion()));
   a.quaternion.slerp(a.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(rot),w);
 }
 aim(arm,elbow,-.85,-.22,.45);aim(elbow,hand,.36*Math.sin(K.wt*5),1,.15);
}
export function tree(G){
 const data=memory();if(!data.name)return;
 const group=new T.Group(),x=4.7,z=49;
 group.position.set(x,groundAt(x,z),z);G.scene.add(group);
 const a=G.assets.acacia_1.clone(true),box=new T.Box3().setFromObject(a),s=5/box.getSize(new T.Vector3()).y;
 a.scale.multiplyScalar(s);a.position.y-=box.min.y*s;group.add(a);
 const c=document.createElement('canvas');c.width=768;c.height=200;
 const g=c.getContext('2d');g.fillStyle='#213d2f';g.fillRect(0,0,768,200);g.strokeStyle=g.fillStyle='#ffe5aa';g.lineWidth=4;g.strokeRect(9,9,750,182);g.textAlign='center';g.font='52px Georgia';g.fillText(data.name,384,87,690);g.font='30px Georgia';g.fillText(data.date,384,150);
 const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;const sign=new T.Sprite(new T.SpriteMaterial({map:tex}));sign.scale.set(2.1,.55,1);sign.position.set(-.75,1.45,.35);group.add(sign);
}

