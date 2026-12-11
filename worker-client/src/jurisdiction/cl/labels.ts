/**
 * User-facing labels that depend on Chilean labour law (PORT-04): the local name of the break and
 * the working-time exemption of art. 22 of the Código del Trabajo. Views and helpers read them
 * from here instead of repeating the wording (admin mirror: `admin-client/src/jurisdiction/cl/labels.ts`).
 */

/** Local name of the meal break. */
export const BREAK_NAME = 'colación';
/** Same, capitalized for the start of a label. */
export const BREAK_NAME_CAPITALIZED = 'Colación';

/** Legal basis of the working-time exemption. */
export const EXEMPTION_LEGAL_BASIS = 'art. 22 del Código del Trabajo';
/** Notice shown to a worker exempt from attendance control (ATT-12). */
export const EXEMPT_NOTICE = `Tu contrato no está sujeto a control de jornada (${EXEMPTION_LEGAL_BASIS}). No necesitas marcar.`;

/** Name of the labour authority. */
export const LABOUR_AUTHORITY = 'Dirección del Trabajo';
