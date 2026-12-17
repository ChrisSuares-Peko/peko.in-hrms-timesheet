# Developer notes

Grouped by module so each module can be built on its own. Every module also depends on **Shared platform**. Source: the prototype's Developer notes panel (docs/prototypes/attendance-prototype.html).

<!-- module: shared -->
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

### Attendance engine
- Statuses per day (dayStatus): Present · Late · Left early · Half day · Absent · On leave · Holiday · Weekly off · Worked on weekly off / holiday · Missing check-out · Yet to check in · Not on ESS · blank (not employed / attendance off). Hours worked = check-out − check-in (breaks not taken out).
- Late: check-in after shift start + grace (first-half leave moves the start to mid-shift). Left early: check-out before shift end (mid-shift with second-half leave) by more than the early grace, on a day that isn’t a half day. Half day: hours worked under the half-day limit. Absent: no check-in and no approved leave once the shift end + grace has passed (a night shift is absent only next morning). Before that it’s “Yet to check in”. A missing check-out blocking today’s check-in doesn’t change this.
- Employment: attendance and timesheets only count from the joining date to the last working day (regardless of onboarding). After the last working day the employee leaves ESS and appears under Payroll → Employees → Offboarded.
- Not on ESS (ESS access off or not onboarded): never marked absent; attendance only via bulk upload.
- Night shifts: an end time at or before the start time ends the next day. The shift belongs to the date it starts (a 6 PM Friday shift is Friday; the weekly off runs from the end of the last shift to the start of the next). Times after midnight belong to the same session. A check-in between midnight and the shift end, with no session last night (and last night not off / on leave), counts toward last night’s shift and is late from its start.
- Sessions: one per day. Auto check-out off: a session stays open until check-out and blocks the next check-in. Auto check-out on: closed at the set time after the shift ends (auto flag, no overtime suggestion). A past day still open shows “Missing check-out” and counts 0 hours until fixed.
- Effective dating: rule changes (grace, half-day, deductions, deduct-from order) apply from the next working day; shift changes from their date; attendance on/off as dated periods. Never recalculate days before a change.
- Deductions: events per day (late, early, half, absent) → counted per month (“every N”) → same-day rule (larger only / all) → taken as leave (from the first leave type in the HR-set order with enough balance, any number of types; when it runs out: loss of pay or negative balance on the first type) or loss of pay. A day in the previous leave year comes off (and is given back to) that year’s balance. Reversal is automatic: when a dispute or leave changes the day, the deduction disappears. Days before tracking started / before joining / while attendance was off never deduct.
- Edits and disputes: edited times keep the recorded time (inEdited / outEdited) and notify approvers + HR in-app. Disputes: one open per day, editable until final approval (old request deleted, approvals restart at Level 1), limited to the “how far back” window, not on full-day leave days; weekly offs and holidays allowed.
- Audit trail per day: every change with who, when, before / after and why: check-in/out edits, disputes and approvals, bulk upload rows (file name), location changes, automatic check-outs. Settings have their own change log.
- Background jobs (server, every few minutes): auto check-out; missing check-out reminder 1 hour after the shift ends (email + in-app, once per shift); deduction notification (in-app only, once per deduction); switch attendance off on its scheduled date.
- Notifications: missing check-out reminder → employee, email + in-app. Deduction applied → employee, in-app. Edited time → attendance approvers (L1, L2) + Admin / HR, in-app. Automatic check-out → employee, in-app. Dispute submitted / decided → the approver at each level and the employee, email + in-app (email wording from product), plus “Also email these people”.

### Timesheet engine
- Settings per company, dated from next week: tsEntry (time | hours), tsOverlap, tsRule (day | week), tsHrsFrom (shift | fixed) + tsFixedMin, tsWeekMode (perday | total) + tsWeekMin, tsDayMinOn + tsDayMinMin, lunchIncl + breakMin. Immediate: projectsOn, projReq (required | optional), subOn, breaksOn, projects, nonProj, tsFreq (daily | weekly | monthly), tsAuto + submitDay + submitTime, tsApprSubmit, tsApprChange, tsWindow, remDue / remDueTime / remLate / remLateDays / remAppr / remApprDays. tsRules(date) returns the rules for that date’s week.
- Day target (expectedFor): timesheet only = shift or fixed hours; attendance + timesheet = check-in to check-out (missing check-out → shift; half-day leave + half shift); lunch not included → minus recorded breaks or breakMin. Weekly offs 0. Leave / weekday holidays = the shift, filled by the system rows.
- Logged (tsLoggedMins): union of timed entries (overlaps count once) + hours-only entries; break rows only when lunch is included.
- Gaps (tsGaps): attendance + timesheet with start and end times only: parts of check-in → check-out no entry covers.
- Short (shortFor(days) / tsShort(week)): day rule = each due day below target or with gaps. Week rule = total of the days below the weekly target (sum of day targets for perday; tsWeekMin ÷ 5 × working days in the set for total) plus, with tsDayMinOn, each working day below min(tsDayMinMin, day target). Days due = past days + today once checked out (or timesheet only). Short can’t be submitted (all submit buttons; auto-submit skips and notifies once). Over is allowed and goes to overtime.
- Submission periods (periodDays): daily = the day; weekly = Mon–Sun; monthly = the calendar month; only days due and employed. submitPeriod submits each week touched, setting w.upTo for daily / monthly.
- Approval (submitWeek): a resubmission of a week with a baseline is a change. Needs approval = tsApprChange for changes, tsApprSubmit for new submissions; otherwise straight to approved. Both use the single timesheet approval route (Level 1 → optional endorser → Level 2), with no separate route for changes.
- Overtime in timesheet-only mode = logged (without leave, and without BREAK entries when lunch isn’t included) − day target. With attendance, overtime still comes from attendance.
- Breaks: one switch for both modules. Attendance breaks become read-only timesheet rows. Attendance hours worked never subtract breaks.
- Week start: every “week” (mondayOf, weekDays, week rule, dated rules, weekly submission, auto-submit day) starts on the payroll cycle’s first weekday (WEEK_START, default Monday). Weekly offs and holidays don’t change with it.
- How far back (tsEditable): an employee can add / edit / delete / upload entries only for days within tsWindow days of today (0 = no limit). Server-side check, not only the screen.
- Extra approval for timesheets has no condition: when on, every Level 1 approval goes to the endorser (w.lx, status with_endorser) unless the endorser is the Level 1 approver or the employee.
- Notifications: notifyTsSubmit on every submit / resubmit (to the current approver, or the manager when approved straight away, plus emailCc.timesheet people). runReminders: due-today, late (every remLateDays), approvers (every remApprDays, grouped per approver); each sent once per step (remSent).
- Reports: hours by project / project + sub code for a month = the sum of entry minutes (timed or hours-only; not breaks or leave rows), optionally only approved periods, filtered by department.

### Payroll month
- There is no month lock. Processing payroll only records the month as paid. Anything changed afterwards (leave, timesheets, attendance) is picked up by the next payroll. Loss of pay and retro adjustments are owned by the payroll team.
- Payroll for a month can only be processed when every timesheet period in it is Approved (when timesheet approval is on).

### Employee working days
- Work days, weekly offs and shift timings come from the payroll cycle settings (existing). Use each employee’s own working days and shift for late marks, hours targets, leave day counts, half days, the sandwich rule, calendars and comp off eligibility. The prototype shows Saturday–Sunday weekly offs for everyone.
- Shifts are effective-dated: a change applies from its date and each day uses the shift that applied on it (never recalculate earlier days).

### Payroll navigation
- The Payroll side has no service tabs. Admins open each service (Timesheet, Attendance, Leave, Overtime, Reimbursements, Employees, Payroll settings) from Quick actions on the Payroll dashboard, each tile showing what’s waiting for them. A service page shows the breadcrumb Payroll › Services › {service} and a way back to the dashboard.

<!-- module: attendance -->
## Attendance module

Updated for the Attendance hand-off. Full spec: docs/attendance/attendance-module-spec.md. Rules: see Shared platform → Attendance engine.

### ESS → Overview

The employee’s home page: profile, today’s attendance, today’s timesheet, shortcuts, the last 10 working days and notifications.

**Cards**

- Profile card: unchanged. Edits go to HR for approval (no manager step); one pending update at a time; edited fields are locked while pending.
- Today’s timesheet card: unchanged.
- Quick actions: one row. Managers / approvers also get My team (with a count badge).

**Attendance card (Attendance today)**

- Header: today’s date and the shift (e.g. “Shift 9:30 AM–6:30 PM”, night shifts “10:00 PM–6:00 AM (next day)”). Status line (“Yet to check in · Shift …”, “Checked in at 9:40 AM · 2h 10m”, “On break since …”, “Checked out at …”). The note under the buttons is unchanged (it changes to the auto check-out wording when auto check-out is on).
- Four buttons in a 3-row grid: row 1 Check in (full width) · row 2 Start break | End break (50/50) · row 3 Check out (full width). Only the button that makes sense is active: Check in until checked in; Start break while checked in and not on a break; End break only while on a break; Check out while checked in.
- Every button disables as soon as it’s pressed (and while its popup is open), so a double click counts once. Start break stays disabled until End break is pressed. Break start/end are idempotent on the server too (a second start while a break is open is ignored).
- Check in / Check out open a confirmation popup (see “Check-in / check-out popup” below). Breaks don’t have a popup.
- Previous shift still open (forgot to check out): the card shows a warning and row 3 becomes “Check out from {date}”, which opens the check-out popup for that shift. Check in is disabled until it’s closed. A night shift that started last night is not “previous”: it’s the current session (see the Attendance engine).

