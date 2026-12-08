# Attendance API (prototype mock)

PROTOTYPE-SETUP. The Attendance module's endpoints as the MSW mock implements them (`src/prototype/mocks/handlers/ats.ts`,
under the attendance-timesheet base path). Rules: `src/prototype/rules/attendance.ts` (day statuses),
`attendanceEngine.ts` (shifts, sessions, deductions, edits, auto check-out, disputes, jobs, monthly summary) and
`attendanceSettings.ts` (switches, rule history, change log). Spec: `docs/attendance/attendance-module-spec.md`.

## Settings

| Endpoint | What |
|---|---|
| `GET settings` · `PUT settings` | Every setting. A PUT sends only the fields it changes (each settings tab sends its own). `attendanceOn: false` schedules the switch-off for tomorrow (`attOffFrom`); `true` cancels it or switches on from today (closing the open `attOffRanges` entry). Rule changes (grace, half day, `attDeductions`, `leavePolicy.lateOrder`) snapshot the old rules into `ruleHist` up to the day before the next company working day. `mode` and `lateDeductionDays` are derived. |
| `GET settings/log?tab=att\|ts\|ot` | The change log, newest first: `{ at, tab, key, label, before, after, by }` (one entry per setting per minute; `by` = Admin / HR or System). |
| `GET work-schedule` | Company shift entries and everyone's shift in force today (`shiftText`, `weeklyOff`, `since`, own and upcoming entries). |
| `POST work-schedule/company` · `POST work-schedule/employees/:id` | `{ from, shift: { start, end }, weeklyOff }` — from today or later (an end at or before the start ends the next day). |
| `POST work-schedule/remove` | `{ employeeId?, from }` — only a change that hasn't started yet. |

New settings fields: `attendanceOn`, `timesheetOn`, `overtimeOn`, `attOffFrom`, `attOffRanges`, `attDeductions` (late /
early (+ `grace`) / half / absent: `{ on, every, days, as: 'leave'|'lop' }`, `runOut: 'lop'|'negative'`, `sameDay:
'larger'|'all'`), `ruleHist`, `punchEdit { in, out }`, `autoOut { on, at }`, `attWindowDays`, `locations`,
`extraApproval[attendance|timesheet|overtime] { on, when: 'always'|'over', threshold, by: 'head'|employeeId }`,
`emailCc[...] { on, people[4] }`.

## ESS

| Endpoint | What |
|---|---|
| `GET overview` | Today's card: the current session (`today.sessionDate` — last night's night shift while it's open), `shiftText`, `nightNote` (a check-in now counts toward last night's shift), `forgotten` (an earlier shift never checked out: `prefill` with the shift end when editing is on, `note`, `inWindow`), and `punch { editIn, editOut, locations, autoOut, windowDays, note }`. |
| `POST check-in` | `{ at?, location?, client? }` — `at` only when HR allows editing the check-in, only earlier than now (`inEdited` keeps the recorded time; audit line; in-app note to the attendance approvers and Admin / HR). A night-shift check-in after midnight is stored on last night's date with `inDays: 1`. |
| `POST check-out` · `POST check-out/previous` | `{ at?, date?, location?, client? }` — `at` + `date` only when HR allows editing the check-out: from the shift day to today, after the check-in and any break start, not later than now (`outEdited`). A forgotten shift older than the window records now. The record saves `outLocation { location, client? }` (the one sent, else the current one); a `location` different from the current one is also added to the day's timeline at the check-out time, with the audit line "Location at check-out". Days (and the daily download) carry `inLocationText` / `outLocationText` ("Client site · Acme Retail"; older records read the last timeline entry). The overview's `today.currentLocation` / `forgotten.location` is the popup's default. |
| `POST breaks/start` · `POST breaks/end` | Idempotent (a repeat is ignored). |
| `GET attendance?month=` | The month: each day's `status` (adds `left-early`, `missing-check-out`, `not-on-ess`, `none`), `earlyMinutes`, `inDays`, `inEdited`, `outEdited`, `auto`, `shiftText`, `disputeBlock`, `locations`; totals add `leftEarly`, `missingCheckOut`, `autoCheckOuts`. |
| `GET attendance/export?kind=daily\|summary&from=&to=` | "Download my attendance": `{ columns, rows }`. |
| `POST corrections` · `PUT corrections/:id` | Raise / edit a dispute. Editing (while waiting at any level or sent back) deletes the request and raises a new one at Level 1. Refused outside the "how far back" window and on full-day leave days. |
| `GET home` | `recentDays` = the last 10 working days (+ `dispute` for an open one); `updates` = the latest in-app notifications. |

## My team

| Endpoint | What |
|---|---|
| `GET team/today` | Rows add `email`, `shiftText`, `sessionDate` (night shift), `lateMinutes`, `auto`, `inEdited`, `outEdited`. |
| `GET team/attendance?month=` | Rows add `earlyCount`, `missingCount`. |
| `GET team/attendance/month?month=` | Payroll's monthly summary (`AdminAttendanceMonth`) for the manager's team, no departments. |
| `GET team/attendance/record/:employeeId/:date` | The day record as HR sees it, for team members only (403 otherwise). |
| `GET team/attendance/export?kind=&from=&to=&emp=1,2` | Team download (all, or the chosen ids). |
| `GET team/members/:id/summary` | Email, shift, this year's holidays (`worked`), overtime and reimbursements with this month's approved totals and `waitingForYou`. |

## Payroll → Attendance

| Endpoint | What |
|---|---|
| `GET payroll/admin/attendance/day?date=&dept=` | Daily log rows and filter counts (`present`, `late`, `half`, `absent`, `leave`, `yet`, `early`, `missing`, `auto`). |
| `GET payroll/admin/attendance/month?month=&dept=` | The month grid per person (codes, `auto`, `edited`) with Late · Early · Missing and the payroll summary (working days … payable days). |
| `GET payroll/admin/attendance/record/:employeeId/:date` | The day: times, breaks, locations, disputes, `source` / `uploadFile` and the audit trail. |
| `GET payroll/admin/attendance/people` · `GET payroll/admin/attendance/export?kind=&from=&to=&emp=` | HR's download. |
| `POST payroll/admin/attendance/upload` | `{ rows, replace, fileName }` — every row added or replaced is in the day's audit trail with the file name. Review statuses add `name`, `beforeJoining`, `afterExit`. |

## Jobs and notifications

`runAttendanceJobs` runs on every request (at most once a minute): auto check-out (auto flag, audit "System", in-app),
the missing check-out reminder 1 hour after the shift ends (once, email + in-app), deduction notices (once, in-app).
Attendance switching off on its date runs on settings reads. Notifications are in `ats-inbox` (`to` = employee id or
'HR'); emails (incl. "Also email these people" copies for disputes) in `ats-email-log`.
