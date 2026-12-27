// Prints the plan templates for sample runners, as a page to read: node tests/templates-print.js out.html
const fs=require('fs'),path=require('path');
const src=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const code=src.slice(src.indexOf('// ── PLAN TEMPLATES ──'),src.indexOf('// ── THE GOAL SOCKET ──'));
// (_injOn lives further down the app, with the rest of the injury code)
const inj=(src.match(/^const _injOn=.*$/m)||[''])[0];
const M={};new Function('M',inj+'\n'+code+';M.build=buildTemplatePlan;M.T=COACH_TEMPLATES;M.P=PACE_PCT;')(M);
const pace=(v,p)=>{const vo2=v*p,a=0.000104,b=0.182258,c=-4.6-vo2,s=60000/((-b+Math.sqrt(b*b-4*a*c))/(2*a));return`${Math.floor(s/60)}:${String(Math.round(s%60)).padStart(2,'0')}`;};
const cases=[
 ['marathon-faster',{longest:26,weeklyKm:48,runs:4},15,'Manchester, 18 April: starts Monday 4 January, after the year goal. Longest run 26 km, normally 45-50 km a week, 4 runs'],
 ['marathon-first',{longest:14,weeklyKm:30,runs:4},18,'Longest run 14 km, 30 km a week, 4 runs'],
 ['marathon-first',{longest:10,weeklyKm:25,runs:4},18,'Longest run 10 km (shows the flag)'],
 ['half-first',{longest:8,weeklyKm:18,runs:3},12,'Longest run 8 km, 3 runs a week'],
 ['half-first',{longest:6,weeklyKm:15,runs:3},16,'Longest run 6 km, 3 runs a week'],
 ['half-first',{longest:5,weeklyKm:12,runs:3},12,'Longest run 5 km (too few weeks)'],
 ['half-faster',{longest:14,weeklyKm:35,runs:4},14,'Longest 14 km, 35 km a week, 4 runs'],
 ['10k-first',{longest:5,weeklyKm:12,runs:3},10,'Longest run 5 km, 3 runs a week'],
 ['10k-faster',{longest:10,weeklyKm:28,runs:4},12,'Longest 10 km, 28 km a week, 4 runs'],
 ['5k-first',{longest:3,weeklyKm:8,runs:3},8,'Longest run 3 km, 3 runs a week'],
 ['5k-faster',{longest:7,weeklyKm:20,runs:4},10,'Longest 7 km, 20 km a week, 4 runs'],
 ['c25k',{runs:3},9,'Never run before'],
 ['fitness',{longest:4,weeklyKm:10,runs:3},12,'Longest 4 km, 3 runs a week (first 12 weeks)'],
];
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;');
let html=`<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Coach plan templates</title><style>
body{font-family:-apple-system,system-ui,sans-serif;max-width:860px;margin:0 auto;padding:16px;color:#1d1b16;background:#f7f4ec;line-height:1.4}
h1{font-size:26px;margin:8px 0}h2{font-size:19px;margin:28px 0 2px}p.s{margin:0 0 8px;color:#6b665a;font-size:14px}
table{border-collapse:collapse;width:100%;font-size:13.5px;background:#fff;border-radius:10px;overflow:hidden}
td,th{padding:6px 8px;border-bottom:1px solid #ece7da;text-align:left;vertical-align:top}th{background:#efeadd;font-size:12px;text-transform:uppercase;letter-spacing:.04em}
td.n{font-variant-numeric:tabular-nums;white-space:nowrap}tr.light td{color:#6b665a}tr.race td{font-weight:700}
.flag{background:#fff1d6;border:1px solid #e8c77a;padding:8px 10px;border-radius:8px;margin:6px 0;font-size:14px}
.q b{font-weight:650}.legend{font-size:13px;color:#6b665a}</style></head><body>
<h1>Coach plan templates: preview</h1>
<p class="s">What the coach would plan from day one for sample runners. On the phone it then builds from what each person actually runs: a missed long run repeats, a longer one is held a week and built on, checkpoints reset paces.</p>
<p class="legend">Paces for a runner at fitness 40 (about a 24:00 5K): easy ${pace(40,.66)}/km · marathon ${pace(40,.79)} · tempo (T) ${pace(40,.88)} · interval (I) ${pace(40,.975)} · rep (R) ${pace(40,1.06)}. Everyone gets their own from their fitness.</p>`;
for(const [id,runner,weeks,label] of cases){
  const P=M.build(id,runner,weeks);
  html+=`<h2>${esc(P.name)}, ${weeks} weeks</h2><p class="s">${esc(label)}</p>`;
  if(P.flag)html+=`<div class="flag">Flag: the long run only reaches ${P.flag.peak} km in ${weeks} weeks; a ${M.T[id].dist} km race wants about ${P.flag.need} km. Suggest ${P.flag.weeks} weeks, or a shorter race first.</div>`;
  html+=`<table><tr><th>Wk</th><th>Phase</th><th>Long run</th><th>Week</th><th>Sessions</th></tr>`;
  for(const w of P.weeks)html+=`<tr class="${/lighter/.test(w.phase)?'light':w.phase==='race'?'race':''}"><td class="n">${w.wk}</td><td>${esc(w.phase)}</td><td class="n">${w.phase==='race'?'Race':w.long!=null?w.long+' km':'–'}${w.longNote?`<br><small>${esc(w.longNote)}</small>`:''}</td><td class="n">${w.km!=null?w.km+' km':'3 sessions'}</td><td class="q">${w.quality.map(q=>`<b>${esc(q[1])}</b>: ${esc(q[2])}`).join('<br>')||'easy runs only'}</td></tr>`;
  html+=`</table>`;
}
html+='</body></html>';
fs.writeFileSync(process.argv[2]||'templates.html',html);console.log('written',process.argv[2]||'templates.html');
