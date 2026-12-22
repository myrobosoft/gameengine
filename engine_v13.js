/* =====================================================================
   PXE 1.3 — a small 2.5D platformer engine (one file, no dependencies)

   Loop      Engine.Loop({update(frame,dt),render(alpha),hz})   fixed timestep + interpolation, hitstop, fps
   Input     Engine.Input({KeyCode:'action'})                   .down/.pressed/.released/.set(action,src,bool)
   Camera    Engine.Camera()                                    .follow(x,y,{forward}) .snap .shake .view(alpha)
   Physics   Engine.Physics                                     .step(body,near,onBump,dt) .gravity .overlap .mark
   Scene     Engine.Scene([groups])                             named arrays, in-place .cull/.clear
   Entities  Engine.Entities()                                  .define .behavior .spawn .update(group,{halt,reverse}) .sweep
   Events    Engine.Events()                                    .on/.once/.off/.emit
   Timers    Engine.Timers() + Engine.ease                      .after .every .tween .cancel .update
   RNG       Engine.RNG(seed)                                   deterministic; .range .int .reseed
   Particles Engine.Particles(rng)                              .emit .add .update
   Audio     Engine.Audio()                                     .tone .seq .music .toggleMute
   FSM       Engine.FSM(states,onChange)                        .go .is .update  (enter/exit/update hooks, .t = frames in state)
   Save      Engine.Save(namespace)                             .get/.set/.remove (JSON, never throws)
   Registry  Engine.Registry()                                  named assets: .set .get .has
   Level     Engine.Level                                       .ascii(rows,cell) .toJSON .fromJSON
   Debug     Engine.Debug()                                     overlay with text lines and hitboxes
   R3        Engine.R3({W,H,LW,LH,F3})                          PS1-style software 3D renderer (.proj/.unproj for picking)
   ===================================================================== */
