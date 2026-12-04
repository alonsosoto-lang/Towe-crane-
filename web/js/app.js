// Interfaz de la plataforma: material, carga, cálculo estructural, gemelo 3D y conexión con la grúa.
import { Gemelo } from './gemelo.js';
import { CurvaSE } from './curva.js';
import { MATERIALES, SERIES_ALUMINIO, SERIE_INFO, buscarMaterial } from './materiales.js';
import {
  calcular, propiedades, deflexionElastica, deformacionDeEsfuerzo, Historia, GEOMETRIA_AVANCE2, G,
} from './estructura.js';

const $ = (id) => document.getElementById(id);
const CLAVE = 'grua-deformacion-v1';
const NOMBRE_TEMPLE = { O: 'recocido', H14: 'medio duro', H32: 'cuarto duro', T6: 'tratado' };
const COMPARAR = ['pla', 'petg', 'delrin', 'al1100-o', 'al3003-o', 'al5052-o', 'al6061-o', 'al6061-t6'];

// ---------------------------------------------------------------- estado
const guardado = leer();
const st = {
  matId: guardado.matId ?? 'pla',
  ediciones: guardado.ediciones ?? {},
  factor: guardado.factor ?? 1,
  geo: { ...GEOMETRIA_AVANCE2, ...(guardado.geo ?? {}) },
  masa: 0.5,
  fuenteMasa: 'manual',
  vista: 'material',
  escalaAuto: true,
  escalaManual: 10,
  curvaCompleta: false,
  compararOtros: false,
  mediciones: [],
  ensayo: null,
  r: null,
  servidor: null,
  hayCelda: false,
};
const historia = new Historia();

function leer() {
  try { return JSON.parse(localStorage.getItem(CLAVE)) ?? {}; } catch { return {}; }
}
function guardar() {
  try {
    localStorage.setItem(CLAVE, JSON.stringify({ matId: st.matId, ediciones: st.ediciones, factor: st.factor, geo: st.geo }));
  } catch { /* sin almacenamiento: no pasa nada */ }
}

function material(id = st.matId) {
  const base = buscarMaterial(id);
  return { ...base, ...(st.ediciones[id] ?? {}) };
}

// ---------------------------------------------------------------- 3D y curva
const gemelo = new Gemelo($('escena'), (p, texto) => {
  $('carga-relleno').style.width = `${Math.round(p * 100)}%`;
  if (texto) $('carga-texto').textContent = texto;
  if (p >= 1 && !texto) {
    $('carga').classList.add('oculta');
    recalcular();
  }
});
const curva = new CurvaSE($('curva'));

// ---------------------------------------------------------------- formatos
const fx = (v, d = 2) => (v == null || !Number.isFinite(v) ? '—' : v.toFixed(d));
const mm = (m) => {
  const v = m * 1000;
  return Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2);
};
const MPa = (pa) => {
  const v = pa / 1e6;
  return v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2);
};
const kg = (m) => (m == null || !Number.isFinite(m) ? '—' : m >= 10 ? m.toFixed(1) : m.toFixed(2));
const pct = (e) => {
  const v = e * 100;
  return v >= 10 ? v.toFixed(1) : v >= 1 ? v.toFixed(2) : v.toFixed(3);
};
const fsTxt = (fs) => (!Number.isFinite(fs) ? '∞' : fs >= 100 ? fs.toFixed(0) : fs.toFixed(2));
const fsClase = (fs) => (fs >= 2 ? 'bien' : fs >= 1 ? 'alerta' : 'mal');

// ---------------------------------------------------------------- lista de materiales
function pintarMateriales() {
  const cont = $('materiales');
  cont.innerHTML = '';
  const grupos = [
    ['Impresión 3D', MATERIALES.filter((m) => m.grupo === 'Impresión 3D')],
    ['Plástico de ingeniería', MATERIALES.filter((m) => m.grupo === 'Plástico de ingeniería')],
  ];
  for (const [titulo, lista] of grupos) {
    cont.insertAdjacentHTML('beforeend', `<p class="grupo-mat">${titulo}</p>`);
    for (const m of lista) cont.appendChild(tarjetaMaterial(m.id, m.nombre, `${m.falla} · ${m.descripcion.split(':')[0].split('.')[0]}`, m));
  }
  cont.insertAdjacentHTML('beforeend', '<p class="grupo-mat">Aluminio · elija serie y temple</p>');
  for (const serie of SERIES_ALUMINIO) {
    const temples = MATERIALES.filter((m) => m.serie === serie);
    const activo = temples.find((t) => t.id === st.matId) ?? temples[0];
    const b = tarjetaMaterial(activo.id, SERIE_INFO[serie].titulo, `Deformación: ${SERIE_INFO[serie].deformacion}`, activo, temples.some((t) => t.id === st.matId));
    const fila = document.createElement('div');
    fila.className = 'temples';
    for (const t of temples) {
      const c = document.createElement('span');
      c.className = 'temple' + (t.id === st.matId ? ' activo' : '');
      c.textContent = `${t.temple} · ${NOMBRE_TEMPLE[t.temple] ?? ''}`;
      c.title = `${t.nombre}: σy = ${t.sy} MPa`;
      c.onclick = (ev) => { ev.stopPropagation(); seleccionar(t.id); };
      fila.appendChild(c);
    }
    b.appendChild(fila);
    cont.appendChild(b);
  }
  cont.insertAdjacentHTML('beforeend', '<p class="grupo-mat">Otro</p>');
  const p = MATERIALES.find((m) => m.id === 'personalizado');
  cont.appendChild(tarjetaMaterial(p.id, p.nombre, 'Propiedades capturadas por ustedes', p));
}

