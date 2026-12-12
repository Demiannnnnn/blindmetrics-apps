import React from 'react';
import { AlertTriangle } from 'lucide-react';
import type { Workplace } from '../api/tauri-bridge';

/** Confirmation dialog before deleting a workplace (extracted from WorkplacesPanel, PORT-07). */
export const WorkplaceDeleteDialog: React.FC<{
  workplace: Workplace;
  onCancel: () => void;
  onConfirm: () => void;
}> = ({ workplace, onCancel, onConfirm }) => (
  <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
    <div className="bg-surface border border-default rounded-card max-w-sm w-full p-5 space-y-4 shadow-xl">
      <div className="flex items-center gap-2.5 text-danger">
        <AlertTriangle className="w-5 h-5 shrink-0" />
        <h3 className="text-sm font-semibold">¿Eliminar lugar de trabajo?</h3>
      </div>
      <p className="text-xs text-muted leading-relaxed">
        ¿Estás seguro de que deseas eliminar el lugar de trabajo{' '}
        <strong className="text-fg">{workplace.name}</strong>? Esta acción no se puede deshacer.
      </p>
      <div className="flex justify-end gap-2 pt-2 border-t border-default">
        <button
          type="button"
          onClick={onCancel}
          className="px-3 py-1.5 border border-default text-muted hover:text-fg text-xs rounded-control transition-colors cursor-pointer"
        >
          Cancelar
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="px-3 py-1.5 bg-danger hover:bg-danger/90 text-white text-xs font-semibold rounded-control transition-colors cursor-pointer"
        >
          Eliminar
        </button>
      </div>
    </div>
  </div>
);
