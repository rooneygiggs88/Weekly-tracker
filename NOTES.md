# Notes for whoever picks this up

What the app does, the decisions behind it, and the traps that have already bitten.
Read this after `CLAUDE.md` (which has the shipping routine).

## How to work with the owner

- Plain English. Say what changed in the app and what it means for them, plus anything
  they need to decide or check on their phone. No talk of scripts, processes or checks.
- A touch of dry humour is welcome. They say "we": it's a partnership.
- They read results on an iPhone 16 Pro (402pt wide). Tests run at iPhone 13 width
  (390pt), which is stricter, so anything that fits there fits.
- They'll send screenshots of the real app. Their data backups are personal: use them to
  reproduce things, never commit them.
- Ask before changing how the coach plans something that affects training. Cosmetic and
  clearly-broken fixes just ship.

## The shape of the code

- `index.html` is the whole app (about 17,500 lines: CSS, HTML, one big script). `sw.js`
  is the service worker (cache name = version). `tests/run.js` is the Playwright suite,
  `tests/fixture.js` builds synthetic data around "today".
- State lives in `localStorage`: `wt_v3` (the `state` object), `run_data_v2`,
  `gym_data_v1`, `health_data_v1`, `vaping_data_v1`, `morning_data_v1`.
- Rendering is string templates written to `innerHTML`. `renderToday()` redraws Today.
- Fonts are local (`fonts/`). Colours are CSS variables; there's a dark mode.

### Systems worth knowing

| What | Where to look |
|---|---|
| The coach's week (which runs, how long, which days) | `coachWeek`, `_planSlots`, `getCalendarWeek` |
| The year goal and its plan to 31 Dec | `getYearGoalProgress`, `getYearGoalWeek`, `buildYearPlan`, `weekRaceInfo` |
| Race weeks, tapers, recovery | `RACE_TAPER`, `RACE_RECOVERY`, `weekRaceInfo` |
| Food: meals, extras, times, eaten ticks | `dayFood`, `dayMeals`, `TOPUPS`, `mealParts`, `_holdEatenMeals`, `foodDayKind` |
| Fitness, fatigue and form | `getFffHistory`, `getRaceTaperPlan`, `projectFffPlan`, `renderFitnessStoryCard` |
| Readiness | `computeReadiness`, `renderReadinessHero` |
| Today's lanes (the running track that replaced the rings) | `getTodayRings`, `renderTodayRings`, `TRACK_LANES`, `_lapOfHonour` |
| Run debrief and its "next up" lines | `getRunDebrief`, `getRunDebriefPlanLines`, `getNextRunAfterToday` |
| The December / goal whimsy | `renderYearGoalCard`, `journeyRibbon`, `LEJOG`, `renderGoalDecember`, `doorFor`, `_planAsOf`, `goalMilestones`, `openPassport` |
| Today's card order | `_todayOrder`, `_orderToday` (end of `renderToday`) |
| Folding cards | `isFolded`, `toggleFold` (`state.folds`, per day) |
| The Plan card (the week: tiles, the tapped day, the run editor) | `renderPlanCalendar`, `_plWeek`, `_plTile`, `_plDay`, `plTap`, `slotEditorHtml`, `setSlotEdit`, `renderYearGoalWeek` (its readout) |
| Ticking a habit (the animations) | `tickHabit`, `_habitDone`, `_wireHabitInput`, `_habitFx`, `STREAK_FLIPS` |
| Front-page whimsy | the headline (`todayHeadline`, falling back to `_msgs` in `renderToday`), `raceBib`, `_raceShort`, medal in `raceReportHtml`, `tickNum` / `_runTicks` (rolling numbers), ring bounce in `renderTodayRings` |

## Decisions that shouldn't be quietly undone

- **Every km is in a box.** A week's runs always add up to the week's target. No "on top
  of any run" leftovers; `_roundKeepSum` rounds runs so a week isn't over by a few km.
- **A distance the owner sets by hand stands**, and is marked "you set" with a Reset.
  The coach flags it (never overrides) if it's unwise.
- **B races ("train through")** get a normal race week with a mini-taper (nothing hard in
  the 4 days before). The week after a race over 10K caps at 125% of a normal week, and
  its first three days are 5 km or less. A races keep the full taper.
- **Averages use full days only.** Today's count is still going up, so it never counts as
  a day (nicotine, training load). A missing day isn't a zero day.