function tarjetaMaterial(id, nombre, sub, m, activo = id === st.matId) {
  const b = document.createElement('div');
  b.className = 'mat' + (activo ? ' activo' : '');
  b.setAttribute('role', 'button');
  b.tabIndex = 0;
  const metal = m.vista.metal > 0.5;
  b.innerHTML = `
    <span class="mat__muestra${metal ? ' mat__muestra--metal' : ''}" style="background-color:${m.vista.color}"></span>
    <span><span class="mat__nombre">${nombre}</span><br><span class="mat__sub">${sub}</span></span>
    <span class="mat__E">E ${material(m.id).E} GPa</span>`;
  b.onclick = () => seleccionar(id);
  b.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); seleccionar(id); } };
  return b;
}

function seleccionar(id) {
  if (id === st.matId) return;
  st.matId = id;
  historia.reiniciar();                 // material nuevo = pieza nueva
  detenerEnsayo();
  guardar();
  pintarMateriales();
  pintarPropiedades();
  aplicarVista();
  ajustarRangoMasa();
  recalcular();
}

function aplicarVista() {
  const m = material();
  gemelo.setMaterial(m.vista);
  document.documentElement.style.setProperty('--mat', m.vista.color);
}

// ---------------------------------------------------------------- propiedades editables
const CAMPOS_PROP = [['prop-E', 'E', 1], ['prop-sy', 'sy', 1], ['prop-su', 'su', 1], ['prop-eu', 'eu', 100]];

function pintarPropiedades() {
  const m = material();
  const base = buscarMaterial(st.matId);
  for (const [idc, k, f] of CAMPOS_PROP) {
    const el = $(idc);
    el.value = +(m[k] * f).toFixed(4);
    el.classList.toggle('editado', st.ediciones[st.matId]?.[k] != null && st.ediciones[st.matId][k] !== base[k]);
  }
  $('mat-desc').textContent = m.descripcion + (m.usos ? ` Usos: ${m.usos}` : '');
  $('mat-fuente').textContent = `Fuente: ${m.fuente}. Falla ${m.falla.toLowerCase()}.`;
  $('factor-caja').hidden = !m.impreso;
  $('prop-factor').value = st.factor;
  $('factor-v').textContent = `${Number(st.factor).toFixed(2)} × σ`;
}

for (const [idc, k, f] of CAMPOS_PROP) {
  $(idc).addEventListener('input', (e) => {
    const v = Number(e.target.value);
    if (!(v > 0)) return;
    st.ediciones[st.matId] = { ...(st.ediciones[st.matId] ?? {}), [k]: v / f };
    historia.reiniciar();
    guardar();
    pintarPropiedades();
    pintarMateriales();
    ajustarRangoMasa();
    recalcular();
  });
}
$('prop-restaurar').onclick = () => {
  delete st.ediciones[st.matId];
  historia.reiniciar();
  guardar();
  pintarPropiedades();
  pintarMateriales();
  ajustarRangoMasa();
  recalcular();
};
$('prop-factor').addEventListener('input', (e) => {
  st.factor = Number(e.target.value);
  $('factor-v').textContent = `${st.factor.toFixed(2)} × σ`;
  historia.reiniciar();
  guardar();
  ajustarRangoMasa();
  recalcular();
});

// ---------------------------------------------------------------- geometría
function pintarGeometria() {
  document.querySelectorAll('[data-geo]').forEach((el) => { el.value = st.geo[el.dataset.geo]; });
}
document.querySelectorAll('[data-geo]').forEach((el) => {
  el.addEventListener('input', () => {
    const v = Number(el.value);
    if (!(v >= 0) || el.value === '') return;
    st.geo[el.dataset.geo] = v;
    if (st.geo.tP * 2 >= st.geo.bP || st.geo.tM * 2 >= st.geo.bM) return;   // perfil imposible
    historia.reiniciar();
    guardar();
    ajustarRangoMasa();
    recalcular();
  });
});
$('geo-restaurar').onclick = () => {
  st.geo = { ...GEOMETRIA_AVANCE2 };
  historia.reiniciar();
  guardar();
  pintarGeometria();
  ajustarRangoMasa();
  recalcular();
};

// ---------------------------------------------------------------- masa
function limitesMasa() {
  return calcular(material(), st.geo, 0, null, { factorImpresion: st.factor });
}

