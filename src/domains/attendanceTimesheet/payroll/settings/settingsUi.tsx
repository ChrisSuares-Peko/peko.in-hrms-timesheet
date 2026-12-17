// PROTOTYPE-SETUP (Attendance module: Payroll settings → Attendance / Timesheet / Overtime): the pieces every one of
// these tabs shares —
//   useSettingsDraft ... the tab's own fields as a draft; Save sends only those (PUT settings), Discard resets
//   SwitchCard ........ "Attendance / Timesheet / Overtime" on / off with an On / Off chip and the line under it
//   ApprovalSetup ..... Approvals (level 1 / level 2) · Extra approval (endorsement) · Also email these people
//   SettingsLogCard ... When · Setting · Before · After · Changed by (last 8, Show all)
import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';

import { Alert, Button, Card, Flex, InputNumber, Radio, Select, Skeleton, Switch, Table, Typography } from 'antd';

import InfoTip from '@src/components/peko/InfoTip';
import StatusTag from '@src/components/peko/StatusTag';
import { useAppDispatch } from '@src/hooks/store';
import { normaliseApprover } from '@src/prototype/rules/attendance';
import { MODE_TEXT, modeOf } from '@src/prototype/rules/attendanceSettings';
import { breaksLine } from '@src/prototype/rules/timesheetEngine';
import { showToast } from '@src/slices/apiSlice';

import { getApproverPeople, getEmailCopyPeople, getSettingsLog, updateAtsSettings } from '../../api';
import { fmtStamp } from '../../components/format';
import type { ApprovalSetupType, AtsMode, AtsSettings, ExtraApproval, LeaveEmailCc, LeavePolicy, Level1Approver, Level2Approver, SettingsLogEntry, TimesheetFilingSettings } from '../../types';
import { useAtsSettings, usePayrollScope } from '../usePayrollAts';

const { Text } = Typography;

/** PROTOTYPE-SETUP (Timesheet module): fired with the saved settings after any settings tab saves. */
export const ATS_SETTINGS_SAVED = 'ats-settings-saved';

export type SettingsBody = Omit<Partial<AtsSettings>, 'leavePolicy' | 'timesheetFiling'> & { leavePolicy?: Partial<LeavePolicy>; timesheetFiling?: Partial<TimesheetFilingSettings> };
type Person = { id: number; name: string; title: string };

// ---- draft ------------------------------------------------------------------------------------------------------

/**
 * A tab's draft: `pick` takes the tab's fields from the saved settings; `set` changes the draft; Save sends the draft
 * (only this tab's fields) and reloads the change log.
 */
export const useSettingsDraft = <D extends object>(pick: (s: AtsSettings) => D, toBody: (d: D) => SettingsBody, savedText: string) => {
    const dispatch = useAppDispatch();
    const scope = usePayrollScope();
    const { settings, setSettings, loading } = useAtsSettings();
    const [draft, setDraft] = useState<D | null>(null);
    const [saving, setSaving] = useState(false);
    const [logKey, setLogKey] = useState(0);
    // `pick` is a stable module-level function in every tab.
    const saved = useMemo(() => (settings ? pick(settings) : null), [settings]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => setDraft(saved), [saved]);
    const dirty = Boolean(draft && saved && JSON.stringify(draft) !== JSON.stringify(saved));
    const set = useCallback(
        (patch: Partial<D> | ((d: D) => D)) =>
            setDraft(d => {
                if (!d) return d;
                return typeof patch === 'function' ? patch(d) : { ...d, ...patch };
            }),
        []
    );
    const save = async () => {
        if (!draft) return;
        setSaving(true);
        const res = await updateAtsSettings(scope, toBody(draft));
        setSaving(false);
        if (!res) return;
        setSettings(res);
        setLogKey(k => k + 1);
        // PROTOTYPE-SETUP (Timesheet module): Payroll settings shows the Projects tab while project codes are on.
        window.dispatchEvent(new CustomEvent(ATS_SETTINGS_SAVED, { detail: res }));
        dispatch(showToast({ variant: 'success', description: savedText }));
    };
    const discard = () => setDraft(saved);
    return { settings, draft, set, save, discard, dirty, saving, loading, logKey };
};