- **Extras on meals** (the plan author's rules): lunch, then dinner, then breakfast; never
  peanut butter twice a day or on a run + gym day; no dates if the day already has dates
  or other dried fruit; nothing fatty in the 3 hours before a run; repeats are fine
  otherwise. Extras only go on meals still ahead. A meal you've ticked "eaten" is held as
  shown. Food portions are the plan author's call: the app shows the gap to the day's need
  but never trims a meal.
- **Done and normal cards fold to one line**; anything needing action stays open. A tap
  toggles and holds for the day. The exception is the Plan card: it carries the run boxes,
  which never folded, so the week always shows; its rows (Next week, Every week, How it's
  planned) fold.
- **The Today rings are all about today** (Train = today's run vs today's plan). They're
  drawn as a three-lane running track (owner's pick over rings): Train, Readiness, Habits.
  Readiness is a lap closed by checking in, filled in that morning's readiness colour; the
  score is the number under the track. All three closed: a lap of honour (`_lapOfHonour`,
  once a day, waits until the card is on screen), then confetti; the flag stays planted. (It used to fill to the score, which can't move during the day, so it could never
  close.)
- **Today's cards share one layout**: a small label, a big headline, the object top right
  (the track, the bib), then the detail. New Today cards should follow it.
- **Today's look** (the owner's design sweep, v229; `todayLook` test). Every card's label is
  one style: Barlow Condensed 13px, weight 800, 0.1em, uppercase, grey; only Today (the track)
  and Race mode use lime, and This week's win green. Cards are 18px in from the sides, 14px
  corners, 12px apart, set in one block at the end of the CSS ("Today design sweep").
  Anything you tap to do something is a button: the actions under today's plan are one
  segmented strip ("Do it tomorrow · Add gym · Not 100%?"), Edit check-in is a pill. Quiet
  grey text is kept for folding and showing/hiding ("Fold ‹", "Hide signals").
- **Today's order is what you need next** (owner's layout review, v230; `_todayOrder`,
  `todayOrder` test). Headline, the track, then the day's job: today's plan, food, habits.
  Readiness goes above the plan while it needs you (no check-in yet) or says something's
  off (Pace yourself, Recover); checked in and Ready or Go, the track and the plan's
  "Ready." line already say it, so the full card follows the habits. Race mode leads on race
  eve, race day and the days after (result to log); before that its countdown and checklist
  follow the habits. Then coach, alerts, the week's win, the week (Plan card), the year goal.
  Cards are only moved when the order changes (moving a focused habit would drop the keyboard).
- **The plan's fuel line never advises a time that's gone**: an hour past your usual time
  with nothing set for today, it asks for today's time instead (`_fuelGone`, on the card only;
  `fuelTimingLine` itself stays clock-free for the tests).
- **Nothing is hidden when it matters**: off-normal readiness shows the full card.
- **Habits are never ticked for you** (owner, v236): logging weight, vape or a run used to
  auto-tick the matching habit, and that took away the tick and its animation, which is the
  point. You tick every habit yourself. Don't bring auto-ticking back.

## The Plan card (one card for the week)

The week used to live in three places: the date strip, the run boxes on the goal card, and
the Plan calendar at the bottom. They're one card now (`renderPlanCalendar`, `#plan-cal-wrap`,
above the goal card). The owner's rule: **merging must never lose a feature**. The run boxes
in particular are a long-standing staple. Everything below must keep working (`planCard`
test checks each):

- **See the week**: seven day tiles: runs (km and type), gym, rest, done ✓, missed, race,
  today outlined, "you set" marks. The numbers are the calendar's, the ones the editor
  balances, so the tiles and the "runs left" line can't disagree.
- **How each day went** (this week, past days and today): a dot by the day name in that
  morning's readiness colour, and a small bar along the bottom of the tile for that day's
  habits (orange, the habits colour; its track shows the rest). The bar is inset from the
  tile's edges: flush against the rounded corner it read as a glitch (`tileHabitBar` test).
  A day with every habit ticked lights the bar orange-to-gold with a glow and a small gold star
  in the tile's bottom-right corner (owner's request).
- **Edit a run** (tap its day): Easy/Tempo/Long, − km +, Skip, Reset. The week's other runs
  share what's left (`setSlotEdit`); "every km is in a box" still holds. Optional runs
  ("–") can be given km too.
- **Move a run** to another day (`calMove`), and make a reshaped week your usual one.
- **Busy days**: coach mode marks a day busy/free for that week (`toggleWeekDay`); manual
  mode adds or drops a run. "Usual days" undoes the week's changes; "Keep these days" saves
  them as usual; "Reset week" clears moves, edits and busy days.
