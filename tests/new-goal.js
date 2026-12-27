// "Train for a race" on a phone that never went through set-up (the owner's): the sheet, the preview,
// waiting for the start, the race moving or going, stopping, and handing back to the year goal.
//   node tests/new-goal.js         must print "all good"      (--shots DIR saves the screens)
// Needs Playwright with Chromium.
const {chromium}=require('playwright');const http=require('http'),fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..'),si=process.argv.indexOf('--shots'),shots=si>0?process.argv[si+1]:null,port=9400+Math.floor(Math.random()*90);
const srv=http.createServer((q,s)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p.endsWith('/'))p+='index.html';
  fs.readFile(path.join(root,p),(e,d)=>{if(e){s.writeHead(404);return s.end();}s.writeHead(200,{'Content-Type':{'.html':'text/html','.js':'text/javascript','.woff2':'font/woff2'}[path.extname(p)]||'application/octet-stream'});s.end(d);});}).listen(port);
let bad=0;const ok=(c,m)=>{if(!c){bad++;console.log('  ✗',m);}};
// 45 to 50 km a week, a half on 6 December in 1:44:20, a marathon in May, a 2026 year goal nearly done
function seed(){
  const runs=[],f=s=>fmtDurationFromSecs(Math.round(s));
  for(let w=1;w<=16;w++)[[1,10,'Easy',375],[3,9,'Tempo',318],[5,6,'Easy',380],[6,w===2?0:w%3?20:22,'Long Run',380]].forEach(([d,km,e,p])=>{if(!km)return;const ds=dk(addDays(getMonday(today()),-7*w+d));runs.push({date:ds,km,time:f(km*p),effort:e,note:'',hr:e==='Tempo'?166:146,ts:+new Date(ds+'T07:00'),loggedAt:+new Date(ds+'T09:00')});});
  runs.push({date:'2026-12-06',km:21.1,time:'1:44:20',effort:'Race',note:'',hr:170,ts:+new Date('2026-12-06T09:00'),loggedAt:1},{date:'2026-05-17',km:42.2,time:'4:07:30',effort:'Race',note:'',hr:162,ts:+new Date('2026-05-17T09:00'),loggedAt:1});
  runs.sort((a,b)=>a.date.localeCompare(b.date));saveRunData(runs);
  state.userName='Owner';state.planMode='coach';state.race={name:'Manchester Marathon',date:'2027-04-18',km:42.2,goalTime:'3:40:00',priority:'A'};
  state.yearRunGoal={year:2026,targetKm:1610,startRemaining:60,startedAt:+new Date('2026-12-14T08:00'),runsPerWeek:5,capMode:'stretch'};_flushState();
}
const plan=()=>JSON.stringify([0,1].map(i=>{const w=getCalendarWeek(i);return w&&w.days.map(d=>[d.ds,d.planned.map(s=>[s.type,s.km,s.title,s.desc,s.why])]);}));
(async()=>{
  const b=await chromium.launch();
  const open=async day=>{const c=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:shots?2:1,colorScheme:'dark',serviceWorkers:'block'});await c.route(/^https?:\/\/(?!localhost)/,r=>r.abort());const p=await c.newPage();p.setDefaultTimeout(12000);
    p.on('pageerror',e=>ok(false,'error: '+e.message));p.on('dialog',d=>d.accept());
    p.at=async d=>{await p.clock.setFixedTime(new Date(d+'T07:30:00'));await p.reload();await p.waitForTimeout(120);await p.evaluate(()=>{state.mornPlan=dk(today());renderToday();});};   // (the morning card has its own test)
    p.txt=q=>p.evaluate(q=>{const e=document.querySelector(q);return e&&!e.hidden?e.innerText:'';},q);
    p.tap=t=>p.locator('#setup button',{hasText:t}).first().click();
    p.shot=async(n,q)=>{if(!shots)return;if(q==='#setup')await p.evaluate(()=>{const s=document.getElementById('setup');s.style.cssText='position:static;height:auto;overflow:visible';document.querySelectorAll('body>*:not(#setup)').forEach(e=>{e.dataset.d=e.style.display;e.style.display='none';});});
      await p.locator(q).screenshot({path:path.join(shots,n+'.png')});if(q==='#setup')await p.evaluate(()=>{document.getElementById('setup').style.cssText='';document.querySelectorAll('body>*:not(#setup)').forEach(e=>e.style.display=e.dataset.d);});};
    await p.clock.setFixedTime(new Date(day+'T07:30:00'));await p.goto(`http://localhost:${port}/index.html`);await p.waitForTimeout(150);await p.evaluate(seed);await p.at(day);return p;};
  const st=p=>p.evaluate(()=>{const c=JSON.parse(JSON.stringify(state));['todayPlan','decPlan','mealSnap','gx'].forEach(k=>delete c[k]);return JSON.stringify(c);});
  const longs=p=>p.evaluate(()=>activeGoal().W.list.map(x=>x.spec.long).filter(Boolean));
  const start=async p=>{await p.locator('.pl-tr, #page-today .gp-go').first().click();await p.tap('See the plan');await p.tap('Start');};
  const main=async()=>{
    console.log('December: look, wait, start');const p=await open('2026-12-21'),was=await p.evaluate(plan),s0=await st(p);
    ok(!(await p.txt('#goal-plan-wrap')),'a second plan offered while one is running');ok(/takes over from this plan/i.test(await p.txt('.pl-tr')),'the line should say what it does');
    await p.locator('.pl-tr').click();const sh=await p.txt('#setup');
    ok(/15 weeks to race day/.test(sh)&&/Until Monday 4 January/.test(sh)&&/1,610 km plan carries on to 31 December/.test(sh),'should start on 4 January by default: '+sh);
    ok(await p.evaluate(()=>[...document.querySelectorAll('#setup .su-seg .on')].map(e=>e.innerText).join())==='Run it faster,4,No,4 Jan',`defaults: ${await p.evaluate(()=>[...document.querySelectorAll('#setup .su-seg .on')].map(e=>e.innerText).join())}`);await p.shot('g2','#setup');
    await p.tap('Yes, back under 3');ok(/start gently/.test(await p.txt('#setup')),'the injury question says nothing');await p.shot('g2i','#setup');await p.tap('See the plan');ok(/Gentler, after your injury/.test(await p.txt('#setup')),'preview should be gentler');
    await p.evaluate(()=>_suSet&&(document.getElementById('setup').hidden=true));await p.evaluate(()=>openGoalSheet());
    await p.tap('See the plan');const pv=await p.txt('#setup');await p.shot('g3','#setup');
    ok(/Starts on Monday 4 January/.test(pv)&&/22 to 32 km/.test(pv),'preview: '+pv.slice(0,300));ok(/YOUR PACES/i.test(pv)&&/1:44:20/.test(pv)&&/goal pace/i.test(pv),'preview has no paces from the half');ok(!/undefined|NaN|told us/.test(pv),'odd words in the preview');
    ok(await st(p)===s0,'looking changed something');ok(await p.evaluate(plan)===was,'looking changed this week');
    await p.tap('Start it on');ok(await p.evaluate(()=>document.getElementById('setup').hidden),'still open after starting');
    ok(/Starts on Monday 4 January/.test(await p.txt('#goal-plan-wrap')),'no waiting card');ok(await p.evaluate(plan)===was,'starting later changed this week');
    ok(await p.evaluate(()=>!state.pace&&activeGoal().kind==='year'),'the year goal should still be in charge');
    await p.at('2026-12-31');ok(await p.evaluate(()=>activeGoal().kind)==='year','31 December should still be the year goal');
    await p.at('2027-01-02');{const t=await p.txt('#page-today');ok(!/undefined|NaN/.test(t),'odd words on 2 January');ok(!/behind,|off goal|What's next/i.test(t)&&/Nothing's planned until then/.test(t)&&/A distance for 2027 too/i.test(t),'2 January, waiting: '+t.slice(-700));}
    await p.at('2027-01-04');const L=await longs(p);
    ok(await p.evaluate(()=>isRacePlan()&&!state.racePlan.wait&&state.pace&&state.pace.kind==='effort'),'should have started with paces: '+await p.evaluate(()=>JSON.stringify([state.racePlan,state.pace])));
    ok(L.join(' ')==='22 24 26 28 30 22 32 22 32 24 22 32 21 16'||L[0]>=18&&Math.max(...L)===32,'long runs '+L.join(' '));console.log('  long runs',L.join(' '),'| fitness',await p.evaluate(()=>state.pace.v));
    ok(!(await p.txt('#goal-plan-wrap')),'the card should have gone');{const t=await p.txt('#page-today');ok(/week 1 of 15 · 104 days to go/.test(t)&&!/behind,|off goal/i.test(t),'the old race box is still there');}
    await p.evaluate(()=>startYearGoal(1700));await p.at('2027-01-05');const yc=await p.txt('#year-goal-wrap');ok(/plan is in charge until/.test(yc)&&/km a week/.test(yc),'year card: '+yc);console.log('  '+yc.replace(/\n+/g,' | '));await p.shot('g5','#year-goal-wrap');
    await p.locator('button',{hasText:'The whole plan, and why'}).click();ok(/YOUR PLAN/i.test(await p.txt('#setup'))&&/THIS WEEK/i.test(await p.txt('#setup')),'the plan page');await p.tap('Close');
    await p.at('2027-05-12');ok(await p.evaluate(()=>!state.racePlan&&!state.pace&&activeGoal().kind==='year'),'should hand back after recovery');await p.context().close();};
  // Christmas: trained through, or two weeks on the sofa. Neither should start the plan far from the preview
  const xmas=async()=>{
    for(const quiet of[false,true]){const p=await open('2026-12-21');await start(p);
      if(!quiet)await p.evaluate(()=>{const r=loadRunData();for(let w=0;w<2;w++)[[1,10],[3,9],[5,6],[6,22]].forEach(([d,km])=>{const ds=dk(addDays(new Date('2026-12-21T12:00'),7*w+d));r.push({date:ds,km,time:fmtDurationFromSecs(km*380),effort:km>20?'Long Run':'Easy',note:'',loggedAt:+new Date(ds+'T09:00')});});saveRunData(r);_flushState();});
      await p.at('2027-01-04');const w=await p.evaluate(()=>activeGoal().W.list[0]);console.log(`Christmas ${quiet?'off':'trained'}: week one ${w.target} km, long ${w.spec.long}, easy ${w.spec.easy}, fitness ${await p.evaluate(()=>state.pace.v)}`);
      ok(w.target>=(quiet?40:44)&&w.spec.easy>=6,`week one shrank to ${w.target} km, easy ${w.spec.easy}`);ok(w.spec.long>=20&&w.spec.long<=24,`long run ${w.spec.long}`);if(!quiet)await p.shot('g4','.pl-card');await p.context().close();}};
  const edits=async()=>{
    console.log('Race moved, race gone, stopped');
    let p=await open('2027-01-04');await start(p);await p.at('2027-01-05');ok(await p.evaluate(()=>isRacePlan()),'did not start today');
    await p.evaluate(()=>{state.race.date='2027-04-25';saveState();_flushState();});await p.at('2027-01-06');ok(await p.evaluate(()=>state.racePlan&&state.racePlan.race.date)==='2027-04-25','did not follow its race');
    await p.evaluate(()=>{state.race=null;saveState();_flushState();});await p.at('2027-01-07');ok(await p.evaluate(()=>!state.racePlan),'kept a plan for a race that has gone');await p.context().close();
    p=await open('2026-12-21');const was=await p.evaluate(plan),s0=await st(p);await start(p);await p.locator('#goal-plan-wrap button',{hasText:'See or change'}).click();await p.tap('Stop this plan');
    ok(await p.evaluate(plan)===was,'stopping did not put the weeks back');ok(await st(p)===s0,'stopping left something behind');
    await p.evaluate(()=>openRaceModal('main'));await p.locator('#race-plan-btn').click();await p.waitForTimeout(100);ok(/TRAIN FOR A RACE/i.test(await p.txt('#setup')),'no way in from the race');await p.context().close();};
  // 1 January with nothing picked: one card, both ways to go, and each one works
  const next=async()=>{
    const p=await open('2027-01-01');const c=await p.txt('.nx-card'),t=await p.txt('#page-today');await p.shot('g6','.nx-card');
    ok(/What's next for 2027/i.test(c)&&/1,\d\d\d km|\d+ km in 2026/.test(c)&&/Manchester Marathon is 15 weeks away/.test(c)&&/Run a distance/.test(c)&&/Do both/.test(c),'the card: '+c);
    ok(!/behind,|off goal|Taper starts/i.test(t)&&!(await p.txt('#goal-plan-wrap'))&&!(await p.txt('.pl-card')),'something else is asking too');
    await p.locator('.nx-card .np-pick button').first().click();await p.waitForTimeout(100);ok(await p.evaluate(()=>activeGoal().kind==='year')&&/takes over/i.test(await p.txt('.pl-tr'))&&!(await p.txt('.nx-card')),'the distance did not start');
    await start(p);await p.at('2027-01-04');const y=await p.txt('#page-today');ok(await p.evaluate(()=>isRacePlan())&&/plan is in charge until/.test(y),'both together');
    // Finished with nothing planned after: the card again, without last year's numbers
    await p.evaluate(()=>{delete state.racePlan;delete state.yearRunGoal;state.race=null;_flushState();});await p.at('2027-01-05');const n=await p.txt('.nx-card');ok(/What's next\?/i.test(n)&&/5K to marathon/.test(n)&&!/2026|undefined|NaN/.test(n),'no goal at all: '+n);await p.context().close();};
  // The race-pace bars: nothing drawn for a week with none
  const bars=async()=>{const p=await open('2027-01-04');await start(p);await p.evaluate(()=>openPlanPage());const B=await p.evaluate(()=>{const L=[...document.querySelectorAll('#setup .pch-g>div')];return{n:L.length,drawn:L.filter(d=>d.querySelector('i')).length,small:L.filter(d=>d.querySelector('i')&&d.querySelector('i').offsetHeight<4).length,cap:document.querySelector('#setup .pch-gt').innerText};});ok(B.n>=14&&B.drawn>3&&B.drawn<B.n&&!B.small&&/A gap is a week with none|None until week/.test(B.cap),'race-pace bars '+JSON.stringify(B));await p.context().close();};
  const none=async()=>{
    console.log('No race, and a set-up phone');const p=await open('2026-12-21');await p.evaluate(()=>{state.race=null;saveState();_flushState();});await p.at('2026-12-21');ok(/takes over/i.test(await p.txt('.pl-tr')),'no way in without a race');
    await p.evaluate(()=>openGoalSheet());ok(/Add a race/i.test(await p.txt('#setup')),'the sheet should ask for a race');await p.tap('Cancel');
    await p.evaluate(()=>{state.race={name:'M',date:'2027-04-18',km:42.2,priority:'A'};state.app={v:1,at:1,mods:{},goal:{type:'fitness'},now:{runs:3},hr:false};saveState();_flushState();});await p.at('2026-12-21');ok(!(await p.txt('#goal-plan-wrap')),'a set-up phone should not see it');await p.context().close();};
  await Promise.all([main(),edits(),none(),xmas(),next(),bars()].map(x=>x.catch(e=>ok(false,String(e).slice(0,400)))));
  await b.close();srv.close();console.log(bad?`${bad} problem${bad===1?'':'s'}`:'all good');process.exitCode=bad?1:0;
})();