/** Loading / error states for a settings tab. */
export const SettingsLoading = ({ loading }: { loading: boolean }) =>
    loading ? <Skeleton active className="pt-6" paragraph={{ rows: 10 }} /> : <Alert type="error" showIcon message="Couldn’t load the settings. Refresh the page to try again." />;

/** Title row: the tab name with its tooltip, last saved, and Save / Discard. */
export const SettingsHeader = ({
    title,
    tip,
    updatedAt,
    dirty,
    saving,
    onSave,
    onDiscard,
    canSave = true,
}: {
    title: string;
    tip: string;
    updatedAt: string;
    dirty: boolean;
    saving: boolean;
    onSave: () => void;
    onDiscard: () => void;
    canSave?: boolean;
}) => (
    <Flex align="start" justify="space-between" gap={12} wrap="wrap" className="sticky top-0 z-10 bg-white py-2">
        <Flex vertical gap={2}>
            <Text className="inline-flex items-center text-lg font-medium">
                {title}
                <InfoTip title={tip} label={`About ${title}`} />
            </Text>
            <Text type="secondary" className="text-xs">
                {dirty ? 'Unsaved changes' : `Last saved ${fmtStamp(updatedAt)}`}
            </Text>
        </Flex>
        <Flex gap={8}>
            <Button onClick={onDiscard} disabled={!dirty || saving}>
                Discard changes
            </Button>
            <Button type="primary" onClick={onSave} loading={saving} disabled={!dirty || !canSave} data-settings-save>
                Save settings
            </Button>
        </Flex>
    </Flex>
);

/** A card title with its tooltip. */
export const CardTitle = ({ title, tip }: { title: string; tip?: ReactNode }) => (
    <span className="inline-flex items-center">
        {title}
        {tip && <InfoTip title={tip} label={`About ${title}`} />}
    </span>
);

// ---- on / off ---------------------------------------------------------------------------------------------------

export const SwitchCard = ({ title, tip, on, line, onChange, data }: { title: string; tip: string; on: boolean; line: ReactNode; onChange: (on: boolean) => void; data?: string }) => (
    <Card size="small" className={on ? '!border-[var(--peko-primary)]' : ''} data-switch-card={data ?? title}>
        <Flex align="center" gap={12}>
            <Flex vertical gap={4} className="min-w-0 flex-1">
                <Text className="inline-flex items-center text-base font-medium">
                    {title}
                    <InfoTip title={tip} label={`About ${title}`} />
                </Text>
                <Text type="secondary" className="text-xs">
                    {line}
                </Text>
            </Flex>
            <StatusTag color={on ? 'success' : 'default'} className="!m-0">
                {on ? 'On' : 'Off'}
            </StatusTag>
            <Switch checked={on} onChange={onChange} aria-label={title} />
        </Flex>
    </Card>
);

/** "How the company tracks time: Attendance + timesheet. The Attendance and Timesheet switches decide this together." */
export const ModeLine = ({ attendanceOn, timesheetOn }: { attendanceOn: boolean; timesheetOn: boolean }) => (
    <Text type="secondary" className="text-xs" data-mode-line>
        How the company tracks time: <Text strong className="text-xs">{MODE_TEXT[modeOf(attendanceOn, timesheetOn)]}</Text>. The Attendance and Timesheet switches
        decide this together.
    </Text>
);

// ---- breaks (PROTOTYPE-SETUP: Timesheet module) -----------------------------------------------------------------

/** "Employees record their breaks" — one switch shared by the Attendance and Timesheet tabs. */
export const BreaksCard = ({ on, mode, onChange }: { on: boolean; mode: AtsMode; onChange: (on: boolean) => void }) => (
    <Card size="small" data-breaks-card>
        <Flex align="center" gap={12}>
            <Flex vertical gap={4} className="min-w-0 flex-1">
                <Text className="inline-flex items-center text-sm font-medium">
                    Breaks
                    <InfoTip title="Shared by Attendance and Timesheet. Hours worked are always check-out minus check-in; breaks aren’t taken out of attendance." label="About Breaks" />
                </Text>
                <Text type="secondary" className="text-xs">
                    {breaksLine(on, mode)}
                </Text>
            </Flex>
            <Switch checked={on} onChange={onChange} aria-label="Employees record their breaks" />
        </Flex>
    </Card>
);

// ---- approvals --------------------------------------------------------------------------------------------------

