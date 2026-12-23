# Coach overhaul: agreed plan (handover)

Status: stages 0 to 4 are built, plus the first part of stage 5: "Train for a race" on the owner's phone (v323), and v324's
rough mornings, injury history and plans without a race. All are waiting for the owner's go-ahead for `main`.
v326 joins in `main` up to v319 and the exact-km change (`claude/eager-curie-loof87`), so this branch now holds everything.
Not built: strength work tied to the plan, and "why did a past race go wrong" (faded, hit the wall). Not tried by real runners yet.

What v324 settled:
- **Rough mornings.** `_roughWeek` works the week out as eased and as planned, and says what changed: on Today with "Easy today" and
  "Keep it normal", and under "Why this week". The choice is kept in `state.rough[date]` for 14 days. `node tests/rough.js`.
- **Injury in the last six months** (v325; was a year). Asked in set-up (`state.app.now.injury`) and "Train for a race" (`racePlan.runner.inj`):
  'ok' (back to normal three months or more: the normal plan and a note), 'past' (back for less) or 'now' (still sore).
  The last two ease in. On a plan with no race that ends after 12 weeks (`INJ_WEEKS`).
  No hard running for the first weeks, one hard session a week at most, each longer distance twice unless there isn't time.
  `W.gentle` says what applied, and the plan page and Plan card explain it. No answer, no change. `node tests/injury.js`.
- **No race.** `state.openPlan` {kind:'fitness'|'km', start, target, never, runner} is a third plug (`_openGoalDriver`, `_openWeeks`),
  set-up phones only. Same week shape as a race plan, 12 weeks ahead, replayed from the run log. Fitness builds to a level that
  fits the runs a week, then holds it with one faster session and a 5K test about every eight weeks. Weekly km builds to the
  number, all easy, and holds it. Every fourth week is lighter in both. A race in the week replaces the long run and hard
  session. `isRacePlan()` means "a plan made of whole weeks" and is true for both; `isOpenPlan()` tells them apart. `node tests/open.js`.
- Plan weeks avoid three days running when another day will do.

Training for a time (stages 3 and 4, v323), one plan for 5K, 10K, half and marathon:
- `LADDER` holds each hard session small to big. `buildTemplatePlan` replays the weeks gone by from the run log (`_sessMatch`),
  so nothing about progress is stored except the answer on the run itself (`run.how`: good, ok, cut; `run.hk`: which kind).
- `run.test={km,secs}` is a 5K test inside a longer run. `racePlan.v0` is the fitness the route is drawn from.
- `goalCourse` says ahead, within reach, on course, a stretch or too far. The goal is never changed for the runner.
- `node tests/goal.js` runs 25 seasons: four distances, nailing it, struggling, missing weeks, aiming too high.

"Train for a race" (phones without set-up): a card on Today for an A race 4 to 26 weeks away, a button in the race form, and a
link on the Plan card once it runs. It writes the same `state.racePlan` (with its own `runs` and `name`, and `wait` until its
start day). `syncOwnPlan` starts it, follows its race and hands back to the year goal. `node tests/new-goal.js` checks it.

What stage 1 settled, for the stages after it:
- `state.racePlan` holds the race, start date, template and starting point; `activeGoal()` puts it ahead of the year goal.
  Only phones that went through set-up get one (`syncRacePlan`); the owner's gets one with "Set a new goal".
- 5K checkpoints are left out until stage 4: those weeks are plain lighter weeks.
- Hard sessions lose reps in a small week: never longer than the long run, about 40% of the week at most (two: about half).
- Every run has its own size and progression (`_easyPlan`), and the week is their sum. No run is ever "what's left" of a
  weekly total: the km in the template previews are only a guide.
- Set-up ends on "Here's your plan" (`_suPlanHtml`), a first version of stage 3's preview; the Plan card explains each week
  (`_weekWhy`, `weekWhyHtml`). Training weeks are titled by phase: Base, Build, Peak.
- Never-run runners get the run/walk weeks first (a week repeats unless two of its sessions were done), then the race's plan.
- `node tests/race-plan.js` trains twelve runners through their plans, the owner's test case included.

What stage 2 settled:
- `state.pace` holds one fitness score and where it came from; `paceModel()` is what every pace line reads. Only phones with
  a race plan or a set-up have it; without one the heart-rate model works as before. `node tests/paces.js` checks it.
- The evidence for each number, and which are only our judgement: `docs/pace-evidence.md`. It changed the plan below:
  slower runners get Daniels' corrected paces, a heart-rate ceiling needs a known max, time off costs more, tiredness holds paces.
- For stage 3's tiers: +1 point per 8 weeks is what an average runner on a fixed plan gains, +1 per 4 weeks the best group.
  "Realistic" at +1 per 6 weeks sits between them.

The goal socket (`activeGoal()`) exists; the year goal is its only plug. Owner phone must stay identical:
run `node tests/coach-snapshot.js --check` after every change. Preview templates with `node tests/templates-print.js`.
Nothing goes to `main` without approval.

## What we're building
Onboarding that ends with a plan, then a rule-based coach (not a chatbot) that plans, prescribes, adjusts,
reassesses and explains.

