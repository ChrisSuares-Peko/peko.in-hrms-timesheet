// PROTOTYPE-SETUP (Timesheet update): Payroll settings → Timesheet → Submission (how often, and auto-submit) and
// Approval (two switches, one approval flow), from the prototype's TsSubmitPanel and TsApprovalPanel. Both apply
// straight away once saved (not dated).
import type { ReactNode } from 'react';

import { Button, Card, Flex, InputNumber, Select, Switch, TimePicker, Typography } from 'antd';
import dayjs from 'dayjs';

import StatusTag from '@src/components/peko/StatusTag';
import { weekSpanText, weekdayOrder } from '@src/prototype/rules/attendance';
import { APPROVAL_LEVEL_TEXT, approvalLevel } from '@src/prototype/rules/timesheetEngine';
import { PERIOD_NOUN, frequencyLine } from '@src/prototype/rules/timesheetFiling';

import { CardTitle } from './settingsUi';
import type { FilingFrequency, Weekday } from '../../types';

const { Text } = Typography;

const dayName = (d: Weekday) => d.charAt(0) + d.slice(1).toLowerCase();

export interface SubmissionDraft {
    frequency: FilingFrequency;
    tsAuto: boolean;
    submissionWeekday: Weekday;
    submissionTime: string;
}

export const SubmissionCard = ({
    value: v,
    onChange,
    onRunNow,
    running,
}: {
    value: SubmissionDraft;
    onChange: (patch: Partial<SubmissionDraft>) => void;
    /** "Run auto-submit now (demo)" — prototype only. */
    onRunNow: () => void;
    running: boolean;
}) => {
    const per = PERIOD_NOUN[v.frequency];
    return (
        <Card
            size="small"
            title={<CardTitle title="Submission" tip="How often employees submit their timesheet. Changes apply straight away: anything already submitted stays as it is." />}
            data-ts-submission
        >
            <Flex vertical gap={14}>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <Flex vertical gap={6} className="min-w-0">
                        <Text className="text-[13px] font-medium">Submit timesheets</Text>
                        <Select
                            value={v.frequency}
                            onChange={frequency => onChange({ frequency })}
                            options={[
                                { value: 'DAILY', label: 'Daily' },
                                { value: 'WEEKLY', label: 'Weekly' },
                                { value: 'MONTHLY', label: 'Monthly' },
                            ]}
                            className="!w-[180px]"
                            aria-label="Submit timesheets"
                        />
                        <Text type="secondary" className="text-xs">
                            {frequencyLine(v.frequency)} Changing it regroups draft timesheets; submitted ones keep their dates.
                        </Text>
                    </Flex>
                    <Flex vertical gap={6} className="min-w-0" data-auto-submit>
                        <Text className="text-[13px] font-medium">Auto-submit</Text>
                        <Flex align="center" gap={10}>
                            <Switch checked={v.tsAuto} onChange={tsAuto => onChange({ tsAuto })} aria-label="Auto-submit" />
                            <Text className="text-sm">{v.tsAuto ? 'On' : 'Off'}</Text>
                        </Flex>
                        {v.tsAuto ? (
                            <Flex align="center" gap={8} wrap="wrap">
                                {v.frequency === 'WEEKLY' ? (
                                    <Select
                                        value={v.submissionWeekday}
                                        onChange={submissionWeekday => onChange({ submissionWeekday })}
                                        options={weekdayOrder().map(w => ({ value: w, label: `Every ${dayName(w)}` }))}
                                        className="!w-[170px]"
                                        aria-label="Auto-submit day"
                                    />
                                ) : (
                                    <Text className="text-sm">{v.frequency === 'DAILY' ? 'Every working day' : 'Last day of the month'}</Text>
                                )}
                                <Text className="text-sm">at</Text>
                                <TimePicker
                                    value={dayjs(v.submissionTime, 'HH:mm')}
                                    onChange={t => t && onChange({ submissionTime: t.format('HH:mm') })}
                                    format="h:mm A"
                                    use12Hours
                                    minuteStep={15}
                                    allowClear={false}
                                    className="!w-[130px]"
                                    aria-label="Auto-submit time"
                                />
                            </Flex>
                        ) : (
                            <Text type="secondary" className="text-xs">
                                Employees submit with the Submit button.
                            </Text>
                        )}
                    </Flex>
                </div>
                {v.tsAuto && (
                    <Flex align="center" gap={10} wrap="wrap">
                        <Text type="secondary" className="min-w-[240px] flex-1 text-xs">
                            Auto-submit sends every {per} that’s fully logged and not yet submitted. A {per} with time missing isn’t sent; the employee gets a
                            notice to finish it.
                        </Text>
                        <Button onClick={onRunNow} loading={running}>
                            Run auto-submit now (demo)
                        </Button>
                    </Flex>
                )}
                {/* PROTOTYPE-SETUP (Timesheet update, part 2): the week comes from the payroll cycle. */}
                <Text type="secondary" className="text-xs" data-week-span>
                    Weeks run {weekSpanText()}, as set in the payroll cycle.
                </Text>
            </Flex>
        </Card>
    );
};

