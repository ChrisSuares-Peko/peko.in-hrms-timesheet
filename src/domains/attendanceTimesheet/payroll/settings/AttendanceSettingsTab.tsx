// PROTOTYPE-SETUP (Attendance module): Payroll settings → Attendance. Every attendance setting, in one tab:
//   Attendance on / off (off from the next day; on from today) · Work days and shifts (information) · Working day
//   rules (from the next working day, with the "Rule changes apply from" banner) · Attendance deductions · Work
//   locations · Editing check-in and check-out times · Auto check-out · How far back · Approvals (+ extra approval,
//   email copies) · Settings change log. Saved with PUT settings (only this tab's fields).
import { Alert, Button, Card, Checkbox, Flex, Input, InputNumber, Radio, Select, Switch, Table, TimePicker, Typography } from 'antd';
import dayjs from 'dayjs';

import { useDevPage } from '@src/prototype/devNotes/devPage';
import { addDays, displayTime } from '@src/prototype/rules/attendance';
import { attendanceSwitchOn, attendanceWasOn, pendingRuleChange } from '@src/prototype/rules/attendanceSettings';

import { type ApprovalDraft, ApprovalSetup, CardTitle, ModeLine, SettingsHeader, SettingsLoading, SettingsLogCard, SwitchCard, approvalBody, approvalDraftOf, useSettingsDraft } from './settingsUi';
import type { AtsSettings, AttDeductionRule, AttDeductions, WorkLocationSetting } from '../../types';
import { LateOrderField } from '../AtsSettingsTab';

const { Text } = Typography;

interface Draft {
    attendanceOn: boolean;
    graceMinutes: number;
    halfDayHours: number;
    attDeductions: AttDeductions;
    lateOrder: string[];
    locations: WorkLocationSetting[];
    punchEdit: { in: boolean; out: boolean };
    autoOut: { on: boolean; at: string };
    attWindowDays: number;
    approval: ApprovalDraft;
}

const pick = (s: AtsSettings): Draft => ({
    attendanceOn: attendanceSwitchOn(s),
    graceMinutes: s.graceMinutes,
    halfDayHours: s.halfDayThresholdMinutes / 60,
    attDeductions: JSON.parse(JSON.stringify(s.attDeductions)),
    lateOrder: [...s.leavePolicy.lateOrder],
    locations: s.locations.map(l => ({ ...l })),
    punchEdit: { ...s.punchEdit },
    autoOut: { ...s.autoOut },
    attWindowDays: s.attWindowDays,
    approval: approvalDraftOf(s, 'attendance'),
});

const toBody = (d: Draft) => ({
    attendanceOn: d.attendanceOn,
    graceMinutes: d.graceMinutes,
    halfDayThresholdMinutes: Math.round(d.halfDayHours * 60),
    attDeductions: d.attDeductions,
    ...(d.lateOrder.filter(Boolean).length ? { leavePolicy: { lateOrder: d.lateOrder.filter(Boolean) } } : {}),
    locations: d.locations,
    punchEdit: d.punchEdit,
    autoOut: d.autoOut,
    attWindowDays: d.attWindowDays,
    ...approvalBody('attendance', d.approval),
});

const fmtDate = (iso: string) => dayjs(iso).format('ddd D MMM');
type RowKey = 'late' | 'early' | 'half' | 'absent';
const ROWS: { key: RowKey; label: string; counted: boolean; what: string }[] = [
    { key: 'late', label: 'Late check-in', counted: true, what: 'late check-in' },
    { key: 'early', label: 'Early check-out', counted: true, what: 'early check-out' },
    { key: 'half', label: 'Half day', counted: false, what: 'half day' },
    { key: 'absent', label: 'Absent', counted: false, what: 'absence' },
];

