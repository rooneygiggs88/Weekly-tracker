// A new trophy: from the banner on Today to reading what earned it, and where to find it for a month after. Real taps.
//   node tests/trophies.js      must print "all good"   (--shots DIR saves the screens)
const http=require('http'),fs=require('fs'),path=require('path'),{chromium}=require('playwright');
const file=process.env.PAGE||path.join(__dirname,'..','index.html'),si=process.argv.indexOf('--shots'),shots=si>0?process.argv[si+1]:null,port=20000+Math.floor(Math.random()*20000);
const srv=http.createServer((q,s)=>{const p=q.url.split('?')[0],f=p==='/'?file:path.join(__dirname,'..',path.normalize(p));fs.readFile(f,(e,d)=>{if(e){s.writeHead(404);return s.end();}s.writeHead(200,{'Content-Type':p==='/'?'text/html':p.endsWith('.woff2')?'font/woff2':'application/octet-stream'});s.end(d);});}).listen(port);
const seed=/function seed\(\)\{[\s\S]*?\n\}/.exec(fs.readFileSync(path.join(__dirname,'new-goal.js'),'utf8'))[0];
let bad=0;const ok=(v,m)=>{if(!v){bad++;console.log('  ✗ '+m);}};
(async()=>{const b=await chromium.launch();
  const open=async(at,dark)=>{const c=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:shots?2:1,serviceWorkers:'block',colorScheme:dark?'dark':'light',reducedMotion:'reduce'});await c.route(/^https?:\/\/(?!localhost)/,r=>r.abort());const p=await c.newPage();p.setDefaultTimeout(9000);p.on('pageerror',e=>ok(false,'error: '+e.message));p.on('dialog',d=>d.accept());
    p.at=async t=>{await p.evaluate(()=>window._flushState&&_flushState()).catch(()=>{});await p.clock.setFixedTime(new Date(t));await p.goto(`http://localhost:${port}/`);await p.waitForTimeout(150);};
    p.tap=(q,t)=>p.locator(q,t?{hasText:t}:undefined).first().click();p.cab=()=>p.locator('#trophy-cabinet').innerText();p.me=()=>p.evaluate(()=>{showPage('me');meSetTab('overview');});
    p.shot=async(n,q)=>{if(!shots)return;await p.waitForTimeout(900);if(q)await p.locator(q).evaluate(e=>window.scrollTo(0,e.getBoundingClientRect().top+scrollY-60));await p.screenshot({path:path.join(shots,n+'.png')});};
    await p.at(at);await p.evaluate('('+seed+')()');await p.evaluate(()=>{localStorage.removeItem('trophies_seen_v1');delete state.trophyNew;_flushState();});await p.at(at);return p;};
  await Promise.all([
  (async()=>{ // two won by one run
    const p=await open('2026-12-24T16:20:00',true);await p.evaluate(()=>getNewTrophies());const had=await p.evaluate(()=>getTrophies().filter(t=>t.earned).map(t=>t.id));
    await p.at('2026-12-25T10:30:00');await p.evaluate(()=>{const d=loadRunData();d.push({date:'2026-12-25',km:5.2,time:'21:30',type:'Easy',name:'Parkrun',ts:new Date('2026-12-25T09:00:00').getTime()});saveRunData(d);renderToday();});
    const nw=await p.evaluate(()=>getNewTrophies().map(t=>[t.id,t.name,t.desc]));ok(nw.length>=2&&nw.some(x=>x[0]==='xmas')&&!nw.some(x=>had.includes(x[0])),'what was won: '+JSON.stringify(nw));
    ok(/New trophy/i.test(await p.locator('#trophy-banner').innerText()),'no banner');await p.shot('t1','#trophy-banner');
    // Passing through Me doesn't use it up
    await p.me();ok(/Christmas Day run/.test(await p.cab()),'not at the top on Me');await p.evaluate(()=>showPage('today'));ok(/New trophy/i.test(await p.locator('#trophy-banner').innerText()),'passing through Me lost the banner');
    const top=await p.locator('#trophy-banner .tb-text b').innerText();await p.tap('#trophy-banner button');await p.waitForTimeout(300);ok((await p.locator('#trophy-cabinet .tr-t b').first().innerText()).toLowerCase().includes(top.toLowerCase()),'the banner\'s one isn\'t the first: '+top);let t=await p.cab();ok(nw.every(x=>t.includes(x[1])&&t.includes(x[2]))&&/Your latest/i.test(t)&&/Fri,? 25 Dec: Parkrun, 5\.2 km in 21:30/.test(t)&&!/Next up/i.test(t)&&!/undefined|NaN/.test(t),'the new ones, readable: '+t);
    ok((await p.locator('#trophy-cabinet .tr-row').first().innerText()).match(/New/),'the newest should be first and marked');await p.waitForFunction(()=>{const y=document.getElementById('trophy-cabinet').getBoundingClientRect().top;return y>=10&&y<120;},null,{timeout:4000,polling:100}).catch(async()=>ok(false,'should land on the cabinet, clear of the top: '+await p.evaluate(()=>document.getElementById('trophy-cabinet').getBoundingClientRect().top)));await p.shot('t2');
    await p.tap('#trophy-cabinet .tr-row','Christmas');t=await p.locator('#session-detail-content').innerText();ok(/Christmas Day run/i.test(t)&&/Run on 25 December/.test(t)&&/Parkrun/.test(t),'the trophy itself: '+t);await p.shot('t3');await p.evaluate(()=>closeModal('session-detail-modal'));
    await p.evaluate(()=>showPage('today'));ok(!(await p.locator('#trophy-banner').innerText()),'the banner stayed');
    await p.me();await p.tap('#trophy-cabinet .tc-chip','All');t=await p.cab();ok(/Next up/i.test(t)&&/Earned/i.test(t),'the whole cabinet: '+t);await p.shot('t4','#trophy-cabinet');await p.locator('#trophy-cabinet .tc-medal').first().click();ok(await p.locator('#session-detail-content .tr-one').isVisible(),'a medal should open');await p.evaluate(()=>closeModal('session-detail-modal'));
    await p.tap('#trophy-cabinet button','See all');await p.locator('#trophy-cabinet .tc-medal.locked').first().click();ok(!/Earned|undefined|NaN/.test(await p.locator('.tr-one').innerText()),'one still to win: '+await p.locator('.tr-one').innerText());await p.evaluate(()=>closeModal('session-detail-modal'));
    // Still there days later, gone after a month
    await p.at('2027-01-10T10:00:00');await p.me();if(await p.locator('#trophy-cabinet .tc-chip',{hasText:/^New/}).count()){await p.tap('#trophy-cabinet .tc-chip','New');ok(/Christmas/.test(await p.cab()),'gone after two weeks');}else ok(false,'no New after two weeks');
    await p.at('2027-02-20T10:00:00');await p.me();ok(!/Christmas Day run/.test(await p.cab())||!/Your latest/i.test(await p.cab()),'still new after two months');await p.context().close();})(),
  (async()=>{ // won, but by an old run typed in late: still New, still says when
    const p=await open('2026-12-24T16:20:00');await p.evaluate(()=>{getNewTrophies();const d=loadRunData();d.push({date:'2025-01-01',km:6,time:'36:00',type:'Easy',ts:1735722000000});saveRunData(d);renderToday();});
    await p.tap('#trophy-banner button');await p.at('2026-12-28T09:00:00');await p.me();await p.tap('#trophy-cabinet .tc-chip','New');ok(/New Year's Day run/.test(await p.cab())&&/1 Jan 2025: 6 km/.test(await p.cab()),'an old run: '+await p.cab());await p.context().close();})()
  ].map(x=>x.catch(e=>ok(false,String(e.stack||e.message).split('\n').filter(l=>/Error|waiting|trophies\.js/.test(l)).slice(0,4).join(' ')))));
  await b.close();srv.close();console.log(bad?`${bad} problem${bad===1?'':'s'}`:'all good');process.exitCode=bad?1:0;
})();
