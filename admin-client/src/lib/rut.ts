/**
 * Compatibility re-export of the Chilean RUT / RUN module (PORT-01, PORT-02).
 *
 * New code should consume the country-neutral adapter in `../jurisdiction/nationalId`.
 */

export {
  MIN_RUT_BODY,
  MAX_RUT_BODY,
  computeDv,
  cleanRut,
  formatRut,
  parseRut,
  validateRut,
  formatRutLive,
  searchRutDigits,
  clNationalIdAdapter,
} from '../jurisdiction/cl/rut.ts';
export type { ParsedRut } from '../jurisdiction/cl/rut.ts';
