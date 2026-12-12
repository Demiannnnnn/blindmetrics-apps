import React, { useEffect, useState } from 'react';
import { Clock, Calendar, FileCheck, Shield } from 'lucide-react';
import {
  toWorkerItem,
  workersGet,
  workersGetConsentRecords,
  workersSetStatus,
  workersSetTelemetryStatus,
  workersUpdateConsentConfig,
  workersUpdateSchedule,
  attendanceDays,
  type ConsentDescriptions,
  type ConsentFlags,
  type ConsentRecord,
  type ScheduleInput,
  type WorkerItem,
  type WorkerResponse,
} from '../api/tauri-bridge';
import type { DaySummary } from '../api/types';
import { STATUS_BADGES } from './EmployeeCard';
import {
  consentRecordsToCsv,
  consentSummary,
  descriptionErrors,
  normalizeDescriptions,
} from './consentCategories';
import { describeError } from '../lib/errors';
import { WorkerOverview } from './WorkerOverview';
import { WorkerAttendanceTab } from './WorkerAttendanceTab';
import { WorkerScheduleTab } from './WorkerScheduleTab';
import { WorkerConsentTab } from './WorkerConsentTab';
import { WorkerEvidenceTab } from './WorkerEvidenceTab';

interface WorkerDetailModalProps {
  worker: WorkerItem;
  organization: string;
  onClose: () => void;
  onChanged: (worker: WorkerItem) => void;
  onRegenerate: (worker: WorkerItem) => void;
  onDelete: (worker: WorkerItem) => void;
  onViewTelemetry: (worker: WorkerItem) => void;
  onNavigateToAttendance?: (workerId?: string) => void;
}

type TabType = 'attendance' | 'schedule' | 'telemetry' | 'evidence';