const Engine=(()=>{
const clamp=(v,a,b)=>v<a?a:v>b?b:v,lerp=(a,b,t)=>a+(b-a)*t;

/* ---------- RNG: seeded, deterministic (mulberry32) ---------- */
function RNG(seed){let s=seed|0;
 const f=()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
 f.range=(a,b)=>a+f()*(b-a);f.int=(a,b)=>Math.floor(a+f()*(b-a+1));f.reseed=n=>{s=n|0};return f}

/* ---------- Loop: fixed timestep + render interpolation ---------- */
function Loop(o){const hz=o.hz||60,step=1000/hz,maxSteps=o.maxSteps||5,maxDelta=o.maxDelta||100;
 let acc=0,last=null,raf=0,on=false;
 const L={frame:0,alpha:0,hitstop:0,paused:false,hz,step,dt:step/(1000/60),fps:60};
 L.tick=t=>{if(last===null)last=t;const dt=clamp(t-last,0,maxDelta);last=t;let n=0;if(dt>0)L.fps+=(1000/dt-L.fps)*.1;
  if(!L.paused){acc+=dt;
   while(acc>=step-1e-6&&n<maxSteps){acc-=step;n++;if(L.hitstop>0){L.hitstop--;continue}L.frame++;o.update(L.frame,L.dt)}
   if(n>=maxSteps)acc=0}
  L.alpha=L.paused?1:clamp(acc/step,0,1);o.render(L.alpha,L.frame)};
 L.start=()=>{if(on)return;on=true;const f=t=>{if(!on)return;raf=requestAnimationFrame(f);L.tick(t)};raf=requestAnimationFrame(f)};
 L.stop=()=>{on=false;if(typeof cancelAnimationFrame==='function')cancelAnimationFrame(raf)};
 L.reset=()=>{acc=0;last=null};
 return L}

/* ---------- Input: actions mapped from many sources ---------- */
function Input(map){const src={},prev={},I={};
 const has=a=>{const s=src[a];if(!s)return false;for(const k in s)if(s[k])return true;return false};
 I.set=(a,from,v)=>{(src[a]||(src[a]={}))[from]=!!v};
 I.keyDown=c=>{const a=map[c];if(a)I.set(a,c,true);return !!a};
 I.keyUp=c=>{const a=map[c];if(a)I.set(a,c,false)};
 I.down=has;I.pressed=a=>has(a)&&!prev[a];I.released=a=>!has(a)&&!!prev[a];
 I.endFrame=()=>{for(const a in src)prev[a]=has(a)};
 I.clear=()=>{for(const a in src)for(const k in src[a])src[a][k]=false};
 return I}

/* ---------- Camera: follow, bounds, smoothing, shake, interpolation ---------- */
function Camera(){const C={x:0,y:0,px:0,py:0,sh:0,minX:-1e9,maxX:1e9,minY:-1e9,maxY:1e9,anchorX:0,vLerp:.08};
 C.snap=(x,y)=>{C.x=C.px=x;C.y=C.py=y||0};
 C.follow=(tx,ty,m)=>{C.px=C.x;C.py=C.y;
  if(m&&m.forward){if(tx-C.x>C.anchorX)C.x=tx-C.anchorX}else C.x=tx-C.anchorX;
  C.x=clamp(C.x,C.minX,C.maxX);C.y+=(clamp(ty,C.minY,C.maxY)-C.y)*C.vLerp};
 C.shake=a=>{if(a>C.sh)C.sh=a};C.decay=()=>{if(C.sh>0)C.sh--};
 C.view=a=>({x:lerp(C.px,C.x,a),y:lerp(C.py,C.y,a)});
 C.jitter=()=>C.sh>0?[(Math.random()*2-1)*C.sh,(Math.random()*2-1)*C.sh]:[0,0];
 return C}

/* ---------- Physics: AABB bodies vs solid tiles (axis-separated) ---------- */
const Physics=(()=>{const cfg={gravity:.75,maxFall:16,stepUp:17};
 const overlap=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
 const gravity=(b,k,dt)=>{b.dy=Math.min(cfg.maxFall,b.dy+cfg.gravity*(k||1)*(dt||1))};
 const mark=b=>{b.ox=b.x;b.oy=b.y};
 /* moves b by (dx,dy); `near(b)` returns candidate solids; returns true if blocked horizontally */
 function step(b,near,onBump,dt){dt=dt||1;let wall=false;const S=near(b);b.x+=b.dx*dt;
  for(const s of S){if(s.t==='brick'||!overlap(b,s))continue;
   if(s.t==='ground'&&b.dx!==0&&b.y+b.h-s.y>0&&b.y+b.h-s.y<=cfg.stepUp){b.y=s.y-b.h;continue}
   if(b.dx>0)b.x=s.x-b.w;else if(b.dx<0)b.x=s.x+s.w;wall=true}
  const pb=b.y+b.h;b.y+=b.dy*dt;b.ground=false;
  for(const s of S){if(!overlap(b,s))continue;
   if(s.t==='brick'){if(b.dy>=0&&pb<=s.y+1){b.y=s.y-b.h;b.dy=0;b.ground=true}continue}
   if(b.dy>0){b.y=s.y-b.h;b.dy=0;b.ground=true}else if(b.dy<0){b.y=s.y+s.h;b.dy=0;if(onBump)onBump(s)}}
  return wall}
 return{cfg,overlap,gravity,mark,step}})();

/* ---------- Scene: named entity groups (arrays kept in place) ---------- */
function Scene(names){const S={g:{}};for(const n of names)S.g[n]=[];
 S.clear=()=>{for(const n in S.g)S.g[n].length=0};
 S.cull=(arr,keep)=>{let j=0;for(let i=0;i<arr.length;i++)if(keep(arr[i]))arr[j++]=arr[i];arr.length=j};
 return S}

/* ---------- Particles ---------- */
function Particles(rng){const P={list:[]};
 P.emit=(x,y,n,c,sp)=>{sp=sp||3;for(let i=0;i<n;i++)P.list.push({x,y,vx:rng.range(-sp,sp),vy:rng.range(-sp*1.5,-.5),l:rng.int(20,40),c})};
 P.add=p=>P.list.push(p);
 P.update=()=>{const a=P.list;for(let i=a.length-1;i>=0;i--){const p=a[i];p.x+=p.vx;p.y+=p.vy;p.vy+=.25;if(--p.l<=0)a.splice(i,1)}};
 P.clear=()=>{P.list.length=0};return P}

/* ---------- Audio: synth tones + simple sequencer ---------- */
function Audio(){const A={ctx:null,muted:false,timer:0,idx:0};
 A.unlock=()=>{try{if(!A.ctx)A.ctx=new (window.AudioContext||window.webkitAudioContext)();if(A.ctx.state==='suspended')A.ctx.resume();return true}catch(e){return false}};
 A.tone=(f,d,ty,v,to)=>{const c=A.ctx;if(!c||A.muted)return;ty=ty||'square';v=v===undefined?.12:v;const t=c.currentTime,o=c.createOscillator(),g=c.createGain();o.type=ty;o.frequency.setValueAtTime(f,t);if(to)o.frequency.exponentialRampToValueAtTime(to,t+d);g.gain.setValueAtTime(v,t);g.gain.exponentialRampToValueAtTime(.0001,t+d);o.connect(g);g.connect(c.destination);o.start(t);o.stop(t+d)};
 A.seq=(a,ty,v,gap)=>a.forEach((f,i)=>setTimeout(()=>A.tone(f,.1,ty,v),i*gap));
 A.music=(score,o)=>{if(A.timer)return;(function l(){const n=score[A.idx];if(n[0]&&o.playing())A.tone(n[0],n[1]*.9,'triangle',.04);A.idx=(A.idx+1)%score.length;A.timer=setTimeout(l,n[1]*1000/o.tempo())})()};
 A.toggleMute=()=>{A.muted=!A.muted;return A.muted};
 return A}

/* ---------- FSM: finite state machine with enter/exit hooks ---------- */
function FSM(def,onChange){const F={name:null,t:0};
 F.go=n=>{const old=F.name;if(old&&def[old]&&def[old].exit)def[old].exit(n);F.name=n;F.t=0;if(onChange)onChange(n,old);if(def[n]&&def[n].enter)def[n].enter(old)};
 /* advances time-in-state, then runs the current state's update(fsm,...args) */
 F.update=(...a)=>{F.t++;const d=def[F.name];if(d&&d.update)d.update(F,...a)};
 F.is=n=>F.name===n;return F}

/* ---------- R3: PS1-style software 3D renderer (flat shading, painter sort,
   vertex snapping to a low-res grid, distance fog, ordered dithering) ---------- */
function R3(o){const W=o.W,H=o.H,LW=o.LW,LH=o.LH,F3=o.F3,LQ=LW/W,TAU=Math.PI*2;
 let ctx=null,CX=0,CY=0,ZF=1,DK=1,FOGC=[150,180,220],FOGS=.88;
 const c3c={},C3=c=>{if(typeof c!=='string')return c;let h=c3c[c];if(!h){let x=c;if(x.length===4)x='#'+x[1]+x[1]+x[2]+x[2]+x[3]+x[3];h=c3c[c]=[parseInt(x.slice(1,3),16),parseInt(x.slice(3,5),16),parseInt(x.slice(5,7),16)]}return h};
 const mixc=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
 const hsl2=h=>{const f=n=>{const k=(n+h/30)%12;return 255*(.5-.4*Math.max(-1,Math.min(k-3,9-k,1)))};return[f(0),f(8),f(4)]};
 const LD=(()=>{const l=Math.hypot(-.45,-.75,-.5);return[-.45/l,-.75/l,-.5/l]})();
 function poly(L,pts,col,cen,emi,al){
  const a=pts[0],b=pts[1],c=pts[2];
  let nx=(b[1]-a[1])*(c[2]-a[2])-(b[2]-a[2])*(c[1]-a[1]),ny=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]),nz=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  const nl=Math.hypot(nx,ny,nz)||1;nx/=nl;ny/=nl;nz/=nl;
  let mx=0,my=0,mz=0;for(const p of pts){mx+=p[0];my+=p[1];mz+=p[2]}const n=pts.length;mx/=n;my/=n;mz/=n;
  if(cen&&nx*(mx-cen[0])+ny*(my-cen[1])+nz*(mz-cen[2])<0){nx=-nx;ny=-ny;nz=-nz}
  const fc=nx*(CX-mx)+ny*(CY-my)+nz*(-F3-mz);
  if(cen){if(fc<=0)return}else if(fc<0){nx=-nx;ny=-ny;nz=-nz}
  if(mz+F3<40)return;
  const cc=C3(col);let r,g,bb;
  if(emi){r=cc[0];g=cc[1];bb=cc[2]}else{const lt=Math.min(1.1,.5+.58*Math.max(0,nx*LD[0]+ny*LD[1]+nz*LD[2]))*DK;r=cc[0]*lt;g=cc[1]*lt;bb=cc[2]*lt}
  const fg=emi?0:Math.min(FOGS,Math.max(0,(mz-30)/760));
  if(fg>0){r+=(FOGC[0]-r)*fg;g+=(FOGC[1]-g)*fg;bb+=(FOGC[2]-bb)*fg}
  const dx=mx-CX,dy=my-CY,dz=mz+F3;
  L.push({p:pts,c:'rgb('+(r|0)+','+(g|0)+','+(bb|0)+')',k:dx*dx+dy*dy+dz*dz,a:al||1})}
 const sx=q=>Math.round((W/2+(q[0]-CX)*F3/(F3+q[2])*ZF)*LQ),sy=q=>Math.round((H/2+(q[1]-CY)*F3/(F3+q[2])*ZF)*LQ);
 function path(p){let minx=1e9,maxx=-1e9;ctx.beginPath();for(let i=0;i<p.length;i++){const x=sx(p[i]),y=sy(p[i]);if(x<minx)minx=x;if(x>maxx)maxx=x;if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y)}ctx.closePath();return maxx<-6||minx>LW+6}
 function flush(L){L.sort((a,b)=>b.k-a.k);ctx.lineWidth=1;ctx.lineJoin='round';
  for(const f of L){if(path(f.p))continue;ctx.fillStyle=f.c;
   if(f.a<1){ctx.globalAlpha=f.a;ctx.fill();ctx.globalAlpha=1}else{ctx.strokeStyle=f.c;ctx.fill();ctx.stroke()}}
  L.length=0}
 function flushNoSort(L){for(const f of L){path(f.p);ctx.fillStyle=f.c;ctx.globalAlpha=f.a;ctx.fill();ctx.globalAlpha=1}L.length=0}
 function box(L,x,y,z,w,h,d,az,col,emi,al){const c=Math.cos(az||0),s=Math.sin(az||0),hw=w/2,hh=h/2,hd=d/2,cen=[x,y,z],V=[];
  for(const a of[-1,1])for(const b of[-1,1])for(const e of[-1,1]){const lx=a*hw,ly=b*hh;V.push([x+lx*c-ly*s,y+lx*s+ly*c,z+e*hd])}
  const q=(a,b,c2,d2)=>poly(L,[V[a],V[b],V[c2],V[d2]],col,cen,emi,al);
  q(0,1,3,2);q(4,5,7,6);q(0,1,5,4);q(2,3,7,6);q(0,2,6,4);q(1,3,7,5)}
 function pyr(L,x,y,z,w,h,d,col,emi,al){const hw=w/2,hd=d/2,cen=[x,y-h/3,z],A=[x,y-h,z],B=[[x-hw,y,z-hd],[x+hw,y,z-hd],[x+hw,y,z+hd],[x-hw,y,z+hd]];
  for(let i=0;i<4;i++)poly(L,[A,B[i],B[(i+1)%4]],col,cen,emi,al);poly(L,B,col,cen,emi,al)}
 function ell(L,x,y,z,rx,ry,rz,col,emi,sg,rgn,al){sg=sg||8;rgn=rgn||4;const cen=[x,y,z],pt=(i,j)=>{const th=i/sg*TAU,ph=-Math.PI/2+j/rgn*Math.PI;return[x+Math.cos(ph)*Math.cos(th)*rx,y+Math.sin(ph)*ry,z+Math.cos(ph)*Math.sin(th)*rz]};
  for(let j=0;j<rgn;j++)for(let i=0;i<sg;i++){const a=pt(i,j),b=pt(i+1,j),c=pt(i+1,j+1),d=pt(i,j+1);poly(L,j===0?[a,c,d]:j===rgn-1?[a,b,c]:[a,b,c,d],col,cen,emi,al)}}
 function disc(L,x,y,z,r,th,yaw,col,emi,n){n=n||10;const cy=Math.cos(yaw),sy=Math.sin(yaw),cen=[x,y,z],Pp=(a,s)=>{const lx=Math.cos(a)*r,lz=s*th/2;return[x+lx*cy+lz*sy,y+Math.sin(a)*r,z-lx*sy+lz*cy]},F=[],B=[];
  for(let i=0;i<n;i++){F.push(Pp(i/n*TAU,-1));B.push(Pp(i/n*TAU,1))}poly(L,F,col,cen,emi);poly(L,B,col,cen,emi);for(let i=0;i<n;i++){const j=(i+1)%n;poly(L,[F[i],F[j],B[j],B[i]],col,cen,emi)}}
 function seg(L,x1,y1,x2,y2,z,w,d,col,emi){const dx=x2-x1,dy=y2-y1,len=Math.hypot(dx,dy)||1;box(L,(x1+x2)/2,(y1+y2)/2,z,w,len,d,Math.atan2(-dx,dy),col,emi)}
 const BY=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
 function post(){try{const im=ctx.getImageData(0,0,LW,LH),d=im.data;for(let y=0;y<LH;y++)for(let x=0;x<LW;x++){const t=(BY[(y&3)<<2|(x&3)]-7.5)*.9,i=(y*LW+x)*4;for(let c=0;c<3;c++){let v=d[i+c]+t;v=v<0?0:v>255?255:v;d[i+c]=(v>>3)*8+4}}ctx.putImageData(im,0,0)}catch(e){}}
 /* world point on the z-plane -> logical screen coords (for HUD overlays) */
 const proj=(x,y,z)=>{const s=F3/(F3+(z||0))*ZF;return[W/2+(x-CX)*s,H/2+(y-CY)*s]};
 const unproj=(sx,sy)=>[CX+(sx-W/2)/ZF,CY+(sy-H/2)/ZF];
 return{LQ,LW,LH,C3,mixc,hsl2,target:c=>{ctx=c},camera:(x,y,z)=>{CX=x;CY=y;ZF=z},fog:(c,s)=>{FOGC=c;if(s!==undefined)FOGS=s},dark:d=>{DK=d},
  get ctx(){return ctx},get cx(){return CX},get zoom(){return ZF},poly,flush,flushNoSort,box,pyr,ell,disc,seg,post,proj,unproj}}


