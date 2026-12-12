import React from 'react';
import { Clock } from 'lucide-react';
import type { WorkerItem, WorkerResponse } from '../api/tauri-bridge';
import type { DaySummary } from '../api/types';
import {
  formatR38DayDate,
  formatR38Time,
  attendanceAlertInfo,
  describeDayStatus,
  effectiveTs,
  sortMarksByEffective,
  MARK_TYPE_SHORT,
} from '../lib/attendance';
import { DEFAULT_TIMEZONE } from '../jurisdiction/labourRules';
import { EXEMPTION_LABEL } from '../jurisdiction/cl/labels';

export interface WorkerAttendanceTabProps {
  worker: WorkerResponse;
  attendanceDaysList: DaySummary[] | null;
  attendanceLoading: boolean;
  attendanceError: string | null;
  initial: WorkerItem;
  onClose: () => void;
  onNavigateToAttendance?: ((workerId?: string) => void);
}

/** Attendance tab of the worker detail: last 7 days (RF-ADMIN-15-7). */
export const WorkerAttendanceTab: React.FC<WorkerAttendanceTabProps> = ({
  worker,
  attendanceDaysList,
  attendanceLoading,
  attendanceError,
  initial,
  onClose,
  onNavigateToAttendance,
}) => (
  <div className="space-y-4">
    {worker.art22_exempt ? (
      <div className="p-5 bg-surface border border-default rounded-card space-y-2">
        <h4 className="text-sm font-semibold text-fg">
          {EXEMPTION_LABEL}
        </h4>
        <p className="text-xs text-muted leading-relaxed">
          Este trabajador está exento de control de asistencia de acuerdo con la legislación laboral chilena (ATT-12).
        </p>
      </div>
    ) : (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-xs font-semibold text-fg uppercase tracking-wide">
              Últimos 7 Días de Asistencia
            </h4>
            <p className="text-xs text-muted">
              Resumen legal según R38 (marcas, jornada pactada y balance de horas).
            </p>
          </div>
          {onNavigateToAttendance && (
            <button
              onClick={() => {
                onClose();
                onNavigateToAttendance(initial.id);
              }}
              className="px-3.5 py-1.5 bg-accent hover:bg-accent-hover text-accent-fg text-xs font-semibold rounded-control flex items-center gap-1.5 transition"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Ver marcas y correcciones (AS2)</span>
            </button>
          )}
        </div>

        {attendanceLoading && (
          <div className="p-8 text-center text-xs text-muted">
            Cargando registros de los últimos 7 días...
          </div>
        )}

        {attendanceError && (
          <div className="p-3 bg-danger-subtle text-danger border border-default rounded-card text-xs">
            {attendanceError}
          </div>
        )}

        {!attendanceLoading && !attendanceError && attendanceDaysList && (
          attendanceDaysList.length === 0 ? (
            <div className="p-6 bg-surface border border-default rounded-card text-center text-xs text-muted">
              Sin registros de asistencia en los últimos 7 días.
            </div>
          ) : (
            <div className="border border-default rounded-card overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-surface-subtle border-b border-default text-muted font-medium text-[11px]">
                    <th className="py-2 px-3">Fecha</th>
                    <th className="py-2 px-3">Marcas</th>
                    <th className="py-2 px-3">Jornada Pactada</th>
                    <th className="py-2 px-3">Trabajado</th>
                    <th className="py-2 px-3">Faltante / Extra</th>
                    <th className="py-2 px-3">Observaciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-default bg-surface">
                  {attendanceDaysList.map(d => {
                    const hasOffline = d.marks.some(m => m.offline);
                    const hasCorrections = d.marks.some(m => m.source === 'CORRECTION' || m.corrected_by);
                    const hasMismatch = d.marks.some(m => m.hash_verified === false);

                    return (
                      <tr key={d.date} className="hover:bg-surface-subtle/40">
                        <td className="py-2 px-3 font-medium text-fg">
                          {formatR38DayDate(d.date)}
                        </td>
                        <td className="py-2 px-3">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {d.marks.length === 0 ? (
                              <span className="font-mono text-fg">0</span>
                            ) : (
                              sortMarksByEffective(d.marks).map(m => (
                                <span
                                  key={m.id}
                                  className="px-1.5 py-0.5 bg-surface-subtle border border-default rounded-sm text-[10px] font-mono text-fg"
                                >
                                  {MARK_TYPE_SHORT[m.type] || m.type}{' '}
                                  {formatR38Time(
                                    effectiveTs(m),
                                    d.timezone || initial.timezone || DEFAULT_TIMEZONE,
                                  )}
                                </span>
                              ))
                            )}
                            {hasOffline && (
                              <span className="px-1.5 py-0.2 bg-warning-subtle text-warning border border-warning/30 rounded text-[10px]">
                                Sin conexión
                              </span>
                            )}
                            {hasCorrections && (
                              <span className="px-1.5 py-0.2 bg-info-subtle text-info border border-info/30 rounded text-[10px]">
                                Corregida
                              </span>
                            )}
                            {hasMismatch && (
                              <span className="px-1.5 py-0.2 bg-danger-subtle text-danger border border-danger/30 rounded text-[10px] font-semibold">
                                Integridad: no coincide
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2 px-3 font-mono text-muted">
                          {d.agreed ? `${d.agreed.start.slice(0, 5)} - ${d.agreed.end.slice(0, 5)}` : 'Libre'}
                        </td>
                        <td className="py-2 px-3 font-mono font-medium text-fg">
                          {describeDayStatus(d)}
                          {d.absence_abbreviation && (
                            <span className="text-muted"> · {d.absence_abbreviation}</span>
                          )}
                        </td>
                        <td className="py-2 px-3 font-mono text-[11px]">
                          {d.missing && d.missing !== '-00:00:00' && (
                            <span className="text-danger mr-1.5">{d.missing}</span>
                          )}
                          {d.extra && d.extra !== '+00:00:00' && (
                            <span className="text-success">{d.extra}</span>
                          )}
                          {(!d.missing || d.missing === '-00:00:00') && (!d.extra || d.extra === '+00:00:00') && (
                            <span className="text-muted">0 min</span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-[11px] text-muted">
                          {d.anomalies.length > 0
                            ? d.anomalies.map((code, idx) => {
                                const info = attendanceAlertInfo(code);
                                return (
                                  <span key={idx} title={info.hint || undefined}>
                                    {idx > 0 ? ', ' : ''}
                                    {info.label}
                                  </span>
                                );
                              })
                            : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}
      </div>
    )}
  </div>
);