export interface ApprovalDraft {
    level1: Level1Approver;
    level2: Level2Approver;
    extra: ExtraApproval;
    cc: LeaveEmailCc;
}

export const approvalDraftOf = (s: AtsSettings, type: ApprovalSetupType): ApprovalDraft => ({
    level1: normaliseApprover(s.level1[type]) as Level1Approver,
    level2: normaliseApprover(s.level2[type]) as Level2Approver,
    extra: { ...s.extraApproval[type] },
    cc: { on: s.emailCc[type].on, people: [...s.emailCc[type].people] },
});

export const approvalBody = (type: ApprovalSetupType, d: ApprovalDraft): SettingsBody => ({
    level1: { [type]: d.level1 } as AtsSettings['level1'],
    level2: { [type]: d.level2 } as AtsSettings['level2'],
    extraApproval: { [type]: d.extra } as AtsSettings['extraApproval'],
    emailCc: { [type]: d.cc } as AtsSettings['emailCc'],
});

const TYPE_LABEL: Record<ApprovalSetupType, string> = { attendance: 'Attendance disputes', timesheet: 'Timesheets', overtime: 'Overtime' };
const EXTRA: Record<ApprovalSetupType, { title: string; when: string; unit: string; tip: string; noCond?: boolean }> = {
    attendance: {
        title: 'Extra approval for big changes',
        when: 'the times change by more than',
        unit: 'min',
        tip: 'Adds an endorsement step after Level 1 and before Level 2, for example the department head when a dispute moves the check-in or check-out a lot. A missed check-in or check-out always counts as a big change.',
    },
    // PROTOTYPE-SETUP (Timesheet update, part 2): no condition — every timesheet and every change.
    timesheet: {
        title: 'Extra approval',
        when: '',
        unit: '',
        tip: 'Adds an endorsement step after Level 1 and before Level 2 for every timesheet and every change to one, for example the department head. The timesheet shows “With endorser” while it waits.',
        noCond: true,
    },
    overtime: {
        title: 'Extra approval for longer overtime',
        when: 'the overtime is more than',
        unit: 'hours',
        tip: 'Adds an endorsement step after Level 1 and before Level 2, for example the department head for long overtime claims.',
    },
};

const COMMON = [
    { value: 'MANAGER', label: 'Reporting manager' },
    { value: 'HR', label: 'Admin / HR (approved in Payroll)' },
];
const personGroup = (people: Person[]) => ({ label: 'A specific person', options: people.map(p => ({ value: `person:${p.id}`, label: `${p.name} · ${p.title}` })) });