/* ---------- Events: tiny pub/sub bus ---------- */
function Events(){const m={},E={};
 E.on=(n,f)=>{(m[n]||(m[n]=[])).push(f);return()=>E.off(n,f)};
 E.off=(n,f)=>{const a=m[n];if(a){const i=a.indexOf(f);if(i>=0)a.splice(i,1)}};
 E.once=(n,f)=>{const off=E.on(n,d=>{off();f(d)});return off};
 E.emit=(n,d)=>{const a=m[n];if(a)for(const f of a.slice())f(d)};
 E.count=n=>(m[n]||[]).length;return E}

/* ---------- Easing + Timers (after / every / tween), frame based ---------- */
const ease={linear:t=>t,inQuad:t=>t*t,outQuad:t=>t*(2-t),inOutQuad:t=>t<.5?2*t*t:-1+(4-2*t)*t,outBack:t=>{const c=1.70158;return 1+(c+1)*Math.pow(t-1,3)+c*Math.pow(t-1,2)}};
function Timers(){const T={list:[],t:0};
 T.after=(n,f)=>{const h={at:T.t+n,f,every:0};T.list.push(h);return h};
 T.every=(n,f)=>{const h={at:T.t+n,f,every:n};T.list.push(h);return h};
 T.tween=(obj,to,n,e,done)=>{const from={};for(const k in to)from[k]=obj[k];const h={tw:{obj,from,to,n,e:e||ease.linear,t0:T.t},f:done};T.list.push(h);return h};
 T.cancel=h=>{h.dead=true};
 T.update=()=>{T.t++;const L=T.list;for(let i=0;i<L.length;i++){const h=L[i];if(h.dead)continue;
   if(h.tw){const p=Math.min(1,(T.t-h.tw.t0)/h.tw.n),k=h.tw.e(p);for(const key in h.tw.to)h.tw.obj[key]=h.tw.from[key]+(h.tw.to[key]-h.tw.from[key])*k;if(p>=1){h.dead=true;if(h.f)h.f()}}
   else if(T.t>=h.at){h.f();if(h.every)h.at=T.t+h.every;else h.dead=true}}
  T.list=T.list.filter(h=>!h.dead)};
 T.clear=()=>{for(const h of T.list)h.dead=true;T.list=[]};return T}

