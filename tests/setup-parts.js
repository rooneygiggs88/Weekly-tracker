// Set-up's "What's in your app?": every part explained, Reading asked about, and a first step on Today for each one ticked. Real taps.
//   node tests/setup-parts.js      must print "all good"   (--shots DIR saves the screens)
const http=require('http'),fs=require('fs'),path=require('path'),{chromium}=require('playwright');
const file=process.env.PAGE||path.join(__dirname,'..','index.html'),si=process.argv.indexOf('--shots'),shots=si>0?process.argv[si+1]:null,port=20000+Math.floor(Math.random()*20000);
const srv=http.createServer((q,s)=>{const p=q.url.split('?')[0],f=p==='/'?file:path.join(__dirname,'..',path.normalize(p));fs.readFile(f,(e,d)=>{if(e){s.writeHead(404);return s.end();}s.writeHead(200,{'Content-Type':p==='/'?'text/html':p.endsWith('.woff2')?'font/woff2':'application/octet-stream'});s.end(d);});}).listen(port);
let bad=0;const ok=(v,m)=>{if(!v){bad++;console.log('  ✗ '+m);}};
(async()=>{const b=await chromium.launch();
  const open=async(at,dark)=>{const c=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:shots?2:1,serviceWorkers:'block',colorScheme:dark?'dark':'light',reducedMotion:'reduce'});const p=await c.newPage();p.sent=[];await c.route(/^https?:\/\/(?!localhost)/,r=>{p.sent.push(r.request().url());r.abort();});p.setDefaultTimeout(9000);p.on('pageerror',e=>ok(false,'error: '+e.message));p.on('dialog',d=>d.accept());
    p.at=async t=>{await p.evaluate(()=>window._flushState&&_flushState()).catch(()=>{});await p.clock.setFixedTime(new Date(t));await p.goto(`http://localhost:${port}/`);await p.waitForTimeout(150);await p.evaluate(()=>{state.mornPlan=dk(today());});};   // (the morning card has its own test)
    p.tap=(q,t)=>p.locator(q,t?{hasText:t}:undefined).first().click();p.su=()=>p.locator('#setup').innerText();p.go=()=>p.tap('#setup .su-go');p.starts=()=>p.locator('#today-starts').innerText();
    p.shot=async(n,full)=>{if(!shots)return;await p.waitForTimeout(300);if(full)await p.evaluate(()=>{document.getElementById('setup').style.cssText='position:static;height:auto;overflow:visible';});await p.screenshot({path:path.join(shots,n+'.png'),fullPage:!!full});if(full)await p.evaluate(()=>{document.getElementById('setup').style.cssText='';});};
    p.toParts=async()=>{await p.fill('#setup input[type=text]','Sam');await p.go();await p.tap('#setup .su-opt','General fitness');await p.go();await p.go();await p.tap('#setup .su-seg button','1–2');await p.go();};
    p.toEnd=async()=>{for(let i=0;i<4&&!/Your usual week/i.test(await p.su());i++)await p.go();await p.go();for(let i=0;i<4&&await p.evaluate(()=>!!_su);i++)await p.evaluate(()=>{if(_su.plan){document.querySelector('#setup .su-go').click();}else setupClose();});};
    await p.at(at);return p;};
  await Promise.all([
  (async()=>{ // everything ticked, everything read
    const p=await open('2027-01-04T18:00:00');ok(!/Nothing is sent anywhere/.test(await p.su())&&/stays on this phone/.test(await p.su()),'the privacy note: '+await p.su());await p.toParts();
    let t=await p.su();ok(/Reading/.test(t)&&['Gym','Daily habits','Food planner','Weight','Nicotine'].every(k=>t.includes(k)),'parts missing: '+t);await p.shot('s1',true);
    for(const k of['Gym','Daily habits','Reading','Food planner','Weight','Nicotine']){const r=p.locator('#setup .su-part',{hasText:k}).first();await r.locator('.su-how').click();t=await p.locator('#setup .su-info').innerText();ok(/What it adds/i.test(t)&&/What it needs from you/i.test(t)&&t.length>150&&!/undefined/.test(t),k+' not explained: '+t);ok(await p.locator('#setup .su-info').count()===1,'more than one open');
      ok(!(await p.locator('#setup .su-part.on',{hasText:k}).count()),k+' was ticked by reading about it');if(k==='Food planner'){ok(/Form doesn't write one/.test(t),'food should say you bring the plan');await p.shot('s2',true);}if(k==='Reading')await p.shot('s2b',true);
      await r.locator('.su-opt').click();ok(await p.locator('#setup .su-part.on',{hasText:k}).count()===1,k+" won't tick");}
    await p.go();ok(/Pick your habits/i.test(await p.su())&&!/Read 10 minutes/.test(await p.su()),'a reading tick next to Reading');await p.tap('#setup .su-chip','Meditate');await p.go();
    t=await p.su();ok(/Books in 2027/i.test(t)&&/12/.test(t)&&/About 14 pages a night/.test(t),'the reading step: '+t);await p.shot('s3',true);
    await p.tap('#setup .su-opt','lunch');ok(/pages a day/.test(await p.su())&&/Days a week/i.test(await p.su()),'lunch is a day thing');for(let i=0;i<2;i++)await p.tap('#setup .bk-step button >> nth=0');ok(/About 12 pages a day/.test(await p.su()),'10 books: '+await p.su());
    await p.toEnd();ok(await p.evaluate(()=>booksOn()&&state.books.target===10&&state.books.when==='lunch'&&state.app.mods.books===undefined&&['gym','habits','meals','nicotine','body'].every(modOn)),'answers not saved: '+await p.evaluate(()=>JSON.stringify([state.books,state.app])));
    ok(/Pick your first book/i.test(await p.locator('#today-book').innerText()),'no way to add a book');t=await p.starts();ok(['Food planner','Weight','Nicotine','Weather'].every(k=>t.includes(k))&&!/Heart-rate/.test(t),'first steps: '+t);
    if(shots){await p.locator('#today-starts').evaluate(e=>window.scrollTo(0,e.getBoundingClientRect().top+scrollY-110));await p.shot('s4');}
    await p.tap('#today-starts button','meal plan');t=await p.locator('#session-detail-content').innerText();ok(/doesn't write the meal plan/.test(t)&&/1\. Copy the message for that chat/.test(t),'the meal sheet: '+t);await p.shot('s5');await p.evaluate(()=>closeModal('session-detail-modal'));
    await p.tap('#today-starts button','weigh-in');await p.fill('#health-weight-input','72').catch(()=>{});await p.evaluate(()=>{const d=loadHealthData();if(!d.length){d.push({date:dk(today()),weight:72,ts:1});saveHealthData(d);}closeModal('health-modal');renderToday();});ok(!/Weight/.test(await p.starts())&&/Nicotine/.test(await p.starts()),'done steps should go: '+await p.starts());
    ok(!p.sent.length,'something went online unasked: '+p.sent);
    await p.tap('#today-starts button','Not now');ok(!(await p.starts()),'"not now" kept it');await p.at('2027-01-05T09:00:00');ok(!(await p.starts()),'it came back');
    // Set-up again: filled in from what's there; unticking Reading hides it and keeps the books
    await p.evaluate(()=>{state.books.list.push({id:'a',title:'Kept',pages:300,page:20,start:'2027-01-04',by:'2027-02-04',rate:14,y:2027});openSetup(true);_su.i=_suSteps().findIndex(x=>x[0]==='parts');setupRender();});ok(await p.locator('#setup .su-part.on').count()===6,'set-up again should show all six on');
    await p.locator('#setup .su-part',{hasText:'Reading'}).locator('.su-opt').click();await p.toEnd();ok(await p.evaluate(()=>!booksOn()&&state.books.list.length===1&&state.books.target===10),'reading should hide and keep its books');
    // Reading's own sheet explains it too
    await p.evaluate(()=>{delete state.books;applyAppMods();openAppSettings();});await p.tap('#session-detail-content .su-opt','Reading');ok(/What it adds/i.test(await p.locator('#session-detail-content').innerText()),'no explanation from Settings');await p.shot('s6');await p.context().close();})(),
  (async()=>{ // nothing ticked: running only, and nothing else turns up
    const p=await open('2027-06-10T09:00:00',true);await p.toParts();await p.shot('s7',true);await p.toEnd();ok(await p.evaluate(()=>!state.books&&!booksOn()&&['gym','habits','meals','nicotine','body'].every(k=>!modOn(k))),'parts on without being ticked');
    const t=await p.starts();ok(/Weather/.test(t)&&!/Food|Weight|Nicotine/.test(t),'running only: '+t);ok(!(await p.locator('#today-book').innerText()),'a book card nobody asked for');await p.context().close();})(),
  (async()=>{ // a silly number says so; a phone from before set-up never sees the card
    const p=await open('2027-10-10T09:00:00');await p.toParts();await p.locator('#setup .su-part',{hasText:'Reading'}).locator('.su-opt').click();await p.go();ok(/Books in 2027/i.test(await p.su())&&/\n3\n/.test(await p.su()),'October should suggest 3: '+await p.su());for(let i=0;i<9;i++)await p.tap('#setup .bk-step button >> nth=1');ok(/a lot to keep up/.test(await p.su()),'12 from October: '+await p.su());
    await p.evaluate(()=>{delete state.app;_su=null;document.getElementById('setup').hidden=true;renderStarts();});ok(!(await p.starts()),'first steps on an old phone');await p.context().close();})()
  ].map(x=>x.catch(e=>ok(false,String(e.message).split('\n').slice(0,3).join(' ')))));
  await b.close();srv.close();console.log(bad?`${bad} problem${bad===1?'':'s'}`:'all good');process.exitCode=bad?1:0;
})();
