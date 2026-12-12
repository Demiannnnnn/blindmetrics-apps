// QA-01 (TypeScript): tests derived from the requirements for the key vault (TASK-ADMIN-11 =
// TASK-APP-02, telemetry-crypto-core password rules), the subscription lock screen and trial banner
// (TASK-ADMIN-12, RF-ADMIN-12-2, SEC-17) and the Spanish error messages (TASK-INT-02, RF-INT-02-2).
// They close mutants that survived the Stryker baseline.
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MAX_BACKUP_FILE_BYTES,
  MAX_MASTER_PASSWORD_BYTES,
  MIN_MASTER_PASSWORD_CHARS,
  backupFileIssue,
  masterPasswordIssue,
  passwordStrength,
  sameFingerprint,
  shortFingerprint,
} from '../src/lib/vault.ts';
import {
  displayUrl,
  isSafePortalUrl,
  lockScreenCopy,
  shouldShowTrialBanner,
  trialBannerText,
} from '../src/lib/subscription.ts';
import {
  ERROR_MESSAGES,
  describeError,
  describeLoginError,
  errorIs,
  getGoogleErrorMessage,
  retryAfterSeconds,
} from '../src/lib/errors.ts';

// ---------- vault ----------

test('vault-mut: Master Password length and byte limits with exact messages', () => {
  assert.equal(
    masterPasswordIssue('a'.repeat(MIN_MASTER_PASSWORD_CHARS - 1)),
    `La Master Password debe tener al menos ${MIN_MASTER_PASSWORD_CHARS} caracteres.`,
  );
  assert.equal(masterPasswordIssue('a'.repeat(MIN_MASTER_PASSWORD_CHARS)), null);
  // Exactly 1024 UTF-8 bytes is allowed, one more is not
  assert.equal(masterPasswordIssue('a'.repeat(MAX_MASTER_PASSWORD_BYTES)), null);
  assert.equal(masterPasswordIssue('a'.repeat(MAX_MASTER_PASSWORD_BYTES + 1)), 'La Master Password es demasiado larga.');
  // Bytes, not characters: 513 two-byte characters exceed the limit
  assert.equal(masterPasswordIssue('ñ'.repeat(513)), 'La Master Password es demasiado larga.');
  assert.equal(
    masterPasswordIssue('correct horse battery', 'correct horse batterY'),
    'La confirmación no coincide con la Master Password.',
  );
  // NFC: a decomposed confirmation matches the composed password
  assert.equal(masterPasswordIssue('contraseña segura', 'contraseña segura'), null);
});

test('vault-mut: password strength by length and character classes', () => {
  assert.equal(passwordStrength('a'.repeat(19)), 'débil');
  assert.equal(passwordStrength('a'.repeat(20)), 'fuerte');
  // 16 characters needs three classes to be strong; each class counts
  assert.equal(passwordStrength('aaaaaaaaaaaaaA1x'), 'fuerte');
  assert.equal(passwordStrength('aaaaaaaaaaaaaA!x'), 'fuerte');
  assert.equal(passwordStrength('aaaaaaaaaaaaa1!x'), 'fuerte');
  assert.equal(passwordStrength('AAAAAAAAAAAAA1!X'), 'fuerte');
  assert.equal(passwordStrength('aaaaaaaaaaaaaaAx'), 'aceptable');
  assert.equal(passwordStrength('aaaaaaaaaaaaA1x'), 'aceptable');
  assert.equal(passwordStrength('1111111111111111'), 'débil');
  assert.equal(passwordStrength('!!!!!!!!!!!!!!!!'), 'débil');
  // 12 characters with two classes is acceptable, one class or 11 characters is weak
  assert.equal(passwordStrength('aaaaaaaaaaa1'), 'aceptable');
  assert.equal(passwordStrength('aaaaaaaaaaaa'), 'débil');
  assert.equal(passwordStrength('aaaaaaaaaa1'), 'débil');
  assert.equal(passwordStrength('AAAAAAAAAAA!'), 'aceptable');
});

test('vault-mut: fingerprints', () => {
  assert.equal(shortFingerprint('aaa8fff703b50b22ffff'), 'aaa8 fff7 03b5 0b22');
  assert.equal(shortFingerprint('abc'), 'abc');
  assert.equal(shortFingerprint(''), '—');
  assert.equal(shortFingerprint(null), '—');
  assert.equal(sameFingerprint(' ABCD ', 'abcd'), true);
  assert.equal(sameFingerprint('abcd', ' ABCD'), true);
  assert.equal(sameFingerprint('abcd', 'abce'), false);
  assert.equal(sameFingerprint('', ''), false);
  assert.equal(sameFingerprint(null, 'abcd'), false);
});

