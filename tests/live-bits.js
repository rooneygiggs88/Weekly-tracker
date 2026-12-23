// The bank switch, "Not 100%" off switch and exact km (built on main, v317 to v319) next to a race plan.
//   node tests/live-bits.js         must print "all good"
const http=require('http'),fs=require('fs'),path=require('path'),{chromium}=require('playwright');
const root=path.join(__dirname,'..'),port=9850+Math.floor(Math.random()*90);
const srv=http.createServer((q,s)=>{let p=q.url.split('?')[0];if(p.endsWith('/'))p+='index.html';fs.readFile(root+p,(e,d)=>{if(e){s.writeHead(404);return s.end();}s.writeHead(200,{'Content-Type':{'.html':'text/html','.js':'text/javascript','.woff2':'font/woff2'}[path.extname(p)]||'application/octet-stream'});s.end(d);});}).listen(port);
const seed=/function seed\(\)\{[\s\S]*?\n\}/.exec(fs.readFileSync(path.join(__dirname,'new-goal.js'),'utf8'))[0];
let bad=0;const ok=(v,m)=>{if(!v){bad++;console.log('  ✗ '+m);}};
(async()=>{
  const b=await chromium.launch();
  const open=async day=>{const c=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});await c.route(/^https?:\/\/(?!localhost)/,r=>r.abort());const p=await c.newPage();p.errs=[];p.on('pageerror',e=>p.errs.push(e.message));
    p.at=async(d,h='07:30')=>{await p.clock.setFixedTime(new Date(`${d}T${h}:00`));await p.reload();await p.waitForTimeout(100);await p.evaluate(()=>renderToday());};
    p.txt=()=>p.evaluate(()=>{renderToday();return{all:document.getElementById('page-today').innerText,today:document.getElementById('today-plan-cell').innerText,plan:document.getElementById('plan-cal-wrap').innerText,year:document.getElementById('year-goal-wrap').innerText};});
    p.week=()=>p.evaluate(()=>JSON.stringify([0,1,2].map(i=>getCalendarWeek(i).days.map(d=>d.planned.map(s=>[s.type,s.km,s.title])))));
    p.log=km=>p.evaluate(km=>{const ds=dk(today()),R=loadRunData(),s=getCalendarWeek(0).days.find(d=>d.ds===ds).planned[0];const k=km||s.km;R.push({date:ds,km:k,time:fmtDurationFromSecs(Math.round(k*(s&&s.type==='Tempo'?320:375))),effort:s&&s.type==='Tempo'?'Tempo':s&&s.type==='Long'?'Long Run':'Easy',note:'',loggedAt:Date.now(),ts:Date.now()});saveRunData(R);_flushState();},km);
    p.plan=start=>p.evaluate(start=>{state.racePlan={...makeRacePlan(state.race,'faster'),start,runs:4,name:state.race.name};_resetPlanMemos();saveState();_flushState();},start);
    await p.clock.setFixedTime(new Date(day+'T07:30:00'));await p.goto(`http://localhost:${port}/index.html`);await p.waitForTimeout(120);await p.evaluate('('+seed+')()');await p.at(day);return p;};
  const odd=t=>(t.match(/.{0,40}(undefined|NaN|Infinity|\d\.\d{3,}).{0,30}/)||[])[0];
  await Promise.all([
  // The marathon plan started in December, with the 2026 goal and its bank still open
  (async()=>{const p=await open('2026-12-23');await p.plan('2026-12-23');await p.at('2026-12-24');let t=await p.txt();ok(!odd(t.all),'December: '+odd(t.all));
    ok(await p.evaluate(()=>activeGoal().kind)==='race','the plan should be in charge');
    ok(!/Use the bank/.test(t.all),'a bank switch that can\'t change anything is on show');
    const w=await p.week();await p.evaluate(()=>setBankUse(true));ok(await p.week()===w,'the bank changed a race plan');
    await p.at('2027-01-02');t=await p.txt();ok(!odd(t.all)&&await p.evaluate(()=>activeGoal().kind)==='race','into January: '+odd(t.all));ok(!p.errs.length,'errors '+p.errs);console.log('plan started in December, bank open');await p.context().close();})(),
  // Bank in use in December, then the plan starts on 4 January
  (async()=>{const p=await open('2026-12-23');await p.evaluate(()=>setBankUse(true));await p.at('2027-01-04');await p.plan('2027-01-04');const p2=await open('2026-12-23');await p2.at('2027-01-04');await p2.plan('2027-01-04');await p.at('2027-01-05');await p2.at('2027-01-05');
    ok(await p.week()===await p2.week(),'last year\'s bank changed the marathon plan');ok(!p.errs.length,'errors '+p.errs);console.log('bank used, then the marathon plan');await p.context().close();await p2.context().close();})(),
  // Not 100% on a race plan: off from the Plan card, off after a run, off with Reset week; the session question stays
  (async()=>{const p=await open('2027-01-04');await p.plan('2027-01-04');
    for(const d of['2027-01-04','2027-01-11','2027-01-18','2027-01-25'])  // train up to a week with a hard session
      {await p.at(d);await p.evaluate(()=>{const R=loadRunData();getCalendarWeek(0).days.forEach(d=>d.planned.forEach(s=>R.push({date:d.ds,km:s.km,time:fmtDurationFromSecs(Math.round(s.km*375)),effort:s.type==='Long'?'Long Run':s.type==='Tempo'?'Tempo':'Easy',note:'',ts:1,loggedAt:+new Date(d.ds+'T09:00')})));saveRunData(R);_flushState();});}
    await p.at('2027-02-01');const full=await p.week(),hard=await p.evaluate(()=>(getCalendarWeek(0).days.find(d=>d.planned.some(s=>s.type==='Tempo'))||{}).ds);ok(hard,'no hard session that week');
    const low=()=>p.evaluate(()=>{state.low={from:dk(today()),to:dk(addDays(today(),2)),reason:'tired',ret:'gentle'};_cwMemo={};_resetPlanMemos();saveState();});
    await low();ok(await p.week()!==full,'Not 100% should ease the plan');ok(/I'm fine now: full plan/.test((await p.txt()).plan),'no way out on the Plan card');
    await p.evaluate(()=>endN100());ok(await p.week()===full,'the full plan should be back');
    await low();p.on('dialog',d=>d.accept());await p.evaluate(()=>resetWeekAll(dk(getMonday(today()))));ok(await p.week()===full,'Reset week should end it too');
    await p.at(hard);await p.log();await p.at(hard,'10:00');let t=await p.txt();const ask=/how did|how was/i.test(t.today);ok(ask,'the session question is missing: '+t.today.slice(0,300));
    await low();t=await p.txt();ok(/Not 100%/.test(t.today)&&/how did|how was/i.test(t.today),'both should be on the card: '+t.today.slice(0,400));ok(!odd(t.all),odd(t.all));ok(!p.errs.length,'errors '+p.errs);console.log('Not 100% on a race plan, session question kept');await p.context().close();})(),
  // Exact km in 2027, with the plan in charge and after it
  (async()=>{const p=await open('2027-01-04');await p.evaluate(()=>startYearGoal(1700));await p.plan('2027-01-04');
    const g0=await p.evaluate(()=>getYearGoalProgress().done);for(const[d,km]of[['2027-01-05',12.34],['2027-01-06',7.77],['2027-01-07',5.05]]){await p.at(d);await p.log(km);}await p.at('2027-01-08');
    const g=await p.evaluate(()=>getYearGoalProgress().done),t=await p.txt();ok(Math.abs(g-g0-25.16)<0.001,`counted ${g-g0}, ran 25.16`);ok(!odd(t.all),'decimals: '+odd(t.all));
    await p.evaluate(()=>{delete state.racePlan;_resetPlanMemos();saveState();});const u=await p.txt();ok(!odd(u.all),'decimals on the year goal: '+odd(u.all));ok(!p.errs.length,'errors '+p.errs);console.log('exact km: 25.16 counted as '+Math.round((g-g0)*100)/100);await p.context().close();})(),
  ]);
  await b.close();srv.close();console.log(bad?`${bad} problem${bad===1?'':'s'}`:'all good');process.exitCode=bad?1:0;
})();