**Check-in / check-out popup (design)**

- One popup for both, in this order: (1) a banner only for a forgotten check-out; (2) a hero card: label “Checking in at” / “Checking out at”, the current time large (36px, tabular numbers), the date under it, and an “Edit time” text link under that (only when HR allows editing for that action). Check-in hero is light green; check-out hero is neutral grey. (3) A facts strip: Shift ({Day, date} · {shift}) and, for check-out, Checked in ({time}, {date if not today}) and Time at work (updates with the chosen time). (4) “Working from” option cards.
- Working from: one card per active work location from settings (Office, WFH, Client site, plus any HR added), each with an icon, in a grid (3 across on desktop, wraps on phone, min 44px tall). Selected = red border, red-soft fill. A location marked “Ask for a name” shows a name field under the cards and is required.
- Check-in: Office is selected by default. Check-out: the location the employee is currently on (last entry of the day’s location timeline, with the client name) is selected by default. Both popups always ask for the location; a forgotten or edited check-out works the same way. If they pick a different one at check-out it’s added to the day’s location timeline at the check-out time and written to the audit trail (“Location at check-out: changed from Office to WFH”). Check-in location = first timeline entry; check-out location = last timeline entry once checked out (store it on the record too, e.g. outLocation, for display and export).
- Edit time: the hero swaps to Date (check-out only, from the shift day to today, when more than one date is possible) and Time fields, with “Recorded time: {now}. Your approvers and Admin / HR see both times.” and a “Use the current time” link to go back. The primary button then reads “Check in at {time}” / “Check out at {time}”.
- Footer: Cancel · Check in / Check out (primary). Validation messages sit above the footer.

**Check-in / check-out rules**

- Edit time (check-in): the time can’t be later than now, so only an earlier time is possible. Edit time (check-out): pick the check-out date (from the shift day to today) and time; must be after the check-in, after any break start, and not later than now.
- A night-shift check-in between midnight and the shift end counts toward the shift that started the night before; a blue note says “This counts toward your shift that started {date} at {time}.”.
- Forgotten check-out (an earlier shift): the banner explains. With check-out editing on, Edit time is pre-filled with the shift end on the day it ends; with editing off it records now and tells the employee to raise a dispute; if the shift is older than the “how far back” window, it records now and says the day can’t be disputed (contact HR).
- An edited time is saved with the recorded time next to it (inEdited / outEdited), written to the audit trail, and an in-app notification goes to the attendance approvers (Level 1 and 2) and Admin / HR: “{Name} marked their check-in for {date} as 9:00 AM, but checked in at 10:00 AM.” No approval is needed.

**Last 10 working days table**

- Columns: Date · Check in · Check out · Timesheet · Hours logged · Overtime · Action. Cells still open their page (attendance / timesheet / overtime). The Action column stays pinned on the right when the table scrolls.
- Action: View (opens the day details) and Raise dispute. If a dispute for the day is open it becomes “Edit dispute” (approvals start again). Raise dispute is disabled with a tooltip outside the “how far back” window.
- Full-day leave: Check in shows “{Type} leave”, every other column shows NA, and only View is offered (no dispute). Half-day leave rows behave like normal days.
- Missing check-out (an earlier day never checked out): Check out shows “Missing check-out” and hours show “–”.

**Notifications → Needs your action**

- Update requested on any request (with the approver’s comment); still checked in from an earlier day; attendance deductions from the last 7 days not yet disputed (max 3) with Raise dispute; sent-back timesheet; unclaimed overtime; for approvers “{N} waiting for your approval”.

### ESS → Attendance & Timesheet → Attendance

The employee’s attendance: today, the month, notes, disputes and the full list of days.

**Layout**

- Header: “Your shift: …” with a tooltip explaining the page and the late rule, then Download my attendance and Raise dispute (primary).
- Row 1: Today (check-in card, same buttons and popup as the Overview) · {Month} totals · Notes. Row 2: Attendance calendar (two columns wide) · My disputes. Row 3: My attendance table (full width). Tablet: two columns (Today, totals / Notes / calendar / disputes); phone: one column in that order.
- Notes scrolls inside its box and shows “No notes” when empty. My disputes scrolls inside its box.

**Calendar and table**

- Calendar cells show the day status chip: Present, Late, Left early, Half day, Absent, On leave, Holiday, Weekly off, Worked on weekly off / holiday, Missing (check-out), Yet to check in. Click a day for its details.
- My attendance table: every day of the month with shift, check-in, check-out (“(auto)” after an automatic check-out, “Missing” when not checked out), breaks, hours, location, status, and an Action column with a “Raise a dispute” button (disabled with a tooltip outside the “how far back” window; not shown on full-day leave). Edited times show “Edited · checked in at …” under the time.
- Day details side panel: clicking a day in the calendar and clicking a row in My attendance open the same right-side panel (440px, full height, scrim behind; Escape or the scrim closes it). Header: “Attendance” and the date. Body: status chip + shift (or holiday / weekly off name); three tiles Check in · Check out · Time at work (amber when late / left early / missing). Under the Check in time: the check-in location; under the Check out time: the check-out location (e.g. “Office”, “Client site (Acme Retail)”), then “Checked out automatically” and the edited note. Then Breaks, Location timeline (only when the day had more than one location), Overtime and Leave rows; each deduction for the day as an amber note with the reason and what happens if disputed; an open dispute shows its status.
- Side panel footer: Cancel · Raise a dispute (primary). When a dispute can’t be raised, the button is disabled and a line above the footer says why (on leave, future day, still checked in, today, outside the window, payroll processed). When a dispute is already open, only Cancel shows (edit it from My disputes). Raise a dispute opens the dispute popup with the date filled in.
- No Dispute on full-day leave days (day details say “On leave. No dispute needed.”). Weekly offs and holidays can be disputed (people can work on them).

**Disputes**

- Dispute popup: date (date picker limited to the “how far back” window; weekly offs and holidays allowed; full-day leave refused), the recorded times, check-in, check-out with same day / next day, reason. One open dispute per day.
- Edit a dispute any time before final approval (waiting at Level 1, approved at Level 1 and waiting at Level 2, or sent back): saving deletes the old request and creates a new one that starts again at Level 1. A banner warns first (“Level 1 has already approved this…”). Logged in the audit trail.
- Approval: Level 1 → optional extra endorsement → Level 2, per Payroll settings → Attendance → Approvals. An approved dispute replaces the times and automatically gives back any deduction it removes.

**Notes panel**

- Each attendance deduction (late check-in, early check-out, half day, absent) with the reason (“Late by 20m · 4th this month”), the amount and where it came from (leave type, negative balance, loss of pay, previous leave year) and Raise dispute / dispute status.

**Download my attendance**

- The same download popup as managers and HR, for the employee only: Daily records or Monthly summary; This month / Last month / Custom range. Excel (falls back to CSV).

### ESS → My team → Team today

Who is in today, at a glance, for the manager’s team.

**Summary cards**

- Unchanged: counts for the team today (checked in, late, yet to check in, on leave …).

**Grid / List**

- A Grid / List switch above the team; the choice is remembered per browser. Grid: one card per person. List: a table with the same information. A card or row opens the team member summary.
- Card: profile photo (or initials), name, email, ID · title, and a status chip: Present (or “Present · late”), Checked out, Yet to check in, On leave, Absent, Weekly off / Holiday.
- Below: Shift · Attendance (“In 9:40 AM · Out 6:35 PM · 8h 55m at work”, “(auto)” after an automatic check-out, and the edited note “Edited · checked in at 10:40 AM”) · Timesheet (hours logged today; leave hours don’t count, leave shows “On leave”).
- Night shifts: someone still on last night’s shift shows as Present with “In 10:00 PM (Fri 4 Dec)” and their hours so far. “Yet to check in” until they check in for tonight; Absent only after the shift end plus grace.

### ESS → My team → Team attendance

The team’s month at a glance and the manager’s attendance download. Same component and views as Payroll → Attendance → Monthly summary, limited to the manager’s team.

**Views**

- Bar: month navigation (“Month to date” chip for the current month), Legend tooltip (calendar view), Calendar / Table switch (remembered per browser, default Calendar), and “Download attendance report”. No department filter (it’s the manager’s team).
- Table view: the same columns as HR’s monthly summary (Working days · Present · Late · Left early · Missing check-out · Auto check-outs · Half days · Absent · On leave · Holidays · Worked on off days · Leave deducted · LOP days · Payable days). A row opens that person’s month.

**Calendar (month grid)**

- One row per team member, one cell per day, with month navigation. Codes: P present · L late · E left early · M missing check-out · ½ half day · A absent · Lv leave · H holiday · W worked on an off day · “·” not on ESS. A dot under the code = checked out automatically; the hover text also says when a time was edited. Totals at the end of each row: Late · Early · Missing.
- Click a cell for that day (record, breaks, disputes).

