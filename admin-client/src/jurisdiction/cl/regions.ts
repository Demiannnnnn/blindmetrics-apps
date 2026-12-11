/**
 * The 16 official administrative regions of Chile (PORT-04). Mirror of
 * `telemetry-crypto-core/src/jurisdiction/cl/regions.rs` (single source in Rust, kept in parity by
 * `test/employer.test.mjs`); changing a Chilean region means editing only these two files.
 */

import type { Address } from '../../api/types';

/** Official region names in their canonical stored form (north to south). */
export const CL_OFFICIAL_REGIONS = [
  'Región de Arica y Parinacota',
  'Región de Tarapacá',
  'Región de Antofagasta',
  'Región de Atacama',
  'Región de Coquimbo',
  'Región de Valparaíso',
  'Región Metropolitana de Santiago',
  "Región del Libertador General Bernardo O'Higgins",
  'Región del Maule',
  'Región de Ñuble',
  'Región del Biobío',
  'Región de La Araucanía',
  'Región de Los Ríos',
  'Región de Los Lagos',
  'Región de Aysén del General Carlos Ibáñez del Campo',
  'Región de Magallanes y de la Antártica Chilena',
] as const;

/** Prefixes that may be omitted from an official name (same order as the Rust catalog). */
export const CL_REGION_OPTIONAL_PREFIXES = ['Región del ', 'Región de '] as const;

/** Official name without its optional prefix: the short form offered in forms. */
export function regionShortName(official: string): string {
  for (const prefix of CL_REGION_OPTIONAL_PREFIXES) {
    if (official.startsWith(prefix)) return official.slice(prefix.length);
  }
  return official;
}

/**
 * Regions offered in the employer forms, in their short form. The Rust command normalizes each
 * one back to its official name (`AdministrativeRegions::normalize`).
 */
export const CHILEAN_REGIONS = [
  'Arica y Parinacota',
  'Tarapacá',
  'Antofagasta',
  'Atacama',
  'Coquimbo',
  'Valparaíso',
  'Región Metropolitana de Santiago',
  "Libertador General Bernardo O'Higgins",
  'Maule',
  'Ñuble',
  'Biobío',
  'La Araucanía',
  'Los Ríos',
  'Los Lagos',
  'Aysén del General Carlos Ibáñez del Campo',
  'Magallanes y de la Antártica Chilena',
] as const;

/** One-line address in the Chilean order: street and number, commune, city, region. */
export function formatAddress(addr: Address): string {
  const parts: string[] = [];
  if (addr.street && addr.number) {
    let main = `${addr.street} ${addr.number}`;
    if (addr.floor) main += `, Piso ${addr.floor}`;
    if (addr.office) main += `, Of. ${addr.office}`;
    parts.push(main);
  }
  if (addr.commune) parts.push(addr.commune);
  if (addr.city && addr.city !== addr.commune) parts.push(addr.city);
  if (addr.region) parts.push(addr.region);
  return parts.join(', ');
}
