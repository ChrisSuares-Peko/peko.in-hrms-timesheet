# Timesheet module: build spec

Everything the Timesheet module needs, in one place. Prototype: docs/prototypes/timesheet-prototype.html (open each page and its Developer notes). Attendance is already built; this module reuses its attendance records, breaks, locations and approval engine.

## 1. How a company can work

- Attendance only: no timesheets. Example: XYZ (shift 9 AM – 6 PM, 1h lunch) checks in 9:00 AM and out 5:00 PM. Nothing to log.
- Timesheet only, start and end time: XYZ logs 9:00–12:00 “Project Peko” (Office, 12301 · 00001), 12:00–1:30 “Project Zoho”, 1:30–2:30 “Lunch” (BREAK), and so on until 6:00. Target = the shift (9h, lunch included).
- Timesheet only, hours only: the same day as 3h, 1.5h, 1h … with no times. Target 9h.
- Attendance + timesheet: check-in 9:00, check-out 6:00 → 9h to log. With start and end times every minute between 9:00 and 6:00 must be covered (a first task at 9:30 or a last task ending 5:50 is flagged “Not logged: 5:50–6:00 PM (10m)”). With hours only, the total must reach 9h. Start / End break creates the 1:30–2:30 (or 1h) Break row automatically.
- Neither: nothing.

## 2. ESS (employee)

### ESS → Attendance & Timesheet → Timesheet (Timesheet in timesheet-only mode)

Where the employee logs what they worked on each day, sees what is still missing and submits the week.

**The four ways a company works**

- Attendance only (timesheet off): no timesheet pages, cards or submission. Check-in to check-out is the day.
- Timesheet only (attendance off): no check-in. Each working day’s hours to log come from the shift (or a fixed number HR sets). The menu item is “Timesheet”.
- Attendance + timesheet: attendance gives the day (check-in to check-out, e.g. 9h); the timesheet says what was done in it. With start and end times every minute between check-in and check-out has to be covered.
- Neither: nothing here.

**Entries (follow Payroll settings → Timesheet for the entry’s week)**

- Start and end time mode: Start time, End time (both required), Duration (read-only, worked out), Project, Sub code, Location, Description. An end earlier than the start is the next morning.
- Hours only mode: Hours (1:30, 1.5 or 1h 30m), Project, Sub code, Location, Description. No times.
- Overlaps: when “Overlapping times” is off, an entry that overlaps another (including breaks, leave and holiday rows) can’t be saved: “Overlaps with 9:45 AM – 11:15 AM.”. When on, tasks can overlap; the day total counts the time covered once.
- Project (when project codes are on): one dropdown with two groups, Projects (active ones; archived ones only on entries that already use them) and Non-project (Break, Admin, Training …). Required or optional per the setting (“Pick…” vs “None”).
- Sub code (when sub codes are on and the chosen project has sub codes): a second dropdown with that project’s sub codes; required. Entries show “12301 · 00005” with the names on hover.
- Location: the work locations from Attendance settings. With attendance on, a new entry defaults to where the employee checked in that day; otherwise the last one used.
- Entry data: { id, date, start|null, end|null, startNext, endNext, mins, desc, project|null, sub|null, loc, client|null }.

**Breaks**

- Breaks on and attendance + timesheet: each Start / End break from the attendance card appears as a Break row (1:30 PM – 2:30 PM, or “Break · 1h” in hours-only mode). Times are read-only; the employee adds a description such as Lunch.
- Timesheet only (no break buttons): the employee logs a break as an entry with the BREAK code, or a description like “Lunch break”.
- Breaks off: no break buttons, no break rows.

**Hours to log and submitting**

