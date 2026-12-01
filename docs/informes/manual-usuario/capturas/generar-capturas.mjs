#!/usr/bin/env node
// generar-capturas.mjs — Genera las capturas de pantalla del Manual de usuario (HDOC-04).
//
// Qué hace: abre en Chrome sin interfaz la interfaz React REAL de cada aplicación (compilada con Vite)
// y fotografía las pantallas. No modifica ni importa código del producto. Los datos son FICTICIOS:
//   * admin-client: se compila con VITE_DEMO_MODE=true (almacén en memoria del propio producto).
//   * worker-client: el producto no trae datos de demostración de asistencia (PLAT-02), de modo que
//     este script inyecta un sustituto de `window.__TAURI_INTERNALS__.invoke` que responde con datos
//     inventados. La interfaz es la compilada; sólo las respuestas del servicio son simuladas.
//
// Uso (desde la raíz del repositorio; requiere Node >= 22 y Google Chrome en macOS):
//   (cd admin-client  && VITE_DEMO_MODE=true npx vite build --outDir /tmp/bm-admin  --emptyOutDir)
//   (cd worker-client &&                     npx vite build --outDir /tmp/bm-worker --emptyOutDir)
//   node docs/informes/manual-usuario/capturas/generar-capturas.mjs /tmp/bm-admin /tmp/bm-worker
// Variables: CHROME=<ruta al ejecutable> (por defecto el de macOS).
// Sin dependencias npm (sólo módulos de Node y el protocolo DevTools de Chrome).
import { spawn } from 'node:child_process';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync, mkdirSync, writeFileSync, mkdtempSync } from 'node:fs';
import { join, extname, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const AQUI = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(AQUI, '../../../..');
const SALIDA = AQUI;
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const [ADMIN_DIST, WORKER_DIST] = process.argv.slice(2);
if (!ADMIN_DIST || !WORKER_DIST) {
  console.error('Uso: generar-capturas.mjs <dist-admin-demo> <dist-worker>');
  process.exit(2);
}
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.svg': 'image/svg+xml' };

function servir(dir, puerto) {
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    const f = join(dir, p);
    if (!existsSync(f)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream' });
    res.end(readFileSync(f));
  });
  return new Promise(r => srv.listen(puerto, '127.0.0.1', () => r(srv)));
}

async function lanzar(puerto, ancho, alto) {
  const perfil = mkdtempSync(join(tmpdir(), 'bm-chrome-'));
  const proc = spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${puerto}`, `--user-data-dir=${perfil}`,
    '--remote-allow-origins=*', '--no-sandbox', '--hide-scrollbars', '--force-device-scale-factor=1',
    `--window-size=${ancho},${alto}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu', 'about:blank',
  ], { stdio: 'ignore' });
  let pagina;
  for (let i = 0; i < 80 && !pagina; i++) {
    try { pagina = (await (await fetch(`http://127.0.0.1:${puerto}/json`)).json()).find(t => t.type === 'page'); } catch { /* reintento */ }
    if (!pagina) await new Promise(r => setTimeout(r, 250));
  }
  if (!pagina) throw new Error('Chrome no expuso una página');
  const ws = new WebSocket(pagina.webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pend = new Map();
  ws.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.method === 'Page.javascriptDialogOpening') { send('Page.handleJavaScriptDialog', { accept: true, promptText: 'x' }).catch(() => {}); return; }
    if (m.id && pend.has(m.id)) { const { res, rej } = pend.get(m.id); pend.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }
  });
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: ancho, height: alto, deviceScaleFactor: 1, mobile: false });
  const dormir = ms => new Promise(r => setTimeout(r, ms));
  const b = {
    send, dormir,
    init: src => send('Page.addScriptToEvaluateOnNewDocument', { source: src }),
    async ir(url) { await send('Page.navigate', { url }); await dormir(1300); },
    async ev(expr) {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400));
      return r.result.value;
    },
    // Pulsa el elemento visible más corto cuyo texto contiene `texto`.
    async pulsar(texto, sel = 'button,a,[role=button],[role=tab],label,li,div[tabindex],h3') {
      const ok = await b.ev(`(() => { const els=[...document.querySelectorAll(${JSON.stringify(sel)})].filter(e=>e.offsetParent!==null && (e.innerText||'').trim().includes(${JSON.stringify(texto)})); els.sort((a,c)=>a.innerText.length-c.innerText.length); if(!els.length) return false; els[0].click(); return true; })()`);
      if (!ok) throw new Error('No se encontró para pulsar: ' + texto);
      await dormir(600);
    },
    async escribir(selector, valor) {
      await b.ev(`(() => { const el=document.querySelector(${JSON.stringify(selector)}); el.focus(); const set=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set; set.call(el, ${JSON.stringify(valor)}); el.dispatchEvent(new Event('input',{bubbles:true})); })()`);
      await dormir(200);
    },
    async foto(nombre) {
      await dormir(700);
      const r = await send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(join(SALIDA, nombre + '.png'), Buffer.from(r.data, 'base64'));
      console.log('  + ' + nombre + '.png');
    },
    async cerrar() { try { await send('Browser.close'); } catch { /* nada */ } proc.kill(); },
  };
  return b;
}