function ajustarRangoMasa() {
  const r = limitesMasa();
  const max = niceMax(Math.max(r.masaRuptura * 1.2, st.masa * 1.1, 0.25));
  $('masa').max = max;
  $('masa').step = max / 2000;
  const marcas = $('marcas-masa');
  const pos = (m) => `${Math.min(Math.max(m / max, 0), 1) * 100}%`;
  marcas.innerHTML = '';
  if (r.masaFluencia > 0) marcas.insertAdjacentHTML('beforeend', `<span class="marca-y" style="left:${pos(r.masaFluencia)}">fluye ${kg(r.masaFluencia)}</span>`);
  if (r.masaRuptura > 0) marcas.insertAdjacentHTML('beforeend', `<span class="marca-u" style="left:${pos(r.masaRuptura)}">rompe ${kg(r.masaRuptura)}</span>`);
  $('masa').value = st.masa;
}

function niceMax(v) {
  const e = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / e;
  return (f <= 1 ? 1 : f <= 1.5 ? 1.5 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 3 ? 3 : f <= 4 ? 4 : f <= 5 ? 5 : f <= 6 ? 6 : f <= 8 ? 8 : 10) * e;
}

function ponerMasa(m, { desdeNumero = false } = {}) {
  st.masa = Math.max(0, m);
  if (Number($('masa').max) < st.masa) ajustarRangoMasa();
  $('masa').value = st.masa;
  if (!desdeNumero) $('masa-num').value = st.masa.toFixed(st.masa >= 10 ? 2 : 3);
  $('masa-peso').textContent = `${(st.masa * G).toFixed(2)} N`;
  recalcular();
}

$('masa').addEventListener('input', (e) => { detenerEnsayo(); ponerMasa(Number(e.target.value)); });
$('masa-num').addEventListener('input', (e) => {
  const v = Number(e.target.value);
  if (e.target.value === '' || !(v >= 0)) return;
  detenerEnsayo();
  ponerMasa(v, { desdeNumero: true });
});
$('btn-descargar').onclick = () => { detenerEnsayo(); ponerMasa(0); };
$('btn-nominal').onclick = () => { detenerEnsayo(); ponerMasa(0.5); };
$('btn-nueva').onclick = () => { detenerEnsayo(); historia.reiniciar(); recalcular(); };

// Ensayo automático: sube la masa a ritmo constante hasta la falla
$('btn-ensayo').onclick = () => {
  if (st.ensayo) { detenerEnsayo(); return; }
  if (historia.rota) historia.reiniciar();
  const mu = limitesMasa().masaRuptura;
  const tasa = Math.max(mu, 0.5) / 12;   // llega a la ruptura en ~12 s
  let tPrev = performance.now();
  $('btn-ensayo').textContent = 'Detener ensayo';
  st.fuenteMasa = 'manual';
  marcarFuente();
  const paso = () => {
    const ahora = performance.now();
    const dt = (ahora - tPrev) / 1000;
    tPrev = ahora;
    ponerMasa(st.masa + tasa * dt);
    if (historia.rota) { detenerEnsayo(); return; }
    st.ensayo = requestAnimationFrame(paso);
  };
  st.ensayo = requestAnimationFrame(paso);
};
function detenerEnsayo() {
  if (st.ensayo) cancelAnimationFrame(st.ensayo);
  st.ensayo = null;
  $('btn-ensayo').textContent = 'Ensayo hasta la falla';
}

// Fuente de la masa: deslizador o celda de carga
document.querySelectorAll('[data-fuente]').forEach((b) => {
  b.onclick = () => { st.fuenteMasa = b.dataset.fuente; detenerEnsayo(); marcarFuente(); };
});
function marcarFuente() {
  document.querySelectorAll('[data-fuente]').forEach((b) => b.classList.toggle('activo', b.dataset.fuente === st.fuenteMasa));
  const celda = st.fuenteMasa === 'celda';
  $('masa').disabled = celda;
  $('masa-num').disabled = celda;
  $('btn-tara').hidden = !celda;
}
$('btn-tara').onclick = () => enviar({ cmd: 'tara' });

// ---------------------------------------------------------------- vista 3D
document.querySelectorAll('[data-vista]').forEach((b) => {
  b.onclick = () => {
    st.vista = b.dataset.vista;
    document.querySelectorAll('[data-vista]').forEach((x) => x.classList.toggle('activo', x === b));
    gemelo.setVistaEsfuerzo(st.vista === 'esfuerzo');
    $('leyenda-calor').hidden = st.vista !== 'esfuerzo';
  };
});
const ESCALA_MAX = 500;
$('escala').addEventListener('input', (e) => {
  st.escalaAuto = false;
  $('escala-auto').checked = false;
  st.escalaManual = Math.pow(ESCALA_MAX, Number(e.target.value));
  recalcular();
});
$('escala-auto').addEventListener('change', (e) => { st.escalaAuto = e.target.checked; recalcular(); });

