import React from 'react';
import { Download } from 'lucide-react';
import type { ConsentRecord, WorkerResponse } from '../api/tauri-bridge';
import { decisionLabel } from './consentCategories';
import { btn, fmtDate } from './workerDetailShared';

export interface WorkerEvidenceTabProps {
  worker: WorkerResponse;
  records: ConsentRecord[] | null;
  recordsError: string | null;
  exportCsv: () => void;
}

/** Evidence tab of the worker detail: consent decision records and CSV export. */
export const WorkerEvidenceTab: React.FC<WorkerEvidenceTabProps> = ({
  worker,
  records,
  recordsError,
  exportCsv,
}) => (
  <div className="space-y-4">
    <div className="p-3 bg-surface border border-default rounded-card text-xs flex justify-between items-center">
      <div>
        <span className="font-semibold text-fg">Términos y Condiciones del Trabajador:</span>
        <p className="text-muted mt-0.5">
          Versión aceptada:{' '}
          <span className="font-medium text-fg">
            {worker.terms_accepted_version || 'Pendiente de aceptación'}
          </span>
        </p>
      </div>
    </div>

    <div className="flex justify-between items-center">
      <h4 className="text-xs font-semibold text-fg uppercase tracking-wide">
        Historial de Decisiones de Consentimiento
      </h4>
      {records && records.length > 0 && (
        <button
          onClick={exportCsv}
          className={`${btn} bg-surface hover:bg-surface-subtle text-fg border border-default`}
        >
          <Download className="w-3.5 h-3.5" /> Exportar CSV
        </button>
      )}
    </div>

    {recordsError && (
      <div className="p-2.5 bg-danger-subtle border border-danger rounded-control text-xs text-danger">
        {recordsError}
      </div>
    )}

    {!records ? (
      <p className="text-xs text-muted">Cargando registros de evidencia…</p>
    ) : records.length === 0 ? (
      <p className="text-xs text-muted">
        No hay decisiones registradas aún para este trabajador.
      </p>
    ) : (
      <div className="border border-default rounded-card overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="bg-surface-subtle border-b border-default text-muted font-medium text-[11px]">
              <th className="py-2 px-3">Fecha</th>
              <th className="py-2 px-3">Decisión</th>
              <th className="py-2 px-3">Versión</th>
              <th className="py-2 px-3">Categorías Aceptadas</th>
              <th className="py-2 px-3">Agente</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-default bg-surface">
            {records.map(r => (
              <tr key={r.id} className="text-fg hover:bg-surface-subtle/50">
                <td className="py-2 px-3 whitespace-nowrap">{fmtDate(r.created_at)}</td>
                <td className="py-2 px-3 font-semibold">{decisionLabel(r.decision)}</td>
                <td className="py-2 px-3">v{r.consent_version}</td>
                <td className="py-2 px-3">
                  {r.decision === 'ACCEPTED' || r.decision === 'NARROWED'
                    ? r.accepted_consent_flags
                      ? Object.entries(r.accepted_consent_flags)
                          .filter(([, v]) => v)
                          .map(([k]) => k)
                          .join(', ') || 'Ninguna'
                      : 'Todas las solicitadas'
                    : '—'}
                </td>
                <td className="py-2 px-3 text-muted text-[11px]">
                  {r.app_version || '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}
  </div>
);
