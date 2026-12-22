// Plans with no race: general fitness and a weekly number of km. Runners go through set-up, then train week by week
// for half a year: as planned, missing weeks, struggling, off for a month, after an injury, from nothing.
//   node tests/open.js            must print "all good"   (--print shows every week, --shots DIR saves pictures, a name filters)
const http=require('http'),fs=require('fs'),path=require('path'),{chromium}=require('playwright');
const root=path.join(__dirname,'..'),port=9960+Math.floor(Math.random()*30),A=process.argv.slice(2),print=A.includes('--print'),shots=A.includes('--shots')&&A[A.indexOf('--shots')+1],only=A.find((a,i)=>!a.startsWith('--')&&A[i-1]!=='--shots');
const srv=http.createServer((q,s)=>{let p=q.url.split('?')[0];if(p==='/')p='/index.html';fs.readFile(root+p,(e,d)=>{if(e){s.writeHead(404);return s.end();}s.writeHead(200,{'Content-Type':{'.html':'text/html','.js':'text/javascript','.woff2':'font/woff2'}[path.extname(p)]||'application/octet-stream'});s.end(d);});}).listen(port);
let bad=0;
const setUp=o=>{openSetup();Object.assign(_su,{name:'Test',hr:false,goal:o.km?'kmMore':'fitness',kmMode:'weekly',weeklyKm:o.km||null,fitRuns:o.runs||3,runsWk:o.runs||null});Object.assign(_su.now,{runs:o.now[0],km:o.now[1]||'',longest:o.now[2]||'',inj:o.inj||''});if(o.time){_su.now.dist='5K';_su.now.time=o.time;}
  setupFinish();const page=document.getElementById('setup').innerText;return page;};
const look=()=>{renderToday();const G=activeGoal();if(!G||G.kind!=='open')return null;const x=_rpWeek(dk(getMonday(today()))),w=getCalendarWeek(0),L=G.W.list,i=L.indexOf(x);
  return{mon:x.mon,phase:x.phase,kind:x.kind,target:x.target,long:x.spec.long,easy:x.spec.easy,n:x.spec.runs,q:x.spec.q.map(q=>q.detail),K:G.W.K,gentle:!!G.W.gentle,steady:G.W.steady,arrive:G.W.arrive,next:L[i+1].target,nextCal:getYearGoalWeek(1).target,v:state.pace&&state.pace.v,why:JSON.stringify(_weekWhy(x.mon)),all:L.map(y=>JSON.stringify(_weekWhy(y.mon))).join(' '),
    days:w.days.map(d=>d.planned.map(s=>({ds:d.ds,i:d.i,type:s.type,title:s.title,km:s.km,why:s.why}))).flat(),card:document.getElementById('plan-cal-wrap').innerText,today:document.getElementById('today-plan-cell').innerText,habit:document.getElementById('year-goal-wrap').innerText};};
const train=h=>{const R=loadRunData();getCalendarWeek(0).days.forEach(d=>d.planned.forEach((s,j)=>{if(h.off||(h.half&&d.i%2))return;const hard=s.type==='Tempo',chk=s.title==='5K test',r={date:d.ds,km:s.km,time:fmtDurationFromSecs(Math.round(s.km*(hard?330:400))),effort:s.type==='Long'?'Long Run':hard?'Tempo':'Easy',note:'',ts:1,loggedAt:+new Date(d.ds+'T09:00')+j};
  if(hard&&!chk&&h.how){r.how=h.how;const x=_rpWeek(dk(getMonday(today()))).spec.q[0];r.hk=x&&x.kind;}if(chk&&h.test)r.test={km:5,secs:h.test};R.push(r);}));saveRunData(R);_flushState();};
