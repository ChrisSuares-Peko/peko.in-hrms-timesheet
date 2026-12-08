// PROTOTYPE-SETUP (Attendance module: Payroll settings → Attendance → Attendance deductions): "Order of leave
// deductions" — a numbered list of leave types with ↑ / ↓ and Remove (at least one stays) and "+ Add a leave type".
// A deduction taken as leave comes from the first type with enough balance, then the next.
import { Button, Flex, Select, Typography } from 'antd';

import { addToOrder, addableToOrder, moveInOrder, removeFromOrder } from '@src/prototype/rules/attendanceSettings';

import { CardTitle } from './settingsUi';
import type { LeaveTypeConfig } from '../../types';

const { Text } = Typography;

export const LeaveOrderList = ({ value, onChange, types }: { value: string[]; onChange: (next: string[]) => void; types: LeaveTypeConfig[] }) => {
    const nameOf = (id: string) => types.find(t => t.id === id)?.name ?? id;
    const addable = addableToOrder(value, types);
    return (
        <Flex vertical gap={6} data-leave-order>
            <Text className="text-[13px] font-medium">
                <CardTitle
                    title="Order of leave deductions"
                    tip="Deductions taken as leave come from the first leave type that has enough balance, then the next. Anything left after the last one follows “When that leave runs out”."
                />
            </Text>
            <ol className="m-0 flex list-none flex-col gap-1 p-0">
                {value.map((id, i) => (
                    <li key={id} className="flex items-center gap-2 rounded-md border border-solid border-gray-200 px-2 py-1" style={{ maxWidth: 420 }}>
                        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-gray-100 text-xs font-medium">{i + 1}</span>
                        <Text className="flex-1 text-sm">{nameOf(id)}</Text>
                        <Button size="small" type="text" aria-label={`Move ${nameOf(id)} up`} disabled={i === 0} onClick={() => onChange(moveInOrder(value, i, -1))}>
                            ↑
                        </Button>
                        <Button size="small" type="text" aria-label={`Move ${nameOf(id)} down`} disabled={i === value.length - 1} onClick={() => onChange(moveInOrder(value, i, 1))}>
                            ↓
                        </Button>
                        <Button size="small" type="text" danger aria-label={`Remove ${nameOf(id)}`} disabled={value.length === 1} onClick={() => onChange(removeFromOrder(value, i))}>
                            Remove
                        </Button>
                    </li>
                ))}
            </ol>
            {addable.length > 0 && (
                <Select
                    value={null}
                    placeholder="+ Add a leave type"
                    onChange={(v: string) => onChange(addToOrder(value, v))}
                    options={addable.map(t => ({ value: t.id, label: t.name }))}
                    className="!w-[200px]"
                    aria-label="Add a leave type"
                />
            )}
        </Flex>
    );
};
