// PROTOTYPE-SETUP (Attendance module): Payroll settings → Timesheet. Timesheet on / off (with Attendance it sets how
// the company tracks time) · Timesheet hours (break included in each shift) · Filing (frequency, entry fields) ·
// Project codes · Timesheet approval (submit day / time, Run auto-submit now) · Approvals (+ extra approval for long
// weeks, email copies; greyed out while approval is off) · Settings change log.
import { useState } from 'react';

import { Alert, Button, Card, Flex, InputNumber, Radio, Select, Switch, TimePicker, Typography } from 'antd';
import dayjs from 'dayjs';

import { useAppDispatch } from '@src/hooks/store';
import { useDevPage } from '@src/prototype/devNotes/devPage';
import { DEFAULT_FILING, WEEKDAYS, displayTime, filingFieldsError } from '@src/prototype/rules/attendance';
import { attendanceSwitchOn } from '@src/prototype/rules/attendanceSettings';
import { showToast } from '@src/slices/apiSlice';

import { type ApprovalDraft, ApprovalSetup, CardTitle, ModeLine, SettingsHeader, SettingsLoading, SettingsLogCard, SwitchCard, approvalBody, approvalDraftOf, useSettingsDraft } from './settingsUi';
import { runAutoSubmitNow } from '../../api';
import type { AtsSettings, FilingFrequency, TimesheetFields, Weekday } from '../../types';
import { ProjectCodeList } from '../AtsSettingsTab';
import { usePayrollScope } from '../usePayrollAts';

const { Text } = Typography;

interface Draft {
    timesheetOn: boolean;
    breakMinutes: number;
    frequency: FilingFrequency;
    fields: TimesheetFields;
    projectCodes: string[];
    approval: { enabled: boolean; submissionWeekday: Weekday; submissionTime: string };
    approvers: ApprovalDraft;
}

const pick = (s: AtsSettings): Draft => {
    const f = s.timesheetFiling ?? DEFAULT_FILING;
    return {
        timesheetOn: s.timesheetOn,
        breakMinutes: s.breakMinutes,
        frequency: f.frequency,
        fields: { ...f.fields },
        projectCodes: [...f.projectCodes],
        approval: { ...s.timesheetApproval },
        approvers: approvalDraftOf(s, 'timesheet'),
    };
};

const toBody = (d: Draft) => ({
    timesheetOn: d.timesheetOn,
    breakMinutes: d.breakMinutes,
    timesheetFiling: { frequency: d.frequency, fields: d.fields, projectCodes: d.projectCodes.map(c => c.trim().toUpperCase()).filter(Boolean) },
    timesheetApproval: d.approval,
    ...approvalBody('timesheet', d.approvers),
});

const dayName = (d: Weekday) => d.charAt(0) + d.slice(1).toLowerCase();

