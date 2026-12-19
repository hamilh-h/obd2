{
/* ================= PUENTE CON ANDROID ================= */
const hayAndroid = typeof window.Android !== 'undefined';
let demo = false, conectado = false, esCAN = true, idSig = 1;
const pendientes = {};
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dormir = ms => new Promise(r => setTimeout(r, ms));

function log(t) {
  const p = $('log');
  p.textContent = (t + '\n' + p.textContent).slice(0, 6000);
}

function cmd(c, espera = 2500) {
  if (demo) return dormir(40).then(() => respDemo(c));
  return new Promise(res => {
    const id = idSig++;
    pendientes[id] = res;
    window.Android.comando(id, c, espera);
  }).then(r => { log('> ' + c + '\n' + r.trim()); return r; });
}

window.alResponder = (id, txt) => {
  const r = pendientes[id];
  delete pendientes[id];
  if (txt === 'DESCONECTADO' && conectado) perdida();
  if (r) r(txt);
};

let alConectarCb = null;
window.alConectar = (ok, err) => { if (alConectarCb) alConectarCb(ok, err); };

/* ================= TABLAS ================= */
const PIDS = {
  '04': {n: 'Carga del motor', u: '%', f: b => b[0] * 100 / 255, d: 0},
  '05': {n: 'Temp. refrigerante', u: '°C', f: b => b[0] - 40, d: 0},
  '06': {n: 'Ajuste combustible corto', u: '%', f: b => (b[0] - 128) * 100 / 128, d: 1},
  '07': {n: 'Ajuste combustible largo', u: '%', f: b => (b[0] - 128) * 100 / 128, d: 1},
  '0B': {n: 'Presión admisión (MAP)', u: 'kPa', f: b => b[0], d: 0},
  '0C': {n: 'RPM', u: 'rpm', f: b => (b[0] * 256 + b[1]) / 4, d: 0},
  '0D': {n: 'Velocidad', u: 'km/h', f: b => b[0], d: 0},
  '0E': {n: 'Avance de encendido', u: '°', f: b => b[0] / 2 - 64, d: 1},
  '0F': {n: 'Temp. aire admisión', u: '°C', f: b => b[0] - 40, d: 0},
  '10': {n: 'Caudal de aire (MAF)', u: 'g/s', f: b => (b[0] * 256 + b[1]) / 100, d: 1},
  '11': {n: 'Acelerador', u: '%', f: b => b[0] * 100 / 255, d: 0},
  '1F': {n: 'Tiempo desde arranque', u: 's', f: b => b[0] * 256 + b[1], d: 0},
  '2F': {n: 'Nivel de combustible', u: '%', f: b => b[0] * 100 / 255, d: 0},
  '33': {n: 'Presión atmosférica', u: 'kPa', f: b => b[0], d: 0},
  '42': {n: 'Voltaje de la computadora', u: 'V', f: b => (b[0] * 256 + b[1]) / 1000, d: 1},
  '46': {n: 'Temp. ambiente', u: '°C', f: b => b[0] - 40, d: 0},
  '5C': {n: 'Temp. aceite', u: '°C', f: b => b[0] - 40, d: 0},
  'RV': {n: 'Batería', u: 'V', d: 1}
};

const ORDEN = ['0C', '0D', '05', '5C', 'RV', '42', '2F', '04', '11', '0B', '10', '0F', '46', '33', '0E', '06', '07', '1F'];

const RELOJES = [
  {id: 'gR', p: '0C', n: 'RPM', u: 'x1000 rpm', min: 0, max: 8000, mayor: 1000, menor: 250, roja: [6000, 8000], et: v => v / 1000, grande: true},
  {id: 'gV', p: '0D', n: 'Velocidad', u: 'km/h', min: 0, max: 220, mayor: 20, menor: 10, etCada: 40, grande: true},
  {p: '05', n: 'Motor', u: '°C', min: 40, max: 130, mayor: 30, roja: [105, 130], alerta: v => v >= 105},
  {p: 'RV', n: 'Batería', u: 'V', min: 10, max: 16, mayor: 2, roja: [10, 11.8], alerta: v => v < 11.8 || v > 15.2},
  {p: '2F', n: 'Combustible', u: '%', min: 0, max: 100, mayor: 50, roja: [0, 10], alerta: v => v < 10},
  {p: '04', n: 'Carga', u: '%', min: 0, max: 100, mayor: 50},
  {p: '11', n: 'Acelerador', u: '%', min: 0, max: 100, mayor: 50},
  {p: '0F', n: 'Admisión', u: '°C', min: -20, max: 80, mayor: 50},
  {p: '0B', n: 'MAP', u: 'kPa', min: 0, max: 120, mayor: 60},
  {p: '0E', n: 'Avance', u: '°', min: -20, max: 50, mayor: 35},
  {p: '5C', n: 'Aceite', u: '°C', min: 40, max: 150, mayor: 55, roja: [130, 150], alerta: v => v >= 130}
];

const PROTOS = {'1': 'SAE J1850 PWM', '2': 'SAE J1850 VPW', '3': 'ISO 9141-2', '4': 'KWP2000 (lento)', '5': 'KWP2000 (rápido)',
  '6': 'CAN 11 bit 500k', '7': 'CAN 29 bit 500k', '8': 'CAN 11 bit 250k', '9': 'CAN 29 bit 250k', 'A': 'SAE J1939'};

/* gravedad: g = grave, m = revisar pronto, l = leve */
const DTC = {
  P0016: ['m', 'Desfase entre cigüeñal y árbol de levas (posible distribución)'],
  P0100: ['m', 'Sensor de caudal de aire (MAF): falla de circuito'],
  P0101: ['m', 'Sensor de caudal de aire (MAF): lectura fuera de rango'],
  P0102: ['m', 'Sensor de caudal de aire (MAF): señal baja'],
  P0105: ['m', 'Sensor de presión de admisión (MAP): falla de circuito'],
  P0106: ['m', 'Sensor de presión de admisión (MAP): lectura fuera de rango'],
  P0110: ['l', 'Sensor de temperatura del aire de admisión: falla de circuito'],
  P0115: ['m', 'Sensor de temperatura del motor: falla de circuito'],
  P0117: ['m', 'Sensor de temperatura del motor: señal baja'],
  P0118: ['m', 'Sensor de temperatura del motor: señal alta'],
  P0120: ['m', 'Sensor de posición del acelerador/mariposa: falla de circuito'],
  P0121: ['m', 'Sensor de posición de mariposa: lectura fuera de rango'],
  P0128: ['l', 'Termostato: el motor no llega a temperatura normal'],
  P0130: ['m', 'Sonda lambda (antes del catalizador): falla de circuito'],
  P0131: ['m', 'Sonda lambda (antes del catalizador): voltaje bajo'],
  P0133: ['l', 'Sonda lambda (antes del catalizador): responde lento'],
  P0134: ['m', 'Sonda lambda (antes del catalizador): sin señal'],
  P0135: ['m', 'Sonda lambda (antes del catalizador): falla del calentador'],
  P0136: ['l', 'Sonda lambda (después del catalizador): falla de circuito'],
  P0141: ['l', 'Sonda lambda (después del catalizador): falla del calentador'],
  P0171: ['m', 'Mezcla muy pobre (entra aire de más o falta nafta)'],
  P0172: ['m', 'Mezcla muy rica (sobra nafta)'],
  P0217: ['g', 'Motor sobrecalentado'],
  P0230: ['g', 'Bomba de combustible: falla de circuito'],
  P0300: ['g', 'Falla de encendido en varios cilindros (el motor "tironea")'],
  P0325: ['m', 'Sensor de detonación: falla de circuito'],
  P0335: ['g', 'Sensor de posición del cigüeñal: falla de circuito'],
  P0340: ['m', 'Sensor del árbol de levas: falla de circuito'],
  P0400: ['m', 'Válvula EGR: falla de flujo'],
  P0401: ['m', 'Válvula EGR: flujo insuficiente'],
  P0420: ['l', 'Catalizador con baja eficiencia'],
  P0440: ['l', 'Sistema de vapores de nafta (EVAP): falla'],
  P0442: ['l', 'Sistema EVAP: pérdida chica (revisá la tapa del tanque)'],
  P0455: ['l', 'Sistema EVAP: pérdida grande (revisá la tapa del tanque)'],
  P0456: ['l', 'Sistema EVAP: pérdida muy chica'],
  P0480: ['g', 'Electroventilador: falla del relé (riesgo de recalentar)'],
  P0500: ['m', 'Sensor de velocidad del vehículo: falla'],
  P0505: ['m', 'Control de ralentí: falla'],
  P0506: ['l', 'Ralentí más bajo de lo normal'],
  P0507: ['l', 'Ralentí más alto de lo normal'],
  P0520: ['g', 'Sensor de presión de aceite: falla de circuito'],
  P0560: ['m', 'Voltaje del sistema anormal'],
  P0562: ['m', 'Voltaje del sistema bajo (batería o alternador)'],
  P0563: ['m', 'Voltaje del sistema alto (regulador del alternador)'],
  P0600: ['m', 'Falla de comunicación interna de la computadora'],
  P0605: ['g', 'Falla de memoria de la computadora del motor'],
  P0700: ['m', 'Transmisión: la caja informa una falla'],
  P0715: ['m', 'Transmisión: sensor de velocidad de entrada'],
  P0740: ['m', 'Transmisión: falla del embrague del convertidor'],
  U0100: ['g', 'Sin comunicación con la computadora del motor'],
  U0101: ['m', 'Sin comunicación con la computadora de la caja'],
  U0121: ['m', 'Sin comunicación con el módulo de ABS'],
  U0140: ['m', 'Sin comunicación con el módulo de carrocería'],
  C0035: ['m', 'Sensor de velocidad de rueda delantera izquierda'],
  C0040: ['m', 'Sensor de velocidad de rueda delantera derecha'],
  C0045: ['m', 'Sensor de velocidad de rueda trasera izquierda'],
  C0050: ['m', 'Sensor de velocidad de rueda trasera derecha'],
  B0001: ['g', 'Airbag del conductor: falla de circuito']
};
for (let i = 1; i <= 8; i++) {
  DTC['P030' + i] = ['g', 'Falla de encendido en el cilindro ' + i];
  DTC['P020' + i] = ['g', 'Inyector del cilindro ' + i + ': falla de circuito'];
  DTC['P035' + i] = ['g', 'Bobina de encendido del cilindro ' + i + ': falla'];
}

const HACER = {
  g: ['Grave', 'No fuerces el motor. Pará apenas puedas y llevalo al taller.'],
  m: ['Revisar pronto', 'Podés seguir manejando con cuidado, pero hacelo revisar en estos días.'],
  l: ['Leve', 'No es urgente. Hacelo revisar en el próximo service.']
};

function sistema(c) {
  const L = c[0];
  if (L === 'C') return 'Chasis (frenos, ABS, dirección)';
  if (L === 'B') return 'Carrocería (airbag, luces, confort)';
  if (L === 'U') return 'Comunicación entre módulos';
  return {'0': 'Motor: aire y combustible', '1': 'Motor: aire y combustible', '2': 'Motor: inyección', '3': 'Motor: encendido',
    '4': 'Emisiones', '5': 'Velocidad y ralentí', '6': 'Computadora y salidas', '7': 'Transmisión', '8': 'Transmisión',
    '9': 'Transmisión', 'A': 'Sistema híbrido'}[c[2]] || 'Motor';
}

function infoFalla(c) {
  if (DTC[c]) return {g: DTC[c][0], t: DTC[c][1]};
  const fab = c[1] === '1' || c[1] === '3';
  return {g: 'm', t: fab ? 'Código propio de la marca del auto (buscalo con la marca y el modelo)' : 'Falla en: ' + sistema(c).toLowerCase()};
}

/* ================= RELOJES (SVG) ================= */
function ang(cfg, v) {
  const k = Math.max(0, Math.min(1, (v - cfg.min) / (cfg.max - cfg.min)));
  return 135 + k * 270;
}
function pto(a, r) {
  const rad = a * Math.PI / 180;
  return [(100 + r * Math.cos(rad)).toFixed(2), (100 + r * Math.sin(rad)).toFixed(2)];
}
function arco(a1, a2, r) {
  const [x1, y1] = pto(a1, r), [x2, y2] = pto(a2, r);
  return `M${x1} ${y1}A${r} ${r} 0 ${a2 - a1 > 180 ? 1 : 0} 1 ${x2} ${y2}`;
}

function armarReloj(el, cfg) {
  const R = 86;
  let s = `<svg viewBox="0 0 200 ${cfg.grande ? 210 : 200}">`;
  s += `<path d="${arco(135, 405, R)}" stroke="#2a3038" stroke-width="${cfg.grande ? 7 : 9}" fill="none"/>`;
  if (cfg.roja) s += `<path d="${arco(ang(cfg, cfg.roja[0]), ang(cfg, cfg.roja[1]), R)}" stroke="#e8251a" stroke-width="${cfg.grande ? 7 : 9}" fill="none"/>`;
  if (cfg.menor) {
    for (let v = cfg.min; v <= cfg.max + 1e-9; v += cfg.menor) {
      const a = ang(cfg, v), [x1, y1] = pto(a, R - 6), [x2, y2] = pto(a, R - 12);
      s += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#5b6470" stroke-width="1.5"/>`;
    }
  }
  const cada = cfg.etCada || cfg.mayor;
  for (let v = cfg.min; v <= cfg.max + 1e-9; v += cfg.mayor) {
    const a = ang(cfg, v), [x1, y1] = pto(a, R - 5), [x2, y2] = pto(a, R - 17);
    const roja = cfg.roja && v >= cfg.roja[0] && v <= cfg.roja[1];
    s += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${roja ? '#ff5a4f' : '#e6e9ec'}" stroke-width="3" stroke-linecap="round"/>`;
    if (Math.abs((v - cfg.min) % cada) < 1e-6 || Math.abs((v - cfg.min) % cada - cada) < 1e-6) {
      const [tx, ty] = pto(a, R - (cfg.grande ? 31 : 32));
      const txt = cfg.et ? cfg.et(v) : v;
      s += `<text x="${tx}" y="${ty}" fill="${roja ? '#ff5a4f' : '#cfd5db'}" font-size="${cfg.grande ? 15 : 17}" font-weight="700" text-anchor="middle" dominant-baseline="central">${txt}</text>`;
    }
  }
  s += `<g class="aguja" style="transform:rotate(135deg)"><path d="M100 96 L${100 + R - 8} 100 L100 104 Z" fill="#ff9f1c"/><line x1="100" y1="100" x2="82" y2="100" stroke="#ff9f1c" stroke-width="5" stroke-linecap="round"/></g>`;
  s += `<circle cx="100" cy="100" r="11" fill="#0b0d10" stroke="#ff9f1c" stroke-width="3"/>`;
  if (cfg.grande) {
    s += `<text class="val" x="100" y="172" fill="#fff" font-size="32" font-weight="800" text-anchor="middle">—</text>`;
    s += `<text x="100" y="189" fill="#8a939d" font-size="13" text-anchor="middle">${cfg.u}</text>`;
    s += `<text class="nom" x="100" y="207" fill="#cfd5db" font-size="16" font-weight="700" text-anchor="middle">${cfg.n}</text>`;
  } else {
    s += `<text class="val" x="100" y="171" fill="#fff" font-size="30" font-weight="800" text-anchor="middle">—</text>`;
    s += `<text class="nom" x="100" y="196" fill="#cfd5db" font-size="19" font-weight="700" text-anchor="middle">${cfg.n} <tspan fill="#8a939d" font-weight="400">${cfg.u}</tspan></text>`;
  }
  el.innerHTML = s + '</svg>';
  cfg.el = el;
  cfg.aguja = el.querySelector('.aguja');
  cfg.val = el.querySelector('.val');
}

function ponerReloj(cfg, v) {
  if (v == null) {
    cfg.val.textContent = '—';
    cfg.aguja.style.transform = 'rotate(135deg)';
    cfg.el.classList.remove('alerta');
    return;
  }
  cfg.aguja.style.transform = `rotate(${ang(cfg, v)}deg)`;
  const d = (PIDS[cfg.p] && PIDS[cfg.p].d) || 0;
  cfg.val.textContent = v.toFixed(cfg.p === 'RV' ? 1 : d);
  cfg.el.classList.toggle('alerta', !!(cfg.alerta && cfg.alerta(v)));
}

const chicos = $('chicos');
for (const cfg of RELOJES) {
  let el = cfg.id ? $(cfg.id) : null;
  if (!el) { el = document.createElement('div'); el.className = 'g'; chicos.appendChild(el); }
  armarReloj(el, cfg);
}

/* ================= NAVEGACION / ESTADO ================= */
window.ir = v => {
  document.querySelectorAll('.vista').forEach(s => s.classList.toggle('act', s.id === 'v-' + v));
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('act', b.dataset.v === v));
  $('v-' + v).parentElement.scrollTop = 0;
};

