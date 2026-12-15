// PROTOTYPE-SETUP (Timesheet module): Payroll settings → Timesheet → Project codes — a page opened with "View project
// codes" in the Timesheet tab (not a tab of its own; shown whether codes are on or off), with "‹ Back to Timesheet
// settings". Header (title, + Add project, state chips, "Change in Timesheet settings"), a grey banner while codes are
// off, four tiles, the projects table (search, Show Active / Archived / All; Code · Project · Sub codes · Used in ·
// Status · Action) with an expandable sub code table, the Add / Edit project modal (the code can't change once it
// exists), the non-project codes table and the change log. Every change saves straight away. Rules (unique codes,
// removal only while unused, usage counts, search, tiles): src/prototype/rules/timesheetProjects.ts.
import { useCallback, useEffect, useState } from 'react';

import { Alert, Button, Card, Flex, Input, Modal, Segmented, Skeleton, Table, Tooltip, Typography } from 'antd';

import StatusTag from '@src/components/peko/StatusTag';
import { useAppDispatch } from '@src/hooks/store';
import { useDevPage } from '@src/prototype/devNotes/devPage';
import { PROJECT_MESSAGES, type ProjectShow, filterProjects, projectStats, usedText } from '@src/prototype/rules/timesheetProjects';
import { showToast } from '@src/slices/apiSlice';

import { CardTitle, SettingsLogCard } from './settingsUi';
import { addNonProjectCode, addProjectCode, addSubProject, changeProjectCode, getProjects, removeNonProjectCode, removeProjectCode, removeSubProject } from '../../api';
import type { ProjectsView } from '../../types';
import { usePayrollScope } from '../usePayrollAts';

const { Text, Title } = Typography;

type Row = ProjectsView['projects'][number];
type Pair = { code: string; name: string };
const EMPTY: Pair = { code: '', name: '' };

/** "3 entries" / "Not used" (muted). */
const Used = ({ n }: { n: number }) => (n ? <span>{usedText(n)}</span> : <Text type="secondary">{usedText(0)}</Text>);

/** Code + name inputs + button in a table row's cells (the add rows), with the error next to the button. */
const addCells = (p: {
    value: Pair;
    onChange: (v: Pair) => void;
    onAdd: () => void;
    codeLabel: string;
    nameLabel: string;
    codeHint: string;
    nameHint: string;
    button: string;
    error: string;
}) => ({
    code: <Input value={p.value.code} placeholder={p.codeHint} aria-label={p.codeLabel} onChange={e => p.onChange({ ...p.value, code: e.target.value })} />,
    name: <Input value={p.value.name} placeholder={p.nameHint} aria-label={p.nameLabel} onChange={e => p.onChange({ ...p.value, name: e.target.value })} onPressEnter={p.onAdd} />,
    action: (
        <Flex align="center" gap={8} wrap="wrap">
            <Button onClick={p.onAdd}>{p.button}</Button>
            {p.error && (
                <Text type="danger" className="text-xs" role="alert">
                    {p.error}
                </Text>
            )}
        </Flex>
    ),
});

const Tile = ({ label, value, note }: { label: string; value: number; note?: string }) => (
    <Card size="small" className="min-w-0 flex-1 basis-[160px]">
        <Text type="secondary" className="block text-xs">
            {label}
        </Text>
        <Text className="block text-xl font-medium">{value}</Text>
        {note && <Text className="block text-xs italic text-[var(--peko-muted)]">{note}</Text>}
    </Card>
);

type ProjectModal = { mode: 'add' | 'edit'; code: string; name: string } | null;