- Day target: timesheet only = shift (or fixed hours); attendance + timesheet = check-in to check-out (a missing check-out uses the shift until fixed; half-day leave adds half a shift). Lunch “Not included”: the break minutes (or the recorded breaks) are taken off and break rows don’t count as logged. Leave and weekday holidays fill their hours automatically.
- Logged = time covered by timed entries (overlaps once) + hours-only entries (+ break rows when lunch is included).
- Each day line shows “Logged X of Y” and, with start and end times and attendance on, an amber chip for uncovered time: “Not logged: 9:00–9:30 AM (30m) +1”.
- Short (per day, or across the week when HR sets “Across the week”): the week can’t be submitted. Submit opens “Log the missing time to submit” listing each day (or the week total with its short days) and the uncovered times; only “Review entries”. Days counted: past days, plus today once checked out (or in timesheet-only mode).
- Over: can be submitted; the extra goes towards overtime (suggested when Overtime is on).
- Auto-submit skips short weeks and sends the employee an in-app notice once: “Timesheet not submitted … has time that isn’t logged”.
- The week summary card says “X not logged yet. A week can’t be submitted until its hours are logged.”

**Saving, statuses, screen, download and upload (unchanged)**

- Every change saves immediately; changed dates are tracked (dirty set) and shown as "Saved" until submitted.
- Submit (view bar) sends every period overlapping the current Day/Week/Month view that is Draft or Update requested. If only edits of already-sent periods are included: "Only your changes will be resubmitted" + the changed dates. Day view notes that the whole filing period goes.
- Auto-submit at the HR-set day and time sends Draft periods with entries (and their attendance). Anything already sent is left alone.
- Editing a period after it was sent (even approved) moves it back to Draft with a baseline; reviewers see "What changed".
- Period statuses: draft → submitted (with Level 1) → with_payroll (with Level 2) → approved; rejected = Update requested.
- Calendar 65% / Notices 35% (same height, scrolls inside). Legend: Saved · Submitted · Update requested · Leave · Public holiday · Selected (red outline on the days in view).
- Notices: the focused week’s status, "Needs your action" across all weeks with Go to day, Unlogged hours, History. No Submit in Notices.
- Single bar per day (no second meter). The axis stretches past midnight on overnight days.
- Download timesheet: date range presets + custom, downloads .xlsx (template columns + Status), Copy rows as a fallback.
- Upload timesheet: .xlsx/.xls/.csv; Download template inside the popup; matches columns by name (synonyms), validates each row (date, times, hours, location, project, description, overlaps), imports only the ready rows as Saved. A downloaded file must upload back cleanly.

**Upload rules (updated)**

- Columns: Date, Start time, End time, Hours, Location, Project code, Sub code (optional column), Description.
- Start and end time mode: rows need a start and end. Project code required only when set to Required; non-project codes accepted; archived projects rejected; sub code required (and must belong to the project) when sub codes are on. Overlap check only when overlaps are off.
- Download: Project code column shows “12301 / 00005” when there is a sub code.

## 3. Payroll settings

### Payroll settings → Timesheet

Every timesheet setting: on/off, how time is logged, hours to log, project codes, breaks, approval and approvers.

**Timesheet on / off**

- Switch. With the Attendance switch it sets how the company tracks time (Attendance + timesheet / Timesheet only / Attendance only / Neither).

**How time is logged (applies from next week)**

- Each entry has: Start and end time (default) / Hours only, with an example line.
- Overlapping times (only with start and end time): off (default) = overlapping entries can’t be saved; on = a task can start before the previous one ends, the day total counts covered time once.

**Hours to log (applies from next week)**

- Check the hours: Every day (default) / Across the week (a short day can be made up on another day that week).
- Hours each day: with attendance on, always check-in to check-out (info). Timesheet only: Each employee’s shift (default, from the payroll cycle settings) / A fixed number (hours a day).
- Lunch break: Included in the shift (default, the usual in India: the break is logged as a Break entry and counts) / Not included (break minutes, default 60, taken off the hours to log; recorded breaks are taken off instead when there are any).
- Example line, e.g. “Checked in 9:00 AM, out 6:00 PM → 9h to log a day. Short: can’t submit. Over: goes towards overtime.”
- Changing any of these shows “Timesheet rule changes apply from Monday {date} (next week). This week keeps the rules it had.” Stored as tsHist [{ to: Sunday, rules }].

