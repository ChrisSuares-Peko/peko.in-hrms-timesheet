// PROTOTYPE-SETUP: ESS Service 1 — what an employee sees and does in Attendance & Timesheet (ESS - Employee and
// ESS - Manager's own section). Rules: src/prototype/rules/attendance.ts. Rule breaks throw RuleError; the
// handlers turn them into HTTP errors.
import dayjs from 'dayjs';

import type {
    AtsOverview,
    AttendanceDay,
    DayDeduction,
    LateDeduction,
    AttendanceCorrection,
    AttendanceBreak,
    AttendanceMonthView,
    AttendanceTotals,
    CorrectionInput,
    HistoryEvent,
    OvertimeInput,
    OvertimeRequest,
    OvertimeSuggestion,
    OvertimeView,
    TimesheetEntry,
    TimesheetEntryInput,
    TimesheetMonthView,
    TimesheetNotices,
    TimesheetWeek,
    TimesheetWeekView,
    SubmittedAttendanceDay,
    WorkLocation,
    AttendanceRecord,
} from '@src/domains/attendanceTimesheet/types';
import {
    RuleError,
    resubmitTrail,
    addDays,
    addLocationStamp,
    dayLocations,
    whereOf,
    cancelTrail,
    BREAK_MESSAGES,
    breaksAsEntries,
    leaveRowsAsEntries,
    checkOutMinutes,
    daysBetween,
    displayTime,
    displayTimeOn,
    entryMins,
    entryTimeText,
    formatDuration,
    sortEntries,
    hasCheckIn,
    hasTimesheets,
    hasTracking,
    isWeeklyOff,
    qualifyingOvertime,
    lockReasonFor,
    monthBounds,
    monthDates,
    monthLabel,
    overtimeBasisFor,
    shouldSuggestOvertime,
    startTrail,
    tabsFor,
    titleFor,
    toMinutes,
    trailLabel,
    validateEntry,
    validateBreaks,
    validateOvertimeInput,
    approvalLineFor,
    MINUTES_PER_DAY,
    REMEMBER_CHECK_OUT_NOTE,
    approverPersonId,
    shiftText,
    locationText,
} from '@src/prototype/rules/attendance';
import {
    absToClock,
    checkInShiftDay,
    checkOutLocationChange,
    disputeProblem,
    editedCheckInProblem,
    editedCheckOutProblem,
    editedTimeText,
    forgottenCheckOut,
    nightCheckInNote,
    withinWindow,
} from '@src/prototype/rules/attendanceEngine';
import { attTrackedOn, attendanceWasOn } from '@src/prototype/rules/attendanceSettings';
import { countsAgainstLimit } from '@src/prototype/rules/reimbursements';
import { type ShortItem, filingFieldsOf, needsApproval, shortText, tsEditable, tsRulesOn, windowRowText, windowText } from '@src/prototype/rules/timesheetEngine';
import {
    EDITED_AFTER_TEXT,
    SubmissionAcknowledgement,
    canSubmitPeriod,
    editedBack,
    firstStepStatus,
    gapCount,
    periodEndOf,
    periodKind,
    periodLabel,
    submitPeriodPhrase,
    datesBetween,
    dayState,
    markDirty,
    reviewPeriod,
    reviewSummary,
} from '@src/prototype/rules/timesheetFiling';
import {
    EXPORT_COLUMNS,
    ImportContext,
    ImportPreview,
    analyseImport,
    exportBreakRow,
    exportEntryRow,
    exportLeaveRow,
    exportRangeError,
    exportStatus,
} from '@src/prototype/rules/timesheetImport';
import { submitNoticeList, submitNoticeTarget, submitNoticeText } from '@src/prototype/rules/timesheetNotify';
import { checkEntryProject } from '@src/prototype/rules/timesheetProjects';

import { auditDay, notifyDispute, withDisputeEndorsement, withOvertimeEndorsement } from './atsDisputes';
import { pushNote } from './atsInbox';
import { leaveViewOf } from './atsLeave';
import { atsReimbursements } from './atsRequests';
import {
    activeOvertimeOn,
    atsCorrections,
    atsOvertime,
    attendanceDay,
    clockNow,
    correctionsOf,
    currentMonth,
    dayLabel,
    getSettings,
    isDayLocked,
    loggedOn,
    managerRef,
    nowIso,
    nowMinutes,
    openSessionBefore,
    overtimeContext,
    overtimeOfEmployee,
    periodDates,
    periodsBetween,
    recordOf,
    saveRecord,
    saveWeek,
    timesheetDay,
    today,
    weekOf,
    weekView,
    weeksSummary,
    atsWorkingFrom,
    breaksOn,
    leaveRowsOn,
    editedAfterSending,
    entriesOn,
    storedPeriodsOf,
    routeContext,
    timesheetRouteFor,
    newTrail,
    activeDayOf,
    scheduleOf,
    publicHolidayOn,
    leaveNameOn,
    timesheetBreaksOn,
} from './atsStore';
import { SYSTEM_ACTOR, actorOf } from '../data/ats-seed';
import { MockEmployee, managerOf } from '../data/employees';
import type { DataMode } from '../envelope';

// PROTOTYPE-SETUP (Overview v4, Slice 5): 'none' mode — nothing is tracked.
const NOT_TRACKED = 'Your company doesn’t track attendance or timesheets.';
const checkInOffMessage = (m: Parameters<typeof hasTracking>[0]) =>
    hasTracking(m) ? 'Check-in is turned off — your company uses timesheets only.' : NOT_TRACKED;

const uid = (prefix: string) => `${prefix}-${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;

const event = (e: MockEmployee, action: HistoryEvent['action'], detail?: string): HistoryEvent => ({
    at: nowIso(),
    actor: actorOf(e, 'EMPLOYEE'),
    action,
    ...(detail ? { detail } : {}),
});

// PROTOTYPE-SETUP (V2): hours-only entries have no times — label them by their hours.
const entryLabel = (x: Pick<TimesheetEntry, 'date' | 'start' | 'end' | 'startNext' | 'endNext' | 'mins'>) =>
    x.start && x.end ? `${dayLabel(x.date)} ${entryTimeText(x)}` : `${dayLabel(x.date)} ${formatDuration(entryMins(x))} (no set time)`;

// ---- overview & attendance --------------------------------------------------------------------------

/**
 * PROTOTYPE-SETUP (Final batch, Slice 5): late check-in deductions by date (this leave year), when check-in is tracked
 * — added to the attendance days the screens show. PROTOTYPE-SETUP (Attendance module): every kind of attendance
 * deduction; with "all of them" on one day, the day shows the larger one.
 */
export const lateDeductionsByDate = (mode: DataMode, e: MockEmployee) => {
    const out = new Map<string, LateDeduction>();
    leaveViewOf(mode, e).lateDeductions.forEach(d => {
        const cur = out.get(d.date);
        if (!cur || d.days > cur.days) out.set(d.date, d);
    });
    return out;
};

/** PROTOTYPE-SETUP (Attendance module): every deduction on each date (the day details panel lists them all). */
const allDeductionsByDate = (mode: DataMode, e: MockEmployee) => {
    const out = new Map<string, DayDeduction[]>();
    leaveViewOf(mode, e).lateDeductions.forEach(x => {
        const one: DayDeduction = { kind: x.kind ?? 'late', minutes: x.minutes ?? x.lateMinutes, nth: x.nth, every: x.every, days: x.days, from: x.from, fromLabel: x.fromLabel, state: x.state, ...(x.reversedOn ? { reversedOn: x.reversedOn } : {}) };
        out.set(x.date, [...(out.get(x.date) ?? []), one]);
    });
    return out;
};

const withLateDeduction =
    (late: Map<string, LateDeduction>, all?: Map<string, DayDeduction[]>) =>
    <D extends AttendanceDay>(d: D): D => {
        const x = late.get(d.date);
        const list = all?.get(d.date);
        const withList = list?.length ? { ...d, deductions: list } : d;
        return x ? { ...withList, lateDeduction: { days: x.days, from: x.from, fromLabel: x.fromLabel, state: x.state, ...(x.reversedOn ? { reversedOn: x.reversedOn } : {}) } } : withList;
    };

export const overviewOf = (mode: DataMode, e: MockEmployee): AtsOverview => {
    const settings = getSettings(mode);
    const t = today();
    // PROTOTYPE-SETUP (Attendance module): the card works on the current session — last night's night shift while it's
    // still open — and an earlier shift never checked out blocks a new check-in.
    const session = activeDayOf(mode, e);
    const day = withLateDeduction(lateDeductionsByDate(mode, e))(attendanceDay(mode, e, session));
    const rec = recordOf(mode, e, session);
    const punch = hasCheckIn(settings.mode) && attTrackedOn(settings, t);
    // PROTOTYPE-SETUP (HR rules, Slice 1): an earlier day still checked in blocks today's check-in.
    const openBefore = punch ? openSessionBefore(mode, e, session) : undefined;
    const open = openBefore && openBefore.date !== session ? openBefore : undefined;
    const canCheckIn = punch && !rec?.checkIn && !open && day.status !== 'on-leave';
    const canCheckOut = punch && Boolean(rec?.checkIn) && !rec?.checkOut;
    const canEndBreak = canCheckOut && day.onBreak;
    let hint: string | undefined;
    if (punch && open) hint = `Check out from ${dayLabel(open.date)} first.`;
    else if (punch && day.status === 'on-leave') hint = `You're on ${day.label ?? 'leave'} today.`;
    else if (punch && rec?.checkOut) hint = `Checked out at ${displayTime(rec.checkOut)}.`;
    const thisWeek = weekView(mode, e, t);
    const ws = thisWeek.week.weekStart;
    const view = overtimeViewOf(mode, e, currentMonth());
    return {
        mode: settings.mode,
        title: titleFor(settings.mode),
        tabs: tabsFor(settings.mode),
        breaksOn: settings.breaksOn,
        today: {
            ...day,
            canCheckIn,
            canCheckOut,
            // PROTOTYPE-SETUP (Timesheet module): no new breaks while recording breaks is off (a running one can end).
            canStartBreak: canCheckOut && !day.onBreak && settings.breaksOn,
            canEndBreak,
            ...(open?.checkIn ? { openFrom: { date: open.date, checkIn: open.checkIn } } : {}),
            ...(hint ? { hint } : {}),
            loggedMinutes: loggedOn(mode, e, t),
            ...(settings.mode === 'attendance' ? { workingFrom: workingFromOf(mode, e) } : {}),
            sessionDate: session,
            ...(rec?.checkIn && !rec.checkOut ? { currentLocation: currentLocationOf(rec) } : {}),
            ...(canCheckIn ? nightNoteOf(mode, e, clockNow()) : {}),
            ...(open?.checkIn ? { forgotten: forgottenOf(mode, e, open) } : {}),
        },
        punch: {
            editIn: settings.punchEdit.in,
            editOut: settings.punchEdit.out,
            locations: settings.locations.filter(l => l.on).map(l => ({ id: l.id, name: l.name, ask: l.ask })),
            autoOut: settings.autoOut,
            windowDays: settings.attWindowDays,
            note: settings.autoOut.on
                ? `Remember to check out. If you forget, you’re checked out automatically at ${displayTime(settings.autoOut.at)} after your shift ends.`
                : REMEMBER_CHECK_OUT_NOTE,
        },
        shift: settings.shift,
        graceMinutes: settings.graceMinutes,
        approvalEnabled: settings.timesheetApproval.enabled,
        // PROTOTYPE-SETUP (Timesheet filing): the filing period covering today (any frequency).
        thisWeek: {
            weekStart: ws,
            periodEnd: periodEndOf(thisWeek.week),
            label: thisWeek.filing.period.label,
            frequency: periodKind(ws, periodEndOf(thisWeek.week), thisWeek.filing.frequency),
            status: thisWeek.week.status,
            loggedMinutes: thisWeek.totals.loggedMinutes,
            expectedMinutes: thisWeek.totals.expectedMinutes,
            autoSubmitOn: thisWeek.filing.autoSubmitOn,
        },
        counts: {
            pendingCorrections: correctionsOf(mode, e).filter(c => c.trail.status.startsWith('PENDING')).length,
            suggestedOvertime: view.stats.suggestedCount,
            pendingOvertime: view.stats.waitingCount,
        },
    };
};

