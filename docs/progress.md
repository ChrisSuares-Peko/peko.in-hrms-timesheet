# Progress — Timesheet module

PROTOTYPE-SETUP. Run log. Sources: `docs/timesheet/timesheet-module-spec.md`, `docs/dev-notes/dev-notes.json` and
`docs/prototypes/timesheet-prototype.html`. Plan: `docs/timesheet/plan.md`. If a run stops, continue from the first
step that isn't **done**. The Attendance run's log is below (and in git history).

## Steps

1. Plan (`docs/timesheet/plan.md`) — done
2. Payroll settings → Timesheet (dated rules, Breaks switch, migration, change log) — done (`56e94e9`)
3. Payroll settings → Projects tab — done (`71983b3`)
4. Timesheet engine (targets, logged, gaps, short / over, week rule) — done (`c130945`)
5. ESS entry form and day lines — done (`2e5da0b`, `9926267`)
6. Submit blocking (manual and auto-submit) — done (`38f568e`)
7. Break rows from attendance — done (`c1b45a7`)
8. Upload / download — done (`495a764`)
9. Overview timesheet card — done (`b7e470c`)
10. Manager and Payroll views — done (`0b33090`)
11. Docs update (Project codes page, "sub codes") — done

### Update (17 Dec 2026): workspace, week rules, submission frequency, approval switches

Source: docs commit `8f8661e`; plan section 7. Steps:

1. Engine: week rule (per-day / fixed total / daily minimum), approval switches, auto-submit switch + tests — done
   (`2d1f2d8`)
2. Payroll settings → Timesheet: Hours to log as numbered steps + "In short:", Submission panel, Approval switches
   — done (`f4827ad`)
3. Submitting with the switches (approval off allowed), the Submit day / week / month popup — done (`22b2678`)
4. ESS workspace: day cards, timeline, entry panel, Timeline / List, submit block — done (`22b2678`)
5. Overview card (same popup) and status lines with approval off — done (`22b2678`); Manager / Payroll views
   unchanged (one flow already: submissions and changes share the route and the inbox; "What changed" stays)
6. Docs: API notes, this log — done