**Download attendance report**

- Popup: Daily records or Monthly summary; This month / Last month / Custom range; Employees: Whole team / One employee (pick one) / Choose employees (tick several, search, select all). Excel, CSV fallback. The daily file includes Check-in location, Check-out location and “Edited by employee”; the summary file includes Left early, Missing check-out, Auto check-outs, Leave deducted and loss-of-pay columns.

**Day view**

- A cell opens the day: Check in “{time} · {location}”, Check out “{time} · {location}”, time at work, breaks, timesheet and disputes.

### ESS → My team → Team member summary

One team member’s summary, opened from Team today.

**Layout**

- Header: photo, name, title · department · ID, email, shift, and “‹ Back to My team”.
- Attendance (month switcher): tiles Present · Late · Half day · Absent · On leave · At work · Extra time (tooltip: time beyond the shift, claimed or not, plus approved overtime). Below, every day of the month (newest first); a day opens its record, disputes and audit trail.
- Timesheets: that person’s week / month view; a day opens the full timesheet for review.
- Three lists: Holidays (this year: upcoming first, then past greyed; “Worked” if they worked on it) · Overtime (requests with hours, date, note, status; approved total for the month) · Reimbursements (claims with amount, category, date, status; approved total). Anything waiting on this manager has Review, which opens the Approvals tab.

### Payroll → Attendance

HR’s attendance service: daily log, monthly summary, holidays, shift schedule, disputes, downloads and bulk upload.

**Page**

- Tabs: Daily log · Monthly summary · Holidays · Shift schedule · Requests (n). Top right: Download attendance report and Bulk attendance upload.
- HR can’t mark or edit attendance directly. They approve / reject / ask for an update on disputes. The only exception is the bulk upload, and every row it adds or replaces is logged in the audit trail with the file name.
- When attendance is switched off, the Payroll dashboard tile stays (“Off · earlier records and disputes”) so HR can still review, approve and download earlier days.

**Bulk attendance upload**

- Two steps: Upload file → Review. Template columns: Employee ID, Employee name, Date, Check-in, Check-out. A check-out earlier than the check-in counts as the next day. .xlsx / .xls / .csv.
- Row problems: Employee ID not found · Name doesn’t match the Employee ID · Date isn’t a date · Date is in the future · Before the joining date ({date}) · After the last working day ({date}) · Check-in missing or not a time · Check-out isn’t a time · Duplicate row. Rows with existing attendance are skipped unless “Replace existing records” is ticked.
- Unpaid days (loss of pay) for payroll still go through the existing Loss of Pay upload.

### Payroll → Attendance → Daily log

Everyone’s attendance for one day.

**Page**

- Date navigation, department filter, search, and a Status dropdown with multiple select: a button “Status: All (n)” / “Status: Late, Absent” / “Status: 3 selected” opens a list of checkboxes with counts: All · Present · Late · Half day · Absent · On leave · Yet to check in · Left early · Missing check-out · Auto checked out, with Clear and Done. Nothing ticked = everyone. Picked statuses also show as removable chips next to the dropdown, with “{n} of {total} employees”. A person matches if they match any ticked status.
- Table: Employee · Shift · Check-in · Check-out · Breaks · Hours · Location · Status · View. Edited times show “Edited · checked in at …” under the time; an open earlier session shows “Missing”. Only people employed on that date are listed.
- View opens the day record: check-in and check-out with their locations (“9:40 AM · Office”), breaks, the location timeline, disputes and the full audit trail (edits, approvals, uploads, location changes, automatic check-outs).

### Payroll → Attendance → Monthly summary

The month for everyone, as a calendar or a table, ready for payroll.

**Views**

- Calendar / Table switch (remembered). Month navigation (“Month to date” chip for the current month) and a department filter. Only people employed some day in the month are listed.
- Calendar: the same month grid as the manager’s Team attendance (codes, auto / edited markers, Late · Early · Missing totals). A cell opens the day record and audit trail.
- Table: Employee · Shift · Working days · Present · Late · Left early · Missing check-out · Auto check-outs · Half days · Absent · On leave · Holidays · Worked on off days · Leave deducted · LOP days · Payable days. A row opens that employee’s month.
- Payable days = days employed in the month − loss-of-pay days (unpaid leave + attendance deductions taken as loss of pay). Leave deducted = days taken from leave by the attendance rules.

### Payroll → Attendance → Holidays

The company’s public holidays, the same list as Leave → Public holidays.

**Rules**

- One list, two places: adding, editing or removing here or in Payroll settings → Leave → Public holidays changes both, and attendance uses it straight away (holidays aren’t absences; working on one is “Worked on holiday”).

### Payroll → Attendance → Shift schedule

Read-only view of everyone’s shift.

**Rules**

- Columns: Employee · Department · Shift · Weekly off · Since. Department filter and search. Offboarded employees excluded.
- Work days, weekly offs and shift timings are set in the payroll cycle settings (existing). Shifts are effective-dated: a change applies from its date and earlier days keep the shift they had. If the live product already has this screen, keep it.

### Payroll → Attendance → Requests

Attendance disputes waiting on Admin / HR, plus read-only visibility of ones sitting with people.

**Rules**

- Shared admin requests list. Approve / Ask for update / Reject at the level waiting on Admin / HR. Pending disputes stay approvable after attendance is switched off.

### Payroll settings → Attendance

Every attendance setting, in one tab.

**Attendance on / off**

- Switch with On / Off chip. Together with the Timesheet switch it sets how the company tracks time (both = Attendance + timesheet, one = only that, none = Neither); the line under the switch shows the result.
- Switching off takes effect from the next day (stored as attOffFrom; “Turns off from {date}. Until then everything works as normal. Switch it back on to cancel.”). From that day employees can’t check in, and nobody is marked absent or deducted for days while it’s off. Earlier days keep working: HR can review, approve and download them; pending disputes stay approvable.
- Switching on starts tracking from that day; periods when it was off (attOffRanges) are never marked absent.

**Working day rules**

- Grace period after shift start (default 15 min) and Half day if time at work is under (default 4.5 h). Hours worked = check-out − check-in (breaks are not taken out). The half-day limit and overtime use hours worked.
- All attendance rules (grace, half-day, deductions, deduct-from order) apply from the next working day after a change; earlier days keep the rules they had (ruleHist). A banner shows “Rule changes apply from {date}”.

**Attendance deductions**

- Rows: Late check-in · Early check-out · Half day · Absent. Each: On/off, When (late and early: “Every N … in a month”; half day and absent: each one), Deduct (days), Take as (Leave / Loss of pay). Defaults: late on, every 1, 0.5, leave · early off, every 1, 0.5, leave, early grace 15 min · half day on, 0.5, loss of pay · absent on, 1, loss of pay.
- Order of leave deductions: a numbered list of leave types (default 1 Annual, 2 Casual). Each row has ↑ / ↓ to reorder and Remove (at least one stays); “+ Add a leave type” adds any leave type not in the list. A deduction taken as leave comes from the first type in the list with enough balance, then the next.
- When that leave runs out: Loss of pay / Negative balance (on the first type in the list). More than one on the same day: Only the larger one (default) / All of them.
- There is no “Work days and shifts” card: work days, weekly offs and shift timings come from the payroll cycle settings (mentioned in the Working day rules tooltip).

**Work locations**

- Default Office, WFH, Client site (asks for a name). HR can rename, add (with “Ask for a name”), turn off (at least one stays on) and remove added ones. Used at check-in, in the location bar and on timesheet entries; records keep the location they were made with. Tag only, no geofencing.

**Editing check-in and check-out times**

- Two switches: Check-in time (default off; an edit can only be earlier, so it can remove a late mark) and Check-out time (default on; includes the date for a forgotten check-out). Every edit is shown next to the recorded time and notifies the attendance approvers and Admin / HR in-app. No approval.

**Auto check-out**

- Off (default: a shift stays open until check-out; the next check-in is blocked until then) or Check out automatically at a time (default 11:59 PM), applied the first time that time comes round after the shift ends (a 10 PM–6 AM shift with 11:59 PM → 11:59 PM the next day). The employee is notified in-app and can dispute; automatic check-outs never suggest overtime.

**How far back employees can change attendance**

- Days (default 30, 0 = no limit). Covers raising / editing disputes and setting a forgotten check-out time. Older days can’t be disputed.

**Approvals**

- Approvals for attendance disputes: Level 1 / Level 2 (Reporting manager · Admin / HR · a specific person; None at Level 2). Note: only disputes need approval; checking in, breaks, checking out and edited times don’t.
- Extra approval for big changes: on/off; Every request or Only when the times change by more than N minutes (default 60; a missed check-in or check-out always counts); endorsed by the department head or a specific person; skipped when the endorser is Level 1 or the employee.
- Also email these people: on/off and up to 4 people who get a copy of every attendance approval email (managers, HR and Admin). Email content to come from product.

**Settings change log**

- At the bottom of each settings tab: When · Setting · Before · After · Changed by (Admin / HR, or System for automatic changes such as attendance switching off on its date). Typing in a field is one entry per minute. Last 8 with Show all.

<!-- module: timesheet -->
## Timesheet module