**Project codes (apply straight away)**

- Switch, plus a “View project codes” button that opens the Project codes page (Payroll settings → Timesheet → Project codes). When on: “On every entry” Required (default) / Optional, and a “Sub codes” switch. The panel text shows how many active projects there are.

**Breaks (shared with the Attendance tab)**

- Switch “Employees record their breaks” (default on). The text explains what happens in the current mode: buttons on the attendance card; added to the timesheet automatically in attendance + timesheet; logged as a BREAK entry in timesheet only; off = no buttons.

**Approval and approvers (unchanged)**

- Timesheet approval switch with submit day / time and “Run auto-submit now (demo)”. Approvals (Level 1 / Level 2), Extra approval for long weeks, Also email these people. Settings change log at the bottom (new settings have readable names and values).

### Payroll settings → Timesheet → Project codes

Projects, sub codes and non-project codes used on timesheet entries. Opened with “View project codes” in Payroll settings → Timesheet → Project codes (not a tab).

**How to get here**

- Payroll settings → Timesheet → Project codes panel → “View project codes” (shown whether codes are on or off). The page replaces the tab content; the settings tab bar stays with Timesheet as the context. “‹ Back to Timesheet settings” returns.

**Header**

- Title “Project codes”, one-line explanation, “+ Add project” (primary). State chips: Project codes on/off · Required on every entry / Optional · Sub codes on/off, and a “Change in Timesheet settings” link. While codes are off, a grey banner: employees don’t see the codes yet; HR can set them up in advance.
- Four tiles: Active projects · Sub codes (on active projects; “Off for employees” when sub codes are off) · Non-project codes · Archived.

**Projects table**

- Toolbar: search (code, project name, sub code or its name) and Show: Active (n) / Archived (n) / All (n).
- Columns: Code · Project · Sub codes (first 3 codes as chips with the name on hover, “+N”, or “None”) · Used in (number of timesheet entries, or “Not used”) · Status (Active / Archived) · Action.
- Action: “Sub codes (n)” (expands the row; “Hide sub codes”), Edit (modal: name only, the code can’t change once it exists), Archive / Restore, Remove (only when no entry uses it).
- Expanded row: a sub code table Sub code · Name · Used in · Action (Remove, or “In use”), with an add row (code + name + Add sub code). A sub code is unique within its project but can repeat under other projects. Note when sub codes are off in settings.
- Add project modal: Project code (unique across projects and non-project codes, stored upper-case: “That code is already used. Project codes have to be unique.”) and Project name. Sub codes are added after saving.
- Archived projects can’t be picked for new entries; entries that already use them keep them.

**Non-project codes**

- Table Code · Name · Used in · Action (Remove; BREAK is “Built in”; codes in use show “In use”) with an add row. Shown under “Non-project” in the entry form’s project dropdown.

**Data**

- settings.projects [{ code, name, archived, subs: [{ code, name }] }], settings.nonProj [{ code, name }]. Entries store project and sub. Settings change log at the bottom (category proj).

## 4. Manager and Payroll views

### Payroll → Timesheet

Admin view of timesheet.

**Sub-tabs**

- Overview: payroll readiness banner (blocked by N employees / ready / processed), counts of periods (Not submitted, With managers, Waiting for you, Update requested, Approved), department table (people, hours logged, hours worked, statuses).
- Details: every employee’s timesheets in the same Week/Month browser the manager uses, department filter. Read-only unless the period is waiting for Payroll.
- Requests: periods waiting for Level 2 (or a team at Level 1). Review opens the shared review screen at that level; "This approval is final."
- The old Level 2 approvals and Timesheet status pages are retired; redirect their routes here.

**Timesheet rules**

- Hours shown use the same counting as ESS (time covered once, lunch per the setting). Approvers only ever see complete weeks, because short weeks can’t be submitted. Entries show project and sub codes.

