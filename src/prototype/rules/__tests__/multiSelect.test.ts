// PROTOTYPE-SETUP (Attendance module): the reusable MultiSelect's text and matching rules.
import { describe, expect, it } from 'vitest';

import { matchesAny, multiSelectText, togglePicked } from '../multiSelect';

const L: Record<string, string> = { late: 'Late', absent: 'Absent', early: 'Left early' };

describe('MultiSelect', () => {
    it('says All with the total, names one or two, counts three or more', () => {
        expect(multiSelectText('Status', [], k => L[k], 21)).toBe('Status: All (21)');
        expect(multiSelectText('Status', ['late', 'absent'], k => L[k], 21)).toBe('Status: Late, Absent');
        expect(multiSelectText('Status', ['late', 'absent', 'early'], k => L[k], 21)).toBe('Status: 3 selected');
    });
    it('matches anyone when nothing is ticked, else anyone with any ticked status', () => {
        expect(matchesAny([], ['late'])).toBe(true);
        expect(matchesAny(['late', 'absent'], ['absent'])).toBe(true);
        expect(matchesAny(['late', 'absent'], ['present'])).toBe(false);
    });
    it('toggles in the order of the options', () => {
        const order = ['present', 'late', 'absent'];
        expect(togglePicked(['absent'], 'late', order)).toEqual(['late', 'absent']);
        expect(togglePicked(['late', 'absent'], 'late', order)).toEqual(['absent']);
    });
});
