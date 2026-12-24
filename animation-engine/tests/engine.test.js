// Run:  npm test        (needs only Node; GIF/ZIP checks also use python3 + Pillow if available)
const E=require('../src/engine.js'),cp=require('child_process'),fs=require('fs'),os=require('os'),path=require('path');
let pass=0,fail=0;const ok=(c,m)=>{if(c)pass++;else{fail++;console.log('FAIL:',m)}};
const tmp=n=>path.join(os.tmpdir(),'pxe_'+process.pid+'_'+n),py=(code,...a)=>cp.spawnSync('python3',['-c',code,...a],{encoding:'utf8'});
const hasPIL=py('import PIL').status===0;
(async()=>{
ok(E.version==='2.0','version 2.0');
/* Loop: fixed step independent of refresh rate, hooks, hitstop */
for(const hz of[30,60,144,240]){let u=0;const L=E.Loop({update:()=>u++,render:()=>{}});let t=1000;for(let i=0;i<hz*10;i++){L.tick(t);t+=1000/hz}ok(Math.abs(u-600)<=2,'loop @'+hz+'Hz -> '+u+' updates in 10 s')}
{const log=[],L=E.Loop({update:f=>log.push('u'+f),before:n=>log.push('b'+n),after:(n,r)=>log.push('a'+n+(r?'':'!')),render:()=>{}});L.advance();L.hitstop=1;L.advance();L.advance();ok(log.join()==='b1,u1,a1,b2,a2!,b3,u2,a3','advance/hitstop order: '+log.join())}
/* Physics: configurable, no built-in tile names */
{const P=E.Physics,old={...P.cfg};P.configure({oneWay:s=>s.kind==='cloud'});const c={x:-10,y:60,w:100,h:10,kind:'cloud'},b={x:0,y:20,w:20,h:30,dx:0,dy:0};for(let i=0;i<60&&!b.ground;i++){P.gravity(b);P.step(b,()=>[c])}ok(b.ground&&Math.abs(b.y-30)<1e-9,'custom one-way predicate');
 P.configure({gravity:0});const f={x:0,y:0,w:5,h:5,dx:0,dy:0};for(let i=0;i<20;i++){P.gravity(f);P.step(f,()=>[])}ok(f.y===0,'gravity 0 (top-down)');Object.assign(P.cfg,old)}
/* Replay: exact reproduction + desync detection */
{const mk=()=>{const I=E.Input({ArrowRight:'right',Space:'jump'}),s={x:0,v:0},rep=E.Replay(['right','jump']),hf=()=>E.hash([s.x,s.v]);const L=E.Loop({before:n=>rep.before(n,I),update:()=>{s.v+=(I.down('right')?.5:0)+(E.random()-.5)*.1;s.x+=s.v;I.endFrame()},after:n=>rep.after(n,hf),render:()=>{}});return{I,s,rep,L,hf}};
 const A=mk();E.seed(5);A.rep.record(5,0);for(let n=1;n<=600;n++){A.I.set('right','k',n%50<30);A.L.advance()}const d=A.rep.stop();
 const B=mk();B.I.lock(true);E.seed(d.seed);B.rep.play(d,0);for(let n=1;n<=600;n++)B.L.advance();ok(B.s.x===A.s.x&&B.hf()===A.hf()&&!B.rep.desync,'replay reproduces the run exactly');
 const C=mk();C.I.lock(true);E.seed(6);C.rep.play(d,0);for(let n=1;n<=600;n++)C.L.advance();ok(C.rep.desync&&C.rep.desync.step===60,'wrong seed -> desync at first checkpoint');E.random=()=>Math.random()}
/* Timeline */
{const T=E.Timeline(),o={x:0};T.track(o,'x',[[0,0],[2,100,'outQuad']]);T.at(1);ok(Math.abs(o.x-75)<1e-9,'timeline easing');const f=[];T.action('a',t=>f.push(t)).event(1,'a');T.reset();T.seek(0.5);T.seek(1.5);T.seek(2);ok(f.length===1,'timeline event fires once')}
/* film scheduling */
{let st=0;const al=[];await E.film({hz:60,fps:24,frames:4,step:()=>st++,grab:a=>{al.push(a);return{data:Uint8ClampedArray.from([0,0,0,255]),width:1,height:1}},yieldEvery:0});ok(al.join()==='0,0.5,0,0.5'&&st===7,'film 24fps@60Hz alpha pattern '+al.join())}
/* ZIP + GIF validated by independent decoders */
if(py('import zipfile').status===0){const z=E.Capture.zip([{name:'a.txt',data:'hello'},{name:'پوشه/ب.bin',data:Uint8Array.from([1,2,3])}]);fs.writeFileSync(tmp('z.zip'),z);const r=py("import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);print(z.testzip(),'|'.join(z.namelist()))",tmp('z.zip'));ok(r.stdout.trim()==='None a.txt|پوشه/ب.bin','zip validates in Python zipfile')}
if(hasPIL){const fr=[];for(let f=0;f<4;f++){const d=new Uint8ClampedArray(32*24*4);for(let p=0;p<32*24;p++){d[p*4]=(p*7+f*30)&255;d[p*4+1]=(p*3)&255;d[p*4+2]=f*60;d[p*4+3]=255}fr.push({data:d,width:32,height:24})}
 fs.writeFileSync(tmp('t.gif'),E.Capture.gif(fr,{w:32,h:24,fps:30}));const r=py("import sys;from PIL import Image;im=Image.open(sys.argv[1]);print(im.n_frames,im.size[0],im.size[1],im.info.get('duration'))",tmp('t.gif'));ok(r.stdout.trim()==='4 32 24 30','gif validates in Pillow ('+r.stdout.trim()+')')}
console.log('engine tests:',pass,'passed,',fail,'failed');process.exit(fail?1:0)})();