function estado(tipo, txt) {
  const e = $('estado');
  e.className = 'chip ' + tipo;
  e.querySelector('span').textContent = txt;
}

function mensaje(txt, error) {
  const m = $('msg');
  m.textContent = txt;
  m.className = 'msg ver' + (error ? ' error' : '');
}

/* ================= PARSEO DE RESPUESTAS ================= */
function lineas(r) {
  return r.toUpperCase().replace(/ /g, '').split(/[\r\n]+/).filter(l => l && !l.startsWith('SEARCHING') && !l.startsWith('BUSINIT'));
}

function bytesPid(r, pid) {
  const k = '41' + pid;
  for (const l of lineas(r)) {
    const i = l.indexOf(k);
    if (i >= 0) {
      const h = l.slice(i + 4).match(/../g) || [];
      return h.map(x => parseInt(x, 16)).filter(n => !isNaN(n));
    }
  }
  return null;
}

function decodificar(w) {
  const n = parseInt(w[0], 16);
  return 'PCBU'[n >> 2] + (n & 3) + w.slice(1);
}

function parsearFallas(r, modo) {
  const msgs = [];
  for (let l of lineas(r)) {
    if (!/^[0-9A-F:]+$/.test(l)) continue;
    if (/^[0-9A-F]{3}$/.test(l)) continue;
    const m = l.match(/^([0-9A-F]):(.*)$/);
    if (m) {
      if (m[1] === '0' || !msgs.length) msgs.push(m[2]);
      else msgs[msgs.length - 1] += m[2];
    } else msgs.push(l);
  }
  const cods = [];
  for (const m of msgs) {
    if (!m.startsWith(modo)) continue;
    let d = m.slice(2);
    if (esCAN) d = d.slice(2);
    for (let i = 0; i + 4 <= d.length; i += 4) {
      const w = d.substr(i, 4);
      if (w === '0000') continue;
      const c = decodificar(w);
      if (!cods.includes(c)) cods.push(c);
    }
  }
  return cods;
}