function escalaVisual(r) {
  if (!st.escalaAuto) return st.escalaManual;
  // Que la pluma baje ~1/4 de su largo justo al llegar a la fluencia
  const dy = deflexionElastica(material(), st.geo, Math.max(r.masaFluencia, 0.05), st.factor);
  let e = (0.25 * st.geo.Lp) / Math.max(dy, 1e-9);
  // Si ya fluyó y la deflexión real creció mucho, se reduce la exageración para no mentir con la vista
  if (r.deltaPunta > 0) e = Math.min(e, (0.4 * st.geo.Lp) / r.deltaPunta);
  return Math.min(Math.max(e, 1), ESCALA_MAX);
}

// ---------------------------------------------------------------- curva
document.querySelectorAll('[data-curva]').forEach((b) => {
  b.onclick = () => {
    st.curvaCompleta = b.dataset.curva === 'completa';
    document.querySelectorAll('[data-curva]').forEach((x) => x.classList.toggle('activo', x === b));
    recalcular();
  };
});
$('curva-otros').addEventListener('change', (e) => { st.compararOtros = e.target.checked; recalcular(); });

// ---------------------------------------------------------------- cálculo principal
function recalcular() {
  const mat = material();
  const r = st.r = calcular(mat, st.geo, st.masa, historia, { factorImpresion: st.factor });
  const p = r.p;

  // --- 3D
  const escala = escalaVisual(r);
  $('escala-v').textContent = `×${escala >= 10 ? escala.toFixed(0) : escala.toFixed(1)}`;
  if (st.escalaAuto) $('escala').value = Math.log(escala) / Math.log(ESCALA_MAX);
  const ratioActual = Array.from(r.sig, (s) => s / p.sy);
  const ratioHist = Array.from(historia.sMax, (s) => s / p.sy);
  gemelo.setDeformacion({
    th: r.th, s: ratioActual, h: ratioHist,
    lean: r.deltaMastil, sm: r.ratioMastil,
    Lp: st.geo.Lp, aFrac: r.a / st.geo.Lp, escala, falla: r.rota,
  });

  // --- Banda de estado
  const banda = $('estado-banda');
  banda.className = `estado-banda ${r.estado}`;
  const T = {
    elastico: ['Zona elástica', `σ = ${(r.ratioRaiz * 100).toFixed(0)} % de σy · recupera su forma al quitar la carga`],
    plastico: ['Deformación plástica', `σ supera σy · la pluma ya no regresará a su forma original`],
    permanente: ['Deformación permanente', `quedó doblada ${mm(r.deltaResidual)} mm aunque baje la carga`],
    falla: ['Falla: ruptura en la raíz de la pluma', `σ superó σu = ${MPa(p.su)} MPa · use "Nueva pieza" para repetir`],
  }[r.estado];
  $('estado-texto').textContent = T[0];
  $('estado-det').textContent = T[1];

  // --- HUD
  $('hud-masa').textContent = `${kg(st.masa)} kg`;
  $('hud-sigma').textContent = `${MPa(r.sRaiz)} MPa`;
  $('hud-sigma').className = `hud__v ${r.ratioRaiz >= 1 ? 'mal' : r.ratioRaiz >= 0.5 ? 'alerta' : ''}`;
  $('hud-delta').textContent = r.rota ? 'falla' : `${mm(r.deltaPunta)} mm`;
  $('hud-fs').textContent = r.rota ? 'falla' : fsTxt(r.critico.FS);
  $('hud-fs').className = `hud__v ${r.rota ? 'mal' : fsClase(r.critico.FS)}`;

  // --- Curva σ–ε
  const sHist = historia.sMax[0];
  const otros = st.compararOtros
    ? MATERIALES.filter((m) => m.id !== st.matId && COMPARAR.includes(m.id))
      .map((m) => ({ p: propiedades(material(m.id), st.factor), nombre: m.nombre, color: m.vista.color }))
    : [];
  curva.dibujar({
    p, color: mat.vista.color, e: r.eRaiz, s: Math.min(r.sRaiz, p.su),
    eHist: sHist > 0 ? deformacionEnCurva(p, sHist) : 0, sHist, epHist: r.epRaiz,
    rota: r.rota, completa: st.curvaCompleta, otros,
  });
  $('lec-s').textContent = `${MPa(r.sRaiz)} MPa`;
  $('lec-e').textContent = `${pct(r.eRaiz)} %`;
  $('lec-ep').textContent = `${pct(r.epRaiz)} %`;
  $('lec-r').textContent = fx(r.ratioRaiz, 3);
  $('lec-r').className = r.ratioRaiz >= 1 ? 'mal' : '';

  // --- Resultados
  pintarResultados(r, mat);
  pintarComparacion();
  $('memoria').innerHTML = renderMemoria(generarMemoria(r, mat));
}

function deformacionEnCurva(p, s) {
  // ε sobre la curva de carga para el máximo esfuerzo que ha visto la raíz
  const e = deformacionDeEsfuerzo(p, Math.min(s, p.su));
  return Number.isFinite(e) ? e : p.eu;
}

