import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

import { REGULATORY_NOTICE, REGULATORY_NOTICE_TEXT } from '../src/jurisdiction/cl/notices.ts';

const SRC = new URL('../src/', import.meta.url).pathname;

function sourceFiles(dir) {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

test('LEG-07 notice keeps the wording of marco-legal-cl.md §7 shown before PORT-05', () => {
  assert.equal(
    REGULATORY_NOTICE_TEXT,
    'Aviso legal: Telemetry está diseñado para cumplir los requisitos de la Resolución Exenta N°38 de 2024 ' +
      'de la Dirección del Trabajo, pero aún no cuenta con la autorización de ese Servicio. Mientras no la ' +
      'obtenga, no lo uses como tu único sistema de registro de asistencia.',
  );
  assert.equal(REGULATORY_NOTICE.emphasis, 'aún no cuenta con la autorización');
});

test('LEG-07 notice wording exists in a single place of admin-client/src (PORT-05)', () => {
  const holders = sourceFiles(SRC)
    .filter(file => readFileSync(file, 'utf8').includes('aún no cuenta con la autorización'))
    .map(file => relative(SRC, file));
  assert.deepEqual(holders, ['jurisdiction/cl/notices.ts']);
});

test('both legal screens render the shared banner', () => {
  for (const name of ['TermsGate.tsx', 'LegalDocumentsPanel.tsx']) {
    const source = readFileSync(join(SRC, 'components', name), 'utf8');
    assert.match(source, /<RegulatoryNoticeBanner\b/);
  }
});