Updated for the Timesheet hand-off (workspace layout, hours-to-log rules, submission frequency, one approval flow, reminders, how far back, email notifications, hours by project, payroll-cycle week). Full spec: docs/timesheet/timesheet-module-spec.md. Rules: see Shared platform → Timesheet engine.

### ESS → Attendance & Timesheet → Timesheet (Timesheet in timesheet-only mode)

Where the employee logs what they worked on each day, sees what is still missing and submits their timesheet (daily, weekly or monthly, as HR sets).

**The four ways a company works**

- Attendance only (timesheet off): no timesheet pages, cards or submission. Check-in to check-out is the day.
- Timesheet only (attendance off): no check-in. Each working day’s hours to log come from the shift (or a fixed number HR sets). The menu item is “Timesheet”.
- Attendance + timesheet: attendance gives the day (check-in to check-out, e.g. 9h); the timesheet says what was done in it. With start and end times every minute between check-in and check-out has to be covered.
- Neither: nothing here.

**Page layout (workspace)**

- Top: the 3-month calendar (unchanged). Below it the workspace: a bar with ‹ week › (the week range), “Show the day as” Timeline / List, Copy previous day (editable days only), Download, Upload.
- Three columns (250px | flexible | 330px): day cards for the week on the left, the selected day in the middle, the entry panel on the right (Timeline view only; List view uses the old inline list and hides the right panel). On narrow screens they stack.
- Day card (one per day, Mon–Sun): “Mon 14”, a tag (“2h to log”, “Gaps to fill”, “Logged”, “Leave”, “Holiday”, “Weekly off”; under the weekly rule “Logged”, “Nothing logged” or “1h below minimum”), a progress bar (amber while short, blue when done), “7h of 9h” and the status when approval is on (“· With manager”).
- The selected day card expands: check-in / check-out and location (attendance + timesheet) or the shift (timesheet only), one “Not logged 9:00–9:30 AM · fill” button per gap, “Entries outside check-in/out · fix attendance” when entries fall outside the attendance times, and “+1h overtime · request it” when overtime is suggested (or the overtime request status).
- Under the day cards: the submission period (“Week of 14 Dec”, “Mon 14 Dec” or “December 2026”), “Logged X of Y”, the primary “Submit day / week / month” button and a line under it: “Log 2h more to submit” when short, otherwise the auto-submit text (“Auto-submits every Friday at 11:00 PM.” / “No auto-submit.”).
- Timeline (middle): an hour grid (44px per hour, 8 AM–6 PM at least, widened to fit entries and attendance). The check-in to check-out window is a light band with “In 9:00 AM” / “Out 6:00 PM (auto)” marks (attendance + timesheet only). Entries are coloured blocks by project (Break grey, Leave purple, default blue), showing time, description and code; overlapping entries sit side by side. Gaps are striped amber blocks “Not logged 9:00–9:30 AM · click to fill”. Hours-only entries sit under the grid as chips (“No set time: 1h 30m · Report”).
- Clicking: a block opens it in the right panel to edit; a gap or empty time (snapped to 15 minutes) starts a new entry with those times filled in (empty time = a 1-hour slot). Leave blocks can’t be edited.
- Right panel (sticky): “New entry” with the date, the entry form (same fields and rules as before), and a tip line; “Edit entry” with Save / Cancel and “Delete entry”; a Break shows its read-only times and a description field; a non-editable day shows “Read-only.”.
- ESS Overview timesheet card: the submit bar shows “Submit day / week / month” and opens the same submit popup.
- Days older than HR’s how-far-back window (Payroll settings → Timesheet) are read-only: the entry panel shows “Time can only be logged or changed for the last 30 days. Contact HR to change this day.” and List view hides edit buttons.
- The week follows the payroll cycle’s first day (Monday by default): calendar columns, the ‹ week › range and the day cards all start there.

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
- Every day rule: each working day must reach its target, and (start and end times with attendance on) have no uncovered gaps.
- Across the week rule: the total for the days being submitted must reach the weekly target: either the daily hours × working days, or HR’s fixed weekly total (e.g. 58h) shared evenly over 5 working days (11.6h a day when checking a single day or a part week). With “Minimum each day” on, every working day must also reach that minimum (e.g. 8h), capped at the day’s own target. Without it, a short day can be made up on another day.
- Short: can’t be submitted. The submit popup becomes “Log the missing time to submit”, listing each short day (“2h not logged”, “1h below the 8h daily minimum”), the total (“3h short in total (55h of 58h)”) and gaps; only “Review entries”. Days counted: past days, plus today once checked out (or in timesheet-only mode).
- Over: can be submitted; the extra goes towards overtime (suggested when Overtime is on).
- Auto-submit skips short periods and sends the employee an in-app notice once: “Timesheet not submitted … has time that isn’t logged”.

**Submitting, statuses, saving, download and upload**

- Every change saves immediately; changed dates are tracked (dirty set) and shown as "Saved" until submitted.
- Submit sends the current period (the day, week or month of the selected day, per HR’s frequency). The popup: “Submit the week of 14–20 Dec?”, “5 days · 45h logged.”, who it goes to (or “Approval is off …”), button “Submit for approval” or “Submit”. Already submitted: “… is already submitted. Editing an entry in it means submitting it again.” Nothing due yet: “Days are submitted once they’ve happened and you’ve checked out.”
- Auto-submit at the HR-set time sends fully logged periods that aren’t submitted yet (and their attendance). Anything already sent is left alone.
- Editing a period after it was sent (even approved) moves it back to Draft with a baseline; resubmitting it is a change and goes through the same approvers when “Approval for changes after submission” is on (otherwise it’s saved and kept in the history). Reviewers see “What changed”.
- Statuses: draft → submitted (with Level 1) → with_endorser (optional) → with_payroll (with Level 2) → approved; rejected = Update requested. With approval off, submitting goes straight to approved.
- Storage: weeks stay the storage and approval unit. Daily and monthly submissions set w.upTo (the last day sent); days after upTo stay editable without changing the week’s status. A month spanning several weeks submits each week up to the month’s last due day.
- Download timesheet: date range presets + custom, downloads .xlsx (template columns + Status), Copy rows as a fallback.
- Upload timesheet: .xlsx/.xls/.csv; Download template inside the popup; matches columns by name (synonyms), validates each row (date, times, hours, location, project, description, overlaps), imports only the ready rows as Saved. A downloaded file must upload back cleanly.
- Reminders and emails: the employee gets “Timesheet due today” and “Timesheet not submitted” reminders (Payroll settings → Timesheet → Reminders). Submitting or changing a timesheet emails the approver (or the reporting manager) and anyone HR added under Email notifications.

**Upload rules (updated)**

- Columns: Date, Start time, End time, Hours, Location, Project code, Sub code (optional column), Description.
- Start and end time mode: rows need a start and end. Project code required only when set to Required; non-project codes accepted; archived projects rejected; sub code required (and must belong to the project) when sub codes are on. Overlap check only when overlaps are off.
- Download: Project code column shows “12301 / 00005” when there is a sub code.

### Payroll settings → Timesheet

Every timesheet setting: on/off, how time is logged, hours to log, project codes, breaks, submission frequency and auto-submit, reminders, how far back employees can log, approval, approvers and email notifications.

**Timesheet on / off**

- Switch. With the Attendance switch it sets how the company tracks time (Attendance + timesheet / Timesheet only / Attendance only / Neither).

**How time is logged (applies from next week)**

- Each entry has: Start and end time (default) / Hours only, with an example line.
- Overlapping times (only with start and end time): off (default) = overlapping entries can’t be saved; on = a task can start before the previous one ends, the day total counts covered time once.

**Hours to log (applies from next week)**

- Laid out as numbered steps; step 2 changes with step 1. A blue “In short:” line at the bottom says the rule in plain words, e.g. “Each week needs 58h in total. Every working day needs at least 8h. Short: can’t submit. Over: goes towards overtime.”
- 1. How are hours checked? Every day (default: “Each working day is checked on its own.”) / Across the week (“The week’s total is checked. Days can be longer or shorter.”).
- Every day → 2. Hours each day: with attendance on, info “a day’s hours are the time from check-in to check-out”. Timesheet only: “Hours each day come from” Each employee’s shift (default, from the payroll cycle settings) / A fixed number (Hours a day, e.g. 9).
- Across the week → 2. Weekly total: Hours a day × working days (then the same shift / fixed choice, e.g. 9h × 5 = 45h) / A fixed total (Hours a week, e.g. 58, “shared over the working days”). 3. Minimum each day: switch + “At least 8 hours every working day”; off = “any day can be short, as long as the week adds up”.
- Lunch break (step 3 or 4): Included in the hours (default: logged as a Break entry and counts) / Not included (break minutes, default 60, taken off the hours to log; recorded breaks are taken off instead when there are any).
- Settings keys: tsRule (day | week), tsHrsFrom (shift | fixed), tsFixedMin, tsWeekMode (perday | total), tsWeekMin (minutes, e.g. 3480), tsDayMinOn, tsDayMinMin (default 480), lunchIncl, breakMin.
- Changing any of these shows “Timesheet rule changes apply from Monday {date} (next week). This week keeps the rules it had.” Stored as tsHist [{ to: Sunday, rules }].

**Project codes (apply straight away)**

