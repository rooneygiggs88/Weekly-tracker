# Weekly tracker

A personal training app. The whole app is `index.html`; `sw.js` is the service worker.

Read `NOTES.md` first: how the owner likes to work, where things live, the decisions
that shouldn't be undone, and the traps already hit.

## Shipping changes

Every change goes live without asking first:

1. Run `npm test` (Playwright, `tests/run.js`). All checks must pass.
2. Bump the version in two places so the app offers the update:
   - `<meta name="app-version" content="N">` in `index.html`
   - `const CACHE = 'tracker-vN';` on the first line of `sw.js`
3. Commit and push to the working branch, open a pull request to `main` and merge it.
4. Restart the working branch from the merged `main` before the next change.

If tests fail, fix them first. Never merge red, and never skip or delete a test to get green.
