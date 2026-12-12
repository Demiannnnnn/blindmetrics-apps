import React, { useEffect, useState } from 'react';
import { Building2, MapPin, CheckCircle2, AlertTriangle } from 'lucide-react';
import {
  employerGet,
  employerUpdate,
  EmployerProfile as IEmployerProfile,
} from '../api/tauri-bridge';
import { nationalId } from '../jurisdiction/nationalId';
import { describeError } from '../lib/errors';
import { CHILEAN_REGIONS } from '../lib/employer';

type EmployerKind = 'LEGAL_ENTITY' | 'NATURAL_PERSON';

function isEmployerKind(value: string): value is EmployerKind {
  return value === 'LEGAL_ENTITY' || value === 'NATURAL_PERSON';
}

/** Legal data of the employer: kind, name, national id and address (card 1 of EmployerProfile). The form state lives in EmployerProfile because a new workplace starts from this address. */
export const EmployerLegalForm: React.FC<{
  profile: IEmployerProfile;
  setProfile: React.Dispatch<React.SetStateAction<IEmployerProfile>>;
  onProfileUpdated?: () => void;
}> = ({ profile, setProfile, onProfileUpdated }) => {
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    let isMounted = true;

    employerGet()
      .then(p => {
        if (!isMounted) return;
        if (p) {
          setProfile({
            kind: p.kind,
            legal_name: p.legal_name,
            rut: p.rut,
            address: {
              street: p.address.street || '',
              number: p.address.number || '',
              floor: p.address.floor || '',
              office: p.address.office || '',
              commune: p.address.commune || '',
              city: p.address.city || '',
              region: p.address.region || 'Región Metropolitana de Santiago',
            },
          });
        }
        setLoadingProfile(false);
      })
      .catch(() => {
        if (isMounted) setLoadingProfile(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // --- Handlers: Employer Profile ---
  const handleProfileRutBlur = () => {
    if (profile.rut.trim()) {
      const formatted = nationalId.format(profile.rut);
      setProfile(prev => ({ ...prev, rut: formatted }));
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMessage(null);

    // Validations
    if (!profile.legal_name.trim() || profile.legal_name.trim().length < 2) {
      setProfileMessage({ type: 'error', text: 'La razón social o nombre debe tener al menos 2 caracteres.' });
      return;
    }
    if (!nationalId.validate(profile.rut)) {
      setProfileMessage({ type: 'error', text: 'El RUT ingresado no es válido (dígito verificador incorrecto).' });
      return;
    }
    if (!profile.address.street.trim() || profile.address.street.trim().length < 2) {
      setProfileMessage({ type: 'error', text: 'La calle de la dirección debe tener al menos 2 caracteres.' });
      return;
    }
    if (!profile.address.number.trim()) {
      setProfileMessage({ type: 'error', text: 'Debe ingresar el número de la dirección.' });
      return;
    }
    if (!profile.address.commune.trim()) {
      setProfileMessage({ type: 'error', text: 'Debe ingresar la comuna.' });
      return;
    }
    if (!profile.address.city.trim()) {
      setProfileMessage({ type: 'error', text: 'Debe ingresar la ciudad.' });
      return;
    }

    setSavingProfile(true);
    try {
      const saved = await employerUpdate(profile);
      setProfile(saved);
      setProfileMessage({ type: 'success', text: 'Datos del empleador actualizados correctamente.' });
      if (onProfileUpdated) onProfileUpdated();
    } catch (err) {
      setProfileMessage({ type: 'error', text: describeError(err, 'Error al guardar los datos del empleador.') });
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <>
      {/* Card 1: Datos del empleador */}
      <div className="bg-surface border border-default rounded-card p-5 space-y-4 shadow-xs">
        <div className="border-b border-default pb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-fg flex items-center gap-2">
              <Building2 className="w-4 h-4 text-accent" />
              Datos Legales del Empleador
            </h2>
            <p className="text-xs text-muted mt-0.5">
              Identificación jurídica obligatoria para emisión de comprobantes y reportes legales de asistencia.
            </p>
          </div>
        </div>

        {profileMessage && (
          <div
            className={`p-3 rounded-control border text-xs flex items-center gap-2 ${
              profileMessage.type === 'success'
                ? 'bg-success-subtle border-default text-success'
                : 'bg-danger-subtle border-default text-danger'
            }`}
          >
            {profileMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{profileMessage.text}</span>
          </div>
        )}

        {loadingProfile ? (
          <div className="py-8 flex items-center justify-center gap-2 text-xs text-muted">
            <div className="w-4 h-4 border-2 border-accent border-t-transparent rounded-full animate-spin" />
            <span>Cargando datos del empleador...</span>
          </div>
        ) : (
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-fg mb-1">Tipo de persona</label>
                <select
                  value={profile.kind}
                  onChange={e => {
                    const val = e.target.value;
                    if (isEmployerKind(val)) {
                      setProfile(prev => ({ ...prev, kind: val }));
                    }
                  }}
                  className="w-full bg-surface-subtle border border-default text-fg text-xs rounded-control px-3 py-2 focus:outline-hidden focus:border-accent"
                >
                  <option value="LEGAL_ENTITY">Persona Jurídica (SpA, SA, Ltda)</option>
                  <option value="NATURAL_PERSON">Persona Natural</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-fg mb-1">
                  {profile.kind === 'LEGAL_ENTITY' ? 'Razón Social' : 'Nombre Completo'}
                </label>
                <input
                  type="text"
                  value={profile.legal_name}
                  onChange={e => setProfile(prev => ({ ...prev, legal_name: e.target.value }))}
                  placeholder="Ej. Acme Servicios SpA"
                  className="w-full bg-surface-subtle border border-default text-fg text-xs rounded-control px-3 py-2 focus:outline-hidden focus:border-accent"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-fg mb-1">{nationalId.label} del empleador</label>
                <input
                  type="text"
                  value={profile.rut}
                  onChange={e => setProfile(prev => ({ ...prev, rut: e.target.value }))}
                  onBlur={handleProfileRutBlur}
                  placeholder={nationalId.placeholder}
                  className="w-full bg-surface-subtle border border-default text-fg text-xs rounded-control px-3 py-2 focus:outline-hidden focus:border-accent font-mono"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-default">
              <h3 className="text-xs font-semibold text-fg mb-3 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-accent" />
                Dirección de Casa Matriz
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-fg mb-1">Calle</label>
                  <input
                    type="text"
                    value={profile.address.street}
                    onChange={e =>
                      setProfile(prev => ({
                        ...prev,
                        address: { ...prev.address, street: e.target.value },
                      }))
                    }
                    placeholder="Av. Apoquindo"
                    className="w-full bg-surface-subtle border border-default text-fg text-xs rounded-control px-3 py-2 focus:outline-hidden focus:border-accent"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-fg mb-1">Número</label>
                  <input
                    type="text"
                    value={profile.address.number}
                    onChange={e =>
                      setProfile(prev => ({
                        ...prev,
                        address: { ...prev.address, number: e.target.value },
                      }))
                    }
                    placeholder="1234"
                    className="w-full bg-surface-subtle border border-default text-fg text-xs rounded-control px-3 py-2 focus:outline-hidden focus:border-accent"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-medium text-fg mb-1">Piso</label>
                    <input
                      type="text"
                      value={profile.address.floor || ''}
                      onChange={e =>
                        setProfile(prev => ({
                          ...prev,
                          address: { ...prev.address, floor: e.target.value },
                        }))
                      }
                      placeholder="5"
                      className="w-full bg-surface-subtle border border-default text-fg text-xs rounded-control px-2 py-2 focus:outline-hidden focus:border-accent"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-fg mb-1">Oficina</label>
                    <input
                      type="text"
                      value={profile.address.office || ''}
                      onChange={e =>
                        setProfile(prev => ({
                          ...prev,
                          address: { ...prev.address, office: e.target.value },
                        }))
                      }
                      placeholder="501"
                      className="w-full bg-surface-subtle border border-default text-fg text-xs rounded-control px-2 py-2 focus:outline-hidden focus:border-accent"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-fg mb-1">Comuna</label>
                  <input
                    type="text"
                    value={profile.address.commune}
                    onChange={e =>
                      setProfile(prev => ({
                        ...prev,
                        address: { ...prev.address, commune: e.target.value },
                      }))
                    }
                    placeholder="Las Condes"
                    className="w-full bg-surface-subtle border border-default text-fg text-xs rounded-control px-3 py-2 focus:outline-hidden focus:border-accent"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-fg mb-1">Ciudad</label>
                  <input
                    type="text"
                    value={profile.address.city}
                    onChange={e =>
                      setProfile(prev => ({
                        ...prev,
                        address: { ...prev.address, city: e.target.value },
                      }))
                    }
                    placeholder="Santiago"
                    className="w-full bg-surface-subtle border border-default text-fg text-xs rounded-control px-3 py-2 focus:outline-hidden focus:border-accent"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-fg mb-1">Región</label>
                  <select
                    value={profile.address.region}
                    onChange={e =>
                      setProfile(prev => ({
                        ...prev,
                        address: { ...prev.address, region: e.target.value },
                      }))
                    }
                    className="w-full bg-surface-subtle border border-default text-fg text-xs rounded-control px-3 py-2 focus:outline-hidden focus:border-accent"
                  >
                    {CHILEAN_REGIONS.map(reg => (
                      <option key={reg} value={reg}>
                        {reg}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={savingProfile}
                className="px-4 py-2 bg-accent hover:bg-accent-hover text-accent-fg text-xs font-semibold rounded-control transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {savingProfile ? (
                  <div className="w-3.5 h-3.5 border-2 border-accent-fg border-t-transparent rounded-full animate-spin" />
                ) : null}
                <span>Guardar datos de la empresa</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </>
  );
};