- Switch, plus a “View project codes” button that opens the Project codes page (Payroll settings → Timesheet → Project codes). When on: “On every entry” Required (default) / Optional, and a “Sub codes” switch. The panel text shows how many active projects there are.

**Breaks (shared with the Attendance tab)**

- Switch “Employees record their breaks” (default on). The text explains what happens in the current mode: buttons on the attendance card; added to the timesheet automatically in attendance + timesheet; logged as a BREAK entry in timesheet only; off = no buttons.

**Submission (applies straight away)**

- Submit timesheets: Daily / Weekly (default) / Monthly, with a line: “Each working day is submitted on its own, once it’s fully logged.” / “One submission a week, covering Monday to Sunday.” / “One submission a month, covering every working day in it.”
- Auto-submit switch. On: weekly = “Every {day}” + time; daily = every working day at a time; monthly = the last day of the month at a time. Note: “Auto-submit sends every {day/week/month} that’s fully logged and not yet submitted. A {period} with time missing isn’t sent; the employee gets a notice to finish it.” Off: “Employees submit with the Submit button.”
- “Run auto-submit now (demo)” is prototype-only.
- Weeks follow the payroll cycle: a line under the panel says “Weeks run Monday to Sunday, as set in the payroll cycle.” If the payroll cycle week starts on Sunday (or Saturday), every week in Timesheet follows it: calendars, day cards, weekly submission, the across-the-week rule, dated rule changes (from the next week’s first day) and the auto-submit day list. There is no separate timesheet setting. (Prototype: Demo controls → “Payroll cycle: weeks start on”.)
- Settings keys: tsFreq (daily | weekly | monthly), tsAuto, submitDay, submitTime.

**Reminders (apply straight away)**

- Each reminder is an in-app notice and an email; nothing is sent for a period that’s already submitted.
- Before the deadline (switch, default on, time default 5:00 PM): on the last working day of each day / week / month, if it isn’t submitted yet: “Timesheet due today: Your timesheet for the week of 14–20 Dec is due today (auto-submit at 11:00 PM). Log any missing time and submit it.” Days on leave or off don’t count as working days.
- When it’s late (switch, default on, N days default 2): N days after the period ends, and every N days after that until it’s submitted: “Timesheet not submitted: Your timesheet for … still isn’t submitted (4 days late).” Only periods still inside the how-far-back window.
- Approvers (switch, default on, N days default 2; shown only while approval is on): when a timesheet has waited N days with the same approver, and every N days after that. One notice per approver listing everything waiting: “Timesheets waiting for you: 3 timesheets have waited 2+ days for your approval: Ananya (7–13 Dec 2026, 6 days), …”. Goes to whoever it’s waiting with (Level 1, the endorser, or Level 2 / the HR team).
- Runs on the server every few minutes (each reminder sent once per step; remember what was sent). “Run reminders now (demo)” is prototype-only.
- Settings keys: remDue, remDueTime, remLate, remLateDays, remAppr, remApprDays.

**How far back employees can log or change time**

- Days back (default 30; 0 = no limit). Older days are read-only for the employee: adding, editing, deleting and uploading entries. The entry panel says “Time can only be logged or changed for the last 30 days. Contact HR to change this day.” Upload rejects those rows (“Older than 30 days: can’t be changed”).
- HR and managers can still change older days. Months are never locked, so this is what stops changes to old payroll months.
- Settings key: tsWindow.

**Approval**

- Two switches: “Approval when submitted” (each submitted day/week/month goes to the approvers before it counts for payroll; off = approved straight away) and “Approval for changes after submission” (a change to a submitted timesheet goes to the same approvers again; off = the change is saved and kept in the history, no approval).
- A chip shows the level: Full approval (both) · Partial · submissions only / Partial · changes only · No approval (neither).
- One approval flow: “Who approves timesheets” below is the generic Approvals block (Level 1 / Level 2). Submissions and changes both use it; there is no separate approver set for changes. Greyed out with an “Off” chip only when both switches are off.
- Extra approval (same as attendance, but with no criteria): a switch and “Endorsed by” (department head of the employee’s department, or a specific person). On: every timesheet and every change goes Level 1 → endorser (status “With endorser”) → Level 2. Skipped when the endorser is the Level 1 approver or the employee. There is no “long weeks” rule.
- Email notifications: an email (with the in-app notice) goes out whenever a timesheet is submitted or changed after submission, to the approver it’s waiting with, or the reporting manager when no approval is needed (or HR when there’s no manager). Subjects “Timesheet submitted” / “Timesheet changed”; text “Rohan Mehta submitted their timesheet for the week of 14–20 Dec. It’s waiting for approval.” (or “No approval needed.”). The “Email notifications” switch adds up to 4 more people (managers, HR and Admin); shown even when approval is off. Notification only; they don’t approve.
- Settings keys: tsApprSubmit, tsApprChange (fall back to the old single tsApproval when unset). Settings change log at the bottom (new settings have readable names and values).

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

### Payroll → Timesheet

Admin view of timesheet.

**Sub-tabs**

- Overview: payroll readiness banner (blocked by N employees / ready / processed), counts of periods (Not submitted, With managers, Waiting for you, Update requested, Approved), department table (people, hours logged, hours worked, statuses).
- Details: every employee’s timesheets in the same Week/Month browser the manager uses, department filter. Read-only unless the period is waiting for Payroll.
- Hours by project (new): month (this and the last two), Group by: By project / By sub code, department filter, All logged hours / Approved only. Tiles: Hours logged · On projects (n projects or project / sub code pairs) · Non-project and no code. Table: Project (code + name, “non-project” for BREAK / ADMIN / TRAINING …, or “No project code”) · Sub code (by sub code only, with its name) · Hours · Share (bar in the project colour + %) · People · Entries · People (expands one row per employee with their hours). Sorted by hours. Counts logged entry time only (no breaks or leave); archived projects included.
- Requests: periods waiting for Level 2 (or a team at Level 1). Review opens the shared review screen at that level; "This approval is final."
- The old Level 2 approvals and Timesheet status pages are retired; redirect their routes here.

**Timesheet rules**

- Hours shown use the same counting as ESS (time covered once, lunch per the setting). Approvers only ever see complete periods, because short ones can’t be submitted. Entries show project and sub codes.
- Submissions and changes after submission arrive in the same Requests list and approval inbox (one flow); a change shows “What changed”. With daily or monthly frequency the item covers the days sent so far.

<!-- module: overtime -->
## Overtime module

### ESS · Overtime
- Suggestion = hours worked − shift length, at least the HR minimum. Weekends and public holidays count in full. Leave/holiday rows never count.
- No suggestion while the day is still open, while a correction for it is pending, or if the day was claimed as comp off.
- Overtime only exists once the employee claims it (planned overtime allowed).

### Payroll · Sub-tabs
- Overview (month): Requested, With managers, Waiting for you, Approved (hours + count), department table.
- Details (month): per employee requests, approved and pending hours; click for their requests.
- Requests: shared admin list.

### Settings · Overtime
- "Suggest overtime from N min extra" and the Level 1 / Level 2 approvers for overtime, in Payroll settings → Attendance, timesheet & overtime.
- A day can be claimed as overtime or comp off, not both.

<!-- module: leave -->
## Leave module

### ESS · Layout
- Sub-tabs: Overview · My requests (count of open) · Public holidays. "Apply for leave" is pinned top right; "Request comp off" next to it when comp off is on.
- Overview: compact cards, up to 4 per row (2 on phones), one per leave type that applies to the employee: name, "available / total days" (e.g. 6 / 18 days), View details. Nothing else on the card. Then Upcoming leave and Next public holiday.
- Overview also shows "Recent activity": the last 10 changes across all the employee’s leave types, newest change first (requests and decisions, credits, late deductions, reversals, expiries). Columns: Date, Leave type, What happened, Period, Days (+/−), Status. Leave rows open the request drawer.
- View details opens the type’s page: four cards (Available of total, Approved, In request, Carried forward with the limit), a one-line summary (credited so far, credit method, next credit, probation rule, what lapses), then ONE log table with everything for that type: leave requests, credits, carry forward, lapses/expiry, late deductions and reversals. Columns: Date, Entry, Period, Days (+/−), Status, Reason. Filters: Show (All / Leave / Credits / Deductions with counts), status, date range. Leave rows open the request drawer.
- My requests: a table (Leave type, Start date, End date, Duration, Status, Action View), with filters All / In progress / Approved / Rejected or withdrawn. Comp off, cancellation and change requests are listed too. A pending cancellation or change shows under the status.

### ESS · Balance (what "available" means)
- Available = credited so far − approved leave − late deductions − leave still in request (pending or update requested). Example: 10 credited, 4 taken, 2 requested = 4 available.
- Show it as soon as a leave type is picked in the form, plus "{n} days waiting for approval are already taken off".
- Loss of pay only happens when a balance runs out (late deductions, or an approver approving anyway).

### ESS · Applying
- Leave types listed = active types that apply to the employee’s gender.
- Full days or Half days. Half days can cover a range: first or second half of every working day in it, one request (0.5 per working day).
- Duration counts the employee’s working days. With the sandwich rule on, days off strictly between two leave days in the same request count too (never at the edges, never for half days).
- Supporting document field appears only when the type’s rule needs it for that duration ("longer than N days", or always).
- Blocked: dates already covered by leave (approved, pending or update requested), not enough available balance, types set to "Not available" during probation.

