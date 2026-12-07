# Attendance module: build plan

PROTOTYPE-SETUP. Sources: `docs/attendance/attendance-module-spec.md` (the spec), `docs/attendance/changes-since-leave.md`,
`docs/dev-notes/dev-notes.json` (per-page notes and "Build it with Claude" prompts) and
`docs/prototypes/attendance-prototype.html` (look, wording and the reference rule functions). Decisions made along the
way are logged in `docs/progress.md`.

## 1. Where attendance lives today

All of it is the prototype mock backend (MSW) plus the React screens; "the server" below means `src/prototype`.

| Area | Today | Files |
|---|---|---|
| Rules | One pure module: `deriveDay` (statuses), overtime, breaks, day window, approval trail (`startTrail`, `decide`, `restartTrail`) | `src/prototype/rules/attendance.ts` |
| Leave-side rules used by attendance | late-deduction allocation (`allocateLateDeductions`), endorsement (`needsEndorsement`, `withEndorsement`) | `src/prototype/rules/leave.ts` |
| Store | Records `atsAttendance` (one per employee per check-in day), corrections, settings (`atsSettings`, one object, `updatedAt` only) | `src/prototype/mocks/store/atsStore.ts`, `atsEss.ts`, `atsTeam.ts`, `atsAdmin.ts`, `atsHome.ts` |
| Endpoints | `GET/PUT settings`, `overview`, `home`, `attendance`, `check-in` … `corrections`, `team/*`, `payroll/admin/*` | `src/prototype/mocks/handlers/ats.ts`, client in `src/domains/attendanceTimesheet/api.ts` |
| Old Payroll endpoints | Daily log / Monthly summary / Shift schedule read a copy built by `atsLegacy.ts` (`attendance-record/*`) | `handlers/timeAndSettings.ts`, `store/atsLegacy.ts` |
| ESS Overview | `AttendancePunch` card (check in/out, breaks, carried session), Recent days, notifications | `overview/EssOverviewPage.tsx`, `OvAttendanceCard.tsx`, `OvStatusTable.tsx`, `OvNotifications.tsx` |
| ESS Attendance | Month calendar, totals, corrections list, late notes | `ess/AttendanceTab.tsx`, `AttendanceCalendar.tsx`, `DayDetailDrawer.tsx`, `CorrectionsList.tsx`, `components/CorrectionModal.tsx` |
| My team | Approvals · Team today · Team attendance · Team timesheets · Leave calendar · Team reimbursements; member page = timesheets | `team/MyTeamPage.tsx`, `TeamToday.tsx`, `TeamAttendanceGrid.tsx`, `MemberTimesheetPage.tsx`, `TeamApprovalsInbox.tsx` |
| Payroll → Attendance | Old Daily Log / Monthly Summary / Holidays / Shift Schedule tabs + new Requests tab, bulk upload | `dashboard/Payroll/pages/Timesheet.tsx`, `payroll/admin/AttendanceUploadModal.tsx`, `AdminRequestsList.tsx` |
| Payroll settings | Tab 10 "Attendance, timesheet & overtime" (`AtsSettingsTab section="ato"`): mode, shift, grace, half day, weekly off, filing, projects, overtime minimum, late deduction, approvals | `payroll/AtsSettingsTab.tsx`, `pages/OrganizationSettings.tsx` |
| Payroll cycle | Working days form, not persisted, no shift times, not read by the attendance store | `components/organizationSettings/PayrollCycleDetails.tsx` |
| Shift per employee | `MockEmployee.workSchedule` (unused by the seed) else the company shift in settings; no history | `atsStore.scheduleOf` / `settingsFor` |

Gaps against the spec: one `mode` instead of two switches + overtime switch; no dated on/off; no rule history; no
night shifts; no auto check-out; no edited times; deductions are late-only; corrections instead of disputes (no window,
no edit-and-restart, no extra approval or email copies for attendance); no settings change log; no shift history.

## 2. Data model changes

Settings (`AtsSettings`, all new fields optional on read and filled in by `getSettings` migrations):

- `attendanceOn`, `timesheetOn`, `overtimeOn` (switches). `mode` stays, **derived** from the two switches on every
  save (`modeOf(att, ts)`), so every existing `mode` reader keeps working. Migration: from the stored `mode`.
- `attOffFrom: string | null` and `attOffRanges: { from, to | null }[]`. Helpers `attOn(s)`, `tsOn(s)`, `otOn(s)`,
  `attTrackedOn(s, date)`.
- Rules (effective-dated): `graceMinutes`, `halfDayThresholdMinutes`, `attDeductions` { late, early, half, absent:
  { on, every?, days, as: 'leave' | 'lop', grace? (early) }, runOut: 'lop' | 'negative', sameDay: 'larger' | 'all' },
  `leavePolicy.lateOrder`. `ruleHist: { to, rules, at }[]`; `ruleSetOn(settings, date)` returns the rules in force.
  Migration: `lateDeductionDays` → `attDeductions.late`.
