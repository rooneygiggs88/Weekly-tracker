// Coach snapshot: the owner's plans, frozen. A year of simulated training on a full existing
// phone (a year km goal, races, gym, a busy week, an ill spell): each Monday and Thursday the
// plan for this week and next is recorded, then the runner logs what it said (with a few
// misses and the odd longer run) and the clock moves on. Any change to the coach must give
// the same output for these phones, byte for byte, unless the change is meant to.
//   node tests/coach-snapshot.js            write tests/out/*.json
//   node tests/coach-snapshot.js --check    and compare them with tests/golden/
//   node tests/coach-snapshot.js --accept   write straight into tests/golden/
// Needs Playwright with Chromium (require('playwright')).
const {chromium}=require('playwright');const http=require('http'),fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..'),args=process.argv.slice(2);
const outDir=path.join(__dirname,args.includes('--accept')?'golden':'out');fs.mkdirSync(outDir,{recursive:true});
const port=9100+Math.floor(Math.random()*400);
const srv=http.createServer((q,s)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p.endsWith('/'))p+='index.html';const f=path.join(root,p);
  fs.readFile(f,(e,d)=>{if(e){s.writeHead(404);return s.end();}s.writeHead(200,{'Content-Type':{'.html':'text/html','.woff2':'font/woff2','.js':'text/javascript'}[path.extname(f)]||'application/octet-stream'});s.end(d);});}).listen(port);
const SC=require('./seeds.js').scenarios;
const only=args.find(a=>!a.startsWith('--'));
const pad=n=>String(n).padStart(2,'0'),dstr=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;

// Read the plan as the app has it: this week and next, the year-goal week, and the first weeks ahead.
function readPlan(){
  const strip=s=>typeof s==='string'?s.replace(/<[^>]+>/g,'').replace(/\s+/g,' ').trim():s;
  const wk=o=>{const w=getCalendarWeek(o);if(!w)return null;
    return{mon:w.mon,kind:w.kind,target:w.target,days:w.days.map(d=>({ds:d.ds,
      planned:(d.planned||[]).map(s=>({type:s.type,km:s.km,sub:s.sub||null,title:strip(s.title)||null,desc:strip(s.desc)||null})),
      gym:d.gym&&typeof d.gym==='object'?{type:d.gym.type||null,title:strip(d.gym.title)||null}:d.gym||null,note:strip(d.note)||null}))};};
  const yg=getYearGoalWeek(0);
  return{w0:wk(0),w1:wk(1),
    year:yg?{target:yg.target,carried:yg.carried||0,weeks:(yg.plan&&yg.plan.weeks||[]).slice(0,8).map(w=>[w.mon,w.kind,w.target])}:null};
}
(async()=>{
  const b=await chromium.launch();
  for(const [name,S] of Object.entries(SC)){
    if(only&&only!==name)continue;
    const ctx=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
    await ctx.addInitScript(()=>{let s=42;Math.random=()=>{s=(s*16807)%2147483647;return(s-1)/2147483646;};});
    await ctx.route(/^https?:\/\/(?!localhost)/,r=>r.abort());   // no weather, no sync: the same answer every time
    const pg=await ctx.newPage();const errs=[];pg.on('pageerror',e=>errs.push(e.message));
    let t=new Date(S.start+'T07:30:00');
    await pg.clock.setFixedTime(t);await pg.goto(`http://localhost:${port}/index.html`);await pg.waitForTimeout(400);
    await pg.evaluate(S.seed.fn,S.seed.arg);
    const rec=[];let lastPlan=null,lastDs=null,step=0;
    const end=new Date(S.end+'T07:30:00');
    while(t<=end){
      await pg.clock.setFixedTime(t);await pg.reload();await pg.waitForTimeout(250);
      const ds=dstr(t);
      // Log what the last plan said for the days since the last look (today's run not yet).
      if(lastPlan)await pg.evaluate(({plan,from,to,seed})=>{
        const days=[...(plan.w0?plan.w0.days:[]),...(plan.w1?plan.w1.days:[])].filter(d=>d.ds>=from&&d.ds<to);
        const runs=loadRunData(),gym=loadGymData();
        days.forEach(d=>{
          const n=+d.ds.replace(/-/g,'');
          d.planned.forEach((s,j)=>{
            if(s.type!=='Race'&&(n+j)%9===4)return;                      // a missed run now and then
            const km=Math.round((s.km+((n%13===5)?1.5:0))*10)/10;          // and the odd longer one
            const pace=s.type==='Race'?285:s.type==='Tempo'?300:s.type==='Intervals'?290:s.type==='Long'?370:360;
            const sec=Math.round(km*pace),tm=`${Math.floor(sec/3600)?Math.floor(sec/3600)+':':''}${String(Math.floor(sec/60)%60).padStart(Math.floor(sec/3600)?2:1,'0')}:${String(sec%60).padStart(2,'0')}`;
            const at=new Date(d.ds+'T07:00').getTime();
            runs.push({date:d.ds,km,time:tm,note:'',effort:s.type==='Long'?'Long Run':s.type==='Race'?'Race':s.type==='Tempo'?'Tempo':s.type==='Intervals'?'Intervals':'Easy',
              startTime:'07:00',ts:at,hr:s.type==='Easy'||s.type==='Long'?146:166,loggedAt:at+36e5});
          });
          if(d.gym&&n%5!==2){const at=new Date(d.ds+'T18:00').getTime();
            gym.push({date:d.ds,type:(d.gym.type||'Push'),superset:false,exercises:[{name:'Bench Press',sets:[{weight:'70',reps:'8'},{weight:'70',reps:'8'}]}],notes:'',ts:at,endTs:at+45*60e3,effort:'Solid'});}
        });
        saveRunData(runs);saveGymData(gym);_flushState();
      },{plan:lastPlan,from:lastDs,to:ds});
      if(S.events&&S.events[ds]){await pg.evaluate(S.events[ds]);await pg.reload();await pg.waitForTimeout(250);}
      const plan=await pg.evaluate(readPlan);
      rec.push({ds,...plan});
      lastPlan=plan;lastDs=ds;
      t=new Date(t.getTime()+(t.getDay()===1?3:4)*864e5);step++;     // Monday, then Thursday
    }
    const out={scenario:name,samples:rec.length,errors:errs,rec};
    fs.writeFileSync(path.join(outDir,name+'.json'),JSON.stringify(out,null,1));
    console.log(name,rec.length,'samples',errs.length?'ERRORS '+errs.slice(0,3).join(' | '):'no errors');
    await ctx.close();
  }
  await b.close();srv.close();
  if(args.includes('--check')){
    let bad=0;
    for(const name of Object.keys(SC)){if(only&&only!==name)continue;
      const g=path.join(__dirname,'golden',name+'.json'),o=path.join(outDir,name+'.json');
      if(!fs.existsSync(g)){console.log(name,'no golden file');bad++;continue;}
      const A=JSON.parse(fs.readFileSync(g)),B=JSON.parse(fs.readFileSync(o));
      const diffs=A.rec.map((r,i)=>JSON.stringify(r)===JSON.stringify(B.rec[i])?null:r.ds).filter(Boolean);
      if(diffs.length||A.rec.length!==B.rec.length){bad++;console.log(name,'DIFFERS at',diffs.slice(0,8).join(', '),diffs.length>8?`(+${diffs.length-8} more)`:'');}
      else console.log(name,'identical');
    }
    process.exitCode=bad?1:0;
  }
})();