const SwitchRow = ({ title, on, onChange, onText, offText }: { title: string; on: boolean; onChange: (on: boolean) => void; onText: string; offText: string }) => (
    <Flex align="center" gap={12} className="border-t border-[var(--peko-border)] pt-3 first:border-t-0 first:pt-0">
        <Flex vertical gap={2} className="min-w-0 flex-1">
            <Text className="text-sm font-medium">{title}</Text>
            <Text type="secondary" className="text-xs">
                {on ? onText : offText}
            </Text>
        </Flex>
        <Switch checked={on} onChange={onChange} aria-label={title} />
    </Flex>
);

export const ApprovalCard = ({
    submit,
    change,
    frequency,
    onChange,
}: {
    submit: boolean;
    change: boolean;
    frequency: FilingFrequency;
    onChange: (patch: { tsApprSubmit?: boolean; tsApprChange?: boolean }) => void;
}) => {
    const level = approvalLevel({ tsApprSubmit: submit, tsApprChange: change });
    let color: 'success' | 'warning' | 'default' = 'default';
    if (level === 'full') color = 'success';
    else if (level !== 'none') color = 'warning';
    return (
        <Card
            size="small"
            title={
                <CardTitle
                    title="Approval"
                    tip="Full: every submission and every later change is approved. Partial: only one of them is. None: timesheets are recorded as approved when they’re submitted, and changes are only kept in the history. Payroll for a month can’t be processed while a timesheet in it is waiting for approval."
                />
            }
            extra={
                <StatusTag color={color} className="!m-0" data-approval-level={level}>
                    {APPROVAL_LEVEL_TEXT[level]}
                </StatusTag>
            }
            data-timesheet-approval
        >
            <Flex vertical gap={12}>
                <SwitchRow
                    title="Approval when submitted"
                    on={submit}
                    onChange={tsApprSubmit => onChange({ tsApprSubmit })}
                    onText={`Each submitted ${PERIOD_NOUN[frequency]} goes to the approvers below before it counts for payroll.`}
                    offText="Submitted timesheets are approved straight away."
                />
                <SwitchRow
                    title="Approval for changes after submission"
                    on={change}
                    onChange={tsApprChange => onChange({ tsApprChange })}
                    onText="If an employee changes a timesheet after submitting it, the change goes to the same approvers below."
                    offText="Changes after submission are saved and kept in the history, with no approval."
                />
            </Flex>
        </Card>
    );
};