const C={
  'fitness, 3 runs':{o:{runs:3,now:[3,'15','6'],time:'29:00'},h:i=>({how:'good',test:1740-i*6}),end:w=>w.steady,K:22},
  'fitness, 4 runs, struggles':{o:{runs:4,now:[3,'20','8'],time:'27:00'},h:()=>({how:'cut'}),K:28},
  'fitness, already fit':{o:{runs:5,now:[5,'45','16'],time:'22:00'},h:()=>({how:'good',test:1310}),K:45},
  'fitness, from nothing':{o:{runs:3,now:[0]},h:()=>({how:'good',test:1900}),K:22},
  'fitness, misses weeks':{o:{runs:3,now:[3,'18','7'],time:'28:00'},h:i=>i%5===2?{off:1}:i%5===3?{half:1}:{how:'ok'},K:22},
  'fitness, injured':{o:{runs:4,now:[3,'20','8'],inj:'past'},h:()=>({how:'good',test:1650}),K:28,inj:1},
  'fitness, back 3 months':{o:{runs:4,now:[3,'20','8'],inj:'ok'},h:()=>({how:'good',test:1650}),K:28,ok:1},
  'fitness, 2 runs':{o:{runs:2,now:[1,'8','4']},h:()=>({how:'good',test:1800}),K:12},
  'km 10 from nothing':{o:{km:10,now:[0]},h:()=>({}),K:10,reach:1},
  'km 20':{o:{km:20,now:[1,'8','4']},h:()=>({}),K:20,reach:1},
  'km 35':{o:{km:35,runs:4,now:[3,'18','8']},h:()=>({}),K:35,reach:1},
  'km 50':{o:{km:50,runs:5,now:[3,'30','12']},h:()=>({}),K:50,reach:1},
  'km 35, three runs asked for':{o:{km:35,runs:3,now:[3,'30','12']},h:()=>({}),K:35,reach:1},
  'km 25, own number, a month off':{o:{km:25,runs:3,now:[3,'22','9']},h:i=>i>=8&&i<12?{off:1}:{},K:25,reach:1},
  'km 20, running more already':{o:{km:20,runs:3,now:[3,'30','12']},h:()=>({}),K:20,reach:1},
  'km 30, still sore':{o:{km:30,runs:4,now:[3,'20','8'],inj:'now'},h:()=>({}),K:30,reach:1,inj:1}};