## 5. Timesheet engine (backend rules)

- Settings per company, dated from next week: tsEntry (time | hours), tsOverlap, tsRule (day | week), tsHrsFrom (shift | fixed) + tsFixedMin, lunchIncl + breakMin. Immediate: projectsOn, projReq (required | optional), subOn, breaksOn, projects, nonProj. tsRules(date) returns the rules for that date’s week.
- Day target (expectedFor): timesheet only = shift or fixed hours; attendance + timesheet = check-in to check-out (missing check-out → shift; half-day leave + half shift); lunch not included → minus recorded breaks or breakMin. Weekly offs 0. Leave / weekday holidays = the shift, filled by the system rows.
- Logged (tsLoggedMins): union of timed entries (overlaps count once) + hours-only entries; break rows only when lunch is included.
- Gaps (tsGaps): attendance + timesheet with start and end times only: parts of check-in → check-out no entry covers.
- Short (tsShort): per day or across the week; days due = past days + today once checked out (or timesheet only). Short weeks can’t be submitted (all submit buttons, auto-submit skips and notifies once). Over is allowed and goes to overtime.
- Overtime in timesheet-only mode = logged (without leave, and without BREAK entries when lunch isn’t included) − day target. With attendance, overtime still comes from attendance.
- Breaks: one switch for both modules. Attendance breaks become read-only timesheet rows. Attendance hours worked never subtract breaks.

## 6. Data model

- Entry: { id, empId, date, start|null, end|null, startNext, endNext, mins, desc, project|null, sub|null, loc, client|null }. Hours-only entries have start/end null.
- Week: { status: draft | submitted | with_endorser | with_payroll | approved | rejected, entries by date, approved snapshot, baseline, history, dirty dates, shortNoted }.
- Settings: tsEntry, tsOverlap, tsRule, tsHrsFrom, tsFixedMin, lunchIncl, breakMin (dated: tsHist [{ to: Sunday, rules }]); projectsOn, projReq, subOn, breaksOn (immediate).
- Projects: [{ code (unique, also vs non-project codes), name, archived, subs: [{ code (unique within the project), name }] }]. Non-project codes: [{ code, name }] (BREAK, ADMIN, TRAINING by default).
- Break rows are not stored as entries: they come from the attendance record’s breaks (description saved on the break).

## 7. Endpoints (suggested)

- GET /timesheet/week?emp=&ws= (entries + system rows + target, logged, gaps, short) · POST/PUT/DELETE /timesheet/entries (validate against the week’s rules: mode, overlap, project/sub, location).
- POST /timesheet/weeks/:ws/submit → 422 with the short list when short. Auto-submit job skips short weeks and notifies once.
- GET/PUT /settings/timesheet (dated keys snapshot to tsHist) · GET/POST/PUT /settings/projects (+ /:code/subs, archive) · GET/PUT /settings/non-project-codes · PUT /settings/breaks.
- GET /timesheet/export?from=&to= · POST /timesheet/upload (validate → review → commit) with the Sub code column.

## 8. Tests to write

- Start/end mode: overlap blocked when off, allowed when on, union counts once (9–12 + 11:30–5 = 8h).
- Hours-only mode: times hidden, totals by hours; break rows show as hours.
- Targets: timesheet only shift vs fixed; lunch included vs not included (with and without recorded breaks); attendance + timesheet check-in to check-out; missing check-out; half-day leave; weekly off worked.
- Gaps: first task late, last task early, gap mid-day; none when hours-only.
- Short/over: daily vs weekly rule; short blocks every submit path and auto-submit; over allowed and feeds overtime.
- Projects: unique codes, sub codes repeat across projects, archived hidden for new entries, required vs optional, sub code required when the project has sub codes.
- Dated settings: a change this week applies from Monday; this week keeps the old rules.

## Shared platform (every module)