// ====================================================================== administrador (modo demo)
async function capturasAdmin() {
  console.log('[admin-client] modo demostración (datos ficticios del propio producto)');
  const srv = await servir(ADMIN_DIST, 4811);
  const b = await lanzar(9511, 1280, 840);
  const entrar = async () => { await b.ir('http://127.0.0.1:4811/'); await b.pulsar('Entrar en modo demo'); await b.dormir(1400); };
  try {
    await b.ir('http://127.0.0.1:4811/');
    await b.foto('admin-01-inicio-sesion');
    await b.pulsar('Entrar en modo demo'); await b.dormir(1400);
    await b.foto('admin-02-asistencia-en-vivo');
    await b.pulsar('Tablero Principal', 'button'); await b.dormir(900);
    await b.foto('admin-03-tablero');
    await b.pulsar('Nuevo Trabajador', 'button');
    await b.foto('admin-04-nuevo-trabajador');
    await entrar();
    await b.pulsar('Tablero Principal', 'button'); await b.dormir(900);
    await b.pulsar('Rodrigo Tapia', 'div,article,button,h3');
    await b.foto('admin-05-detalle-trabajador');
    await entrar();
    await b.pulsar('Tablero Principal', 'button'); await b.dormir(900);
    await b.pulsar('Nuevo Trabajador', 'button');
    await b.escribir('input[placeholder="Ej. Juan Pérez González"]', 'Marta Rojas Soto');
    await b.escribir('input[placeholder="12.345.678-5"]', '9.876.543-3');
    await b.escribir('input[placeholder="juan.perez@gmail.com"]', 'marta.rojas@ejemplo.invalid');
    await b.escribir('input[placeholder="Ej. Desarrollador, Técnico, Vendedor"]', 'Ejecutiva de ventas');
    await b.pulsar('Aplicar Lun', 'button');
    await b.pulsar('Crear y Generar Enrolamiento', 'button');
    await b.dormir(900);
    await b.foto('admin-06-enrolamiento');
    await entrar();
    await b.pulsar('Marcas y correcciones', 'button');
    await b.foto('admin-07-marcas-y-correcciones');
    await b.pulsar('Proponer corrección', 'button');
    await b.foto('admin-08-proponer-correccion');
    await entrar();
    await b.pulsar('Reportes legales', 'button');
    await b.pulsar('Generar', 'button');
    await b.foto('admin-09-reportes-legales');
    await b.pulsar('Empresa', 'button');
    await b.foto('admin-10-empresa');
    await b.pulsar('Bóveda & Cumplimiento', 'button');
    await b.foto('admin-11-boveda-cumplimiento');
    await b.pulsar('Bloquear', 'button');
    await b.foto('admin-12-bloqueo-automatico');
  } finally { await b.cerrar(); srv.close(); }
}

// ====================================================================== trabajador (sustituto de invoke)
const leer = ruta => readFileSync(join(REPO, 'docs/md/legal', ruta), 'utf8');
const doc = (document, ruta) => {
  const text = leer(ruta);
  const version = /\*\*Versión:\*\*\s*(\d{4}-\d{2}-\d{2})/.exec(text)?.[1] ?? '2026-10-11';
  return { document, version, hash: createHash('sha256').update(text, 'utf8').digest('hex'), text };
};