- `punchEdit: { in: boolean; out: boolean }` (default off / on), `autoOut: { on, at }` (off, 23:59), `attWindowDays`
  (30, 0 = no limit), `locations: { id, name, on, ask }[]` (Office, WFH, Client site · ask).
- Approvals per type: existing `level1` / `level2` + `extraApproval[type]` { on, when: 'always' | 'over', threshold,
  by: 'head' | person } + `emailCc[type]` { on, people[4] }. Leave keeps `leaveEndorsement` / `leaveEmailCc` (mapped
  into the same shape on read, so one engine serves all types).
- `settingsLog: { at, key, before, after, by }[]` in its own collection (one entry per key per minute; `by` = Admin /
  HR or System).

Shifts: `shiftHist` per employee `{ from, shift: { start, end }, weeklyOff }[]` in its own collection, defaulting to the
company work days and shift ("payroll cycle settings"). `shiftOf(emp, date)` picks the entry in force; an end at or
before the start ends the next day. The company default (today `settings.shift` / `weeklyOff`) moves out of the
Attendance tab into Payroll settings → Payroll cycle → "Work days and shifts" (effective-dated). See Decision D1.

Attendance record (`AttendanceRecord`, additive): `inDays` (0/1), `inEdited`, `outEdited`, `auto`, `audit[]`
{ at, by, field, before, after, why }, `source` gains `'dispute'` (old `'correction'` read as dispute) and `uploadFile`.
The record key stays employee + shift day (the date the shift starts).

Disputes: the existing `AttendanceCorrection` collection is the dispute store (renamed in the UI, type `attendance`);
gains `recorded` (= `current`), edit-and-restart (delete + recreate, both logged), endorsement step and email copies.

Derived, never stored: statuses, deductions (`attEvents` → `attDeductions`), payable days. Stored only to notify
once: `dedSeen`, `remindedOut`. Notifications go to the existing in-app inbox / email log.

## 3. Rules to implement as tested functions (`src/prototype/rules/attendanceEngine.ts`)

Pure functions taking explicit inputs (settings, shift, record, leave, today, now):

1. **Switches**: `modeOf`, `attOn`, `tsOn`, `otOn`, `attTrackedOn(date)`, `turnAttendanceOff(today)` (→ `attOffFrom` =
   tomorrow), `applyAttOff(today)` (job: opens a range), `turnAttendanceOn(today)` (closes the range or cancels a
   scheduled switch-off).
2. **Effective dating**: `nextWorkingDay`, `snapshotRules(settings, today)` (one snapshot per day, keeps the original),
   `ruleSetOn(settings, date)`, `shiftOf(hist, date)`, `isNightShift`, `shiftWindow` (start/end minutes from the shift
   day).