/**
 * Ends a running break at `at`. A break that would end where it started (ended in the same minute, or a session closed
 * on a later day) is dropped — a zero-length break can't be saved in Edit breaks (HR rules, Slice 5).
 */
const endRunningBreak = (breaks: AttendanceBreak[] | undefined, at: string): AttendanceBreak[] =>
    (breaks ?? []).flatMap(b => {
        if (b.end) return [b];
        return toMinutes(at) > toMinutes(b.start) ? [{ ...b, end: at }] : [];
    });

// ---- PROTOTYPE-SETUP (Attendance module): the shift day of a check-in, edits and notifications -------------------

const dayDm = (d: string) => dayjs(d).format('ddd D MMM');

/** Where a check-in at `time` today goes: today, or (night shift, after midnight) last night's shift. */
const checkInDayOf = (mode: DataMode, e: MockEmployee, time: string) => {
    const t = today();
    const y = addDays(t, -1);
    const ys = scheduleOf(mode, e, y);
    return checkInShiftDay({
        today: t,
        time,
        yesterday: {
            shift: ys.shift,
            off: isWeeklyOff(y, ys) || Boolean(publicHolidayOn(mode, y)),
            onLeave: Boolean(leaveNameOn(mode, e, y)),
            hasRecord: Boolean(recordOf(mode, e, y)?.checkIn),
        },
    });
};

/** The popup's note when a check-in now counts toward last night's shift. */
const nightNoteOf = (mode: DataMode, e: MockEmployee, time: string) => {
    const d = checkInDayOf(mode, e, time);
    if (!d.inDays) return {};
    return { nightNote: nightCheckInNote(dayDm(d.date), scheduleOf(mode, e, d.date).shift.start) };
};

/** The forgotten check-out banner: pre-filled with the shift end (editing on), else now; older than the window: now. */
const currentLocationOf = (rec: AttendanceRecord) => {
    const last = dayLocations(rec.locations, rec.checkIn).at(-1);
    return last ? { location: last.location, ...(last.client ? { client: last.client } : {}) } : { location: 'OFFICE' };
};

/** A location's name from the company's work locations ("Client site (Brightline)"). */
const locationName = (mode: DataMode, x: { location: string; client?: string }) => {
    const name = getSettings(mode).locations.find(l => l.id === x.location)?.name ?? locationText(x.location as WorkLocation);
    return x.client ? `${name} (${x.client})` : name;
};

const forgottenOf = (mode: DataMode, e: MockEmployee, open: AttendanceRecord) => {
    const settings = getSettings(mode);
    const { shift } = scheduleOf(mode, e, open.date);
    const inWindow = withinWindow(open.date, today(), settings.attWindowDays);
    const f = forgottenCheckOut({ shiftDay: open.date, shift, editOut: settings.punchEdit.out, inWindow });
    const last = dayLocations(open.locations, open.checkIn).at(-1);
    return { date: open.date, checkIn: open.checkIn!, shiftText: shiftText(shift), prefill: f.prefill, note: f.note, inWindow, ...(last ? { location: { location: last.location, ...(last.client ? { client: last.client } : {}) } } : {}) };
};

/** "{Name} marked their check-in for {date} as …" → level 1, level 2 (people) and Admin / HR, in-app only. */
const notifyEdited = (mode: DataMode, e: MockEmployee, what: 'check-in' | 'check-out', date: string, set: string, recorded: string) => {
    const s = getSettings(mode);
    const text = editedTimeText(e.fullName, what, dayDm(date), set, recorded);
    const targets = new Set<number | 'HR'>(['HR']);
    [s.level1.attendance, s.level2.attendance].forEach(v => {
        if (v === 'MANAGER') {
            const m = managerOf(e);
            if (m) targets.add(m.id);
        } else if (v !== 'NONE') {
            const id = approverPersonId(v);
            targets.add(id ?? 'HR');
        }
    });
    targets.forEach(to =>
        pushNote(mode, { to, kind: 'edited', title: `Edited ${what} time`, text, link: { to: to === 'HR' ? 'payroll-attendance' : 'team-attendance', date } })
    );
};

const audit = (field: string, before: string | null, after: string | null, why: string, by: string) => ({ at: nowIso(), by, field, before, after, why });

const locationOf = (mode: DataMode, body: { location?: string | null; client?: string | null } | undefined) => {
    const locs = getSettings(mode).locations.filter(l => l.on);
    const pick = locs.find(l => l.id === body?.location) ?? locs[0];
    if (!pick) return { location: 'OFFICE' as WorkLocation };
    if (!pick.ask) return { location: pick.id as WorkLocation };
    const client = (body?.client ?? '').trim().slice(0, 60);
    if (!client) throw new RuleError(`Add the name for ${pick.name}.`, 400);
    return { location: pick.id as WorkLocation, client };
};

/**
 * Check in (PROTOTYPE-SETUP, Attendance module): the shift day is worked out (a night-shift check-in after midnight
 * counts toward last night's shift); an edited time (`at`, when HR allows it) can only be earlier than now and keeps
 * the recorded time (inEdited), the audit trail and a note to the approvers and Admin / HR.
 */
export const checkIn = (mode: DataMode, e: MockEmployee, body?: { at?: string | null; location?: string | null; client?: string | null }) => {
    const settings = getSettings(mode);
    if (!hasCheckIn(settings.mode)) throw new RuleError(checkInOffMessage(settings.mode));
    const t = today();
    if (!attTrackedOn(settings, t)) throw new RuleError('Attendance is switched off.');
    const now = clockNow();
    const edited = Boolean(body?.at && body.at !== now);
    const at = edited ? body!.at! : now;
    if (edited && !/^\d\d:\d\d$/.test(at)) throw new RuleError('Enter the check-in time.', 400);
    const where = checkInDayOf(mode, e, at);
    const { date } = where;
    if (recordOf(mode, e, date)?.checkIn) throw new RuleError("You've already checked in today.");
    // PROTOTYPE-SETUP (HR rules, Slice 1): no automatic check-out — the earlier day has to be checked out first.
    const open = openSessionBefore(mode, e, date);
    if (open) throw new RuleError(`Check out from ${dayLabel(open.date)} first.`);
    if (attendanceDay(mode, e, date).status === 'on-leave') throw new RuleError("You're on approved leave today.");
    if (edited) {
        const nowAbs = daysBetween(date, t) * MINUTES_PER_DAY + nowMinutes();
        const problem = editedCheckInProblem({ allowed: settings.punchEdit.in, atAbs: toMinutes(at) + where.inDays * MINUTES_PER_DAY, nowAbs });
        if (problem) throw new RuleError(problem, 400);
    }
    // PROTOTYPE-SETUP (Final batch, Slice 2): the location picked before check-in starts the trail. PROTOTYPE-SETUP
    // (Attendance module): picked in the check-in popup from the company's work locations (Office by default).
    const picked = body?.location ? locationOf(mode, body) : atsWorkingFrom.get(mode)[e.id] ?? locationOf(mode, {});
    saveRecord(mode, {
        employeeId: e.id,
        date,
        checkIn: at,
        checkOut: null,
        outDays: 0,
        ...(where.inDays ? { inDays: where.inDays } : {}),
        ...(edited ? { inEdited: now } : {}),
        breaks: [],
        source: 'ess',
        locations: [{ at, ...picked }],
        audit: [audit('Check-in', null, at, edited ? `Edited by the employee (checked in at ${displayTime(now)})` : 'Checked in', e.fullName)],
    });
    if (edited) notifyEdited(mode, e, 'check-in', date, at, now);
    return overviewOf(mode, e);
};

