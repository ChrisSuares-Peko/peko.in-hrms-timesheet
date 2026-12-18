# Timesheet module: build plan

PROTOTYPE-SETUP. Sources: `docs/timesheet/timesheet-module-spec.md` (the spec), `docs/dev-notes/dev-notes.json` (per-page
notes, the Timesheet engine in `guide.shared`, and each page's "Build it with Claude" prompt) and
`docs/prototypes/timesheet-prototype.html` (look, wording and the reference rule functions `tsRules`, `expectedFor`,
`tsLoggedMins`, `tsGaps`, `tsDueDays`, `tsShort`, `otOfDay`). Decisions made along the way are logged in
`docs/progress.md` (T-numbered, so they don't clash with the Attendance run's D-numbers).

## 1. Where timesheets live today

All of it is the prototype mock backend (MSW, "the server" below = `src/prototype`) plus the React screens.

| Area | Today | Files |
|---|---|---|
| Entry rules | `validateEntry` (start/end, hours-only, next-day, 24h caps, project code format, blocks overlaps with breaks / leave rows only; task overlaps allowed with a warning), `parseHours`, `findOverlap`, `isDerivedRow` | `src/prototype/rules/attendance.ts` |
| Day target | `expectedMinutes` / `dayWindow`: both = check-in → check-out (0 while an earlier day is still open), timesheet only = shift, leave / holiday rows fill the shift. Breaks never taken off | `rules/attendance.ts` |
| Filing | Daily / weekly / monthly periods, auto-submit day and time, `periodsDueForSubmission`, `canSubmitPeriod`, `editedBack`, `findOverlaps`, `dayGapCheck` (gaps > 5 min, warning only), `reviewPeriod` (missing fields block; overlaps and gaps are acknowledged) | `rules/timesheetFiling.ts` |
| Upload / download | Template columns Date · Start · End · Hours · Location · Project code · Description (+ Status on download), CSV/xlsx parse, per-row checks | `rules/timesheetImport.ts`, `timesheet/ImportModals.tsx` |
| Store | Periods `atsWeeks` (`TimesheetWeek`: entries, status, route, dirtyDates, baseline, history, attendance snapshot); `timesheetDay`, `weekView`, `breakRowsOn` (attendance breaks as rows), `leaveRowsOn` | `mocks/store/atsStore.ts` |
| ESS endpoints | `timesheet/week · periods · month · notices · entries (POST/PUT/DELETE) · import/preview · import · export · weeks/:ws/submit` | `mocks/store/atsEss.ts`, `mocks/handlers/ats.ts`, client `domains/attendanceTimesheet/api.ts` |
| Auto-submit | `runSubmissionDay` / `autoRunSubmissionDay` (once a day on read, after the HR time) — sends every draft with entries | `mocks/store/atsTeam.ts` |
| Approvals | Level 1 / Level 2 route fixed on submit, approve / ask for update at each level, bulk approve, payroll blockers | `atsTeam.ts`, `team/TeamApprovalsInbox.tsx`, `team/TimesheetReviewDrawer.tsx` |
| Settings | `timesheetOn`, `breakMinutes` ("break included in each shift"), `timesheetFiling` { frequency, fields { projectCode, startTime, endTime, duration }, projectCodes[] }, `timesheetApproval`, approvers, extra approval, email copies, change log | `payroll/settings/TimesheetSettingsTab.tsx`, `atsTeam.updateSettings`, `rules/attendanceSettings.ts` (log labels) |
| Breaks | Start / End break buttons on the Overview card always on (no switch); recorded on the attendance record (`breaks[]`, with description) | `overview/OvAttendanceCard.tsx`, `atsEss.startBreak / endBreak / updateBreakDescription` |
| Screens | ESS Timesheet tab (calendar 65 / notices 35, Day/Week/Month, entry form, day rows, submit review), Overview timesheet card, My team → Team timesheets + member page + review drawer, Payroll → Timesheet (Overview / Details / Requests) | `timesheet/*`, `overview/OvTimesheetCard.tsx`, `team/*`, `payroll/admin/AdminTimesheetPage.tsx` |

Gaps against the spec: no "how time is logged" setting (the three field switches instead), no overlap setting (always
allowed), no day/week rule, no fixed hours, no lunch included / not included, no dated timesheet rules, project codes
are a flat suggestion list (typed codes accepted, no names, no sub-projects, no archive, no non-project codes), no
Projects tab, no Breaks switch, short weeks can be submitted (gaps are only warnings), auto-submit sends short weeks,
upload has no Sub-project column.

## 2. Data model changes

All new settings fields are optional on read and filled in by `getSettings` (migration below); every tab sends only
its own fields (Attendance D7).

**Dated timesheet rules** (apply from next week; `TsRules`):

| Key | Values | Default |
|---|---|---|
| `tsEntry` | `'time'` (start and end) · `'hours'` (hours only) | from the old fields, else `'time'` |
| `tsOverlap` | boolean (only with `time`) | `false` |
| `tsRule` | `'day'` · `'week'` | `'day'` |
| `tsHrsFrom` | `'shift'` · `'fixed'` (timesheet only) | `'shift'` |
| `tsFixedMin` | minutes a day | 540 |
| `lunchIncl` | boolean | `true` |
| `breakMinutes` | the existing field, reused as the spec's `breakMin` (default 60) — only read when lunch isn't included | 60 |

`tsHist: { to: string (a Sunday), at: string, rules: TsRules }[]` — saving a change to any dated key on a day in week W
stores the rules in force before the change with `to` = W's Sunday. A second change in the same week keeps the first
snapshot. `tsRulesOn(settings, date)` = the earliest snapshot with `to >= date`, else the current rules. So a dated
change can never reach the current week (the kickoff rule), and earlier weeks keep their rules for ever.

**Immediate settings**: `projectsOn` (from `timesheetFiling.fields.projectCode`), `projReq: 'required' | 'optional'`
(`'required'`), `subOn` (false), `breaksOn` (true; shared by Attendance and Timesheet), `projects: Project[]`,
`nonProj: { code, name }[]` (BREAK · Break, ADMIN · Admin, TRAINING · Training).

`Project = { code, name, archived, subs: { code, name }[] }`. Codes upper-case; a project code is unique across projects
and non-project codes; a sub-project code is unique within its project only.

**`timesheetFiling`** keeps `frequency`. `fields` becomes **derived** on every read from the current `tsEntry` and
`projectsOn` (`time` → start + end + duration, `hours` → duration only; `projectCode` = projects on and required) so
older readers keep working while they are moved to `tsRulesOn`. `projectCodes` stays derived too (active project
codes), for the same reason.

**Entry** (`TimesheetEntry`): `projectCode` keeps its name (the spec's `project`), new `subCode?: string` (the spec's
`sub`). Hours-only entries keep `start = end = null`.

**Period** (`TimesheetWeek`): new `shortNoted?: string` (the date auto-submit last told the employee the period was
short — "notify once"). Statuses unchanged (`DRAFT · SUBMITTED · WITH_PAYROLL · APPROVED · SENT_BACK`); the endorser
state stays an open item from the Attendance run.

**Break description**: unchanged (stored on the attendance record's break).

### Migration

- `tsEntry` from the stored `timesheetFiling.fields` (start + end on → `time`, else `hours`); `projectsOn` from
  `fields.projectCode`; `projects` from `timesheetFiling.projectCodes` (name = a readable name for the seeded codes,
  else the code), plus the prototype's demo projects (12301 Project Peko and 12302 Project Zoho with sub-projects,
  PAY-V2, ESS-APP, CLIENT-BL, INTERNAL) when the company has none saved yet. Codes already used on entries that are in
  neither list are added as archived projects, so no saved entry points at an unknown code.
- Entries: nothing to rewrite (`projectCode` stays, `subCode` absent = none).
- No `tsHist` = no history: every week uses the current rules (correct for a company that never changed them).

## 3. The timesheet engine (tested functions)

New module `src/prototype/rules/timesheetEngine.ts` (pure, no store, no clock unless passed). Screens and the store call
these; nothing re-derives them.

- `TS_DEFAULTS`, `TS_DATED_KEYS`, `tsRulesOf(s)`, `tsRulesOn(s, date)`, `snapshotTsRules(hist, before, today)`,
  `pendingTsChange(hist, today)` → "applies from Monday {date}".
- `dayTarget({ mode, rules, shiftMin, weeklyOff, holiday, leave: 'full' | 'half' | null, att: { checkIn, checkOut,
  minutesAtWork, missing, open, breakMin } | null })` — the spec's `expectedFor`: timesheet only = shift or fixed
  (minus `breakMinutes` when lunch isn't included; weekly off 0); both = check-in → check-out (a missing check-out
  uses the shift; half-day leave adds half a shift; lunch not included → minus the recorded breaks, else
  `breakMinutes`); full-day leave / weekday holiday with no check-in = the shift.
- `loggedMins(rows, rules)` — union of timed rows (overlaps once) + hours-only rows; break rows only when lunch is
  included. Rows = entries + break rows + leave rows.
- `dayGaps({ mode, rules, window: { start, end } | null, rows })` — both mode + `time` only, after check-out: the parts
  of check-in → check-out no row covers (≥ 1 minute). `gapText` "9:00–9:30 AM (30m)".
- `dueDays(dates, { today, mode, checkedOut(date), employed(date) })` — past days, plus today once checked out (or
  timesheet only).
- `shortList(days, rules)` — `rule: 'day'` → each due day with `gap > 0` or gaps; `'week'` → one row for each
  Monday–Sunday week (clipped to the period) whose total is short, with its short days. `shortText`.
- `tsOvertimeMins` (timesheet only) = logged without leave rows (and without BREAK entries when lunch isn't included)
  − target.
- Entry checks, extending `validateEntry` with an options object `{ entry, overlap, projects }`: hours-only ignores
  times; `time` needs both times; overlap off blocks any overlap (entries, breaks, leave rows) with "Overlaps with
  9:45 AM – 11:15 AM."; overlap on allows it. Project: required / optional, active projects or non-project codes
  for new entries, an archived one only if the entry already had it, sub-project required (and must belong) when
  sub-projects are on and the project has some.
- Projects (`rules/timesheetProjects.ts`): `addProject`, `renameProject`, `archiveProject`, `removeProject` (only when
  unused), `addSub`, `removeSub`, `addNonProj`, `removeNonProj` (BREAK stays) — each returns the new list or throws
  the spec's message; `projectOptions(settings, current?)` (two groups), `codeText` "12301 · 00005",
  `codeNames` "Project Peko · QA testing".

Unit tests (`rules/__tests__/timesheetEngine.test.ts`, `timesheetProjects.test.ts`): start/end vs hours only, overlaps
off (blocked) / on (union 9–12 + 11:30–5 = 8h), lunch included / not included (with and without recorded breaks),
day vs week rule, timesheet only (shift / fixed) vs attendance + timesheet, missing check-out, half-day leave, weekly
off worked, gaps (first task late, last task early, mid-day, none in hours-only), dated rules (a change this week
applies from Monday; this week keeps the old rules; second change same week keeps the first snapshot), project code
rules.

## 4. Endpoints

| Endpoint | Change |
|---|---|
| `GET/PUT …/settings` | New fields; a change to a dated key snapshots `tsHist`; the change log gets readable labels / values (prototype wording) |
| `GET/POST …/settings/projects`, `PUT/DELETE …/settings/projects/:code`, `POST …/settings/projects/:code/archive|restore`, `POST/DELETE …/settings/projects/:code/subs[/:sub]`, `POST/DELETE …/settings/non-project-codes[/:code]` | New. Save straight away (the prototype's Projects tab has no Save), logged as category `proj` |
| `GET …/timesheet/week` | Each day gains `target`, `logged`, `gaps`; the view gains `rules` (for the period's first week; `rulesByWeek` when a monthly period spans a change), `short`, `projects` (options) |
| `POST/PUT …/timesheet/entries` | Validated against the entry's week rules (mode, overlap, project / sub, location) |
| `POST …/timesheet/weeks/:ws/submit` | 422 with `{ short }` when short (all submit buttons go through it) |
| auto-submit job | Skips short periods; one in-app notice per period ("Timesheet not submitted … has time that isn't logged") |
| `PUT …/breaks` (via settings `breaksOn`) | Break start / end refused while breaks are off |
| `GET …/timesheet/export`, `POST …/timesheet/import[/preview]` | Sub-project code column; Project code "12301 / 00005" on download; upload rules per the spec |

The client functions in `domains/attendanceTimesheet/api.ts` follow; `docs/api/attendance-timesheet.md` gets a
"Timesheet module" section.

## 5. Screens to build or change

1. **Payroll settings → Timesheet** (`TimesheetSettingsTab`): How time is logged (segmented + example, Overlapping
   times switch), Hours to log (Check the hours, Hours each day / fixed hours, Lunch break + break minutes, example
   line), the amber "applies from Monday …" banner, Project codes (switch, Required / Optional, Sub-project codes),
   Breaks (shared), approval unchanged. Filing frequency stays (not in the prototype, but it exists and the notes keep
   "filing period"). The old "Timesheet hours" card and the field switches go.
2. **Payroll settings → Attendance**: the shared Breaks card.
3. **Payroll settings → Projects** (new tab next to Timesheet while project codes are on): projects table, sub-project
   panel, archive / restore / remove, non-project codes, change log.
4. **ESS Timesheet entry form** (`EntryForm`, `EntriesPanel`, `DayRows`): fields by the entry's week rules, the
   grouped project dropdown + sub-project, location default (check-in location / last used), "Logged X of Y", the
   amber "Not logged" chip, break rows by the Breaks setting and hours-only mode.
5. **Submitting**: "Log the missing time to submit" (replaces the overlap / gap acknowledgement step), week summary
   card wording, auto-submit notice in the Overview notifications.
6. **Overview timesheet card** (`OvTimesheetCard`): "Today: logged X of Y", the bar, quick entry following the rules,
   Submit → the short popup.
7. **Upload / download** (`ImportModals`, `timesheetImport.ts`): Sub-project code column, project rules, overlap check
   only when overlaps are off.
8. **My team → Team timesheets / review** and **Payroll → Timesheet**: hours with the same counting, project and
   sub-project codes on entries (`ManagerEntryRow`), names on hover.
9. **Attendance card**: no Start / End break when breaks are off.

## 6. Build order (one commit or more per step; log in `docs/progress.md`)

1. Settings → Timesheet (+ dated rules, the Breaks switch on both tabs, migration, change log labels)
2. Settings → Projects tab (+ project rules and endpoints)
3. Engine (`timesheetEngine.ts` + tests) wired into `timesheetDay` / `weekView`
4. ESS entry form and day lines
5. Submit blocking (manual and auto-submit, notice once)
6. Break rows from attendance (Breaks switch, lunch setting, hours-only rows)
7. Upload / download
8. Overview timesheet card
9. Manager and Payroll views (codes, counting)

Checks after every step: `yarn type-check`, eslint on the changed files, the prototype / timesheet / attendance test
suites (`npx vitest run src/prototype src/domains/attendanceTimesheet`). Baseline before this run: 560 pass, 2 fail
(date-dependent, unchanged by this run: `ats.test.ts` "late day" and `atsRouting.test.ts` "sick leave proof").

## 7. Update (17 Dec 2026): workspace, week rules, submission frequency, approval switches

The docs commit `8f8661e` changed the spec, the notes and the prototype. Everything above stays; this section is the
delta and its build order (decisions T17+ in `docs/progress.md`).

### What differs from what is built

| Area | Built (steps 1–11) | Now |
|---|---|---|
| Hours to log | Every day / Across the week (week target = sum of day targets) | Numbered steps. Across the week: weekly total = hours a day × working days (`tsWeekMode 'perday'`) or a fixed total (`'total'`, `tsWeekMin`, shared ÷ 5 per working day in the set); optional "Minimum each day" (`tsDayMinOn`, `tsDayMinMin`, capped at the day's target). Blue "In short:" line |
| Submission | Filing frequency in the Timesheet tab; auto-submit day / time under the one approval switch | Its own "Submission" panel: Daily / Weekly / Monthly with a line each, an Auto-submit switch (`tsAuto`), day (weekly) and time. Auto-submit runs only with it on: weekly on the day, daily every working day, monthly on the month's last day |
| Approval | One switch (`timesheetApproval.enabled`): off = no submitting at all | Two switches: `tsApprSubmit`, `tsApprChange`, level chip. Submitting always exists while timesheets are on; a submission (or a resubmission with a baseline = a change) goes to the one timesheet route when its switch is on, else it's approved straight away (history says why). Approvers greyed out with "Off" only when both are off. `timesheetApproval.enabled` stays as a derived "either switch on" for older readers |
| ESS page | Calendar + Notices; view bar (Day / Week / Month); day rows with inline panels; Submit sends every period in the view | Calendar + Notices unchanged; below them the workspace: bar (‹ week ›, Timeline / List, Copy previous day, Download, Upload), day cards (250px) with the period submit block, the day's timeline (or the old list) and the sticky entry panel (330px). Submit sends the period of the selected day (day / week / month) through one popup |
| Overview card | Submit sends the current period | "Submit day / week / month", the same popup |
| Manager / Payroll | Submissions and changes in the same inbox | Unchanged (one flow); the change items keep "What changed"; approval off → nothing waits |

### Data model

- Dated rules (`TsRules`, `TS_DATED_KEYS`) gain `tsWeekMode` ('perday'), `tsWeekMin` (2700), `tsDayMinOn` (false),
  `tsDayMinMin` (480). Older snapshots without them read the defaults.
- Immediate settings gain `tsAuto`, `tsApprSubmit`, `tsApprChange`; missing → the old `timesheetApproval.enabled`
  (on = both switches and auto-submit, off = neither). `timesheetFiling.frequency` is the spec's `tsFreq`;
  `timesheetApproval.submissionWeekday / submissionTime` are `submitDay / submitTime`.
- Storage keeps the filing-period records (T1): one record per day, week or month, so the spec's `w.upTo` isn't needed
  (a daily record is the day sent; later days have their own records and stay editable).

### Engine changes (tested)

- `shortList(days)`: each day carries its week's rules; across the week → total vs `weekTarget(rows, rules)` (sum of
  day targets, or `tsWeekMin / 5 × working days`) plus `min` rows for days below `min(tsDayMinMin, target)`.
  `shortText` → "3h short in total (55h of 58h)", "1h below the 8h daily minimum", "2h not logged", "Gaps in the day".
- `dayTag(day, rules, today)` for the day cards; `hoursRuleLine(rules, attendanceOn)` for "In short:".
- `needsApproval(settings, change)`, `approvalLevel`, `approvalSwitchesOf` (migration).
- `isAutoSubmitDay` / `isAutoSubmitDue` / `autoSubmitDateFor` follow `tsAuto` and working days; `autoText(settings)`
  → "Auto-submits every Friday at 11:00 PM." / "No auto-submit.".
- Workspace helpers (pure, `timesheet/timeline.ts`): hour range, 15-minute snap, lanes for overlapping blocks,
  prefill from a gap or empty time.

### Endpoints

- `GET/PUT …/settings`: the new keys; log labels / values.
- `POST …/timesheet/weeks/:ws/submit`: allowed with approval off; the record is approved straight away when the
  matching switch is off. Response unchanged (the week view); the screen words the toast from it.
- Auto-submit job (`runSubmissionDay`): only with `tsAuto`; skips short periods (notice once, as before).
- No new endpoints: the popup submits the selected day's period (one record; with monthly filing that is the month).

### Build order for the update

1. Engine: week rule (per-day / total / daily minimum), approval switches, auto-submit rules + tests; store wiring
2. Settings → Timesheet: Hours to log as numbered steps with "In short:", Submission panel, Approval switches + chip
3. Submitting: approval off / per-switch routing, the submit popup per frequency (workspace and Overview card)
4. ESS workspace: day cards, timeline, entry panel, Timeline / List, submit block
5. Overview card and Manager / Payroll checks (approval off, changes, week-rule wording)
6. Docs: API notes, progress

## 8. Update (17 Dec 2026, part 2): extra approval, emails, reminders, how far back, hours by project, week start

The docs changed again (spec, notes, prototype). Sections 1–7 stay; this is the delta (decisions T26+ in
`docs/progress.md`).

### What differs from what is built

| Area | Built | Now |
|---|---|---|
| Extra approval | Stored, shown and logged ("Extra approval for long weeks", every request / over N hours), but the period never stops at an endorser (open item) | No condition: on → every submission and every change goes Level 1 → endorser ("With endorser") → Level 2. Skipped when the endorser is Level 1 or the employee. The settings card is "Extra approval" with only Endorsed by |
| Emails | None for timesheets ("Also email these people" stored only) | Every submit / resubmit: email + in-app to the approver it's waiting with, or the reporting manager when it's approved straight away (Admin / HR with no manager); subjects "Timesheet submitted" / "Timesheet changed". The card is "Email notifications" (up to 4 people) and shows even with approval off |
| Reminders | None (only the auto-submit "short" notice) | Payroll settings → Timesheet → Reminders: before the deadline (time), when late (every N days), approvers (every N days, one grouped notice). A server job, each reminder once per step |
| How far back | Unlimited (only processed payroll months are read-only) | `tsWindow` days (default 30, 0 = no limit): add / edit / delete / upload refused for older days, on the server. The entry panel says why |
| Payroll → Timesheet | Overview · Details · Requests | + Hours by project (month, by project / by sub code, department, approved only, people per row) and a report endpoint |
| Week start | Monday everywhere (`weekStartOf`) | The payroll cycle's first weekday (Monday by default; Sunday or Saturday possible) for every timesheet week |

### Data model

- `TimesheetStatus` gains `'WITH_ENDORSER'`; `route` gains `lx: ApprovalStep | null` (the endorser, fixed on submit
  like l1 / l2). `weekWaitingWith`: SUBMITTED → l1, WITH_ENDORSER → lx, WITH_PAYROLL → l2. `editedAfter` may be
  `'WITH_ENDORSER'`.
- Period: `sentAt` (when it reached the step it's waiting at; approver reminders count from it).
- `ExtraApproval` for timesheets keeps its stored shape; `when` / `threshold` are ignored for timesheets (always applies).
- Settings (immediate): `tsWindow` (30), `remDue` (true), `remDueTime` ('17:00'), `remLate` (true), `remLateDays` (2),
  `remAppr` (true), `remApprDays` (2), `weekStart` (0–6, default 1 = Monday; "from the payroll cycle": the mock
  payroll cycle has no such field, so it lives with the company's settings and is changed from Demo controls).
- Reminder log `atsReminders: { [key]: date }` (key = `due|emp|date`, `late|emp|periodStart|step`,
  `appr|periodId|step`).

### Rules (tested functions)

- `rules/attendance.ts`: `setWeekStart(n)`, `weekStartDay()`, `weekStartOf(date)` / `weekDates` / `weekdayOrder()`
  follow it. The store applies `settings.weekStart` on every settings read; the client applies the `weekStart` the
  week view returns. Everything built on `weekStartOf` (filing periods, week rule, dated rules' `to`, auto-submit day,
  calendars) follows.
- `rules/timesheetEngine.ts`: `tsEditable(date, today, window)`, `windowText(window)`; `timesheetEndorser` logic via
  the existing `withEndorsement` rules (skip when Level 1 or the employee).
- `rules/timesheetReminders.ts` (pure): `dueReminders`, `lateReminders`, `approverReminders` → notices with keys;
  `reminderText`.
- `rules/timesheetReport.ts` (pure): `projectHours(entries, { by, isNonProject })` → rows + totals.

### Endpoints

- `GET/PUT …/settings`: the new keys (log labels / values).
- `POST …/timesheet/entries`, `PUT/DELETE …/entries/:id`, `POST …/timesheet/import[/preview]`: 400 "Time can only be
  logged or changed for the last 30 days. Contact HR to change this day." / row "Older than 30 days: can’t be changed".
- `GET …/timesheet/week`: days outside the window are `locked` with that reason (`windowLocked: true`, so the period
  can still be submitted); the view gains `weekStartDay`.
- Approve at Level 1 → WITH_ENDORSER when there's an endorser; the endorser's approve → Level 2 / approved; send back
  at any step. The endorser finds it in My team → Approvals.
- `POST …/demo/run-timesheet-reminders` (demo) and the reminder job on read (like auto-submit).
- `GET …/payroll/admin/timesheet/project-hours?month=&by=project|sub&department=&approved=`.
- Week start: `PUT settings` with `weekStart` (0–6), from Demo controls; no separate endpoint (T31).

### Build order for this update

1. Extra approval (status, route, approve / send back, settings card without a condition) + tests; close the open item
2. Email notifications on submit / resubmit (+ the "Email notifications" card, shown with approval off) + tests
3. How far back (setting, server checks, upload rows, entry panel) + tests
4. Reminders (settings card, job, demo run) + tests
5. Hours by project (report, endpoint, Payroll tab) + tests
6. Week start from the payroll cycle (rules, store, screens, Demo control) + tests with a Sunday week
7. Docs: API notes, progress

## 9. Update (18 Dec 2026): manager / HR review screens and reports, ESS design language

The docs changed again: spec (section 0 "Design language", section 4 manager and Payroll views, section 7 endpoints,
section 8 tests), dev notes (`pay:timesheet` and three new pages `ess:team:teamts:approve|board|reports`; the shared
"Design language (ESS, Dec 2026)" guide), the prototype (the review pattern `tsCheck` / `TsToApprove` / `TsBoard` /
`TsReports` / `TsReviewDrawer`, and the last CSS layer "Peko ESS design language") and the design team's files
(`docs/design/Peko_ESS.html`, `Peko_Timesheet.html`). Decisions T32+ in `docs/progress.md`.

### Already built (skipped)

Part A items 1–5 of the request are section 8 (T26–T31): extra approval (Level 1 → With endorser → Level 2), emails on
submit / change, reminders (once per step), how far back (`tsWindow`, server-side), week start from the payroll cycle.

### What differs from what is built

| Area | Built | Now |
|---|---|---|
| Review check | None (the reviewer reads the timesheet) | `tsCheck` per waiting period: a past day 1h+ short; a day 1h+ over, or overtime suggested and not requested (that replaces "over"); 30m+ logged outside check-in / check-out (attendance + timesheet); changed after approval. No flags = clean |
| Late weeks | Only the reminder job | "Not submitted yet": the last 5 past weeks with working days not sent (Draft / Sent back) inside the how-far-back window: days late, time still to log, sent back. Remind = notice + email "Please submit your timesheet … (2h 30m still to log)" |
| Stuck | None | Weeks waiting 2+ days with a manager or endorser (a person), grouped by that person, oldest first; Nudge = one notice listing them (Payroll only) |
| My team → Team timesheets | Week grid / month summary (read-only, click opens the member page) | Sub-tabs: **To approve** (Ready to approve with ticks + "Approve n timesheets", Needs a look with up to 3 reasons + Ask for update / Approve, Not submitted yet with Remind / Remind all; header "n waiting for you · n late, not submitted"; approval off → only Not submitted yet), **Team timesheets** (week board, defaults to last week; cells on target / ▲ 1h+ over / ▼ 1h+ short / leave / off; name and day open the full timesheet; Week total "of needed"; status chip + note; action Review (+ Approve when clean) / Remind / Ask for update; "Remind n not submitted", "Approve n clean"), **Reports** (By person; By project and sub code for the team) |
| Review side panel | The 960px review drawer only | A side sheet: Logged / Difference / Project codes tiles, a bar per day with the needed line, "Worth a look" (or "Nothing to check"); Full timesheet (or See changes) → the existing review drawer; Ask for update; **Approve and next** walks the queue. A change touching a processed payroll month can't be approved |
| Ask for update | Only on a waiting period (= send back) | Also on a past week that isn't waiting for you: a note to the employee + a history line, status unchanged |
| Send back | No notice to the employee | Notice + email to the employee "Timesheet sent back" |
| Payroll → Timesheet | Overview · Details · Hours by project · Requests | **To sort out** (default: the same To approve screen for everyone at Payroll's level, + Stuck with a manager) · Overview · **All timesheets** (the board for everyone, department filter, search) · **Reports** (By person with Department; By project and sub code = the former Hours by project) · Requests. Details and Hours by project are removed (old links open All timesheets / Reports) |
| Look | Peko One (Roboto, #FF4F4F, 8px cards with shadow, 36px controls, segmented sub-tabs) | ESS design language (Part B below) |

### Data model / types

- No stored changes. New read types: `TsReviewFlag { date?, kind: 'short'|'over'|'overtime'|'outside'|'change', text, tone }`,
  `TsReviewDayCell { date, kind: 'ok'|'over'|'short'|'leave'|'off'|'future', text, logged, target }`,
  `TsReviewItem` (employee, period, level, logged, needed, flags, clean, change, cannotApprove), `TsLateItem`,
  `TsStuckGroup`, `TsReviewQueue { approvalOn, ready, look, late, stuck?, waiting }`, `TsBoard` / `TsBoardRow`,
  `TsPeopleReport` / `TsPeopleRow`.

### Rules (tested functions, `src/prototype/rules/timesheetReview.ts`)

- `TS_FLAG = 60`, `TS_OUT_FLAG = 30`; `outsideMinutes(entries, checkIn, checkOut, outDays)`; `tsCheck(days, { change })`;
  `dayCell(day)`; `daysLate(periodEnd, today)`; `stuckGroups(list, minDays)`; `noteFor(row)` (Clean / first reason /
  "2h 30m to log · 5 days late" / "With Priya Nair").

### Endpoints (spec section 7, checked on the server against role and team)

ESS (the manager: direct reports; approvals = what's waiting for them, including endorser items):

- `GET team/timesheets/review` → `TsReviewQueue` · `GET team/timesheets/board?date=` → `TsBoard`
- `POST team/timesheets/approve { items: [{ employeeId, weekStart }] }` → `{ approved, failed }` (Approve n / Approve n clean)
- `POST team/timesheets/remind { items }` (late weeks of direct reports only) · `POST team/timesheets/:employeeId/:weekStart/ask-update { note }`
  (waiting for you → send back; otherwise note + history)
- `GET team/timesheets/reports/people?month=` · `GET team/timesheets/reports/project-hours?month=&by=&approved=`

Payroll (Admin / HR: everyone; approvals = what's waiting with a team):

- `GET payroll/admin/timesheet/review` (+ `stuck`) · `GET payroll/admin/timesheet/board?date=&department=&q=`
- `POST payroll/admin/timesheet/approve { items }` · `POST payroll/admin/timesheet/remind { items }` ·
  `POST payroll/admin/timesheet/nudge { approverId }` · `POST payroll/admin/timesheet/:employeeId/:weekStart/ask-update { note }`
- `GET payroll/admin/timesheet/reports/people?month=&department=` · project hours as before.

### Screens

- Shared components in `src/domains/attendanceTimesheet/review/` (`TsToApprove`, `TsReviewSheet`, `TsBoard`,
  `TsReports`) with an adapter per audience (manager / Payroll). My team → Team timesheets hosts the three sub-tabs;
  Payroll → Timesheet the five tabs. Dev-notes keys `ess:team:teamts:<sub>` and `pay:timesheet:<view>`.

### Part B: ESS design language (look only)

- Tokens in one place (`pekoTokens.ts` → `PekoScope` + CSS variables in `peko.css`): white page, "Helvetica Neue",
  Helvetica, Arial; ink #111111 / #344054, muted #6B7280, faint #A0A4AB; red #DF4242 (hover #E65959, soft #FDEDED, text
  #C93535); hairline #EAEAEA; soft fill #F7F7F7; green #12A150 / #E8F7EE; amber #B5650B / #FEF4E6; body 14.5px.
- Shared components first: ESS shell (68px top bar, 248px sidebar, 44px items with 14px corners, current red-soft),
  cards (28px, hairline, no shadow, 26px padding) and KPI strips (one card split into columns, 2-up below 1020px),
  buttons (42px, 14px corners; small 34px / 11px; primary red, including Approve), status chips (24px pills with a 6px
  dot), page tabs (underlined, 15px, red 2px), sub-tabs and 2–4-way choices as pill filters, tables (full width, soft
  header 12.5px muted, 14px cells, 26px at the card edges, #F0F0F0 lines, none under the last row), fields (42px, 12px
  corners, #E4E4E0, neutral focus ring), red switches, dialogs (24px), side sheets floating 10px in with 28px corners
  (bottom sheet on phones), notices (soft blocks, 16px corners, no border).
- Then each screen at desktop / tablet / phone: Leave (employee, manager, Payroll, settings), Attendance (Overview card,
  check-in / check-out popup, Attendance page and day panel, manager screens, Payroll, settings), Timesheet (employee
  workspace, manager and Payroll screens, settings). Calendars keep their status colours.
- Snapshot / visual tests updated on purpose and each noted in `docs/progress.md`.

### Build order

1. Docs + this section
2. Review rules (`timesheetReview.ts`) + tests (flags, cells, late, stuck)
3. Store + endpoints: review queue, board, approve n, remind, ask for update, nudge, people report, team project hours;
   send back notifies + tests (manager vs HR scope, Approve n, send back vs ask for update, Sunday week)
4. Shared review UI + My team → Team timesheets (To approve, board, reports, Approve and next)
5. Payroll → Timesheet tabs (To sort out, All timesheets, Reports; Details / Hours by project removed)
6. Docs: API notes, dev-notes keys
7. Part B: tokens + shared components
8. Part B: screens (Leave, Attendance, Timesheet) at three widths; snapshot updates logged
