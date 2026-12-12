/**
 * Fixed regulatory notice LEG-07 (`docs/md/legal/marco-legal-cl.md` §7): the product is built to
 * meet Res. Ex. N°38/2024 of the Dirección del Trabajo but is not yet authorized by it (PORT-05).
 * The screens show it through `RegulatoryNoticeBanner` instead of repeating the wording.
 */
export const REGULATORY_NOTICE = {
  /** Bold label at the start. */
  label: 'Aviso legal:',
  /** Text before the emphasized part. */
  lead: 'Telemetry está diseñado para cumplir los requisitos de la Resolución Exenta N°38 de 2024 de la Dirección del Trabajo, pero',
  /** Emphasized part. */
  emphasis: 'aún no cuenta con la autorización',
  /** Text after the emphasized part. */
  tail: 'de ese Servicio. Mientras no la obtenga, no lo uses como tu único sistema de registro de asistencia.',
} as const;

/** The whole notice as plain text (same words the banner shows). */
export const REGULATORY_NOTICE_TEXT = `${REGULATORY_NOTICE.label} ${REGULATORY_NOTICE.lead} ${REGULATORY_NOTICE.emphasis} ${REGULATORY_NOTICE.tail}`;