/* ================= CONEXION ================= */
let soportados = new Set(), valores = {}, mil = null;

window.buscar = () => {
  $('listaDisp').innerHTML = '';
  if (!hayAndroid) { mensaje('Esto funciona solo dentro de la app en Android. Probá el modo demo.', true); return; }
  let r;
  try { r = JSON.parse(window.Android.dispositivos()); } catch (e) { r = {error: 'x'}; }
  if (r.error) {
    const t = {permiso: 'Dale permiso de "Dispositivos cercanos" a la app y volvé a tocar Buscar.', apagado: 'Prendé el Bluetooth del celular.', sin_bt: 'Este celular no tiene Bluetooth.'};
    mensaje(t[r.error] || 'No se pudo leer el Bluetooth: ' + r.error, true);
    return;
  }
  if (!r.lista.length) { mensaje('No hay dispositivos emparejados. Emparejá el sensor en Ajustes → Bluetooth.', true); return; }
  $('msg').className = 'msg';
  let ult = null;
  try { ult = localStorage.getItem('ultimoSensor'); } catch (e) { }
  const lista = r.lista.sort((a, b) => (b.mac === ult) - (a.mac === ult) || /obd|elm|v-?link|vgate|ios-vlink/i.test(b.nombre) - /obd|elm|v-?link|vgate|ios-vlink/i.test(a.nombre));
  $('listaDisp').innerHTML = lista.map(d =>
    `<div class="disp"><div><b>${esc(d.nombre)}</b><small>${esc(d.mac)}${d.mac === ult ? ' · último usado' : ''}</small></div><button class="btn pri" data-mac="${esc(d.mac)}">Conectar</button></div>`).join('');
  $('listaDisp').querySelectorAll('button').forEach(b => b.onclick = () => conectar(b.dataset.mac));
};