(async()=>{
  const b=await chromium.launch();
  const one=async([n,c])=>{const say=[n],ok=(v,m)=>{if(!v){bad++;say.push('  ✗ '+m);}},ctx=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'block',colorScheme:'dark',deviceScaleFactor:shots?2:1});await ctx.route(/^https?:\/\/(?!localhost)/,r=>r.abort());
    const p=await ctx.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));await p.clock.setFixedTime(new Date('2027-01-04T06:30'));await p.goto(`http://localhost:${port}/index.html`);await p.waitForTimeout(100);
    const odd=t=>(t.match(/.{0,50}(undefined|NaN|null|Infinity|race day|the race\b|31 Dec|year goal|\((?:T|I|R)\)).{0,30}/)||[])[0],page=await p.evaluate(setUp,c.o);
    ok(/Here's your plan/i.test(page)&&/The approach/i.test(page)&&/Your first week/i.test(page),'no plan page at the end of set-up');ok(!odd(page),'plan page: '+odd(page));ok(!c.inj||/not a guarantee/.test(page),'the injury isn\'t explained');ok(!c.ok||/A normal plan, with an eye/.test(page)&&!/Gentler/.test(page),'back three months: normal plan, and say so');
    const pic=async(sel,f)=>{if(shots)await p.locator(sel).screenshot({path:path.join(shots,f+'.png')});};
    if(shots&&/3 runs$|km 35$/.test(n)){await p.evaluate(()=>{document.getElementById('setup').style.cssText='position:static;height:auto;overflow:visible';});await pic('#setup','open-page-'+n.slice(0,2));}
    await p.evaluate(()=>setupClose());let prev=null,reached=null,tests=0,big=+c.o.now[2]||0;const N=30;
    for(let i=0;i<N;i++){const t=new Date(+new Date('2027-01-04T06:30')+i*7*864e5+36e5*(i>11?-0:0)),ds=new Date(+new Date('2027-01-04T12:00')+i*7*864e5).toISOString().slice(0,10);
      await p.clock.setFixedTime(new Date(ds+'T06:30'));if(i%6===0){await p.reload();await p.waitForTimeout(60);}
      const w=await p.evaluate(look);if(!w){ok(false,ds+': no plan');break;}const h=c.h(i),sum=w.days.reduce((a,s)=>a+s.km,0);
      if(print)say.push(`  ${ds} ${w.phase.padEnd(20)} ${String(w.target).padStart(5)} = ${w.days.map(d=>`${'MTWTFSS'[d.i]} ${d.km} ${d.title}`).join(', ')}${h.off?'  (off)':h.half?'  (half)':''}`);
      ok(Math.abs(sum-w.target)<0.6,`${ds}: runs add up to ${sum}, the week says ${w.target}`);ok(w.K===c.K,`${ds}: aiming for ${w.K}`);ok(Math.abs(w.next-w.nextCal)<0.1,`${ds}: next week ${w.next} or ${w.nextCal}`);
      const o=odd([w.why,w.all,w.card,w.today,w.habit,...w.days.map(d=>d.why)].join(' '));ok(!o,`${ds}: odd words: ${o}`);
      const H=w.days.filter(d=>['Long','Tempo'].includes(d.type)).map(d=>d.i);H.forEach((d,j)=>ok(!j||d-H[j-1]>1||w.days.length>5,`${ds}: hard days back to back`));
      w.days.forEach(d=>ok(d.why&&d.why.length>10,`${ds}: ${d.title} has no reason`));if(c.o.km)ok(!w.days.some(d=>d.type==='Tempo'),`${ds}: a hard session on a km goal`);
      if(c.inj&&i<4)ok(!w.q.length,`${ds}: hard running after an injury`);if(c.inj)ok(w.gentle===(i<12),`${ds}: easing in ${w.gentle}`);
      if(prev&&w.kind==='build'&&prev.t&&!/run\/walk|goal/.test(prev.phase+w.phase)&&!prev.off){const up=w.target-prev.t;ok(up<=Math.max(3,prev.t*0.16),`${ds}: up from ${prev.t} to ${w.target}`);}
      if(w.long&&w.long>big+0.1){if(big)ok(w.long<=big+(big<15?1.5:2),`${ds}: long run from ${big} to ${w.long}`);big=w.long;}
      if(w.q.some(q=>/as fast as/.test(q)))tests++;if(!reached&&w.kind==='build'&&w.target>=c.K-0.01)reached=i+1;
      if(w.kind==='light'&&prev)ok(w.target<=Math.max(prev.t*0.95,10.5),`${ds}: a lighter week of ${w.target} after ${prev.t}`);
      {const D=w.days.map(d=>d.i);ok(w.n>4||!D.some(d=>D.includes(d+1)&&D.includes(d+2)),`${ds}: three days running: ${D}`);}
      if(i>12&&c.o.km&&i%30===20)ok(/\d+ km/.test(w.habit),'no weekly card');
      if(w.kind==='build')prev={t:Math.max(w.target,prev?prev.t*0.8:0),phase:w.phase};if(h.off)prev={...prev,off:1};
      if(shots&&((i===4&&/3 runs$/.test(n))||(i===13&&/3 runs$/.test(n))||(i===4&&/km 35$/.test(n))))await pic('#plan-cal-wrap',`open-${n.slice(0,2)}-${i}`);
      await p.evaluate(train,h);
    }
    const end=await p.evaluate(look);if(c.reach)ok(reached,`never reached ${c.K} km`);if(!c.o.km&&!/misses/.test(n)){ok(tests>=2&&tests<=5,`${tests} 5K tests in ${N} weeks`);}
    if(/struggles/.test(n))ok(true);ok(!errs.length,'errors: '+errs.slice(0,3));say[0]+=`: ${c.K} km ${reached?'in week '+reached:'not reached'}${tests?`, ${tests} tests`:''}, longest ${big}, v ${end&&end.v}`;console.log(say.join('\n'));await ctx.close();};
  const todo=Object.entries(C).filter(([n])=>!only||n.includes(only));await Promise.all([1,2,3,4,5].map(async()=>{while(todo.length)await one(todo.shift());}));
  // On the way: a race in the week, a big race further off, an ill morning, a new number, a different goal
  if(!only||only==='way'){const ok=(v,m)=>{if(!v){bad++;console.log('  ✗ on the way: '+m);}},ctx=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});await ctx.route(/^https?:\/\/(?!localhost)/,r=>r.abort());const p=await ctx.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));
    await p.clock.setFixedTime(new Date('2027-01-04T06:30'));await p.goto(`http://localhost:${port}/index.html`);await p.waitForTimeout(100);await p.evaluate(setUp,{runs:3,now:[3,'20','8'],time:'27:00'});await p.evaluate(()=>setupClose());
    for(const d of['04','11','18','25']){await p.clock.setFixedTime(new Date(`2027-01-${d}T06:30`));await p.evaluate(train,{how:'good'});}
    await p.clock.setFixedTime(new Date('2027-02-01T06:30'));await p.evaluate(()=>{state.race={name:'Park 10K',date:'2027-02-07',km:10,goalTime:'',priority:'B'};saveState();_flushState();});let w=await p.evaluate(look);
    ok(w.kind==='race'&&!w.long&&!w.q.length&&w.days.some(d=>d.type==='Race'),'the race should take the long run: '+JSON.stringify(w.days));ok(/counts as this week's long run/.test(w.why),w.why);
    await p.evaluate(()=>{state.race={name:'Autumn Marathon',date:'2027-10-10',km:42.2,goalTime:'',priority:'A'};saveState();_flushState();});w=await p.evaluate(look);ok(w.kind!=='race'&&/isn't building towards it/.test(w.card),'a far-off race needs a word');
    const hard=w.days.find(d=>d.type==='Tempo');ok(hard,'no hard session');await p.evaluate(to=>{const R=loadRunData();getCalendarWeek(0).days.filter(d=>d.ds<to).forEach(d=>d.planned.forEach(s=>R.push({date:d.ds,km:s.km,time:'40:00',effort:'Easy',note:'',ts:1,loggedAt:+new Date(d.ds+'T09:00')})));saveRunData(R);_flushState();},hard.ds);
    await p.clock.setFixedTime(new Date(hard.ds+'T06:30'));await p.evaluate(()=>{const d=loadMorningData();for(let i=1;i<20;i++)d[_dsAgo(i)]={sleep:80,feel:4,tags:[]};d[dk(today())]={feel:1,sleep:40,tags:['ill']};saveMorningData(d);_resetPlanMemos();});w=await p.evaluate(look);
    ok(/You said you're ill/.test(w.today)&&/Keep it normal/.test(w.today),'an ill morning: '+w.today.slice(0,200));ok(/What changed this week/i.test(w.card),'the week should say what changed');await p.evaluate(()=>setRough('normal'));w=await p.evaluate(look);ok(w.days.some(d=>d.ds===hard.ds&&d.type==='Tempo'),'keep it normal');
    const G=await p.evaluate(()=>{const o=[];state.app.goal={type:'kmWeekly',weeklyKm:30};saveState();renderToday();o.push(activeGoal().W.K);setAppWeeklyKm(24);renderToday();o.push(activeGoal().W.K);delete state.app.goal;renderToday();o.push(activeGoal()&&activeGoal().kind,!!state.openPlan);return o;});ok(JSON.stringify(G)==='[30,24,null,false]','changing goal: '+JSON.stringify(G));
    ok(!errs.length,'errors '+errs);console.log('on the way: race, far-off race, ill, new number, no goal');}
  await b.close();srv.close();console.log(bad?`${bad} problem${bad===1?'':'s'}`:'all good');process.exitCode=bad?1:0;
})();