### ESS · After applying
- Clicking a request opens a drawer: details (type, dates, day type, duration, reason, document, and "Was" for changes), approval chain, history with comments, and the actions that fit its state.
- Pending / update requested: Edit request (or Update and resubmit) in the drawer → saved in place and sent back to the start of the approval chain; Withdraw.
- Approved: Change leave → a leave change request (new dates/type/half, reason) that needs approval; the original leave stays until it’s approved, then it’s replaced. Cancel leave → a cancellation request; the employee picks "Cancel from" (whole leave, or from a date).
- Past dates: approved leave that’s in the past (or partly past) can still be cancelled or shortened, but only for days the employee actually worked: there must be a check-in (attendance modes) or timesheet entries (timesheet-only) on each past working day being removed. Otherwise refuse and point them to an attendance correction first. HR cancelling from Payroll isn’t limited by this.
- Approved leave updates attendance (status, late mark at mid-shift for first-half leave, "Absent (other half)") and fills the timesheet automatically; cancellations and changes update them again once approved.

### ESS · Comp off
- Only for a weekly off or public holiday the employee actually worked (attendance, or timesheet in timesheet-only mode). Half a shift or more = 0.5 day, a full shift = 1 day.
- Refused: working days, days not worked, days already claimed, days older than the expiry window, days claimed as overtime.
- Approved comp off becomes a "Comp off" balance usable in Apply for leave. Unused comp off expires N days after the day worked (oldest used first).

### ESS Attendance · Late check-in deduction
- Each late mark deducts settings.lateDays (default 0.5, 0 = off) immediately, from the order set in Leave settings (default Annual, then Casual, then loss of pay).
- It stays deducted while a dispute (correction) is pending. When the correction is approved and the day is no longer late, it’s reversed automatically and shown as "+0.5 reversed".
- Attendance tab Notes panel (latest 5): no dispute yet → Raise dispute; pending → waiting for {approver}; rejected → shows who and their comment, with Dispute again.

### My team · Leave
- Leave requests in Approvals show "{type}: X available now · Y after this" (red when short). Approving when short opens "Not enough leave" (loss-of-pay amount, Approve anyway / Ask for update).
- Leave calendar: approved solid, pending dashed, ½ for half days; "Leave to approve" side panel with an "Also off" clash chip.

### Payroll · Sub-tabs
- Overview: Off today, Off this week, Waiting for you, Leave taken this month, On probation; Off today strip; company leave calendar with the Level 2 "Leave to approve" panel.
- Leaves: approved leave as a table (name + email, type, from, to, duration, reason, applied on, added by, status Upcoming / On leave now / Taken). Filters: when, leave type, date range, search by name/email/type. Cancel (HR, reason, applies immediately, only the days from today if it has started).
- Requests: shared admin list. Views depend on the approval setup: "Waiting for you" only if a team is an approver at some level; "With managers/approvers" only if a person is; Update requested, Rejected, All always. A view stays while older items still sit in it. No "Approved" view here (that’s Leaves). Clash chip per request: approved leave in the same department overlapping.
- Balances: every employee, Status (Probation with "Mark active" → status Active, confirmedOn = today), and per type "available / allocated" (allocated = this year’s entitlement + carry forward; available excludes leave in request). Types that don’t apply to the employee show "—". Click a row for their cards and credits.

### Payroll · Add leave (HR)
- Drawer: employee, start date, end date, duration worked out, full days or half days (first/second half of each day), leave type with available balance, note, optional attachment.
- Same checks as the employee form (overlap, balance, probation). Approved immediately, marked "Added by HR"; attendance and timesheet update straight away.

### Settings · Leave → Leave types
- Table: leave type, days per year, credited, accrual rate, carry forward ("Yes, up to N days" / "No"), applies to, status, actions View / Edit / Deactivate or Remove. Search by name.
- All leave types are paid; there is no unpaid type. Loss of pay only when a balance runs out.
- Drawer fields (each with help text): name, days per year, credited (start of leave cycle / monthly / daily), during probation (credited monthly / full entitlement / not available), carry forward up to N days, encash on exit, supporting document when longer than N days (empty = never, 0 = always), applies to (all / female / male).
- A type that has been used can’t be removed or renamed, only deactivated (hidden from forms, history kept).
- Editing days, credit method, probation rule, carry forward or applies-to asks for confirmation with the number of employees affected.

### Settings · Leave → Public holidays
- Dated list per year (add date + name, remove). Drives calendars, timesheet prefill, leave day counts and comp off eligibility. A holiday on a weekly off gives no extra day.

### Settings · Leave → Configuration
- Leave year (company cycle start date, or joining date) + the automatic roll-forward note.
- Probation: no length setting; explains status-based probation.
- Half-day leave on/off. Sandwich rule: off / weekly offs count / weekly offs and holidays count.
- Comp off on/off + expiry days (0 = never).
- Late check-in deduction: days per late mark (0 = off) and the deduct-from order.

### Settings · Leave → Approvals
- Level 1 / Level 2 dropdowns for leave. Leave cancellations and comp off requests use the same approvers.

### Leave engine (for the backend)
- Leave year: company cycle (HR start date) or each employee’s joining date.
- Credits: at the start of the cycle (full year), monthly (quota/12 on the 1st, no rounding), or daily (quota × days elapsed / days in the cycle).
- Joining or leaving mid-year: a month counts if they join on or before the 15th, or leave on or after the 15th.
- Probation is a status, not a length: while status = Probation each type follows its probation rule (credited monthly / full entitlement / not available). When HR marks the employee Active (confirmedOn), the normal rule applies from that date; upfront types credit the rest of the year then.
- Carry forward at the start of a cycle = min(last year’s unused, the type’s limit); the rest lapses. This runs automatically on the last working day of the cycle.
- Exit: entitlement pro-rated to the last day; unused days of encashable types are encashed, extra days taken are recovered in the final settlement.

<!-- module: reimbursements -->
## Reimbursements module

### ESS · Claim form
- Categories come from Payroll settings → Reimbursements. Under the amount: "Limit ₹X a month · ₹Y left for {month}" or "No monthly limit", plus the claim window.
- Monthly limit counts approved + pending + update-requested claims in the same category and month.
- Receipt upload required when the category says so. Claims older than the claim window are refused.
- Routing follows the reimbursement approvers (default manager → Admin). Update requested → Update and resubmit.

### Payroll · Sub-tabs
- Overview (month): totals in ₹, department table, by category.
- Details (month): per employee totals; click for their claims.
- Requests: shared admin list (default Level 2 = Admin).
- Fold the existing Employee reimbursement page into this tab.

### Settings · Reimbursements
- Categories (monthly limit per employee, receipt required), claim window in days, Level 1 / Level 2 approvers. Default Level 2 = Admin.

<!-- module: profile-and-employees -->
## Profile & employees module

### ESS · Rules
- Edits go to HR for approval (no manager step). One pending update at a time; edited fields are locked while pending.
- Grade is still a placeholder ("L4" style) until Peko’s real format is confirmed.

### Payroll · Scope
- Existing employee list, plus a "Profile updates" sub-tab (HR approvals for ESS profile edits).
- Employee status Probation / Active drives leave probation rules (see Leave).

<!-- module: my-team -->
## My team (approver surface)

### Who sees it
- Anyone with direct reports, or anyone named as a Level 1 / Level 2 approver for any function, or with items waiting on them. Same ESS as everyone else, plus this page.
- If the manager is on leave, items simply wait (no delegation in this version).

### Tabs
- Team today · Approvals · Team attendance · Team timesheets · Leave calendar · Team reimbursements. The page opens on Team today; Approvals shows its count badge.
- Hide Team today / Team attendance when attendance is off and Team timesheets when timesheets are off. Offboarded employees (last working day passed) never appear.
- Clicking a team member (Team today card or list row) opens their summary (see “My team → Team member summary”).
- Team today, Team attendance and the team member summary: see the Attendance module.
- Leave calendar (approved solid, pending dashed, ½; "Leave to approve" side panel with an "Also off" clash chip), Team reimbursements (month totals, by person, status filter, inline actions).

### Approvals
- Each leave request shows the balance for the approver: "Annual: 7 available now · 4.5 after this", red when short ("short by 1.5, would be loss of pay").
- Approve when short opens "Not enough leave": how many days become loss of pay, with Approve anyway or Ask for update.
- Actions: Approve, Ask for update (comment required, goes straight to the employee), Reject. Type filter "Leave" includes cancellations, changes and comp off. Bulk approve for selected items.
- Items appear for whoever the leave approvers resolve to (reporting manager by default, or a specific person). Approving at Level 1 sends it to Level 2 if one is set; otherwise it’s final and the effects run (balances, attendance, timesheet).
- Every leave, cancellation, change and comp off request has a View button that opens the full request read-only (details, attached document, approval chain, history). Attached documents also show on the row ("📎 file name"), so approvers can check them before deciding.
- When a leave application reaches an approval level, the approver(s) at that level get an email. Full rules in "How to use these notes" → Shared rules → "Email notifications for leave applications". Email wording comes from product separately.
- Attendance disputes show the recorded and requested times. Approve / Ask for update / Reject at Level 1 and Level 2; an extra endorsement step (department head or a named person) sits between them when Payroll settings turn it on for that request type.
- Timesheets: Level 1 approval can send the week to the endorser (status “With endorser”) before Payroll / Level 2. Bulk approve uses the same rule.
- The Attendance filter stays while disputes are pending even after attendance is switched off; the Overtime filter stays while overtime requests are pending even after overtime is switched off.

