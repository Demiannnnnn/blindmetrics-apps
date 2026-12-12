import React, { useEffect, useState } from 'react';
import { MapPin, Plus, Pencil, Trash2, AlertTriangle, X } from 'lucide-react';
import {
  workplacesList,
  workplacesCreate,
  workplacesUpdate,
  workplacesDelete,
  EmployerProfile as IEmployerProfile,
  Workplace,
  WorkplaceForm,
} from '../api/tauri-bridge';
import { WorkplaceDeleteDialog } from './WorkplaceDeleteDialog';
import { describeError } from '../lib/errors';
import { CHILEAN_REGIONS, formatAddress } from '../lib/employer';

/** Workplaces list with its create, edit and delete modals (card 2 of EmployerProfile). A new workplace starts from the employer address being edited. */
export const WorkplacesPanel: React.FC<{ employerAddress: IEmployerProfile['address'] }> = ({ employerAddress }) => {
  // Workplaces state
  const [workplaces, setWorkplaces] = useState<Workplace[]>([]);
  const [loadingWorkplaces, setLoadingWorkplaces] = useState(true);
  const [editingWorkplace, setEditingWorkplace] = useState<Workplace | null>(null);
  const [isCreatingWorkplace, setIsCreatingWorkplace] = useState(false);
  const [deletingWorkplace, setDeletingWorkplace] = useState<Workplace | null>(null);
  const [workplaceForm, setWorkplaceForm] = useState<WorkplaceForm>({
    name: '',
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
  const [workplaceModalError, setWorkplaceModalError] = useState<string | null>(null);
  const [workplaceModalSaving, setWorkplaceModalSaving] = useState(false);

  useEffect(() => {
    let isMounted = true;

    workplacesList()
      .then(list => {
        if (!isMounted) return;
        setWorkplaces(list);
        setLoadingWorkplaces(false);
      })
      .catch(() => {
        if (isMounted) setLoadingWorkplaces(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // --- Handlers: Workplaces ---
  const openCreateWorkplaceModal = () => {
    setWorkplaceForm({
      name: '',
      address: {
        street: employerAddress.street || '',
        number: employerAddress.number || '',
        floor: employerAddress.floor || '',
        office: employerAddress.office || '',
        commune: employerAddress.commune || '',
        city: employerAddress.city || '',
        region: employerAddress.region || 'Región Metropolitana de Santiago',
      },
    });
    setWorkplaceModalError(null);
    setIsCreatingWorkplace(true);
  };

  const openEditWorkplaceModal = (wp: Workplace) => {
    setEditingWorkplace(wp);
    setWorkplaceForm({
      name: wp.name,
      address: {
        street: wp.address.street || '',
        number: wp.address.number || '',
        floor: wp.address.floor || '',
        office: wp.address.office || '',
        commune: wp.address.commune || '',
        city: wp.address.city || '',
        region: wp.address.region || 'Región Metropolitana de Santiago',
      },
    });
    setWorkplaceModalError(null);
  };

  const handleSaveWorkplace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workplaceForm.name.trim()) {
      setWorkplaceModalError('El nombre del lugar de trabajo es obligatorio.');
      return;
    }
    if (!workplaceForm.address.street.trim() || !workplaceForm.address.number.trim()) {
      setWorkplaceModalError('Debe ingresar la calle y número de la dirección.');
      return;
    }
    if (!workplaceForm.address.commune.trim() || !workplaceForm.address.city.trim()) {
      setWorkplaceModalError('Debe ingresar la comuna y ciudad.');
      return;
    }

    setWorkplaceModalSaving(true);
    setWorkplaceModalError(null);
    try {
      if (editingWorkplace) {
        const updated = await workplacesUpdate(editingWorkplace.id, workplaceForm);
        setWorkplaces(prev => prev.map(w => (w.id === updated.id ? updated : w)));
        setEditingWorkplace(null);
      } else {
        const created = await workplacesCreate(workplaceForm);
        setWorkplaces(prev => [...prev, created]);
        setIsCreatingWorkplace(false);
      }
    } catch (err) {
      setWorkplaceModalError(describeError(err, 'Error al guardar el lugar de trabajo.'));
    } finally {
      setWorkplaceModalSaving(false);
    }
  };

  const handleDeleteWorkplace = async () => {
    if (!deletingWorkplace) return;
    try {
      await workplacesDelete(deletingWorkplace.id);
      setWorkplaces(prev => prev.filter(w => w.id !== deletingWorkplace.id));
      setDeletingWorkplace(null);
    } catch (err) {
      alert(describeError(err, 'No se pudo eliminar el lugar de trabajo.'));
    }
  };

  return (
    <>
      {/* Card 2: Lugares de trabajo */}
      <div className="bg-surface border border-default rounded-card p-5 space-y-4 shadow-xs">
        <div className="border-b border-default pb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-fg flex items-center gap-2">
              <MapPin className="w-4 h-4 text-accent" />
              Lugares de Trabajo
            </h2>
            <p className="text-xs text-muted mt-0.5">
              Establecimientos, sucursales y faenas donde los trabajadores prestan servicios presenciales o mixtos.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateWorkplaceModal}
            className="px-3 py-1.5 bg-accent hover:bg-accent-hover text-accent-fg text-xs font-semibold rounded-control transition-colors flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Agregar lugar</span>
          </button>
        </div>

        {loadingWorkplaces ? (
          <div className="py-6 flex items-center justify-center gap-2 text-xs text-muted">
            <div className="w-4 h-4 border-2 border-accent border-t-transparent rounded-full animate-spin" />
            <span>Cargando lugares de trabajo...</span>
          </div>
        ) : workplaces.length === 0 ? (
          <div className="py-8 text-center text-xs text-muted space-y-1">
            <p>No hay lugares de trabajo registrados.</p>
            <p className="text-muted/80">
              Agrega al menos un lugar (ej. Casa Matriz o Sucursal) para asignarlo a tus trabajadores.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-default text-muted font-medium">
                  <th className="py-2.5 px-3">Nombre</th>
                  <th className="py-2.5 px-3">Dirección</th>
                  <th className="py-2.5 px-3 text-center">Trabajadores Asignados</th>
                  <th className="py-2.5 px-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-default">
                {workplaces.map(wp => {
                  const inUse = (wp.assigned_workers_count ?? 0) > 0;
                  return (
                    <tr key={wp.id} className="hover:bg-surface-subtle/50 transition-colors">
                      <td className="py-2.5 px-3 font-medium text-fg">{wp.name}</td>
                      <td className="py-2.5 px-3 text-muted">{formatAddress(wp.address)}</td>
                      <td className="py-2.5 px-3 text-center">
                        <span className="inline-block px-2 py-0.5 rounded-full bg-surface-subtle border border-default text-xs font-mono">
                          {wp.assigned_workers_count ?? 0}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditWorkplaceModal(wp)}
                            className="p-1 rounded-control text-muted hover:text-fg hover:bg-surface-subtle transition-colors cursor-pointer"
                            title="Editar lugar de trabajo"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingWorkplace(wp)}
                            disabled={inUse}
                            className={`p-1 rounded-control transition-colors ${
                              inUse
                                ? 'text-muted/40 cursor-not-allowed'
                                : 'text-danger hover:bg-danger-subtle cursor-pointer'
                            }`}
                            title={
                              inUse
                                ? 'No se puede eliminar: tiene trabajadores asignados'
                                : 'Eliminar lugar de trabajo'
                            }
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal: Crear / Editar Lugar de Trabajo */}
      {(isCreatingWorkplace || editingWorkplace) && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-surface border border-default rounded-card max-w-lg w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-default pb-3">
              <h3 className="text-sm font-semibold text-fg">
                {editingWorkplace ? 'Editar Lugar de Trabajo' : 'Nuevo Lugar de Trabajo'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setIsCreatingWorkplace(false);
                  setEditingWorkplace(null);
                }}
                className="text-muted hover:text-fg p-1 rounded-control cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {workplaceModalError && (
              <div className="p-2.5 bg-danger-subtle border border-default rounded-control text-xs text-danger flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{workplaceModalError}</span>
              </div>
            )}

            <form onSubmit={handleSaveWorkplace} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-fg mb-1">Nombre del lugar</label>
                <input
                  type="text"
                  value={workplaceForm.name}
                  onChange={e => setWorkplaceForm(prev => ({ ...prev, name: e.target.value }))}
                  placeholder="Ej. Casa Matriz o Sucursal Las Condes"
                  className="w-full bg-surface-subtle border border-default text-fg text-xs rounded-control px-3 py-2 focus:outline-hidden focus:border-accent"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-fg mb-1">Calle</label>
                  <input
                    type="text"
                    value={workplaceForm.address.street}
                    onChange={e =>
                      setWorkplaceForm(prev => ({
                        ...prev,
                        address: { ...prev.address, street: e.target.value },
                      }))
                    }
                    placeholder="Av. Providencia"
                    className="w-full bg-surface-subtle border border-default text-fg text-xs rounded-control px-3 py-2 focus:outline-hidden focus:border-accent"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-fg mb-1">Número</label>
                  <input
                    type="text"
                    value={workplaceForm.address.number}
                    onChange={e =>
                      setWorkplaceForm(prev => ({
                        ...prev,
                        address: { ...prev.address, number: e.target.value },
                      }))
                    }
                    placeholder="1234"
                    className="w-full bg-surface-subtle border border-default text-fg text-xs rounded-control px-3 py-2 focus:outline-hidden focus:border-accent"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-fg mb-1">Piso (opcional)</label>
                  <input
                    type="text"
                    value={workplaceForm.address.floor || ''}
                    onChange={e =>
                      setWorkplaceForm(prev => ({
                        ...prev,
                        address: { ...prev.address, floor: e.target.value },
                      }))
                    }
                    placeholder="2"
                    className="w-full bg-surface-subtle border border-default text-fg text-xs rounded-control px-3 py-2 focus:outline-hidden focus:border-accent"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-fg mb-1">Oficina (opcional)</label>
                  <input
                    type="text"
                    value={workplaceForm.address.office || ''}
                    onChange={e =>
                      setWorkplaceForm(prev => ({
                        ...prev,
                        address: { ...prev.address, office: e.target.value },
                      }))
                    }
                    placeholder="201"
                    className="w-full bg-surface-subtle border border-default text-fg text-xs rounded-control px-3 py-2 focus:outline-hidden focus:border-accent"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-fg mb-1">Comuna</label>
                  <input
                    type="text"
                    value={workplaceForm.address.commune}
                    onChange={e =>
                      setWorkplaceForm(prev => ({
                        ...prev,
                        address: { ...prev.address, commune: e.target.value },
                      }))
                    }
                    placeholder="Providencia"
                    className="w-full bg-surface-subtle border border-default text-fg text-xs rounded-control px-3 py-2 focus:outline-hidden focus:border-accent"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-fg mb-1">Ciudad</label>
                  <input
                    type="text"
                    value={workplaceForm.address.city}
                    onChange={e =>
                      setWorkplaceForm(prev => ({
                        ...prev,
                        address: { ...prev.address, city: e.target.value },
                      }))
                    }
                    placeholder="Santiago"
                    className="w-full bg-surface-subtle border border-default text-fg text-xs rounded-control px-3 py-2 focus:outline-hidden focus:border-accent"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-fg mb-1">Región</label>
                <select
                  value={workplaceForm.address.region}
                  onChange={e =>
                    setWorkplaceForm(prev => ({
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

              <div className="flex justify-end gap-2 pt-3 border-t border-default">
                <button
                  type="button"
                  onClick={() => {
                    setIsCreatingWorkplace(false);
                    setEditingWorkplace(null);
                  }}
                  className="px-3 py-1.5 border border-default text-muted hover:text-fg text-xs rounded-control transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={workplaceModalSaving}
                  className="px-4 py-1.5 bg-accent hover:bg-accent-hover text-accent-fg text-xs font-semibold rounded-control transition-colors flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  {workplaceModalSaving ? (
                    <div className="w-3.5 h-3.5 border-2 border-accent-fg border-t-transparent rounded-full animate-spin" />
                  ) : null}
                  <span>Guardar</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Confirmar Eliminar Lugar de Trabajo */}
      {deletingWorkplace && (
        <WorkplaceDeleteDialog
          workplace={deletingWorkplace}
          onCancel={() => setDeletingWorkplace(null)}
          onConfirm={handleDeleteWorkplace}
        />
      )}
    </>
  );
};
