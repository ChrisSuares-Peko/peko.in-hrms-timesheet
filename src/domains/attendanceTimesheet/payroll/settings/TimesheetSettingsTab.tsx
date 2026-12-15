// PROTOTYPE-SETUP (Attendance module): Payroll settings → Timesheet. PROTOTYPE-SETUP (Timesheet module): Timesheet on /
// off · How time is logged and Hours to log (dated: they apply from next week, with the "applies from Monday" banner)
// · Filing · Project codes (straight away; "View project codes" opens the Project codes page in place of the tab
// content, ProjectCodesPage) · Breaks (shared with Attendance) · Timesheet approval (submit day / time, Run auto-submit
// now) · Approvals · Settings change log. The settings stay mounted (hidden) while the Project codes page shows, so
// unsaved changes aren't lost.
import { type ReactNode, useState } from 'react';

import {
    Alert,
    Button,
    Card,
    Flex,
    InputNumber,
    Radio,
    Select,
    Switch,
    TimePicker,
    Typography,
} from 'antd';
import dayjs from 'dayjs';

import InfoTip from '@src/components/peko/InfoTip';
import { useAppDispatch } from '@src/hooks/store';
import { useDevPage } from '@src/prototype/devNotes/devPage';
import { WEEKDAYS, addDays, displayTime, weekStartOf } from '@src/prototype/rules/attendance';
import { attendanceSwitchOn, modeOf } from '@src/prototype/rules/attendanceSettings';
import {
    pendingTsChange,
    sameTsRules,
    tsExampleLine,
    tsRulesOf,
} from '@src/prototype/rules/timesheetEngine';
import { showToast } from '@src/slices/apiSlice';

import ProjectCodesPage from './ProjectCodesPage';
import {
    type ApprovalDraft,
    ApprovalSetup,
    BreaksCard,
    CardTitle,
    ModeLine,
    SettingsHeader,
    SettingsLoading,
    SettingsLogCard,
    SwitchCard,
    approvalBody,
    approvalDraftOf,
    useSettingsDraft,
} from './settingsUi';
import { runAutoSubmitNow } from '../../api';
import type { AtsSettings, FilingFrequency, TsRules, Weekday } from '../../types';
import { usePayrollScope } from '../usePayrollAts';

const { Text } = Typography;

interface Draft {
    timesheetOn: boolean;
    frequency: FilingFrequency;
    rules: TsRules;
    projectsOn: boolean;
    projReq: 'required' | 'optional';
    subOn: boolean;
    breaksOn: boolean;
    approval: { enabled: boolean; submissionWeekday: Weekday; submissionTime: string };
    approvers: ApprovalDraft;
}

const pick = (s: AtsSettings): Draft => ({
    timesheetOn: s.timesheetOn,
    frequency: s.timesheetFiling.frequency,
    rules: tsRulesOf(s),
    projectsOn: s.projectsOn,
    projReq: s.projReq,
    subOn: s.subOn,
    breaksOn: s.breaksOn,
    approval: { ...s.timesheetApproval },
    approvers: approvalDraftOf(s, 'timesheet'),
});

const toBody = (d: Draft) => ({
    timesheetOn: d.timesheetOn,
    timesheetFiling: { frequency: d.frequency },
    ...d.rules,
    projectsOn: d.projectsOn,
    projReq: d.projReq,
    subOn: d.subOn,
    breaksOn: d.breaksOn,
    timesheetApproval: d.approval,
    ...approvalBody('timesheet', d.approvers),
});

const dayName = (d: Weekday) => d.charAt(0) + d.slice(1).toLowerCase();
const fmtLong = (iso: string) => dayjs(iso).format('dddd D MMM');

/** A label over a choice, and the line under it (the prototype's settings grid). */
const Setting = ({
    label,
    children,
    note,
}: {
    label: string;
    children: ReactNode;
    note?: ReactNode;
}) => (
    <Flex vertical gap={6} className="min-w-0">
        <Text className="text-[13px] font-medium">{label}</Text>
        {children}
        {note && (
            <Text type="secondary" className="text-xs">
                {note}
            </Text>
        )}
    </Flex>
);

