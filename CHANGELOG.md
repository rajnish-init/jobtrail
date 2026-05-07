# Changelog

## 0.2.0 (2026-05-07)

### Fixed
- `javascript:` and `data:` links from imported files are no longer rendered as clickable links
- "Today" and day counts use your local date; before, they could be a day off around midnight outside UTC
- Imported dates like "May 1, 2026" no longer shift to the previous day east of UTC
- Imported statuses such as "Interview" or "Phone Screen" map to real stages instead of breaking the status menu
- CSV export kept dropping ghost-check data. A full JSON backup now exists, and CSV includes every field
- Re-importing the same CSV no longer duplicates applications
- Ghost scores now age: the posting date is stored rather than "N days ago"
- Interviews that ended in a rejection still count toward your interview rate
- Follow-ups from the "applied" stage no longer suppress interview check-ins
- Salary ranges like "60–70k" are read correctly
- Job links without `https://` are accepted
- Exported CSVs are safe from spreadsheet formula injection
- Import is now a real, keyboard-reachable button

### Added
- Board view with drag and drop, search, per-stage filters with counts, sortable columns, paging for long lists
- Interview scheduling with prep reminders and calendar (.ics) export; offer deadlines and apply-by dates
- Activity timeline with notes, past interviews and status history
- Configurable follow-up timing, weekly goal, email sign-off, light/dark theme
- Insights: funnel, per-source rates, where closed applications ended, weekly summary
- Paste a job link anywhere to add it; company and source are filled in from ATS links
- Skills, years and visa terms extracted from job descriptions
- More ghost signals: agency postings, very wide salary ranges, plus a careers-page search link
- Snooze, undo for delete/move/follow-up/bulk actions, bulk status changes, duplicate warnings
- "They replied" and "Add another role here" shortcuts; "next up" hint when nothing is due
- Keyboard shortcuts, skip link, focus management, accessible names, live announcements, contrast tests
- Installable PWA with offline support and update prompts; Content Security Policy
- Backup reminders, storage-usage warning, sync between tabs, isolated demo mode, delete-all-data
- CI on Node 20/22 in two time zones; ~160 tests

### Changed
- Stored data is versioned (schema v3) and migrated automatically; see `docs/DATA.md`
- `npm start` uses a small Node server instead of Python

## 0.1.0 (2026-04-30)

First release: today list, ghost score, stats, table, CSV import/export.
