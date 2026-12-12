import React from 'react';
import { Pause, Play, Eye } from 'lucide-react';
import type {
  ConsentDescriptions,
  ConsentFlags,
  WorkerItem,
  WorkerResponse,
} from '../api/tauri-bridge';
import { ConsentEditor } from './ConsentEditor';
import { CONSENT_CATEGORIES, consentSummary } from './consentCategories';
import { btn } from './workerDetailShared';

export interface WorkerConsentTabProps {
  worker: WorkerResponse;
  item: WorkerItem;
  busy: boolean;
  editingConsent: boolean;
  setEditingConsent: React.Dispatch<React.SetStateAction<boolean>>;
  draftFlags: ConsentFlags;
  setDraftFlags: React.Dispatch<React.SetStateAction<ConsentFlags>>;
  draftDescriptions: ConsentDescriptions;
  setDraftDescriptions: React.Dispatch<React.SetStateAction<ConsentDescriptions>>;
  summary: ReturnType<typeof consentSummary>;
  setTelemetryStatus: (status: 'PAUSED' | 'ACTIVE') => Promise<void>;
  saveConsent: () => Promise<void>;
  onViewTelemetry: (worker: WorkerItem) => void;
}

/** Telemetry tab of the worker detail: consent per category and telemetry status. */
export const WorkerConsentTab: React.FC<WorkerConsentTabProps> = ({
  worker,
  item,
  busy,
  editingConsent,
  setEditingConsent,
  draftFlags,
  setDraftFlags,
  draftDescriptions,
  setDraftDescriptions,
  summary,
  setTelemetryStatus,
  saveConsent,
  onViewTelemetry,
}) => (
  <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="space-y-0.5">
        <h4 className="text-xs font-semibold text-fg uppercase tracking-wide">
          Estado de Telemetría: <span className="font-bold text-accent">{worker.telemetry_status || 'NOT_REQUESTED'}</span>
        </h4>
        <p className="text-xs text-muted">
          Vigente v{worker.consent_version} · Aceptada v{worker.accepted_consent_version ?? '–'}
          {summary.requested > 0 && (
            <span> · {summary.accepted} de {summary.requested} categorías aceptadas</span>
          )}
        </p>
      </div>

      <div className="flex items-center gap-2">
        <button
          onClick={() => onViewTelemetry(item)}
          className={`${btn} bg-accent hover:bg-accent-hover text-accent-fg`}
        >
          <Eye className="w-3.5 h-3.5" /> Ver telemetría descifrada
        </button>
        {worker.telemetry_status === 'ACCEPTED' && (
          <button
            disabled={busy}
            onClick={() => setTelemetryStatus('PAUSED')}
            className={`${btn} bg-warning-subtle hover:bg-warning-subtle text-warning border border-default`}
          >
            <Pause className="w-3.5 h-3.5" /> Pausar telemetría
          </button>
        )}
        {worker.telemetry_status === 'PAUSED' && (
          <button
            disabled={busy}
            onClick={() => setTelemetryStatus('ACTIVE')}
            className={`${btn} bg-success-subtle hover:bg-success-subtle text-success border border-default`}
          >
            <Play className="w-3.5 h-3.5" /> Reanudar telemetría
          </button>
        )}
      </div>
    </div>

    {editingConsent ? (
      <div className="p-4 bg-surface border border-default rounded-card space-y-3">
        <h4 className="text-xs font-semibold text-fg uppercase tracking-wide">
          Editar Categorías Solicitadas
        </h4>
        <ConsentEditor
          role={worker.role_type as 'OFFICE' | 'FIELD'}
          workMode={worker.work_mode}
          flags={draftFlags}
          descriptions={draftDescriptions}
          onChange={(f, d) => {
            setDraftFlags(f);
            setDraftDescriptions(d);
          }}
        />
        <div className="flex justify-end gap-2 pt-2 border-t border-default">
          <button
            type="button"
            onClick={() => setEditingConsent(false)}
            className="px-3 py-1.5 bg-surface-subtle text-fg rounded-control text-xs"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={saveConsent}
            className="px-4 py-1.5 bg-accent hover:bg-accent-hover text-accent-fg rounded-control text-xs font-semibold"
          >
            {busy ? 'Publicando…' : 'Publicar cambios'}
          </button>
        </div>
      </div>
    ) : (
      <div className="space-y-3">
        <div className="flex justify-between items-center">
          <p className="text-xs font-medium text-muted">Categorías y descripciones vigentes:</p>
          {worker.status !== 'REVOKED' && (
            <button
              onClick={() => setEditingConsent(true)}
              className={`${btn} bg-surface-subtle hover:bg-strong text-fg`}
            >
              Editar datos a recolectar
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          {CONSENT_CATEGORIES.map(c => {
            const requested = worker.requested_consent_flags?.[c.key];
            const accepted = worker.consent_flags?.[c.key];
            return (
              <div
                key={c.key}
                className={`p-2.5 rounded-card border ${
                  accepted
                    ? 'bg-success-subtle/40 border-success/30 text-fg'
                    : requested
                      ? 'bg-surface border-default text-fg'
                      : 'bg-surface-subtle/30 border-default text-muted'
                }`}
              >
                <div className="flex justify-between items-center">
                  <span className="font-semibold">{c.label}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-sm font-medium ${
                      accepted
                        ? 'bg-success text-accent-fg'
                        : requested
                          ? 'bg-info-subtle text-info'
                          : 'bg-surface text-muted'
                    }`}
                  >
                    {accepted ? 'Aceptada' : requested ? 'Solicitada' : 'No solicitada'}
                  </span>
                </div>
                {requested && (
                  <p className="text-[11px] text-muted italic mt-1">
                    “{(worker.consent_descriptions?.[c.key] || '').trim()}”
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    )}
  </div>
);