// ---- where they work from (PROTOTYPE-SETUP: Final batch, Slice 2) ----------------------------------------

/** Where they're working from: the latest stamp today (checked in), else what they picked (default Office). */
const workingFromOf = (mode: DataMode, e: MockEmployee) => {
    const rec = recordOf(mode, e, today());
    const last = rec?.checkIn ? dayLocations(rec.locations, rec.checkIn).at(-1) : undefined;
    const w = last ?? atsWorkingFrom.get(mode)[e.id] ?? { location: 'OFFICE' as const };
    return { location: w.location, ...(w.client ? { client: w.client } : {}) };
};

/**
 * "Working from" (Attendance only mode): before check-in it's remembered for the check-in; while checked in a change
 * is added to today's trail with the time; after check-out the day's trail is final.
 */
export const setWorkingFrom = (mode: DataMode, e: MockEmployee, body: { location?: WorkLocation | null; client?: string | null } | undefined) => {
    if (getSettings(mode).mode !== 'attendance') throw new RuleError('Work location is only asked for when your company tracks attendance only.');
    const where = whereOf(body ?? {});
    const t = today();
    const rec = recordOf(mode, e, t);
    if (rec?.checkOut) throw new RuleError('You’ve checked out for today.');
    atsWorkingFrom.update(mode, all => ({ ...all, [e.id]: where }));
    if (rec?.checkIn) saveRecord(mode, { ...rec, locations: addLocationStamp(dayLocations(rec.locations, rec.checkIn), { at: clockNow(), ...where }) });
    return overviewOf(mode, e);
};

/**
 * Closes a session at now, or (PROTOTYPE-SETUP, Attendance module) at an edited date and time when HR allows it: from
 * the shift day to today, after the check-in and any break start, not later than now. The recorded time is kept
 * (outEdited), with the audit trail and a note to the approvers and Admin / HR. A forgotten shift older than the "how
 * far back" window always records now.
 */
type CheckOutBody = { at?: string | null; date?: string | null; location?: string | null; client?: string | null };

const closeSession = (mode: DataMode, e: MockEmployee, rec: AttendanceRecord, body: CheckOutBody | undefined, why: string) => {
    const settings = getSettings(mode);
    const t = today();
    const now = clockNow();
    const nowAbs = daysBetween(rec.date, t) * MINUTES_PER_DAY + nowMinutes();
    const inAbs = toMinutes(rec.checkIn!) + (rec.inDays ?? 0) * MINUTES_PER_DAY;
    const date = body?.date && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : t;
    const asked = body?.at && /^\d\d:\d\d$/.test(body.at) ? daysBetween(rec.date, date) * MINUTES_PER_DAY + toMinutes(body.at) : null;
    const edited = asked !== null && asked !== nowAbs && withinWindow(rec.date, t, settings.attWindowDays);
    let outAbs = Math.max(nowAbs, inAbs);
    if (edited) {
        const problem = editedCheckOutProblem({
            allowed: settings.punchEdit.out,
            shiftDay: rec.date,
            date,
            today: t,
            atAbs: asked!,
            inAbs,
            breakStarts: (rec.breaks ?? []).map(b => toMinutes(b.start) + (toMinutes(b.start) < toMinutes(rec.checkIn!) ? MINUTES_PER_DAY : 0)),
            nowAbs,
        });
        if (problem) throw new RuleError(problem, 400);
        outAbs = asked!;
    }
    const c = absToClock(outAbs);
    // Checking out ends a running break (a break that would end where it started is dropped).
    const breaks = c.days ? endRunningBreak(rec.breaks, '00:00') : endRunningBreak(rec.breaks, c.time);
    // PROTOTYPE-SETUP (Attendance module): the location picked at check-out (default: the current one); a change is
    // added to the day's timeline at the check-out time and to the audit trail.
    const moved = checkOutLocationChange(dayLocations(rec.locations, rec.checkIn), body?.location ? locationOf(mode, body) : null, c.time);
    const fromName = moved.from ? locationName(mode, moved.from) : '—';
    const toName = moved.to ? locationName(mode, moved.to) : '';
    saveRecord(mode, {
        ...rec,
        checkOut: c.time,
        outDays: c.days,
        ...(edited ? { outEdited: now } : {}),
        breaks,
        ...(moved.to ? { locations: moved.trail } : {}),
        // The check-out location: the one picked, else where they were.
        outLocation: (body?.location ? locationOf(mode, body) : currentLocationOf(rec)) as NonNullable<AttendanceRecord['outLocation']>,
        audit: [
            ...(rec.audit ?? []),
            audit('Check-out', null, c.time, edited ? `Edited by the employee (checked out at ${displayTime(now)})` : why, e.fullName),
            ...(moved.to ? [audit('Location at check-out', fromName, toName, `Changed from ${fromName} to ${toName}`, e.fullName)] : []),
        ],
    });
    if (edited) notifyEdited(mode, e, 'check-out', rec.date, c.time, now);
    return overviewOf(mode, e);
};

export const checkOut = (mode: DataMode, e: MockEmployee, body?: CheckOutBody) => {
    const session = activeDayOf(mode, e);
    const rec = recordOf(mode, e, session);
    if (!rec?.checkIn) throw new RuleError("You haven't checked in today.");
    if (rec.checkOut) throw new RuleError("You've already checked out today.");
    return closeSession(mode, e, rec, body, 'Checked out');
};

/**
 * PROTOTYPE-SETUP (HR rules, Slice 1): checks out of the earlier day still open — now becomes its check-out, with
 * outDays = the days between (Friday closed on Monday = 3); PROTOTYPE-SETUP (Attendance module): or the date and time
 * they left, when HR allows editing the check-out.
 */
export const checkOutPrevious = (mode: DataMode, e: MockEmployee, body?: CheckOutBody) => {
    const settings = getSettings(mode);
    if (!hasCheckIn(settings.mode) && !attendanceWasOn(settings)) throw new RuleError(checkInOffMessage(settings.mode));
    const session = activeDayOf(mode, e);
    const found = openSessionBefore(mode, e, session);
    const open = found && found.date !== session ? found : undefined;
    if (!open?.checkIn) throw new RuleError("You're not checked in from an earlier day.");
    return closeSession(mode, e, open, body, 'Checked out (forgotten check-out)');
};

// ---- breaks (PROTOTYPE-SETUP: HR rules, Slice 1) ---------------------------------------------------------

const todaysOpenRecord = (mode: DataMode, e: MockEmployee) => {
    // PROTOTYPE-SETUP (Attendance module): the current session (last night's night shift while it's open).
    const rec = recordOf(mode, e, activeDayOf(mode, e));
    if (!rec?.checkIn || rec.checkOut) throw new RuleError(BREAK_MESSAGES.notCheckedIn);
    return rec;
};

/** Start break: only while checked in. PROTOTYPE-SETUP (Attendance module): a second start while one runs is ignored. */
export const startBreak = (mode: DataMode, e: MockEmployee) => {
    // PROTOTYPE-SETUP (Timesheet module): Payroll settings → Breaks is off.
    if (!getSettings(mode).breaksOn) throw new RuleError('Your company doesn’t record breaks.');
    const rec = todaysOpenRecord(mode, e);
    if ((rec.breaks ?? []).some(b => !b.end)) return overviewOf(mode, e);
    saveRecord(mode, { ...rec, breaks: [...(rec.breaks ?? []), { start: clockNow(), end: null }] });
    return overviewOf(mode, e);
};

/** End break: ends the running break now. PROTOTYPE-SETUP (Attendance module): with no break running, nothing to do. */
export const endBreak = (mode: DataMode, e: MockEmployee) => {
    const rec = todaysOpenRecord(mode, e);
    if (!(rec.breaks ?? []).some(b => !b.end)) return overviewOf(mode, e);
    saveRecord(mode, { ...rec, breaks: endRunningBreak(rec.breaks, clockNow()) });
    return overviewOf(mode, e);
};

/**
 * Edit today's breaks directly (start, end, description; no overlaps; within check-in → check-out or now).
 * Past days' breaks change only through a correction request.
 */
