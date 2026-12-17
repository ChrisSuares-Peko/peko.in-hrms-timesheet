// PROTOTYPE-SETUP (Attendance module): Payroll settings → Timesheet. PROTOTYPE-SETUP (Timesheet module): Timesheet on /
// off · How time is logged and Hours to log (dated: they apply from next week, with the "applies from Monday" banner)
// · Project codes (straight away; "View project codes" opens the Project codes page in place of the tab content,
// ProjectCodesPage) · Breaks (shared with Attendance) · PROTOTYPE-SETUP (Timesheet update): Submission (frequency,
// auto-submit) · Approval (two switches) · Who approves timesheets (one flow) · Settings change log. The settings stay mounted (hidden) while the Project codes page shows, so
// unsaved changes aren't lost.
import { type ReactNode, useState } from 'react';

import { Alert, Button, Card, Flex, Radio, Switch, Typography } from 'antd';
import dayjs from 'dayjs';

import StatusTag from '@src/components/peko/StatusTag';
import { useAppDispatch } from '@src/hooks/store';
import { useDevPage } from '@src/prototype/devNotes/devPage';
import { addDays, displayTime, shiftSpan, weekStartOf } from '@src/prototype/rules/attendance';
import { attendanceSwitchOn, modeOf } from '@src/prototype/rules/attendanceSettings';
import { hoursText, pendingTsChange, sameTsRules, tsRulesOf } from '@src/prototype/rules/timesheetEngine';
import { showToast } from '@src/slices/apiSlice';

import HoursToLogCard from './HoursToLogCard';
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
import { ApprovalCard, RemindersCard, type RemindersDraft, SubmissionCard, type SubmissionDraft, WindowCard } from './TsSubmissionCards';
import { runAutoSubmitNow, runTimesheetRemindersNow } from '../../api';
import type { AtsSettings, TsRules } from '../../types';
import { usePayrollScope } from '../usePayrollAts';

const { Text } = Typography;

interface Draft {
    timesheetOn: boolean;
    rules: TsRules;
    projectsOn: boolean;
    projReq: 'required' | 'optional';
    subOn: boolean;
    breaksOn: boolean;
    submission: SubmissionDraft;
    tsApprSubmit: boolean;
    tsApprChange: boolean;
    tsWindow: number;
    reminders: RemindersDraft;
    approvers: ApprovalDraft;
}

const pick = (s: AtsSettings): Draft => ({
    timesheetOn: s.timesheetOn,
    rules: tsRulesOf(s),
    projectsOn: s.projectsOn,
    projReq: s.projReq,
    subOn: s.subOn,
    breaksOn: s.breaksOn,
    submission: {
        frequency: s.timesheetFiling.frequency,
        tsAuto: s.tsAuto,
        submissionWeekday: s.timesheetApproval.submissionWeekday,
        submissionTime: s.timesheetApproval.submissionTime,
    },
    tsApprSubmit: s.tsApprSubmit,
    tsApprChange: s.tsApprChange,
    tsWindow: s.tsWindow,
    reminders: { remDue: s.remDue, remDueTime: s.remDueTime, remLate: s.remLate, remLateDays: s.remLateDays, remAppr: s.remAppr, remApprDays: s.remApprDays },
    approvers: approvalDraftOf(s, 'timesheet'),
});

// PROTOTYPE-SETUP (Timesheet update): the two approval switches and auto-submit are sent as their own keys; the server
// derives `timesheetApproval.enabled` from the switches.
const toBody = (d: Draft) => ({
    timesheetOn: d.timesheetOn,
    timesheetFiling: { frequency: d.submission.frequency },
    ...d.rules,
    projectsOn: d.projectsOn,
    projReq: d.projReq,
    subOn: d.subOn,
    breaksOn: d.breaksOn,
    tsAuto: d.submission.tsAuto,
    tsApprSubmit: d.tsApprSubmit,
    tsApprChange: d.tsApprChange,
    tsWindow: d.tsWindow,
    ...d.reminders,
    timesheetApproval: {
        enabled: d.tsApprSubmit || d.tsApprChange,
        submissionWeekday: d.submission.submissionWeekday,
        submissionTime: d.submission.submissionTime,
    },
    ...approvalBody('timesheet', d.approvers),
});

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
    const [remRunning, setRemRunning] = useState(false);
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
    const span = shiftSpan(settings.shift);
    const shiftText = `${hoursText(span.length)} for ${displayTime(settings.shift.start)} – ${displayTime(settings.shift.end)}`;
    const approvalOn = draft.tsApprSubmit || draft.tsApprChange;
    const runReminders = async () => {
        setRemRunning(true);
        const res = await runTimesheetRemindersNow(scope);
        setRemRunning(false);
        if (res) dispatch(showToast({ variant: 'success', description: res.sent ? `${res.sent} reminder${res.sent === 1 ? '' : 's'} sent` : 'No reminders due right now' }));
    };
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

                    <HoursToLogCard
                        rules={r}
                        attendanceOn={attOn}
                        breaksRecorded={draft.breaksOn && attOn}
                        shiftText={shiftText}
                        onChange={setRule}
                    />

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

                    <SubmissionCard
                        value={draft.submission}
                        onChange={patch => set(d => ({ ...d, submission: { ...d.submission, ...patch } }))}
                        onRunNow={runAutoSubmit}
                        running={running}
                    />

                    <RemindersCard
                        value={draft.reminders}
                        onChange={patch => set(d => ({ ...d, reminders: { ...d.reminders, ...patch } }))}
                        frequency={draft.submission.frequency}
                        autoOn={draft.submission.tsAuto}
                        approvalOn={approvalOn}
                        onRunNow={runReminders}
                        running={remRunning}
                    />

                    <WindowCard value={draft.tsWindow} onChange={tsWindow => set({ tsWindow })} />

                    <ApprovalCard
                        submit={draft.tsApprSubmit}
                        change={draft.tsApprChange}
                        frequency={draft.submission.frequency}
                        onChange={patch => set(patch)}
                    />

                    <Flex align="center" gap={8} data-who-approves>
                        <Text className="text-base font-medium">Who approves timesheets</Text>
                        {!approvalOn && (
                            <StatusTag color="default" className="!m-0">
                                Off
                            </StatusTag>
                        )}
                    </Flex>
                    <ApprovalSetup
                        type="timesheet"
                        value={draft.approvers}
                        onChange={approvers => set({ approvers })}
                        disabled={!approvalOn}
                        note={
                            approvalOn
                                ? 'Submissions and changes after submission both go to these approvers.'
                                : 'Turn on an approval switch above to set who approves.'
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
