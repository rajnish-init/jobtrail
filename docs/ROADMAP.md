# jobtrail roadmap

jobtrail is for job seekers running a search of roughly 10–300 applications who
want two things a spreadsheet won't give them: a nudge about who to follow up with,
and a warning before they spend an evening on a listing that was never really open.
It's a static, private, no-signup web app. All data lives in the browser.

## Where it stands (v0.1)

- Today list with follow-up rules and drafted emails
- Ghost job score with reasons
- Pipeline stats
- Applications table, status filter, editor dialog
- CSV import/export, demo data

## Comparison

| | Huntr | Teal | Simplify | jobtrail |
|---|---|---|---|---|
| Kanban board | ✓ | ✓ | list | **planned** |
| Contacts per job | ✓ | ✓ | – | **planned** (contact + email) |
| Interview dates & reminders | ✓ | partial | – | **planned** |
| Follow-up nudges with drafts | – | partial | ✓ | ✓ |
| Ghost job detection | – | – | – | ✓ |
| Keywords from job description | ✓ | ✓ | ✓ | **planned** |
| Works offline, no account | – | – | – | **planned** (PWA) |
| Full data export | CSV | CSV | – | **planned** (JSON backup) |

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