export const updateTodayBreaks = (mode: DataMode, e: MockEmployee, input: { breaks?: AttendanceBreak[] }) => {
    const rec = recordOf(mode, e, today());
    if (!rec?.checkIn) throw new RuleError(BREAK_MESSAGES.notCheckedIn);
    const breaks = validateBreaks(input?.breaks ?? [], { checkIn: rec.checkIn, checkOut: rec.checkOut, nowMinutes: Math.max(toMinutes(rec.checkIn), nowMinutes()) });
    saveRecord(mode, { ...rec, breaks });
    return overviewOf(mode, e);
};

/**
 * PROTOTYPE-SETUP (HR rules, Slice 3): a break's description, from the timesheet ("Add description"). Any unlocked
 * day; the times themselves don't change here.
 */
export const updateBreakDescription = (mode: DataMode, e: MockEmployee, date: string, index: number, input: { description?: string }) => {
    if (isDayLocked(mode, date)) throw new RuleError(lockReasonFor(date));
    const rec = recordOf(mode, e, date);
    const target = rec?.breaks?.[index];
    if (!rec || !target) throw new RuleError('Break not found.', 404);
    const description = input?.description?.trim().slice(0, 200) ?? '';
    saveRecord(mode, { ...rec, breaks: rec.breaks!.map((b, i) => (i === index ? { start: b.start, end: b.end, ...(description ? { description } : {}) } : b)) });
    return weekView(mode, e, date);
};

const emptyTotals = (): AttendanceTotals => ({
    present: 0,
    late: 0,
    halfDay: 0,
    absent: 0,
    onLeave: 0,
    holidays: 0,
    weeklyOff: 0,
    workedOffDays: 0,
    leftEarly: 0,
    missingCheckOut: 0,
    autoCheckOuts: 0,
    breakMinutes: 0,
    minutesAtWork: 0,
    overtimeMinutes: 0,
    lateMinutes: 0,
});

export const attendanceMonthOf = (
    mode: DataMode,
    e: MockEmployee,
    month: string,
    // PROTOTYPE-SETUP (Attendance tab, Slice 3): the employee's Attendance tab shows only overtime that reaches the
    // HR minimum (days and the month's total). The manager's member view is unchanged.
    opts: { overtimeAtMinimum?: boolean } = {}
): AttendanceMonthView => {
    const settings = getSettings(mode);
    const minimum = settings.overtimeMinimumMinutes;
    const late = withLateDeduction(lateDeductionsByDate(mode, e), allDeductionsByDate(mode, e));
    const days = monthDates(month)
        .map(d => late(attendanceDay(mode, e, d)))
        .map(d => (opts.overtimeAtMinimum ? { ...d, overtimeMinutes: qualifyingOvertime(d.overtimeMinutes, minimum) } : d));
    const totals = days.reduce((acc, d) => {
        // PROTOTYPE-SETUP (HR rules, Slice 2): days still checked in aren't counted yet.
        const counted = !d.open;
        const next = {
            ...acc,
            minutesAtWork: acc.minutesAtWork + (counted ? d.minutesAtWork : 0),
            breakMinutes: acc.breakMinutes + (counted ? d.breakMinutes : 0),
            overtimeMinutes: acc.overtimeMinutes + d.overtimeMinutes,
            lateMinutes: acc.lateMinutes + d.lateMinutes,
        };
        if (d.status === 'present') next.present += 1;
        if (d.status === 'late') next.late += 1;
        if (d.status === 'half-day') next.halfDay += 1;
        if (d.status === 'absent') next.absent += 1;
        if (d.status === 'on-leave') next.onLeave += 1;
        // PROTOTYPE-SETUP (Attendance final, Slice 2): weekday holidays only.
        if (d.status === 'holiday' && !isWeeklyOff(d.date, settings)) next.holidays += 1;
        if (d.status === 'weekly-off') next.weeklyOff += 1;
        if (d.status === 'worked-off-day') next.workedOffDays += 1;
        // PROTOTYPE-SETUP (Attendance module): left early (Late · left early too), missing check-outs, automatic ones.
        if (d.status === 'left-early' || (d.earlyMinutes ?? 0) > 0) next.leftEarly += 1;
        if (d.status === 'missing-check-out') next.missingCheckOut += 1;
        if (d.auto) next.autoCheckOuts += 1;
        return next;
    }, emptyTotals());
    const locked = isDayLocked(mode, monthBounds(month).first);
    return { month, monthLabel: monthLabel(month), days, totals, locked, ...(locked ? { lockReason: lockReasonFor(monthBounds(month).first) } : {}) };
};

// ---- attendance corrections ---------------------------------------------------------------------------

export const correctionsView = (mode: DataMode, e: MockEmployee) =>
    correctionsOf(mode, e).map(c => ({ ...c, statusLabel: trailLabel(c.trail) }));

const HHMM = /^\d{2}:\d{2}$/;

/**
 * PROTOTYPE-SETUP (HR rules, Slice 1): every attendance change is a correction request — the reporting manager,
 * then Payroll. outDays: 0 = check-out the same day, 1 = the next day. A day still checked in has to be checked out
 * first. A past break's change is mentioned in the reason.
 */
/**
 * The checks an attendance correction passes (the form's, and a resubmission's): date, lock, reason, the requested
 * times. Returns the day as recorded and the requested times.
 */
const checkCorrection = (mode: DataMode, e: MockEmployee, input: CorrectionInput) => {
    const settings = getSettings(mode);
    // PROTOTYPE-SETUP (Attendance module): days attendance was tracked can be disputed after it's switched off too.
    if (!hasCheckIn(settings.mode) && !attendanceWasOn(settings)) {
        throw new RuleError(hasTracking(settings.mode) ? 'Attendance disputes are off — your company uses timesheets only.' : NOT_TRACKED);
    }
    const t = today();
    if (!input?.date || input.date > t) throw new RuleError('Pick today or an earlier day.', 400);
    if (input.date < e.dateOfJoin) throw new RuleError('That day is before your joining date.', 400);
    if (isDayLocked(mode, input.date)) throw new RuleError(lockReasonFor(input.date));
    const day = attendanceDay(mode, e, input.date);
    // PROTOTYPE-SETUP (Attendance module): the "how far back" window; not on full-day leave (weekly offs and holidays
    // can be disputed: people can work on them).
    const problem = disputeProblem({ date: input.date, today: t, windowDays: settings.attWindowDays, fullDayLeave: day.status === 'on-leave' && !day.halfLeave && !day.checkIn, employed: day.label !== 'After the last working day' });
    if (problem) throw new RuleError(problem, 400);
    if (!attTrackedOn(settings, input.date) && !day.checkIn) throw new RuleError('Attendance wasn’t on that day.', 400);
    const reason = input.reason?.trim();
    if (!reason) throw new RuleError('Add a reason for the dispute.', 400);
    if (day.open && !day.status.startsWith('missing')) {
        throw new RuleError(day.carried ? 'Still checked in. Check out from the Today panel first.' : 'Check out first, then raise a dispute.');
    }
    const requestedIn = input.checkIn ?? day.checkIn;
    const requestedOut = input.checkOut ?? day.checkOut;
    const outDays = input.outDays ?? (input.checkOut === undefined ? day.outDays : 0);
    if (!requestedIn && !requestedOut) throw new RuleError('Enter the check-in or check-out time.', 400);
    if ((requestedIn && !HHMM.test(requestedIn)) || (requestedOut && !HHMM.test(requestedOut))) {
        throw new RuleError('Enter times as HH:mm.', 400);
    }
    if (!Number.isInteger(outDays) || outDays < 0 || outDays > 1) throw new RuleError('Check-out can be the same day or the next day.', 400);
    if (requestedIn && requestedOut && checkOutMinutes(requestedOut, outDays) <= toMinutes(requestedIn)) {
        throw new RuleError('Check-out must be after check-in. If you left after midnight, choose “Next day”.', 400);
    }
    if (requestedIn === day.checkIn && requestedOut === day.checkOut && outDays === day.outDays) {
        throw new RuleError('Those are already the recorded times.', 400);
    }
    return { day, reason, requested: { checkIn: requestedIn, checkOut: requestedOut, outDays: requestedOut ? outDays : 0 } };
};

/** Open = waiting at any level, or sent back for an update (one open dispute per day). */
const isOpenDispute = (c: AttendanceCorrection) => c.trail.status.startsWith('PENDING') || c.trail.status === 'UPDATE_REQUESTED';

export const createCorrection = (mode: DataMode, e: MockEmployee, input: CorrectionInput, replacing?: string): AttendanceCorrection => {
    const settings = getSettings(mode);
    const { day, reason, requested } = checkCorrection(mode, e, input);
    if (correctionsOf(mode, e).some(c => c.id !== replacing && c.date === input.date && isOpenDispute(c))) {
        throw new RuleError(`There’s already an open dispute for ${dayLabel(input.date)}. Edit it instead.`);
    }
    const at = nowIso();
    const current = { checkIn: day.checkIn, checkOut: day.checkOut, outDays: day.outDays };
    const correction: AttendanceCorrection = {
        id: `ac-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`,
        employeeId: e.id,
        date: input.date,
        current,
        requested,
        reason,
        ...(input.fromTimesheet ? { fromTimesheet: true } : {}),
        // PROTOTYPE-SETUP (Attendance module): plus the extra approval for big changes.
        trail: withDisputeEndorsement(mode, e, startTrail('attendance', managerRef(e), settings, routeContext(e)), current, requested),
        createdAt: at,
        updatedAt: at,
    };
    atsCorrections.update(mode, list => [correction, ...list.filter(x => x.id !== replacing)]);
    auditDay(mode, e.id, input.date, 'Dispute', null, `${requested.checkIn ?? '—'}–${requested.checkOut ?? '—'}`, replacing ? `Dispute edited (${replacing} deleted, ${correction.id} raised): ${reason}` : `Dispute raised: ${reason}`, e.fullName);
    notifyDispute(mode, correction, 'waiting');
    return correction;
};

