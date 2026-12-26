// The cards for single moments: after a run, a new PR, the morning, the month, a race, and the headlines on Trends and Me.
// Every kind of card at four screen sizes (nothing off the edge or overlapping, no gaps in the words), then real taps: what
// comes up by itself, what doesn't, and that whatever was there before still is.
//   node tests/moments.js         must print "all good"   (--shots DIR saves every card and screen)
const http=require('http'),fs=require('fs'),path=require('path'),{chromium}=require('playwright');
const file=process.env.PAGE||path.join(__dirname,'..','index.html'),si=process.argv.indexOf('--shots'),shots=si>0?process.argv[si+1]:null;
const srv=http.createServer((q,s)=>{const p=q.url.split('?')[0],f=p==='/'?file:path.join(__dirname,'..',path.normalize(p));fs.readFile(f,(e,d)=>{if(e){s.writeHead(404);return s.end();}s.writeHead(200,{'Content-Type':p==='/'?'text/html':p.endsWith('.woff2')?'font/woff2':'application/octet-stream'});s.end(d);});});
const src=fs.readFileSync(path.join(__dirname,'year-story.js'),'utf8'),seed=src.slice(src.indexOf('function seed(o)'),src.indexOf('// What a card draws'));
let bad=0;const ok=(v,m)=>{if(!v){bad++;console.log('  ✗ '+m);}};
const FULL={garmin:1,gym:1,runs:1,habits:1,goal:1700,to:'2026-12-26'};
// Everything a card can say, made from changes to the same year. Gives back [name, card kind it should be, words and problems at each size]
const gallery=()=>{
  const out=[],td=dk(today()),clone=v=>JSON.parse(JSON.stringify(v)),keep={runs:loadRunData(),gym:loadGymData(),M:loadMorningData(),state:clone(state)};
  const back=()=>{saveRunData(keep.runs);saveGymData(keep.gym);saveMorningData(keep.M);Object.keys(state).forEach(k=>delete state[k]);Object.assign(state,clone(keep.state));_cwMemo={};_fmCache=null;};
  const add=(name,kind,C,h)=>{const bad=[];let say='';if(!C){out.push({name,kind,k:null,bad:['no card'],say});return;}
    (h?[[390,h]]:[[390,797],[375,667],[430,932],[320,568]]).forEach(([w,H])=>{const cv=document.createElement('canvas');let c;
      if(h){cv.width=w*2;cv.height=H*2;const x=cv.getContext('2d');x.scale(2,2);x.fillStyle=C.bg;x.fillRect(0,0,w,H);x.translate(0,22);c=_wrPen(x,99,C.ink||'#0c0c0b');C.draw(c);}else c=_wrPaint(cv,C,{own:'x'},w*2,H*2,99,62,84);
      const L=c.log;say=L.map(l=>l.s).join(' ');if(/undefined|NaN|null|Infinity|\[object|&[a-z#0-9]+;/.test(say)||!say.trim())bad.push('words: '+say.slice(0,300));if(/\. ?\.|,\.|\s\s/.test(say))bad.push('punctuation: '+say.slice(0,300));
      L.filter(l=>!l.free&&l.s.trim()).forEach((l,i,A)=>{if(l.l<17||l.r>373)bad.push(`off the side: "${l.s}" ${Math.round(l.l)} to ${Math.round(l.r)}`);if(l.b>(h?h-28:619)||l.t<-2)bad.push(`too high or low: "${l.s}" ${Math.round(l.b)}`);if(l.z<10)bad.push(`tiny: "${l.s}" ${l.z}`);
        A.slice(i+1).forEach(q=>{if(l.l<q.r-1&&q.l<l.r-1&&l.t<q.b-1&&q.t<l.b-1)bad.push(`"${l.s}" over "${q.s}"`);});});});
    window._G=window._G||[];_G.push([name,C,h||0]);out.push({name,kind,k:C.k||kind,bad:[...new Set(bad)],say,big:!!C.big,mini:C.mini||null});};
  const run=(o,ds=td)=>{const t=parseTimeToSecs(o.time),r={date:ds,km:o.km,time:o.time,effort:o.effort,hr:o.hr||0,startTime:'09:00',ts:+new Date(ds+'T09:00'),loggedAt:Date.now(),note:o.note||''};saveRunData([...loadRunData(),r]);const L=loadRunData();return runCard(L[L.length-1]);};
  const pace=(type,d,km)=>{const s=Math.round((getRunTargetSpk(type)+d)*km);return`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;};
  // Runs
  [['hot','hot','Easy',-45,6.9],['slow','slow','Easy',55,6],['easy','easy','Easy',4,6.2],['recovery','easy','Recovery',2,5],['nailed','nailed','Tempo',2,7],['keen','keen','Tempo',-16,7],['short','short','Intervals',20,8],['long','long','Long Run',8,14]].forEach(([n,k,e,d,km])=>{add('run-'+n,k,run({km,time:pace(e==='Long Run'?'Long':e,d,km),effort:e,hr:0}));back();});
  add('run-retag','retag',run({km:7,time:pace('Easy',0,7),effort:'Tempo'}));back();
  add('run-parkrun','bank',run({km:5,time:'31:00',effort:'Hills'})||null);back();
  add('run-longest','long',run({km:44.3,time:'4:52:10',effort:'Long Run'}));back();
  add('run-longest8','long',run({km:29.1,time:'3:05:00',effort:'Long Run'}));back();
  {const M=loadMorningData();M[td]={...M[td],sleep:41};saveMorningData(M);add('run-night','night',run({km:6,time:pace('Easy',20,6),effort:'Easy',hr:172}));back();}
  add('run-pb-bar','pb',run({km:10.05,time:'44:40',effort:'Tempo'}));back();
  {const b=getRunPBs()['5k'][0];add('run-pb','pb',run({km:5,time:fmtDurationFromSecs(Math.round(b.secs)-2),effort:'Tempo'}));back();}
  saveRunData([]);add('run-first','pb',run({km:5.1,time:'33:12',effort:'Easy'}));back();
  saveRunData([]);add('run-first-short','',run({km:3,time:'21:00',effort:'Easy'}));back();
  add('run-race','ticket',run({km:10,time:'49:12',effort:'Race',note:'Christmas 10K'}));back();
  // Gym
  const pr=(sets,name)=>{const ex=[].concat(sets).map((s,i)=>({name:s.n,sets:[{weight:String(s.w||''),reps:String(s.r)}]}));const{prs}=detectSessionPRs(ex);if(!prs.length)return null;saveGymData([...loadGymData(),{date:td,type:'Push',exercises:ex,ts:Date.now()}]);return gymPrCard(prs);};
  const old=(n,W,r=5)=>{const G=loadGymData();W.forEach((w,i)=>G.unshift({date:`2026-0${i%6+2}-1${i%9}`,type:'Push',ts:1,exercises:[{name:n,sets:[{weight:w?String(w):'',reps:String(r+(w?0:i))}]}]}));saveGymData(G);};
  old('Bench press',[75,80,85]);add('gym-heavy','pr',pr({n:'Bench press',w:90,r:5}));back();
  old('Deadlift',[180,200,240]);add('gym-very-heavy','pr',pr({n:'Deadlift',w:262.5,r:1}));back();
  old('Dumbbell bench press',[22,24,26]);add('gym-dumbbells','pr',pr({n:'Dumbbell bench press',w:28,r:8}));back();
  old('Lat pulldown',[50,55,55,60]);add('gym-machine','pr',pr({n:'Lat pulldown',w:65,r:10}));back();
  old('Bench press',[80,80],3);add('gym-best-set','pr',pr({n:'Bench press',w:77.5,r:12}));back();
  old('Pull-up',[0,0,0],6);add('gym-reps','pr',pr({n:'Pull-up',r:12}));back();
  old('Bench press',[75,80]);old('Deadlift',[100,110]);old('Dumbbell bench press',[22,24]);old('Lat pulldown',[50,55]);add('gym-four','pr',pr([{n:'Bench press',w:82.5,r:5},{n:'Deadlift',w:120,r:5},{n:'Dumbbell bench press',w:26,r:8},{n:'Lat pulldown',w:57.5,r:10}]));back();
  // Mornings
  const T=[['go',{sleep:92,hrv:72,rhr:47,feel:5,tags:[]}],['ready',{sleep:74,hrv:62,rhr:50,feel:3,tags:[]}],['pace',{sleep:58,hrv:57,rhr:53,feel:3,tags:[]}],['recover',{sleep:38,hrv:41,rhr:62,feel:1,tags:['ill']}]];
  const free=()=>{saveRunData(loadRunData().filter(r=>r.date!==td));_cwMemo={};};
  T.forEach(([k,m])=>{free();const M=loadMorningData();M[td]=m;saveMorningData(M);_cwMemo={};const r=computeReadiness(td);let chg=null;add('morning-'+k,'morning',morningCard(r,null));out[out.length-1].state=r.state.key;out[out.length-1].score=r.score;back();});
  {free();const M=loadMorningData();M[td]=T[3][1];saveMorningData(M);const r=computeReadiness(td);add('morning-moved','morning',morningCard(r,{v:'easy',was:'medium-long run',to:2}));add('morning-dropped','morning',morningCard({...r,m:{...r.m,tags:[]}},{v:'easy',was:'long run',to:null}));back();}
  [1,100].forEach(v=>add('morning-'+v,'morning',morningCard({ds:td,score:v,state:rdState(v),m:{sleep:v,tags:[]},driver:"HRV low last night, and its 7-day trend is under your normal"},null)));
  // Months
  [[10,'nov'],[11,'dec'],[7,'aug']].forEach(([m,n])=>monthCards(2026,m).forEach(C=>add(`${n}-${C.k}`,C.k,C)));
  // Races
  const race=(o,days)=>({name:'Spring Half',km:21.1,goalTime:'1:50:00',start:'10:00',date:dk(addDays(today(),days)),...o});
  add('race-booked','ticket',raceBookedCard(race({},78)));add('race-booked-long','ticket',raceBookedCard(race({name:'The Great Manchester Autumn Marathon Weekend',km:42.2,goalTime:'2:59:59'},211)));add('race-booked-bare','ticket',raceBookedCard(race({name:'',goalTime:'',start:'',km:10},1)));add('race-booked-easy','ticket',raceBookedCard(race({goalTime:'2:20:00'},20)));
  add('race-day','raceday',raceDayCard(race({},0)));add('race-day-tight','raceday',raceDayCard(race({goalTime:'1:40:00'},0)));add('race-day-bare','raceday',raceDayCard(race({name:'',goalTime:'',start:''},0)));
  [['under','1:48:37'],['over','1:56:10'],['close','1:50:20'],['on','1:50:00']].forEach(([n,t])=>{const r=race({},0);state.race=r;state.raceResults={[td]:{pacing:n==='under'?'strong':''}};saveRunData([...loadRunData(),{date:td,km:21.1,time:t,effort:'Race',loggedAt:Date.now(),ts:Date.now()}]);const L=loadRunData();add('race-'+n,'ticket',runCard(L[L.length-1]));back();});
  {const C=WR_CARDS.find(q=>q.k==='races'),R=_raceWall();add('race-wall','races',{...C,draw:c=>C.draw(c,{races:R})});}
  ['plat','diamond','gold'].forEach(q=>{const t=getTrophies().find(t=>t.tier===q);add('trophy-'+q,'trophy',trophyCard({...t,earned:td}));});
  // Headlines
  [['all',_thOverview],['run',_thRun],['gym',_thGym],['well',_thWell],['medal',_thMedal]].forEach(([n,f])=>{const C=f();add('head-'+n,'',C,C&&C.h);});
  saveRunData(loadRunData().filter(r=>r.date<'2026-11-20'||r.km>9));_fmCache=null;{const C=_thOverview();add('head-eased','',C,C&&C.h);}back();
  back();return out;};
module.exports={gallery,seed,FULL};
if(require.main===module)(async()=>{await new Promise(r=>srv.listen(0,r));const url=`http://localhost:${srv.address().port}/`,b=await chromium.launch();
  const open=async(at,o,more={})=>{const c=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:shots?2:1,serviceWorkers:'block',colorScheme:'light',reducedMotion:'reduce',acceptDownloads:true,...more});await c.route(/^https?:\/\/(?!localhost)/,r=>r.abort());const p=await c.newPage();p.setDefaultTimeout(9000);p.on('pageerror',e=>ok(false,'error: '+e.message));
    p.at=async t=>{await p.evaluate(()=>window._flushState&&_flushState()).catch(()=>{});await p.clock.setFixedTime(new Date(t));await p.goto(url);await p.waitForTimeout(150);await p.calm();};
    p.calm=()=>p.evaluate(()=>{document.querySelectorAll('.gfx').forEach(e=>e.remove());if(typeof _gfxOn!=='undefined'){_gfxOn=null;_gfxQ=[];}});
    p.shot=async n=>{if(shots){await p.calm();await p.waitForTimeout(250);await p.screenshot({path:path.join(shots,n+'.png')});}};
    p.card=()=>p.evaluate(()=>_wr&&!_wr.busy&&_wr.list?_wr.list[_wr.i].k:null);p.says=()=>p.evaluate(()=>_wr.pen.log.map(l=>l.s).join(' '));
    p.up=async()=>{await p.waitForSelector('#wr',{timeout:4000}).catch(()=>{});await p.waitForTimeout(80);return p.card();};
    p.log=async()=>{await p.evaluate(()=>showPage('today'));await p.locator('#nav-train').click();await p.locator('#train-picker-modal .ql-tile').first().click();await p.waitForTimeout(350);};
    p.run=async(km,time,eff,hr)=>{await p.locator('#run-km').fill(String(km));await p.locator('#run-time').fill(time);await p.locator('#eff-'+eff.replace(' ','-')).click();await p.locator('#run-hr').fill(String(hr||142));await p.locator('#run-starttime').fill('09:10');await p.getByRole('button',{name:'Save run'}).click();};
    await p.at(at);if(o.garmin)await p.evaluate(()=>saveGarminCfg({...garminCfg(),on:true,url:'https://example.invalid',pw:'x'}));await p.evaluate(`(${seed})(${JSON.stringify(o)})`);await p.evaluate(()=>{_markCelebrated(GM_ERA_KEY);state.wrShut='2026 so far';saveState();});await p.at(at);return p;};
  const jobs=[];
  jobs.push(async()=>{const p=await open('2026-12-26T15:00:00',FULL);await p.evaluate(()=>Promise.all(['800 40px','700 40px'].map(f=>document.fonts.load(`${f} "Barlow Condensed"`))));
    const G=await p.evaluate(gallery);G.forEach(g=>{g.bad.forEach(m=>ok(false,`${g.name}: ${m}`));ok(!g.kind||g.k===g.kind,`${g.name}: came out as ${g.k}`);});
    ok(new Set(G.filter(g=>g.state).map(g=>g.state)).size===4,'mornings: '+G.filter(g=>g.state).map(g=>g.state+' '+g.score));
    // The card and the debrief under it are two readings of one run: they must never disagree, whatever the pace
    const odd=await p.evaluate(()=>{const S={hot:['Ran a bit hot'],slow:['Properly easy'],easy:['Nicely controlled'],nailed:['On target'],keen:['Quicker than target'],short:['Short of target pace'],retag:['Paced like an easy run'],long:['Long and steady','Long run, well judged']},bad=[],R=loadRunData(),td=dk(today()),n={};
      for(const e of['Easy','Recovery','Long Run','Tempo','Intervals'])for(const km of[5.13,8.37])for(let q=-40;q<=45;q++){const t=getRunTargetSpk(e==='Long Run'?'Long':e),r={date:td,km,time:fmtDurationFromSecs(Math.round((t+q)*km)),effort:e,hr:0,startTime:'09:00',ts:+new Date(td+'T09:00'),loggedAt:1};saveRunData([...R.filter(x=>x.date!==td),r]);const L=loadRunData(),C=runCard(L[L.length-1]),D=getRunDebrief(L[L.length-1]);n[C.k]=(n[C.k]||0)+1;if(S[C.k]&&!S[C.k].includes(D.head))bad.push(`${e} ${km} km ${r.time}: card ${C.k}, debrief "${D.head}"`);}saveRunData(R);return{bad:bad.slice(0,6),n};});
    odd.bad.forEach(m=>ok(false,m));ok(['hot','slow','easy','nailed','keen','short','retag','long'].every(k=>odd.n[k]),'the sweep missed a verdict: '+JSON.stringify(odd.n));
    if(shots){const n=await p.evaluate(()=>_G.length);for(let i=0;i<n;i++){const nm=await p.evaluate(i=>{const[n,C,h]=_G[i];let e=document.getElementById('gg');if(!e){e=document.createElement('canvas');e.id='gg';e.style.cssText='position:fixed;left:0;top:0;z-index:9999';document.body.appendChild(e);}
      if(h){e.width=780;e.height=h*2;const x=e.getContext('2d');x.setTransform(2,0,0,2,0,0);x.fillStyle=C.bg;x.fillRect(0,0,390,h);x.translate(0,22);C.draw(_wrPen(x,99,C.ink||'#0c0c0b'));}else _wrPaint(e,C,{own:'26 December 2026'},780,1588,99,40,60,true);e.style.width='390px';return n;},i);await p.locator('#gg').screenshot({path:path.join(shots,`card-${String(i).padStart(2,'0')}-${nm}.png`)});}}
    if(process.env.SAY)G.forEach(g=>console.log(g.name.padEnd(20),g.big?'BIG':'   ',g.say));await p.context().close();});
  const has=(p,s)=>p.locator(s).count();
  jobs.push(async()=>{ // Runs: an ordinary one stays small; a big one gets the screen, then what's next on the plan
    const p=await open('2026-12-26T15:00:00',FULL);await p.evaluate(()=>{const td=dk(today());saveRunData(loadRunData().filter(r=>r.date!==td));state.workoutPlan=null;_todayRunInfo=()=>null;});
    await p.log();await p.run(6.2,'40:36','Easy');await p.waitForTimeout(1500);ok(!await has(p,'#wr'),'an ordinary run took over the screen');const strip=p.locator('#run-after .mo-strip');ok(/Easy, done right[\s\S]*6:33/.test(await strip.innerText()),'the strip: '+await strip.innerText());
    ok(await has(p,'#run-after .chart-card'),'the debrief has gone');const y=await p.evaluate(()=>Math.round(document.getElementById('run-after').getBoundingClientRect().top));ok(y>=0&&y<60,'the strip is not at the top: '+y);await p.shot('log-ordinary');
    await strip.click();ok(await p.up()==='easy','the strip should open its card');await p.shot('run-card');ok(await has(p,'.wr-foot .wr-lk')===1,'no Share on a run card');await p.locator('.wr-go').click();ok(!await has(p,'#wr'),'Done did nothing');await strip.click();await p.up();await p.locator('.wr-tl button').click();ok(!await has(p,'#wr'),'the × did not close it');
    // A quick one the same afternoon: Under 45
    await p.evaluate(()=>{_afterRunGymPrompt=()=>{window._asked=(window._asked||0)+1;};});await p.log();await p.run(10.05,'44:40','Tempo',168);ok(await p.up()==='pb','a PB should take the screen: '+await p.card());ok(await p.evaluate(()=>!window._asked),'the next job asked over the card');
    await p.mouse.click(300,400);ok(await has(p,'#wr')===1,'a stray tap closed it');await p.waitForTimeout(600);await p.shot('run-pb');const dl=p.waitForEvent('download');await p.getByRole('button',{name:'Share'}).click();const png=fs.readFileSync(await(await dl).path());ok(png.readUInt32BE(16)===1080&&png.readUInt32BE(20)===1920,'the shared picture is the wrong size');if(shots)fs.writeFileSync(path.join(shots,'shared.png'),png);
    await p.mouse.click(300,400);ok(await p.card()==='trophy'&&/Sub-45 10K/.test(await p.says()),'then the trophy it won: '+await p.card());await p.waitForTimeout(100);await p.shot('run-trophy');await p.mouse.click(300,400);ok(!await has(p,'#wr'),'a tap should close it');await p.waitForTimeout(500);ok(await p.evaluate(()=>window._asked)===1,'what comes next was never asked');
    ok(!await has(p,'#run-after .mo-strip')&&/New 10K PB/.test(await p.locator('.pb-banner').innerText()),'the PB banner');await p.locator('.pb-banner button').click();ok(await p.up()==='pb','See the card');await p.keyboard.press('Escape');
    // An old one typed in late doesn't make a fuss
    await p.evaluate(()=>{_runLogDate='2026-12-01';renderRunSection();});await p.run(48,'5:10:00','Long Run');await p.waitForTimeout(1200);ok(!await has(p,'#wr'),'a run from weeks ago took over the screen');await p.context().close();});
  jobs.push(async()=>{ // The gym: a PR, then the question that always came after it
    const p=await open('2026-12-26T15:00:00',FULL);const lift=async(w,r,e)=>{await p.evaluate(([w,r,e])=>{showPage('train');switchTrainTab('gym');gymDraft={type:'Push',superset:false,startedAt:Date.now()-3e6,exercises:[{name:'Bench Press',sets:[{weight:String(w),reps:String(r)}]}]};saveGymSession(e);},[w,r,e]);};
    await lift(150,5);ok(await p.up()==='pr','a PR should get a card: '+await p.card());ok(/150 kg/.test(await p.says())&&/Up /.test(await p.says()),'the PR card: '+await p.says());ok(!await has(p,'#gym-effort-modal.open'),'the effort question is on top of the card');await p.waitForTimeout(650);await p.mouse.click(300,400);ok(await has(p,'#wr')===1,'a tap lost the PR card for good');await p.shot('gym-pr');
    await p.locator('.wr-go').click();await p.waitForTimeout(500);ok(await has(p,'#gym-effort-modal.open')===1,'the effort question never came');await p.evaluate(()=>closeModal('gym-effort-modal'));
    await lift(40,5,'Easy');await p.waitForTimeout(900);ok(!await has(p,'#wr'),'a card with no PR');ok(await p.evaluate(()=>loadGymData().filter(s=>s.date===dk(today())).length)===2,'a session went missing');await p.context().close();});
  jobs.push(async()=>{ // The morning, on an ordinary day and on race day
    const p=await open('2026-12-23T07:10:00',FULL);const check=async()=>{await p.evaluate(()=>{showPage('today');openMorningModal();_checkin.sleep=88;_checkin.hrv=70;_checkin.rhr=48;_checkin.feel=4;});await p.waitForTimeout(100);await p.evaluate(()=>saveMorningCheckin());};
    await check();ok(await p.up()==='morning','no morning card: '+await p.card());ok(!await p.locator('.toast').filter({visible:true}).count()&&!await has(p,'.wr-foot .wr-lk'),'the old toast, or a Share button, on the morning card');ok(/Wed 23 Dec/.test(await p.locator('.wr-foot').innerText()),'the date');await p.shot('morning');await p.getByRole('button',{name:'Right then'}).click();ok(!await has(p,'#wr'),'Right then did nothing');
    ok(/Readiness/i.test(await p.locator('#today-rings').innerText()),'the readiness ring has gone from Today: '+await p.locator('#today-rings').innerText());
    await p.evaluate(()=>{state.race={name:'Christmas Half',km:21.1,goalTime:'1:55:00',start:'10:30',date:dk(today())};saveState();});await check();ok(await p.up()==='morning','race day starts with the morning');await p.locator('.wr-go').click();ok(await p.card()==='raceday','then the race: '+await p.card());ok(/Christmas Half, 10:30/.test(await p.says()),'race day: '+await p.says());await p.waitForTimeout(100);await p.shot('raceday');await p.locator('.wr-go').click();ok(!await has(p,'#wr'),'Off you go did nothing');
    await p.evaluate(()=>showPage('today'));ok(await has(p,'#race-mode .mo-strip.tick')===1&&/Breakfast/.test(await p.locator('#race-mode').innerText()),'the race plan should still be under the ticket');await p.shot('today-raceday');await p.context().close();});
  jobs.push(async()=>{ // A race: booked, changed, a week away, run
    const p=await open('2026-12-23T12:00:00',FULL);const add=async(which,date,goal)=>{await p.evaluate(([w,d,g])=>{openRaceModal(w);document.getElementById('race-name-input').value='New Year 10K';document.getElementById('race-date-input').value=d;setRaceDist('10');document.getElementById('race-time-input').value=g;saveRace();},[which,date,goal]);};
    await add('main','2026-12-27','50:00');ok(await p.up()==='ticket'&&/It's booked/.test(await p.says())&&/4 days to go/.test(await p.says()),'booked: '+await p.card());await p.shot('race-booked');await p.locator('.wr-go').click();
    await add('main','2026-12-27','51:00');await p.waitForTimeout(700);ok(!await has(p,'#wr'),'a ticket for changing the goal');
    await p.evaluate(()=>showPage('today'));const s=p.locator('#race-mode .mo-strip.tick');ok(/New Year 10K[\s\S]*4/.test(await s.innerText()),'the ticket on Today');ok(/checklist/i.test(await p.locator('#race-mode').innerText())&&/Race plan/.test(await p.locator('#race-mode').innerText()),'the race plan has gone');await p.shot('today-raceweek');await s.click();ok(await p.up()==='ticket','the ticket should open');await p.keyboard.press('Escape');
    await p.at('2026-12-27T14:00:00');await p.evaluate(()=>{openRaceResult('2026-12-27');document.getElementById('rr-time').value='49:12';pickRacePacing('strong');saveRaceResult();});ok(await p.up()==='ticket'&&/1:48 to spare/.test(await p.says())&&/Finished/.test(await p.says()),'the result: '+await p.says());await p.locator('.wr-go').click();
    const rep=p.locator('#race-mode');ok(/Race debrief/i.test(await rep.innerText()),'the debrief has gone');await rep.getByRole('button',{name:'Your ticket'}).click();ok(await p.up()==='ticket','the ticket from the debrief');await p.keyboard.press('Escape');
    await p.evaluate(()=>showPage('me'));await p.getByRole('button',{name:'Your race wall'}).click();ok(await p.up()==='race-wall'&&/Two start lines/.test(await p.says()),'the wall');await p.shot('race-wall');await p.keyboard.press('Escape');await p.context().close();});
  jobs.push(async()=>{ // The month: from the 1st, beside the review
    const p=await open('2027-01-02T09:00:00',{...FULL,to:'2026-12-31'});await p.evaluate(()=>showPage('today'));const w=p.locator('#month-review-wrap');ok(/Month in review/i.test(await w.innerText())&&/km/.test(await w.innerText()),'the review');await w.scrollIntoViewIfNeeded();await p.shot('today-month');await w.locator('.mo-strip').click();ok(await p.up()==='month-cover','the cover');
    const seen=[];for(let i=0;i<9&&await has(p,'#wr');i++){seen.push(await p.card());await p.locator('.wr-go').click();await p.waitForTimeout(60);}ok(seen.length>=5&&seen[1]==='month-ran'&&seen[seen.length-1]==='month-who'&&!await has(p,'#wr'),'the month: '+seen);ok(/Your December/.test(await w.innerText()),'no way back in');
    await w.getByRole('button',{name:/Done/}).click();ok(!(await w.innerText()),'Done did nothing');await p.evaluate(()=>{showPage('trends');switchTrendsTab('overview');});await p.locator('.wr-hist-row').filter({hasText:'November 2026'}).click();await p.locator('.mo-strip.month').click();ok(await p.up()==='month-cover'&&/November/.test(await p.says()),'November from Trends');await p.keyboard.press('Escape');await p.context().close();});
  jobs.push(async()=>{ // Trends and Me: a headline on top, and everything that was there under it
    const p=await open('2026-12-26T15:00:00',FULL);for(const[t,k,under]of[['overview','all',/Last 4 weeks[\s\S]*Monthly reviews/i],['running','run',/Race predictions/i],['gym','gym',/Last 4 weeks[\s\S]*Session frequency/i],['wellness','well',/Recovery[\s\S]*Readiness & recovery/i]]){
      await p.evaluate(t=>{showPage('trends');switchTrendsTab(t);scrollTo(0,0);},t);await p.waitForTimeout(250);const c=p.locator(`#trends-content canvas[data-th=${k}]`);ok(await c.count()===1&&(await c.getAttribute('aria-label')).length>30&&await c.evaluate(e=>e.width>300&&!e.previousElementSibling),`${t}: no headline`);ok(under.test(await p.locator('#trends-content').innerText()),`${t}: something under the headline has gone`);await p.shot('trends-'+t);}
    await p.evaluate(()=>{showPage('me');meSetTab('overview');});await p.waitForTimeout(250);ok(await p.evaluate(()=>{const c=document.querySelector('canvas[data-th=medal]');return c&&c.nextElementSibling.id==='trophy-cabinet';}),'the medal should sit above the cabinet');await p.locator('canvas[data-th=medal]').scrollIntoViewIfNeeded();await p.shot('me-medal');await p.locator('canvas[data-th=medal]').click();ok(await p.up()==='trophy','the medal should open');await p.keyboard.press('Escape');
    await p.locator('#trophy-cabinet .tc-chip').filter({hasText:'All'}).click();await p.locator('#trophy-cabinet .tc-medal').first().click();await p.getByRole('button',{name:'See it as a card'}).click();ok(await p.up()==='trophy','a trophy as a card');await p.context().close();});
  jobs.push(async()=>{ // Moving, and in turn: a goal celebration waits for the card, and the card waits for a sheet
    const p=await open('2026-12-26T15:00:00',FULL,{reducedMotion:'no-preference'});await p.calm();await p.evaluate(()=>{openModal('session-detail-modal');openRunCard(dk(today()));});await p.waitForTimeout(900);ok(!await has(p,'#wr'),'a card on top of an open sheet');await p.evaluate(()=>closeModal('session-detail-modal'));ok(await p.up(),'the card never came');
    await p.evaluate(()=>_gfxPlay([{k:'slam',u:100,label:'x'}]));await p.waitForTimeout(500);ok(!await has(p,'.gfx'),'a celebration on top of the card');await p.keyboard.press('Escape');await p.waitForTimeout(1300);ok(await has(p,'.gfx')===1,'the celebration got lost');await p.context().close();});
  jobs.push(async()=>{ // Nothing logged: no headline, no medal, and a first check-in still works
    const p=await open('2026-12-26T08:00:00',{});for(const t of['overview','running','gym','wellness']){await p.evaluate(t=>{showPage('trends');switchTrendsTab(t);},t);ok(!await has(p,'canvas[data-th]'),t+': a headline about nothing');}await p.evaluate(()=>showPage('me'));ok(!await has(p,'canvas[data-th]'),'a medal for nothing');
    await p.evaluate(()=>{showPage('today');openMorningModal();_checkin.sleep=80;_checkin.feel=4;saveMorningCheckin();});await p.waitForTimeout(700);ok(await p.card()==='morning'||await has(p,'.toast.show'),'a first check-in says nothing');await p.context().close();});
  const only=process.env.ONLY;await Promise.all(jobs.filter((j,i)=>!only||only.split(',').includes(String(i))).map(j=>j().catch(e=>ok(false,String(e.stack||e.message).split('\n').filter(l=>/Error|waiting for (loc|get)|intercepts|moments\.js/.test(l)).slice(0,5).join(' ')))));
  await b.close();srv.close();console.log(bad?`${bad} problem${bad===1?'':'s'}`:'all good');process.exitCode=bad?1:0;
})();
