// PROTOTYPE-SETUP: ESS Service 1 (V2) — the Timesheet tab's status card for the period in focus: the status chip,
// one status line and the right action, as in the prototype.
// PROTOTYPE-SETUP (Timesheet filing): the card is the filing period's — a day, a week or a month, per the company's
// frequency — with ‹ › to the previous / next period, a summary (logged time, entries) and the period's warnings
// (overlaps, gaps over 5 minutes, entries missing details; click to review them).
// PROTOTYPE-SETUP (Final batch, Slices 1 and 3): every change saves straight away. PROTOTYPE-SETUP (Timesheet v6,
// Slice 3): no Submit here — it's in the view bar, for the current view. Lines:
//   Draft ............ "Draft. Changes save automatically. Auto-submits {Friday} at {11:00 PM}."
//   Edited ........... "Edited after it was sent. Submit again to get it re-approved. Changes save automatically. …"
//   With manager ..... "With {manager} since {23 Oct}. You can still edit it, but it goes back to draft and needs submitting again."
//   With Payroll ..... "Approved by {manager}, now with Payroll. Editing moves it back to draft."
//   Approved ......... "Approved. You can still edit it until payroll is processed; edits need submitting again."
//   Update requested . "{manager} asked for an update: {comment} Update it, then submit again." (My team, Slice 1)
//   Payroll processed: an explanation, no action.
// PROTOTYPE-SETUP (Timesheet update): with both approval switches off a period is still submitted (approved straight
// away): "Draft. … Submitting records it straight away (no approval)." / "Submitted. No approval needed. …".
// PROTOTYPE-SETUP (Timesheet module): a short period says "{X} not logged yet. A week can't be submitted until its
// hours are logged." (click to review); overlaps and gaps are no longer listed as warnings (they block or are fine).
import { LeftOutlined, RightOutlined, WarningOutlined } from '@ant-design/icons';
import { Button, Skeleton } from 'antd';
import dayjs from 'dayjs';

import { ESS_CARD } from '@src/components/ess/essTokens';
import StatusTag from '@src/components/peko/StatusTag';
import { displayTime, formatDuration } from '@src/prototype/rules/attendance';
import { shortLine } from '@src/prototype/rules/timesheetEngine';
import { FREQUENCY_LABEL, PERIOD_NOUN, PeriodReview, gapCount, periodKind } from '@src/prototype/rules/timesheetFiling';

import { WEEK_STATUS } from '../components/format';
import type { TimesheetWeekView } from '../types';

export const WeekChip = ({ view }: { view: TimesheetWeekView }) => {
    if (!view.approvalEnabled) return <StatusTag className="!m-0">{view.week.status === 'DRAFT' ? 'Draft' : 'Submitted · no approval'}</StatusTag>;
    const chip = WEEK_STATUS[view.week.status];
    return (
        <StatusTag color={chip.color} className="!m-0">
            {chip.label}
        </StatusTag>
    );
};

/** "Every change saves automatically. …" / "Sent for approval. …" — under the Submit button. */
export const submitNote = (sent: boolean, approvalOn = true) => {
    if (!approvalOn)
        return sent ? 'Submitted. Editing an entry moves it back to draft.' : 'Every change saves automatically. It’s only submitted when you submit, or at auto-submit.';
    return sent
        ? 'Sent for approval. Editing an entry moves it back to draft.'
        : 'Every change saves automatically. It’s only sent for approval when you submit, or at auto-submit.';
};

/** The status line for the period, per the prototype. */
export const statusLine = (view: TimesheetWeekView, today: string) => {
    const { week, filing } = view;
    const mgr = view.employee.managerName ?? 'HR';
    if (view.editMode === 'locked') return 'Payroll is processed for this period, so it can’t be changed.';
    const auto = filing.autoSubmitOn
        ? ` Auto-submits ${filing.frequency === 'WEEKLY' ? dayjs(filing.autoSubmitOn).format('dddd') : dayjs(filing.autoSubmitOn).format('ddd, D MMM')} at ${displayTime(filing.autoSubmitAt)}.`
        : '';
    if (!view.approvalEnabled) {
        if (week.status !== 'DRAFT') return 'Submitted. No approval needed. You can still edit it until payroll is processed; edits need submitting again.';
        if (filing.period.start > today) return `This period starts on ${dayjs(filing.period.start).format('ddd, D MMM')}. You can log planned work now and submit it once it has started.`;
        return `Draft. Changes save automatically. Submitting records it straight away (no approval).${auto}`;
    }
    switch (week.status) {
        case 'SENT_BACK': {
            const by = week.sentBackBy === 'PAYROLL' ? 'Payroll' : week.decision?.by.name ?? mgr;
            return `${by} asked for an update: ${week.decision?.comment ?? ''} Update it, then submit again.`;
        }
        case 'SUBMITTED': {
            const since = week.submittedAt ? ` since ${dayjs(week.submittedAt).format('D MMM')}` : '';
            return `With ${mgr}${since}. You can still edit it, but it goes back to draft and needs submitting again.`;
        }
        // PROTOTYPE-SETUP (Timesheet update, part 2): the extra approval step.
        case 'WITH_ENDORSER':
            return `Approved by ${week.managerDecision?.by.name ?? mgr}, now with ${view.waitingWith ?? 'the endorser'}. Editing moves it back to draft.`;
        case 'WITH_PAYROLL':
            return `Approved by ${week.managerDecision?.by.name ?? mgr}, now with Payroll. Editing moves it back to draft.`;
        case 'APPROVED':
            return 'Approved. You can still edit it until payroll is processed; edits need submitting again.';
        default:
            if (filing.period.start > today) return `This period starts on ${dayjs(filing.period.start).format('ddd, D MMM')}. You can log planned work now and submit it once it has started.`;
            return week.baselineEntries && week.editedAfter
                ? `Edited after it was sent. Submit again to get it re-approved. Changes save automatically.${auto}`
                : `Draft. Changes save automatically.${auto}`;
    }
};