<!-- module: ess-shell -->
## ESS shell: Overview & navigation

### ESS Overview · Cards
- Profile card: unchanged. Edits go to HR for approval (no manager step); one pending update at a time; edited fields are locked while pending.
- Today’s timesheet card: unchanged.
- Quick actions: one row. Managers / approvers also get My team (with a count badge).

### ESS Overview · Attendance card (Attendance today)
- Header: today’s date and the shift (e.g. “Shift 9:30 AM–6:30 PM”, night shifts “10:00 PM–6:00 AM (next day)”). Status line (“Yet to check in · Shift …”, “Checked in at 9:40 AM · 2h 10m”, “On break since …”, “Checked out at …”). The note under the buttons is unchanged (it changes to the auto check-out wording when auto check-out is on).
- Four buttons in a 3-row grid: row 1 Check in (full width) · row 2 Start break | End break (50/50) · row 3 Check out (full width). Only the button that makes sense is active: Check in until checked in; Start break while checked in and not on a break; End break only while on a break; Check out while checked in.
- Every button disables as soon as it’s pressed (and while its popup is open), so a double click counts once. Start break stays disabled until End break is pressed. Break start/end are idempotent on the server too (a second start while a break is open is ignored).
- Check in / Check out open a confirmation popup (see “Check-in / check-out popup” below). Breaks don’t have a popup.
- Previous shift still open (forgot to check out): the card shows a warning and row 3 becomes “Check out from {date}”, which opens the check-out popup for that shift. Check in is disabled until it’s closed. A night shift that started last night is not “previous”: it’s the current session (see the Attendance engine).

### ESS Overview · Check-in / check-out popup (design)
- One popup for both, in this order: (1) a banner only for a forgotten check-out; (2) a hero card: label “Checking in at” / “Checking out at”, the current time large (36px, tabular numbers), the date under it, and an “Edit time” text link under that (only when HR allows editing for that action). Check-in hero is light green; check-out hero is neutral grey. (3) A facts strip: Shift ({Day, date} · {shift}) and, for check-out, Checked in ({time}, {date if not today}) and Time at work (updates with the chosen time). (4) “Working from” option cards.
- Working from: one card per active work location from settings (Office, WFH, Client site, plus any HR added), each with an icon, in a grid (3 across on desktop, wraps on phone, min 44px tall). Selected = red border, red-soft fill. A location marked “Ask for a name” shows a name field under the cards and is required.
- Check-in: Office is selected by default. Check-out: the location the employee is currently on (last entry of the day’s location timeline, with the client name) is selected by default. Both popups always ask for the location; a forgotten or edited check-out works the same way. If they pick a different one at check-out it’s added to the day’s location timeline at the check-out time and written to the audit trail (“Location at check-out: changed from Office to WFH”). Check-in location = first timeline entry; check-out location = last timeline entry once checked out (store it on the record too, e.g. outLocation, for display and export).
- Edit time: the hero swaps to Date (check-out only, from the shift day to today, when more than one date is possible) and Time fields, with “Recorded time: {now}. Your approvers and Admin / HR see both times.” and a “Use the current time” link to go back. The primary button then reads “Check in at {time}” / “Check out at {time}”.
- Footer: Cancel · Check in / Check out (primary). Validation messages sit above the footer.

### ESS Overview · Check-in / check-out rules
- Edit time (check-in): the time can’t be later than now, so only an earlier time is possible. Edit time (check-out): pick the check-out date (from the shift day to today) and time; must be after the check-in, after any break start, and not later than now.
- A night-shift check-in between midnight and the shift end counts toward the shift that started the night before; a blue note says “This counts toward your shift that started {date} at {time}.”.
- Forgotten check-out (an earlier shift): the banner explains. With check-out editing on, Edit time is pre-filled with the shift end on the day it ends; with editing off it records now and tells the employee to raise a dispute; if the shift is older than the “how far back” window, it records now and says the day can’t be disputed (contact HR).
- An edited time is saved with the recorded time next to it (inEdited / outEdited), written to the audit trail, and an in-app notification goes to the attendance approvers (Level 1 and 2) and Admin / HR: “{Name} marked their check-in for {date} as 9:00 AM, but checked in at 10:00 AM.” No approval is needed.

### ESS Overview · Last 10 working days table
- Columns: Date · Check in · Check out · Timesheet · Hours logged · Overtime · Action. Cells still open their page (attendance / timesheet / overtime). The Action column stays pinned on the right when the table scrolls.
- Action: View (opens the day details) and Raise dispute. If a dispute for the day is open it becomes “Edit dispute” (approvals start again). Raise dispute is disabled with a tooltip outside the “how far back” window.
- Full-day leave: Check in shows “{Type} leave”, every other column shows NA, and only View is offered (no dispute). Half-day leave rows behave like normal days.
- Missing check-out (an earlier day never checked out): Check out shows “Missing check-out” and hours show “–”.

### ESS Overview · Notifications → Needs your action
- Update requested on any request (with the approver’s comment); still checked in from an earlier day; attendance deductions from the last 7 days not yet disputed (max 3) with Raise dispute; sent-back timesheet; unclaimed overtime; for approvers “{N} waiting for your approval”.

<!-- module: payroll-settings -->
## Payroll settings (where each module’s settings live)

### General
- All ESS settings live in the existing Payroll settings section, never inside service tabs. "Run payroll" is not a setting.
- Settings drive ESS behaviour directly; changing them affects employees from that moment (items already in flight keep their approvers).

### Tabs
- Attendance, Timesheet, Overtime, Leave, Reimbursements, ESS settings (one tab each). Project codes open from Timesheet → View project codes. Project codes open from Timesheet → View project codes. Project codes open from Timesheet → View project codes. The old “Attendance, timesheet & overtime” tab is split into the first three.
- Attendance, Timesheet and Overtime each have an on/off switch, Approvals (Level 1 / Level 2), Extra approval and Also email these people, like Leave.
- Every settings tab ends with a Settings change log (When · Setting · Before · After · Changed by).
- Leave (Leave types, Public holidays, Configuration, Approvals) → see the Leave module.
- Reimbursements → see the Reimbursements module.

### Attendance tab
#### Payroll settings → Attendance

Every attendance setting, in one tab.

**Attendance on / off**

- Switch with On / Off chip. Together with the Timesheet switch it sets how the company tracks time (both = Attendance + timesheet, one = only that, none = Neither); the line under the switch shows the result.
- Switching off takes effect from the next day (stored as attOffFrom; “Turns off from {date}. Until then everything works as normal. Switch it back on to cancel.”). From that day employees can’t check in, and nobody is marked absent or deducted for days while it’s off. Earlier days keep working: HR can review, approve and download them; pending disputes stay approvable.
- Switching on starts tracking from that day; periods when it was off (attOffRanges) are never marked absent.

**Working day rules**

- Grace period after shift start (default 15 min) and Half day if time at work is under (default 4.5 h). Hours worked = check-out − check-in (breaks are not taken out). The half-day limit and overtime use hours worked.
- All attendance rules (grace, half-day, deductions, deduct-from order) apply from the next working day after a change; earlier days keep the rules they had (ruleHist). A banner shows “Rule changes apply from {date}”.

**Attendance deductions**

- Rows: Late check-in · Early check-out · Half day · Absent. Each: On/off, When (late and early: “Every N … in a month”; half day and absent: each one), Deduct (days), Take as (Leave / Loss of pay). Defaults: late on, every 1, 0.5, leave · early off, every 1, 0.5, leave, early grace 15 min · half day on, 0.5, loss of pay · absent on, 1, loss of pay.
- Order of leave deductions: a numbered list of leave types (default 1 Annual, 2 Casual). Each row has ↑ / ↓ to reorder and Remove (at least one stays); “+ Add a leave type” adds any leave type not in the list. A deduction taken as leave comes from the first type in the list with enough balance, then the next.
- When that leave runs out: Loss of pay / Negative balance (on the first type in the list). More than one on the same day: Only the larger one (default) / All of them.
- There is no “Work days and shifts” card: work days, weekly offs and shift timings come from the payroll cycle settings (mentioned in the Working day rules tooltip).

**Work locations**

- Default Office, WFH, Client site (asks for a name). HR can rename, add (with “Ask for a name”), turn off (at least one stays on) and remove added ones. Used at check-in, in the location bar and on timesheet entries; records keep the location they were made with. Tag only, no geofencing.

**Editing check-in and check-out times**

- Two switches: Check-in time (default off; an edit can only be earlier, so it can remove a late mark) and Check-out time (default on; includes the date for a forgotten check-out). Every edit is shown next to the recorded time and notifies the attendance approvers and Admin / HR in-app. No approval.

**Auto check-out**