function conectar(mac) {
  demo = false;
  estado('wait', 'Conectando…');
  mensaje('Conectando con el sensor…');
  alConectarCb = (ok, err) => {
    alConectarCb = null;
    if (!ok) { estado('', 'Desconectado'); mensaje('No se pudo conectar: ' + (err || 'error desconocido') + '. Revisá que el sensor esté enchufado y el contacto puesto.', true); return; }
    try { localStorage.setItem('ultimoSensor', mac); } catch (e) { }
    iniciar();
  };
  window.Android.conectar(mac);
}

window.modoDemo = () => {
  demo = true;
  estado('wait', 'Conectando…');
  iniciar();
};

async function iniciar() {
  mensaje('Iniciando el sensor…');
  const ati = await cmd('ATZ', 4000);
  for (const c of ['ATE0', 'ATL0', 'ATS0', 'ATH0', 'ATAT1', 'ATSP0']) await cmd(c);
  mensaje('Buscando la computadora del auto (puede tardar unos segundos)…');
  const r0 = await cmd('0100', 12000);
  const b0 = bytesPid(r0, '00');
  if (!b0) {
    estado('', 'Desconectado');
    mensaje(/UNABLE|ERROR|NODATA|NO DATA/i.test(r0) ? 'El sensor no pudo hablar con el auto. ¿Está el contacto puesto?' : 'Respuesta rara del sensor: ' + r0.trim(), true);
    if (!demo) window.Android.desconectar();
    return;
  }
  soportados = new Set();
  await agregarSoportados('00', b0);
  const pr = lineas(await cmd('ATDPN')).join('').replace(/^A/, '');
  esCAN = /^[6-9A-C]/.test(pr);
  $('iAd').textContent = (ati.match(/ELM\S*\s*\S*/i) || ['ELM327'])[0];
  $('iPr').textContent = PROTOS[pr[0]] || pr || '—';
  conectado = true;
  estado('on', demo ? 'Demo' : 'Conectado');
  mensaje(demo ? 'Modo demo activo.' : 'Conectado.');
  $('bDesc').hidden = false;
  $('demoNota').hidden = !demo;
  for (const cfg of RELOJES) {
    const ok = cfg.p === 'RV' || soportados.has(cfg.p);
    cfg.el.classList.toggle('off', !ok);
    if (!ok) cfg.val.textContent = 'N/D';
  }
  $('iNum').textContent = [...soportados].filter(p => PIDS[p]).length + 1 + ' valores';
  armarTabla();
  ir('tablero');
  leerFallas();
  bucle();
}

