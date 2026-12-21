# Tests

`coach-snapshot.js` freezes what the coach plans for an existing phone (no set-up, a year km
goal). It simulates a year of training (races, a busy week, an ill spell, a new usual week),
records this week's and next week's plan every Monday and Thursday, and logs what the plan said.

    node tests/coach-snapshot.js --check     # must print "identical" for every scenario
    node tests/coach-snapshot.js --accept    # only when a change to these plans is intended

Needs Playwright with Chromium. About two minutes. The phones are in `seeds.js`.