function scriptTrabajador() {
  const docs = [doc('WORKER_TERMS', 'terminos-trabajador.md'), doc('PRIVACY', 'politica-privacidad.md')];
  return `(() => {
  const DOCS = ${JSON.stringify(docs)};
  const h = s => { let x = 0; for (const c of s) x = (x * 131 + c.charCodeAt(0)) >>> 0; return x; };
  const hex64 = s => Array.from({ length: 8 }, (_, i) => (h(s + i) >>> 0).toString(16).padStart(8, '0')).join('');
  const FP = ['3f9a', '21c0', '8b7e', '45ad'].join('');
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());
  const iso = (hhmmss, fecha = hoy) => new Date(fecha + 'T' + hhmmss + '-03:00').toISOString();
  const flags = (o) => Object.assign({ system_activity: false, network_activity: false, productivity_basic: false, productivity_screenshots: false, file_activity: false, location: false }, o);
  const mk = (n, type, hhmmss, fecha = hoy, extra = {}) => ({
    id: 'mk-' + n, client_mark_id: 'cm-' + n, worker_id: 'w-demo', worker_run: '12.345.678-5', employer_rut: '76.123.456-0', type,
    server_ts: iso(hhmmss, fecha), device_ts: iso(hhmmss, fecha), offline: false, source: 'AGENT', identification: null,
    workplace: { id: 'wp1', name: 'Casa matriz', address: 'Av. Ficticia 123, Santiago' }, location: null,
    hash: hex64('hash' + n), prev_hash: hex64('hash' + (n - 1)), corrected_by: null, superseded_by: null, effective_ts: null, ...extra });
  const S = { mode: 'UNLINKED', marks: [mk(1, 'WORKDAY_START', '09:02:11')], pending: 0, banners: [], telemetry: 'NONE', terms_update: false };
  window.__mock = S;
  const snap = () => ({
    service_version: '0.1.0', run_mode: S.telemetry === 'ACCEPTED' ? 'COLLECTING' : S.telemetry === 'PENDING' ? 'AWAITING_CONSENT' : 'NOT_REQUESTED',
    consent_offer: S.telemetry === 'NONE' ? null : { organization: 'Acme SpA (ficticia)', consent_version: 1, is_update: false, previous_selection: null,
      requested_flags: flags({ system_activity: true, network_activity: true, productivity_basic: true }),
      descriptions: { system_activity: 'Aplicación en primer plano y uso de CPU y memoria, para dimensionar los equipos.', network_activity: 'Dominios (FQDN) consultados, para auditoría de seguridad de la red.', productivity_basic: 'Conteo de pulsaciones y clics por minuto, sin texto.', productivity_screenshots: null, file_activity: null, location: null } },
    accepted_selection: S.telemetry === 'ACCEPTED' ? flags({ system_activity: true, productivity_basic: true }) : null,
    category_states: { system_activity: S.telemetry === 'ACCEPTED' ? 'ACTIVE' : S.telemetry === 'PENDING' ? 'NOT_ACCEPTED' : 'NOT_REQUESTED', network_activity: S.telemetry === 'NONE' ? 'NOT_REQUESTED' : 'NOT_ACCEPTED', productivity_basic: S.telemetry === 'ACCEPTED' ? 'ACTIVE' : S.telemetry === 'PENDING' ? 'NOT_ACCEPTED' : 'NOT_REQUESTED', productivity_screenshots: 'NOT_REQUESTED', file_activity: 'NOT_REQUESTED', location: 'NOT_REQUESTED' },
    work_hours_start: '09:00', work_hours_end: '18:00', timezone: 'America/Santiago', worker_name: 'Juan Pérez (ficticio)', organization: 'Acme SpA (ficticia)',
    queue_size: 0, last_flush: new Date().toISOString(), last_error: null, suggested_screen: null, tray_available: true, pending_withdrawal: false,
    device_identifier_short: 'a1b2c3d4', key_fingerprint: FP, is_enrolled: S.mode !== 'UNLINKED', attendance_mode: S.mode,
    terms_update_pending: S.terms_update, attendance_today: null, pending_marks: S.pending, pending_corrections: 1, banners: S.banners,
    legal: { accepted_version: S.mode === 'READY' ? DOCS[0].version : null, required_version: DOCS[0].version, embedded_terms_version: DOCS[0].version, embedded_privacy_version: DOCS[1].version },
    work_mode: 'ON_SITE', location_at_mark: false, location_available: false, personal_email: 'j***@gmail.com' });
  const ahora = () => new Date().toISOString();
  const today = () => ({ source: 'SERVER', server_time_offset_secs: 0, local_marks: [], server: { date: hoy, timezone: 'America/Santiago',
    schedule_today: { start: '09:00', end: '18:00', break_start: '13:00', break_end: '14:00' },
    state: S.marks.length === 1 ? 'WORKING' : 'OFF', next_mark: S.marks.length === 1 ? 'BREAK_START' : 'WORKDAY_START', marks: S.marks, pending_corrections: 1, server_time: ahora() } });
  const dia = (fecha, marks, extra = {}) => ({ date: fecha, agreed: { start: '09:00', end: '18:00', break: '13:00-14:00', break_counts_as_work: false }, marks, attended: true, absence: null, absence_note: null, missing: '+00:00:00', extra: '+00:00:00', anomalies: [], altered: false, ...extra });
  const dAyer = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const dAnt = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
  const marksAyer = [mk(20, 'WORKDAY_START', '09:05:40', dAyer), mk(21, 'BREAK_START', '13:01:02', dAyer), mk(22, 'BREAK_END', '14:00:30', dAyer), mk(23, 'WORKDAY_END', '18:10:15', dAyer)];
  const respuestas = {
    service_status: () => ({ running: true, service_version: '0.1.0' }), ensure_service: () => null,
    fetch_snapshot: snap, set_window_screen_hint: () => null, confirm_quit: () => null, cancel_quit: () => null,
    enroll_worker: () => ({ status: 'NEEDS_SAFETY_CODE', safety_code: '482915307264' }),
    verify_safety_code: () => { S.mode = 'NEEDS_TERMS'; return null; },
    legal_documents: () => DOCS, accept_terms: () => { S.mode = 'NEEDS_PIN'; return 'ok'; }, set_pin: () => { S.mode = 'READY'; return null; },
    attendance_today: today,
    mark_attendance: (a) => { const m = mk(2, a.markType, new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Santiago', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date())); S.marks.push(m);
      return { client_mark_id: m.client_mark_id, type: a.markType, device_ts: m.device_ts, offline: false, status: 'CONFIRMED', server_mark: m, duplicate_of: null, rejection_reason: null }; },
    attendance_days: () => [dia(hoy, S.marks), dia(dAyer, marksAyer, { missing: '+00:00:00', extra: '+00:10:15' }), dia(dAnt, [], { attended: false, absence: 'VACATION', marks: [] })],
    attendance_marks: () => ({ source: 'SERVER', marks: S.marks.concat(marksAyer), local: [], pagination: { total: 5, page: 1, per_page: 50, total_pages: 1 } }),
    list_corrections: () => [{ id: 'co-1', worker_id: 'w-demo', kind: 'MODIFY', original_mark: marksAyer[0], type: 'WORKDAY_START', proposed_ts: iso('09:00:00', dAyer), reason: 'Elimina atraso autorizado por jefatura', status: 'PENDING', created_at: ahora(), notified_at: ahora(), respond_before: new Date(Date.now() + 40 * 3600000).toISOString(), responded_at: null, resulting_mark_id: null }],
    respond_correction: () => null,
    attendance_schedule: () => ({ next: null, current: { version: 1, journey_type: 'ORDINARY_FIXED', days: [1, 2, 3, 4, 5].map(w => ({ weekday: w, start: '09:00', end: '18:00', break_start: '13:00', break_end: '14:00' })), break_counts_as_work: false, disconnection: null, location_at_mark: false, effective_from: '2026-10-01', requested_by: 'EMPLOYER', note: null } }),
    consent_history: () => [{ id: 'cr-1', consent_version: 1, decision: 'ACCEPTED', consent_flags: flags({ system_activity: true, network_activity: true, productivity_basic: true }), accepted_consent_flags: flags({ system_activity: true, productivity_basic: true }), manifest_hash: hex64('manifest'), app_version: '0.1.0', created_at: ahora() }],
    get_diagnostics: () => ({ service_version: '0.1.0', uptime_seconds: 7384, api_base_url: 'https://api.ejemplo.invalid/api/v1', server_time_offset_seconds: 0, pending_marks: 0, telemetry_queue_items: 0, telemetry_queue_bytes: 0, last_successful_send: ahora(), device_id_short: 'a1b2c3d4', key_fingerprint: FP, tray_available: true, os_permissions: 'OK' }),
    submit_consent: () => { S.telemetry = 'ACCEPTED'; return null; }, withdraw_consent: () => { S.telemetry = 'NONE'; return null; },
  };
  let cb = 0;
  const L = {};
  S.emitSnapshot = () => window['_cb' + L.snapshot]({ event: 'snapshot', id: 1, payload: snap() });
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: 'main' }, currentWebview: { windowLabel: 'main', label: 'main' } },
    transformCallback(f) { const id = ++cb; window['_cb' + id] = f; return id; },
    convertFileSrc: p => p,
    async invoke(cmd, args) {
      if (cmd === 'plugin:event|listen') { L[args.event] = args.handler; return 1; }
      if (cmd.startsWith('plugin:event|')) return 1;
      const f = respuestas[cmd];
      if (!f) throw { code: 'UNSUPPORTED', message: 'Simulación sin respuesta para ' + cmd };
      return f(args || {});
    },
  };
})();`;
}

