# jobtrail

**A private job application tracker that tells you who to follow up with today, and flags likely ghost jobs before you waste an evening on them.**

The biggest job-search complaint is silence: you apply and nothing comes back. Spreadsheets
record that you applied, but they don't prompt you to follow up. About two in three job seekers say
they've run into "ghost jobs" that were never really open. jobtrail handles both, and it runs entirely in
your browser: no account, no server, nothing uploaded.

```bash
git clone https://github.com/rajnish-init/jobtrail && cd jobtrail
npm start          # http://localhost:8081 (sample data at /?demo)
```

It's static files with no build step, so it can also be hosted on GitHub Pages. It installs as an app and works offline.

## What it does

### Today list
Each morning, jobtrail lists what needs you, most urgent first:

| Situation | Suggestion |
| --- | --- |
| Applied 7+ days ago, no reply | First follow-up, with a drafted email (opens in your mail app, addressed to the contact) |
| Still quiet after that | One more nudge, then "mark as ghosted and move on" |
| Interview today, tomorrow or this week | Prep reminder, plus calendar export (.ics) |
| 5 days quiet after an interview | Ask about next steps |
| Offer deadline or apply-by date close | Decide or apply |
| Saved but not applied for 5+ days | Apply or archive |

Every timing can be changed in **Settings**. Items can be snoozed. When nothing is due, the list says what's coming next.

### Ghost job check
Gives each posting a 0–100 risk score and explains it: posting age, reposts, missing or implausibly wide
salary ranges, talent-pool wording ("join our talent community"), agency postings for an unnamed client,
recent layoffs, and whether the job appears on the company's own careers page (there's a one-click search
to check). A named hiring manager lowers the score.

### Tracking
- **Table or board** view, with drag and drop between stages, search, per-stage filters, sortable columns
- **Paste a job link anywhere** to start an application. Company and source are filled in from Greenhouse, Lever, Ashby, Workday, LinkedIn and other links
- **Skills, years of experience and visa terms** are picked out of pasted job descriptions
- **Activity timeline** per application: status changes, follow-ups, past interviews, your notes
- Location, work mode, salary, contact, interview, deadline fields
- Bulk status changes, duplicate warnings, undo for everything destructive

### Insights
Funnel (applied → reply → interview → offer), response rates by source, where closed applications
ended (with what that suggests), a weekly goal, and a weekly summary you can copy or download as Markdown.

### Your data
- Stored in this browser's localStorage (see [docs/DATA.md](docs/DATA.md))
- **Backup** downloads everything as JSON, and **Import** restores it or reads a CSV (including Huntr, Teal and Simplify exports)
- Reminders to back up, a storage-usage meter, open tabs kept in sync, and a "delete all my data" option
- Exported CSVs are protected against spreadsheet formula injection

## Accessibility

Usable by keyboard throughout: a skip link, focus management in dialogs, shortcuts (<kbd>n</kbd> new,
<kbd>/</kbd> search, <kbd>b</kbd> board, <kbd>?</kbd> help), every action labelled with the job it affects,
live announcements, colour contrast checked in tests for light and dark themes, reduced-motion support,
and a phone layout.

## Development

```bash
npm install
npm test            # ~160 unit and UI tests (jsdom)
npm run test:tz     # the same in two time zones; CI runs both on Node 20 and 22
```

| File | Role |
| --- | --- |
| `src/store.js` | State, persistence, undo snapshots, settings |
| `src/migrate.js` | Versioned storage format and upgrades |
| `src/followup.js` | Today list rules, stats, funnel |
| `src/ghost.js` | Ghost job scoring |
| `src/io.js` | CSV/JSON import and export |
| `src/view.js` | Filtering, sorting, board grouping |
| `src/app.js` | The UI |

Everything except `app.js` and `toast.js` is DOM-free and unit tested. UI flows are tested by
loading `index.html` into jsdom.

## Caveat

The ghost score is a heuristic for deciding where to spend your effort, not proof that a job is fake.

## License

MIT