export interface WeekStatusCardProps {
    view: TimesheetWeekView | null;
    today: string;
    /** PROTOTYPE-SETUP (Timesheet filing): the period's checks. */
    review?: PeriodReview | null;
    /** Previous / next filing period. */
    onStepPeriod?: (dir: 1 | -1) => void;
    /** Show the warnings (overlaps, gaps, missing details) with the entries they concern. */
    onReview?: () => void;
    /** PROTOTYPE-SETUP (HR rules, Slice 3): no card of its own (inside the Notices panel). */
    bare?: boolean;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;


const WeekStatusCard = ({ view, today, review, onStepPeriod, onReview, bare = false }: WeekStatusCardProps) => {
    const shell = bare ? '' : ESS_CARD;
    if (!view) {
        return (
            <section aria-label="Filing period" className={shell}>
                <Skeleton active title={false} paragraph={{ rows: 3 }} />
            </section>
        );
    }
    const { week, filing } = view;
    const open = week.status === 'DRAFT' || week.status === 'SENT_BACK';
    const entries = week.entries.length;
    const checks = review && open ? review : null;
    const warnings = checks
        ? [
              checks.issues.length > 0 && `${plural(new Set(checks.issues.map(i => i.entryId)).size, 'entry', 'entries')} missing details`,
              !checks.short && checks.overlaps.length > 0 && plural(checks.overlaps.length, 'overlap'),
              !checks.short && gapCount(checks) > 0 && `${plural(gapCount(checks), 'gap')} over 5 min`,
              checks.short?.length && shortLine(checks.short, PERIOD_NOUN[periodKind(filing.period.start, filing.period.end, filing.frequency)]),
          ].filter((x): x is string => Boolean(x))
        : [];

    return (
        <section aria-label="Filing period" className={shell} data-filing-period={filing.period.start}>
            <div className="flex items-center gap-1">
                {onStepPeriod && (
                    <Button size="small" type="text" icon={<LeftOutlined />} aria-label="Previous filing period" onClick={() => onStepPeriod(-1)} />
                )}
                <div className="min-w-0">
                    <h3 className={`m-0 truncate font-medium text-[var(--peko-text)] ${bare ? 'text-sm' : 'text-base'}`}>{filing.period.label}</h3>
                    <span className="block text-[11px] text-[var(--peko-muted)]">
                        {FREQUENCY_LABEL[periodKind(filing.period.start, filing.period.end, filing.frequency)]} timesheet
                    </span>
                </div>
                {onStepPeriod && (
                    <Button size="small" type="text" icon={<RightOutlined />} aria-label="Next filing period" onClick={() => onStepPeriod(1)} />
                )}
                <span className="flex-1" />
                <WeekChip view={view} />
            </div>
            <p className="m-0 mt-2 text-xs text-[var(--peko-muted)]" data-period-summary>
                {formatDuration(view.totals.loggedMinutes)} logged · {plural(entries, 'entry', 'entries')}
            </p>
            {warnings.length > 0 && (
                <button
                    type="button"
                    onClick={onReview}
                    className="mt-1.5 flex w-full cursor-pointer items-start gap-1.5 rounded-lg border-0 bg-[var(--peko-warning-bg)] px-2 py-1.5 text-left text-xs text-[var(--peko-text)] hover:bg-[#FFF1B8]"
                    data-period-warnings
                >
                    <WarningOutlined className="mt-0.5" />
                    <span className="min-w-0 flex-1">{warnings.join(' · ')}</span>
                    <span className="whitespace-nowrap font-medium">Review</span>
                </button>
            )}
            <p className="my-2 break-words text-[13px] text-[var(--peko-text-2)]" data-status-line>
                {statusLine(view, today)}
            </p>
        </section>
    );
};

export default WeekStatusCard;