async function agregarSoportados(base, b) {
  const ini = parseInt(base, 16);
  for (let n = 1; n <= 32; n++) {
    if (b[(n - 1) >> 3] & (0x80 >> ((n - 1) & 7))) soportados.add((ini + n).toString(16).toUpperCase().padStart(2, '0'));
  }
  const sig = (ini + 32).toString(16).toUpperCase().padStart(2, '0');
  if (ini < 0x40 && soportados.has(sig)) {
    const b2 = bytesPid(await cmd('01' + sig, 4000), sig);
    if (b2) await agregarSoportados(sig, b2);
  }
}

window.desconectar = () => {
  conectado = false;
  if (!demo && hayAndroid) window.Android.desconectar();
  demo = false;
  estado('', 'Desconectado');
  $('bDesc').hidden = true;
  $('demoNota').hidden = true;
  mensaje('Desconectado.');
  RELOJES.forEach(c => { c.el.classList.remove('off'); ponerReloj(c, null); });
};

function perdida() {
  conectado = false;
  estado('', 'Desconectado');
  $('bDesc').hidden = true;
  mensaje('Se perdió la conexión con el sensor.', true);
  RELOJES.forEach(c => ponerReloj(c, null));
}

/* ================= LECTURA EN VIVO ================= */
async function leer(p) {
  if (p === 'RV') {
    const m = (await cmd('ATRV')).match(/(\d+(\.\d+)?)\s*V/i);
    valores.RV = m ? parseFloat(m[1]) : null;
  } else {
    const b = bytesPid(await cmd('01' + p), p);
    valores[p] = b && b.length ? PIDS[p].f(b) : null;
  }
  for (const cfg of RELOJES) if (cfg.p === p) ponerReloj(cfg, valores[p]);
  const td = document.querySelector(`td[data-p="${p}"]`);
  if (td) {
    td.textContent = valores[p] == null ? '—' : valores[p].toFixed(PIDS[p].d) + ' ' + PIDS[p].u;
    const cfg = RELOJES.find(c => c.p === p);
    td.classList.toggle('rojo', !!(cfg && cfg.alerta && valores[p] != null && cfg.alerta(valores[p])));
  }
}