function pintarResultados(r, mat) {
  const p = r.p;
  $('res-mat').textContent = `${mat.nombre} · E = ${mat.E} GPa`;
  const faltaY = r.masaFluencia - st.masa;
  let resumen = `Con <b>${kg(st.masa)} kg</b> en el gancho (a ${fx(r.a, 2)} m), la raíz de la pluma de <b>${mat.nombre}</b> trabaja a ` +
    `<b>${MPa(r.sRaiz)} MPa</b>, el <b>${(r.ratioRaiz * 100).toFixed(0)} %</b> de su fluencia. `;
  if (r.rota) resumen += 'La pluma <b>ya se rompió</b>.';
  else if (r.sRaiz > p.sy) resumen += 'El material <b>ya fluye</b>: parte de la deformación será permanente.';
  else resumen += `Empezará a deformarse plásticamente con <b>${kg(r.masaFluencia)} kg</b> y se rompería con <b>${kg(r.masaRuptura)} kg</b>.`;
  if (mat.falla === 'Frágil' && !r.rota) resumen += ' Es un material frágil: entre fluir y romperse hay muy poco margen.';
  if (!r.rota && r.deltaPunta / st.geo.Lp > 0.1) resumen += ' <span class="alerta">δ/L > 10 %: la teoría de deflexión pequeña ya es solo aproximada.</span>';
  $('resumen').innerHTML = resumen;

  $('k-my').textContent = `${kg(r.masaFluencia)} kg`;
  $('k-my-s').innerHTML = faltaY > 0 ? `faltan ${kg(faltaY)} kg · σy = ${MPa(p.sy)} MPa` : `<span class="mal">superada</span> · σy = ${MPa(p.sy)} MPa`;
  $('k-mu').textContent = `${kg(r.masaRuptura)} kg`;
  $('k-mu-s').textContent = `σu = ${MPa(p.su)} MPa · εu = ${pct(p.eu)} %`;
  $('k-d').textContent = r.rota ? 'falla' : `${mm(r.deltaPunta)} mm`;
  $('k-d-s').textContent = Math.abs(r.deltaPunta - r.deltaFormula) / Math.max(r.deltaFormula, 1e-12) < 0.005
    ? `δ/L = ${(r.deltaPunta / st.geo.Lp * 100).toFixed(2)} % · elástica`
    : `elástica sería ${mm(r.deltaFormula)} mm`;
  $('k-dr').textContent = r.rota ? 'falla' : `${mm(r.deltaResidual)} mm`;
  $('k-dr').className = `kpi__v ${r.deltaResidual > 1e-5 ? 'mal' : ''}`;
  $('k-fs').textContent = fsTxt(r.FSflex);
  $('k-fs').className = `kpi__v ${fsClase(r.FSflex)}`;
  $('k-fp').textContent = fsTxt(r.FSpandeo);
  $('k-fp').className = `kpi__v ${fsClase(r.FSpandeo)}`;
  $('k-fp-s').textContent = `Pcr = ${fx(r.Pcr, 1)} N · P = ${fx(r.P, 1)} N`;
  $('k-mv').textContent = `${fx(r.Mvolc, 3)} N·m`;
  $('k-mv-s').textContent = `estabilizador ${fx(r.Mest, 3)} · neto ${fx(r.Mneto, 3)}`;
  $('k-sm').textContent = `${MPa(r.sMastil)} MPa`;
  $('k-sm-s').textContent = `FS ${fsTxt(r.FSmastil)} · inclinación ${mm(r.deltaMastil)} mm`;
  $('critico').innerHTML = r.rota
    ? 'Falló la <b>raíz de la pluma</b>: el esfuerzo superó la resistencia última.'
    : `Elemento crítico: <b>${r.critico.nombre}</b> con FS = <b class="${fsClase(r.critico.FS)}">${fsTxt(r.critico.FS)}</b>.`;
}

function pintarComparacion() {
  const tb = $('tabla-comp').querySelector('tbody');
  const filas = MATERIALES.map((base) => {
    const m = material(base.id);
    const r = calcular(m, st.geo, st.masa, null, { factorImpresion: st.factor });
    return `<tr class="clic${base.id === st.matId ? ' activo' : ''}" data-id="${base.id}">
      <td><span class="punto" style="background:${m.vista.color}"></span>${m.nombre}</td>
      <td>${m.E}</td>
      <td>${r.rota ? '<span class="mal">rompe</span>' : `${mm(r.deltaPunta)} mm`}</td>
      <td>${kg(r.masaFluencia)} kg</td>
      <td>${kg(r.masaRuptura)} kg</td></tr>`;
  });
  tb.innerHTML = filas.join('');
  tb.querySelectorAll('tr').forEach((tr) => { tr.onclick = () => seleccionar(tr.dataset.id); });
}

