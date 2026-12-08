import { useEffect, useState } from 'react';

import { Button, Tabs, TabsProps } from 'antd';
import { useSearchParams } from 'react-router-dom';

// PROTOTYPE-SETUP (Payroll admin, Slices 1 and 5): the service tabs on top, and Requests — the admin requests list for
// attendance corrections (was "Attendance corrections"). Overtime moved to its own service tab (Payroll → Overtime).
import InfoTip from '@src/components/peko/InfoTip';
import { PekoPageHeader, PekoTabLabel } from '@src/components/peko/PageHeader';
import { getAdminAttendanceExport, getAdminAttendancePeople } from '@src/domains/attendanceTimesheet/api';
import AttendanceDownloadModal from '@src/domains/attendanceTimesheet/components/AttendanceDownloadModal';
import { SharedHolidaysTab } from '@src/domains/attendanceTimesheet/leave/settings/LeavePoliciesTab';
import { DailyLog, MonthlySummary, ShiftSchedule } from '@src/domains/attendanceTimesheet/payroll/admin/AdminAttendanceTabs';
import AdminRequestsList from '@src/domains/attendanceTimesheet/payroll/admin/AdminRequestsList';
import { PayrollServiceBar, useAdminCounts } from '@src/domains/attendanceTimesheet/payroll/admin/adminShared';
import AttendanceUploadModal from '@src/domains/attendanceTimesheet/payroll/admin/AttendanceUploadModal';
import { usePayrollScope } from '@src/domains/attendanceTimesheet/payroll/usePayrollAts';
import type { PersonRef } from '@src/domains/attendanceTimesheet/types';
import { useAppDispatch } from '@src/hooks/store';
import { useDevPage } from '@src/prototype/devNotes/devPage';
import { showToast } from '@src/slices/apiSlice';

// PROTOTYPE-SETUP (Attendance module): Daily log · Monthly summary · Holidays (the Leave list) · Shift schedule ·
// Requests. Top right: Download attendance report and Bulk attendance upload. HR can't mark or edit attendance here: disputes (Requests)
// and the bulk upload are the only changes (the old Mark Attendance and Add Holiday actions are gone; holidays are
// edited in the shared list). The old tabs' components under ../components/timesheet/ are no longer used.

type TabKey = 'daily' | 'summary' | 'holidays' | 'shifts' | 'requests';

const tabItems = (waiting: number): TabsProps['items'] => [
    { key: 'daily', label: 'Daily log' },
    { key: 'summary', label: 'Monthly summary' },
    { key: 'holidays', label: 'Holidays' },
    { key: 'shifts', label: 'Shift schedule' },
    // PROTOTYPE-SETUP (Design update): the count is a small red pill on the tab.
    { key: 'requests', label: <PekoTabLabel label="Requests" count={waiting} /> },
];

const Timesheet = () => {
    const [params] = useSearchParams();
    const [activeTab, setActiveTab] = useState<TabKey>(params.get('view') === 'requests' ? 'requests' : 'daily');
    const counts = useAdminCounts();
    // PROTOTYPE-SETUP (Developer notes): pay:attendance:daily · summary · holidays · shifts · requests.
    useDevPage(`pay:attendance:${activeTab}`);
    const [reloadKey, setReloadKey] = useState(0);
    // PROTOTYPE-SETUP (Bulk attendance upload): for employees who aren't on the biometric system.
    const [uploading, setUploading] = useState(false);
    const [downloading, setDownloading] = useState(false);
    const [people, setPeople] = useState<PersonRef[]>([]);
    const scope = usePayrollScope();
    const dispatch = useAppDispatch();
    useEffect(() => {
        getAdminAttendancePeople(scope).then(res => res && setPeople(res));
    }, [scope]);

    return (
        <>
            <PayrollServiceBar active="attendance" />
            <PekoPageHeader
                title="Attendance"
                description="Everyone’s daily attendance, monthly summary, holidays, shifts and disputes."
                actions={
                    <span className="inline-flex items-center gap-2">
                        <Button onClick={() => setDownloading(true)} data-attendance-download-open>
                            Download attendance report
                        </Button>
                        <Button type="primary" onClick={() => setUploading(true)} data-bulk-attendance>
                            Bulk attendance upload
                        </Button>
                        <InfoTip
                            label="About bulk attendance upload"
                            title="For employees who aren’t on the biometric system: upload their check-in and check-out times from an Excel file. Every row it adds or replaces is in that day’s audit trail with the file name. Unpaid days (loss of pay) for this month’s payroll go through the existing Loss of Pay upload instead."
                        />
                    </span>
                }
            />
            <AttendanceUploadModal
                open={uploading}
                onClose={() => setUploading(false)}
                onImported={message => {
                    setUploading(false);
                    dispatch(showToast({ variant: 'success', description: message }));
                    setReloadKey(t => t + 1);
                }}
            />
            <AttendanceDownloadModal
                open={downloading}
                title="Download attendance report"
                fileStem="attendance"
                people={people}
                onClose={() => setDownloading(false)}
                fetchExport={p => getAdminAttendanceExport(scope, p)}
            />

            <Tabs activeKey={activeTab} items={tabItems(counts?.attendance ?? 0)} onChange={k => setActiveTab(k as TabKey)} />

            {activeTab === 'daily' && <DailyLog reloadKey={reloadKey} />}
            {activeTab === 'summary' && <MonthlySummary reloadKey={reloadKey} />}
            {activeTab === 'holidays' && <SharedHolidaysTab />}
            {activeTab === 'shifts' && <ShiftSchedule />}
            {activeTab === 'requests' && <AdminRequestsList type="attendance" />}
        </>
    );
};

export default Timesheet;