const AttendanceSettingsTab = () => {
    useDevPage('pay:settings:att');
    const { settings, draft, set, save, discard, dirty, saving, loading, logKey } = useSettingsDraft(pick, toBody, 'Attendance settings saved.');
    if (!settings || !draft) return <SettingsLoading loading={loading} />;

    const today = dayjs().format('YYYY-MM-DD');
    const savedOn = attendanceSwitchOn(settings);
    let line = 'No check-in or check-out.';
    if (draft.attendanceOn) line = savedOn ? 'Employees check in and out. Late marks, half days and absences are worked out from it.' : 'Turns on from today once you save. Days while it was off are never marked absent.';
    else if (settings.attOffFrom) line = `Turns off from ${fmtDate(settings.attOffFrom)}. Until then everything works as normal. Switch it back on to cancel.`;
    else if (savedOn) line = `Turns off from ${fmtDate(addDays(today, 1))} once you save. Until then everything works as normal.`;
    else if (attendanceWasOn(settings)) line = 'Off. Earlier attendance can still be reviewed, approved and downloaded in Payroll → Attendance.';
    const ruleFrom = pendingRuleChange(settings.ruleHist, today);
    const ded = draft.attDeductions;
    const setRule = (k: RowKey, p: Partial<AttDeductionRule>) => set(d => ({ ...d, attDeductions: { ...d.attDeductions, [k]: { ...d.attDeductions[k], ...p } } }));
    const setLoc = (i: number, p: Partial<WorkLocationSetting>) => set(d => ({ ...d, locations: d.locations.map((l, j) => (j === i ? { ...l, ...p } : l)) }));
    const names = draft.locations.map(l => l.name.trim().toLowerCase());
    let locError = '';
    if (draft.locations.some(l => !l.name.trim())) locError = 'Give every work location a name.';
    else if (names.some((n, i) => names.indexOf(n) !== i)) locError = 'Two work locations have the same name.';
    else if (!draft.locations.some(l => l.on)) locError = 'Keep at least one work location on.';

    return (
        <Flex vertical gap={16} className="w-full min-w-0" data-attendance-settings>
            <SettingsHeader
                title="Attendance"
                tip="How employees check in and out, the rules for each day, the deductions, and who approves disputes."
                updatedAt={settings.updatedAt}
                dirty={dirty}
                saving={saving}
                onSave={save}
                onDiscard={discard}
                canSave={!locError}
            />
            <SwitchCard
                title="Attendance"
                tip="Employees check in and out (with breaks and a location tag). Attendance doesn’t need approval; only a dispute (a change to the record) does. Turning it off takes effect from the next day: earlier days keep working as normal, and HR can still review, approve and download them."
                on={draft.attendanceOn}
                line={line}
                onChange={on => set({ attendanceOn: on })}
            />
            <ModeLine attendanceOn={draft.attendanceOn} timesheetOn={settings.timesheetOn} />

            {draft.attendanceOn && (
                <>
                    <Card size="small" title="Work days and shifts" data-work-days-info>
                        <Text type="secondary" className="text-xs">
                            Work days, weekly offs and shift timings come from the payroll cycle settings. A shift change applies from its date, so earlier days keep the shift they had.
                            Public holidays come from Leave → Public holidays.
                        </Text>
                    </Card>

                    <Card size="small" title={<CardTitle title="Working day rules" tip="Used for late marks, half days and overtime suggestions." />} data-working-day-rules>
                        <Flex vertical gap={12}>
                            <Flex gap={24} wrap="wrap">
                                <Flex vertical gap={4}>
                                    <Text className="text-[13px] font-medium">Grace period after shift start</Text>
                                    <Flex align="center" gap={8}>
                                        <InputNumber min={0} max={120} value={draft.graceMinutes} onChange={n => set({ graceMinutes: Number(n ?? 0) })} className="!w-[90px]" aria-label="Grace period after shift start" />
                                        <Text type="secondary" className="text-xs">min</Text>
                                    </Flex>
                                </Flex>
                                <Flex vertical gap={4}>
                                    <Text className="text-[13px] font-medium">Half day if time at work is under</Text>
                                    <Flex align="center" gap={8}>
                                        <InputNumber min={1} max={10} step={0.5} value={draft.halfDayHours} onChange={n => set({ halfDayHours: Number(n ?? 4.5) })} className="!w-[90px]" aria-label="Half day if time at work is under" />
                                        <Text type="secondary" className="text-xs">hours</Text>
                                    </Flex>
                                </Flex>
                            </Flex>
                            {ruleFrom && (
                                <Alert
                                    type="warning"
                                    showIcon
                                    data-rule-change-banner
                                    message={
                                        <>
                                            Rule changes apply from <Text strong>{fmtDate(ruleFrom)}</Text> (the next working day). Earlier days keep the rules they had.
                                        </>
                                    }
                                />
                            )}
                            <Text type="secondary" className="text-xs">
                                Changes apply from the next working day. Hours worked = check-out − check-in. Breaks are not taken out. The half-day limit and overtime both use hours
                                worked. A check-in after shift start plus the grace period is a late mark.{' '}
                                {draft.autoOut.on
                                    ? 'Anyone still checked in is checked out automatically (see Auto check-out).'
                                    : 'A day stays open until the employee checks out, and they can’t check in again until they do.'}
                            </Text>
                        </Flex>
                    </Card>

                    <Card
                        size="small"
                        title={
                            <CardTitle
                                title="Attendance deductions"
                                tip="Deducted automatically from the day’s attendance and reversed automatically when a dispute or leave changes the day. Days before tracking started, before joining or while attendance was off never deduct. Changes apply from the next working day."
                            />
                        }
                        data-attendance-deductions
                    >
                        <Flex vertical gap={12}>
                            <Table
                                rowKey="key"
                                size="small"
                                pagination={false}
                                scroll={{ x: 720 }}
                                dataSource={ROWS}
                                columns={[
                                    { title: 'Deduction', dataIndex: 'label' },
                                    {
                                        title: 'On',
                                        key: 'on',
                                        width: 70,
                                        render: (_, r) => <Switch size="small" checked={ded[r.key].on} onChange={on => setRule(r.key, { on })} aria-label={`${r.label} deduction`} />,
                                    },
                                    {
                                        title: 'When',
                                        key: 'when',
                                        render: (_, r) =>
                                            r.counted ? (
                                                <Flex align="center" gap={6} wrap="wrap">
                                                    <Text className="text-sm">Every</Text>
                                                    <InputNumber size="small" min={1} max={31} value={ded[r.key].every} disabled={!ded[r.key].on} onChange={n => setRule(r.key, { every: Number(n ?? 1) })} className="!w-[60px]" aria-label={`${r.label}: count every`} />
                                                    <Text className="text-sm">{r.what} in a month</Text>
                                                </Flex>
                                            ) : (
                                                <Text className="text-sm">Each {r.what}</Text>
                                            ),
                                    },
                                    {
                                        title: 'Deduct',
                                        key: 'days',
                                        width: 130,
                                        render: (_, r) => (
                                            <Flex align="center" gap={6}>
                                                <InputNumber size="small" min={0.25} max={5} step={0.25} value={ded[r.key].days} disabled={!ded[r.key].on} onChange={n => setRule(r.key, { days: Number(n ?? 0.5) })} className="!w-[70px]" aria-label={`${r.label}: days deducted`} />
                                                <Text type="secondary" className="text-xs">days</Text>
                                            </Flex>
                                        ),
                                    },
                                    {
                                        title: 'Take as',
                                        key: 'as',
                                        width: 150,
                                        render: (_, r) => (
                                            <Select
                                                size="small"
                                                value={ded[r.key].as}
                                                disabled={!ded[r.key].on}
                                                onChange={as => setRule(r.key, { as })}
                                                options={[
                                                    { value: 'leave', label: 'Leave' },
                                                    { value: 'lop', label: 'Loss of pay' },
                                                ]}
                                                className="!w-[130px]"
                                                aria-label={`${r.label}: take as`}
                                            />
                                        ),
                                    },
                                ]}
                            />
                            {ded.early.on && (
                                <Flex align="center" gap={8} wrap="wrap">
                                    <Text className="text-sm">Early check-out counts when it’s more than</Text>
                                    <InputNumber
                                        size="small"
                                        min={0}
                                        max={240}
                                        value={ded.early.grace}
                                        onChange={n => set(d => ({ ...d, attDeductions: { ...d.attDeductions, early: { ...d.attDeductions.early, grace: Number(n ?? 0) } } }))}
                                        className="!w-[70px]"
                                        aria-label="Early check-out grace"
                                    />
                                    <Text className="text-sm">min before the shift end</Text>
                                </Flex>
                            )}
                            <div>
                                <Text className="text-[13px] font-medium">Leave is deducted from</Text>
                                <LateOrderField value={draft.lateOrder} onChange={lateOrder => set({ lateOrder })} types={settings.leavePolicy.types} />
                            </div>
                            <Flex align="center" gap={8} wrap="wrap">
                                <Text className="text-[13px] font-medium">When that leave runs out</Text>
                                <Radio.Group
                                    optionType="button"
                                    value={ded.runOut}
                                    onChange={e => set(d => ({ ...d, attDeductions: { ...d.attDeductions, runOut: e.target.value } }))}
                                    options={[
                                        { value: 'lop', label: 'Loss of pay' },
                                        { value: 'negative', label: 'Negative balance (on the first type)' },
                                    ]}
                                    aria-label="When that leave runs out"
                                />
                            </Flex>
                            <Flex align="center" gap={8} wrap="wrap">
                                <Text className="text-[13px] font-medium">More than one on the same day</Text>
                                <Radio.Group
                                    optionType="button"
                                    value={ded.sameDay}
                                    onChange={e => set(d => ({ ...d, attDeductions: { ...d.attDeductions, sameDay: e.target.value } }))}
                                    options={[
                                        { value: 'larger', label: 'Only the larger one' },
                                        { value: 'all', label: 'All of them' },
                                    ]}
                                    aria-label="More than one on the same day"
                                />
                            </Flex>
                        </Flex>
                    </Card>

                    <Card
                        size="small"
                        title={
                            <CardTitle
                                title="Work locations"
                                tip="Where employees say they’re working from: at check-in, in the location bar and on timesheet entries. Records keep the location they were made with. A tag only, no geofencing."
                            />
                        }
                        data-work-locations
                    >
                        <Flex vertical gap={8}>
                            {draft.locations.map((l, i) => (
                                <Flex key={l.id} align="center" gap={12} wrap="wrap" data-location-row={l.id}>
                                    <Input value={l.name} onChange={e => setLoc(i, { name: e.target.value.slice(0, 40) })} className="!w-[200px]" aria-label={`Location ${i + 1} name`} status={!l.name.trim() ? 'error' : undefined} />
                                    <Checkbox checked={l.ask} onChange={e => setLoc(i, { ask: e.target.checked })}>
                                        Ask for a name
                                    </Checkbox>
                                    <Flex align="center" gap={6}>
                                        <Switch size="small" checked={l.on} onChange={on => setLoc(i, { on })} aria-label={`${l.name || 'Location'} on`} />
                                        <Text type="secondary" className="text-xs">
                                            {l.on ? 'On' : 'Off'}
                                        </Text>
                                    </Flex>
                                    {!l.builtIn && (
                                        <Button type="link" danger size="small" onClick={() => set(d => ({ ...d, locations: d.locations.filter((_, j) => j !== i) }))}>
                                            Remove
                                        </Button>
                                    )}
                                </Flex>
                            ))}
                            <Button
                                size="small"
                                className="self-start"
                                onClick={() => set(d => ({ ...d, locations: [...d.locations, { id: `LOC-${Date.now().toString(36)}`, name: '', on: true, ask: false }] }))}
                                data-add-location
                            >
                                Add location
                            </Button>
                            {locError && <Text type="danger" className="text-xs">{locError}</Text>}
                        </Flex>
                    </Card>

                    <Card
                        size="small"
                        title={
                            <CardTitle
                                title="Editing check-in and check-out times"
                                tip="Employees see the current time when they check in or out. Turn editing on separately for each. An edited check-in can only be earlier than the recorded time, so it can remove a late mark. Every edit is kept in the audit trail with the recorded time. Edits don’t need approval."
                            />
                        }
                        data-punch-editing
                    >
                        <Flex vertical gap={12}>
                            {(
                                [
                                    ['in', 'Check-in time', 'Employees can set an earlier check-in time. Late is worked out from the time they set.', 'Check-in is always the current time. Late is worked out from it.'],
                                    ['out', 'Check-out time', 'Employees can set the check-out time and date, including for a shift they forgot to check out of.', 'Check-out is always the current time. A forgotten check-out needs a dispute.'],
                                ] as const
                            ).map(([k, title, onText, offText]) => (
                                <Flex key={k} align="center" gap={12}>
                                    <Flex vertical className="min-w-0 flex-1">
                                        <Text className="font-medium">{title}</Text>
                                        <Text type="secondary" className="text-xs">
                                            {draft.punchEdit[k] ? onText : offText}
                                        </Text>
                                    </Flex>
                                    <Switch checked={draft.punchEdit[k]} onChange={v => set(d => ({ ...d, punchEdit: { ...d.punchEdit, [k]: v } }))} aria-label={`Employees can edit the ${title.toLowerCase()}`} />
                                </Flex>
                            ))}
                            <Text type="secondary" className="text-xs">
                                Every edit is shown next to the recorded time, and your attendance approvers (level 1 and 2) and Admin / HR get an in-app notification.
                            </Text>
                        </Flex>
                    </Card>

                    <Card
                        size="small"
                        title={
                            <CardTitle
                                title="Auto check-out"
                                tip="Off: a shift stays open until the employee checks out, and they can’t check in to the next shift until they do. On: anyone still checked in is checked out automatically at the set time, the first time it comes round after their shift ends. For a 10 PM – 6 AM night shift and 11:59 PM, that’s 11:59 PM the next day. The employee is notified and can raise a dispute. Automatic check-outs don’t suggest overtime."
                            />
                        }
                        data-auto-check-out
                    >
                        <Flex vertical gap={10}>
                            <Flex align="center" gap={16} wrap="wrap">
                                <Radio.Group
                                    optionType="button"
                                    value={draft.autoOut.on ? 'on' : 'off'}
                                    onChange={e => set(d => ({ ...d, autoOut: { ...d.autoOut, on: e.target.value === 'on' } }))}
                                    options={[
                                        { value: 'off', label: 'Off' },
                                        { value: 'on', label: 'Check out automatically' },
                                    ]}
                                    aria-label="Auto check-out"
                                />
                                {draft.autoOut.on && (
                                    <TimePicker
                                        value={dayjs(draft.autoOut.at, 'HH:mm')}
                                        onChange={t => t && set(d => ({ ...d, autoOut: { ...d.autoOut, at: t.format('HH:mm') } }))}
                                        format="h:mm A"
                                        use12Hours
                                        allowClear={false}
                                        className="!w-[130px]"
                                        aria-label="Auto check-out time"
                                    />
                                )}
                            </Flex>
                            <Text type="secondary" className="text-xs">
                                {draft.autoOut.on
                                    ? `Anyone still checked in is checked out at ${displayTime(draft.autoOut.at)} after their shift ends.`
                                    : 'Employees can’t check in to the next shift until they check out.'}
                            </Text>
                        </Flex>
                    </Card>

                    <Card
                        size="small"
                        title={
                            <CardTitle
                                title="How far back employees can change attendance"
                                tip="Covers raising or editing a dispute, and setting the time for a shift they forgot to check out of. Older days can’t be disputed. Months are never locked, so this stops changes to old payroll months."
                            />
                        }
                        data-attendance-window
                    >
                        <Flex align="center" gap={8}>
                            <InputNumber min={0} max={3650} value={draft.attWindowDays} onChange={n => set({ attWindowDays: Math.max(0, Math.round(Number(n ?? 0))) })} className="!w-[90px]" aria-label="Days back" />
                            <Text type="secondary" className="text-xs">
                                days (0 = no limit)
                            </Text>
                        </Flex>
                    </Card>

                    <ApprovalSetup
                        type="attendance"
                        value={draft.approval}
                        onChange={approval => set({ approval })}
                        note="Only disputes (an employee asking to change their record) need approval. Checking in, breaks, checking out and edited times don’t."
                    />
                </>
            )}
            <SettingsLogCard tab="att" refreshKey={logKey} />
        </Flex>
    );
};

export default AttendanceSettingsTab;