// ---------------------------------------------------------------- medición física
$('med-agregar').onclick = () => {
  const masa = Number($('med-masa').value);
  const dMed = Number($('med-delta').value) / 1000;
  if (!($('med-masa').value !== '' && masa >= 0) || !(dMed >= 0) || $('med-delta').value === '') return;
  const mat = material();
  const r = calcular(mat, st.geo, masa, null, { factorImpresion: st.factor });
  st.mediciones.push({ mat: mat.nombre, masa, dMed, dTeo: r.deltaPunta, err: r.deltaPunta > 0 ? ((dMed - r.deltaPunta) / r.deltaPunta) * 100 : NaN });
  pintarMediciones();
  $('med-delta').value = '';
};
$('med-masa').value = '0.50';
function pintarMediciones() {
  $('tabla-med').hidden = !st.mediciones.length;
  $('med-csv').disabled = !st.mediciones.length;
  $('tabla-med').querySelector('tbody').innerHTML = st.mediciones.map((m) => {
    const c = Math.abs(m.err) <= 10 ? 'bien' : Math.abs(m.err) <= 25 ? 'alerta' : 'mal';
    return `<tr><td>${m.mat}</td><td>${kg(m.masa)}</td><td>${mm(m.dMed)}</td><td>${mm(m.dTeo)}</td><td class="${c}">${fx(m.err, 1)} %</td></tr>`;
  }).join('');
}
$('med-csv').onclick = () => {
  const lineas = ['material,masa_kg,deflexion_medida_mm,deflexion_teorica_mm,error_pct'];
  for (const m of st.mediciones) lineas.push([m.mat, m.masa, (m.dMed * 1000).toFixed(2), (m.dTeo * 1000).toFixed(2), m.err.toFixed(2)].join(','));
  descargar(lineas.join('\n'), `mediciones_deflexion_${marcaTiempo()}.csv`, 'text/csv');
};

