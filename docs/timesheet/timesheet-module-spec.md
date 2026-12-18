# Timesheet module: build spec

Everything the Timesheet module needs, in one place. Prototype: docs/prototypes/timesheet-prototype.html (open each page and its Developer notes). Attendance is already built; this module reuses its attendance records, breaks, locations and approval engine.

## 0. Design language (ESS, Dec 2026)

- Follow the design team’s ESS files (Peko_ESS.html, Peko_Timesheet.html). The prototype’s last CSS layer (“Peko ESS design language”) applies it to every screen in this module.
- Tokens: page and cards #FFFFFF; soft fill #F7F7F7; ink #111111 / #344054; muted #6B7280; faint #A0A4AB; hairline #EAEAEA; red #DF4242 (hover #E65959, soft #FDEDED, text #C93535); green #12A150 / #E8F7EE; amber #B5650B / #FEF4E6. Font “Helvetica Neue”, Helvetica, Arial; body 14.5px.
- Shell: 68px white top bar with a hairline; 248px sidebar under it, items 44px tall with 14px corners, the current one red-soft with red text; count badges are red pills.
- Cards: white, 1px #EAEAEA border, 28px corners, 26px padding, no shadow; card titles 16.5px semibold. Stat tiles are one KPI strip: a single card split into equal columns with hairline dividers, numbers 26px semibold (2-up on tablet and phone).
- Buttons: 42px tall, 14px corners, 14.5px medium. Primary = red fill; secondary = white with a 1px #D9D9D9 inset line; ghost = no line; small = 34px / 11px corners. Approve buttons are primary red. Links are red text, underlined on hover.
- Status chips: 24px pills with a 6px dot in the text colour (grey, green, amber, red, blue). Page tabs: underlined, 15px medium, red 2px line under the current one. Sub-tabs and two-to-four-way choices: pill filters (white with a hairline; selected = red border, red-soft fill, red text).
- Tables: full width inside the card, soft #F7F7F7 header with 12.5px muted labels, 14px cell padding, 26px at the card edges, #F0F0F0 row lines, no line under the last row.
- Fields: 42px, 12px corners, #E4E4E0 border; focus is neutral (grey border + soft ring) so red only ever means a problem. Switches turn red when on.
- Dialogs: 24px corners. Side sheets float 10px in from the edge with 28px corners (bottom sheet on phones). Notices: soft-coloured blocks with 16px corners, no border.

## 1. How a company can work

- Attendance only: no timesheets. Example: XYZ (shift 9 AM – 6 PM, 1h lunch) checks in 9:00 AM and out 5:00 PM. Nothing to log.
- Timesheet only, start and end time: XYZ logs 9:00–12:00 “Project Peko” (Office, 12301 · 00001), 12:00–1:30 “Project Zoho”, 1:30–2:30 “Lunch” (BREAK), and so on until 6:00. Target = the shift (9h, lunch included).
- Timesheet only, hours only: the same day as 3h, 1.5h, 1h … with no times. Target 9h.
- Attendance + timesheet: check-in 9:00, check-out 6:00 → 9h to log. With start and end times every minute between 9:00 and 6:00 must be covered (a first task at 9:30 or a last task ending 5:50 is flagged “Not logged: 5:50–6:00 PM (10m)”). With hours only, the total must reach 9h. Start / End break creates the 1:30–2:30 (or 1h) Break row automatically.
- Neither: nothing.

## 2. ESS (employee)

The page is the 3-month calendar with the workspace under it: day cards (left), the day timeline (middle), the entry panel (right). Design reference: the “Combined” option (5) of the timesheet redesign.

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

## 3. Payroll settings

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

## 4. Manager and Payroll views

### ESS → My team → Team timesheets → To approve

What the manager has to approve, sorted: clean ones in one tap, the rest with the reason, and late timesheets to chase.

**Layout**

- Header line: “5 waiting for you · 1 late, not submitted”.
- Left: “Ready to approve · n” (ticked by default, untick to skip, Review per row, footer “Approve n timesheets”); “Not submitted yet · n” (past weeks with due days not sent: name, week, days late, “sent back”, time still to log, Remind; Remind all).
- Right: “Needs a look · n”: one block per week with up to 3 reasons (+n more), Review, Ask for update (sends it back with a required note), Approve / Approve change.
- Approval off: the right card says so; the left only shows Not submitted yet.

**Review side panel**

- Opens from Review: Logged / Difference / Project codes tiles, a bar per day with a dashed line for the hours needed (red = 1h+ short, orange = 1h+ over, purple = leave), “Worth a look” list (or “Nothing to check”).
- Footer: Full timesheet (or See changes for a change → the existing review modal), Ask for update, Approve and next (opens the next waiting one). A change touching a processed payroll month can’t be approved.

**Rules**

