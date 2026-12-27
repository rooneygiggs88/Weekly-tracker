// The turn of the year: 30 December to mid January on a phone whose goal ended a little short, one a long way short with a
// spring race after it, and one that got there. Then picking what's next, by tapping.
//   node tests/new-year.js        must print "all good"   (--shots DIR saves the screens)
const http=require('http'),fs=require('fs'),path=require('path'),{chromium}=require('playwright');
const {seed}=require('./moments.js');
const root=path.join(__dirname,'..'),file=process.env.PAGE||path.join(root,'index.html'),si=process.argv.indexOf('--shots'),shots=si>0?process.argv[si+1]:null;
const srv=http.createServer((q,s)=>{const p=q.url.split('?')[0],f=p==='/'?file:path.join(root,path.normalize(p));fs.readFile(f,(e,d)=>{if(e){s.writeHead(404);return s.end();}s.writeHead(200,{'Content-Type':p==='/'?'text/html':p.endsWith('.woff2')?'font/woff2':'application/octet-stream'});s.end(d);});});
let bad=0;const ok=(v,m)=>{if(!v){bad++;console.log('  ✗ '+m);}};
const FULL={garmin:1,gym:1,runs:1,habits:1,goal:1700,to:'2026-12-31'};
(async()=>{await new Promise(r=>srv.listen(0,r));const url=`http://localhost:${srv.address().port}/`,b=await chromium.launch();
  // gap: how many km short of the goal the year ends; race: a marathon plan for the spring; to: the last day logged
  const open=async({gap=4,race=false,to='2026-12-31',scheme='dark',w=390,o={}}={})=>{
    const c=await b.newContext({viewport:{width:w,height:844},deviceScaleFactor:shots?2:1,serviceWorkers:'block',colorScheme:scheme,reducedMotion:'reduce'});await c.route(/^https?:\/\/(?!localhost)/,r=>r.abort());
    const p=await c.newPage();p.setDefaultTimeout(8000);p.on('pageerror',e=>ok(false,'page error: '+e.message));
    p.at=async t=>{await p.evaluate(()=>window._flushState&&_flushState()).catch(()=>{});await p.clock.setFixedTime(new Date(t));await p.goto(url);await p.waitForFunction(()=>typeof renderToday==='function'&&document.getElementById('today-habits'));await p.waitForTimeout(150);await p.evaluate(()=>{document.querySelectorAll('.gfx').forEach(e=>e.remove());_gfxOn=null;});};
    p.say=q=>p.evaluate(q=>{const e=document.querySelector(q);return e?e.innerText.replace(/\s*\n+\s*/g,' ¦ '):'';},q);
    p.y=q=>p.evaluate(q=>{const e=document.querySelector(q);return e&&e.offsetHeight?Math.round(e.getBoundingClientRect().top+scrollY):null;},q);
    p.shot=async n=>{if(shots)await p.screenshot({path:path.join(shots,n+'.png'),fullPage:true});};
    await p.at(to+'T07:00:00');await p.evaluate(`(${seed})(${JSON.stringify({...FULL,...o,to})})`);
    await p.evaluate(({gap,race,to})=>{_markCelebrated(GM_ERA_KEY);state.userName='Sam';state.wrShut='2026 so far';state.planMode='coach';
      const at=+new Date('2026-12-14T08:00'),R=loadRunData().filter(r=>r.date<=to);R.forEach(r=>{r.loggedAt=r.date>='2026-12-14'?+new Date(r.date+'T18:00'):1;});saveRunData(R);
      const all=R.filter(r=>r.date>='2026').reduce((a,r)=>a+r.km,0),since=R.filter(r=>r.date>='2026-12-14').reduce((a,r)=>a+goalKm(r),0),T=Math.round(all)+gap;
      state.yearRunGoal={year:2026,targetKm:T,startRemaining:since+gap,startedAt:at,runsPerWeek:5,capMode:'stretch'};
      if(race){state.race={id:'r1',name:'Manchester Marathon',date:'2027-04-18',km:42.195};state.races=[state.race];}saveState();_flushState();},{gap,race,to});
    return p;};
  const junk=async(p,l)=>{const t=await p.evaluate(()=>document.querySelector('.page.active').innerText);const m=t.match(/.{0,40}(undefined|NaN|Infinity|\[object|null km|new year's|christmas eve|boxing day ).{0,40}/);ok(!m,`${l}: "${m&&m[0]}"`);return t.replace(/\s*\n+\s*/g,' ¦ ');};
  const wide=(p,l)=>p.evaluate(()=>document.documentElement.scrollWidth-innerWidth).then(v=>ok(v<=0,`${l}: ${v}px wider than the phone`));
  const jobs=[
  // The last two days: only this year's km, no weekly rate, no "later"
  async()=>{for(const [n,o] of [['short',{gap:20,to:'2026-12-29'}],['far',{gap:220,race:true,to:'2026-12-29'}]]){const p=await open(o);
      for(const d of ['30','31'])for(const h of ['09','20']){const l=`${n}, ${d} Dec ${h}:00`;await p.at(`2026-12-${d}T${h}:00:00`);const t=await junk(p,l);
        ok(!/What the goal needs: [\d,]+ km a week/.test(t),l+': a weekly rate with a day or two left');ok(!/absorbs the rest later/.test(t),l+': there is no later');
        ok(await p.evaluate(()=>_plannedAhead().every(r=>r.ds<='2026-12-31')),l+': counts runs from next year');ok(!/2027|\b\d+ (Jan|Feb)\b/.test(await p.say('#year-goal-wrap')),l+': next year is in this year\'s goal: '+(await p.say('#year-goal-wrap')).slice(0,300));}
      if(n==='far')await p.shot('far-31');await p.context().close();}},
  // New Year's Eve, run done; and the names of days keep their capitals
  async()=>{const p=await open({gap:4});await p.at('2026-12-31T20:00:00');await p.evaluate(()=>{const td=dk(today());if(!loadRunData().some(r=>r.date===td)){saveRunData([...loadRunData(),{date:td,km:6,time:'37:00',effort:'Easy',hr:140,ts:Date.now(),loggedAt:Date.now()}]);state.yearRunGoal.targetKm+=6;state.yearRunGoal.startRemaining+=6;saveState();renderToday();}});const h=await p.say('#today-habits');ok(/that's 2026's running done, Sam\./.test(h),'New Year\'s Eve after the run: '+h);ok(!/No runs planned yet/.test(await junk(p,'31 Dec, run done')),'nothing more is coming this year, so not "yet"');await p.shot('eve');
    ok(await p.evaluate(()=>_lcT("New Year's Eve long run")==="New Year's Eve long run"&&_lcT('Christmas Eve run')==='Christmas Eve run'&&_lcT('Boxing Day run')==='Boxing Day run'&&_lcT('Long run')==='long run'),'capitals');
    await p.context().close();},
  // 1 January: one card on Today, nothing opens by itself, and it says what happened
  async()=>{for(const [n,o,re] of [['close',{gap:4},/4 km short of [\d,]+\. We'll call that a rounding error/],['far',{gap:192,race:true},/192 km short of [\d,]+\./],['made',{gap:0},/km goal: done\./]]){const p=await open(o);
      await p.at('2027-01-01T09:00:00');const l='1 Jan, '+n;ok(/^Happy New Year, Sam\./.test(await p.say('#today-habits')),l+': '+await p.say('#today-habits'));
      ok(await p.locator('.ny').count()===1&&!(await p.locator('.wr-ban,.wr-again,.nx-card').count()),l+': one New Year card, and only one');ok(!(await p.locator('#wr,.modal-overlay.open,#setup:not([hidden])').count()),l+': something opened by itself');
      const t=await p.say('.ny');ok(re.test(t),l+': '+t.slice(0,200));ok(/0 ?(¦ )?km, same as everyone/.test(t),l+': '+t.slice(0,300));ok(!/No plan\b/.test(await p.say('#today-plan-cell')),l+': "No plan" next to the card that asks');
      if(!(await p.evaluate(()=>_mornOn())))ok(false,l+': the morning card should be there too');else ok(await p.y('#readiness-hero')<await p.y('.ny'),l+': how you feel comes first');
      ok(await p.y('.ny')<await p.y('#today-brief'),l+': the card is buried');await junk(p,l);await wide(p,l);
      if(n==='far')ok(/Manchester Marathon is \d+ weeks away/.test(t),l+': the race isn\'t offered');
      if(n==='close'){await p.at('2027-01-01T14:00:00');await p.shot('newyear');await p.locator('.ny').getByRole('button',{name:'Watch your 2026'}).click();await p.waitForSelector('#wr');ok(await p.evaluate(()=>document.getElementById('wr')!=null),'the story did not open');}
      await p.context().close();}},
  // Pick a distance from the card: the card goes, the goal starts, last week's runs stay, and the odds know last year
  async()=>{const p=await open({gap:4});await p.at('2027-01-01T14:00:00');const was=await p.evaluate(()=>loadRunData().length);await p.locator('.ny .np-pick button').nth(1).click();await p.waitForTimeout(500);
    ok(await p.evaluate(()=>state.yearRunGoal.year===2027),'the 2027 goal did not start');ok(!(await p.locator('.ny').count()),'the card stays after picking');await p.at('2027-01-01T15:00:00');ok(!(await p.locator('.ny').count()),'the card came back');
    ok(await p.evaluate(()=>loadRunData().length)===was,'runs went missing');const w=await p.evaluate(()=>getCalendarWeek(0).days.filter(d=>d.ds<'2027').map(d=>[d.ds,loadRunData().filter(r=>r.date===d.ds).length,(d.runs||d.done||[]).length]));
    const e=await p.evaluate(()=>{const g=getYearGoalProgress(),at=T=>{state.yearRunGoal.targetKm=state.yearRunGoal.startRemaining=T;_cwMemo={};_cdCache={k:'',t:0,v:null};return goalOdds(getYearGoalProgress());};const y=_yearRuns(2026).reduce((a,r)=>a+r.km,0),line=oddsLine(g);return{line,o:[.8,1,1.1,1.4,2].map(k=>at(Math.round(y*k)))};});
    ok(/last twelve months|your best month was \d\d/.test(e.line),'the odds on 1 January: '+e.line);ok(e.o.every((v,i)=>!i||v<=e.o[i-1])&&e.o[0]>=80&&e.o[1]>=60&&e.o[4]<=10,'odds for 80% to 200% of last year: '+e.o);
    await junk(p,'after picking');await p.shot('picked');await p.context().close();},
  // Not now: the two pieces go back where they live, and "Nothing planned" points at them. Later days, and the week that spans both years
  async()=>{const p=await open({gap:4});await p.at('2027-01-03T14:00:00');let t=await p.say('.ny');ok(/km so far/.test(t)&&!/everyone/.test(t),'3 Jan: '+t.slice(0,250));ok(!/left on the year/.test(await junk(p,'3 Jan')),'3 Jan: km left on a year that\'s over');
    await p.evaluate(()=>{showPage('trends');switchTrendsTab('overview');});await p.waitForTimeout(200);ok(!/1?,?\d+ ?¦? ?km so far/.test(await p.say('.ys-card')),'Trends: 2026 "so far", in 2027: '+(await p.say('.ys-card')).slice(0,160));await junk(p,'Trends, 3 Jan');
    await p.evaluate(()=>showPage('today'));await p.locator('.ny').getByRole('button',{name:'Not now'}).click();await p.waitForTimeout(200);ok(!(await p.locator('.ny').count())&&await p.locator('.nx-card').count()===1,'Not now: "What\'s next?" should be further down');ok(!(await p.locator('.wr-ban').count()),'Not now, and the 2026 banner took its place');
    t=await p.say('#today-plan-cell');ok(/Nothing planned/.test(t)&&/What's next\?/.test(t),'the plan box: '+t);await p.locator('#today-plan-cell').getByRole('button',{name:"What's next?"}).click();await p.waitForFunction(()=>{const y=document.querySelector('.nx-card').getBoundingClientRect().top;return y>-20&&y<700;},null,{timeout:5000}).catch(()=>{});const y=await p.evaluate(()=>document.querySelector('.nx-card').getBoundingClientRect().top);ok(y>-20&&y<700,'What\'s next? went to '+y);
    await p.at('2027-01-15T14:00:00');ok(!(await p.locator('.ny').count()),'put away, but back again');await p.context().close();
    const q=await open({gap:4});await q.at('2027-01-14T14:00:00');ok(await q.locator('.ny').count()===1,'14 Jan: still there');await q.at('2027-01-15T14:00:00');ok(!(await q.locator('.ny').count())&&await q.locator('.nx-card').count()===1,'15 Jan: gone by itself');await q.context().close();},
  // Small phone, light, no goal at all, gym only, and a brand-new phone with nothing to look back on
  async()=>{let p=await open({gap:4,w:320,scheme:'light'});await p.at('2027-01-01T14:00:00');await wide(p,'320px');ok(await p.evaluate(()=>[...document.querySelectorAll('.ny h3,.ny button,.ny p')].every(e=>e.scrollWidth<=e.clientWidth+1)),'320px: something is cut off');ok(await p.evaluate(()=>[...document.querySelectorAll('.ny button')].every(e=>e.offsetHeight>=38)),'320px: a button too small to hit');await p.shot('small');
    await p.evaluate(()=>{state.yearRunGoal=null;saveState();renderToday();});let t=await p.say('.ny');ok(/That was 2026/.test(t)&&!/short of|goal: done/.test(t),'no goal: '+t.slice(0,200));await junk(p,'no goal');
    await p.evaluate(()=>{saveRunData([]);renderToday();});t=await p.say('.ny');ok(/gym sessions?/.test(t)&&!/That was 2026 ¦ 0/.test(t),'gym only: '+t.slice(0,200));await junk(p,'gym only');
    await p.evaluate(()=>{saveGymData([]);renderToday();});ok(!(await p.locator('.ny').count()),'nothing to look back on, but a card for it');await p.context().close();},
  ];
  await Promise.all([0,1,2].map(async k=>{for(let i=k;i<jobs.length;i+=3)try{await jobs[i]();}catch(e){ok(false,`job ${i}: ${String(e.message).slice(0,300)}`);}}));
  await b.close();srv.close();console.log(bad?`\n${bad} problem${bad===1?'':'s'}`:'\nall good');process.exit(bad?1:0);})();