/**
 * PROTOTYPE-SETUP (Attendance module): edit a dispute any time before final approval (waiting at any level, or sent
 * back): the old request is deleted and a new one starts again at Level 1 (both logged in the day's audit trail).
 */
export const editCorrection = (mode: DataMode, e: MockEmployee, id: string, input: Partial<CorrectionInput> | undefined) => {
    const c = atsCorrections.get(mode).find(x => x.id === id && x.employeeId === e.id);
    if (!c) throw new RuleError('Dispute not found.', 404);
    if (!isOpenDispute(c)) throw new RuleError('This dispute is already decided. Raise a new one if the record is still wrong.');
    return createCorrection(mode, e, { ...(input ?? {}), date: c.date } as CorrectionInput, c.id);
};

export const cancelCorrection = (mode: DataMode, e: MockEmployee, id: string) => {
    const c = atsCorrections.get(mode).find(x => x.id === id && x.employeeId === e.id);
    if (!c) throw new RuleError('Dispute not found.', 404);
    const trail = cancelTrail(c.trail);
    atsCorrections.update(mode, list => list.map(x => (x.id === id ? { ...x, trail, updatedAt: nowIso() } : x)));
    return correctionsView(mode, e);
};

/**
 * PROTOTYPE-SETUP (My team, Slice 1): the employee updates a correction they were asked to update and sends it again —
 * the same checks as a new one; it starts again at the manager.
 */
export const resubmitCorrection = (mode: DataMode, e: MockEmployee, id: string, input: Partial<CorrectionInput> | undefined) => {
    const c = atsCorrections.get(mode).find(x => x.id === id && x.employeeId === e.id);
    if (!c) throw new RuleError('Dispute not found.', 404);
    const { day, reason, requested } = checkCorrection(mode, e, { ...(input ?? {}), date: c.date } as CorrectionInput);
    const at = nowIso();
    const current = { checkIn: day.checkIn, checkOut: day.checkOut, outDays: day.outDays };
    const trail = withDisputeEndorsement(mode, e, resubmitTrail(c.trail, at, e.fullName), current, requested);
    atsCorrections.update(mode, list => list.map(x => (x.id === id ? { ...x, current, requested, reason, trail, updatedAt: at } : x)));
    const next = atsCorrections.get(mode).find(x => x.id === id);
    if (next) notifyDispute(mode, next, 'waiting');
    return correctionsView(mode, e);
};

// ---- timesheet entries ------------------------------------------------------------------------------
// PROTOTYPE-SETUP (Timesheet filing): entries belong to the filing period covering their date (a day, a week or a
// month) and are validated against the company's fields (validateEntry with settings.timesheetFiling.fields).

const assertTimesheets = (mode: DataMode) => {
    if (!hasTimesheets(getSettings(mode).mode)) {
        throw new RuleError(hasTracking(getSettings(mode).mode) ? 'Timesheets are turned off — your company uses attendance only.' : NOT_TRACKED);
    }
};

const assertDayEditable = (mode: DataMode, e: MockEmployee, date: string) => {
    if (date < e.dateOfJoin) throw new RuleError('That day is before your joining date.', 400);
    if (isDayLocked(mode, date)) throw new RuleError(lockReasonFor(date));
    // PROTOTYPE-SETUP (Timesheet update, part 2): only within HR's how-far-back window (these endpoints are the
    // employee's own; HR and managers aren't limited).
    const { tsWindow } = getSettings(mode);
    if (!tsEditable(date, today(), tsWindow)) throw new RuleError(windowText(tsWindow), 400);
};

/** PROTOTYPE-SETUP (HR rules, Slice 3): entries can't overlap recorded breaks either. */
const withBreaks = (mode: DataMode, e: MockEmployee, date: string | undefined, entries: TimesheetEntry[]) =>
    date
        ? [
              ...entries,
              // PROTOTYPE-SETUP (Timesheet module): only the break rows the timesheet shows (Breaks on, attendance + timesheet).
              ...timesheetBreaksOn(mode, e, date).map(b => ({ id: `break:${b.index}`, date, start: b.start, end: b.end, mins: b.minutes, description: b.description || 'Break' })),
              // PROTOTYPE-SETUP (Leave & team, Slice 1): leave / public-holiday rows block overlapping entries.
              ...leaveRowsAsEntries(date, leaveRowsOn(mode, e, date)),
          ]
        : entries;

/**
 * PROTOTYPE-SETUP (Timesheet module): an entry follows the rules of its week — start and end or hours only, and
 * whether tasks may overlap — and the project settings as they are now (checkEntryProject). `before` = the entry being
 * edited (it may keep an archived project, or a code saved while codes were off).
 */
const checkEntry = (mode: DataMode, input: TimesheetEntryInput & { id?: string }, others: TimesheetEntry[], before?: TimesheetEntry) => {
    const settings = getSettings(mode);
    const rules = tsRulesOn(settings, input?.date ?? today());
    const fields = filingFieldsOf({ tsEntry: rules.tsEntry, projectsOn: false, projReq: settings.projReq });
    const { projectCode: typed, ...clean } = validateEntry(input, others, fields, { overlap: rules.tsEntry === 'time' ? rules.tsOverlap : true });
    const code = checkEntryProject(settings, { projectCode: input?.projectCode ?? typed, subCode: input?.subCode }, before);
    return { ...clean, ...code };
};

/**
 * PROTOTYPE-SETUP (Final batch, Slice 1): every entry change saves straight away, in any status, until payroll is
 * processed for the month. A change to a period that's with the manager, with Payroll or approved moves it back to
 * Draft with a baseline (what reviewers compare with) — it has to be submitted again.
 */
const saveEdited = (mode: DataMode, e: MockEmployee, week: TimesheetWeek, entries: TimesheetEntry[], change: HistoryEvent, dates: string[]) => {
    // PROTOTYPE-SETUP (Timesheet v6, Slice 1): the changed dates show as "Saved" until the next submission.
    const back = { ...editedBack(week), dirtyDates: markDirty(week.dirtyDates, dates) };
    const history = [...week.history, change];
    if (back !== week) {
        history.push(event(e, 'EDITED_AFTER_SENDING', `Edited after it was ${EDITED_AFTER_TEXT[back.editedAfter!]}. Needs submitting again.`));
    }
    saveWeek(mode, { ...back, entries: sortEntries(entries), history });
};

export const addEntry = (mode: DataMode, e: MockEmployee, input: TimesheetEntryInput) => {
    assertTimesheets(mode);
    // PROTOTYPE-SETUP (Timesheet update, part 2): a day the employee can't change is refused before the entry's checks.
    if (/^\d{4}-\d{2}-\d{2}$/.test(input?.date ?? '')) assertDayEditable(mode, e, input.date);
    const week = weekOf(mode, e, input?.date ?? '');
    const clean = checkEntry(mode, input, withBreaks(mode, e, input?.date, week.entries));
    assertDayEditable(mode, e, clean.date);
    const entry: TimesheetEntry = { id: uid('te'), ...clean };
    saveEdited(mode, e, week, [...week.entries, entry], event(e, 'ENTRY_ADDED', `${entryLabel(entry)} · ${entry.description}`), [entry.date]);
    return weekView(mode, e, week.weekStart);
};

// ---- template upload (PROTOTYPE-SETUP: Final batch, Slice 3) --------------------------------------------

const importContext = (mode: DataMode, e: MockEmployee): ImportContext => {
    const settingsNow = getSettings(mode);
    const filing = settingsNow.timesheetFiling;
    return {
        today: today(),
        fields: filing.fields,
        projectCodes: filing.projectCodes,
        isLocked: d => isDayLocked(mode, d),
        // PROTOTYPE-SETUP (Timesheet update, part 2): rows older than the how-far-back window are refused.
        outsideWindow: d => (tsEditable(d, today(), settingsNow.tsWindow) ? null : windowRowText(settingsNow.tsWindow)),
        dateOfJoin: e.dateOfJoin,
        existingOn: d => withBreaks(mode, e, d, weekOf(mode, e, d).entries.filter(x => x.date === d)),
        // PROTOTYPE-SETUP (Timesheet module): the project settings and each date's week rules, as for an entry.
        projects: settingsNow,
        rulesOn: d => {
            const r = tsRulesOn(settingsNow, d);
            return { fields: filingFieldsOf({ tsEntry: r.tsEntry, projectsOn: false, projReq: settingsNow.projReq }), overlap: r.tsEntry === 'time' ? r.tsOverlap : true };
        },
    };
};

/** Checks an uploaded CSV (nothing is saved): matched columns, and each row ready or why not. */
export const previewImport = (mode: DataMode, e: MockEmployee, body: { csv?: string } | undefined): ImportPreview => {
    assertTimesheets(mode);
    return analyseImport(body?.csv ?? '', importContext(mode, e));
};

