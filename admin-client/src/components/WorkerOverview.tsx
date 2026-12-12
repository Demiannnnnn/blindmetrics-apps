import React from 'react';
import { X, Laptop, Ban, Trash2, QrCode, Building2 } from 'lucide-react';
import type { WorkerItem, WorkerResponse } from '../api/tauri-bridge';
import { STATUS_BADGES } from './EmployeeCard';
import { PortalAccessSection } from './PortalAccessSection';
import { EXEMPTION_SHORT } from '../jurisdiction/cl/labels';
import { btn, fmtDate } from './workerDetailShared';

export interface WorkerOverviewProps {
  worker: WorkerResponse;
  item: WorkerItem;
  error: string | null;
  notice: string | null;
  busy: boolean;
  revokeTyped: string;
  setRevokeTyped: React.Dispatch<React.SetStateAction<string>>;
  showRevoke: boolean;
  setShowRevoke: React.Dispatch<React.SetStateAction<boolean>>;
  badge: (typeof STATUS_BADGES)[keyof typeof STATUS_BADGES];
  apply: (updated: WorkerResponse, message?: string) => void;
  revokeWorker: () => Promise<void>;
  workModeLabel: string;
  onClose: () => void;
  onRegenerate: (worker: WorkerItem) => void;
  onDelete: (worker: WorkerItem) => void;
}

/** Header of the worker detail: legal data, lifecycle actions and ex-worker portal access (PORT-07). */
export const WorkerOverview: React.FC<WorkerOverviewProps> = ({
  worker,
  item,
  error,
  notice,
  busy,
  revokeTyped,
  setRevokeTyped,
  showRevoke,
  setShowRevoke,
  badge,
  apply,
  revokeWorker,
  workModeLabel,
  onClose,
  onRegenerate,
  onDelete,
}) => (
  <>
    {/* Header with legal data */}
    <div className="flex justify-between items-start border-b border-default pb-3">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-lg font-semibold text-fg">{worker.name}</h3>
          <span className={`px-2.5 py-0.5 text-xs font-semibold rounded-full border ${badge.className}`}>
            {badge.label}
          </span>
          <span className="text-xs font-mono font-medium text-fg bg-surface px-2 py-0.5 rounded-control border border-default">
            RUN: {worker.run || '—'}
          </span>
          <span className="text-xs text-muted">{worker.job_title || 'Sin cargo'}</span>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted mt-1.5">
          <span>{worker.personal_email || worker.email}</span>
          <span className="flex items-center gap-1">
            <Building2 className="w-3 h-3" />
            {worker.workplace?.name || 'Sin lugar asignado'}
          </span>
          <span className="flex items-center gap-1 font-medium text-fg">
            Modalidad: {workModeLabel}
          </span>
          {worker.art22_exempt && (
            <span className="text-accent font-semibold">{EXEMPTION_SHORT}</span>
          )}
        </div>

        <p className="text-[11px] text-muted mt-1 flex items-center gap-1">
          <Laptop className="w-3 h-3" />
          {worker.device_info
            ? `${worker.device_info.hostname} · ${worker.device_info.os} · agent ${worker.device_info.app_version}`
            : 'Sin equipo vinculado'}
          {' · '}
          Vinculado: {fmtDate(worker.enrollment_completed_at)}
        </p>
      </div>
      <button onClick={onClose} className="text-muted hover:text-fg">
        <X className="w-5 h-5" />
      </button>
    </div>

    {error && (
      <div className="p-2.5 bg-danger-subtle border border-danger rounded-control text-xs text-danger">
        {error}
      </div>
    )}
    {notice && (
      <div className="p-2.5 bg-success-subtle border border-success rounded-control text-xs text-success">
        {notice}
      </div>
    )}

    {/* Global lifecycle actions (W4) */}
    <div className="flex flex-wrap items-center gap-2">
      <button
        onClick={() => onRegenerate(item)}
        className={`${btn} bg-surface hover:bg-surface-subtle text-fg border border-default`}
      >
        <QrCode className="w-3.5 h-3.5" />
        {worker.device_identifier ? 'Mover a equipo nuevo' : 'Generar código'}
      </button>
      {worker.status !== 'REVOKED' && (
        <button
          disabled={busy}
          onClick={() => setShowRevoke(v => !v)}
          className={`${btn} bg-danger-subtle hover:bg-danger-subtle text-danger border border-default`}
        >
          <Ban className="w-3.5 h-3.5" /> Revocar
        </button>
      )}
      <button
        onClick={() => onDelete(item)}
        className={`${btn} bg-danger-subtle hover:bg-danger-subtle text-danger border border-default`}
      >
        <Trash2 className="w-3.5 h-3.5" /> Eliminar
      </button>
    </div>

    {showRevoke && (
      <div className="p-3 bg-danger-subtle border border-danger rounded-control space-y-2 text-xs text-fg">
        <p>
          Revocar desvincula el equipo: el agente borra sus credenciales y la llave fijada. Escriba{' '}
          <span className="font-semibold text-fg">{worker.name}</span> para confirmar.
        </p>
        <div className="flex gap-2">
          <input
            value={revokeTyped}
            placeholder="Nombre del trabajador"
            onChange={e => setRevokeTyped(e.target.value)}
            className="flex-1 bg-surface border border-default text-fg text-xs rounded-control px-2.5 py-1.5 focus:outline-hidden focus:border-danger"
          />
          <button
            disabled={busy || revokeTyped.trim() !== worker.name.trim()}
            onClick={revokeWorker}
            className={`${btn} bg-danger hover:bg-danger-hover text-accent-fg font-semibold`}
          >
            Confirmar revocación
          </button>
        </div>
      </div>
    )}

    {/* Ex-worker portal access (TASK-ADMIN-20, R38 art. 22.1) */}
    {worker.status === 'REVOKED' && (
      <PortalAccessSection worker={worker} onUpdated={(updated, message) => apply(updated, message)} />
    )}
  </>
);