async function bucle() {
  const lentos = ORDEN.filter(p => p !== '0C' && p !== '0D' && (p === 'RV' || soportados.has(p)));
  let i = 0, vuelta = 0;
  while (conectado) {
    if (soportados.has('0C')) await leer('0C');
    if (soportados.has('0D')) await leer('0D');
    if (lentos.length) await leer(lentos[i++ % lentos.length]);
    if (vuelta++ % 20 === 0) await leerMil();
    if (demo) await dormir(150);
  }
}

async function leerMil() {
  const b = bytesPid(await cmd('0101'), '01');
  if (!b) return;
  mil = {on: !!(b[0] & 0x80), n: b[0] & 0x7F};
  $('aviso').classList.toggle('ver', mil.on);
  $('avisoS').textContent = mil.n === 1 ? 'El auto tiene 1 falla guardada' : `El auto tiene ${mil.n} fallas guardadas`;
}

function armarTabla() {
  const ps = ORDEN.filter(p => p === 'RV' || soportados.has(p));
  $('tDatos').innerHTML = ps.map(p => `<tr><td>${PIDS[p].n}</td><td data-p="${p}">—</td></tr>`).join('');
}

/* ================= FALLAS ================= */
let leyendo = false;
window.leerFallas = async () => {
  if (!conectado) { ir('conexion'); mensaje('Primero conectate al sensor.', true); return; }
  if (leyendo) return;
  leyendo = true;
  $('bLeer').disabled = true;
  $('resT').textContent = 'Leyendo fallas…';
  $('resS').textContent = 'Esperá unos segundos.';
  const conf = parsearFallas(await cmd('03', 6000), '43');
  const pend = parsearFallas(await cmd('07', 6000), '47').filter(c => !conf.includes(c));
  const perm = parsearFallas(await cmd('0A', 6000), '4A').filter(c => !conf.includes(c) && !pend.includes(c));
  await leerMil();
  mostrarFallas(conf, pend, perm);
  $('bLeer').disabled = false;
  leyendo = false;
};