- **Done runs** open the run editor; a done gym session shows its sets.
- **Gym**: planned gym shows on its tile and in the day, with the coach's reason, run or no run.
- **How to do it and why**: each run's session (paces, strides, fuelling) and the coach's why.
- **The week's readout**: km done / target, runs left, optional runs, gym days, guard notes,
  the heavy-run warning, "Week done ✓", the Taper/Full week switch, the coach's notes.
- **Next week** (opens on Sundays), **every week to 31 Dec**, and **how it's planned**
  (coach or manual, usual week, days you can never train): each a row that opens.
- **Fill in a missed day**: a past day's panel has "Fill in the day", which opens that day
  (`openDayModal`) as tapping the old strip did. The date strip itself still shows when
  you browse back to an earlier week (the plan only looks forward) and when there's no
  running goal.
- The goal card keeps the goal: journey, December, odds, and behind "What the goal needs"
  the km a week/day, the plan in words and Plan settings (build limit, A/B races).
- `state.weekRunTargets` is still written each week (the advent doors read it).

Tiles: the day name along the top (THU, with that morning's readiness dot beside it; no bare
date numbers, the owner found "3, 4" odd), then what's on the day as one group centred in the
tile: km and kind (+ a gym pill), GYM and its session, or REST. Adaptive, not fixed rows: a
fixed-row version left GYM at the top and its session at the bottom with a gap (owner: worse).
A done gym day gets the done green like a done run. The open day's heading is "Thursday 3rd"
(`_ord`).

Gym on a tile: a gym-only day says **GYM** where the km would be, with the session in a pill
underneath; under a run it's **+ Size**; done is ✓. Pills use the session's colour (the old
strip's colours: `_PL_GYMC`).

Changing the plan redraws all of Today, which used to slide the − / + buttons away from your
finger (cards above change height, and the "you set" line appears above the editor).
`refreshPlanViews` now puts whatever you last touched on the card back where it was on screen
(`_planAnchor`, `_planReanchor`), then holds it there for a few frames with the browser's own
scroll anchoring off, letting go on your next touch or scroll. (Putting it back once wasn't
enough on the phone: the page still moved a frame later on some taps.) Anything new that redraws Today from the Plan card should
go through `refreshPlanViews`.

No day is open by default: Today's plan card already says today's run, so the detail opens
on a tap (tap again, or ✕, to close). The coach's week used to show twice (chips in the old
calendar and the boxes); it's the tiles alone now.

## The December whimsy (switches itself off on 1 January)

Advent calendar with earned doors (hit the planned km for the full treat), festive run
names on 24/25/26/31 Dec, Santa hat and snow, "The final lap" banner from 24 Dec. The
End to End ribbon, passport, odds ring, golden ticket and units stay until the goal's
done or the owner says. Past days' plans are rebuilt by `_planAsOf` (sets `today()` back
and hides later runs, then restores): it saves nothing while the clock is back.

## Whimsy house rules (agreed with the owner)

- One idea and one quip per card. Quips are seeded by the date, so they hold all day.
- Whimsy never replaces a number; it sits beside it or behind a tap.
- Confetti only for real milestones, once each (`_celebrateOnce`).
- No extra height on Today: new touches go inside existing lines.
- Never on a card that's serious. Readiness is serious: no jokes on it (a "memo from your
  legs" was tried and taken off at the owner's request).
- The headline is about what's actually in the day, in order: race day (or race tomorrow,
  evening), the session still to do (by type, readiness and time of day; on a split day the km
  already done come first), then once
  training's done the next meal or the habits left, and rest-day versions of those.
- Numbers that roll (`tickNum`) are drawn at their final value first, so anything reading
  the page sees the real figure; they only roll when the value changed. Use a `<data>`
  element, not a span: many cards style every span inside a number small.
- Turned down: readiness as a weather forecast (weather is used seriously elsewhere in the
  app, e.g. the race-day forecast), and headline lines that mention the End to End towns
  (too far removed from a headline), and quips on the readiness card.

## Ticking a habit

The tick draws itself (pop, stroke, ripple). Then the habit files into the "N done ✓" pill,
whose number rolls up. The day's last habit makes every habit shimmer instead (lime in dark
mode, green in light: the light accent is near-black, and white on cream couldn't be seen).
The tick's pop, ripple, wash and the ticked circle use `--tickc` (lime dark, green light). A streak reaching 7, 30, 100 or 365 days flips like a scoreboard
first. Unticking is quiet. A typed habit counts as done when you finish typing (on change)
into an empty one. All of it plays before the redraw, and the redraw waits if you're typing
in another habit (it would take the keyboard away). With reduced motion it's a plain tick.