test('vault-mut: backup file checks', () => {
  assert.equal(backupFileIssue(null), 'Selecciona un archivo de respaldo.');
  const invalid = 'El archivo no es un respaldo válido (.tkb o .vault).';
  assert.equal(backupFileIssue({ name: 'a.tkb', size: 0 }), invalid);
  assert.equal(backupFileIssue({ name: 'a.tkb', size: MAX_BACKUP_FILE_BYTES + 1 }), invalid);
  assert.equal(backupFileIssue({ name: 'a.tkb', size: MAX_BACKUP_FILE_BYTES }), null);
  const ext = 'Selecciona un archivo .tkb (o un .vault antiguo).';
  assert.equal(backupFileIssue({ name: 'a.tkb.txt', size: 10 }), ext);
  assert.equal(backupFileIssue({ name: 'a.png', size: 10 }), ext);
  for (const name of ['a.tkb', 'b.VAULT', 'c.json']) assert.equal(backupFileIssue({ name, size: 10 }), null, name);
});

// ---------- subscription ----------

test('subscription-mut: lock screen copy by status and reason', () => {
  const cancelled = { title: 'Suscripción cancelada', body: 'Tu suscripción fue cancelada.' };
  assert.deepEqual(lockScreenCopy('CANCELLED', null), cancelled);
  assert.deepEqual(lockScreenCopy('SUSPENDED', 'SUBSCRIPTION_CANCELLED'), cancelled);
  assert.deepEqual(lockScreenCopy('SUSPENDED', 'TRIAL_EXPIRED'), {
    title: 'Período de prueba terminado',
    body: 'Tu período de prueba de 14 días terminó.',
  });
  assert.deepEqual(lockScreenCopy('SUSPENDED', null), {
    title: 'Suscripción suspendida',
    body: 'Tu suscripción ha sido suspendida por falta de pago.',
  });
});

test('subscription-mut: display URL drops scheme and trailing slashes only', () => {
  assert.equal(displayUrl(' https://app.x.cl/dashboard/facturacion/// '), 'app.x.cl/dashboard/facturacion');
  assert.equal(displayUrl('HTTP://app.x.cl'), 'app.x.cl');
  assert.equal(displayUrl('app.x.cl/https://y'), 'app.x.cl/https://y');
  assert.equal(displayUrl(''), '');
  assert.equal(displayUrl(null), '');
});

test('subscription-mut: safe portal URL (SEC-17)', () => {
  assert.equal(isSafePortalUrl('https://app.x.cl/billing'), true);
  assert.equal(isSafePortalUrl('HTTPS://app.x.cl'), true);
  assert.equal(isSafePortalUrl(`https://a.cl/${'p'.repeat(2048 - 13)}`), true);
  assert.equal(isSafePortalUrl(`https://a.cl/${'p'.repeat(2048 - 12)}`), false);
  assert.equal(isSafePortalUrl('http://app.x.cl'), false);
  assert.equal(isSafePortalUrl('x https://app.x.cl'), false);
  assert.equal(isSafePortalUrl('javascript:https://app.x.cl'), false);
  assert.equal(isSafePortalUrl('https://user@app.x.cl'), false);
  assert.equal(isSafePortalUrl('https://:443/x'), false);
  assert.equal(isSafePortalUrl('https://app.x.cl:443/x'), true);
  assert.equal(isSafePortalUrl(''), false);
  assert.equal(isSafePortalUrl(null), false);
});

test('subscription-mut: trial banner shows only in the last 7 days', () => {
  assert.equal(shouldShowTrialBanner({ effective_status: 'TRIAL', trial_days_left: 7 }), true);
  assert.equal(shouldShowTrialBanner({ effective_status: 'TRIAL', trial_days_left: 8 }), false);
  assert.equal(shouldShowTrialBanner({ effective_status: 'TRIAL', trial_days_left: null }), false);
  assert.equal(shouldShowTrialBanner({ effective_status: 'ACTIVE', trial_days_left: 3 }), false);
  assert.equal(shouldShowTrialBanner(null), false);
  assert.equal(shouldShowTrialBanner(undefined), false);
  assert.equal(trialBannerText(0), 'Tu período de prueba termina hoy.');
  assert.equal(trialBannerText(-1), 'Tu período de prueba termina hoy.');
  assert.equal(trialBannerText(1), 'Te queda 1 día de prueba.');
  assert.equal(trialBannerText(5), 'Te quedan 5 días de prueba.');
});

// ---------- errors ----------

test('errors-mut: every known code has its own non-empty Spanish message', () => {
  const entries = Object.entries(ERROR_MESSAGES);
  assert.ok(entries.length >= 40);
  const seen = new Set();
  for (const [code, msg] of entries) {
    assert.ok(typeof msg === 'string' && msg.trim().length > 10, code);
    assert.equal(seen.has(msg), false, `duplicated message for ${code}`);
    seen.add(msg);
    assert.equal(describeError({ code }), msg, code);
    assert.equal(describeError({ code: 'X', reason: code }), msg, code);
  }
});

