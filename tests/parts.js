// Adding, changing, switching off and coming back to parts of the app, long after set-up. Someone who starts with just running,
// and a phone from before set-up. Real taps.   node tests/parts.js      must print "all good"   (--shots DIR saves the screens)
const http=require('http'),fs=require('fs'),path=require('path'),{chromium}=require('playwright');
const file=process.env.PAGE||path.join(__dirname,'..','index.html'),si=process.argv.indexOf('--shots'),shots=si>0?process.argv[si+1]:null,port=20000+Math.floor(Math.random()*20000);
const srv=http.createServer((q,s)=>{const p=q.url.split('?')[0],f=p==='/'?file:path.join(__dirname,'..',path.normalize(p));fs.readFile(f,(e,d)=>{if(e){s.writeHead(404);return s.end();}s.writeHead(200,{'Content-Type':p==='/'?'text/html':p.endsWith('.woff2')?'font/woff2':'application/octet-stream'});s.end(d);});}).listen(port);
const seed=/function seed\(\)\{[\s\S]*?\n\}/.exec(fs.readFileSync(path.join(__dirname,'new-goal.js'),'utf8'))[0];
let bad=0;const ok=(v,m)=>{if(!v){bad++;console.log('  ✗ '+m);}};const SH='#session-detail-content',PARTS=['Gym','Daily habits','Reading','Food planner','Weight','Nicotine'];
(async()=>{const b=await chromium.launch();
  const open=async(at,o)=>{const c=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:shots?2:1,serviceWorkers:'block',colorScheme:o.dark?'dark':'light',reducedMotion:'reduce'});await c.route(/^https?:\/\/(?!localhost)/,r=>r.abort());const p=await c.newPage();p.setDefaultTimeout(9000);p.on('pageerror',e=>ok(false,'error: '+e.message));p.on('dialog',d=>d.accept());
    p.at=async t=>{await p.evaluate(()=>window._flushState&&_flushState()).catch(()=>{});await p.clock.setFixedTime(new Date(t));await p.goto(`http://localhost:${port}/`);await p.waitForTimeout(150);};
    p.tap=(q,t)=>p.locator(q,t?{hasText:t}:undefined).first().click();p.sh=()=>p.locator(SH).innerText();p.starts=()=>p.locator('#today-starts').innerText();
    p.list=async()=>{await p.evaluate(()=>{closeModal('session-detail-modal');showPage('me');meSetTab('overview');});await p.tap('#me-app-row');};p.part=async k=>{await p.list();await p.tap(SH+' .su-opt',k);};
    p.off=async k=>{await p.part(k);await p.tap(SH+' button','Switch off');await p.tap(SH+' .su-go','Switch it off');};
    p.shot=async(n,q)=>{if(!shots)return;await p.waitForTimeout(3200);if(q)await p.locator(q).evaluate(e=>window.scrollTo(0,e.getBoundingClientRect().top+scrollY-110));await p.screenshot({path:path.join(shots,n+'.png')});};
    await p.at(at);
    if(o.seed){await p.evaluate('('+seed+')()');await p.at(at);}
    else{await p.evaluate(()=>{Object.assign(_su,{name:'Sam',hr:false,goal:'fitness',fitRuns:3});_su.now.runs=1;_su.i=_suSteps().length-1;setupRender();setupFinish();_su=null;document.getElementById('setup').hidden=true;});await p.at(at);}
    return p;};
  const runs=(p,ds)=>p.evaluate(ds=>{const d=loadRunData();ds.forEach((x,i)=>d.push({date:x,km:4,time:'26:00',type:'Easy',ts:new Date(x+'T18:00:00').getTime()+i}));saveRunData(d);},ds);
  await Promise.all([
  (async()=>{ // just running in January, then the rest one at a time
    const p=await open('2027-01-04T18:00:00',{});await runs(p,['2027-01-05','2027-01-07','2027-01-10','2027-01-12','2027-01-14']);await p.evaluate(()=>startsNo());
    await p.at('2027-01-20T18:00:00');ok(!(await p.starts()),'offered too soon: '+await p.starts());await runs(p,['2027-01-17','2027-01-19','2027-01-22']);
    await p.at('2027-01-26T18:00:00');let t=await p.starts();ok(/7 runs in three weeks|8 runs in three weeks/i.test(t)&&['Gym','Reading','Daily habits'].every(k=>t.includes(k))&&!/Nicotine|Weight/.test(t),'the offer: '+t);await p.shot('p1','#today-starts');
    await p.list();t=await p.sh();ok(/Add something/i.test(t)&&!/On now/i.test(t)&&PARTS.every(k=>t.includes(k)),'the list: '+t);
    // New to it: explained first, and nothing's on until they say so
    for(const k of PARTS){await p.part(k);t=await p.sh();ok(/What it adds/i.test(t)&&/What it needs from you/i.test(t)&&!/Welcome back|Switch off/.test(t)&&!/undefined|NaN/.test(t),k+' new: '+t);}
    ok(await p.evaluate(()=>!SU_PARTS.some(x=>_partOn(x[0]))),'looking switched something on');
    await p.part('Gym');await p.shot('p2');await p.tap(SH+' .su-seg button','3');await p.tap(SH+' .su-go','Add gym');ok(await p.evaluate(()=>modOn('gym')&&gymPerWeek()===3&&(getCalendarWeek(1)||{days:[]}).days.some(d=>d.gym)),'gym not in the plan');ok(!/three weeks/.test(await p.starts()),'still offering');
    await p.part('Daily habits');await p.tap(SH+' .su-chip','Meditate');await p.tap(SH+' .su-chip','No alcohol');await p.tap(SH+' .su-go');ok(await p.evaluate(()=>allDailyGoals().length===2),'two habits');
    await p.part('Reading');await p.tap(SH+' .su-go');await p.fill('#bf-title','The Quiet Mile');await p.fill('#bf-pages','310');await p.tap('#bf-go');ok(await p.evaluate(()=>booksOn()&&!!_bkCur()),'reading');
    await p.part('Food planner');await p.tap(SH+' .su-pill','Just add it');ok(/meal plan/i.test(await p.starts())&&!/Weather/.test(await p.starts()),'food should say what is next, and only that: '+await p.starts());
    // Using it: how it stands, a way to change it, how it works a tap away
    await p.list();t=await p.sh();ok(/On now/i.test(t)&&/3 sessions a week in your plan/.test(t)&&/Meditate, No alcohol/.test(t)&&/0 of 11 books in 2027 · on The Quiet Mile|0 of 12 books in 2027 · on The Quiet Mile/.test(t)&&/No meal plan yet/.test(t),'how each stands: '+t);await p.shot('p3');
    for(const k of PARTS.slice(0,4)){await p.part(k);t=await p.sh();ok(/How it works/.test(t)&&!/What it adds/i.test(t)&&/Switch off/.test(t),k+' in use: '+t);await p.tap(SH+' summary');ok(/What it adds/i.test(await p.sh()),k+": how it works won't open");}
    await p.part('Daily habits');await p.shot('p4');await p.tap(SH+' .su-chip','Stretch');await p.tap(SH+' .su-go','Add 1 habit');ok(await p.evaluate(()=>allDailyGoals().length===3),'a third habit');
    // Off for a while, then back
    await p.evaluate(()=>{_bkSetPage(_bkCur(),'2027-01-26',60);const g=loadGymData();g.push({date:'2027-01-26',type:'Strength',ts:1,exercises:[{name:'Bench press',sets:[{weight:'50',reps:'8'}]}]});saveGymData(g);saveState();});
    for(const k of['Gym','Daily habits','Reading'])await p.off(k);ok(await p.evaluate(()=>!modOn('gym')&&!modOn('habits')&&!booksOn()&&!allDailyGoals().length&&!(getCalendarWeek(1)||{days:[]}).days.some(d=>d.gym)),'not off');await p.evaluate(()=>showPage('today'));ok(!(await p.locator('#today-book').innerText()),'the book card is still there');
    await p.at('2027-06-14T18:00:00');await p.list();ok((await p.sh()).match(/Switched off\. Everything you had is kept\./g).length===3&&(await p.sh()).match(/Bring back/g).length===3,'the list after a break: '+await p.sh());await p.shot('p5');
    await p.part('Gym');t=await p.sh();ok(/Welcome back\. 1 session/.test(t)&&await p.evaluate(()=>_gs.n)===3,'gym back: '+t);await p.tap(SH+' .su-go','Bring it back');ok(await p.evaluate(()=>gymPerWeek())===3,'three a week, as it was');
    await p.part('Daily habits');t=await p.sh();ok(/3 habits: Meditate, No alcohol, Stretch 10 minutes/.test(t),'habits back: '+t);await p.tap(SH+' .su-go','Bring it back');ok(await p.evaluate(()=>allDailyGoals().length===3),'habits');
    await p.part('Reading');t=await p.sh();ok(/page 60 of The Quiet Mile/.test(t)&&/Your old pace gets you to about \d+\. Make it \d+/.test(t),'reading back: '+t);ok(await p.locator(SH+' .su-tip').evaluate(e=>{const r=e.getBoundingClientRect(),m=e.closest('.modal').getBoundingClientRect();return r.top>=m.top&&r.bottom<innerHeight;}),'"Welcome back" is scrolled out of sight');await p.shot('p6');await p.tap(SH+' .su-link','Make it');ok(!/Make it/.test(await p.sh()),'make it');await p.tap(SH+' .su-go','Bring it back');
    t=await p.locator('#today-book').innerText();const c=await p.evaluate(()=>_bkCur());ok(c.by>'2027-06-20'&&c.page===60&&/pages tonight/i.test(t)&&!/been and gone|Catching up|missed/.test(t),'the book after a break: '+c.by+' '+t);await p.context().close();})(),
  (async()=>{ // no thanks means no; a race close means not now; anyone who has something isn't asked
    const p=await open('2027-01-04T18:00:00',{dark:true});await p.evaluate(()=>startsNo());await runs(p,['2027-01-14','2027-01-16','2027-01-18','2027-01-20','2027-01-22','2027-01-24']);await p.at('2027-01-27T09:00:00');ok(/three weeks/i.test(await p.starts()),'no offer');
    await p.evaluate(()=>{state.race={name:'R',date:'2027-02-07',km:10,priority:'A'};renderStarts();});ok(!/three weeks/i.test(await p.starts()),'asked with a race 11 days off');await p.evaluate(()=>{state.race=null;renderStarts();});
    await p.tap('#today-starts button','Just running');await p.at('2027-01-28T09:00:00');ok(!(await p.starts()),'asked again');
    for(const[k,b]of[['Nicotine','Just add it'],['Weight','Just add it']]){await p.part(k);await p.tap(SH+' .su-pill',b);}await p.part('Weight');await p.shot('p7');await p.tap(SH+' .su-pill','Set a target');ok(await p.locator('#body-comp-goal-modal').isVisible(),'the target');await p.context().close();})(),
  (async()=>{ // the owner's kind of phone: same pages, nothing changed by looking
    const p=await open('2026-12-24T18:00:00',{seed:true});ok(!(await p.starts()),'first steps on an old phone');const was=await p.evaluate(()=>{_flushState();return JSON.stringify(getCalendarWeek(0).days.map(d=>d.planned))+gymPerWeek();});
    await p.list();ok(/On now/i.test(await p.sh()),'the list');for(const k of PARTS){await p.part(k);const t=await p.sh();ok(!/undefined|NaN|null/.test(t),k+': '+t);}ok(await p.evaluate(()=>JSON.stringify(getCalendarWeek(0).days.map(d=>d.planned))+gymPerWeek())===was&&!(await p.evaluate(()=>state.app||state.parts||state.gymSet||state.books)),'looking changed something');
    await p.off('Nicotine');await p.part('Nicotine');await p.tap(SH+' button',/^(Bring it back|Just add it)$/);ok(await p.evaluate(()=>modOn('nicotine')&&!state.app),'nicotine back on an old phone');
    await p.off('Gym');ok(await p.evaluate(()=>gymPerWeek())===0,'gym off');await p.part('Gym');await p.tap(SH+' .su-go');ok(await p.evaluate(()=>gymPerWeek())===2,'gym back at 2');await p.context().close();})(),
  (async()=>{ // food switched off with a meal plan in: no meals in the headline, and the run card's Fuel line is back
    const p=await open('2026-12-27T12:30:00',{seed:true}),fuel=()=>p.evaluate(()=>{showPage('today');renderToday();return/Fuel:/.test(document.getElementById('page-today').textContent);});
    // every headline it could pick
    const heads=()=>p.evaluate(()=>{const L=[],r=todayHeadline(null,'',a=>{L.push(...a);return a[0];});return[r,...L].join(' | ');}),FOOD=/pizza|dinner|food|snack|supper|lunch/i;
    await p.evaluate(()=>{state.mealPlan=_parseMealPlan(JSON.stringify({dayTypes:Object.fromEntries(Object.keys(MEAL_DAY_TYPES).map(k=>[k,[{timing:'lunch',name:'Pizza',kcal:700},{timing:'dinner',name:'Pizza',kcal:800}]]))}));
      const d=getCalendarWeek(0).days.find(x=>x.isToday);state.trainAtToday={ds:d.ds,m:17*60};saveState();});
    ok(await p.evaluate(()=>getCalendarWeek(0).days.find(x=>x.isToday).planned.some(x=>+x.km>=4)),'this test needs a run planned today');
    ok(!(await fuel()),'food on: the Fuel line should leave it to the meal plan');await p.off('Food planner');ok(await fuel(),'food off: no Fuel line');
    await p.evaluate(()=>saveRunData([...loadRunData(),{date:dk(today()),km:14,time:'1:20:00',effort:'Long Run',ts:Date.now(),loggedAt:Date.now()}]));await p.at('2026-12-27T18:00:00');let h=await heads();ok(/done/.test(h)&&!FOOD.test(h),'food off, but the headline says: '+h);
    await p.part('Food planner');await p.tap(SH+' .su-go');h=await heads();ok(await p.evaluate(()=>modOn('meals')&&!!state.mealPlan)&&FOOD.test(h),'food back on, but the headline says: '+h);await p.context().close();})()
  ].map(x=>x.catch(e=>ok(false,String(e.stack||e.message).split('\n').filter(l=>/Error|waiting|parts\.js/.test(l)).slice(0,4).join(' ')))));
  await b.close();srv.close();console.log(bad?`${bad} problem${bad===1?'':'s'}`:'all good');process.exitCode=bad?1:0;
})();