const TimesheetSettingsTab = () => {
    useDevPage('pay:settings:ts');
    const dispatch = useAppDispatch();
    const scope = usePayrollScope();
    const [running, setRunning] = useState(false);
    const { settings, draft, set, save, discard, dirty, saving, loading, logKey } = useSettingsDraft(pick, toBody, 'Timesheet settings saved.');
    if (!settings || !draft) return <SettingsLoading loading={loading} />;

    const attOn = attendanceSwitchOn(settings);
    const fieldsError = filingFieldsError(draft.fields);
    let tsLine = 'No timesheets.';
    if (draft.timesheetOn) tsLine = attOn ? 'Employees check in and out, then log what they worked on.' : 'No check-in. Each day runs on the shift times, and timesheets count as days worked.';
    const at = displayTime(draft.approval.submissionTime);
    let approvalLine = `Every draft week with entries is sent for approval on ${dayName(draft.approval.submissionWeekday)} at ${at}.`;
    if (draft.frequency === 'DAILY') approvalLine = `Every day’s draft timesheet is sent for approval at ${at}.`;
    if (draft.frequency === 'MONTHLY') approvalLine = `Every month’s draft timesheet is sent for approval on its last day at ${at}.`;
    const setField = (k: keyof TimesheetFields, v: boolean) => set(d => ({ ...d, fields: { ...d.fields, [k]: v } }));
    const runAutoSubmit = async () => {
        setRunning(true);
        const res = await runAutoSubmitNow(scope);
        setRunning(false);
        if (res) dispatch(showToast({ variant: 'success', description: 'Auto-submit run done' }));
    };

    return (
        <Flex vertical gap={16} className="w-full min-w-0" data-timesheet-settings>
            <SettingsHeader
                title="Timesheet"
                tip="Whether employees log timesheets, the hours to log, filing, project codes, approval and approvers."
                updatedAt={settings.updatedAt}
                dirty={dirty}
                saving={saving}
                onSave={save}
                onDiscard={discard}
                canSave={!(draft.timesheetOn && fieldsError)}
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
                    <Card size="small" title={<CardTitle title="Timesheet hours" tip="Used to work out the hours to log each day: shift length minus this break." />} data-timesheet-hours>
                        <Flex align="center" gap={8}>
                            <Text className="text-sm">Break included in each shift</Text>
                            <InputNumber min={0} max={180} value={draft.breakMinutes} onChange={n => set({ breakMinutes: Number(n ?? 0) })} className="!w-[90px]" aria-label="Break included in each shift" />
                            <Text type="secondary" className="text-xs">min</Text>
                        </Flex>
                    </Card>

                    <Card size="small" title="Timesheet filing">
                        <Flex vertical gap={12}>
                            <Flex vertical gap={4}>
                                <Text className="text-[13px] font-medium">Filing frequency</Text>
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
                                <Text type="secondary" className="text-xs">
                                    Changing it regroups draft timesheets into the new periods. Submitted, approved and sent-back ones keep their dates.
                                </Text>
                            </Flex>
                            <Flex vertical gap={6}>
                                <Text className="text-[13px] font-medium">Task entry fields</Text>
                                <Text type="secondary" className="text-xs">
                                    The description is always asked for.
                                </Text>
                                <Flex gap={16} wrap="wrap">
                                    {(
                                        [
                                            ['startTime', 'Start time'],
                                            ['endTime', 'End time'],
                                            ['duration', 'Duration'],
                                        ] as const
                                    ).map(([k, label]) => (
                                        <Flex key={k} align="center" gap={8}>
                                            <Switch size="small" checked={draft.fields[k]} onChange={v => setField(k, v)} aria-label={label} />
                                            <Text>{label}</Text>
                                        </Flex>
                                    ))}
                                </Flex>
                                {fieldsError && <Alert type="error" showIcon message={fieldsError} data-fields-error />}
                            </Flex>
                        </Flex>
                    </Card>

                    <Card size="small" title="Project codes">
                        <Flex vertical gap={12}>
                            <Flex align="start" gap={12}>
                                <Switch checked={draft.fields.projectCode} onChange={v => setField('projectCode', v)} aria-label="Project codes" />
                                <Flex vertical gap={2} className="min-w-0">
                                    <Text strong>{draft.fields.projectCode ? 'Every entry needs a project code' : 'Project codes are off'}</Text>
                                    <Text type="secondary" className="text-xs">
                                        {draft.fields.projectCode
                                            ? 'Employees pick a code from this list (or type another: up to 20 letters, numbers, dots, dashes or slashes).'
                                            : 'Entries don’t ask for a project. Codes already on entries are kept.'}
                                    </Text>
                                </Flex>
                            </Flex>
                            {draft.fields.projectCode && <ProjectCodeList value={draft.projectCodes} onChange={projectCodes => set({ projectCodes })} />}
                        </Flex>
                    </Card>

                    <Card
                        size="small"
                        title="Timesheet approval"
                        extra={<Switch checked={draft.approval.enabled} onChange={enabled => set(d => ({ ...d, approval: { ...d.approval, enabled } }))} aria-label="Timesheet approval" />}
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
                                    <Text className="text-sm">{draft.frequency === 'WEEKLY' ? 'Submit every' : 'Submit at'}</Text>
                                    {draft.frequency === 'WEEKLY' && (
                                        <>
                                            <Select
                                                value={draft.approval.submissionWeekday}
                                                onChange={v => set(d => ({ ...d, approval: { ...d.approval, submissionWeekday: v } }))}
                                                options={WEEKDAYS.map(w => ({ value: w, label: dayName(w) }))}
                                                className="!w-[140px]"
                                                aria-label="Auto-submit day"
                                            />
                                            <Text className="text-sm">at</Text>
                                        </>
                                    )}
                                    <TimePicker
                                        value={dayjs(draft.approval.submissionTime, 'HH:mm')}
                                        onChange={t => t && set(d => ({ ...d, approval: { ...d.approval, submissionTime: t.format('HH:mm') } }))}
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
                        </Flex>
                    </Card>

                    <ApprovalSetup
                        type="timesheet"
                        value={draft.approvers}
                        onChange={approvers => set({ approvers })}
                        disabled={!draft.approval.enabled}
                        note={draft.approval.enabled ? '' : 'Turn on timesheet approval above to set who approves.'}
                    />
                </>
            )}
            <SettingsLogCard tab="ts" refreshKey={logKey} />
        </Flex>
    );
};

export default TimesheetSettingsTab;
