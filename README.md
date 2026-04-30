# jobtrail

**A job application tracker that tells you who to follow up with today, and flags likely ghost jobs before you waste an evening on them.**

The top job-search complaint is silence: you apply, and nothing comes back.
Spreadsheets record that you applied but never prompt you to follow up, and about two
in three job seekers say they've run into "ghost jobs" that were never really open.
jobtrail is a small, private, no-signup web app that handles both.

## What it does

**Today list**: every morning it tells you what needs you:

| Situation | Action |
| --- | --- |
| Applied 7+ days ago, no reply | Send a first follow-up (email drafted for you) |
| 7+ days after that follow-up | One last nudge |
| 14+ days after two follow-ups | Mark as ghosted and move on |
| Screening/interview, 5+ days quiet | Ask about next steps (marked urgent) |
| Saved 5+ days ago, not applied | Apply or archive |

**Ghost job check**: a 0–100 risk score with the reasons spelled out:

- posting age (30+ / 60+ days)
- reposted listings
- no salary range
- not on the company's own careers page
- recent layoffs or a hiring freeze
- talent-pool language ("join our talent community", "future opportunities", "always hiring")
- buzzword-heavy or very short descriptions
- a named hiring manager *lowers* the score

**Pipeline stats**: response rate, interview rate, ghost rate, median days to a reply,
and a per-source breakdown, so you can see whether referrals beat LinkedIn for you.

**Your data, your browser**: everything is stored in localStorage. CSV import/export
(it also reads your existing spreadsheet if it has Company and Role columns).

## Run it

```bash
git clone https://github.com/rajnish-init/jobtrail && cd jobtrail
npm start                       # python3 -m http.server 8081
open "http://localhost:8081/?demo"   # loads sample data the first time
```

It's static files with no build step, so it can be hosted on GitHub Pages too.

## Development

```bash
npm test
```

The logic lives in `src/ghost.js`, `src/followup.js` and `src/io.js`. None of it touches the DOM, and all of it is unit tested.

## Caveat

The ghost score is a heuristic for deciding where to spend your effort, not proof a job is fake.
Treat "high" as "check the company's careers page and LinkedIn before you write a cover letter".

## License

MIT
