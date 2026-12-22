// The pace engine: where paces come from, when they move, and what a rough morning does.
//   node tests/paces.js            must print "all good"
//   node tests/paces.js --print    and say what each case gave
// Needs Playwright with Chromium.
const {chromium}=require('playwright');const http=require('http'),fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..'),print=process.argv.includes('--print'),port=9900+Math.floor(Math.random()*90);
const srv=http.createServer((q,s)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p.endsWith('/'))p+='index.html';
  fs.readFile(path.join(root,p),(e,d)=>{if(e){s.writeHead(404);return s.end();}s.writeHead(200,{'Content-Type':{'.html':'text/html','.js':'text/javascript','.woff2':'font/woff2'}[path.extname(p)]||'application/octet-stream'});s.end(d);});}).listen(port);
let bad=0;
function setUp(o){
  openSetup();Object.assign(_su,{name:'Test',hr:!!o.hr,goal:o.goal||'race',runsWk:o.runs||3,best:o.best||''});
  Object.assign(_su.now,{runs:o.now?o.now[0]:3,km:o.now?o.now[1]||'':20,longest:o.now?o.now[2]||'':9});
  if(o.recent){_su.now.dist=o.recent[0];_su.now.time=o.recent[1];}
  const r=o.race||['Spring Half','2027-04-18',21.1];
  state.race={name:r[0],date:r[1],km:r[2],goalTime:r[3]||'',priority:'A'};
  setupFinish();const page=document.getElementById('setup').innerText;setupClose();return page;
}
// Runs what the plan says from one day to another. how: {q: s/km off the target in hard sessions, skip: share missed, hr}
function train({from,to,how}){
  const w=[getCalendarWeek(0),getCalendarWeek(1)].filter(Boolean),runs=loadRunData();
  w.flatMap(x=>x.days).filter(d=>d.ds>=from&&d.ds<to).forEach(d=>d.planned.forEach(s=>{
    window.__n=+localStorage.__n||0;localStorage.__n=__n+1;if(how.skip&&(__n%2)<how.skip*2)return;
    const hard=['Tempo','Intervals'].includes(s.type),spk=hard?(getRunTargetSpk(s.type)||330)+(how.q||0):how.easy||400,sec=Math.round(s.km*spk);
    runs.push({date:d.ds,km:s.km,time:fmtDurationFromSecs(sec),note:'',effort:{Long:'Long Run',Tempo:'Tempo',Intervals:'Intervals'}[s.type]||'Easy',ts:+new Date(d.ds+'T07:00'),loggedAt:+new Date(d.ds+'T09:00')});}));
  saveRunData(runs);_flushState();
}
(async()=>{
  const b=await chromium.launch(),out=[];
  const T=(name,fn)=>[name,fn];
  const open=async(name,day,set)=>{
    const c=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});await c.route(/^https?:\/\/(?!localhost)/,r=>r.abort());
    const p=await c.newPage(),x={p,say:[name],errs:[]};p.on('pageerror',e=>x.errs.push(e.message));
    x.at=async d=>{x.day=d;await p.clock.setFixedTime(new Date(d+'T07:30:00'));await p.reload();await p.waitForTimeout(80);await p.evaluate(()=>renderToday());};
    x.ok=(v,m)=>{if(!v){bad++;x.say.push('  ✗ '+m);}};x.pace=()=>p.evaluate(()=>state.pace||null);x.log=(...a)=>print&&x.say.push('  '+a.map(v=>typeof v==='string'?v:JSON.stringify(v)).join(' '));
    x.run=(d,km,time,effort,o)=>p.evaluate(([d,km,time,effort,o])=>{const r=loadRunData();r.push({date:d,km,time,effort,note:'',ts:+new Date(d+'T07:00'),loggedAt:+new Date(d+'T09:00'),...(o||{})});saveRunData(r);_flushState();},[d,km,time,effort,o]);
    // train to a date, a Monday and a Thursday at a time; the score each time it's looked at
    x.train=async(to,how)=>{const seen=[];while(x.day<to){const t=new Date(x.day+'T12:00:00'),n=new Date(+t+(t.getDay()===1?3:t.getDay()===4?4:(8-t.getDay())%7||7)*864e5).toISOString().slice(0,10);
      await p.evaluate(train,{from:x.day,to:n,how});await x.at(n);const q=await x.pace();if(q&&(!seen.length||seen[seen.length-1][1]!==q.v))seen.push([n,q.v]);}return seen;};
    await p.clock.setFixedTime(new Date(day+'T07:30:00'));await p.goto(`http://localhost:${port}/index.html`);await p.waitForTimeout(150);x.day=day;
    if(set)x.page=await p.evaluate(setUp,set);
    return x;};
  const near=(a,b,t)=>Math.abs(a-b)<=(t||0.15);
  const cases=[
   T('set-up race time',async n=>{const x=await open(n,'2027-01-04',{recent:['10K','54:00'],race:['Half','2027-04-18',21.1,'1:58:00']});const q=await x.pace();
     x.ok(q&&q.kind==='setup'&&near(q.v,36.5,0.3),`10K in 54:00 gave ${JSON.stringify(q)}`);x.ok(/YOUR PACES/i.test(x.page)&&/Tempo/.test(x.page)&&/54:00/.test(x.page),'the plan page has no paces');
     x.ok(/On today's fitness you'd run about/.test(x.page),'the plan page says nothing about the goal');x.log(q,x.page.match(/YOUR GOAL[\s\S]*?YOUR FIRST/i)[0].replace(/\n+/g,' | '));
     const wk=await x.p.evaluate(()=>[0,1,2,3,4,5,6].flatMap(i=>getCalendarWeek(i).days.flatMap(d=>d.planned.filter(s=>s.type==='Tempo'&&s.title!=='5K test').map(s=>s.desc))));x.ok(wk.length&&wk.every(d=>/\d:\d\d\/km/.test(d)),'tempo sessions have no pace: '+wk[0]);x.log(wk[0]);return x;}),
   T('nothing known, then easy runs',async n=>{const x=await open(n,'2027-01-04',{});x.ok(!(await x.pace()),'paces out of nowhere');x.ok(/go by how it feels/.test(x.page),'the plan page should say go by feel');
     await x.run('2027-01-04',4,'26:40','Easy');await x.run('2027-01-06',4,'26:40','Easy');await x.at('2027-01-07');x.ok(!(await x.pace()),'two easy runs are too few');
     await x.run('2027-01-07',4,'26:40','Easy');await x.at('2027-01-08');const q=await x.pace();x.ok(q&&q.kind==='easy',`easy runs gave ${JSON.stringify(q)}`);
     const e=await x.p.evaluate(()=>[_paceAtPct(paceModel().tvdot,0.7),_paceAtPct(paceModel().tvdot,0.62)]);x.ok(e[0]<=402&&e[1]>=400,`easy at 6:40 should stay easy: ${e}`);x.log(q,e);return x;}),
   T('run/walk has no paces',async n=>{const x=await open(n,'2027-01-04',{now:[0],race:['Summer 10K','2027-06-13',10]});for(const d of['04','06','08','10'])await x.run('2027-01-'+d,3,'30:00','Easy');await x.at('2027-01-11');
     x.ok(!(await x.pace()),'paces from run/walk');x.ok(/you don't need any/.test(x.page),'the plan page should say none are needed');return x;}),
   T('hits every session',async n=>{const x=await open(n,'2027-01-04',{recent:['10K','54:00'],race:['Half','2027-05-16',21.1]});const v0=(await x.pace()).v,seen=await x.train('2027-05-10',{q:0,easy:410});x.log(v0,seen);
     const v=(await x.pace()).v;x.ok(v>v0+0.4,`never moved up: ${v0} to ${v}`);x.ok(v<=v0+4,`moved too fast: ${v0} to ${v}`);
     const up=seen.filter((s,i)=>i&&s[1]>seen[i-1][1]).map(s=>s[0]);up.forEach((d,i)=>{if(i)x.ok((new Date(d)-new Date(up[i-1]))/864e5>=28,`two steps up inside four weeks: ${up[i-1]}, ${d}`);});
     x.ok(!up.some(d=>d>='2027-05-04'),'paces moved in the taper');x.log(await x.p.evaluate(()=>state.pace.log));return x;}),
   T('misses half',async n=>{const x=await open(n,'2027-01-04',{recent:['10K','54:00'],race:['Half','2027-05-16',21.1]});const v0=(await x.pace()).v;await x.train('2027-04-05',{q:0,skip:0.5,easy:410});const v=(await x.pace()).v;x.ok(v<=v0,`went up on half the training: ${v0} to ${v}`);
     const why=await x.p.evaluate(()=>_paceReview());x.ok(/planned runs/.test(why.why),`why: ${why.why}`);x.log(v0,v,why);return x;}),
   T('sessions too hard',async n=>{const x=await open(n,'2027-01-04',{recent:['10K','54:00'],race:['Half','2027-05-16',21.1]});const v0=(await x.pace()).v;await x.train('2027-04-05',{q:60,easy:410});const q=await x.pace();x.ok(q.v<v0,`should ease: ${v0} to ${q.v}`);x.ok(q.v>=v0-4,`eased too far: ${v0} to ${q.v}`);x.log(v0,q);return x;}),
   T('full-effort 5K, then a bad day',async n=>{const x=await open(n,'2027-01-04',{recent:['10K','54:00']});const v0=(await x.pace()).v;
     await x.run('2027-01-16',5,'24:00','Tempo',{fullEffort:true});await x.at('2027-01-17');let q=await x.pace();x.ok(q.kind==='effort'&&near(q.v,40.2,0.4),`5K in 24:00 gave ${JSON.stringify(q)}`);
     const card=await x.p.evaluate(()=>pacesHtml());x.ok(/Quicker since/.test(card)&&/5 km in 24:00/.test(card),'the card should say why it moved');
     for(const d of['01-23','01-30','02-06'])await x.run('2027-'+d,5,'33:00','Easy');await x.run('2027-02-13',5,'30:00','Race');await x.at('2027-02-14');const q2=await x.pace();x.ok(q2.v>=q.v-1.5&&q2.v<=q.v,`a bad day: ${q.v} to ${q2.v}`);x.log(v0,q,q2);return x;}),
   T('marathon wall',async n=>{const x=await open(n,'2027-01-04',{recent:['Half','1:44:00'],goal:'faster',race:['Marathon','2027-05-30',42.2,'3:40:00']});const v0=(await x.pace()).v;await x.run('2027-01-17',42.2,'4:20:00','Race');await x.at('2027-01-18');const q=await x.pace();x.ok(q.v>=v0,`a wall cost fitness: ${v0} to ${q.v}`);return x;}),
   T('silly goal',async n=>{const x=await open(n,'2027-01-04',{recent:['10K','60:00'],race:['Half','2027-04-18',21.1,'1:20:00']});const g=await x.p.evaluate(()=>[goalPaceNow(_raceWeeksRace()),raceSecsNow(state.pace.v,21.1)/21.1]);
     x.ok(g[0].capped&&g[0].spk>4800/21.1+30&&g[0].spk<g[1],`race pace ${JSON.stringify(g)}`);x.ok(/It moves as you do/.test(x.page),'the plan page should say so');x.log(g);return x;}),
   T('time off',async n=>{const x=await open(n,'2027-01-04',{recent:['10K','54:00'],race:['Half','2027-06-13',21.1]});await x.train('2027-02-01',{q:0,easy:410});const v0=(await x.pace()).v,at=async d=>{await x.at(d);return(await x.pace()).v;};
     const a=await at('2027-02-10'),b2=await at('2027-02-15'),c=await at('2027-02-23'),d=await at('2027-02-24');x.log(v0,a,b2,c,d,await x.p.evaluate(()=>state.pace.log));
     x.ok(a===v0,`ten days off cost ${v0-a}`);x.ok(near(b2,v0*0.965),`two weeks: ${v0} to ${b2}`);x.ok(near(c,v0*0.94),`three weeks: ${v0} to ${c}`);x.ok(d===c,'took it off twice');
     x.ok((await x.p.evaluate(()=>state.pace.log.length))===1,'one break should be one line');
     await x.run('2027-02-24',5,'34:00','Easy');x.ok(await at('2027-02-25')===c,'the first run back moved it');return x;}),
   T('time off, app shut',async n=>{const x=await open(n,'2027-01-04',{recent:['10K','54:00'],race:['Half','2027-06-13',21.1]});await x.train('2027-02-01',{q:0,easy:410});const v0=(await x.pace()).v;
     await x.run('2027-02-25',5,'34:00','Easy');await x.at('2027-02-26');const v=(await x.pace()).v;x.ok(near(v,v0*0.94),`${v0} to ${v}`);await x.at('2027-02-27');x.ok((await x.pace()).v===v,'took it off twice');return x;}),
   T('slower runners',async n=>{const x=await open(n,'2027-01-04',{recent:['10K','54:00']});
     // V.O2's published example: a score of 35 runs easy at 10:36 to 11:38 a mile
     const r=await x.p.evaluate(()=>[0.70,0.62].map(k=>_paceAtPct(_trainV(35),k)*1.609344).concat(_trainV(39),_trainV(45)));
     x.ok(Math.abs(r[0]-636)<3&&Math.abs(r[1]-698)<3,`easy at 35: ${r}`);x.ok(near(r[2],39,0.01)&&r[3]===45,'only below 39');return x;}),
   T('tired for weeks',async n=>{const x=await open(n,'2027-01-04',{recent:['10K','54:00'],race:['Half','2027-06-13',21.1]});await x.train('2027-03-22',{q:0,easy:410});
     const w=await x.p.evaluate(()=>{const go=k=>{window.computeReadiness=()=>({hasMorning:true,score:50,state:RD_STATES.find(s=>s.key===k),flags:[],contributors:[]});state.pace.at=_dsAgo(30);return _paceReview();};return[go('pace'),go('ready')];});
     x.ok(w[0].d===0&&/tired/.test(w[0].why),`tired: ${JSON.stringify(w[0])}`);x.ok(w[1].d>0,`fresh: ${JSON.stringify(w[1])}`);x.log(w);return x;}),
   T('heart-rate ceiling needs a known max',async n=>{const x=await open(n,'2027-01-04',{recent:['10K','54:00'],hr:true});
     const w=await x.p.evaluate(()=>{const a=easyHrCap();state.profile={...(state.profile||{}),birthYear:1985};const b=easyHrCap();state.profile.maxHr=185;const c=easyHrCap();_cwMemo={};return[a,b,c,getCalendarWeek(0).days.flatMap(d=>d.planned.flatMap(s=>(s.steps||[]).map(q=>q.d))).join(' | ')];});
     x.ok(w[0]===null&&w[1]===null,`from a guess: ${w}`);x.ok(w[2]>130&&w[2]<155&&w[3].includes(`under ${w[2]}`),`known max: ${w}`);x.log(w);return x;}),
   T('rough mornings',async n=>{const x=await open(n,'2027-01-04',{recent:['10K','54:00'],race:['Half','2027-04-18',21.1]});await x.train('2027-02-01',{q:0,easy:410});
     const look=(k,day)=>x.p.evaluate(k=>{if(k)window.computeReadiness=()=>({score:k==='pace'?50:20,state:RD_STATES.find(s=>s.key===k),flags:[],contributors:[]});_cwMemo={};const w=getCalendarWeek(0);renderToday();
       return{days:w.days.map(d=>d.planned.map(s=>({ds:d.ds,type:s.type,sub:s.sub,km:s.km,title:s.title,why:s.why}))).flat(),card:document.getElementById('today-plan-cell').innerText};},k);
     const wk=(await look(null)).days,t=wk.find(s=>s.type==='Tempo');x.ok(t,'no tempo this week to move');if(!t)return x;
     await x.p.evaluate(train,{from:x.day,to:t.ds,how:{q:0}});
     for(const k of['pace','recover']){await x.at(t.ds);const before=(await look(null)).days.find(s=>s.ds===t.ds),r=await look(k),now=r.days.find(s=>s.ds===t.ds),hard=r.days.filter(s=>s.type==='Tempo');
       x.log(k,before&&before.title,'→',now&&now.title,now&&now.why,'| tempo now',hard.map(h=>h.ds));
       x.ok(before&&before.type==='Tempo',`${k}: the tempo wasn't on ${t.ds} without it`);x.ok(now&&now.type==='Easy'&&/^Your check-in says/.test(now.why),`${k}: today is ${JSON.stringify(now)}`);
       x.ok(hard.length<=1&&hard.every(h=>h.ds>t.ds),`${k}: tempo on ${hard.map(h=>h.ds)}`);x.ok(/Your check-in says/.test(r.card),`${k}: Today doesn't say why`);x.ok(!/move the tempo/.test(r.card),`${k}: Today still says to move it yourself`);
       const L=r.days.find(s=>s.type==='Long');x.ok(!hard.length||!L||Math.abs(new Date(L.ds)-new Date(hard[0].ds))/864e5>=2,`${k}: moved next to the long run`);}
     return x;}),
   T('nobody else has them',async n=>{const x=await open(n,'2027-01-04');await x.p.evaluate(()=>{state.userName='Old';_flushState();});await x.run('2026-12-20',10,'46:46','Race');await x.at('2027-01-05');x.ok(!(await x.pace()),'a phone without a plan got state.pace');return x;}),
  ];
  const only=process.argv.slice(2).find(a=>!a.startsWith('--')),todo=cases.filter(c=>!only||c[0].includes(only));
  await Promise.all([1,2,3,4].map(async()=>{while(todo.length){const [n,f]=todo.shift();const x=await f(n);x.ok(!x.errs.length,'errors: '+x.errs.slice(0,3).join(' | '));
    const odd=await x.p.evaluate(()=>{const t=document.body.innerText+(pacesOwned()?pacesHtml()+pacesHtml('setup'):'');return(t.match(/.{0,40}(undefined|NaN|Infinity).{0,40}/)||[])[0];});x.ok(!odd,'odd words: '+odd);
    await x.p.context().close();console.log(x.say.join('\n'));}}));
  await b.close();srv.close();console.log(bad?`${bad} problem${bad===1?'':'s'}`:'all good');process.exitCode=bad?1:0;
})();