/** Imports the ready rows as draft entries (each period they touch is edited, as by hand). */
export const importTimesheet = (mode: DataMode, e: MockEmployee, body: { csv?: string } | undefined) => {
    const preview = previewImport(mode, e, body);
    const ready = (preview.rows ?? []).filter(r => r.ready && r.entry);
    if (!ready.length) throw new RuleError(preview.error ?? 'Nothing in the file is ready to import.', 400);
    ready.forEach(r => {
        const week = weekOf(mode, e, r.entry!.date);
        // PROTOTYPE-SETUP (Timesheet v6, Slice 4): a downloaded row with a new description updates that entry.
        const old = r.replaces ? week.entries.find(x => x.id === r.replaces) : undefined;
        if (old) {
            const after: TimesheetEntry = { ...old, ...r.entry!, id: old.id };
            saveEdited(mode, e, week, week.entries.map(x => (x.id === r.replaces ? after : x)), event(e, 'ENTRY_EDITED', `Imported from a file: ${entryLabel(after)} · ${after.description}`), [after.date]);
            return;
        }
        const entry: TimesheetEntry = { id: uid('te'), ...r.entry! };
        saveEdited(mode, e, week, [...week.entries, entry], event(e, 'ENTRY_ADDED', `Imported from a file: ${entryLabel(entry)} · ${entry.description}`), [entry.date]);
    });
    return { imported: ready.length };
};

/**
 * PROTOTYPE-SETUP (Timesheet v6, Slice 4): "Download timesheet" — every entry from → to (at most a year), with its
 * Status, and the recorded breaks as rows with Location "Break"; sorted by date and time.
 */
export const timesheetExportOf = (mode: DataMode, e: MockEmployee, from: string, to: string) => {
    assertTimesheets(mode);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from ?? '') || !/^\d{4}-\d{2}-\d{2}$/.test(to ?? '')) throw new RuleError('Pick a valid date range.', 400);
    const why = exportRangeError(from, to);
    if (why) throw new RuleError(why, 400);
    // PROTOTYPE-SETUP (Timesheet module): codes are downloaded while project codes are on (required or optional).
    const { projectsOn } = getSettings(mode);
    const start = from < e.dateOfJoin ? e.dateOfJoin : from;
    const rows: { key: string; cells: string[] }[] = [];
    let entries = 0;
    let loggedMinutes = 0;
    if (start <= to) {
        periodsBetween(mode, e, start, to).forEach(w => {
            w.entries
                .filter(x => x.date >= start && x.date <= to)
                .forEach(x => {
                    entries += 1;
                    loggedMinutes += x.mins;
                    rows.push({ key: `${x.date} ${x.start ?? '99:99'} 1`, cells: exportEntryRow(x, exportStatus(w, x.date), projectsOn) });
                });
        });
        datesBetween(start, to < today() ? to : today()).forEach(d =>
            (timesheetBreaksOn(mode, e, d).length ? breaksAsEntries(d, breaksOn(mode, e, d)) : []).forEach(b => rows.push({ key: `${d} ${b.start} 0`, cells: exportBreakRow(b) }))
        );
        // PROTOTYPE-SETUP (Leave & team, Slice 1): leave / public-holiday rows (Location "Leave" / "Public holiday").
        datesBetween(start, to).forEach(d =>
            leaveRowsOn(mode, e, d).forEach(r => rows.push({ key: `${d} ${r.start} 0`, cells: exportLeaveRow(d, r, exportStatus(weekOf(mode, e, d), d)) }))
        );
    }
    rows.sort((a, b) => a.key.localeCompare(b.key));
    return { rows: [[...EXPORT_COLUMNS] as string[], ...rows.map(r => r.cells)], entries, loggedMinutes };
};

/** The stored period holding an entry (any period of the employee's). */
const weekWithEntry = (mode: DataMode, e: MockEmployee, entryId: string) => {
    const week = storedPeriodsOf(mode, e).find(w => w.entries.some(x => x.id === entryId));
    if (!week) throw new RuleError('Entry not found.', 404);
    return week;
};

export const editEntry = (mode: DataMode, e: MockEmployee, entryId: string, input: TimesheetEntryInput) => {
    assertTimesheets(mode);
    const week = weekWithEntry(mode, e, entryId);
    const before = week.entries.find(x => x.id === entryId)!;
    assertDayEditable(mode, e, before.date);
    const date = input?.date ?? '';
    if (date < week.weekStart || date > periodEndOf(week)) throw new RuleError('Keep the entry within the same filing period.', 400);
    const clean = checkEntry(mode, { ...input, id: entryId }, withBreaks(mode, e, date, week.entries), before);
    assertDayEditable(mode, e, clean.date);
    const after = { id: entryId, ...clean };
    saveEdited(mode, e, week, week.entries.map(x => (x.id === entryId ? after : x)), event(e, 'ENTRY_EDITED', `${entryLabel(after)} · ${after.description}`), [before.date, after.date]);
    return weekView(mode, e, week.weekStart);
};

export const deleteEntry = (mode: DataMode, e: MockEmployee, entryId: string) => {
    assertTimesheets(mode);
    const week = weekWithEntry(mode, e, entryId);
    const entry = week.entries.find(x => x.id === entryId)!;
    assertDayEditable(mode, e, entry.date);
    saveEdited(mode, e, week, week.entries.filter(x => x.id !== entryId), event(e, 'ENTRY_DELETED', `${entryLabel(entry)} · ${entry.description}`), [entry.date]);
    return weekView(mode, e, week.weekStart);
};

/** PROTOTYPE-SETUP (Timesheet filing): a period's review (missing fields, overlaps, gaps over 5 minutes). */
export const reviewOf = (view: TimesheetWeekView) =>
    reviewPeriod({ days: view.days, fields: view.filing.fields, mode: view.mode, today: today() });

/** PROTOTYPE-SETUP (Final batch, Slice 1): the period's attendance, sent with the timesheet (days up to today). */
export const attendanceSnapshot = (mode: DataMode, e: MockEmployee, week: TimesheetWeek): SubmittedAttendanceDay[] | undefined => {
    if (!hasCheckIn(getSettings(mode).mode)) return undefined;
    return periodDates(week)
        .filter(d => d <= today() && d >= e.dateOfJoin)
        .map(d => attendanceDay(mode, e, d))
        .map(d => ({ date: d.date, status: d.status, checkIn: d.checkIn, checkOut: d.checkOut, outDays: d.outDays, minutesAtWork: d.minutesAtWork, breakMinutes: d.breakMinutes }));
};

/**
 * Submitting a period, with its attendance. PROTOTYPE-SETUP (Final batch, Slice 1): it goes to the manager; with no
 * manager (the CEO) straight to Payroll, or approved when the company has no level 2 for timesheets. `note` = the
 * review summary: what an automatic submission didn't stop for, or what the employee acknowledged.
 */
export const submitWeekRecord = (
    mode: DataMode,
    week: TimesheetWeek,
    e: MockEmployee,
    auto: boolean,
    note?: string
): TimesheetWeek => {
    const at = nowIso();
    const settings = getSettings(mode);
    // PROTOTYPE-SETUP (Settings, Slice 1): who it goes to at each level is fixed now (level 1 per settings; no level 1
    // → straight to level 2, or approved when there's none either).
    const route = timesheetRouteFor(mode, e);
    // PROTOTYPE-SETUP (Timesheet update): a resubmission of a period edited after it was sent is a change; it needs
    // approval with "Approval for changes after submission" on, anything else with "Approval when submitted" on. Both
    // use this one route. Otherwise it's approved straight away (and the history says why).
    const change = Boolean(week.editedAfter || week.baselineEntries);
    const need = needsApproval(settings, change);
    // PROTOTYPE-SETUP (Timesheet update, part 2): Level 1 → endorser (extra approval) → Level 2, from the first step
    // there is.
    const status: TimesheetWeek['status'] = need ? firstStepStatus(route) : 'APPROVED';
    let again = week.editedAfter ? 'Submitted again after edits' : 'Submitted';
    if (week.status === 'SENT_BACK') again = 'Resubmitted after changes';
    let skipped = route.l1 ? '' : ' No reporting manager, so it skipped level 1.';
    if (!need) skipped = change ? ' Changes don’t need approval.' : ' No approval needed.';
    let approvedWhy = 'Auto-approved — no reporting manager.';
    if (!need) approvedWhy = change ? 'Changes after submission don’t need approval. Kept in the history.' : 'Approval is off: approved when submitted.';
    const t = settings.timesheetApproval;
    const f = settings.timesheetFiling.frequency;
    let autoWhen = weekdayName(t.submissionWeekday);
    if (f === 'DAILY') autoWhen = 'for the day';
    else if (f === 'MONTHLY') autoWhen = 'for the month';
    const submitted: TimesheetWeek = {
        ...week,
        status,
        route,
        submittedAt: at,
        sentAt: at,
        autoSubmitted: auto,
        attendance: attendanceSnapshot(mode, e, week),
        // PROTOTYPE-SETUP (My team, Slice 1): a new round — the manager approves it again before Payroll sees it.
        managerDecision: undefined,
        // PROTOTYPE-SETUP (Timesheet v6, Slice 1): submitted — nothing is "Saved" any more.
        dirtyDates: [],
        ...(status === 'APPROVED'
            ? { approvedEntries: week.entries, baselineEntries: null, editedAfter: undefined, decision: { by: SYSTEM_ACTOR, at, comment: approvedWhy } }
            : { decision: undefined, sentBackBy: undefined }),
        history: [
            ...week.history,
            auto
                ? {
                      at,
                      actor: SYSTEM_ACTOR,
                      action: 'AUTO_SUBMITTED',
                      detail: `Auto-submitted ${autoWhen} at ${displayTime(t.submissionTime)}${note ? ` · not reviewed: ${note}` : ''}.${skipped}`,
                  }
                : event(e, 'SUBMITTED', `${again}${note ? ` with ${note}` : ''}.${skipped}`),
        ],
    };
    return submitted;
};

