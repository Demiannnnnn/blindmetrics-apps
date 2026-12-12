import React, { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import {
  attendanceSettingsGet,
  attendanceSettingsUpdate,
  AttendanceSettings,
} from '../api/tauri-bridge';
import { describeError } from '../lib/errors';
import { LABOUR_RULES } from '../jurisdiction/labourRules';

/** Missing-mark alerts setting (card 3 of EmployerProfile). */
export const AttendanceSettingsPanel: React.FC = () => {
  // Settings state
  const [settings, setSettings] = useState<AttendanceSettings>({ missing_mark_alerts: true });
  const [updatingSettings, setUpdatingSettings] = useState(false);
  const [settingsFeedback, setSettingsFeedback] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    attendanceSettingsGet()
      .then(s => {
        if (!isMounted) return;
        setSettings(s);
      })
      .catch(() => {});

    return () => {
      isMounted = false;
    };
  }, []);

  // --- Handlers: Settings ---
  const handleToggleAlerts = async () => {
    const newVal = !settings.missing_mark_alerts;
    setUpdatingSettings(true);
    setSettingsFeedback(null);
    try {
      const updated = await attendanceSettingsUpdate(newVal);
      setSettings(updated);
      setSettingsFeedback('Configuración guardada.');
      setTimeout(() => setSettingsFeedback(null), 3000);
    } catch (err) {
      alert(describeError(err, 'Error al actualizar configuración de alertas.'));
    } finally {
      setUpdatingSettings(false);
    }
  };

  return (
    <>
      {/* Card 3: Alertas de marcación (R38 art. 45.1) */}
      <div className="bg-surface border border-default rounded-card p-5 space-y-4 shadow-xs">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-fg flex items-center gap-2">
              <Bell className="w-4 h-4 text-accent" />
              Alertas por Marcas Faltantes (R38 art. 45.1)
            </h2>
            <p className="text-xs text-muted leading-relaxed max-w-2xl">
              Conforme al art. 45.1 de la Resolución Exenta N°38 de la Dirección del Trabajo, el sistema genera
              alertas por correo electrónico transcurridos <strong>{LABOUR_RULES.missingMarkGraceMin} minutos</strong> desde la hora de inicio o término
              pactada sin que se haya registrado la marcación respectiva. La alerta se remite al trabajador con copia al
              empleador.
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {settingsFeedback && <span className="text-xs text-success font-medium">{settingsFeedback}</span>}
            <button
              type="button"
              onClick={handleToggleAlerts}
              disabled={updatingSettings}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                settings.missing_mark_alerts ? 'bg-accent' : 'bg-surface-subtle border border-default'
              }`}
              role="switch"
              aria-checked={settings.missing_mark_alerts}
              aria-label="Alertas por marcas faltantes"
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  settings.missing_mark_alerts ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>
      </div>
    </>
  );
};
