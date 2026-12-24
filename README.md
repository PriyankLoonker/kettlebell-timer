# Kettlebell timer

A follow-along workout timer for iPhone. No login, works offline after the first open.

## Put it on the phone

1. Repo Settings > Pages > Deploy from a branch > `main`, `/ (root)`. The repo must be public on GitHub's free plan.
2. Open the page address in Safari.
3. Share > Add to Home Screen.

## Load new workouts (for Claude, or by hand)

Edit `workout.json` only, then push to `main`. The app loads it the next time it opens.

- `updated`: date of the change.
- `sessions`: next sessions, in order. `id` must be new for every session, or the app shows the old log.
- Block fields: `name`, `sets`, `rest` (seconds), `cue`, `setup` and `setupCue` (the changeover before the block), and one of:
  - `reps`
  - `left` and `right`
  - `seconds` (a timed hold or carry)
  - `everyMinute: true` with `say` (what to do each minute)
- `check: "crisp"` asks about the left after every set and logs the soft rep. `softEnds` is `"block"` or `"set"`.
- `check: "steady"` asks if the left was steady or wobbly.
- `countReps: true` lets the reps be changed during the rest.
- Warm-up block: `rounds`, `items`, `primer`.

After training, tap Copy log and paste it into Claude.

This repo is public. Keep health data and training history out of it.
