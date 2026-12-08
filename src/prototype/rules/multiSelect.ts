// PROTOTYPE-SETUP (Attendance module: reusable MultiSelect, first used by Payroll → Attendance → Daily log's Status
// filter): the button text and the "matches any ticked option" rule. Nothing ticked = everyone.

/** "Status: All (21)" / "Status: Late, Absent" / "Status: 3 selected". */
export const multiSelectText = (label: string, picked: string[], labelOf: (key: string) => string, total: number) => {
    if (!picked.length) return `${label}: All (${total})`;
    if (picked.length <= 2) return `${label}: ${picked.map(labelOf).join(', ')}`;
    return `${label}: ${picked.length} selected`;
};

/** A row matches when nothing is ticked, or when it has any ticked key. */
export const matchesAny = (picked: string[], has: string[]) => !picked.length || picked.some(k => has.includes(k));

/** Tick / untick one option (keeps the options' order). */
export const togglePicked = (picked: string[], key: string, order: string[]) =>
    picked.includes(key) ? picked.filter(k => k !== key) : order.filter(k => k === key || picked.includes(k));
