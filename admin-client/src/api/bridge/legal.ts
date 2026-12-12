// admin-client/src/api/bridge/legal.ts — Legal documents, terms acceptance and external links (ADMIN-13).

import { invoke, isTauri } from '@tauri-apps/api/core';
import type {
  LegalDocumentsBundle,
  LegalStatus,
  TermsAcceptanceResponse,
} from '../types';
import { isDemoMode } from './common';
import { requireTauri } from './internal';

// ---------------------------------------------------------------- legal (TASK-ADMIN-13)

export async function legalDocuments(): Promise<LegalDocumentsBundle> {
  if (isTauri()) return await invoke<LegalDocumentsBundle>('legal_documents');
  if (isDemoMode) {
    return {
      employer_terms: {
        document: 'EMPLOYER_TERMS',
        title: 'Términos y Condiciones del Servicio Telemetry para Empleadores',
        version: '2026-10-11',
        hash: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
        content: '# Términos y Condiciones del Servicio Telemetry para Empleadores\n\nVersión 2026-10-11\n\nEstos términos regulan el uso de la plataforma...',
      },
      privacy_policy: {
        document: 'PRIVACY_POLICY',
        title: 'Política de Privacidad de Telemetry',
        version: '2026-10-11',
        hash: 'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789',
        content: '# Política de Privacidad de Telemetry\n\nVersión 2026-10-11\n\nTelemetry aplica el principio de privacidad por diseño...',
      },
    };
  }
  return requireTauri('legal_documents');
}

export async function legalStatus(): Promise<LegalStatus> {
  if (isTauri()) return await invoke<LegalStatus>('legal_status');
  if (isDemoMode) {
    return {
      terms_accepted_version: '2026-10-11',
      terms_required_version: '2026-10-11',
      current_embedded_version: '2026-10-11',
      needs_acceptance: false,
    };
  }
  return requireTauri('legal_status');
}

export async function legalAcceptTerms(): Promise<TermsAcceptanceResponse> {
  if (isTauri()) return await invoke<TermsAcceptanceResponse>('legal_accept_terms');
  if (isDemoMode) {
    return {
      status: 'ACTIVE',
      terms_accepted_version: '2026-10-11',
    };
  }
  return requireTauri('legal_accept_terms');
}

export async function openExternalUrl(url: string): Promise<void> {
  if (isTauri()) {
    return await invoke<void>('open_external_url', { url });
  }
  if (typeof window !== 'undefined' && typeof window.open === 'function') {
    window.open(url, '_blank', 'noopener,noreferrer');
    return;
  }
  if (isDemoMode) {
    return;
  }
  return requireTauri('open_external_url');
}
