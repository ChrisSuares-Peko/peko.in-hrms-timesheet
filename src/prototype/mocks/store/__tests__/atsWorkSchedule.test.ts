// PROTOTYPE-SETUP (Attendance module): work days and shifts — a change applies from its date (today or later);
// earlier days keep the shift they had.
import { beforeEach, describe, expect, it } from 'vitest';

import { addDays } from '@src/prototype/rules/attendance';

import { findEmployee } from '../../data/employees';
import { attendanceDay, scheduleOf, settingsLogOf, today } from '../atsStore';
import { addCompanyShift, addEmployeeShift, removeShiftChange, workScheduleView } from '../atsWorkSchedule';
import { resetAllCollections } from '../persistentStore';

const M = 'dummy' as const;
const rahul = findEmployee('ACME-003')!;
const DAY = { start: '09:30', end: '18:30' };
const NIGHT = { start: '22:00', end: '06:00' };

beforeEach(() => resetAllCollections());

describe('work schedule', () => {
    it('an employee’s night shift from tomorrow: today and earlier keep the day shift', () => {
        const tomorrow = addDays(today(), 1);
        addEmployeeShift(M, String(rahul.id), { from: tomorrow, shift: NIGHT, weeklyOff: ['SATURDAY', 'SUNDAY'] });
        expect(scheduleOf(M, rahul, today()).shift).toEqual(DAY);
        expect(scheduleOf(M, rahul, tomorrow).shift).toEqual(NIGHT);
        expect(attendanceDay(M, rahul, tomorrow).shiftText).toBe('10:00 PM–6:00 AM (next day)');
        expect(workScheduleView(M).employees.find(e => e.employee.id === rahul.id)!.upcoming).toHaveLength(1);
        expect(settingsLogOf(M, 'att')[0]).toMatchObject({ label: `Shift: ${rahul.fullName}`, after: expect.stringContaining('10:00 PM–6:00 AM') });
    });
    it('a change can’t start in the past; one that hasn’t started can be removed', () => {
        expect(() => addCompanyShift(M, { from: addDays(today(), -1), shift: DAY, weeklyOff: [] })).toThrow(/today or a later date/);
        const from = addDays(today(), 5);
        addCompanyShift(M, { from, shift: { start: '10:00', end: '19:00' }, weeklyOff: ['SUNDAY'] });
        expect(scheduleOf(M, rahul, from).shift).toEqual({ start: '10:00', end: '19:00' });
        removeShiftChange(M, { from });
        expect(scheduleOf(M, rahul, from).shift).toEqual(DAY);
        expect(() => removeShiftChange(M, { from: today() })).toThrow(/hasn’t started/);
    });
});
