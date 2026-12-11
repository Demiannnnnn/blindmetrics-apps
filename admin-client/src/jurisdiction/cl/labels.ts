/**
 * User-facing labels that depend on Chilean labour law (PORT-04): the local name of the break,
 * the working-time exemption of art. 22 inc. 2° of the Código del Trabajo and the labour
 * authority. Views and helpers read them from here instead of repeating the wording.
 */

/** Local name of the meal break. */
export const BREAK_NAME = 'colación';
/** Same, capitalized for the start of a label. */
export const BREAK_NAME_CAPITALIZED = 'Colación';

/** Short tag of a worker exempt from working-time limits. */
export const EXEMPTION_SHORT = 'Excluido art. 22';
/** Compact tag shown on the employee card. */
export const EXEMPTION_TAG = 'Exento art. 22';
/** Checkbox / detail label of the exemption. */
export const EXEMPTION_LABEL = 'Excluido de limitación de jornada (art. 22 inc. 2°)';
/** Same, naming the code (used where the form explains the legal basis). */
export const EXEMPTION_LABEL_WITH_CODE =
  'Excluido de limitación de jornada (art. 22 inc. 2° del Código del Trabajo)';
/** Legal basis of the exemption. */
export const EXEMPTION_LEGAL_BASIS = 'art. 22 inc. 2° del Código del Trabajo';

/** Name of the labour authority. */
export const LABOUR_AUTHORITY = 'Dirección del Trabajo';
/** Short name of the attendance-system regulation. */
export const ATTENDANCE_REGULATION = 'Res. Ex. N°38';
/** Citation of the official abbreviations list. */
export const ABBREVIATIONS_SOURCE = `${ATTENDANCE_REGULATION}, art. 28`;
