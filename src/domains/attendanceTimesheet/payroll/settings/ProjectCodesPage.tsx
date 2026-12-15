// PROTOTYPE-SETUP (Timesheet module): Payroll settings → Projects (shown next to Timesheet while project codes are on).
// Projects table (Code · Project, editable · Sub-projects · Status · Sub-projects / Archive or Restore / Remove while
// unused) with "Show archived", the sub-project panel (chips + add row), Add project, Non-project codes and the change
// log. Every change saves straight away. Rules: src/prototype/rules/timesheetProjects.ts.
import { useCallback, useEffect, useState } from 'react';

import { Button, Card, Checkbox, Empty, Flex, Input, Skeleton, Table, Tag, Typography } from 'antd';

import StatusTag from '@src/components/peko/StatusTag';
import { useAppDispatch } from '@src/hooks/store';
import { useDevPage } from '@src/prototype/devNotes/devPage';
import { showToast } from '@src/slices/apiSlice';

import { CardTitle, SettingsLogCard } from './settingsUi';
import { addNonProjectCode, addProjectCode, addSubProject, changeProjectCode, getProjects, removeNonProjectCode, removeProjectCode, removeSubProject } from '../../api';
import type { ProjectsView } from '../../types';
import { usePayrollScope } from '../usePayrollAts';

const { Text } = Typography;

type Row = ProjectsView['projects'][number];
type Pair = { code: string; name: string };
const EMPTY: Pair = { code: '', name: '' };

/** Code + name + button, with the error next to it (the prototype's add rows). */
const AddRow = ({
    codeLabel,
    nameLabel,
    codeHint,
    nameHint,
    button,
    primary,
    error,
    value,
    onChange,
    onAdd,
    data,
}: {
    codeLabel: string;
    nameLabel: string;
    codeHint: string;
    nameHint: string;
    button: string;
    primary?: boolean;
    error: string;
    value: Pair;
    onChange: (v: Pair) => void;
    onAdd: () => void;
    data: string;
}) => (
    <Flex align="end" gap={8} wrap="wrap" data-add-row={data}>
        <Flex vertical gap={4} className="w-[140px]">
            <Text className="text-xs font-medium">{codeLabel}</Text>
            <Input value={value.code} placeholder={codeHint} onChange={e => onChange({ ...value, code: e.target.value })} aria-label={codeLabel} />
        </Flex>
        <Flex vertical gap={4} className="w-[240px]">
            <Text className="text-xs font-medium">{nameLabel}</Text>
            <Input value={value.name} placeholder={nameHint} onChange={e => onChange({ ...value, name: e.target.value })} onPressEnter={onAdd} aria-label={nameLabel} />
        </Flex>
        <Button type={primary ? 'primary' : 'default'} onClick={onAdd}>
            {button}
        </Button>
        {error && (
            <Text type="danger" className="text-xs" role="alert">
                {error}
            </Text>
        )}
    </Flex>
);

/** The project's name, saved when the field is left (or on Enter). */
const NameCell = ({ row, onSave }: { row: Row; onSave: (name: string) => void }) => {
    const [v, setV] = useState(row.name);
    useEffect(() => setV(row.name), [row.name]);
    const commit = () => {
        if (v.trim() && v.trim() !== row.name) onSave(v.trim());
        else setV(row.name);
    };
    return <Input className="!max-w-[260px]" value={v} onChange={e => setV(e.target.value)} onBlur={commit} onPressEnter={commit} aria-label={`Name of ${row.code}`} />;
};