test('errors-mut: own message wins for local codes and unknown codes', () => {
  for (const code of ['VALIDATION_ERROR', 'BACKUP_KEY_MISMATCH', 'UNLOCK_FAILED', 'UNLOCK_LIMIT_REACHED']) {
    const saved = ERROR_MESSAGES[code];
    ERROR_MESSAGES[code] = 'tabla';
    try {
      assert.equal(describeError({ code, message: 'propio' }), 'propio', code);
      // A reason still wins over the own message
      assert.equal(describeError({ code, reason: 'RATE_LIMITED', message: 'propio' }), ERROR_MESSAGES.RATE_LIMITED);
    } finally {
      if (saved === undefined) delete ERROR_MESSAGES[code];
      else ERROR_MESSAGES[code] = saved;
    }
  }
  assert.equal(describeError({ code: 'UNKNOWN', message: 'detalle' }), 'detalle');
  assert.equal(describeError({ code: 'UNKNOWN' }), 'Ocurrió un error inesperado.');
  assert.equal(describeError({ reason: 'UNKNOWN' }, 'otro'), 'otro');
  assert.equal(describeError('texto'), 'texto');
  assert.equal(describeError(null), 'Ocurrió un error inesperado.');
  assert.equal(describeError(42, 'n'), 'n');
});

test('errors-mut: rate limit adds the wait rounded up to minutes', () => {
  const base = ERROR_MESSAGES.RATE_LIMITED;
  assert.equal(describeError({ code: 'RATE_LIMITED', details: { retry_after_seconds: 61 } }), `${base} (2 min)`);
  assert.equal(describeError({ code: 'RATE_LIMITED', details: { retry_after_seconds: 60 } }), `${base} (1 min)`);
  assert.equal(describeError({ code: 'RATE_LIMITED', details: { retry_after_seconds: 0 } }), base);
  assert.equal(describeError({ code: 'RATE_LIMITED' }), base);
  // Only RATE_LIMITED shows the wait
  assert.equal(
    describeError({ code: 'SESSION_EXPIRED', details: { retry_after_seconds: 120 } }),
    ERROR_MESSAGES.SESSION_EXPIRED,
  );
});

test('errors-mut: retry-after reads only non-negative numbers', () => {
  assert.equal(retryAfterSeconds({ details: { retry_after_seconds: 0 } }), 0);
  assert.equal(retryAfterSeconds({ details: { retry_after_seconds: 30 } }), 30);
  assert.equal(retryAfterSeconds({ details: { retry_after_seconds: -1 } }), null);
  assert.equal(retryAfterSeconds({ details: { retry_after_seconds: '30' } }), null);
  assert.equal(retryAfterSeconds({}), null);
  assert.equal(retryAfterSeconds('x'), null);
  assert.equal(retryAfterSeconds(null), null);
  assert.equal(retryAfterSeconds(undefined), null);
});

test('errors-mut: errorIs matches code or reason, never on empty input', () => {
  assert.equal(errorIs({ code: 'A' }, 'A'), true);
  assert.equal(errorIs({ reason: 'A' }, 'A'), true);
  assert.equal(errorIs({ code: 'B', reason: 'C' }, 'A'), false);
  assert.equal(errorIs(null, 'A'), false);
  assert.equal(errorIs(undefined, 'A'), false);
  assert.equal(errorIs(0, 'A'), false);
  assert.equal(errorIs('A', 'A'), false);
});

test('errors-mut: login errors hide whether the account exists', () => {
  const hidden =
    'Correo o contraseña incorrectos, o la cuenta está desactivada. Si te registraste con Google, usa "Continuar con Google".';
  assert.equal(describeLoginError({ code: 'UNAUTHORIZED' }), hidden);
  assert.equal(describeLoginError({ code: 'UNAUTHORIZED', reason: 'SESSION_EXPIRED' }), ERROR_MESSAGES.SESSION_EXPIRED);
  assert.equal(describeLoginError({ code: 'OTHER' }), 'No se pudo iniciar sesión.');
  assert.equal(describeLoginError({ code: 'RATE_LIMITED' }), ERROR_MESSAGES.RATE_LIMITED);
});

test('errors-mut: Google sign-in error is hidden only when cancelled in the app', () => {
  assert.equal(getGoogleErrorMessage({ code: 'X' }, true), null);
  assert.equal(getGoogleErrorMessage({ code: 'X' }, false), 'No se pudo iniciar sesión con Google.');
  assert.equal(getGoogleErrorMessage({ reason: 'GOOGLE_UNAVAILABLE' }, false), ERROR_MESSAGES.GOOGLE_UNAVAILABLE);
});
