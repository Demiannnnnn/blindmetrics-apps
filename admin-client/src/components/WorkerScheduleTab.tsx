import React from 'react';
import type { ScheduleInput, WorkerResponse } from '../api/tauri-bridge';
import { ScheduleEditor } from './ScheduleEditor';
import {
  JOURNEY_TYPE_LABELS,
  WEEKDAY_NAMES,
  calculateDayHours,
  calculateWeeklyTotalHours,
  formatMinutes,
} from '../lib/schedule';
import { EXEMPTION_LABEL } from '../jurisdiction/cl/labels';
import { btn } from './workerDetailShared';

export interface WorkerScheduleTabProps {
  worker: WorkerResponse;
  busy: boolean;
  editingSchedule: boolean;
  setEditingSchedule: React.Dispatch<React.SetStateAction<boolean>>;
  scheduleDraft: ScheduleInput;
  setScheduleDraft: React.Dispatch<React.SetStateAction<ScheduleInput>>;
  scheduleServerWarnings: string[];
  saveSchedule: () => Promise<void>;
}

/** Schedule tab of the worker detail: agreed journey and its editor. */
export const WorkerScheduleTab: React.FC<WorkerScheduleTabProps> = ({
  worker,
  busy,
  editingSchedule,
  setEditingSchedule,
  scheduleDraft,
  setScheduleDraft,
  scheduleServerWarnings,
  saveSchedule,
}) => (
  <div className="space-y-4">
    {worker.art22_exempt ? (
      <div className="p-5 bg-surface border border-default rounded-card space-y-2">
        <h4 className="text-sm font-semibold text-fg">
          {EXEMPTION_LABEL}
        </h4>
        <p className="text-xs text-muted leading-relaxed">
          Este trabajador está contratado bajo el artículo 22 inciso 2° del Código del
          Trabajo. No cuenta con una jornada laboral pactada ni está sujeto a registro de
          asistencia y jornada (ATT-12).
        </p>
      </div>
    ) : editingSchedule ? (
      <div className="p-4 bg-surface border border-default rounded-card space-y-4">
        <div className="flex items-center justify-between border-b border-default pb-2">
          <h4 className="text-xs font-semibold text-fg uppercase tracking-wide">
            Cambiar Jornada Pactada
          </h4>
          <button
            onClick={() => setEditingSchedule(false)}
            className="text-xs text-muted hover:text-fg"
          >
            Cancelar
          </button>
        </div>
        <ScheduleEditor
          value={scheduleDraft}
          onChange={setScheduleDraft}
          workMode={worker.work_mode}
          serverWarnings={scheduleServerWarnings}
        />
        <div className="flex justify-end gap-2 pt-2 border-t border-default">
          <button
            type="button"
            onClick={() => setEditingSchedule(false)}
            className="px-3 py-1.5 bg-surface-subtle text-fg rounded-control text-xs"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={saveSchedule}
            className="px-4 py-1.5 bg-accent hover:bg-accent-hover text-accent-fg rounded-control text-xs font-semibold"
          >
            {busy ? 'Guardando…' : 'Guardar Nueva Versión'}
          </button>
        </div>
      </div>
    ) : worker.schedule ? (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="space-y-0.5">
            <h4 className="text-xs font-semibold text-fg uppercase tracking-wide">
              Jornada Pactada Vigente
            </h4>
            <p className="text-xs text-muted">
              Rige desde: <span className="font-medium text-fg">{worker.schedule.effective_from || '—'}</span>
              {worker.schedule.requested_by && (
                <span> · Solicitada por: {worker.schedule.requested_by === 'EMPLOYER' ? 'Empleador' : 'Trabajador'}</span>
              )}
            </p>
          </div>
          {worker.status !== 'REVOKED' && (
            <button
              onClick={() => setEditingSchedule(true)}
              className={`${btn} bg-accent hover:bg-accent-hover text-accent-fg`}
            >
              Cambiar jornada
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3 bg-surface border border-default rounded-card">
            <p className="text-[11px] text-muted">Tipo de Jornada</p>
            <p className="text-xs font-semibold text-fg mt-0.5">
              {JOURNEY_TYPE_LABELS[worker.schedule.journey_type] || worker.schedule.journey_type}
            </p>
          </div>
          <div className="p-3 bg-surface border border-default rounded-card">
            <p className="text-[11px] text-muted">Total Semanal</p>
            <p className="text-xs font-semibold text-fg mt-0.5">
              {calculateWeeklyTotalHours(
                worker.schedule.days,
                worker.schedule.break_counts_as_work,
              ).toFixed(1)}{' '}
              horas
            </p>
          </div>
          <div className="p-3 bg-surface border border-default rounded-card">
            <p className="text-[11px] text-muted">Colación Imputable</p>
            <p className="text-xs font-semibold text-fg mt-0.5">
              {worker.schedule.break_counts_as_work ? 'Sí (cuenta como trabajo)' : 'No'}
            </p>
          </div>
        </div>

        {/* Days Table */}
        <div className="border border-default rounded-card overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-surface-subtle border-b border-default text-muted font-medium text-[11px]">
                <th className="py-2 px-3">Día</th>
                <th className="py-2 px-3">Entrada</th>
                <th className="py-2 px-3">Salida</th>
                <th className="py-2 px-3">Colación</th>
                <th className="py-2 px-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-default bg-surface">
              {[1, 2, 3, 4, 5, 6, 7].map(weekday => {
                const day = worker.schedule?.days.find(d => d.weekday === weekday);
                const hours = day
                  ? calculateDayHours(day, worker.schedule?.break_counts_as_work ?? false)
                  : 0;
                return (
                  <tr key={weekday} className={day ? 'text-fg' : 'text-muted bg-surface-subtle/20'}>
                    <td className="py-2 px-3 font-medium">{WEEKDAY_NAMES[weekday]}</td>
                    <td className="py-2 px-3">{day ? day.start : '—'}</td>
                    <td className="py-2 px-3">{day ? day.end : '—'}</td>
                    <td className="py-2 px-3">
                      {day && day.break_start && day.break_end
                        ? `${day.break_start} - ${day.break_end}`
                        : '—'}
                    </td>
                    <td className="py-2 px-3 text-right font-mono">
                      {day ? formatMinutes(hours * 60) : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {worker.schedule.disconnection && (
          <div className="p-3 bg-surface border border-default rounded-card text-xs space-y-1">
            <p className="font-semibold text-fg">Franja de Desconexión Digital:</p>
            <p className="text-muted">
              {worker.schedule.disconnection.start} a {worker.schedule.disconnection.end} (≥
              12 h continuas)
            </p>
          </div>
        )}
      </div>
    ) : (
      <div className="p-5 bg-surface border border-default rounded-card text-center space-y-2">
        <p className="text-xs text-muted">No hay jornada configurada para este trabajador.</p>
        {worker.status !== 'REVOKED' && (
          <button
            onClick={() => setEditingSchedule(true)}
            className="px-3 py-1.5 bg-accent hover:bg-accent-hover text-accent-fg text-xs font-semibold rounded-control"
          >
            Configurar jornada
          </button>
        )}
      </div>
    )}
  </div>
);