/** Approvals · Extra approval · Also email these people, for one request type. */
export const ApprovalSetup = ({
    type,
    value,
    onChange,
    disabled,
    note,
}: {
    type: ApprovalSetupType;
    value: ApprovalDraft;
    onChange: (next: ApprovalDraft) => void;
    disabled?: boolean;
    note?: string;
}) => {
    const scope = usePayrollScope();
    const [people, setPeople] = useState<Person[]>([]);
    const [copy, setCopy] = useState<{ managers: Person[]; hrAdmin: Person[] }>({ managers: [], hrAdmin: [] });
    useEffect(() => {
        getApproverPeople(scope).then(res => setPeople(res || []));
        getEmailCopyPeople(scope).then(res => res && setCopy(res));
    }, [scope]);
    const x = value.extra;
    const setX = (p: Partial<ExtraApproval>) => onChange({ ...value, extra: { ...x, ...p } });
    const chosen = value.cc.people.filter((p): p is number => p !== null);
    const everyone = [...copy.managers, ...copy.hrAdmin];
    const label = TYPE_LABEL[type];
    const R = EXTRA[type];
    const ts = type === 'timesheet';
    return (
        <Flex vertical gap={16} data-approval-setup={type}>
            <Card
                size="small"
                className={disabled ? 'opacity-60' : ''}
                title={
                    <CardTitle
                        title="Approvals"
                        tip="Pick who approves at each level: the employee’s reporting manager, Admin / HR (approved in that service in Payroll), or a specific person. Anyone without a reporting manager (the CEO) skips the manager step. A change applies to new requests; anything already waiting stays where it is."
                    />
                }
            >
                {note && (
                    <Text type="secondary" className="mb-2 block text-xs">
                        {note}
                    </Text>
                )}
                <Table
                    rowKey="k"
                    size="small"
                    pagination={false}
                    scroll={{ x: 560 }}
                    dataSource={[{ k: type }]}
                    columns={[
                        { title: 'Request', key: 'r', render: () => label },
                        {
                            title: 'Level 1',
                            key: 'l1',
                            width: 260,
                            render: () => (
                                <Select
                                    value={value.level1}
                                    onChange={v => onChange({ ...value, level1: v })}
                                    options={[...COMMON, personGroup(people)]}
                                    disabled={disabled}
                                    className="w-full min-w-[200px]"
                                    popupMatchSelectWidth={false}
                                    aria-label={`Level 1 approver for ${label}`}
                                />
                            ),
                        },
                        {
                            title: 'Level 2',
                            key: 'l2',
                            width: 260,
                            render: () => (
                                <Select
                                    value={value.level2}
                                    onChange={v => onChange({ ...value, level2: v })}
                                    options={[...COMMON, personGroup(people), { value: 'NONE', label: 'None (level 1 is final)' }]}
                                    disabled={disabled}
                                    className="w-full min-w-[200px]"
                                    popupMatchSelectWidth={false}
                                    aria-label={`Level 2 approver for ${label}`}
                                />
                            ),
                        },
                    ]}
                />
            </Card>
            {!disabled && (
                <Card size="small" title={<CardTitle title={R.title} tip={R.tip} />} extra={<Switch checked={x.on} onChange={on => setX({ on })} aria-label={R.title} />} data-extra-approval={type}>
                    {!x.on ? (
                        <Text type="secondary" className="text-xs">
                            Off: Level 1 then Level 2 only.
                        </Text>
                    ) : (
                        <Flex vertical gap={12}>
                            <Text type="secondary" className="text-xs">
                                {R.noCond ? 'On: every timesheet and every change goes Level 1 → endorser → Level 2.' : 'On: an endorser approves between Level 1 and Level 2.'}
                            </Text>
                            {!R.noCond && (
                            <Flex align="center" gap={8} wrap="wrap">
                                <Text className="text-sm">When</Text>
                                <Radio.Group
                                    optionType="button"
                                    value={x.when}
                                    onChange={e => setX({ when: e.target.value })}
                                    options={[
                                        { value: 'always', label: 'Every request' },
                                        { value: 'over', label: 'Only bigger ones' },
                                    ]}
                                    aria-label="When"
                                />
                            </Flex>
                            )}
                            {x.when === 'over' && !R.noCond && (
                                <Flex align="center" gap={8} wrap="wrap">
                                    <Text className="text-sm">When {R.when}</Text>
                                    <InputNumber min={0} max={type === 'attendance' ? 1440 : 200} value={x.threshold} onChange={n => setX({ threshold: Number(n ?? 0) })} className="!w-[90px]" aria-label={`When ${R.when}`} />
                                    <Text type="secondary" className="text-xs">
                                        {R.unit}
                                    </Text>
                                </Flex>
                            )}
                            <Flex align="center" gap={8} wrap="wrap">
                                <Text className="text-sm">Endorsed by</Text>
                                <Select
                                    value={x.by === 'head' ? 'head' : `person:${x.by}`}
                                    onChange={v => setX({ by: v === 'head' ? 'head' : Number(String(v).slice(7)) })}
                                    options={[{ value: 'head', label: 'Department head (of the employee’s department)' }, personGroup(people)]}
                                    className="!w-[320px] max-w-full"
                                    popupMatchSelectWidth={false}
                                    aria-label="Endorsed by"
                                />
                            </Flex>
                            <Text type="secondary" className="text-xs">
                                If the endorser is the same person as Level 1 or the employee themself, the step is skipped.
                            </Text>
                        </Flex>
                    )}
                </Card>
            )}
            {/* PROTOTYPE-SETUP (Timesheet update, part 2): timesheets: "Email notifications", shown even with approval off. */}
            {(!disabled || ts) && (
                <Card
                    size="small"
                    title={
                        <CardTitle
                            title={ts ? 'Email notifications' : 'Also email these people'}
                            tip={
                                ts
                                    ? 'An email goes out when a timesheet is submitted or changed after submission: to the approver it’s waiting with (the reporting manager when no approval is needed). Turn this on to also email up to 4 more people. It’s a notification only; they don’t approve anything.'
                                    : `Besides the approver at each level, up to 4 people can get a copy of every ${label.toLowerCase()} approval email. They get the email only; they don’t approve anything.`
                            }
                        />
                    }
                    extra={<Switch checked={value.cc.on} onChange={on => onChange({ ...value, cc: { ...value.cc, on } })} aria-label={`Also email these people about ${label.toLowerCase()}`} />}
                    data-email-copies={type}
                >
                    {!value.cc.on ? (
                        <Text type="secondary" className="text-xs">
                            {ts ? 'Off: only the approver (or the reporting manager) gets the email.' : 'Off: only the approver at each level gets the email.'}
                        </Text>
                    ) : (
                        <Flex vertical gap={8}>
                            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                                {[0, 1, 2, 3].map(i => {
                                    const opt = (p: Person) => ({ value: p.id, label: `${p.name} · ${p.title}`, disabled: chosen.includes(p.id) && value.cc.people[i] !== p.id });
                                    return (
                                        <Flex key={i} vertical gap={4}>
                                            <Text className="text-[13px] font-medium">Person {i + 1}</Text>
                                            <Select
                                                value={value.cc.people[i] ?? 0}
                                                onChange={v => onChange({ ...value, cc: { ...value.cc, people: value.cc.people.map((p, j) => (j === i ? (v || null) : p)) } })}
                                                options={[
                                                    { value: 0, label: 'No one' },
                                                    { label: 'Managers', options: copy.managers.map(opt) },
                                                    { label: 'HR and Admin', options: copy.hrAdmin.map(opt) },
                                                ]}
                                                aria-label={`Person ${i + 1}`}
                                                popupMatchSelectWidth={false}
                                            />
                                        </Flex>
                                    );
                                })}
                            </div>
                            <Text type="secondary" className="text-xs" data-email-copies-summary>
                                {chosen.length
                                    ? `${chosen.length} ${chosen.length === 1 ? 'person gets' : 'people get'} a copy: ${chosen.map(id => everyone.find(p => p.id === id)?.name ?? `#${id}`).join(', ')}.`
                                    : 'No one selected yet.'}
                            </Text>
                        </Flex>
                    )}
                </Card>
            )}
        </Flex>
    );
};

