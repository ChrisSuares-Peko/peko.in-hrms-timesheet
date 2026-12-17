// PROTOTYPE-SETUP (Timesheet update): what the Submit day / week / month popup shows for the selected day's period
// (the prototype's SubmitPeriodModal), the same on the workspace and the Overview card:
//   nothing ... no day is due yet ("Days are submitted once they’ve happened and you’ve checked out.")
//   short ..... time not logged: "Log the missing time to submit", Review entries only
//   issues .... entries missing a required field: Review entries only
//   sent ...... already submitted ("… is already submitted. Editing an entry in it means submitting it again.")
//   confirm ... "Submit the week of 14–20 Dec?", "5 days · 45h logged.", who it goes to, "Submit for approval" / "Submit"
// Unit tests: ./__tests__/submitPopup.test.ts.
import { formatDuration } from '@src/prototype/rules/attendance';
import { missingMinutes, periodProgress } from '@src/prototype/rules/timesheetEngine';
import { PERIOD_NOUN, entryIssues, periodKind, submitPeriodPhrase, submitPeriodTitle } from '@src/prototype/rules/timesheetFiling';

import type { TimesheetDay, TimesheetWeekView } from '../types';

export type SubmitPopupKind = 'nothing' | 'short' | 'issues' | 'sent' | 'confirm';

/** The period's days as the engine checks them. */
export const dayChecks = (days: TimesheetDay[]) =>
    days.map(d => ({ date: d.date, target: d.expectedMinutes, logged: d.loggedMinutes, gaps: d.gaps, due: d.due, rules: d.rules, offDay: d.attendance.status === 'weekly-off' }));

/** "day" / "week" / "month" — the period's kind by its dates (Submit day / week / month). */
export const periodWord = (v: TimesheetWeekView) => PERIOD_NOUN[periodKind(v.filing.period.start, v.filing.period.end, v.filing.frequency)];

/** The workspace's submit block: "Week of 14 Dec", "Logged X of Y", and "Log 2h more to submit" or the auto-submit line. */
export const submitBlockOf = (v: TimesheetWeekView) => {
    const p = periodProgress(dayChecks(v.days));
    const missing = missingMinutes(v.short);
    return {
        title: submitPeriodTitle(v.filing.period.start, v.filing.period.end, v.filing.frequency),
        word: periodWord(v),
        logged: p.logged,
        target: p.target,
        line: v.short.length ? `Log ${formatDuration(Math.max(1, missing))} more to submit` : v.filing.autoText,
        short: v.short.length > 0,
    };
};

/** A resubmission of a period edited after it was sent: a change (the "for changes" switch applies). */
export const isChange = (v: TimesheetWeekView) => Boolean(v.week.editedAfter || v.week.baselineEntries);

export const submitPopupOf = (v: TimesheetWeekView) => {
    const phrase = submitPeriodPhrase(v.filing.period.start, v.filing.period.end, v.filing.frequency);
    const word = periodWord(v);
    const p = periodProgress(dayChecks(v.days));
    const change = isChange(v);
    const need = change ? v.filing.approval.change : v.filing.approval.submit;
    const to = v.employee.managerName ?? 'Payroll';
    const issues = v.days.flatMap(d => d.entries.flatMap(e => entryIssues(e, d.fields ?? v.filing.fields).map(message => ({ date: d.date, entryId: e.id, message }))));
    let kind: SubmitPopupKind = 'confirm';
    if (!v.canSubmit && v.week.status !== 'DRAFT' && v.week.status !== 'SENT_BACK') kind = 'sent';
    else if (!p.days) kind = 'nothing';
    else if (issues.length) kind = 'issues';
    else if (v.short.length) kind = 'short';
    let note = need ? `It goes to ${to} for approval.` : 'Approval is off, so it’s recorded as approved straight away.';
    if (change) note = need ? 'These are changes to a submitted timesheet. They go to the approvers again.' : 'Changes don’t need approval: they’re saved and kept in the history.';
    let toast = need ? `Sent to ${to} for approval` : 'Submitted. No approval needed.';
    if (change && need) toast = `Changes sent to ${to} for approval`;
    return {
        kind,
        word,
        title: kind === 'confirm' ? `Submit ${phrase}?` : `Submit ${word}`,
        summary: `${p.days} day${p.days === 1 ? '' : 's'} · ${formatDuration(p.logged)} logged.`,
        note,
        button: need ? 'Submit for approval' : 'Submit',
        toast,
        sentText: `${phrase.charAt(0).toUpperCase()}${phrase.slice(1)} is already submitted. Editing an entry in it means submitting it again.`,
        nothingText: `Nothing to submit for ${phrase} yet. Days are submitted once they’ve happened${v.mode === 'both' ? ' and you’ve checked out' : ''}.`,
        issues,
    };
};