3. **Sessions & night shifts**: `checkInDay` (after-midnight check-in counts toward last night's shift), `activeDay`,
   `openSessionBefore`, `missingCheckOut`, `workedMinutes` (missing = 0).
4. **Statuses** `dayStatus`: present · late · left-early · half-day · absent · on-leave · holiday · weekly-off ·
   worked-off-day · missing-check-out · not-checked-in · not-on-ess · none; first/second-half leave moves the start /
   end to mid-shift; absent only after shift end + grace (night shift: next morning); employment dates; attendance off.
5. **Deductions**: `attEvents(month)` → `attDeductions` (every N per month, same-day larger/all) → `allocate` (leave
   order, run-out LOP / negative, previous leave year) with automatic reversal by dispute / leave.
6. **Edits**: `validateEditedCheckIn` (earlier only, not after now), `validateEditedCheckOut` (date shift day…today,
   after check-in and any break start, not after now), `forgottenCheckOutDefault`.
7. **Auto check-out**: `autoOutAt(shift, record, at)` (first time the set time comes round after the shift end).
8. **Disputes**: `disputeWindowOk`, `canDispute(day)` (no full-day leave; off days allowed), `disputeSize` (minutes
   changed; a missing time = always big), endorsement resolution, `restartDispute`.
9. **Jobs**: `attendanceJobs(state, now)` → auto check-outs, missing check-out reminders (1 h after shift end, once),
   deduction notices (once), attendance-off on its date.
10. **Monthly summary**: `monthSummary` (working days, present, late, left early, missing, auto, half, absent, leave,
    holidays, worked off, leave deducted, LOP, payable days).
11. **Settings log**: `settingsDiff(before, after)` → log entries; `mergeLogEntry` (one per key per minute).

Tests (`__tests__/attendanceEngine.test.ts` and friends) follow spec §9: day shift, night shift 10 PM–6 AM, half-day
leave, rule change mid-month, shift change, attendance off then on, deductions (every N, same day, order, run-out,
previous year, reversal), auto check-out, reminders once, disputes, upload employment dates.

The existing `deriveDay` / `overtimeMinutes` callers move to the engine; `deriveDay` stays as a thin wrapper until no
screen uses it.

## 4. Endpoints (mock, `handlers/ats.ts`)

Kept: `check-in`, `check-out`, `check-out/previous`, `breaks/*`, `attendance`, `team/*`, `payroll/admin/requests/*`,
`settings`. Changed / new:

- `POST check-in { at?, location, client? }` → shift day, night-shift rule, edit permission, `inEdited`, notify.
- `POST check-out { at?, date? }` → order / window checks, `outEdited`, notify. Break start/end idempotent.
- `GET attendance/team?month=` (codes + totals), `GET attendance/day?date=&dept=`, `GET attendance/summary?month=&dept=`,
  `GET attendance/:emp/:date` (record + audit), `GET attendance/shifts`.
- `POST disputes`, `PUT disputes/:id` (replace and restart); decisions via the shared approvals endpoints.
- `GET attendance/export?kind=&from=&to=&emp[]=`; `POST payroll/admin/attendance/upload` (+ employment-date checks).
- `GET/PUT settings` (switches, rules with history, locations, editing, auto check-out, window, approvals),
  `GET settings/log?tab=`, `GET/PUT work-schedule` (company shift + per-employee history).
- Jobs run on every store read (`runAttendanceJobs(mode, now)`), like the prototype's minute timer.

Payroll → Attendance's old `attendance-record/*` endpoints are replaced by the new ones for Daily log / Monthly
summary / Shift schedule.

## 5. Existing data → new model

- `mode` → `attendanceOn` / `timesheetOn`; `overtimeOn` = true. `mode` is still written (derived).
- `lateDeductionDays` → `attDeductions.late` (0 → off); early off; half day and absent on (LOP) per the spec defaults.
  `ruleHist` starts empty, so every existing day uses today's rules — the seeded demo stays as it was.
- `settings.shift` / `weeklyOff` + `MockEmployee.workSchedule` → one `shiftHist` entry per employee from the earliest
  date. The seed gives departments their prototype shifts (Engineering 9:30–6:30, Sales 10–7, Operations 8–5).
- Records: no change needed (`outDays` already exists; missing fields default). `source: 'correction'` reads as dispute.
- Corrections → disputes (same collection, same ids); pending ones keep their resolved approvers.
- Notifications: existing inbox.

## 6. Screens to build or change (build order)

1. **Payroll settings** — split tab 10 into Attendance · Timesheet · Overtime tabs (keys `pay:settings:att` /
   `:ts` / `:ot`): switches with dated off, working day rules with history banner, deductions table, locations,
   editing, auto check-out, how far back, approvals + extra approval + email copies (generic per type), change log on
   every tab. Work days and shifts info panel; the editable company shift moves to Payroll cycle.
2. **Engine** (section 3) wired into the store: every status, total and deduction comes from it.
3. **ESS Overview** — attendance card (3-row grid, double-click guard, check-in / check-out popup with edit time,
   location, night-shift note, forgotten check-out with date), Last 10 working days with Action column, Needs your
   action items.
4. **ESS Attendance** — new layout, calendar chips, My attendance table, disputes (raise / edit / window), notes panel,
   download my attendance; "correction" → "dispute" everywhere.
5. **My team** — tab order, Team today grid / list, member summary page, Team attendance codes + totals + download,
   approvals (dispute card with recorded vs requested, endorsement).
6. **Payroll → Attendance** — Daily log, Monthly summary (calendar / table), Holidays (shared list), Shift schedule
   (read-only, effective-dated), Requests; upload employment checks; dashboard tile when off.
7. **Payroll settings → Timesheet / Overtime** approval set-up (extra approval, email copies, change log).

Each step: its page's "Build it with Claude" prompt, small commits, type-check + lint + tests, notes kept in step.

## 7. Decisions taken up front (details in `docs/progress.md`)

- **D1 Shifts.** The live Payroll cycle form has no shift times and isn't persisted, so the prototype store keeps the
  "payroll cycle" work schedule: company default + per-employee effective-dated history. HR edits the company shift
  in Payroll cycle → Work days and shifts; per-employee changes are demo controls (as in the prototype). Attendance
  settings only show it.
- **D2 One engine module.** New rules go in `rules/attendanceEngine.ts`; `rules/attendance.ts` keeps timesheet /
  approvals helpers. Leave's late-deduction allocation is generalised there and Leave calls it.
- **D3 `mode` kept and derived**, so the ~100 existing `mode` readers don't change at once.
- **D4 Disputes reuse the corrections collection** (no data migration, ids stable).
- **D5 Jobs run on read** in the mock (no timers needed in tests; `now` is injectable).
