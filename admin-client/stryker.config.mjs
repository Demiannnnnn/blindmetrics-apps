// StrykerJS (TASK-QA-01). Mutation testing de la lógica de dominio de la interfaz del administrador.
// El repositorio prueba con `node --test` (sin vitest ni jest), por lo que se usa el runner `command`.
// Alcance: módulos puros de src/lib (cálculos, validaciones, reglas, parsers). Sin componentes React.
// Uso: cd admin-client && npx stryker run   (resumen de la línea base: docs/md/mutation-baseline.md)
/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
export default {
  testRunner: 'command',
  commandRunner: { command: 'node --test test/*.test.mjs' },
  mutate: ['src/lib/*.ts'],
  coverageAnalysis: 'off',
  incremental: true,
  incrementalFile: 'reports/stryker-incremental.json',
  reporters: ['clear-text', 'json', 'html'],
  jsonReporter: { fileName: 'reports/mutation/mutation.json' },
  htmlReporter: { fileName: 'reports/mutation/mutation.html' },
  timeoutMS: 30000,
  concurrency: 2,
  tempDirName: '.stryker-tmp',
  cleanTempDir: true,
};