Checks: type-check clean; ESLint clean on every changed file (`--max-warnings 0`); `yarn build:windows` passes; `src/prototype` +
`src/domains/attendanceTimesheet`: 673 pass, 4 fail — the same 4 fail on `8f8661e` without this run's changes
(T25). Browser (headless Chrome 1440 and 375, dev server): the workspace renders under the calendar and Notices; Mon
14 shows 5 blocks (project colours, Break grey, the attendance band with "In 9:20 AM" / "Out 8:05 PM"); clicking a
block opens "Edit entry"; clicking empty time pre-fills 8:30–9:30 PM; the expanded card shows check-in / out,
location and "+1h 45m overtime · request it"; Submit week → "Submit the week of 14–20 Dec? 3 days · 30h 37m logged.
It goes to Arjun Mehta for approval."; a week with an entry missing its times → "Some entries need more details";
settings: Across the week → A fixed total → Minimum each day gives "In short: Each week needs 45h in total. Every
working day needs at least 8h. …", the chip "Partial · changes only" and the "applies from Monday 21 Dec" banner;
375px: columns stack, no horizontal overflow. No new console errors (the remaining ones are pre-existing: the
sidebar's `stringLabel`, external fonts, antd deprecations).

Re-run of the kickoff (17 Dec 2026, same docs as `8f8661e`): nothing left to build. The kickoff's test list is covered
(entry mode, overlaps on / off, lunch, per-day × working days, fixed total, daily minimum, daily / weekly / monthly
submission, approval submit / change / both / none, timesheet only vs both, missing check-out, half-day leave) in
`rules/__tests__/timesheetEngine|timesheetFiling|timesheetImportProjects` and `mocks/store/__tests__/atsTimesheet*`.
The Team timesheets and Payroll notes match T19 / T24. Type-check clean; 673 pass, the same 4 fail (T25).

### Update part 2 (17 Dec 2026): extra approval, emails, reminders, how far back, hours by project, week start

Source: the docs commit `7cde509`; plan section 8. Steps:

1. Extra approval (Level 1 → With endorser → Level 2, no condition) — done
2. Email notifications on submit / resubmit — done
3. How far back (`tsWindow`) — done
4. Reminders — done
5. Hours by project — done
6. Week start from the payroll cycle — done
7. Docs: API notes, this log — done

### Update 18 Dec 2026: manager / HR review screens and reports, ESS design language

Source: the docs commit `b73db81`; plan section 9. Part A items 1–5 were already built (section above, T26–T31).

1. Review rules (`rules/timesheetReview.ts`: tsCheck, cells, stuck, wording) + tests — done (`9dad41b`)
2. Server: review queue, board, Approve n, Remind, Ask for update, Nudge, people report, team project hours; send back
   notifies — done (`22df745`)
3. My team → Team timesheets (To approve, review side panel with Approve and next, board, Reports) — done (`a3eb743`)
4. Payroll → Timesheet (To sort out, Overview, All timesheets, Reports, Requests) — done (`2067c06`)
5. Docs: API notes, dev-notes keys, this log — done
6. Part B: tokens and shared components (theme, shell, cards, KPI strip, buttons, chips, tabs, pill filters, tables,
   fields, switches, dialogs, side sheets) — done (`d823d16`)
7. Part B: screens at desktop / tablet / phone (Leave, Attendance, Timesheet; ESS, My team, Payroll, settings) — done
   (`f7fbd28`); checked in Chrome at 1440, 1024 and 375 against the prototype
8. Part B docs: `docs/design/peko-design-language.md` rewritten for the ESS values; this log — done

Tests for Part A: `rules/__tests__/timesheetReview.test.ts` (flags, cells, outside time, stuck, wording),
`mocks/store/__tests__/atsTimesheetReview.test.ts` (queue, Approve n, Approve and next, send back vs ask for update,
late + Remind, stuck + Nudge, manager vs HR scope, the board with a Sunday week, reports),
`review/__tests__/TsReviewSheet.test.tsx` (Approve and next, a change that can't be approved); the Sunday week start,
how-far-back and reminders-once-per-step tests are from part 2 (`atsTimesheetWeekStart`, `atsTimesheetWindow`,
`atsTimesheetReminders`). Baseline on 18 Dec: 2 date-dependent failures that also fail without these changes —
`ats.test.ts` "my team: ask for update › leave" (its leave dates fall on a weekend today) and `atsLeaveModule.test.ts`
"probation" (T25's list moves with the date). `ats.test.ts` "overview home › needs your action" can time out (5s) when
the whole suite runs at once; it passes alone, with and without these changes.

Snapshot and visual tests for Part B (each change on purpose):
- No snapshot or screenshot test covered Leave, Attendance or Timesheet before Part B, so none was updated. The
  snapshot tests in the repo (invoice, legal, corporate cards, reports) don't render the Peko scope; they pass or
  fail exactly as before (`src/domains/dashboard/corporateCards`, `src/domains/employee`, `src/components`: 76
  failures before Part B and 76 after, all in hooks and API mocks unrelated to the look).
- New: `src/components/peko/__tests__/essDesignLanguage.test.tsx` pins the design values (red #DF4242 / #E65959 /
  #FDEDED / #C93535, hairline, soft fill, green, amber, 42px / 14px controls, 28px flat cards, 24px dialogs, Helvetica
  Neue, neutral focus ring, the chip pairs) and the shared pieces (KpiStrip columns, StatusTag tone). A future change
  to the look has to change this test too.
- Existing UI tests that read text, roles or `data-*` hooks (`TsReviewSheet.test.tsx` and the Attendance / Leave
  component tests) pass unchanged: Part B changed classes and tokens only.

## Decisions

- **T1 Filing frequency stays.** The prototype is weekly only, but daily / monthly filing exists and the notes keep
  "filing period" (Submit sends every period in the view). Dated rules are per Monday–Sunday week whatever the period;
  "Across the week" checks each Monday–Sunday week inside a period.
- **T2 Field names.** Entries keep `projectCode` (the spec's `project`) and gain `subCode` (`sub`); `breakMinutes` is the
  spec's `breakMin`. `timesheetFiling.fields` / `projectCodes` stay as derived values for older readers.
- **T3 Baseline.** Before this run 560 tests pass and 2 fail (date-dependent, Leave / Attendance): `ats.test.ts` "late
  day" and `atsRouting.test.ts` "sick leave proof". They are not touched by this run.
  Final checks: type-check clean; lint clean on every changed file (`--max-warnings 0`); `yarn build:windows`
  passes; `src/prototype` + `src/domains/attendanceTimesheet`: 640 pass, the same 2 fail. The app-wide run
  (`src/domains`) has 355 failing tests in 156 files outside this module (for example "No `useAppDispatch` export on
  the `@src/hooks/store` mock"). None of them cover a file this run changed; they are left alone. Not checked in a
  browser (no browser in this session).
- **T4 Codes not in the lists.** Codes already on entries but missing from the project list are not added as
  archived projects. Editing such an entry keeps its code (the check only rejects a *new* unknown or archived code).
- **T5 Older callers.** A body with only `timesheetFiling.fields` sets `tsEntry` / `projectsOn` straight away, with no
  dated snapshot. The new Timesheet tab always sends the new keys.
- **T6 Project codes in body / query.** Codes may contain "/", so the Projects endpoints take them in the body or query,
  never in the path.
- **T7 Projects tab saves straight away.** No Save / Discard: each add, rename (on blur / Enter), archive, restore or
  remove is saved and logged as it happens, under its own change-log key.
- **T8 Breaks switch.** One setting shown on both the Attendance and Timesheet tabs, logged under 'breaks' (shown in
  both logs). When it's off, Start break is hidden and refused by the server, but End break still shows while a break is
  running. Unsaved dated-rule changes also show the "applies from Monday" banner.
- **T9 Engine in the store.** `timesheetDay` takes its target, logged time, gaps and due flag from the engine, under the
  rules of the day's week (`tsRulesOn`). An open session carried from an earlier day isn't a missing check-out: its
  target waits for the check-out. Timesheet-only overtime is logged time (no leave rows, and no BREAK entries while
  lunch isn't included) over the day's target.
- **T10 Entries follow their week.** The server checks an entry with its week's entry mode and "Overlapping times"
  (overlaps off: another task can't overlap it; breaks, leave and holiday rows never can) and the project settings as
  they are now (`checkEntryProject`). A code typed while project codes are off isn't saved; an entry keeps the code it
  had. The older store tests (`ats.test.ts`) add tasks over the seed's, so they run with overlaps on.
- **T11 Form.** The week view gives each day its fields and rules, the period its project settings, and the attendance
  day its check-in place. The form shows the grouped Project dropdown ("12301 · Project Peko"; "(archived)" only on an
  entry that has it) and a Sub-project dropdown; an overlap note turns red and blocks saving when overlaps are off.
  Older callers with no project settings keep the free code box.
- **T12 Submitting.** The server refuses a short period with 422 ("Log the missing time to submit: Mon 14 Dec — 30m not
  logged; …"). There is one submit endpoint; the view's Submit calls it once per period, so every path is covered.
  The screens get the short list in the review (`PeriodReview.short`): `submissionPrompt` then gives 'issues' → 'short'
  → nothing. The overlap, gap and unlogged acknowledgements are no longer asked for (overlaps are settled when an entry
  is saved). Older callers without the short list keep them. Auto-submit skips a short period, lists it in
  `skipped`, sets `shortNoted` and sends one in-app notice ("Timesheet not submitted", opens the Timesheet tab on the
  first short day). The week card shows "X not logged yet. A week can't be submitted until its hours are logged."
  in place of the overlap and gap warnings.
- **T13 Break rows.** Shown only with attendance + timesheet and Breaks on (`timesheetBreaksOn`). With Breaks off,
  breaks recorded earlier aren't shown, don't block entries and aren't downloaded. Hours-only weeks show
  "Break · 1h" with no times.
- **T14 Files.** The template and the download keep their columns. The Project code cell reads "12301 / 00005" when
  there is a sub-project (spaces around the slash, since codes may contain "/"). Upload also reads an optional
  "Sub-project code" column (it wins over the cell). Rows follow their date's week (entry mode; overlaps refused only
  when off) and the project settings (`checkEntryProject`; a downloaded row keeps its entry's archived project). Codes
  are downloaded while project codes are on, optional too. The template's example code is the first active project
  (and its first sub-project).
- **T15 Manager and Payroll views.** They share the manager frame (`ManagerTimesheetFrame` → day / week views →
  `ManagerEntryRow`), so codes read "12301 · 00005" with the names on hover there, and each day uses its own fields.
  Hours on team grids and Payroll come from `timesheetDay`, so they're counted the same way. Manager and Payroll edits
  go through the same `checkEntry` as the employee's.
- **T16 Project codes page (docs update).** The prototype and spec moved the codes from a Projects tab to a page
  opened with "View project codes" in the Timesheet tab, shown whether codes are on or off. The Projects tab is gone.
  The page replaces the Timesheet tab's content; the settings form stays mounted (hidden) so unsaved changes aren't
  lost, and the notes panel follows (`pay:settings:proj` while the page shows). "Used in" counts every saved entry
  once (current, approved and the reviewers' baseline), per project, per project + sub code and per non-project code.
  Remove shows only at 0, and the server refuses it otherwise (projects: "Archive it instead"; sub codes and
  non-project codes: "In use"). Edit changes the name only. "Sub-project" is now "Sub code" everywhere (form, settings,
  messages, the file column "Sub code"). Upload still reads the older "Sub-project code" headers. The API keeps its
  paths and function names (`settings/projects/subs`, `addSubProject`).

Update run (17 Dec 2026):

- **T17 Storage stays per filing period.** The spec keeps weeks as the storage unit with `w.upTo`; this code base
  already stores one record per day, week or month (T1), which gives the same behaviour: a daily submission is that
  day's record (later days have their own drafts and stay editable), a monthly one is the month's record. No `upTo`.
  The submit endpoint keeps its path (`weeks/:periodStart/submit`); the popup sends the selected day's period.
- **T18 Week rule, working days.** With "A fixed total" each working day in the set gets `tsWeekMin ÷ 5`; "Minimum
  each day" checks working days only. Weekly offs are never working days (a worked weekend adds its time, not its
  target). Weekday holidays and full-day leave count as working days, as in the prototype (their rows fill the
  shift), so in a 58h week a holiday still needs its 11h 36m share and the holiday row covers 9h of it. Worth a
  product check; changing it is one line in `weekTarget`. The weekly-total input allows up to 168h.
- **T19 Approval off still submits.** Submit and auto-submit exist whenever timesheets are on; a submission that needs
  no approval is `APPROVED` straight away with the reason in `decision.comment` and the history ("No approval
  needed." / "Changes don’t need approval."). A change = a period edited after it was sent (`editedAfter` or a
  baseline). `timesheetApproval.enabled` stays as "either switch on" for every older reader (payroll blockers, team
  views, day states). An older body with only `timesheetApproval.enabled` sets both switches (and auto-submit when the
  old switch changed, since auto-submit used to run only with it on).
- **T20 Auto-submit.** Its own switch (`tsAuto`, unset → the old approval switch). Daily runs on working days (the
  company's weekly offs) and sends every due day up to today (today once checked out, or in timesheet-only mode),
  so a Saturday's day goes on Monday. Weekly and monthly unchanged. History: "Auto-submitted Friday / for the day /
  for the month at 11:00 PM".
- **T21 Workspace.** The calendar and the Notices panel stay as they were; the Day / Week / Month view bar is gone
  (the workspace is always a Monday–Sunday week, `useTimesheetNav({ weekOnly })`). Submit sends the selected day's
  filing period. Hours-only weeks open in List view. The side panel uses the compact entry form. Copy previous day
  copies the day before's own entries (not breaks or leave) one at a time and stops at the first one the server
  refuses (e.g. an overlap). "Logged X of Y" in the submit block counts due days (a fixed weekly total counts its
  share). The line under Submit is "Log 2h more to submit" (the least time that clears every short item) or the
  auto-submit text.
- **T22 Missing check-out (T9 kept).** The spec says a missing check-out uses the shift until fixed. An earlier day
  that is still open (status "Check-out missing") keeps a target of 0 until checked out, as T9 and the Overview's
  tests decided ("still checked in from an earlier day: counted once checked out"). A closed day with no check-out
  uses the shift (tested in the engine). Left for a product decision.
- **T23 Popup order.** Entries missing details ("Some entries need more details") come before short ("Log the missing
  time to submit"), as the server checks them first.
- **T24 Statuses with approval off.** Day cards show the period status only while approval is on. The Notices chip
  reads "Submitted · no approval", the Overview chip "Week: Submitted (no approval)".
- **T25 Pre-existing failures.** Four store tests fail on `8f8661e` too and are date / clock dependent: `ats.test.ts`
  "flows › 1. resubmit…" (the seed puts sick leave on the test's day), `atsLeaveModule.test.ts` "probation" (0.5 day
  of Sick left), `atsPunch.test.ts` "forgotten check-out" and "night shift" (depend on the time of day). Not touched.

- **T26 Timesheet extra approval.** No condition (the stored `when` / `threshold` are ignored for timesheets and the
  card no longer shows them). The endorser is fixed on the period when it's submitted (`route.lx`, like Level 1 and
  2), so a settings change doesn't move a period already in flight. Status `WITH_ENDORSER` ("With endorser"); the
  endorser approves or asks for an update from My team → Approvals (the same screens as Level 1). The Level 1
  decision stays as `managerDecision`; the endorser's approval is "Endorsed, sent to …" in the history. With no
  Level 1 (the CEO) the period starts with the endorser. Payroll's overview counts "With endorser" under "With
  managers".

- **T27 Timesheet emails.** Sent from one place (`sendWeek`) for a manual submit, a resubmit and auto-submit. The
  target is the step the period now waits at (a person, or Admin / HR for a team step); approved straight away → the
  reporting manager (Admin / HR with no manager). Every recipient gets the in-app notice and the email (the copies are
  marked `copy` in the email log); the employee is never one of them, and nobody gets two. Moving on to the next step
  (Level 1 → endorser → Level 2) sends no new email: the spec asks for one on submit / resubmit only. Notices to a
  person open My team → Approvals; to Admin / HR they have no link yet (no Payroll notification link exists for
  timesheets). The card reads "Email notifications" on the Timesheet tab and stays when both approval switches are off.

- **T28 How far back.** `tsWindow` (default 30, 0 = no limit) counts calendar days back from today; future days are
  never limited. The server checks the entry's date (and, on an edit, both the old and the new date) before anything
  else, so an old day gets "Time can only be logged or changed for the last 30 days. Contact HR to change this day."
  rather than a field error. Upload rows get "Older than 30 days: can’t be changed" after the payroll-lock check. The
  week view marks those days `locked` with that reason and `windowLocked`, so the screens (entry panel, list view,
  timeline, Overview card) keep using `locked`; a period whose days are only past the window can still be submitted.
  Managers and HR have no entry-editing endpoints in this code base, so "not limited" needs no code. Break
  descriptions (on the attendance record) aren't limited.

- **T29 Reminders.** A job (`runTimesheetReminders`) run on read at most every 5 minutes (the prototype's "every few
  minutes", like auto-submit) and from "Run reminders now (demo)" (`POST demo/run-timesheet-reminders`). Sent keys
  are kept in `atsReminders` (the spec's `remSent`). "Owed" = a working day (employed, not a weekly off, holiday or
  full-day leave) up to today whose filing period is a draft or sent back. Before the deadline: on the period's last
  working day once the reminder time has passed (the prototype sends whenever it runs; the server waits for the
  time). Late: periods that ended N, 2N, … days ago (looking back 45 days), skipped once the whole period is past the
  how-far-back window (0 = no limit). Approvers: counted from `sentAt` (set on submit and at each step), so a period
  that moves to the endorser or Level 2 starts again; one notice per approver (Admin / HR for a team step). Every
  reminder is an in-app notice with an email. The Approvers row shows only while approval is on, and the job skips
  approver reminders with approval off.

- **T30 Hours by project.** `GET payroll/admin/timesheet/project-hours?month=&by=project|sub&department=&approved=true`
  (`adminProjectHours`). Counts each entry's own minutes (timed or hours only) from the month's first day up to
  today; breaks and leave rows are never entries. "Approved only" = entries in periods whose status is Approved (a
  period edited after approval is a draft again, so its entries drop out until it's re-approved). Rows: "No project
  code" for entries without one; BREAK / ADMIN / TRAINING … are "non-project"; archived projects are included and
  marked. Bar colours are a stable colour per project code (the report doesn't depend on the settings' order).

- **T31 Week start from the payroll cycle.** The payroll cycle mock has no week-start field, so the first weekday is
  stored as `weekStart` (0 = Sunday … 6 = Saturday, default 1 = Monday) in the company settings and set from Demo
  controls → "Payroll cycle: weeks start on" (the settings PUT with `weekStart`; the change log shows the day). Every
  week calculation reads one value in `rules/attendance.ts` (`weekStartOf`, `weekdayOrder`, `weekSpanText`): the
  server sets it on every settings read, the client from `weekStartDay` in the week view and from the settings
  response. That covers week ranges, the across-the-week rule, dated rule changes ("from next week" = the next first
  weekday), weekly submission, the auto-submit day and the Timesheet / My team calendars. A change regroups drafts
  like a frequency change; submitted, approved and sent-back periods keep their dates, and the new weeks are clipped
  around them (so the week after a change can be shorter). Attendance and Leave calendars stay Monday-first: the
  update names only timesheet weeks. Tests: a Sunday week (rules and store).

- **T32 The review check (tsCheck).** As the spec: a past day 1h+ short; a day 1h+ over, or overtime suggested and not
  requested (that replaces "over"); 30m+ of timed entries outside check-in / check-out (attendance + timesheet, once
  checked out); changed after approval. One change from the prototype: overtime is flagged only at 1h+ too — the seed
  has 11–16 minute overtime suggestions on ordinary days, and the same "small differences are noise" bar applies.
  "Changed after approval" is only a period edited after it was approved; one edited while it was with someone shows
  "See changes" but isn't flagged. Requested overtime = any request for the date that isn't cancelled.
- **T33 Late weeks.** The last five payroll-cycle weeks before this one; a day counts when it's a working day before
  today, its period is Draft or Sent back and has ended (so with monthly filing the current month's weeks aren't late
  yet), and it's inside the how-far-back window. "Days late" counts from the week's last day; "to log" is the target
  minus logged on those days.
- **T34 Who sees what.** Manager: the people are their direct reports (board, late, reports, Remind and the note-type
  Ask for update are refused for anyone else, 403); the queue is everything waiting for them — Level 1, the endorser
  step or a named Level 2 — even for someone outside the team (it's theirs to decide). Admin / HR: everyone still
  employed; the queue is what waits with a team (Level 2, or a team at Level 1). People who left are not listed.
- **T35 Ask for update, one endpoint.** `…/:employeeId/:weekStart/ask-update { note }`: waiting for the viewer → send
  back (as before); any other week that has started → a note to the employee (notice + email) and a history line
  `UPDATE_REQUESTED` ("Asked for an update (note)"), status unchanged. A note is required.
- **T36 Send back notifies.** Sending a timesheet back (any level, any endpoint) now sends the employee "Timesheet sent
  back" (in-app + email) with the note; before, they only saw the status.
- **T37 Approve n.** `…/approve { items }` approves each with the normal approval (recorded with the reviewer's name)
  and lists what failed and why. A change touching a processed payroll month is refused there (the existing single
  approve endpoints are unchanged; in practice it can't happen, as a month is only processed once every period in it is
  approved and processed days can't be edited).
- **T38 Stuck and Nudge.** Admin / HR only: periods with a manager or endorser (Submitted / With endorser, waiting with
  a person) for 2+ days, counted from `sentAt` (else submitted / last history); grouped by that person, oldest first.
  Nudge = one in-app notice + email listing them, link My team → Approvals.
- **T39 "With Payroll" on the team grid.** The week status combining a week's periods treated With Payroll as Approved;
  it now shows With Payroll (the board's chip uses it).
- **T40 The board.** Defaults to last week; can't go past this week. Ask for update is offered on weeks before this one
  that aren't waiting for you and aren't late. Names open the existing review drawer (full timesheet) at that week,
  days at that day. Department filter and search (name or employee ID) for Admin / HR only.
- **T41 Retired.** Payroll → Timesheet Details and Hours by project are removed; `?view=details` opens All timesheets
  and `?view=projects` Reports; "See who" on the Overview banner opens To sort out. The old week grid component
  (`team/TeamTimesheets.tsx`) and its client calls are removed; its endpoints (`team/timesheets/week|month`,
  `payroll/admin/timesheet/week|month`) stay, documented, for older callers.
- **T42 Sub-tabs.** My team → Team timesheets: To approve (n) · Team timesheets · Reports, as a segmented control (the
  pill filter after Part B), kept in `?sub=`; opens on To approve while something waits. Dev-notes keys
  `ess:team:teamts:approve|board|reports` and `pay:timesheet:sort|board|reports` (→ `pay:timesheet`).
- **T43 One theme layer, new values.** Part B changes the values in the existing layer (`pekoTokens.ts`, `PekoScope`,
  `peko.css`, the ESS aliases) instead of adding a second theme, so every screen inside `PekoScope` moves together —
  that includes the Payroll dashboard, Overtime, Reimbursements and Employees pages, which share the scope. The global
  Payroll theme (`antd.config.tsx`, #FF3A3A) is left alone for the rest of the platform.
- **T44 App shell.** The shell is the platform's own (`DashboardLayout`, `Sidebar`), shared by every page, so it changes
  everywhere rather than switching size between pages: 248px sidebar (was 270), 68px top bar and logo row, the ESS nav
  item style. On phones and tablets the existing hamburger drawer stays (same nav styles) instead of the prototype's
  top strip: same content, no new navigation behaviour.
- **T45 Body size.** antd's base font stays 14px (the prototype body is 14.5px): fractional base sizes make antd's
  computed line heights uneven. Tabs 15px, nav 14px, table headers 12.5px, pill filters 13.5px follow the prototype.
- **T46 Side sheets.** Every drawer in scope floats (10px in, 28px corners) through `peko-drawer`; right-hand drawers
  become full-width 92% sheets anchored to the bottom at ≤575px (they still slide in from the right — placement is
  behaviour, not look). The review sheet already opens from the bottom on phones.
- **T47 Disabled buttons.** antd's own disabled look (grey fill) is kept instead of the prototype's 40% opacity: both
  together made Check in / Start break nearly invisible.
- **T48 Request cards.** Requests waiting for you no longer get a red border (with every card red it said nothing);
  waiting cards are white, the rest soft grey. Avatars are red-soft with red text, as in the prototype.
- **T49 Inner blocks and notes.** Bordered blocks inside cards (day cards, summaries, toolbars, leave balance cards)
  take 20px corners, soft notes 14px, table cards and top-level cards 28px — the prototype's `.tsd` / `.hl-sum` /
  `.panel` values. Status colours in calendars, the board and the day bars are unchanged (board "ok" bars use the ESS
  blue #2F6FED, as the prototype does).
- **T50 Section tabs with an action on phones.** Kept as they were (tabs scroll behind "…", action on the right): moving
  the action to its own row with CSS broke antd's tab overflow measuring.
- **T51 Demo toggle.** The prototype's Dummy / Empty control keeps a compact 28px segmented track (not the 34px pill
  filters) so it fits a 375px screen.

---

# Earlier run — Attendance module

PROTOTYPE-SETUP. Run log. Sources: `docs/attendance/attendance-module-spec.md`, `docs/attendance/changes-since-leave.md`,
`docs/dev-notes/dev-notes.json` and `docs/prototypes/attendance-prototype.html`. Plan: `docs/attendance/plan.md`. If a
run stops, continue from the first step that isn't **done**. The Leave run's log is below (and in git history).

## Steps

1. Plan (`docs/attendance/plan.md`) — done
2. Payroll settings → Attendance (switches, rules with history, deductions, locations, editing, auto check-out, how far
   back, approvals + extra approval + email copies, change log) — done (`d3f2acd`, tests `95b29d7`)
3. Attendance engine (statuses, night shifts, effective-dated shifts and rules, deductions, jobs) — done (`4d89fab`, `478c021`)
4. ESS Overview attendance card and popup — done (`7b2cc25`, `60d8811`, `c9dc5fb`)
5. ESS Attendance page and disputes — done (`60d8811`, `3bfd4b7` and the tracking-start fix after it)
6. My team (Team today, member summary, Team attendance, approvals) — done (`c8fb05a`, `d7d6d5b`)
7. Payroll → Attendance (daily log, monthly summary, holidays, shift schedule, requests, upload, downloads) — done (`942f6bf`, `7ca120a`)
8. Payroll settings → Timesheet / Overtime approval set-up — settings done in step 2; overtime extra approval wired (`7a37b1a`); see Open items

## Decisions

D1–D5: see `docs/attendance/plan.md` §7.

Step 2 (Payroll settings):
- **D6 Save, not instant.** Each tab has Save settings / Discard changes like the other settings tabs (the prototype
  saves on every click). The Attendance switch is part of the form: saving it off schedules the switch-off for
  tomorrow ("Turns off from … once you save"); saving it on again before then cancels it.
- **D7 Each tab sends only its own fields**, so tabs never undo each other; the server keeps every other value.
- **D8 Older callers.** A body with only `mode` (old clients, older tests) still sets both switches straight away; a
  body with `lateDeductionDays` still sets the late row. `mode` and `lateDeductionDays` are always written, derived.
- **D9 Rule history.** Any change to grace, half-day limit, the deductions table or the deduct-from order snapshots
  the old rules up to the day before the next company working day (company weekly offs + public holidays). A second
  change the same day keeps the first snapshot.
- **D10 Change log.** Server-side diff of named settings only (labels in `SETTING_LABEL`); one entry per setting per
  person per minute; `by` = "Admin / HR" (the prototype has one HR persona) or "System" (attendance off on its date).
  Stored in its own collection (`ats-settings-log`), last 300.
- **D11 Company shift.** The old tab's shift / weekly off / break fields: break moves to Timesheet → Timesheet hours;
  shift and weekly offs move to Payroll cycle → Work days and shifts in step 3 (until then they keep their saved
  values).
- **D12 Old tab code.** `AtsSettingsTab section="ato"` is no longer mounted; it stays until step 8 removes it with the
  rest of the old settings code.
- **D13 Date-dependent store tests** (failing before this run, 1–7 Dec): leave dates now skip public holidays, and
  the month-start cases accept last week's pending weeks as blockers. Faking the clock was tried and broke more.

Step 3 (engine):
- **D14 Statuses in `deriveDay`.** The existing day function gained the new rules (night shifts, missing check-out,
  left early, not on ESS, blank for not employed / attendance off, absent only after shift end + grace) instead of
  a second status function, so every screen and test keeps one source. Late wins over left early ("Late · left
  early"); half-day leave has no Half day status (as before).
- **D15 Absent timing.** Today with no check-in is "Yet to check in" until the shift end + grace, then Absent (before:
  Absent only from the next day). Past days with no check-in and attendance tracked are Absent as before.
- **D16 Deductions = one list.** `LateDeduction` (the leave view's `lateDeductions`) now holds every attendance
  deduction with its `kind`, minutes and count in the month; the leave year allocates them (leave in its day's
  order; run out: loss of pay or a negative balance on the first type, without a limit). Absences only count from
  the first check-in recorded in Peko (tracking start) and the joining date. The Overview notification and ledger
  wording follow the kind ("Absent on Mon 7 Dec · −1 day").
- **D17 Previous leave year.** A deduction is allocated in the leave year of its day (each year's balances are worked
  out separately), so a day in last year comes off last year's balance.
- **D18 Not on ESS.** The mock has no ESS-access flag per employee yet: everyone is on ESS. `deriveDay` supports it
  (`essActive: false` → "Not on ESS", never absent) for when the Employees screen adds it.
- **D19 Jobs run on requests** (the MSW handler wrapper), at most once a minute per data set; tests call
  `runAttendanceJobs(mode, true)`. The first run takes the deductions that already exist as notified.
- **D20 Notifications.** New in-app store (`ats-inbox`, to an employee id or 'HR') with an email log for the ones that
  also email. Screens show them from step 4 on.
- **D21 Work schedule.** Payroll settings → Payroll Cycle → "Work days and shifts" (company shift, employees' own
  shifts, from a date ≥ today, upcoming changes removable). The seeded demo keeps the 9:30–6:30 company shift for
  everyone (the timesheet scenarios depend on it); night shifts are set up from this card.

Step 4 (ESS Overview):
- **D22 Check-in / check-out stay errors on a repeat.** The UI disables every button while a request or its popup is
  open; the server still refuses a second check-in for the same shift (existing behaviour). Break start / end are
  idempotent (a repeat is ignored), as the spec asks.
- **D23 Locations at check-in in every attendance mode.** The popup's "Working from" uses the company's work locations
  (custom ones too: `WorkLocation` accepts any id). The location bar after check-in stays an Attendance-only mode
  feature, as before.
- **D24 Disputes pulled forward.** The table's Raise / Edit dispute needed the dispute rules, so they were built in
  step 4 (window, full-day leave, edit = delete + new request at Level 1, extra approval, notifications). Each day
  carries `disputeBlock` so screens use the server's rule.
- **D25 Payroll month lock kept.** The spec says there's no month lock; the existing lock (processed months are read-
  only) is a Payroll / Timesheet rule, so it stays until the Timesheet module.
- **D26 In-app notifications on the Overview** show as an "Updates" group (latest 5) under Needs your action.

Step 5 (ESS Attendance):
- **D27 Tracking start per employee.** "No absences before tracking started (the first check-in recorded)": the seed
  has one older record that made the company-wide first check-in weeks earlier than everyone else's, so everyone had
  weeks of absences. Tracking starts at each employee's own first check-in instead.
- **D28 One download for everyone.** `AttendanceDownloadModal` + `atsAttendanceExport` serve the employee (themself),
  My team and Payroll (people picker when given). Excel via exceljs, CSV if that fails.
- **D29 Totals.** The nine tiles are now Present · Late · Left early · Half day · Absent · Missing check-out · On leave
  · Holidays · Worked (with overtime); Break time moved out (it's in each day's Breaks column).

Step 7 (Payroll → Attendance):
- **D33 New tabs, old ones retired.** Daily log, Monthly summary and Shift schedule are new components on new
  endpoints (the old ones read `atsLegacy`'s copy). Holidays is Leave's public holiday list (`SharedHolidaysTab`). The
  old tab components under `dashboard/Payroll/components/timesheet/` are no longer rendered.
- **D34 No direct marking.** Mark Attendance and Add Holiday are gone from the page: HR changes attendance only through
  disputes and the bulk upload (the spec's rule); holidays are edited in the shared list.
- **D35 Upload template** gains the Employee name column; a file without it still reads (told apart by the header).
- **D36 Off but reachable.** The page (route gate) and its dashboard tile stay when attendance was on before.

Step 8 (Timesheet / Overtime approval set-up):
- The Timesheet and Overtime tabs (switches, approvals, extra approval, email copies, change log) were built in step 2.
- The overtime extra approval now adds the endorser after Level 1 for longer overtime.

Round 2 (updated prototype, spec and developer notes — `0bed227`):
- Settings (`dfe0135`): "Order of leave deductions" is a numbered list (↑ / ↓, Remove — one always stays, "+ Add a
  leave type"); rules `moveInOrder` / `removeFromOrder` / `addToOrder` / `addableToOrder`. The engine already took
  any number of types. No "Work days and shifts" card: it's in the Working day rules tooltip.
- Labels (`50ca49c`): My team tabs Team today · Approvals · Team attendance · Team timesheets · Leave calendar · Team
  reimbursements; "Download attendance report" (Payroll and My team); the inbox filter reads "Attendance disputes".
- Daily log (`684940f`): the Status filter is the new reusable `components/peko/MultiSelect` (rules in
  `rules/multiSelect.ts`: button text, match any ticked status, toggle order) with chips and "{n} of {total} employees".
- Team attendance (`f5df776`): Payroll's `MonthlySummary` with loaders for the team (`GET team/attendance/month`,
  `GET team/attendance/record/:id/:date`, team members only), no department filter, Legend tooltip on the calendar.
- ESS Attendance (`ec93143`): the day details panel rebuilt (440px; tiles, Breaks / Location / Overtime / Leave rows,
  each deduction as an amber note, Cancel · Raise a dispute with the reason above the footer); the table's Action
  column has "Raise a dispute". Rules `dayDisputeBlock`, `deductionIfDisputed`; days carry every deduction
  (`deductions`).
- Popup (`f365dad`): hero time with Edit time, facts strip, Working from cards on check-in and check-out; check-out
  defaults to the current location (`today.currentLocation`, `forgotten.location`) and a change is added to the
  timeline and the audit trail ("Location at check-out", rule `checkOutLocationChange`).
- **D37 Team day record.** A cell in Team attendance opens the same day record as HR's (times, breaks, locations,
  disputes, audit trail), served only for the manager's own team.
- **D38 A table row opens the last day.** The prototype says a Table row "opens that person's month"; both pages open
  that person's latest day record (the calendar view is one click away). Revisit if a per-person month page is wanted.
- **D39 Today can't be disputed** from the panel or the table (the spec's list of reasons); the Overview's Last 10
  working days keeps its own rule (outside the window only).
- **D40 Disputes are cancelled / edited from My disputes**: the panel no longer has "Cancel request".

VERIFY (round 2, Chrome 1440): forgotten check-out popup (banner, Edit time pre-filled, facts, location cards,
"Check out at 6:30 PM"); day panel for a missing check-out says "You're still checked in for this day. Check out
first."; My team tab order; Team attendance calendar / table with Legend and download; Daily log "Status: Late,
Absent" → chips and "2 of 21 employees"; settings order list. No page errors (console warnings are the existing antd
deprecations and offline fonts).

Locations on check-in and check-out (`3b5ec74` docs, `310a1e2`, `02062a1`):
- Both popups already had "Working from" cards (round 2): check-in defaults to Office, check-out (also forgotten and
  edited check-outs) to the current location with its client name; "Ask for a name" is required.
- Check-out now saves `outLocation` on the record (the one picked, else the current one). Rules: `checkInLocationOf`
  (first timeline entry), `checkOutLocationOf` (saved, else — old records — the last timeline entry), `placeText`
  ("Client site · Acme Retail"). Days carry `inLocationText` / `outLocationText`.
- Shown under the Check in / Check out tiles in the day panel (the Location row only when the day had more than one),
  as "9:31 AM · Office" in HR's day record (Daily log → View, also My team → Team attendance) and the team member's
  day, and as "Check-in location" / "Check-out location" columns in the daily download.
- **D41 `client`, not `clientName`.** `outLocation` is `{ location, client? }`, the same shape as the timeline entries.
- **D42 Imported and auto check-outs** have no saved check-out location; they read the last timeline entry.

VERIFY (locations, Chrome 1440): forgotten check-out defaults to Office, WFH picked → panel "Office" / "WFH", HR
record "9:31 AM · Office" / "6:30 PM · WFH", audit "Location at check-out · Office → WFH"; check-in at Client site
without a name is blocked ("Add the name for Client site."); its check-out defaults to Client site with "Acme Retail".
No page errors.

## Open items (for the Timesheet and Overtime modules)

- ~~**Timesheet extra approval**~~ — closed by the Timesheet update part 2 (T26): periods go Level 1 → With endorser
  → Level 2. Timesheet emails: see T27. **Email copies for overtime** stay open (they belong with the Overtime
  approval engine).
- **Payroll month lock**: the spec says there's no month lock; processed months are still read-only (a Payroll /
  Timesheet rule, D25).
- **Not on ESS** (ESS access off / not onboarded): supported by the engine, no per-employee flag in the mock yet (D18).
- **Clean-up**: `AtsSettingsTab section="ato"`, the old Payroll attendance tab components and `atsLegacy`'s attendance
  endpoints are unused and can be removed in a clean-up commit.
- **Full test suite**: 367 tests outside this module (Corporate Travel, Gift Cards, employee dashboard, …) were
  failing before this run started and are unchanged; the attendance / timesheet / prototype suites (547) pass.

VERIFY (step 7, Chrome 1440): Payroll → Attendance → Daily log lists 21 people with working filters and counts
(Present 17 · Late 2 · Absent 3 · On leave 1), edited / still-in check-outs and View. No page errors.
Production build passes (`yarn build:windows`).

Step 6 (My team):
- **D30 Member summary on the existing member page.** `<base>/my-team/members/:id` already had the attendance tiles and
  the timesheets; it gained the contact line, the month's days, and the Holidays · Overtime · Reimbursements lists
  (one new endpoint) rather than becoming a new page.
- **D31 Team today's status chip** is worked out on the screen from the row (checked out, present · late, …) — the day
  status stays the engine's.
- **D32 Endorsement in the inbox.** The extra approval step is a person step on the trail, so it already lands in the
  endorser's My team → Approvals (same as leave).

VERIFY (step 5, Chrome 1440): the Attendance tab shows Today · December totals · Notes / calendar (Missing on Fri 4
Dec, worked weekly off Sat 5, Absent today) · My disputes (the seeded pending one) / My attendance (shift, Missing,
breaks, hours, status, Dispute). Notes newest first. No page errors.

VERIFY (step 4, Chrome 1440, dev server): ESS - Employee Overview renders the 3-row grid with the forgotten-shift
warning and "Check out from Fri, 4 Dec"; the popup shows the banner, the shift line and the check-out pre-filled with
the shift end on its day; Last 10 working days shows Missing check-out, Left early, a worked weekly off, Absent today
after the shift end, Timesheet status and the pinned Action column; Payroll settings → Attendance renders every panel
(approvals, extra approval, email copies). No page errors (only antd deprecation warnings that were there before).

VERIFY (step 2): type-check, lint (changed files), unit tests (`attendanceSettings.test.ts` 15) and the attendance /
prototype suites (490) pass. Browser check of the three tabs is folded into the step 4 check.

---

# Earlier run — Leave module

PROTOTYPE-SETUP. Run log. Sources: `docs/dev-notes/dev-notes.json` (the notes) and
`docs/prototypes/leave-prototype.html` (the panel's look and behaviour). If a run stops, continue from the first step
that isn't **done**. The previous run (Leave module updates + module-grouped notes panel, `c34e05f`–`9b91229`) is
finished and pushed; its log is in git history (`git show 9b91229:docs/progress.md`).

## Leave: "Shorten notice period" and Overview without "On probation" — done

Spec: `docs/dev-notes/dev-notes.json` → pay:settings:leave:types (3 · When an employee leaves) and pay:leave:overview.

Decisions:
1. **Name**: "Bring last working day forward" → "Shorten notice period" in the drawer, the View popup and the ESS
   leaving banner. The stored value stays `prepone` / `BRING_FORWARD` (no migration).
2. **The date**: `shortenedLastDay` takes the unused days off the exit date per the type's "Count leave in"; working
   days land on the working day before the days taken off; calendar days may land on a weekly off. Several types apply
   in turn; a half day left over doesn't move it. Shown as `exit.lastDay`; the exit date set by HR isn't changed (F&F
   is a later module). Older "employee's choice" settlements don't move the date.
3. **Tooltip** on the "Shorten notice period" option with the example (Fri 18 Dec, 5 days → Fri 11 / Sun 13 Dec).
4. **Overview**: the "On probation" card is gone (four cards; `onProbation` stays in the API, unused by this page).

Checks: type-check and lint pass; new tests `shortenNotice.test.ts` (4) and updated `settlementText.test.ts` pass.
18 tests in `src/prototype/mocks/store/__tests__` (ats.test.ts and two others: timesheet/seed scenarios) fail on the
untouched tree too (date-dependent, today 1 Dec 2026), not changed by this run.

## Leave email copies: "Also email these people" — done

Spec: `docs/dev-notes/dev-notes.json` → pay:settings:leave:approvals → "Also email these people", guide.shared → email
rules (Copies). Payroll settings → Leave → Approvals, under "Extra approval for longer leave".

Migrations: `leaveEmailCc` is new on the settings (off, no one chosen, when missing).

Decisions:
1. **Saved with the approvals form** (Save settings / Discard changes), like the extra approval card; not on its own.
2. **Off keeps the choices**: the four dropdowns stay in the form (hidden) when the switch is off, so turning it back on
   shows the same people; the summary reads "Off: only the approver at each level gets the email."
3. **Lists**: Managers = anyone with direct reports, and the CEO (no manager); HR and Admin = the HR department minus
   anyone already under Managers, so nobody appears twice. Picked people are disabled in the other dropdowns; the
   server also drops a repeat or an unknown id.
4. **No double email**: a copied person who is also an approver at that level (e.g. an HR person at the Admin / HR
   level) gets the approver email only; the employee is never copied on their own request.
5. **Same email**: copies use the same template as that level's approvers (`{approver_name}` = the copied person's name,
   `{request_link}` the same link) and are logged with `copy: true`. Product's wording can say "for your information" if
   needed; the template file is the one place.
6. **Once**: copies go out in the same send as the approvers for that request, round and step, so they're never
   repeated either.

VERIFY (Chrome, 1440): off by default with the dropdowns hidden; on → "No one selected yet."; Person 1 Manish (Managers),
Person 2 Farah (HR and Admin); both disabled in Person 3; summary "2 people get a copy: Manish Patel, Farah Khan.";
saved { on: true, people: [Manish, Farah, –, –] }; turned off and saved → choices kept. Tests (4): off by default, copies
at every level (one email each, not twice for an approver, not to the employee), repeats dropped and off keeps choices,
the two lists.

## Leave email notifications at every approval level — done

Spec: `docs/dev-notes/dev-notes.json` → guide.shared → "Email notifications for leave applications". API notes:
`docs/api/leave.md` → "Leave email notifications".

| Step | Status |
|---|---|
| Triggers: submit → first level not skipped; approve → next level (endorsement included); resubmit → Level 1 | done |
| Every leave-type request: leave (half days, per-event, maternity, LOP), cancellation, change, comp off | done |
| One template per trigger with the placeholders, in one file | done |
| Once per level per request; a log of every send; a failed email never blocks | done |
| `{request_link}` opens the request (My team → Approvals / Payroll → Leave → Requests) | done |

Decisions:
1. **One place for the wording**: `src/prototype/rules/leaveEmailTemplates.ts`, three templates (submitted, next_level,
   resubmitted), each subject + body marked "[Wording from product]". Unknown placeholders are left visible so a typo
   shows up.
2. **Extra placeholder `{request_type}`** (Leave request / Leave cancellation / Leave change / Comp off request): the
   four request types share the three templates, and the given list had no way to tell them apart.
3. **How triggers fire**: the request collections got a change hook (`onChange`, prev and next); the email module
   watches the four leave-family collections and only looks at requests whose approval trail changed in that write. So
   every path (ESS, My team, Payroll, HR) is covered in one place, seeded data never sends, and a listener can't throw
   into the write.
4. **Once per level**: key = kind + id + round + step index, where round = the number of "Updated / Edited and
   resubmitted" events. A key already in the log is skipped, so re-renders, retries and unrelated saves send nothing.
5. **Edits count as resubmits**: an employee editing an open request restarts it at Level 1 (existing behaviour), so
   Level 1 gets the `resubmitted` email for the new version.
6. **Team approvers**: every team step reads "Admin / HR" in this product (HR, Payroll, Finance, Admin), so all of them
   go to the users with the Admin / HR role. The demo has no user-role table, so that is the company admin account
   (admin@acmetech.in) plus the HR department (Ritu, Nikhil, Farah). The real list comes from the company's users and
   roles.
7. **Never the requester**: an HR person's own leave doesn't email them as an approver.
8. **Failures**: the send is wrapped; a failure is logged with status `failed` and the error, and isn't retried
   automatically (a retry would need the same key, so it can't duplicate). The request goes on as normal.
9. **Transport**: the prototype has no mail server; `setEmailTransport` is the seam (a no-op that counts as sent here;
   tests swap in a failing one). The log is readable at `GET payroll/admin/leave/email-log`; there's no screen for it.
10. **Deep links**: the person link goes to their ESS (`/ess-manager` for the demo manager, `/ess-employee` otherwise)
    My team → Approvals with `?request=<id>`; the team link to Payroll → Leave → Requests with `?request=<id>`. Both
    lists open the request's read-only View when it's there (closing it drops the parameter).
11. **Dates in emails**: "Mon 7 Dec 2026"; `{day_type}` Full day(s) / First half / Second half; `{days}` "2.5 days".

VERIFY: in the app (Chrome), Sneha's request emailed Arjun (Level 1, sent); Arjun's approval emailed the four Admin / HR
users (Level 2); the Payroll and My team links opened the request's View. Tests (11): manager → Admin / HR, skipped
Level 1 (CEO), endorsement step, a set person at Level 1, the requester left out, Ask for update → resubmit (Level 1
again, once; an unrelated save sends nothing), HR Add leave (none), loss of pay, change, cancellation, comp off, a failed
send logged without blocking, the trigger rules and the template.

## Bulk attendance upload and Payroll settings → ESS — done

Spec: `docs/dev-notes/dev-notes.json` (pay:attendance → "Bulk attendance upload", pay:settings:ess) and
`docs/prototypes/leave-prototype.html`. API notes: `docs/api/attendance-timesheet.md` → "Bulk attendance upload and ESS
visibility".

| Step | Status |
|---|---|
| 1 — Payroll → Attendance: "Bulk attendance upload" (template, upload → review → import, Replace existing records, source = upload, Loss of Pay note) | done |
| 2 — Payroll settings → ESS: Payslips and My pay switches (off by default); menu, Overview tile, pages and direct links follow them | done |

Migrations: `essShow` is new on the settings (read as both off when missing). `'upload'` is a new attendance record
source; existing records are unchanged.

Decisions:
1. **Review on the server.** The browser reads the file (shared `readSheetRows`), the review and the import run in the
   store (`payroll/admin/attendance/upload/review` and `/upload`) so "Already recorded" sees every existing record; the
   import checks every row again. Ticking "Replace existing records" re-runs the review.
2. **Status order** follows the notes: Employee ID not found → Date isn't a date → Date is in the future → Check-in time
   is missing or not a time → Check-out isn't a time → Duplicate row (same employee and date earlier in the file) →
   Already recorded / Will replace. "Already recorded" = the day has a check-in.
3. **Times**: 24-hour, AM/PM, with seconds, "9.30", or an Excel time. A check-out earlier than **or equal to** the
   check-in counts as the next day (as in the prototype). An empty check-out is allowed (the day shows as still
   checked in), as the notes only flag a check-out that isn't a time.
4. **Replacing** keeps the day's breaks and sets the new check-in / check-out; the record's working-from locations are
   dropped (they belonged to the old check-in).
5. **"Marked as uploaded"**: `source = 'upload'`; Payroll's Daily Log adds "Uploaded" to the day's notes and counts it
   as a manual entry. Attendance, the timesheet prefill, late marks and leave read it like any other record.
6. **Button placement**: "Bulk attendance upload" is the primary button in the Attendance page header (top right, with
   the tooltip); "Mark Attendance" stays on the tab row as before. The Loss of Pay note is a blue info alert on the
   upload step and in the tooltip.
7. **ESS tab** is a new "ESS" tab after Reimbursements in Payroll settings (the prototype's tab). The platform's existing
   "ESS Settings" tab (portal access, onboarding documents, check-in options) is left as it is; its "View Payslips"
   line is the portal feature list, not this switch.
8. **Switches save straight away** (no Save button), with a toast; nothing is deleted when hidden.
9. **Hidden means**: no Payslips / My pay in the ESS menu (both ESS - Employee and ESS - Manager), no Payslips quick
   action on the Overview, and `/payslips` and `/my-pay` under either ESS base go to the Overview. The old /employee
   portal (outside this prototype) is untouched.
10. **My pay** has no ESS page in this codebase (it belongs to the Payroll service): when on, the menu item opens a
    placeholder page "My pay" with an empty state, so the visibility can be checked end to end.

VERIFY (Chrome via a script at 1440 and 375): Attendance header button + tooltip; upload step's blue Loss of Pay note;
template download (attendance-upload-template.xlsx); a 7-row CSV reviewed as Ready (9:45 PM → 6:00 AM "(next day)") /
Already recorded, skipped / Employee ID not found / Date is in the future / Check-in time is missing or not a time /
Check-out isn't a time / Duplicate row, "Import 1 record"; with Replace → Will replace, "Import 2 records"; both records
written with source upload (outDays 1 for the overnight one). ESS: off by default for both personas (no menu items, no
tile, direct links go to the Overview); both on → menu Payslips + My pay, tile, pages open; Payslips off again → hidden
while My pay stays. No overflow, no console errors.

Tests: the upload's validation (times, every status, replace, next day, summary, template), the store import (source,
replace keeping breaks, refusals), ESS visibility defaults and saves, the ESS menu with and without the switches.

## Leave fixes: balances, View, confirmations, holiday ranges, negative balance — done

Spec: the latest `docs/dev-notes/dev-notes.json` and `docs/prototypes/leave-prototype.html` (pay:leave:details / leaves /
requests, ess:team:approvals, ess:leave:type / requests, pay:settings:leave:types / holidays / config). API notes:
`docs/api/leave.md` → "Leave fixes".

| Step | Status |
|---|---|
| 1 — Balances: Adjust balance (row + employee popup), Import opening balances (upload → review → import), Export | done |
| 2 — Read-only View on every leave / cancellation / change / comp off request (My team, Payroll Requests, Payroll Leaves, the overview's "Leave to approve"); 📎 document chip on rows | done |
| 3 — Confirmation popups: Delete leave type, Remove holiday, Withdraw request | done |
| 4 — Apply for leave from a type page preselects the type | done (already wired; verified, test hook added) |
| 5 — Public holidays: ranges (From / To, ≤ 31 days, no overlap), Add / Edit popup, grouped table | done |
| 6 — Export on Payroll Leaves (the filtered table) | done |
| 7 — Configuration → Negative balance; enforced in Apply, HR Add leave and the approver's check | done |
| Notes extra — leave type drawer footer: Disable / Enable leave type (replaces "Show to employees") | done |

Migrations: `negative` is new on the leave policy (read as off with a 5-day preset when missing). Holidays are still
stored per date, so existing data needs nothing. Adjustments are a new collection (empty to start).

Decisions:
1. **Confirmation popups** use a new shared `ConfirmDialog` (src/components/peko): a question title, one sentence, Cancel
   and the action named and red ("Delete leave type", "Remove holiday", "Withdraw"). The platform's
   ConfirmationModal has Yes / No buttons, which Peko One avoids.
2. **Withdraw wording**: the prototype says "It goes back to nobody for approval…", which reads oddly; the popup says
   "Nobody will be asked to approve it any more, and it can’t be reopened. You can apply again later."
3. **Holiday ranges** are grouped for display: consecutive dates with the same name. Edit and Remove address a holiday
   by its first date (`PUT/DELETE leave-settings/holidays/:from`) and act on every date of it. An edit may keep its own
   dates; any other holiday date is an overlap ("4 Apr 2027 is already a holiday."). The "Weekly off" tag shows on
   one-day holidays only.
4. **View** reuses the ESS request drawer with `readOnly` (no actions; "View the leave" inside still works). Approvers
   in My team load the employee's leave through a new `team/members/:id/leave` (same access check as other team member
   pages); Payroll uses its existing employee leave endpoint. View also shows on the Payroll overview's "Leave to approve"
   and in My team's leave calendar list.
5. **Document on rows**: a 📎 chip (PaperClip icon, not the emoji) replaces the "Document attached: …" text.
6. **Adjust balance** covers yearly types only: comp off has its own earned / expiry rules and per-event leave has no
   balance. Half days only, at most 365 at a time. A deduction can't take the balance below zero past the negative
   allowance (the prototype doesn't check; an uncapped deduction would silently create loss of pay).
7. **Opening balances** count in the cycle of their "As of" date; one dated before the current cycle counts from the
   cycle's start (it's where the balance begins in Peko). Empty "As of" = today. Leave type matches the name with or
   without "leave", or the id. The file is re-checked on the server before import.
8. **Adjustments in the engine** add to credited and allocated (so "available / allocated" stays consistent) with ledger
   lines "Added by HR: reason", "Deducted by HR: reason", "Opening balance (imported, as of 15 Dec)"; they show in the
   type log and Recent activity as "Balance adjusted" / "Opening balance".
9. **Negative balance** applies to yearly types, not comp off or per-event leave. Within the allowance an approval is
   not loss of pay, and the approver's line is amber: "−1.5 after this (negative balance, recovered from the next
   credits)". Late check-in deductions still never push a balance below zero (they go to loss of pay, as before). The
   Apply form shows the allowance in a tooltip next to "N days available". Recovery from the next credits is just the
   balance arithmetic; the full & final recovery already follows the type's exit settlement.
10. **Exports** are built in the browser from the loaded table (Leaves: the filtered rows; Balances: the searched rows)
    as .xlsx with the prototype's columns.
11. **Disable / Enable leave type** (notes, not in this request's list but part of the same notes update): the drawer
    footer button applies straight away; "Show to employees" is gone from the drawer body. For Maternity it switches
    `matOn` and is disabled while required (more than 10 employees); the body shows "Offered to employees" as text.
12. **Apply from a type page** already opened the form with that type; verified and given a test hook
    (`data-type-apply`).
13. **Date-dependent tests**: on 25 Nov, "leave and absent days" and two routing tests ("the typical setup…", "items in
    flight…") fail on the previous commit too (their picked day lands on a weekend or holiday); left as they are.

VERIFY (Chrome via a script at 1440 and 375): delete-type, remove-holiday and withdraw popups; Disable → "Inactive" →
Enable; Maternity's button disabled (21 employees); a 3-day holiday added, overlap refused, edited to 4 days, removed;
negative balance saved (on, 3); type page preselects Casual; Payroll Requests View (read-only, no footer actions,
Details / Approval chain / History, 📎 medical-note.pdf on the row and in the drawer); My team View; Leaves View +
Export; Adjust (preview 16 → 18, reason required, ledger line, toast), popup Adjust; Import (5 rows: Ready / Employee ID
not found / Leave type not found / isn't a number / Duplicate → "Import 1 row"); three .xlsx downloads; no overflow, no
console errors.

## Leave module: settings rework, per-event & maternity, holiday upload, Peko One design + tooltips — done

Spec: `docs/dev-notes/dev-notes.json` (guide.read / guide.shared; pay:settings:leave:types / config / holidays /
approvals, pay:leave:overview, ess:leave:overview / requests) and `docs/prototypes/leave-prototype.html`.

| Step | Commit | Status |
|---|---|---|
| A + B — Leave type model, migrations, engine rules and tests | Leave: leave type model, migrations and rules for the settings rework | done |
| C1 — Payroll settings → Leave types (table, view, drawer incl. Maternity) | Leave: leave types table, view and drawer (yearly, per event, Maternity) | done |
| C2 — Configuration (credit date, sandwich, …) and Public holidays bulk upload | Leave: configuration rework and public holidays bulk upload | done |
| C3 — ESS Apply for leave and Payroll Add leave | Leave: apply and add leave follow per-type half days, event dates and maternity child | done |
| D — Peko One tokens, type, buttons, inputs, underline tabs, tags, InfoTip (shared pieces) | Design: Peko One tokens, underline section tabs and InfoTip | done (tooltips moved with each screen) |
| E + VERIFY — developer notes, VERIFY 1–9, build, push | Leave: lint fixes (nested ternaries, unused disable directives); Leave: run log | done |

Migrations (`migrateLeaveType` / `migrateLeavePolicy`, run on every settings read; nothing is rewritten until HR saves):
- Probation values stay as they are (MONTHLY / FULL / NONE; DAILY is new). The brief's `prob` none / monthly / daily /
  full is the existing `probation` field (NONE / MONTHLY / DAILY / FULL); `credit` keeps CYCLE_START (= "upfront") /
  MONTHLY / DAILY.
- yearEnd 'carry' gets `excess: 'lapse'`; types without yearEnd: carry when a limit is set, else lapse.
- Leaving: one option now. Both ticked (the last run's "employee chooses") → ['encash']; onLeaving / encashOnExit as before.
- Maternity: any stored shape becomes the statutory system type — the prototype's weeks { w1, w2, pre1 } → d1 = d2 = w1×7,
  d3 = w2×7, pre = pre1, post = 0; the last run's 26 weeks from 56 days before → d1 = d2 = 182, d3 = 84, pre = 8,
  post = 0. Never below 182 / 182 / 84; pre at most 8. Document required. A company without Maternity gets the default.
- Per-event types without a trigger → 'other'; their eventLabel stays as the date label; docRequired = they had a
  document rule.
- The company-wide half-day setting (`leaveRules.halfDay`) becomes every yearly type's `halfDay` (per-event: no half days).
- Sandwich: the enum becomes `{ on, when, overDays, weeklyOffs, holidays }` (OFF → off; WEEKLY_OFFS → on, weekly offs;
  WEEKLY_OFFS_AND_HOLIDAYS → on, both); `creditTime` defaults to 12:00; `matOn` to false.
- Requests: `child` is new and optional (Maternity), so every stored request reads as before.

Decisions:
1. **Field names.** Existing names are kept where the brief's field is the same thing (`probation` = prob,
   `credit` = credit after probation, `carryForward` = carry, `proofAfterDays` = proofDays, `appliesTo` = gender,
   `active` = Show to employees); new ones use the brief's names (`excess`, `halfDay`, `trigger`, `docRequired`,
   `docName`, `mat`, `matOn`, `creditTime`, `child`).
2. **Daily during probation** accrues day by day while the employee is on Probation; once Active, the months spent on
   probation count as monthly credits (the engine has no per-day probation history).
3. **Per-event window** applies to the START date only: the block can run past the window end. One active request per
   type and event date ("It has to be taken in one go; change that request instead"); the duration is at most the
   entitlement.
4. **Maternity entitlement and earliest start by child**: first / second / third or later; "before" = the setting, at
   most 8 weeks, 6 for the third child or later; "after" = post weeks. Weeks are 7 days.
5. **Maternity's headcount**: current employees = Employees without a leaving date in the past (`currentHeadcount`).
   Above 10: required, the switch is locked on and saving it off keeps it on. 10 or fewer: optional, off by default
   (`matOn`). When it's not offered it's hidden from employees' cards and forms.
6. **Daily credit timing** uses the browser's time as the company time zone in the prototype (`nowTime`).
7. **LOP half days** stay allowed (half days are per leave type now and LOP isn't one).
9. **Primary colour: #FF4F4F (Peko One) on these screens, #FF3A3A still in the global theme.** The leave screens get it
   through PekoScope (one ConfigProvider nested in the global theme, as before); `src/antd.config.tsx` is untouched.
   Everything outside the scope (sidebar, header, breadcrumb, other modules) stays #FF3A3A until design aligns the
   global theme — flagged in the report.
10. **No hard-coded colours in components.** Tokens live in `pekoTokens.ts` (antd theme) and as CSS variables in
    `peko.css` (`--peko-primary`, `--peko-muted`, `--peko-border`, status pairs…); 502 Tailwind hex classes in the
    redesign files now read `var(--peko-…)`. Left as literals on purpose: the calendar palettes (timesheet three-month
    calendar, attendance calendar, team grid, comp off calendar; "calendars keep their colours") and a handful of one-off
    chips, listed in the report.
11. **Status tag pairs** move to Peko One: success #308242 on #ECF8EF, warning #B45309 on #FFFBEB, error #DC2626 on
    #FEF2F2; info and leave (not in the design system) use the Tailwind blue / violet pairs; neutral slate.
12. **Buttons:** neutral (antd default) = grey outline with a grey hover; secondary (`peko-approve` / `peko-secondary`)
    = red outline — Approve in request rows (was green outline); primary solid red; text / link red. Inputs, selects
    and pickers: #E2E8F0 border, 8px radius, red focus border; labels 13 medium; hints 12/18.
13. **Section switchers** are antd line Tabs (`PekoSectionTabs`): Payroll Leave, the other Payroll service pages
    (Timesheet, Overtime, Reimbursements — same shared sub-tabs), Payroll settings → Leave, ESS Leave. Counts are the
    small red pills. Filters (status, month, year, Day/Week/Month) stay Segmented.
14. **Leave types table**: Accrual for "all at once" types reads "All at once · 8 days"; per-event types read "Per event
    (no accrual)" and carryover "No". The sub-line for Maternity is "Statutory · required" (more than 10 employees) or
    "Statutory · optional" (+ ", not offered" when matOn is off). Delete is disabled for Maternity with its own tooltip.
15. **Maternity "Offer" switch** lives in the Maternity drawer and saves `matOn` through the configuration endpoint
    (updateLeaveConfig) before the type itself; it is disabled when required by headcount.
16. **End-of-cycle choice** is one radio list of the four options (All lapse / All encashed / Carry forward, the rest
    lapses / Carry forward, the rest is encashed) with the carry limit beside it, mapped to yearEnd + excess.
17. **Holiday bulk upload — .xls**: exceljs (already a dependency) can't read the old Excel 97–2003 binary format. The
    picker accepts .xls as asked; such a file gets "Save it as .xlsx (or .csv) and upload it again." (same as the
    timesheet upload). A new endpoint `POST leave-settings/holidays/bulk` adds the Ready dates in one call; dates already
    holidays are skipped server-side too. A row whose every date is already a holiday — including dates from an earlier
    Ready row in the same file — is "Already added". An empty End date means a one-day holiday.
18. **Credit date custom time** uses a 15-minute TimePicker; the two cards ("Monthly credits", "Daily credits") are
    always visible since they are the value the choice produces, not an explanation.
19. **Sandwich live example** sits in the tooltip next to the switch and as one short result line ("Example: 1st–9th
    counts 9 days (6 without the rule)") while the rule is on; both come from the engine (`sandwichExample`).
20. **Configuration scope note** "These rules apply to every leave type" stays visible as one short line (the notes ask
    for a note at the top); its explanation is a tooltip.
21. **Per-event Apply**: picking the event date sets From to the event date (always inside the window) and To for the
    full entitlement; picking the child re-clamps From to that child's window. Before a child is picked the box reads
    "Days depend on the child" and the first-child numbers are used for the pickers. The date pickers commit on a click
    (typed dates preview until a day is picked — antd behaviour).
22. **Balances carry `halfDay`** (per type) so the Apply form and validateLeave use the type's own rule; comp off keeps
    half days. HR "Add leave" now lists per-event types too (`eventTypes` and `events` in the employee's leave types
    response) and sends `eventDate` / `child`.
23. **Approvers** see the child on Maternity requests (event line and the request drawer "Child" row), and the event line
    uses that child's days.
8. **Date-dependent tests**: "Reporting manager at level 2" and "leave and absent days" also fail on the previous
   commit on 24 Nov (their dates land on a weekend); left as they are.
24. **Shared settings section header** (AtsSettingsTab, used by every Payroll service's settings): the description line
    is now an InfoTip for every section, not just Leave; "Last saved …" stays visible. The Approvals and Extra approval
    cards moved their help text into title tooltips too.
25. **InfoTip opens on keyboard focus** as well as hover (`trigger={['hover','focus']}`), so tab users can read it.
26. **Lint was red before this run's last step** (nested ternaries in requestStores.ts, two unused eslint-disable
    directives); fixed so the full lint run is clean.
27. **Developer notes without a Design notes section**: pay:settings:leave:approvals, pay:leave:overview and
    ess:leave:requests have none in dev-notes.json, so the panel shows none for them (it mirrors the file).
28. **Full test suite**: 375 failures in older suites outside the leave module (dashboard / employee / services /
    slices — missing redux Provider and mock exports in the tests). The Payroll ones fail the same way with this run's
    shared files reverted; only the two date-dependent leave tests (8.) fail in the leave area.
29. **Production build on Windows**: `npm run build` calls `node ./node_modules/.bin/vite`, which is a shell shim on
    Windows; the build was run as `node --max-old-space-size=7168 node_modules/vite/bin/vite.js build` (same command,
    the JS entry). The script itself was left unchanged.

VERIFY (Chrome via scripts at 1440 / 1024 / 375):
1. Migrations — PASS (old-format settings: 34 requests and every balance unchanged; sandwich, creditTime, exitOpts,
   Maternity migrated; types, configuration, balances and ESS requests load without errors).
2. Yearly — PASS (half days hidden when off; probation, four end-of-cycle options and documents in unit tests).
3. Per event — PASS (refusals in tests; HR Paternity 1 Mar → 9 Mar auto end, start range shown, From locked until the
   event date).
4. Maternity — PASS (can't delete or rename, Offer locked over 10 employees, minimum enforced, 182 days from 4 Jan for a
   first child due 1 Mar, 84 days from 18 Jan for a third, document required).
5. Sandwich — PASS (6 / 9 / threshold in tests; the UI result line matches the engine).
6. Credit date — PASS (Start / Custom cards; tests).
7. Holiday upload — PASS (template, seven statuses, "Import 3 days" adds only the Ready dates, Back works).
8. Design — PASS (33 page × width checks: no overflow, no long explanation text left; tooltips on hover and keyboard;
   primary and tab ink bar #FF4F4F).
9. Console — PASS (no new errors; existing warnings from older shared inputs filtered).

Results: type-check clean; lint clean; tests — leave / prototype area all pass but the two date-dependent ones, full
suite 5,766 passed / 375 failed (see 28.); build OK (13,278 modules, 1m 50s).

## Leave: policy settings, per-event leave, LOP and overview layout — done

Spec: `docs/dev-notes/dev-notes.json` (pay:settings:leave:types / config / approvals, ess:leave:overview / requests,
guide.shared) and `docs/prototypes/leave-prototype.html`. Goal: HR can set up Peko's own Leave & Attendance Policy
(June 2026) through settings alone.

| Step | Commit | Status |
|---|---|---|
| 1 + 5 — Leave type model, migration, engine rules and tests | Leave: leave type model and policy engine | done |
| 2 — Payroll settings → Leave types: table, drawer, view, confirmation | Leave: leave types settings for yearly and per-event leave | done |
| 3 — Configuration: credit date, rounding, loss of pay | Leave: credit date, rounding and loss of pay settings | done |
| 4 — Approvals: extra approval for longer leave | Leave: extra approval for longer leave | done |
| 6 — ESS Leave: Request LOP, Apply for per-event / calendar types, overview grid | Leave: request LOP, per-event leave in ESS and the overview grid | done |
| 7 — Developer notes check, VERIFY 1–5, build, push | Leave: verification and API notes | done |

Mapping of existing leave types (`migrateLeaveType`, run on every settings read; nothing is rewritten in storage
until HR saves):
- `kind` → 'yearly' for every stored type; `count` → 'working'.
- `yearEnd` → 'carry' when `carryForward` > 0, else 'lapse'. The limit stays in `carryForward` (the brief's `carry`).
- `exitOpts` ← `onLeaving` (last run) or `encashOnExit` (older): ENCASH / true → ['encash'], BRING_FORWARD / false →
  ['prepone']. The old fields are dropped from the type.
- Per-event fields default to `limit: null, limitUnit: 'days', eventLabel: '', windowBefore: null, windowAfter: null`.
- Policy: `creditDate: 'START'`, `creditDay: 1`, `rounding: 'NONE'`, `lop: 'USED_UP'` when missing (START keeps the
  old monthly credit on the 1st). Settings: `leaveEndorsement: { enabled: false, overDays: 5, endorser: 'DEPT_HEAD' }`.
- Requests: `eventDate` and `lop` are optional, so every stored request reads as before.

Decisions:
1. **Field names.** The brief's values are used as given (`kind: 'yearly' | 'event'`, `count`, `yearEnd`, `exitOpts:
   ['encash' | 'prepone']`, `limit`, `limitUnit`, `eventLabel`, `windowBefore`, `windowAfter`). The carry limit keeps
   its existing name `carryForward` so stored data and the API don't need renaming; `yearEnd: 'carry'` uses it.
2. **Stored Maternity / Paternity stay yearly** if a company already saved its policy: the migration can't know HR
   wants them per event. New companies (and the demo, which starts from the defaults) get the per-event defaults; HR
   can switch an existing type to "Per event" in the drawer.
3. **Weeks are 7 days.** "26 weeks per event" = 182 days whatever the counting (calendar for Maternity).
4. **Per-event types** skip the balance check, the sandwich rule and settlement, aren't in balance tables or the late
   deduction order (they're dropped from `lateOrder` when a type is switched to per event), and never flag loss of pay
   on approval. The probation rule still applies (default "Full entitlement").
5. **Rounding** is applied to the running total of each type's credits (each ledger line is the change in the rounded
   total), so the ledger always adds up to the rounded credited-so-far; the year's total is rounded the same way.
   Daily accrual: credited-so-far is rounded, the monthly ledger lines aren't. Pro-rating stays unrounded until then.
6. **Credit date** moves monthly credits (and probation monthly credits) to the start / end / custom day of each leave
   month; never before the joining date. Start-of-cycle and daily credits are unaffected.
7. **Year end:** encash writes an information ledger line ("6 unused days encashed at the end of last year (paid by
   payroll)", kind ENCASHED); payroll's payout is another team's.
8. **Leaving banner:** both options → "your choice: encash them in the final settlement or use them to bring your last
   working day forward"; none → "N days unused lapse when you leave".
9. **Loss of pay** is stored as a leave request with `type: 'LOP'`, `lop: true` ("Loss of pay"). It has no balance and
   no `lossOfPayDays` flag (lop itself is the flag). Edit and Change are refused ("Loss of pay can only be withdrawn or
   cancelled"); an LOP sent back for an update can only be withdrawn.
10. **Department head** (rules/leave.ts `departmentHead`): the person in the employee's department whose own manager is
    outside it, or who has none; several → the one with the most people in the department under them, then the lowest
    id. From the org data: managerEmployeeId → that person's department.
11. **Demo org:** every reporting manager was also their department head, so the endorsement would always be skipped.
    One two-level line is added: Imran Shaikh (ACME-014) reports to Divya Menon (ACME-013), who reports to Manish Patel
    (Operations head). Imran's longer leave goes Divya → Manish (endorsement) → Admin / HR.
12. **Endorsement on edits:** approvers stay as fixed at submission; on resubmit (edit or update requested) it restarts
    at level 1 and the endorsement step is added or removed for the new number of days.
14. **Leave types drawer:** Kind and Count first; the yearly sections (Days per year, Credited, joins, year end, leaves)
    or the per-event section (Up to N days/weeks, event date label, window) show for the kind picked. Confirmation also
    covers kind, counting, year end and the event limit (the employee count is everyone the type applies to now).
    The View popup lists every rule in plain language (`leaveTypeRules`).
15. **Late-deduction order** (Attendance settings) only offers yearly types.
16. **Configuration panels** sit in this order: Leave year (the roll-forward note now names each type's year-end
    rule) · Credit date · Rounding · Leave requests (half days) · Loss of pay · Sandwich rule · Comp off. They save
    with the existing "Save settings" (PUT leave-settings/config, now also creditDate, creditDay, rounding, lop).
17. **Extra approval** is stored on the settings (`leaveEndorsement`), saved with the approvals (PUT ats settings),
    validated server-side (days 0–365; endorser DEPT_HEAD or an existing person). The step is a person step
    (`role: 'MANAGER'`, `endorsement: true`, level 1) inserted after level 1, so it uses the same person queue, decide
    and "Ask for update" code; level 2 only sees the request once every level-1 step (endorsement included) approved.
    The chain shows "{name} (endorsement)"; the employee's "Approval:" line names the usual approvers (the endorsement
    depends on the request's length).
18. **Apply footer note** follows the brief, not the notes: "Need unpaid leave (loss of pay)? Use Request LOP once all your
    paid leave is used up." (the notes still say "Email Admin / HR to arrange it"; the brief asks for the pointer to
    Request LOP). With "Any time" the "once …" part is dropped.
19. **Request LOP** is a separate modal (RequestLopModal) with the same fields as Apply minus the type; Send is disabled
    and the paid balances are listed while the rule blocks it. The drawer offers Withdraw (pending / update requested)
    or "Cancel loss of pay" (approved) only, and shows "Pay: Unpaid …". Approvers see the unpaid line in amber instead
    of a balance line, so there's no "Not enough leave" dialog.
20. **Per-event types in ESS** come from a new `eventTypes` list on the Leave view (active, for the employee's gender).
    Apply lists them after the yearly types; the box shows "Up to N per event · counted in …" with the window; an event
    date field appears with the window hint. The overview shows them as grey info cards ("Up to … per event ·
    Working/Calendar days · apply when needed", with "Apply ›"). Approvers see "Up to … per event · {event label}: {date}".
21. **Overview grid** (`OverviewGrid`): desktop from antd `lg` (1024px) — N ≤ 2: 4 columns, leave cards then the two side
    cards in columns 3–4; 3–4: 3 columns, leave cards 2 per row, side cards stacked in column 3; 5+: 4 columns, leave
    cards 3 per row, side cards stacked in column 4 (rows 1–2). Below lg: 2 columns, side cards after. Comp off counts
    as a leave card when it's on. The old separate Upcoming / Holiday section is gone; Recent activity sits below.
22. **Upcoming leave** = the earliest-starting leave request (any type, LOP included) that hasn't ended and isn't
    withdrawn or cancelled, whatever its status, with its status pill; ties → the newest request.
13. **Tests that assumed Maternity was a yearly, probation-blocked type** now use Sick set to "Not available" during
    probation; the exit-settlement demo lists the yearly types only. The HR-cancel test expected "yesterday"; on a
    weekend the leave correctly ends on Friday, so it now checks "before today".

VERIFY (Chrome, scripted; settings changed through the screens, results read from the same live store):
1. **Peko's policy through settings — pass.**
   - Configuration: leave year 1 Jan, credit date End of the month, rounding Nearest half day, sandwich off.
   - Attendance settings: late deduction 0.
   - Leave types: Casual = 14, monthly, Lapse, leaving: lapses. Annual = 18, monthly, carry forward 45, leaving:
     encash. Sick deactivated. Maternity / Paternity are the per-event defaults.
   - Approvals: Reporting manager → Admin / HR, plus extra approval over 5 days by the department head.
   - The settings read back exactly. Kavya (joined 1 Nov) has 0 Casual credited on 22 Nov, the next credit 1 day on
     30 Nov (14/12 rounded to the half day), 2.5 for the year.
   - Imran's 6-day Annual request goes Divya Menon → Manish Patel (endorsement) → Admin / HR, and Payroll → Leave →
     Requests shows "Manish Patel (endorsement)" in the chain. The store test walks the approvals through to Approved.
   - Maternity: 182 calendar days are accepted; 183, or one more day for the same delivery date, are refused ("up to
     26 weeks per event. 182 days already booked"). Paternity 40 days before or 95 days after the birth is refused
     with the window message.
2. **Year end and leaving — pass.** Annual ledger "Carried forward from last year"; Casual "2 unused days lapsed (no
   carry forward)"; with Casual set to Encash, "2 unused days encashed at the end of last year (paid by payroll)".
   With a leaving date: Annual encash 18 / Casual lapse 10; with both options ticked on Annual the banner reads
   "Annual: 18 days unused, your choice: encash them … or use them to bring your last working day forward. Casual: 10
   days unused lapse when you leave."
3. **Loss of pay — pass.** Default rule: "You still have paid leave: 15 Annual · 5.5 Casual", Send disabled. "Any time":
   sent ("Loss of pay", lop = true, 1 day, With Arjun Mehta); the drawer offers Withdraw only; Arjun's My team →
   Approvals shows "Unpaid: payroll treats these days as loss of pay." and no balance line.
4. **Overview grid — pass.** 4 leave cards (Peko setup): 3 columns, side cards in column 3 rows 1–2. 2 cards: one row
   of 4, side cards in columns 3–4. 6 cards: 4 columns, side cards in column 4 rows 1–2 (also at 1024). 7 cards: same,
   a third row of leave cards. 375: 2 columns, side cards after the leave cards. Every row has equal heights. Upcoming
   leave shows one item, the next leave; after the manager rejected it, it still shows it with "Rejected".
5. **Existing data — pass.** Earlier flows still run (`flows.cjs`: edit and resubmit, change, approve at both levels,
   cancellation rules, withdraw; `flow2.cjs`: apply 8 → 9 requests, HR Add leave 25 → 26, Configuration save and
   restore). Old types and requests load through `migrateLeaveType`. No console errors.
   - The Developer notes panel shows the updated text on pay:settings:leave:types / config / approvals and
     ess:leave:overview / requests.
   - In the scripts, the prototype's "Developer notes" pill sat over the Half-day switch and the Save button at the
     bottom edge, so those are clicked directly (prototype-only overlay; it doesn't ship).

Checks: type-check clean; ESLint only the 3 existing errors in `requestStores.ts`; production build passes. Tests:
5762 passed, 357 failed in 159 files — no failing file that wasn't failing in the last run (171 then; the load-related
timeouts in other domains passed this time). New: `rules/__tests__/leavePolicy.test.ts` (23) and
`mocks/store/__tests__/atsLeavePolicy.test.ts` (12). In the leave / attendance suites the only failures are the two
known date ones ("off today", "Excel round trip").

## Design update: Peko design language for the ESS & Payroll redesign screens — done

Look only: no behaviour, data, route, validation or wording changes (apart from the new one-line descriptions the
design asks for, listed under Decisions). Rules: `docs/design/peko-design-language.md`. Screenshots:
`docs/design/screens/before/` and `docs/design/screens/after/`.

| Step | Commit | Status |
|---|---|---|
| 0 — Shared pieces: PekoScope (one theme layer), StatusTag, page header, sweep of radii/borders/greys/red | Design: shared Peko scope, status tag and page header | done |
| 1 — Payroll dashboard: Quick actions as cards | Design: Payroll dashboard quick actions | done |
| 2 — Payroll Leave: all sub-tabs + Add leave drawer | Design: Payroll Leave | done |
| 3 — Payroll settings: Leave sub-tabs, Attendance/timesheet/overtime, Reimbursements | Design: Payroll settings | done |
| 4 — ESS Leave: Overview, type details, My requests + drawer, Public holidays, Apply and comp off modals | Design: ESS Leave | done |
| 5 — My team | Design: My team | done |
| 6 — Remaining ESS and Payroll screens in scope | Design: remaining ESS and Payroll screens | done |
| 7 — VERIFY 1–8, build, push | Design: verification, design language doc, screenshots | done |

Decisions:
1. **Reference.** `docs/prototypes/leave-prototype.html` is the same file as the last run (no Peko palette: it uses
   #E30000 red, blue links, 12px panels, a dark segmented control). Where it disagrees with the design rules in the
   brief or the Peko theme, the rules and the theme win; the prototype is used for layout (what sits where).
2. **No `src/whitelabel/peko.ts` in this code base.** Its values (hover #FF6963, active #E02B2B, surface #FFF7F6, border
   #FFE4E4) are taken from the brief and kept in `src/components/peko/pekoTokens.ts`, next to the antd.config and
   tailwind values they sit with.
3. **One theme layer.** The ESS layout already nested a ConfigProvider (`EssThemeProvider`, with its own #FF4F4F red and
   32px cards). It now renders `PekoScope`, which nests in the global theme and keeps its values (#FF3A3A, #121212,
   36px controls, radius 6); the global `src/antd.config.tsx` is untouched. The same scope wraps every Payroll service
   page and Payroll settings (in `src/routes/sections/payroll.tsx`), so their modals and drawers get it through the
   ConfigProvider context. Payroll settings is wrapped as a whole page, so its other tabs (Company Profile, Payroll Cycle…)
   also get the Peko tabs, table header and card details.
4. **Modal and drawer dividers, card shadow, tag pills** come from ConfigProvider class names (`modal`, `drawer`,
   `card`, `tag`, `alert`, `segmented`, `tabs`) styled in `src/components/peko/peko.css`, because they reach portals.
5. **StatusTag** maps the antd preset colours screens already used onto the six pairs, so every `<Tag>` in scope became
   `<StatusTag>` without changing which status gets which meaning. Two maps moved to match the rules: holiday days
   (cyan → leave pair) and "Update requested" timesheet periods (red → warning pair). The "Leave" chip on the Overview
   status table and leave-type chips use the leave pair.
6. **Stat values are #121212.** CountTile no longer colours values (blue "Waiting for you", green "Approved"); the
   label/value/line carry the meaning.
7. **`danger` on primary buttons removed** (Send for approval, Save settings, Add leave type, Edit…): with the theme's
   primary already red, `danger` only swapped #FF3A3A for #FF4D4F. Destructive buttons (Delete, Cancel request, remove
   break) keep `danger`.
8. **Request rows**: Reject / Ask for update / Approve are small (28px); Approve is outlined green (`peko-approve`).
   "Approve anyway" in the Not enough leave dialog stays primary (it's a dialog footer, not a row).
9. **Quick actions** are cards with an antd outline icon in #EA3639 (the old illustrated PNG/SVG icons can't take the
   icon colour) and one grey line each. Service lines are the prototype's ("Leave, requests and balances", "Expense
   claims"…); the other tiles got short new lines (Salary "Salaries and pay runs", Company Documents "Policies and
   company files", Reports & Forms "Payroll reports and statutory forms", Announcements "News for your employees",
   Download Payslip "Payslips for any month", CTC Calculator "Work out salary from CTC"). The waiting count is the red
   badge top right ("N waiting" as its label and tooltip) instead of a line under the name.
10. **Page header descriptions** that didn't exist before: Attendance "Everyone’s daily attendance, monthly summary,
    holidays, shifts and correction requests.", Employees "Employees, departments and profile updates.", Payroll
    Settings "Rules for payroll and every service: leave, attendance, timesheet, overtime and reimbursements."
11. **Page actions on the tab row**: Leave ("Add leave"), Attendance ("Mark Attendance", "Add Holiday", now primary).
    Employees keeps its three actions beside the title: its tab row has seven tabs and no room.
12. **Main-tab counts** are small red pills (antd Badge): Attendance "Requests", Employees "Profile Update Request",
    "Document Requests", "Profile updates". Segmented sub-tabs keep their "Requests (1)" text.
13. **Content width**: the scope caps content at 1320px; the dashboard layout already gives ~40px side padding on
    desktop, so it isn't changed.
14. **Field labels** in the hand-built forms (Apply leave, comp off, cancel, Add leave drawer) are 14px regular #121212
    (were bold). antd `Form.Item` labels already follow the theme.
15. **Generic greys** left from the prototype (Tailwind gray-400…800, #475467, #667085, #98A2B3, #F9FAFB, #EAECF0)
    are mapped onto the Peko neutrals (#121212, #404040, #595959, #8B8B8B, #FAFAFA, #F5F5F5, #F0F0F0, #EAEAEA).
16. **"Add leave type"** sits right-aligned on the Leave policies sub-tab row (the drawer's open state moved up into
    the tab; same drawer, same save). "Add holiday" stays beside the date and name fields it submits.
17. **Middle-size tables** (most tables in scope) use 14px top/bottom and 12px left/right cell padding, so the leave
    types table fits at 1440 without scrolling; default-size tables keep 16px. Long "Credited" / "Accrual rate" values wrap.
18. **Switches**: the platform's `src/index.css` paints every checked switch green (`!important`); inside the Peko scope
    the switch is primary red (#FF3A3A, hover #FF6963) as the rules ask. Elsewhere in the platform switches stay green.
19. **Card padding**: antd `Card` (also `size="small"`, used by the settings cards) has 20–24px header and body padding.
20. **Leave type drawer**: field labels are 14px regular; the section headings ("When an employee joins"…) are 16px
    medium.
21. **Leave balance cards**: the "available / total days" text is one element with two spans (22px medium number,
    13px grey rest), so its text and the card's aria-label are unchanged. 2 per row on phones, 4 on desktop, 16px gaps.
22. **Footer order**: the leave request drawer lists its primary action first in every state; the footer row is reversed
    visually so the primary sits last on the right (keyboard order unchanged). The correction and overtime request
    modals keep their buttons inside the form (submit), drawn as a footer row: full-width #F0F0F0 divider,
    right-aligned, no longer two full-width buttons.
23. **Section spacing**: ESS Leave and the type details page use 24px between sections, 16px between cards in a row.
24. **Stat tiles everywhere in scope** (Payroll service totals, My team Team today / Team reimbursements, ESS leave
    type details, ESS attendance and overtime totals) show the label first (13px #8B8B8B) and the value 24px medium
    #121212. The ESS attendance/overtime totals keep their status tint, moved onto the Peko pair backgrounds (late /
    half day → #FFF6EA, absent → #FFF1F0, on leave / holidays → #F9F0FB). Accent-coloured values (red "Waiting for
    you", green "Approved") are #121212 now.
25. **Notices** (Overview "Needs your action", timesheet notices, update-requested strips, late notes, the leave
    loss-of-pay card) use the antd Alert pairs: info #E6F4FF / #91CAFF, warning #FFFBE6 / #FFE58F, error #FFF2F0 /
    #FFCCC7, with #121212 body text. Calendar cells, legends and the attendance grid keep their own colours (rule 15).
26. **Legacy Payroll status pills** (Attendance daily log, Employees document requests, profile update list and
    drawer) now render the shared StatusTag: Present success, Late / Half Day warning, Absent error, On Leave leave;
    Pending warning, In Progress info, Completed / Approved success, Rejected error. Their leading dot is gone (the
    shared pill has none).
27. **Employees "Export"** stayed inside its column (it overflowed the content edge by 17px before this run; now the
    button fills its column).
28. **Pages shared with the /employee portal** (ESS Reimbursements, Payslips, Documents, the profile header card) keep
    their own markup, as in the ESS design slices: the scoped `ess.css` moves their cards onto the Peko card (8px,
    #EAEAEA, soft shadow) and their text greys onto #121212 / #8B8B8B, and their antd tables, tags and buttons follow the
    scope. Their pastel summary tiles (value above the label, coloured backgrounds) stay as they are: restyling them
    means changing the portal's own component. Listed under intentional differences.

29. **Payroll dashboard in the scope too** (its index route), so the Quick actions, the chart's year select and the
    header buttons take the theme radius. Legacy pieces that hard-code their own look inside the scope are brought
    onto the rules with scoped CSS only: buttons with a `rounded-*` class → 6px; the platform's `.rounded-select`
    (0.3rem !important) → 6px; antd preset tag colours → the six pairs.
30. **Employees table**: the "● Active" / "In Probation" / "Confirmed" / "Suspended" / "Resigned" and "Live" / "Not
    Live" pills are StatusTags (success, warning, success, warning, error; success, error). The "●" glyph is gone.

Intentional differences from the prototype (it isn't in the Peko palette; the rules and the theme win):
- Prototype red #E30000 and blue links → Peko #FF3A3A and red links; its dark selected segmented item → white
  selected item on #F5F5F5; its 12px panels and 10px banners → 8px cards and Alert-coloured notices; its green
  switches → red; its blue "leave"/"holiday" chips → the purple leave pair.
- The prototype's Payroll service pages have a "‹ Payroll dashboard" button and an inline crumb; the build keeps the
  layout breadcrumb and the red "‹ Back to dashboard" link the rules ask for.
- ESS page headers keep their own breadcrumb ("Overview › Leave") and keep "Apply for leave" / "Request comp off"
  beside the title, as in the prototype (the tab-row rule is for Payroll pages).
- Employees keeps its three actions beside the title (seven tabs leave no room on the tab row).
- Calendars (timesheet three-month calendar, attendance calendar and team grid, leave calendars, comp off calendar)
  keep their colours and legends (rule 15).

Visual changes skipped because they'd need more than a look change:
- ESS Reimbursements, Payslips, Documents and the profile header card are the /employee portal's own components; their
  pastel summary tiles and the inline-coloured "Pending" / "Rejected" reimbursement tags stay as they are (only the
  scoped CSS reaches them). Changing them means changing the portal for everyone.
- The Payroll dashboard's Info cards, chart, Today's Attendance and Activities panels are the existing dashboard (only
  Quick actions is part of the redesign); they get the scope's tokens but keep their markup.
- The ESS Overview "Quick actions" keep the ESS illustrated tiles (rule 13 is the Payroll dashboard's).

VERIFY (Chrome, scripted: `dverify.cjs`, `flows.cjs`, `run3.cjs`, `flow2.cjs` in the session scratchpad):
1. **Page header — pass.** Leave, Timesheet, Attendance, Overtime, Reimbursements, Employees and Payroll settings show
   "Payroll › Services › {service}" (last item rgb(255,58,58)), "‹ Back to dashboard", a 20px / 500 / #404040 title and a
   14px #8B8B8B line, at 1440, 1024 and 375.
2. **Tabs and Segmented — pass.** Main tab rows are antd line Tabs (Attendance, Employees, Payroll settings, ESS
   Attendance & Timesheet, My team); every sub-tab and filter group checked is antd Segmented.
3. **antd + theme values — pass in our screens.** No button, input, select or picker with a radius other than 6px in
   the scope at any width; tables, drawers, modals and switches are antd (switches red). The portal-owned pages are
   the exception noted above.
4. **Status tags — pass in our screens.** Every visible tag in the redesign screens is a StatusTag on one of the six
   pairs (0 off-pair). ESS Reimbursements' "Pending" / "Rejected" are the portal's inline colours (#FFFBEB, #FEF2F2).
5. **Notices — pass.** Every visible Alert is on an antd Alert colour; no solid saturated block wider than 120px
   outside buttons, badges, switches and calendars on any page checked.
6. **Balance cards and tiles — pass.** ESS Leave: 4 per row at 1440 and 1024, 2 at 375, 0 clipped, available 22px / 500,
   rest 13px, text "6.5 / 17 days". Quick actions: 13 tiles, 0 clipped, 8px radius, #EAEAEA border, 18px padding,
   40×40 #FFF7F7 icon square in #EA3639, 6 red count badges.
7. **Side by side — pass with the differences listed above.** Before (1440): `docs/design/screens/before/`; after (1440,
   1024, 375, plus the Apply / comp off modals, the request drawer, the Add leave drawer and the leave type drawer):
   `docs/design/screens/after/`.
8. **No behaviour change — pass.** Edit and resubmit, change request, manager then Admin / HR approval, cancellation
   (whole refused before check-in rules, from-date), withdraw (`flows.cjs` v2–v5); apply for leave (8 → 9 requests);
   HR Add leave (25 → 26 approved leaves); Leave configuration save and restore; Leave types table, delete rules,
   drawer, Show to employees hiding Casual in ESS, comp off calendar, approver options (`run3.cjs`). No console errors
   on any of the 25 screens at three widths. (`flows.cjs` v7 targets the module-grouped notes panel removed two runs
   ago and was not run.)

Checks: type-check clean. ESLint: only the 3 existing errors in `requestStores.ts`. Production build passes. Tests:
5712 passed, 371 failed in 171 files; the failures are the files that already failed before this run, plus 15 files
in PekoCloud, Sales, corporate cards and invoices that time out under the full-suite load and pass when run on their
own (e.g. ItemsTable 4/4, ChequeBooksTable + UploadDocumentsKyb 35/35). No file in those domains, `src/index.css` or
`src/antd.config.tsx` changed in this run. In the redesign's own suites the only failures are the two known ones
("off today" on a Saturday, "Excel round trip").

## Leave settings + comp off calendar + approvers — done

| Step | Commit | Status |
|---|---|---|
| 1 — Leave types: Action column (View · Edit · Delete), drawer sections, unused leave on leaving, Show to employees | Leave: leave types Action column, drawer sections, … | done |
| 2 — ESS comp off: month calendar of weekly offs and holidays | Leave: comp off day picker is a calendar of weekly offs and holidays | done |
| 3 — Approvers: Reporting manager · Admin / HR · a person at both levels; manager at level 2 | Approvers: Reporting manager, Admin / HR or a person … | done |
| 4 — Late check-in deduction only under Attendance, timesheet & overtime | (previous run, `2fe83d7`; checked again) | done |

Decisions:
1. **Unused leave on leaving** is a new field, `onLeaving: 'ENCASH' | 'BRING_FORWARD'`, which replaces `encashOnExit`.
   - Stored policies map on read (`migrateLeavePolicy` → `onLeavingOf`): true → ENCASH, false → BRING_FORWARD. The store
     also accepts the old flag on write.
   - Only the choice is stored. The settlement adds a display-only `bringForward` amount, and the ESS leaving banner says
     "Casual: 2 days can be used to bring your last working day forward." No F&F or payroll change.
   - The defaults keep Annual on encash; the others bring the last working day forward (the old `false`).
2. **Show to employees** is the existing `active` flag, now edited in the drawer and saved with the type (no confirmation:
   it doesn't change balances). The table's Deactivate/Activate button is gone. The `PATCH …/active` endpoint stays for
   older callers.
3. **Delete** (renamed from Remove) is disabled for used types. The tooltip sits on a wrapper, because a disabled button
   doesn't fire hover events. Delete still asks for confirmation.
4. **Drawer order** follows the notes: Carry forward is under "Other". In the prototype it sits under "When an employee
   joins", but the notes are the spec.
5. **Comp off calendar** gets its data from a new endpoint, `GET leave/comp-off/calendar?month=` (`compOffCalendar`). The rule
   is the pure `compOffDayAvailable`.
   - Pickable: a weekly off or public holiday on the employee's own schedule, not in the future, inside the expiry window
     and not already claimed. Resubmitting keeps the request's own day open (`exclude`).
   - Hours worked are still checked after picking, so an off day with no work can be picked and is refused with the
     reason. This matches the prototype, which disables only working, future, expired and claimed days.
   - Next month is disabled after the current one. The calendar opens on the request's day when resubmitting, otherwise
     on this month.
6. **Admin / HR** is one choice, stored as `HR`.
   - Older team values (Payroll, HR, Admin, Finance) keep routing to the Payroll queues exactly as before. Every screen
     shows them as "Admin / HR", and the settings form saves them as `HR` on the next save.
   - The team names in trails, statuses, the activity log and Home ("HR team", "Payroll team"…) now read "Admin / HR".
     Profile updates still say "HR team" in the trail steps.
7. **Reporting manager at level 2** resolves to the employee's manager when the request is submitted (approvers are fixed
   on each request).
   - If level 1 is the same person, level 2 is dropped and level 1 is final (`samePerson`). This also applies to a
     specific person who is the manager, and to timesheet periods.
   - Level 1 is resolved at submit too, so "the person who approved level 1" is the resolved level-1 person. A team at
     level 1 is never the same as a manager at level 2.
8. **Help text**: the approvals card is shared by Attendance, timesheet & overtime, Leave → Approvals and
   Reimbursements, so one change updates all three tables.

Checks (Chrome, scripted, 1440 and 375):
- **Leave types table:** the headers end in "Action". There's no Deactivate/Activate button. Delete is disabled for
  Annual, Casual and Sick (used) and enabled for Maternity and Paternity. The tooltip text matches the notes.
- **Drawer:** it shows the three section headings. Casual is set to "Use it to bring the last working day forward"
  (mapped from `false`). Turning "Show to employees" off and saving marks Casual Inactive.
- **ESS after deactivating Casual:** the leave cards and the Apply leave types no longer include Casual.
- **Comp off calendar (November 2026):**
  - Working days available: 0. Available: weekly offs and holidays only (no future days). Dots on worked days 8 and 14.
  - Legend: Public holiday · Weekly off · You worked · Not available. Next month is disabled.
  - Picking 8 Nov shows "0.5 day of comp off · Deepavali, 4h 45m worked".
- **Approvers:** Level 1 offers Reporting manager · Admin / HR (approved in Payroll) · a specific person; Level 2 offers
  the same plus None. The leave Level 2 that was stored as `HR` shows as Admin / HR.
- **Routing** (store tests): manager → Admin / HR; Admin / HR → manager at level 2; manager at both levels approves once;
  older team values still route; the leaving banner wording.
- **Leave → Configuration:** only Leave year, Leave requests, Sandwich rule and Comp off; no late check-in panel. No page
  overflow at 375 and no console errors.
- **Pre-existing failures:** "payroll admin: leave › off today" fails on the previous commit too, because today
  (21 Nov 2026) is a Saturday. The known "Excel round trip" test also still fails.
- **Type-check:** clean. **Lint:** only the 3 existing errors in `requestStores.ts`. **Build:** passes. **Tests:** no new
  failures. The only failures in prototype code are the two above; the rest are the unrelated domain files that already
  failed.

## Small update: Leave configuration (commit "Settings: move late check-in deduction to attendance") — done

- **Leave → Configuration** now has four panels: Leave year (with the roll-forward note), Leave requests, Sandwich rule, Comp off.
  The "Probation and pro-rating" panel is gone. Its rules are unchanged: they stay in the leave engine (status-based probation,
  15th-of-the-month pro-rating). The "Late check-in deduction" panel is gone from this page too.
- **Attendance, timesheet & overtime**: the "Late check-in deduction" panel sits below Overtime, with the same fields (days per late
  mark, 0 = off; deduct from {type} then {type} then loss of pay). It's shown only when check-in is tracked
  (Attendance only, Attendance + timesheet), using `hasCheckIn`.
- Decisions:
  1. **One save.** The panel is part of the page's form and is saved with **Save settings** (PUT settings). The days go
     in `lateDeductionDays`; the order goes in a *partial* `leavePolicy: { lateOrder }`. The store already merged a partial
     policy, so the rest of the policy is kept. `updateAtsSettings` now types its body that way. No new endpoint.
     `PUT leave-settings/config` still accepts the two fields, but the UI no longer sends them.
  2. **Hidden values are kept.** In Timesheet only or Neither mode the panel is hidden. Saving keeps the stored values,
     and deductions don't run anyway, because they need check-in.
  3. **Existing values are kept.** Nothing is migrated: both pages read and write the same stored settings.
  4. **The copy says "a correction is approved"**, matching the updated prototype (before, it said "a dispute is approved").
- Checks:
  - Leave → Configuration lists exactly the four cards.
  - The new card appears under Overtime, hides in Timesheet only mode and comes back afterwards.
  - Changing the settings to 1 day with Casual first and saving holds after a reload. Sneha's late check-ins then show
    −1 under Casual (before the change: −0.5 under Annual).
  - The Developer notes panel shows the new content for `pay:settings:leave:config` (the panel list plus "Not settings")
    and for `pay:settings:ato` (the "Late check-in deduction (attendance setting)" section).
  - A new store test covers the save path.
  - Type-check: clean. Lint: only the 3 existing errors in `requestStores.ts`. Build: passes. Tests: in prototype code
    only the known "Excel round trip" test fails. The other failing files are unrelated (WhatsApp, PekoCloud, eSign,
    user management) and failed before this change too.

| Step | Commit | Status |
|---|---|---|
| 1 — Remove the module-grouped panel; page-key context + `useDevPage`; new docked panel on `dev-notes.json` | Dev notes: page-by-page panel replaces the module notes | done |
| 2 — Every mapped screen and sub-tab reports its key | Dev notes: pages report their notes key | done |
| 3 — README flag section, `docs/dev-notes/README.md` (how to update, key list) | Dev notes: how to update the notes and the key list | done |
| 4 — VERIFY 1–5 at 1440 / 1024 / 375, type-check, lint, tests, production build, one push | Dev notes: verification log | done |

## Done
- Step 1: removed `src/prototype/devNotes/devNotes.tsx` (markdown loader, module map, renderer), its tests and
  `docs/dev-notes/developer-notes.md`; rewrote `src/prototype/devNotes/DevNotesPanel.tsx`; added `devPage.tsx`
  (`DevPageProvider`, `useDevPage`, `useCurrentDevPage`) and `notes.ts` (`DEV_NOTES`, `notesFor` with the fallback);
  `DevPageProvider` wraps the router and demo controls in `App.tsx`. Tests: `src/prototype/devNotes/__tests__/devNotes.test.tsx`.
- Step 2: `useDevPage` in the ESS Overview, Leave, Attendance & Timesheet, My team (+ member page), Reimbursements,
  Profile; Payroll dashboard, Leave, Timesheet, Attendance, Overtime / Reimbursements, Employees; Payroll settings and
  its Leave Policies sub-tabs.
- Step 3: `README.md`, `docs/dev-notes/README.md`; references to the old notes file now point at `dev-notes.json`.

- Polish (`7e6148c`): copy feedback on the Copy button instead of a toast; a new page starts scrolled to the top.

## VERIFY (Chrome via a scripted browser at 1440 / 1024 / 375; the panel stayed open while clicking on desktop and
tablet; on phones, where it is full width, it was closed, the page changed, and it was reopened)
1. Pass — 33 steps: ESS Overview → Leave (sidebar) → My requests → Public holidays → Overview → a type's details →
   Attendance → Timesheet → My team (Approvals, Today → falls back to My team, Leave calendar) → Reimbursements →
   Profile → Payslips (empty state) → Payroll dashboard → Leave tile → Leaves → Requests → Balances → Overview →
   Timesheet / Attendance / Overtime / Reimbursements / Employees → Payroll settings → Leave Policies → all four
   sub-tabs → Attendance, timesheet & overtime → Reimbursements. The title changed on every step with the panel
   open; the clicks on the page (sidebar, sub-tabs, cards, the dashboard tile, settings tabs) worked with it open.
   No overlay; 460px on desktop and tablet, full width on phones; no horizontal overflow.
2. Pass — Copy prompt copies the page's prompt (button shows "Copied"); How to use these notes shows the intro,
   Reading the prototype, Build order, Shared rules and the kickoff prompt; its Copy works; "‹ Back to this page’s
   notes" returns to the page.
3. Pass — `ess:team:today`, `pay:timesheet:requests`, `pay:attendance:1`, `pay:overtime:overview` show their parent's
   notes; Payslips and the other Payroll settings tabs show "No notes for this page yet".
4. Pass — production build (no flag): no panel code or notes text in `dist`; served, it shows the demo pill without
   the Developer notes button. With `VITE_PROTOTYPE=true`: the notes are one lazy chunk.
5. Pass — no console errors from the new code (remaining messages are pre-existing: the sidebar's `stringLabel` prop,
   external font lookups, antd deprecations on older pages). Type-check clean; ESLint 3 errors, all pre-existing in
   `src/prototype/mocks/store/requestStores.ts`; tests 5713 passed, 359 failed in 161 files, all in unrelated files
   that also fail on `9b91229` (e.g. `src/domains/employee/__tests__/…`, checked) plus the known "timesheet v6: Excel
   round trip"; production build passes.

## Next
- Nothing left in scope.

## Decisions
1. **One panel.** The module-grouped panel, its markdown loader, renderer, tests and `developer-notes.md` are removed.
   `docs/api/leave.md` and code comments that cited `developer-notes.md` now cite `dev-notes.json`.
2. **Flag** reused from the last run: `VITE_PROTOTYPE` (on in `yarn dev`, on in the Vercel prototype via `vercel.json`,
   off in production builds, which drop the panel chunk and the JSON entirely). `useDevPage` / `DevPageProvider` are
   in every build: they only hold a key string and nothing reads it without the panel.
3. **Button** stays inside the existing bottom-right demo pill (as "next to the demo controls"); open, it reads "Close
   notes" and is the primary (red) button. The panel is portalled to `<body>` with `z-index` 999: under the demo pill
   (1000) and antd modals / drawers, over the page; no overlay. 460px wide, full width under 640px. Its body has 90px
   of bottom padding so the demo pill never hides the last lines.
4. **Clearing the key.** The prototype keeps the last key when a page has none; here leaving a page clears its key
   (only if it's still the current one), so a page without notes shows the empty state instead of the previous page's
   notes.
5. **Closest keys for screens the notes don't name**: Payroll Timesheet / Overtime / Reimbursements sub-tabs report
   `pay:<service>:<view>`, Payroll Attendance tabs `pay:attendance:<tab>` (all fall back to the service);
   My team's other tabs `ess:team:<tab>` and a member's timesheet page `ess:team:member` (fall back to `ess:team`);
   Payroll settings tabs other than Leave / Attendance-timesheet-overtime / Reimbursements report `pay:settings:other`
   (no notes: empty state). ESS Payslips and Documents and the Payroll Salary pages report nothing (empty state).
6. **Payroll → Leave → Balances** reports `pay:leave:details` (the notes' name for it).
7. **Leave calendar** tab id is `leave-calendar` in code; it reports `ess:team:leavecal`.
8. **Copy feedback** is on the Copy button itself ("Copied" for 2 s), not a toast: on phones a toast covered the panel's Back button. A new page or the guide starts scrolled to the top. The page view's empty state shows "No
   notes for this page yet" with the "How to use these notes" button and a one-line hint, as in the prototype.
9. **Source prototype.** Your updated `docs/prototypes/leave-prototype.html` (the panel's reference) is committed with
   the verification log, as the source for this run.
