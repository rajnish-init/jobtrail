# jobtrail roadmap

jobtrail is for job seekers running a search of roughly 10–300 applications who
want two things a spreadsheet won't give them: a nudge about who to follow up with,
and a warning before they spend an evening on a listing that was never really open.
It's a static, private, no-signup web app. All data lives in the browser.

## Where it started (v0.1)

- Today list with follow-up rules and drafted emails
- Ghost job score with reasons
- Pipeline stats
- Applications table, status filter, editor dialog
- CSV import/export, demo data

## Comparison

| | Huntr | Teal | Simplify | jobtrail |
|---|---|---|---|---|
| Kanban board | ✓ | ✓ | list | ✓ |
| Contacts per job | ✓ | ✓ | – | ✓ (contact + email) |
| Interview dates & reminders | ✓ | partial | – | ✓ (+ .ics) |
| Follow-up nudges with drafts | – | partial | ✓ | ✓ |
| Ghost job detection | – | – | – | ✓ |
| Keywords from job description | ✓ | ✓ | ✓ | ✓ |
| Works offline, no account | – | – | – | ✓ (PWA) |
| Full data export | CSV | CSV | – | ✓ (JSON + CSV) |

## Prioritised plan

### P0: correctness, security, data safety
1. Block `javascript:` and other unsafe URLs in job links (XSS via imported CSV)
2. Use the local date for "today" (UTC is the wrong day in UTC+ evenings and UTC- mornings)
3. Normalise imported status values ("Interview", "Rejected") to known statuses
4. Full-fidelity JSON backup and restore (CSV drops ghost data)
5. Skip duplicates when re-importing the same file
6. Schema versioning and migrations for stored data
7. Store the posting date instead of "days ago", so ghost scores age correctly
8. Show a warning when storage fails, instead of losing data silently
9. Sync between open tabs

### P1: architecture and tests
- Pull state and persistence out into a testable store module
- jsdom UI tests for the main flows, run in CI
- Performance check with 1,000+ applications

### P2: features
- Search, sorting, status counts
- Board view with drag and drop
- Activity timeline per application (status changes, follow-ups, notes)
- Undo instead of confirm dialogs
- Salary, location, work mode, contact email (mailto drafts)
- Interview scheduling: agenda prep reminders, .ics export
- Offer deadlines and apply-by dates on the Today list
- Snooze agenda items
- Configurable follow-up thresholds, weekly goal
- Funnel and per-source stats, where applications stall
- Autofill company from ATS links (Greenhouse, Lever, Ashby, Workday)
- Keyword extraction from job descriptions
- More ghost signals (staffing agencies, implausibly wide salary ranges)
- Duplicate warning when adding, bulk actions, weekly report

### P3: accessibility
- Accessible names for every row and agenda action, live announcements
- Focus management for dialogs, skip link, visible focus
- Contrast-checked colour tokens, reduced motion
- Table semantics (caption, scope, `aria-sort`)
- Keyboard shortcuts with a help dialog

### P4: polish and reliability
- Mobile card layout, manual theme toggle, print styles
- Installable PWA with offline cache
- Content Security Policy, global error banner with backup link
- Onboarding empty state, isolated demo mode
- CI workflow, updated README and CHANGELOG

## Status after 0.2.0 (7 May 2026)

Everything in P0–P4 above has shipped. See [CHANGELOG.md](../CHANGELOG.md) for the list.
Work turned up a few problems that weren't in the original plan, and they were fixed too:

- Imported dates shifted by a day east of UTC
- Follow-ups from the "applied" stage muted interview reminders
- Interview rate dropped when an interview ended in rejection
- "60–70k" salary ranges were misread
- Long job descriptions could fill the ~5 MB storage quota (now measured and warned about)
- Search slowed badly at about 2,000 applications (now paged, debounced, and scored once)
- CSV exports were open to spreadsheet formula injection
- Import wasn't reachable by keyboard

### Deliberately not done

- **Accounts or cloud sync.** Local-only is the point. Backups (with reminders) cover moving devices.
- **Browser extension to capture jobs from job boards.** It's a separate project. Pasting a link anywhere, with
  autofill from ATS URLs, covers most of the benefit.
- **Push or OS notifications.** A static site can't schedule them reliably without a server. The tab-title count
  and calendar export are the honest alternative.
- **AI resume tailoring.** It would need a third-party API and would send your data off the device.

### Ideas for later

- Encrypted backup file for cloud folders (Dropbox, iCloud) as poor-man's sync
- Per-company view: all roles, contacts and history at one employer
- Optional reminder digest as an .ics feed regenerated on each backup
