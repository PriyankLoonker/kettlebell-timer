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

## Feedback, logs and videos

The app saves feedback notes with the lift and set they were made on. Once linked to Drive, it sends logs and notes to `Kettlebell app/Inbox` and videos to the folder set as `VIDEOS` in the script properties (Fitness videos). Claude: read the Inbox before writing new sessions. `App` notes are changes to this code, `Workout` notes are for the programme.

Sets can be filmed during a workout (`film.js`): Film next set in a rest, or Film this set. One set at a time unless Every set is on. Clips stay in the phone's own storage with a thumbnail and the set's details. The Clips page plays, selects, uploads, shares and deletes them. A clip is deleted from the phone once Drive confirms it has the whole file. File names carry the details, such as `2026-12-26 0712 Double jerk 2x20, set 1 of 5, 5 reps, left steady.mp4`. Filming ends if the app leaves the screen, and at 5 minutes.

To link: make a project at script.google.com with the files in `drive/`, run `setup`, deploy as a web app (run as me, access anyone), then enter the address and key in the app. Never commit the key.

Each clip is sent as two files. The main one is for Instagram: 1080p H.264, or the original if it is HDR, already small, or shrinking is turned off. The `(form check)` one has no sound and is kept under 9 MB, because Claude's Drive connector cannot download files over 10 MB. Claude: use the `(form check)` file to look at technique.

`vendor/` holds Mediabunny 1.66.6 (MPL-2.0), which does the video work on the phone. `vendor/pose/` holds MediaPipe Pose (Apache-2.0), the body tracker behind Read a clip (`read.js`). It is a test: it counts overhead reps, holds and arm lean on the phone, and sends the text and joint positions to the Inbox as `read test` and `read track` files.

`drive/Gemini.gs` sends each new video to Gemini and saves a `gemini ...md` report in the Inbox. It needs the script property `GEMINI` (an API key, never in this repo) and a 10-minute timer on `watch`. Claude: treat a report as a second opinion, and check it against the video and the log.

This repo is public. Keep health data and training history out of it.