### How to read the prototype
- All business rules are plain functions in the prototype file (attOf, workedMins, dayStatus, expectedFor, otSuggestion, leaveYear, leaveBalances, leaveDayCount, l1For / l2For, personQueue, submitWeek, decideRequest, applyEffects). Port them as tested rules (src/prototype/rules or the backend). Screens should call the rules, never re-derive them.
- Demo personas: ESS - Employee = Rohan Mehta (ACME-002), ESS - Manager = Priya Nair. 21 employees, ACME-001 to ACME-021; ACME-021 (CEO) has no manager. Demo data is rebuilt each week and stored in localStorage.
- Times are shown in 12-hour format everywhere (9:30 AM). Inputs stay as time pickers. Dates as "Tue 13 Oct".
- The "Demo controls" and "Developer notes" buttons are prototype-only. Do not ship them.

### Tracking modes
- Two switches in Payroll settings: Attendance (Attendance tab) and Timesheet (Timesheet tab). Together they give the mode: both on = Attendance + timesheet, one on = only that, both off = Neither. Overtime has its own on/off switch (Overtime tab).
- Use helpers everywhere: attOn = attendance or both; tsOn = timesheet or both; otOn = overtime switch. Never write “not timesheet means attendance”, because “neither” breaks it.
- Attendance switching off takes effect from the next day and is kept as dated periods, so earlier days keep working (see the Attendance engine). Neither: no attendance or timesheet UI. Leave, overtime and reimbursements still work.

### Approval engine (all request types)
- Per function (attendance corrections, timesheets, overtime, leave, reimbursements) HR sets Level 1 and Level 2. Each can be: Reporting manager, Admin / HR (decided in Payroll), or a specific person. Level 2 can also be None (level 1 is final).
- Resolve the approvers when the item is submitted (and Level 2 again when Level 1 approves) and store them on the item. Changing settings later must not move items already in flight.
- No manager (CEO) or "Reporting manager" pointing at themselves: Level 1 is skipped.
- Actions at either level: Approve, Ask for update (comment required, goes straight back to the employee, status update_requested; resubmitting starts again at Level 1), Reject (requests only). Level 2 approval is final and runs the effects (attendance updated, leave applied, deduction reversed, etc).
- Queues: items waiting on a person appear in that person’s My team → Approvals. Items waiting on a team appear in Payroll → {service} → Requests. Payroll can see items sitting with people (read-only) and send a Remind notification.
- Leave cancellation and comp off requests use the leave approvers. Profile updates go straight to HR (no manager).
- Request statuses: pending_l1, pending_l2, update_requested, approved, rejected, withdrawn, cancelled (approved leave that was cancelled).
- Extra approval (endorsement) is available for every request type, set per type in Payroll settings: Leave (longer than N days), Attendance disputes (times change by more than N minutes), Timesheets (weeks with more than N hours), Overtime (more than N hours). The endorser is the department head or a named person; it runs after Level 1 and before Level 2 and is skipped when it’s Level 1 or the employee. Request field lx, stage “x”; timesheet weeks use status with_endorser.
- “Also email these people”: per request type, up to 4 people get a copy of every approval email (copy only, they don’t approve).
- Attendance disputes don’t need approval for normal attendance: checking in, breaks, checking out and edited times never need approval. Only a dispute (asking to change the record) does.

### Payroll month
- There is no month lock. Processing payroll only records the month as paid. Anything changed afterwards (leave, timesheets, attendance) is picked up by the next payroll. Loss of pay and retro adjustments are owned by the payroll team.
- Payroll for a month can only be processed when every timesheet period in it is Approved (when timesheet approval is on).

### Employee working days
- Work days, weekly offs and shift timings come from the payroll cycle settings (existing). Use each employee’s own working days and shift for late marks, hours targets, leave day counts, half days, the sandwich rule, calendars and comp off eligibility. The prototype shows Saturday–Sunday weekly offs for everyone.
- Shifts are effective-dated: a change applies from its date and each day uses the shift that applied on it (never recalculate earlier days).