/* ---------- Save: namespaced JSON storage that never throws ---------- */
function Save(ns,store){const s=store||(typeof localStorage!=='undefined'?localStorage:null),S={};
 S.get=(k,d)=>{try{const v=s.getItem(ns+k);return v===null||v===undefined?d:JSON.parse(v)}catch(e){return d}};
 S.set=(k,v)=>{try{s.setItem(ns+k,JSON.stringify(v));return true}catch(e){return false}};
 S.remove=k=>{try{s.removeItem(ns+k);return true}catch(e){return false}};return S}

/* ---------- Entities: typed definitions + pluggable behaviours ---------- */
function Entities(){const E={behaviors:{},defs:{},groups:{}};
 E.behavior=(n,f)=>{E.behaviors[n]=f};
 E.define=(type,spec)=>{E.defs[type]=spec};
 E.attach=(group,arr)=>{E.groups[group]=arr};
 E.spawn=(type,props)=>{const d=E.defs[type];if(!d)throw new Error('unknown entity type: '+type);
  const e=Object.assign({type,beh:d.behaviors?d.behaviors.slice():[]},d.props||{},props||{});if(d.init)d.init(e);
  const arr=E.groups[d.group];if(arr)arr.push(e);if(E.onSpawn)E.onSpawn(e);return e};
 /* runs each entity's behaviours in order; a behaviour returning false skips the rest for that entity */
 E.update=(group,ctx)=>{const arr=E.groups[group];if(!arr)return;const rev=ctx&&ctx.reverse,len=arr.length;for(let n=0;n<len;n++){const i=rev?len-1-n:n;if(ctx&&ctx.halt&&ctx.halt())return;const e=arr[i];if(!e||e.dead)continue;
   for(let k=0;k<e.beh.length;k++){const f=E.behaviors[e.beh[k]];if(f&&f(e,ctx)===false)break}}};
 E.sweep=group=>{const a=E.groups[group];let j=0;for(let i=0;i<a.length;i++)if(!a[i].dead)a[j++]=a[i];a.length=j};
 return E}