// ---------------------------------------------------------------- memoria de cálculo
function generarMemoria(r, mat) {
  const g = st.geo, p = r.p, sp = r.sp, sm = r.sm;
  const n = (v, d = 3) => fx(v, d);
  const L = [];
  L.push('# Memoria de cálculo · Deformación de la pluma de la grúa torre');
  L.push(`Material: ${mat.nombre}. E = ${mat.E} GPa, σy = ${MPa(p.sy)} MPa, σu = ${MPa(p.su)} MPa, εu = ${pct(p.eu)} %${mat.impreso && st.factor !== 1 ? ` (factor de impresión ${st.factor.toFixed(2)} aplicado a σy y σu)` : ''}.`);
  L.push(`Masa en el gancho m = ${n(st.masa)} kg, a ${n(r.a, 2)} m de la raíz de la pluma.`);
  L.push(`W = m·g = ${n(st.masa)} × 9.81 = ${n(r.W)} N`);

  L.push('## 1. Propiedades de sección');
  L.push(`Pluma: tubo cuadrado ${g.bP} × ${g.bP} mm, t = ${g.tP} mm`);
  L.push(`I = (b⁴ − (b − 2t)⁴)/12 = (${g.bP}⁴ − ${g.bP - 2 * g.tP}⁴)/12 = ${n(sp.I_mm4, 2)} mm⁴`);
  L.push(`c = b/2 = ${n(sp.c * 1000, 2)} mm ; S = I/c = ${n(sp.S * 1e9, 2)} mm³`);
  L.push(`Mástil: tubo cuadrado ${g.bM} × ${g.bM} mm, t = ${g.tM} mm → I = ${n(sm.I_mm4, 2)} mm⁴, A = ${n(sm.A_mm2, 2)} mm²`);

  L.push('## 2. Equilibrio y vuelco');
  L.push(`M_volcador = W·a + W_pluma·L/2 = ${n(r.W)} × ${n(r.a, 2)} + ${n(r.Wp)} × ${n(g.Lp / 2, 3)} = ${n(r.Mvolc)} N·m`);
  L.push(`M_estabilizador = W_contrapeso·r_c = ${n(r.Wc)} × ${n(g.rc, 2)} = ${n(r.Mest)} N·m`);
  L.push(`M_neto = M_volcador − M_estabilizador = ${n(r.Mneto)} N·m`);
  L.push(`Contrapeso para equilibrio perfecto = (m·a + m_pluma·L/2)/r_c = ${n(r.mContraIdeal, 2)} kg`);

  L.push('## 3. Esfuerzo de flexión en la raíz de la pluma');
  L.push(`σ = M·c/I = ${n(r.Mvolc)} × ${n(sp.c, 4)} / ${sp.I.toExponential(4)} = ${MPa(r.sRaiz)} MPa`);
  L.push(`σ/σy = ${n(r.ratioRaiz)} → ${r.rota ? 'supera σu: ruptura' : r.sRaiz > p.sy ? 'zona plástica' : 'zona elástica'}`);

  L.push('## 4. Deformación unitaria (curva σ–ε)');
  if (r.sRaiz <= p.sy && r.epRaiz === 0) {
    L.push(`Zona elástica (ley de Hooke): ε = σ/E = ${MPa(r.sRaiz)} MPa / ${mat.E} GPa = ${pct(r.eRaiz)} %`);
  } else {
    L.push(`Deformación de fluencia εy = σy/E = ${pct(p.ey)} %`);
    L.push(`Con la curva del material, la fibra más esforzada llega a ε = ${pct(r.eRaiz)} %`);
    L.push(`Al quitar la carga recupera σ/E y queda εp = ${pct(r.epRaiz)} % de deformación permanente`);
    L.push('Modelo de fibra extrema: cada sección sigue la curva σ–ε del material con σ = M·c/I; al descargar regresa por una recta paralela a E.');
  }

  L.push('## 5. Deflexión de la pluma');
  L.push(`EI = ${mat.E} GPa × ${sp.I.toExponential(4)} m⁴ = ${n(p.E * sp.I, 3)} N·m²`);
  L.push(`δ_elástica = W·a²(3L − a)/(6EI) + w·L⁴/(8EI) = ${mm(r.deltaFormula)} mm  (w = W_pluma/L = ${n(r.Wp / g.Lp)} N/m)`);
  if (Math.abs(r.deltaPunta - r.deltaFormula) > r.deltaFormula * 0.005) {
    L.push(`δ con plasticidad (integrando κ = ε/c a lo largo de la pluma) = ${mm(r.deltaPunta)} mm`);
  }
  L.push(`Deflexión permanente al quitar la carga = ${mm(r.deltaResidual)} mm ; zona plastificada desde la raíz: ${n(r.largoPlastico * 1000, 0)} mm`);

  L.push('## 6. Carga límite');
  L.push(`m_fluencia = (σy·S − W_pluma·L/2)/(a·g) = (${MPa(p.sy)}e6 × ${sp.S.toExponential(4)} − ${n(r.Wp * g.Lp / 2)})/(${n(r.a, 2)} × 9.81) = ${kg(r.masaFluencia)} kg`);
  L.push(`m_ruptura = (σu·S − W_pluma·L/2)/(a·g) = ${kg(r.masaRuptura)} kg`);

  L.push('## 7. Mástil');
  L.push(`P = (m + m_pluma + m_contrapeso + m_mástil)·g = (${n(st.masa)} + ${g.mPluma} + ${g.mContra} + ${g.mMastil}) × 9.81 = ${n(r.P, 2)} N`);
  L.push(`σ = P/A + |M_neto|·c/I = ${MPa(r.sAxial)} + ${MPa(r.sFlexM)} = ${MPa(r.sMastil)} MPa → FS = σy/σ = ${fsTxt(r.FSmastil)}`);
  L.push(`Pandeo de Euler (empotrada-libre, K = ${g.K}): Pcr = π²EI/(K·H)² = ${n(r.Pcr, 2)} N → FS_pandeo = Pcr/P = ${fsTxt(r.FSpandeo)}`);
  L.push(`Inclinación de la punta del mástil: δ = M_neto·H²/(2EI) = ${mm(r.deltaMastil)} mm`);

  L.push('## 8. Factores de seguridad');
  L.push('| Revisión | FS |');
  L.push('|---|---|');
  L.push(`| Flexión de la pluma (σy/σ) | ${fsTxt(r.FSflex)} |`);
  L.push(`| Ruptura de la pluma (σu/σ) | ${fsTxt(r.FSrupt)} |`);
  L.push(`| Mástil (compresión + flexión) | ${fsTxt(r.FSmastil)} |`);
  L.push(`| Pandeo del mástil | ${fsTxt(r.FSpandeo)} |`);
  L.push(`Elemento crítico: ${r.critico.nombre}.`);

  L.push(`## 9. Comparación de materiales con ${kg(st.masa)} kg`);
  L.push('| Material | E (GPa) | σy (MPa) | δ (mm) | FS flexión | m fluencia (kg) | m ruptura (kg) |');
  L.push('|---|---|---|---|---|---|---|');
  for (const base of MATERIALES) {
    const m = material(base.id);
    const q = calcular(m, g, st.masa, null, { factorImpresion: st.factor });
    L.push(`| ${m.nombre} | ${m.E} | ${MPa(q.p.sy)} | ${q.rota ? 'rompe' : mm(q.deltaPunta)} | ${fsTxt(q.FSflex)} | ${kg(q.masaFluencia)} | ${kg(q.masaRuptura)} |`);
  }
  L.push('Supuestos: pluma como viga en voladizo empotrada en el mástil, peso propio repartido, perfil homogéneo (sin relleno ni anisotropía de impresión), deflexiones pequeñas. Las propiedades son valores típicos editables en la plataforma.');
  return L.join('\n');
}

const escapar = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function renderMemoria(texto) {
  let html = '';
  let tabla = [];
  const cerrarTabla = () => {
    if (!tabla.length) return;
    const filas = tabla.filter((l) => !/^\|\s*-/.test(l)).map((l) => l.split('|').slice(1, -1).map((c) => escapar(c.trim())));
    html += '<table><tr>' + filas[0].map((c) => `<th>${c}</th>`).join('') + '</tr>' +
      filas.slice(1).map((f) => '<tr>' + f.map((c) => `<td>${c}</td>`).join('') + '</tr>').join('') + '</table>';
    tabla = [];
  };
  for (const l of texto.split('\n')) {
    if (l.startsWith('|')) { tabla.push(l); continue; }
    cerrarTabla();
    if (l.startsWith('# ') || !l.trim()) continue;
    if (l.startsWith('## ')) html += `<h4>${escapar(l.slice(3))}</h4>`;
    else if (/ = /.test(l) && !/^(Material|Masa|Supuestos|Modelo|Con la curva|Al quitar)/.test(l)) html += `<div class="ec">${escapar(l)}</div>`;
    else html += `<p>${escapar(l)}</p>`;
  }
  cerrarTabla();
  return html;
}

