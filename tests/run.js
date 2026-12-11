// The app's test suite: loads index.html in a phone-sized browser with synthetic data
// and checks (1) every page, tab and main modal renders without errors or broken text,
// (2) the coach's weekly plan obeys its own rules for the coming weeks, in both modes,
// and (3) a few cross-feature agreements that have broken before.
// Run: node tests/run.js   (needs Playwright with Chromium)
const path=require('path');
const {chromium,devices}=require('playwright');
const makeFixture=require('./fixture');

// One "today" for the whole run (v274). The suite used to run on the real date, so what it checked
// changed with the weekday (the sample races landed on different days, some tests skipped themselves)
// and checks went red with no change to the code. Every run now sees Monday 7 December 2026, 09:00,
// here and in the browser (each context's clock is installed at it; time still moves). Try another
// day with TEST_DATE=2026-12-10 npm test. planWeekdays checks the coach's rules on every day of a week.
// ONLY=planRules,fillPastDay npm test runs just those tests.
// The pinned Date is this file's own: Playwright runs in this process, and swapping the global Date
// threw its clock off (the page kept the real date while the test data was built around the pinned one).
const _RealDate=globalThis.Date;
const TEST_NOW=new _RealDate(`${process.env.TEST_DATE||'2026-12-07'}T09:00:00`);
const _shift=TEST_NOW.getTime()-_RealDate.now();
const Date=class extends _RealDate{constructor(...a){super(...(a.length?a:[_RealDate.now()+_shift]));}static now(){return _RealDate.now()+_shift;}};
const ONLY=process.env.ONLY?new Set(process.env.ONLY.split(',')):null;
const want=name=>!ONLY||ONLY.has(name);

const FILE='file://'+path.resolve(__dirname,'..','index.html');
const failures=[];let checks=0;
const check=(ok,msg)=>{checks++;if(!ok)failures.push(msg);};

async function boot(browser,mutate,at){
  const ctx=await browser.newContext({...devices['iPhone 13'],colorScheme:'dark'});
  if(at)await ctx.clock.setSystemTime(at);
  const d=makeFixture(at||new Date());if(mutate)mutate(d);
  await ctx.addInitScript(d=>{if(sessionStorage.getItem('seeded'))return;sessionStorage.setItem('seeded','1');localStorage.clear();
    localStorage.setItem('wt_v3',JSON.stringify(d.state));localStorage.setItem('gym_data_v1',JSON.stringify(d.gym));localStorage.setItem('run_data_v2',JSON.stringify(d.run));
    localStorage.setItem('health_data_v1',JSON.stringify(d.health));localStorage.setItem('gym_prog_v1',JSON.stringify(d.prog));localStorage.setItem('vaping_data_v1',JSON.stringify(d.vaping));localStorage.setItem('morning_data_v1',JSON.stringify(d.morning));},d);
  const page=await ctx.newPage();const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(FILE);await page.waitForTimeout(700);
  // The page and the test data must agree on today, or every check below is testing a mismatch
  const want=(at||new Date()),wantDs=`${want.getFullYear()}-${String(want.getMonth()+1).padStart(2,'0')}-${String(want.getDate()).padStart(2,'0')}`;
  const pageDs=await page.evaluate(()=>dk(today()));
  check(pageDs===wantDs,`the page's today (${pageDs}) isn't the test's (${wantDs})`);
  return{ctx,page,errors};
}

