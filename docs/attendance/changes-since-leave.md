# Attendance hand-off: what changed since the Leave hand-off

Use with attendance-module-spec.md. Everything below is in the new prototype (docs/prototypes/attendance-prototype.html).

## Screens
- ESS Overview: attendance card rebuilt (3-row button grid, double-click protection). Check-in / check-out popup redesigned: hero time with an Edit time link, facts strip (shift, checked in, time at work), Working from option cards on check-in and check-out (check-out defaults to the current location and logs a change), check-in and check-out locations shown under the times in the day side panel, manager day view and HR record, and as two new columns in the daily download, night-shift handling, forgotten check-out with a date. Last 10 working days: Action column (View / Raise dispute / Edit dispute), leave rows show NA.
- ESS Attendance: new layout (Today · totals · Notes / calendar · My disputes / My attendance), “Request correction” renamed to “Raise dispute”, My attendance table has an Action column with “Raise a dispute”, and the calendar and the table open the same day details side panel (Cancel · Raise a dispute), disputes editable until final approval, Download my attendance, Left early and Missing check-out statuses.
- My team: tab order Team today · Approvals · Team attendance · Team timesheets · Leave calendar · Team reimbursements. Team today cards with Grid / List. New team member summary page. Team attendance reuses HR’s Monthly summary (Calendar / Table views) for the team, codes E / M / auto dot, Late · Early · Missing totals, Download attendance report for whole team / one / chosen employees.
- Payroll → Attendance: tabs Daily log · Monthly summary · Holidays · Shift schedule · Requests. “Download attendance report” button. Daily log status filter is a multi-select dropdown (new reusable MultiSelect), calendar / table summary with new columns, holidays shared with Leave, read-only shift schedule, upload checks employment dates, tile stays when attendance is off.
- Payroll → Employees: shift read-only (from payroll cycle settings, “Change shift” removed), Offboarded employees section.
- Payroll settings: tabs Attendance · Timesheet · Overtime · Leave · Reimbursements · ESS settings. “How Acme tracks time” replaced by Attendance and Timesheet switches; new Overtime switch. Approvals, Extra approval and Also email these people for attendance, timesheets and overtime. Work locations, editing switches, auto check-out, how far back, attendance deductions with an ordered list of leave types to deduct from (↑ / ↓, add, remove). No “Work days and shifts” card. Settings change log on every tab.

## Rules
- Attendance engine (statuses, night shifts, effective-dated shifts and rules, deductions, jobs, notifications): see attendance-module-spec.md §5.
- Approval engine now has an optional extra endorsement step and email copies for every request type; timesheet weeks gain the status with_endorser.
- Terminology: “correction” → “dispute” everywhere in the UI (request type label “Attendance dispute”).

## Prototype functions not used any more (kept, awaiting review before deletion)
- doIn0, doOut0, doPrevOut (old check-in / check-out handlers).
- Developer note key pay:settings:ato (old combined settings tab) is marked “replaced”.
