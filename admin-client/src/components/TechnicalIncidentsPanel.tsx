import React, { useEffect, useState } from 'react';
import { AlertOctagon, Plus, AlertTriangle, X } from 'lucide-react';
import {
  incidentsList,
  incidentsCreate,
  TechnicalIncident,
  CreateIncidentForm,
} from '../api/tauri-bridge';
import { describeError } from '../lib/errors';
import { DEFAULT_LOCALE } from '../jurisdiction/labourRules';

/** Technical incidents log and its registration modal (card 4 of EmployerProfile). */
export const TechnicalIncidentsPanel: React.FC = () => {
  // Incidents state
  const [incidents, setIncidents] = useState<TechnicalIncident[]>([]);
  const [loadingIncidents, setLoadingIncidents] = useState(true);
  const [isRegisteringIncident, setIsRegisteringIncident] = useState(false);
  const [incidentForm, setIncidentForm] = useState<CreateIncidentForm>({
    started_at: '',
    ended_at: '',
    description: '',
  });
  const [incidentModalError, setIncidentModalError] = useState<string | null>(null);
  const [incidentModalSaving, setIncidentModalSaving] = useState(false);

  useEffect(() => {
    let isMounted = true;

    incidentsList()
      .then(list => {
        if (!isMounted) return;
        setIncidents(list);
        setLoadingIncidents(false);
      })
      .catch(() => {
        if (isMounted) setLoadingIncidents(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // --- Handlers: Technical Incidents ---
  const handleSaveIncident = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!incidentForm.started_at) {
      setIncidentModalError('Debe ingresar la fecha y hora de inicio del incidente.');
      return;
    }
    if (!incidentForm.description.trim() || incidentForm.description.trim().length < 5) {
      setIncidentModalError('La descripción debe tener al menos 5 caracteres.');
      return;
    }

    setIncidentModalSaving(true);
    setIncidentModalError(null);
    try {
      const payload: CreateIncidentForm = {
        started_at: new Date(incidentForm.started_at).toISOString(),
        ended_at: incidentForm.ended_at ? new Date(incidentForm.ended_at).toISOString() : null,
        description: incidentForm.description.trim(),
      };
      const created = await incidentsCreate(payload);
      setIncidents(prev => [created, ...prev]);
      setIsRegisteringIncident(false);
      setIncidentForm({ started_at: '', ended_at: '', description: '' });
    } catch (err) {
      setIncidentModalError(describeError(err, 'Error al registrar el incidente técnico.'));
    } finally {
      setIncidentModalSaving(false);
    }
  };

  return (
    <>
      {/* Card 4: Incidentes técnicos (R38 art. 27, 28) */}
      <div className="bg-surface border border-default rounded-card p-5 space-y-4 shadow-xs">
        <div className="border-b border-default pb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-fg flex items-center gap-2">
              <AlertOctagon className="w-4 h-4 text-accent" />
              Registro de Incidentes Técnicos (R38)
            </h2>
            <p className="text-xs text-muted mt-0.5">
              Bitácora auditable de fallas del sistema o conectividad que justifiquen indisponibilidad del servicio de
              marcado.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setIncidentForm({
                started_at: new Date().toISOString().slice(0, 16),
                ended_at: '',
                description: '',
              });
              setIncidentModalError(null);
              setIsRegisteringIncident(true);
            }}
            className="px-3 py-1.5 bg-accent hover:bg-accent-hover text-accent-fg text-xs font-semibold rounded-control transition-colors flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Registrar incidente</span>
          </button>
        </div>

        {loadingIncidents ? (
          <div className="py-6 flex items-center justify-center gap-2 text-xs text-muted">
            <div className="w-4 h-4 border-2 border-accent border-t-transparent rounded-full animate-spin" />
            <span>Cargando incidentes técnicos...</span>
          </div>
        ) : incidents.length === 0 ? (
          <div className="py-6 text-center text-xs text-muted">
            No hay incidentes técnicos registrados en el sistema.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-default text-muted font-medium">
                  <th className="py-2.5 px-3">Inicio</th>
                  <th className="py-2.5 px-3">Término</th>
                  <th className="py-2.5 px-3">Descripción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-default">
                {incidents.map(inc => (
                  <tr key={inc.id} className="hover:bg-surface-subtle/50 transition-colors">
                    <td className="py-2.5 px-3 font-mono text-fg whitespace-nowrap">
                      {new Date(inc.started_at).toLocaleString(DEFAULT_LOCALE)}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-muted whitespace-nowrap">
                      {inc.ended_at ? new Date(inc.ended_at).toLocaleString(DEFAULT_LOCALE) : 'En curso'}
                    </td>
                    <td className="py-2.5 px-3 text-fg leading-relaxed">{inc.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal: Registrar Incidente Técnico */}
      {isRegisteringIncident && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-surface border border-default rounded-card max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-default pb-3">
              <h3 className="text-sm font-semibold text-fg">Registrar Incidente Técnico (R38)</h3>
              <button
                type="button"
                onClick={() => setIsRegisteringIncident(false)}
                className="text-muted hover:text-fg p-1 rounded-control cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {incidentModalError && (
              <div className="p-2.5 bg-danger-subtle border border-default rounded-control text-xs text-danger flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{incidentModalError}</span>
              </div>
            )}

            <form onSubmit={handleSaveIncident} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-fg mb-1">Fecha y hora de inicio</label>
                <input
                  type="datetime-local"
                  value={incidentForm.started_at}
                  onChange={e => setIncidentForm(prev => ({ ...prev, started_at: e.target.value }))}
                  className="w-full bg-surface-subtle border border-default text-fg text-xs rounded-control px-3 py-2 focus:outline-hidden focus:border-accent"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-fg mb-1">
                  Fecha y hora de término (opcional, en blanco si sigue en curso)
                </label>
                <input
                  type="datetime-local"
                  value={incidentForm.ended_at || ''}
                  onChange={e => setIncidentForm(prev => ({ ...prev, ended_at: e.target.value }))}
                  className="w-full bg-surface-subtle border border-default text-fg text-xs rounded-control px-3 py-2 focus:outline-hidden focus:border-accent"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-fg mb-1">Descripción del incidente</label>
                <textarea
                  rows={3}
                  value={incidentForm.description}
                  onChange={e => setIncidentForm(prev => ({ ...prev, description: e.target.value }))}
                  placeholder="Detalle de la falla técnica, corte de energía o conectividad..."
                  className="w-full bg-surface-subtle border border-default text-fg text-xs rounded-control px-3 py-2 focus:outline-hidden focus:border-accent"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-default">
                <button
                  type="button"
                  onClick={() => setIsRegisteringIncident(false)}
                  className="px-3 py-1.5 border border-default text-muted hover:text-fg text-xs rounded-control transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={incidentModalSaving}
                  className="px-4 py-1.5 bg-accent hover:bg-accent-hover text-accent-fg text-xs font-semibold rounded-control transition-colors flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  {incidentModalSaving ? (
                    <div className="w-3.5 h-3.5 border-2 border-accent-fg border-t-transparent rounded-full animate-spin" />
                  ) : null}
                  <span>Registrar</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
