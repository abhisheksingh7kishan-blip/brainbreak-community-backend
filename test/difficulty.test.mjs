import { LEVEL_DIFFICULTY as LD } from '../api/_lib/levelDifficulty.js'; let fails=0;
const ok=(c,m)=>{ if(!c){fails++;console.log('FAIL',m);} else console.log('ok  ',m); };
const base=()=>({width:900,height:700,timeLimit:90,spawnA:{x:40,y:560},spawnB:{x:60,y:560},exitRequiresBoth:false,
  platforms:[{x:0,y:600,w:300,h:30},{x:420,y:560,w:150,h:20},{x:700,y:520,w:200,h:30}],objects:[{id:'e',type:'exit',x:820,y:440,w:60,h:80}],rules:[]});
const R=l=>LD.rate(l);
// 0. basics
ok(R({platforms:[{x:0,y:650,w:480,h:30}],objects:[{type:'exit',x:380,y:590,w:60,h:60}],spawnA:{x:32,y:592},width:480,height:700,exitRequiresBoth:false}).bars===0,'flat room with exit = 0 bars (TOO SIMPLE)');
ok(R(base()).score>R({platforms:[{x:0,y:650,w:480,h:30}],objects:[{type:'exit',x:380,y:590,w:60,h:60}],spawnA:{x:32,y:592},width:480,height:700}).score-1,'a real jump course is not easier than a flat room');
// 1. monotonicity: adding things never makes it easier
let prev=R(base()).score; const L=base();
for (const t of ['spike','sawBlade','hiddenSpike','chaserSpike','invisiblePlatform','laserGate']) {
  L.objects.push({type:t,x:440,y:540,w:30,h:30}); const s=R(L).score; ok(s>=prev,`adding ${t} does not lower score (${prev}→${s})`); prev=s; }
const g1=base(); g1.platforms[1].x=470; const g2=base(); g2.platforms[1].x=520;
ok(R(g2).score>=R(g1).score,'wider gap is not easier'); 
const n1=base(); n1.platforms[1].w=150; const n2=base(); n2.platforms[1].w=24;
ok(R(n2).score>=R(n1).score,'narrower landing is not easier');
const r0=base(), r1=base(); r1.rules=[{type:'controlSwap'},{type:'mirror'}];
ok(R(r1).score>R(r0).score,'global rules (controlSwap+mirror) raise difficulty');
const t0=base(), t1=base(); t1.timeLimit=8; ok(R(t1).score>=R(t0).score,'tighter timer is not easier');
const c0=base(), c1=base(); c1.exitRequiresBoth=true; ok(R(c1).score>=R(c0).score,'co-op requirement is not easier');
// 2. hazard far from the route matters less than on the route
const near=base(), far=base(); near.objects.push({type:'spikeWheel',x:440,y:520,w:40,h:40}); far.objects.push({type:'spikeWheel',x:440,y:-900,w:40,h:40});
ok(R(near).score>R(far).score,'hazard ON the route > same hazard far away');
// 3. anti-spam: 1000 far-away harmless/spike objects cannot fake an ULTRA rating
const spam=base(); for(let i=0;i<1000;i++) spam.objects.push({type:'spike',x:5000+i,y:-5000,w:20,h:20});
ok(R(spam).bars<=3,'1000 unreachable spikes cannot fake ULTRA HARD (bars='+R(spam).bars+')');
const spam2=base(); for(let i=0;i<1000;i++) spam2.objects.push({type:'key',x:30+i%800,y:500,w:20,h:20});
ok(R(spam2).bars<=4,'1000 keys spam does not run away (bars='+R(spam2).bars+')');
// 4. a genuinely brutal level reaches 5 bars
const hard=base(); hard.rules=[{type:'controlSwap'},{type:'mirror'},{type:'littleSight',tier:2}]; hard.exitRequiresBoth=true;
hard.platforms=[{x:0,y:600,w:140,h:20}];
for(let i=1;i<14;i++) hard.platforms.push({x:i*150,y:600-(i%4)*60,w:60,h:14});
hard.objects=[{type:'exit',x:2100,y:430,w:50,h:80}];
['hiddenSpike','sawBlade','chaserSpike','predictionSpike','invisiblePlatform','spikeWheel','hunterLaser','ambushDrone','fakeExit','swingingPendulum','crusher','laserGate','blinkPlatform','crumblePlatform'].forEach((t,i)=>{ for(let k=0;k<3;k++) hard.objects.push({type:t,x:150*(i%13+1)+k*20,y:540-(i%4)*60,w:36,h:36}); });
hard.timeLimit=40; hard.width=2200;
const hr=R(hard); ok(hr.bars===5,'brutal dense level = 5 bars ULTRA HARD (score '+hr.score+', bars '+hr.bars+')');
// 5. robustness
const junk=[null,undefined,{},{platforms:'x',objects:5,rules:{}},{platforms:[{x:NaN,y:1,w:1}],objects:[{type:5}]},{width:'a',objects:[null,{type:'exit'}],spawnA:{}}];
junk.forEach((j,i)=>{ let r; try{ r=R(j); ok(Number.isFinite(r.score)&&r.bars>=0&&r.bars<=5,'junk input #'+i+' handled → '+r.bars); }catch(e){ ok(false,'junk #'+i+' threw '+e.message);} });
const big={width:9000,height:9000,spawnA:{x:0,y:0},platforms:[],objects:[],rules:[]}; for(let i=0;i<5000;i++){big.platforms.push({x:(i*37)%9000,y:(i*53)%9000,w:60,h:14}); big.objects.push({type:['spike','sawBlade','key'][i%3],x:(i*91)%9000,y:(i*17)%9000,w:30,h:30});} big.objects.push({type:'exit',x:8000,y:8000,w:50,h:50});
const t0_=Date.now(); const br=R(big); const ms=Date.now()-t0_; ok(ms<1500&&Number.isFinite(br.score),'5000 platforms + 5000 objects rated in '+ms+'ms');
// 6. deterministic
ok(JSON.stringify(R(hard))===JSON.stringify(R(JSON.parse(JSON.stringify(hard)))),'deterministic: same level → identical result');
// 7. does not mutate input
const snap=JSON.stringify(hard); R(hard); ok(JSON.stringify(hard)===snap,'input level is never mutated');
console.log(fails? ('\n'+fails+' FAILED'):'\nALL PASSED'); process.exit(fails?1:0);