$('btn-memoria').onclick = () => {
  if (!st.r) return;
  descargar(generarMemoria(st.r, material()), `memoria_deformacion_${material().id}_${marcaTiempo()}.md`, 'text/markdown');
};
$('btn-captura').onclick = () => {
  const c = document.querySelector('#escena canvas');
  if (!c) return;
  const a = document.createElement('a');
  a.href = c.toDataURL('image/png');
  a.download = `grua_${material().id}_${st.masa.toFixed(2)}kg_${marcaTiempo()}.png`;
  a.click();
};

function descargar(texto, nombre, tipo) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([texto], { type: tipo }));
  a.download = nombre;
  a.click();
  URL.revokeObjectURL(a.href);
}
function marcaTiempo() {
  return new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
}

// ---------------------------------------------------------------- conexión con la grúa
let ws;
function conectar() {
  ws = new WebSocket(`ws://${location.host}/ws`);
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.tipo === 'estado') alEstado(msg);
    else if (msg.tipo === 'config') alConfig(msg);
  };
  ws.onclose = () => {
    marcarConexion(false, 'Sin conexión con el programa');
    setTimeout(conectar, 1500);
  };
}
function enviar(obj) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
}
function marcarConexion(ok, texto) {
  const el = $('conexion');
  el.classList.toggle('ok', ok);
  el.classList.toggle('mal', !ok);
  el.querySelector('span').textContent = texto;
}

function alConfig(c) {
  $('simulador').hidden = !c.simulado;
  $('control-etq').textContent = c.simulado ? 'Potenciómetros (simulador)' : 'Potenciómetros de la grúa real';
  if (c.simulado && c.pot_giro != null) {
    $('sim-giro').value = c.pot_giro;
    $('sim-giro-v').textContent = `${Number(c.pot_giro).toFixed(1)}°`;
    $('sim-altura').value = c.pot_altura;
    $('sim-altura-v').textContent = `${Number(c.pot_altura).toFixed(0)}°`;
  }
}

let arrastrando = false;
['sim-giro', 'sim-altura'].forEach((id) => $(id).addEventListener('pointerdown', () => { arrastrando = true; }));
window.addEventListener('pointerup', () => { arrastrando = false; });

function alEstado(s) {
  st.servidor = s;
  marcarConexion(s.conectado, s.conectado ? s.fuente : `${s.fuente} · sin datos`);
  if (s.simulado && !arrastrando && s.pot_giro != null) {
    $('sim-giro').value = s.pot_giro;
    $('sim-giro-v').textContent = `${s.pot_giro.toFixed(1)}°`;
    $('sim-altura').value = s.pot_altura;
    $('sim-altura-v').textContent = `${s.pot_altura.toFixed(0)}°`;
  }
  gemelo.actualizar({ phi: s.phi, L: s.L_modelo });
  $('hud-phi').textContent = `${s.phi.toFixed(1)}°`;
  $('lec-phi').textContent = `${s.phi.toFixed(1)}°`;
  $('lec-L').textContent = `${(s.L * 1000).toFixed(0)} mm`;
  $('lec-z').textContent = `${s.z >= 0 ? '+' : ''}${(s.z * 1000).toFixed(0)} mm`;

  // Celda de carga
  const hay = s.masa_celda != null;
  if (hay !== st.hayCelda) {
    st.hayCelda = hay;
    $('fuente-masa').hidden = !hay;
    if (hay && !st.ensayo) st.fuenteMasa = 'celda';
    if (!hay) st.fuenteMasa = 'manual';
    marcarFuente();
  }
  if (hay && st.fuenteMasa === 'celda' && Math.abs(s.masa_celda - st.masa) > 0.0005) ponerMasa(s.masa_celda);
}

let ultimoEnvio = 0;
function enviarPot(datos) {
  const ahora = performance.now();
  if (ahora - ultimoEnvio < 25) return;
  ultimoEnvio = ahora;
  enviar({ cmd: 'pot', ...datos });
}
$('sim-giro').addEventListener('input', (e) => {
  $('sim-giro-v').textContent = `${Number(e.target.value).toFixed(1)}°`;
  enviarPot({ giro: Number(e.target.value) });
});
$('sim-giro').addEventListener('change', (e) => enviar({ cmd: 'pot', giro: Number(e.target.value) }));
$('sim-altura').addEventListener('input', (e) => {
  $('sim-altura-v').textContent = `${e.target.value}°`;
  enviarPot({ altura: Number(e.target.value) });
});
$('sim-altura').addEventListener('change', (e) => enviar({ cmd: 'pot', altura: Number(e.target.value) }));

// ---------------------------------------------------------------- inicio
pintarMateriales();
pintarPropiedades();
pintarGeometria();
aplicarVista();
ajustarRangoMasa();
ponerMasa(0.5);
marcarFuente();
conectar();
