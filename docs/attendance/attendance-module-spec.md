# Attendance module: build spec

Everything the Attendance module needs, in one place. Prototype: docs/prototypes/attendance-prototype.html (open each page and its Developer notes). Shared rules (tracking modes, approval engine, payroll month) are at the end.

## 1. ESS (employee)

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

## 2. My team (manager / approver)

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

### ESS → My team → Approvals

The approver’s inbox. For the Leave module, this is where leave, cancellation, change and comp off requests are decided at Level 1 (or Level 2 when a person is the Level 2 approver).

**Leave items in the inbox**

- Each leave request shows the balance for the approver: "Annual: 7 available now · 4.5 after this", red when short ("short by 1.5, would be loss of pay").
- Approve when short opens "Not enough leave": how many days become loss of pay, with Approve anyway or Ask for update.
- Actions: Approve, Ask for update (comment required, goes straight to the employee), Reject. Type filter "Leave" includes cancellations, changes and comp off. Bulk approve for selected items.

**Rules**

- Items appear for whoever the leave approvers resolve to (reporting manager by default, or a specific person). Approving at Level 1 sends it to Level 2 if one is set; otherwise it’s final and the effects run (balances, attendance, timesheet).

**View**

- Every leave, cancellation, change and comp off request has a View button that opens the full request read-only (details, attached document, approval chain, history). Attached documents also show on the row ("📎 file name"), so approvers can check them before deciding.

**Email notifications**

- When a leave application reaches an approval level, the approver(s) at that level get an email. Full rules in "How to use these notes" → Shared rules → "Email notifications for leave applications". Email wording comes from product separately.

**Attendance disputes, timesheets and overtime**

- Attendance disputes show the recorded and requested times. Approve / Ask for update / Reject at Level 1 and Level 2; an extra endorsement step (department head or a named person) sits between them when Payroll settings turn it on for that request type.
- Timesheets: Level 1 approval can send the week to the endorser (status “With endorser”) before Payroll / Level 2. Bulk approve uses the same rule.
- The Attendance filter stays while disputes are pending even after attendance is switched off; the Overtime filter stays while overtime requests are pending even after overtime is switched off.

## 3. Payroll → Attendance (HR / Admin)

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

### Payroll → Employees

Admin view of profile & employees.

**Scope**

- Existing employee list, plus a “Profile updates” sub-tab (HR approvals for ESS profile edits). Employee status Probation / Active drives leave probation rules (see Leave).
- Shift column is read-only (with a tooltip): shifts are set in the payroll cycle settings, not here.
- Offboarded employees: a separate “Offboarded employees” section lists people whose last working day has passed (joined, last working day). They no longer appear in ESS; their attendance and timesheets count only from the joining date to the last working day.

## 4. Payroll settings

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

### Payroll settings → Timesheet

Timesheet on/off, hours, projects, approval and approvers.

**Panels**

- Timesheet on/off (with Attendance it sets how the company tracks time). Timesheet hours: break included in each shift (hours to log = shift − break). Project codes. Timesheet approval switch with submit day / time and “Run auto-submit now (demo)”.
- Approvals (Level 1 / Level 2), Extra approval for long weeks (Every request or weeks with more than N hours logged, default 50; endorser department head or a person; week status “With endorser” between Level 1 and Level 2), Also email these people (up to 4). Greyed out while timesheet approval is off.
- Settings change log at the bottom.

### Payroll settings → Overtime

Overtime on/off, rules and approvers.

**Panels**

- Overtime on/off: when off there are no suggestions, no ESS Overtime tab and no new requests; approved overtime still counts and pending requests stay approvable.
- Overtime rules: suggest overtime from N min extra (default 30). Overtime is hours worked beyond the shift length; every hour worked on a weekly off or holiday counts; it only counts once the employee requests it and every approval is given.
- Approvals (Level 1 / Level 2), Extra approval for longer overtime (Every request or more than N hours, default 4), Also email these people (up to 4). Settings change log at the bottom.
- Comp-off versus overtime for days off and an overtime “how far back” window are for the Overtime module.

## 5. Attendance engine (backend rules)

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

## 6. Data model

**Attendance record (one per employee per shift day; the shift day is the date the shift starts)**

- empId, date (shift day), in (HH:MM), inDays (0, or 1 when a night-shift check-in after midnight counts toward last night’s shift), out (HH:MM | null), outDays (0 same day, 1 next day, …), breaks [{ start, end, description }], loc timeline [{ at, location, client }].
- inEdited / outEdited: the time actually recorded when the employee edited it (null if not edited). auto: true when checked out automatically.
- source: ess | dispute | upload (file name) and an audit trail [{ at, by, field, before, after, why }].