/**
 * PROTOTYPE-SETUP (Timesheet update, part 2): sends a period (by hand or auto-submit) and tells people: "Timesheet
 * submitted" / "Timesheet changed" (email + in-app) to the step it's waiting at, or the reporting manager when it
 * needed no approval, plus the "Email notifications" people. Returns the saved record.
 */
export const sendWeek = (mode: DataMode, week: TimesheetWeek, e: MockEmployee, auto: boolean, note?: string) => {
    const change = Boolean(week.editedAfter || week.baselineEntries);
    const sent = submitWeekRecord(mode, week, e, auto, note);
    saveWeek(mode, sent);
    const target = submitNoticeTarget({ status: sent.status, route: sent.route ?? { l1: null, l2: null }, managerId: managerOf(e)?.id ?? null });
    const cc = getSettings(mode).emailCc.timesheet;
    const phrase = submitPeriodPhrase(sent.weekStart, periodEndOf(sent), getSettings(mode).timesheetFiling.frequency);
    const { title, text } = submitNoticeText(e.fullName, phrase, change, sent.status === 'APPROVED');
    submitNoticeList(target, cc.on ? cc.people : [], e.id).forEach(({ to, copy }) =>
        pushNote(mode, { to, kind: 'timesheet', title, text, link: to === 'HR' ? null : { to: 'team-approvals', date: sent.weekStart }, email: true, ...(copy ? { copy: true } : {}) })
    );
    return sent;
};

/** PROTOTYPE-SETUP (Timesheet module): "Log the missing time to submit: Mon 14 Dec — 30m not logged; …". */
export const shortError = (items: ShortItem[]) =>
    `Log the missing time to submit: ${items
        .map(x => `${x.kind === 'week' ? `Week of ${dayjs(x.weekStart).format('D MMM')}` : dayjs(x.date).format('ddd D MMM')} — ${shortText(x)}`)
        .join('; ')}.`;

const weekdayName = (w: string) => w.charAt(0) + w.slice(1).toLowerCase();

/**
 * PROTOTYPE-SETUP (Timesheet filing): the employee submits a draft period (once it has started) or resubmits a
 * sent-back one. Entries missing a required field stop it (the screen shows them first); overlaps and gaps don't —
 * the screen warns and the employee acknowledges, and what they acknowledged goes in the history. A period that is
 * already sent can't be submitted again (a repeated click gets an error, not a second submission).
 */
export const submitWeek = (mode: DataMode, e: MockEmployee, periodStart: string, body?: { acknowledged?: SubmissionAcknowledgement }) => {
    assertTimesheets(mode);
    const view = weekView(mode, e, periodStart);
    const { week } = view;
    if (week.weekStart > today()) throw new RuleError("You can't submit a period that hasn't started.");
    if (!canSubmitPeriod({ status: week.status, allDaysLocked: view.days.every(d => d.locked && !d.windowLocked), start: week.weekStart, today: today() })) {
        const why: Record<string, string> = {
            SUBMITTED: `This timesheet is already with ${view.employee.managerName ?? 'your manager'}.`,
            WITH_PAYROLL: 'This timesheet is already with Payroll.',
            APPROVED: 'This timesheet is already approved. Edit an entry if something needs to change.',
        };
        throw new RuleError(why[week.status] ?? 'This timesheet can no longer be submitted.');
    }
    const review = reviewOf(view);
    if (review.issues.length) {
        const n = new Set(review.issues.map(i => i.entryId)).size;
        throw new RuleError(`${n} ${n === 1 ? 'entry needs' : 'entries need'} more details before you submit: ${review.issues[0].message}`, 400);
    }
    // PROTOTYPE-SETUP (Timesheet module): a short period (time not logged, per day or across the week) can't go.
    if (view.short.length) throw new RuleError(shortError(view.short), 422);
    const ack = body?.acknowledged ?? {};
    const acknowledged = reviewSummary({ ...review, overlaps: ack.overlaps ? review.overlaps : [], gaps: ack.gaps ? review.gaps : [] });
    sendWeek(mode, week, e, false, acknowledged || undefined);
    return weekView(mode, e, week.weekStart);
};

/** The review behind an automatic submission's history note (nothing is stopped or asked). */
export const autoSubmitNote = (mode: DataMode, e: MockEmployee, week: TimesheetWeek) => {
    const review = reviewOf(weekView(mode, e, week.weekStart));
    return review.overlaps.length || gapCount(review) || review.issues.length ? reviewSummary(review) : undefined;
};

// ---- timesheet notices (PROTOTYPE-SETUP: HR rules, Slice 3) ------------------------------------------

/** How far back "Needs your action" looks for sent-back periods and pending changes. */
const NOTICE_LOOKBACK_DAYS = 26 * 7;

/** "Needs your action" for the Timesheet tab, across all filing periods (the last 26 weeks). */
export const timesheetNoticesOf = (mode: DataMode, e: MockEmployee): TimesheetNotices => {
    const settings = getSettings(mode);
    const t = today();
    const manager = managerRef(e)?.name ?? 'HR';
    const from = addDays(t, -NOTICE_LOOKBACK_DAYS) > e.dateOfJoin ? addDays(t, -NOTICE_LOOKBACK_DAYS) : e.dateOfJoin;
    const weeks =
        hasTimesheets(settings.mode) && from <= t
            ? periodsBetween(mode, e, from, t).flatMap((w): TimesheetNotices['weeks'] => {
                  const periodEnd = periodEndOf(w);
                  // PROTOTYPE-SETUP (Timesheet v6, Slice 3): "Go to day" — the first changed date, else the first working day.
                  const goTo = () =>
                      w.dirtyDates?.[0] ?? periodDates(w).find(d => d <= t && timesheetDay(mode, e, d, entriesOn(mode, e, d)).expectedMinutes > 0) ?? w.weekStart;
                  if (w.status === 'SENT_BACK')
                      return [{ weekStart: w.weekStart, periodEnd, kind: 'sent-back' as const, text: w.decision?.comment ?? 'Your manager asked for an update.', goTo: goTo() }];
                  // PROTOTYPE-SETUP (Final batch, Slice 1): edited after it was sent — it needs submitting again.
                  return w.status === 'DRAFT' && editedAfterSending(w)
                      ? [{ weekStart: w.weekStart, periodEnd, kind: 'edited' as const, text: `Edited after it was sent. Submit it again so ${manager} can re-approve it.`, goTo: goTo() }]
                      : [];
              })
            : [];
    const open = settings.mode === 'both' ? openSessionBefore(mode, e, t) : undefined;
    const { suggestions } = overtimeViewOf(mode, e, currentMonth());
    return {
        weeks,
        ...(open?.checkIn ? { openFrom: { date: open.date, checkIn: open.checkIn } } : {}),
        ...(suggestions.length
            ? { overtime: { days: suggestions.length, minutes: suggestions.reduce((s, x) => s + x.minutes, 0), goTo: suggestions.map(x => x.date).sort()[0] } }
            : {}),
    };
};

// ---- timesheet month --------------------------------------------------------------------------------

export const timesheetMonthOf = (mode: DataMode, e: MockEmployee, month: string): TimesheetMonthView => {
    const t = today();
    const days = monthDates(month).map(date => {
        const d = timesheetDay(mode, e, date, entriesOn(mode, e, date));
        const period = weekOf(mode, e, date);
        const state = dayState({
            date,
            hasEntries: d.entries.length > 0,
            onLeave: d.attendance.status === 'on-leave' || Boolean(d.attendance.halfLeave),
            offDay: ['holiday', 'weekly-off'].includes(d.attendance.status),
            approvalEnabled: getSettings(mode).timesheetApproval.enabled,
            period,
        });
        // PROTOTYPE-SETUP (Leave & team, Slice 2): a weekday public holiday with nothing logged by hand.
        const publicHoliday = d.attendance.status === 'holiday' && !isWeeklyOff(date, getSettings(mode)) && d.entries.length === 0;
        return {
            date,
            ...(state ? { state } : {}),
            ...(publicHoliday ? { publicHoliday } : {}),
            loggedMinutes: d.loggedMinutes,
            expectedMinutes: d.expectedMinutes,
            status: d.attendance.status,
            ...(d.attendance.label ? { label: d.attendance.label } : {}),
            hasOutsideFlag: Boolean(d.outsideCheckIn),
            locked: d.locked,
            extra: d.attendance.overtimeMinutes,
        };
    });
    return {
        employee: { id: e.id, name: e.fullName, employeeId: e.employeeId, designation: e.designation, department: e.department },
        month,
        monthLabel: monthLabel(month),
        days: days.map(({ extra, ...d }) => d),
        weeks: weeksSummary(mode, e, month),
        totals: days.reduce(
            (acc, d) => ({
                loggedMinutes: acc.loggedMinutes + d.loggedMinutes,
                expectedMinutes: acc.expectedMinutes + (d.date < t ? d.expectedMinutes : 0),
                daysNothingLogged: acc.daysNothingLogged + (d.date < t && d.expectedMinutes > 0 && d.loggedMinutes === 0 ? 1 : 0),
                extraMinutes: acc.extraMinutes + d.extra,
            }),
            { loggedMinutes: 0, expectedMinutes: 0, daysNothingLogged: 0, extraMinutes: 0 }
        ),
    };
};

