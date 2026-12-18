// PROTOTYPE-SETUP: ESS Service 1 — Payroll → Payroll settings. Saved with PUT settings (updateAtsSettings).
// PROTOTYPE-SETUP (Settings, Slices 3–5): all ESS settings, in three tabs (the `section` prop):
//   ato ............ Attendance, timesheet & overtime — Tracking mode (Attendance only · Timesheet only · Attendance +
//                    timesheet · Neither) · Working day rules (shift, break, grace period, half-day threshold, weekly
//                    off) · Timesheet filing and approval · Project codes · Overtime · Approvals (attendance corrections,
//                    timesheets, overtime) · Late check-in deduction (only when check-in is tracked)
//   leave .......... Approvals (leave) only — PROTOTYPE-SETUP (Leave module): the rest of the leave settings live in
//                    Payroll settings → Leave Policies (Leave types · Public holidays · Configuration), which shows
//                    this as its Approvals sub-tab
//   reimbursements . Categories (monthly limit, receipt) · Claim window · Approvals (reimbursements)
// Approvals: PROTOTYPE-SETUP (Approvers) level 1 and level 2 each offer Reporting manager · Admin / HR (approved in
// that service in Payroll) · a specific person; level 2 also None. Older team values (Payroll, HR, Admin, Finance)
// show as Admin / HR and are saved as 'HR'. Rows grey out ("Not in use") when the mode turns that function off. Run payroll isn't a setting: it stays in the
// Payroll module (Process Salary). Each tab saves the full set, so tabs never undo each other.
import { useEffect, useState } from 'react';

