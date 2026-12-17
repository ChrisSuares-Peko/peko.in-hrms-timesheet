// PROTOTYPE-SETUP (Timesheet update, part 2): who hears about a timesheet, and what it says (pure; the store sends).
//   submit / resubmit ... an email (with the in-app notice) to the step it's waiting at — Level 1, the endorser or
//                         Level 2 (a team step = Admin / HR) — or, when it was approved straight away (no approval
//                         needed), the reporting manager (Admin / HR with no manager); plus the "Email notifications"
//                         people. Never the employee themself, never anyone twice.
import type { ApprovalStep, TimesheetStatus } from '@src/domains/attendanceTimesheet/types';

export type NoticeTo = number | 'HR';

const stepTarget = (step: Pick<ApprovalStep, 'role' | 'approverId'> | null | undefined): NoticeTo | null => {
    if (!step) return null;
    return step.role === 'MANAGER' && step.approverId ? step.approverId : 'HR';
};

/** The person (or Admin / HR) a period waits with after it's sent, or who's told when it needed no approval. */
export const submitNoticeTarget = (input: {
    status: TimesheetStatus;
    route: { l1: ApprovalStep | null; lx?: ApprovalStep | null; l2: ApprovalStep | null };
    managerId: number | null;
}): NoticeTo => {
    const { status, route } = input;
    if (status === 'SUBMITTED') return stepTarget(route.l1) ?? 'HR';
    if (status === 'WITH_ENDORSER') return stepTarget(route.lx) ?? 'HR';
    if (status === 'WITH_PAYROLL') return stepTarget(route.l2) ?? 'HR';
    return input.managerId ?? 'HR';
};

/** Everyone told about a submission: the target first, then the chosen people (no repeats, never the employee). */
export const submitNoticeList = (target: NoticeTo, copies: (number | null)[], employeeId: number) =>
    [...new Set<NoticeTo>([target, ...copies.filter((p): p is number => p !== null)])]
        .filter(to => to !== employeeId)
        .map(to => ({ to, copy: to !== target }));

/** "Timesheet submitted" / "Timesheet changed" and "Rohan Mehta submitted their timesheet for the week of 14–20 Dec. It’s waiting for approval." */
export const submitNoticeText = (name: string, phrase: string, change: boolean, approved: boolean) => ({
    title: change ? 'Timesheet changed' : 'Timesheet submitted',
    text: `${name} ${change ? 'changed' : 'submitted'} their timesheet for ${phrase}. ${approved ? 'No approval needed.' : 'It’s waiting for approval.'}`,
});