/** PROTOTYPE-SETUP (Timesheet update, part 2): how far back employees can log or change time (0 = no limit). */
export const WindowCard = ({ value, onChange }: { value: number; onChange: (tsWindow: number) => void }) => (
    <Card
        size="small"
        title={
            <CardTitle
                title="How far back employees can log or change time"
                tip="Covers adding, editing and deleting entries, and uploading a timesheet file. Older days are read-only for the employee; HR and managers can still change them. Months are never locked, so this stops changes to old payroll months."
            />
        }
        data-ts-window
    >
        <Flex align="center" gap={8} wrap="wrap">
            <Text className="text-[13px] font-medium">Days back</Text>
            <InputNumber
                min={0}
                max={3650}
                precision={0}
                value={value}
                onChange={n => onChange(Math.max(0, Math.round(Number(n ?? 0))))}
                className="!w-[90px]"
                aria-label="Days back"
            />
            <Text type="secondary" className="text-xs">
                days (0 = no limit)
            </Text>
        </Flex>
    </Card>
);

/** PROTOTYPE-SETUP (Timesheet update, part 2): Reminders (apply straight away once saved). */
export interface RemindersDraft {
    remDue: boolean;
    remDueTime: string;
    remLate: boolean;
    remLateDays: number;
    remAppr: boolean;
    remApprDays: number;
}

export const RemindersCard = ({
    value: v,
    onChange,
    frequency,
    autoOn,
    approvalOn,
    onRunNow,
    running,
}: {
    value: RemindersDraft;
    onChange: (patch: Partial<RemindersDraft>) => void;
    frequency: FilingFrequency;
    autoOn: boolean;
    approvalOn: boolean;
    /** "Run reminders now (demo)" — prototype only. */
    onRunNow: () => void;
    running: boolean;
}) => {
    const per = PERIOD_NOUN[frequency];
    const days = (k: 'remLateDays' | 'remApprDays', label: string) => (
        <InputNumber min={1} max={60} precision={0} value={v[k]} onChange={n => onChange({ [k]: Math.max(1, Math.round(Number(n ?? 1))) })} className="!w-[64px]" size="small" aria-label={label} />
    );
    const row = (k: 'remDue' | 'remLate' | 'remAppr', label: string, title: string, line: ReactNode) => (
        <Flex gap={12} align="flex-start" className="border-t border-[var(--peko-border)] pt-3 first:border-t-0 first:pt-0">
            <Switch checked={v[k]} onChange={on => onChange({ [k]: on })} aria-label={label} />
            <Flex vertical gap={4} className="min-w-0 flex-1">
                <Text className="text-sm font-medium">{title}</Text>
                <Flex align="center" gap={6} wrap="wrap" className="text-xs text-[var(--peko-muted)]">
                    {line}
                </Flex>
            </Flex>
        </Flex>
    );
    return (
        <Card size="small" title={<CardTitle title="Reminders" tip={`Each reminder is an in-app notice and an email. Nothing is sent for a ${per} that’s already submitted.`} />} data-ts-reminders>
            <Flex vertical gap={12}>
                {row(
                    'remDue',
                    'Remind employees before the deadline',
                    'Before the deadline',
                    <>
                        On the last working day of each {per}, at
                        <TimePicker
                            value={dayjs(v.remDueTime, 'HH:mm')}
                            onChange={t => t && onChange({ remDueTime: t.format('HH:mm') })}
                            format="h:mm A"
                            use12Hours
                            minuteStep={15}
                            allowClear={false}
                            size="small"
                            disabled={!v.remDue}
                            className="!w-[110px]"
                            aria-label="Reminder time"
                        />
                        {autoOn ? ', before auto-submit' : ''}, if it isn’t submitted yet.
                    </>
                )}
                {row(
                    'remLate',
                    'Remind employees when it’s late',
                    'When it’s late',
                    <>
                        {days('remLateDays', 'Days after the period ends')} days after the {per} ends, and every {v.remLateDays} days after that, until it’s submitted.
                    </>
                )}
                {approvalOn &&
                    row(
                        'remAppr',
                        'Remind approvers',
                        'Approvers',
                        <>
                            When a timesheet has waited {days('remApprDays', 'Days waiting')} days for them, and every {v.remApprDays} days after that. One email lists everything
                            waiting.
                        </>
                    )}
                <Flex justify="flex-end">
                    <Button onClick={onRunNow} loading={running}>
                        Run reminders now (demo)
                    </Button>
                </Flex>
            </Flex>
        </Card>
    );
};
