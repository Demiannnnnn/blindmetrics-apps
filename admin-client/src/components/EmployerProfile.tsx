import React, { useState } from 'react';
import { Building2 } from 'lucide-react';
import type { EmployerProfile as IEmployerProfile } from '../api/tauri-bridge';
import { CHILEAN_REGIONS, formatAddress } from '../lib/employer';
import { AttendanceSettingsPanel } from './AttendanceSettingsPanel';
import { EmployerLegalForm } from './EmployerLegalForm';
import { TechnicalIncidentsPanel } from './TechnicalIncidentsPanel';
import { WorkplacesPanel } from './WorkplacesPanel';

export { CHILEAN_REGIONS, formatAddress };

/** Employer & legal parameters screen; each card lives in its own component (PORT-07). */
export const EmployerProfile: React.FC<{ onProfileUpdated?: () => void }> = ({ onProfileUpdated }) => {
  // Employer form state
  const [profile, setProfile] = useState<IEmployerProfile>({
    kind: 'LEGAL_ENTITY',
    legal_name: '',
    rut: '',
    address: {
      street: '',
      number: '',
      floor: '',
      office: '',
      commune: '',
      city: '',
      region: 'Región Metropolitana de Santiago',
    },
  });

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold text-fg flex items-center gap-2">
          <Building2 className="w-6 h-6 text-accent" />
          Empresa & Parámetros Legales
        </h1>
        <p className="text-xs text-muted mt-0.5">
          Razón social, RUT, lugares de trabajo y parámetros obligatorios según Resolución Exenta N°38 (R38).
        </p>
      </div>

      <EmployerLegalForm profile={profile} setProfile={setProfile} onProfileUpdated={onProfileUpdated} />
      <WorkplacesPanel employerAddress={profile.address} />
      <AttendanceSettingsPanel />
      <TechnicalIncidentsPanel />
    </div>
  );
};