const TimesheetSettingsForm = ({ hidden, activeProjects, onViewCodes }: { hidden: boolean; activeProjects: number | null; onViewCodes: () => void }) => {
    useDevPage(hidden ? null : 'pay:settings:ts');
    const dispatch = useAppDispatch();
    const scope = usePayrollScope();
    const [running, setRunning] = useState(false);
    const { settings, draft, set, save, discard, dirty, saving, loading, logKey } =
        useSettingsDraft(pick, toBody, 'Timesheet settings saved.');
    if (!settings || !draft) return <SettingsLoading loading={loading} />;

    const today = dayjs().format('YYYY-MM-DD');
    const attOn = attendanceSwitchOn(settings);
    const r = draft.rules;
    const setRule = (patch: Partial<TsRules>) =>
        set(d => ({ ...d, rules: { ...d.rules, ...patch } }));
    // Saved changes waiting for next week, or unsaved ones that will.
    const pending = pendingTsChange(settings.tsHist, today);
    const unsaved = !sameTsRules(r, tsRulesOf(settings));
    const nextMonday = addDays(weekStartOf(today), 7);
    let tsLine = 'No timesheets.';
    if (draft.timesheetOn)
        tsLine = attOn
            ? 'Employees check in and out, then log what they worked on.'
            : 'No check-in. Each day runs on the shift times, and timesheets count as days worked.';
    const at = displayTime(draft.approval.submissionTime);
    let approvalLine = `Every draft week with entries is sent for approval on ${dayName(draft.approval.submissionWeekday)} at ${at}.`;
    if (draft.frequency === 'DAILY')
        approvalLine = `Every day’s draft timesheet is sent for approval at ${at}.`;
    if (draft.frequency === 'MONTHLY')
        approvalLine = `Every month’s draft timesheet is sent for approval on its last day at ${at}.`;
    const recorded = draft.breaksOn && attOn;
    let lunchNote = recorded ? 'Breaks recorded with Start / End break are taken out instead, when there are any.' : 'Taken out of the hours to log each day.';
    if (r.lunchIncl) lunchNote = `The break is part of the hours to log. It’s logged as a Break entry${recorded ? ', added automatically from Start / End break' : ''}.`;
    const runAutoSubmit = async () => {
        setRunning(true);
        const res = await runAutoSubmitNow(scope);
        setRunning(false);
        if (res) dispatch(showToast({ variant: 'success', description: 'Auto-submit run done' }));
    };

    const activeCount = activeProjects ?? settings.projects.filter(p => !p.archived).length;

    return (
        <Flex vertical gap={16} className={`w-full min-w-0 ${hidden ? '!hidden' : ''}`} data-timesheet-settings>
            <SettingsHeader
                title="Timesheet"
                tip="Whether employees log timesheets, how time is logged, the hours to log, project codes, breaks, approval and approvers."
                updatedAt={settings.updatedAt}
                dirty={dirty}
                saving={saving}
                onSave={save}
                onDiscard={discard}
            />
            <SwitchCard
                title="Timesheet"
                tip="Employees log what they worked on each day. With attendance also on, each day runs from check-in to check-out; without it, each day runs on the shift times and timesheets count as days worked."
                on={draft.timesheetOn}
                line={tsLine}
                onChange={on => set({ timesheetOn: on })}
            />
            <ModeLine attendanceOn={attOn} timesheetOn={draft.timesheetOn} />
            {draft.timesheetOn && (
                <>
                    {(pending || unsaved) && (
                        <Alert
                            type="warning"
                            showIcon
                            data-ts-rule-banner
                            message={
                                <>
                                    Timesheet rule changes apply from{' '}
                                    <Text strong>{fmtLong(pending ?? nextMonday)}</Text> (next
                                    week). This week keeps the rules it had.
                                </>
                            }
                        />
                    )}

                    <Card
                        size="small"
                        title={
                            <CardTitle
                                title="How time is logged"
                                tip="Start and end time: each task has the time it started and ended, and its duration is worked out. Hours only: each task has the hours spent, with no times. Changes apply from next week."
                            />
                        }
                        data-ts-how
                    >
                        <Flex vertical gap={12}>
                            <Setting
                                label="Each entry has"
                                note={
                                    r.tsEntry === 'time'
                                        ? 'e.g. 9:00 AM – 12:00 PM · Worked on Project Peko. The duration (3h) is worked out from the times.'
                                        : 'e.g. 3h · Worked on Project Peko. No start or end time.'
                                }
                            >
                                <Radio.Group
                                    optionType="button"
                                    buttonStyle="solid"
                                    value={r.tsEntry}
                                    onChange={e => setRule({ tsEntry: e.target.value })}
                                    options={[
                                        { value: 'time', label: 'Start and end time' },
                                        { value: 'hours', label: 'Hours only' },
                                    ]}
                                    aria-label="Each entry has"
                                />
                            </Setting>
                            {r.tsEntry === 'time' && (
                                <Flex
                                    align="center"
                                    gap={12}
                                    className="border-t border-[var(--peko-border)] pt-3"
                                    data-ts-overlap
                                >
                                    <Flex vertical gap={2} className="min-w-0 flex-1">
                                        <Text className="text-sm font-medium">
                                            Overlapping times
                                        </Text>
                                        <Text type="secondary" className="text-xs">
                                            {r.tsOverlap
                                                ? 'A task can start before the previous one ends (9:00–12:00, then 11:30–5:00). The day total counts the time covered, so nothing is counted twice.'
                                                : 'Tasks can’t overlap. An entry that overlaps another can’t be saved.'}
                                        </Text>
                                    </Flex>
                                    <Switch
                                        checked={r.tsOverlap}
                                        onChange={v => setRule({ tsOverlap: v })}
                                        aria-label="Allow overlapping times"
                                    />
                                </Flex>
                            )}
                        </Flex>
                    </Card>

                    <Card
                        size="small"
                        title={
                            <CardTitle
                                title="Hours to log"
                                tip="A week can’t be submitted until these hours are logged. Time over goes towards overtime. Leave and public holidays fill their hours automatically. Changes apply from next week."
                            />
                        }
                        data-ts-hours
                    >
                        <Flex vertical gap={14}>
                            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                                <Setting
                                    label="Check the hours"
                                    note={
                                        r.tsRule === 'day'
                                            ? 'Each working day must have all its hours.'
                                            : 'The week’s total must add up. A short day can be made up on another day that week.'
                                    }
                                >
                                    <Radio.Group
                                        optionType="button"
                                        buttonStyle="solid"
                                        value={r.tsRule}
                                        onChange={e => setRule({ tsRule: e.target.value })}
                                        options={[
                                            { value: 'day', label: 'Every day' },
                                            { value: 'week', label: 'Across the week' },
                                        ]}
                                        aria-label="Check the hours"
                                    />
                                </Setting>
                                {attOn ? (
                                    <Setting label="Hours each day">
                                        <Text className="inline-flex items-center text-sm">
                                            Check-in to check-out
                                            <InfoTip
                                                title="With attendance on, each day’s hours to log are the time between check-in and check-out. With start and end times, every minute between them has to be covered by an entry."
                                                label="About hours each day"
                                            />
                                        </Text>
                                    </Setting>
                                ) : (
                                    <Setting
                                        label="Hours each day"
                                        note={
                                            r.tsHrsFrom === 'shift'
                                                ? 'Shift timings come from the payroll cycle settings.'
                                                : undefined
                                        }
                                    >
                                        <Radio.Group
                                            optionType="button"
                                            buttonStyle="solid"
                                            value={r.tsHrsFrom}
                                            onChange={e => setRule({ tsHrsFrom: e.target.value })}
                                            options={[
                                                { value: 'shift', label: 'Each employee’s shift' },
                                                { value: 'fixed', label: 'A fixed number' },
                                            ]}
                                            aria-label="Hours each day come from"
                                        />
                                        {r.tsHrsFrom === 'fixed' && (
                                            <Flex align="center" gap={8}>
                                                <InputNumber
                                                    min={0.5}
                                                    max={24}
                                                    step={0.5}
                                                    value={r.tsFixedMin / 60}
                                                    onChange={n =>
                                                        setRule({
                                                            tsFixedMin: Math.round(
                                                                Number(n ?? 9) * 60
                                                            ),
                                                        })
                                                    }
                                                    className="!w-[90px]"
                                                    aria-label="Hours a day"
                                                />
                                                <Text type="secondary" className="text-xs">
                                                    hours a day
                                                </Text>
                                            </Flex>
                                        )}
                                    </Setting>
                                )}
                                <Setting
                                    label="Lunch break"
                                    note={lunchNote}
                                >
                                    <Radio.Group
                                        optionType="button"
                                        buttonStyle="solid"
                                        value={r.lunchIncl ? 'in' : 'out'}
                                        onChange={e =>
                                            setRule({ lunchIncl: e.target.value === 'in' })
                                        }
                                        options={[
                                            { value: 'in', label: 'Included in the shift' },
                                            { value: 'out', label: 'Not included' },
                                        ]}
                                        aria-label="Lunch break"
                                    />
                                    {!r.lunchIncl && (
                                        <Flex align="center" gap={8}>
                                            <InputNumber
                                                min={0}
                                                max={180}
                                                value={r.breakMinutes}
                                                onChange={n =>
                                                    setRule({ breakMinutes: Number(n ?? 0) })
                                                }
                                                className="!w-[90px]"
                                                aria-label="Break not logged"
                                            />
                                            <Text type="secondary" className="text-xs">
                                                min not logged
                                            </Text>
                                        </Flex>
                                    )}
                                </Setting>
                            </div>
                            <Text
                                className="rounded-lg bg-[var(--peko-bg-subtle,#f7f7f8)] px-3 py-2 text-xs"
                                data-ts-example
                            >
                                <Text strong className="text-xs">
                                    Example
                                </Text>{' '}
                                · {tsExampleLine(r, attOn)}
                            </Text>
                        </Flex>
                    </Card>

                    <Card size="small" title="Timesheet filing">
                        <Setting
                            label="Filing frequency"
                            note="Changing it regroups draft timesheets into the new periods. Submitted, approved and sent-back ones keep their dates."
                        >
                            <Radio.Group
                                optionType="button"
                                buttonStyle="solid"
                                value={draft.frequency}
                                onChange={e => set({ frequency: e.target.value })}
                                options={[
                                    { value: 'DAILY', label: 'Daily' },
                                    { value: 'WEEKLY', label: 'Weekly' },
                                    { value: 'MONTHLY', label: 'Monthly' },
                                ]}
                                aria-label="Filing frequency"
                            />
                        </Setting>
                    </Card>

                    <Card size="small" data-ts-project-codes>
                        <Flex vertical gap={14}>
                            <Flex align="center" gap={12}>
                                <Flex vertical gap={2} className="min-w-0 flex-1">
                                    <Text className="text-sm font-medium">
                                        <CardTitle
                                            title="Project codes"
                                            tip="Employees tag each timesheet entry with a project code, or a non-project code such as Break or Admin. The codes are on the Project codes page."
                                        />
                                    </Text>
                                    <Text type="secondary" className="text-xs">
                                        {draft.projectsOn
                                            ? `Entries are tagged with a project code. ${activeCount} active project${activeCount === 1 ? '' : 's'}.`
                                            : 'Off. Entries have no project code. You can set up the codes first with View project codes.'}
                                    </Text>
                                </Flex>
                                <Button onClick={onViewCodes} data-view-project-codes>
                                    View project codes
                                </Button>
                                <Switch
                                    checked={draft.projectsOn}
                                    onChange={v => set({ projectsOn: v })}
                                    aria-label="Project codes"
                                />
                            </Flex>
                            {draft.projectsOn && (
                                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                                    <Setting
                                        label="On every entry"
                                        note={
                                            draft.projReq === 'required'
                                                ? 'An entry can’t be saved without a project or non-project code.'
                                                : 'Employees can leave the project empty.'
                                        }
                                    >
                                        <Radio.Group
                                            optionType="button"
                                            buttonStyle="solid"
                                            value={draft.projReq}
                                            onChange={e => set({ projReq: e.target.value })}
                                            options={[
                                                { value: 'required', label: 'Required' },
                                                { value: 'optional', label: 'Optional' },
                                            ]}
                                            aria-label="Project code on every entry"
                                        />
                                    </Setting>
                                    <Setting
                                        label="Sub codes"
                                        note={
                                            draft.subOn
                                                ? 'Entries on a project with sub codes also need a sub code (e.g. 12301 · 00005 QA testing).'
                                                : 'Only the project code.'
                                        }
                                    >
                                        <Flex align="center" gap={10}>
                                            <Switch
                                                checked={draft.subOn}
                                                onChange={v => set({ subOn: v })}
                                                aria-label="Sub codes"
                                            />
                                            <Text className="text-sm">
                                                {draft.subOn ? 'On' : 'Off'}
                                            </Text>
                                        </Flex>
                                    </Setting>
                                </div>
                            )}
                        </Flex>
                    </Card>

                    <BreaksCard
                        on={draft.breaksOn}
                        mode={modeOf(attOn, draft.timesheetOn)}
                        onChange={breaksOn => set({ breaksOn })}
                    />

                    <Card
                        size="small"
                        title="Timesheet approval"
                        extra={
                            <Switch
                                checked={draft.approval.enabled}
                                onChange={enabled =>
                                    set(d => ({ ...d, approval: { ...d.approval, enabled } }))
                                }
                                aria-label="Timesheet approval"
                            />
                        }
                        data-timesheet-approval
                    >
                        <Flex vertical gap={10}>
                            <Text type="secondary" className="text-xs">
                                {draft.approval.enabled
                                    ? `${approvalLine} Payroll for a month can't be processed until every timesheet in it is approved.`
                                    : "Timesheets are just recorded. Employees can edit them until payroll is processed, and payroll isn't blocked."}
                            </Text>
                            {draft.approval.enabled && (
                                <Flex align="center" gap={8} wrap="wrap" data-auto-submit>
                                    <Text className="text-sm">
                                        {draft.frequency === 'WEEKLY'
                                            ? 'Submit every'
                                            : 'Submit at'}
                                    </Text>
                                    {draft.frequency === 'WEEKLY' && (
                                        <>
                                            <Select
                                                value={draft.approval.submissionWeekday}
                                                onChange={v =>
                                                    set(d => ({
                                                        ...d,
                                                        approval: {
                                                            ...d.approval,
                                                            submissionWeekday: v,
                                                        },
                                                    }))
                                                }
                                                options={WEEKDAYS.map(w => ({
                                                    value: w,
                                                    label: dayName(w),
                                                }))}
                                                className="!w-[140px]"
                                                aria-label="Auto-submit day"
                                            />
                                            <Text className="text-sm">at</Text>
                                        </>
                                    )}
                                    <TimePicker
                                        value={dayjs(draft.approval.submissionTime, 'HH:mm')}
                                        onChange={t =>
                                            t &&
                                            set(d => ({
                                                ...d,
                                                approval: {
                                                    ...d.approval,
                                                    submissionTime: t.format('HH:mm'),
                                                },
                                            }))
                                        }
                                        format="h:mm A"
                                        use12Hours
                                        minuteStep={15}
                                        allowClear={false}
                                        className="!w-[130px]"
                                        aria-label="Auto-submit time"
                                    />
                                    <Button onClick={runAutoSubmit} loading={running}>
                                        Run auto-submit now (demo)
                                    </Button>
                                </Flex>
                            )}
                            {draft.approval.enabled && (
                                <Text type="secondary" className="text-xs">
                                    Auto-submit sends every draft timesheet and its attendance for
                                    approval at this time. Weeks with time that isn’t logged are
                                    skipped, and the employee is told. Anything already sent is left
                                    alone.
                                </Text>
                            )}
                        </Flex>
                    </Card>

                    <ApprovalSetup
                        type="timesheet"
                        value={draft.approvers}
                        onChange={approvers => set({ approvers })}
                        disabled={!draft.approval.enabled}
                        note={
                            draft.approval.enabled
                                ? ''
                                : 'Turn on timesheet approval above to set who approves.'
                        }
                    />
                </>
            )}
            <SettingsLogCard tab="ts" refreshKey={logKey} />
        </Flex>
    );
};

/** PROTOTYPE-SETUP (Timesheet module): the Timesheet tab — its settings, or the Project codes page opened from them. */
const TimesheetSettingsTab = () => {
    const [codes, setCodes] = useState(false);
    const [activeProjects, setActiveProjects] = useState<number | null>(null);
    return (
        <>
            <TimesheetSettingsForm hidden={codes} activeProjects={activeProjects} onViewCodes={() => setCodes(true)} />
            {codes && <ProjectCodesPage onBack={() => setCodes(false)} onChange={view => setActiveProjects(view.projects.filter(p => !p.archived).length)} />}
        </>
    );
};

export default TimesheetSettingsTab;