/** `onChange`: the lists after each load or change (the Timesheet tab's active-project count follows). */
const ProjectCodesPage = ({ onBack, onChange }: { onBack: () => void; onChange?: (view: ProjectsView) => void }) => {
    useDevPage('pay:settings:proj');
    const dispatch = useAppDispatch();
    const scope = usePayrollScope();
    const [view, setView] = useState<ProjectsView | null>(null);
    const [q, setQ] = useState('');
    const [show, setShow] = useState<ProjectShow>('active');
    const [open, setOpen] = useState<string | null>(null);
    const [modal, setModal] = useState<ProjectModal>(null);
    const [modalErr, setModalErr] = useState('');
    const [subForm, setSubForm] = useState<Pair>(EMPTY);
    const [subErr, setSubErr] = useState('');
    const [npForm, setNpForm] = useState<Pair>(EMPTY);
    const [npErr, setNpErr] = useState('');
    const [logKey, setLogKey] = useState(0);

    const load = useCallback(async () => {
        const res = await getProjects(scope);
        if (res) {
            setView(res);
            onChange?.(res);
        }
    }, [scope]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => {
        load();
    }, [load]);

    /** Runs a change: the new lists, the log, a toast. Refusals come back as the server's message (a toast). */
    const run = async (p: Promise<ProjectsView | false>, done?: string) => {
        const res = await p;
        if (!res) return false;
        setView(res);
        onChange?.(res);
        setLogKey(k => k + 1);
        if (done) dispatch(showToast({ variant: 'success', description: done }));
        return true;
    };

    if (!view) return <Skeleton active />;

    const has = (v: Pair) => v.code.trim() && v.name.trim();
    const taken = (code: string) => view.projects.some(p => p.code === code) || view.nonProj.some(x => x.code === code);
    const stats = projectStats(view.projects, view.nonProj);
    const rows = filterProjects(view.projects, q, show);

    const saveModal = async () => {
        if (!modal) return;
        const code = modal.code.trim().toUpperCase();
        const name = modal.name.trim();
        if (!code || !name) {
            setModalErr(PROJECT_MESSAGES.need);
            return;
        }
        if (modal.mode === 'add') {
            if (taken(code)) {
                setModalErr(PROJECT_MESSAGES.used);
                return;
            }
            if (await run(addProjectCode(scope, { code, name }), `Project ${code} added`)) {
                setModal(null);
                setOpen(code);
                setShow(s => (s === 'archived' ? 'active' : s));
            }
            return;
        }
        if (await run(changeProjectCode(scope, { code, name }), `${code} updated`)) setModal(null);
    };
    const addSub = async (p: Row) => {
        const code = subForm.code.trim().toUpperCase();
        if (!has(subForm)) return setSubErr(PROJECT_MESSAGES.need);
        if (p.subs.some(x => x.code === code)) return setSubErr(PROJECT_MESSAGES.subUsed);
        if (await run(addSubProject(scope, { project: p.code, code, name: subForm.name.trim() }), `Sub code ${code} added to ${p.code}`)) setSubForm(EMPTY);
        return undefined;
    };
    const addNp = async () => {
        const code = npForm.code.trim().toUpperCase();
        if (!has(npForm)) return setNpErr(PROJECT_MESSAGES.need);
        if (taken(code)) return setNpErr(PROJECT_MESSAGES.nonProjUsed);
        if (await run(addNonProjectCode(scope, { code, name: npForm.name.trim() }), `Code ${code} added`)) setNpForm(EMPTY);
        return undefined;
    };

    const subTable = (p: Row) => {
        const add = addCells({
            value: subForm,
            onChange: v => {
                setSubForm(v);
                setSubErr('');
            },
            onAdd: () => addSub(p),
            codeLabel: 'New sub code',
            nameLabel: 'New sub code name',
            codeHint: '00001',
            nameHint: 'Product management',
            button: 'Add sub code',
            error: subErr,
        });
        type SubRow = Row['subs'][number] | { code: '__add'; name: ''; uses: 0 };
        return (
            <Flex vertical gap={8} className="py-1" data-sub-panel={p.code}>
                <Text type="secondary" className="text-xs">
                    Sub codes of{' '}
                    <Text strong className="text-xs">
                        {p.code} · {p.name}
                    </Text>
                    . A sub code can be used again under another project.
                    {view.subOn ? '' : ' Sub codes are off in Timesheet settings, so employees don’t see these yet.'}
                </Text>
                <Table<SubRow>
                    size="small"
                    rowKey="code"
                    pagination={false}
                    dataSource={[...p.subs, { code: '__add', name: '', uses: 0 }]}
                    columns={[
                        { title: 'Sub code', key: 'code', render: (_, x) => (x.code === '__add' ? add.code : <Text className="font-medium">{x.code}</Text>) },
                        { title: 'Name', key: 'name', render: (_, x) => (x.code === '__add' ? add.name : x.name) },
                        { title: 'Used in', key: 'uses', render: (_, x) => (x.code === '__add' ? null : <Used n={x.uses} />) },
                        {
                            title: 'Action',
                            key: 'action',
                            render: (_, x) => {
                                if (x.code === '__add') return add.action;
                                if (x.uses) return <Text type="secondary">In use</Text>;
                                return (
                                    <Button size="small" type="text" danger aria-label={`Remove ${x.code}`} onClick={() => run(removeSubProject(scope, p.code, x.code), `${x.code} removed`)}>
                                        Remove
                                    </Button>
                                );
                            },
                        },
                    ]}
                    locale={{ emptyText: 'No sub codes yet.' }}
                />
            </Flex>
        );
    };

    const npAdd = addCells({
        value: npForm,
        onChange: v => {
            setNpForm(v);
            setNpErr('');
        },
        onAdd: addNp,
        codeLabel: 'New non-project code',
        nameLabel: 'New non-project name',
        codeHint: 'MEET',
        nameHint: 'Internal meetings',
        button: 'Add code',
        error: npErr,
    });
    type NpRow = ProjectsView['nonProj'][number];
    let empty = 'No projects yet. Use + Add project.';
    if (q.trim()) empty = `No projects match “${q.trim()}”.`;
    else if (show === 'archived') empty = 'No archived projects.';

    return (
        <Flex vertical gap={16} className="w-full min-w-0" data-project-codes-page>
            <Flex vertical gap={8}>
                <Button type="link" className="self-start !px-0" onClick={onBack}>
                    ‹ Back to Timesheet settings
                </Button>
                <Flex align="end" gap={12} wrap="wrap">
                    <Flex vertical className="min-w-[240px] flex-1">
                        <Title level={4} className="!m-0">
                            Project codes
                        </Title>
                        <Text type="secondary" className="text-sm">
                            Codes employees tag their timesheet entries with. Project codes are unique; each project can have its own sub codes.
                        </Text>
                    </Flex>
                    <Button
                        type="primary"
                        onClick={() => {
                            setModal({ mode: 'add', code: '', name: '' });
                            setModalErr('');
                        }}
                    >
                        + Add project
                    </Button>
                </Flex>
                <Flex align="center" gap={6} wrap="wrap" data-state-chips>
                    <StatusTag color={view.projectsOn ? 'success' : 'default'} className="!m-0">
                        Project codes {view.projectsOn ? 'on' : 'off'}
                    </StatusTag>
                    {view.projectsOn && (
                        <>
                            <StatusTag className="!m-0">{view.projReq === 'required' ? 'Required on every entry' : 'Optional'}</StatusTag>
                            <StatusTag className="!m-0">Sub codes {view.subOn ? 'on' : 'off'}</StatusTag>
                        </>
                    )}
                    <Button type="link" size="small" onClick={onBack}>
                        Change in Timesheet settings
                    </Button>
                </Flex>
            </Flex>

            {!view.projectsOn && (
                <Alert
                    type="info"
                    className="!border-[var(--peko-border)] !bg-[var(--peko-subtle)]"
                    message="Project codes are off, so employees don’t see these codes yet. You can set them up now and turn them on in Timesheet settings when you’re ready."
                    data-codes-off
                />
            )}

            <Flex gap={12} wrap="wrap" data-tiles>
                <Tile label="Active projects" value={stats.active} />
                <Tile label="Sub codes" value={stats.subs} note={view.subOn ? undefined : 'Off for employees'} />
                <Tile label="Non-project codes" value={stats.nonProj} />
                <Tile label="Archived" value={stats.archived} />
            </Flex>

            <Card size="small">
                <Flex vertical gap={12}>
                    <Flex align="center" gap={12} wrap="wrap">
                        <Input.Search allowClear className="!max-w-[300px]" placeholder="Search code, project or sub code" aria-label="Search projects" value={q} onChange={e => setQ(e.target.value)} />
                        <span className="flex-1" />
                        <Segmented<ProjectShow>
                            aria-label="Show"
                            value={show}
                            onChange={setShow}
                            options={[
                                { value: 'active', label: `Active (${stats.active})` },
                                { value: 'archived', label: `Archived (${stats.archived})` },
                                { value: 'all', label: `All (${stats.all})` },
                            ]}
                        />
                    </Flex>
                    <Table<Row>
                        size="small"
                        rowKey="code"
                        pagination={false}
                        dataSource={rows}
                        locale={{ emptyText: empty }}
                        scroll={{ x: 'max-content' }}
                        expandable={{ expandedRowKeys: open ? [open] : [], expandedRowRender: subTable, showExpandColumn: false }}
                        columns={[
                            { title: 'Code', dataIndex: 'code', render: c => <Text className="font-medium">{c}</Text> },
                            { title: 'Project', dataIndex: 'name', render: n => <Text className="font-medium">{n}</Text> },
                            {
                                title: 'Sub codes',
                                key: 'subs',
                                render: (_, p) =>
                                    p.subs.length ? (
                                        <Flex gap={4} wrap="wrap" align="center">
                                            {p.subs.slice(0, 3).map(x => (
                                                <Tooltip key={x.code} title={x.name}>
                                                    <span>
                                                        <StatusTag color="blue" className="!m-0">
                                                            {x.code}
                                                        </StatusTag>
                                                    </span>
                                                </Tooltip>
                                            ))}
                                            {p.subs.length > 3 && <Text type="secondary" className="text-xs">+{p.subs.length - 3}</Text>}
                                        </Flex>
                                    ) : (
                                        <Text type="secondary" className="text-xs">
                                            None
                                        </Text>
                                    ),
                            },
                            { title: 'Used in', key: 'uses', render: (_, p) => <Used n={p.uses} /> },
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
                                title: 'Action',
                                key: 'action',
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
                                            {open === p.code ? 'Hide sub codes' : `Sub codes (${p.subs.length})`}
                                        </Button>
                                        <Button
                                            size="small"
                                            type="text"
                                            onClick={() => {
                                                setModal({ mode: 'edit', code: p.code, name: p.name });
                                                setModalErr('');
                                            }}
                                        >
                                            Edit
                                        </Button>
                                        <Button size="small" type="text" onClick={() => run(changeProjectCode(scope, { code: p.code, archived: !p.archived }), `${p.code} ${p.archived ? 'restored' : 'archived'}`)}>
                                            {p.archived ? 'Restore' : 'Archive'}
                                        </Button>
                                        {!p.uses && (
                                            <Button size="small" type="text" danger onClick={() => run(removeProjectCode(scope, p.code), `${p.code} removed`)}>
                                                Remove
                                            </Button>
                                        )}
                                    </Flex>
                                ),
                            },
                        ]}
                    />
                </Flex>
            </Card>

            <Card
                size="small"
                title={<CardTitle title="Non-project codes" tip="For time that isn’t on a project, like a lunch break, admin work or training." />}
                extra={
                    <Text type="secondary" className="text-xs">
                        Shown under “Non-project” in the project dropdown.
                    </Text>
                }
                data-non-project
            >
                <Table<NpRow | { code: '__add'; name: ''; uses: 0 }>
                    size="small"
                    rowKey="code"
                    pagination={false}
                    dataSource={[...view.nonProj, { code: '__add', name: '', uses: 0 }]}
                    columns={[
                        { title: 'Code', key: 'code', render: (_, x) => (x.code === '__add' ? npAdd.code : <Text className="font-medium">{x.code}</Text>) },
                        { title: 'Name', key: 'name', render: (_, x) => (x.code === '__add' ? npAdd.name : x.name) },
                        { title: 'Used in', key: 'uses', render: (_, x) => (x.code === '__add' ? null : <Used n={x.uses} />) },
                        {
                            title: 'Action',
                            key: 'action',
                            render: (_, x) => {
                                if (x.code === '__add') return npAdd.action;
                                if (x.code === 'BREAK') return <Text type="secondary">Built in</Text>;
                                if (x.uses) return <Text type="secondary">In use</Text>;
                                return (
                                    <Button size="small" type="text" danger aria-label={`Remove ${x.code}`} onClick={() => run(removeNonProjectCode(scope, x.code), `${x.code} removed`)}>
                                        Remove
                                    </Button>
                                );
                            },
                        },
                    ]}
                />
            </Card>

            <SettingsLogCard tab="proj" refreshKey={logKey} />

            <Modal
                open={Boolean(modal)}
                title={modal?.mode === 'edit' ? `Edit ${modal.code}` : 'Add project'}
                okText={modal?.mode === 'edit' ? 'Save' : 'Add project'}
                onOk={saveModal}
                onCancel={() => setModal(null)}
                destroyOnHidden
            >
                {modal && (
                    <>
                        <Flex vertical gap={4} className="mb-3">
                            <Text className="text-sm font-medium">Project code</Text>
                            <Input
                                aria-label="Project code"
                                placeholder="12301"
                                disabled={modal.mode === 'edit'}
                                value={modal.code}
                                onChange={e => {
                                    setModal({ ...modal, code: e.target.value });
                                    setModalErr('');
                                }}
                            />
                            <Text type="secondary" className="text-xs">
                                {modal.mode === 'edit' ? 'The code can’t change once it exists, because entries use it.' : 'Must be unique. Letters and numbers, e.g. 12301.'}
                            </Text>
                        </Flex>
                        <Flex vertical gap={4}>
                            <Text className="text-sm font-medium">Project name</Text>
                            <Input
                                aria-label="Project name"
                                placeholder="Project Peko"
                                autoFocus
                                value={modal.name}
                                onChange={e => {
                                    setModal({ ...modal, name: e.target.value });
                                    setModalErr('');
                                }}
                                onPressEnter={saveModal}
                            />
                        </Flex>
                        {modal.mode === 'add' && (
                            <Text type="secondary" className="mt-3 block text-xs">
                                Add sub codes after saving, from the project’s Sub codes button.
                            </Text>
                        )}
                        {modalErr && (
                            <Text type="danger" className="mt-2 block text-xs" role="alert">
                                {modalErr}
                            </Text>
                        )}
                    </>
                )}
            </Modal>
        </Flex>
    );
};

export default ProjectCodesPage;
