// Race plans, live: runners go through set-up with a race goal, then train week by week (as planned,
// or missing runs, or jumping ahead) and the plan is checked each Monday and Thursday.
//   node tests/race-plan.js            run the checks
//   node tests/race-plan.js --print    and print every week as planned on its Monday
// Needs Playwright with Chromium.
const {chromium}=require('playwright');const http=require('http'),fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..'),print=process.argv.includes('--print'),only=process.argv.slice(2).find(a=>!a.startsWith('--'));
const port=9600+Math.floor(Math.random()*300);
const srv=http.createServer((q,s)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p.endsWith('/'))p+='index.html';
  fs.readFile(path.join(root,p),(e,d)=>{if(e){s.writeHead(404);return s.end();}s.writeHead(200,{'Content-Type':{'.html':'text/html','.js':'text/javascript','.woff2':'font/woff2'}[path.extname(p)]||'application/octet-stream'});s.end(d);});}).listen(port);
const pad=n=>String(n).padStart(2,'0'),dstr=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
let bad=0;

// Set-up through the app's own functions, as the screens call them.
function setUp(o){
  openSetup();
  Object.assign(_su,{name:'Test',hr:false,goal:o.goal,runsWk:o.runs||null});
  Object.assign(_su.now,{runs:o.now[0],km:o.now[1]||'',longest:o.now[2]||''});
  if(o.days){_su.days=o.days;_su.daysTouched=true;}
  state.race={name:o.race[0],date:o.race[1],km:o.race[2],goalTime:o.race[3]||'',priority:'A'};
  setupFinish();setupClose();
}
// The owner's own test case, straight into the socket: no set-up on that phone.
function ownerPlan(o){
  const runs=[];for(let w=1;w<=8;w++)[[1,10],[3,10],[4,4]].concat([[6,w===3?26:22]]).forEach(([d,km])=>{const ds=dk(addDays(getMonday(today()),-7*w+d));runs.push({date:ds,km,time:'60:00',effort:km>20?'Long Run':'Easy',note:'',loggedAt:1});});
  saveRunData(runs);state.race={name:o.race[0],date:o.race[1],km:o.race[2],goalTime:o.race[3],priority:'A'};
  state.userName='Owner';state.planMode='coach';state.yearRunGoal={year:2027,targetKm:1000,startRemaining:1000,startedAt:1,runsPerWeek:4,capMode:'stretch'};
  state.racePlan=makeRacePlan(state.race,'faster');_flushState();
}
function read(){
  const strip=x=>x==null?null:String(x).replace(/<[^>]+>/g,'');
  const wk=o=>{const w=getCalendarWeek(o);return w&&{mon:w.mon,kind:w.kind,target:w.target,note:strip((getYearGoalWeek(o)||{}).note),days:w.days.map(d=>({ds:d.ds,done:d.done.map(r=>r.km),planned:d.planned.map(s=>({type:s.type,sub:s.sub,km:s.km,title:strip(s.title),desc:strip(s.desc),why:strip(s.why)}))}))};};
  const G=activeGoal(),y=getYearGoalWeek();
  const ahead=G&&G.W?G.W.list.map(w=>({mon:w.mon,kind:w.kind,long:w.spec.long,target:w.target,q:w.spec.q.map(q=>`${q.label} ${q.km}`),runs:w.spec.runs})):null;
  renderToday();
  return{goal:G&&G.kind,w0:wk(0),w1:wk(1),far:ahead&&ahead.map((_,i)=>i).slice(2,5).map(i=>{const w=wk(i);return w&&w.target;}),ahead,flag:G&&G.W&&G.W.flag,left:y&&y.leftKm,target:y&&y.target,
    today:strip(document.getElementById('today-plan-cell').innerText),card:strip(document.getElementById('plan-cal-wrap').innerText)};
}
// Logs what the plan said since the last look. skip(ds,s) misses a run; jump(ds,s) changes its km.
function logRuns({days,from,to}){
  const runs=loadRunData();
  days.filter(d=>d.ds>=from&&d.ds<to).forEach(d=>d.planned.forEach(s=>{
    if(s.skip)return;const km=s.logKm||s.km,sec=Math.round(km*(s.type==='Long'||s.type==='Easy'?390:320));
    runs.push({date:d.ds,km,time:`${Math.floor(sec/60)}:${String(sec%60).padStart(2,'0')}`,note:'',effort:{Long:'Long Run',Tempo:'Tempo',Race:'Race'}[s.type]||'Easy',startTime:'07:00',ts:+new Date(d.ds+'T07:00'),loggedAt:+new Date(d.ds+'T09:00')});}));
  saveRunData(runs);_flushState();
}
const S={
  halfFirst:{start:'2027-01-04',set:{goal:'race',now:[3,18,8],runs:3,race:['Spring Half','2027-03-28',21.1]},end:'2027-04-19'},
  tenFasterMidweek:{start:'2027-01-06',set:{goal:'faster',now:[3,28,10],runs:4,race:['City 10K','2027-03-28',10,'48:00']},end:'2027-04-12'},
  neverRun5k:{start:'2027-01-04',set:{goal:'race',now:[0],race:['Parkrun','2027-03-13',5]},end:'2027-03-22'},
  neverRun10k:{start:'2027-01-04',set:{goal:'race',now:[0],race:['Summer 10K','2027-06-13',10]},end:'2027-06-21'},
  missesLong:{start:'2027-01-04',set:{goal:'race',now:[3,18,8],runs:3,race:['Spring Half','2027-04-18',21.1]},end:'2027-02-15',missLong:['2027-02-07']},
  jumps:{start:'2027-01-04',set:{goal:'race',now:[3,18,8],runs:3,race:['Spring Half','2027-04-18',21.1]},end:'2027-02-15',jump:{'2027-01-17':13}},
  tooShort:{start:'2027-01-04',set:{goal:'race',now:[1,8,4],race:['Big Half','2027-02-21',21.1]},end:'2027-01-18',flag:true},
  thinBase:{start:'2026-12-21',set:{goal:'race',now:[1,12,10],runs:3,race:['Big Half','2027-03-14',21.1],days:[0,1,2,3,4,5,6].map(i=>({run:i!==2,long:i>4,gym:false}))},end:'2027-03-29'},
  midweekRace:{start:'2026-12-21',set:{goal:'race',now:[3,18,8],runs:3,race:['Wednesday Half','2027-03-31',21.1]},end:'2027-04-26'},
  raceThisWeek:{start:'2027-01-05',set:{goal:'race',now:[3,20,9],race:['Now 10K','2027-01-10',10]},end:'2027-01-18'},
  twoDaysOnly:{start:'2027-01-04',set:{goal:'race',now:[1,10,5],runs:4,race:['5K','2027-03-07',5],days:[0,1,2,3,4,5,6].map(i=>({run:i===2||i===6,long:i===6,gym:false}))},end:'2027-02-01'},
  owner:{start:'2027-01-04',owner:{race:['Manchester Marathon','2027-04-18',42.2,'3:40:00']},end:'2027-05-10',longs:[22,24,26,28,30,22,32,22,32,24,22,32,21,16]},
};
(async()=>{
  const b=await chromium.launch();
  const one=async([name,C])=>{
    const out=[name],say=(...a)=>out.push(a.join(' ')),ok=(c,m)=>{if(!c){bad++;say('  ✗',m);}};
    const ctx=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
    await ctx.route(/^https?:\/\/(?!localhost)/,r=>r.abort());
    const pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));pg.on('console',m=>{if(m.type()==='error'&&!/ERR_FAILED|Failed to load/.test(m.text()))errs.push(m.text());});
    let t=new Date(C.start+'T07:30:00');await pg.clock.setFixedTime(t);
    await pg.goto(`http://localhost:${port}/index.html`);await pg.waitForTimeout(200);
    if(C.set)await pg.evaluate(setUp,C.set);else await pg.evaluate(ownerPlan,C.owner);
    let last=null,lastDs=null,monday=null;const end=new Date(C.end+'T07:30:00'),runsWk=(C.set&&C.set.runs)||null,race=(C.set||C.owner).race,longs=[],easies=[];
    while(t<=end){
      await pg.clock.setFixedTime(t);const ds=dstr(t);
      if(last){const days=[...last.w0.days,...(last.w1?last.w1.days:[])];
        days.forEach(d=>d.planned.forEach(s=>{if((C.missLong||[]).includes(d.ds))s.skip=true;if((C.jump||{})[d.ds]&&s.type==='Long')s.logKm=C.jump[d.ds];}));
        await pg.evaluate(logRuns,{days,from:lastDs,to:ds});}
      await pg.reload();await pg.waitForTimeout(120);
      const P=await pg.evaluate(read);
      if(P.goal!=='race'){ok(ds>race[1],`${ds}: no race plan before the race`);last=null;lastDs=ds;t=new Date(+t+(t.getDay()===1?3:4)*864e5);if(!P.w0)continue;break;}
      const planned=P.w0.days.flatMap(d=>d.planned.map(s=>({...s,ds:d.ds}))),L=planned.find(s=>s.type==='Long'),sum=planned.reduce((a,s)=>a+s.km,0);
      if(t.getDay()===1){monday=P;if(L){longs.push(L.km);const built=longs.slice(0,-1);
        if(!C.jump&&!C.owner&&built.length)ok(L.km<=Math.max(...built)+(Math.max(...built)>=15?2:1),`${ds}: long run jumps to ${L.km}`);}
        if(print)say(`  ${ds} ${P.w0.kind.padEnd(8)} ${String(P.target).padStart(5)} km  `+planned.map(s=>`${'MTWTFSS'[(new Date(s.ds+'T12:00').getDay()+6)%7]} ${s.km} ${s.title}`).join(' | '));
        ok(Math.abs(sum-P.target)<1.01,`${ds}: runs add up to ${sum}, week says ${P.target}`);
        if(C.set&&runsWk&&P.w0.kind==='build'&&!C.set.days)ok(planned.length===runsWk,`${ds}: ${planned.length} runs, asked for ${runsWk}`);
        // Easy runs have a length of their own: they never shrink from one build week to the next, or
        // grow in a lighter week or the taper, and the long run isn't nearly the whole week
        const ez=planned.filter(s=>s.type==='Easy').map(s=>s.km),e=ez.length?Math.max(...ez):null,was=easies[easies.length-1];
        if(e&&!/race|recovery/.test(P.w0.kind)&&!planned.some(s=>/Run and walk|30 minutes/.test(s.title))){
          if(P.w0.kind==='build'){if(was&&!C.missLong)ok(e>=was,`${ds}: easy runs went from ${was} to ${e} km`);easies.push(e);if(L&&easies.length>4&&planned.length>2)ok(L.km/sum<=0.6,`${ds}: the long run is ${Math.round(100*L.km/sum)}% of the week`);}
          else if(was)ok(e<was,`${ds}: easy runs of ${e} km in a ${P.w0.kind} week, ${was} before it`);}
        if(e&&P.w0.kind==='recovery'&&was)ok(e<=was+0.5,`${ds}: recovery runs of ${e} km, longer than the plan's ${was}`);
        const nx=P.ahead.find(x=>x.mon>P.w0.mon);if(nx&&P.w1)ok(Math.abs(nx.target-P.w1.target)<0.01,`${ds}: next week ${P.w1.target} on the calendar, ${nx.target} in the plan`);
      }
      planned.forEach(s=>{ok(s.km>0&&s.title&&s.desc,`${s.ds}: a run with something missing ${JSON.stringify(s)}`);ok(!/undefined|NaN|null|\((T|I|R)\)/.test(JSON.stringify([s.title,s.desc,s.why||''])),`${s.ds}: odd text ${s.desc} ${s.why}`);});
      ok(!/undefined|NaN|31 Dec|year goal|later weeks/.test(P.today+P.card),`${ds}: odd words on Today: ${(P.today+P.card).match(/.{0,40}(undefined|NaN|31 Dec|year goal|later weeks).{0,40}/)}`);
      // Never a hard session the day after a long run or a hard one, nor one longer than the week's long run
      const hard=[...P.w0.days,...(P.w1?P.w1.days:[])].map(d=>d.planned.some(s=>['Long','Tempo','Intervals'].includes(s.type)));
      hard.forEach((h,i)=>ok(!(h&&hard[i+1]),`${ds}: hard days back to back`));
      planned.forEach(s=>{if(L&&['Tempo','Intervals'].includes(s.type)&&P.w0.kind==='build')ok(s.km<=L.km+0.5,`${s.ds}: ${s.title} ${s.km} km is longer than the ${L.km} km long run`);});
      const inRace=P.w0.days.some(d=>d.ds===race[1]);
      if(inRace&&ds<=race[1])ok(planned.some(s=>s.type==='Race'&&s.ds===race[1]),`${ds}: race day isn't on the calendar`);
      P.ahead.forEach(w=>ok(w.target<130&&w.target>0,`${ds}: week ${w.mon} is ${w.target} km`));
      if(!errs.length&&C.flag)ok(P.flag,`${ds}: too little time should be flagged`);
      last=P;lastDs=ds;t=new Date(+t+(t.getDay()===1?3:t.getDay()===4?4:(8-t.getDay())%7||7)*864e5);
    }
    if(C.longs)ok(JSON.stringify(longs)===JSON.stringify(C.longs),`long runs ${longs.join(' ')}, wanted ${C.longs.join(' ')}`);
    if(name==='missesLong')ok(longs[5]===longs[4],`missed long run should repeat: ${longs.join(' ')}`);
    if(print)say('  long runs:',longs.join(' '));
    ok(!errs.length,'errors: '+errs.slice(0,3).join(' | '));
    await ctx.close();console.log(out.join('\n'));
  };
  // Three runners at a time
  const todo=Object.entries(S).filter(([n])=>!only||only===n);
  await Promise.all([1,2,3].map(async()=>{while(todo.length)await one(todo.shift());}));
  await b.close();srv.close();console.log(bad?`${bad} problem${bad===1?'':'s'}`:'all good');process.exitCode=bad?1:0;
})();