const ProjectsSettingsTab = () => {
    useDevPage('pay:settings:proj');
    const dispatch = useAppDispatch();
    const scope = usePayrollScope();
    const [view, setView] = useState<ProjectsView | null>(null);
    const [open, setOpen] = useState<string | null>(null);
    const [showArchived, setShowArchived] = useState(false);
    const [form, setForm] = useState<Pair>(EMPTY);
    const [err, setErr] = useState('');
    const [subForm, setSubForm] = useState<Pair>(EMPTY);
    const [subErr, setSubErr] = useState('');
    const [npForm, setNpForm] = useState<Pair>(EMPTY);
    const [npErr, setNpErr] = useState('');
    const [logKey, setLogKey] = useState(0);

    const load = useCallback(async () => {
        const res = await getProjects(scope);
        if (res) {
            setView(res);
            setOpen(o => o ?? res.projects[0]?.code ?? null);
        }
    }, [scope]);
    useEffect(() => {
        load();
    }, [load]);

    /** Runs a change: the new lists, the log, a toast; a refusal shows next to the add row it came from. */
    const run = async (p: Promise<ProjectsView | false>, done?: string) => {
        const res = await p;
        if (!res) return false;
        setView(res);
        setLogKey(k => k + 1);
        if (done) dispatch(showToast({ variant: 'success', description: done }));
        return true;
    };
    const has = (v: Pair) => v.code.trim() && v.name.trim();
    const taken = (code: string) => Boolean(view && (view.projects.some(p => p.code === code) || view.nonProj.some(x => x.code === code)));

    if (!view) return <Skeleton active />;
    if (!view.projectsOn) {
        return (
            <Card>
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Project codes are off. Turn them on in Payroll settings → Timesheet → Project codes." />
            </Card>
        );
    }

    const addProject = async () => {
        const code = form.code.trim().toUpperCase();
        if (!has(form)) return setErr('Add a code and a name.');
        if (taken(code)) return setErr('That code is already used. Project codes have to be unique.');
        if (await run(addProjectCode(scope, { code, name: form.name.trim() }), `Project ${code} added`)) {
            setForm(EMPTY);
            setOpen(code);
        }
        return undefined;
    };
    const addSub = async (p: Row) => {
        const code = subForm.code.trim().toUpperCase();
        if (!has(subForm)) return setSubErr('Add a code and a name.');
        if (p.subs.some(x => x.code === code)) return setSubErr('This project already has that sub-project code.');
        if (await run(addSubProject(scope, { project: p.code, code, name: subForm.name.trim() }), `Sub-project ${code} added to ${p.code}`)) setSubForm(EMPTY);
        return undefined;
    };
    const addNp = async () => {
        const code = npForm.code.trim().toUpperCase();
        if (!has(npForm)) return setNpErr('Add a code and a name.');
        if (taken(code)) return setNpErr('That code is already used.');
        if (await run(addNonProjectCode(scope, { code, name: npForm.name.trim() }))) setNpForm(EMPTY);
        return undefined;
    };

    const rows = view.projects.filter(p => showArchived || !p.archived);
    const subPanel = (p: Row) => (
        <Flex vertical gap={10} className="py-1" data-sub-panel={p.code}>
            <Text type="secondary" className="text-xs">
                Sub-projects of{' '}
                <Text strong className="text-xs">
                    {p.code} · {p.name}
                </Text>
                {view.subOn ? '' : '. Sub-project codes are off, so employees don’t see these yet.'}
            </Text>
            {p.subs.length ? (
                <Flex gap={6} wrap="wrap">
                    {p.subs.map(x => (
                        <Tag key={x.code} color="blue" closable onClose={e => {
                                e.preventDefault();
                                run(removeSubProject(scope, p.code, x.code));
                            }} closeIcon={<span aria-label={`Remove ${x.code}`}>✕</span>}>
                            {x.code} · {x.name}
                        </Tag>
                    ))}
                </Flex>
            ) : (
                <Text type="secondary" className="text-xs">
                    No sub-projects yet.
                </Text>
            )}
            <AddRow
                data="sub"
                codeLabel="Code"
                nameLabel="Sub-project"
                codeHint="00001"
                nameHint="Product management"
                button="Add sub-project"
                error={subErr}
                value={subForm}
                onChange={v => {
                    setSubForm(v);
                    setSubErr('');
                }}
                onAdd={() => addSub(p)}
            />
        </Flex>
    );

    return (
        <Flex vertical gap={16} className="w-full min-w-0" data-projects-settings>
            <Card
                size="small"
                title={
                    <CardTitle
                        title="Projects"
                        tip="Project codes must be unique. Each project can have its own sub-projects; the same sub-project code can be used under different projects. Archive a project to stop new entries on it; entries that already use it keep it."
                    />
                }
                extra={
                    <Checkbox checked={showArchived} onChange={e => setShowArchived(e.target.checked)}>
                        Show archived
                    </Checkbox>
                }
            >
                <Flex vertical gap={12}>
                    <Table<Row>
                        size="small"
                        rowKey="code"
                        pagination={false}
                        dataSource={rows}
                        locale={{ emptyText: 'No projects yet.' }}
                        scroll={{ x: 'max-content' }}
                        expandable={{
                            expandedRowKeys: open ? [open] : [],
                            expandedRowRender: subPanel,
                            showExpandColumn: false,
                        }}
                        columns={[
                            { title: 'Code', dataIndex: 'code', render: c => <Text className="font-medium">{c}</Text> },
                            { title: 'Project', key: 'name', render: (_, p) => <NameCell row={p} onSave={name => run(changeProjectCode(scope, { code: p.code, name }))} /> },
                            {
                                title: 'Sub-projects',
                                key: 'subs',
                                render: (_, p) =>
                                    view.subOn ? (
                                        `${p.subs.length} sub-project${p.subs.length === 1 ? '' : 's'}`
                                    ) : (
                                        <Text type="secondary" className="text-xs">
                                            {p.subs.length} (sub-project codes are off)
                                        </Text>
                                    ),
                            },
                            {
                                title: 'Status',
                                key: 'status',
                                render: (_, p) => (
                                    <StatusTag color={p.archived ? 'default' : 'success'} className="!m-0">
                                        {p.archived ? 'Archived' : 'Active'}
                                    </StatusTag>
                                ),
                            },
                            {
                                title: '',
                                key: 'actions',
                                render: (_, p) => (
                                    <Flex gap={4} className="whitespace-nowrap">
                                        <Button
                                            size="small"
                                            aria-expanded={open === p.code}
                                            onClick={() => {
                                                setOpen(open === p.code ? null : p.code);
                                                setSubErr('');
                                                setSubForm(EMPTY);
                                            }}
                                        >
                                            {open === p.code ? 'Close' : 'Sub-projects'}
                                        </Button>
                                        <Button size="small" type="text" onClick={() => run(changeProjectCode(scope, { code: p.code, archived: !p.archived }), `${p.code} ${p.archived ? 'restored' : 'archived'}`)}>
                                            {p.archived ? 'Restore' : 'Archive'}
                                        </Button>
                                        {!p.inUse && (
                                            <Button size="small" type="text" danger onClick={() => run(removeProjectCode(scope, p.code), `${p.code} removed`)}>
                                                Remove
                                            </Button>
                                        )}
                                    </Flex>
                                ),
                            },
                        ]}
                    />
                    <div className="border-t border-[var(--peko-border)] pt-3">
                        <AddRow
                            data="project"
                            codeLabel="Project code"
                            nameLabel="Project name"
                            codeHint="12301"
                            nameHint="Project Peko"
                            button="Add project"
                            primary
                            error={err}
                            value={form}
                            onChange={v => {
                                setForm(v);
                                setErr('');
                            }}
                            onAdd={addProject}
                        />
                    </div>
                </Flex>
            </Card>

            <Card size="small" title={<CardTitle title="Non-project codes" tip="For time that isn’t on a project, like a lunch break, admin work or training." />} data-non-project>
                <Flex vertical gap={12}>
                    <Flex gap={6} wrap="wrap">
                        {view.nonProj.map(x => (
                            <Tag
                                key={x.code}
                                closable={x.code !== 'BREAK'}
                                onClose={e => {
                                    e.preventDefault();
                                    run(removeNonProjectCode(scope, x.code));
                                }}
                                closeIcon={<span aria-label={`Remove ${x.code}`}>✕</span>}
                            >
                                {x.code} · {x.name}
                            </Tag>
                        ))}
                    </Flex>
                    <AddRow
                        data="non-project"
                        codeLabel="Code"
                        nameLabel="Name"
                        codeHint="MEET"
                        nameHint="Internal meetings"
                        button="Add code"
                        error={npErr}
                        value={npForm}
                        onChange={v => {
                            setNpForm(v);
                            setNpErr('');
                        }}
                        onAdd={addNp}
                    />
                </Flex>
            </Card>

            <SettingsLogCard tab="proj" refreshKey={logKey} />
        </Flex>
    );
};

export default ProjectsSettingsTab;
