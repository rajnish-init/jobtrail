# Data format

jobtrail keeps everything in the browser's `localStorage`. Nothing is sent to a server.
This page describes what is stored, so backups stay useful and other tools can read them.

## Keys

| Key | What | In backups |
| --- | --- | --- |
| `jobtrail.apps` | Your applications and settings (below) | yes |
| `jobtrail.prefs` | Per-device view choices: table/board, filter, sort, theme, date of last backup | no |
| `jobtrail.demo` | Sample data used by `?demo`. Never mixed with your list | no |

## `jobtrail.apps` (schema version 3)

```json
{
  "version": 3,
  "settings": {
    "rules": { "firstFollowUp": 7, "nextFollowUp": 7, "maxFollowUps": 2, "ghostAfter": 14, "interviewCheckIn": 5, "staleSaved": 5 },
    "weeklyGoal": 10,
    "yourName": "Sam"
  },
  "apps": [ { "...": "one object per application, see below" } ]
}
```

Older data is upgraded automatically when it loads (`src/migrate.js`):

- **v1**: a bare array of applications
- **v2**: wrapped in `{ version, apps }`
- **v3**: `ghost.postedDaysAgo` became `ghost.postedOn`, so a posting's age keeps counting

Data written by a *newer* version is kept as-is rather than discarded.

### Application

All dates are calendar dates in your own time zone, written `YYYY-MM-DD`.
`nextInterview` may include a time: `YYYY-MM-DDTHH:MM`.

| Field | Notes |
| --- | --- |
| `id` | Unique string |
| `company`, `role` | Required |
| `status` | `saved`, `applied`, `screening`, `interviewing`, `offer`, `rejected`, `ghosted`, `withdrawn` |
| `url` | Job link. Only `http(s)` is ever rendered as a link |
| `source` | Free text: LinkedIn, Referral… |
| `location`, `workMode` | `workMode` is `remote`, `hybrid`, `onsite` or empty |
| `salary` | Free text: `£60–70k`, `₹25 LPA` |
| `savedOn`, `appliedOn`, `respondedOn`, `lastContactOn` | `respondedOn` is set automatically on the first move past "applied" |
| `applyBy`, `offerDeadline` | Drive reminders on the Today list |
| `nextInterview`, `interviewNote` | When replaced, the previous interview is logged in `history` |
| `followUps` | Dates you followed up |
| `snoozedUntil` | Hidden from Today until this date |
| `contactName`, `contactEmail` | Used to address drafted emails |
| `notes` | Free text |
| `ghost` | Ghost-check inputs: `postedOn`, `repostCount`, `salaryListed`, `applicants`, `companyCareersPage` (`listed`/`missing`/`unknown`), `recentLayoffs`, `hiringManagerNamed`, `description` |
| `history` | Activity log, oldest first (below) |

### History entries

```json
{ "on": "2026-06-03", "type": "created", "to": "applied" }
{ "on": "2026-06-05", "type": "status", "from": "applied", "to": "screening" }
{ "on": "2026-06-04", "type": "follow-up" }
{ "on": "2026-06-06", "type": "note", "text": "Recruiter said decision by Friday" }
{ "on": "2026-06-10", "type": "interview", "text": "Technical with Sam" }
```

Only `note` entries can be deleted in the app. The rest record what happened.

## Backups

**Backup** downloads the whole `jobtrail.apps` object plus `"app": "jobtrail"` and `exportedAt`.
**Import** of a `.json` file merges by `id`: matching applications are replaced, new ones are added, and settings are restored.

**Export CSV** writes one row per application, with every field above except `history` and `ghost`,
plus a read-only `ghostRisk` score. Cells that a spreadsheet would treat as formulas (`=`, `+`, `-`, `@`)
get a leading `'`, which is removed again on import. CSV import also accepts the column names used by
Huntr, Teal and Simplify exports, and common spreadsheet headings.

## Limits

Browsers allow roughly 5 MB per site. Pasted job descriptions take up most of it.
Settings shows your current usage, and jobtrail warns you once you pass 80%.