- Shared by My team → Team timesheets and Payroll → Timesheet: the same components with a different set of people (direct reports vs everyone) and a different queue (Level 1 / endorser items for the manager, Level 2 and HR-level items for Payroll).
- The check (tsCheck) per week: a day 1h+ short (past days), a day 1h+ over or overtime suggested and not requested, 30m+ logged outside check-in / check-out (attendance + timesheet), and a change after approval. No flags = clean.
- Remind sends the employee an in-app notice + email “Please submit your timesheet … (2h 30m still to log)”. Ask for update on a waiting week = send back (status Update requested, note in history, employee notified).

### ESS → My team → Team timesheets → Team timesheets

Every direct report’s week at a glance, with the action that fits each person.

**Layout**

- Week picker (defaults to last week). Buttons: “Remind n not submitted”, “Approve n clean”.
- Table: name (opens the person’s full timesheet, any week), one cell per day coloured on target / 1h+ over ▲ / 1h+ short ▼ / leave / off (click opens that day), Week total “of needed”, Status chip + a note (Clean, the first reason, “2h 30m to log · 5 days late”, “With Priya Nair”), Action.
- Action: waiting for you → Review (+ Approve when clean); late → Remind; any other past week → Ask for update (a note to the employee, kept in the week’s history, without changing the status).

**Rules**

- Shared by My team → Team timesheets and Payroll → Timesheet: the same components with a different set of people (direct reports vs everyone) and a different queue (Level 1 / endorser items for the manager, Level 2 and HR-level items for Payroll).
- The check (tsCheck) per week: a day 1h+ short (past days), a day 1h+ over or overtime suggested and not requested, 30m+ logged outside check-in / check-out (attendance + timesheet), and a change after approval. No flags = clean.

### ESS → My team → Team timesheets → Reports

Timesheet reports for the manager’s team.

**By person**

- Month (this and two before). Tiles: Hours logged of needed so far · Overtime logged · People (n with short days).
- Table: Team member · Logged · Needed · Difference · Short days (1h+) · Overtime · Most time on (project code + name) · Weeks approved (n of past weeks in the month).

**By project and sub code**

- The Payroll “Hours by project” report limited to the team: month, By project / By sub code, All logged / Approved only, People breakdown per row.

### Payroll → Timesheet

Admin / HR view of every timesheet: what to sort out before payroll, the whole company’s weeks, reports, and final approvals.

**Sub-tabs**

- To sort out (default): the manager “To approve” screen for everyone, at Payroll’s level: Ready to approve (Level 2 / HR-level items that are clean), Needs a look, Not submitted yet (everyone, Remind / Remind all), and “Stuck with a manager” (weeks waiting 2+ days with a manager or endorser, grouped by that person, oldest first, Nudge sends one notice listing them).
- Overview: unchanged (readiness banner, counts, department table).
- All timesheets: the manager’s board for everyone, with a department filter and search; names and days open the full timesheet; Review / Approve for items waiting for Payroll, Remind for late weeks, Ask for update for the rest.
- Reports: By person (with Department column and filter) and By project and sub code (the former Hours by project tab).
- Requests: unchanged.
- The old Details and Hours by project tabs are hidden (their content moved to All timesheets and Reports).

**Timesheet rules**

- Hours shown use the same counting as ESS (time covered once, lunch per the setting). Approvers only ever see complete periods, because short ones can’t be submitted. Entries show project and sub codes.
- Submissions and changes after submission arrive in the same Requests list and approval inbox (one flow); a change shows “What changed”. With daily or monthly frequency the item covers the days sent so far.

## 5. Timesheet engine (backend rules)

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

## 6. Data model

- Entry: { id, empId, date, start|null, end|null, startNext, endNext, mins, desc, project|null, sub|null, loc, client|null }. Hours-only entries have start/end null.
- Week (storage and approval unit, whatever the frequency): { status: draft | submitted | with_endorser | with_payroll | approved | rejected, entries by date, approved snapshot, baseline (set when edited after sending; a resubmission with a baseline is a change), upTo (last day sent, daily / monthly frequency), route (always timesheet), history, dirty dates, shortNoted }.
- Settings, dated (tsHist [{ to: Sunday, rules }]): tsEntry, tsOverlap, tsRule (day | week), tsHrsFrom (shift | fixed), tsFixedMin, tsWeekMode (perday | total), tsWeekMin, tsDayMinOn, tsDayMinMin, lunchIncl, breakMin. Immediate: projectsOn, projReq, subOn, breaksOn, tsFreq (daily | weekly | monthly), tsAuto, submitDay, submitTime, tsApprSubmit, tsApprChange (fallback: old tsApproval), tsWindow (days back, default 30, 0 = no limit), remDue, remDueTime, remLate, remLateDays, remAppr, remApprDays; extraApproval.timesheet { on, who } (no condition); emailCc.timesheet { on, people[4] }. Week start comes from the payroll cycle (not a timesheet setting).
- Week extra fields: sentAt (date last sent, for approver reminders), lx (endorser while with_endorser). Reminder log: remSent { key: date } so each reminder goes once per step.
- Projects: [{ code (unique, also vs non-project codes), name, archived, subs: [{ code (unique within the project), name }] }]. Non-project codes: [{ code, name }] (BREAK, ADMIN, TRAINING by default).
- Break rows are not stored as entries: they come from the attendance record’s breaks (description saved on the break).

