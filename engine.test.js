// Run: npm test   (Node >= 18). GIF/ZIP checks also use python3 + Pillow when available.
const E=require('../src/engine.js'),cp=require('child_process'),fs=require('fs'),os=require('os'),path=require('path');
let pass=0,fail=0;const ok=(c,m)=>{if(c)pass++;else{fail++;console.log('FAIL:',m)}};
const near=(a,b,e)=>Math.abs(a-b)<=(e||1e-6);
const tmp=n=>path.join(os.tmpdir(),'pxe_'+process.pid+'_'+n),py=(code,...a)=>cp.spawnSync('python3',['-c',code,...a],{encoding:'utf8'});
const hasPIL=py('import PIL').status===0,hasZip=py('import zipfile').status===0;
(async()=>{
ok(E.version==='2.0','version');
/* RNG */
{const a=E.RNG(42),b=E.RNG(42);ok(a()===b()&&a()===b(),'RNG deterministic');const r=E.RNG(7);let good=true;for(let i=0;i<1000;i++){const v=r.int(3,6);if(v<3||v>6||v!==Math.floor(v))good=false}ok(good,'RNG.int inclusive');r.reseed(7);const x=r();r.reseed(7);ok(r()===x,'RNG.reseed')}
/* Loop */
for(const hz of[30,60,75,120,144,240]){let u=0,rn=0,al=[];const L=E.Loop({update:()=>u++,render:a=>{rn++;al.push(a)}});let t=1000;for(let i=0;i<hz*10;i++){L.tick(t);t+=1000/hz}ok(Math.abs(u-600)<=2,'loop @'+hz+'Hz = '+u+' updates/10 s');ok(rn===hz*10&&al.every(a=>a>=0&&a<=1),'render every tick, alpha in [0,1] @'+hz)}
{let u=0;const L=E.Loop({update:()=>u++,render:()=>{}});L.tick(0);L.tick(5000);ok(u<=5,'catch-up is capped after a stall')}
{let u=0;const L=E.Loop({update:()=>u++,render:()=>{}});L.tick(0);L.hitstop=3;let t=0;for(let i=0;i<6;i++){t+=1000/60;L.tick(t)}ok(u===3,'hitstop skips steps')}
{let u=0;const L=E.Loop({update:()=>u++,render:()=>{}});L.tick(0);L.paused=true;for(let i=1;i<10;i++)L.tick(i*16.7);ok(u===0,'paused')}
{const log=[],L=E.Loop({update:f=>log.push('u'+f),before:n=>log.push('b'+n),after:(n,r)=>log.push('a'+n+(r?'':'!')),render:()=>{}});L.advance();L.hitstop=1;L.advance();L.advance();ok(log.join()==='b1,u1,a1,b2,a2!,b3,u2,a3','advance/hitstop order '+log.join());ok(L.n===3&&L.frame===2,'n counts steps, frame counts updates');L.rebase();ok(L.n===0&&L.frame===0,'rebase')}
{let s=[];const L=E.Loop({hz:120,update:(f,dt)=>s.push(dt),render:()=>{}});let t=1000;for(let i=0;i<10;i++){L.tick(t);t+=1000/120}ok(s.length&&s.every(d=>near(d,.5)),'dt=0.5 at 120 Hz');const L2=E.Loop({update:()=>{},render:()=>{}});t=0;for(let i=0;i<200;i++){L2.tick(t);t+=1000/144}ok(near(L2.fps,144,3),'fps estimate')}
/* Input */
{const I=E.Input({ArrowLeft:'left',KeyA:'left',Space:'jump'});I.keyDown('ArrowLeft');ok(I.down('left')&&I.pressed('left'),'pressed edge');I.endFrame();ok(!I.pressed('left')&&I.down('left'),'edge lasts one frame');I.keyDown('KeyA');I.keyUp('ArrowLeft');ok(I.down('left'),'two sources');I.keyUp('KeyA');ok(!I.down('left')&&I.released('left'),'released edge');
 I.lock(true);I.keyDown('Space');ok(!I.down('jump'),'locked ignores keys');I.set('jump','replay',true);ok(I.down('jump'),'replay source passes lock');I.clear();ok(!I.down('jump'),'clear');I.lock(false)}
/* Camera */
{const C=E.Camera();C.anchorX=200;C.minX=0;C.maxX=1000;C.snap(0,0);C.follow(100,0,{forward:true});ok(C.x===0,'inside anchor: no scroll');C.follow(500,0,{forward:true});ok(C.x===300,'scrolls to keep anchor');C.follow(100,0,{forward:true});ok(C.x===300,'forward-only');C.follow(5000,0,{forward:true});ok(C.x===1000,'clamped');
 C.snap(0,0);C.vLerp=.5;C.follow(0,100);ok(near(C.y,50),'vertical smoothing');C.snap(0,0);C.follow(400,0,{forward:true});ok(near(C.view(.5).x,100),'view interpolation');
 C.shake(6);C.shake(3);ok(C.sh===6,'shake keeps max');for(let i=0;i<10;i++)C.decay();ok(C.sh===0&&C.jitter()[0]===0,'shake decays');C.shake(5);const a=C.jitter(E.RNG(3)),b=C.jitter(E.RNG(3));ok(a[0]===b[0]&&a[1]===b[1],'seeded jitter')}
/* Physics */
{const P=E.Physics,saved={...P.cfg},floor={x:-1000,y:100,w:3000,h:50,step:true},nr=()=>[floor];
 const b={x:0,y:0,w:20,h:30,dx:0,dy:0};for(let i=0;i<200&&!b.ground;i++){P.gravity(b);P.step(b,nr)}ok(b.ground&&near(b.y,70),'lands on floor');
 const w={x:60,y:0,w:20,h:100};const b2={x:0,y:70,w:20,h:30,dx:5,dy:0,ground:true};let blocked=false;for(let i=0;i<30;i++){P.gravity(b2);if(P.step(b2,()=>[floor,w]))blocked=true}ok(blocked&&b2.x<=40,'wall blocks');
 const stp={x:50,y:84,w:40,h:66,step:true};const b3={x:0,y:70,w:20,h:30,dx:4,dy:0};let mn=1e9;for(let i=0;i<60;i++){P.gravity(b3);P.step(b3,()=>[floor,stp]);mn=Math.min(mn,b3.y)}ok(b3.x>90&&near(mn,54),'16 px step walked over');
 const hi={x:50,y:60,w:40,h:90,step:true};const b4={x:0,y:70,w:20,h:30,dx:4,dy:0};for(let i=0;i<40;i++){P.gravity(b4);P.step(b4,()=>[floor,hi])}ok(b4.x<=30,'32 px step blocks');
 let bumped=null;const ceil={x:-10,y:20,w:100,h:20};const b5={x:0,y:45,w:20,h:30,dx:0,dy:-14};P.step(b5,()=>[floor,ceil],s=>{bumped=s});ok(bumped===ceil&&b5.dy===0,'head bump hook');
 const brick={x:-10,y:60,w:100,h:10,oneWay:true};const b6={x:0,y:20,w:20,h:30,dx:0,dy:0};for(let i=0;i<60&&!b6.ground;i++){P.gravity(b6);P.step(b6,()=>[brick])}ok(b6.ground&&near(b6.y,30),'one-way: land from above');const b7={x:0,y:80,w:20,h:30,dx:0,dy:-10};P.step(b7,()=>[brick]);ok(b7.y<80,'one-way: pass from below');
 P.configure({oneWay:s=>s.kind==='cloud'});const cl={x:-10,y:60,w:100,h:10,kind:'cloud'},b8={x:0,y:20,w:20,h:30,dx:0,dy:0};for(let i=0;i<60&&!b8.ground;i++){P.gravity(b8);P.step(b8,()=>[cl])}ok(b8.ground,'custom one-way predicate');
 P.configure({gravity:0});const f={x:0,y:0,w:5,h:5,dx:0,dy:0};for(let i=0;i<20;i++){P.gravity(f);P.step(f,()=>[])}ok(f.y===0,'gravity 0');Object.assign(P.cfg,saved);
 const m={x:0,y:0,w:1,h:1};P.mark(m);m.x=5;ok(m.ox===0,'mark');ok(P.overlap({x:0,y:0,w:10,h:10},{x:5,y:5,w:10,h:10})&&!P.overlap({x:0,y:0,w:10,h:10},{x:10,y:0,w:5,h:5}),'overlap');
 const a={x:0,y:0,w:10,h:10,dx:3,dy:0},c={x:0,y:0,w:10,h:10,dx:3,dy:0};for(let i=0;i<60;i++){P.gravity(a);P.step(a,()=>[])}for(let i=0;i<120;i++){P.gravity(c,1,.5);P.step(c,()=>[],null,.5)}ok(a.x===180&&c.x===180&&Math.abs(a.y-c.y)/a.y<.02,'dt-aware integration')}
/* Scene, Particles, FSM, Audio */
{const S=E.Scene(['a']);const a=S.g.a;a.push(1,2,3,4);S.cull(a,v=>v%2===0);ok(a.length===2&&S.g.a===a,'cull in place');S.clear();ok(a.length===0,'clear')}
{const P=E.Particles(E.RNG(1));P.emit(0,0,10,'#fff');ok(P.list.length===10,'emit');for(let i=0;i<60;i++)P.update();ok(P.list.length===0,'expire')}
{const log=[];const F=E.FSM({a:{enter:()=>log.push('+a'),exit:n=>log.push('-a>'+n),update:(f,x)=>{log.push('u'+f.t+':'+x);if(f.t===2)f.go('b')}},b:{enter:()=>log.push('+b')}},n=>log.push('ch:'+n));F.go('a');F.update(7);F.update(7);ok(log.join()==='ch:a,+a,u1:7,u2:7,-a>b,ch:b,+b'&&F.is('b'),'FSM hooks '+log.join())}
{const A=E.Audio();A.tone(440,.1);ok(A.toggleMute()===true,'audio is safe without a context')}
/* Renderer */
{const W=560,H=336,r=E.R3({W,H,LW:384,LH:230,F3:520});const calls=[],g=new Proxy({},{get:(t,k)=>k==='getImageData'?()=>({data:new Uint8ClampedArray(384*230*4)}):(...a)=>{calls.push(k)},set:()=>true});r.target(g);r.camera(280,200,1);
 const L=[];r.box(L,330,170,0,40,40,40,0,[200,100,50]);ok(L.length>=2&&L.length<=3,'box: only front faces ('+L.length+')');const L2=[];r.box(L2,280,200,-480,40,40,40,0,[1,1,1]);ok(L2.length===0,'behind camera culled');
 const L3=[];r.pyr(L3,330,230,100,40,40,40,[1,200,1]);ok(L3.length>=2,'pyramid');const L4=[];r.ell(L4,280,200,0,20,20,20,[200,0,0],0,8,4);ok(L4.length>=8&&L4.length<=40,'ellipsoid');
 const far=[],nr=[];r.fog([0,0,255],.88);r.box(far,280,200,700,40,40,40,0,[255,0,0]);r.box(nr,280,200,0,40,40,40,0,[255,0,0]);ok(+far[0].c.match(/\d+/g)[0]<+nr[0].c.match(/\d+/g)[0],'fog tints distant faces');
 const s=[];r.box(s,280,200,50,20,20,20,0,[1,1,1]);r.box(s,280,200,-50,20,20,20,0,[2,2,2]);calls.length=0;r.flush(s);ok(calls.includes('fill')&&s.length===0,'flush draws and empties');
 r.camera(1234.5,210,1.35);let worst=0;for(const[x,y]of[[1000,150],[1400,304],[1100,40]]){const p=r.proj(x,y,0),w=r.unproj(p[0],p[1]);worst=Math.max(worst,Math.abs(w[0]-x),Math.abs(w[1]-y))}ok(worst<1e-9,'unproj inverts proj') }
/* Events, Timers, ease */
{const Ev=E.Events(),log=[];const off=Ev.on('a',d=>log.push('1:'+d));Ev.on('a',d=>log.push('2:'+d));Ev.emit('a',5);off();Ev.emit('a',6);ok(log.join()==='1:5,2:5,2:6','events on/off');let n=0;Ev.once('b',()=>n++);Ev.emit('b');Ev.emit('b');ok(n===1,'once');Ev.emit('none')}
{const T=E.Timers();let a=0,ev=0,c=0;T.after(3,()=>a++);T.every(2,()=>ev++);const k=T.after(2,()=>c++);T.cancel(k);for(let i=0;i<6;i++)T.update();ok(a===1&&ev===3&&c===0,'timers after/every/cancel');
 const o={x:0};let done=false;T.tween(o,{x:100},10,E.ease.linear,()=>done=true);for(let i=0;i<5;i++)T.update();ok(near(o.x,50),'tween midpoint');for(let i=0;i<5;i++)T.update();ok(o.x===100&&done,'tween end');
 ok(E.ease.inQuad(.5)===.25&&E.ease.outQuad(1)===1&&E.ease.outBack(.8)>1,'easing');let later=0;T.clear();T.after(1,()=>{T.clear()});T.after(3,()=>later++);for(let i=0;i<5;i++)T.update();ok(later===0,'clear is safe inside a callback')}
/* Save, Registry, Entities, Level, Debug */
{const mem={},st={getItem:k=>k in mem?mem[k]:null,setItem:(k,v)=>{mem[k]=v},removeItem:k=>{delete mem[k]}};const S=E.Save('t:',st);ok(S.get('a',7)===7,'default');S.set('a',{n:[1]});ok(JSON.stringify(S.get('a'))==='{"n":[1]}','roundtrip');mem['t:b']='{x';ok(S.get('b','d')==='d','corrupt json');const bad={getItem(){throw 1},setItem(){throw 1},removeItem(){throw 1}};const S2=E.Save('x',bad);ok(S2.get('k',3)===3&&S2.set('k',1)===false,'never throws')}
{const R=E.Registry();R.set('m',5);ok(R.get('m')===5&&R.has('m'),'registry');let t=false;try{R.get('q')}catch(e){t=true}ok(t,'missing asset throws')}
{const En=E.Entities(),arr=[],seen=[];En.attach('g',arr);En.behavior('move',e=>{e.x+=e.dx});En.behavior('stop',e=>{if(e.stop)return false});En.behavior('mark',e=>{seen.push(e.n)});
 En.define('w',{group:'g',behaviors:['move'],props:{x:0,dx:1}});const w=En.spawn('w',{x:1});En.update('g');ok(w.x===2&&w.type==='w','spawn+behaviour');
 En.define('s',{group:'g',behaviors:['stop','mark'],props:{stop:true,n:'s'}});En.spawn('s');En.update('g');ok(!seen.includes('s'),'false skips remaining behaviours');
 w.dead=1;En.update('g');En.sweep('g');ok(arr.length===1,'dead skipped + swept');let hook=null;En.onSpawn=e=>hook=e.type;En.spawn('w');ok(hook==='w','onSpawn');let th=false;try{En.spawn('zz')}catch(e){th=true}ok(th,'unknown type throws');
 const arr2=[];const E2=E.Entities();E2.attach('g',arr2);E2.behavior('m',e=>seen.push('r'+e.i));E2.define('t',{group:'g',behaviors:['m']});for(let i=0;i<3;i++)E2.spawn('t',{i});seen.length=0;E2.update('g',{reverse:true});ok(seen.join()==='r2,r1,r0','reverse order');seen.length=0;E2.update('g',{halt:()=>seen.length>=1});ok(seen.length===1,'halt') }
{const L=E.Level.ascii(['..G..','@.oG.','GGGGG'],32);ok(L.cols===5&&L.rows===3&&L.cells.length===9,'ascii');const at=L.cells.find(c=>c.ch==='@');ok(at.x===0&&at.y===32,'ascii coords');
 const g={solids:[{x:0,t:'g',ox:3,beh:['a'],extra:{a:1},dead:1,f:()=>1}],coins:[{x:5}]};const js=E.Level.toJSON(g);const s0=js.groups.solids[0];ok(s0.t==='g'&&!('ox' in s0)&&!('beh' in s0)&&!('extra' in s0)&&!('f' in s0),'toJSON strips transient');const g2={solids:[{old:1}],coins:[]};E.Level.fromJSON(JSON.parse(JSON.stringify(js)),g2);ok(g2.solids.length===1&&g2.solids[0].t==='g'&&g2.coins[0].x===5,'fromJSON');let bad=false;try{E.Level.fromJSON({v:9},g2)}catch(e){bad=true}ok(bad,'bad version')}
{const D=E.Debug(),calls=[];const c=new Proxy({},{get:(t,k)=>(...a)=>{calls.push(k)},set:()=>true});D.draw(c,['a']);ok(!calls.length,'off draws nothing');D.toggle();D.draw(c,['x'],[{x:1,y:2,w:3,h:4}]);ok(calls.includes('fillText')&&calls.includes('strokeRect'),'on draws')}
/* determinism + Replay */
{ok(E.hash([1,2,3])===E.hash([1,2,3])&&E.hash([1,2,3])!==E.hash([1,2,4])&&E.hash([1.00001])===E.hash([1.00002]),'hash');const r0=E.random;E.seed(9);const a=[E.random(),E.random()];E.seed(9);ok(a[0]===E.random()&&a[1]===E.random(),'seed');E.random=r0}
{const mk=()=>{const I=E.Input({ArrowRight:'right',ArrowLeft:'left',Space:'jump'}),s={x:0,v:0,h:0},rep=E.Replay(['right','left','jump']),hf=()=>E.hash([s.x,s.v,s.h]);const L=E.Loop({before:n=>rep.before(n,I),update:()=>{const d=(I.down('right')?1:0)-(I.down('left')?1:0);s.v+=d*.5+(E.random()-.5)*.1;s.x+=s.v;if(I.pressed('jump'))s.h++;I.endFrame()},after:n=>rep.after(n,hf),render:()=>{}});return{I,s,rep,L,hf}};
 const A=mk();E.seed(77);A.rep.record(77,0);for(let n=1;n<=600;n++){A.I.set('right','k',n%50<30);A.I.set('left','k',n%80>=60);A.I.set('jump','k',n%23===0);A.L.advance()}const d=A.rep.stop();ok(d.events.length>20&&d.hashes.length===10&&d.length===600,'recorded '+d.events.length+' events');
 const B=mk();B.I.lock(true);E.seed(d.seed);B.rep.play(d,0);for(let n=1;n<=600;n++)B.L.advance();ok(B.s.x===A.s.x&&B.hf()===A.hf()&&!B.rep.desync&&B.rep.finished(600),'replay is exact');
 const C=mk();C.I.lock(true);E.seed(78);C.rep.play(d,0);for(let n=1;n<=600;n++)C.L.advance();ok(C.rep.desync&&C.rep.desync.step===60,'wrong seed = desync at first checkpoint');
 const D=mk();D.I.lock(true);const J=JSON.parse(JSON.stringify(d));E.seed(J.seed);D.rep.play(J,0);for(let n=1;n<=600;n++)D.L.advance();ok(D.hf()===A.hf(),'survives JSON');E.random=()=>Math.random()}
/* Timeline */
{const T=E.Timeline(),o={x:0,c:[0,0,0]},cam={zoom:1};T.bind('cam',cam);T.track(o,'x',[[0,0],[2,100,'outQuad'],[4,100]]).track(o,'c',[[0,[0,0,0]],[4,[255,128,0]]]).track('cam','zoom',[[0,1],[4,2]]);
 T.at(1);ok(near(o.x,75)&&near(cam.zoom,1.25),'easing + bound targets');T.at(9);ok(o.x===100&&o.c[0]===255,'holds last');T.at(-5);ok(o.x===0,'holds first');T.at(2);ok(o.c[1]===64,'vector tracks');
 const f=[];T.action('hit',t=>f.push('h'+t)).event(1,'hit').event(0,'hit');T.reset();T.seek(0);T.seek(1.5);T.seek(1.6);ok(f.join()==='h0,h1.5','events fire once in order');f.length=0;T.seek(0.5);ok(!f.length,'rewind fires nothing');T.seek(1.2);ok(f.join()==='h1.2','after rewind events fire again');ok(T.duration()===4,'duration');
 const js=JSON.parse(JSON.stringify(E.Timeline().bind('cam',cam).track('cam','zoom',[[0,1],[2,3,'inQuad']]).event(1,'x').toJSON()));const T2=E.Timeline().bind('cam',{zoom:0}).load(js);T2.at(1);ok(near(T2.binds.cam.zoom,1.5),'JSON roundtrip');let th=false;try{E.Timeline().track({a:1},'a',[[0,1]]).toJSON()}catch(e){th=true}ok(th,'unnamed targets cannot be serialised')}
/* Capture */
{const C=E.Capture;ok(C.crc32(Uint8Array.from([...'123456789'].map(c=>c.charCodeAt(0))))===0xCBF43926,'crc32');
 if(hasZip){const z=C.zip([{name:'a.txt',data:'hello'},{name:'پوشه/ب.bin',data:Uint8Array.from([1,2,3,255])},{name:'big.bin',data:new Uint8Array(70000).map((_,i)=>i*7&255)}]);fs.writeFileSync(tmp('z.zip'),z);const r=py("import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);print(z.testzip());print('|'.join(z.namelist()));print(len(z.read('big.bin')),z.read('big.bin')[7])",tmp('z.zip')).stdout.split('\n');ok(r[0]==='None'&&r[1]==='a.txt|پوشه/ب.bin|big.bin'&&r[2]==='70000 49','zip validates in Python')}
 if(hasPIL){const fr=[];for(let f=0;f<6;f++){const d=new Uint8ClampedArray(64*48*4);for(let y=0;y<48;y++)for(let x=0;x<64;x++){const i=(y*64+x)*4;d[i]=(x*4+f*20)&255;d[i+1]=(y*5)&255;d[i+2]=f*40+((x+y)&31);d[i+3]=255}fr.push({data:d,width:64,height:48})}
  fs.writeFileSync(tmp('t.gif'),C.gif(fr,{w:64,h:48,fps:30}));const r=py("import sys;from PIL import Image;im=Image.open(sys.argv[1]);print(im.n_frames,im.size[0],im.size[1],im.info.get('loop'),im.info.get('duration'))",tmp('t.gif')).stdout.trim();ok(r==='6 64 48 0 30','gif validates in Pillow ('+r+')');
  const nd=new Uint8ClampedArray(160*120*4);let s=1;for(let i=0;i<nd.length;i+=4){s=(s*1103515245+12345)>>>0;nd[i]=s>>>8&255;nd[i+1]=s>>>16&255;nd[i+2]=s>>>4&255;nd[i+3]=255}fs.writeFileSync(tmp('n.gif'),C.gif([{data:nd,width:160,height:120}],{w:160,h:120}));
  const r2=py("import sys;from PIL import Image;im=Image.open(sys.argv[1]).convert('RGBA');print(len(im.tobytes())==160*120*4)",tmp('n.gif'));ok(r2.stdout.trim()==='True','gif: LZW table-reset path decodes ('+(r2.stderr||'').slice(0,60)+')')}
 const b=await C.png({toBlob:cb=>cb(new Blob([Uint8Array.from([137,80,78,71])]))});ok(b.length===4&&b[0]===137,'png wraps toBlob');let rj=false;try{await C.png({})}catch(e){rj=true}ok(rj,'png rejects without toBlob');
 global.MediaRecorder=class{constructor(s,o){this.mimeType=o.mimeType;this.state='inactive'}start(){this.state='recording';setTimeout(()=>this.ondataavailable({data:new Blob([1,2,3])}),1)}stop(){this.state='inactive';setTimeout(()=>this.onstop(),2)}};global.MediaRecorder.isTypeSupported=t=>t==='video/webm;codecs=vp8';
 const R=C.Recorder({captureStream:()=>({})},{fps:30});ok(R.supported(),'recorder supported');const mime=R.start();await new Promise(r=>setTimeout(r,10));const bl=await R.stop();ok(mime==='video/webm;codecs=vp8'&&bl.size===3,'recorder negotiates mime, returns Blob');delete global.MediaRecorder;ok(!C.Recorder({captureStream(){}}).supported(),'recorder unsupported without MediaRecorder')}
/* film */
{const run=async(hz,fps,frames,x)=>{let st=0;const al=[],ts=[];const fr=await E.film({hz,fps,frames,step:()=>st++,grab:(a,t)=>{al.push(+a.toFixed(3));ts.push(t);return{data:Uint8ClampedArray.from([st%256,0,0,255]),width:1,height:1}},yieldEvery:0,...x});return{st,al,ts,fr}};
 let r=await run(60,30,10);ok(r.st===18&&r.al.every(a=>a===0)&&r.fr.length===10,'30fps@60Hz = 2 steps/frame');r=await run(60,24,8);ok(r.al.join()==='0,0.5,0,0.5,0,0.5,0,0.5','24fps@60Hz alpha pattern');r=await run(60,120,4);ok(r.al.join()==='0,0.5,0,0.5','120fps@60Hz interpolates');
 const cancelled=[];r=await run(60,30,10,{cancelled:()=>cancelled.length>=3,onProgress:i=>cancelled.push(i)});ok(r.fr.length===3,'cancel');
 {let st=0;const fr=await E.film({hz:60,fps:30,frames:2,blur:2,shutter:1,step:()=>st++,grab:()=>({data:Uint8ClampedArray.from([st*100,0,0,255]),width:1,height:1}),yieldEvery:0});ok(fr[0].data[0]===50,'motion blur averages sub-frames')}
 {const ts=[];await E.film({hz:60,fps:4,frames:3,grab:(a,t)=>{ts.push(t);return{data:Uint8ClampedArray.from([0,0,0,255]),width:1,height:1}},yieldEvery:0});ok(ts.join()==='0,0.25,0.5','grab receives sample time; step optional')}}
console.log('engine tests:',pass,'passed,',fail,'failed');process.exit(fail?1:0)})();
