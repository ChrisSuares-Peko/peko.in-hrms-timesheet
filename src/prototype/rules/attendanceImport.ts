// PROTOTYPE-SETUP (Bulk attendance upload — notes pay:attendance → "Bulk attendance upload"): check-in / check-out
// times from a spreadsheet, for employees who aren't on the biometric system.
//   Template ... Employee ID, Date, Check-in, Check-out (one row per employee per day)
//   Times ...... 24-hour or AM/PM ("09:30", "9:30 AM", "18:05:00", "9.30"), or Excel times; a check-out earlier than
//                (or equal to) the check-in counts as the next day
//   Review ..... Ready · Already recorded, skipped · Will replace (with "Replace existing records") · or the problem:
//                Employee ID not found, Date isn't a date, Date is in the future, Check-in time is missing or not a
//                time, Check-out isn't a time, Duplicate row
//   Import ..... the Ready (and Will replace) rows become attendance records marked source = upload
import { parseHolidayDate } from './holidayImport';

// PROTOTYPE-SETUP (Attendance module): the template has the employee's name too (a file without it still reads).
export const ATTENDANCE_TEMPLATE_COLUMNS = ['Employee ID', 'Employee name', 'Date', 'Check-in', 'Check-out'] as const;

export const ATTENDANCE_IMPORT_STATUS = {
    ready: 'Ready',
    recorded: 'Already recorded, skipped',
    replace: 'Will replace',
    employee: 'Employee ID not found',
    name: 'Name doesn’t match the Employee ID',
    date: 'Date isn’t a date',
    future: 'Date is in the future',
    beforeJoining: 'Before the joining date',
    afterExit: 'After the last working day',
    checkIn: 'Check-in time is missing or not a time',
    checkOut: 'Check-out isn’t a time',
    duplicate: 'Duplicate row',
} as const;

export type AttendanceImportStatus = keyof typeof ATTENDANCE_IMPORT_STATUS;

/** Statuses that are problems (the row is never imported). */
export const ATTENDANCE_PROBLEMS: AttendanceImportStatus[] = ['employee', 'name', 'date', 'future', 'beforeJoining', 'afterExit', 'checkIn', 'checkOut', 'duplicate'];

export const LOP_UPLOAD_NOTE = 'Unpaid days (loss of pay) for this month’s payroll go through the existing Loss of Pay upload, not this file.';

const two = (n: number) => String(n).padStart(2, '0');

/**
 * A time cell → "HH:mm": "09:30", "9:30 AM", "9:30pm", "18:05:00", "9.30", or an Excel time (a day fraction such as
 * "0.395833"). '' → null; anything else → undefined.
 */