## 7. Endpoints (suggested)

- GET /timesheet/week?emp=&ws= (entries + system rows + target, logged, gaps, short) · POST/PUT/DELETE /timesheet/entries (validate against the week’s rules: mode, overlap, project/sub, location).
- POST /timesheet/submit { emp, date } → submits the period containing date per tsFreq (day / week / month); 422 with the short list when short; response says whether it went for approval or was approved straight away. Auto-submit job runs at submitDay / submitTime (weekly), every working day (daily) or the last day of the month (monthly), skips short periods and notifies once.
- GET/PUT /settings/timesheet (dated keys snapshot to tsHist; approvals for submissions and changes use the one timesheet approval set-up) · GET/POST/PUT /settings/projects (+ /:code/subs, archive) · GET/PUT /settings/non-project-codes · PUT /settings/breaks.
- GET /timesheet/reports/project-hours?month=&by=project|sub&dept=&approved= → rows { project, name, sub, subName, mins, entries, people: [{ empId, mins }] } + totals (all, on projects, non-project / no code).
- Reminder job (every few minutes): due-today, late and approver reminders per the settings; emails + in-app. Submit / resubmit sends the “Timesheet submitted / changed” email.
- GET /timesheet/review?scope=team|all → waiting items with tsCheck flags; GET /timesheet/late?scope=…; GET /timesheet/stuck (HR); POST /timesheet/weeks/:emp/:ws/send-back { note }; POST /timesheet/weeks/:emp/:ws/ask-update { note }; POST /timesheet/remind { emp, ws }; POST /timesheet/nudge { approver }.
- GET /timesheet/reports/people?month=&dept=&scope= → logged, needed, short days, overtime, top code, weeks approved per person.
- GET /timesheet/export?from=&to= · POST /timesheet/upload (validate → review → commit) with the Sub code column.

## 8. Tests to write

- Start/end mode: overlap blocked when off, allowed when on, union counts once (9–12 + 11:30–5 = 8h).
- Hours-only mode: times hidden, totals by hours; break rows show as hours.
- Targets: timesheet only shift vs fixed; lunch included vs not included (with and without recorded breaks); attendance + timesheet check-in to check-out; missing check-out; half-day leave; weekly off worked.
- Gaps: first task late, last task early, gap mid-day; none when hours-only.
- Short/over: daily vs weekly rule; short blocks every submit path and auto-submit; over allowed and feeds overtime.
- Review queue: tsCheck flags (1h+ short / over, overtime not requested, 30m+ outside check-in/out, change after approval); clean weeks only in Ready to approve; Approve n approves each with the reviewer’s name; Approve and next walks the queue.
- Ask for update: on a waiting week sends it back (rejected + note); on any other past week sends a note and adds a history line without changing status. Remind / Nudge send one notice each.
- Same components for manager (direct reports, Level 1 / endorser items) and Payroll (everyone, Level 2 / HR items, Stuck with a manager grouping).
- Week rule: per-day × working days (9h × 5 = 45h); fixed total 58h (57h blocked, 58h passes); minimum each day 8h (60h week with a 7h day blocked); a part week or single day gets 58 ÷ 5 per working day.
- Frequency: daily submits one day (w.upTo set), later days stay editable; monthly submits every week in the month up to the last due day; weekly unchanged. Auto-submit for each.
- Approval switches: submit on / change off → changes go straight to approved with history; both off → submissions approved straight away; both on → changes go through the same Level 1 / Level 2 as submissions.
- Extra approval: on → every timesheet goes Level 1 → endorser → Level 2; skipped when the endorser is Level 1 or the employee; no size condition.
- Emails: submit and change email the current approver (or the manager when approval is off) plus the chosen people; the employee never gets their own copy.
- Reminders: due today only on the period’s last working day and only if not submitted; late every N days until submitted; approvers grouped, every N days; nothing twice for the same step.
- How far back: entries, edits, deletes and upload rows older than tsWindow days are refused for the employee (0 = no limit); managers / HR unaffected.
- Project hours report: by project and by project + sub code; approved-only filter; department filter; breaks and leave excluded.
- Week start: with a Sunday payroll week, week ranges, week rule, weekly submission, dated rules and calendars all run Sunday–Saturday.
- Workspace: clicking a gap or empty time pre-fills the entry times (15-minute snap); clicking a block edits it; overlapping blocks side by side.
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