/** PROTOTYPE-SETUP (Timesheet filing): every filing period overlapping from → to (the Timesheet tab loads a range). */
export const timesheetPeriodsOf = (mode: DataMode, e: MockEmployee, from: string, to: string, opts: { readOnly?: boolean } = {}) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || to < from) throw new RuleError('Pick a valid date range.', 400);
    if (addDays(from, 62) < to) throw new RuleError('Ask for at most two months at a time.', 400);
    return periodsBetween(mode, e, from, to).map(w => weekView(mode, e, w.weekStart, opts));
};

/** "12–18 Oct 2026" for a period record. */
export const periodLabelOf = (w: TimesheetWeek) => periodLabel(w.weekStart, periodEndOf(w));

// ---- overtime ---------------------------------------------------------------------------------------------

const SUGGESTION_LOOKBACK_DAYS = 45;

const suggestionsOf = (mode: DataMode, e: MockEmployee): OvertimeSuggestion[] => {
    const settings = getSettings(mode);
    if (!hasTracking(settings.mode)) return []; // 'none': nothing to calculate overtime from
    const t = today();
    const basis = overtimeBasisFor(settings.mode);
    return Array.from({ length: SUGGESTION_LOOKBACK_DAYS }, (_, i) => addDays(t, -(i + 1)))
        .filter(d => d >= e.dateOfJoin && !isDayLocked(mode, d))
        .map(d => ({ d, ctx: overtimeContext(mode, e, d) }))
        .filter(({ d, ctx }) =>
            shouldSuggestOvertime({
                date: d,
                today: t,
                extraMinutes: ctx.extraMinutes,
                minimumMinutes: settings.overtimeMinimumMinutes,
                hasRequest: Boolean(activeOvertimeOn(mode, e, d)),
                open: ctx.open,
                pendingCorrection: ctx.pendingCorrection,
            })
        )
        .map(({ d, ctx }) => {
            let reason = `Logged ${formatDuration(ctx.loggedMinutes)} — ${formatDuration(ctx.extraMinutes)} over the day`;
            if (basis === 'attendance' && ctx.checkIn && ctx.checkOut) {
                reason = `Checked in ${displayTime(ctx.checkIn)}, out ${displayTimeOn(ctx.checkOut, ctx.outDays)} — ${formatDuration(ctx.extraMinutes)} beyond your shift`;
            }
            const day = attendanceDay(mode, e, d);
            if (day.status === 'worked-off-day') reason = `Worked ${formatDuration(ctx.extraMinutes)} on a ${day.label?.includes('holiday') ? 'holiday' : 'weekly off'}`;
            return { date: d, minutes: ctx.extraMinutes, basis, reason };
        });
};

export const overtimeViewOf = (mode: DataMode, e: MockEmployee, month: string): OvertimeView => {
    const settings = getSettings(mode);
    const requests = overtimeOfEmployee(mode, e);
    const suggestions = suggestionsOf(mode, e);
    return {
        month,
        stats: {
            approvedMinutesThisMonth: requests.filter(o => o.trail.status === 'APPROVED' && o.date.startsWith(month)).reduce((s, o) => s + o.minutes, 0),
            waitingCount: requests.filter(o => o.trail.status.startsWith('PENDING')).length,
            suggestedCount: suggestions.length,
        },
        suggestions,
        requests: requests.map(o => ({ ...o, context: overtimeContext(mode, e, o.date), statusLabel: trailLabel(o.trail) })),
        basis: overtimeBasisFor(settings.mode),
        minimumMinutes: settings.overtimeMinimumMinutes,
    };
};

export const createOvertime = (mode: DataMode, e: MockEmployee, input: OvertimeInput): OvertimeRequest => {
    // PROTOTYPE-SETUP (Settings, Slice 3): overtime works in every mode — in Neither the employee claims it by hand
    // (there's nothing to suggest it from).
    const settings = getSettings(mode);
    const t = today();
    validateOvertimeInput(input, t);
    if (input.date < e.dateOfJoin) throw new RuleError('That day is before your joining date.', 400);
    if (isDayLocked(mode, input.date)) throw new RuleError(lockReasonFor(input.date));
    if (activeOvertimeOn(mode, e, input.date)) throw new RuleError(`You already have an overtime request for ${dayLabel(input.date)}.`);
    const at = nowIso();
    const request: OvertimeRequest = {
        id: `ot-${Date.now().toString(36)}`,
        employeeId: e.id,
        kind: input.kind,
        date: input.date,
        minutes: Math.round(input.minutes),
        description: input.description?.trim() || (input.kind === 'worked' ? 'Extra hours worked' : ''),
        basis: overtimeBasisFor(settings.mode),
        // PROTOTYPE-SETUP (Attendance module): plus the extra approval for longer overtime.
        trail: withOvertimeEndorsement(mode, e, startTrail('overtime', managerRef(e), settings, routeContext(e)), input.minutes),
        createdAt: at,
        updatedAt: at,
    };
    atsOvertime.update(mode, list => [request, ...list]);
    return request;
};

/**
 * PROTOTYPE-SETUP (My team, Slice 1): update an overtime request that was sent back (date, time, note) and send it
 * again — the same checks as a new one; it starts again at the manager.
 */
export const resubmitOvertime = (mode: DataMode, e: MockEmployee, id: string, input: Partial<OvertimeInput> | undefined) => {
    const o = atsOvertime.get(mode).find(x => x.id === id && x.employeeId === e.id);
    if (!o) throw new RuleError('Overtime request not found.', 404);
    const next: OvertimeInput = {
        kind: o.kind,
        date: input?.date ?? o.date,
        minutes: Math.round(Number(input?.minutes ?? o.minutes)),
        description: input?.description ?? o.description,
    };
    validateOvertimeInput(next, today());
    if (next.date < e.dateOfJoin) throw new RuleError('That day is before your joining date.', 400);
    if (isDayLocked(mode, next.date)) throw new RuleError(lockReasonFor(next.date));
    const other = activeOvertimeOn(mode, e, next.date);
    if (other && other.id !== id) throw new RuleError(`You already have an overtime request for ${dayLabel(next.date)}.`);
    const at = nowIso();
    const trail = withOvertimeEndorsement(mode, e, resubmitTrail(o.trail, at, e.fullName), next.minutes);
    atsOvertime.update(mode, list =>
        list.map(x => (x.id === id ? { ...x, date: next.date, minutes: next.minutes, description: next.description?.trim() || x.description, trail, updatedAt: at } : x))
    );
    return overtimeViewOf(mode, e, currentMonth());
};

export const cancelOvertime = (mode: DataMode, e: MockEmployee, id: string) => {
    const o = atsOvertime.get(mode).find(x => x.id === id && x.employeeId === e.id);
    if (!o) throw new RuleError('Overtime request not found.', 404);
    const trail = cancelTrail(o.trail);
    atsOvertime.update(mode, list => list.map(x => (x.id === id ? { ...x, trail, updatedAt: nowIso() } : x)));
    return overtimeViewOf(mode, e, currentMonth());
};

/**
 * PROTOTYPE-SETUP (Settings, Slice 1): "Approval: Arjun Mehta (manager), then Payroll team." for each request type — who
 * a new request would go to, by name (the employee's forms).
 */
export const approvalLinesOf = (mode: DataMode, e: MockEmployee) =>
    Object.fromEntries(
        (['attendance', 'overtime', 'leave', 'reimbursement', 'timesheet'] as const).map(t => [t, approvalLineFor(newTrail(mode, t, e), managerRef(e)?.id ?? null)])
    ) as Record<'attendance' | 'overtime' | 'leave' | 'reimbursement' | 'timesheet', string>;

/**
 * PROTOTYPE-SETUP (Settings, Slice 5): the claim form's rules — the categories (limit, receipt), the claim window, and
 * what this employee has already claimed per category and month (approved, pending or update requested).
 */
export const reimbursementRulesOf = (mode: DataMode, e: MockEmployee) => {
    const rules = getSettings(mode).reimbursements;
    const usage = new Map<string, number>();
    atsReimbursements
        .get(mode)
        .filter(c => c.employeeId === e.id && !c.withdrawn && countsAgainstLimit(c.trail.status))
        .forEach(c => {
            const key = `${c.category.toLowerCase()}|${c.expenseDate.slice(0, 7)}`;
            usage.set(key, (usage.get(key) ?? 0) + c.totalPay);
        });
    return {
        ...rules,
        today: today(),
        usage: [...usage.entries()].map(([k, amount]) => ({ category: k.split('|')[0], month: k.split('|')[1], amount })),
    };
};

/** Already claimed in a category and month (for the limit). */
export const claimedIn = (mode: DataMode, e: MockEmployee, category: string, month: string) =>
    atsReimbursements
        .get(mode)
        .filter(c => c.employeeId === e.id && !c.withdrawn && countsAgainstLimit(c.trail.status))
        .filter(c => c.category.toLowerCase() === category.toLowerCase() && c.expenseDate.slice(0, 7) === month)
        .reduce((n, c) => n + c.totalPay, 0);
