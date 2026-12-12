// @ts-nocheck
// StrykerJS (TASK-QA-01, parte TypeScript). Mutation testing de la lógica de dominio de la interfaz del
// administrador. El repositorio prueba con `node --test` (sin vitest ni jest), así que se usa el runner
// `command`, que corre la suite completa por mutante (sin análisis de cobertura).
// `inPlace: true`: varios tests leen el catálogo Rust con rutas relativas (`../telemetry-crypto-core/...`),
// que no existen dentro de un sandbox; Stryker instrumenta src/lib en su lugar y lo restaura al terminar.
// Alcance: módulos puros de src/lib (cálculos, validaciones, reglas, parsers). Sin componentes React.
// Uso: cd admin-client && npx stryker run   (resumen: docs/md/mutation-baseline.md)
/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
export default {
  testRunner: 'command',
  commandRunner: { command: 'node --test test/*.test.mjs' },
  mutate: ['src/lib/*.ts'],
  coverageAnalysis: 'off',
  incremental: true,
  incrementalFile: 'reports/stryker-incremental.json',
  reporters: ['clear-text', 'progress', 'json', 'html'],
  jsonReporter: { fileName: 'reports/mutation/mutation.json' },
  htmlReporter: { fileName: 'reports/mutation/mutation.html' },
  timeoutMS: 30000,
  concurrency: 2,
  inPlace: true,
  // Sin `// @ts-nocheck` en el resto del árbol: node --test no revisa tipos.
  disableTypeChecks: false,
  tempDirName: '.stryker-tmp',
  cleanTempDir: true,
};