function tarjeta(c, clase) {
  const f = infoFalla(c), h = HACER[f.g];
  return `<div class="falla ${clase}"><div class="top"><span class="cod">${c}</span><span class="grav ${f.g}">${h[0]}</span><span class="sis">${sistema(c)}</span></div>
<h3>${esc(f.t)}</h3><p class="hacer">${h[1]}</p></div>`;
}

function mostrarFallas(conf, pend, perm) {
  const total = conf.length + pend.length + perm.length;
  const r = $('resumen');
  r.className = 'resumen ' + (total ? 'mal' : 'bien');
  if (!total) {
    $('resT').textContent = 'Sin fallas';
    $('resS').textContent = mil && mil.on ? 'El check engine figura encendido pero no se leyeron códigos. Probá leer de nuevo.' : 'El auto no tiene códigos de falla guardados.';
  } else {
    $('resT').textContent = total === 1 ? '1 falla encontrada' : total + ' fallas encontradas';
    const graves = conf.concat(pend, perm).filter(c => infoFalla(c).g === 'g').length;
    $('resS').textContent = (mil && mil.on ? 'Check engine ENCENDIDO. ' : '') + (graves ? graves + (graves === 1 ? ' es grave.' : ' son graves.') : 'Ninguna es grave.');
  }
  const b = $('badge');
  b.textContent = total;
  b.classList.toggle('ver', total > 0);
  let h = '';
  h += `<div class="grupo">Confirmadas (prenden el check engine)</div>` + (conf.length ? conf.map(c => tarjeta(c, '')).join('') : '<div class="vacio">Ninguna.</div>');
  h += `<div class="grupo">Pendientes (el auto las detectó una vez, todavía no se confirman)</div>` + (pend.length ? pend.map(c => tarjeta(c, 'pend')).join('') : '<div class="vacio">Ninguna.</div>');
  if (perm.length) h += `<div class="grupo">Permanentes (se borran solas cuando se arregla el problema)</div>` + perm.map(c => tarjeta(c, 'perm')).join('');
  $('listaFallas').innerHTML = h;
}