**Settings with history**

- mode derived from two switches (attendance, timesheet); otOn.
- attOffFrom (date attendance switches off, set when HR turns it off; applied by the job) and attOffRanges [{ from, to }] (periods when it was off; never absent / deducted).
- ruleHist [{ to, rules }]: snapshot of the rule keys (graceMin, halfDayMin, deduction rules, deduct-from order, when leave runs out, same-day rule) that applied up to and including date to. ruleSet(date) picks the snapshot for a day, otherwise the current rules.
- shiftHist per employee [{ from, shift, weeklyOff }] from the payroll cycle settings; shiftOf(emp, date) picks the entry in force.
- punchEditIn, punchEditOut, autoOut, autoOutAt, attWindow (days, 0 = no limit), locations [{ id, name, on, ask }], approvals per type { l1, l2, extra: { on, when, threshold, by, person }, emails: [≤4] }.
- settingsLog [{ at, key, before, after, by }].

**Deductions** are derived, not stored as edits: attEvents(month) → attDeductions(month) gives [{ k, kind, days, from (leave type | Loss of pay | negative), lastYear }]. Store the notified ids (dedSeen) so each one notifies once. A dispute or leave that changes the day removes the deduction automatically.

**Disputes** are requests (type attendance) with the requested times, the recorded times, reason, l1 / lx (endorser) / l2, status; one open per employee per day; editing deletes and recreates (log both).

## 7. Endpoints (suggested)

- POST /attendance/check-in { at?, location, client? } · POST /attendance/break/start · POST /attendance/break/end · POST /attendance/check-out { at?, date? }: server works out the shift day, validates edit permission, window and order, stores inEdited / outEdited, notifies. Idempotent.
- GET /attendance/me?month= · GET /attendance/team?month= · GET /attendance/day?date=&dept= · GET /attendance/summary?month=&dept= · GET /attendance/:emp/:date (record + audit).
- POST /attendance/disputes · PUT /attendance/disputes/:id (replace and restart) · decisions via the shared approvals endpoints.
- GET /attendance/export?kind=daily|summary&from=&to=&emp[]= · POST /attendance/upload (validate → review → commit).
- GET/PUT /settings/attendance, /settings/timesheet, /settings/overtime · GET /settings/log?tab=.
- Jobs (every few minutes): auto check-out, missing check-out reminder, deduction notices, attendance off on its date.

## 8. Notifications (drafted content)

- Missing check-out reminder (email + in-app, 1 hour after the shift ends, once per shift). Title: “You haven’t checked out”. Body: “Your shift on {Day, date} ended at {time} ({next day}). Check out in Peko. If you left earlier, set the time you left when you check out.” Button: Check out.
- Automatic check-out (in-app): “Checked out automatically. You didn’t check out of your {date} shift, so you were checked out at {time} on {date}. If that’s not when you left, raise a dispute.”
- Deduction (in-app): “{Late check-in | Early check-out | Half day | Absent} on {date} · −{days} day. {Reason, e.g. Late by 20m · 4th this month}. Deducted from {type} leave / Taken as loss of pay. If the record is wrong, raise a dispute.”
- Edited time (in-app to L1, L2, Admin / HR): “{Name} marked their check-in for {date} as {set time}, but checked in at {recorded time}.”
- Dispute: “Attendance dispute to review: {Name} disputed their check-in/out for {date}.” to the approver; “Attendance dispute approved / rejected / needs your update” to the employee. Email copies to “Also email these people”. Final email wording from product.

## 9. Tests to write

- Statuses for a day shift: on time, late (grace edge), left early (early grace edge), half day, absent only after shift end + grace, yet to check in, missing check-out, with first / second half leave.
- Night shift 10 PM–6 AM: check-in 9:50 PM, check-in 1 AM counts to last night (late), check-out next morning, weekly off by shift start date, absent only next morning.
- Rule change mid-month applies from the next working day; shift change effective-dated; attendance off from tomorrow then on again: no absences or deductions in the gap.
- Deductions: every N per month, same-day larger only vs all, leave order, leave runs out (loss of pay vs negative), previous leave year, reversal by dispute and by leave.
- Auto check-out time after shift end (incl. night shift), no overtime suggestion; reminder once per shift; deduction notice once.
- Disputes: window, no full-day leave, weekly off allowed, edit restarts at Level 1, extra approval threshold, give-back on approval.
- Bulk upload validation incl. before joining / after last working day.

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
