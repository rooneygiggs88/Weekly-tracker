# Tests

`coach-snapshot.js` freezes what the coach plans for an existing phone (no set-up, a year km
goal). It simulates a year of training (races, a busy week, an ill spell, a new usual week),
records this week's and next week's plan every Monday and Thursday, and logs what the plan said.

    node tests/coach-snapshot.js --check     # must print "identical" for every scenario
    node tests/coach-snapshot.js --accept    # only when a change to these plans is intended

Needs Playwright with Chromium. About two minutes. The phones are in `seeds.js`.

`race-plan.js` takes twelve runners (first half, faster 10K from midweek, never run, missed long run,
a jump, too little time, the owner's marathon...) through set-up and their race plan, and checks
every week: totals add up, no hard days back to back, safe long-run steps, race day on the calendar.

    node tests/race-plan.js                  # must print "all good"
    node tests/race-plan.js --print owner    # one runner, week by week

`paces.js` checks the pace engine: where paces come from (a race, a set-up answer, easy runs), when they
step up, hold or ease off, time away, goals out of reach, and a rough check-in moving the hard session.
The research behind its numbers is in `docs/pace-evidence.md`.

    node tests/paces.js                      # must print "all good"

`new-goal.js` checks "Train for a race" on a phone without set-up: the preview changes nothing, a later start leaves
the weeks before it alone, the plan follows its race, stopping puts everything back, and the year goal takes over again.

    node tests/new-goal.js                   # must print "all good"

`goal.js` trains runners for a goal time at all four distances, week by week: some hit every session, some struggle, miss
weeks or aim too high. Race pace has to build, repeat or step back to match, and the goal must never change itself.

    node tests/goal.js                       # must print "all good"   (--print shows every week)

`rough.js` checks a low check-in: the day is eased, says why, can be kept as planned, and the week remembers.
`injury.js` checks the gentler plan after an injury at all four distances, and that no injury means no change.
`open.js` trains fifteen runners for half a year without a race: general fitness and weekly km, from nothing, missing weeks,
injured, a month off, and a race or an ill morning on the way.

    node tests/rough.js; node tests/injury.js; node tests/open.js     # each must print "all good"

`live-bits.js` checks what came from `main` (the bank switch, "Not 100%" off switch, exact km from 2027) next to a race plan:
last year's bank never touches the plan, "I'm fine now" brings it back whole, and the year goal counts every 10 m.

    node tests/live-bits.js                  # must print "all good"

The coach snapshot was accepted again in v326, because exact km moves the 2027 year goal. The new plans were checked to be the
same, byte for byte, as `main` v319 with only exact km added.

`ways-in.js` restores a backup on a fresh phone and taps its way to a running plan, whatever races are saved, and hides and
brings back a part of the app. It exists because the plan could once only be found from a card that most phones never showed.

    node tests/ways-in.js                    # must print "all good"

`gym.js` changes how often gym is planned and on which days, from Me > Goals, on a phone with a year goal, one with a race
plan, one that went through set-up and one that sets its own days. The runs mustn't move.

    node tests/gym.js                        # must print "all good"

`books.js` sets up reading, taps "Phone down, reading now" and answers the morning after, logs late, slips and drifts,
finishes a book, fills the shelf, shares it and turns the year. The cover search runs against a pretend Open Library. A phone without a reading habit mustn't notice any of it.

    node tests/books.js                      # must print "all good"

`setup-parts.js` goes through "What's in your app?" in set-up as a new person: every part explained and tickable, Reading's
questions, a first step on Today for each part ticked (gone once done, or put away), and nothing sent anywhere unasked.

    node tests/setup-parts.js                # must print "all good"

`parts.js` adds, changes, switches off and brings back parts of the app long after set-up: someone who starts with just
running, and a phone from before set-up. Each part's page must know if you're new to it, using it or coming back.
With food off, a meal plan that's still saved mustn't reach Today's headline, and the Fuel line comes back.

    node tests/parts.js                      # must print "all good"

`trophies.js` wins some: the banner on Today opens New, which says what earned each one; passing through Me doesn't use it
up, it's still there two weeks later, and an old run typed in late counts too.

    node tests/trophies.js                   # must print "all good"

`year-story.js` opens the year as cards on four phones (a full year with Garmin, runs typed by hand, gym only, hardly
anything) and checks every card at four screen sizes: nothing off the edge or overlapping, no card without data behind it,
and the numbers against the raw log. Then the card on Today from 15 December to the end of January, and the small one that stays after watching, tapping and swiping through, the deck, a shared
picture, last year's total after a new goal is set, and December's "so far".

    node tests/year-story.js                 # must print "all good"   (--shots DIR saves every card)

`new-year.js` lives through the turn of the year three times over (a goal just missed, one missed by miles with a spring race
to come, one made): the last days count only this year's km, New Year's Day has one card on Today and nothing opens by itself,
then picking a distance, "Not now", and a phone with nothing to look back on.

    node tests/new-year.js                   # must print "all good"   (--shots DIR saves the screens)

`finish.js` logs the run that finishes the year goal: the fireworks, then the picture to share with every race on it, also after
midnight, once only, and not when the goal's still a km short. And a week with no plan never says "Behind".

    node tests/finish.js                     # must print "all good"   (--shots DIR saves the picture)

`everyday.js` taps through the everyday pages: Today's headline after a run or a gym session with nothing planned, today's run
above the trophy, the run form first on Log and landing on how it went after saving, every page opening at its top, the one-tap
way to the year's numbers, the track (always today's, and bright only once all three lanes close), the week card, the morning card (how you feel, then readiness, then the plan), and labels that fit (the long run chart with 2 to 130 runs, the last towns of the year).

    node tests/everyday.js                   # must print "all good"   (--shots DIR saves the screens)

`templates-print.js` prints every plan template for sample runners as one page, to read through after changing a plan.

    node tests/templates-print.js out.html   # must print "written out.html"

`design.js` walks every tab, form and sheet in light and dark, on a good morning and a bad one, and checks each follows the
same design: one button font, one way to show what's selected, no stray stripes, dashes or old green, nothing unreadable.

    node tests/design.js                    # must print "all good"   (--list says where, --shots DIR saves the pages)

`coach-answers.js` runs quicker than planned: a GPS jump in a run (asked about before any verdict, put right or left alone),
"Had more in me" twice in a marathon plan (the 5K test comes forward a week, the paces only move once it's run), what a
session's target is made of, and the readiness card in each state with Garmin's part of the score.

    node tests/coach-answers.js              # must print "all good"   (--shots DIR saves the screens)

`moments.js` draws every kind of card for a single moment (after a run, a gym PR, the morning, a race, the month, a trophy) and
the headlines on Trends and Me, at four screen sizes, then taps through the app: an ordinary run stays a small strip, a PB takes
the screen, the next question waits its turn, and whatever was on each page before is still there.

    node tests/moments.js                    # must print "all good"   (--shots DIR saves the pictures, SAY=1 prints the words)
