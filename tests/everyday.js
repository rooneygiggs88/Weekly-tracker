// The everyday pages: Today's headline and order, logging a run and landing on how it went, the way into the year's
// numbers, and labels that fit (the long run chart, the last towns of the year). Real taps.
//   node tests/everyday.js        must print "all good"   (--shots DIR saves the screens)
const http=require('http'),fs=require('fs'),path=require('path'),{chromium}=require('playwright');
const file=process.env.PAGE||path.join(__dirname,'..','index.html'),si=process.argv.indexOf('--shots'),shots=si>0?process.argv[si+1]:null;
const srv=http.createServer((q,s)=>{const p=q.url.split('?')[0],f=p==='/'?file:path.join(__dirname,'..',path.normalize(p));fs.readFile(f,(e,d)=>{if(e){s.writeHead(404);return s.end();}s.writeHead(200,{'Content-Type':p==='/'?'text/html':p.endsWith('.woff2')?'font/woff2':'application/octet-stream'});s.end(d);});});
const src=fs.readFileSync(path.join(__dirname,'year-story.js'),'utf8'),seed=src.slice(src.indexOf('function seed(o)'),src.indexOf('// What a card draws'));
let bad=0;const ok=(v,m)=>{if(!v){bad++;console.log('  ✗ '+m);}};
const FULL={garmin:1,gym:1,runs:1,habits:1,goal:1700,to:'2026-12-26'};
(async()=>{await new Promise(r=>srv.listen(0,r));const url=`http://localhost:${srv.address().port}/`,b=await chromium.launch();
  const open=async(at,o)=>{const c=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:shots?2:1,serviceWorkers:'block',colorScheme:'light',reducedMotion:'reduce'});await c.route(/^https?:\/\/(?!localhost)/,r=>r.abort());const p=await c.newPage();p.setDefaultTimeout(9000);p.on('pageerror',e=>ok(false,'error: '+e.message));
    p.at=async t=>{await p.evaluate(()=>window._flushState&&_flushState()).catch(()=>{});await p.clock.setFixedTime(new Date(t));await p.goto(url);await p.waitForTimeout(150);await p.calm();};
    p.calm=()=>p.evaluate(()=>{document.querySelectorAll('.gfx').forEach(e=>e.remove());if(typeof _gfxOn!=='undefined')_gfxOn=null;});
    p.shot=async n=>{if(shots){await p.calm();await p.waitForTimeout(250);await p.screenshot({path:path.join(shots,n+'.png')});}};
    p.y=s=>p.evaluate(s=>{const e=document.querySelector(s);return e&&e.offsetHeight?Math.round(e.getBoundingClientRect().top):null;},s);
    // Log, then Run, from halfway down Today
    p.log=async()=>{await p.evaluate(()=>{showPage('today');scrollTo(0,1500);});await p.locator('#nav-train').click();await p.locator('#train-picker-modal .ql-tile').first().click();await p.waitForTimeout(400);};
    await p.at(at);if(o.garmin)await p.evaluate(()=>saveGarminCfg({...garminCfg(),on:true,url:'https://example.invalid',pw:'x'}));await p.evaluate(`(${seed})(${JSON.stringify(o)})`);await p.evaluate(()=>{_markCelebrated(GM_ERA_KEY);state.wrShut='2026 so far';saveState();});await p.at(at);return p;};
  // Labels in a drawing that run into each other, or off it
  const labels=(p,title)=>p.evaluate(title=>{const c=[...document.querySelectorAll('.page.active .chart-card')].find(c=>(c.querySelector('.chart-card-title')||{}).textContent===title);if(!c)return['no '+title];const s=c.querySelector('svg').getBoundingClientRect(),T=[...c.querySelectorAll('svg text')].map(t=>({s:t.textContent,r:t.getBoundingClientRect()})),out=[];
    T.forEach((a,i)=>{if(a.r.left<s.left-1||a.r.right>s.right+1)out.push(`"${a.s}" off the side`);T.slice(i+1).forEach(b=>{if(a.r.left<b.r.right-.5&&b.r.left<a.r.right-.5&&a.r.top<b.r.bottom-1&&b.r.top<a.r.bottom-1)out.push(`"${a.s}" over "${b.s}"`);});});if(T.length<2)out.push('no labels');return out;},title);
  const jobs=[
  // A run already logged today, nothing planned
  async()=>{const p=await open('2026-12-26T15:00:00',FULL);const say=()=>p.locator('#today-habits').innerText();
    ok(/km done/i.test(await say()),'Today after a run says: '+await say());ok(await p.y('#today-plan-cell')<await p.y('#trophy-banner'),'the trophy is above today\'s run');ok(await p.locator('#today-rings').isVisible()&&await p.locator('#today-avatar-btn').isVisible(),'the top of Today changed');await p.shot('today');
    await p.evaluate(()=>{state.wrShut='';saveState();renderToday();});ok(await p.y('#today-rings')<await p.y('#today-plan-cell')&&await p.y('#today-plan-cell')<await p.y('#year-story'),'the year card is out of place');
    await p.evaluate(()=>{const M=JSON.parse(localStorage.getItem('morning_data_v1'));delete M[dk(today())];saveMorningData(M);renderToday();});ok(await p.y('#today-rings')<await p.y('#year-story'),'no check-in: the year card jumped above the track');
    await p.locator('#today-plan-cell').getByRole('button',{name:'How it went'}).click();await p.waitForTimeout(200);let y=await p.y('#run-after');ok(y!=null&&y>=0&&y<200,'Today\'s debrief should open how it went, not the form: '+y);await p.shot('debrief');
    await p.log();ok(/^log$/i.test((await p.locator('.train-header h1').innerText()).trim()),'the page should be called Log');y=await p.y('#run-after');ok(y>200&&y<400,'how it went starts at '+y);ok(await p.y('#run-km')==null,'the form should be tucked away');await p.shot('log');
    await p.getByRole('button',{name:/Log another run/}).click();ok(await p.y('#run-km')!=null,'Log another run did nothing');await p.locator('#run-more').click();ok(await p.y('#run-km')==null,'a second tap should put it away');
    await p.log();y=await p.evaluate(()=>scrollY);ok(y===0,'Log again from Today, scrolled: '+y);await p.evaluate(()=>scrollTo(0,1200));await p.locator('#nav-trends').click();ok(await p.evaluate(()=>scrollY)===0,'Trends opened part way down');
    // The year's numbers: one tap, and not through the cards
    await p.locator('#nav-trends').click();await p.evaluate(()=>switchTrendsTab('overview'));await p.getByRole('button',{name:'All the numbers →'}).first().click();ok(await p.locator('#year-review-content').isVisible()&&!(await p.locator('#wr').count()),'"All the numbers" should open the review');ok(/Running[\s\S]*Lifting/i.test(await p.locator('#year-review-content').innerText()),'the review is thin');
    await p.evaluate(()=>{document.querySelectorAll('.modal-overlay').forEach(m=>m.classList.remove('open'));switchTrendsTab('running');});for(const w of[390,320]){await p.setViewportSize({width:w,height:844});(await labels(p,'Long run progression')).forEach(m=>ok(false,`long run chart, ${w} wide: ${m}`));}await p.setViewportSize({width:390,height:844});
    if(shots){await p.calm();await p.locator('.chart-card',{hasText:'Long run progression'}).last().screenshot({path:path.join(shots,'longrun.png')});}
    // One year, two and a half years, and a few: the labels always fit
    for(const n of[2,5,11,14,40,130]){await p.evaluate(n=>{const R=[];for(let i=n-1;i>=0;i--)R.push({date:dk(addDays(today(),-7*i-1)),km:12+((i*7)%11),time:'1:30:00',effort:'Long Run',ts:i});saveRunData(R);renderTrends();},n);(await labels(p,'Long run progression')).forEach(m=>ok(false,`${n} long runs: ${m}`));}},
  // Type a run in and save it
  async()=>{const p=await open('2026-12-26T15:00:00',FULL);await p.evaluate(()=>{saveRunData(loadRunData().filter(r=>r.date!==dk(today())));renderToday();});ok(!/km done/i.test(await p.locator('#today-habits').innerText()),'nothing run yet, but Today says so');
    await p.log();{const y=await p.y('#run-km');ok(y>200&&y<520,'nothing logged: the form starts at '+y);}await p.shot('log-empty');await p.locator('#run-km').fill('6.2');await p.locator('#run-time').fill('38:10');await p.locator('#eff-Easy').click();await p.locator('#run-hr').fill('144');await p.getByRole('button',{name:'Save run'}).click();await p.waitForTimeout(200);
    const y=await p.y('#run-after');ok(y!=null&&y>=0&&y<200,'after saving you should land on how it went: '+y);ok(await p.evaluate(()=>loadRunData().some(r=>r.date===dk(today())&&r.km===6.2&&r.hr===144)),'the run was not saved as typed');await p.shot('saved');},
  // A gym session and no plan counts as well; an empty day still gets its empty-day line
  async()=>{const p=await open('2026-12-25T19:00:00',{...FULL,runs:0,to:'2026-12-25'});ok(/Push done|Pull done/i.test(await p.locator('#today-habits').innerText()),'gym done: '+await p.locator('#today-habits').innerText());},
  // The last 50 km: no town cut off, wherever you are on it
  async()=>{const p=await open('2026-12-26T15:00:00',FULL);for(const w of[390,320]){await p.setViewportSize({width:w,height:844});for(let g=2;g<=60;g+=w===390?2:7){const r=await p.evaluate(g=>{const T=1700,cur=getYearGoalProgress().remaining;state.yearRunGoal.startRemaining+=g-cur;renderToday();const z=document.querySelector('.zs');if(!z)return['no strip'];const b=z.getBoundingClientRect(),N=[...z.querySelectorAll('.zs-town span')].map(e=>({s:e.textContent,r:e.getBoundingClientRect(),d:e.nextElementSibling.getBoundingClientRect(),x:parseFloat(e.parentElement.style.left)})),l=z.querySelector('.zs-line').getBoundingClientRect(),out=[];
        N.forEach(q=>{if(q.r.left<b.left||q.r.right>b.right)out.push(`"${q.s}" cut off`);if(Math.abs(q.d.left+q.d.width/2-l.left-l.width*q.x/100)>1.5)out.push(`"${q.s}" dot in the wrong place`);});return out;},g);r.forEach(m=>ok(false,`${g} km to go, ${w} wide: ${m}`));if(w===390&&g===34&&shots){await p.calm();await p.locator('.zs').screenshot({path:path.join(shots,'town.png')});}}}}];
  await Promise.all(jobs.map(j=>j().catch(e=>ok(false,String(e.stack||e.message).split('\n').filter(l=>/Error|waiting|everyday\.js/.test(l)).slice(0,3).join(' ')))));
  await b.close();srv.close();console.log(bad?`${bad} problem${bad===1?'':'s'}`:'all good');process.exitCode=bad?1:0;})();
