// Your year, the story: every card on four phones (a full year with Garmin, typed by hand, gym only, barely enough), then the
// way in from Today in January, the deck, sharing, and last year's total surviving a new goal. Real taps.
//   node tests/year-story.js      must print "all good"   (--shots DIR saves every card)
const http=require('http'),fs=require('fs'),path=require('path'),{chromium}=require('playwright');
const file=process.env.PAGE||path.join(__dirname,'..','index.html'),si=process.argv.indexOf('--shots'),shots=si>0?process.argv[si+1]:null;
const srv=http.createServer((q,s)=>{const p=q.url.split('?')[0],f=p==='/'?file:path.join(__dirname,'..',path.normalize(p));fs.readFile(f,(e,d)=>{if(e){s.writeHead(404);return s.end();}s.writeHead(200,{'Content-Type':p==='/'?'text/html':p.endsWith('.woff2')?'font/woff2':'application/octet-stream'});s.end(d);});});
let bad=0;const ok=(v,m)=>{if(!v){bad++;console.log('  ✗ '+m);}};
// A year of 2026. o: garmin, gym, runs (every n-th planned run kept), habits, goal, to (last day), stop
function seed(o){
  let sd=7;const rnd=()=>{sd=sd*16807%2147483647;return sd/2147483647;},runs=[],gym=[],M={},acts={},steps={},end=o.to||'2026-12-31',mw=[.78,.86,1,1.12,1.02,.8,.78,.86,1.08,1.42,1.2,1.1],pl=['Manchester','Manchester','Manchester','Manchester','Salford','Stockton-on-Tees','Keswick'];
  state.userName=o.name==null?'Stephen':o.name;state.customGoals=[{id:'j',name:'Journal',type:'daily',inputStyle:'check'},{id:'a',name:'No alcohol',type:'daily',inputStyle:'check'}];let k=0;
  for(let d=new Date(2026,0,1,12),i=0;dk(d)<=end;d=addDays(d,1),i++){const ds=dk(d),w=d.getDay(),m=d.getMonth(),gap=i>=221&&i<235,race=ds==='2026-05-17';
    if(o.runs&&!gap&&(race||({0:1,2:.95,4:.95,6:.85,3:.2}[w]||0)>rnd())&&(race||k++%o.runs===0)){const km=race?42.2:Math.round((w===0?14:w===4?7:6)*mw[m]*(.86+rnd()*.28)*100)/100,tempo=w===4,pace=race?352:(tempo?318:385)-m*2.4+rnd()*8,secs=Math.round(km*pace),h=w===6?9:w===4?18:6+Math.round(rnd()),start=`${String(h).padStart(2,'0')}:${String(Math.floor(rnd()*60)).padStart(2,'0')}`,hr=race?162:tempo?166:146,r={date:ds,km,time:fmtDurationFromSecs(secs),effort:race?'Race':tempo?'Tempo':w===0?'Long Run':'Easy',note:'',hr,startTime:start,ts:+new Date(ds+'T'+start),loggedAt:+new Date(ds+'T21:00')};
      if(o.garmin){const id='g'+i;acts[id]={id,kind:'run',type:'running',date:ds,start,ts:r.ts,secs,km,hr,cad:166,gain:Math.round(km*6),cal:Math.round(km*72),place:pl[i%7],z:[.06,.55,.24,.1,.05].map(q=>Math.round(q*secs)),bb:-12};r.garminId=id;}
      runs.push(r);}
    if(o.gym&&(w===1||w===5)&&!gap){const n=gym.length,ex=(name,wt,s=4)=>({name,sets:[...Array(s)].map(()=>({weight:String(wt),reps:'8'}))}),up=Math.floor(n/12)*2.5;gym.push({date:ds,type:n%2?'Pull':'Push',superset:false,notes:'',effort:'Solid',ts:+new Date(ds+'T17:40'),endTs:+new Date(ds+'T18:30'),exercises:n%2?[ex('Barbell Row',60+up),ex('Barbell Curl',30),ex('Back Squat',80+up)]:[ex('Bench Press',70+up),ex('Overhead Press',40+up),ex('Triceps Pushdown',25),...(n%16?[]:[ex('Standing Calf Raise',60,1)])]});}
    if(o.habits){const al=rnd()<.2,late=rnd()<.25;M[ds]={sleep:Math.round((al?58:78)-(late?5:0)+m%5+rnd()*8),hrv:Math.round((al?48:62)+rnd()*6),rhr:al?55:49,feel:al?2:4,tags:[...(al?['alcohol']:[]),...(late?['meal']:[])]};state.data[`${ds}:check:j`]=i>=32&&i<95;}
    if(o.garmin)steps[ds]={steps:9000+Math.round(rnd()*6000),goal:10000,m:8000};if(o.garmin&&i%4===0)acts['w'+i]={id:'w'+i,kind:'walk',type:'walking',date:ds,start:'12:30',secs:2700,km:3.6};}
  if(o.goal){state.race=null;state.pastRaces=[{name:'Manchester Marathon',date:'2026-05-17',km:42.2,goalTime:'4:10:00',priority:'A'}];const t=runs.reduce((a,r)=>a+r.km,0);state.yearRunGoal={year:2026,targetKm:o.goal,startRemaining:Math.max(0,Math.round(o.goal-t)),startedAt:+new Date('2027-06-01'),runsPerWeek:5,capMode:'stretch'};}
  saveRunData(runs);saveGymData(gym);saveMorningData(M);if(o.garmin){saveGarminData({acts,steps,days:{},skip:{},syncedAt:Date.now(),hist:{done:true,v:99,well:true}});}
  _flushState();
}
// What a card draws, checked: words, edges, overlaps
const look=([w,h])=>{const S=_wr,cv=document.createElement('canvas'),out=[];S.all.forEach(C=>{const c=_wrPaint(cv,C,S.D,w*2,h*2,99,62,84),L=c.log,say=L.map(l=>l.s).join(' '),bad=[];
  if(/undefined|NaN|null|Infinity|\[object/.test(say)||!say.trim())bad.push('words: '+say.slice(0,200));
  L.filter(l=>!l.free&&l.s.trim()).forEach((l,i,A)=>{if(l.l<18||l.r>372)bad.push(`off the side: "${l.s}" ${Math.round(l.l)} to ${Math.round(l.r)}`);if(l.b>617||l.t<-2)bad.push(`too high or low: "${l.s}" ${Math.round(l.b)}`);if(l.z<10)bad.push(`tiny: "${l.s}" ${l.z}`);
    A.slice(i+1).forEach(q=>{if(l.l<q.r-1&&q.l<l.r-1&&l.t<q.b-1&&q.t<l.b-1)bad.push(`"${l.s}" over "${q.s}"`);});});
  out.push({k:C.k,say,bad});});return{cards:out,story:S.story.map(C=>C.k),km:S.D.km};};
const PHONES={
  full:{o:{garmin:1,gym:1,runs:1,habits:1,goal:1400},need:['cover','total','days','month','dow','hour','places','best','races','faster','climb','heart','chase','lifted','muscle','morn','sleep','habit','trophy','print','persona','who','sum'],not:['steps']},
  hand:{o:{runs:2,habits:1,name:''},need:['total','days','best','persona','sum'],not:['places','heart','climb','steps','lifted','muscle','chase']},
  gym:{o:{gym:1},need:['lifted','muscle','sum'],not:['total','days','best','persona','who','places']},
  thin:{o:{runs:5,to:'2026-04-30',goal:5000,name:'Bartholomew-Alexander'},need:['cover','total','persona','sum'],not:['heart','lifted']}};
(async()=>{await new Promise(r=>srv.listen(0,r));const url=`http://localhost:${srv.address().port}/`,b=await chromium.launch();
  const open=async(at,o,more={})=>{const c=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:shots?2:1,serviceWorkers:'block',colorScheme:'dark',reducedMotion:'reduce',acceptDownloads:true,...more});await c.route(/^https?:\/\/(?!localhost)/,r=>r.abort());const p=await c.newPage();p.setDefaultTimeout(9000);p.on('pageerror',e=>ok(false,'error: '+e.message));
    p.at=async t=>{await p.evaluate(()=>window._flushState&&_flushState()).catch(()=>{});await p.clock.setFixedTime(new Date(t));await p.goto(url);await p.waitForTimeout(150);};
    await p.at(at);if(o.garmin)await p.evaluate(()=>{saveGarminCfg({...garminCfg(),on:true,url:'https://example.invalid',pw:'x'});});await p.evaluate(`(${seed})(${JSON.stringify(o)})`);await p.evaluate(()=>_markCelebrated(GM_ERA_KEY));await p.at(at);return p;};
  const jobs=Object.entries(PHONES).map(([n,P])=>async()=>{
    const p=await open('2027-01-01T08:10:00',P.o);await p.evaluate(()=>openYearStory(2026));await p.waitForSelector('#wr');
    for(const s of[[390,797],[375,667],[430,932],[320,568]]){const r=await p.evaluate(look,s);r.cards.forEach(c=>c.bad.forEach(m=>ok(false,`${n} ${s[0]}×${s[1]} ${c.k}: ${m}`)));
      if(s[0]===390){const K=r.cards.map(c=>c.k);P.need.forEach(k=>ok(K.includes(k),`${n}: no ${k} card`));P.not.forEach(k=>ok(!K.includes(k),`${n}: a ${k} card with nothing behind it`));ok(r.story.length<=12&&r.story[0]==='cover'&&r.story[r.story.length-1]==='sum'&&!r.story.includes('who'),`${n}: the story is ${r.story}`);
        const say=Object.fromEntries(r.cards.map(c=>[c.k,c.say]));
        // The words against the raw log
        const T=await p.evaluate(()=>{const R=loadRunData(),f=v=>Math.round(v).toLocaleString('en-GB'),mo=Array(12).fill(0);R.forEach(r=>{mo[+r.date.slice(5,7)-1]+=r.km;});return{days:new Set(R.map(r=>r.date)).size,max:R.length?fmtKm(Math.max(...R.map(r=>r.km))):'',mo:f(Math.max(...mo)),t:f(loadGymData().reduce((a,s)=>a+s.exercises.reduce((b,e)=>b+e.sets.reduce((c,x)=>c+x.weight*x.reps,0),0),0)/1000),n:loadGymData().length};});
        if(say.days)ok(say.days.includes(`${T.days} days`),`${n}: ${T.days} days run, the card says ${say.days.slice(0,40)}`);if(say.best)ok(say.best.includes(T.max),`${n}: longest ${T.max}`);if(say.month)ok(say.month.includes(`${T.mo} km`),`${n}: biggest month ${T.mo}`);if(say.lifted)ok(say.lifted.includes(T.t)&&say.lifted.includes(`${T.n} sessions`),`${n}: ${T.t} tonnes, ${say.lifted}`);
        if(n==='full'){ok(/63 days/.test(say.habit)&&/2 February to 5 April\. Then a Monday/.test(say.habit),'the streak: '+say.habit);ok(/Alcohol/.test(say.morn)&&/not proof/.test(say.morn),'mornings: '+say.morn);ok(/Goal 4:10:00/.test(say.races)&&/Manchester Marathon/.test(say.races),'races: '+say.races);ok(/finished on/.test(say.chase),'the chase: '+say.chase);ok(!/kg\b.*weight|nicotine|vap/i.test(Object.values(say).join(' ').replace(/to [\d.]+ kg/,'')),'weight or nicotine on a card');}
        if(n==='thin')ok(/gets you to Bodmin/.test(say.total),'the route should be real km: '+say.total);if(n==='thin')ok(/km short/.test(say.chase||'km short'),'a goal missed: '+say.chase);if(n==='gym')ok(/100 gym sessions/.test(say.sum)&&!/km/.test(say.sum),'a year with no runs: '+say.sum);if(n==='full')ok(/^1,207 sets\. 7 were calves\./.test(say.muscle)&&/400 more came/.test(say.muscle),'sets by muscle: '+say.muscle);if(n==='full')ok(r.km>1500&&/goal finished/.test(say.sum),'the total stops at the goal: '+r.km);}}
    if(shots)for(let i=0,N=await p.evaluate(()=>{_wr.list=_wr.all;return _wr.all.length;});i<N;i++){const k=await p.evaluate(i=>{_wr.i=i;_wrShow();return _wr.all[i].k;},i);await p.screenshot({path:path.join(shots,`${n}-${String(i).padStart(2,'0')}-${k}.png`)});}
    await p.context().close();});
  jobs.push(async()=>{ // January: from Today to the end, the deck, one card, sharing, and back
    const p=await open('2027-01-01T08:10:00',PHONES.full.o);const ban=p.locator('#year-story');ok(/Your 2026\s+is ready/i.test(await ban.innerText()),'no card on Today');
    if(shots)await p.screenshot({path:path.join(shots,'today.png')});await ban.getByText('Later').click();ok(!(await ban.innerText()),'Later did nothing');await p.at('2027-01-02T08:10:00');ok(/is ready/i.test(await ban.innerText()),'not back the next day');
    await ban.getByText('Watch it').click();await p.waitForSelector('#wr');await p.locator('.wr-go').click();const at=()=>p.evaluate(()=>_wr&&(_wr.deck?'deck':_wr.list[_wr.i].k));ok(await at()==='total','Start should go to the total: '+await at());
    await p.mouse.click(40,400);ok(await at()==='cover','a tap on the left should go back');await p.mouse.click(40,400);ok(await at()==='cover','before the first card');await p.mouse.move(300,400);await p.mouse.down();await p.mouse.move(120,410);await p.mouse.up();ok(await at()==='total','a swipe should turn one card: '+await at());for(let i=0;i<10;i++)await p.mouse.click(300,400);ok(await at()==='sum','eleven taps should reach the end: '+await at());ok(/1,\d\d\d/.test(await p.locator('.wr canvas').first().getAttribute('aria-label')),'nothing read out');
    const dl=p.waitForEvent('download');await p.getByText('Share my year').click();const f=await(await dl).path(),png=fs.readFileSync(f);ok(png.readUInt32BE(16)===1080&&png.readUInt32BE(20)===1920,'the picture is the wrong size');if(shots)fs.copyFileSync(f,path.join(shots,'share.png'));
    await p.getByText('See the whole deck').click();ok(await at()==='deck'&&await p.locator('.wr-grid button').count()===23,'the deck: '+await p.locator('.wr-grid button').count());if(shots)await p.screenshot({path:path.join(shots,'deck.png')});
    await p.locator('.wr-grid button').nth(8).click();ok(await at()==='races','the ninth card: '+await at());await p.locator('.wr-tl button').click();ok(await at()==='deck','a card should close back to the deck');
    await p.locator('.wr-dh button').click();ok(!await p.locator('#wr').count()&&!(await ban.innerText()),'closing should leave Today clear');
    // A new goal, both ways of setting one: 2026 keeps its total
    const km=await p.evaluate(()=>_wrKm(2026,0).km);await p.evaluate(()=>startYearGoal(1500));ok(Math.abs(await p.evaluate(()=>_wrKm(2026,0).km)-km)<=.5,'the new goal lost last year\'s total');
    await p.evaluate(()=>{showPage('trends');switchTrendsTab('overview');});await p.locator('.yr-card',{hasText:'Your 2026'}).click();await p.waitForSelector('#wr');ok((await p.evaluate(()=>_wr.D.km))>1300,'2026 from Trends');await p.keyboard.press('Escape');ok(!await p.locator('#wr').count(),'Escape');
    await p.evaluate(()=>openYearReview(2026));const t=await p.locator('#year-review-content').innerText();ok(/2026 in review/i.test(t)&&/Here's to next year/.test(t)&&!/undefined|NaN/.test(t),'the numbers page: '+t.slice(0,200));
    await p.at('2027-02-01T08:10:00');ok(!(await ban.innerText()),'still on Today in February');await p.context().close();});
  jobs.push(async()=>{ // December, part way: nothing on Today, "so far" in Trends, and motion on
    const p=await open('2026-12-26T15:00:00',{...PHONES.full.o,to:'2026-12-26',goal:1700},{reducedMotion:'no-preference'});ok(!(await p.locator('#year-story').innerText()),'on Today before the year is over');
    await p.evaluate(()=>{showPage('trends');switchTrendsTab('overview');});await p.getByText('Watch your 2026').click();await p.waitForSelector('#wr');await p.waitForTimeout(300);
    const r=await p.evaluate(look,[390,797]);r.cards.forEach(c=>c.bad.forEach(m=>ok(false,`december ${c.k}: ${m}`)));const s=Object.fromEntries(r.cards.map(c=>[c.k,c.say]));ok(/so far/.test(s.cover)&&/so far/.test(s.sum)&&/km to go/.test(s.chase),'so far: '+[s.cover,s.sum,s.chase].join(' | '));ok(!await p.evaluate(()=>state.wrSeen),'an unfinished year shouldn\'t count as watched');await p.context().close();});
  jobs.push(async()=>{ // Nothing logged: no card anywhere, and the old page if it's asked for
    const p=await open('2027-01-01T08:10:00',{});ok(!(await p.locator('#year-story').innerText()),'a card for an empty year');await p.evaluate(()=>openYearStory(2026));ok(!await p.locator('#wr').count(),'a story about nothing');await p.context().close();});
  await Promise.all(jobs.map(j=>j().catch(e=>ok(false,String(e.stack||e.message).split('\n').filter(l=>/Error|waiting|year-story\.js/.test(l)).slice(0,4).join(' ')))));
  await b.close();srv.close();console.log(bad?`${bad} problem${bad===1?'':'s'}`:'all good');process.exitCode=bad?1:0;
})();
