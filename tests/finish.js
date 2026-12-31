// The year goal's last run: the fireworks, then the picture to share (every race on the road to John o' Groats), also when
// it's logged after midnight, once only. And a week with no plan and no gym asked for never says "Behind".
//   node tests/finish.js          must print "all good"   (--shots DIR saves the picture)
const http=require('http'),fs=require('fs'),path=require('path'),{chromium}=require('playwright');
const {seed}=require('./moments.js');
const root=path.join(__dirname,'..'),file=process.env.PAGE||path.join(root,'index.html'),si=process.argv.indexOf('--shots'),shots=si>0?process.argv[si+1]:null;
const srv=http.createServer((q,s)=>{const p=q.url.split('?')[0],f=p==='/'?file:path.join(root,path.normalize(p));fs.readFile(f,(e,d)=>{if(e){s.writeHead(404);return s.end();}s.writeHead(200,{'Content-Type':p==='/'?'text/html':p.endsWith('.woff2')?'font/woff2':'application/octet-stream'});s.end(d);});});
let bad=0;const ok=(v,m)=>{if(!v){bad++;console.log('  ✗ '+m);}};
(async()=>{await new Promise(r=>srv.listen(0,r));const url=`http://localhost:${srv.address().port}/`,b=await chromium.launch();
  const open=async(calm,races=12)=>{const c=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'block',colorScheme:'dark',reducedMotion:calm?'reduce':'no-preference',acceptDownloads:true});await c.route(/^https?:\/\/(?!localhost)/,r=>r.abort());
    const p=await c.newPage();p.setDefaultTimeout(8000);p.on('pageerror',e=>ok(false,'page error: '+e.message));
    p.at=async t=>{await p.evaluate(()=>window._flushState&&_flushState()).catch(()=>{});await p.clock.setFixedTime(new Date(t));await p.goto(url);await p.waitForTimeout(300);};
    p.log=km=>p.evaluate(km=>{saveRunData([...loadRunData(),{date:'2026-12-31',km,time:'1:10:00',effort:'Easy',hr:140,ts:+new Date('2026-12-31T09:30'),loggedAt:Date.now()}]);renderToday();},km);
    p.fx=()=>p.evaluate(()=>[...document.querySelectorAll('.gfx')].map(e=>e.className).join());
    p.card=()=>p.waitForFunction(()=>_wr&&!_wr.busy&&_wr.pen&&_wr.list[0].k==='finish',null,{timeout:6000}).then(()=>p.evaluate(()=>_wr.pen.log.map(l=>({s:l.s,l:l.l,r:l.r,t:l.t,b:l.b})))).catch(()=>null);
    await p.at('2026-12-30T19:00:00');await p.evaluate(`(${seed})(${JSON.stringify({garmin:0,gym:1,runs:1,habits:1,goal:1610,to:'2026-12-30'})})`);
    await p.evaluate(races=>{_markCelebrated(GM_ERA_KEY);state.userName='Sam';state.wrShut='2026 so far';state.planMode='coach';const R=loadRunData().filter(r=>r.date<='2026-12-30');R.forEach((r,i)=>{r.loggedAt=1;if(r.effort==='Race')r.effort='Easy';});
      const step=Math.floor(R.length/(races+1));for(let i=1;i<=races;i++)Object.assign(R[i*step],{effort:'Race',note:i===1?'mk spring half marathon':i===2?'Run of the hills 10k':`Town ${i} Race`});saveRunData(R);
      state.yearRunGoal={year:2026,targetKm:1610,startRemaining:12,startedAt:Date.now()-6e4,runsPerWeek:5,capMode:'stretch'};state.goalSeen={n:28,hund:15,fin:false,u:25};state.gymSet=true;state.builtinTargets={gym:0};saveState();_flushState();},races);
    return p;};
  const jobs=[
  async()=>{const p=await open(false);await p.at('2026-12-31T11:00:00');await p.log(12.02);await p.waitForTimeout(900);ok(/gfx-finish/.test(await p.fx()),'no fireworks: '+await p.fx());ok(!(await p.evaluate(()=>!!_wr)),'the picture came up over the fireworks');
    await p.locator('.gfx-share').click();const L=await p.card();ok(L,'no picture after the fireworks');if(!L)return;const say=L.map(l=>l.s).join(' | ');
    ok(/^1,000 \| miles in 2026\./.test(say)&&/MK Spring Half \|/.test(say)&&/Run of the Hills 10K/.test(say)&&(say.match(/Town \d+ Race/g)||[]).length===10&&/Land's End/.test(say)&&/John o' Groats/.test(say),'the picture says: '+say);ok(!/Sam/.test(say)&&!/undefined|NaN/.test(say),'the picture says: '+say);
    L.forEach((l,i)=>{ok(l.l>=17&&l.r<=373,'off the side: '+l.s);L.slice(i+1).forEach(q=>ok(!(l.l<q.r-1&&q.l<l.r-1&&l.t<q.b-1&&q.t<l.b-1),`"${l.s}" over "${q.s}"`));});
    const [d]=await Promise.all([p.waitForEvent('download'),p.locator('.wr-lk',{hasText:'Share'}).click()]);ok(d.suggestedFilename()==='finish.png','shared '+d.suggestedFilename());if(shots)await d.saveAs(path.join(shots,'finish.png'));
    await p.waitForTimeout(700);await p.locator('.wr-go').click();ok(!(await p.evaluate(()=>!!_wr)),"Done doesn't close it");
    await p.at('2026-12-31T12:00:00');await p.waitForTimeout(900);ok(!(await p.fx())&&!(await p.evaluate(()=>!!_wr)),'it played twice');
    await p.getByRole('button',{name:'Your picture to share'}).click();ok(await p.card(),'no way back to the picture');await p.locator('.wr-go').click();
    await p.at('2027-01-01T09:00:00');await p.waitForTimeout(900);ok(!(await p.fx())&&!(await p.evaluate(()=>!!_wr)),'it played again in January');await p.locator('.ny-pic').click();ok(await p.card(),'no picture from the New Year card');
    const h=await p.evaluate(()=>getWeekRing());ok(h.label==='On track'&&/km<?.*this week/.test(h.line)&&!/Gym/.test(h.line),'no goal, no gym asked for: '+JSON.stringify(h));await p.context().close();},
  async()=>{const p=await open(false,0);await p.at('2027-01-01T00:20:00');await p.log(12.02);await p.waitForTimeout(900);ok(/gfx-finish/.test(await p.fx()),'logged after midnight: no fireworks');await p.locator('.gfx-share').click();ok(await p.card(),'after midnight, no races: no picture');await p.context().close();},
  async()=>{const p=await open(true,3);await p.at('2026-12-31T11:00:00');await p.log(12.02);ok(await p.card(),'reduced motion: no picture');await p.context().close();},
  async()=>{const p=await open(false);await p.at('2026-12-31T11:00:00');await p.log(11.97);await p.waitForTimeout(1500);ok(!/gfx-finish|gfx-stage/.test(await p.fx())&&!(await p.evaluate(()=>!!_wr)),'1 km short, but: '+await p.fx());ok(!(await p.locator('.ny-pic,#year-goal-wrap .su-pill',{hasText:'picture'}).count()),'a finish picture before the finish');await p.context().close();}];
  await Promise.all(jobs.map(f=>f().catch(e=>ok(false,String(e.message).split('\n')[0]))));
  await b.close();srv.close();console.log(bad?`${bad} problem${bad===1?'':'s'}`:'all good');process.exitCode=bad?1:0;
})();
