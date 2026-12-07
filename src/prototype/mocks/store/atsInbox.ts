// PROTOTYPE-SETUP (Attendance module): in-app notifications (and the emails that go with some of them).
//   to ......... an employee id, or 'HR' (everyone in Admin / HR sees it in Payroll)
//   email ...... true = an email goes too (logged in the email log; wording from product later)
//   kinds ...... missing check-out reminder (email + in-app) · automatic check-out (in-app) · deduction (in-app) ·
//                edited time (in-app, to the attendance approvers and Admin / HR) · dispute to review / decided
//                (email + in-app, plus "Also email these people" copies)
import type { InboxNote } from '@src/domains/attendanceTimesheet/types';

import { nowIso } from './atsStore';
import { createCollection } from './persistentStore';
import type { DataMode } from '../envelope';

export const atsInbox = createCollection<InboxNote[]>('ats-inbox', () => []);

export interface EmailLogEntry {
    to: number | 'HR';
    subject: string;
    at: string;
    copy?: boolean;
    status: 'sent';
}

/** Emails that went with notifications (the prototype doesn't send them; product writes the wording). */
export const atsEmailLog = createCollection<EmailLogEntry[]>('ats-email-log', () => []);

const MAX = 300;

/** Adds a notification (newest first). With `email`, an email is logged too. */
export const pushNote = (mode: DataMode, note: Omit<InboxNote, 'id' | 'at' | 'read'> & { email?: boolean; copy?: boolean }) => {
    const at = nowIso();
    const { email, copy, ...rest } = note;
    const n: InboxNote = { ...rest, id: `N-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, at, read: false, ...(email ? { email: true } : {}) };
    atsInbox.update(mode, list => [n, ...list].slice(0, MAX));
    if (email) atsEmailLog.update(mode, list => [...list, { to: note.to, subject: note.title, at, status: 'sent' as const, ...(copy ? { copy: true } : {}) }].slice(-MAX));
    return n;
};

/** A person's notifications (or Admin / HR's), newest first. */
export const notesFor = (mode: DataMode, to: number | 'HR') => atsInbox.get(mode).filter(n => n.to === to);

export const markNotesRead = (mode: DataMode, to: number | 'HR', ids?: string[]) =>
    atsInbox.update(mode, list => list.map(n => (n.to === to && (!ids || ids.includes(n.id)) ? { ...n, read: true } : n)));