window.abrirBorrar = () => {
  if (!conectado) { ir('conexion'); mensaje('Primero conectate al sensor.', true); return; }
  $('modal').classList.add('ver');
};
window.cerrarModal = () => $('modal').classList.remove('ver');
window.borrarFallas = async () => {
  cerrarModal();
  const r = await cmd('04', 6000);
  $('resS').textContent = /44/.test(r.replace(/\s/g, '')) ? 'Fallas borradas. Leyendo de nuevo…' : 'El auto no aceptó el borrado (probá con el motor apagado y el contacto puesto).';
  await dormir(800);
  leerFallas();
};

/* ================= MODO DEMO ================= */
const sim = {t: 0, temp: 62, fallas: ['0301', '0171'], pend: ['0442']};
function hex(n, len = 2) { return Math.max(0, Math.round(n)).toString(16).toUpperCase().padStart(len, '0'); }
function mascara(base, lista) {
  let bits = 0n;
  for (const p of lista) { const n = parseInt(p, 16) - base; if (n >= 1 && n <= 32) bits |= 1n << BigInt(32 - n); }
  return bits.toString(16).toUpperCase().padStart(8, '0');
}
const DEMO_PIDS = ['01', '04', '05', '06', '07', '0B', '0C', '0D', '0E', '0F', '11', '1F', '20', '2F', '33', '40', '42', '46'];
function respDemo(c) {
  sim.t += 0.15;
  const ciclo = (Math.sin(sim.t / 4) + 1) / 2;
  const vel = 15 + ciclo * 95, rpm = 850 + ciclo * 2800 + Math.sin(sim.t * 1.7) * 250;
  sim.temp = Math.min(91, sim.temp + 0.05);
  if (c === 'ATZ') return 'ELM327 v1.5';
  if (c === 'ATDPN') return 'A6';
  if (c === 'ATRV') return (13.7 + Math.sin(sim.t) * 0.2).toFixed(1) + 'V';
  if (c.startsWith('AT')) return 'OK';
  if (c === '0100') return '4100' + mascara(0, DEMO_PIDS);
  if (c === '0120') return '4120' + mascara(32, DEMO_PIDS);
  if (c === '0140') return '4140' + mascara(64, DEMO_PIDS);
  if (c === '0101') return '4101' + hex(sim.fallas.length ? 0x80 | sim.fallas.length : 0) + '076500';
  if (c === '03') return '43' + hex(sim.fallas.length) + sim.fallas.join('');
  if (c === '07') return '47' + hex(sim.pend.length) + sim.pend.join('');
  if (c === '0A') return '4A00';
  if (c === '04') { sim.fallas = []; sim.pend = []; return '44'; }
  const p = c.slice(2), v = {
    '04': ciclo * 70 * 2.55 + 40, '05': sim.temp + 40, '06': 128 + Math.sin(sim.t) * 4, '07': 131, '0B': 30 + ciclo * 60,
    '0D': vel, '0E': (12 + ciclo * 18 + 64) * 2, '0F': 68, '11': ciclo * 60 * 2.55 + 30, '2F': 0.62 * 255, '33': 92, '46': 64
  };
  if (p === '0C') return '410C' + hex(rpm * 4, 4);
  if (p === '1F') return '411F' + hex(sim.t * 7, 4);
  if (p === '42') return '4142' + hex(13900, 4);
  if (v[p] != null) return '41' + p + hex(v[p]);
  return 'NO DATA';
}

if (!hayAndroid) mensaje('Abriste la app fuera de Android: solo funciona el modo demo.');
}
