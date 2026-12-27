// Reading: setting it up, finding the cover (against a pretend Open Library), "phone down" and the morning after, pages, the drift, a finished book, the shelf, the year turning.
//   node tests/books.js      must print "all good"   (--shots DIR saves the screens)
const http=require('http'),fs=require('fs'),path=require('path'),{chromium}=require('playwright');
const file=process.env.PAGE||path.join(__dirname,'..','index.html'),si=process.argv.indexOf('--shots'),shots=si>0?process.argv[si+1]:null,port=20000+Math.floor(Math.random()*20000);
const srv=http.createServer((q,s)=>{const p=q.url.split('?')[0],f=p==='/'?file:path.join(__dirname,'..',path.normalize(p));fs.readFile(f,(e,d)=>{if(e){s.writeHead(404);return s.end();}s.writeHead(200,{'Content-Type':p==='/'?'text/html':p.endsWith('.woff2')?'font/woff2':'application/octet-stream'});s.end(d);});}).listen(port);
const seed=/function seed\(\)\{[\s\S]*?\n\}/.exec(fs.readFileSync(path.join(__dirname,'new-goal.js'),'utf8'))[0];
let bad=0;const ok=(v,m)=>{if(!v){bad++;console.log('  ✗ '+m);}};
(async()=>{const b=await chromium.launch();
  const open=async(at,dark,fn)=>{const c=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:shots?2:1,serviceWorkers:'block',colorScheme:dark?'dark':'light',reducedMotion:'reduce'});await c.route(/^https?:\/\/(?!localhost)/,r=>r.abort());const p=await c.newPage();p.setDefaultTimeout(9000);p.on('pageerror',e=>ok(false,'error: '+e.message));p.on('dialog',d=>d.accept());
    p.at=async t=>{await p.evaluate(()=>window._flushState&&_flushState()).catch(()=>{});await p.clock.setFixedTime(new Date(t));await p.goto(`http://localhost:${port}/`);await p.waitForTimeout(150);};
    p.card=()=>p.locator('#today-book').innerText();p.sh=()=>p.locator('#session-detail-content').innerText();
    p.tap=(q,t)=>p.locator(q,t?{hasText:t}:undefined).first().click();p.B=()=>p.evaluate(()=>state.books);
    p.shot=async(n,q)=>{if(!shots)return;await p.waitForTimeout(450);if(q)await p.locator(q).evaluate(e=>window.scrollTo(0,e.getBoundingClientRect().top+scrollY-110));await p.screenshot({path:path.join(shots,n+'.png')});};
    p.read=async(ds,to)=>p.evaluate(([ds,to])=>{_bkSetPage(_bkCur(),ds,to);saveState();},[ds,to]);
    await p.at(at);await p.evaluate('('+seed+')()');if(fn)await p.evaluate(fn);await p.at(at);return p;};
  const habit=()=>{state.customGoals=[{id:'cg_1',name:'Reading',type:'daily',inputStyle:'check',effectiveFrom:'2026-01-01'},{id:'cg_2',name:'Floss',type:'daily',inputStyle:'text'}];};
  const setUp=async(p,start)=>{await p.evaluate(()=>openBookPlan());await p.tap('#session-detail-content .su-go');await p.fill('#bf-title','The Quiet Mile');await p.fill('#bf-pages','310');if(start)await p.tap('#session-detail-content .su-seg button',start);await p.tap('#bf-go');};
  const spin=async(p,n)=>{await p.evaluate(n=>_blTo(n),n);await p.waitForFunction(()=>_bl.page===Math.round(document.getElementById('bl-w').scrollTop/44),null,{timeout:5000}).catch(()=>{});await p.waitForTimeout(120);};
  await Promise.all([
  (async()=>{ // the owner's way through it: set up in December, start in January
    const p=await open('2026-12-28T18:00:00',false,habit);
    ok(/Read 12 books in 2027/i.test(await p.card()),'not offered to someone with a reading habit');ok(!(await p.evaluate(()=>booksOn())),'on before set-up');
    await p.evaluate(()=>{showPage('me');meSetTab('body');});ok(/Reading/.test(await p.locator('.ap-chips').innerText()),'no Reading chip on Me');await p.tap('.ap-chip','Reading');
    ok(/Books in 2027\s+−\s*12/i.test((await p.sh()).replace(/\n/g,' ')),'should plan 12 for 2027');await p.shot('b1');await p.tap('#session-detail-content .su-go');
    ok(await p.locator('#bf-go').isDisabled(),'a book with no title');await p.fill('#bf-title','The Quiet Mile');await p.fill('#bf-pages','310');ok(/14 pages a night\.\s*Done by 1 February/i.test(await p.sh())&&/14 a night Coach's pick\s*Done by 1 February · on for 12/.test(await p.sh())&&/20 a night\s*Done by 22 January/.test(await p.sh()),'the coach: '+await p.sh());ok(!(await p.locator('#session-detail-content input[type=date]').count()),'a date to fill in');await p.shot('b2');
    await p.tap('#bf-go');let B=await p.B();ok(B.list[0].start==='2027-01-01'&&B.list[0].by==='2027-02-01'&&B.list[0].rate===14,'should run 1 January to 1 February: '+JSON.stringify(B.list[0]));ok(/Starts 1 January/.test(await p.card()),'waiting: '+await p.card());
    // 1 January, evening: see the pages, phone down
    await p.at('2027-01-01T21:30:00');let t=await p.card();ok(/14\s*pages tonight/i.test(t)&&/Stop at page 14/.test(t)&&/0 of 3 nights/.test(t),'the evening card: '+t);
    ok(await p.evaluate(()=>{const o=[...document.querySelector('.today-hero').children].map(e=>e.id);return o.indexOf('today-book')<o.indexOf('today-plan-cell');}),'the book should lead at reading time');await p.shot('b3','#today-book');
    await p.tap('#today-book .su-go');ok(/Phone down/.test(await p.card())&&/morning/.test(await p.card()),'after phone down');await p.shot('b4','#today-book');
    await p.at('2027-01-02T00:40:00');ok(/Phone down/.test(await p.card()),'should not ask at 00:40');
    await p.at('2027-01-02T08:00:00');ok(/Did you read last night/i.test(await p.card()),'the morning after: '+await p.card());await p.shot('b5','#today-book');
    await p.tap('#today-book .su-go');B=await p.B();ok(B.list[0].page===14&&B.log.length===1&&B.log[0].ds==='2027-01-01','one tap should log last night: '+JSON.stringify(B.log));
    ok(await p.evaluate(()=>state.data['2027-01-01:check:cg_1']===true&&!state.data['2027-01-02:check:cg_1']),'Reading should be ticked for last night only');
    // Not tapped the night before: never asks, and can still be added later
    await p.at('2027-01-03T08:00:00');ok(!/Did you read/i.test(await p.card()),'asked without the tap');
    await p.tap('#today-book .su-link','Log pages');ok(await p.evaluate(()=>_bl.ds)==='2027-01-02','before noon it is last night');await spin(p,35);await p.shot('b6');ok(/21 pages/.test(await p.sh()),'the log sheet: '+await p.sh());await p.tap('#session-detail-content button','Fri');await p.tap('#session-detail-content button','Last night');await p.tap('#bl-go');
    B=await p.B();ok(B.log[1].ds==='2027-01-02'&&B.log[1].to===35,'later log: '+JSON.stringify(B.log));
    // Said yes, didn't
    await p.at('2027-01-03T22:00:00');await p.tap('#today-book .su-go');await p.at('2027-01-04T07:30:00');await p.tap('#today-book button',"Didn't happen");ok(!(await p.B()).going&&!(await p.evaluate(()=>state.data['2027-01-03:check:cg_1'])),'"didn\'t happen" ticked something');
    // A slip put right unticks what the pages ticked, and nothing else
    await p.evaluate(()=>{state.data['2026-12-31:check:cg_1']=true;});await p.read('2027-01-02',14);ok(await p.evaluate(()=>!state.data['2027-01-02:check:cg_1']&&state.data['2027-01-01:check:cg_1']&&state.data['2026-12-31:check:cg_1']),'undoing pages and ticks');await p.read('2027-01-02',35);
    // One page isn't two; the habit chip opens the sheet
    await p.at('2027-01-04T21:00:00');await p.read('2027-01-04',36);ok(!(await p.evaluate(()=>_bkRead('2027-01-04'))),'one page counted');
    await p.evaluate(()=>{const c=document.querySelector('#goal-stack [data-gid="cg_1"]');c.click();});ok(/What page/i.test(await p.sh()),'the habit should ask for the page');await p.tap('#bl-tick button');ok(await p.evaluate(()=>getCheck('2027-01-04','cg_1')),'just tick it');
    // Four nights off
    await p.at('2027-01-09T21:00:00');t=await p.card();ok(/2\s*pages is a win/i.test(t)&&/not catching up/.test(t),'after four nights off: '+t);await p.shot('b7','#today-book');await p.tap('#today-book .su-link','Pause it');ok(/Paused until 16 January/.test(await p.card()),'pause: '+await p.card());await p.tap('#today-book .su-pill');ok(!/Paused/.test(await p.card()),'carry on');
    // Too late to be sensible: offers a date
    await p.at('2027-01-28T21:00:00');await p.read('2027-01-26',40);await p.evaluate(()=>renderToday());t=await p.card();ok(/Catching up would take \d+ a night\. Don't: stick with 14 and finish by/.test(t)&&/14\s*pages tonight/i.test(t),'too much: '+t);await p.shot('d1','#today-book');await p.tap('#today-book .bk-p .su-link');ok(!/Catching up/.test(await p.card())&&/14\s*pages tonight/i.test(await p.card()),'more time: '+await p.card());
    // Finish, rate, shelf
    await p.tap('#today-book .su-link','Log pages');await p.tap('#session-detail-content button','I finished it');ok(/Finished/i.test(await p.sh())&&/Book 1 of 12/i.test(await p.sh()),'finish sheet');await p.tap('.bk-stars button:nth-child(4)');await p.fill('#session-detail-content textarea','Slow start, brilliant last hundred pages.');await p.shot('b8');await p.tap('#session-detail-content .su-go');
    t=await p.locator('#trends-content').innerText();ok(/1 OF 12/i.test(t)&&/On course/.test(t)&&/★★★★/.test(t),'the shelf: '+t.slice(0,120));ok(/Pick the next one/i.test(await p.evaluate(()=>{showPage('today');return document.getElementById('today-book').innerText;})),'should ask for the next one');
    await p.evaluate(()=>_flushState());await p.at('2027-01-29T09:00:00');ok((await p.B()).list[0].stars===4,'did not survive a reload');
    const back=await p.evaluate(()=>JSON.stringify(snapUser()).includes('The Quiet Mile'));ok(back,'books are missing from the backup');
    await p.evaluate(()=>{showPage('trends');switchTrendsTab('books');hideBooks();});ok(await p.evaluate(()=>{renderToday();return _activeTrendsTab==='overview'&&!document.getElementById('today-book').innerText.trim();}),'hidden still shows');await p.evaluate(()=>openBookPlan());await p.tap('#session-detail-content .su-go');ok((await p.B()).list.length===1,'coming back lost the shelf');await p.context().close();})(),
  (async()=>{ // May: four done, one going; dark; edit, photo, share, a new year
    const p=await open('2027-05-13T21:00:00',true,()=>{state.books={on:true,year:2027,target:12,nights:5,min:2,when:'bed',from:'2027-01-01',auto:{},log:[],list:[['The Quiet Mile',310,'2027-01-29',4],['Borrowed Weather',268,'2027-02-27',3],['Nine Lighthouses',412,'2027-03-30',5],['Paper Harbour',196,'2027-04-24',4],['Winter Engine',344,'',0]].map(([title,pages,done,stars],i)=>({id:'b'+i,title,pages,page:done?pages:140,start:done||'2027-05-01',by:'2027-05-31',rate:14,y:2027,...(done?{done,stars}:{})}))};for(let i=0;i<10;i++)state.books.log.push({ds:'2027-05-'+String(i+1).padStart(2,'0'),b:'b4',from:i*14,to:i*14+14});});
    await p.evaluate(()=>{showPage('trends');switchTrendsTab('books');});await p.shot('b9');const t=await p.locator('#trends-content').innerText();ok(/4 OF 12/i.test(t)&&/On course/.test(t)&&/41% read/.test(t)&&/1,326/.test(t),'shelf in May: '+t.replace(/\n/g,' '));
    ok(await p.evaluate(()=>document.documentElement.scrollWidth<=390&&[...document.querySelectorAll('#trends-tabs .seg-tab')].every(e=>e.scrollWidth<=e.clientWidth+1)),'five tabs do not fit');
    await p.tap('.bk-grid button >> nth=0');await p.evaluate(async()=>{const c=document.createElement('canvas');c.width=900;c.height=1200;const x=c.getContext('2d');x.fillStyle='#c33';x.fillRect(0,0,900,1200);const bl=await new Promise(r=>c.toBlob(r,'image/jpeg'));await bookPhoto(new File([bl],'a.jpg',{type:'image/jpeg'}));});await p.tap('#bf-z button','Closer');await p.tap('#bf-go');
    const im=await p.evaluate(()=>state.books.list[0].img||'');ok(im.startsWith('data:image/jpeg')&&im.length<40000,'photo: '+im.length);
    const [dl]=await Promise.all([p.waitForEvent('download'),p.evaluate(()=>shareShelf(2027))]);if(shots)await dl.saveAs(path.join(shots,'b10.png'));
    await p.tap('.bk-grid button >> nth=4');await p.tap('#session-detail-content button','Not for me');ok(/What's next/i.test(await p.sh())&&(await p.B()).list[4].dropped,'giving up on a book');await p.evaluate(()=>closeModal('session-detail-modal'));
    await p.at('2028-01-02T10:00:00');const y=await p.evaluate(()=>{showPage('trends');switchTrendsTab('books');return[state.books.year,_bkDone(2027).length,_bkDone(2028).length,document.getElementById('trends-content').innerText];});ok(y[0]===2028&&y[1]===4&&y[2]===0&&/2027/.test(y[3]),'new year: '+y.slice(0,3));await p.evaluate(()=>{_bkY=2027;renderTrends();});await p.context().close();})(),
  (async()=>{ // nobody else notices
    const p=await open('2026-12-28T18:00:00',false,()=>{state.customGoals=[{id:'a',name:'Check readiness',type:'daily',inputStyle:'check'}];});ok(!(await p.card()).trim()&&!(await p.evaluate(()=>!!state.books)),'shown to someone without a reading habit');ok(!(await p.locator('#trends-tabs [data-tab=books]').isVisible()),'a Books tab nobody asked for');
    // A lunchtime reader, already on page 50, typing habit
    await p.evaluate(()=>{state.customGoals=[{id:'r',name:'Read a book',type:'daily',inputStyle:'text'}];openBookPlan();});await p.tap('#session-detail-content .su-opt','lunch');await p.tap('#session-detail-content .su-go');await p.fill('#bf-title','A Very Long Title About Absolutely Everything, Volume Two');await p.fill('#bf-pages','250');await p.tap('#session-detail-content button','Already part way');await p.fill('#bf-page','50');await p.tap('#session-detail-content .su-seg button','Today');ok(/200 pages left/.test(await p.sh())&&await p.inputValue('#bf-page')==='50','part way: '+await p.sh());await p.shot('b11');await p.tap('#bf-go');
    ok(/pages today/i.test(await p.card()),'day words: '+await p.card());await p.tap('#today-book .su-link','Log pages');await spin(p,62);await p.tap('#bl-go');ok(await p.evaluate(()=>getTextEntry('2026-12-28','r'))==='12 pages','a typed habit');ok(/12 pages today/.test(await p.card()),'done today: '+await p.card());await p.shot('b12','#today-book');await p.context().close();})()
  ,(async()=>{ // the cover search
    const p=await open('2027-01-01T21:00:00',false,habit),asked=[];let mode='ok';
    const jpg=Buffer.from(await p.evaluate(()=>{const c=document.createElement('canvas');c.width=370;c.height=500;const x=c.getContext('2d');x.fillStyle='#2a7';x.fillRect(0,0,370,500);return c.toDataURL('image/jpeg').split(',')[1];}),'base64'),H={'access-control-allow-origin':'*'};
    await p.context().route(/openlibrary\.org/,async r=>{const u=r.request().url();asked.push(u);if(mode==='down')return r.abort();if(mode==='flaky'){mode='ok';return r.abort();}
      if(/covers\./.test(u))return /\/b\/id\/999-/.test(u)?r.fulfill({status:404,headers:H}):r.fulfill({contentType:'image/jpeg',headers:H,body:jpg});
      if(/editions\.json/.test(u))return r.fulfill({headers:H,json:{entries:[{covers:[11],number_of_pages:320,publish_date:'2018',languages:[{key:'/languages/eng'}],title:'Atomic Habits'},{covers:[12],number_of_pages:168,publish_date:'Oct 2019',title:'Atomic Habits'},{covers:[13],number_of_pages:352,publish_date:'2020',languages:[{key:'/languages/tur'}],title:'Atomik'},{covers:[-1],title:'Atomic Habits'},{covers:[14],physical_format:'audio cd',title:'Atomic Habits'},{covers:[15],number_of_pages:306,publish_date:'2021',title:'Atomic Habits'}]}});
      return r.fulfill({headers:H,json:{docs:/nothing/.test(u)?[]:[{key:'/works/W1',title:'Atomic Habits',author_name:['James Clear'],cover_i:11,number_of_pages_median:323,first_publish_year:2016},{key:'/works/W2',title:'Summary of <b>Atomic Habits',cover_i:9},{key:'/works/W3',title:'Atomic <i>Physics',author_name:['A & B'],cover_i:999,number_of_pages_median:200}]}});});
    await p.evaluate(()=>openBookPlan());await p.tap('#session-detail-content .su-go');ok(!asked.length,'asked before being told to');
    await p.fill('#bf-title','atomic "habits');mode='flaky';await p.tap('#bf-find button');await p.locator('.bk-hits button').first().waitFor();ok(/q=atomic%20habits&/.test(asked[0]),'what was sent: '+asked[0]);
    let t=await p.sh();ok(/Atomic Habits\s*James Clear · 2016 · 323 pages/.test(t)&&!/Summary/.test(t)&&/Atomic <i>Physics/.test(t),'the results: '+t);await p.waitForFunction(()=>[...document.querySelectorAll('.bk-hits img')].every(i=>i.naturalWidth>0)&&document.querySelectorAll('.bk-hits img')[1].src.startsWith('data:')).catch(()=>ok(false,'a missing cover should be drawn'));await p.shot('c1');
    await p.tap('.bk-hits button');await p.locator('.bk-eds').waitFor();ok(await p.inputValue('#bf-title')==='Atomic Habits'&&await p.inputValue('#bf-pages')==='323','picking fills it in');
    ok(await p.locator('.bk-eds button').count()===3,'only covers of English copies: '+await p.locator('.bk-eds button').count());await p.tap('.bk-eds button >> nth=1');ok(await p.inputValue('#bf-pages')==='306','the copy sets the pages');await p.tap('.bk-eds button >> nth=2');ok(await p.inputValue('#bf-pages')==='306','168 pages is a slip, not a short book');
    await p.waitForFunction(()=>_bf.img);await p.tap('#bf-go');let b=(await p.B()).list[0];ok(b.cov===12&&b.author==='James Clear'&&/^data:image\/jpeg/.test(b.img)&&b.img.length<40000,'saved: '+JSON.stringify({...b,img:(b.img||'').length}));
    ok(asked.every(u=>!/Owner|page=/.test(u)),'sent more than the title');
    // No signal: says so, and the book still starts; the cover arrives when it can
    await p.evaluate(()=>{state.books.list[0].done='2027-01-01';openBookAdd();});await p.fill('#bf-title','atomic habits');mode='down';await p.tap('#bf-find button');await p.locator('#bf-find .su-sm',{hasText:"didn't answer"}).waitFor();mode='ok';
    await p.tap('#bf-find button');await p.locator('.bk-hits button').first().waitFor();await p.tap('.bk-hits button');await p.waitForFunction(()=>_bf.img);await p.tap('#bf-go');
    await p.evaluate(()=>{delete state.books.list[1].img;renderToday();});b=(await p.B()).list[1];ok(b.cov===11&&await p.locator('#today-book img').first().evaluate(i=>i.src.startsWith('data:')),'should show a drawn cover meanwhile');
    mode='ok';await p.at('2027-01-01T21:05:00');await p.waitForFunction(()=>state.books.list[1].img);
    // A photo of your own copy wins
    await p.evaluate(async()=>{openBook(state.books.list[1].id);const c=document.createElement('canvas');c.width=600;c.height=900;const bl=await new Promise(r=>c.toBlob(r,'image/jpeg'));await bookPhoto(new File([bl],'a.jpg',{type:'image/jpeg'}));});await p.tap('#bf-go');b=(await p.B()).list[1];ok(!b.cov&&b.img,'the photo should replace the found cover: '+JSON.stringify({...b,img:(b.img||'').length}));
    await p.evaluate(()=>{openBook(state.books.list[1].id);});await p.fill('#bf-title','nothing');await p.tap('#bf-find button');await p.locator('#bf-find .su-sm',{hasText:"Couldn't find"}).waitFor();await p.context().close();})()
  ,(async()=>{ // the coach's maths
    const p=await open('2027-01-01T21:00:00',false,habit);await setUp(p);
    const C=(at,o,left)=>p.evaluate(([at,o,left])=>{const k=state.books;state.books={...k,year:2027,nights:5,target:12,log:[],list:[],...o};const c=_bkCoach(left,at);state.books=k;return{pick:c.pick,need:c.need,over:c.over,o:c.opts.map(x=>[x.p,x.end,x.books])};},[at,o,left]);
    const shelf=(n,pages=300)=>Array.from({length:n},(_,i)=>({id:'x'+i,title:'x',pages,page:pages,done:'2027-0'+(i%8+1)+'-10',y:2027}));
    let a=await C('2027-01-01',{},310),big=await C('2027-01-01',{},700),small=await C('2027-01-01',{},150);ok(a.pick===14&&big.pick===16&&small.pick===14&&big.o.find(x=>x[0]===16)[1]>'2027-02-25'&&small.o.find(x=>x[0]===14)[1]<'2027-01-20','longer books get longer: '+JSON.stringify([a,big,small]));
    ok(a.o.map(x=>x[0]).join()==='10,14,20,30'&&a.o[0][2]<12&&a.o[1][2]===12&&a.o[3][2]>20,'what each pace does to the year: '+JSON.stringify(a.o));
    let ahead=await C('2027-05-01',{list:shelf(8)},300),behind=await C('2027-09-01',{list:shelf(2)},300),done=await C('2027-10-01',{list:shelf(12)},300),late=await C('2027-12-28',{list:shelf(3)},300);
    ok(ahead.pick<10&&behind.over&&behind.pick===30&&behind.need>30&&done.pick===12&&!done.over&&late.pick===30,'ahead, behind, done, late: '+JSON.stringify([ahead,behind,done,late]));
    // The one you pick is the one that shows, all the way through
    for(const n of[10,20,30]){const v=await p.evaluate(n=>{const c=_bkCur();c.page=0;c.rate=n;c.by=_bkEnd(310,n,'2027-01-01');return _bkPace(c).per;},n);ok(v===n,`${n} a night shows ${v}`);}
    await p.evaluate(()=>openBook(_bkCur().id));await p.tap('.bk-coach .su-opt','20 a night');await p.shot('d2');await p.tap('#bf-go');ok((await p.B()).list[0].rate===20&&/20\s*pages tonight/i.test(await p.card()),'changing the pace: '+await p.card());
    // A new goal moves the pace
    await p.evaluate(()=>openBookPlan());for(let i=0;i<6;i++)await p.tap('.bk-step button >> nth=0');await p.tap('#session-detail-content .su-go');ok((await p.B()).list[0].rate===7,'6 books should be gentler: '+(await p.B()).list[0].rate);
    await p.evaluate(()=>{state.books.target=12;state.books.list.push(...[1,2].map(i=>({id:'z'+i,title:'z',pages:300,page:300,done:'2027-03-0'+i,y:2027})));state.books.list[0].dropped='2027-03-01';_flushState();});await p.at('2027-09-20T21:00:00');await p.evaluate(()=>openBookAdd());await p.fill('#bf-title','Middlemarch');await p.fill('#bf-pages','880');ok(/that's a slog/.test(await p.sh()),'too far behind: '+await p.sh());await p.shot('d3');await p.context().close();})()
  ].map(x=>x.catch(e=>ok(false,String(e.message).split('\n').slice(0,4).join(' ')))));
  await b.close();srv.close();console.log(bad?`${bad} problem${bad===1?'':'s'}`:'all good');process.exitCode=bad?1:0;
})();