/** W4 — Worker detail with Attendance, Schedule, Telemetry, and Evidence tabs (RF-ADMIN-14-5). */
export const WorkerDetailModal: React.FC<WorkerDetailModalProps> = ({
  worker: initial,
  organization: _organization,
  onClose,
  onChanged,
  onRegenerate,
  onDelete,
  onViewTelemetry,
  onNavigateToAttendance,
}) => {
  const [activeTab, setActiveTab] = useState<TabType>('schedule');
  const [worker, setWorker] = useState<WorkerResponse>(initial.raw);
  const [records, setRecords] = useState<ConsentRecord[] | null>(null);
  const [recordsError, setRecordsError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Attendance 7-day summary (RF-ADMIN-15-7)
  const [attendanceDaysList, setAttendanceDaysList] = useState<DaySummary[] | null>(null);
  const [attendanceLoading, setAttendanceLoading] = useState(false);
  const [attendanceError, setAttendanceError] = useState<string | null>(null);

  // Lifecycle
  const [reason, setReason] = useState('');
  const [revokeTyped, setRevokeTyped] = useState('');
  const [showRevoke, setShowRevoke] = useState(false);

  // Telemetry edit
  const [editingConsent, setEditingConsent] = useState(false);
  const [draftFlags, setDraftFlags] = useState<ConsentFlags>(initial.raw.requested_consent_flags);
  const [draftDescriptions, setDraftDescriptions] = useState<ConsentDescriptions>(
    initial.raw.consent_descriptions,
  );

  // Schedule edit
  const [editingSchedule, setEditingSchedule] = useState(false);
  const [scheduleDraft, setScheduleDraft] = useState<ScheduleInput>(() => {
    if (initial.schedule) {
      return {
        journey_type: initial.schedule.journey_type,
        exceptional_resolution: initial.schedule.exceptional_resolution ?? null,
        days: initial.schedule.days,
        break_counts_as_work: initial.schedule.break_counts_as_work,
        disconnection: initial.schedule.disconnection ?? null,
        location_at_mark: initial.schedule.location_at_mark,
        effective_from:
          initial.schedule.effective_from || new Date().toISOString().slice(0, 10),
        requested_by: initial.schedule.requested_by || 'EMPLOYER',
        note: initial.schedule.note ?? null,
      };
    }
    return {
      journey_type: 'FIXED',
      exceptional_resolution: null,
      days: [],
      break_counts_as_work: false,
      disconnection: null,
      location_at_mark: false,
      effective_from: new Date().toISOString().slice(0, 10),
      requested_by: 'EMPLOYER',
      note: null,
    };
  });
  const [scheduleServerWarnings, setScheduleServerWarnings] = useState<string[]>([]);

  const item = toWorkerItem(worker);
  const badge = STATUS_BADGES[worker.status];
  const summary = consentSummary(worker.consent_flags, worker.requested_consent_flags);

  useEffect(() => {
    workersGet(initial.id)
      .then(w => {
        setWorker(w);
        if (w.schedule) {
          setScheduleDraft({
            journey_type: w.schedule.journey_type,
            exceptional_resolution: w.schedule.exceptional_resolution ?? null,
            days: w.schedule.days,
            break_counts_as_work: w.schedule.break_counts_as_work,
            disconnection: w.schedule.disconnection ?? null,
            location_at_mark: w.schedule.location_at_mark,
            effective_from: w.schedule.effective_from || new Date().toISOString().slice(0, 10),
            requested_by: w.schedule.requested_by || 'EMPLOYER',
            note: w.schedule.note ?? null,
          });
        }
      })
      .catch(e => setError(describeError(e)));
    workersGetConsentRecords(initial.id)
      .then(setRecords)
      .catch(e => setRecordsError(describeError(e)));
  }, [initial.id]);

  useEffect(() => {
    if (activeTab === 'attendance' && !initial.art22Exempt) {
      setAttendanceLoading(true);
      setAttendanceError(null);
      const to = new Date().toISOString().slice(0, 10);
      const from = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);
      attendanceDays(initial.id, from, to)
        .then(setAttendanceDaysList)
        .catch(e => setAttendanceError(describeError(e)))
        .finally(() => setAttendanceLoading(false));
    }
  }, [activeTab, initial.id, initial.art22Exempt]);

  const apply = (updated: WorkerResponse, message?: string) => {
    setWorker(updated);
    onChanged(toWorkerItem(updated));
    setNotice(message ?? null);
  };

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
    } catch (e: any) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  };

  // Revoke worker (RF-ADMIN-14-5: workersSetStatus only accepts REVOKED)
  const revokeWorker = () =>
    run(async () => {
      const updated = await workersSetStatus(worker.id, 'REVOKED', reason.trim() || undefined);
      setReason('');
      setShowRevoke(false);
      setRevokeTyped('');
      apply(updated, 'Trabajador revocado.');
    });

  // Telemetry status pause/resume
  const setTelemetryStatus = (status: 'PAUSED' | 'ACTIVE') =>
    run(async () => {
      const updated = await workersSetTelemetryStatus(
        worker.id,
        status,
        reason.trim() || undefined,
      );
      setReason('');
      apply(
        updated,
        status === 'PAUSED' ? 'Telemetría pausada.' : 'Telemetría reanudada.',
      );
    });

  const saveConsent = () =>
    run(async () => {
      const flags =
        worker.role_type === 'OFFICE' ? { ...draftFlags, location: false } : draftFlags;
      if (Object.keys(descriptionErrors(flags, draftDescriptions)).length > 0) {
        throw new Error('Revise las descripciones de las categorías activas.');
      }
      const res = await workersUpdateConsentConfig(
        worker.id,
        flags,
        normalizeDescriptions(flags, draftDescriptions),
      );
      setEditingConsent(false);
      apply(
        res.worker,
        res.requires_worker_acceptance
          ? `Versión v${res.consent_version} publicada. Requiere nueva decisión del trabajador.`
          : `Versión v${res.consent_version} publicada.`,
      );
    });

  const saveSchedule = () =>
    run(async () => {
      const res = await workersUpdateSchedule(worker.id, scheduleDraft);
      setScheduleServerWarnings(res.warnings || []);
      setEditingSchedule(false);
      const updatedWorker = await workersGet(worker.id);
      apply(
        updatedWorker,
        res.warnings && res.warnings.length > 0
          ? 'Jornada actualizada con advertencias legales.'
          : 'Jornada pactada actualizada exitosamente.',
      );
    });

  const exportCsv = () => {
    if (!records) return;
    const blob = new Blob([consentRecordsToCsv(records)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `consentimiento-${worker.personal_email || worker.email}-${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const workModeLabel =
    worker.work_mode === 'ON_SITE'
      ? 'Presencial'
      : worker.work_mode === 'REMOTE'
        ? 'Teletrabajo'
        : 'Mixta';

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
      <div className="bg-surface-subtle border border-default rounded-card max-w-4xl w-full p-6 shadow-md max-h-[92vh] overflow-y-auto space-y-5">
        <WorkerOverview
          worker={worker}
          item={item}
          error={error}
          notice={notice}
          busy={busy}
          revokeTyped={revokeTyped}
          setRevokeTyped={setRevokeTyped}
          showRevoke={showRevoke}
          setShowRevoke={setShowRevoke}
          badge={badge}
          apply={apply}
          revokeWorker={revokeWorker}
          workModeLabel={workModeLabel}
          onClose={onClose}
          onRegenerate={onRegenerate}
          onDelete={onDelete}
        />

        {/* Navigation Tabs (RF-ADMIN-14-5) */}
        <div className="flex items-center gap-1 border-b border-default">
          <button
            onClick={() => setActiveTab('attendance')}
            className={`px-4 py-2 text-xs font-semibold border-b-2 transition -mb-px flex items-center gap-1.5 ${
              activeTab === 'attendance'
                ? 'border-accent text-accent'
                : 'border-transparent text-muted hover:text-fg'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            Asistencia
          </button>
          <button
            onClick={() => setActiveTab('schedule')}
            className={`px-4 py-2 text-xs font-semibold border-b-2 transition -mb-px flex items-center gap-1.5 ${
              activeTab === 'schedule'
                ? 'border-accent text-accent'
                : 'border-transparent text-muted hover:text-fg'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            Jornada
          </button>
          <button
            onClick={() => setActiveTab('telemetry')}
            className={`px-4 py-2 text-xs font-semibold border-b-2 transition -mb-px flex items-center gap-1.5 ${
              activeTab === 'telemetry'
                ? 'border-accent text-accent'
                : 'border-transparent text-muted hover:text-fg'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            Telemetría
          </button>
          <button
            onClick={() => setActiveTab('evidence')}
            className={`px-4 py-2 text-xs font-semibold border-b-2 transition -mb-px flex items-center gap-1.5 ${
              activeTab === 'evidence'
                ? 'border-accent text-accent'
                : 'border-transparent text-muted hover:text-fg'
            }`}
          >
            <FileCheck className="w-3.5 h-3.5" />
            Evidencia
          </button>
        </div>

        {activeTab === 'attendance' && (
          <WorkerAttendanceTab
            worker={worker}
            attendanceDaysList={attendanceDaysList}
            attendanceLoading={attendanceLoading}
            attendanceError={attendanceError}
            initial={initial}
            onClose={onClose}
            onNavigateToAttendance={onNavigateToAttendance}
          />
        )}

        {activeTab === 'schedule' && (
          <WorkerScheduleTab
            worker={worker}
            busy={busy}
            editingSchedule={editingSchedule}
            setEditingSchedule={setEditingSchedule}
            scheduleDraft={scheduleDraft}
            setScheduleDraft={setScheduleDraft}
            scheduleServerWarnings={scheduleServerWarnings}
            saveSchedule={saveSchedule}
          />
        )}

        {activeTab === 'telemetry' && (
          <WorkerConsentTab
            worker={worker}
            item={item}
            busy={busy}
            editingConsent={editingConsent}
            setEditingConsent={setEditingConsent}
            draftFlags={draftFlags}
            setDraftFlags={setDraftFlags}
            draftDescriptions={draftDescriptions}
            setDraftDescriptions={setDraftDescriptions}
            summary={summary}
            setTelemetryStatus={setTelemetryStatus}
            saveConsent={saveConsent}
            onViewTelemetry={onViewTelemetry}
          />
        )}

        {activeTab === 'evidence' && (
          <WorkerEvidenceTab
            worker={worker}
            records={records}
            recordsError={recordsError}
            exportCsv={exportCsv}
          />
        )}
      </div>
    </div>
  );
};
