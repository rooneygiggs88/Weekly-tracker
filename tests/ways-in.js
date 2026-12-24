// An existing phone, moved by backup file, tapping its way to a plan and hiding parts of the app: every step is a real
// tap, whatever races are saved.   node tests/ways-in.js      must print "all good"   (--shots DIR saves pictures)
const http=require('http'),fs=require('fs'),os=require('os'),path=require('path'),{chromium}=require('playwright');
const file=process.env.PAGE||'index.html',root=process.env.PAGE?path.dirname(file):path.join(__dirname,'..'),port=9700+Math.floor(Math.random()*90),si=process.argv.indexOf('--shots'),shots=si>0?process.argv[si+1]:null;
const srv=http.createServer((q,s)=>{let p=q.url.split('?')[0];if(p.endsWith('/'))p+='index.html';fs.readFile(root+p,(e,d)=>{if(e){s.writeHead(404);return s.end();}s.writeHead(200,{'Content-Type':{'.html':'text/html','.js':'text/javascript','.woff2':'font/woff2'}[path.extname(p)]||'application/octet-stream'});s.end(d);});}).listen(port);
const seed=/function seed\(\)\{[\s\S]*?\n\}/.exec(fs.readFileSync(path.join(__dirname,'new-goal.js'),'utf8'))[0];
let bad=0;const RACE=(date,km,priority)=>({name:'Test Race',date,km,goalTime:'',priority});
const PH={'no race':{race:null},'race 42 weeks off':{race:RACE('2027-10-10',42.2,'A')},'race in 12 days':{race:RACE('2027-01-04',10,'A')},'smaller race':{race:RACE('2027-03-14',10,'B')},'said not now':{race:RACE('2027-04-18',42.2,'A'),no:1},'no race, no goal':{race:null,goal:null}};
(async()=>{
  const b=await chromium.launch();
  const page=async()=>{const c=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'block',colorScheme:'dark',acceptDownloads:true});await c.route(/^https?:\/\/(?!localhost)/,r=>r.abort());const p=await c.newPage();p.errs=[];p.on('pageerror',e=>p.errs.push(e.message));p.on('dialog',d=>d.accept());
    await p.clock.setFixedTime(new Date('2026-12-24T08:30:00'));await p.goto(`http://localhost:${port}/index.html`);await p.waitForTimeout(150);return p;};
  const only=process.argv.slice(2).find((a,i,L)=>!a.startsWith('--')&&L[i-1]!=='--shots');await Promise.all(Object.entries(PH).filter(([n])=>!only||n===only).map(async([n,o])=>{
    const ok=(v,m)=>{if(!v){bad++;console.log(`  ✗ ${n}: ${m}`);}};
    const a=await page();await a.evaluate('('+seed+')()');
    const snap=await a.evaluate(o=>{state.race=o.race;if(o.goal===null)delete state.yearRunGoal;if(o.no)state.goalNo=_raceKey(o.race);_flushState();return _backupFile().blob.text();},o);await a.context().close();
    const f=path.join(os.tmpdir(),`form-backup-${process.pid}-${n.replace(/\W/g,'')}.json`);fs.writeFileSync(f,snap);
    const p=await page();const tap=(sel,t)=>p.locator(sel,t?{hasText:t}:undefined).first().click({timeout:20000});
    const shot=async(k,sel)=>{if(shots&&n==='no race')await(sel?p.locator(sel):p).screenshot({path:path.join(shots,`way-${k}.png`)});};
    try{
      const [fc]=await Promise.all([p.waitForEvent('filechooser',{timeout:20000}),tap('#setup button','Restore')]);await fc.setFiles(f);
      await p.waitForFunction(()=>!document.getElementById('setup')&&typeof loadRunData==='function'&&loadRunData().length>50,null,{timeout:15000,polling:100}).catch(()=>{});await p.waitForTimeout(200);   // it reloads itself
      ok(await p.evaluate(()=>(!document.getElementById('setup')||document.getElementById('setup').hidden)&&loadRunData().length>50),'the backup didn\'t restore');
      const today=()=>p.evaluate(()=>document.getElementById('page-today').innerText);ok(/Train for a race/i.test(await today()),'nothing on Today leads to a plan');
      await shot('today',n==='no race, no goal'?'.nx-card':'.pl-card');ok(await p.evaluate(()=>document.querySelectorAll('#page-today .pl-tr,#page-today .gp-go').length)===1,'should be exactly one way in on Today');
      // Settings: the plan row, and hiding food
      const openSet=()=>p.evaluate(()=>openSettings());await openSet();ok(await p.locator('#plan-row').isVisible(),'no Training plan in Settings');await shot('settings');
      await tap('#app-parts-row');await tap('#session-detail-content .su-opt','Food');await tap('#session-detail-content button','Switch off');await tap('#session-detail-content button','Switch it off');
      ok(await p.evaluate(()=>!modOn('meals')&&getComputedStyle(document.querySelector('[data-mod="meals"]')).display==='none'),'food is still there');await shot('parts');
      await p.evaluate(()=>_flushState());await p.reload();await p.waitForTimeout(200);ok(await p.evaluate(()=>!modOn('meals')&&modOn('gym')),'food came back after closing the app');
      await openSet();await tap('#app-parts-row');await tap('#session-detail-content .su-opt','Food');await tap('#session-detail-content .su-pill','Just add it');ok(await p.evaluate(()=>modOn('meals')),'food won\'t come back');await p.evaluate(()=>closeModal('session-detail-modal'));
      // Me > Plan & settings: the plan and the parts come first, and nothing in Goals is stuck but running
      await tap('.nav-btn, nav button, .bottom-nav button','Me');await tap('.me-tabs button','Plan');await p.waitForTimeout(80);await shot('me');
      const top=await p.evaluate(()=>{const y=q=>{const e=document.querySelector('#me-content '+q);return e?e.getBoundingClientRect().top+scrollY:9999;};return[y('.gp-card'),y('.ap-card')];});ok(top[0]<300&&top[1]<620,'the plan and the parts should be at the top: '+top);
      const goals=()=>p.evaluate(()=>allDailyGoals().map(g=>g.id).includes('steps')+' '+modOn('gym'));
      await p.locator('#me-content .chart-card',{hasText:'10k Steps'}).locator('button',{hasText:'Hide'}).first().click();ok(await goals()==='false true','steps won\'t hide');await p.locator('#me-content button',{hasText:/^Show$/}).click();ok(await goals()==='true true','steps won\'t come back');
      await tap('#me-content .ap-chip','Gym');await tap('#session-detail-content button','Switch off gym');await tap('#session-detail-content button','Switch it off');ok(await goals()==='true false','gym won\'t hide');ok(await p.evaluate(()=>![0,1].some(i=>(getCalendarWeek(i)||{days:[]}).days.some(d=>d.gym))),'gym is still in the plan');await tap('#me-content .ap-chip','Gym');ok(/Welcome back/.test(await p.locator('#session-detail-content').innerText())===await p.evaluate(()=>loadGymData().length>0),'coming back to gym');await tap('#session-detail-content .su-go');await p.evaluate(()=>{showPage('me');meSetTab('body');});ok(await goals()==='true true','gym won\'t come back');
      if(n==='race in 12 days'){await tap('#me-content .gp-card button','Build a plan');await tap('#setup button','Cancel');}
      await p.evaluate(()=>showPage('today'));
      // To a running plan, from Today
      if(await p.locator('#page-today .gp-go').count())await tap('#page-today .gp-go');else await tap('.pl-tr');
      await p.waitForTimeout(100);await shot('sheet','#setup');
      if(await p.locator('#setup button',{hasText:'See the plan'}).count()===0){await tap('#setup button','Add a race');await p.waitForTimeout(100);
        await p.evaluate(()=>{document.getElementById('race-name-input').value='Spring Half';document.getElementById('race-date-input').value='2027-03-28';document.getElementById('race-km-input').value='21.1';});await tap('#race-modal .btn-primary');await p.waitForTimeout(100);}
      const td=p.locator('#setup .su-seg button',{hasText:'Today'});await td.click({timeout:20000});await tap('#setup button','See the plan');const pg=await p.evaluate(()=>document.getElementById('setup').innerText);ok(/The approach/i.test(pg)&&!/undefined|NaN/.test(pg),'plan page: '+pg.slice(0,200));
      await tap('#setup button','Start this plan');const t=await today();ok(await p.evaluate(()=>isRacePlan())&&/Why this week/i.test(t),'no plan running');ok(!/undefined|NaN/.test(t),'odd words');
      console.log(`${n}: ${await p.evaluate(()=>{const W=activeGoal().W,L=W.list.filter(x=>x.wk);return `${L.length} weeks, long runs ${L.map(x=>x.spec.long||0).join(' ')}`;})}`);
      await p.evaluate(()=>openSettings());ok(/See, change or stop it/.test(await p.locator('#plan-meta').innerText()),'Settings should say the plan is on');
    }catch(e){ok(false,String(e.message).split('\n').slice(0,3).join(' '));}
    fs.unlinkSync(f);ok(!p.errs.length,'errors '+p.errs.slice(0,2));await p.context().close();}));
  await b.close();srv.close();console.log(bad?`${bad} problem${bad===1?'':'s'}`:'all good');process.exitCode=bad?1:0;
})();
