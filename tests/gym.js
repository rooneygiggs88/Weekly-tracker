// Gym: how often and which days, picked from Me > Goals.   node tests/gym.js      must print "all good"   (--shots DIR)
const http=require('http'),fs=require('fs'),path=require('path'),{chromium}=require('playwright');
const file=process.env.PAGE||path.join(__dirname,'..','index.html'),si=process.argv.indexOf('--shots'),shots=si>0?process.argv[si+1]:null,port=9800+Math.floor(Math.random()*90);
const srv=http.createServer((q,s)=>{const p=q.url.split('?')[0],f=p==='/'?file:path.join(__dirname,'..',path.normalize(p));fs.readFile(f,(e,d)=>{if(e){s.writeHead(404);return s.end();}s.writeHead(200,{'Content-Type':p==='/'?'text/html':p.endsWith('.woff2')?'font/woff2':'application/octet-stream'});s.end(d);});}).listen(port);
const seed=/function seed\(\)\{[\s\S]*?\n\}/.exec(fs.readFileSync(path.join(__dirname,'new-goal.js'),'utf8'))[0];
let bad=0;
const PH={
  'year goal':()=>{},
  'race plan':()=>{state.racePlan={v:1,race:{date:'2027-04-18',km:42.2},start:'2026-12-28',tmpl:'marathon-faster',never:false,runner:{..._runnerNow().runner},runs:5,name:'Manchester Marathon'};},
  'set-up':()=>{delete state.yearRunGoal;state.app={v:1,at:Date.now(),mods:{gym:true,habits:true},goal:{type:'race'},runs:3,now:{runs:3,kmWeek:40,longest:20},hr:false};state.builtinTargets={gym:2};},
  'limits set':()=>{state.availCustom=true;state.avail=[0,1,2,3,4,5,6].map(i=>({run:i!==0,long:i>=5,gym:true}));},
};
const weeks=()=>[0,1,2,3].map(o=>{const w=getCalendarWeek(o);return w?{kind:w.kind,gym:w.days.filter(d=>d.gym).map(d=>d.i),runs:JSON.stringify(w.days.map(d=>(d.planned||[]).map(s=>[s.type,s.km])))}:null;}).filter(Boolean);
(async()=>{const b=await chromium.launch();
  const open=async fn=>{const c=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:shots?2:1,serviceWorkers:'block',colorScheme:'light',reducedMotion:'reduce'});await c.route(/^https?:\/\/(?!localhost)/,r=>r.abort());const p=await c.newPage();p.setDefaultTimeout(12000);p.errs=[];p.on('pageerror',e=>p.errs.push(e.message));p.on('dialog',d=>d.accept());
    await p.clock.setFixedTime(new Date('2026-12-28T07:30:00'));await p.goto(`http://localhost:${port}/`);await p.waitForTimeout(150);await p.evaluate('('+seed+')()');await p.evaluate(`(${fn})();_flushState()`);await p.reload();await p.waitForTimeout(200);
    p.tap=(q,t)=>p.locator(q,t?{hasText:t}:undefined).first().click();p.sheet=async()=>{await p.evaluate(()=>{showPage('me');meSetTab('body');});await p.locator('#me-content button[onclick*="openGymSheet"]').first().click();};
    p.week=async()=>{await p.evaluate(()=>_flushState());await p.reload();await p.waitForTimeout(200);return p.evaluate(weeks);};return p;};
  await Promise.all([...Object.entries(PH).map(async([n,fn])=>{const ok=(v,m)=>{if(!v){bad++;console.log(`  ✗ ${n}: ${m}`);}};const p=await open(fn);try{
      const w0=await p.evaluate(weeks);ok(w0.length>=2,'no weeks');const base=w0.map(w=>w.gym.length).join();const same=w=>w.map(x=>x.runs).join()===w0.map(x=>x.runs).join();
      // One a week, coach's choice
      await p.sheet();if(shots&&n==='year goal')await p.screenshot({path:path.join(shots,'gym1.png')});await p.tap('#session-detail-content .su-seg button',/^1$/);await p.tap('#session-detail-content .su-go');
      let w=await p.week();ok(w.every(x=>x.gym.length<=1)&&w.some(x=>x.gym.length===1),'1 a week gave '+w.map(x=>x.gym));ok(same(w),'1 a week moved the runs');
      // Two, on Tuesday and Friday only
      await p.sheet();await p.tap('#session-detail-content .su-seg button',/^2$/);for(const i of[0,2,3,5,6])await p.locator('#session-detail-content .su-days button').nth(i).click();
      ok(/Always Tue and Fri/.test(await p.locator('#session-detail-content').innerText()),'the sheet should say Tue and Fri');if(shots&&n==='year goal')await p.screenshot({path:path.join(shots,'gym2.png')});
      await p.tap('#session-detail-content .su-go');w=await p.week();ok(w.every(x=>x.gym.every(i=>i===1||i===4))&&w.some(x=>x.gym.length===2),'Tue and Fri gave '+w.map(x=>x.gym.join('+')));ok(same(w),'picking days moved the runs');
      await p.evaluate(()=>{showPage('me');meSetTab('body');});ok(/2× per week · Tue, Fri/.test(await p.locator('#me-content').innerText()),'the Goals list should say which days');
      // Too few days can't be saved
      await p.sheet();await p.locator('#session-detail-content .su-days button').nth(1).click();ok(await p.locator('#session-detail-content .su-go').isDisabled(),'saved 2 sessions on 1 day');await p.evaluate(()=>closeModal('session-detail-modal'));
      console.log(`${n}: gym days a week ${base} -> Tue/Fri ${w.map(x=>x.gym.map(i=>'MTWTFSS'[i]).join('+')||'-').join(' ')}`);
      // Just log it: none planned, no target, still loggable
      await p.sheet();await p.tap('#session-detail-content .su-seg button','Just log it');await p.tap('#session-detail-content .su-go');w=await p.week();ok(w.every(x=>!x.gym.length),'just log it still plans gym: '+w.map(x=>x.gym));ok(same(w),'just log it moved the runs');
      ok(await p.evaluate(()=>modOn('gym')&&!allSessionGoals().some(g=>g.id==='gym')&&getWeeklyQuota().every(g=>g.id!=='gym')),'a target is still there');
      const t=await p.evaluate(()=>{showPage('today');return document.getElementById('page-today').innerText;});ok(!/since the gym|Gym 0 \/|undefined|NaN/i.test(t),'Today still asks for gym');
      await p.tap('.nav-btn','Log');ok(/gym|strength/i.test(await p.locator('.modal-overlay.open').innerText()),'no way to log gym');await p.evaluate(()=>document.querySelectorAll('.modal-overlay.open').forEach(m=>m.classList.remove('open')));
      await p.evaluate(()=>{showPage('trends');switchTrendsTab('gym');});ok(!/undefined|NaN/.test(await p.evaluate(()=>document.querySelector('.page.active').innerText)),'odd words in Trends');
      // Back to two on any day: as it was
      await p.sheet();await p.tap('#session-detail-content .su-seg button',/^2$/);for(const i of[0,2,3,5,6])await p.locator('#session-detail-content .su-days button').nth(i).click();await p.tap('#session-detail-content .su-go');w=await p.week();ok(JSON.stringify(w)===JSON.stringify(w0),'putting it back changed something: '+w.map(x=>x.gym)+' was '+w0.map(x=>x.gym));
    }catch(e){ok(false,String(e.message).split('\n').slice(0,3).join(' '));}ok(!p.errs.length,'errors '+p.errs.slice(0,2));await p.context().close();}),
  (async()=>{const n='own days',ok=(v,m)=>{if(!v){bad++;console.log(`  ✗ ${n}: ${m}`);}};const p=await open(()=>{state.planMode='manual';state.weekPlan=['Rest','Run','Push','Run','Rest','Run','Run'];state.weekPlanGym=new Array(7).fill(null);});try{
      const w0=await p.evaluate(weeks);await p.sheet();ok(/setting your own days/.test(await p.locator('#session-detail-content').innerText())&&!(await p.locator('#session-detail-content .su-days').count()),'should point to the Plan card');await p.tap('#session-detail-content .su-seg button',/^1$/);await p.tap('#session-detail-content .su-go');
      const w=await p.week();ok(JSON.stringify(w.map(x=>x.gym))===JSON.stringify(w0.map(x=>x.gym)),'their own days moved');}catch(e){ok(false,String(e.message).slice(0,200));}ok(!p.errs.length,'errors '+p.errs.slice(0,2));await p.context().close();})()]);
  await b.close();srv.close();console.log(bad?`${bad} problem${bad===1?'':'s'}`:'all good');process.exitCode=bad?1:0;
})();