async function sweep(browser){
  const {ctx,page,errors}=await boot(browser);
  const views=[["today","showPage('today')"],["log-run","showPage('train');switchTrainTab('run')"],["log-gym","showPage('train');switchTrainTab('gym')"],
    ["log-history","showPage('train');switchTrainTab('history')"],["log-monthly","showPage('train');switchTrainTab('monthly')"],["log-prs","showPage('train');switchTrainTab('prs')"],
    ["log-volume","showPage('train');switchTrainTab('volume')"],["trends-overview","showPage('trends');switchTrendsTab('overview')"],["trends-running","showPage('trends');switchTrendsTab('running')"],
    ["trends-gym","showPage('trends');switchTrendsTab('gym')"],["trends-wellness","showPage('trends');switchTrendsTab('wellness')"],["me-overview","showPage('me');meSetTab('overview')"],["me-body","showPage('me');meSetTab('body')"]];
  for(const [name,js] of views){
    try{await page.evaluate(js);}catch(e){errors.push(`${name}: ${e.message}`);}
    await page.waitForTimeout(250);
    const txt=await page.evaluate(()=>(document.querySelector('.page.active')||document.body).innerText);
    const bad=txt.match(/[^\n]*(undefined|NaN|Invalid Date|\[object|Infinity)[^\n]*/);
    check(!bad,`${name}: broken text "${bad&&bad[0].slice(0,120)}"`);
    check(txt.length>200,`${name}: page looks empty`);
  }
  for(const m of ["openSettings()","openYearGoalModal()","openRaceModal()","openYearReview()"]){
    try{await page.evaluate(m);await page.waitForTimeout(200);}catch(e){errors.push(`${m}: ${e.message}`);}
    const txt=await page.evaluate(()=>{const o=[...document.querySelectorAll('.modal-overlay.open')].pop();return o?o.innerText:'';});
    check(txt.length>30,`${m}: modal didn't open`);
    check(!/undefined|NaN|Invalid Date/.test(txt),`${m}: broken text in modal`);
    await page.evaluate(()=>document.querySelectorAll('.modal-overlay.open').forEach(o=>closeModal(o.id)));
  }
  check(errors.length===0,`page errors: ${errors.join(' | ')}`);
  // Settings shows the real version
  const ver=await page.evaluate(()=>{openSettings();return document.getElementById('app-build').textContent;});
  const meta=await page.evaluate(()=>document.querySelector('meta[name="app-version"]').content);
  check(ver===meta,`settings version "${ver}" isn't the app version "${meta}"`);
  await ctx.close();
}

// The coach's rules, checked on the weeks it plans.
// With no limits set (the owner hasn't said which days they're free), the coach keeps a full rest day
// every week. Marking every day free is a limit: then a rest day isn't promised (the fixture does that
// so a run is planned today), so the 'coach' runs below take the limits away again.
const noLimits=d=>{delete d.state.availCustom;delete d.state.avail;};
async function planRules(browser,label,mutate,at){
  const {ctx,page,errors}=await boot(browser,mutate,at);
  const res=await page.evaluate(()=>{
    const out=[];const free=!state.availCustom;
    for(let o=0;o<6;o++){
      const w=getCalendarWeek(o);if(!w||!w.coach)continue;
      const S=w.coach.sessions.filter(s=>!s.done&&!s.past);
      const days=S.map(s=>s.day);
      const plannedKm=w.days.flatMap(d=>d.planned.filter(p=>p.type!=='Race').map(p=>({day:d.i,km:p.km,sub:p.sub})));
      const caps=Object.fromEntries(S.map(s=>[s.day,s.hard||s.cap||99]));
      out.push({o,kind:w.kind,mode:w.coach.mode,days,subs:S.map(s=>s.day+':'+s.sub),raceDay:(S.find(s=>s.sub==='Race')||{}).day,
        plannedKm,caps,rest:w.coach.rest||[],gym:(w.coach.gym||[]).map(g=>g.day),summary:w.coach.summary,vol:(w.coach.notes||[]).some(n=>/^Volume week/.test(n)),
        restFull:w.days.filter(d=>!d.past&&!d.planned.length&&!d.gym&&!d.done.length).length,busyN:(w.coach.busy||[]).length,anyPastEmpty:w.days.some(d=>d.past&&!d.done.length),noLimits:free});
    }
    return out;
  });
  for(const w of res){
    const tag=`${label} week+${w.o} (${w.kind})`;
    check(new Set(w.days).size===w.days.length,`${tag}: two sessions on one day ${w.subs}`);
    check(w.subs.filter(s=>s.endsWith('Shakeout')).length<=1,`${tag}: more than one shakeout ${w.subs}`);
    const q=w.subs.filter(s=>/Tempo|Intervals|Sharpener/.test(s)).map(s=>+s.split(':')[0]);
    const L=w.subs.filter(s=>/:(Long|B2B)$/.test(s)).map(s=>+s.split(':')[0]);
    q.forEach(d=>{check(!L.some(l=>Math.abs(l-d)<2),`${tag}: quality next to the long run ${w.subs}`);
      if(w.raceDay!=null)check(w.raceDay-d>=3||d>w.raceDay,`${tag}: quality within 2 days of the race ${w.subs}`);});
    w.plannedKm.forEach(p=>check(p.km<=(w.caps[p.day]||99)+1,`${tag}: ${p.km} km on day ${p.day} is over its ceiling ${w.caps[p.day]}`));
    check(!!w.summary,`${tag}: no summary`);
    // Busy only when you've said so: with no limits set, no day is busy
    if(/^coach(\+goal)?( |$)/.test(label))check(w.busyN===0,`${tag}: ${w.busyN} day(s) called busy with no limits set`);
    // Volume weeks (well above normal, e.g. chasing a year goal) are all easy
    if(w.vol)check(!w.subs.some(x=>/Tempo|Intervals/.test(x)),`${tag}: hard session in a volume week ${w.subs}`);
    if(w.mode==='coach'&&w.noLimits&&!w.anyPastEmpty&&w.o>0)check(w.restFull>=1,`${tag}: no full rest day ${w.subs} gym ${w.gym}`);
  }
  check(errors.length===0,`${label}: page errors: ${errors.join(' | ')}`);
  await ctx.close();
  return res.filter(w=>w.vol).length;
}

// The coach's rules on every day of a week: where the sample races and the week boundary fall
// changes the plan, and a rule broken only on a Thursday used to show up only on Thursdays.
async function planWeekdays(browser){
  for(let k=1;k<7;k++){
    const at=new Date(TEST_NOW.getTime()+k*864e5),day=at.toLocaleDateString('en-GB',{weekday:'short'});
    await planRules(browser,`coach ${day}`,noLimits,at);
    await planRules(browser,`coach+free ${day}`,null,at);
  }
}

// Agreements between features that have drifted apart before.
// Next year: the New Year card, phases from an A race, and weeks past 31 Dec get runs.
async function nextYear(browser){
  const {ctx,page,errors}=await boot(browser,d=>{d.state.yearRunGoal.year-=1;d.state.race.priority='B';d.state.extraRaces.push({name:'Far Ultra',date:new Date(Date.now()+150*864e5).toISOString().slice(0,10),km:50,priority:'A'});});
  const r=await page.evaluate(()=>{
    renderYearGoalCard();const card=document.getElementById('year-goal-wrap').innerText;
    const ph=weekPhase(dk(getMonday(today())));
    startYearGoal(2000);const after=(getYearGoalWeek()||{}).plan;
    const ext=after&&after.after||[];
    let planned=null;if(ext.length){const i=after.weeks.length+1;const w=getCalendarWeek(i);planned=w?w.days.reduce((a,d)=>a+d.planned.length,0):0;}
    return{card,phase:ph&&ph.phase,goal:state.yearRunGoal.year===today().getFullYear(),ext:ext.length,planned};
  });
  check(/in the books/i.test(r.card),'New Year card missing when last year\'s goal is over');
  check(r.phase==='base',`A race 21 weeks out should be base phase, got ${r.phase}`);
  check(r.goal,'one-tap goal didn\'t set this year\'s goal');
  if(r.ext)check(r.planned>0,'weeks past 31 Dec have no runs planned');
  check(errors.length===0,`next year: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}
async function agreements(browser){
  const {ctx,page,errors}=await boot(browser);
  const r=await page.evaluate(()=>{
    const out={};
    // The plan lookups match the coach's week
    const cw=getCalendarWeek(0);
    out.lookup=cw.days.filter(d=>!d.past).every(d=>{const runP=d.planned.some(p=>p.type!=='Race')||d.planned.some(p=>p.type==='Race');return(planTypeThisWeek(d.i)==='Run')===runP||d.done.length>0;});
    // The Plan card (the week, with the readout the goal card used to carry) says each thing once
    renderYearGoalCard();renderPlanCalendar();const wk=(document.querySelector('#plan-cal-wrap .pl-card')||{}).innerText||'';
    const lines=wk.split('\n').map(s=>s.trim()).filter(s=>s.length>20);out.dupLines=lines.filter((s,i)=>lines.indexOf(s)!==i);
    // Auto-tag
    out.long=(guessEffort(24,24*365,dk(today()))||{}).e;
    out.easy=(guessEffort(9,9*360,dk(today()))||{}).e;
    // Fitness & Form "now" is consistent with its chart
    const h=getFffHistory();out.fff=!!(h&&h.now);
    // Coached gym session: belongs to the type, fits the time, starts in the logger
    const gp=planGymSession('Pull');out.gym=!!gp&&gp.rows.length>=2&&gp.mins<=45&&gp.rows.every(r=>{const m=getExerciseMuscles(r.name)||[];return!m.length||m.some(x=>['Back','Biceps'].includes(x));});
    buildGymSession('Push');out.draft=!!(gymDraft&&gymDraft.exercises.length);
    // Live session: slim bar, warm-ups on the first heavy lift, one coach voice
    out.bar=!!document.querySelector('.gl-bar');out.live=document.body.classList.contains('gym-live');
    out.noFill=!/Same as last time/.test(document.getElementById('gym-content').innerText);
    out.wu=!!(gymDraft.exercises[0]._warmups&&gymDraft.exercises[0]._warmups.length);
    gymLogWarmups(0);out.wuLogged=gymDraft.exercises[0].sets.filter(x=>x.warmup).length>=2;
    gymDraft.startedAt=Date.now()-45*60000;renderGymLogger();out.nudge=!!document.querySelector('.gl-nudge');
    // Progression read from the sets: held -> up, fell away -> hold
    const up=getLiftTarget({weight:'60',reps:'8'},true,0,[{weight:'60',reps:'8'},{weight:'60',reps:'8'},{weight:'60',reps:'8'}]);
    const hold=getLiftTarget({weight:'60',reps:'8'},true,0,[{weight:'60',reps:'8'},{weight:'60',reps:'7'},{weight:'60',reps:'6'}]);
    out.prog={up:up&&up.weight,hold:hold&&hold.weight,ctx:getGymContext().comeback||!!getGymContext().race};
    // Finishing: one sheet; tapping how it felt saves it, with any niggle
    gymDraft.exercises[0].sets=gymDraft.exercises[0].sets.filter(x=>!x.warmup);gymKpResetTarget();renderGymLogger();gymKpLogSet();restStop();
    const before=loadGymData().length;openGymFinish();
    out.finSheet=!!document.querySelector('#gym-finish-content .gf-eff');
    gymFinishNiggle('Shoulder');
    document.querySelector('#gym-finish-content .gf-eff button:nth-child(2)').click();
    const saved=loadGymData();out.fin={n:saved.length-before,effort:saved[saved.length-1].effort,nig:(saved[saved.length-1].niggles||[]).join(),live:document.body.classList.contains('gym-live')};
    buildGymSession('Push');showPage('today');out.resume=!!document.querySelector('#gym-resume .gr-bar');showPage('train');switchTrainTab('gym');
    // Race kit: the plan's splits finish on its target, and race mode renders
    const rp=racePacePlan(state.race);out.race=!!rp&&rp.splits[rp.splits.length-1].t===Math.round(rp.target);
    // Race result: the bespoke sheet saves a race run and the debrief replaces the card
    {const keepR=JSON.stringify([state.race,state.extraRaces,state.pastRaces]);state.race.date=dk(today());const n0=loadRunData().length;openRaceResult();
      document.getElementById('rr-time').value='44.30';pickRacePacing('fast');saveRaceResult();
      const rr=loadRunData().slice(-1)[0];out.rr={n:loadRunData().length-n0,effort:rr.effort,time:rr.time,pace:(state.raceResults[dk(today())]||{}).pacing,deb:(renderRaceMode(),!!document.querySelector('#race-mode .rm-report'))};
      // Once the result's in, the race is past everywhere and the next one steps up
      out.rr.next=state.race&&state.race.name;out.rr.up=getUpcomingRaces().some(x=>x.date===dk(today()));
      saveRunData(loadRunData().slice(0,-1));delete state.raceResults[dk(today())];[state.race,state.extraRaces,state.pastRaces]=JSON.parse(keepR);normalizeRaces();}
    // A split day: part of today's run this morning keeps the rest on today as a second run
    {const keepBE=_beforeEvening,td0=dk(today()),runs0=loadRunData();_beforeEvening=()=>true;
     state.todayPlan={ds:td0,km:11};state.splitSkip=null;
     saveRunData([...runs0.filter(r=>r.date!==td0),{date:td0,km:6,time:'36:00',effort:'Easy',hr:140,startTime:'07:30',loggedAt:Date.now()}]);_cwMemo={};_cdCache={k:'',t:0,v:null};
     const cw=getYearGoalWeek(0),sec=cw&&cw.coach?cw.coach.sessions.find(x=>x.second):null;
     out.split={on:!!sec,km:sec&&sec.fixedKm};
     skipSecondRun();const cw2=getYearGoalWeek(0);out.split.skip=!(cw2&&cw2.coach&&cw2.coach.sessions.some(x=>x.second));
     saveRunData(runs0);state.todayPlan=null;state.splitSkip=null;_beforeEvening=keepBE;_cwMemo={};_cdCache={k:'',t:0,v:null};saveState();}
    // Fuel timing from your usual times (the fixture runs at 07:30), and the late-training
    // check judged on finish time with sleep in the picture
    {const T=getSessionTimes(),f=fuelTimingLine({type:'Easy',km:10},{i:1,gym:null}),fl=fuelTimingLine({type:'Long',km:20},{i:6,gym:null});
     // A different time today re-times the Fuel line for today only; gym-only days get one too
     state.trainAtToday={ds:dk(today()),m:12*60+30};const fo=fuelTimingLine({type:'Easy',km:10},{i:1,gym:null}),go=gymFuelLine({i:1,ds:'2000-01-01',gym:'Push'});
     state.trainAtToday={ds:'2000-01-01',m:12*60+30};const fx=fuelTimingLine({type:'Easy',km:10},{i:1,gym:null});state.trainAtToday=null;
     out.at={today:/Run at 12:30/.test(fo),gym:/Gym at 12:30/.test(go)&&/lunch/.test(go),stale:/Run around 07:30/.test(fx)};
     // Half the runs moved to 19:00 starts: the late-training check fills in, with sleep
     const r0=loadRunData();saveRunData(r0.map((r,i)=>i%2?{...r,startTime:'19:00'}:r));
     const im=getHabitImpacts().find(x=>x.key==='late-training');saveRunData(r0);
     out.fuel={T:!!T,easy:/Run around 07:30/.test(f)&&/breakfast after/.test(f),long:/breakfast by 05:00/.test(fl)&&/gel/.test(fl),late:!!im&&/finishes after 7pm/.test(im.label)&&!im.pending&&im.nYes>=5&&'sleep' in im};}
    // Meal plan: imported from a chat reply (code fence and all), today's meals by day type,
    // and the shopping list adding up ingredients over the coach's week
    {const M=(t,n,i)=>({timing:t,name:n,kcal:500,protein:30,items:i});
     const plan={title:'Test',dayTypes:{rest:[M('breakfast','Oats',[{item:'Oats',qty:80,unit:'g'}]),M('dinner','Chicken and rice',[{item:'Chicken breast',qty:150,unit:'g'}])],
       easy:[M('breakfast','Oats',[{item:'Oats',qty:80,unit:'g'}]),M('pre','Toast',[{item:'Bread',qty:2,unit:'slices'}]),M('dinner','Chicken and rice',[{item:'Chicken breast',qty:200,unit:'g'}])],
       long:[M('pre','Big oats',[{item:'Oats',qty:100,unit:'g'}]),M('during','Gels',[{item:'Energy gels',qty:2,unit:''}]),M('post','Bagels',[{item:'Bagels',qty:2,unit:''}])]}};
     const P=_parseMealPlan('Here you go:\n```json\n'+JSON.stringify(plan)+'\n```');state.mealPlan=P;
     let bad='';try{_parseMealPlan('no plan here');}catch(e){bad=e.message;}
     showPage('today');renderTodayMeals();const rows=document.querySelectorAll('#today-meals .meal-row').length;
     openMealsWeek();out.week=document.querySelectorAll('#session-detail-content .meals-day').length;closeModal('session-detail-modal');
     const L=shoppingList(),ck=L&&L.items.find(i=>i.item==='Chicken breast'),oats=L&&L.items.find(i=>i.item==='Oats');
     // The next Saturday shop: Saturday to the Friday after (from today on a weekend)
     const R=nextShop(),rs=new Date(R.start+'T12:00:00'),re=new Date(R.end+'T12:00:00'),wdT=(today().getDay()+6)%7;
     out.shop={sat:rs.getDay()===(wdT===6?0:6),fri:re.getDay()===5,days:L&&L.days,want:Math.round((re-rs)/864e5)+1};
     const exp=[0,1,2].map(o=>getCalendarWeek(o)).filter(Boolean).flatMap(w=>w.days).filter(d=>d.ds>=R.start&&d.ds<=R.end).reduce((a,d)=>{const t=_mealsFor(mealDayType(d)).type;return a+(t==='rest'?150:t==='easy'?200:0);},0);
     out.meals={types:Object.keys(P.dayTypes).length,bad:/Couldn't find/.test(bad),rows,ck:ck&&ck.qty,exp,oats:!!oats,
       times:mealTimes(P.dayTypes.long,{S:600,E:720},'long').map(x=>x.t),
       // An early race still gets breakfast 2.5 h before; lunch moves after a recovery meal;
       // on a run + gym day the pre-session food comes before the gym
       race:mealTimes([M('pre','B',[])],{S:570,E:680},'race')[0].t,
       lunch:mealTimes([M('post','Shake',[]),M('lunch','L',[])],{S:645,E:755},'long').map(x=>x.t),
       gymFirst:mealTimes([M('pre','Shake',[])],{S:1110,E:1180,G:975},'run_gym')[0].t,
       // The alternating main dinner stays in the evening after an afternoon run
       eveDinner:mealTimes([{...M('post','Dinner',[]),main:true}],{S:870,E:885},'easy')[0].t,
       // A small shake after an evening gym session isn't "dinner" for skipping
       shakeSlot:_mealSlot({timing:'post',name:'Whey',kcal:115},1055),mealSlot:_mealSlot({timing:'post',name:'Meal',kcal:800},1140)};
     // A meal with options alternates by date (never the same two days running), and the
     // shopping list counts the one scheduled each day
     // Every day type has the dinner, so the checks don't depend on what kind of day tomorrow is
     {const _dn=()=>[{timing:'dinner',options:[{name:'Pork',kcal:800,items:[{item:'Pork mince',qty:250,unit:'g'}]},{name:'Chicken',kcal:780,items:[{item:'Chicken breast',qty:250,unit:'g'}]}]}];
      const P2=_parseMealPlan(JSON.stringify({dayTypes:Object.fromEntries(['rest','easy','gym','long','run_gym','race','tempo'].map(k=>[k,_dn()]))}));
      const keep=state.mealPlan,keepS=[state.mealSkips,state.mealSkipWeekly,state.packSizes];state.mealPlan=P2;state.mealSkips={};state.mealSkipWeekly={};_mealMapMemo=null;
      const dn=P2.dayTypes.rest[0],seq=[0,1,2,3].map(i=>_pickMeal(dn,dk(addDays(today(),i))).name);
      const L2=shoppingList(),pk=(L2.items.find(i=>i.item==='Pork mince')||{}).qty||0,ck=(L2.items.find(i=>i.item==='Chicken breast')||{}).qty||0;
      const lf={...dn,leftover:true},matches=[1,2,3].every(i=>_pickMeal(lf,dk(addDays(today(),i))).name===_pickMeal(dn,dk(addDays(today(),i-1))).name);
      // Skipping: a skipped dinner leaves the shopping list, the next day's leftovers are
      // empty, and the alternation doesn't use a turn (the day after is the other meal)
      const d1=dk(addDays(today(),1)),d2=dk(addDays(today(),2)),d3=dk(addDays(today(),3)),before0=_pickMeal(dn,dk(today())).name;
      // Only the dinner's own ingredients: a long-run day's fuelling items shift too, which isn't what's under test
      const dinnerQty=L=>L.items.filter(i=>i.item==='Pork mince'||i.item==='Chicken breast').reduce((a,i)=>a+i.qty,0);
      const tot0=dinnerQty(L2);toggleMealSkip(d1,'dinner');
      const L3=shoppingList(),tot1=dinnerQty(L3),inShop=d1>=L3.range.start&&d1<=L3.range.end;
      const skip={drop:inShop?tot1===tot0-250:tot1===tot0,none:!!_pickMeal(lf,d2).none,step:_pickMeal(dn,d2).name!==before0,flag:mealSkipped(d1,'dinner')};
      toggleMealSkip(d1,'dinner');toggleMealSkipWeekly(d3,'dinner');skip.weekly=mealSkipped(dk(addDays(today(),10)),'dinner')&&!mealSkipped(dk(addDays(today(),9)),'dinner');
      state.packSizes={'pork mince':{qty:500,label:'pack'}};skip.pack=_shopQty({item:'Pork mince',unit:'g',qty:750})==='2 packs (750 g)';
      // After a cooked dinner, a rest day's own lunch becomes the leftovers too
      {const P3=JSON.parse(JSON.stringify(P2));P3.dayTypes.rest=[{timing:'lunch',name:'Chicken pack',kcal:500,items:[{item:'Chicken pack',qty:1,unit:''}]},P3.dayTypes.rest[0]];
       P3.dayTypes.easy=[{timing:'lunch',leftover:true,options:[{name:'LO pork',kcal:800,items:[]},{name:'LO chicken',kcal:780,items:[]}]},P3.dayTypes.easy[0]];
       state.mealPlan=P3;state.mealSkips={};state.mealSkipWeekly={};_mealMapMemo=null;const tm=addDays(today(),1),day={ds:dk(tm),i:(tm.getDay()+6)%7,planned:[],done:[],gym:null};
       skip.restLeft=/^LO /.test(dayFood(day).L.find(x=>x.m.timing==='lunch').m.name);}
      // Re-importing the plan doesn't flip the alternation
      {state.mealPlan=P2;state.mealSkips={};state.mealSkipWeekly={};_mealMapMemo=null;const before=[1,2,3].map(i=>_pickMeal(dn,dk(addDays(today(),i))).name).join();
       state.mealPlan={...P2,importedAt:dk(addDays(today(),7))};_mealMapMemo=null;skip.reimport=[1,2,3].map(i=>_pickMeal(dn,dk(addDays(today(),i))).name).join()===before;}
      [state.mealSkips,state.mealSkipWeekly,state.packSizes]=keepS;state.mealPlan=keep;_mealMapMemo=null;
      out.skip=skip;
      out.opts={left:matches,n:dn.options.length,kcal:dn.kcal,alt:seq.every((x,i)=>!i||x!==seq[i-1]),days:L2.days,total:(pk+ck)/250,split:Math.abs(pk-ck)<=250};}
     // A short easy run (under 45 min) drops the pre-run fuel; a normal one keeps it
     {const keepP=state.mealPlan;state.mealPlan={dayTypes:{rest:[M('breakfast','B',[])],easy:[M('breakfast','B',[]),M('pre','Gainz',[{item:'Gainz',qty:125,unit:'g'}]),M('dinner','D',[])]},importedAt:dk(today())};_mealMapMemo=null;
      const tm=addDays(today(),1),day=km=>({ds:dk(tm),i:(tm.getDay()+6)%7,planned:[{type:'Easy',km,sub:'Easy'}],done:[],gym:null});
      const F=km=>dayFood(day(km)),hasG=km=>F(km).L.some(x=>x.m.name==='Gainz'),bk=km=>F(km).L.find(x=>x.m.timing==='breakfast').m;
      // Distance rules: Gainz from 11 km; 8-10 km +2 slices and 30 g PB; 5-7 km +1 and 15 g; under 5 km nothing
      // Gainz from 11 km only; the day is then topped up to its target in 175 kcal toast steps (max 3)
      // ...spread one step per meal (breakfast, lunch, dinner) with the foods rotating
      const topOK=km=>{const f=F(km),gap=f.target.total-f.food,n=gap>=100?Math.min(3,Math.max(1,Math.round(gap/175))):0;
        // Top-ups sit on the meal as adds (shown as their own line), not in its name.
        // (addN counts portions: a double portion at one meal is two steps.)
        const plus=f.L.filter(x=>(x.m.adds||[]).length),added=f.L.reduce((a,x)=>a+(x.m.kcal||0),0)-f.food,steps=f.L.reduce((a,x)=>a+(x.m.addN||0),0);
        return steps===n&&added>=170*n&&added<=196*n&&(n<2||plus.length>=2)&&f.target.total>f.target.base;};
      out.shortRun={short:!hasG(4),normal:hasG(12),k9:!hasG(9)&&topOK(9),k6:topOK(6)};
      {const f=F(10),w=_latestWeight();out.shortRun.target=Math.abs(f.target.run-Math.round(10*w*0.95))<=1;}
      // Tempo: Gainz 2.5 h before the run, at any distance
      const tday={...day(6),planned:[{type:'Tempo',km:6,sub:'Tempo'}]},TF=dayFood(tday),tg=TF.L.find(x=>x.m.name==='Gainz');out.shortRun.tempo=!!tg&&TF.sess&&tg.t===TF.sess.S-150;
      // Gainz on a gym day replaces the post-gym whey
      state.mealPlan.dayTypes.run_gym=[M('breakfast','B',[]),M('pre','Gainz',[{item:'Gainz',qty:125,unit:'g'}]),{timing:'post',name:'Diet whey shake',kcal:115,items:[]}];
      const gday={...day(12),gym:'Push'};out.shortRun.whey=!dayFood(gday).L.some(x=>/whey/i.test(x.m.name));
      // The weight trend moves the target: losing 0.4 kg a week on a hold-steady plan raises it
      {const kh=localStorage.getItem('health_data_v1');const td=today();
       localStorage.setItem('health_data_v1',JSON.stringify([0,3,6,9,12,15,18].map(i=>({date:dk(addDays(td,-i)),weight:72-0.4*(18-i)/7}))));
       const WA=weightAdjust();state.mealPlan.title='December: maintenance';const a=weightAdjust();state.mealPlan.title='January cut';const c=weightAdjust();
       localStorage.setItem('health_data_v1',kh);out.shortRun.weight=a&&Math.abs(a.slope+0.4)<0.02&&a.kcal===300&&c.kcal===0;out.shortRun.wdbg=JSON.stringify([a,c]);}
      state.mealPlan=keepP;_mealMapMemo=null;}
     // Meals in at most 4 windows: five meals fold into four (a snack into lunch); gels during
     // a run aren't a window, and nothing merges across the run
     {const day=[M('breakfast','B',[]),M('snack','S',[]),M('lunch','L',[]),M('pre','P',[]),M('post','D',[])];
      const W5=eatingWindows(mealTimes(day,{S:1110,E:1180},'easy'),{S:1110,E:1180});
      const lr=[M('pre','B',[]),{timing:'during',name:'Gels',kcal:0,items:[]},M('post','Shake',[]),M('lunch','L',[]),M('dinner','D',[]),M('snack','X',[])];
      const sess={S:645,E:755},WL=eatingWindows(mealTimes(lr,sess,'long'),sess);
      out.win={five:W5.windows.length,snackLunch:W5.windows.some(w=>w.items.map(x=>x.m.name).join()==='S,L'),long:WL.windows.length,during:WL.during.length,preAlone:WL.windows[0].items.length===1};}
     state.mealPlan=null;}
    // Run fuel: carbs per hour rising smoothly with duration, turned into gels by their carbs
    {const keepG=state.gel;state.gel=null;const g=m=>{const F=runFuel(m);return F?F.gels:0;};
     out.gels={short:g(80),r100:g(100),r135:g(135),r184:g(184),race184:runFuel(184,{race:true,km:30}).gels,race75:!!runFuel(80,{race:true}),train80:!runFuel(80),mar:runFuel(235,{race:true,km:42.2}).gph};
     state.gel={name:'SiS Beta Fuel',carbs:40};out.gels.beta=g(184);state.gel=keepG;}
    _rmOpen=true;renderRaceMode();out.rm=!!document.querySelector('#race-mode .rm-plan')&&(openRacePlan(),document.querySelectorAll('#session-detail-content .rm-split').length>0);closeModal('session-detail-modal');
    return out;
  });
  check(r.lookup,'planTypeThisWeek disagrees with the coach\'s week');
  check(!r.dupLines.length,`goal card repeats itself: ${r.dupLines.join(' | ')}`);
  check(r.long==='Long Run',`auto-tag: 24 km at easy pace guessed ${r.long}`);
  check(r.easy==='Easy',`auto-tag: 9 km at easy pace guessed ${r.easy}`);
  check(r.fff,'fitness & form has no "now" value');
  check(r.race,'race plan splits don\'t finish on the target');
  check(r.gym,'coach\'s Pull session is empty, too long, or has non-Pull lifts');
  check(r.draft,'starting the coach\'s session didn\'t load the logger');
  check(r.bar&&r.live,'live session has no slim bar / live mode');
  check(r.noFill,'"Same as last time" still competes with the coach\'s targets');
  check(r.wu&&r.wuLogged,'no warm-ups prescribed or logged for the first heavy lift');
  check(r.nudge,'no time nudge when the session runs long');
  check(r.finSheet,'no finish sheet');
  check(r.resume,'no resume bar on Today for a session in progress');
  check(r.fin.n===1&&r.fin.effort==='Solid'&&r.fin.nig==='Shoulder'&&!r.fin.live,`finish didn't save in one tap: ${JSON.stringify(r.fin)}`);
  if(!r.prog.ctx)check(r.prog.up>60&&r.prog.hold===60,`progression from sets wrong: held -> ${r.prog.up}, fell -> ${r.prog.hold}`);
  check(r.rr&&r.rr.n===1&&r.rr.effort==='Race'&&r.rr.time==='44:30'&&r.rr.pace==='fast'&&r.rr.deb&&r.rr.next==='Test Half'&&!r.rr.up,`race result sheet didn't save a race or show the debrief: ${JSON.stringify(r.rr)}`);
  if(r.split)check(r.split.on&&r.split.km===5&&r.split.skip,`split day: 6 of 11 km this morning should leave a 5 km second run today, and "Not today" should spread it: ${JSON.stringify(r.split)}`);
  check(r.fuel&&r.fuel.T&&r.fuel.easy&&r.fuel.long,`fuel timing: usual times or eating windows wrong ${JSON.stringify(r.fuel)}`);
  {const o=r.opts||{};check(o.left&&o.n===2&&o.kcal===790&&o.alt&&o.total===o.days&&o.split,`meal options: not alternating or not counted per day ${JSON.stringify(o)}`);}
  {const k=r.skip||{};check(k.drop&&k.none&&k.step&&k.flag&&k.weekly&&k.pack&&k.restLeft&&k.reimport,`skipped meals / leftovers / packs wrong ${JSON.stringify(k)}`);}
  {const q=r.shortRun||{};check(q.short&&q.normal&&q.k9&&q.k6&&q.tempo&&q.whey&&q.target&&q.weight,`distance rules wrong: ${JSON.stringify(q)}`);}
  check(r.week===7,`this week's food should show 7 days, showed ${r.week}`);
  check(r.shop&&r.shop.sat&&r.shop.fri&&r.shop.days===r.shop.want,`shopping list isn't for the next Saturday shop (Sat to Fri): ${JSON.stringify(r.shop)}`);
  check(r.meals&&r.meals.types===3&&r.meals.bad&&r.meals.rows>=2&&r.meals.oats&&r.meals.ck===r.meals.exp,`meal plan: import, today's card or shopping list wrong ${JSON.stringify(r.meals)}`);
  check(r.meals&&r.meals.race===420&&JSON.stringify(r.meals.lunch)==='[785,875]'&&r.meals.gymFirst===885&&r.meals.eveDinner===1110&&r.meals.shakeSlot==='post'&&r.meals.mealSlot==='dinner',`meal timing: race breakfast ${r.meals&&r.meals.race} (want 420), lunch after recovery ${JSON.stringify(r.meals&&r.meals.lunch)} (want [785,875]), pre-gym ${r.meals&&r.meals.gymFirst} (want 885)`);
  {const w=r.win||{};check(w.five===4&&w.snackLunch&&w.long===4&&w.during===1&&w.preAlone,`eating windows: merging wrong ${JSON.stringify(w)}`);}
  check(r.meals&&JSON.stringify(r.meals.times)===JSON.stringify([450,645,750]),`meal plan: long-run day times should be pre 07:30, during 10:45, post 12:30, got ${JSON.stringify(r.meals&&r.meals.times)}`);
  {const G=r.gels||{};check(G.short===0&&G.r100===2&&G.r135===3&&G.r184===5&&G.race184===7&&G.race75&&G.train80&&G.mar===60&&G.beta===3,`run fuel: gels by duration off ${JSON.stringify(G)}`);}
  check(r.at&&r.at.today&&r.at.gym&&r.at.stale,`different time today: not applied, or stuck past today ${JSON.stringify(r.at)}`);
  check(r.fuel&&r.fuel.late,'late-training check isn\'t judged on finish time with sleep');
  check(r.rm,'race card has no plan line, or the full plan has no splits');
  check(errors.length===0,`agreements: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// The live gym session and the day around it: warm-ups, rest, supersets, PR attempts,
// easy weeks, trimming, swaps, coach's picks, run-and-lift, skipping, the done card,
// run times typed with dots, and the nicotine plan in puffs.
async function gymLive(browser){
  const {ctx,page,errors}=await boot(browser);
  const r=await page.evaluate(()=>{const o={};
    try{
    // Time typed on the iPhone number pad
    o.time=[parseTimeToSecs('31.39'),parseTimeToSecs('1.05.20'),parseTimeToSecs('43:10'),normTime('31,39')];
    showPage('train');switchTrainTab('gym');
    const type=['Push','Pull','Legs'].find(t=>planGymSession(t))||'Push';
    buildGymSession(type);restStop();
    const ex0=gymDraft.exercises[0];
    // Warm-ups: the pad offers them first, and a light set before work counts as one
    const wl=_wuLeft(ex0);o.wuPlan=_wuPlan(ex0).length;
    if(wl.length){o.padFirst=+_gymKpDraft.weight===wl[0][0]&&!!_gymKpDraft.wu;gymKpLogSet();restStop();o.wuLogged=!!ex0.sets[0].warmup;o.noWorkYet=_gcWorking(ex0).length===0;}
    // Rest depends on the set
    const ex=gymDraft.exercises.find(e=>/press|bench|row|squat|pulldown/i.test(e.name))||ex0;
    const heavy=getSmartRest({name:ex.name,_planSets:9,sets:[]},{weight:'200',reps:'3',_tgtR:6}).secs;
    const light=getSmartRest({name:ex.name,_planSets:9,sets:[]},{weight:'10',reps:'15',_tgtR:10}).secs;
    o.rest=[heavy,light];
    // Length choice changes the session; Long isn't offered in race/taper weeks
    _gymLen='short';const S=planGymSession(type);_gymLen='long';const L=planGymSession(type);_gymLen='coach';const C=planGymSession(type);
    o.len={s:S.mins,c:C.mins,l:L.mins,longOk:C.longOk,pairs:S.rows.some(x=>x.pairWith)||S.rows.length<2};
    // Coach's picks add exercises and time
    const n0=gymDraft.exercises.length,m0=gymDraft.planMins,picks=_coachExtraPicks();
    if(picks.length){gymAddCoachPicks(1);o.picks=gymDraft.exercises.length===n0+1&&gymDraft.planMins>m0;}else o.picks=true;
    // Swap offers lifts for the same muscles
    gymSwapEx(gymDraft.exercises.length-1);o.swap=document.querySelectorAll('#session-detail-content .ga-opts button').length;closeModal('session-detail-modal');
    // Trim to fit keeps at least two lifts
    gymDraft.startedAt=Date.now()-120*60000;gymTrimToFit();o.trim=gymDraft.exercises.length>=Math.min(2,n0);
    // Fatigue: reps falling away on two lifts
    const f=(e,rs)=>{e.sets=rs.map(x=>({weight:'40',reps:String(x),warmup:false}));};
    if(gymDraft.exercises.length>=2){f(gymDraft.exercises[0],[8,6,4]);f(gymDraft.exercises[1],[10,7,5]);o.fatigue=!!_gymFatigue();}else o.fatigue=true;
    // Keypad pinned and the current set in view
    gymDraft.startedAt=Date.now();gymDraft.exercises.forEach(e=>{e.sets=[{weight:'',reps:'',warmup:false}];e._completed=false;});_gymFocusIdx=0;gymKpResetTarget();renderGymLogger();
    o.kp=getComputedStyle(document.querySelector('.gx .kp')).position==='sticky';
    o.more=document.querySelectorAll('.gx-more button').length===4;
    gymDiscardSession();
    }catch(e){o.err=e.message;}
    return o;});
  check(!r.err,`gym live threw: ${r.err}`);
  check(r.time&&r.time[0]===1899&&r.time[1]===3920&&r.time[2]===2590&&r.time[3]==='31:39',`run times with dots: ${JSON.stringify(r.time)}`);
  if(r.wuPlan){check(r.padFirst,'keypad doesn\'t offer the warm-up first');check(r.wuLogged&&r.noWorkYet,'a warm-up on the keypad counted as a working set');}
  check(r.rest&&r.rest[0]>r.rest[1],`rest doesn't follow the set: heavy ${r.rest&&r.rest[0]}s vs light ${r.rest&&r.rest[1]}s`);
  check(r.len&&r.len.s<=r.len.c&&(!r.len.longOk||r.len.l>=r.len.c),`Short/Coach's/Long out of order: ${JSON.stringify(r.len)}`);
  check(r.len&&r.len.pairs,'Short doesn\'t pair lifts as supersets');
  check(r.picks,'coach\'s picks didn\'t add an exercise and time');
  check(r.swap>0,'swap offered nothing');
  check(r.trim,'trim to fit dropped below two lifts');
  check(r.fatigue,'falling reps on two lifts weren\'t flagged');
  check(r.kp,'keypad isn\'t pinned in live mode');
  check(r.more,'quick actions row missing under the sets');
  // Run and lift, skip, done card, nicotine in puffs
  const r2=await page.evaluate(()=>{const o={};try{
    const cw=getCalendarWeek(0),d=cw.days.find(x=>x.isToday);
    showPage('today');
    o.addGymBtn=!d.gym&&d.planned.some(x=>x.km&&x.type!=='Race')?[...document.querySelectorAll('.tp-acts button')].some(b=>b.textContent==='Add gym'):true;
    // Skip today's gym (if any) moves it or drops it, and undo restores
    if(d.gym){const before=JSON.stringify(getCalendarWeek(0).days.map(x=>x.gym));skipTodayGym();const after=getCalendarWeek(0).days.find(x=>x.isToday).gym;o.skip=!after;undoSkipGym();o.undo=JSON.stringify(getCalendarWeek(0).days.map(x=>x.gym))===before;}else{o.skip=o.undo=true;}
    // Log a run today and a gym session: the done card lists both. The run covers the day's
    // plan (a shorter one leaves "second run: X km" instead, which depends on the date).
    const dayKm=Math.max(6,Math.ceil(d.planned.filter(x=>x.type!=='Race').reduce((a,x)=>a+(+x.km||0),0)));
    const runs=loadRunData();runs.push({date:dk(today()),km:dayKm,time:'30.00',effort:'Easy',loggedAt:Date.now()});saveRunData(runs);
    const g=loadGymData();g.push({date:dk(today()),type:'Push',ts:Date.now()-3600e3,endTs:Date.now()-1800e3,effort:'Solid',exercises:[{name:'Bench press',sets:[{weight:'60',reps:'8'}]}]});saveGymData(g);
    // The done card and the plan fold by default: open them, as a tap would
    state.folds={...(state.folds||{}),done:{ds:dk(today()),open:true},plan:{ds:dk(today()),open:true}};
    _cwMemo={};showPage('today');
    const txt=(document.querySelector('.td-list')||{}).innerText||'';o.done=new RegExp(`${dayKm} km`,'i').test(txt)&&/push/i.test(txt);
    {const t=document.querySelector('#plan-cal-wrap .pt.today');if(t)t.click();}   // open today on the Plan card, as a tap would
    o.planGym=[...document.querySelectorAll('.pc-day.today .pc-item')].some(x=>/push/i.test(x.innerText));
    // Nicotine plan reads in puffs when a strength is logged
    if(typeof getNicPlan==='function'&&state.nicPlan){showPage('trends');switchTrendsTab('wellness');o.puffs=/puffs a day/.test((document.querySelector('.np-card')||{}).innerText||'');}else o.puffs=true;
  }catch(e){o.err=e.message;}return o;});
  check(!r2.err,`day flow threw: ${r2.err}`);
  check(r2.addGymBtn,'no Add gym on a run-only day');
  check(r2.skip&&r2.undo,'skip today\'s gym / undo didn\'t work');
  check(r2.done,'done card doesn\'t list both the run and the gym session');
  check(r2.planGym,'plan doesn\'t show the gym session done today');
  check(r2.puffs,'nicotine plan not in puffs');
  check(errors.length===0,`gym live: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// The two-session programme: templates, double progression, fractional volume, legs held
// near races, swaps remembered, Strength and Size alternating.
async function programme(browser){
  const {ctx,page,errors}=await boot(browser);
  const r=await page.evaluate(()=>{const o={};
    const keep={gc:getGymContext,rk:_gcReadyKey,ph:getGymRacePhase,pd:_gcPlanDay};
    try{
      o.target=state.builtinTargets.gym===2&&state.gymProg1===1;
      // Heart-rate targets in watch zones (% of heart-rate reserve): 191 max, 52 resting
      o.zones=JSON.stringify([hrZone(2,191,52),hrZone(4,191,52)])==='[[135,149],[163,177]]'&&hrTargetTxt('Easy',191,52)==='under 149 bpm (Zone 2)';
      o.plans=['Strength','Size','Pump'].map(t=>{const P=planGymSession(t);return P?P.rows.length:0;});
      o.weights=getExMuscleWeights('Plate bench press');
      // Double progression, with a normal day stubbed in
      getGymContext=()=>({layoff:3,comeback:false,race:null,dRace:null});_gcReadyKey=()=>'ready';
      const S=(w,rs)=>rs.map(x=>({weight:String(w),reps:String(x)}));
      const sl={lo:8,hi:12};
      o.up=_progTarget('Seated row',sl,S(50,[12,12,12]));
      o.rep=_progTarget('Seated row',sl,S(50,[10,9,9]));
      o.under=_progTarget('Lat pulldown',sl,S(59,[5,5]),true);
      o.bw=_progTarget('Chin up',sl,S(0,[12,12]));
      o.fresh=_progTarget('Romanian deadlift',sl,[]);
      // Every upper-body muscle gets a direct lift in every Strength and Size session, short or standard
      {const UP=['Chest','Back','Shoulders','Biceps','Triceps'],keepCW=getCalendarWeek,keepLen=_gymLen;o.cover=[];
       // The real week with only today's runs swapped, so everything reading the plan sees a whole week
       const realWk=keepCW(0);
       for(const day of [[],[{type:'Tempo',sub:'Tempo',km:8}]]){getCalendarWeek=()=>({...realWk,days:realWk.days.map(d=>d.isToday?{...d,planned:day}:d)});_cdCache={k:'',t:0,v:null};
         for(const len of ['short','coach'])for(const t of ['Strength','Size']){_gymLen=len;const P=planGymSession(t);
           const miss=UP.filter(m=>!P.rows.some(r=>(exCat(r.name)||{m:[]}).m.includes(m)));if(miss.length)o.cover.push(`${t} ${len}: ${miss}`);if(len==='short'&&P.mins>30)o.cover.push(`${t} short is ${P.mins} min`);}}
       // Supersets only ever pair lifts at the same spot
       const shot=[];for(const t of ['Strength','Size','Pump']){_gymLen='coach';const P=planGymSession(t);P.rows.forEach(r=>{if(r.pairWith&&exStation(r.name)!==exStation(r.pairWith))shot.push(`${r.name}+${r.pairWith}`);});}
       if(shot.length)o.cover.push(`two-station supersets: ${shot}`);
       getCalendarWeek=keepCW;_gymLen=keepLen;_cdCache={k:'',t:0,v:null};}
      // Legs: held with a race in five days, in (and eased) when the calendar is clear
      getGymContext=()=>({layoff:3,comeback:false,race:null,dRace:5});
      o.held=planGymSession('Strength').rows.some(x=>x.legs);
      getGymContext=()=>({layoff:3,comeback:false,race:null,dRace:null});getGymRacePhase=()=>null;_gcPlanDay=()=>({type:'Rest',runType:'Easy',gym:null,day:'Monday'});
      const leg=planGymSession('Strength').rows.find(x=>x.legs);o.legIn=!!leg;o.legEased=leg&&leg.sets<=2;
      // Swaps are remembered for the slot
      buildGymSession('Strength');restStop();
      const i=gymDraft.exercises.findIndex(e=>e._slot==='Strength.0');
      gymDoSwap(i,'Bench press');o.pref=state.gymSlotPref&&state.gymSlotPref['Strength.0']==='Bench press'&&_progPick('Strength',0)==='Bench press'&&!!gymDraft.exercises[i]._tgtOverride;
      delete state.gymSlotPref['Strength.0'];saveState();
      // Logging the warm-ups starts a gap timer before the first working set, sized to it
      {buildGymSession('Strength');restStop();const j=gymDraft.exercises.findIndex(e=>_wuPlan(e).length);
       if(j>=0){gymLogWarmups(j);o.wuGap=restEndsAt>0&&restTotal>=45&&restTotal<=150&&/Warm-ups done/.test(document.getElementById('rest-overlay-label').textContent);restStop();}else o.wuGap=true;
       gymDiscardSession();buildGymSession('Strength');restStop();}
      // Finish screen says what each lift does next time
      gymDraft.exercises[1].sets=S(40,[10,10,10]);openGymFinish();o.nextTime=document.querySelectorAll('#gym-finish-content .gf-nx').length;closeModal('gym-save-modal');
      gymDiscardSession();
      // Rest starts at 2 min for compounds and 75 s for isolation; auto-saved library rests
      // don't count, one you set yourself does
      o.restBase=[_restBase('Plate bench press'),_restBase('Lateral Raises')];
      {const pr=loadGymProg();pr['Lateral Raises']=pr['Lateral Raises']||{history:[]};const keepR={...pr['Lateral Raises']};pr['Lateral Raises'].restSeconds=90;pr['Lateral Raises'].restUser=true;saveGymProg(pr);
       o.restUser=_restBase('Lateral Raises');const pr2=loadGymProg();pr2['Lateral Raises']=keepR;saveGymProg(pr2);}
      // The session clock follows the pace: slow sets push the finish out, quick ones pull it in
      const pace=gap=>{buildGymSession('Strength');restStop();const ex=gymDraft.exercises[0],t0=Date.now()-4*gap*1000;
        ex.sets=[0,1,2].map(j=>({weight:'60',reps:'8',warmup:false,_at:t0+j*gap*1000,_rest:120}));
        const P=_gymProj(),r={f:P.pace.f,end:P.end,plan:gymDraft.planMins};gymDiscardSession();return r;};
      o.slow=pace(330);o.quick=pace(95);
      // The programme card: this week, 9 weeks of consistency, balance bars
      showPage('train');switchTrainTab('gym');o.card=!!document.querySelector('.gpc h3')&&document.querySelectorAll('.gpc-con > div').length===9&&document.querySelectorAll('.gpc-b').length===5;
      // The picker shows the programme first
      showPage('train');switchTrainTab('gym');gymBackToPlan();gymShowOtherTypes();o.tiles=document.querySelectorAll('.gp-types button').length;
      // Strength done today, Size is next
      const g=loadGymData();g.push({date:dk(today()),type:'Strength',ts:Date.now(),exercises:[{name:'Plate bench press',sets:S(60,[8,8,8])}]});saveGymData(g);
      _gymAutoCache={t:0,v:null};o.next=_coachGymType();
    }catch(e){o.err=e.message+' '+(e.stack||'').split('\n')[1];}
    getGymContext=keep.gc;_gcReadyKey=keep.rk;getGymRacePhase=keep.ph;_gcPlanDay=keep.pd;
    return o;});
  check(!r.err,`programme threw: ${r.err}`);
  check(r.zones,'heart-rate targets don\'t match the watch zones');
  check(r.target,'gym target not moved to 2 for the programme');
  check(r.plans&&r.plans.every(n=>n>=3),`programme sessions too thin: ${JSON.stringify(r.plans)}`);
  check(r.weights&&r.weights.Chest===1&&r.weights.Triceps===0.5,`bench isn't 1 chest + 0.5 triceps: ${JSON.stringify(r.weights)}`);
  check(r.up&&r.up.weight===52.5&&r.up.reps===8,`top of the range didn't add weight: ${JSON.stringify(r.up)}`);
  check(r.rep&&r.rep.weight===50&&r.rep.reps===10,`inside the range didn't add a rep: ${JSON.stringify(r.rep)}`);
  check(r.under&&r.under.weight<59&&r.under.reps===8&&r.under.tag==='New range',`under the range didn't lighten: ${JSON.stringify(r.under)}`);
  check(r.bw&&r.bw.tag==='Add load',`bodyweight at the top didn't say add load: ${JSON.stringify(r.bw)}`);
  check(r.fresh&&r.fresh.tag==='New'&&r.fresh.weight==null,'a new lift got a made-up weight');
  check(r.cover&&!r.cover.length,`a muscle loses its direct lift: ${JSON.stringify(r.cover)}`);
  check(r.held===false,'legs programmed five days before a race');
  check(r.legIn&&r.legEased,'legs missing (or not eased in) on a clear day');
  check(r.pref,'swap in a programme slot not remembered');
  check(r.restBase&&r.restBase[0]===120&&r.restBase[1]===75,`rest doesn't start at 2 min / 75 s: ${JSON.stringify(r.restBase)}`);
  check(r.restUser===90,`your own rest isn't the starting point: ${r.restUser}`);
  check(r.slow&&r.slow.f>1.05&&r.quick&&r.quick.f<0.95&&r.slow.end>r.quick.end,`session clock ignores the pace: ${JSON.stringify([r.slow,r.quick])}`);
  check(r.wuGap,'no timer between the last warm-up and the first working set');
  check(r.nextTime>=1,'finish screen has no next-time targets');
  check(r.card,'programme card missing or incomplete');
  check(r.tiles===3,`programme tiles: ${r.tiles}`);
  check(r.next==='Size',`after Strength the coach picked ${r.next}`);
  check(errors.length===0,`programme: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// A race later this week counts towards "km to go", so the debrief has to name it
// (it once said "24 km to go: Saturday's 1 km shakeout" and left the race out).
async function raceWeekDebrief(browser){
  const dayIdx=(new Date().getDay()+6)%7;if(dayIdx>=5)return;   // needs a race at least two days after today
  const {ctx,page,errors}=await boot(browser,d=>{const t=new Date();t.setDate(t.getDate()+(6-dayIdx));const ds=t.getFullYear()+'-'+String(t.getMonth()+1).padStart(2,'0')+'-'+String(t.getDate()).padStart(2,'0');d.state.race.date=ds;d.state.race.km=21.1;});
  const r=await page.evaluate(()=>{const cw=getCalendarWeek(0),td=dk(today());
    const hasRace=!!cw&&cw.days.some(d=>d.ds>td&&d.planned.some(x=>x.type==='Race'));
    const lines=getRunDebriefPlanLines({date:td});const nx=getNextRunAfterToday();
    return{hasRace,lines,next:nx&&nx.later};});
  if(r.hasRace){
    check(r.lines.some(l=>/to go this week.*km race(?![-\w])/.test(l)),`debrief "km to go" leaves the race out: ${JSON.stringify(r.lines)}`);
    check(r.next&&r.next.some(l=>/km race(?![-\w])/.test(l)),`"next up" leaves the race out: ${JSON.stringify(r.next)}`);
  }
  check(errors.length===0,`race-week debrief: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// Race week with a few km left over besides the race: they used to fall off the plan as
// "plus 2 km on top of any run" beside a 1 km shakeout. They go to the shakeout now, and the
// card's "runs left" names the race, so what's done plus what's left is the week's total.
async function raceWeekLeftovers(browser){
  const dayIdx=(new Date().getDay()+6)%7;if(dayIdx>2)return;   // needs Thu, Sat and Sun still to come
  const iso=x=>`${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`;
  const {ctx,page,errors}=await boot(browser,d=>{const now=new Date(),sun=new Date(now),mon=new Date(now);sun.setDate(now.getDate()+6-dayIdx);mon.setDate(now.getDate()-dayIdx);
    d.state.race.date=iso(sun);d.state.race.km=21.1;d.run=d.run.filter(r=>r.date<iso(mon));
    d.run.push({date:iso(now),km:10.2,time:'1:02:00',effort:'Easy',hr:145,startTime:'07:30',loggedAt:Date.now()});
    d.state.availCustom=true;d.state.avail=[0,1,2,3,4,5,6].map(i=>({run:[dayIdx,3,5,6].includes(i),long:i>=5,gym:i===2&&dayIdx!==2}));});
  const r=await page.evaluate(()=>{const _b=buildYearPlan;
    buildYearPlan=function(...a){const p=_b.apply(this,a);if(p.weeks[0]&&a[0].getTime()===getMonday(today()).getTime())p.weeks[0].target=34;return p;};
    const w=getYearGoalWeek();renderToday();const m=document.body.innerText.match(/runs? left:[^\n]*/);buildYearPlan=_b;
    return{topUp:w.topUp,sum:w.weekKm+w.open.reduce((a,x)=>a+x.left,0),target:w.target,shake:(w.open.find(x=>x.sub==='Shakeout')||{}).left,txt:m&&m[0]};});
  check(r.topUp===0,`race week: ${r.topUp} km left as "on top of any run"`);
  check(Math.abs(r.sum-r.target)<0.5,`race week: done + left is ${r.sum.toFixed(1)}, not the week's ${r.target} km`);
  check(r.shake==null||r.shake>=2.5,`race week: shakeout is only ${r.shake} km`);
  check(r.txt&&/km race/.test(r.txt),`race week: "runs left" leaves out the race: ${r.txt}`);
  check(errors.length===0,`race-week leftovers: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// Logging never ticks a habit for you (the owner asked for this: ticking is the point, and
// the tick is where the animation lives). Weight, vape and a long run all leave the boxes empty.
async function stepsFromRuns(browser){
  const {ctx,page,errors}=await boot(browser);
  const r=await page.evaluate(()=>{const ds=dk(today());
    state.customGoals=[...(state.customGoals||[]),
      {id:'hw',name:'Weight and bodyfat logged',type:'daily',inputStyle:'check'},
      {id:'hv',name:'Vape logged',type:'daily',inputStyle:'check'}];
    ['steps','hw','hv'].forEach(id=>delete state.data[`${ds}:check:${id}`]);
    const runs=loadRunData();runs.push({date:ds,km:21,time:'1:50:00',effort:'Easy',loggedAt:Date.now()});saveRunData(runs);
    document.getElementById('health-weight-input').value='80';saveWeight();
    _vapEditTs=null;document.getElementById('vaping-puffs-input').value='40';saveVaping();
    return{steps:getCheck(ds,'steps'),w:getCheck(ds,'hw'),v:getCheck(ds,'hv'),
      gone:typeof autoTickHabit+','+typeof autoTickStepsFromRuns,
      logged:[loadHealthData().some(e=>e.date===ds&&e.weight===80),loadVapingData().some(e=>e.date===ds&&e.puffs===40)]};});
  check(r.logged[0]&&r.logged[1],`logging for the no-auto-tick check didn't save: ${r.logged}`);
  check(!r.steps&&!r.w&&!r.v,`logging ticked a habit for you (steps ${r.steps}, weight ${r.w}, vape ${r.v})`);
  check(r.gone==='undefined,undefined',`auto-tick functions still exist: ${r.gone}`);
  check(errors.length===0,`no auto-tick: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// The coach's week is the Plan card's day tiles (~47px wide; they replaced ~34px chips):
// every label has to fit (a chip once said "STRENGTH").
async function weekChipsFit(browser){
  const {ctx,page,errors}=await boot(browser);
  await page.evaluate(()=>{showPage('today');});await page.waitForTimeout(300);
  const r=await page.evaluate(()=>{const over=[];if(!document.querySelector('#plan-cal-wrap .pl-wk .pt'))return null;
    const tryAll=()=>document.querySelectorAll('#plan-cal-wrap .pl-wk .pt small,#plan-cal-wrap .pl-wk .pt .g,#plan-cal-wrap .pl-wk .pt b').forEach(e=>{const tile=e.closest('.pt').clientWidth;if(e.scrollWidth>e.clientWidth+1||Math.max(e.scrollWidth,e.getBoundingClientRect().width)>tile+1)over.push(`${e.textContent} ${e.scrollWidth}/${e.clientWidth}/${Math.round(e.getBoundingClientRect().width)} in ${tile} (${getComputedStyle(e).fontFamily.split(',')[0]}, fonts ${document.fonts.status})`);});
    tryAll();
    // Every gym type the coach can put on a day, on its own and under a run.
    const _g=getCalendarWeek;
    for(const t of ['Strength','Size','Push','Pull','Legs','Upper body','Gym','Custom']){
      getCalendarWeek=o=>{const w=_g(o);if(o===0&&w){w.days.forEach(d=>{if(!d.done.length)d.gym=t;});}return w;};
      renderPlanCalendar();tryAll();
    }
    getCalendarWeek=_g;renderPlanCalendar();return over;});
  check(r!==null,'coach\'s week tiles not shown on Today');
  check(!r||r.length===0,`coach's week labels too wide for the tile: ${JSON.stringify(r)}`);
  check(errors.length===0,`week chips: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// Today's look: one label style on every card, the same gap between cards, and the
// actions under today's plan are buttons that fit inside the card (owner's design sweep).
async function todayLook(browser){
  const {ctx,page,errors}=await boot(browser);
  await page.evaluate(()=>{showPage('today');});await page.waitForTimeout(400);
  const r=await page.evaluate(()=>{const sel='.tk-eye,.rd-eyebrow,.today-plan-lbl,.habits-h span,.brief-h,.year-goal-head span:first-child,.pl-eye,.rm-eyebrow,.tw-eye';
    const labels=[...document.querySelectorAll('#page-today '+sel)].filter(e=>e.offsetHeight).map(e=>{const s=getComputedStyle(e);return{t:e.textContent.trim().slice(0,20),f:s.fontSize+' '+s.fontWeight+' '+s.fontFamily.split(',')[0]};});
    const cards=[...document.querySelectorAll('#page-today .rings-card,#page-today .rm-strip,#page-today .rm-card,#page-today .rd-card,#page-today .today-plan-cell,#page-today .goal-stack,#page-today .brief-card,#page-today .anomaly-banner,#page-today .tw-card,#page-today .wr-card,#page-today .pl-card,#page-today .year-goal-card')].filter(e=>e.offsetHeight).sort((a,b)=>a.getBoundingClientRect().top-b.getBoundingClientRect().top);
    const gaps=[];for(let i=1;i<cards.length;i++){const a=cards[i-1].getBoundingClientRect(),b=cards[i].getBoundingClientRect();if(a.bottom<=b.top)gaps.push([cards[i-1].className.split(' ')[0],cards[i].className.split(' ')[0],Math.round(b.top-a.bottom)]);}
    const cell=document.querySelector('#today-plan-cell'),acts=cell&&cell.querySelector('.tp-acts');let fit=null;
    if(acts){const c=cell.getBoundingClientRect(),bs=[...acts.querySelectorAll('button')];
      fit=getComputedStyle(acts).display==='flex'&&getComputedStyle(acts).borderTopStyle==='solid'&&bs.length>0
        &&bs.every(b=>{const q=b.getBoundingClientRect();return q.left>=c.left&&q.right<=c.right&&b.scrollWidth<=b.clientWidth+1;});}
    return{labels,gaps,fit,n:cards.length};});
  const styles=[...new Set(r.labels.map(l=>l.f))];
  check(r.labels.length>=6&&styles.length===1,`Today's card labels don't share one style: ${JSON.stringify(r.labels)}`);
  const off=r.gaps.filter(g=>Math.abs(g[2]-12)>1);
  check(r.n>=6&&off.length===0,`uneven gaps between Today's cards: ${JSON.stringify(r.gaps)}`);
  check(r.fit===true,'the actions under today\'s plan spill out of the card or aren\'t buttons');
  check(errors.length===0,`today look: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// Today's order is what you need next: the plan before a normal readiness card you've
// already checked in for; readiness first while it needs you or says something's off; race
// mode leads only from race eve. And the plan's fuel line doesn't advise a time that's gone.
async function todayOrder(browser){
  const {ctx,page,errors}=await boot(browser);
  const td=await page.evaluate(()=>dk(today()));
  await page.clock.setFixedTime(new Date(`${td}T08:30:00`));
  await page.evaluate(()=>{_cwMemo={};showPage('today');renderToday();window.scrollTo(0,0);});await page.waitForTimeout(300);
  const r=await page.evaluate(()=>{const ids=[...document.querySelector('#page-today .today-hero').children].map(e=>e.id),at=id=>ids.indexOf(id);
    const rd=computeReadiness(),o=(x,race)=>{const keep=state.race;if(race!==undefined){state.race=race==null?null:{...keep,date:dk(addDays(today(),race))};}const L=_todayOrder(x,true);state.race=keep;return L;};
    const before=(L,a,b)=>L.indexOf(a)<L.indexOf(b);
    const ok={key:'ready'},fresh={hasMorning:true,state:{key:'ready'}},off={hasMorning:true,state:{key:'pace'}};
    return{state:rd&&rd.state&&rd.state.key,checked:!!(rd&&rd.hasMorning),
      dom:{planFirst:at('today-plan-cell')<at('readiness-hero'),habitsBeforeRd:at('goal-stack')<at('readiness-hero'),planTop:Math.round(document.getElementById('today-plan-cell').getBoundingClientRect().top)},
      normal:before(o(fresh),'today-plan-cell','readiness-hero')&&before(o(fresh),'goal-stack','readiness-hero'),
      notIn:before(o({hasMorning:false,state:null}),'readiness-hero','today-plan-cell'),
      offFirst:before(o(off),'readiness-hero','today-plan-cell'),
      race4:before(o(fresh,4),'goal-stack','race-mode'),race9:before(o(fresh,9),'goal-stack','race-mode'),
      race1:before(o(fresh,1),'race-mode','today-plan-cell'),race0:before(o(fresh,0),'race-mode','today-plan-cell'),raceAfter:before(o(fresh,-2),'race-mode','today-plan-cell'),
      week:before(_todayOrder(null,false),'readiness-hero','today-plan-cell'),
      all:o(fresh).length===o(off).length};});
  if(r.checked&&(r.state==='ready'||r.state==='go'))check(r.dom.planFirst&&r.dom.habitsBeforeRd&&r.dom.planTop<700,`checked in and ${r.state}: today's plan should lead and readiness follow the habits ${JSON.stringify(r.dom)}`);
  check(r.normal&&r.notIn&&r.offFirst,`readiness in the wrong place: normal below habits ${r.normal}, not checked in first ${r.notIn}, off-normal first ${r.offFirst}`);
  check(r.race4&&r.race9&&r.race1&&r.race0&&r.raceAfter,`race mode in the wrong place ${JSON.stringify({d4:r.race4,d9:r.race9,d1:r.race1,d0:r.race0,after:r.raceAfter})}`);
  check(r.week&&r.all,'browsing a week or an off day loses a card or the week score moves');
  // Fuel: at 12:30 with a usual 07:30 run still to do, ask for today's time; at 07:00, the advice
  const fuel=async hm=>{await page.clock.setFixedTime(new Date(`${td}T${hm}:00`));
    return page.evaluate(()=>{const T=getSessionTimes();if(!T)return null;state.trainAtToday=null;const w=getCalendarWeek(0),d=w.days.find(x=>x.isToday),run=d.planned.find(x=>x.km>=4&&x.type!=='Race');if(!run||d.done.length)return null;
      const u=run.type==='Long'||run.km>=16?(T.long!=null?T.long:T.run[d.i]):T.run[d.i];if(u==null)return null;
      _cwMemo={};renderToday();const el=[...document.querySelectorAll('#today-plan-cell .tp-why')].find(e=>/^Fuel/.test(e.textContent));return{u,t:el?el.textContent:'',box:!!document.querySelector('#today-plan-cell .tp-at input')};});};
  const early=await fuel('06:30');
  if(early&&early.u>=7*60&&early.u<=10*60){const late=await fuel(String(Math.floor((early.u+90)/60)).padStart(2,'0')+':'+String((early.u+90)%60).padStart(2,'0'));
    check(!/come and gone/.test(early.t)&&/run (around|at)/i.test(early.t),`fuel before the usual time should advise: ${early.t}`);
    check(late&&/come and gone/.test(late.t)&&late.box,`fuel 90 min after the usual time with nothing logged should ask for today's time: ${late&&late.t}`);}
  check(errors.length===0,`today order: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// The habit bar on this week's tiles: how that day's habits went, as a small progress bar
// inside the tile (inset, with its track), its fill matching the habits ticked that day.
async function tileHabitBar(browser){
  const {ctx,page,errors}=await boot(browser);
  await page.evaluate(()=>{showPage('today');});await page.waitForTimeout(300);
  const r=await page.evaluate(()=>{const w=getCalendarWeek(0),out=[];
    document.querySelectorAll('#plan-cal-wrap .pl-card>.pl-wk .pt').forEach((t,i)=>{const d=w.days[i],gs=goalsActiveOn(d.ds),hb=t.querySelector('.hb');
      if(!(d.past||d.isToday)||!gs.length){if(hb)out.push(`${d.ds}: a bar on a day still to come`);return;}
      if(!hb){out.push(`${d.ds}: no habit bar`);return;}
      const T=t.getBoundingClientRect(),H=hb.getBoundingClientRect(),f=hb.querySelector('span'),want=gs.filter(g=>goalDone(d.ds,g)).length/gs.length;
      if(H.left-T.left<4||T.right-H.right<4||T.bottom-H.bottom<3)out.push(`${d.ds}: bar not inset in the tile`);
      if(getComputedStyle(hb).backgroundColor==='rgba(0, 0, 0, 0)')out.push(`${d.ds}: bar has no track`);
      if(!f||Math.abs(f.getBoundingClientRect().width-H.width*want)>1.5)out.push(`${d.ds}: fill ${f&&Math.round(f.getBoundingClientRect().width)} of ${Math.round(H.width)}, habits ${Math.round(want*100)}%`);
      if(!/habits \d+ of \d+/.test(t.getAttribute('aria-label')))out.push(`${d.ds}: label doesn't say the habits`);});
    // A day with every habit ticked earns the star; the others don't
    const d0=w.days.find(d=>d.past&&goalsActiveOn(d.ds).length);
    if(d0){goalsActiveOn(d0.ds).forEach(g=>{if(g.inputStyle==='check')state.data[`${d0.ds}:check:${g.id}`]=true;else state.data[`${d0.ds}:text:${g.id}`]='x';});_cwMemo={};renderPlanCalendar();
      const tiles=[...document.querySelectorAll('#plan-cal-wrap .pl-card>.pl-wk .pt')];
      tiles.forEach((t,i)=>{const dd=w.days[i],gs=goalsActiveOn(dd.ds),all=(dd.past||dd.isToday)&&gs.length&&gs.every(g=>goalDone(dd.ds,g)),star=t.querySelector('.hb-star');
        if(!!all!==!!star)out.push(`${dd.ds}: ${all?'every habit done but no star':'a star without every habit done'}`);
        if(star){const T=t.getBoundingClientRect(),S=star.getBoundingClientRect();if(S.right>T.right-2||S.bottom>T.bottom-1)out.push(`${dd.ds}: star spills out of the tile`);
          if(!/every habit done/.test(t.getAttribute('aria-label')))out.push(`${dd.ds}: label doesn't say every habit's done`);}});}
    return out;});
  check(r.length===0,`tile habit bars: ${r.join(' | ')}`);
  check(errors.length===0,`tile habit bars: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// "Training time today": iOS fills the time box with the current time and fires change as
// soon as the picker opens. That mustn't save (it once did, and the re-render orphaned the
// picker); the time you land on saves when the picker closes, and your usual time clears it.
async function trainingTimeToday(browser){
  const {ctx,page,errors}=await boot(browser);
  const r=await page.evaluate(()=>{try{const q=()=>document.querySelector('.tp-at input');const i0=q();if(!i0)return null;
    const out={label:i0.closest('.tp-at').innerText,usual:i0.value};
    i0.value='09:55';i0.dispatchEvent(new Event('input',{bubbles:true}));i0.dispatchEvent(new Event('change',{bubbles:true}));
    out.afterOpen=state.trainAtToday;out.sameBox=q()===i0;
    i0.value='09:52';i0.dispatchEvent(new Event('change',{bubbles:true}));i0.dispatchEvent(new Event('blur'));
    out.saved=state.trainAtToday&&state.trainAtToday.m;out.shown=q()&&q().value;out.back=!!document.querySelector('.tp-at button');
    const i2=q();i2.value=out.usual;i2.dispatchEvent(new Event('blur'));out.cleared=state.trainAtToday;
    return out;}catch(e){return{err:e.message};}});
  check(r!==null,'training time today: control not shown');
  check(!(r&&r.err),`training time today: ${r&&r.err}`);
  if(r&&!r.err){
    check(/Training time today/.test(r.label)&&r.usual,`training time today: label/usual time: ${JSON.stringify(r.label)} ${r.usual}`);
    check(r.afterOpen==null&&r.sameBox,`training time today: saved while the picker was still open: ${JSON.stringify(r.afterOpen)}`);
    check(r.saved===9*60+52&&r.shown==='09:52'&&r.back,`training time today: picked time not saved/shown: ${JSON.stringify(r)}`);
    check(r.cleared==null,`training time today: picking your usual time didn't clear it: ${JSON.stringify(r.cleared)}`);
  }
  check(errors.length===0,`training time today: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// The race card: the start-time box mustn't save when the picker opens (iOS fires change
// with the current time; it once set a 12:24 start by itself), "Set start time" does; and
// the race can be edited from the card and from its plan sheet.
async function raceCardEdit(browser){
  const {ctx,page,errors}=await boot(browser,d=>{const t=new Date();t.setDate(t.getDate()+4);
    d.state.race.date=`${t.getFullYear()}-${String(t.getMonth()+1).padStart(2,'0')}-${String(t.getDate()).padStart(2,'0')}`;d.state.race.km=21.1;delete d.state.race.start;});
  const r=await page.evaluate(async()=>{try{const out={};const i=document.getElementById('rw-start');out.box=!!i;if(!i)return out;
    i.value='12:24';i.dispatchEvent(new Event('change',{bubbles:true}));i.dispatchEvent(new Event('blur'));out.afterOpen=state.race.start||null;
    i.value='09:30';[...document.querySelectorAll('.rw-start button')][0].click();out.set=state.race.start;
    out.cardEdit=[...document.querySelectorAll('.rm-card .rm-acts button')].some(b=>/Edit race/.test(b.textContent));
    openRacePlan();await new Promise(r=>setTimeout(r,300));
    const sh=document.getElementById('session-detail-content');out.stats=sh.querySelectorAll('.rp-stats>div').length;
    out.closes=[...document.querySelectorAll('#session-detail-modal button')].filter(b=>/^(Close|Cancel|Later)$/.test(b.textContent.trim())&&b.offsetParent!==null).length;
    const eb=[...sh.querySelectorAll('button')].find(b=>/Edit race/.test(b.textContent));out.sheetEdit=!!eb;
    if(eb){eb.click();await new Promise(r=>setTimeout(r,500));out.modal=document.getElementById('race-modal').classList.contains('open')||getComputedStyle(document.getElementById('race-modal')).display!=='none';
      out.km=document.getElementById('race-km-input').value;out.start=document.getElementById('race-start-input').value;}
    return out;}catch(e){return{err:e.message};}});
  check(!r.err,`race card edit: ${r.err}`);
  check(r.box&&r.afterOpen==null,`race start saved without pressing Set: ${JSON.stringify(r)}`);
  check(r.set==='09:30',`"Set start time" didn't save: ${JSON.stringify(r)}`);
  check(r.cardEdit&&r.sheetEdit,`no "Edit race" on the race card / plan sheet: ${JSON.stringify(r)}`);
  check(r.closes===1,`race plan sheet: ${r.closes} close buttons, not one`);
  check(r.stats>=2,`race plan sheet: target/goal/predicted tiles missing: ${r.stats}`);
  check(r.modal&&r.km==='21.1'&&r.start==='09:30',`"Edit race" didn't open the race with its details: ${JSON.stringify(r)}`);
  check(errors.length===0,`race card edit: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// Meal top-ups: a food the day's meals already have isn't added again (60 g dates at
// breakfast with dates in dinner), and an added food shows as its own line, not in the name.
async function mealTopUps(browser){
  const meal=(timing,name,items)=>({timing,at:null,name,kcal:300,protein:20,carbs:40,fat:6,items});
  const day=[meal('breakfast','Shake',[{item:'Porridge oats',qty:50,unit:'g'}]),meal('lunch','Chicken with rice and almonds',[{item:'Chicken',qty:150,unit:'g'},{item:'Almonds',qty:30,unit:'g'}]),
    meal('dinner','Chicken and veg with rice and dates',[{item:'Chicken',qty:250,unit:'g'},{item:'Dates',qty:30,unit:'g'}])];
  const {ctx,page,errors}=await boot(browser,d=>{d.state.mealPlan={title:'Test plan',dayTypes:Object.fromEntries(['rest','easy','long','gym','run_gym','race'].map(k=>[k,JSON.parse(JSON.stringify(day))]))};});
  const r=await page.evaluate(()=>{try{const cw=getCalendarWeek(0),out=[];
    // Not today: today's extras go only on meals still ahead by the real clock (covered by the
    // frozen-clock tests), so the whole-day rules here would depend on when the suite runs.
    cw.days.filter(d=>d.ds!==dk(today())).forEach(d=>{const F=dayFood(d);if(!F)return;
      F.L.forEach(x=>(x.m.adds||[]).forEach(a=>{const others=F.L.filter(y=>y!==x||true).map(y=>(y.m.name||'')+' '+(y.m.items||[]).slice(0,y.m.baseN!=null?y.m.baseN:undefined).map(i=>i.item).join(' ')).join(' ');
        const k=Object.keys(TOPUPS).find(k=>TOPUPS[k].label===a);
        const preRun=F.run.km>0&&F.sess&&F.sess.S!=null&&x.t!=null&&F.sess.S-x.t>=0&&F.sess.S-x.t<=180;
        out.push({ds:d.ds,k,type:F.type,run:F.run.km>0,slot:x.slot,timing:x.m.timing,add:a,dup:TOPUPS[k].kw.test(others),inName:/ \+ /.test(x.m.name),fattyPre:preRun&&TOPUPS[k].fat>=5});}));});
    // Meals whose time has passed fold to a line (so this depends on the time of day): open them all
    ['breakfast','lunch','dinner','pre','post','snack','evening'].forEach(k=>_mealOpen.add(k));
    renderToday();const el=document.querySelector('.meals-card');
    const mp=(name,items)=>{const P=mealParts({name,items:items.map(i=>({item:i,qty:1,unit:''}))});return P.name+'|'+P.side.map(i=>i.item).join(',');};
    const parts=[mp('Pork mince and veg with rice and almonds',['Pork mince','Rice','Almonds']),mp('Cut shake with toast and peanut butter',['Oats','Wholemeal bread','Peanut butter']),
      mp('Chicken sandwich',['Chicken','Bread']),mp('Dates',['Dates']),mp('Chicken and veg with rice, plus dates (other half for lunch tomorrow)',['Chicken breast','Mixed veg','Rice','Dates'])];
    // Today's card: big status, "X of about Y kcal" detail, and protein / carbs / fat tiles
    const hd=el&&el.querySelector('.meals-mac3')?el.querySelector('.meals-mac3').innerText.replace(/\n/g,' '):'',st=el&&el.querySelector('.meals-st')?el.querySelector('.meals-st').textContent:'',
      meta=el&&el.querySelector('.today-plan-meta')?el.querySelector('.today-plan-meta').textContent:'';
    const dd=cw.days.find(x=>x.isToday),D=dayMeals(dd,true),FD=dayFood(dd),fat=FD.L.filter(x=>!x.skip&&!x.m.none).reduce((a,x)=>a+(x.m.fat||0),0);
    return{hd,st,meta,gp:D.gap,fatOK:D.fat===fat&&/Fat\s*\d+ g/i.test(hd)&&hd.includes(`${fat} g`),adds:out,parts,lines:el?el.querySelectorAll('.meal-add').length:-1,sides:el?el.querySelectorAll('.meal-side').length:-1,names:el?[...el.querySelectorAll('.meal-it>b')].map(b=>b.textContent):[]};}catch(e){return{err:e.message};}});
  check(!r.err,`meal top-ups: ${r.err}`);
  if(!r.err){
    check(r.adds.length>0,'meal top-ups: no top-ups at all with 900 kcal of meals');
    const dup=r.adds.filter(a=>a.dup);check(dup.length===0,`meal top-ups: added a food the day already has: ${JSON.stringify(dup.slice(0,3))}`);
    check(r.adds.every(a=>!a.inName),'meal top-ups: added food is still glued onto the meal name');
    // The day's header: fat totalled too, and the need vs what the meals give
    check(r.fatOK,`meals header: fat missing or wrong: ${r.hd}`);
    // Headline: the kind of food day, from the training; kcal in the detail line
    check(/^(Race day|Carb up|Long run fuel|Session fuel|Run \+ gym fuel|Run day fuel|Recovery day|Gym day|Rest day)$/i.test(r.st.trim())&&/[\d,]+ kcal/.test(r.meta),`meals header: no food-day headline / kcal line: ${JSON.stringify([r.st,r.meta])}`);
    check(/^Needs about [\d,]+ kcal today · the plan('s| gives)/.test(r.gp),`meals: the week view's "needs about … kcal" line is missing: ${JSON.stringify(r.gp)}`);
    // Main vs side: "with rice and almonds" reads as if the almonds are in the dish
    check(JSON.stringify(r.parts)===JSON.stringify(['Pork mince and veg with rice|Almonds','Cut shake|Wholemeal bread,Peanut butter','Chicken sandwich|','Dates|','Chicken and veg with rice (other half for lunch tomorrow)|Dates']),`meal sides split wrong: ${JSON.stringify(r.parts)}`);
    check(r.sides>0&&r.names.every(n=>!/and (almonds|dates)/.test(n)),`meal sides: today's card still has sides in the name: ${JSON.stringify(r.names)}`);
    // The meal-plan author's rules (Dec 2026)
    const pbN={};r.adds.filter(a=>a.k==='toast').forEach(a=>{pbN[a.ds]=(pbN[a.ds]||0)+1;});
    check(Object.values(pbN).every(v=>v<=1),`meal top-ups: peanut butter more than once in a day: ${JSON.stringify(pbN)}`);
    check(!r.adds.some(a=>a.k==='toast'&&a.type==='run_gym'),'meal top-ups: peanut butter on a run + gym day');
    check(!r.adds.some(a=>a.fattyPre),`meal top-ups: a fatty top-up in the 3 hours before a run: ${JSON.stringify(r.adds.filter(a=>a.fattyPre).slice(0,2))}`);
    check(r.adds.some(a=>a.run&&(a.k==='crumpets'||a.k==='maltloaf')),'meal top-ups: crumpets / malt loaf never used on a run day');
    const byDay={};r.adds.forEach(a=>{(byDay[a.ds]=byDay[a.ds]||[]).push(a);});
    check(Object.values(byDay).every(v=>v.length<2||new Set(v.map(a=>a.slot+a.timing)).size>=2),'meal top-ups: two top-ups stacked on one meal');
    check(Object.values(byDay).every(v=>v.some(a=>a.timing==='lunch')),`meal top-ups: lunch isn't the first meal topped up: ${JSON.stringify(Object.values(byDay)[0])}`);
    check(r.lines>0&&r.names.every(n=>!/ \+ /.test(n)),`meal top-ups: today's card doesn't show them as their own lines: ${r.lines} ${JSON.stringify(r.names)}`);
  }
  check(errors.length===0,`meal top-ups: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// An unplanned run after lunch: the extras can't go on meals already eaten, so they go on a
// recovery snack after the run and on dinner.
async function spontaneousRunFood(browser){
  const ctx=await browser.newContext({...devices['iPhone 13'],colorScheme:'dark'});
  const d=makeFixture(new Date()),now=new Date(),iso=x=>`${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`,td=iso(now);
  const meal=(timing,name,items)=>({timing,at:null,name,kcal:350,protein:25,carbs:40,fat:8,items});
  const day=[meal('breakfast','Shake',[{item:'Oats',qty:50,unit:'g'}]),meal('lunch','Chicken wrap',[{item:'Chicken',qty:150,unit:'g'}]),meal('dinner','Pasta',[{item:'Pasta',qty:100,unit:'g'}])];
  d.state.mealPlan={title:'T',dayTypes:Object.fromEntries(['rest','easy','long','gym','run_gym','race'].map(k=>[k,JSON.parse(JSON.stringify(day))]))};
  d.run=d.run.filter(r=>r.date!==td);d.run.push({date:td,km:10,time:'1:00:00',effort:'Easy',hr:145,startTime:'14:00',loggedAt:Date.now()});
  await ctx.addInitScript(d=>{if(sessionStorage.getItem('seeded'))return;sessionStorage.setItem('seeded','1');localStorage.clear();
    localStorage.setItem('wt_v3',JSON.stringify(d.state));localStorage.setItem('gym_data_v1',JSON.stringify(d.gym));localStorage.setItem('run_data_v2',JSON.stringify(d.run));
    localStorage.setItem('health_data_v1',JSON.stringify(d.health));localStorage.setItem('gym_prog_v1',JSON.stringify(d.prog));},d);
  const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.clock.setFixedTime(new Date(`${td}T15:30:00`));await page.goto(FILE);await page.waitForTimeout(700);
  const r=await page.evaluate(()=>{try{const cw=getCalendarWeek(0),dd=cw.days.find(x=>x.isToday),F=dayFood(dd),nowM=15*60+30;
    return{gap:F.target.total-F.food,rows:F.L.map(x=>({t:x.t,timing:x.m.timing,rec:!!x.m.recovery,adds:(x.m.adds||[]).length}))};}catch(e){return{err:e.message};}});
  check(!r.err,`spontaneous run: ${r.err}`);
  if(!r.err&&r.gap>=100){
    const past=r.rows.filter(x=>x.t!=null&&x.t+45<15*60+30&&x.adds);
    check(past.length===0,`spontaneous run: extras put on meals already eaten: ${JSON.stringify(past)}`);
    check(r.rows.some(x=>x.adds),`spontaneous run: the day is short but nothing was added: ${JSON.stringify(r.rows)}`);
  }
  check(errors.length===0,`spontaneous run: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// Today's eaten meals stay as they were: seen at 09:00 on a rest day, then a run logged at
// 14:00 switches the day to the run-day menu, which has a different breakfast. At 15:30 the
// card still shows the rest-day breakfast you ate; dinner (still ahead) follows the run day.
async function eatenMealsHold(browser){
  const ctx=await browser.newContext({...devices['iPhone 13'],colorScheme:'dark'});
  const d=makeFixture(new Date()),now=new Date(),iso=x=>`${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`,td=iso(now),ti=(now.getDay()+6)%7;
  const meal=(timing,name)=>({timing,at:null,name,kcal:500,protein:30,carbs:60,fat:10,items:[{item:name,qty:1,unit:''}]});
  const plan=(b,dn)=>[meal('breakfast',b),meal('lunch','Wrap'),meal('dinner',dn)];
  d.state.mealPlan={title:'T',dayTypes:{rest:plan('Rest shake','Rest pasta'),easy:plan('Run porridge','Run curry'),gym:plan('Rest shake','Rest pasta'),long:plan('Run porridge','Run curry'),run_gym:plan('Run porridge','Run curry'),race:plan('Run porridge','Run curry')}};
  d.state.availCustom=true;d.state.avail=[0,1,2,3,4,5,6].map(i=>({run:i!==ti,long:i>=5&&i!==ti,gym:false}));
  d.run=d.run.filter(r=>r.date!==td);
  // Seeded once (flag in localStorage).
  await ctx.addInitScript(d=>{if(localStorage.getItem('__seeded'))return;localStorage.clear();localStorage.setItem('__seeded','1');
    localStorage.setItem('wt_v3',JSON.stringify(d.state));localStorage.setItem('gym_data_v1',JSON.stringify(d.gym));localStorage.setItem('run_data_v2',JSON.stringify(d.run));
    localStorage.setItem('health_data_v1',JSON.stringify(d.health));localStorage.setItem('gym_prog_v1',JSON.stringify(d.prog));},d);
  const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const names=()=>page.evaluate(()=>{const dd=getCalendarWeek(0).days.find(x=>x.isToday),F=dayFood(dd);return{type:F.type,meals:F.L.map(x=>x.m.name)};});
  await page.clock.setFixedTime(new Date(`${td}T09:00:00`));await page.goto(FILE);await page.waitForTimeout(700);
  const a=await names();
  await page.evaluate(td=>{const r=loadRunData();r.push({date:td,km:10,time:'1:00:00',effort:'Easy',hr:145,startTime:'14:00',loggedAt:Date.now()});saveRunData(r);saveState();},td);
  // Same page, later in the day (a reload can lose a fresh localStorage write on file:// in
  // headless Chromium, which made this flaky).
  await page.clock.setFixedTime(new Date(`${td}T15:30:00`));await page.evaluate(()=>{_cwMemo={};renderToday();});await page.waitForTimeout(300);
  const b=await names();
  check(a.type==='rest'&&a.meals.includes('Rest shake'),`eaten meals: the morning wasn't a rest day: ${JSON.stringify(a)}`);
  check(b.type!=='rest',`eaten meals: logging the run didn't make it a run day: ${JSON.stringify(b)}`);
  check(b.meals.includes('Rest shake')&&!b.meals.includes('Run porridge'),`eaten meals: breakfast changed after the run was logged: ${JSON.stringify(b)}`);
  check(b.meals.includes('Run curry'),`eaten meals: dinner (still ahead) didn't follow the run day: ${JSON.stringify(b)}`);
  check(errors.length===0,`eaten meals: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// Today's food after a run turned out shorter than planned (owner, v239): the Gainz that was on
// the menu while a long run was planned goes with it (it isn't food you had, so it isn't counted),
// unless you'd ticked it; and a lunch you'd eaten keeps its time when a run is logged after it.
async function foodAfterRun(browser){
  const {ctx,page,errors}=await boot(browser);
  const td=await page.evaluate(()=>dk(today()));
  await page.clock.setFixedTime(new Date(`${td}T15:58:00`));
  const r=await page.evaluate(()=>{try{const ds=dk(today()),mk=(n,k)=>({name:n,kcal:k,items:[],timing:'x'});
    const run=(eaten)=>{state.mealSnap={ds,since:0,slots:{post:{m:mk('Gainz',469),t:855},lunch:{m:mk('Wrap',600),t:750}}};
      state.mealEaten=eaten?{ds,slots:eaten}:{ds,slots:{}};
      const L=[{m:mk('Wrap',600),t:915,slot:'lunch'},{m:mk('Dinner',800),t:1110,slot:'dinner'}];_holdEatenMeals(ds,L,null);return L;};
    const a=run({lunch:true}),b=run({lunch:true,post:true}),c=run({lunch:830});
    // ticking records when
    state.mealEaten={ds,slots:{}};toggleMealEaten(ds,'dinner');const tk=state.mealEaten.slots.dinner;toggleMealEaten(ds,'dinner');
    return{a:a.map(x=>[x.m.name,x.t]),b:b.map(x=>x.m.name),c:c.map(x=>[x.m.name,x.t]),tk:typeof tk,off:!mealEaten(ds,'dinner')};}catch(e){return{err:e.message};}});
  check(!r.err,`food after run: ${r.err}`);
  if(!r.err){
    check(!r.a.some(x=>x[0]==='Gainz'),`food after run: the dropped, never-eaten Gainz came back: ${JSON.stringify(r.a)}`);
    check(JSON.stringify(r.a.find(x=>x[0]==='Wrap'))==='["Wrap",750]',`food after run: an eaten lunch moved with the run: ${JSON.stringify(r.a)}`);
    check(r.b.includes('Gainz'),`food after run: a Gainz you ticked eaten went missing: ${JSON.stringify(r.b)}`);
    check(JSON.stringify(r.c.find(x=>x[0]==='Wrap'))==='["Wrap",830]',`food after run: an eaten lunch is later than when it was ticked: ${JSON.stringify(r.c)}`);
    check(r.tk==='number'&&r.off,`food after run: ticking doesn't record when (${r.tk}), or doesn't untick (${r.off})`);}
  // Two easy runs (4 + 3.1 km) on a day whose plan is still listed: 7.1 km, so no Gainz. On a gym + run
  // day the Gainz is out and the post-gym whey stays; at 12 km the Gainz comes back and replaces the whey.
  const g=await page.evaluate(()=>{try{const M=()=>[{timing:'pre',name:'Gainz',kcal:400,items:[{item:'Gainz',qty:125,unit:'g'}]},{timing:'post',name:'Diet whey shake',kcal:115,items:[]}];
    const names=(done,planned,gym)=>applyDistanceRules(M(),{done,planned,gym:gym||null},gym?'run_gym':'easy',null).meals.map(m=>m.name);
    const e=km=>({km,effort:'Easy',time:'30:00'});
    return{two:names([e(4),e(3.1)],[{km:12,sub:'Easy',type:'Easy'}]),twoGym:names([e(4),e(3.1)],[{km:12,sub:'Easy',type:'Easy'}],'Push'),
      second:names([e(4)],[{km:8,sub:'Easy',type:'Easy',second:true}]),plain:names([],[{km:12,sub:'Easy',type:'Easy'}]),plainGym:names([],[{km:12,sub:'Easy',type:'Easy'}],'Push'),
      R:dayRun({done:[e(4),e(3.1)],planned:[{km:12,sub:'Easy',type:'Easy'}]}).km};}catch(e){return{err:e.message};}});
  check(!g.err,`gainz count: ${g.err}`);
  if(!g.err){
    check(!g.two.includes('Gainz')&&g.R===7.1,`gainz: two easy runs (7.1 km) still count the planned run too (${g.R} km, ${g.two})`);
    check(!g.twoGym.includes('Gainz')&&g.twoGym.includes('Diet whey shake'),`gainz: a short run + gym day should have no Gainz and keep the whey: ${g.twoGym}`);
    check(g.second.includes('Gainz'),`gainz: a run still to come this evening (4 done + 8 to come) isn't counted: ${g.second}`);
    check(g.plain.includes('Gainz')&&!g.plainGym.includes('Diet whey shake')&&g.plainGym.includes('Gainz'),`gainz: a planned 12 km (with gym) lost its Gainz or kept the whey: ${g.plain} / ${g.plainGym}`);}
  check(errors.length===0,`food after run: page errors ${errors.join(' | ')}`);
  await ctx.close();
}

// "Eaten" tick: a ticked meal stays as it was shown (extras included), whatever the clock says;
// unticked, it's open again. Today only.
async function mealEatenTick(browser){
  const ctx=await browser.newContext({...devices['iPhone 13'],colorScheme:'dark'});
  const d=makeFixture(new Date()),now=new Date(),iso=x=>`${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`,td=iso(now);
  const meal=(timing,name)=>({timing,at:null,name,kcal:350,protein:25,carbs:40,fat:8,items:[{item:name,qty:1,unit:''}]});
  const day=[meal('breakfast','Shake'),meal('lunch','Wrap'),meal('dinner','Pasta')];
  d.state.mealPlan={title:'T',dayTypes:Object.fromEntries(['rest','easy','long','gym','run_gym','race'].map(k=>[k,JSON.parse(JSON.stringify(day))]))};
  d.run=d.run.filter(r=>r.date!==td);d.run.push({date:td,km:8,time:'0:48:00',effort:'Easy',hr:145,startTime:'07:00',loggedAt:Date.now()});
  await ctx.addInitScript(d=>{if(localStorage.getItem('__seeded'))return;localStorage.clear();localStorage.setItem('__seeded','1');
    localStorage.setItem('wt_v3',JSON.stringify(d.state));localStorage.setItem('gym_data_v1',JSON.stringify(d.gym));localStorage.setItem('run_data_v2',JSON.stringify(d.run));
    localStorage.setItem('health_data_v1',JSON.stringify(d.health));localStorage.setItem('gym_prog_v1',JSON.stringify(d.prog));},d);
  const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.clock.setFixedTime(new Date(`${td}T10:00:00`));await page.goto(FILE);await page.waitForTimeout(700);
  const r=await page.evaluate(td=>{try{const lunch=()=>{_cwMemo={};const dd=getCalendarWeek(0).days.find(x=>x.isToday),F=dayFood(dd);const l=F.L.find(x=>x.m.timing==='lunch');return{name:l.m.name,adds:(l.m.adds||[]).length,total:F.L.reduce((a,x)=>a+(x.m.addN||0),0)};};
    const a=lunch();const btn=[...document.querySelectorAll('.meal-eat')].length;
    toggleMealEaten(td,'lunch');const b=lunch();renderTodayMeals();
    // An eaten meal folds to one line; tapping it opens it again
    const foldLunch=[...document.querySelectorAll('.meal-it.fold')].some(e=>/Lunch/i.test(e.innerText));toggleMealOpen('lunch');const opened=!![...document.querySelectorAll('.meal-eat.on')].length;toggleMealOpen('lunch');
    const on=opened;
    toggleMealEaten(td,'lunch');const c=lunch();
    return{a,b,c,btn,on,foldLunch};}catch(e){return{err:e.message};}},td);
  check(!r.err,`eaten tick: ${r.err}`);
  if(!r.err){
    check(r.btn>0,'eaten tick: no "eaten" button on today\'s meals');
    check(r.a.adds>0,`eaten tick: lunch (still ahead) took no extra to start with: ${JSON.stringify(r.a)}`);
    // Ticked: held exactly as it was shown (its extra counts as eaten), nothing more added
    check(r.b.adds===r.a.adds&&r.on&&r.b.name===r.a.name&&r.b.total<=r.a.total,`eaten tick: a ticked lunch changed or took more: ${JSON.stringify([r.a,r.b])}`);
    check(r.c.adds>0,`eaten tick: unticked lunch didn't open again: ${JSON.stringify(r.c)}`);
    check(r.foldLunch,'eaten tick: an eaten lunch didn\'t fold to one line');
  }
  check(errors.length===0,`eaten tick: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// A morning run: extras shown on breakfast and lunch count as eaten once those meals pass.
// They aren't handed out again, and no "after the run" snack appears in the afternoon (it
// once did at 14:15 for a run done at 08:30).
async function morningRunHold(browser){
  const ctx=await browser.newContext({...devices['iPhone 13'],colorScheme:'dark'});
  const d=makeFixture(new Date()),now=new Date(),iso=x=>`${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`,td=iso(now);
  const meal=(timing,name)=>({timing,at:null,name,kcal:350,protein:25,carbs:40,fat:8,items:[{item:name,qty:1,unit:''}]});
  const day=[meal('breakfast','Shake'),meal('lunch','Wrap'),meal('dinner','Pasta')];
  d.state.mealPlan={title:'T',dayTypes:Object.fromEntries(['rest','easy','long','gym','run_gym','race'].map(k=>[k,JSON.parse(JSON.stringify(day))]))};
  d.run=d.run.filter(r=>r.date!==td);d.run.push({date:td,km:10,time:'1:00:00',effort:'Easy',hr:145,startTime:'07:00',loggedAt:Date.now()});
  await ctx.addInitScript(d=>{if(localStorage.getItem('__seeded'))return;localStorage.clear();localStorage.setItem('__seeded','1');
    localStorage.setItem('wt_v3',JSON.stringify(d.state));localStorage.setItem('gym_data_v1',JSON.stringify(d.gym));localStorage.setItem('run_data_v2',JSON.stringify(d.run));
    localStorage.setItem('health_data_v1',JSON.stringify(d.health));localStorage.setItem('gym_prog_v1',JSON.stringify(d.prog));},d);
  const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const look=()=>page.evaluate(()=>{_cwMemo={};const dd=getCalendarWeek(0).days.find(x=>x.isToday),F=dayFood(dd);
    return{rows:F.L.map(x=>({slot:x.slot,adds:x.m.adds||[]})),portions:F.L.reduce((a,x)=>a+(x.m.addN||0),0)};});
  await page.clock.setFixedTime(new Date(`${td}T08:30:00`));await page.goto(FILE);await page.waitForTimeout(700);
  const a=await look();
  await page.clock.setFixedTime(new Date(`${td}T14:15:00`));const b=await look();
  const lunchA=JSON.stringify((a.rows.find(x=>x.slot==='lunch')||{}).adds),lunchB=JSON.stringify((b.rows.find(x=>x.slot==='lunch')||{}).adds);
  check(a.portions>0,`morning run: no extras in the morning: ${JSON.stringify(a)}`);
  check(!b.rows.some(x=>x.slot==='recovery'),`morning run: an "after the run" snack appeared in the afternoon: ${JSON.stringify(b.rows)}`);
  check(lunchA===lunchB,`morning run: lunch's extras changed once eaten: ${lunchA} → ${lunchB}`);
  check(b.portions<=a.portions,`morning run: extras handed out again: ${a.portions} → ${b.portions}`);
  check(errors.length===0,`morning run: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// A run later than usual, not logged yet: the breakfast that comes after it waits for it
// instead of going past on the clock; logged, breakfast moves after the run and takes extras.
async function lateRunBreakfast(browser){
  const ctx=await browser.newContext({...devices['iPhone 13'],colorScheme:'dark'});
  const d=makeFixture(new Date()),now=new Date(),iso=x=>`${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`,td=iso(now);
  const meal=(timing,name)=>({timing,at:null,name,kcal:350,protein:25,carbs:40,fat:8,items:[{item:name,qty:1,unit:''}]});
  const day=[meal('breakfast','Shake'),meal('lunch','Wrap'),meal('dinner','Pasta')];
  d.state.mealPlan={title:'T',dayTypes:Object.fromEntries(['rest','easy','long','gym','run_gym','race'].map(k=>[k,JSON.parse(JSON.stringify(day))]))};
  d.run=d.run.filter(r=>r.date!==td);
  await ctx.addInitScript(d=>{if(localStorage.getItem('__seeded'))return;localStorage.clear();localStorage.setItem('__seeded','1');
    localStorage.setItem('wt_v3',JSON.stringify(d.state));localStorage.setItem('gym_data_v1',JSON.stringify(d.gym));localStorage.setItem('run_data_v2',JSON.stringify(d.run));
    localStorage.setItem('health_data_v1',JSON.stringify(d.health));localStorage.setItem('gym_prog_v1',JSON.stringify(d.prog));},d);
  const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  // Today as an easy-run day: planned and not run yet, or run at 09:30
  const look=logged=>page.evaluate(logged=>{_cwMemo={};const base=getCalendarWeek(0).days.find(x=>x.isToday);
    const day={...base,gym:null,planned:logged?[]:[{type:'Easy',km:8,sub:'Easy'}],done:logged?[{date:base.ds,km:8,time:'0:48:00',effort:'Easy',startTime:'09:30'}]:[]};
    const F=dayFood(day),b=F.L.find(x=>x.m.timing==='breakfast');return{S:F.sess&&F.sess.S,t:b&&b.t,addN:b?b.m.addN||0:-1};},logged);
  // First look at 10:30: breakfast's usual time has gone by, the run hasn't been logged
  await page.clock.setFixedTime(new Date(`${td}T10:30:00`));await page.goto(FILE);await page.waitForTimeout(700);
  const b=await look(false),a=b;
  await page.clock.setFixedTime(new Date(`${td}T10:45:00`));const c=await look(true);
  check(a.S!=null&&a.S<10*60&&a.t>a.S,`late run: not an early-run day with breakfast after it: ${JSON.stringify(a)}`);
  check(b.addN>0,`late run: breakfast lost its extras while the run wasn't logged yet: ${JSON.stringify(b)}`);
  check(c.t>=9*60+30+48&&c.addN>0,`late run: once logged, breakfast didn't move after the run with extras: ${JSON.stringify(c)}`);
  check(errors.length===0,`late run: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// Race week, the day before the race marked busy: the shakeout moves two days out, and the
// week's km stay on planned days (2.9 km once dropped to "on top of any run").
async function raceWeekBusyEve(browser){
  const dayIdx=(new Date().getDay()+6)%7;if(dayIdx>3)return;   // needs Fri, Sat and Sun still to come
  const iso=x=>`${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`;
  const {ctx,page,errors}=await boot(browser,d=>{const now=new Date(),sun=new Date(now);sun.setDate(now.getDate()+6-dayIdx);d.state.race.date=iso(sun);d.state.race.km=21.1;d.state.race.priority='B';});
  const ui=await page.evaluate(()=>{toggleWeekDay(0,5);const b=[...document.querySelectorAll('#plan-cal-wrap .pl-card>.pl-wk .pt.busy')];const lbl=(document.querySelector('#plan-cal-wrap .pl-busy')||{}).innerText||'';
    const r={busy:b.length,op:b.map(e=>+getComputedStyle(e).opacity),lbl};toggleWeekDay(0,5);return r;});
  check(ui.busy>0&&ui.op.every(o=>o>0.9)&&/Busy: Sat/.test(ui.lbl),`busy day not clearly marked: ${JSON.stringify(ui)}`);
  const r=await page.evaluate(()=>{try{toggleWeekDay(0,5);_cwMemo={};const w=getYearGoalWeek(),cw=getCalendarWeek(0);
    return{topUp:w.topUp,sat:cw.days[5].planned.map(x=>x.sub||x.type),fri:cw.days[4].planned.map(x=>x.sub||x.type),
      sum:w.weekKm+w.open.reduce((a,x)=>a+x.left,0),target:w.target};}catch(e){return{err:e.message};}});
  check(!r.err,`race week, busy eve: ${r.err}`);
  if(!r.err){
    check(r.sat.length===0,`race week, busy eve: something still planned on the busy Saturday: ${r.sat}`);
    check(r.fri.includes('Shakeout'),`race week, busy eve: no shakeout two days out: Fri ${JSON.stringify(r.fri)}`);
    check(r.topUp===0&&Math.abs(r.sum-r.target)<0.5,`race week, busy eve: km left off the planned days: topUp ${r.topUp}, ${r.sum.toFixed(1)} of ${r.target}`);
  }
  check(errors.length===0,`race week, busy eve: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// The week's boxes always add up to its target: whatever's left lands on a run, never
// "on top of any run". Race weeks with a few km beside the race, with and without the
// day before marked busy, across a range of targets.
async function boxesAddUp(browser){
  const dayIdx=(new Date().getDay()+6)%7;if(dayIdx>2)return;
  const iso=x=>`${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`;
  const {ctx,page,errors}=await boot(browser,d=>{const now=new Date(),sun=new Date(now),mon=new Date(now);sun.setDate(now.getDate()+6-dayIdx);mon.setDate(now.getDate()-dayIdx);
    d.state.race.date=iso(sun);d.state.race.km=21.1;d.state.race.priority='B';d.run=d.run.filter(r=>r.date<iso(mon));
    d.run.push({date:iso(now),km:10.2,time:'1:02:00',effort:'Easy',hr:145,startTime:'07:30',loggedAt:Date.now()});});
  const r=await page.evaluate(()=>{try{const out=[],_b=buildYearPlan;
    // As planned; Saturday busy (shakeout moves to Friday); Friday too (no shakeout at all)
    for(const busy of [0,1,2]){if(busy===1)toggleWeekDay(0,5);if(busy===2)toggleWeekDay(0,4);
      for(const T of [31.5,32,33,34,35,36,38,41]){
        buildYearPlan=function(...a){const p=_b.apply(this,a);if(p.weeks[0]&&a[0].getTime()===getMonday(today()).getTime())p.weeks[0].target=T;return p;};
        _cwMemo={};const w=getYearGoalWeek();renderToday();
        const sum=w.weekKm+w.open.reduce((a,x)=>a+x.left,0),txt=document.body.innerText;
        out.push({busy,T,sum:+sum.toFixed(2),topUp:w.topUp,onTop:/on top of any run|km on top/.test(txt)});}}
    buildYearPlan=_b;return out;}catch(e){return{err:e.message};}});
  check(!r.err,`boxes add up: ${r.err}`);
  // Never short; a sliver left over becomes a 1 km run, so up to 1 km over is fine.
  if(!r.err){const bad=r.filter(x=>x.topUp||x.onTop||x.sum<x.T-0.5||x.sum>x.T+1);
    check(bad.length===0,`boxes don't add up to the week: ${JSON.stringify(bad.slice(0,3))}`);}
  check(errors.length===0,`boxes add up: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// B race ("train through"), goal mode: race week is a normal week with a mini-taper (no
// hard session in the 4 days before), the week after is capped at 125% of a normal week,
// and its first three days are 5 km runs at most.
async function bRaceWeeks(browser){
  const dayIdx=(new Date().getDay()+6)%7;if(dayIdx>2)return;
  const iso=x=>`${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`;
  const {ctx,page,errors}=await boot(browser,d=>{const now=new Date(),sun=new Date(now);sun.setDate(now.getDate()+6-dayIdx);
    d.state.race.date=iso(sun);d.state.race.km=21.1;d.state.race.priority='B';d.state.yearRunGoal.capMode='goal';d.state.yearRunGoal.startRemaining+=200;});
  const r=await page.evaluate(()=>{try{_cwMemo={};const w=getYearGoalWeek(),P=w.plan,w1=getYearGoalWeek(1),cw=getCalendarWeek(0);
    const raceI=cw.days.findIndex(d=>d.planned.some(x=>x.type==='Race'));
    return{base:P.base,t0:P.weeks[0].target,k0:P.weeks[0].kind,t1:P.weeks[1].target,k1:P.weeks[1].kind,
      hard:cw.days.filter(d=>d.i>=raceI-4&&d.i<raceI).flatMap(d=>d.planned.filter(x=>/Tempo|Intervals|Sharpener/.test(x.sub||'')).map(x=>d.i+':'+x.sub)),
      early:w1.open.filter(x=>x.day!=null&&x.day<=2&&!x.custom).map(x=>+x.left.toFixed(1))};}catch(e){return{err:e.message};}});
  check(!r.err,`B race: ${r.err}`);
  if(!r.err){
    check(r.k0==='race'&&r.t0>=r.base*0.95,`B race: race week isn't a normal week: ${r.t0} km vs base ${r.base}`);
    check(r.hard.length===0,`B race: a hard session in the 4 days before the race: ${r.hard}`);
    check(r.t1<=Math.round(r.base*1.25)+1,`B race: the week after is more than 125% of normal: ${r.t1} vs base ${r.base}`);
    check(r.early.every(k=>k<=5.5),`B race: a run over 5 km in the first three days after: ${r.early}`);
  }
  check(errors.length===0,`B race: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// A distance you set is marked clearly: a "you set" mark on its day's tile and a "You set
// this distance · Reset" line in that day's detail, whose Reset hands it back to the coach.
async function youSetMark(browser){
  const {ctx,page,errors}=await boot(browser);
  const r=await page.evaluate(async()=>{try{const w=getYearGoalWeek(),x=(w.active||w.open||[]).find(y=>y.type!=='Race'&&y.day!=null&&y.left>1);if(!x)return{none:true};
    state.folds={plan:{ds:dk(today()),open:true}};   // the plan card folds by default: open it
    setSlotEdit(w.mon,x.id,{km:Math.round(x.left)+2});await new Promise(r=>setTimeout(r,300));
    {const d=getCalendarWeek(0).days.find(y=>y.planned.some(p=>p.id===x.id));const t=d&&document.querySelectorAll('#plan-cal-wrap .pl-card>.pl-wk .pt')[d.i];if(t)t.click();}   // open its day, as a tap would
    const tag=[...document.querySelectorAll('.yg-seg-you')].length,line=document.querySelector('.pc-you');
    const why=[...document.querySelectorAll('.pc-why')].some(e=>/You set the distance/.test(e.textContent));
    if(line)line.querySelector('button').click();await new Promise(r=>setTimeout(r,300));
    return{tag,line:!!line,why,after:!!((state.weekSlotEdits||{})[w.mon]||{})[x.id],tagAfter:document.querySelectorAll('.yg-seg-you').length};}catch(e){return{err:e.message};}});
  check(!r.err,`you set: ${r.err}`);
  if(!r.err&&!r.none){
    check(r.tag>0&&r.line,`you set: not marked on the tile / plan card: ${JSON.stringify(r)}`);
    check(!r.why,'you set: still buried in the explanation text');
    check(!r.after&&r.tagAfter===0,`you set: Reset on the plan card didn't hand it back: ${JSON.stringify(r)}`);
  }
  check(errors.length===0,`you set: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// When this week's runs can't hold its target (5 km after a race, the top of your long-run range,
// distances you set), what doesn't fit really rolls into the weeks after: the week's own target
// drops by that much, the later weeks pick it up so the plan still adds up to the goal, and the Plan
// card says so under the Running bar. Forced here by making the first look at the week report 6 km over.
async function overflowRolls(browser){
  const ymd=x=>`${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`;
  const {ctx,page,errors}=await boot(browser,d=>{const y=new Date();y.setDate(y.getDate()-((y.getDay()+6)%7)-1);   // last Sunday: a race just run, nothing booked after it
    d.state.race={name:'Past',date:ymd(y),km:21.1,goalTime:'1:40:00',priority:'A'};d.state.extraRaces=[];d.state.yearRunGoal.capMode='goal';});
  const r=await page.evaluate(()=>{try{
    state.yearRunGoal.startRemaining+=242.4-getYearGoalProgress().remaining;_cwMemo={};
    const real=_yearGoalWeek;let first=null;
    _yearGoalWeek=(o,cap0)=>{const w=real(o,cap0);if(o===0&&cap0==null){first=w.target;w.overflow=6;}return w;};
    _cwMemo={};const w=getYearGoalWeek(0),R=w.plan.R;
    const out={first,target:w.target,carried:w.carried,sum:w.plan.weeks.reduce((a,x)=>a+x.target,0),R:Math.round(R),
      later:w.plan.weeks.slice(1).reduce((a,x)=>a+x.target,0),slack:w.plan.slack,S:goalSlackKm()};
    state.folds={plan:{ds:dk(today()),open:true}};renderToday();
    const el=document.querySelector('#plan-cal-wrap .pl-nofit');out.txt=el?el.textContent:null;
    _yearGoalWeek=real;return out;}catch(e){return{err:e.message};}});
  check(!r.err,`overflow rolls: ${r.err}`);
  if(!r.err&&r.first>=6){
    check(r.carried===6&&r.target<=r.first-6+1,`overflow rolls: this week's target didn't drop by the 6 km that don't fit: ${JSON.stringify(r)}`);
    // What's left plus the end-of-year cushion (v271), and the cushion is the one asked for
    check(Math.abs(r.sum-(r.R+r.S))<=2&&Math.abs(r.slack-r.S)<=1,`overflow rolls: the plan no longer adds up to what's left (plus its cushion): ${JSON.stringify(r)}`);
    check(r.txt&&/6 km didn't fit/.test(r.txt),`overflow rolls: the Plan card doesn't say 6 km moved on: ${r.txt}`);
  }
  check(errors.length===0,`overflow rolls: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// The calendar's weeks come from one plan: next week's preview used to be planned from
// everything left today, counting this week's km twice, so the calendar ran past the goal
// (a 94 km week where the plan said 72, and runs on 31 Dec after the golden ticket's finish).
async function calendarAddsUp(browser){
  const ymd=x=>`${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`;
  const {ctx,page,errors}=await boot(browser,d=>{const y=new Date();y.setDate(y.getDate()-((y.getDay()+6)%7)-1);   // last Sunday: a race just run, nothing booked after it
    d.state.race={name:'Past',date:ymd(y),km:21.1,goalTime:'1:40:00',priority:'A'};d.state.extraRaces=[];d.state.yearRunGoal.capMode='goal';});
  const r=await page.evaluate(()=>{try{const g=state.yearRunGoal;g.startRemaining+=242.4-getYearGoalProgress().remaining;_cwMemo={};
    const pl=getYearGoalWeek().plan,cal=getCalendarWeek(1),fr=finishingRun(getYearGoalProgress().remaining);
    return{plan:pl.weeks[1]&&pl.weeks[1].target,cal:cal&&cal.target,tix:!!fr};}catch(e){return{err:e.message};}});
  check(!r.err,`calendar adds up: ${r.err}`);
  if(!r.err&&r.plan!=null)check(Math.abs(r.cal-r.plan)<=1,`calendar adds up: next week shows ${r.cal} km but the plan to 31 Dec says ${r.plan}`);
  if(!r.err)check(r.tix,'calendar adds up: a plan that reaches the goal has no golden ticket (the run that does it)');
  check(errors.length===0,`calendar adds up: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// A week where the vape strength changed is shown in mg (puffs at two strengths can't be summed),
// and the plan's box for that week must say so on both its numbers, not a target in puffs over an
// actual in mg.
async function nicPlanMixedWeek(browser){
  const {ctx,page,errors}=await boot(browser);
  const r=await page.evaluate(()=>{try{
    const iso=n=>dk(addDays(today(),n));
    state.nicPlan={start:iso(-14),quit:iso(42),startDose:11,startMg:6,costPerWeek:0,locks:{}};
    const v=loadVapingData().filter(x=>x.date<dk(getMonday(today())));
    v.push({date:dk(today()),puffs:100,mg:9,ts:Date.now()-5},{date:dk(today()),puffs:50,mg:6,ts:Date.now()});
    saveVapingData(v);
    const d=document.createElement('div');d.innerHTML=renderNicPlanCard();
    const tile=d.querySelector('.np-wk.now b');return{tile:tile?tile.textContent:null};}catch(e){return{err:e.message};}});
  check(!r.err,`nicotine plan, mixed strengths: ${r.err}`);
  if(!r.err){
    check(r.tile&&/mg/.test(r.tile),`nicotine plan: this week's box shows its target in puffs while the week is in mg: ${JSON.stringify(r)}`);
  }
  check(errors.length===0,`nicotine plan: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// Today's food note: what the day needs and why (a normal day, the run, gym), whether the menu covers it,
// and when extras are added, where and why. The weight trend only trims the day when it's switched on
// (owner, Dec 2026: fuelled big weeks first).
async function foodNeedWorking(browser){
  const meal=(timing,name,kcal)=>({timing,at:null,name,kcal,protein:60,carbs:150,fat:40,items:[{item:'Chicken',qty:250,unit:'g'}]});
  const day=[meal('breakfast','Shake',1500),meal('lunch','Chicken with rice',1500),meal('dinner','Chicken and veg with rice',1500)];
  const {ctx,page,errors}=await boot(browser,d=>{d.state.mealPlan={title:'Test plan',dayTypes:Object.fromEntries(['rest','easy','long','gym','run_gym','race'].map(k=>[k,JSON.parse(JSON.stringify(day))]))};});
  const r=await page.evaluate(()=>{try{weightAdjust=()=>({slope:0.4,aim:0,kcal:-300});_cwMemo={};
    const td=dk(today()),days=[...getCalendarWeek(0).days,...getCalendarWeek(1).days];
    const d=days.find(x=>x.ds>td&&!getRaces().some(r=>Math.abs((new Date(r.date)-new Date(x.ds))/864e5)<=1));
    const off=dayFood(d);setWeightTrim(true);const on=dayFood(d);const rc=getRaces()[0],raceT=rc?dayTarget({ds:rc.date},'race',{km:0}):null;setWeightTrim(false);
    Object.values(state.mealPlan.dayTypes).forEach(a=>a.forEach(m=>{m.kcal=600;}));_cwMemo={};const short=dayFood(d);
    return{off:{adj:off.target.adj,note:off.distNote},on:{adj:on.target.adj,note:on.distNote},short:short.distNote,race:raceT&&{adj:raceT.adj,held:raceT.held}};}catch(e){return{err:e.message};}});
  check(!r.err,`food note: ${r.err}`);
  if(!r.err){
    check(r.off.adj===0&&/Today needs about [\d,]+ kcal: [\d,]+ for a normal day/.test(r.off.note)&&!/for your weight trend\./.test(r.off.note),`food note: the weight trend trims the day without being switched on: ${JSON.stringify(r.off)}`);
    check(/The menu gives [\d,]+ more, which is fine on a big week/.test(r.off.note)&&/Trim for my weight trend/.test(r.off.note),`food note: an over day isn't explained plainly, or there's no way to turn the trim on: ${r.off.note}`);
    check(r.on.adj===-300&&/less 300 for your weight trend/.test(r.on.note)&&/Stop trimming for my weight/.test(r.on.note),`food note: switching the weight trim on doesn't show it: ${JSON.stringify(r.on)}`);
    check(!r.race||(r.race.adj===0&&r.race.held),`food note: the weight trim cuts calories on race day: ${JSON.stringify(r.race)}`);
    check(/The menu alone gives [\d,]+, so .+ gets? a small extra \(in green\) to make up the [\d,]+/.test(r.short),`food note: extras added without saying where and why: ${r.short}`);
  }
  check(errors.length===0,`food note: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// The final stretch (owner's request, Dec 2026): the next 50 km zoomed in under the End to End
// ribbon, with marks every 5 km and "km to go" every 10; after a run, a replay slides you along by
// the km run, lights the marks passed and moves the km-to-go number and the odds ring to where they are now.
async function finalStretch(browser){
  const {ctx,page,errors}=await boot(browser,d=>{d.state.yearRunGoal.capMode='goal';});
  const r=await page.evaluate(async()=>{try{
    state.yearRunGoal.startRemaining+=242-getYearGoalProgress().remaining;_cwMemo={};renderToday();
    const zs0=document.querySelector('#year-goal-wrap .zs');if(!zs0)return{none:true};
    const tens=zs0.querySelectorAll('.zs-m.ten span').length,fit=zs0.scrollWidth<=zs0.clientWidth+1;
    const rd=loadRunData();rd.push({date:dk(today()),km:12.2,time:'1:05:00',effort:'Easy',startTime:'07:30',loggedAt:Date.now()});saveRunData(rd);_cwMemo={};renderToday();
    const zs=document.querySelector('#year-goal-wrap .zs'),say=zs.querySelector('.zs-say').textContent,btn=!!zs.querySelector('.zs-play');
    stretchPlay(null);await new Promise(z=>setTimeout(z,2700));
    const a=+zs.dataset.a,b=+zs.dataset.b,to=+zs.dataset.to,from=+zs.dataset.from,want=(to-a)/(b-a)*100,left=parseFloat(zs.querySelector('.zs-you').style.left);
    const unlit=[...zs.querySelectorAll('.zs-m')].filter(m=>+m.dataset.k<=to&&+m.dataset.k>from&&!m.classList.contains('hit')).length;
    const pct=(document.querySelector('#year-goal-wrap .gx-pct')||{}).textContent,odds=goalOdds(getYearGoalProgress())+'%';
    return{tens,fit,say,btn,left,want,unlit,pct,odds,from,to,togo:zs.querySelector('.zs-togo b').textContent,rem:Math.round(getYearGoalProgress().remaining)};}catch(e){return{err:e.message};}});
  check(!r.err,`final stretch: ${r.err}`);
  check(!r.none,'final stretch: no zoomed-in strip with 242 km to go');
  if(!r.err&&!r.none){
    check(r.tens>=4&&r.fit,`final stretch: too few km-to-go labels, or the strip spills out of the card: ${JSON.stringify(r)}`);
    check(/Today: 12 km closer/.test(r.say)&&r.btn,`final stretch: after a run it doesn't say what the run did, or there's no replay: ${r.say}`);
    check(Math.abs(r.left-r.want)<0.5&&r.unlit===0&&r.to-r.from===12,`final stretch: the replay didn't end where you are, or left marks unlit: ${JSON.stringify(r)}`);
    check(r.pct===r.odds&&+r.togo===r.rem,`final stretch: the replay didn't leave the odds ring / km to go at their real values: ${JSON.stringify(r)}`);
  }
  check(errors.length===0,`final stretch: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// Before each run in the last month: the run as a stage of the End to End ("Stage 5 of 25", every
// run day this month up to the run the plan finishes on), a pep line that's the same all day and
// different tomorrow (and absent when the readiness says rest), and the countdown confetti
// ("Under 200 km to go") once per threshold.
async function preRunPep(browser){
  const {ctx,page,errors}=await boot(browser,d=>{d.state.yearRunGoal.capMode='goal';});
  const r=await page.evaluate(async()=>{try{
    state.yearRunGoal.startRemaining+=242-getYearGoalProgress().remaining;_cwMemo={};renderToday();
    const p=getYearGoalProgress(),td=dk(today()),fr=finishingRun(p.remaining);
    const ah=_plannedAhead().filter(x=>x.ds<=`${p.year}-12-31`),end=fr?fr.ds:ah.length?ah[ah.length-1].ds:td,inMonth=end.slice(0,7)===td.slice(0,7);
    const before=new Set(loadRunData().filter(x=>x.date>=td.slice(0,8)+'01'&&x.date<td&&Math.floor(+x.km)>0).map(x=>x.date)).size;
    const ahead=new Set(ah.filter(x=>x.ds<=end).map(x=>x.ds)).size;
    const want=inMonth?`Stage ${before+1} of ${before+ahead}`:null;
    const pre=document.querySelector('.pre-fun'),stEl=pre&&pre.querySelector('.pre-stage'),stage=stEl?stEl.textContent.trim():null;
    const pep1=(pre&&pre.querySelector('.pre-pep')||{}).textContent;renderToday();
    const pep2=(document.querySelector('.pre-fun .pre-pep')||{}).textContent;
    const T0=today;today=()=>{const d=T0();d.setDate(d.getDate()+1);return d;};_cwMemo={};
    const tmp=document.createElement('div');tmp.innerHTML=goalPreRunTile(10);const pepTom=(tmp.querySelector('.pre-pep')||{}).textContent;today=T0;_cwMemo={};
    const rest=/pre-pep/.test(goalPreRunTile(10,'recover'));
    // Countdown (after any toast the renders above queued)
    await new Promise(z=>setTimeout(z,700));
    const msgs=[];let fired=0;const _c=celebrate,_t=toastMsg,_g=_gfxPlay;celebrate=()=>{fired++;};toastMsg=m=>msgs.push(m);_gfxPlay=e=>{msgs.push(...e.map(x=>x.label));return true;};
    const P=_passport(p.done,p.g.targetKm);
    state.goalSeen={n:P.n,hund:Math.floor(p.done/100),fin:false};goalMilestones(p);await new Promise(z=>setTimeout(z,500));
    const quietUpgrade=msgs.length===0&&state.goalSeen.u===250;
    state.yearRunGoal.startRemaining-=47;const p2=getYearGoalProgress();
    state.goalSeen.n=_passport(p2.done,p2.g.targetKm).n;state.goalSeen.hund=Math.floor(p2.done/100);
    goalMilestones(p2);await new Promise(z=>setTimeout(z,500));const m1=msgs.slice();
    goalMilestones(p2);await new Promise(z=>setTimeout(z,500));const again=msgs.length-m1.length;
    celebrate=_c;toastMsg=_t;_gfxPlay=_g;
    return{want,stage,pep1,pep2,pepTom,rest,quietUpgrade,m1,again,fired,rem2:p2.remaining};}catch(e){return{err:e.message+' '+e.stack};}});
  check(!r.err,`pre-run pep: ${r.err}`);
  if(!r.err){
    check(r.stage===r.want,`pre-run pep: wrong stage on Today's plan: ${JSON.stringify(r)}`);
    check(!!r.pep1&&r.pep1===r.pep2&&!!r.pepTom&&r.pepTom!==r.pep1,`pre-run pep: no pep line, or it changes between renders / doesn't change tomorrow: ${JSON.stringify(r)}`);
    check(!r.rest,'pre-run pep: a pep line on a day the readiness says rest');
    check(r.quietUpgrade,`pre-run pep: the countdown fired on its first look instead of starting quietly: ${JSON.stringify(r)}`);
    check(r.m1.length===1&&/Under 200 km to go/.test(r.m1[0])&&r.again===0,`pre-run pep: going under 200 km to go wasn't celebrated exactly once: ${JSON.stringify(r)}`);
  }
  check(errors.length===0,`pre-run pep: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// Going big on the countdown (owner, Dec 2026: "how could we go bigger?"): going under 250/200/150/75/25 is
// fireworks with the number counting down, under 100/50/10 is the slam, each town is a passport stamp and the
// finish line is a card. One at a time (a queue), tap to close, waits for an open sheet, nothing with reduced motion.
async function goalFx(browser){
  const {ctx,page,errors}=await boot(browser,d=>{d.state.yearRunGoal.capMode='goal';});
  const r=await page.evaluate(async()=>{try{
    const wait=ms=>new Promise(z=>setTimeout(z,ms)),out={};
    const ev=[{k:'fire',u:200,from:210,to:199,next:'Helmsdale next · 22 km',label:'Under 200 km to go'},{k:'slam',u:100,from:104,to:99,next:'',label:'Under 100 km to go'},{k:'stamp',town:'Fort Augustus',km:1400,n:20,total:29,prev:'Fort William',next:'Inverness next · 60 km',quip:'Loch Ness is out there.',label:'Fort Augustus stamped'}];
    // Each kind plays on its own screen, one at a time, and a tap moves to the next
    out.played=_gfxPlay(ev);await wait(300);
    out.first=document.querySelectorAll('.gfx').length+':'+(document.querySelector('.gfx')||{className:''}).className;
    out.tick=!!document.querySelector('.gfx-tick');
    await wait(2800);out.under=(document.querySelector('.gfx-under')||{className:''}).className;out.tickEnd=(document.querySelector('.gfx-tick')||{}).textContent;
    document.querySelector('.gfx').click();await wait(900);
    out.second=(document.querySelector('.gfx')||{className:''}).className;out.slamNum=(document.querySelector('.gfx-big')||{}).textContent;
    document.querySelector('.gfx').click();await wait(900);
    out.third=(document.querySelector('.gfx')||{className:''}).className;out.stampText=(document.querySelector('.gfx-seal')||{}).textContent;out.quip=(document.querySelector('.gfx-sub')||{}).textContent;
    document.querySelector('.gfx').click();await wait(900);out.none=document.querySelectorAll('.gfx').length;
    // The finish card has a share button, and a tap on the card itself doesn't close it
    _gfxPlay([{k:'finish',year:2026,km:1610,label:'You did it'}]);await wait(400);
    out.card=!!document.querySelector('.gfx-card .gfx-share');document.querySelector('.gfx-card').click();await wait(200);out.stays=document.querySelectorAll('.gfx').length;
    document.querySelector('.gfx').click();await wait(900);out.none2=document.querySelectorAll('.gfx').length;
    // A sheet that's open is waited for, not covered
    openYearGoalModal();_gfxPlay([ev[1]]);await wait(300);out.covered=document.querySelectorAll('.gfx').length;
    closeModal('year-goal-modal');await wait(1400);out.afterSheet=document.querySelectorAll('.gfx').length;
    document.querySelector('.gfx')&&document.querySelector('.gfx').click();await wait(900);
    // goalMilestones asks for the right moments: a stamp, then the rung, then the finish
    const evs=[];const _g=_gfxPlay;_gfxPlay=e=>{evs.push(...e);return true;};
    const set=rem=>{state.yearRunGoal.startRemaining+=rem-getYearGoalProgress().remaining;};
    set(105);let p=getYearGoalProgress(),P=_passport(p.done,p.g.targetKm);
    state.goalSeen={n:P.n-1,hund:Math.floor(p.done/100),fin:false,u:_goalUnder(p.remaining)};goalMilestones(p);await wait(600);
    out.stampEv=evs.map(x=>x.k+':'+(x.town||x.u));evs.length=0;
    set(95);p=getYearGoalProgress();P=_passport(p.done,p.g.targetKm);state.goalSeen.n=P.n;state.goalSeen.hund=Math.floor(p.done/100);goalMilestones(p);await wait(600);
    out.slamEv=evs.map(x=>x.k+':'+x.u+':'+(x.from>=x.to?'ok':'bad'));evs.length=0;
    set(0.4);p=getYearGoalProgress();set(-1);p=getYearGoalProgress();state.goalSeen.fin=false;goalMilestones(p);await wait(600);
    out.finEv=evs.map(x=>x.k);evs.length=0;_gfxPlay=_g;
    return out;}catch(e){return{err:e.message+' '+e.stack};}});
  check(!r.err,`goal fx: ${r.err}`);
  if(!r.err){
    check(r.played===true&&/^1:gfx gfx-fire/.test(r.first)&&r.tick,`goal fx: the first moment isn't the fireworks, or more than one is on screen: ${JSON.stringify(r)}`);
    check(/on/.test(r.under)&&+r.tickEnd===199,`goal fx: the countdown doesn't end on the real number with "Under 200" lit: ${JSON.stringify([r.under,r.tickEnd])}`);
    check(/gfx-slam/.test(r.second)&&r.slamNum==='100',`goal fx: tapping doesn't bring up the slam: ${JSON.stringify([r.second,r.slamNum])}`);
    check(/gfx-stamp/.test(r.third)&&!!r.stampText&&/Fort Augustus/.test(r.stampText)&&/Loch Ness/.test(r.quip),`goal fx: the passport stamp is missing its town or quip: ${JSON.stringify([r.third,r.stampText,r.quip])}`);
    check(r.none===0,'goal fx: the last tap leaves a celebration on screen');
    check(r.card&&r.stays===1&&r.none2===0,`goal fx: the finish card has no share button, or a tap on it closes the screen: ${JSON.stringify([r.card,r.stays,r.none2])}`);
    check(r.covered===0&&r.afterSheet===1,`goal fx: it landed on top of an open sheet, or never came back after: ${JSON.stringify([r.covered,r.afterSheet])}`);
    check(r.stampEv&&r.stampEv.length===1&&/^stamp:/.test(r.stampEv[0]),`goal fx: crossing a town didn't ask for a stamp: ${JSON.stringify(r.stampEv)}`);
    check(r.slamEv&&r.slamEv.length===1&&r.slamEv[0]==='slam:100:ok',`goal fx: going under 100 wasn't the slam: ${JSON.stringify(r.slamEv)}`);
    check(r.finEv&&r.finEv[0]==='finish',`goal fx: the finish line didn't ask for the card: ${JSON.stringify(r.finEv)}`);
  }
  // Reduced motion: nothing plays (the toast does the job)
  await page.emulateMedia({reducedMotion:'reduce'});
  const calm=await page.evaluate(()=>({ret:_gfxPlay([{k:'slam',u:100,from:104,to:99}]),n:document.querySelectorAll('.gfx').length}));
  check(calm.ret===false&&calm.n===0,`goal fx: it played with reduced motion on: ${JSON.stringify(calm)}`);
  check(errors.length===0,`goal fx: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// The countdown (owner, Dec 2026: "it's about the final countdown, can I get it over the line this
// month?"). In the last 28 days the odds come from how much of the plan you've run this month and
// what the plan still holds, so they move with every run, not only in the last week: today's run
// lifts them (and the "do it and the odds go to…" promise is what you then get), a day going by
// doesn't move them on its own, a skipped run costs, and a week run to plan lifts them a lot.
// And the plan carries a cushion in the last five weeks: about 5% of what's left, 12 km at most.
async function countdownOdds(browser){
  const {ctx,page,errors}=await boot(browser,d=>{d.state.yearRunGoal.capMode='goal';});
  const r=await page.evaluate(()=>{try{
    const T0=today,y=T0().getFullYear(),at=(m,dd)=>new Date(y,m,dd,10);let now=at(11,8);today=()=>new Date(now);
    state.race={...state.race,date:'2000-01-01'};state.extraRaces=[];
    // Slack, on the real plan
    const g=state.yearRunGoal;g.startRemaining+=242-getYearGoalProgress().remaining;_cwMemo={};
    const S242=goalSlackKm(),w=getYearGoalWeek(),plan=w.plan,psum=plan.weeks.reduce((a,x)=>a+x.target,0);
    const card=renderYearPlanBlock().replace(/<[^>]+>/g,'');
    const decCal=renderGoalDecember(getYearGoalProgress()),cal={tkt:(decCal.match(/gd-c [^"]*\btkt\b/g)||[]).length,spare:(decCal.match(/gd-c [^"]*\bspare\b/g)||[]).length,key:/spare: the cushion/.test(decCal)};{const fr=finishingRun(getYearGoalProgress().remaining);cal.want=fr?_plannedAhead().filter(x=>x.ds>fr.ds&&x.ds<=`${y}-12-31`).length:0;}
    now=at(10,1);_cwMemo={};const Snov=goalSlackKm();now=at(11,8);_cwMemo={};
    // The countdown, on a controlled month: 50 km weeks through October and November, the plan 10 km a day
    // in December, every one run so far
    const runs=[];for(let d=at(9,5);d<at(11,1);d=addDays(d,1))if(d.getDay()%3!==0)runs.push({date:dk(d),km:'10',time:'1:00:00',effort:'Easy',loggedAt:1});
    g.runsPerWeek=7;state.decPlan={};for(let dd=1;dd<=31;dd++)state.decPlan[dk(at(11,dd))]=10;
    for(let dd=1;dd<8;dd++)runs.push({date:dk(at(11,dd)),km:'10',time:'1:00:00',effort:'Easy',loggedAt:1});
    saveRunData(runs);
    const rest=new Set();_plannedAhead=()=>{const out=[],td=dk(today());for(let dd=1;dd<=31;dd++){const ds=dk(at(11,dd));if(ds>=td&&!rest.has(ds))out.push({ds,i:0,km:10,x:{}});}if(out.length)out[out.length-1].km+=10*rest.size;return out;};   // a rest day's km move to the end, as the plan would
    const P=(rem)=>({year:y,remaining:rem,daysLeft:Math.round((at(11,31)-new Date(dk(today())+'T10:00:00'))/864e5)+1,isCurrentYear:true});
    const odds=(rem,ask)=>oddsFor(P(rem),ask==null?rem:ask,1);
    const run=(dd,km)=>{const rd=loadRunData();rd.push({date:dk(at(11,dd)),km:String(km),time:'1:00:00',effort:'Easy',loggedAt:1});saveRunData(rd);};
    const planLeft=()=>_plannedAhead().reduce((a,x)=>a+x.km,0);
    // 8 Dec: 24 days, 240 planned, 236 to go
    let rem=planLeft()-4;const o8=odds(rem),promise=odds(rem,rem-10);run(8,10);rem-=10;const o8eve=odds(rem);
    now=at(11,9);const o9=odds(rem);
    // 9 Dec skipped: the morning after
    now=at(11,10);const o10skip=odds(rem);
    // Instead, 9 Dec run, and 10 Dec a rest day (the plan has nothing on it)
    now=at(11,9);rest.add(dk(at(11,10)));state.decPlan[dk(at(11,10))]=0;run(9,10);rem-=10;const o9eve=odds(rem);
    now=at(11,11);const o11=odds(rem);
    // A week run to plan from there
    const oWk0=odds(rem);for(let dd=11;dd<=17;dd++){run(dd,10);rem-=10;}now=at(11,18);const oWk1=odds(rem);
    // The ticket two runs before the end: two spare days on the calendar
    {const c2=renderGoalDecember({year:y,remaining:planLeft()-35,isCurrentYear:true});cal.tkt2=(c2.match(/gd-c [^"]*\btkt\b/g)||[]).length;cal.spare2=(c2.match(/gd-c [^"]*\bspare\b/g)||[]).length;cal.key2=/spare: the cushion/.test(c2);}
    const line=oddsLine({...P(rem),perWeekNeeded:60}).replace(/<[^>]+>/g,'');
    today=T0;return{cal,S242,psum,R:plan.R,slack:plan.slack,short:plan.shortfall,card:/km cushion/.test(card),Snov,o8,promise,o8eve,o9,o10skip,o9eve,o11,oWk0,oWk1,line};}catch(e){return{err:e.message+' '+e.stack};}});
  check(!r.err,`countdown odds: ${r.err}`);
  if(!r.err){
    check(r.cal.tkt===1&&r.cal.spare===r.cal.want&&r.cal.key===(r.cal.want>0)&&r.cal.tkt2===1&&r.cal.spare2===2&&r.cal.key2,`countdown odds: December's calendar doesn't mark the golden ticket's day and the spare run(s) after it: ${JSON.stringify(r.cal)}`);
    check(r.S242===12&&r.Snov===0,`countdown odds: the cushion should be 12 km at 242 to go in December and none in November: ${JSON.stringify(r)}`);
    check(Math.abs(r.psum-(r.R+12))<=1&&r.slack>=11&&r.short===0&&r.card,`countdown odds: the plan doesn't carry the cushion, or the year plan doesn't say so: ${JSON.stringify(r)}`);
    check(r.promise>r.o8&&r.o8eve===r.promise,`countdown odds: today's run should lift them, by what the pre-run line promised: ${JSON.stringify(r)}`);
    check(Math.abs(r.o9-r.o8eve)<=1,`countdown odds: the night going by moved them on its own: ${JSON.stringify(r)}`);
    check(r.o10skip<r.o9-3,`countdown odds: a skipped run should cost: ${JSON.stringify(r)}`);
    check(Math.abs(r.o11-r.o9eve)<=1,`countdown odds: a planned rest day moved them: ${JSON.stringify(r)}`);
    check(r.oWk1>=r.oWk0+10,`countdown odds: a week run to plan should lift them a lot, not wait for the last week: ${JSON.stringify(r)}`);
    check(/of what it asked/.test(r.line)&&/cushion/.test(r.line),`countdown odds: the explanation doesn't say what the plan asked and what you ran: ${r.line}`);
  }
  check(errors.length===0,`countdown odds: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// One dinner a day (owner, Dec 2026: "wtf has happened to dinner??? Two gainz shake??"). After an evening
// run the after-the-run Gainz (469 kcal, past 17:00) counted as a dinner-sized meal and took the dinner slot
// next to the real dinner; eaten meals are kept by slot, so the real dinner was then drawn as a second
// shake. Now the cooked meal keeps the dinner slot, the shake stays "after the run", and a shake already
// kept as "dinner" on a phone goes back to its own slot.
async function oneDinner(browser){
  const meal=(timing,name,kcal,x)=>({timing,at:null,name,kcal,protein:30,carbs:80,fat:10,items:[{item:name,qty:1,unit:''}],...(x||{})});
  const day=dn=>[meal('breakfast','Cut shake',900),meal('lunch','Pork mince with rice',1000),meal('post','Gainz shake',469),dn];
  const out=[];
  for(const dn of [meal('dinner','Chicken and veg with rice',860),meal('post','Chicken and veg with rice',860,{main:true})]){
    const {ctx,page,errors}=await boot(browser,d=>{d.state.mealPlan={title:'Test plan',dayTypes:Object.fromEntries(['rest','easy','long','gym','run_gym','race'].map(k=>[k,JSON.parse(JSON.stringify(day(dn)))]))};});
    const r=await page.evaluate(()=>{try{const td=dk(today());
      const rd=loadRunData().filter(x=>x.date!==td);rd.push({date:td,km:'12',time:'1:15:00',effort:'Easy',startTime:'18:30',loggedAt:Date.now()});saveRunData(rd);_cwMemo={};
      const d=getCalendarWeek(0).days.find(x=>x.isToday),see=()=>dayFood(d).L.filter(x=>x.m.timing!=='during').map(x=>`${x.slot}:${x.m.name}`);
      const fresh=see();
      // The phone's state: the shake kept as tonight's "dinner", and dinner ticked
      state.mealSnap={ds:td,since:0,slots:{dinner:{m:{timing:'post',at:null,name:'Gainz shake',kcal:469,protein:30,carbs:81,fat:4,items:[]},t:20*60+15}}};
      state.mealEaten={ds:td,slots:{dinner:20*60+20}};
      const held=see();return{fresh,held};}catch(e){return{err:e.message};}});
    out.push(r);check(!r.err,`one dinner: ${r.err}`);
    if(!r.err)for(const [k,L] of [['fresh',r.fresh],['held',r.held]]){
      const din=L.filter(x=>x.startsWith('dinner:')),shakes=L.filter(x=>/Gainz/.test(x));
      check(din.length===1&&/Chicken/.test(din[0])&&shakes.length===1&&!/^dinner:/.test(shakes[0]),`one dinner (${k}, dinner timed ${dn.timing}): ${JSON.stringify(L)}`);}
    check(errors.length===0,`one dinner: page errors: ${errors.join(' | ')}`);
    await ctx.close();
  }
}

// Race-morning form for a B race: projected from the plan's actual days (a planned rest day
// carries no run load), no "without the easing" box, and very fresh isn't called detraining.
async function raceFormCard(browser){
  const dayIdx=(new Date().getDay()+6)%7;if(dayIdx>3)return;
  const iso=x=>`${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`;
  const {ctx,page,errors}=await boot(browser,d=>{const sun=new Date();sun.setDate(sun.getDate()+6-dayIdx);d.state.race.date=iso(sun);d.state.race.km=21.1;d.state.race.priority='B';});
  const r=await page.evaluate(async()=>{try{const days=_plannedDayLoads(state.race.date),cw=getCalendarWeek(0);
    const rest=cw.days.find(d=>d.ds>dk(today())&&d.ds<state.race.date&&!d.planned.length&&!d.gym);
    showPage('trends');switchTrendsTab('overview');await new Promise(r=>setTimeout(r,400));
    const el=document.querySelector('.fff-race'),t=getRaceTaperPlan();
    const mk=document.querySelector('.ffg-mark.race'),cardR=(mk&&mk.closest('.chart-card')||document.body).getBoundingClientRect(),lb=mk&&mk.querySelector('b').getBoundingClientRect();
    const rd=cw.days.find(d=>d.ds===state.race.date),eve=cw.days.find(d=>d.ds===dk(addDays(new Date(state.race.date+'T12:00:00'),-1)));
    const kinds=[rd&&foodDayKind(rd).t,eve&&foodDayKind(eve).t];
    return{kinds,restZero:rest?days(rest.ds)===0:true,card:el?el.innerText:'',form:t?t.raceMorning.form:null,mark:mk?mk.innerText:'',fits:!lb||(lb.right<=cardR.right+1&&lb.left>=cardR.left-1)};}catch(e){return{err:e.message};}});
  check(!r.err,`race form card: ${r.err}`);
  if(!r.err){
    check(r.restZero,'race form: a planned rest day still carries load in the projection');
    check(r.kinds[0]==='Race day'&&r.kinds[1]==='Carb up',`food day: race day / the day before read ${JSON.stringify(r.kinds)}`);
    check(r.card&&!/Without the easing/i.test(r.card),`race form: B race still shows "without the easing": ${r.card.slice(0,160)}`);
    check(!(r.form>=20)||/very fresh/.test(r.mark),`race form: the race-day marker doesn't say very fresh: ${r.mark}`);
    check(r.fits,'race form: the race-day marker label runs off the card');
    check(!(r.form>=20)||(/Very fresh/.test(r.card)&&!/Detraining/.test(r.card)),`race form: very fresh race morning labelled detraining: ${r.card.slice(0,160)}`);
  }
  check(errors.length===0,`race form card: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// "The bigger picture" card on Trends: the story of the fitness line in words, with the
// running and gym parts split out.
async function biggerPicture(browser){
  const {ctx,page,errors}=await boot(browser);
  await page.evaluate(()=>{showPage('trends');switchTrendsTab('overview');});await page.waitForTimeout(500);
  const r=await page.evaluate(()=>{const el=[...document.querySelectorAll('.chart-card')].find(e=>/The bigger picture/i.test(e.innerText));
    return el?{txt:el.innerText,tiles:el.querySelectorAll('.fff-stats>div').length}:null;});
  check(r,'bigger picture: no card on Trends');
  if(r){check(/Fitness (peaked|is at its highest)/.test(r.txt),`bigger picture: no headline: ${r.txt.slice(0,120)}`);
    check(r.tiles===3&&/Running part/i.test(r.txt)&&/Gym part/i.test(r.txt),'bigger picture: running / gym / overall split missing');
    check(!/undefined|NaN|Infinity/.test(r.txt),`bigger picture: broken text: ${r.txt.slice(0,200)}`);
    // Advice matches the plan: no "go back to the gym" when the coach already has gym planned
    const planned=await page.evaluate(()=>[1,2,3].map(o=>getCalendarWeek(o)).filter(Boolean).some(w=>w.days.some(d=>d.gym)));
    check(!planned||!/adding sessions back|Back to the gym/i.test(r.txt),'bigger picture: asks for gym the plan already has');}
  check(errors.length===0,`bigger picture: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// Nicotine: today's puffs are a running total until the day's over, so they're left out of
// the averages (a partial 232 once dragged the week's average under target).
async function nicTodayPartial(browser){
  const {ctx,page,errors}=await boot(browser);
  const r=await page.evaluate(()=>{try{const td=dk(today()),y=_dsAgo(1),v=loadVapingData().filter(x=>x.date!==td&&x.date!==y);
    // Yesterday logged in two goes (200 + 100 = one day of 300); today unfinished
    v.push({date:y,puffs:200,mg:6,ts:1},{date:y,puffs:100,mg:6,ts:3},{date:td,puffs:10,mg:6,ts:2});localStorage.setItem('vaping_data_v1',JSON.stringify(v));
    const a=_nicAvg(y,td),s=getNicotineSummary(),days=_vapDays();
    // Training load: an untrained morning isn't a zero day yet
    const L=getDailyLoads(),noneToday=!L[td];
    return{avg:a&&a.avg,inRecent:s&&s.recent!=null&&s.recent<150,daysOK:!days.some(d=>d.date===td)&&(days.find(d=>d.date===y)||{}).puffs===300,
      loadNow:noneToday?_loadNow()===y:_loadNow()===td};}catch(e){return{err:e.message};}});
  check(!r.err,`nicotine: ${r.err}`);
  if(!r.err)check(r.avg===300&&!r.inRecent,`nicotine: today's unfinished count went into the average: ${JSON.stringify(r)}`);
  if(!r.err){check(r.daysOK,`nicotine: chart / trophy days include today or don't add up a day's entries: ${JSON.stringify(r)}`);
    check(r.loadNow,'training load: an untrained today counted as a zero day');}
  check(errors.length===0,`nicotine: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// The year goal's finish: December grid (31 days), milestone flags, the journey, "on plan"
// instead of "behind even pace", the run that does it, and round-number shout-outs.
async function goalFinish(browser){
  const ctx=await browser.newContext({...devices['iPhone 13'],colorScheme:'dark'});
  const d=makeFixture(new Date()),y=new Date().getFullYear();
  await ctx.addInitScript(d=>{if(localStorage.getItem('__seeded'))return;localStorage.clear();localStorage.setItem('__seeded','1');
    localStorage.setItem('wt_v3',JSON.stringify(d.state));localStorage.setItem('gym_data_v1',JSON.stringify(d.gym));localStorage.setItem('run_data_v2',JSON.stringify(d.run));
    localStorage.setItem('health_data_v1',JSON.stringify(d.health));localStorage.setItem('gym_prog_v1',JSON.stringify(d.prog));},d);
  const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.clock.setFixedTime(new Date(`${y}-12-10T10:00:00`));await page.goto(FILE);await page.waitForTimeout(800);
  const r=await page.evaluate(()=>{try{renderYearGoalCard();const c=document.querySelector('.year-goal-card');const t=c?c.innerText:'';
    const P=getYearGoalProgress();
    // A run that takes the year past the next round hundred
    const need=Math.ceil((P.done+0.01)/100)*100-P.done+0.5,run={date:dk(today()),km:Math.round(need*10)/10,time:'1:00:00',effort:'Easy',loggedAt:Date.now(),ts:Date.now()};
    const runs=loadRunData();runs.push(run);saveRunData(runs);_cwMemo={};
    const D=getRunDebrief(loadRunData().find(x=>x.ts===run.ts));
    // Christmas names, the year card on Trends, and the last 10 km in metres
    const xmas=[0,1,2,3,4].map(o=>getCalendarWeek(o)).filter(Boolean).flatMap(w=>w.days).filter(d=>/-12-2[45]$/.test(d.ds)).flatMap(d=>d.planned.filter(x=>x.type!=='Race').map(x=>x.title));
    showPage('trends');switchTrendsTab('overview');const yc=document.querySelector('.ys-card');
    const g=state.yearRunGoal,keep=g.startRemaining;g.startRemaining=getGoalRunKm(g)+5.2;renderYearGoalCard();const m=(document.querySelector('.year-goal-big')||{}).innerText||'';g.startRemaining=keep;renderYearGoalCard();showPage('today');
    const odds=c&&c.querySelector('.gx-odds')?c.querySelector('.gx-odds').textContent:'',ribbon=c?c.querySelectorAll('.jr-t').length:0;
    // Runs as events: the door opens on Today's card, and tapping it opens the day
    renderToday();const panels=(document.querySelector('.db-fun')||{}).innerText||'';openDoor(dk(today()));const door=(document.getElementById('session-detail-content')||{}).innerText||'';closeModal('session-detail-modal');
    // A past December day with nothing noted: its plan is rebuilt as that morning, and the
    // clock and runs are put back afterwards
    const pastDay=loadRunData().map(x=>x.date).filter(x=>x.slice(5,7)==='12'&&x<dk(today())).sort()[0];let rebuilt=null,restored=true;
    if(pastDay){delete (state.decPlan||{})[pastDay];const n=loadRunData().length,t0=dk(today());rebuilt=_planAsOf(pastDay);restored=dk(today())===t0&&loadRunData().length===n;}
    return{t,xmas,odds,ribbon,panels,door,plan10:(state.decPlan||{})[dk(today())],pastDay,rebuilt,restored,yc:yc?yc.innerText:'',hm:yc?yc.querySelectorAll('.hm i').length:0,m,cells:c?c.querySelectorAll('.gd-c').length:0,flags:c?c.querySelectorAll('.yg-flag').length:0,
      shout:(D&&D.lines||[]).map(l=>l.text).find(x=>/took you past|last 100 km|Goal done/.test(x))||''};}catch(e){return{err:e.message};}});
  check(!r.err,`goal finish: ${r.err}`);
  if(!r.err){
    check(r.cells===31,`goal finish: December grid has ${r.cells} days, not 31`);
    check(r.flags>=1&&/End to End|John o' Groats/i.test(r.t),`goal finish: no flags / journey: ${r.t.slice(0,200)}`);
    check(!/behind even pace/.test(r.t)||/km short on the plan/.test(r.t)===false&&/On plan/.test(r.t)===false,`goal finish: still "behind even pace" with a plan: ${r.t.slice(0,200)}`);
    check(/On plan|km short on the plan/.test(r.t),'goal finish: no plan status');
    check(r.shout,'goal finish: no round-number shout-out on a run that crossed one');
    check(r.odds&&/\d+%/.test(r.odds),'goal finish: no coach\'s odds ring');
    check(r.ribbon>=3,`goal finish: the End to End ribbon has ${r.ribbon} towns`);
    check(/Door 10 opened/i.test(r.panels),`goal finish: no "door opened" after the run: ${r.panels.slice(0,120)}`);
    check(/Door 10/i.test(r.door)&&/End to End/i.test(r.door),`goal finish: tapping the door didn't open the day: ${r.door.slice(0,120)}`);
    check(!r.pastDay||(r.rebuilt!=null&&r.restored),`goal finish: a past day's plan wasn't rebuilt (or the clock wasn't put back): ${JSON.stringify([r.pastDay,r.rebuilt,r.restored])}`);
    check(!(r.plan10>0)||!/a bonus run/i.test(r.door),`goal finish: a planned day's run called a bonus run: ${r.door.slice(0,160)}`);
    check(/marathons/.test(r.yc)&&/Biggest week/i.test(r.yc)&&r.hm>=360,`goal finish: year card missing units / records / heatmap: ${r.yc.slice(0,120)} ${r.hm}`);
    check(/5,200\s*m to go/i.test(r.m.replace(/\n/g,' ')),`goal finish: the last 10 km isn't in metres: ${r.m}`);
    check(!r.xmas.length||r.xmas.every(t=>/^Christmas (Eve|Day)/.test(t)),`goal finish: Christmas runs not named: ${JSON.stringify(r.xmas)}`);
  }
  check(errors.length===0,`goal finish: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// Each week's planned runs add up to its target (runs rounded one by one used to drift up,
// so the year's last run went past the goal).
async function weeksAddUp(browser){
  const {ctx,page,errors}=await boot(browser);
  const r=await page.evaluate(()=>{try{const w=getYearGoalWeek(),P=w.plan,out=[];
    for(let o=1;o<=3;o++){const cw=getCalendarWeek(o),pw=P.weeks[o];if(!cw||!pw)break;const sum=cw.days.reduce((a,d)=>a+d.planned.reduce((b,x)=>b+(+x.km||0),0),0);out.push([pw.target,Math.round(sum*10)/10]);}
    return out;}catch(e){return{err:e.message};}});
  check(!r.err,`weeks add up: ${r.err}`);
  if(!r.err){const bad=r.filter(([t,s])=>Math.abs(t-s)>0.6);check(bad.length===0,`planned runs don't add up to the week: ${JSON.stringify(bad)}`);}
  check(errors.length===0,`weeks add up: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// Folding: the Plan card always shows the week (it carries the run boxes, which never folded),
// and "How it's planned" is one line until tapped; the tap holds for the day. The coach
// shows two lines and "+N more" when it has more than three.
async function foldingCards(browser){
  const {ctx,page,errors}=await boot(browser);
  const r=await page.evaluate(()=>{try{state.folds={};showPage('today');
    const pf=!!document.querySelector('#plan-cal-wrap .fold-line'),uw0=!!document.querySelector('#plan-cal-wrap .uw'),wk0=!!document.querySelector('#plan-cal-wrap .pl-wk .pt'),h0=document.getElementById('plan-cal-wrap').getBoundingClientRect().height;
    toggleFold('plan',true);const h1=document.getElementById('plan-cal-wrap').getBoundingClientRect().height,uw1=!!document.querySelector('#plan-cal-wrap .uw');
    const lines=getCoachBriefing().length,shown=document.querySelectorAll('#today-brief .brief-line').length,more=!!document.querySelector('#today-brief .fold-more');
    // Readiness all normal: the card steps aside for the rings' Recover row, and a tap brings it back
    const _c=computeReadiness;let rd=null;const lm=loadMorningData();
    if(lm[dk(today())]){computeReadiness=(ds,o)=>{const x=_c(ds,o);if(x&&x.state){x.summary='5 of 5 signals in your normal range';x.state={...x.state,key:'ready'};}return x;};renderToday();
      const hid=document.getElementById('readiness-hero').innerHTML==='',sub=/all normal/.test(document.getElementById('today-rings').innerText);
      toggleFold('rd',true);rd={hid,sub,back:document.getElementById('readiness-hero').innerHTML!==''};computeReadiness=_c;}
    return{pf,uw0,wk0,uw1,h0,h1,held:(state.folds.plan||{}).open===true,lines,shown,more,rd};}catch(e){return{err:e.message};}});
  check(!r.err,`folding: ${r.err}`);
  if(!r.err){
    check(r.pf&&r.wk0&&!r.uw0,`folding: the Plan card should show the week with "How it's planned" folded to one line: ${JSON.stringify(r)}`);
    check(r.uw1&&r.h1>r.h0+60&&r.held,`folding: tapping "How it's planned" didn't open it / hold: ${JSON.stringify(r)}`);
    check(r.lines<=3||(r.shown===2&&r.more),`folding: coach shows ${r.shown} of ${r.lines} lines without "more"`);
    check(!r.rd||(r.rd.hid&&r.rd.sub&&r.rd.back),`folding: readiness all normal didn't move into the rings / come back: ${JSON.stringify(r.rd)}`);
  }
  check(errors.length===0,`folding: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// Front-page whimsy: the race countdown is a bib with the right number on it, the goal's
// "to go" reads the real number straight away and lands on it after rolling, and the
// headline is about the day: the run still to do, then the run done, then the habits left.
async function frontWhimsy(browser){
  const {ctx,page,errors}=await boot(browser);
  const td=await page.evaluate(()=>dk(today()));
  const head=async(hh,fn)=>{await page.clock.setFixedTime(new Date(`${td}T${hh}:00`));return page.evaluate(fn);};
  const h1=await head('07:00',()=>{const d=getCalendarWeek(0).days.find(x=>x.isToday),km=d.planned.filter(x=>x.type!=='Race').reduce((a,x)=>a+(+x.km||0),0);
    _cwMemo={};renderToday();return{km:fmtKm(km),gym:d.gym,txt:document.getElementById('today-habits').textContent};});
  const h2=await head('10:00',()=>{const rd=loadRunData(),ds=dk(today());rd.push({date:ds,km:7.3,time:'45:00',effort:'Easy',startTime:'07:30',loggedAt:Date.now()});saveRunData(rd);
    state.mealPlan=null;_cwMemo={};renderToday();return document.getElementById('today-habits').textContent;});
  const h3=await head('21:00',()=>{const ds=dk(today()),left=goalsActiveOn(ds).filter(g=>!goalDone(ds,g)).map(g=>g.name);_cwMemo={};renderToday();return{left,txt:document.getElementById('today-habits').textContent};});
  const r=await page.evaluate(async()=>{try{const out={};
    state.race.date=dk(addDays(today(),4));_rmOpen=false;renderRaceMode();
    out.bib=(document.querySelector('#race-mode .bib strong')||{}).textContent;
    state.race.date=dk(addDays(today(),9));renderRaceMode();
    out.bib9=(document.querySelector('#race-mode .rm-strip .bib strong')||{}).textContent;
    state.goalUnit='km';const P=getYearGoalProgress(),want=Math.round(P.remaining*10)/10;
    localStorage.setItem('goal_seen_km',JSON.stringify(P.remaining+12));renderYearGoalCard();
    const num=()=>parseFloat(((document.querySelector('.year-goal-big .tick')||{}).textContent||'').replace(/,/g,''));
    out.now=num();await new Promise(z=>setTimeout(z,1300));out.after=num();out.want=want;
    return out;}catch(e){return{err:e.message};}});
  check(!r.err,`front whimsy: ${r.err}`);
  if(!r.err){
    check(r.bib==='4',`race bib: race mode shows "${r.bib}", not 4 days`);
    check(r.bib9==='9',`race bib: the strip shows "${r.bib9}", not 9 days`);
    check(r.now===r.want&&r.after===r.want,`goal number: reads ${r.now} then ${r.after}, not ${r.want}`);
  }
  if(+h1.km>0&&!h1.gym)check(h1.txt.includes(`${h1.km} km`),`headline: the morning doesn't mention today's ${h1.km} km: "${h1.txt}"`);
  check(/7\.3 km done/.test(h2),`headline: a logged run isn't in it: "${h2}"`);
  if(h3.left.length)check(h3.left.length>2?/habits to go/.test(h3.txt):h3.left.every(n=>h3.txt.includes(n)),`headline: the evening doesn't say which habits are left (${h3.left}): "${h3.txt}"`);
  // Today's lanes: a three-lane track, and the headline counts what's closed (Train full, Recover
  // checked in, Habits all done)
  const tk=await page.evaluate(()=>{const ds=dk(today());goalsActiveOn(ds).forEach(g=>{if(g.inputStyle==='check')state.data[`${ds}:check:${g.id}`]=true;else setTextEntry(ds,g.id,'x');});
    _cwMemo={};renderToday();const R=getTodayRings(computeReadiness());
    const want=[R.train.pct>=0.999,!R.recover.cta,R.habits.pct>=0.999].filter(Boolean).length;
    return{lanes:document.querySelectorAll('#today-rings .tk-obj .ring-arc').length,title:(document.querySelector('#today-rings .tk-title')||{}).textContent||'',want};});
  check(tk.lanes===3,`track: ${tk.lanes} lanes, not 3`);
  // Recover is a lap closed by checking in, in the readiness colour; the score is the number
  const rc=await page.evaluate(()=>{const rd=computeReadiness(),R=getTodayRings(rd).recover,lane=document.querySelectorAll('#today-rings .tk-obj .ring-arc')[1];
    return{checked:!R.cta,pct:R.pct,col:rd&&rd.state?rd.state.col:null,stroke:lane&&lane.getAttribute('stroke'),score:rd&&rd.score,txt:document.querySelector('#today-rings .tk-stats').innerText};});
  if(rc.checked){check(rc.pct===1&&rc.stroke===rc.col,`track: Recover lane isn't a closed lap in the readiness colour ${JSON.stringify(rc)}`);
    check(rc.txt.includes(String(rc.score)),`track: the readiness score isn't shown: ${JSON.stringify(rc)}`);}
  check(tk.want===3?/All three closed/i.test(tk.title):tk.want===0?/start line/i.test(tk.title):new RegExp(`^${tk.want} of 3 closed`,'i').test(tk.title),`track: headline "${tk.title}" doesn't match ${tk.want} closed`);
  // The lap of honour: all three closed, it waits while Today is off screen, runs once the card
  // is in view, and only once a day. The middle lane is called Readiness.
  const lap=await page.evaluate(async()=>{try{const _g=getTodayRings,key='rings-'+dk(today()),wait=ms=>new Promise(z=>setTimeout(z,ms));
    getTodayRings=r=>{const R=_g(r);return{...R,train:{...R.train,pct:1},recover:{...R.recover,pct:1,cta:false},habits:{...R.habits,pct:1}};};
    const seen=_celebratedSeen();delete seen[key];localStorage.setItem('celebrated_v1',JSON.stringify(seen));
    showPage('trends');renderToday();await wait(400);const away=_celebratedOn(key);
    showPage('today');window.scrollTo(0,0);await wait(400);
    const ran=_celebratedOn(key),runner=!!document.querySelector('#today-rings .tk-runner'),label=[...document.querySelectorAll('#today-rings .ring-l')].map(x=>x.textContent.trim());
    renderToday();await wait(400);const again=!!document.querySelector('#today-rings .tk-runner');
    getTodayRings=_g;renderToday();return{away,ran,runner,again,label};}catch(e){return{err:e.message,label:[]};}});
  check(!lap.err,`lap of honour: ${lap.err}`);
  check(!lap.away,`lap of honour: used up while Today wasn't on screen`);
  check(lap.ran&&lap.runner,`lap of honour: didn't run once the card was in view ${JSON.stringify(lap)}`);
  check(!lap.again,`lap of honour: ran twice in a day`);
  check(lap.label.includes('Readiness')&&!lap.label.includes('Recover'),`track: the middle lane isn't called Readiness: ${lap.label}`);
  // Long habit names are counted, not listed: the headline stays a headline
  const h4=await page.evaluate(()=>{const g=allDailyGoals(),keep=g.map(x=>x.name);goalsActiveOn(dk(today())).forEach(x=>x.name='Weight and bodyfat logged');
    _cwMemo={};renderToday();const txt=document.getElementById('today-habits').textContent;g.forEach((x,i)=>x.name=keep[i]);return txt;});
  check(h4.length<=48&&!/bodyfat/.test(h4),`headline: long habit names spill it over: "${h4}"`);
  check(errors.length===0,`front whimsy: page errors ${errors.join(' | ')}`);
  await ctx.close();
}

// Ticking a habit: done straight away, then filed into the "done" pill; a 7-day streak flips;
// the day's last one (typed) shimmers; unticking is quiet; reduced motion ticks plainly.
async function habitTicks(browser){
  const {ctx,page,errors}=await boot(browser);
  const setup=await page.evaluate(()=>{try{const ds=dk(today()),gs=goalsActiveOn(ds),ck=gs.find(g=>g.inputStyle==='check'),tx=gs.find(g=>g.inputStyle!=='check');
    gs.forEach(g=>{delete state.data[`${ds}:check:${g.id}`];setTextEntry(ds,g.id,'');});
    for(let i=1;i<=6;i++)state.data[`${dk(addDays(today(),-i))}:check:${ck.id}`]=true;
    for(let i=7;i<=40;i++)delete state.data[`${dk(addDays(today(),-i))}:check:${ck.id}`];
    state.folds={};saveState();renderToday();document.getElementById('goal-stack').scrollIntoView({block:'center'});
    return{ck:ck.id,tx:tx&&tx.id,n:gs.length,streak:getGoalStreakInfo(ck).streak};}catch(e){return{err:e.message};}});
  check(!setup.err,`habit ticks: ${setup.err}`);
  if(!setup.err)try{
    await page.click('#goal-stack .goal-chip:not(.fold-chip)');
    const a=await page.evaluate(id=>({done:getCheck(dk(today()),id),fx:!!document.querySelector('#goal-stack .goal-chip.tick-go')}),setup.ck);
    await page.waitForTimeout(700);
    const flip=await page.evaluate(()=>{const e=document.querySelector('#goal-stack .goal-streak.flip');return e?e.textContent:'';});
    await page.waitForTimeout(1600);
    await page.waitForFunction(()=>{const f=document.querySelector('#goal-stack .fold-chip');return f&&/1 done/.test(f.textContent);},null,{timeout:4000}).catch(()=>{});   // the filing animation can run late on a busy machine
    const filed=await page.evaluate(()=>{const f=document.querySelector('#goal-stack .fold-chip');return f?f.textContent:'';});
    check(a.done&&a.fx,`habit ticks: a tap doesn't tick it with the animation ${JSON.stringify(a)}`);
    check(setup.streak!==6||/7-day streak/.test(flip),`habit ticks: the 7-day streak didn't flip ("${flip}")`);
    if(setup.n>1)check(/1 done/.test(filed),`habit ticks: not filed into the done pill ("${filed}")`);
    if(setup.tx&&setup.n===2){
      await page.fill('#goal-stack .goal-text-input','done');await page.evaluate(()=>document.activeElement.blur());
      await page.waitForTimeout(700);
      const last=await page.evaluate(id=>({done:!!getTextEntry(dk(today()),id).trim(),shimmer:!!document.querySelector('#goal-stack .goal-grid.shimmer'),ticked:document.querySelectorAll('#goal-stack .goal-chip.done:not(.fold-chip)').length}),setup.tx);
      check(last.done&&last.shimmer&&last.ticked===2,`habit ticks: the last (typed) habit didn't finish the day with a shimmer ${JSON.stringify(last)}`);
      // Unticking: quiet, and it does untick
      await page.click('#goal-stack .goal-chip.done',{timeout:3000});
      const un=await page.evaluate(()=>!!document.querySelector('#goal-stack .goal-chip.tick-go'));
      await page.waitForTimeout(400);
      const off=await page.evaluate(id=>getCheck(dk(today()),id),setup.ck);
      check(!un&&!off,`habit ticks: unticking isn't quiet (${un}) or didn't untick (${off})`);
    }
    // Reduced motion: a plain tick, no animation
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.evaluate(id=>{delete state.data[`${dk(today())}:check:${id}`];state.folds={};renderToday();},setup.ck);
    await page.click('#goal-stack .goal-chip:not(.done):not(.fold-chip)',{timeout:3000});
    const rm=await page.evaluate(id=>({done:getCheck(dk(today()),id),fx:!!document.querySelector('#goal-stack .tick-go')}),setup.ck);
    check(rm.done&&!rm.fx,`habit ticks: reduced motion still animates or doesn't tick ${JSON.stringify(rm)}`);
  }catch(e){check(false,`habit ticks: ${e.message.split('\n')[0]}`);}
  check(errors.length===0,`habit ticks: page errors ${errors.join(' | ')}`);
  await ctx.close();
}

// The day's last habit (owner, v236): if the done ones were folded away they unfold first, then
// the shimmer, then one big tick in the habits ring's colour over them all, which then goes.
// Not folded: no unfold, still the tick. Reduced motion: none of it.
async function habitsAllDone(browser){
  const {ctx,page,errors}=await boot(browser);
  const prep=(folded)=>page.evaluate(folded=>{const ds=dk(today());
    state.customGoals=(state.customGoals||[]).filter(g=>!/^ad/.test(g.id)).concat(['A','B','C'].map((n,i)=>({id:'ad'+i,name:'Habit '+n,type:'daily',inputStyle:'check'})));
    const gs=goalsActiveOn(ds),last=gs.find(g=>g.inputStyle==='check');
    gs.forEach(g=>{if(g===last)delete state.data[`${ds}:check:${g.id}`];else if(g.inputStyle==='check')state.data[`${ds}:check:${g.id}`]=true;else setTextEntry(ds,g.id,'done');});
    state.folds=folded?{}:{habits:{ds,open:true}};saveState();renderToday();document.getElementById('goal-stack').scrollIntoView({block:'center'});
    return{n:gs.length,shown:document.querySelectorAll('#goal-stack .goal-chip:not(.fold-chip)').length,pill:!!document.querySelector('#goal-stack .fold-chip')};},folded);
  const look=()=>page.evaluate(()=>{const o=document.querySelector('#goal-stack .hab-all'),i=o&&o.querySelector('i');
    const ring=getComputedStyle(document.documentElement).getPropertyValue('--ring-habits').trim();
    const probe=document.createElement('b');probe.style.color=ring;document.body.appendChild(probe);const rc=getComputedStyle(probe).color;probe.remove();
    return{tick:!!o,col:i?getComputedStyle(i).backgroundColor:'',rc,
      shown:document.querySelectorAll('#goal-stack .goal-chip:not(.fold-chip)').length,pill:!!document.querySelector('#goal-stack .fold-chip'),
      unfurl:document.querySelectorAll('#goal-stack .goal-chip.unfurl').length,shimmer:!!document.querySelector('#goal-stack .goal-grid.shimmer')};});
  try{
    for(const folded of [true,false]){
      const a=await prep(folded);
      check(!folded||(a.pill&&a.shown===1),`all done: the setup isn't folded down to the last habit ${JSON.stringify(a)}`);
      await page.click('#goal-stack .goal-chip:not(.done):not(.fold-chip)');
      await page.waitForTimeout(700);
      const b=await look();
      check(b.tick&&b.shimmer,`all done${folded?' (folded)':''}: no shimmer or big tick ${JSON.stringify(b)}`);
      check(b.col&&b.col===b.rc,`all done: the big tick isn't the habits ring's colour (${b.col} vs ${b.rc})`);
      check(b.shown===a.n&&!b.pill,`all done${folded?' (folded)':''}: not every habit is showing ${JSON.stringify(b)}`);
      check(folded?b.unfurl===a.n-1:b.unfurl===0,`all done${folded?' (folded)':''}: ${b.unfurl} chips unfurled for ${a.n} habits`);
      await page.waitForTimeout(4600);
      const c=await page.evaluate(()=>({o:!!document.querySelector('#goal-stack .hab-all'),h:document.querySelector('#goal-stack .goal-grid').style.height}));
      check(!c.o&&!c.h,`all done: the big tick or the unfold's height didn't clear ${JSON.stringify(c)}`);
      const pf=await page.evaluate(()=>({grid:!!document.querySelector('#goal-stack .goal-grid.perfect')&&document.getElementById('goal-stack').classList.contains('gold-done'),head:(document.querySelector('#goal-stack .habits-h b.perfect')||{}).textContent||'',
        ring:getComputedStyle(document.querySelector('#goal-stack .goal-chip.done .goal-chip-check')).backgroundImage}));
      check(pf.grid&&/^(All done|Perfect day)$/.test(pf.head)&&/gradient/.test(pf.ring),`all done${folded?' (folded)':''}: the perfect-day look didn't settle ${JSON.stringify(pf)}`);
    }
    await page.emulateMedia({reducedMotion:'reduce'});
    await prep(true);await page.click('#goal-stack .goal-chip:not(.done):not(.fold-chip)');await page.waitForTimeout(300);
    const r=await look();
    check(!r.tick&&r.shown===(await page.evaluate(()=>goalsActiveOn(dk(today())).length)),`all done, reduced motion: animated, or not all showing ${JSON.stringify(r)}`);
    const rp=await page.evaluate(()=>!!document.querySelector('#goal-stack .goal-grid.perfect')&&document.getElementById('goal-stack').classList.contains('gold-done')&&/All done|Perfect day/.test(document.querySelector('#goal-stack .habits-h').textContent));
    check(rp,`all done, reduced motion: no perfect-day look straight away`);
    // Not everything done: no perfect-day look (the count as before), and a reload of a full day has it at once
    const np=await page.evaluate(()=>{const ds=dk(today()),g=goalsActiveOn(ds).find(x=>x.inputStyle==='check');delete state.data[`${ds}:check:${g.id}`];state.folds={};renderToday();
      const a={grid:!!document.querySelector('#goal-stack .goal-grid.perfect'),head:document.querySelector('#goal-stack .habits-h').textContent};
      state.data[`${ds}:check:${g.id}`]=true;_habitFx=null;renderToday();return{a,b:!!document.querySelector('#goal-stack .goal-grid.perfect')};});
    check(!np.a.grid&&/of \d+/.test(np.a.head)&&!/Perfect|All done/.test(np.a.head)&&np.b,`perfect day look: shows on an unfinished day, or isn't there on a full one ${JSON.stringify(np)}`);
  }catch(e){check(false,`all done: ${e.message.split('\n')[0]}`);}
  check(errors.length===0,`all done: page errors ${errors.join(' | ')}`);
  await ctx.close();
}

// Run durations say "min" (23:00 is a length, not a clock time), two runs on one day list the
// later one first, and a day run past its plan says how far past instead of just "done".
async function runLogReads(browser){
  const {ctx,page,errors}=await boot(browser);
  const r=await page.evaluate(()=>{try{const ds=dk(today());
    const runs=loadRunData().filter(x=>x.date!==ds);
    runs.push({date:ds,km:4,time:'23:00',effort:'Easy',loggedAt:1000},{date:ds,km:3.1,time:'18:51',effort:'Easy',loggedAt:2000},{date:ds,km:30,time:'3:00:00',effort:'Easy',loggedAt:500});
    saveRunData(runs);const order=_runsNewestFirst(loadRunData()).filter(x=>x.date===ds).map(x=>x.km);
    renderTodayRings(null);
    const T=getTodayRings(null).train,row=[...document.querySelectorAll('#today-rings .ring-row')][0];
    return{order,dur:[fmtRunDur('23:00'),fmtRunDur('35:09'),fmtRunDur('1:01:52'),fmtRunDur('')],extra:T.extra,sub:row?row.textContent:''};}catch(e){return{err:e.message};}});
  check(!r.err,`run log reads: ${r.err}`);
  if(!r.err){
    check(JSON.stringify(r.order)==='[3.1,4,30]',`run log: same-day runs aren't newest first ${r.order}`);
    check(JSON.stringify(r.dur)==='["23:00 min","35:09 min","1:01:52 h",""]',`run durations: ${JSON.stringify(r.dur)}`);
    check(r.extra>=0.5&&/km extra/.test(r.sub),`Train doesn't say how far past the plan: ${r.sub}`);
  }
  check(errors.length===0,`run log reads: page errors ${errors.join(' | ')}`);
  await ctx.close();
}

// The big number in a week tile sits on one line whatever hangs under it (a +SIZE chip, "+3 to go",
// nothing): a row of tiles must not jump. Next week and every week open up so they're measured too.
async function tileNumbersLevel(browser){
  const {ctx,page,errors}=await boot(browser);
  const r=await page.evaluate(()=>{try{state.folds=state.folds||{};const ds=dk(today());
    ['plan-next','plan-all'].forEach(k=>{state.folds[k]={ds,open:true};});saveState();renderToday();
    const rows=[...document.querySelectorAll('.pl-wk')].map(g=>{
      const t=[...g.querySelectorAll('.pt')].map(e=>{const b=e.querySelector('.pt-b > b:not(.gy)');return b?Math.round((b.getBoundingClientRect().top-e.getBoundingClientRect().top)*2)/2:null;}).filter(v=>v!=null);
      return{n:t.length,min:Math.min(...t),max:Math.max(...t),tags:g.querySelectorAll('.pt .g').length};}).filter(x=>x.n>1);
    return{rows};}catch(e){return{err:e.message};}});
  check(!r.err,`tile numbers: ${r.err}`);
  if(!r.err){check(r.rows.length>=2,`tile numbers: only ${r.rows.length} week rows to measure`);
    r.rows.forEach((x,i)=>check(x.max-x.min<=1,`tile numbers jump in week row ${i}: ${x.min} to ${x.max}px from the top (${x.tags} chips)`));}
  check(errors.length===0,`tile numbers: page errors ${errors.join(' | ')}`);
  await ctx.close();
}

// The journey ribbon (owner, v241): December's plan is only a few px from you on a ribbon this long,
// so its marker hangs below the line with a label, and must sit clear of the town labels and the YOU
// dot; in December the Santa hat is drawn as a picture (not two CSS shapes) clear of the YOU label.
async function journeyGhost(browser){
  const {ctx,page,errors}=await boot(browser);
  const r=await page.evaluate(()=>{try{
    const probe=(ahead)=>{planGhostKm=()=>1347-ahead;document.body.innerHTML='<div class="year-goal-card" style="margin:20px 16px;padding:14px;">'+journeyRibbon(1347,1610)+'</div>';
      const R=q=>{const e=document.querySelector(q);return e?e.getBoundingClientRect():null;},hit=(a,b)=>a&&b&&a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
      const g=R('.jr-ghost span'),gi=R('.jr-ghost i'),you=R('.jr-you i'),towns=[...document.querySelectorAll('.jr-t span')].map(e=>e.getBoundingClientRect());
      return{mark:!!gi,ghost:!!g,onTown:towns.some(t=>hit(g,t)||hit(gi,t)),onYou:hit(g,you)||hit(gi,you),text:document.querySelector('.jr-ghost span')?document.querySelector('.jr-ghost span').textContent:''};};
    const a=probe(10.3),b=probe(-10.3);
    document.body.innerHTML='<div style="padding:40px">'+journeyRibbon(1347,1610)+'</div>';
    const hat=getComputedStyle(document.querySelector('.jr-you'),'::before');
    return{a,b,hatPic:/svg/.test(getComputedStyle(document.querySelector('.jr-you i'),'::before').backgroundImage)||!document.querySelector('.jr-you.hat'),
      hatShown:!!document.querySelector('.jr-you.hat')};}catch(e){return{err:e.message};}});
  check(!r.err,`journey ghost: ${r.err}`);
  if(!r.err){
    [['ahead of plan',r.a],['behind plan',r.b]].forEach(([n,x])=>{
      check(!x.mark||x.text===''||/plan/i.test(x.text),`journey ghost (${n}): a plan marker with the wrong label (${JSON.stringify(x)})`);
      check(!x.onTown&&!x.onYou,`journey ghost (${n}): the marker overlaps a town label or the YOU dot (${JSON.stringify(x)})`);});
    check(r.a.ghost&&r.a.mark,`journey ghost: no "Dec plan" marker when you're ahead of plan (it has room)`);
    check(r.hatPic,`journey: the Santa hat isn't the picture`);}
  check(errors.length===0,`journey ghost: page errors ${errors.join(' | ')}`);
  await ctx.close();
}

// A perfect day (the track's three lanes closed): the sections that took work from you (today's plan
// done, every meal ticked eaten) wear gold; open a lane and the gold goes. Not on passive cards.
async function goldDay(browser){
  const {ctx,page,errors}=await boot(browser);
  const r=await page.evaluate(()=>{try{const ds=dk(today());
    const meal=(t,n)=>({timing:t,at:null,name:n,kcal:500,protein:30,carbs:60,fat:10,items:[{item:n,qty:1,unit:''}]});
    state.mealPlan={title:'T',dayTypes:Object.fromEntries(['rest','easy','gym','long','run_gym','race','tempo'].map(t=>[t,[meal('breakfast','B'),meal('lunch','L'),meal('dinner','D')]])),importedAt:ds};_mealMapMemo=null;
    const runs=loadRunData().filter(x=>x.date!==ds);runs.push({date:ds,km:45,time:'4:30:00',effort:'Easy',hr:140,loggedAt:Date.now()});saveRunData(runs);   // more than any day's plan (a Saturday long run can be 31)
    const m=loadMorningData();m[ds]=m[ds]||Object.values(m).slice(-1)[0];localStorage.setItem('morning_data_v1',JSON.stringify(m));
    goalsActiveOn(ds).forEach(g=>{if(g.inputStyle==='check')state.data[`${ds}:check:${g.id}`]=true;else setTextEntry(ds,g.id,'done');});
    state.folds={};_cwMemo={};const dd=getCalendarWeek(0).days.find(x=>x.isToday),F=dayFood(dd);
    state.mealEaten={ds,slots:Object.fromEntries(F.L.filter(x=>x.m.timing!=='during').map(x=>[x.slot,600]))};saveState();renderToday();
    const q=()=>({day:document.getElementById('page-today').classList.contains('gold-day'),plan:!!document.querySelector('#today-plan-cell.gold-done'),food:!!document.querySelector('#today-meals .meals-card.gold-done'),
      habits:document.getElementById('goal-stack').classList.contains('gold-done'),head:(document.querySelector('#goal-stack .habits-h b')||{}).textContent||'',other:document.querySelectorAll('#page-today .gold-done').length});
    const full=q();
    const g=goalsActiveOn(ds).find(x=>x.inputStyle==='check');delete state.data[`${ds}:check:${g.id}`];_habitFx=null;renderToday();const open=q();
    state.data[`${ds}:check:${g.id}`]=true;delete state.mealEaten.slots.dinner;_habitFx=null;renderToday();const hungry=q();
    return{full,open,hungry,gold:getComputedStyle(document.documentElement).getPropertyValue('--gold').trim()};}catch(e){return{err:e.message};}});
  check(!r.err,`gold day: ${r.err}`);
  if(!r.err){
    check(r.full.day&&r.full.plan&&r.full.food&&r.full.habits&&r.full.other===3&&/^Perfect day$/.test(r.full.head),`gold day: a perfect day isn't gold on the plan, food and habits cards, or the habits headline isn't "Perfect day" ${JSON.stringify(r.full)}`);
    check(!r.open.day&&r.open.other===0,`gold day: gold stays with a habit still open ${JSON.stringify(r.open)}`);
    check(r.hungry.day&&r.hungry.plan&&!r.hungry.food,`gold day: food is gold with a meal not eaten ${JSON.stringify(r.hungry)}`);
    check(/^#/.test(r.gold),`gold day: no --gold colour (${r.gold})`);}
  check(errors.length===0,`gold day: page errors ${errors.join(' | ')}`);
  await ctx.close();
}

// Every card on Today shares one shell, label top-left and a big left-aligned headline: the habits
// are a card like the food card (owner, v245), not a floating label over a grid.
// Very rested in the week of a race is the taper working: the Fitness & form card must not call it
// "Detraining" or say "build back up" (the headline, the advice, the form tile); far from a race it still does.
async function raceFreshForm(browser){
  const run=async off=>{
    const {ctx,page,errors}=await boot(browser,d=>{const t=new Date();t.setDate(t.getDate()+off);d.state.race.date=t.getFullYear()+'-'+String(t.getMonth()+1).padStart(2,'0')+'-'+String(t.getDate()).padStart(2,'0');d.state.race.km=21.1;});
    const t=await page.evaluate(()=>{try{const g=getFffHistory;getFffHistory=()=>{const h=g(),n={...h.now,fit:170,fat:108,form:37};return{...h,now:n,days:h.days.slice(0,-1).concat([n])};};
      const el=document.createElement('div');el.innerHTML=renderFitnessFormCard();return{head:(el.querySelector('.ff-zone')||{}).textContent,adv:(el.querySelector('.ff-advice')||{}).textContent,tile:el.querySelector('.fff-stats div:last-child em')?el.querySelector('.fff-stats div:last-child em').textContent:''};}catch(e){return{err:e.message};}});
    await ctx.close();return{t,errors};};
  const a=await run(0),b=await run(3),c=await run(20);
  check(!a.t.err&&!b.t.err&&!c.t.err,`race fresh form: ${a.t.err||b.t.err||c.t.err}`);
  if(!a.t.err&&!b.t.err&&!c.t.err){
    check(a.t.head==='Race ready'&&!/build back up|lose fitness/i.test(a.t.adv)&&a.t.tile==='Race ready',`race fresh form: race day still reads like detraining ${JSON.stringify(a.t)}`);
    check(b.t.head==='Very fresh'&&!/build back up|lose fitness/i.test(b.t.adv),`race fresh form: three days out still reads like detraining ${JSON.stringify(b.t)}`);
    check(c.t.head==='Detraining',`race fresh form: far from a race it should still say Detraining ${JSON.stringify(c.t)}`);}
}

// Race day with its result logged: the Me page's race card stops counting down (it's "Race predictions", not "Next race").
async function raceDoneMeCard(browser){
  const {ctx,page,errors}=await boot(browser,d=>{const t=new Date();d.state.race.date=t.getFullYear()+'-'+String(t.getMonth()+1).padStart(2,'0')+'-'+String(t.getDate()).padStart(2,'0');d.state.race.km=21.1;d.state.race.goalTime='1:45:00';});
  const r=await page.evaluate(()=>{try{const ds=dk(today()),el=()=>{const e=document.createElement('div');e.innerHTML=renderMeRaceCard();return e.textContent;};
    const before=el();saveRunData(loadRunData().filter(x=>x.date!==ds||_tlEffortKey(x.effort)!=='Race').concat([{date:ds,km:21.1,time:'1:44:00',effort:'Race',hr:170,loggedAt:Date.now()}]));
    return{before,after:el()};}catch(e){return{err:e.message};}});
  check(!r.err,`race done me card: ${r.err}`);
  if(!r.err){check(/Next race/.test(r.before),`race done me card: race day before the result should still say Next race: ${r.before.slice(0,80)}`);
    check(!/Next race|days/.test(r.after)&&/Race predictions/.test(r.after),`race done me card: still counting down after the result is logged: ${r.after.slice(0,120)}`);}
  await ctx.close();
}

// Race glory: a race that went brilliantly gets the gold card, stamps and a stopwatch that lands on the real
// time; a race that missed its goal gets no goal stamp (a first-ever PB can still glow).
async function raceGlory(browser){
  const go=async(time,snap)=>{
    const {ctx,page,errors}=await boot(browser,d=>{const t=new Date(),ds=t.getFullYear()+'-'+String(t.getMonth()+1).padStart(2,'0')+'-'+String(t.getDate()).padStart(2,'0');
      d.state.race.date=ds;d.state.race.km=21.1;d.state.race.name='Test half';d.state.race.goalTime='1:44:55';d.state.racePredSnap={[ds]:snap};
      d.run=d.run.filter(r=>r.date!==ds);d.run.push({date:ds,km:21.1,time,effort:'Race',hr:171,loggedAt:Date.now()});});
    await page.evaluate(()=>{const c=document.querySelector('#race-mode .rm-card');if(c)c.scrollIntoView({block:'start'});});
    await page.waitForTimeout(2600);
    const r=await page.evaluate(()=>{const c=document.querySelector('#race-mode .rm-report');return{has:!!c,glory:!!(c&&c.classList.contains('rm-glory')),banner:(c&&c.querySelector('.rg-banner')||{}).textContent||'',chips:c?c.querySelectorAll('.rg-chip').length:0,chipText:c?[...c.querySelectorAll('.rg-chip')].map(x=>x.textContent).join('|'):'',time:(c&&c.querySelector('.rm-plan b')||{}).textContent||''};});
    await ctx.close();return{r,errors};};
  const a=await go('1:44:27',6340),b=await go('1:52:10',6340);
  check(a.r.glory&&/Triple crown|Double whammy|Goal smashed/.test(a.r.banner)&&a.r.chips>=2,`race glory: a goal beaten by a mile has no gold card ${JSON.stringify(a.r)}`);
  check(a.r.time==='1:44:27',`race glory: the stopwatch didn't land on the real time ${JSON.stringify(a.r)}`);
  check(b.r.has&&!/Goal beaten|Beat the app/.test(b.r.chipText)&&!/Triple|Double|Goal smashed/.test(b.r.banner),`race glory: a missed goal shouldn't get the goal or beat-the-app stamps ${JSON.stringify(b.r)}`);
  check(a.errors.length===0&&b.errors.length===0,`race glory: page errors ${a.errors.concat(b.errors).join(' | ')}`);
}

async function habitsCard(browser){
  const {ctx,page,errors}=await boot(browser);
  const r=await page.evaluate(()=>{try{const ds=dk(today());goalsActiveOn(ds).forEach(g=>{delete state.data[`${ds}:check:${g.id}`];if(g.inputStyle!=='check')setTextEntry(ds,g.id,'');});state.folds={};renderToday();
    const css=e=>{const c=getComputedStyle(e);return{bg:c.backgroundColor,r:c.borderRadius,pad:c.paddingLeft,fs:c.fontSize,ff:c.fontFamily,ta:c.textAlign};};
    const st=document.getElementById('goal-stack'),lbl=st.querySelector('.habits-h span'),hd=st.querySelector('.habits-h b');
    const plan=document.querySelector('#today-plan-cell .today-plan-lbl'),foodH=document.querySelector('.meals-st');
    const b=e=>e&&e.getBoundingClientRect();
    return{card:css(st),meals:document.querySelector('.meals-card')&&document.querySelector('.meals-card')!==st?css(document.querySelector('.meals-card')):null,
      lbl:lbl&&css(lbl),planLbl:plan&&css(plan),hd:hd&&css(hd),
      left:b(hd)&&b(st)?Math.round(b(hd).left-b(st).left):null,lleft:b(lbl)&&b(st)?Math.round(b(lbl).left-b(st).left):null,hdAbove:b(lbl)&&b(hd)?b(lbl).bottom<=b(hd).top+1:false};}catch(e){return{err:e.message};}});
  check(!r.err,`habits card: ${r.err}`);
  if(!r.err){
    check(r.lbl&&r.planLbl&&r.lbl.fs===r.planLbl.fs&&r.lbl.ff===r.planLbl.ff,`habits card: the label isn't styled like the other cards' labels ${JSON.stringify([r.lbl,r.planLbl])}`);
    check(r.hd&&parseFloat(r.hd.fs)>=36&&r.hd.ta!=='right',`habits card: no big headline (${r.hd&&r.hd.fs})`);
    check(r.left!=null&&Math.abs(r.left-r.lleft)<=1&&r.hdAbove,`habits card: the headline isn't left-aligned under the label (${r.left} vs ${r.lleft}, ${r.hdAbove})`);
    if(r.meals)check(r.card.bg===r.meals.bg&&r.card.r===r.meals.r&&r.card.pad===r.meals.pad,`habits card: not the same shell as the food card ${JSON.stringify([r.card,r.meals])}`);}
  check(errors.length===0,`habits card: page errors ${errors.join(' | ')}`);
  await ctx.close();
}

// Filling in a past day from its sheet (owner, v273): the habits were read-only rows, so a day forgotten
// before midnight couldn't be amended and never got its gold. Tapping ticks, a full day goes gold.
// The coach around races and missed runs (owner's go-ahead, Dec 2026):
// C1 a race early next week shapes the end of this one (it was invisible: a long run the day
// before a Monday race); C2 a half marathon or longer is the week's long run, even when another
// race's taper or recovery decides the week; C3 missed km aren't crammed into the days left.
async function coachEdges(browser){
  const at=s=>new Date(s+'T09:00:00');
  const setup=(races,{limits=false,manual=false,skip=[]}={})=>d=>{
    d.state.race=races[0]||null;d.state.extraRaces=races.slice(1);
    if(!limits){delete d.state.availCustom;delete d.state.avail;}
    if(manual){d.state.planMode='manual';d.state.weekPlan=['Rest','Run','Run','Run','Rest','Run','Run'];d.state.weekPlanRunType=[null,'Tempo','Easy','Easy','Easy','Easy','Long'];}
    // Runs count towards the goal from when they're logged: stamp them as logged that morning.
    d.run.forEach(r=>{r.loggedAt=Date.parse(r.date+'T08:30:00');});
    d.run=d.run.filter(r=>!skip.includes(r.date));
  };
  const week=async page=>page.evaluate(()=>{const w=getCalendarWeek(0),yw=getYearGoalWeek(0);
    const S=w.coach.sessions.filter(s=>!s.done&&!s.past);
    return{target:w.target,carried:yw&&yw.carried||0,done:w.days.reduce((a,d)=>a+d.done.reduce((b,r)=>b+goalKm(r),0),0),
      subs:S.map(s=>[s.day,s.sub]),km:w.days.map(d=>d.planned.filter(p=>p.type!=='Race').reduce((a,p)=>a+p.km,0)),
      stretched:w.days.some(d=>d.planned.some(p=>p.stretched)),gym:(w.coach.gym||[]).map(g=>g.day),
      txt:[...S.map(s=>s.why||''),...(w.coach.notes||[])].join(' | '),longest:_runStats().longest};});
  const hard=/Tempo|Intervals|Sharpener/;
  const cases=[
    ['A 10K next Monday',at('2026-12-12'),setup([{name:'Mon 10K',date:'2026-12-14',km:10,priority:'A'}]),w=>{
      check(!w.subs.some(([,t])=>t==='Long'),`coach edges: a long run the weekend before a Monday A race: ${JSON.stringify(w.subs)}`);
      check(w.subs.some(([d,t])=>d===6&&t==='Shakeout'),`coach edges: no shakeout the Sunday before a Monday race: ${JSON.stringify(w.subs)}`);
      check(!w.gym.includes(6),`coach edges: gym the day before a Monday race: ${w.gym}`);}],
    ['B 10K next Monday',at('2026-12-09'),setup([{name:'Mon 10K',date:'2026-12-14',km:10,priority:'B'}]),w=>{
      check(!w.subs.some(([d,t])=>d===6&&t==='Long'),`coach edges: a long run the day before a Monday race: ${JSON.stringify(w.subs)}`);
      check(!w.subs.some(([d,t])=>d>=3&&hard.test(t)),`coach edges: a hard session in the four days before a Monday race: ${JSON.stringify(w.subs)}`);
      check(w.subs.some(([d,t])=>d===6&&t==='Shakeout'),`coach edges: no shakeout the Sunday before a Monday race: ${JSON.stringify(w.subs)}`);}],
    ['B half next Tuesday',at('2026-12-10'),setup([{name:'Tue Half',date:'2026-12-15',km:21.1,priority:'B'}]),w=>{
      check(!w.subs.some(([,t])=>t==='Long'),`coach edges: a long run two days before a half (it's the long run): ${JSON.stringify(w.subs)}`);}],
    ['B half on a Sunday in a recovery week',at('2026-12-21'),setup([{name:'A 10K',date:'2026-12-16',km:10,priority:'A',goalTime:'44:45'},{name:'Sun Half',date:'2026-12-27',km:21.1,priority:'B'}]),w=>{
      check(!w.subs.some(([,t])=>t==='Long'),`coach edges: a long run in the week of a half marathon: ${JSON.stringify(w.subs)}`);
      check(w.subs.some(([d,t])=>d===6&&t==='Race'),`coach edges: the half isn't on the plan: ${JSON.stringify(w.subs)}`);}],
    ['your long-run day before a Monday race',at('2026-12-09'),setup([{name:'Mon 10K',date:'2026-12-14',km:10,priority:'B'}],{manual:true}),w=>{
      check(w.subs.some(([d,t])=>d===6&&t==='Shakeout'),`coach edges: your usual Sunday long run stays long the day before a Monday race: ${JSON.stringify(w.subs)}`);}],
    ['two missed runs',at('2026-12-12'),setup([],{skip:['2026-12-09','2026-12-10']}),w=>{
      check(!w.stretched&&w.km[5]<=20,`coach edges: missed km crammed into Saturday: ${w.km.map(Math.round)}`);
      check(w.km[6]<=w.longest+0.5,`coach edges: missed km push Sunday's long run past your longest lately (${w.longest} km): ${w.km.map(Math.round)}`);
      check(w.carried>=5,`coach edges: the km that don't fit don't roll into the weeks after (carried ${w.carried})`);}],
    ['two missed runs, your own week',at('2026-12-12'),setup([],{manual:true,skip:['2026-12-09','2026-12-10']}),w=>{
      check(!w.stretched&&w.km[5]<=20&&w.km[6]<=w.longest+0.5,`coach edges: missed km crammed into the weekend (your own week): ${w.km.map(Math.round)}`);}],
    ['a normal week',at('2026-12-12'),setup([]),w=>{
      const left=w.km.reduce((a,b)=>a+b,0);
      check(Math.abs(left-(w.target-w.done))<=1.5&&w.carried===0,`coach edges: a week on track no longer adds up (${Math.round(left)} km planned, ${Math.round(w.target-w.done)} left, ${w.carried} carried)`);}],
  ];
  for(const [label,when,mutate,fn] of cases){
    const {ctx,page,errors}=await boot(browser,mutate,when);
    let w=null;try{w=await week(page);}catch(e){check(false,`coach edges, ${label}: ${e.message}`);}
    if(w){fn(w);check(!/undefined|NaN/.test(w.txt),`coach edges, ${label}: broken text: ${w.txt.slice(0,200)}`);}
    check(errors.length===0,`coach edges, ${label}: page errors: ${errors.join(' | ')}`);
    await ctx.close();
  }
}

async function fillPastDay(browser){
  const {ctx,page,errors}=await boot(browser);
  const ds=await page.evaluate(()=>{const d=dk(addDays(today(),-1));goalsActiveOn(d).forEach(g=>{delete state.data[`${d}:check:${g.id}`];if(g.inputStyle!=='check')setTextEntry(d,g.id,'');});saveState();
    // a run logged and a morning check-in that day, so all three lanes of the day's track can close
    saveRunData([...loadRunData().filter(r=>r.date!==d),{date:d,km:5,time:'30:00',effort:'Easy'}]);const m=loadMorningData();m[d]=m[d]||{sleep:7,energy:3};saveMorningData(m);return d;});
  await page.evaluate(d=>openDayModal(d),ds);
  const n=await page.evaluate(d=>goalsActiveOn(d).length,ds);
  const before=await page.evaluate(()=>({chips:document.querySelectorAll('#day-modal .goal-chip').length,gold:document.querySelector('#day-modal .modal').classList.contains('dm-gold')}));
  check(before.chips===n&&!before.gold,`fill past day: the sheet doesn't show ${n} tappable habits (${JSON.stringify(before)})`);
  // tick one by hand, as a finger would
  await page.evaluate(()=>document.querySelector('#day-modal .goal-chip:not(.done)').click());
  await page.waitForTimeout(900);
  const one=await page.evaluate(d=>({done:goalsActiveOn(d).filter(g=>goalDone(d,g)).length,chips:document.querySelectorAll('#day-modal .goal-chip.done').length,score:document.querySelector('#day-modal-content div[style*="font-size:64px"]').textContent}),ds);
  check(one.done>=1&&one.chips===one.done,`fill past day: a tap didn't tick the habit (${JSON.stringify(one)})`);
  // the rest, ending on the day's last one
  for(let i=0;i<n;i++){
    const left=await page.evaluate(()=>{const c=document.querySelector('#day-modal .goal-chip:not(.done)');if(!c)return 0;const inp=c.querySelector('input');if(inp){inp.value='done';inp.dispatchEvent(new Event('input'));inp.dispatchEvent(new Event('change'));}else c.click();return 1;});
    if(!left)break;await page.waitForTimeout(900);}
  await page.waitForTimeout(1700);   // the habits lane has closed: the lap of honour is on
  const lap=await page.evaluate(()=>({runner:!!document.querySelector('#dm-track .tk-runner'),closed:document.getElementById('dm-track').classList.contains('closed')}));
  check(lap.runner&&lap.closed,`fill past day: no lap of honour when all three lanes close ${JSON.stringify(lap)}`);
  await page.waitForTimeout(3100);   // the big tick fades, then the gold settles
  const all=await page.evaluate(d=>({n:goalsActiveOn(d).filter(g=>goalDone(d,g)).length,gold:document.querySelector('#day-modal .modal').classList.contains('dm-gold'),perfect:!!document.querySelector('#day-modal .goal-grid.perfect'),score:getDayScore(d),label:/Perfect day/.test(document.getElementById('day-modal-content').textContent),flag:document.getElementById('dm-track').classList.contains('closed'),runner:!!document.querySelector('#dm-track .tk-runner')}),ds);
  check(all.n===n&&all.score===100&&all.gold&&all.perfect&&all.label&&all.flag&&!all.runner,`fill past day: a full day doesn't go gold ${JSON.stringify(all)}`);
  // untick one: quiet, and the gold goes
  await page.evaluate(()=>document.querySelector('#day-modal .goal-chip.done .goal-chip-check').closest('.goal-chip').click());
  await page.waitForTimeout(600);
  const off=await page.evaluate(()=>({gold:document.querySelector('#day-modal .modal').classList.contains('dm-gold'),perfect:!!document.querySelector('#day-modal .goal-grid.perfect')}));
  check(!off.gold&&!off.perfect,`fill past day: unticking didn't take the gold off ${JSON.stringify(off)}`);
  check(errors.length===0,`fill past day: page errors ${errors.join(' | ')}`);
  await ctx.close();
}

// Filling in a past day leaves Today on today (v274). Opening Monday's sheet used to switch Today's
// habits card to Monday and leave it there after the sheet closed, so the next tick on Today went on
// Monday. The real path: the Plan card's tile, "fill in the day", closed by tapping outside the sheet.
async function sheetLeavesToday(browser){
  const {ctx,page,errors}=await boot(browser,null,new Date(TEST_NOW.getTime()+864e5));   // a Tuesday, so Monday is a past day this week
  const lbl=()=>page.evaluate(()=>((document.querySelector('#goal-stack .habits-h span')||{}).textContent||'').trim());
  const r=await page.evaluate(()=>{const w=getCalendarWeek(0),pd=w.days.find(x=>x.past);_plSel=null;state.folds={};renderToday();
    [...document.querySelectorAll('#plan-cal-wrap .pl-card>.pl-wk .pt')][pd.i].click();const f=document.querySelector('.pl-day .pl-fill');if(f)f.click();
    return{pd:pd.ds,fill:!!f,open:document.getElementById('day-modal').classList.contains('open')};});
  const during=await lbl();
  await page.evaluate(()=>{const o=document.getElementById('day-modal');o.dispatchEvent(new MouseEvent('click',{bubbles:true}));});   // a tap outside the sheet
  await page.waitForTimeout(300);
  const after=await lbl();
  const ticked=await page.evaluate(()=>{const before=new Set(Object.keys(state.data));const c=document.querySelector('#goal-stack .goal-chip:not(.fold-chip):not(.done)');if(c)c.click();
    return Object.keys(state.data).filter(k=>!before.has(k)&&/:check:/.test(k)).map(k=>k.slice(0,10));});
  await page.waitForTimeout(900);
  const td=await page.evaluate(()=>dk(today()));
  check(r.fill&&r.open,`sheet: "fill in the day" didn't open the day ${JSON.stringify(r)}`);
  check(during==="Today's habits"&&after==="Today's habits",`sheet: Today's habits card moved to the past day ("${during}", then "${after}")`);
  check(ticked.length===1&&ticked[0]===td,`sheet: a tick on Today after filling in ${r.pd} went on ${ticked} instead of ${td}`);
  check(errors.length===0,`sheet: page errors ${errors.join(' | ')}`);
  await ctx.close();
}

// Your data is safe (v274 sweep). Restoring a backup used to restore the runs but not the main data:
// the unload save wrote the old state straight back over it. "Delete all" was undone the same way.
// A change is saved as the app goes to the background (iPhone home-screen apps are often closed
// without an unload). Unreadable saved data is copied aside before anything can save over it.
async function dataSafety(browser){
  const fs=require('fs'),os=require('os');
  const {ctx,page,errors}=await boot(browser);
  // Restore a backup from "another phone": a different name and an extra habit
  const bk=await page.evaluate(()=>({state:{...state,userName:'Restored',customGoals:[...state.customGoals,{id:'g9',name:'Stretch',type:'daily',inputStyle:'check'}]},run:[{date:'2026-12-01',km:5,time:'30:00',effort:'Easy'}],gym:[],health:[],vaping:[],morning:{}}));
  const f=path.join(os.tmpdir(),`wt-restore-${process.pid}.json`);fs.writeFileSync(f,JSON.stringify(bk));
  await page.evaluate(()=>{state.userName='Before';saveState();});   // a save still waiting when the restore lands
  await page.setInputFiles('input[type=file][onchange*="importData"]',f);
  await page.waitForTimeout(3000);
  const r=await page.evaluate(()=>({name:state.userName,goals:state.customGoals.map(g=>g.name),runs:loadRunData().length}));
  check(r.name==='Restored'&&r.goals.includes('Stretch')&&r.runs===1,`restore: the backup's main data didn't come back ${JSON.stringify(r)}`);
  fs.unlinkSync(f);
  // Saved the moment the app goes to the background, not 0.4 s later
  const hid=await page.evaluate(()=>{state.userName='Swiped';saveState();
    Object.defineProperty(document,'visibilityState',{value:'hidden',configurable:true});document.dispatchEvent(new Event('visibilitychange'));
    const v=JSON.parse(localStorage.getItem('wt_v3')).userName;delete document.visibilityState;return v;});
  check(hid==='Swiped',`save: a change wasn't saved as the app went to the background (stored "${hid}")`);
  // Delete all really deletes
  page.once('dialog',d=>d.accept());
  await page.evaluate(()=>clearAllData());await page.waitForTimeout(2500);
  const wiped=await page.evaluate(()=>({name:state.userName,goals:state.customGoals.length,runs:loadRunData().length}));
  check(wiped.name===''&&wiped.goals===0&&wiped.runs===0,`delete all: data came back after the wipe ${JSON.stringify(wiped)}`);
  // Unreadable saved data: a copy is kept even if you don't start fresh
  page.once('dialog',d=>d.dismiss());
  // corrupt at rest: saving stopped, so nothing writes over it on the way out
  await page.evaluate(()=>{if(window._stopSaving)_stopSaving();localStorage.setItem('wt_v3','{"broken":');});
  await page.reload();await page.waitForTimeout(800);
  const kept=await page.evaluate(()=>Object.keys(localStorage).filter(k=>/^wt_v3_unreadable_/.test(k)).map(k=>localStorage.getItem(k)));
  check(kept.length===1&&kept[0]==='{"broken":',`unreadable data: no copy kept ${JSON.stringify(kept)}`);
  check(errors.length===0,`data safety: page errors ${errors.join(' | ')}`);
  await ctx.close();
}

// One card failing doesn't blank the rest of Today (the habits are drawn last), and the run log hands
// out copies: changing one doesn't change what the next caller reads.
async function todayHolds(browser){
  const {ctx,page,errors}=await boot(browser);
  const r=await page.evaluate(()=>{const keep=renderYearGoalCard;let threw=false;
    renderYearGoalCard=()=>{throw new Error('card boom');};
    try{_cwMemo={};renderToday();}catch(e){threw=true;}finally{renderYearGoalCard=keep;}
    const a=loadRunData(),b=loadRunData();a[0].km=999;a.push({date:'x'});
    const c=loadRunData();
    return{threw,habits:document.querySelectorAll('#goal-stack .goal-chip').length,plan:!!document.querySelector('#plan-cal-wrap .pl-card'),
      copies:a!==b&&a[0]!==b[0]&&c[0].km!==999&&c.length===b.length};});
  await page.waitForTimeout(100);
  check(!r.threw&&r.habits>0&&r.plan,`today holds: one card failing took the page with it ${JSON.stringify(r)}`);
  check(errors.some(e=>/card boom/.test(e)),'today holds: the failing card\'s error was swallowed (it should still be reported)');
  check(r.copies,'run log: callers share one copy, so one caller\'s change leaks into the next');
  const rest=errors.filter(e=>!/card boom/.test(e));
  check(rest.length===0,`today holds: page errors ${rest.join(' | ')}`);
  await ctx.close();
}

// The service worker keeps the app's own files only. The update check (?check=…) used to be stored, a
// full copy of the app each time, and the weather was answered from the cache first. Offline, the app
// still opens.
async function swCache(browser){
  const http=require('http'),fs=require('fs');
  const root=path.resolve(__dirname,'..'),types={'.html':'text/html','.js':'text/javascript','.json':'application/json','.png':'image/png','.woff2':'font/woff2'};
  const srv=http.createServer((q,res)=>{let u=decodeURIComponent(q.url.split('?')[0]).replace(/^\/Weekly-tracker/,'');if(u.endsWith('/'))u+='index.html';
    fs.readFile(path.join(root,u),(e,b)=>{if(e){res.writeHead(404);res.end();return;}res.writeHead(200,{'content-type':types[path.extname(u)]||'application/octet-stream'});res.end(b);});});
  await new Promise(z=>srv.listen(0,z));const base=`http://localhost:${srv.address().port}/Weekly-tracker/`;
  const ctx=await browser.newContext({...devices['iPhone 13'],colorScheme:'dark'});const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  try{
    await page.goto(base);await page.waitForFunction(()=>navigator.serviceWorker&&navigator.serviceWorker.controller||new Promise(z=>navigator.serviceWorker.addEventListener('controllerchange',()=>z(true))),null,{timeout:10000}).catch(()=>{});
    await page.reload();await page.waitForTimeout(800);
    const controlled=await page.evaluate(()=>!!navigator.serviceWorker.controller);
    for(let i=0;i<3;i++){await page.evaluate(()=>checkForUpdate(true));await page.waitForTimeout(300);}
    const urls=await page.evaluate(async()=>{const out=[];for(const k of await caches.keys())for(const r of await (await caches.open(k)).keys())out.push(r.url);return out;});
    check(controlled,'service worker: never took control of the page');
    check(!urls.some(u=>/[?&]check=/.test(u)),`service worker: update checks are stored (${urls.filter(u=>/check=/.test(u)).length} copies)`);
    await ctx.setOffline(true);await page.reload();await page.waitForTimeout(800);
    const off=await page.evaluate(()=>!!document.getElementById('goal-stack')&&typeof renderToday==='function');
    check(off,'service worker: the app doesn\'t open offline');
    await ctx.setOffline(false);
  }finally{await ctx.close();srv.close();}
  check(errors.length===0,`service worker: page errors ${errors.join(' | ')}`);
}

// Renaming a habit (owner, v246): its ticks and streak belong to its id, not its name, and editing one
// that has no start date mustn't stamp today on it (that hid its past days and cut its streak).
async function renameHabit(browser){
  const {ctx,page,errors}=await boot(browser);
  const r=await page.evaluate(()=>{try{const old=dk(addDays(today(),-20)),y=dk(addDays(today(),-1));
    state.customGoals=[...(state.customGoals||[]).filter(g=>!/^rn/.test(g.id)),{id:'rn_old',name:'Weight and bodyfat logged',type:'daily',inputStyle:'check'},{id:'rn_new',name:'Floss it',type:'daily',inputStyle:'check',effectiveFrom:old}];
    for(let i=1;i<=5;i++){state.data[`${dk(addDays(today(),-i))}:check:rn_old`]=true;state.data[`${dk(addDays(today(),-i))}:check:rn_new`]=true;}
    const g0=allDailyGoals().find(g=>g.id==='rn_old'),before={s:getGoalStreakInfo(g0).streak,past:goalsActiveOn(old).some(g=>g.id==='rn_old')};
    const rename=(id,name)=>{openGoalModal(id);document.getElementById('goal-name-input').value=name;saveGoal();};
    rename('rn_old','Weigh-in');rename('rn_new','Flossing');
    const a=state.customGoals.find(g=>g.id==='rn_old'),b=state.customGoals.find(g=>g.id==='rn_new'),g1=allDailyGoals().find(g=>g.id==='rn_old');
    return{before,name:a.name,eff:a.effectiveFrom===undefined,effKept:b.effectiveFrom===old,after:{s:getGoalStreakInfo(g1).streak,past:goalsActiveOn(old).some(g=>g.id==='rn_old'),ticks:[1,2,3,4,5].every(i=>getCheck(dk(addDays(today(),-i)),'rn_old'))}};}catch(e){return{err:e.message};}});
  check(!r.err,`rename habit: ${r.err}`);
  if(!r.err){
    check(r.name==='Weigh-in',`rename habit: the name didn't change (${r.name})`);
    check(r.after.ticks&&r.after.s===r.before.s&&r.before.s>=5,`rename habit: the streak or ticks changed (${JSON.stringify([r.before,r.after])})`);
    check(r.after.past&&r.eff,`rename habit: editing a habit with no start date stamped one on it (past ${r.after.past}, unset ${r.eff})`);
    check(r.effKept,`rename habit: a habit's own start date was changed`);}
  check(errors.length===0,`rename habit: page errors ${errors.join(' | ')}`);
  await ctx.close();
}

// The trophy cabinet: a longer list, each with a plain "what you need", sorted rarest first
// with a diamond tier on top. Nothing sits on Today (it would never leave).
async function trophyNudge(browser){
  const {ctx,page,errors}=await boot(browser);
  const r=await page.evaluate(()=>{try{
    const day=i=>dk(addDays(today(),-i));
    const T0=getTrophies();
    showPage('today');renderToday();
    const onToday=!!document.getElementById('trophy-near');
    saveRunData([{date:day(2),km:'5',time:'30:00',effort:'Easy'},{date:day(1),km:'5',time:'30:00',effort:'Easy'},{date:day(0),km:'5',time:'30:00',effort:'Easy'},{date:day(0),km:'4',time:'25:00',effort:'Easy'}]);
    saveGymData([{date:day(0),type:'Legs',exercises:[]}]);
    const T=getTrophies(),by=id=>T.find(t=>t.id===id);
    showPage('me');meSetTab('overview');_tcOpen=true;document.getElementById('trophy-cabinet').outerHTML=renderTrophyCabinet();
    const tiers=[...document.querySelectorAll('#trophy-cabinet .tc-grid .tc-medal')].map(m=>({locked:m.classList.contains('locked'),c:m.getAttribute('style')||''}));
    const rank=m=>{const s=m.c;return s.includes('b88cff')?4:s.includes('7fd6e8')?3:s.includes('e0b43a')?2:s.includes('9aa7b8')?1:0;};
    const grp=l=>{const r=tiers.filter(x=>x.locked===l).map(rank);return r.length>0&&r.every((v,i)=>!i||r[i-1]>=v);};
    return{n:T0.length,ids:new Set(T0.map(t=>t.id)).size,noNeed:T0.filter(t=>!t.need||/NaN|undefined|Infinity/.test(t.need+t.progLbl)).map(t=>t.id),
      onToday,dia:T0.filter(t=>t.tier==='diamond').length,sortedEarned:grp(false),sortedLocked:grp(true),next:!!document.querySelector('#trophy-cabinet .tc-next'),
      chips:document.querySelectorAll('#trophy-cabinet .tc-chip').length,cats:[...new Set(T0.map(t=>t.cat))].sort().join(','),fun:(()=>{setTrophyCat('Fun');const n=document.querySelectorAll('#trophy-cabinet .tc-grid .tc-medal').length;const want=getTrophies().filter(t=>t.cat==='Fun').length;setTrophyCat('All');return[n,want];})(),times:T0.filter(t=>/^t(5k|10k|half|full)/.test(t.id)).length,
      hat:!!by('rd3').earned,five:{p:by('rd5').prog,need:by('rd5').need},dbl:!!by('dbl1').earned,both:!!by('both1').earned};
  }catch(e){return{err:e.message};}});
  check(!r.err,`trophies: ${r.err}`);
  if(!r.err){
    check(r.n>=100&&r.ids===r.n,`trophies: expected 100+ unique trophies, got ${r.n} (${r.ids} unique)`);
    check(r.noNeed.length===0,`trophies: no clear "what you need" on ${r.noNeed.join(', ')}`);
    check(!r.onToday,`trophies: Today shouldn't carry a "within reach" card`);
    check(r.dia>=5,`trophies: expected a diamond tier of the really special ones, got ${r.dia}`);
    check(r.sortedEarned&&r.sortedLocked,`trophies: the cabinet isn't sorted rarest first (earned ${r.sortedEarned}, locked ${r.sortedLocked})`);
    check(r.chips===9&&r.cats==='Distance,Fun,Habits,Racing,Streaks,Strength,Volume,Wellness',`trophies: categories/chips wrong (${r.chips} chips; ${r.cats})`);
    check(r.fun[0]===r.fun[1]&&r.fun[0]>0,`trophies: the Fun filter shows ${r.fun[0]} of ${r.fun[1]}`);
    check(r.times>=12,`trophies: expected time trophies (sub-30 5K and so on), got ${r.times}`);
    check(r.next,`trophies: Next up is missing from the cabinet`);
    check(r.hat&&r.dbl&&r.both,`trophies: three days running ${r.hat}, a double day ${r.dbl} or run plus gym ${r.both} not awarded`);
    check(r.five.p>0.5&&/more/.test(r.five.need),`trophies: a streak in play should show progress and what's left: ${JSON.stringify(r.five)}`);}
  check(errors.length===0,`trophies: page errors ${errors.join(' | ')}`);
  await ctx.close();
}

// An unticked habit tile must read as a tile: a fill different from the card it sits in, and a
// visible border (in v245 both matched the card and the outlines vanished).
async function habitTileFill(browser){
  const {ctx,page,errors}=await boot(browser);
  const r=await page.evaluate(()=>{try{const ds=dk(today());goalsActiveOn(ds).forEach(g=>{delete state.data[`${ds}:check:${g.id}`];});state.folds={};saveState();showPage('today');renderToday();
    const card=document.getElementById('goal-stack'),chip=card&&card.querySelector('.goal-chip:not(.done)');if(!chip)return{none:true};
    const c=getComputedStyle(card),k=getComputedStyle(chip);return{card:c.backgroundColor,chip:k.backgroundColor,border:k.borderTopColor,borderW:k.borderTopWidth};}catch(e){return{err:e.message};}});
  check(!r.err,`habit tiles: ${r.err}`);
  if(!r.err&&!r.none){check(r.card!==r.chip,`habit tiles: an unticked tile has the same fill as its card (${r.chip})`);check(parseFloat(r.borderW)>=1&&!/rgba?\(0, 0, 0, 0\)/.test(r.border),`habit tiles: no visible outline (${r.borderW} ${r.border})`);}
  check(errors.length===0,`habit tiles: page errors ${errors.join(' | ')}`);
  await ctx.close();
}

// The December calendar knows about gym as well as runs: a planned session is a dumbbell, a done one
// is green, and a day moved to rest (today too) is a rest tile, not a bare white one.
async function decCalendarGym(browser){
  const ctx=await browser.newContext({...devices['iPhone 13'],colorScheme:'dark'});
  const d=makeFixture(new Date()),y=new Date().getFullYear();
  await ctx.addInitScript(d=>{if(localStorage.getItem('__seeded'))return;localStorage.clear();localStorage.setItem('__seeded','1');
    localStorage.setItem('wt_v3',JSON.stringify(d.state));localStorage.setItem('gym_data_v1',JSON.stringify(d.gym));localStorage.setItem('run_data_v2',JSON.stringify(d.run));
    localStorage.setItem('health_data_v1',JSON.stringify(d.health));localStorage.setItem('gym_prog_v1',JSON.stringify(d.prog));},d);
  const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.clock.setFixedTime(new Date(`${y}-12-10T10:00:00`));await page.goto(FILE);await page.waitForTimeout(800);
  const r=await page.evaluate(()=>{try{
    const td=dk(today()),tm=dk(addDays(today(),1)),yd=dk(addDays(today(),-1));
    const g0=getCalendarWeek,keepG=loadGymData(),keepR=loadRunData();
    let mode='gym';
    // Nothing on today's calendar but what we put there: a gym session today, then moved to tomorrow, then nothing at all
    getCalendarWeek=o=>{const w=g0(o);if(!w)return w;return{...w,days:w.days.map(x=>x.ds===td?{...x,planned:[],gym:mode==='gym'?{type:'Legs'}:null}:x.ds===tm?{...x,planned:[],gym:mode==='moved'?{type:'Legs'}:null}:x)};};
    saveRunData(keepR.filter(x=>x.date!==td&&x.date!==tm));saveGymData(keepG.filter(x=>x.date!==td&&x.date!==yd));
    const cell=ds=>{const day=+ds.slice(8);const c=[...document.querySelectorAll('.gd-c')][day-1];return c?{cls:c.className,dumb:!!c.querySelector('svg')}:null;};
    const draw=()=>{renderYearGoalCard();};
    draw();const planned=cell(td);
    mode='moved';draw();const moved={today:cell(td),tomorrow:cell(tm)};
    mode='none';draw();const rest=cell(td);
    // A session already done yesterday shows as done
    saveGymData([...loadGymData(),{date:yd,type:'Legs',exercises:[]}]);draw();const done=cell(yd);
    getCalendarWeek=g0;saveGymData(keepG);saveRunData(keepR);
    return{planned,moved,rest,done,cells:document.querySelectorAll('.gd-c').length};
  }catch(e){return{err:e.message};}});
  check(!r.err,`december gym: ${r.err}`);
  if(!r.err){
    check(r.cells===31,`december gym: expected 31 days, got ${r.cells}`);
    check(r.planned&&/gymday/.test(r.planned.cls)&&r.planned.dumb,`december gym: a planned gym day today has no dumbbell (${r.planned&&r.planned.cls})`);
    check(r.moved.today&&/ rest/.test(r.moved.today.cls)&&!/gymday/.test(r.moved.today.cls),`december gym: today moved to rest should be a rest tile (${r.moved.today&&r.moved.today.cls})`);
    check(r.moved.tomorrow&&/gymday/.test(r.moved.tomorrow.cls),`december gym: the moved session should show tomorrow (${r.moved.tomorrow&&r.moved.tomorrow.cls})`);
    check(r.rest&&/ rest/.test(r.rest.cls)&&!r.rest.dumb,`december gym: a day with nothing is a rest tile (${r.rest&&r.rest.cls})`);
    check(r.done&&/gdone/.test(r.done.cls),`december gym: a session done yesterday isn't marked done (${r.done&&r.done.cls})`);}
  check(errors.length===0,`december gym: page errors ${errors.join(' | ')}`);
  await ctx.close();
}

// The final push (owner, v252): within 100 km of the year goal's finish the banner says so, with a bar
// for the last 100 km and whether the plan covers it; further out it's quiet until 24 December.
async function finalPush(browser){
  const ctx=await browser.newContext({...devices['iPhone 13'],colorScheme:'dark'});
  const d=makeFixture(new Date()),y=new Date().getFullYear();
  await ctx.addInitScript(d=>{if(localStorage.getItem('__seeded'))return;localStorage.clear();localStorage.setItem('__seeded','1');
    localStorage.setItem('wt_v3',JSON.stringify(d.state));localStorage.setItem('gym_data_v1',JSON.stringify(d.gym));localStorage.setItem('run_data_v2',JSON.stringify(d.run));
    localStorage.setItem('health_data_v1',JSON.stringify(d.health));localStorage.setItem('gym_prog_v1',JSON.stringify(d.prog));},d);
  const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.clock.setFixedTime(new Date(`${y}-10-15T10:00:00`));await page.goto(FILE);await page.waitForTimeout(800);
  const r=await page.evaluate(()=>{try{
    const g=state.yearRunGoal,keep=g.startRemaining,base=getGoalRunKm(g);
    const at=rem=>{g.startRemaining=base+rem;renderYearGoalCard();const f=document.querySelector('.year-goal-card .fl');return f?{t:f.innerText.replace(/\n/g,' | '),push:f.classList.contains('push'),bar:!!f.querySelector('.fl-bar i')}:null;};
    const far=at(150),near=at(60),edge=at(100),done=at(0.0);
    g.startRemaining=keep;renderYearGoalCard();
    return{far,near,edge,done};}catch(e){return{err:e.message};}});
  check(!r.err,`final push: ${r.err}`);
  if(!r.err){
    check(r.far===null,`final push: 150 km out in October shouldn't show a banner (${JSON.stringify(r.far)})`);
    check(r.near&&r.near.push&&r.near.bar&&/final push/i.test(r.near.t)&&/60 km to go/.test(r.near.t)&&/planned/.test(r.near.t),`final push: 60 km to go should show the push with a bar and the plan check (${JSON.stringify(r.near)})`);
    check(r.edge&&r.edge.push,`final push: exactly 100 km to go should count (${JSON.stringify(r.edge)})`);
    check(r.done===null,`final push: a finished goal shouldn't show it (${JSON.stringify(r.done)})`);}
  check(errors.length===0,`final push: page errors ${errors.join(' | ')}`);
  await ctx.close();
}

// Coach's odds (owner, v253): a real probability from your recent weeks, your best month and the plan's run days:
// more left = lower, a planned rest day changes nothing, a skipped run costs, today's run helps.
async function goalOddsModel(browser){
  const ctx=await browser.newContext({...devices['iPhone 13'],colorScheme:'dark'});
  const d=makeFixture(new Date()),y=new Date().getFullYear();
  await ctx.addInitScript(d=>{if(localStorage.getItem('__seeded'))return;localStorage.clear();localStorage.setItem('__seeded','1');
    localStorage.setItem('wt_v3',JSON.stringify(d.state));localStorage.setItem('gym_data_v1',JSON.stringify(d.gym));localStorage.setItem('run_data_v2',JSON.stringify(d.run));
    localStorage.setItem('health_data_v1',JSON.stringify(d.health));localStorage.setItem('gym_prog_v1',JSON.stringify(d.prog));},d);
  const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.clock.setFixedTime(new Date(`${y}-11-10T10:00:00`));await page.goto(FILE);await page.waitForTimeout(800);
  // Tue 10 Nov: eight completed weeks of about 50 km (five runs a week) and a plan of the same five run days a week to the year's end
  await page.evaluate(()=>{const td0=today(),y=td0.getFullYear(),mon=getMonday(td0);
    const runs=[];[48,52,50,54,46,50,52,50].forEach((km,i)=>{[0,1,3,4,6].forEach(o=>runs.push({date:dk(addDays(mon,-7*(8-i)+o)),km:String(km/5),time:'1:00:00',effort:'Easy',loggedAt:Date.now()}));});
    saveRunData(runs);
    window.__plan=()=>{const out=[],t=dk(today());for(let d=new Date(y,10,1);d.getFullYear()===y;d=addDays(d,1)){if([1,2,4,5,0].includes(d.getDay())&&dk(d)>=t)out.push({ds:dk(d),i:0,km:10,x:{}});}return out;};
    window.__keep=_plannedAhead;_plannedAhead=window.__plan;});
  const at=async(day,rem)=>{await page.clock.setFixedTime(new Date(`${y}-11-${day}T10:00:00`));
    return page.evaluate(rem=>{const y=today().getFullYear(),dl=Math.round((new Date(y,11,31,12)-new Date(dk(today())+'T12:00:00'))/864e5)+1;const p={year:y,remaining:rem,daysLeft:dl,isCurrentYear:true};
      return{o:oddsFor(p,rem,Math.max(1,dl-1)),line:oddsLine({...p,perWeekNeeded:60}),lever:oddsLever({...p,perWeekNeeded:60})};},rem);};
  const r=await (async()=>{try{
    const lo=(await at(10,150)).o,mid=(await at(10,380)).o,hi=(await at(10,450)).o;
    const tue=(await at(10,400)).o,wed=(await at(11,400)).o,thu=(await at(12,400)).o,fri=(await at(13,400)).o;   // Wed is a planned rest day; Thu a run day nobody ran
    const withRun=(await at(10,390)).o,line=(await at(10,400)).line,lever=(await at(10,400)).lever,leverEasy=(await at(10,150)).lever,leverFlip=(await at(10,430)).lever;
    return{lo,mid,hi,tue,wed,thu,fri,withRun,line,lever,leverEasy,leverFlip};}catch(e){return{err:e.message};}})();
  check(!r.err,`goal odds: ${r.err}`);
  if(!r.err){
    check(r.lo>r.mid&&r.mid>r.hi,`goal odds: more km left should mean lower odds (${r.lo}, ${r.mid}, ${r.hi})`);
    check(r.lo>=90&&r.hi<=5,`goal odds: an easy finish should be near-certain (${r.lo}) and an impossible one near zero (${r.hi})`);
    check(r.wed===r.tue,`goal odds: a planned rest day going by shouldn't move the odds (${r.tue} -> ${r.wed})`);
    check(r.fri<r.thu,`goal odds: a planned run day going by unrun should cost something (${r.thu} -> ${r.fri})`);
    check(r.withRun>r.tue,`goal odds: a 10 km run today should raise them (${r.tue} -> ${r.withRun})`);
    check(/to finish, because/.test(r.line)&&/(short|clear)/.test(r.line)&&/last 8 weeks/.test(r.line),`goal odds: the explanation doesn't say how far short or clear you'd land: ${r.line}`);
    check(/What moves it/.test(r.lever)&&/\+\d+ points/.test(r.lever),`goal odds: the lever line doesn't say what 10 km is worth: ${r.lever}`);
    check(/coin-flip needs about \d+ km/.test(r.leverFlip),`goal odds: a long shot should say how many km a coin-flip needs: ${r.leverFlip}`);
    check(r.leverEasy==='',`goal odds: no lever line once the finish is near-certain: ${r.leverEasy}`);}
  check(errors.length===0,`goal odds: page errors ${errors.join(' | ')}`);
  await ctx.close();
}

// The Train ring is about today, like the other two: today's run against today's plan (half
// each with gym), and a rest day is a closed ring.
async function trainRingToday(browser){
  const {ctx,page,errors}=await boot(browser);
  const r=await page.evaluate(()=>{try{const cw=getCalendarWeek(0),d=cw.days.find(x=>x.isToday),R=getTodayRings(null).train;
    const plan=d.planned.reduce((a,x)=>a+(+x.km||0),0),done=loadRunData().filter(x=>x.date===d.ds).reduce((a,x)=>a+(+x.km||0),0);
    // A rest day: no run planned, no gym, nothing done
    const _g=getCalendarWeek;getCalendarWeek=o=>{const w=_g(o);if(o===0&&w){const c={...w,days:w.days.map(x=>x.isToday?{...x,planned:[],gym:null}:x)};return c;}return w;};
    const rd=loadRunData(),gd=loadGymData(),td=dk(today());saveRunData(rd.filter(x=>x.date!==td));saveGymData(gd.filter(x=>x.date!==td));
    const rest=getTodayRings(null).train;getCalendarWeek=_g;saveRunData(rd);saveGymData(gd);
    return{plan,done,pct:R.pct,val:R.val,gym:!!d.gym,rest};}catch(e){return{err:e.message};}});
  check(!r.err,`train ring: ${r.err}`);
  if(!r.err){
    if(r.plan>0&&!r.gym)check(Math.abs(r.pct-Math.min(1,r.done/r.plan))<0.01&&/km/.test(r.val),`train ring: not today's run vs today's plan: ${JSON.stringify(r)}`);
    check(r.rest.pct===1&&/Rest/.test(r.rest.val),`train ring: a rest day isn't a closed ring: ${JSON.stringify(r.rest)}`);
  }
  check(errors.length===0,`train ring: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// More whimsy on the goal card: the unit cycles, the passport stamps what you've passed,
// milestones fire once, the final lap banner appears from 24 December, and the finish clock.
async function goalWhimsy(browser){
  const ctx=await browser.newContext({...devices['iPhone 13'],colorScheme:'dark'});
  const d=makeFixture(new Date()),y=new Date().getFullYear();
  await ctx.addInitScript(d=>{if(localStorage.getItem('__seeded'))return;localStorage.clear();localStorage.setItem('__seeded','1');
    localStorage.setItem('wt_v3',JSON.stringify(d.state));localStorage.setItem('gym_data_v1',JSON.stringify(d.gym));localStorage.setItem('run_data_v2',JSON.stringify(d.run));
    localStorage.setItem('health_data_v1',JSON.stringify(d.health));localStorage.setItem('gym_prog_v1',JSON.stringify(d.prog));},d);
  const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.clock.setFixedTime(new Date(`${y}-12-26T09:00:00`));await page.goto(FILE);await page.waitForTimeout(800);
  const r=await page.evaluate(()=>{try{renderYearGoalCard();const p=getYearGoalProgress(),T=()=>(document.querySelector('.year-goal-big')||{}).innerText||'';
    const km=T();cycleGoalUnit();const mi=T();cycleGoalUnit();const pr=T();state.goalUnit='km';renderYearGoalCard();
    const P=_passport(p.done,p.g.targetKm);openPassport();const pp=document.querySelectorAll('.pp.got').length;closeModal('session-detail-modal');
    // Milestones: first look notes the position silently; passing a town later celebrates once
    let fired=0;const _c=celebrate;celebrate=()=>{fired++;};state.goalSeen=null;goalMilestones(p);const first=fired;
    state.goalSeen={n:P.n-1,hund:Math.floor(p.done/100),fin:false};goalMilestones(p);
    return{km,mi,pr,stamps:P.n,pp,banner:!!document.querySelector('.fl'),first,seen:state.goalSeen.n===P.n,_c:(celebrate=_c,1),scene:!!document.querySelector('.jr-scene'),snow:!!document.querySelector('.year-goal-card.snow')};}catch(e){return{err:e.message};}});
  check(!r.err,`goal whimsy: ${r.err}`);
  if(!r.err){
    check(/km to go/.test(r.km)&&/miles to go/.test(r.mi)&&/parkruns to go/.test(r.pr),`goal whimsy: the unit doesn't cycle: ${JSON.stringify([r.km,r.mi,r.pr])}`);
    check(r.stamps>=1&&r.pp===r.stamps,`goal whimsy: passport shows ${r.pp} stamps, expected ${r.stamps}`);
    check(r.banner&&r.scene&&r.snow,`goal whimsy: final lap banner / scenery / snow missing: ${JSON.stringify([r.banner,r.scene,r.snow])}`);
    check(r.first===0&&r.seen,`goal whimsy: milestones fired on first look, or didn't note a new town: ${JSON.stringify([r.first,r.seen])}`);
  }
  check(errors.length===0,`goal whimsy: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// The Plan card: the date strip, the goal card's run boxes and the old Plan calendar became
// one card, and the owner's rule was that nothing they did gets lost. Each check here is one
// line of the list in NOTES.md ("The Plan card").
async function planCard(browser){
  // Runs logged when they were run (the fixture's log times are otherwise all from May, which
  // the goal's week count rightly ignores)
  const {ctx,page,errors}=await boot(browser,d=>{d.run.forEach(r=>{r.loggedAt=Date.parse(r.date+'T'+(r.startTime||'08:00')+':00')+3600e3;});});
  page.on('dialog',dl=>dl.accept());
  const r=await page.evaluate(()=>{const o={};try{
    state.folds={};_plSel=null;showPage('today');
    const card=()=>document.querySelector('#plan-cal-wrap .pl-card');
    const tiles=(c)=>[...(c||card()).querySelectorAll(':scope>.pl-wk .pt')];
    const num=t=>{const b=t.querySelector('b:not(.gy)');return b?+b.textContent:null;};   // a gym day says GYM, not km
    // See the week: seven tiles, in place of the strip; the goal card no longer has boxes
    const w0=getCalendarWeek(0),Y=getYearGoalWeek();
    o.tiles=tiles().length;o.strip=document.getElementById('week-strip').style.display;
    o.goalBoxes=!!document.querySelector('#year-goal-wrap .yg-segs,#year-goal-wrap .pl-wk');
    o.cardAbove=!!(card()&&document.getElementById('plan-cal-wrap').compareDocumentPosition(document.getElementById('year-goal-wrap'))&Node.DOCUMENT_POSITION_FOLLOWING);
    // The tiles show the calendar's own numbers: done km, or the day's planned km
    o.tileKm=w0.days.map((d,i)=>{const t=tiles()[i],want=d.done.length?Math.round(d.done.reduce((a,x)=>a+(+x.km||0),0)):d.planned.length?Math.round(d.planned.reduce((a,x)=>a+(+x.km||0),0)):null;return want===num(t)?null:`${d.ds}: tile ${num(t)} vs ${want}`;}).filter(Boolean);
    o.todayMark=w0.days.every((d,i)=>tiles()[i].classList.contains('today')===d.isToday);
    // ...and the "runs left" line gives the same km as the tiles
    const left=(card().querySelector('.yg-week-left strong')||{}).textContent||'';
    o.leftVsTiles=[...left.matchAll(/(\d+) km [a-z\- ]+?(Mon|Tue|Wed|Thu|Fri|Sat|Sun)/g)].map(m=>{const i=_CAL_DAY.indexOf(m[2]);return w0.days[i].planned.reduce((a,x)=>a+x.km,0)===+m[1]?null:`${m[0]} vs tile ${num(tiles()[i])}`;}).filter(Boolean);
    o.readout=!!card().querySelector('.yg-week-left');o.km=(card().querySelector('.pl-run')||{}).innerText||'';
    o.target=(state.weekRunTargets||{})[dk(getMonday(today()))]===Math.round(Y.target*10)/10;
    o.shape=!(Y.plan.weeks[0].shaped&&Y.leftKm>0)||!!card().querySelector('.yg-shape');
    // Gym shows on its tile, run day or not, and in the day's detail with the coach's reason
    const gymDay=[0,1].map(k=>getCalendarWeek(k)).flatMap(w=>w.days.map(d=>({w,d}))).find(x=>x.d.gym);
    if(gymDay){if(gymDay.w.weekOffset===1)toggleFold('plan-next',true);
      const blk=gymDay.w.weekOffset===0?card():card().querySelector('.pl-open');const t=tiles(blk)[gymDay.d.i];
      o.gymTile=!!t.querySelector('.g');t.click();o.gymDetail=!!document.querySelector('.pl-day .pc-item.gym');
      if(gymDay.w.weekOffset===1)toggleFold('plan-next',true);}else o.gymTile=o.gymDetail='none';
    _plSel=null;renderPlanCalendar();
    // A done run opens the run editor; a past day can be filled in, as the strip did
    const past=w0.days.filter(d=>d.past);const ran=past.find(d=>d.done.length);
    if(ran){tiles()[ran.i].click();const it=document.querySelector('.pl-day .pc-item.done.tap');if(it)it.click();o.runEdit=document.getElementById('run-edit-modal').classList.contains('open');closeModal('run-edit-modal');}else o.runEdit='none';
    const pd=past[0]||w0.days.find(d=>d.isToday);_plSel=null;renderPlanCalendar();tiles()[pd.i].click();
    const fill=document.querySelector('.pl-day .pl-fill');if(fill)fill.click();
    o.fill=!!fill&&document.getElementById('day-modal').classList.contains('open')&&_selectedDs===pd.ds;closeModal('day-modal');
    o.ok=true;}catch(e){o.err=e.message+' '+(e.stack||'').split('\n')[1];}return o;});
  check(!r.err,`plan card: ${r.err}`);
  if(!r.err){
    check(r.tiles===7&&r.strip==='none'&&!r.goalBoxes&&r.cardAbove,`plan card: not one card of seven days in place of the strip and the boxes: ${JSON.stringify({t:r.tiles,s:r.strip,g:r.goalBoxes,a:r.cardAbove})}`);
    check(r.tileKm.length===0&&r.todayMark,`plan card: tiles don't show the plan's km: ${JSON.stringify(r.tileKm)}`);
    check(r.leftVsTiles.length===0,`plan card: "runs left" and the tiles disagree: ${JSON.stringify(r.leftVsTiles)}`);
    check(r.readout&&/\d+ \/ \d+/.test(r.km),`plan card: the week's km and readout are missing: ${r.km}`);
    check(r.target,'plan card: this week\'s running target is no longer saved (the advent doors read it)');
    check(r.shape,'plan card: the Taper/Full week switch is missing');
    check(r.gymTile===true&&r.gymDetail===true||r.gymTile==='none',`plan card: gym not on its tile / in the day: ${JSON.stringify([r.gymTile,r.gymDetail])}`);
    check(r.runEdit===true||r.runEdit==='none','plan card: a done run doesn\'t open the run editor');
    check(r.fill,'plan card: a past day can\'t be opened to fill in its habits');
  }
  // Edit, skip, type, move, reset: on this week if it has three runs still to come, else next week
  const e=await page.evaluate(()=>{const o={};try{
    _plSel=null;state.folds={};renderToday();
    let w=getCalendarWeek(0);const flex=w=>w.days.filter(d=>!d.past&&!d.done.length&&d.planned.some(p=>p.type!=='Race'&&p.id!=null&&p.km>=3));
    if(flex(w).length<3){toggleFold('plan-next',true);w=getCalendarWeek(1);}   // a skipped run's km need somewhere to go: late in the week the only other day can be the capped long run
    const off=w.weekOffset,blk=()=>off===0?document.querySelector('#plan-cal-wrap .pl-card'):document.querySelector('#plan-cal-wrap .pl-open');
    const tiles=()=>[...blk().querySelectorAll(':scope>.pl-wk .pt')];
    const total=()=>{_cwMemo={};const c=getCalendarWeek(off);return c.days.reduce((a,d)=>a+d.planned.reduce((s,p)=>s+p.km,0)+(off===0?d.done.reduce((s,r)=>s+(+r.km||0),0):0),0);};
    const day=flex(w)[0],s0=day.planned.find(p=>p.type!=='Race'&&p.id!=null),id=s0.id,km0=s0.km,t0=total();
    const find=()=>{_cwMemo={};for(const d of getCalendarWeek(off).days){const p=d.planned.find(x=>x.id===id);if(p)return{d,p};}return null;};
    tiles()[day.i].click();
    const ed=document.querySelector('.pl-day .yg-edit');o.editor=!!ed&&['Easy','Tempo','Long'].every(t=>[...ed.querySelectorAll('button')].some(b=>b.textContent===t));
    // + : this run grows, the others share it, the week holds
    [...document.querySelectorAll('.pl-day .yg-edit button')].find(b=>b.textContent==='+').click();
    const a=find();o.plus=a&&a.p.km===km0+1;o.held=Math.abs(total()-t0)<0.6;o.others=t0;
    o.youTile=!!tiles()[a.d.i].querySelector('.yg-seg-you');o.youLine=!!document.querySelector('.pl-day .pc-you');o.stillOpen=!!document.querySelector('.pl-day');
    // Type
    [...document.querySelectorAll('.pl-day .yg-edit button')].find(b=>b.textContent==='Tempo').click();
    o.type=((state.weekSlotEdits[w.mon]||{})[id]||{}).type==='Tempo';
    // Move it to another day: the run goes there and its detail follows
    const to=getCalendarWeek(off).days.find(d=>!d.past&&d.i!==a.d.i&&!d.planned.some(p=>p.type==='Race'));
    const mv=[...document.querySelectorAll('.pl-day .pl-mv')].find(Boolean);if(mv)mv.click();
    const btn=[...document.querySelectorAll('.pl-day .pc-move button')].find(b=>b.textContent===_CAL_DAY[to.i]);if(btn)btn.click();
    const m=find();o.moved=!!m&&m.d.i===to.i&&_plSel&&_plSel.i===to.i;
    // Skip: the run goes, the others take its km
    [...document.querySelectorAll('.pl-day .yg-edit button')].find(b=>b.textContent==='Skip').click();
    o.skip=!find()&&Math.abs(total()-t0)<0.6;
    // Reset week: back to the coach's plan
    const rb=[...document.querySelectorAll('#plan-cal-wrap .pl-wbtn button')].find(b=>/Reset week/.test(b.textContent));if(rb)rb.click();
    o.reset=!!rb&&!(state.weekSlotEdits||{})[w.mon]&&!(state.calMoves||{})[w.mon]&&find()&&find().p.km===km0;
    // Busy (coach mode): a day off running for that week, marked on its tile; "Usual days" undoes it
    _plSel=null;renderPlanCalendar();const bd=getCalendarWeek(off).days.find(d=>!d.past&&d.planned.some(p=>p.type!=='Race'));
    tiles()[bd.i].click();const cant=[...document.querySelectorAll('.pl-day .pl-acts button')].find(b=>/Can't run/.test(b.textContent));if(cant)cant.click();
    o.busy=!!cant&&((state.weekDays||{})[w.mon]||{})[bd.i]==='Rest'&&tiles()[bd.i].classList.contains('busy');
    const usual=[...document.querySelectorAll('#plan-cal-wrap .pl-wbtn button')].find(b=>/Usual days/.test(b.textContent));if(usual)usual.click();
    o.unbusy=!!usual&&!(state.weekDays||{})[w.mon];
    o.ok=true;}catch(e){o.err=e.message+' '+(e.stack||'').split('\n')[1];}return o;});
  check(!e.err,`plan card edit: ${e.err}`);
  if(!e.err){
    check(e.editor,'plan card: tapping a run day doesn\'t open the run editor');
    check(e.plus&&e.held,`plan card: + didn't lengthen the run with the week holding its km: ${JSON.stringify(e)}`);
    check(e.youTile&&e.youLine&&e.stillOpen,`plan card: a distance you set isn't marked on the tile and in the day: ${JSON.stringify(e)}`);
    check(e.type,'plan card: changing a run\'s type didn\'t stick');
    check(e.moved,'plan card: moving a run to another day didn\'t move it');
    check(e.skip,'plan card: skipping a run didn\'t hand its km to the others');
    check(e.reset,'plan card: Reset week didn\'t go back to the coach\'s plan');
    check(e.busy&&e.unbusy,`plan card: marking a day busy / back to usual didn't work: ${JSON.stringify([e.busy,e.unbusy])}`);
  }
  // Next week, every week to the end, how it's planned; your days in manual mode
  const m=await page.evaluate(()=>{const o={};try{
    _plSel=null;state.folds={};renderToday();
    const row=t=>[...document.querySelectorAll('#plan-cal-wrap .pl-row')].find(x=>x.querySelector('b').textContent===t);
    const nx=row('Next week');if(nx&&nx.getAttribute('aria-expanded')!=='true')nx.click();const op=document.querySelector('#plan-cal-wrap .pl-open');   // on a Sunday it's already openconst op=document.querySelector('#plan-cal-wrap .pl-open');
    o.next=!!op&&op.querySelectorAll(':scope>.pl-wk .pt').length===7&&/Locks in on Monday/.test(op.innerText);
    const base=getYearGoalWeek().plan,nAll=base.weeks.length+(base.after||[]).length;
    const al=row('Every week');if(al)al.click();o.all=nAll<=2||document.querySelectorAll('#plan-cal-wrap .pl-wh').length===nAll-2;
    const hw=row("How it's planned");if(hw)hw.click();o.how=!!document.querySelector('#plan-cal-wrap .uw-mode');
    // Your days (manual): a day can lose or gain its run for that week, and go back to usual
    setPlanMode('manual');state.weekPlan=['Rest','Run','Run','Run','Rest','Run','Run'];state.weekPlanRunType=[null,'Tempo','Easy','Easy',null,'Easy','Long'];_cwMemo={};_plSel=null;renderToday();
    const w=getCalendarWeek(0),td=w.days.find(d=>!d.past&&d.planned.some(p=>p.type!=='Race')),T=[...document.querySelectorAll('#plan-cal-wrap .pl-card>.pl-wk .pt')];
    if(td){T[td.i].click();const nr=[...document.querySelectorAll('.pl-day .pl-acts button')].find(b=>/No run this day/.test(b.textContent));if(nr)nr.click();
      _cwMemo={};o.dropped=!!nr&&!getCalendarWeek(0).days[td.i].planned.some(p=>p.type!=='Race');
      const back=[...document.querySelectorAll('#plan-cal-wrap .pl-wbtn button')].find(b=>/Back to usual/.test(b.textContent));if(back)back.click();o.back=!!back&&!(state.weekDays||{})[w.mon];}
    else o.dropped=o.back='none';
    setPlanMode('coach');
    // Browsing back a week: the strip is back, to open and fill in its days
    changeWeek(-1);const st=document.getElementById('week-strip');o.pastStrip=st.style.display!=='none'&&st.querySelectorAll('.week-day').length===7&&!document.querySelector('#plan-cal-wrap .pl-card');
    st.querySelector('.week-day').click();o.pastOpen=document.getElementById('day-modal').classList.contains('open');closeModal('day-modal');
    changeWeek(1);o.backNow=document.getElementById('week-strip').style.display==='none'&&!!document.querySelector('#plan-cal-wrap .pl-card');
    // No running goal for this year (last year's is over): the strip stays, there's no Plan card
    const g=state.yearRunGoal;state.yearRunGoal={...g,year:g.year-1};renderToday();o.noGoal=document.getElementById('week-strip').style.display!=='none'&&!document.querySelector('#plan-cal-wrap .pl-card');state.yearRunGoal=g;renderToday();
    o.ok=true;}catch(e){o.err=e.message+' '+(e.stack||'').split('\n')[1];}return o;});
  check(!m.err,`plan card rows: ${m.err}`);
  if(!m.err){
    check(m.next,'plan card: Next week doesn\'t open to its days');
    check(m.all,'plan card: Every week doesn\'t list the weeks to the end');
    check(m.how,'plan card: How it\'s planned doesn\'t open the coach / your-days settings');
    check(m.dropped===true&&m.back===true||m.dropped==='none',`plan card: your days: dropping a run / back to usual didn't work: ${JSON.stringify([m.dropped,m.back])}`);
    check(m.pastStrip&&m.pastOpen&&m.backNow,`plan card: browsing back a week lost the strip and its days: ${JSON.stringify(m)}`);
    check(m.noGoal,'plan card: with no running goal the strip has gone');
  }
  // Pressing − / + keeps the editor under your finger (Today redraws, and the "you set" line
  // appears above it: it used to slide away down the screen)
  const j=await page.evaluate(()=>{try{_plSel=null;state.folds={};renderToday();
    const w=getCalendarWeek(0),d=w.days.find(x=>!x.past&&!x.done.length&&x.planned.some(p=>p.type!=='Race'&&p.id!=null))||null;if(!d)return{none:true};
    document.querySelectorAll('#plan-cal-wrap .pl-card>.pl-wk .pt')[d.i].click();
    const st=()=>document.querySelector('#plan-cal-wrap .pl-day .yg-step');st().scrollIntoView({block:'center',behavior:'instant'});
    const y0=st().getBoundingClientRect().top;[...st().querySelectorAll('button')].find(b=>b.textContent==='+').click();
    const y1=st().getBoundingClientRect().top;state.weekSlotEdits={};_plSel=null;renderToday();return{y0,y1};}catch(e){return{err:e.message};}});
  check(!j.err,`plan card scroll: ${j.err}`);
  if(!j.err&&!j.none)check(Math.abs(j.y1-j.y0)<2,`plan card: pressing + moved the editor ${Math.round(j.y1-j.y0)}px down the screen`);
  // ...and stays there when the page shifts a moment after the redraw, as the phone's own
  // scroll anchoring did (it fixed some taps and not others). Browser anchoring is switched
  // off here, as it effectively was on the phone.
  const j2=await page.evaluate(async()=>{try{const css=document.createElement('style');css.textContent='html{overflow-anchor:none!important}';document.head.appendChild(css);
    state.weekSlotEdits={};_plSel=null;state.folds={};renderToday();
    const w=getCalendarWeek(0),d=w.days.find(x=>!x.past&&!x.done.length&&x.planned.some(p=>p.type!=='Race'&&p.id!=null))||null;if(!d){css.remove();return{none:true};}
    document.querySelectorAll('#plan-cal-wrap .pl-card>.pl-wk .pt')[d.i].click();
    const st=()=>document.querySelector('#plan-cal-wrap .pl-day .yg-step');st().scrollIntoView({block:'center'});
    const y0=st().getBoundingClientRect().top;[...st().querySelectorAll('button')].find(b=>b.textContent==='+').click();
    await new Promise(r=>setTimeout(r,60));
    const pad=document.createElement('div');pad.style.height='120px';document.getElementById('today-brief').prepend(pad);   // something above grows, late
    await new Promise(r=>setTimeout(r,300));
    const y1=st().getBoundingClientRect().top;pad.remove();css.remove();state.weekSlotEdits={};_plSel=null;renderToday();return{y0,y1};}catch(e){return{err:e.message};}});
  check(!j2.err,`plan card late scroll: ${j2.err}`);
  if(!j2.err&&!j2.none)check(Math.abs(j2.y1-j2.y0)<2,`plan card: a late shift after pressing + moved the editor ${Math.round(j2.y1-j2.y0)}px`);
  // Gym on the tiles: a gym day says GYM with its session under it; a run day shows "+ Size"
  const g=await page.evaluate(()=>{try{const _g=getCalendarWeek;let i1=null,i2=null;
    getCalendarWeek=o=>{const w=_g(o);if(o===0&&w){const f=w.days.filter(d=>!d.past&&!d.done.length);if(f.length>=2){i1=f[0].i;i2=f[1].i;w.days[i1].planned=[];w.days[i1].gym='Strength';w.days[i2].planned=w.days[i2].planned.length?w.days[i2].planned:[{type:'Easy',sub:'Easy',km:6,key:'x',title:'Easy'}];w.days[i2].gym='Size';}}return w;};
    renderPlanCalendar();const T=[...document.querySelectorAll('#plan-cal-wrap .pl-card>.pl-wk .pt')];getCalendarWeek=_g;
    if(i1==null){renderPlanCalendar();return{none:true};}
    const r={gymDay:(T[i1].querySelector('b')||{}).textContent,gymPill:(T[i1].querySelector('.g')||{}).textContent,runPill:(T[i2].querySelector('.g')||{}).textContent};renderPlanCalendar();return r;}catch(e){return{err:e.message};}});
  check(!g.err,`plan card gym tiles: ${g.err}`);
  if(!g.err&&!g.none)check(/^gym$/i.test(g.gymDay)&&/^str$/i.test(g.gymPill)&&/^\+\s?size$/i.test(g.runPill),`plan card: gym tiles don't read "GYM / Str" and "+ Size": ${JSON.stringify(g)}`);
  check(errors.length===0,`plan card: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// The app's own fonts (Barlow) must actually draw, and draw at the size asked, or every "does
// it fit" check measures something the phone never shows.
async function bundledFonts(browser){
  const {ctx,page,errors}=await boot(browser);
  const r=await page.evaluate(async()=>{await document.fonts.ready;await Promise.allSettled([...document.fonts].map(f=>f.load()));
    const faces=[...document.fonts].filter(f=>/Barlow/.test(f.family)).map(f=>`${f.weight}${f.style==='italic'?'i':''}:${f.status}`);
    const c=document.createElement('canvas').getContext('2d');c.font='800 9px "Barlow Condensed"';const a=c.measureText('TEMPO').width;c.font='800 90px "Barlow Condensed"';
    return{faces,k:a/(c.measureText('TEMPO').width/10)};});
  check(r.faces.length>=3&&r.faces.every(x=>/:loaded$/.test(x)),`the app's own fonts didn't load: ${r.faces.join(' ')}`);
  check(r.k>0.95&&r.k<1.05,`small text isn't drawn to scale (9px "TEMPO" is ${r.k.toFixed(2)}x its 90px width / 10): font hinting on?`);
  check(errors.length===0,`fonts: page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

(async()=>{
  // Text drawn as an iPhone draws it: no Linux font hinting, which snaps small text to whole
  // pixels and widened 9px tile labels by a third on GitHub's runner (TEMPO 29px, not 22).
  const browser=await chromium.launch({args:['--allow-file-access-from-files','--font-render-hinting=none']});
  // Under an installed clock, an error thrown inside a timer (setTimeout, setInterval, a frame) never
  // reaches 'pageerror': the clock catches it and logs it with console.error. Hand those back as page
  // errors, or every check that "nothing threw" is blind to anything the app does later.
  {const nc=browser.newContext.bind(browser);browser.newContext=async(...a)=>{const c=await nc(...a);await c.clock.install({time:new Date()});
    c.on('page',pg=>pg.on('console',m=>{if(m.type()==='error'&&/^\w*Error\b/.test(m.text()))pg.emit('pageerror',new Error(m.text().split('\n')[0]));}));return c;};}
  try{
    if(want('bundledFonts'))await bundledFonts(browser);
    if(want('sweep'))await sweep(browser);
    if(want('planRules'))await planRules(browser,'coach',noLimits);
    if(want('planRules'))await planRules(browser,'coach+free');
    if(want('planWeekdays'))await planWeekdays(browser);
    if(want('planRules'))await planRules(browser,'coach+busy',d=>{d.state.availCustom=true;d.state.avail=[0,1,2,3,4,5,6].map(i=>({run:i!==4,long:i>=5,gym:i===0||i===3}));});
    // Meeting a big year goal: weeks far above normal turn into all-easy volume weeks
    if(want('planRules')){const vol=await planRules(browser,'coach+goal',d=>{noLimits(d);d.state.yearRunGoal.capMode='goal';d.state.yearRunGoal.startRemaining+=400;});
     check(vol>0,'coach+goal: no volume week found where the goal needs far more km than normal');}
    if(want('planRules'))await planRules(browser,'manual',d=>{d.state.planMode='manual';d.state.weekPlan=['Rest','Run','Run','Run','Rest','Run','Run'];d.state.weekPlanRunType=[null,'Tempo','Easy','Auto','Easy','Easy','Long'];d.state.weekPlanGym=['Push',null,null,'Pull',null,null,null];});
    if(want('agreements'))await agreements(browser);
    if(want('gymLive'))await gymLive(browser);
    if(want('programme'))await programme(browser);
    if(want('nextYear'))await nextYear(browser);
    if(want('raceWeekDebrief'))await raceWeekDebrief(browser);
    if(want('raceWeekLeftovers'))await raceWeekLeftovers(browser);
    if(want('stepsFromRuns'))await stepsFromRuns(browser);
    if(want('weekChipsFit'))await weekChipsFit(browser);
    if(want('todayLook'))await todayLook(browser);
    if(want('todayOrder'))await todayOrder(browser);
    if(want('tileHabitBar'))await tileHabitBar(browser);
    if(want('trainingTimeToday'))await trainingTimeToday(browser);
    if(want('raceCardEdit'))await raceCardEdit(browser);
    if(want('mealTopUps'))await mealTopUps(browser);
    if(want('spontaneousRunFood'))await spontaneousRunFood(browser);
    if(want('eatenMealsHold'))await eatenMealsHold(browser);
    if(want('mealEatenTick'))await mealEatenTick(browser);
    if(want('morningRunHold'))await morningRunHold(browser);
    if(want('lateRunBreakfast'))await lateRunBreakfast(browser);
    if(want('raceWeekBusyEve'))await raceWeekBusyEve(browser);
    if(want('boxesAddUp'))await boxesAddUp(browser);
    if(want('bRaceWeeks'))await bRaceWeeks(browser);
    if(want('youSetMark'))await youSetMark(browser);
    if(want('overflowRolls'))await overflowRolls(browser);
    if(want('finalStretch'))await finalStretch(browser);
    if(want('preRunPep'))await preRunPep(browser);
    if(want('goalFx'))await goalFx(browser);
    if(want('countdownOdds'))await countdownOdds(browser);
    if(want('oneDinner'))await oneDinner(browser);
    if(want('foodNeedWorking'))await foodNeedWorking(browser);
    if(want('nicPlanMixedWeek'))await nicPlanMixedWeek(browser);
    if(want('calendarAddsUp'))await calendarAddsUp(browser);
    if(want('raceFormCard'))await raceFormCard(browser);
    if(want('biggerPicture'))await biggerPicture(browser);
    if(want('nicTodayPartial'))await nicTodayPartial(browser);
    if(want('goalFinish'))await goalFinish(browser);
    if(want('weeksAddUp'))await weeksAddUp(browser);
    if(want('foldingCards'))await foldingCards(browser);
    if(want('trainRingToday'))await trainRingToday(browser);
    if(want('goalWhimsy'))await goalWhimsy(browser);
    if(want('frontWhimsy'))await frontWhimsy(browser);
    if(want('habitTicks'))await habitTicks(browser);
    if(want('habitsAllDone'))await habitsAllDone(browser);
    if(want('runLogReads'))await runLogReads(browser);
    if(want('tileNumbersLevel'))await tileNumbersLevel(browser);
    if(want('foodAfterRun'))await foodAfterRun(browser);
    if(want('journeyGhost'))await journeyGhost(browser);
    if(want('goldDay'))await goldDay(browser);
    if(want('raceFreshForm'))await raceFreshForm(browser);
    if(want('raceDoneMeCard'))await raceDoneMeCard(browser);
    if(want('raceGlory'))await raceGlory(browser);
    if(want('habitsCard'))await habitsCard(browser);
    if(want('fillPastDay'))await fillPastDay(browser);
    if(want('coachEdges'))await coachEdges(browser);
    if(want('sheetLeavesToday'))await sheetLeavesToday(browser);
    if(want('dataSafety'))await dataSafety(browser);
    if(want('todayHolds'))await todayHolds(browser);
    if(want('swCache'))await swCache(browser);
    if(want('renameHabit'))await renameHabit(browser);
    if(want('trophyNudge'))await trophyNudge(browser);
    if(want('habitTileFill'))await habitTileFill(browser);
    if(want('decCalendarGym'))await decCalendarGym(browser);
    if(want('finalPush'))await finalPush(browser);
    if(want('goalOddsModel'))await goalOddsModel(browser);
    if(want('planCard'))await planCard(browser);
  }finally{await browser.close();}
  console.log(`${checks-failures.length}/${checks} checks passed`);
  if(failures.length){console.log('\nFAILURES:\n- '+failures.join('\n- '));process.exit(1);}
})();