export const parseClock = (raw: string): string | null | undefined => {
    const t = String(raw ?? '').trim();
    if (!t) return null;
    if (/^0?\.\d+$/.test(t)) {
        const mins = Math.round(Number(t) * 1440);
        return mins >= 0 && mins < 1440 ? `${two(Math.floor(mins / 60))}:${two(mins % 60)}` : undefined;
    }
    const m = /^(\d{1,2})[:.](\d{2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?$/i.exec(t);
    if (!m) return undefined;
    let h = Number(m[1]);
    const mm = Number(m[2]);
    if (mm > 59 || (m[3] && Number(m[3]) > 59)) return undefined;
    if (m[4]) {
        if (h < 1 || h > 12) return undefined;
        const pm = /^p/i.test(m[4]);
        if (h === 12) h = pm ? 12 : 0;
        else if (pm) h += 12;
    } else if (h > 23) return undefined;
    return `${two(h)}:${two(mm)}`;
};

/** "next day" when the check-out isn't after the check-in. */
export const checkOutNextDay = (checkIn: string, checkOut: string | null) => Boolean(checkOut && checkOut <= checkIn);

export interface AttendanceImportRow {
    /** The spreadsheet row number (the header is row 1). */
    row: number;
    employeeId: string;
    employeeName: string;
    date: string | null;
    checkIn: string | null;
    checkOut: string | null;
    nextDay: boolean;
    /** The day already has attendance (a check-in). */
    exists: boolean;
    status: AttendanceImportStatus;
    /** PROTOTYPE-SETUP (Attendance module): the name as typed in the file, and the date the problem refers to
     *  (joining date / last working day). */
    givenName?: string;
    problemDate?: string;
}

export interface AttendanceImportContext {
    employees: { employeeId: string; name: string; dateOfJoin?: string; exitDate?: string | null }[];
    /** "employee code|date" for days that already have a check-in. */
    existing: Set<string>;
    today: string;
}

/** Each row (the header and blank rows skipped) with its status; `replace` = "Replace existing records" is ticked. */
export const reviewAttendanceRows = (rows: string[][], ctx: AttendanceImportContext, replace = false): AttendanceImportRow[] => {
    const byCode = new Map(ctx.employees.map(e => [e.employeeId.toLowerCase(), e]));
    const seen = new Set<string>();
    const out: AttendanceImportRow[] = [];
    // PROTOTYPE-SETUP (Attendance module): Employee ID, Employee name, Date, Check-in, Check-out — or the older file
    // without the name column (told apart by the header, else by the number of columns).
    const header = rows[0]?.map(c => String(c ?? '').trim()) ?? [];
    const withName = /name/i.test(header[1] ?? '') || (!/employee/i.test(header[0] ?? '') && rows.some(r => r.length >= 5));
    rows.forEach((raw, i) => {
        const cells = raw.map(c => String(c ?? '').trim());
        const [rawId = '', rawName = '', rawDate = '', rawIn = '', rawOut = ''] = withName ? cells : [cells[0], '', cells[1], cells[2], cells[3]];
        if (![rawId, rawName, rawDate, rawIn, rawOut].some(Boolean)) return;
        if (i === 0 && /employee/i.test(rawId)) return;
        const e = byCode.get(rawId.toLowerCase());
        const date = parseHolidayDate(rawDate);
        const checkIn = parseClock(rawIn);
        const checkOut = parseClock(rawOut);
        const key = e && date ? `${e.employeeId}|${date}` : '';
        const exists = Boolean(key && ctx.existing.has(key));
        let status: AttendanceImportStatus = 'ready';
        let problemDate: string | undefined;
        const nameOk = !rawName || !e || rawName.replace(/\s+/g, ' ').toLowerCase() === e.name.toLowerCase();
        if (!e) status = 'employee';
        else if (!nameOk) status = 'name';
        else if (!date) status = 'date';
        else if (date > ctx.today) status = 'future';
        else if (e.dateOfJoin && date < e.dateOfJoin) {
            status = 'beforeJoining';
            problemDate = e.dateOfJoin;
        } else if (e.exitDate && date > e.exitDate) {
            status = 'afterExit';
            problemDate = e.exitDate;
        } else if (!checkIn) status = 'checkIn';
        else if (checkOut === undefined) status = 'checkOut';
        else if (seen.has(key)) status = 'duplicate';
        else if (exists) status = replace ? 'replace' : 'recorded';
        if (key) seen.add(key);
        out.push({
            row: i + 1,
            employeeId: e?.employeeId ?? rawId,
            employeeName: e?.name ?? '',
            date,
            checkIn: checkIn ?? null,
            checkOut: checkOut ?? null,
            nextDay: Boolean(checkIn && checkOutNextDay(checkIn, checkOut ?? null)),
            exists,
            status,
            ...(rawName ? { givenName: rawName } : {}),
            ...(problemDate ? { problemDate } : {}),
        });
    });
    return out;
};

/** The rows "Import N records" writes: Ready, plus Will replace. */
export const attendanceToImport = (rows: AttendanceImportRow[]) =>
    rows.filter(r => r.status === 'ready' || r.status === 'replace').map(r => ({ employeeId: r.employeeId, date: r.date!, checkIn: r.checkIn!, checkOut: r.checkOut }));

/** "attendance.xlsx · 12 to import · 2 with problems · 3 already recorded" (after the file name). */
export const attendanceReviewSummary = (rows: AttendanceImportRow[]) => {
    const toImport = attendanceToImport(rows).length;
    const problems = rows.filter(r => ATTENDANCE_PROBLEMS.includes(r.status)).length;
    const recorded = rows.filter(r => r.exists && !ATTENDANCE_PROBLEMS.includes(r.status)).length;
    return `${toImport} to import · ${problems} with problems · ${recorded} already recorded`;
};

/** The template: the header and two sample rows (24-hour and AM/PM). */
export const attendanceTemplateRows = (people: { code: string; name: string }[], yesterday: string): string[][] => [
    [...ATTENDANCE_TEMPLATE_COLUMNS],
    [people[0]?.code ?? 'ACME-001', people[0]?.name ?? '', yesterday, '09:30', '18:30'],
    [people[1]?.code ?? people[0]?.code ?? 'ACME-002', people[1]?.name ?? people[0]?.name ?? '', yesterday, '10:00 AM', '7:15 PM'],
];

/** The status as the review shows it: "Before the joining date (12 Mar 2026)", "Name doesn’t match the Employee ID (Rahul Verma)". */
export const importStatusText = (r: Pick<AttendanceImportRow, 'status' | 'problemDate' | 'employeeName'>, fmtDate: (iso: string) => string) => {
    const base = ATTENDANCE_IMPORT_STATUS[r.status];
    if (r.problemDate) return `${base} (${fmtDate(r.problemDate)})`;
    if (r.status === 'name' && r.employeeName) return `${base} (${r.employeeName})`;
    return base;
};