async function capturasTrabajador() {
  console.log('[worker-client] interfaz real con respuestas del servicio simuladas (datos ficticios)');
  const srv = await servir(WORKER_DIST, 4812);
  const b = await lanzar(9512, 480, 720);
  const estado = async patch => { await b.ev(`Object.assign(window.__mock, ${JSON.stringify(patch)}); window.__mock.emitSnapshot()`); await b.dormir(500); };
  const recargar = async patch => { await b.ir('http://127.0.0.1:4812/'); if (patch) { await estado(patch); await b.pulsar('Reintentar', 'button').catch(() => {}); await b.ir('http://127.0.0.1:4812/'); } };
  try {
    await b.init(scriptTrabajador());
    await b.ir('http://127.0.0.1:4812/');
    await b.foto('trabajador-01-vincular');
    await b.escribir('input[placeholder="A68K-2PZS-PC4H"]', 'A68K-2PZS-PC4H');
    await b.pulsar('Vincular', 'button[type=submit],button');
    await b.dormir(900);
    await b.foto('trabajador-02-codigo-de-seguridad');
    await b.pulsar('Coinciden', 'button');
    await b.dormir(1200);
    await b.foto('trabajador-03-terminos');
    // Desplaza hasta el final de ambos documentos para habilitar «He leído y acepto».
    for (let i = 0; i < 2; i++) {
      await b.ev(`(() => { document.querySelectorAll('*').forEach(e => { if (e.scrollHeight > e.clientHeight + 20 && getComputedStyle(e).overflowY !== 'visible') e.scrollTop = e.scrollHeight; }); })()`);
      await b.dormir(600);
    }
    await b.pulsar('He leído y acepto', 'button');
    await b.dormir(1200);
    await b.foto('trabajador-04-crear-pin');
    const campos = await b.ev(`[...document.querySelectorAll('input')].map(i=>i.type+':'+i.placeholder+':'+i.name).join('|')`);
    console.log('  campos PIN:', campos);
    const ins = await b.ev(`document.querySelectorAll('input').length`);
    for (let i = 0; i < ins; i++) {
      await b.ev(`(() => { const el=document.querySelectorAll('input')[${i}]; const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; set.call(el,'482615'); el.dispatchEvent(new Event('input',{bubbles:true})); })()`);
    }
    await b.dormir(300);
    await b.pulsar('Guardar PIN', 'button').catch(() => b.pulsar('Crear PIN', 'button')).catch(() => b.pulsar('Continuar', 'button'));
    await b.dormir(1500);
    await b.foto('trabajador-05-asistencia');
    await b.pulsar('Iniciar colación', 'button');
    await b.foto('trabajador-06-confirmar-con-pin');
    await b.ev(`(() => { const el=document.querySelector('input[type=password], input'); const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; set.call(el,'482615'); el.dispatchEvent(new Event('input',{bubbles:true})); })()`);
    await b.pulsar('Confirmar', 'button');
    await b.dormir(1000);
    await b.foto('trabajador-07-comprobante');
    await b.pulsar('Cerrar', 'button').catch(() => {});
    await b.pulsar('Registros', 'button,a');
    await b.dormir(1200);
    await b.foto('trabajador-08-registros');
    await estado({ telemetry: 'PENDING' });
    await b.pulsar('Telemetría', 'button,a');
    await b.dormir(900);
    await b.foto('trabajador-09-telemetria-solicitud');
    await b.pulsar('Revisar solicitud', 'button');
    await b.dormir(900);
    await b.foto('trabajador-10-consentimiento');
    await b.pulsar('Mis datos', 'button,a');
    await b.dormir(900);
    await b.foto('trabajador-11-mis-datos');
    await b.pulsar('Ajustes', 'button,a');
    await b.dormir(900);
    await b.foto('trabajador-12-ajustes');
  } finally { await b.cerrar(); srv.close(); }
}

mkdirSync(SALIDA, { recursive: true });
await capturasAdmin();
await capturasTrabajador();
process.exit(0);
