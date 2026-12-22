// Rough mornings on a race plan: a low check-in eases the day, says why, and offers it back.
//   node tests/rough.js            must print "all good"
//   node tests/rough.js --shots DIR   also saves the cards as pictures
const http=require('http'),fs=require('fs'),path=require('path'),{chromium}=require('playwright');
const root=path.join(__dirname,'..'),port=9600+Math.floor(Math.random()*200),shots=process.argv.includes('--shots')&&process.argv[process.argv.indexOf('--shots')+1];
const srv=http.createServer((q,s)=>{let p=q.url.split('?')[0];if(p==='/')p='/index.html';fs.readFile(root+p,(e,d)=>{if(e){s.writeHead(404);return s.end();}s.writeHead(200,{'Content-Type':{'.html':'text/html','.js':'text/javascript','.woff2':'font/woff2'}[path.extname(p)]||'application/octet-stream'});s.end(d);});}).listen(port);
let bad=0;const say=[],ok=(v,m)=>{if(!v){bad++;console.log('  ✗ '+m);}};
const ill={feel:1,sleep:40,tags:['ill']},flat={feel:1,sleep:42,tags:[]};
(async()=>{
  const b=await chromium.launch();
  const open=async()=>{const c=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'block',colorScheme:'dark',deviceScaleFactor:shots?2:1});await c.route(/^https?:\/\/(?!localhost)/,r=>r.abort());const p=await c.newPage(),x={p,errs:[]};
    p.on('pageerror',e=>x.errs.push(e.message));
    x.at=async(d,h='06:30')=>{await p.clock.setFixedTime(new Date(`${d}T${h}:00`));await p.reload();await p.waitForTimeout(80);await p.evaluate(()=>renderToday());};
    x.morning=(m,ds)=>p.evaluate(([m,ds])=>{const d=loadMorningData();for(let i=1;i<20;i++){const k=_dsAgo(i);d[k]=d[k]||{sleep:80,feel:4,tags:[]};}d[ds||dk(today())]=m;saveMorningData(d);_resetPlanMemos();renderToday();},[m,ds]);
    x.look=()=>p.evaluate(()=>{const w=getCalendarWeek(0);renderToday();return{days:w.days.flatMap(d=>d.planned.map(s=>({ds:d.ds,i:d.i,type:s.type,title:s.title,km:s.km,why:s.why,kind:s.tq&&s.tq.kind}))),card:document.getElementById('today-plan-cell').innerText,plan:document.getElementById('plan-cal-wrap').innerText,rough:state.rough||null,rk:(computeReadiness().state||{}).key};});
    x.log=(to)=>p.evaluate(to=>{const R=loadRunData();getCalendarWeek(0).days.filter(d=>d.ds<to).forEach(d=>d.planned.forEach(s=>R.push({date:d.ds,km:s.km,time:fmtDurationFromSecs(Math.round(s.km*(s.type==='Tempo'?320:380))),effort:s.type==='Long'?'Long Run':s.type==='Tempo'?'Tempo':'Easy',note:'',ts:1,loggedAt:+new Date(d.ds+'T09:00')})));saveRunData(R);_flushState();},to);
    x.shot=async n=>{if(shots)await p.locator('#today-plan-cell').screenshot({path:path.join(shots,n+'.png')});};
    await p.clock.setFixedTime(new Date('2027-01-04T06:30:00'));await p.goto(`http://localhost:${port}/index.html`);await p.waitForTimeout(120);
    await p.evaluate(()=>{openSetup();Object.assign(_su,{name:'Test',hr:false,goal:'faster',runsWk:4,best:''});Object.assign(_su.now,{runs:3,km:'36',longest:'14',dist:'Half',time:'1:51:00'});state.race={name:'Spring Half',date:'2027-04-25',km:21.1,goalTime:'1:46:00',priority:'A'};setupFinish();setupClose();});
    // Three weeks as planned, then the Monday of a build week with a hard session in it
    for(const m of['2027-01-11','2027-01-18','2027-01-25','2027-02-01','2027-02-08']){await x.log(m);await x.at(m);}
    return x;};
  const hard=L=>L.days.find(d=>d.type==='Tempo'),long=L=>L.days.find(d=>d.type==='Long');
  // 1. Ill on a hard day: eased, explained, offered back, and remembered in the week
  {const x=await open(),w=await x.look(),t=hard(w);ok(t,'no hard session this week');
    await x.log(t.ds);await x.at(t.ds);const plan=hard(await x.look());ok(plan&&plan.ds===t.ds,`the session should still be on ${t.ds}`);
    await x.morning(ill);let L=await x.look(),now=L.days.find(d=>d.ds===t.ds);
    ok(L.rk==='recover',`readiness ${L.rk}`);ok(/Today has changed/i.test(L.card)&&/You said you're ill, so today is/.test(L.card),`card: ${L.card.slice(0,300)}`);ok(/fever/.test(L.card),'should mention a fever');ok(/Keep it normal/.test(L.card),'no way back');
    ok(!now||now.type==='Easy'&&now.km<=5&&now.km<plan.km,`today is ${JSON.stringify(now)}`);ok(!/Why today/.test(L.card),'the reason is said twice');ok(/What changed this week/i.test(L.plan)&&/because you were ill/.test(L.plan),'the week should say what changed');await x.shot('rough-ill');
    const was=await x.p.evaluate(()=>getCalendarWeek(0).coach.rough);
    await x.p.evaluate(()=>setRough('normal'));L=await x.look();now=L.days.find(d=>d.ds===t.ds);
    ok(now&&now.type==='Tempo'&&now.title===plan.title&&now.km===plan.km,`keep it normal gave ${JSON.stringify(now)}`);ok(/Today is as planned/i.test(L.card)&&/you've kept/.test(L.card),'the card should say it was kept');ok(!/What changed this week/i.test(L.plan),'nothing changed now');ok(!/Run it all easy|Swap it for rest/.test(L.card),'it still argues');await x.shot('rough-normal');
    await x.at(t.ds,'12:00');L=await x.look();ok(L.days.find(d=>d.ds===t.ds).type==='Tempo','the choice was forgotten');
    await x.p.evaluate(()=>setRough('easy'));L=await x.look();ok((L.days.find(d=>d.ds===t.ds)||{type:'Easy'}).type==='Easy','easy again');
    // The day after, feeling fine: the moved session is where it said, and the week still says why
    if(L.days.find(d=>d.ds===t.ds))await x.p.evaluate(ds=>{const s=getCalendarWeek(0).days.find(d=>d.ds===ds).planned[0],R=loadRunData();R.push({date:ds,km:s.km,time:'50:00',effort:'Easy',note:'',ts:1,loggedAt:+new Date(ds+'T09:00')});saveRunData(R);_flushState();},t.ds);
    const nx=new Date(+new Date(t.ds+'T12:00')+864e5).toISOString().slice(0,10);await x.at(nx);await x.morning({feel:4,sleep:85,tags:[]});L=await x.look();
    ok(/What changed this week/i.test(L.plan),'the reason was gone the next day');
    if(was.to!=null)ok(L.days.some(d=>d.i===was.to&&d.type==='Tempo'),`it said ${was.to}, the week has ${L.days.filter(d=>d.type==='Tempo').map(d=>d.i)}`);
    ok(!x.errs.length,'errors '+x.errs);console.log(`ill on a hard day: ${plan.title} ${was.to!=null?'moves to day '+was.to:'dropped'}`);}
  // 2. Flat on the long-run day, and on an easy day
  {const x=await open(),w=await x.look(),l=long(w);await x.log(l.ds);await x.at(l.ds);await x.morning(flat);let L=await x.look();
    ok(L.rk==='recover'||L.rk==='pace',`readiness ${L.rk}`);
    if(L.rk==='recover'){ok(/instead of the long run/.test(L.card)&&/repeats that distance/.test(L.card),`card: ${L.card.slice(0,400)}`);ok(/Keep it normal/.test(L.card),'no way back');}
    await x.shot('rough-long');await x.p.evaluate(()=>setRough('normal'));L=await x.look();ok((long(L)||{}).ds===l.ds,'long run should be back');ok(!x.errs.length,'errors '+x.errs);console.log(`flat on the long-run day: ${L.rk}`);}
  {const x=await open(),w=await x.look(),e=w.days.find(d=>d.type==='Easy');await x.log(e.ds);await x.at(e.ds);await x.morning(ill);const L=await x.look();
    const n=L.days.find(d=>d.ds===e.ds);ok(n?n.km<e.km&&/shorter and very gentle/.test(n.why):/Today has changed/i.test(L.card)&&/a rest day instead of the easy run/.test(L.card),`an easy day: ${JSON.stringify(n)} ${L.card.slice(0,250)}`);ok(/fever/.test(L.card),'ill on an easy day should say rest with a fever');await x.shot('rough-easy');
    await x.p.evaluate(()=>{const d=loadMorningData();d[dk(today())]={feel:4,sleep:85,tags:[]};saveMorningData(d);_resetPlanMemos();});ok(!/fever/.test((await x.look()).card),'fine again');ok(!x.errs.length,'errors '+x.errs);console.log('ill on an easy day');}
  await b.close();srv.close();console.log(bad?`${bad} problem${bad===1?'':'s'}`:'all good');process.exitCode=bad?1:0;
})();