### Stage 0: before the coach (agreed, build first)
1. "Add to Home Screen" step at the end of set-up (iOS Safari can clear site data after ~7 days unused unless installed). Show the two taps; skip it if already running standalone (`navigator.standalone` / display-mode standalone).
2. Backup made clear. What already exists:
   - the set-up welcome note plus a small "Restore a backup" link;
   - a Today banner when 7+ days pass with no backup (shown once there's data; skipped while cloud backup works; dismiss lasts a day);
   - Settings rows "Save a backup file" (with the last date) and "Import data".
   To add:
   - A "Keep your data safe" step at the end of set-up, together with item 1. In plain words: no cloud copy, iPhone can clear it, save the file to iCloud Drive/Files so it survives a lost phone, and how to restore. Buttons: "Save my first backup" and "Later".
   - The banner says where to save it, and drops "exported".
   - "Restore from a backup" becomes a clear button on the set-up welcome (a wiped iPhone lands there).
   - A last-backup line on Me.
   - Suggest a backup after a race or finished plan.
   Never nag the owner while cloud backup is working.
3. Optional fuel field on the run log ("Carbs taken (g)" or gels), stored on the run, ready for fuelling feedback.
4. Food planner asks height, age and sex (currently defaults to 180 cm / 32 / male). Put it on the meals switch-on sheet and in settings.
5. "Full-effort" tick on a logged run, so checkpoints and tiers use real efforts, not tempo runs.
The owner's phone must stay identical: the coach snapshot `--check` must pass, and new fields must be optional.

### Build order (each stage tested and previewed before the next)
1. Wire templates into the socket as a race-goal plug, driving Today and the calendar.
   Live long run = `coachNextLong(longest in last 30 days)` (hold after a jump, repeat if missed).
   One runs-per-week number replaces the hard-coded 3/5. Fix the cold-start cap (`capW=Infinity` when base<8).
2. Pace engine and feedback loop.
   - Fitness score, best evidence first: race / full-effort 5K > calibrated race fitness (getFitnessModel) > set-up answer.
   - Training paces from TODAY's fitness (PACE_PCT E/M/T/I/R). Goal pace only in race-pace sections.
   - Easy and long runs get an HR ceiling (HR prescription is more accurate for easy running).
     Intervals get pace plus effort (HR lags).
   - Paces step up by 1 point at most every 4 weeks, when sessions are hit and HR at pace is falling.
     Hold if sessions are missed or easy HR is high. A checkpoint overrides.
   - Readiness: a rough morning check-in swaps quality for easy.
3. Goal sheet, tiers and preview (in set-up and in "Set a new goal").
   - Race + date, or fitness / weekly habit. Runs per week.
   - "Run this distance before? Fine / Faded / Hit the wall / Got injured".
     Wall: fuelling practice on long runs. Faded: MP sections in long runs. Injured: gentler build.
   - Goal-time tiers from race fitness:
     - Comfortable = today's prediction.
     - Realistic = +1 point per 6 weeks to race day.
     - Stretch = +1 point per 4 weeks.
     - Marathon adds a ~10 min margin (Vickers & Vertosick 2016: Riegel too fast for the marathon).
     - Beginners improve faster, so be lenient.
   - The user's own time is labelled, including "Big ask". The user always keeps their goal.
   - Plan preview week by week (long, km, key session), with a flag and a suggested length if too short.
4. Full-effort 5K checkpoints every 4–6 weeks (on light weeks), each with a "why" line.
   Then re-forecast on track / ahead / behind, and move the tier.
5. "Set a new goal" on the owner's year card (from January), plus "See my plan" on Me.

Fuelling: half and marathon long runs over ~90 min get "practise race fuelling", starting ~30 g carbs/h
and building to 60+ g/h. Evidence: Hansen 2014 (~5% faster); Costa 2017 (gut training). Not a diet plan.

Later: strength via the gym part (plyometrics/heavy strength improve running economy); the food planner
asks height, age and sex; weekly habit / fitness templates need a target number.

## Rules already agreed (in the templates)
- Long-run steps: +0.5 km under 8 km, +1 km to 15 km, +2 km above. Round numbers.
  Single-run spike guard (Nielsen 2025).
- Race plans are built backwards from race day for ALL distances. Lighter week every 4th, counted back from the peak.
  Alternating weeks and repeat peaks only in the final 8-week block.
- Taper: 5K/10K race week only; half 1 extra week; marathon 2 (Bosquet 2007; Smyth & Lawlor 2021).
- Peaks: half 18–20 km; marathon 30–32 km, three weeks out, no time cap.
- Session evidence:
  - Easy volume and taper: strong.
  - Threshold: moderate. Raises LT; vLT predicts performance.
  - Intervals: moderate, no single winner.
  - Race pace: specificity principle.
  - Strides / hills: indirect evidence only.
  - Keep interval menus simple. Second quality session only for "faster" plans with 4+ runs.

## Owner test case (Manchester Marathon, Sun 18 Apr 2027)
- Not the first marathon (2 done), so `marathon-faster`. 15 weeks from Mon 4 Jan 2027. 4+ runs/week.
  Normal 45–50 km/week.
- Long runs: 22 24 26 28 30 (22) 32 22 32 (24) 22 32 | 21 16 Race.
- PBs: half 1:44:20 (6 Dec 2026), 10K 46:46, marathon 4:07:30 (May 2026: on sub-4 pace, hit the wall at 38 km,
  a fuelling issue).
- App race fitness 42.0, which predicts a 3:40 marathon.
- Tiers: 3:50 / 3:40 / 3:35; 3:30 just beyond stretch.
- Train at 3:40 MP (5:13/km). Let the February/March checkpoints decide the race-day target.