import {
    Alert,
    Button,
    Card,
    Checkbox,
    Col,
    Divider,
    Flex,
    Form,
    Input,
    InputNumber,
    Radio,
    Row,
    Select,
    Skeleton,
    Switch,
    Table,
    TimePicker,
    Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs, { type Dayjs } from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat';

import InfoTip from '@src/components/peko/InfoTip';
import StatusTag from '@src/components/peko/StatusTag';
import { useAppDispatch } from '@src/hooks/store';
import { DEFAULT_FILING, PROJECT_CODE_RE, WEEKDAYS, displayTime, filingFieldsError, formatDuration, hasCheckIn, normaliseApprover } from '@src/prototype/rules/attendance';
import { showToast } from '@src/slices/apiSlice';

import { getApproverPeople, getEmailCopyPeople, runAutoSubmitNow, updateAtsSettings } from '../api';
import { usePayrollScope, useAtsSettings } from './usePayrollAts';
import { fmtStamp } from '../components/format';
import type { AtsMode, AtsSettings, FilingFrequency, LeaveEndorsement, LeavePolicy, LeaveTypeConfig, Level1Approver, Level2Approver, Level2ConfigurableType, Weekday, ReimbursementCategory } from '../types';

dayjs.extend(customParseFormat);

const { Text } = Typography;

type Level2Key = Level2ConfigurableType;

interface FormValues {
    mode: AtsMode;
    shiftStart: Dayjs;
    shiftEnd: Dayjs;
    breakMinutes: number;
    graceMinutes: number;
    halfDayHours: number;
    overtimeMinimumMinutes: number;
    /** PROTOTYPE-SETUP (Final batch, Slice 5): leave deducted per late check-in (0 = off). */
    lateDeductionDays: number;
    /** PROTOTYPE-SETUP (Settings: late check-in deduction moved here from Leave → Configuration): the leave types the
     *  deduction comes from, in order, then loss of pay. Stored in the leave policy (leavePolicy.lateOrder). */
    lateOrder: string[];
    weeklyOff: Weekday[];
    approvalEnabled: boolean;
    submissionWeekday: Weekday;
    /** PROTOTYPE-SETUP (Final batch, Slice 1): auto-submit time, "23:00". */
    submissionTime: string;
    level1: Record<Level2Key, Level1Approver>;
    /** PROTOTYPE-SETUP (Leave policy settings): extra approval for longer leave (Leave → Approvals). */
    endorsement: LeaveEndorsement;
    /** PROTOTYPE-SETUP (Leave email copies): "Also email these people" (a person id as text, '' = No one). */
    emailCc: { on: boolean; people: string[] };
    level2: Record<Level2Key, Level2Approver>;
    /** PROTOTYPE-SETUP (Settings, Slice 4): half-day leave (edited in Leave Policies → Configuration). */
    leaveRules: { halfDay: boolean };
    /** PROTOTYPE-SETUP (Settings, Slice 5): categories and the claim window. */
    reimbursements: { categories: ReimbursementCategory[]; claimWindowDays: number };
    frequency: FilingFrequency;
    fieldStart: boolean;
    fieldEnd: boolean;
    fieldDuration: boolean;
    fieldProjectCode: boolean;
    projectCodes: string[];
}

const FREQUENCY_OPTIONS: { value: FilingFrequency; label: string }[] = [
    { value: 'DAILY', label: 'Daily' },
    { value: 'WEEKLY', label: 'Weekly' },
    { value: 'MONTHLY', label: 'Monthly' },
];

/** What the employee is asked for, in words (the three valid patterns). */
const patternText = (start: boolean, end: boolean, duration: boolean) => {
    if (start && end) {
        return duration
            ? 'Employees enter a start and end time; the duration is calculated and shown as its own field.'
            : 'Employees enter a start and end time; the duration is calculated from them.';
    }
    if (duration) return 'Employees enter how long they worked. With no times, overlaps and gaps aren’t checked.';
    return '';
};

// PROTOTYPE-SETUP (Settings, Slice 3): the four modes, in this order.
const MODES: { value: AtsMode; label: string; tabs: string }[] = [
    { value: 'attendance', label: 'Attendance only', tabs: 'Employees check in and out. No timesheets.' },
    { value: 'timesheet', label: 'Timesheet only', tabs: 'No check-in. Each day runs on the shift times, and timesheets count as days worked.' },
    {
        value: 'both',
        label: 'Attendance + timesheet',
        tabs: 'Check in and out, then log what you worked on. Each day runs from check-in to check-out.',
    },
    { value: 'none', label: 'Neither', tabs: 'No attendance or timesheets. Leave, overtime, reimbursements and the rest still work.' },
];

export type SettingsSection = 'ato' | 'leave' | 'reimbursements';

/** PROTOTYPE-SETUP (Approvers): the same choices at both levels (level 2 also has None). */
type Person = { id: number; name: string; title: string };
const peopleGroup = (people: Person[]) => ({ label: 'A specific person', options: people.map(p => ({ value: `person:${p.id}`, label: `${p.name} · ${p.title}` })) });
const COMMON = [
    { value: 'MANAGER', label: 'Reporting manager' },
    { value: 'HR', label: 'Admin / HR (approved in Payroll)' },
];
const level1Options = (people: Person[]) => [...COMMON, peopleGroup(people)];
const level2Options = (people: Person[]) => [...COMMON, peopleGroup(people), { value: 'NONE', label: 'None (level 1 is final)' }];
/** Older team values (Payroll, HR, Admin, Finance) show — and save — as Admin / HR. */
const levelsOf = <V extends string>(r: Record<Level2Key, V>) =>
    Object.fromEntries(Object.entries(r).map(([k, v]) => [k, normaliseApprover(v as V)])) as Record<Level2Key, V>;

interface MatrixRow {
    key: Level2Key;
    label: string;
}

const ROWS: Record<SettingsSection, MatrixRow[]> = {
    ato: [
        { key: 'attendance', label: 'Attendance corrections' },
        { key: 'timesheet', label: 'Timesheets' },
        { key: 'overtime', label: 'Overtime' },
    ],
    leave: [{ key: 'leave', label: 'Leave' }],
    reimbursements: [{ key: 'reimbursement', label: 'Reimbursements' }],
};

const SECTION_TITLE: Record<SettingsSection, string> = {
    ato: 'Attendance, timesheet & overtime',
    leave: 'Leave approvals',
    reimbursements: 'Reimbursements',
};
const SECTION_LINE: Record<SettingsSection, string> = {
    ato: 'How employees record their day, the rules for each day, overtime, and who approves corrections, timesheets and overtime.',
    leave: 'Who approves leave. Leave cancellations and comp off requests use the same approvers.',
    reimbursements: 'What employees can claim, the limits and receipts, the claim window, and who approves claims.',
};

const dayName = (d: Weekday) => d.charAt(0) + d.slice(1).toLowerCase();
const WEEKDAY_OPTIONS = WEEKDAYS.map(d => ({ value: d, label: dayName(d) }));
const HHMM = 'HH:mm';

const toForm = (s: AtsSettings): FormValues => ({
    mode: s.mode,
    shiftStart: dayjs(s.shift.start, HHMM),
    shiftEnd: dayjs(s.shift.end, HHMM),
    breakMinutes: s.breakMinutes,
    graceMinutes: s.graceMinutes,
    halfDayHours: s.halfDayThresholdMinutes / 60,
    overtimeMinimumMinutes: s.overtimeMinimumMinutes,
    lateDeductionDays: s.lateDeductionDays,
    lateOrder: [...s.leavePolicy.lateOrder],
    weeklyOff: s.weeklyOff,
    approvalEnabled: s.timesheetApproval.enabled,
    submissionWeekday: s.timesheetApproval.submissionWeekday,
    submissionTime: s.timesheetApproval.submissionTime,
    level1: levelsOf(s.level1),
    endorsement: { ...s.leaveEndorsement },
    emailCc: { on: s.leaveEmailCc.on, people: [0, 1, 2, 3].map(i => (s.leaveEmailCc.people[i] ? String(s.leaveEmailCc.people[i]) : '')) },
    level2: levelsOf({
        attendance: s.level2.attendance,
        overtime: s.level2.overtime,
        leave: s.level2.leave,
        reimbursement: s.level2.reimbursement,
        timesheet: s.level2.timesheet,
    }),
    leaveRules: { ...s.leaveRules },
    reimbursements: { claimWindowDays: s.reimbursements.claimWindowDays, categories: s.reimbursements.categories.map(c => ({ ...c })) },
    frequency: (s.timesheetFiling ?? DEFAULT_FILING).frequency,
    fieldStart: (s.timesheetFiling ?? DEFAULT_FILING).fields.startTime,
    fieldEnd: (s.timesheetFiling ?? DEFAULT_FILING).fields.endTime,
    fieldDuration: (s.timesheetFiling ?? DEFAULT_FILING).fields.duration,
    fieldProjectCode: (s.timesheetFiling ?? DEFAULT_FILING).fields.projectCode,
    projectCodes: (s.timesheetFiling ?? DEFAULT_FILING).projectCodes,
});

/** The settings body: the leave policy is sent partly (only the late deduction order), the rest is kept server-side. */
type SettingsBody = Omit<Partial<AtsSettings>, 'leavePolicy'> & { leavePolicy?: Partial<LeavePolicy> };

const fromForm = (v: FormValues): SettingsBody => ({
    mode: v.mode,
    shift: { start: v.shiftStart.format(HHMM), end: v.shiftEnd.format(HHMM) },
    breakMinutes: v.breakMinutes,
    graceMinutes: v.graceMinutes,
    halfDayThresholdMinutes: Math.round(v.halfDayHours * 60),
    overtimeMinimumMinutes: v.overtimeMinimumMinutes,
    lateDeductionDays: v.lateDeductionDays ?? 0,
    ...(v.lateOrder?.filter(Boolean).length ? { leavePolicy: { lateOrder: v.lateOrder.filter(Boolean) } } : {}),
    weeklyOff: WEEKDAYS.filter(d => v.weeklyOff.includes(d)),
    timesheetApproval: { enabled: v.approvalEnabled, submissionWeekday: v.submissionWeekday, submissionTime: v.submissionTime || '23:00' },
    level1: { ...v.level1 },
    level2: { ...v.level2 },
    ...(v.endorsement ? { leaveEndorsement: { enabled: Boolean(v.endorsement.enabled), overDays: Number(v.endorsement.overDays ?? 5), endorser: v.endorsement.endorser } } : {}),
    ...(v.emailCc ? { leaveEmailCc: { on: Boolean(v.emailCc.on), people: [0, 1, 2, 3].map(i => (v.emailCc.people?.[i] ? Number(v.emailCc.people[i]) : null)) } } : {}),
    leaveRules: { halfDay: Boolean(v.leaveRules.halfDay) },
    reimbursements: { claimWindowDays: v.reimbursements.claimWindowDays ?? 60, categories: v.reimbursements.categories },
    timesheetFiling: {
        frequency: v.frequency,
        fields: { startTime: v.fieldStart, endTime: v.fieldEnd, duration: v.fieldDuration, projectCode: v.fieldProjectCode },
        projectCodes: v.projectCodes.map(c => c.trim().toUpperCase()).filter(Boolean),
    },
});

const CategoriesCard = () => {
    const form = Form.useFormInstance<FormValues>();
    const [name, setName] = useState('');
    const [problem, setProblem] = useState('');
    return (
        <Card title="Categories" size="small" data-reimbursement-categories>
            <Text type="secondary" className="mb-3 block text-xs">
                What employees can claim for, how much per month, and whether a receipt is needed.
            </Text>
            <Form.List name={['reimbursements', 'categories']}>
                {(fields, { add, remove }) => {
                    const addOne = () => {
                        const n = name.trim();
                        const cats: ReimbursementCategory[] = form.getFieldValue(['reimbursements', 'categories']) ?? [];
                        if (!n) return setProblem('Add a name.');
                        if (cats.some(c => c.name.toLowerCase() === n.toLowerCase())) return setProblem('That category already exists.');
                        add({ name: n, monthlyLimit: 0, receiptRequired: true });
                        setName('');
                        return setProblem('');
                    };
                    return (
                        <Flex vertical gap={10}>
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[520px] border-collapse text-sm">
                                    <thead>
                                        <tr className="text-left text-xs text-[var(--peko-muted)]">
                                            <th className="py-1 pr-3 font-normal">Category</th>
                                            <th className="py-1 pr-3 font-normal">Monthly limit per employee</th>
                                            <th className="py-1 pr-3 font-normal">Receipt required</th>
                                            <th className="py-1 font-normal" aria-label="Remove" />
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {fields.map(f => {
                                            const cat: ReimbursementCategory | undefined = form.getFieldValue(['reimbursements', 'categories', f.name]);
                                            return (
                                                <tr key={f.key} className="border-0 border-t border-solid border-[var(--peko-line)]" data-category-row={cat?.name}>
                                                    <td className="py-2 pr-3">{cat?.name}</td>
                                                    <td className="py-2 pr-3">
                                                        <Flex align="center" gap={6}>
                                                            <Text className="text-sm">₹</Text>
                                                            <Form.Item name={[f.name, 'monthlyLimit']} noStyle>
                                                                <InputNumber min={0} step={100} className="!w-[120px]" aria-label={`${cat?.name} monthly limit`} />
                                                            </Form.Item>
                                                            {!cat?.monthlyLimit && (
                                                                <Text type="secondary" className="text-xs">
                                                                    no limit
                                                                </Text>
                                                            )}
                                                        </Flex>
                                                    </td>
                                                    <td className="py-2 pr-3">
                                                        <Form.Item name={[f.name, 'receiptRequired']} valuePropName="checked" noStyle>
                                                            <Checkbox aria-label={`${cat?.name} receipt required`} />
                                                        </Form.Item>
                                                    </td>
                                                    <td className="py-2 text-right">
                                                        <Button size="small" type="text" onClick={() => remove(f.name)} disabled={fields.length === 1}>
                                                            Remove
                                                        </Button>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                            <Flex gap={6} className="max-w-md">
                                <Input
                                    placeholder="New category, e.g. Training"
                                    aria-label="New category"
                                    value={name}
                                    status={problem ? 'error' : undefined}
                                    onChange={e => {
                                        setName(e.target.value.slice(0, 40));
                                        setProblem('');
                                    }}
                                    onPressEnter={e => {
                                        e.preventDefault();
                                        addOne();
                                    }}
                                />
                                <Button onClick={addOne} data-add-category>
                                    Add
                                </Button>
                            </Flex>
                            {problem && (
                                <Text type="danger" className="text-xs">
                                    {problem}
                                </Text>
                            )}
                            <Text type="secondary" className="text-xs">
                                Monthly limit: 0 = no limit.
                            </Text>
                        </Flex>
                    );
                }}
            </Form.List>
        </Card>
    );
};

const ModeCards = ({
    value,
    onChange,
}: {
    value?: AtsMode;
    onChange?: (mode: AtsMode) => void;
}) => (
    <Radio.Group value={value} onChange={e => onChange?.(e.target.value)} className="w-full">
        <div className="grid w-full grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            {MODES.map(m => (
                <label
                    key={m.value}
                    htmlFor={`ats-mode-${m.value}`}
                    className={`block cursor-pointer rounded-[var(--peko-radius-inner)] border border-solid p-4 transition-colors ${
                        value === m.value ? 'border-[var(--peko-primary)] bg-[#FFF8F8]' : 'border-[var(--peko-border)] bg-white'
                    }`}
                >
                    <Flex vertical gap={6}>
                        <Radio id={`ats-mode-${m.value}`} value={m.value}>
                            <Text strong>{m.label}</Text>
                        </Radio>
                        <Text type="secondary" className="text-xs">
                            {m.tabs}
                        </Text>
                    </Flex>
                </label>
            ))}
        </div>
    </Radio.Group>
);

/** PROTOTYPE-SETUP (Settings): "Deduct from {type} then {type} then loss of pay" (active leave types only). */
export const LateOrderField = ({ value = [], onChange, types }: { value?: string[]; onChange?: (next: string[]) => void; types: LeaveTypeConfig[] }) => {
    // PROTOTYPE-SETUP (Leave policy settings): per-event types have no balance to deduct from.
    const active = types.filter(t => t.active && t.kind !== 'event');
    return (
        <Flex align="center" gap={8} wrap="wrap" className="mt-3" data-late-order>
            <Text className="text-sm">Deduct from</Text>
            <Select
                value={value[0]}
                onChange={v => onChange?.([v, ...value.slice(1).filter(x => x !== v)])}
                options={active.map(t => ({ value: t.id, label: t.name }))}
                className="!w-[150px]"
                aria-label="Deduct first from"
            />
            <Text className="text-sm">then</Text>
            <Select
                value={value[1] ?? ''}
                onChange={v => onChange?.([value[0], ...(v ? [v] : [])])}
                options={[{ value: '', label: 'Nothing else' }, ...active.filter(t => t.id !== value[0]).map(t => ({ value: t.id, label: t.name }))]}
                className="!w-[150px]"
                aria-label="Deduct next from"
            />
            <Text type="secondary" className="text-xs">
                then loss of pay
            </Text>
        </Flex>
    );
};

/** PROTOTYPE-SETUP (Final batch, Slice 2): the company's project codes — add (Enter or Add) and remove. */
export const ProjectCodeList = ({ value = [], onChange }: { value?: string[]; onChange?: (next: string[]) => void }) => {
    const [draft, setDraft] = useState('');
    const code = draft.trim().toUpperCase();
    let problem = '';
    if (code && !PROJECT_CODE_RE.test(code)) problem = 'Use up to 20 letters, numbers, dots, dashes or slashes.';
    else if (code && value.includes(code)) problem = 'That code is already on the list.';
    const add = () => {
        if (!code || problem) return;
        onChange?.([...value, code]);
        setDraft('');
    };
    return (
        <Flex vertical gap={8} className="max-w-xl">
            <Flex wrap gap={6} data-project-code-list>
                {value.length === 0 && <Text type="secondary" className="text-xs">No codes yet.</Text>}
                {value.map(c => (
                    <StatusTag key={c} closable className="!m-0 font-mono" onClose={() => onChange?.(value.filter(x => x !== c))} closeIcon={<span aria-label={`Remove ${c}`}>×</span>}>
                        {c}
                    </StatusTag>
                ))}
            </Flex>
            <Flex gap={6}>
                <Input
                    size="small"
                    className="!w-[180px]"
                    placeholder="e.g. PAY-101"
                    aria-label="New project code"
                    value={draft}
                    status={problem ? 'error' : undefined}
                    onChange={e => setDraft(e.target.value.toUpperCase().slice(0, 20))}
                    onPressEnter={e => {
                        e.preventDefault();
                        add();
                    }}
                />
                <Button size="small" onClick={add} disabled={!code || Boolean(problem)}>
                    Add
                </Button>
            </Flex>
            {problem && <Text type="danger" className="text-xs">{problem}</Text>}
        </Flex>
    );
};

const AtsSettingsTab = ({ section = 'ato' }: { section?: SettingsSection }) => {
    const dispatch = useAppDispatch();
    const scope = usePayrollScope();
    const { settings, setSettings, loading } = useAtsSettings();
    const [form] = Form.useForm<FormValues>();
    const [saving, setSaving] = useState(false);
    const [people, setPeople] = useState<Person[]>([]);

    useEffect(() => {
        getApproverPeople(scope).then(res => setPeople(res || []));
    }, [scope]);
    // PROTOTYPE-SETUP (Leave email copies): who can be copied (Managers · HR and Admin).
    const [copyPeople, setCopyPeople] = useState<{ managers: Person[]; hrAdmin: Person[] }>({ managers: [], hrAdmin: [] });
    useEffect(() => {
        if (section === 'leave') getEmailCopyPeople(scope).then(res => res && setCopyPeople(res));
    }, [scope, section]);
    const ccOn = Form.useWatch(['emailCc', 'on'], form);
    const ccPeople: string[] | undefined = Form.useWatch(['emailCc', 'people'], form);

    const mode = Form.useWatch('mode', form);
    const approvalEnabled = Form.useWatch('approvalEnabled', form);
    const endorsementOn = Form.useWatch(['endorsement', 'enabled'], form);
    const shiftStart = Form.useWatch('shiftStart', form);
    const shiftEnd = Form.useWatch('shiftEnd', form);
    const breakMinutes = Form.useWatch('breakMinutes', form);
    const submissionWeekday = Form.useWatch('submissionWeekday', form);
    const submissionTime: string | undefined = Form.useWatch('submissionTime', form);
    const [running, setRunning] = useState(false);
    const frequency: FilingFrequency | undefined = Form.useWatch('frequency', form);
    const fieldStart = Form.useWatch('fieldStart', form);
    const fieldEnd = Form.useWatch('fieldEnd', form);
    const fieldDuration = Form.useWatch('fieldDuration', form);
    const fieldProjectCode = Form.useWatch('fieldProjectCode', form);

    useEffect(() => {
        if (settings) form.setFieldsValue(toForm(settings));
    }, [settings, form]);

    if (loading && !settings) return <Skeleton active className="pt-6" paragraph={{ rows: 10 }} />;
    if (!settings) {
        return (
            <Alert
                type="error"
                showIcon
                message="Couldn't load Attendance & Timesheet settings. Refresh the page to try again."
            />
        );
    }

    const shiftMinutes =
        shiftStart && shiftEnd ? shiftEnd.diff(shiftStart, 'minute') : undefined;
    const workMinutes =
        shiftMinutes !== undefined && shiftMinutes > 0 ? shiftMinutes - (breakMinutes ?? 0) : undefined;
    const timesheetsOff = mode === 'attendance' || mode === 'none';
    // PROTOTYPE-SETUP (Settings, Slice 4): the field switches are only on this tab (elsewhere they aren't mounted).
    const fieldsError =
        section === 'ato'
            ? filingFieldsError({
                  startTime: Boolean(fieldStart),
                  endTime: Boolean(fieldEnd),
                  duration: Boolean(fieldDuration),
                  projectCode: Boolean(fieldProjectCode),
              })
            : '';
    const freq = frequency ?? (settings.timesheetFiling ?? DEFAULT_FILING).frequency;
    const at = displayTime(submissionTime || settings.timesheetApproval.submissionTime);
    let approvalLine = `Every draft week with entries is sent for approval on ${dayName(submissionWeekday ?? settings.timesheetApproval.submissionWeekday)} at ${at}.`;
    if (freq === 'DAILY') approvalLine = `Every day’s draft timesheet is sent for approval at ${at}.`;
    if (freq === 'MONTHLY') approvalLine = `Every month’s draft timesheet is sent for approval on its last day at ${at}.`;

    /** PROTOTYPE-SETUP (Final batch, Slice 7): the demo's auto-submit, with the saved settings. */
    const runAutoSubmit = async () => {
        setRunning(true);
        const res = await runAutoSubmitNow(scope);
        setRunning(false);
        if (res) dispatch(showToast({ variant: 'success', description: 'Auto-submit run done' }));
    };

    const save = async () => {
        // PROTOTYPE-SETUP (Timesheet filing): an impossible field combination can't be saved (the card explains why).
        if (fieldsError && !timesheetsOff) return;
        // Hidden sections (e.g. approval in Attendance only mode) keep their values: send the full set.
        const values: FormValues = { ...toForm(settings), ...form.getFieldsValue(true) };
        setSaving(true);
        const res = await updateAtsSettings(scope, fromForm(values));
        setSaving(false);
        if (!res) return;
        setSettings(res);
        dispatch(
            showToast({
                variant: 'success',
                description: `${SECTION_TITLE[section]} settings saved.`,
            })
        );
    };

    /** PROTOTYPE-SETUP (Settings, Slice 3): a function the mode (or timesheet approval) turns off is "Not in use". */
    const notInUse = (k: Level2Key) => {
        const m = mode ?? settings.mode;
        if (k === 'attendance') return !(m === 'attendance' || m === 'both');
        if (k === 'timesheet') return !(m === 'timesheet' || m === 'both') || !(approvalEnabled ?? settings.timesheetApproval.enabled);
        return false;
    };

    const columns: ColumnsType<MatrixRow> = [
        {
            title: 'Request',
            dataIndex: 'label',
            render: (_, row) => (
                <Flex vertical>
                    <Text>{row.label}</Text>
                    {notInUse(row.key) && (
                        <Text type="secondary" className="text-xs" data-not-in-use>
                            Not in use
                        </Text>
                    )}
                </Flex>
            ),
        },
        {
            title: 'Level 1',
            key: 'level1',
            width: 260,
            render: (_, row) => (
                <Form.Item name={['level1', row.key]} noStyle>
                    <Select options={level1Options(people)} disabled={notInUse(row.key)} className="w-full min-w-[200px]" aria-label={`Level 1 approver for ${row.label}`} popupMatchSelectWidth={false} />
                </Form.Item>
            ),
        },
        {
            title: 'Level 2',
            key: 'level2',
            width: 260,
            render: (_, row) => (
                <Form.Item name={['level2', row.key]} noStyle>
                    <Select options={level2Options(people)} disabled={notInUse(row.key)} className="w-full min-w-[200px]" aria-label={`Level 2 approver for ${row.label}`} popupMatchSelectWidth={false} />
                </Form.Item>
            ),
        },
    ];

    const approvals = (
        <Card
            title={
                <span className="inline-flex items-center">
                    Approvals
                    <InfoTip
                        label="About approvals"
                        data-approvals-help
                        title="Pick who approves at each level: the employee’s reporting manager, Admin / HR (approved in that service in Payroll), or a specific person. Usually the reporting manager approves first, then it comes to Payroll for the final approval. “Reporting manager” at level 2 is the employee’s manager; if they already approved level 1, that approval is final. Anyone without a reporting manager (the CEO) skips the manager step. A change applies to new requests; anything already waiting stays where it is. A manager or a specific person decides in their My team → Approvals; Admin / HR decides in Payroll, on that service’s Requests. Rejecting or asking for an update at any level needs a comment."
                    />
                </span>
            }
            size="small"
            data-approvals-card
        >
            <Flex vertical gap={8}>
                <div className="w-full overflow-x-auto">
                    <Table<MatrixRow>
                        rowKey="key"
                        size="small"
                        columns={columns}
                        dataSource={ROWS[section]}
                        pagination={false}
                        rowClassName={r => (notInUse(r.key) ? 'opacity-50' : '')}
                        scroll={{ x: 600 }}
                    />
                </div>
            </Flex>
        </Card>
    );

    return (
        <Form<FormValues>
            form={form}
            layout="vertical"
            onFinish={save}
            initialValues={toForm(settings)}
            requiredMark={false}
            className="w-full min-w-0"
        >
            <Flex vertical gap={16} className="w-full min-w-0">
                <Flex vertical gap={2}>
                    {/* PROTOTYPE-SETUP (Leave settings rework: Peko One help text): the section's description is a tooltip. */}
                    <Text className="inline-flex items-center text-lg font-medium">
                        {SECTION_TITLE[section]}
                        <InfoTip title={SECTION_LINE[section]} label={`About ${SECTION_TITLE[section]}`} />
                    </Text>
                    <Text type="secondary" className="text-xs">
                        Last saved {fmtStamp(settings.updatedAt)}
                    </Text>
                </Flex>

                {section === 'ato' && (
                    <>
                <Card title="Tracking mode" size="small">
                    <Form.Item name="mode" className="!mb-0">
                        <ModeCards />
                    </Form.Item>
                </Card>

                {/* PROTOTYPE-SETUP (Overview v4, Slice 5): nothing is tracked in 'none' mode — the tracking settings are
                    hidden (their values stay stored and come back with another mode). */}
                {mode === 'none' ? (
                    <Alert
                        type="info"
                        showIcon
                        message="No attendance or timesheets"
                        description="Leave, overtime, reimbursements and the rest still work (employees claim overtime by hand). Shift, day rules, weekly offs and timesheet approval come back when you choose another mode."
                    />
                ) : (
                    <>
                <Card title="Working day rules" size="small" data-working-day-rules>
                    <Text type="secondary" className="mb-3 block text-xs">
                        Used for late marks, half days and overtime suggestions.
                    </Text>
                    <Text strong className="mb-2 block text-sm">
                        Standard day
                    </Text>
                    <Row gutter={[16, 0]}>
                        <Col xs={12} md={6}>
                            <Form.Item
                                name="shiftStart"
                                label="Shift start"
                                rules={[{ required: true, message: 'Pick a start time' }]}
                            >
                                <TimePicker format="h:mm A" use12Hours minuteStep={5} className="w-full" allowClear={false} />
                            </Form.Item>
                        </Col>
                        <Col xs={12} md={6}>
                            <Form.Item
                                name="shiftEnd"
                                label="Shift end"
                                dependencies={['shiftStart']}
                                rules={[
                                    { required: true, message: 'Pick an end time' },
                                    ({ getFieldValue }) => ({
                                        validator: (_, v?: Dayjs) => {
                                            const start: Dayjs | undefined = getFieldValue('shiftStart');
                                            if (!v || !start || v.isAfter(start)) return Promise.resolve();
                                            return Promise.reject(new Error('Must be after the start'));
                                        },
                                    }),
                                ]}
                            >
                                <TimePicker format="h:mm A" use12Hours minuteStep={5} className="w-full" allowClear={false} />
                            </Form.Item>
                        </Col>
                        <Col xs={12} md={6}>
                            <Form.Item
                                name="breakMinutes"
                                label="Break (minutes)"
                                rules={[{ required: true, message: 'Enter the break' }]}
                            >
                                <InputNumber min={0} max={180} step={5} className="w-full" />
                            </Form.Item>
                        </Col>
                        <Col xs={12} md={6}>
                            <Form.Item label="Working time">
                                <Text className="leading-8">
                                    {workMinutes !== undefined && workMinutes > 0
                                        ? formatDuration(workMinutes)
                                        : '—'}
                                </Text>
                            </Form.Item>
                        </Col>
                    </Row>
                    {/* PROTOTYPE-SETUP (Settings, Slice 3): no automatic check-out anywhere. */}
                    <Text type="secondary" className="block text-xs" data-day-rules-note>
                        A 9h shift includes the break. A check-in after shift start plus the grace period is a late mark. A day stays open until the
                        employee checks out, and they can’t check in again until they do.
                    </Text>
                    <Divider className="!my-4" />
                    <Text strong className="mb-2 block text-sm">
                        Day rules
                    </Text>
                    <Row gutter={[16, 0]}>
                        <Col xs={24} sm={8}>
                            <Form.Item
                                name="graceMinutes"
                                label="Grace period (minutes)"
                                extra="Checking in later than shift start plus this is Late."
                                rules={[{ required: true, message: 'Enter the grace period' }]}
                            >
                                <InputNumber min={0} max={120} className="w-full" disabled={mode === 'timesheet'} />
                            </Form.Item>
                        </Col>
                        <Col xs={24} sm={8}>
                            <Form.Item
                                name="halfDayHours"
                                label="Half-day threshold (hours)"
                                extra="Time at work under this is a Half day."
                                rules={[{ required: true, message: 'Enter the threshold' }]}
                            >
                                <InputNumber min={1} max={10} step={0.5} className="w-full" disabled={mode === 'timesheet'} />
                            </Form.Item>
                        </Col>
                    </Row>
                    {mode === 'timesheet' && (
                        <Text type="secondary" className="text-xs">
                            Grace period and half day apply to check-in, which is off in Timesheet
                            only mode.
                        </Text>
                    )}
                    <Divider className="!my-4" />
                    <Text strong className="mb-2 block text-sm">
                        Weekly off
                    </Text>
                    <Form.Item
                        name="weeklyOff"
                        className="!mb-1"
                        extra="All time worked on a weekly off or a holiday counts as overtime."
                    >
                        <Checkbox.Group options={WEEKDAY_OPTIONS} className="flex flex-wrap gap-y-2" />
                    </Form.Item>
                </Card>

                {/* PROTOTYPE-SETUP (Timesheet filing): how often employees file, and what a task entry asks for. */}
                <Card title="Timesheet filing" size="small">
                    {timesheetsOff ? (
                        <Text type="secondary">Timesheets are turned off in Attendance only mode.</Text>
                    ) : (
                        <Flex vertical gap={12}>
                            <Form.Item
                                name="frequency"
                                label="Filing frequency"
                                className="!mb-0"
                                extra="Changing it regroups draft timesheets into the new periods. Submitted, approved and sent-back ones keep their dates."
                            >
                                <Radio.Group options={FREQUENCY_OPTIONS} optionType="button" buttonStyle="solid" aria-label="Filing frequency" />
                            </Form.Item>
                            <div>
                                <Text className="mb-1.5 block text-sm">Task entry fields</Text>
                                <Text type="secondary" className="mb-2 block text-xs">
                                    The description is always asked for.
                                </Text>
                                <div className="grid max-w-xl grid-cols-2 gap-2 md:grid-cols-3">
                                    {(
                                        [
                                            ['fieldStart', 'Start time'],
                                            ['fieldEnd', 'End time'],
                                            ['fieldDuration', 'Duration'],
                                        ] as const
                                    ).map(([name, label]) => (
                                        <Flex key={name} align="center" gap={8}>
                                            <Form.Item name={name} valuePropName="checked" noStyle>
                                                <Switch size="small" aria-label={label} />
                                            </Form.Item>
                                            <Text>{label}</Text>
                                        </Flex>
                                    ))}
                                </div>
                            </div>
                            {fieldsError ? (
                                <Alert type="error" showIcon message={fieldsError} data-fields-error />
                            ) : (
                                <Text type="secondary" className="text-xs" data-fields-pattern>
                                    {patternText(Boolean(fieldStart), Boolean(fieldEnd), Boolean(fieldDuration))}
                                    {fieldStart && fieldEnd
                                        ? ' Overlapping entries and gaps over 5 minutes are flagged before an employee submits.'
                                        : ''}
                                </Text>
                            )}
                            <Divider className="!my-1" />
                            <Flex align="start" gap={12}>
                                <Form.Item name="approvalEnabled" valuePropName="checked" noStyle>
                                    <Switch aria-label="Timesheet approval" />
                                </Form.Item>
                                <Flex vertical gap={2} className="min-w-0">
                                    <Text strong>{approvalEnabled ? 'Approval is on' : 'Approval is off'}</Text>
                                    <Text type="secondary" className="text-xs">
                                        {approvalEnabled
                                            ? `${approvalLine} Employees can also submit once a period has started. Payroll for a month can't be processed until every timesheet in it is approved.`
                                            : "Timesheets are just recorded. Employees can edit them until payroll is processed, and payroll isn't blocked."}
                                    </Text>
                                </Flex>
                            </Flex>
                            {approvalEnabled && (
                                <Flex vertical gap={8} data-auto-submit>
                                    <Flex align="center" gap={8} wrap="wrap">
                                        <Text className="text-sm">{freq === 'WEEKLY' ? 'Submit every' : 'Submit at'}</Text>
                                        {freq === 'WEEKLY' && (
                                            <>
                                                <Form.Item name="submissionWeekday" noStyle>
                                                    <Select options={WEEKDAY_OPTIONS} className="!w-[140px]" aria-label="Auto-submit day" />
                                                </Form.Item>
                                                <Text className="text-sm">at</Text>
                                            </>
                                        )}
                                        <Form.Item
                                            name="submissionTime"
                                            noStyle
                                            getValueProps={(v?: string) => ({ value: v ? dayjs(v, HHMM) : undefined })}
                                            normalize={(d?: Dayjs | null) => (d ? d.format(HHMM) : '23:00')}
                                        >
                                            <TimePicker format="h:mm A" use12Hours minuteStep={15} allowClear={false} className="!w-[130px]" aria-label="Auto-submit time" />
                                        </Form.Item>
                                        <Button onClick={runAutoSubmit} loading={running}>
                                            Run auto-submit now (demo)
                                        </Button>
                                    </Flex>
                                    <Text type="secondary" className="text-xs">
                                        Auto-submit sends every draft timesheet and its attendance for approval at this time. Anything already sent is left alone.
                                    </Text>
                                </Flex>
                            )}
                        </Flex>
                    )}
                </Card>

                {/* PROTOTYPE-SETUP (Final batch, Slice 2): project codes — on / off, and the company's list. */}
                <Card title="Project codes" size="small">
                    {timesheetsOff ? (
                        <Text type="secondary">Timesheets are turned off in Attendance only mode.</Text>
                    ) : (
                        <Flex vertical gap={12}>
                            <Flex align="start" gap={12}>
                                <Form.Item name="fieldProjectCode" valuePropName="checked" noStyle>
                                    <Switch aria-label="Project codes" />
                                </Form.Item>
                                <Flex vertical gap={2} className="min-w-0">
                                    <Text strong>{fieldProjectCode ? 'Every entry needs a project code' : 'Project codes are off'}</Text>
                                    <Text type="secondary" className="text-xs">
                                        {fieldProjectCode
                                            ? 'Employees pick a code from this list (or type another: up to 20 letters, numbers, dots, dashes or slashes).'
                                            : 'Entries don’t ask for a project. Codes already on entries are kept.'}
                                    </Text>
                                </Flex>
                            </Flex>
                            {fieldProjectCode && (
                                <Form.Item name="projectCodes" className="!mb-0">
                                    <ProjectCodeList />
                                </Form.Item>
                            )}
                        </Flex>
                    )}
                </Card>


                    </>
                )}

                {/* PROTOTYPE-SETUP (Settings, Slice 3): overtime works in every mode. */}
                <Card title="Overtime" size="small" data-overtime-settings>
                    <Text type="secondary" className="mb-3 block text-xs">
                        Overtime is time beyond the shift length, whatever time someone checks in. Weekends and public holidays count in full. Leave and
                        holiday hours never count. Overtime is only created when the employee claims it.
                    </Text>
                    <Flex align="center" gap={8} wrap="wrap">
                        <Text className="text-sm">Suggest overtime from</Text>
                        <Form.Item name="overtimeMinimumMinutes" noStyle rules={[{ required: true, message: 'Enter the minimum' }]}>
                            <InputNumber min={0} max={600} step={5} className="!w-[90px]" aria-label="Suggest overtime from" />
                        </Form.Item>
                        <Text type="secondary" className="text-xs">
                            min extra
                        </Text>
                    </Flex>
                </Card>
                {/* PROTOTYPE-SETUP (Settings): the late check-in deduction is an attendance setting (moved from Leave →
                    Configuration). Only when check-in is tracked; hidden values stay saved. */}
                {hasCheckIn(mode ?? settings.mode) && (
                    <Card title="Late check-in deduction" size="small" data-late-deduction-settings>
                        <Text type="secondary" className="mb-3 block text-xs">
                            Deducted automatically for every check-in after the grace period. Reversed automatically if a correction is approved.
                        </Text>
                        <Flex align="center" gap={8} wrap="wrap">
                            <Text className="text-sm">Leave deducted per late check-in</Text>
                            <Form.Item name="lateDeductionDays" noStyle>
                                <InputNumber min={0} max={2} step={0.5} className="!w-[80px]" aria-label="Leave deducted per late check-in" />
                            </Form.Item>
                            <Text type="secondary" className="text-xs">
                                days (0 = off)
                            </Text>
                        </Flex>
                        <Form.Item name="lateOrder" noStyle>
                            <LateOrderField types={settings.leavePolicy.types} />
                        </Form.Item>
                    </Card>
                )}
                {approvals}
                    </>
                )}

                {section === 'leave' && approvals}

                {/* PROTOTYPE-SETUP (Leave policy settings): an endorsement step for longer leave, after level 1 and
                    before level 2, for leave and leave changes. */}
                {section === 'leave' && (
                    <Card
                        title={
                            <span className="inline-flex items-center">
                                Extra approval for longer leave
                                <InfoTip
                                    label="About extra approval"
                                    title="Longer leave gets an extra endorsement after level 1 and before level 2 (leave and leave changes). It waits in the endorser’s My team → Approvals and shows in the chain as “{name} (endorsement)”. Skipped when the endorser is the level 1 approver or the employee. Asking for an update or resubmitting starts again at level 1."
                                />
                            </span>
                        }
                        size="small"
                        data-endorsement-card
                    >
                        <Flex vertical gap={12}>
                            <Flex align="center" gap={8}>
                                <Form.Item name={['endorsement', 'enabled']} valuePropName="checked" noStyle>
                                    <Switch aria-label="Extra approval for longer leave" data-endorsement-on />
                                </Form.Item>
                                <Text className="text-sm">{endorsementOn ? 'On' : 'Off'}</Text>
                            </Flex>
                            {endorsementOn && (
                                <Flex vertical gap={10}>
                                    <Flex align="center" gap={8} wrap="wrap">
                                        <Text className="text-sm">When a request is longer than</Text>
                                        <Form.Item name={['endorsement', 'overDays']} noStyle>
                                            <InputNumber min={0} max={365} className="!w-[80px]" aria-label="Longer than (days)" data-endorsement-days />
                                        </Form.Item>
                                        <Text className="text-sm">days</Text>
                                    </Flex>
                                    <Flex align="center" gap={8} wrap="wrap">
                                        <Text className="inline-flex items-center text-sm">
                                            Endorsed by
                                            <InfoTip title="Department head = the person in the employee’s department whose own manager is outside it (usually the department manager)." label="About the endorser" />
                                        </Text>
                                        <Form.Item name={['endorsement', 'endorser']} noStyle>
                                            <Select
                                                className="min-w-[260px]"
                                                popupMatchSelectWidth={false}
                                                aria-label="Endorsed by"
                                                data-endorser
                                                options={[{ value: 'DEPT_HEAD', label: 'Department head (of the employee’s department)' }, peopleGroup(people)]}
                                            />
                                        </Form.Item>
                                    </Flex>
                                </Flex>
                            )}
                        </Flex>
                    </Card>
                )}

                {/* PROTOTYPE-SETUP (Leave email copies — notes pay:settings:leave:approvals): up to 4 people copied on
                    every leave approval email (every level, every trigger), as separate emails. Off keeps the choices. */}
                {section === 'leave' && (
                    <Card
                        title={
                            <span className="inline-flex items-center">
                                Also email these people
                                <InfoTip
                                    label="About email copies"
                                    title="Besides the approver at each level, up to 4 people can get a copy of every leave approval email (every level, every trigger), for example the HR head or a team lead. Each gets their own email, so no one sees the other recipients. They get the email only; they don’t approve anything."
                                />
                            </span>
                        }
                        size="small"
                        data-email-copy-card
                    >
                        <Flex vertical gap={12}>
                            <Flex align="center" gap={8}>
                                <Form.Item name={['emailCc', 'on']} valuePropName="checked" noStyle>
                                    <Switch aria-label="Also email these people" data-email-copy-on />
                                </Form.Item>
                                <Text className="text-sm">{ccOn ? 'On' : 'Off'}</Text>
                            </Flex>
                            {/* The dropdowns stay in the form when off (the choices are kept), hidden. */}
                            <div className={`grid grid-cols-1 gap-3 sm:grid-cols-2 ${ccOn ? '' : 'hidden'}`} data-email-copy-people>
                                {[0, 1, 2, 3].map(i => {
                                    const taken = (ccPeople ?? []).filter((v, j) => v && j !== i);
                                    const opt = (x: Person) => ({ value: String(x.id), label: `${x.name} · ${x.title}`, disabled: taken.includes(String(x.id)) });
                                    return (
                                        <Flex key={i} vertical gap={4}>
                                            <Text className="text-[13px] font-medium">Person {i + 1}</Text>
                                            <Form.Item name={['emailCc', 'people', i]} noStyle>
                                                <Select
                                                    aria-label={`Person ${i + 1}`}
                                                    popupMatchSelectWidth={false}
                                                    data-email-copy-person={i + 1}
                                                    options={[
                                                        { value: '', label: 'No one' },
                                                        { label: 'Managers', options: copyPeople.managers.map(opt) },
                                                        { label: 'HR and Admin', options: copyPeople.hrAdmin.map(opt) },
                                                    ]}
                                                />
                                            </Form.Item>
                                        </Flex>
                                    );
                                })}
                            </div>
                            <Text type="secondary" className="text-xs" data-email-copy-summary>
                                {(() => {
                                    if (!ccOn) return 'Off: only the approver at each level gets the email.';
                                    const all = [...copyPeople.managers, ...copyPeople.hrAdmin];
                                    const names = (ccPeople ?? []).filter(Boolean).map(id => all.find(x => String(x.id) === id)?.name ?? '');
                                    if (!names.length) return 'No one selected yet.';
                                    return `${names.length} ${names.length === 1 ? 'person gets' : 'people get'} a copy: ${names.join(', ')}.`;
                                })()}
                            </Text>
                        </Flex>
                    </Card>
                )}

                {section === 'reimbursements' && (
                    <>
                        <CategoriesCard />
                        <Card title="Claim window" size="small" data-claim-window>
                            <Text type="secondary" className="mb-3 block text-xs">
                                How long after spending someone can still claim it.
                            </Text>
                            <Flex align="center" gap={8} wrap="wrap">
                                <Text className="text-sm">Claims allowed up to</Text>
                                <Form.Item name={['reimbursements', 'claimWindowDays']} noStyle>
                                    <InputNumber min={1} max={365} className="!w-[80px]" aria-label="Claim window days" />
                                </Form.Item>
                                <Text type="secondary" className="text-xs">
                                    days after the expense
                                </Text>
                            </Flex>
                            <Text type="secondary" className="mt-2 block text-xs">
                                Approved claims are paid with the next payroll run.
                            </Text>
                        </Card>
                        {approvals}
                    </>
                )}

                <Flex justify="end" gap={8} wrap="wrap">
                    <Button onClick={() => form.setFieldsValue(toForm(settings))} disabled={saving}>
                        Discard changes
                    </Button>
                    <Button type="primary" htmlType="submit" loading={saving} disabled={Boolean(fieldsError) && !timesheetsOff}>
                        Save settings
                    </Button>
                </Flex>
            </Flex>
        </Form>
    );
};

export default AtsSettingsTab;
