// PROTOTYPE-SETUP (Attendance module): the background jobs. The real server runs them every few minutes; the mock runs
// them on requests, at most once a minute per data set:
//   auto check-out ........ auto check-out on: an open session is checked out at the set time, the first time it comes
//                           round after the shift ends (auto flag, audit "System", in-app note; never suggests overtime)
//   missing check-out ..... 1 hour after the shift ends, once per shift (email + in-app); not on days off
//   deduction notices ..... once per deduction, in-app only (the deductions that exist when the jobs first run are
//                           taken as already notified, so the demo data doesn't flood the inbox)
//   attendance off ........ applied by getSettings on its date (see atsStore.runAttendanceOffJob)
import dayjs from 'dayjs';

import { MINUTES_PER_DAY, addDays, displayTime, formatDuration, isWeeklyOff, shiftSpan, toMinutes } from '@src/prototype/rules/attendance';
import { ATT_NOTES, absToClock, autoCheckOutDue, deductionReason, reminderDue } from '@src/prototype/rules/attendanceEngine';
import { DEDUCTION_KIND_LABEL } from '@src/prototype/rules/leave';

import { pushNote } from './atsInbox';
import { leaveViewOf } from './atsLeave';
import { lifeOf } from './atsRequests';
import { employeesFor, getSettings, nowIso, nowMinutes, publicHolidayOn, recordOf, saveRecord, scheduleOf, today } from './atsStore';
import { createCollection } from './persistentStore';
import type { DataMode } from '../envelope';

interface JobState {
    /** Shifts already reminded (employee id + shift day). */
    reminded: Record<string, true>;
    /** Deductions already notified (employee id + date + kind). */
    notified: Record<string, true>;
    /** The first run has marked the existing deductions as notified. */
    started: boolean;
}

export const atsJobState = createCollection<JobState>('ats-attendance-jobs', () => ({ reminded: {}, notified: {}, started: false }));

const lastRun = new Map<DataMode, string>();
const dayText = (d: string) => dayjs(d).format('ddd D MMM');

/** Runs every job once. `force` ignores the once-a-minute limit (tests, demo controls). */
export const runAttendanceJobs = (mode: DataMode, force = false) => {
    const minute = `${today()}T${nowMinutes()}`;
    if (!force && lastRun.get(mode) === minute) return;
    lastRun.set(mode, minute);
    const settings = getSettings(mode);
    if (!settings.attendanceOn && !settings.attOffRanges.length) return;
    const t = today();
    const now = nowMinutes();
    const state = atsJobState.get(mode);
    const reminded = { ...state.reminded };
    const notified = { ...state.notified };
    employeesFor(mode).forEach(e => {
        const life = lifeOf(mode, e);
        if (life.exitDate && life.exitDate < t) return;
        for (let i = 0; i <= 7; i += 1) {
            const k = addDays(t, -i);
            const rec = recordOf(mode, e, k);
            if (rec?.checkIn && !rec.checkOut) {
                const { shift, weeklyOff } = scheduleOf(mode, e, k);
                const key = `${e.id}|${k}`;
                const offDay = isWeeklyOff(k, { weeklyOff }) || Boolean(publicHolidayOn(mode, k));
                const inAbs = toMinutes(rec.checkIn) + (rec.inDays ?? 0) * MINUTES_PER_DAY;
                const auto = settings.autoOut.on ? autoCheckOutDue({ date: k, today: t, nowMinutes: now, shift, at: settings.autoOut.at, inAbs, open: true }) : null;
                if (auto !== null) {
                    const c = absToClock(auto);
                    saveRecord(mode, {
                        ...rec,
                        checkOut: c.time,
                        outDays: c.days,
                        auto: true,
                        breaks: (rec.breaks ?? []).map(b => (b.end ? b : { ...b, end: c.time })),
                        audit: [...(rec.audit ?? []), { at: nowIso(), by: 'System', field: 'Check-out', before: null, after: c.time, why: 'Auto check-out set in attendance settings' }],
                    });
                    const n = ATT_NOTES.auto(dayText(k), displayTime(c.time), dayText(addDays(k, c.days)));
                    pushNote(mode, { to: e.id, kind: 'auto', ...n, link: { to: 'attendance', date: k } });
                } else if (reminderDue({ date: k, today: t, nowMinutes: now, shift, open: true, offDay, reminded: Boolean(reminded[key]) })) {
                    reminded[key] = true;
                    const n = ATT_NOTES.reminder(dayText(k), displayTime(shift.end), shiftSpan(shift).night);
                    pushNote(mode, { to: e.id, kind: 'reminder', ...n, link: { to: 'attendance', date: k }, email: true });
                }
            }
        }
        // Deduction notices: once per deduction (in-app only).
        leaveViewOf(mode, e)
            .lateDeductions.filter(d => d.state === 'deducted')
            .forEach(d => {
                const key = `${e.id}|${d.date}|${d.kind ?? 'late'}`;
                if (notified[key]) return;
                notified[key] = true;
                if (!state.started) return;
                const kind = d.kind ?? 'late';
                const reason = deductionReason({ kind, minutes: d.minutes ?? d.lateMinutes, nth: d.nth ?? 1, every: d.every ?? 1 }, formatDuration);
                pushNote(mode, {
                    to: e.id,
                    kind: 'deduction',
                    title: `${DEDUCTION_KIND_LABEL[kind]} on ${dayText(d.date)} · −${d.days} day`,
                    text: `${reason}. ${d.from === 'LOP' ? 'Taken as loss of pay.' : `Deducted from ${d.fromLabel} leave.`} If the record is wrong, raise a dispute.`,
                    link: { to: 'attendance', date: d.date },
                });
            });
    });
    atsJobState.set(mode, { reminded, notified, started: true });
};
