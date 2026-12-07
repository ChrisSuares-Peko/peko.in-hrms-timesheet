// PROTOTYPE-SETUP (Attendance module): My team → Team member summary — besides the attendance month and timesheets
// (their own endpoints): who they are (email, shift), this year's holidays ("Worked" when they worked on one), their
// overtime requests and reimbursement claims with the month's approved totals, and what's waiting on this manager.
import type { MemberSummaryView } from '@src/domains/attendanceTimesheet/types';
import { trailLabel } from '@src/prototype/rules/attendance';

import { holidaysOf } from './atsHolidays';
import { atsReimbursements } from './atsRequests';
import { atsOvertime, attendanceDay, personRef, recordOf, today } from './atsStore';
import { waitingWithPerson } from './atsTeam';
import { MockEmployee } from '../data/employees';
import type { DataMode } from '../envelope';

const stateOf = (status: string) => {
    if (status === 'APPROVED') return 'approved' as const;
    if (status === 'REJECTED') return 'rejected' as const;
    if (status === 'UPDATE_REQUESTED') return 'update_requested' as const;
    if (status === 'CANCELLED') return 'cancelled' as const;
    return 'pending' as const;
};

export const memberSummaryOf = (mode: DataMode, e: MockEmployee, viewer: MockEmployee): MemberSummaryView => {
    const t = today();
    const year = t.slice(0, 4);
    const month = t.slice(0, 7);
    const holidays = holidaysOf(mode)
        .filter(h => h.date.startsWith(year))
        .map(h => ({ date: h.date, name: h.name, past: h.date < t, worked: Boolean(recordOf(mode, e, h.date)?.checkIn) }))
        .sort((a, b) => Number(a.past) - Number(b.past) || (a.past ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)));
    const overtime = atsOvertime
        .get(mode)
        .filter(o => o.employeeId === e.id)
        .sort((a, b) => b.date.localeCompare(a.date))
        .map(o => ({ id: o.id, date: o.date, minutes: o.minutes, note: o.description, statusLabel: trailLabel(o.trail), state: stateOf(o.trail.status), waitingForYou: waitingWithPerson(o.trail, viewer.id) }));
    const claims = atsReimbursements
        .get(mode)
        .filter(c => c.employeeId === e.id && !c.withdrawn)
        .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate))
        .map(c => ({ id: c.id, date: c.expenseDate, amount: c.totalPay, category: c.category, statusLabel: trailLabel(c.trail), state: stateOf(c.trail.status), waitingForYou: waitingWithPerson(c.trail, viewer.id) }));
    return {
        employee: personRef(e),
        email: e.email,
        shiftText: attendanceDay(mode, e, t).shiftText ?? '',
        holidays,
        overtime,
        overtimeApprovedMinutes: overtime.filter(o => o.state === 'approved' && o.date.startsWith(month)).reduce((s, o) => s + o.minutes, 0),
        reimbursements: claims,
        reimbursementsApproved: claims.filter(c => c.state === 'approved' && c.date.startsWith(month)).reduce((s, c) => s + c.amount, 0),
    };
};
