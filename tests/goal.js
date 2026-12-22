// Training for a time, at all four distances: race pace that builds, sessions that answer back, 5K tests
// and whether the goal is on course. Runners go through set-up and then nail it, struggle, miss weeks or
// aim too high.   node tests/goal.js   must print "all good"   (--print says what each one did)
// Needs Playwright with Chromium.
const {chromium}=require('playwright');const http=require('http'),fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..'),print=process.argv.includes('--print'),only=process.argv.slice(2).find(a=>!a.startsWith('--')),port=9200+Math.floor(Math.random()*90);
const srv=http.createServer((q,s)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p.endsWith('/'))p+='index.html';
  fs.readFile(path.join(root,p),(e,d)=>{if(e){s.writeHead(404);return s.end();}s.writeHead(200,{'Content-Type':{'.html':'text/html','.js':'text/javascript','.woff2':'font/woff2'}[path.extname(p)]||'application/octet-stream'});s.end(d);});}).listen(port);
let bad=0;
function setUp(o){
  openSetup();Object.assign(_su,{name:'Test',hr:false,goal:o.goal||'faster',runsWk:o.runs||4,best:''});
  Object.assign(_su.now,{runs:3,km:o.now[0],longest:o.now[1]});if(o.recent){_su.now.dist=o.recent[0];_su.now.time=o.recent[1];}
  state.race={name:'Race',date:o.race[0],km:o.race[1],goalTime:o.race[2]||'',priority:'A'};
  if(o.past)saveRunData(o.past.map(([date,km,time])=>({date,km,time,effort:'Race',note:'',ts:+new Date(date+'T09:00'),loggedAt:1})));
  setupFinish();const page=document.getElementById('setup').innerText;setupClose();return page;
}
// Runs a week as planned. how: answer to every hard session; miss: skip them; test: 5K time
function week({how,miss,test}){
  const w=getCalendarWeek(0),runs=loadRunData();
  w.days.forEach(d=>d.planned.forEach(s=>{if(s.type==='Race')return;const hard=['Tempo','Intervals'].includes(s.type)||/^(Tempo|Intervals|Sharpener)$/.test(s.sub||''),chk=s.title==='5K test';
    if(miss&&(hard||s.type==='Long'))return;
    const r={date:d.ds,km:s.km,time:fmtDurationFromSecs(Math.round(s.km*(hard?330:390))),note:'',effort:s.type==='Long'?'Long Run':s.sub==='Intervals'?'Intervals':hard?'Tempo':'Easy',ts:+new Date(d.ds+'T07:00'),loggedAt:+new Date(d.ds+'T09:00')+Math.round(s.km*10)};
    if(chk&&test)r.test={km:5,secs:test};runs.push(r);}));
  saveRunData(runs);_flushState();_resetPlanMemos();
}
function answer(how){
  const x=_rpWeek(dk(getMonday(today())));(x.did||[]).filter(d=>d.run&&d.kind!=='check').forEach(d=>{const r=loadRunData().find(q=>q.date===d.run.date&&q.loggedAt===d.run.loggedAt),asked=sessAskHtml(r.date);
    if(!/How did/.test(asked))window.__noask=r.date;answerSess(r.date,r.loggedAt,how);window.__said=sessAskHtml(r.date).replace(/<[^>]+>/g,' ');});_flushState();return[window.__noask||null,window.__said||''];
}
function look(){
  renderToday();const G=activeGoal();if(!G||G.kind!=='race')return null;const x=_rpWeek(dk(getMonday(today()))),c=goalCourse(G.W.race),t=s=>s.replace(/<[^>]+>/g,' ');
  state.folds={...(state.folds||{}),'goal-how':false};
  return{mon:x.mon,kind:x.kind,phase:x.phase,long:x.spec.long,lg:x.spec.longGoal||0,gk:x.spec.goalKm||0,q:x.spec.q.map(q=>[q.kind,q.detail,q.km]),km:x.target,k:c&&c.k,likely:c&&c.likely,now:c&&c.now,v:state.pace&&state.pace.v,
    plan:t(goalHtml()+goalHtml('setup')),card:document.getElementById('plan-cal-wrap').innerText,today:document.getElementById('today-plan-cell').innerText,route:goalRoute(),goalTime:G.W.race.goalTime,weak:G.W.weak&&G.W.weak.k,
    cal:getCalendarWeek(0).days.flatMap(d=>d.planned.map(s=>[d.i,s.type,s.title,s.km,(s.steps||[]).map(q=>q.l+': '+q.d).join(' / ')]))};
}
const R={5:{now:[24,9],race:['2027-03-28',5,'22:45'],recent:['5K','24:00']},10:{now:[32,11],race:['2027-04-11',10,'47:30'],recent:['10K','50:00']},half:{now:[36,14],race:['2027-04-25',21.1,'1:46:00'],recent:['Half','1:51:00']},mara:{now:[46,24],race:['2027-04-25',42.2,'3:50:00'],recent:['Half','1:47:00']}};
(async()=>{
  const b=await chromium.launch(),cases=[];
  const open=async(set)=>{const c=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});await c.route(/^https?:\/\/(?!localhost)/,r=>r.abort());const p=await c.newPage(),x={p,errs:[]};p.on('pageerror',e=>x.errs.push(e.message));
    x.at=async d=>{await p.clock.setFixedTime(new Date(d+'T06:30:00'));await p.reload();await p.waitForTimeout(60);return p.evaluate(look);};
    await p.clock.setFixedTime(new Date('2027-01-04T06:30:00'));await p.goto(`http://localhost:${port}/index.html`);await p.waitForTimeout(120);x.page=await p.evaluate(setUp,set);return x;};
  // Trains Monday to Sunday to race day; each week as it was on its Monday
  const season=async(name,set,plan)=>{const x=await open(set),W=[],say=[name],ok=(v,m)=>{if(!v){bad++;say.push('  ✗ '+m);}};let i=0,t=new Date('2027-01-04T12:00:00');
    while(true){const ds=t.toISOString().slice(0,10),L=await x.at(ds);if(!L||L.kind==='recovery'||L.kind==='race')break;
      const how=plan(L,i,W)||{};W.push({...L,how});
      ok(!/undefined|NaN|null|\((T|I|R)\)/.test(L.plan+L.card+L.today+JSON.stringify(L.cal)),`${ds}: odd words ${(L.plan+L.card+JSON.stringify(L.cal)).match(/.{0,50}(undefined|NaN|null|\((T|I|R)\)).{0,30}/)}`);
      ok(L.goalTime===set.race[2],`${ds}: the goal changed itself to ${L.goalTime}`);
      const hard=L.cal.filter(c=>/Long|Tempo|Intervals/.test(c[1])).map(c=>c[0]).sort((a,b)=>a-b);hard.forEach((d,j)=>ok(!j||d-hard[j-1]>1,`${ds}: hard days back to back`));
      const need=L.q.filter(q=>q[0]!=='medium').length;ok(L.cal.filter(c=>/How to run it/.test(c[4])).length>=need,`${ds}: a hard session with no coaching`);
      await x.p.evaluate(week,how);await x.p.clock.setFixedTime(new Date(+t+6*864e5+8*36e5));
      if(how.how){const a=await x.p.evaluate(answer,how.how);ok(!a[0],`${a[0]}: didn't ask how it went`);W[W.length-1].said=a[1];ok(!/undefined|NaN/.test(a[1]),'reply: '+a[1]);}
      if(print)say.push(`  ${ds} ${L.phase.padEnd(20)} ${String(L.long).padStart(4)}${L.lg?`(${L.lg})`:''} =${L.km} ${String(L.k).padEnd(7)} v${L.v} ${L.q.map(q=>q[1]).join(' + ')}${W[W.length-1].said?'  → '+W[W.length-1].said.replace(/\s+/g,' ').trim():''}`);
      i++;t=new Date(+t+7*864e5);}
    ok(!x.errs.length,'errors: '+x.errs.slice(0,3).join(' | '));return{W,x,say,ok};};
  const gk=W=>W.filter(w=>w.phase!=='taper'&&w.phase!=='race').map(w=>w.gk).filter(v=>v>0),mid=W=>W.filter(w=>/base|build|specific/.test(w.phase)).flatMap(w=>w.q.filter(q=>q[0]==='pace').map(q=>q[1]));
  const T=(n,f)=>cases.push([n,f]);
  const TOP={5:3.6,10:5,half:8,mara:13};
  for(const [d,set] of Object.entries(R)){
    T(`${d}: nails it`,async n=>{const r=await season(n,set,L=>({how:'good',test:L.route.length?Math.round((L.route.find(t=>!t.ran&&!t.past)||{aim:1500}).aim*0.99):0})),g=gk(r.W);
      r.ok(Math.max(...g)>=TOP[d],`race pace only got to ${Math.max(...g)} km: ${g}`);r.ok(g[g.length-1]>=g[0],`should build: ${g}`);
      r.ok(r.W.some(w=>w.q.some(q=>q[0]==='check')),'no 5K test');r.ok(/^(on|there|ahead)$/.test(r.W[r.W.length-1].k),`should be on course: ${r.W.map(w=>w.k)}`);
      const share=r.W.filter(w=>/base|build|specific/.test(w.phase)).map(w=>w.q.filter(q=>q[0]!=='medium').length);r.ok(Math.max(...share)<=2,'three hard sessions in a week');
      r.ok(/a bit more each time/i.test(r.x.page)&&/Sessions that answer back/i.test(r.x.page),'the plan page should explain it');return r;});
    T(`${d}: only just`,async n=>{const r=await season(n,set,()=>({how:'ok'})),m=mid(r.W);r.ok(new Set(m).size<=1,`race pace should have stayed put: ${m}`);
      if(d==='mara'){const l=r.W.map(w=>w.lg).filter(Boolean);r.ok(Math.max(...l)<=Math.min(...l)+1||Math.max(...l)<=8,`long run pace should have stayed put: ${l}`);}
      r.ok(r.W.some(w=>/stays at that level/.test(w.said||'')),'should say it repeats');return r;});
    T(`${d}: too much`,async n=>{const r=await season(n,set,(L,i)=>({how:i>5?'cut':'good'})),g=gk(r.W.slice(6));r.ok(Math.max(...g)<TOP[d]||g[g.length-1]<=g[0],`should step back: ${g}`);r.ok(r.W[r.W.length-1].v<=r.W[5].v,'paces should ease');return r;});
    T(`${d}: misses weeks`,async n=>{const r=await season(n,set,(L,i)=>({miss:i>=4&&i<8})),b4=r.W.slice(0,5).map(w=>w.gk).filter(Boolean).pop()||0,af=r.W.slice(8).find(w=>w.gk&&w.phase!=='taper');
      r.ok(!af||af.gk<=Math.max(b4,d==='mara'?4:0)+(d==='mara'?6:TOP[d]),`came back to ${af&&af.gk} km of race pace after ${b4}`);return r;});
    T(`${d}: aims too high`,async n=>{const s2={...set,race:[set.race[0],set.race[1],{5:'17:30',10:'36:00',half:'1:20:00',mara:'2:50:00'}[d]]},r=await season(n,s2,()=>({}));
      r.ok(r.W[0].k==='far'&&r.W[r.W.length-1].k==='far',`should be too far: ${r.W.map(w=>w.k)}`);r.ok(/is a better target for this race/.test(r.W[0].plan),'should suggest a time');r.ok(/race pace/i.test(r.x.page)&&!/Goal-pace/.test(JSON.stringify(r.W[7].cal)),'sessions should say race pace, not goal pace');return r;});
  }
  T('just finish',async n=>{const r=await season(n,{goal:'race',runs:3,now:[18,8],race:['2027-04-11',21.1,'']},()=>({}));r.ok(!r.W.some(w=>w.q.some(q=>q[0]==='check')),'a test nobody asked for');r.ok(!/How we get there/i.test(r.W[2].card),'a goal block with no goal');r.ok(!/goal pace/i.test(r.x.page),'goal pace with no goal');return r;});
  T('first half, with a time',async n=>{const r=await season(n,{goal:'race',runs:3,now:[20,9],race:['2027-04-18',21.1,'2:05:00'],recent:['10K','58:00']},()=>({how:'good'}));r.ok(gk(r.W).length>=2,'no race pace: '+gk(r.W));r.ok(/How we get there/i.test(r.W[1].card),'no goal block');return r;});
  T('the owner: strong half, faded marathon',async n=>{const r=await season(n,{...R.mara,now:[48,26],race:['2027-04-18',42.2,'3:40:00'],recent:null,past:[['2026-05-17',42.2,'4:07:30'],['2026-12-06',21.1,'1:44:20']]},(L)=>({how:'good',test:L.route.length?1350:0}));
    r.ok(r.W[0].weak==='endurance','should see the marathon is the weak one');r.ok(/holding pace for longer/.test(r.W[0].plan)&&/race fuel/.test(r.W[0].plan),'should say so');
    r.ok(r.W.some(w=>w.long>=30&&w.lg===8),'big long runs should finish with 8 km');r.ok(Math.max(...r.W.map(w=>w.lg))===14,`long run race pace: ${r.W.map(w=>w.lg)}`);r.ok(r.W[0].k==='on',`3:40 should be on course: ${r.W[0].k}`);return r;});
  T('needs speed',async n=>{const s2={...R[10],recent:null,past:[['2026-10-04',21.1,'1:44:00'],['2026-12-06',5,'24:30']]},r=await season(n,s2,()=>({}));r.ok(r.W[0].weak==='speed','should need speed: '+r.W[0].weak);r.ok(r.W.some(w=>w.q.some(q=>q[0]==='reps')),'no faster sessions');return r;});
  T('test, one good one bad',async n=>{const r=await season(n,R.half,(L,i)=>({test:i<7?1370:1560}));const W=r.W,i=W.findIndex(w=>w.q.some(q=>q[0]==='check')),last=W[W.length-1];
    r.ok(W[i+1].v>W[i].v+1,`a quick 5K should lift paces: ${W[i].v} to ${W[i+1].v}`);r.ok(/Last 5K test/.test(last.plan)&&/behind/.test(last.plan),'should say the last test was behind: '+last.plan.slice(0,400));r.ok(last.v>=W[i+1].v-3,'one bad test cost too much');
    r.ok(/What was your 5K time/.test(await r.x.p.evaluate(()=>{const R=loadRunData(),q=R.find(x=>x.test);delete q.test;saveRunData(R);_resetPlanMemos();return sessAskHtml(q.date);})),'should ask for the 5K time');return r;});
  const todo=cases.filter(([n])=>!only||n.includes(only));
  await Promise.all([1,2,3,4,5,6].map(async()=>{while(todo.length){const [n,f]=todo.shift();try{const r=await f(n);await r.x.p.context().close();console.log(r.say.join('\n'));}catch(e){bad++;console.log(n+'\n  ✗ '+String(e.stack||e).slice(0,500));}}}));
  await b.close();srv.close();console.log(bad?`${bad} problem${bad===1?'':'s'}`:'all good');process.exitCode=bad?1:0;
})();
