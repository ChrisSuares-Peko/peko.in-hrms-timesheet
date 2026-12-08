// PROTOTYPE-SETUP (Attendance module): reusable multi-select dropdown — a button "{label}: All (n)" / "{label}: Late,
// Absent" / "{label}: 3 selected" opening a list of checkboxes with counts, Clear and Done. Picked options also show
// as removable chips next to the button (optional). Rules: src/prototype/rules/multiSelect.ts.
import { type ReactNode, useState } from 'react';

import { DownOutlined } from '@ant-design/icons';
import { Button, Checkbox, Flex, Popover, Tag } from 'antd';

import { multiSelectText, togglePicked } from '@src/prototype/rules/multiSelect';

export interface MultiSelectOption {
    key: string;
    label: string;
    count?: number;
}

interface Props {
    label: string;
    options: MultiSelectOption[];
    value: string[];
    onChange: (next: string[]) => void;
    /** The count shown with "All". */
    total: number;
    /** Show the picked options as removable chips next to the button. */
    chips?: boolean;
    /** Shown after the chips, e.g. "5 of 21 employees". */
    extra?: ReactNode;
}

const MultiSelect = ({ label, options, value, onChange, total, chips = true, extra }: Props) => {
    const [open, setOpen] = useState(false);
    const order = options.map(o => o.key);
    const labelOf = (k: string) => options.find(o => o.key === k)?.label ?? k;
    const list = (
        <Flex vertical gap={4} className="min-w-[220px]" data-multi-select-list>
            <Checkbox checked={!value.length} onChange={() => onChange([])}>
                All ({total})
            </Checkbox>
            {options.map(o => (
                <Checkbox key={o.key} checked={value.includes(o.key)} onChange={() => onChange(togglePicked(value, o.key, order))}>
                    {o.label}
                    {o.count === undefined ? '' : ` (${o.count})`}
                </Checkbox>
            ))}
            <Flex justify="space-between" className="mt-2 border-0 border-t border-solid border-gray-100 pt-2">
                <Button size="small" type="link" className="!px-0" disabled={!value.length} onClick={() => onChange([])}>
                    Clear
                </Button>
                <Button size="small" type="primary" onClick={() => setOpen(false)}>
                    Done
                </Button>
            </Flex>
        </Flex>
    );
    return (
        <Flex gap={6} align="center" wrap="wrap" data-multi-select>
            <Popover open={open} onOpenChange={setOpen} trigger="click" placement="bottomLeft" content={list} arrow={false}>
                <Button aria-haspopup="listbox" aria-expanded={open}>
                    {multiSelectText(label, value, labelOf, total)} <DownOutlined className="text-[10px]" />
                </Button>
            </Popover>
            {chips &&
                value.map(k => (
                    <Tag key={k} closable onClose={() => onChange(value.filter(x => x !== k))} className="!m-0">
                        {labelOf(k)}
                    </Tag>
                ))}
            {extra}
        </Flex>
    );
};

export default MultiSelect;