// ---- change log -------------------------------------------------------------------------------------------------

const whenText = (iso: string) => {
    const d = new Date(iso);
    return `${d.getDate()} ${d.toLocaleString('en-GB', { month: 'short' })}, ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
};

/** The settings change log for one tab: the last 8, then Show all. */
export const SettingsLogCard = ({ tab, refreshKey }: { tab: SettingsLogEntry['tab']; refreshKey: number }) => {
    const scope = usePayrollScope();
    const [rows, setRows] = useState<SettingsLogEntry[] | null>(null);
    const [all, setAll] = useState(false);
    useEffect(() => {
        getSettingsLog(scope, tab).then(res => setRows(res || []));
    }, [scope, tab, refreshKey]);
    const list = rows ?? [];
    const shown = all ? list : list.slice(0, 8);
    return (
        <Card size="small" title={<CardTitle title="Settings change log" tip="Every change to these settings: what changed, from what to what, who changed it and when." />} data-settings-log={tab}>
            {rows && !rows.length ? (
                <Text type="secondary" className="text-xs">
                    No changes yet. Changes made from now on are listed here.
                </Text>
            ) : (
                <Flex vertical gap={8}>
                    <Table<SettingsLogEntry>
                        rowKey="id"
                        size="small"
                        loading={!rows}
                        pagination={false}
                        scroll={{ x: 640 }}
                        dataSource={shown}
                        columns={[
                            { title: 'When', key: 'at', width: 150, render: (_, r) => <Text type="secondary" className="whitespace-nowrap">{whenText(r.at)}</Text> },
                            { title: 'Setting', dataIndex: 'label' },
                            { title: 'Before', dataIndex: 'before', render: v => <Text type="secondary">{v}</Text> },
                            { title: 'After', dataIndex: 'after' },
                            { title: 'Changed by', dataIndex: 'by', width: 120 },
                        ]}
                    />
                    {rows && rows.length > 8 && (
                        <Button type="link" className="self-start !px-0" onClick={() => setAll(a => !a)}>
                            {all ? 'Show fewer' : `Show all ${rows.length}`}
                        </Button>
                    )}
                </Flex>
            )}
        </Card>
    );
};
