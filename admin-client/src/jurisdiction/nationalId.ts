/**
 * Country-neutral national identifier interface and active jurisdiction adapter (PORT-01, PORT-02).
 *
 * UI components and pure helpers consume this adapter instead of importing country-specific
 * modules like `jurisdiction/cl/rut` directly.
 */

import { clNationalIdAdapter } from './cl/rut.ts';

export type JurisdictionCode = 'CL';

export interface ParsedNationalId {
  /** Canonical formatted representation (e.g. "12.345.678-5" in CL). */
  canonical: string;
  /** Unpunctuated digits/core identifier used for policy checks (e.g. "12345678" in CL). */
  rawDigits: string;
}

export interface NationalIdAdapter {
  readonly jurisdiction: JurisdictionCode;
  readonly label: string;
  readonly placeholder: string;
  parse(input: string): ParsedNationalId;
  validate(input: string): boolean;
  format(input: string): string;
  formatLive(input: string): string;
  searchDigits(input: string): string;
}

/** Active jurisdiction for this build. */
export const ACTIVE_JURISDICTION: JurisdictionCode = 'CL';

const ADAPTERS: Record<JurisdictionCode, NationalIdAdapter> = {
  CL: clNationalIdAdapter,
};

/** Returns the national identifier adapter for the requested (or active) jurisdiction. */
export function getNationalIdAdapter(
  jurisdiction: JurisdictionCode = ACTIVE_JURISDICTION,
): NationalIdAdapter {
  return ADAPTERS[jurisdiction];
}

/** National identifier adapter for the active jurisdiction. */
export const nationalId: NationalIdAdapter = getNationalIdAdapter(ACTIVE_JURISDICTION);