/* ---------- Registry: named assets (models, sounds, data) ---------- */
function Registry(){const R={m:{}};R.set=(n,v)=>{R.m[n]=v;return v};R.get=n=>{if(!(n in R.m))throw new Error('missing asset: '+n);return R.m[n]};R.has=n=>n in R.m;return R}

/* ---------- Level: ASCII tile maps + JSON (de)serialisation ---------- */
const Level={
 ascii(rows,cell){const out={cols:0,rows:rows.length,cells:[]};
  rows.forEach((r,j)=>{out.cols=Math.max(out.cols,r.length);for(let i=0;i<r.length;i++){const ch=r[i];if(ch!=='.'&&ch!==' ')out.cells.push({ch,col:i,row:j,x:i*cell,y:j*cell})}});return out},
 toJSON(groups,skip){skip=skip||['ox','oy','beh','dead'];const out={v:1,groups:{}};
  for(const n in groups){out.groups[n]=groups[n].map(o=>{const c={};for(const k in o){if(skip.includes(k))continue;const v=o[k];if(v===null||['number','string','boolean'].includes(typeof v))c[k]=v}return c})}return out},
 fromJSON(data,groups,spawn){if(!data||data.v!==1)throw new Error('bad level data');for(const n in groups)groups[n].length=0;
  for(const n in data.groups){if(!groups[n])continue;for(const o of data.groups[n]){if(spawn&&spawn[n])spawn[n](o);else groups[n].push(Object.assign({},o))}}}
};

/* ---------- Debug: overlay with fps, counters and hitboxes ---------- */
function Debug(){const D={on:false};D.toggle=()=>(D.on=!D.on);
 D.draw=(ctx,lines,boxes)=>{if(!D.on)return;ctx.save();ctx.font='10px monospace';ctx.textAlign='left';ctx.direction='ltr';ctx.textBaseline='top';
  ctx.fillStyle='rgba(0,0,0,.55)';ctx.fillRect(4,56,168,lines.length*11+6);ctx.fillStyle='#8f8';lines.forEach((t,i)=>ctx.fillText(t,8,59+i*11));
  ctx.lineWidth=1;for(const b of boxes||[]){ctx.strokeStyle=b.c||'#0f0';ctx.strokeRect(b.x,b.y,b.w,b.h)}ctx.restore()};return D}

return{clamp,lerp,RNG,Loop,Input,Camera,Physics,Scene,Particles,Audio,FSM,R3,Events,ease,Timers,Save,Entities,Registry,Level,Debug,version:'1.3'}
})();