- Off (default: a shift stays open until check-out; the next check-in is blocked until then) or Check out automatically at a time (default 11:59 PM), applied the first time that time comes round after the shift ends (a 10 PM–6 AM shift with 11:59 PM → 11:59 PM the next day). The employee is notified in-app and can dispute; automatic check-outs never suggest overtime.

**How far back employees can change attendance**

- Days (default 30, 0 = no limit). Covers raising / editing disputes and setting a forgotten check-out time. Older days can’t be disputed.

**Approvals**

- Approvals for attendance disputes: Level 1 / Level 2 (Reporting manager · Admin / HR · a specific person; None at Level 2). Note: only disputes need approval; checking in, breaks, checking out and edited times don’t.
- Extra approval for big changes: on/off; Every request or Only when the times change by more than N minutes (default 60; a missed check-in or check-out always counts); endorsed by the department head or a specific person; skipped when the endorser is Level 1 or the employee.
- Also email these people: on/off and up to 4 people who get a copy of every attendance approval email (managers, HR and Admin). Email content to come from product.

**Settings change log**

- At the bottom of each settings tab: When · Setting · Before · After · Changed by (Admin / HR, or System for automatic changes such as attendance switching off on its date). Typing in a field is one entry per minute. Last 8 with Show all.

### Timesheet tab
#### Payroll settings → Timesheet

Every timesheet setting: on/off, how time is logged, hours to log, project codes, breaks, submission frequency and auto-submit, reminders, how far back employees can log, approval, approvers and email notifications.

**Timesheet on / off**

- Switch. With the Attendance switch it sets how the company tracks time (Attendance + timesheet / Timesheet only / Attendance only / Neither).

**How time is logged (applies from next week)**

- Each entry has: Start and end time (default) / Hours only, with an example line.
- Overlapping times (only with start and end time): off (default) = overlapping entries can’t be saved; on = a task can start before the previous one ends, the day total counts covered time once.

**Hours to log (applies from next week)**

- Laid out as numbered steps; step 2 changes with step 1. A blue “In short:” line at the bottom says the rule in plain words, e.g. “Each week needs 58h in total. Every working day needs at least 8h. Short: can’t submit. Over: goes towards overtime.”
- 1. How are hours checked? Every day (default: “Each working day is checked on its own.”) / Across the week (“The week’s total is checked. Days can be longer or shorter.”).
- Every day → 2. Hours each day: with attendance on, info “a day’s hours are the time from check-in to check-out”. Timesheet only: “Hours each day come from” Each employee’s shift (default, from the payroll cycle settings) / A fixed number (Hours a day, e.g. 9).
- Across the week → 2. Weekly total: Hours a day × working days (then the same shift / fixed choice, e.g. 9h × 5 = 45h) / A fixed total (Hours a week, e.g. 58, “shared over the working days”). 3. Minimum each day: switch + “At least 8 hours every working day”; off = “any day can be short, as long as the week adds up”.
- Lunch break (step 3 or 4): Included in the hours (default: logged as a Break entry and counts) / Not included (break minutes, default 60, taken off the hours to log; recorded breaks are taken off instead when there are any).
- Settings keys: tsRule (day | week), tsHrsFrom (shift | fixed), tsFixedMin, tsWeekMode (perday | total), tsWeekMin (minutes, e.g. 3480), tsDayMinOn, tsDayMinMin (default 480), lunchIncl, breakMin.
- Changing any of these shows “Timesheet rule changes apply from Monday {date} (next week). This week keeps the rules it had.” Stored as tsHist [{ to: Sunday, rules }].

**Project codes (apply straight away)**

- Switch, plus a “View project codes” button that opens the Project codes page (Payroll settings → Timesheet → Project codes). When on: “On every entry” Required (default) / Optional, and a “Sub codes” switch. The panel text shows how many active projects there are.

**Breaks (shared with the Attendance tab)**

- Switch “Employees record their breaks” (default on). The text explains what happens in the current mode: buttons on the attendance card; added to the timesheet automatically in attendance + timesheet; logged as a BREAK entry in timesheet only; off = no buttons.

**Submission (applies straight away)**

- Submit timesheets: Daily / Weekly (default) / Monthly, with a line: “Each working day is submitted on its own, once it’s fully logged.” / “One submission a week, covering Monday to Sunday.” / “One submission a month, covering every working day in it.”
- Auto-submit switch. On: weekly = “Every {day}” + time; daily = every working day at a time; monthly = the last day of the month at a time. Note: “Auto-submit sends every {day/week/month} that’s fully logged and not yet submitted. A {period} with time missing isn’t sent; the employee gets a notice to finish it.” Off: “Employees submit with the Submit button.”
- “Run auto-submit now (demo)” is prototype-only.
- Weeks follow the payroll cycle: a line under the panel says “Weeks run Monday to Sunday, as set in the payroll cycle.” If the payroll cycle week starts on Sunday (or Saturday), every week in Timesheet follows it: calendars, day cards, weekly submission, the across-the-week rule, dated rule changes (from the next week’s first day) and the auto-submit day list. There is no separate timesheet setting. (Prototype: Demo controls → “Payroll cycle: weeks start on”.)
- Settings keys: tsFreq (daily | weekly | monthly), tsAuto, submitDay, submitTime.

**Reminders (apply straight away)**

- Each reminder is an in-app notice and an email; nothing is sent for a period that’s already submitted.
- Before the deadline (switch, default on, time default 5:00 PM): on the last working day of each day / week / month, if it isn’t submitted yet: “Timesheet due today: Your timesheet for the week of 14–20 Dec is due today (auto-submit at 11:00 PM). Log any missing time and submit it.” Days on leave or off don’t count as working days.
- When it’s late (switch, default on, N days default 2): N days after the period ends, and every N days after that until it’s submitted: “Timesheet not submitted: Your timesheet for … still isn’t submitted (4 days late).” Only periods still inside the how-far-back window.
- Approvers (switch, default on, N days default 2; shown only while approval is on): when a timesheet has waited N days with the same approver, and every N days after that. One notice per approver listing everything waiting: “Timesheets waiting for you: 3 timesheets have waited 2+ days for your approval: Ananya (7–13 Dec 2026, 6 days), …”. Goes to whoever it’s waiting with (Level 1, the endorser, or Level 2 / the HR team).
- Runs on the server every few minutes (each reminder sent once per step; remember what was sent). “Run reminders now (demo)” is prototype-only.
- Settings keys: remDue, remDueTime, remLate, remLateDays, remAppr, remApprDays.

**How far back employees can log or change time**

- Days back (default 30; 0 = no limit). Older days are read-only for the employee: adding, editing, deleting and uploading entries. The entry panel says “Time can only be logged or changed for the last 30 days. Contact HR to change this day.” Upload rejects those rows (“Older than 30 days: can’t be changed”).
- HR and managers can still change older days. Months are never locked, so this is what stops changes to old payroll months.
- Settings key: tsWindow.

**Approval**

- Two switches: “Approval when submitted” (each submitted day/week/month goes to the approvers before it counts for payroll; off = approved straight away) and “Approval for changes after submission” (a change to a submitted timesheet goes to the same approvers again; off = the change is saved and kept in the history, no approval).
- A chip shows the level: Full approval (both) · Partial · submissions only / Partial · changes only · No approval (neither).
- One approval flow: “Who approves timesheets” below is the generic Approvals block (Level 1 / Level 2). Submissions and changes both use it; there is no separate approver set for changes. Greyed out with an “Off” chip only when both switches are off.
- Extra approval (same as attendance, but with no criteria): a switch and “Endorsed by” (department head of the employee’s department, or a specific person). On: every timesheet and every change goes Level 1 → endorser (status “With endorser”) → Level 2. Skipped when the endorser is the Level 1 approver or the employee. There is no “long weeks” rule.
- Email notifications: an email (with the in-app notice) goes out whenever a timesheet is submitted or changed after submission, to the approver it’s waiting with, or the reporting manager when no approval is needed (or HR when there’s no manager). Subjects “Timesheet submitted” / “Timesheet changed”; text “Rohan Mehta submitted their timesheet for the week of 14–20 Dec. It’s waiting for approval.” (or “No approval needed.”). The “Email notifications” switch adds up to 4 more people (managers, HR and Admin); shown even when approval is off. Notification only; they don’t approve.
- Settings keys: tsApprSubmit, tsApprChange (fall back to the old single tsApproval when unset). Settings change log at the bottom (new settings have readable names and values).

### Project codes page (from Timesheet → View project codes)
#### Payroll settings → Timesheet → Project codes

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

### Overtime tab
#### Payroll settings → Overtime

Overtime on/off, rules and approvers.

**Panels**

- Overtime on/off: when off there are no suggestions, no ESS Overtime tab and no new requests; approved overtime still counts and pending requests stay approvable.
- Overtime rules: suggest overtime from N min extra (default 30). Overtime is hours worked beyond the shift length; every hour worked on a weekly off or holiday counts; it only counts once the employee requests it and every approval is given.
- Approvals (Level 1 / Level 2), Extra approval for longer overtime (Every request or more than N hours, default 4), Also email these people (up to 4). Settings change log at the bottom.
- Comp-off versus overtime for days off and an overtime “how far back” window are for the Overtime module.
