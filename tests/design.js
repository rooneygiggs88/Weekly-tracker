// Does every page follow the same design? Walks the whole app (tabs, forms, sheets, a gym session, race mode) and reads the
// styles off what's on screen. The rules are at RULES below.
//   node tests/design.js [light|dark]   must print "all good"   (--list prints every breach with where it is, --shots DIR saves the pages)
const fs=require('fs'),path=require('path'),http=require('http'),{chromium}=require('playwright');const root=path.join(__dirname,'..'),{seed}=require('./moments.js');
const file=process.env.PAGE||path.join(root,'index.html'),A=process.argv,schemes=A.includes('dark')?['dark']:A.includes('light')?['light']:['light','dark'],list=A.includes('--list'),si=A.indexOf('--shots'),shots=si>0?A[si+1]:null;
if(shots)fs.mkdirSync(shots,{recursive:true});
const _ps=fs.readFileSync(path.join(__dirname,'paces.js'),'utf8'),{setUp}=new Function(_ps.slice(_ps.indexOf('function setUp(o)'),_ps.indexOf('(async()=>{'))+';return{setUp};')();
const audit=()=>{
  const out=[],seen=new Set(),vis=e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>1&&r.height>1&&s.visibility!=='hidden'&&+s.opacity>0.02;};
  const top=[...document.querySelectorAll('.modal-overlay.open')].pop(),roots=top?[top]:[...document.querySelectorAll('.page.active')];
  const probe=document.createElement('i');document.body.appendChild(probe);const col=v=>{probe.style.color='';probe.style.color=v;return getComputedStyle(probe).color;};
  const old=matchMedia('(prefers-color-scheme: dark)').matches?[]:['var(--accent2)'].map(col),ink=col('var(--text)');const cc={};['var(--text)','var(--accent)'].forEach(v=>cc[v]=col(v));const col0=v=>cc[v];probe.remove();
  const own=e=>[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim());
  const say=(rule,e,x='')=>{const c=(e.className&&e.className.baseVal===undefined?e.className:'')||'',id=e.closest('[id]'),k=rule+'|'+c+'|'+x;if(seen.has(k))return;seen.add(k);out.push({rule,cls:String(c).slice(0,50)||e.tagName.toLowerCase(),in:id?id.id:'',t:(e.innerText||'').trim().replace(/\s+/g,' ').slice(0,40),x});};
  for(const R of roots)for(const e of R.querySelectorAll('*')){
    if(e.closest('svg,canvas,.xm,.adv,#year-goal-wrap .ql-x')||!vis(e))continue;const s=getComputedStyle(e),tx=own(e),fam=s.fontFamily.toLowerCase(),px=parseFloat(s.fontSize);
    // RULES
    if(tx&&/mono|courier|menlo/.test(fam)&&!/inter|barlow/.test(fam.split(',')[0]))say('typewriter font',e);
    if(tx&&s.color!==ink&&old.includes(s.color)&&!['rgb(255, 255, 255)','rgb(12, 12, 11)'].includes(s.color))say('old green text',e,s.color);
    if(tx&&s.textTransform==='uppercase'&&e.textContent.trim().length>2)say('capitals',e);
    if(['Top','Right','Bottom','Left'].some(d=>s['border'+d+'Style']==='dashed'&&parseFloat(s['border'+d+'Width'])>0))say('dashed box',e);
    if(parseFloat(s.borderLeftWidth)>=3&&!(parseFloat(s.borderRightWidth)>=1))say('stripe down the side',e);
    const bf=getComputedStyle(e,'::before');if(bf.content!=='none'&&bf.position==='absolute'&&parseFloat(bf.width)>=2&&parseFloat(bf.width)<=6&&parseFloat(bf.height)>=30&&bf.left==='0px'&&bf.display!=='none')say('stripe down the side',e,'::before');
    if(/(^| )(chart-card|rd-card|train-header|page-header)( |$)/.test(e.className)&&[s.backgroundImage,bf.display==='none'?'':bf.backgroundImage].some(g=>/gradient/.test(g)))say('gradient on a box',e);
    if(tx&&/[a-z0-9]/i.test(e.textContent)&&!e.closest('[disabled],.xm,.wr-ban i')){let q=e,bg=null,img=false;while(q){const g=getComputedStyle(q);if(g.backgroundImage!=='none'){img=true;break;}const m=g.backgroundColor.match(/[\d.]+/g).map(Number);if(/^rgb/.test(g.backgroundColor)&&(m[3]===undefined||m[3]>0.9)){bg=m;break;}if(!/^rgb/.test(g.backgroundColor)||m[3]>0.05){img=true;break;}q=q.parentElement;}
      const f=/^rgb/.test(s.color)?s.color.match(/[\d.]+/g).map(Number):null;if(!img&&bg&&f&&!(f[3]<0.9)){const L=c=>{const [r,g,b]=c.slice(0,3).map(v=>(v/=255)<=0.03928?v/12.92:((v+0.055)/1.055)**2.4);return 0.2126*r+0.7152*g+0.0722*b;},x=L(f),y=L(bg),k=(Math.max(x,y)+0.05)/(Math.min(x,y)+0.05);if(k<2.2)say("can't be read",e,k.toFixed(1)+':1');}}
    if(tx&&/ — /.test([...e.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join('')))say('long dash',e);
    const tn=e.tagName==='BUTTON'&&e.offsetHeight>=26&&e.innerText.trim().length>2&&e.innerText.trim().length<40&&document.createTreeWalker(e,4,n=>/[a-z0-9]/i.test(n.textContent)?1:2).nextNode();if(tn&&!/barlow/.test(getComputedStyle(tn.parentElement).fontFamily.toLowerCase().split(',')[0]))say('button not in the display font',e,px+'px');
    if(tx&&+s.fontWeight>=600&&px>=14.5&&e.textContent.trim().length>2&&e.textContent.trim().length<44&&!/barlow/.test(fam.split(',')[0])&&!['INPUT','SELECT','TEXTAREA','BUTTON'].includes(e.tagName)&&!e.closest('p,li,button,label')&&s.display!=='inline')say('heading not in the display font',e,px+'px');
    if(tx&&+s.fontWeight>=600&&px<=13.5&&s.color!==ink&&e.textContent.trim().length>45)say('bold small print',e,px+'px');
    if(e.tagName==='BUTTON'&&/(^| )(active|on)( |$)/.test(e.className)&&!e.closest('.nav')){const f=s.backgroundColor;if(![col0('var(--text)'),col0('var(--accent)')].includes(f)&&!/habit|goal|hb-|h2-|tk-/.test(e.className))say('selected, but not filled',e,f);}
    if(tx&&/chart-card-title|(^| )(card-title|rm-title)/.test(e.className)&&!/barlow/.test(fam.split(',')[0]))say('title not in the display font',e);
  }
  return out;
};
const J=[['today'],['today-rd',()=>{showPage('today');if(!document.querySelector('.rd-now'))toggleFold('rd',true);}],
['log-ran',()=>{showPage('train');switchTrainTab('run');}],['log-gym',()=>switchTrainTab('gym')],['log-history',()=>switchTrainTab('history')],
...['overview','running','gym','wellness'].map(t=>['trends-'+t,t=>{showPage('trends');switchTrendsTab(t);},t]),['me',()=>{showPage('me');meSetTab('overview');}],['me-lifts',()=>meShowLiftPBs()],['me-plan',()=>meSetTab('body')],
['s-settings',()=>openModal('settings-modal')],['s-log',()=>openModal('train-picker-modal')],['s-checkin',()=>openMorningModal()],['s-how',()=>openReadinessInfo()],['s-weight',()=>openModal('body-comp-goal-modal')],['s-year',()=>openModal('year-goal-modal')],['s-goal',()=>openModal('goal-modal')],['s-race',()=>openRaceModal()],
['log-form',()=>{saveRunData(loadRunData().filter(r=>r.date!==dk(today())));showPage('train');switchTrainTab('run');}],['today-notchecked',()=>{const M=loadMorningData();delete M[dk(today())];saveMorningData(M);showPage('today');renderToday();}],
['gym-live',()=>{showPage('train');switchTrainTab('gym');buildGymSession('Strength');}],
['bad-today',()=>{document.body.classList.remove('gym-live');const M=loadMorningData();M[dk(today())]={sleep:35,hrv:36,rhr:62,feel:1};saveMorningData(M);state.folds={rd:{ds:dk(today()),open:true}};showPage('today');renderToday();}],['bad-run',()=>{showPage('train');switchTrainTab('run');}],['bad-gym',()=>{gymDraft=null;switchTrainTab('gym');}],
['race-today',()=>{document.body.classList.remove('gym-live');state.race={id:'r1',name:'Spring Marathon',date:'2027-04-18',km:42.2,goalTime:'3:55:00'};saveState();showPage('today');renderToday();}],['race-me',()=>{showPage('me');meSetTab('body');}],['s-weigh',()=>openHealthModal()],['s-nic',()=>openVapingModal()],['s-back',()=>openBackfillModal()],['s-run',()=>openRunDetail(loadRunData().length-1)],['s-plan',()=>openUsualWeek()],['s-meals',()=>openMealsWeek()],['s-shop',()=>openShoppingList()],['s-review',()=>openModal('year-review-modal')],['s-compare',()=>openModal('compare-modal')],
['plan-setup',setUp,{recent:['10K','49:00'],runs:4,now:[4,40,16],race:['Spring Marathon','2027-05-16',42.2,'3:59:00']}],['plan-today',()=>{state.folds={plan:{ds:dk(today()),open:true},'goal-how':{ds:dk(today()),open:true},rd:{ds:dk(today()),open:true}};showPage('today');renderToday();}],['plan-me',()=>{showPage('me');meSetTab('body');}],['plan-log',()=>{showPage('train');switchTrainTab('run');}]];
(async()=>{const srv=http.createServer((q,s)=>{const p=q.url.split('?')[0];fs.readFile(p==='/'?file:path.join(root,path.normalize(p)),(e,d)=>{s.writeHead(e?404:200,{'Content-Type':p==='/'?'text/html':p.endsWith('woff2')?'font/woff2':'application/octet-stream'});s.end(d||'');});});await new Promise(r=>srv.listen(0,r));
const b=await chromium.launch(),all=[];let bad=0;await Promise.all(schemes.map(async sch=>{const c=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:shots?1.5:1,colorScheme:sch,serviceWorkers:'block',reducedMotion:'reduce'});await c.route(/^https?:\/\/(?!localhost)/,r=>r.abort());const p=await c.newPage(),u=`http://localhost:${srv.address().port}/`;p.on('pageerror',e=>{bad++;console.log('  ✗ page error: '+e.message);});
const at=async()=>{await p.goto(u);await p.waitForFunction(()=>typeof renderToday==='function'&&document.getElementById('today-habits'));await p.waitForTimeout(200);};
await p.clock.setFixedTime(new Date('2026-12-28T14:00'));await at();await p.evaluate(()=>saveGarminCfg({...garminCfg(),on:true,url:'https://example.invalid',pw:'x'}));await p.evaluate(`(${seed})(${JSON.stringify({garmin:1,gym:1,runs:1,habits:1,goal:1700,to:'2026-12-27'})})`);
await p.evaluate(()=>{const ds=dk(today()),M=loadMorningData();M[ds]={sleep:78,hrv:60,rhr:48,feel:3};saveMorningData(M);_markCelebrated(GM_ERA_KEY);saveRunData([...loadRunData(),{date:ds,km:10,time:'52:30',effort:'Tempo',hr:158,note:'',ts:Date.now(),loggedAt:Date.now()}]);saveState();_flushState();});await at();
await p.addStyleTag({content:'*,*::before,*::after{transition:none!important}.gfx,.toast,.nav{display:none!important}'});
for(const [n,f,a] of J){try{await p.evaluate(()=>document.querySelectorAll('.modal-overlay').forEach(m=>m.classList.remove('open')));if(f)await p.evaluate(f,a);await p.waitForTimeout(250);all.push(...(await p.evaluate(audit)).map(x=>({...x,page:n,sch})));
  if(shots){if(n.startsWith('s-')){await p.addStyleTag({content:'.modal-overlay.open{overflow:visible!important}.modal-overlay.open>*{max-height:none!important}'});await p.setViewportSize({width:390,height:1500});}await p.waitForTimeout(250);await p.screenshot({path:path.join(shots,`${sch}-${n}.png`),fullPage:!n.startsWith('s-')});await p.setViewportSize({width:390,height:844});}}catch(e){bad++;console.log(`  ✗ ${n}: ${String(e.message).slice(0,200)}`);}}
await c.close();}));await b.close();srv.close();
const G={};all.forEach(x=>{const k=x.rule+' · '+x.cls;(G[k]=G[k]||{...x,n:new Set()}).n.add(x.page);});const L=Object.values(G).sort((a,b)=>a.rule.localeCompare(b.rule));bad+=L.length;
if(L.length){const T={};L.forEach(x=>T[x.rule]=(T[x.rule]||0)+1);console.log(Object.entries(T).map(([k,n])=>`  ✗ ${k}: ${n}`).join('\n'));if(list)L.forEach(x=>console.log(`${x.rule} | .${x.cls} | #${x.in} | "${x.t}" ${x.x} | ${[...x.n].join(' ')}`));}
console.log(bad?`\n${bad} problem${bad===1?'':'s'}`:'\nall good');process.exit(bad?1:0);})();