The day's last habit (v236, `_habitsAllDone`): if the done ones were folded into the pill,
they unfurl back out first (the grid grows from its old height). Then the shimmer (its
delay `--sd` waits for the unfold), then one big tick in `--ring-habits` (orange, the habits
ring's colour, deliberately not the tick colour) hovers over the whole grid on a wash of the
same, and fades. The fold state isn't changed: a full day just shows every habit.

The settled state (v242): a full day keeps a perfect-day look, the same gold as the tile bar and its
star: the header's count becomes a gold star and "Perfect day", the chips get a gold hairline and
wash, the ticked circles go orange-to-gold with a dark tick. It washes in when the big tick fades
(`_habitsAllDone` adds `.perfect` to the grid), and is there at once on a reload or with reduced
motion. It lives inside existing lines, so the page gets no taller.

## Traps already hit

- **The suite runs on one pinned day** (Mon 7 Dec 2026, 09:00; v274). It used to run on the
  real date, so what it tested changed with the weekday and checks went red with no code
  change (the sample races land on different weekdays; some tests skip themselves on some
  days). `TEST_NOW` in `tests/run.js` is the pin; `TEST_DATE=2026-12-10 npm test` tries
  another day; `planWeekdays` checks the coach's rules on all seven days; `boot()` fails if
  the page's today isn't the test's. `ONLY=planRules,fillPastDay npm test` runs a few tests.
  Don't swap the global `Date` in the test process: Playwright runs in it and its clock
  then ignores the pin (the page kept the real date). The pinned `Date` is local to run.js.
- **Under the test clock, an error inside a timer is only a console message.** Playwright's
  clock catches anything thrown in a `setTimeout`, `setInterval` or animation frame and logs
  it with `console.error`, so `pageerror` never hears of it. `main()` hands those back as page
  errors for every context; if you make a context some other way, do the same. (Proved by
  planting a throwing timer: two red checks with it, none without.) The app's own code
  should report a caught error with `reportError(e)`, which reaches `pageerror` either way.
- **The rest-day check is for the runner with no limits set.** Marking every day free is a
  limit (the fixture does it so a run is planned today), and then no rest day is promised;
  the 'coach' plan-rule runs take the limits off again (`noLimits`).
- **Time of day changes what the app shows**, so tests can pass in the morning and fail
  in the evening (meals fold once eaten; "today" extras only go on meals still ahead).
  Freeze the clock with `page.clock.setFixedTime(...)` in anything time-sensitive, and
  open folded cards in tests that look inside them (`_mealOpen`, `state.folds`).
- **A test that "passes" on the old code isn't testing anything.** Check new tests fail on
  the version before the fix.
- **Headless Chromium on `file://` can drop a fresh localStorage write across a reload.**
  Move the clock on the same page instead of reloading.
- `sessionStorage` seeding in `boot()` doesn't survive a reload; later tests use a
  `__seeded` localStorage flag.
- iOS time and date inputs fire `change` the moment the picker opens. Save on blur or
  with a button, never on `change`.
- iOS sizes native date inputs itself: they need the appearance reset in `.modal-input`.
- Python edits via string replace must match exactly once (assert it). A stray backtick
  in a template literal breaks the whole script: `node --check` the extracted script.
- **GitHub's own test run is the one that counts.** Wait for the PR's "Tests" check to go
  green before merging; a local pass isn't enough. v225–v231 merged past a red check because
  only the local run was looked at, and the owner got an email per failure. The cause: Linux
  font hinting on GitHub's runner drew 9px text a third wider (9px "TEMPO" 29px, not 22), so
  tile labels "overflowed" there but never on a phone. Tests launch Chrome with
  `--font-render-hinting=none` (text drawn as an iPhone draws it) and `bundledFonts` fails if
  Barlow doesn't load or small text isn't drawn to scale.
- **Don't put characters in tight spots that the bundled font lacks.** Barlow has no ✓: the
  stand-in font's tick is anything from 0.6 to a full letter wide, so "tempo ✓" fitted one
  machine and clipped on another. The plan tiles draw their tick (`_PL_TICK`).
- GitHub occasionally refuses a merge with "Base branch was modified" right after
  opening the PR. Check `main` hasn't moved, then retry.

## Ideas the owner liked but nothing's built yet

- Whimsy: run nicknames, nicotine money as treats, a habit garden, silly lifting units,
  a Year Wrapped story at the finish, date specials (New Year's Eve fireworks, birthday),
  small passport stamps on run days in the week strip, a dry line on the backup nag.
- Design: a tiny mascot, a background that follows the time of day, shoe garage, coach's handwriting.
- Folding more cards: weekly reviews (Trends), personal bests and the trophy cabinet (Me).
- Open question for the meal-plan author: a low-fat top-up for rest and gym days (rest
  days with only almonds and peanut butter available fall a little short).
- Next year's goal: the End to End journey is a placeholder; revisit the route when the
  new goal is set.

## Run times and doubles (v237)

A run's duration always says what it is ("23:00 min", "1:01:52 h"): bare "23:00" read as a
clock time. Use `fmtRunDur`. Two runs on one day list the later-logged one first
(`_runsNewestFirst`). A day run past its plan says "+X km extra" under Train (not a second lap
on the track: considered and dropped, the extra km already come off the rest of the week).

**Week tile numbers sit on one line** (v238): `.pt-b` anchors from the top (not centred), so a +SIZE
chip or "+3 to go" under a number can't push it up and make a row jump. REST and GYM are
nudged to the number's centre line. The `tileNumbersLevel` test measures every week row.

**Held meals** (v239, `_holdEatenMeals`): a meal that was on the menu and the plan then dropped
(the Gainz while a long run was planned, then a short run was logged) stays gone unless you
ticked it eaten; it used to come back as "past" and counted as 469 kcal you never had. Ticking
a meal records when (`state.mealEaten.slots[slot]` is minutes into the day, truthy), and an
eaten meal is never shown later than that, so logging a run afterwards moves the plan's times
but not the lunch you'd already had. The card's kcal line reads "2,429 kcal planned, 33 over
the ~2,396 needed".

**The Gainz rule counts km once** (v240, `dayRun`): once a run is logged today, the day's running is
the km you ran; a planned run only counts too if it's flagged `second` (the evening half of a split
day). Before, the done runs and the still-listed plan were added together, so 7 km of easy running
read as 11+ and got the Gainz. Easy under 11 km: no Gainz, and on a gym day the small post-gym whey
stays. 11 km or more: Gainz after the run, which replaces the whey. The line is still the owner's (11 km).

**The journey ribbon** (v241): the ribbon spans about 290 km, so December's plan is only a few px
from you. Its marker (a caret with "Dec plan" to its left) hangs below the line, clear of the YOU
dot's halo; it's left out when it would land on a town label (the header line says "X km behind
December's plan" anyway), and the label alone is left out near the ribbon's start. The December
Santa hat is a small SVG picture (background-image), not CSS triangles, and the YOU label rides
higher in hat mode.

**Gold** (v243): one colour token for "you did it", `--gold` (dark #f4c542, light #c99a06; text and ink
variants beside it). It is not the Habits ring orange: the first perfect-day look blended orange in
and read as orange. A **perfect day** is all three track lanes closed (`_goldDay` sets `.gold-day` on
the Today page). Then the sections that took active work from the owner wear gold (`.gold-done`: a
hairline, a soft glow, a small drawn star before the label): the closed track card, today's plan when
it says Done, today's food when every meal is ticked eaten. Habits already have their own gold look
when every habit is ticked. Nothing passive gets gold (readiness score, coach notes, Door, odds,
journey): unearned gold cheapens it. Don't name a class `.gd`: the advent calendar owns it.
The accent is deliberately loud (v244): a 5px gold top bar, a 1.5px gold outline and a glow. The owner found the
first hairline version too thin to see; judge gold by how it looks on the phone, not by how bold the CSS sounds.

**Habits are a card like the rest** (v245): `#goal-stack` wears the food card's shell classes
(`chart-card meals-card`), so the two can't drift. The label sits top-left and the count is a big
left-aligned headline ("5 OF 7", in the Habits orange), the same as "RUN DAY FUEL". Nothing sits on
the right any more. Every habit done: the headline turns gold and the card gets the gold treatment
("ALL DONE", or "PERFECT DAY" once the whole track is closed); the chips inside go calmer so it
isn't gold on gold. The owner spotted that habits was the only section without a card; when a Today
section looks different from its neighbours, that is the thing to fix. `habitsCard` measures it.

**Renaming a habit is safe** (v246): ticks and streaks are keyed by the habit's id, never its name (the
Me page's Goals list has an Edit button on each). One trap was fixed: a habit with no start date has run
since the beginning, and saving an edit used to stamp today on it, which hid its past days and reset
its streak; now only a date typed in the field changes it. A few places do match habits by name
(the Food habit is found by "food" in its name for the evening wrap), so don't rename "Food logged"
to something without "food". `renameHabit` covers it.

**Trophies** (v249): about 109, all worked out from logged data (nothing stored but which you've seen). Each
has a `need` line ("17 more runs", "One run of 30 km"); `getTrophies` takes it as the last argument and falls
back to the progress label. Streak trophies (weeks of runs, days running, check-ins, perfect days, nicotine-free
days) use the streak in play, not the best ever. Five tiers, rarest first: diamond, platinum, gold, silver,
bronze (`TROPHY_RANK`); the cabinet sorts by tier, then newest (earned) or closest (locked). Diamond is for the
really special ones and has its own shimmer. Eight categories (`TROPHY_CATS`) show as filter chips on the
cabinet: Distance (single runs), Volume (year/month/week km, run counts, hours), Racing (races, PBs, finish times
like sub-30 5K), Streaks, Strength, Wellness, Habits, Fun (early/late runs, two-a-days, Christmas, weekends).
It sits straight after the Me snapshot with Next up above the medals. A "Within reach" card on Today was tried
and removed: it would sit there for weeks, so don't bring it back. `trophyNudge` covers it.

**Habit tiles need their own fill** (v250): the habits card is a surface, so an unticked tile (`.goal-chip`) is
tinted darker and has a firmer border, or it vanishes into the card (that happened in v245). `habitTileFill`.

**December calendar knows about gym** (v251): `renderGoalDecember` reads the plan fresh on every render
(`_plannedAhead` for runs, `_gymAhead` for gym), so a gym day moved or skipped shows up straight away. A planned
session is a dumbbell, a done one (any logged gym session) is a green tile, a run day with gym carries a small
dumbbell tag, and a day with nothing is a rest tile, today included (a bare white "today" tile read as planned).
`decCalendarGym` covers it (it pins the clock to December, as `goalFinish` does).

**The final push** (v252, owner's idea): when 100 km or less of the year goal is left, the year card's banner
(`finalLapHtml`, `FINAL_PUSH_KM`) becomes "The final push": km to go, days left, a bar for the last 100 km, and
whether the planned runs cover it ("enough to get there" or "N km short of the line"). Further out it stays
quiet until 24 December, when the old "final lap" line shows. 100 was the owner's call over a smaller number:
keep it. `finalPush` covers it.

**Coach's odds are a probability** (v253, owner: "the actual percentage that makes sense based on everything"):
`oddsFor` -> `_goalOddsModel`. Expected km still to run = the smaller of 1.15x the plan's km left and
(your capacity x weeks of running left); capacity = the higher of your recent weekly volume (last 8 completed
weeks, recent weighted more, `_goalCapacity`) and your best month's rate; weeks left are counted in the plan's RUN
days (`_goalPlanLeft`), so a planned rest day changes nothing while a skipped run costs one. Spread = the larger of
your weeks' sd and 20% of capacity, over the square root of the weeks. Odds = chance the total reaches what's left
(normal tail, 1 to 97%). Under 8 days left it still asks whether the plan's runs cover what's left; with fewer
than 3 completed weeks of history it falls back to the old rate-vs-best heuristic. The line under the ring says
how far short or clear you'd land at your best rate. It is deliberately honest: it runs low when the goal needs
more than you've ever sustained. `goalOddsModel` covers it (moves the clock rather than editing the plan).

**"What moves it"** (v254): under the odds explanation, `oddsLever` says what 10 km on top of the plan is worth
(re-running `oddsFor` with 10 km less left) and, if the odds are under 50%, how many extra km a coin-flip needs. Hidden
once the odds are 90% or more. The extra km come straight off what's left, which is why bonus runs on rest days
and longer runs count in full. It never changes the plan.

**The final stretch** (v269, owner's request: "I'm dying for motivation"): under the End to End ribbon, a strip zoomed
to the next 50 km (`stretchHtml`): a mark every 5 km, "km to go" every 10, the towns (names lifted above the Santa hat),
you. Before today's run it says what the run will do ("takes you past Dornoch and down to 232 km to go, and lifts the
coach's odds from 1% to 2%", odds via `oddsFor` with today's km off what's left) and draws that stretch dashed. After
a run it plays once when it comes into view (`_stretchAuto`, keyed by day and km, so a second run plays again) and
↻ Replay plays it on demand (`stretchPlay`): Santa slides along, marks light up, a passed town pops (confetti once per
town), the big km-to-go number and the odds ring (`.gx-arc`, `.gx-pct`) move from where they'd be without today's run
and finish on the real values. `finalStretch` covers it. The food card no longer trims for the weight trend unless the
owner switches it on (`state.weightTrim`, v268): big weeks come first.

## Before each run in the last month (v270, Dec 2026)
Owner: "add some motivation for before each run… every day from now until the end of the month."
- **Stages.** `_stage(p)`: every run day from the 1st of the month up to the run the plan finishes on
  (or its last run of the year if the plan falls short) is a stage: "Stage 5 of 25" in gold on the
  pre-run tile, and "Stage 5 of 25 done" in the after-run panels. Shown only while that last stage is
  in the current month, and only on a run day.
- **Pep line.** `PEP_LINES` and `pepLine(V)`: dry, chosen by day of year so it's the same all day and
  changes tomorrow, cycling without repeating on consecutive days. Lines that can't fill (no town, not
  December) are skipped. It never replaces the numbers above it, and is left out when readiness says
  `recover` (we don't goad a rest day).
- **Countdown confetti.** `goalMilestones` also celebrates going under 250/200/150/100/75/50/25/10 km
  to go (`GOAL_UNDER`), once each, stored as `state.goalSeen.u`. A saved `goalSeen` without `u` starts
  the countdown quietly from where you are. Under 100, 50 and 10 get the double confetti. Messages that
  land on the same run are joined into one toast.

## Going big on the countdown (v277, Dec 2026)
Owner: "how could we go bigger?", then "go with the full plan". `goalMilestones` now asks `_gfxPlay` for a full-screen
moment instead of a toast (`goalFx` covers it):
- **Fireworks + countdown** (`fire`): going under 250, 200, 150, 75 and 25 km to go. The km-to-go number ticks down
  from where today's run started to where it ended, "Under N" lights as it crosses, fireworks.
- **The slam** (`slam`, `GFX_SLAM`): going under 100, 50 and 10. Giant number, screen shake, confetti from three sides.
- **Passport stamp** (`stamp`): every town passed (the last two if several land at once), with the town's quip and
  what's next.
- **Finish card** (`finish`): John o' Groats. A lime card with a Share button (`navigator.share`, else a toast).
- One at a time (queue of at most 3), tap to close, closes itself (the finish card after 15 s). It waits for any open
  sheet (`.modal-overlay.open`) to close rather than landing on top. Reduced motion plays nothing and falls back to
  the old toast. A round-hundred message rides along as a line on the first screen.
- Trap: the overlay's own class is `gfx-<kind>`, so no inner element may be called `gfx-stamp`/`gfx-slam`/etc.
  (the stamp ring is `gfx-seal` for that reason). `navigator.vibrate` doesn't exist on iPhone Safari, so the
  haptics only buzz on Android; it's a harmless no-op on the owner's phone.

## The countdown odds and the cushion (v271, Dec 2026)
Owner: "it's not about the months, it's about the final countdown… can I get it over the line this
month?" and "I don't want to just fool myself". The old odds model capped you at your best month
(56 km/wk) and only came round in the last week (1% → 4% for a full 68 km week).
- **Countdown model** (`_countdownModel`, last 28 days, `oddsFor` uses it first; the old model
  still runs further out, `goalOddsModel` test unchanged). Rate `c` = how much of what the plan asked
  you've run this month: day-by-day snapshots from `state.decPlan`/`_planAsOf` (the doors' record),
  race days aside, each day capped at its plan. The prior is your best weekly rate against the plan's
  ask (km per run day × `runsPerWeek`), worth 40 km. Expected = c × plan km still to come (cushion
  included) × 1.05 make-up. The SD comes from how sure c is.
- **Behaviour (tested):**
  - Today's run lifts the odds, by exactly what the pre-run line promised.
  - A night or a planned rest day going by doesn't move them. A rolling-window run-days count did
    move them, so it was replaced by `runsPerWeek`.
  - A skipped run costs a lot.
  - A week run to plan lifts them a lot.
- **Owner's real numbers on 8 Dec:** 31% today, 35% after today's 10, about 64% after a full week.
- **Cushion** (`goalSlackKm`): in the last 35 days the plan carries 5% of what's left on top (12 km
  max). `buildYearPlan(…,{slack})` spreads R+S. Shortfall and finish are measured against the real R,
  and a cushion that doesn't fit isn't a shortfall. `plan.slack` is the cushion actually planned.
  The golden ticket lands before the last run; the header's "finishes" date uses the ticket's day.
  The year plan block says "Includes a N km cushion".

## One dinner a day; the ticket and the spare on the calendar (v272)
- **Bug** (owner: "Two gainz shake??"). `_mealSlot` gives a `post` meal of 400+ kcal after 17:00 the
  dinner slot. After an evening run the Gainz (469 kcal) qualified next to the real dinner, and
  `_holdEatenMeals` keeps eaten meals by slot, so the real dinner was drawn as a copy of the shake.
  On the owner's menu the run-day dinner is itself `timing:'post'` (with options), so telling the
  meals apart by timing isn't enough.
- **Fix:**
  - `dayFood` keeps one dinner, the main meal (`_isMainMeal`); the other meal goes back to its own
    slot (`post`, shown as "After the run").
  - `_holdEatenMeals` first moves a remembered meal of the wrong kind (main vs not) back to its own
    slot.
  - Test: `oneDinner`, for both dinner timings, fresh and with the phone's broken state.
- **Calendar.** December's calendar marks the golden ticket's day (gold dashed) and the cushion's
  runs after it as "spare: the cushion" (dimmed), so a run after the ticket doesn't look like a
  mistake.

## The overnight sweep's fixes (v274, Dec 2026)
- **Restoring a backup restores everything.** It used to bring back the runs but not the main data:
  the unload save wrote the old in-memory state straight back over the restored one. "Delete all"
  was undone the same way. Both now call `_stopSaving()` before writing; `saveState` and the unload
  save do nothing after that. Anything new that writes storage and reloads must do the same.
- **Saved as the app goes to the background** (`visibilitychange` hidden, `pagehide`), not only on
  `beforeunload`, which an iPhone home-screen app often never gets.
- **Unreadable saved data is copied aside** (`wt_v3_unreadable_<time>`) before anything can save over it.
- **The service worker keeps the app's own files only.** Every update check (`?check=…`) used to be
  stored, a full 1.4 MB copy of the app each time, until the next version; and the weather was answered
  from the cache first, so it could be a day old. Cross-origin requests go straight to the network; the
  page is stored once, whatever is after the `?`. `swCache` tests it over http, offline included.
- **One card failing doesn't blank Today.** `renderToday` draws each card through `_card()`, which reports
  the error (`reportError`, so the tests still see it) and carries on; the habits are drawn last.
- **The run log is parsed once per change** (`loadRunData` keeps the parsed copy against the stored
  string and hands each caller its own copies). A Today redraw with two years of runs went from about
  0.7 s to 0.27 s. Run records are flat, so a shallow copy is a full one; keep them flat or deepen the copy.
- **Filling in a past day leaves Today on today.** Opening a day's sheet used to switch Today's habits card
  to that day (`renderDayGoals`) and leave it there after the sheet closed, so the next tick on Today went
  on that day. On this week the sheet leaves the card alone, and however the sheet closes
  (`closeModal('day-modal')`, a tap outside) `_dayModalClosed` puts Today back. Browsing back a week, the
  card still follows the day, as the week strip always did. `sheetLeavesToday` takes the real path.
- Tests: `dataSafety`, `todayHolds`, `swCache`, `sheetLeavesToday`.

## The coach around races and missed runs (v276, owner's go-ahead, Dec 2026)

From the sweep's three coach questions (C1–C3); the owner said "do them, as long as they make sense".
All in `_coachWeek`; each keeps a rule the coach already had, closing the gap it slipped through.

- **A race early next week shapes this one (C1).** Weeks are planned one at a time, so a Monday race
  was invisible to the Sunday before it (a 13 km long run the day before an A 10K). `rI` is the race
  to plan around: this week's (`raceI`), else the first race in next Monday–Thursday (`rI` 7–10;
  `DN(7)` is "next Monday"). The proximity rules use `rI`: no hard session in the 4 days before, no
  long run within a day of it, a shakeout the day before, no gym the day before, recovery two days
  out. The race itself, and the days after it, still come from this week's own race only.
- **A half marathon or longer is the long run (C2).** `raceIsLong`: no separate long run in a week
  with a half or longer in it, or the week before one on Monday/Tuesday; nor the week before an A
  race on Monday/Tuesday (that week is its race week). Race weeks already had no long run; this
  holds when another race's taper or recovery decides the week's kind (a B half in an A race's
  recovery week got a long run two days before it). With your own week, your long-run day turns
  into a shakeout (the day before) or an easy run.
- **Missed km aren't crammed (C3).** Behind = more free days gone by without a run than your usual
  runs a week leave spare (`_runStats().perWk`, runs of 3 km+ over 4 weeks), or a planned day
  missed with your own week. Then easy runs don't stretch past their normal size and the long
  run stays within your longest lately; the rest rolls forward (`getYearGoalWeek`'s overflow).
  Two missed runs used to make the weekend 28 km easy + 31 km long; now 18 + 26, 15 km carried.
  A runner with few free days who isn't behind still gets the "your call" stretch, as before.
- **Nothing stretches in the 4 days before a race**: a dropped long run's km don't pile onto the
  taper.
- Test: `coachEdges` (each case, plus a week on track still adding up). The fixture's runs are
  logged ~200 days back, before the goal started, so none count towards the goal: a coach test
  about this week's km must stamp `loggedAt` (as `coachEdges` does).
