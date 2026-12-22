// A recent injury: asked in set-up and "Train for a race", and the plan is gentler in the ways it says it is.
//   node tests/injury.js            must print "all good"   (--print shows the weeks, --shots DIR saves pictures)
const http=require('http'),fs=require('fs'),path=require('path'),{chromium}=require('playwright');
const root=path.join(__dirname,'..'),port=9800+Math.floor(Math.random()*150),print=process.argv.includes('--print'),shots=process.argv.includes('--shots')&&process.argv[process.argv.indexOf('--shots')+1];
const srv=http.createServer((q,s)=>{let p=q.url.split('?')[0];if(p==='/')p='/index.html';fs.readFile(root+p,(e,d)=>{if(e){s.writeHead(404);return s.end();}s.writeHead(200,{'Content-Type':{'.html':'text/html','.js':'text/javascript','.woff2':'font/woff2'}[path.extname(p)]||'application/octet-stream'});s.end(d);});}).listen(port);
let bad=0;const ok=(v,m)=>{if(!v){bad++;console.log('  ✗ '+m);}};
const RACES={'5K':{now:['24','9'],race:['2027-03-28',5,'22:45']},'10K':{now:['32','11'],race:['2027-04-11',10,'47:30']},half:{now:['36','14'],race:['2027-04-25',21.1,'1:46:00']},marathon:{now:['46','24'],race:['2027-04-25',42.2,'3:50:00']},'first half':{first:1,now:['18','8'],race:['2027-05-02',21.1,'']},'half, no time':{now:['16','7'],race:['2027-03-07',21.1,'2:05:00']}};
(async()=>{
  const b=await chromium.launch();
  const open=async(o,inj)=>{const c=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'block',colorScheme:'dark',deviceScaleFactor:shots?2:1});await c.route(/^https?:\/\/(?!localhost)/,r=>r.abort());const p=await c.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));
    await p.clock.setFixedTime(new Date('2027-01-04T06:30:00'));await p.goto(`http://localhost:${port}/index.html`);await p.waitForTimeout(100);
    const ask=await p.evaluate(([o,inj])=>{openSetup();Object.assign(_su,{name:'Test',hr:false,goal:o.first?'race':'faster',runsWk:4,best:''});Object.assign(_su.now,{runs:3,km:o.now[0],longest:o.now[1],dist:'10K',time:'52:00',inj});
      state.race={name:'Race',date:o.race[0],km:o.race[1],goalTime:o.race[2],priority:'A'};_su.i=_suSteps().findIndex(x=>x[0]==='now');setupRender();return document.getElementById('setup').innerText;},[o,inj]);
    return{p,errs,ask};};
  const read=p=>p.evaluate(()=>{setupFinish();const page=document.getElementById('setup').innerText;setupClose();const W=activeGoal().W;
    return{page,gentle:W.gentle,card:document.getElementById('plan-cal-wrap').innerText,W:W.list.filter(x=>x.wk&&x.phase!=='race').map(x=>({mon:x.mon,wk:x.wk,phase:x.phase,kind:x.kind,long:x.spec.long,lg:x.spec.longGoal,easy:x.spec.easy,q:x.spec.q.filter(q=>q.kind!=='medium').map(q=>q.kind+' '+q.detail),why:(_weekWhy(x.mon)||{}).change}))};});
  await Promise.all(Object.entries(RACES).map(async([n,o])=>{
    const R={};for(const inj of['','ok','past','now']){const x=await open(o,inj);ok(/cut back your running in the last 6 months\?/i.test(x.ask),`${n}: not asked`);ok(!inj||{ok:/get the normal plan/,past:/start gently/,now:/start very gently/}[inj].test(x.ask)&&/stress fracture/.test(x.ask),`${n}: doesn't say what it means`);
      if(inj==='now')ok(/See a physio first/.test(x.ask),'should send them to a physio');
      if(shots&&n==='half'&&inj==='now'){await x.p.evaluate(()=>{document.getElementById('setup').style.cssText='position:static;height:auto;overflow:visible';});await x.p.locator('#setup').screenshot({path:path.join(shots,'inj-ask.png')});}
      R[inj]=await read(x.p);if(shots&&n==='marathon'&&inj==='past'){await x.p.evaluate(()=>{_su={plan:true,view:true};_suShow();document.getElementById('setup').style.cssText='position:static;height:auto;overflow:visible';});await x.p.locator('#setup').screenshot({path:path.join(shots,'inj-plan.png')});}
      ok(!x.errs.length,`${n} ${inj}: ${x.errs}`);
      if(print){console.log(`${n} [${inj||'none'}] ${JSON.stringify(R[inj].gentle)}`);R[inj].W.forEach(w=>console.log(`   ${w.mon} ${w.phase.padEnd(21)} ${String(w.long).padStart(4)}${w.lg?`(${w.lg})`:''} easy ${w.easy}  ${w.q.join(' + ')}`));}}
    ok(JSON.stringify(R.ok.W)===JSON.stringify(R[''].W)&&!R.ok.gentle,`${n}: back three months should be the normal plan`);ok(/A normal plan, with an eye on the old injury/.test(R.ok.page),`${n}: back three months gets no word on the page`);
    const N=R[''];ok(!N.gentle&&!/injury/i.test(N.page.replace(/get hurt/g,'')),`${n}: gentler without an injury`);
    for(const inj of['past','now']){const G=R[inj],g=G.gentle,at=`${n} ${inj}`;ok(g&&g.quiet>=2,`${at}: ${JSON.stringify(g)}`);if(!g)continue;
      ok(G.W.every(w=>w.wk>g.quiet||!w.q.length&&!w.lg),`${at}: hard running in the quiet weeks`);ok(G.W.every(w=>w.q.length<=1),`${at}: two hard sessions in a week`);
      ok(G.W.some(w=>w.q.length),`${at}: never any hard running`);ok(/Gentler, (after your injury|while your injury settles)/.test(G.page)&&/not a guarantee/.test(G.page),`${at}: the plan page doesn't explain it`);
      ok(/Nothing hard this week, because of your injury/.test(G.card),`${at}: the week doesn't say why`);const f=G.W.find(w=>w.mon===g.from);ok(f&&f.q.length&&/first hard session/.test(f.why),`${at}: the first hard week should say so`);
      const top=w=>Math.max(...w.map(x=>x.long||0));ok(top(G.W)>=top(N.W)-4.1,`${at}: peaks at ${top(G.W)}, ${top(N.W)} without`);
      if(g.twice){let m=0,seen=0;G.W.filter(w=>w.kind==='build').forEach(w=>{if(w.long>m+0.4){if(m&&w.wk>2&&m>+o.now[1]+0.4)ok(seen>=2,`${at}: ${w.mon} went past ${m} km after running it once`);m=w.long;seen=1;}else if(w.long>=m-0.5)seen++;});}
    }
    console.log(`${n}: ${['past','now'].map(k=>`${k} quiet ${R[k].gentle&&R[k].gentle.quiet}, twice ${R[k].gentle&&R[k].gentle.twice}, longest ${Math.max(...R[k].W.map(x=>x.long||0))}`).join(' · ')} · without ${Math.max(...N.W.map(x=>x.long||0))}`);}));
  await b.close();srv.close();console.log(bad?`${bad} problem${bad===1?'':'s'}`:'all good');process.exitCode=bad?1:0;
})();
