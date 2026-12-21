// Phones for the coach snapshot. Each seed runs inside the page and writes straight into the
// app's own storage. 'owner' is a full existing phone like the owner's: no state.app, a year
// km goal, an A race with a goal time, more races later, gym, habits, weight and check-ins.
const R=[['2026-12-08',5,'32:00','Easy'],['2026-12-10',6,'38:00','Easy'],['2026-12-13',8,'52:00','Long Run'],['2026-12-15',5,'32:00','Easy'],['2026-12-17',6,'38:00','Easy'],['2026-12-20',9,'58:00','Long Run'],['2026-12-22',5,'32:00','Easy'],['2026-12-27',8,'52:00','Long Run'],['2026-12-29',5,'31:50','Easy'],['2026-12-31',6,'37:40','Easy'],['2027-01-03',9,'57:30','Long Run'],['2027-01-05',5,'31:40','Easy'],['2027-01-07',6,'37:30','Easy'],['2027-01-10',10,'63:00','Long Run'],['2027-01-12',5,'31:30','Easy'],['2027-01-14',6,'31:00','Tempo'],['2027-01-17',10,'62:30','Long Run']];
const owner=(o)=>({arg:{R,o:o||{}},fn:({R,o})=>{
  state.userName='Owner';state.planMode='coach';
  state.race={name:'Spring 10K',date:'2027-04-18',km:10,goalTime:'47:30',priority:'A'};
  state.extraRaces=o.noRaces?[]:[{name:'Summer 5K',date:'2027-06-12',km:5,goalTime:'22:30',priority:'B'},{name:'Autumn Half',date:'2027-10-03',km:21.1,goalTime:'1:48:00',priority:'A'}];
  if(o.noRaces)state.race=null;
  state.yearRunGoal={year:2027,targetKm:o.km||1200,startRemaining:o.km||1200,startedAt:new Date('2027-01-04T08:00').getTime(),runsPerWeek:o.runs||5,capMode:o.cap||'stretch'};
  if(o.gym)state.builtinTargets={gym:o.gym};
  state.customGoals=[{id:'cg_a',name:'No alcohol',type:'daily',inputStyle:'check'},{id:'cg_b',name:'Journal',type:'daily',inputStyle:'text'},{id:'cg_c',name:'Stretch',type:'weekly',weeklyTarget:3}];
  saveRunData(R.map(([date,km,time,effort])=>{const d=new Date(date+'T07:00');return{date,km,time,note:'',effort,startTime:'07:00',ts:d.getTime(),hr:effort==='Tempo'?166:148,loggedAt:d.getTime()+36e5};}));
  const ex=(n,w)=>({name:n,sets:[{weight:String(w),reps:'8'},{weight:String(w),reps:'8'},{weight:String(w),reps:'7'}]});
  saveGymData(['2026-12-09','2026-12-11','2026-12-16','2026-12-18','2026-12-23','2026-12-30','2027-01-06','2027-01-08','2027-01-13','2027-01-15'].map((d,i)=>{const t=new Date(d+'T18:00').getTime();return{date:d,type:i%2?'Pull':'Push',superset:false,exercises:i%2?[ex('Barbell Row',60+i)]:[ex('Bench Press',70+i)],notes:'',ts:t,endTs:t+50*60e3,effort:'Solid'};}));
  saveHealthData([['2026-12-01',82.4,18],['2027-01-05',81.2,17.2]].map(([date,weight,bodyFat])=>({date,weight,bodyFat,note:'',ts:new Date(date+'T08:00').getTime()})));
  _flushState();}});
module.exports.scenarios={
  // A full year: three races (A 10K, B 5K, A half), a busy midweek, an ill spell, a new usual week.
  owner:{start:'2027-01-18',end:'2027-12-20',seed:owner(),events:{
    '2027-03-01':()=>{toggleWeekDay(0,1);toggleWeekDay(0,2);},
    '2027-05-20':()=>{state.low={from:'2027-05-20',to:'2027-05-24',reason:'ill',ret:'gentle'};_cwMemo={};saveState();},
    '2027-07-05':()=>{state.availCustom=true;state.avail=[0,1,2,3,4,5,6].map(i=>({run:i!==0&&i!==4,long:i===6,gym:[0,2,4].includes(i)}));_cwMemo={};saveState();},
    '2027-09-02':()=>{toggleWeekDay(1,5);},
  }},
  // No races, the goal setting that takes what the goal needs, four runs, three gym sessions.
  ownerNoRace:{start:'2027-01-18',end:'2027-06-28',seed:owner({noRaces:true,cap:'goal',runs:4,gym:3,km:1500})},
};
