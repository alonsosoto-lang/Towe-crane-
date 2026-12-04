// Cálculo estructural de la grúa torre (Avance 2, sección 7) en tiempo real.
//
//   Pluma: viga en voladizo empotrada en el mástil, con la carga a una distancia "a"
//          de la raíz y su peso propio repartido.
//   Mástil: columna empotrada-libre con carga axial + el momento no compensado
//           por el contrapeso. Pandeo de Euler con K = 2.
//
// La deformación plástica se modela con la curva esfuerzo-deformación del material
// aplicada a la fibra más esforzada de cada sección (modelo de fibra extrema):
//   - zona elástica:  ε = σ / E
//   - zona plástica:  curva de endurecimiento de σy a σu (hasta εu)
//   - al descargar:   recupera solo la parte elástica (recta paralela a E) y queda εp
// Es una aproximación de curso: en la zona elástica coincide con la teoría de vigas.

export const G = 9.81;
export const N_PUNTOS = 48;          // secciones a lo largo de la pluma
const EXP_ENDURECIMIENTO = 0.35;     // forma de la curva plástica (cóncava)

// Parámetros del Avance 2 (sección 7.A)
export const GEOMETRIA_AVANCE2 = {
  Lp: 0.50,        // m   largo de la pluma
  a: 0.50,         // m   radio de la carga (raíz de la pluma → gancho)
  rc: 0.15,        // m   brazo del contrapeso
  H: 0.60,         // m   altura del mástil
  bP: 15, tP: 1.5, // mm  perfil tubular cuadrado de la pluma
  bM: 20, tM: 2.0, // mm  perfil tubular cuadrado del mástil
  mPluma: 0.25,    // kg  peso propio de la pluma
  mContra: 1.20,   // kg  contrapeso
  mMastil: 0.15,   // kg  peso del mástil
  K: 2.0,          // factor de longitud efectiva (empotrada-libre)
};

/** Tubo cuadrado de lado b y espesor t (mm) → A (m²), I (m⁴), c (m), S (m³). */
export function tuboCuadrado(b, t) {
  const bi = Math.max(b - 2 * t, 0);
  const I_mm4 = (b ** 4 - bi ** 4) / 12;
  const A_mm2 = b * b - bi * bi;
  const c_mm = b / 2;
  return { A: A_mm2 * 1e-6, I: I_mm4 * 1e-12, c: c_mm * 1e-3, S: (I_mm4 / c_mm) * 1e-9, I_mm4, A_mm2 };
}

/** Propiedades efectivas (aplica el factor de impresión a la resistencia). */
export function propiedades(mat, factorImpresion = 1) {
  const f = mat.impreso ? factorImpresion : 1;
  const E = mat.E * 1e9;
  const sy = mat.sy * 1e6 * f;
  const su = Math.max(mat.su * 1e6 * f, sy * 1.001);
  const ey = sy / E;
  const eu = Math.max(mat.eu, ey * 1.05);
  return { E, sy, su, ey, eu };
}

/** Curva de carga monótona: ε(σ) (σ ≥ 0). Devuelve Infinity si σ > σu. */
export function deformacionDeEsfuerzo(p, s) {
  if (s <= p.sy) return s / p.E;
  if (s > p.su) return Infinity;
  const u = (s - p.sy) / (p.su - p.sy);
  return p.ey + (p.eu - p.ey) * Math.pow(u, 1 / EXP_ENDURECIMIENTO);
}

/** Curva σ(ε) para dibujar. */
export function esfuerzoDeDeformacion(p, e) {
  if (e <= p.ey) return e * p.E;
  if (e >= p.eu) return p.su;
  const u = (e - p.ey) / (p.eu - p.ey);
  return p.sy + (p.su - p.sy) * Math.pow(u, EXP_ENDURECIMIENTO);
}

/**
 * Historia de carga de la "probeta": guarda el máximo esfuerzo que ha visto cada sección.
 * Se reinicia al cambiar de material o al presionar "Nueva pieza".
 */
export class Historia {
  constructor() { this.reiniciar(); }
  reiniciar() {
    this.sMax = new Float64Array(N_PUNTOS + 1);
    this.sMaxMastil = 0;
    this.rota = false;
  }
}

/** Fibra extrema con historia: ε para el esfuerzo actual s dado el máximo previo sMax. */
function deformacionConHistoria(p, s, sMax) {
  if (s >= sMax) return deformacionDeEsfuerzo(p, s);           // cargando sobre la curva
  const ep = sMax > p.sy ? deformacionDeEsfuerzo(p, sMax) - sMax / p.E : 0;
  return ep + s / p.E;                                          // descarga elástica
}

function momentoPluma(x, W, wp, a, Lp) {
  return W * Math.max(a - x, 0) + (wp * (Lp - x) ** 2) / 2;
}

/**
 * Calcula todo para un material, una geometría y una masa en el gancho.
 * Si `historia` se pasa y `actualizar` es true, registra los nuevos máximos.
 */
export function calcular(mat, geo, masa, historia = null, { factorImpresion = 1, actualizar = true } = {}) {
  const p = propiedades(mat, factorImpresion);
  const sp = tuboCuadrado(geo.bP, geo.tP);
  const sm = tuboCuadrado(geo.bM, geo.tM);
  const Lp = geo.Lp;
  const a = Math.min(Math.max(geo.a, 0), Lp);

  const W = masa * G;
  const Wp = geo.mPluma * G;
  const wp = Wp / Lp;
  const Wc = geo.mContra * G;
  const Wm = geo.mMastil * G;

  // ---- Equilibrio y vuelco (7.B)
  const Mvolc = W * a + Wp * (Lp / 2);
  const Mest = Wc * geo.rc;
  const Mneto = Mvolc - Mest;
  const mContraIdeal = (masa * a + geo.mPluma * Lp / 2) / geo.rc;

  // ---- Pluma: esfuerzo y deformación sección por sección
  const dx = Lp / N_PUNTOS;
  const xs = new Float64Array(N_PUNTOS + 1);
  const M = new Float64Array(N_PUNTOS + 1);
  const sig = new Float64Array(N_PUNTOS + 1);
  const eps = new Float64Array(N_PUNTOS + 1);
  const epsP = new Float64Array(N_PUNTOS + 1);    // deformación permanente de la fibra
  const kap = new Float64Array(N_PUNTOS + 1);
  let rota = historia?.rota ?? false;
  for (let i = 0; i <= N_PUNTOS; i++) {
    const x = i * dx;
    xs[i] = x;
    M[i] = momentoPluma(x, W, wp, a, Lp);
    sig[i] = (M[i] * sp.c) / sp.I;
    const sMaxPrevio = historia ? historia.sMax[i] : 0;
    if (sig[i] > p.su) rota = true;
    const sMax = Math.max(sMaxPrevio, Math.min(sig[i], p.su));
    let e = deformacionConHistoria(p, Math.min(sig[i], p.su), sMaxPrevio);
    if (!Number.isFinite(e)) e = p.eu;
    eps[i] = e;
    epsP[i] = sMax > p.sy ? Math.max(deformacionDeEsfuerzo(p, sMax) - sMax / p.E, 0) : 0;
    kap[i] = e / sp.c;
    if (historia && actualizar) historia.sMax[i] = sMax;
  }
  if (historia && actualizar) historia.rota = rota;

  // Integración de la curvatura: θ' = κ, v' = θ, con v(0) = θ(0) = 0 (empotramiento)
  const { th, v } = integrarDeflexion(kap, dx);
  const { th: thRes, v: vRes } = integrarDeflexion(epsP.map((e) => e / sp.c), dx);

  // Deflexión elástica de libro (para la memoria de cálculo y verificación)
  const EI = p.E * sp.I;
  const deltaFormula = (W * a * a * (3 * Lp - a)) / (6 * EI) + (wp * Lp ** 4) / (8 * EI);
  const vEnCarga = interpolar(v, a / Lp);

  // ---- Raíz de la pluma (sección crítica)
  const sRaiz = sig[0];
  const eRaiz = eps[0];
  const masaFluencia = (p.sy * sp.S - Wp * Lp / 2) / (a * G);
  const masaRuptura = (p.su * sp.S - Wp * Lp / 2) / (a * G);
  const largoPlastico = sig[0] > p.sy || (historia && historia.sMax[0] > p.sy)
    ? xs[ultimoIndice(historia ? historia.sMax : sig, p.sy)] : 0;

  // ---- Mástil (7.E) — compresión + flexión por el momento no compensado
  const P = (masa + geo.mPluma + geo.mContra + geo.mMastil) * G;
  const sAxial = P / sm.A;
  const sFlexM = (Math.abs(Mneto) * sm.c) / sm.I;
  const sMastil = sAxial + sFlexM;
  const Pcr = (Math.PI ** 2 * p.E * sm.I) / (geo.K * geo.H) ** 2;
  const deltaMastil = (Mneto * geo.H ** 2) / (2 * p.E * sm.I);   // inclinación de la punta del mástil
  if (historia && actualizar) historia.sMaxMastil = Math.max(historia.sMaxMastil, sMastil);

  // ---- Factores de seguridad
  const FSflex = sRaiz > 0 ? p.sy / sRaiz : Infinity;
  const FSrupt = sRaiz > 0 ? p.su / sRaiz : Infinity;
  const FSmastil = sMastil > 0 ? p.sy / sMastil : Infinity;
  const FSpandeo = P > 0 ? Pcr / P : Infinity;
  const candidatos = [
    { id: 'pluma', nombre: 'Raíz de la pluma (flexión)', FS: FSflex },
    { id: 'mastil', nombre: 'Base del mástil (compresión + flexión)', FS: FSmastil },
    { id: 'pandeo', nombre: 'Mástil (pandeo de Euler)', FS: FSpandeo },
  ];
  const critico = candidatos.reduce((m, c) => (c.FS < m.FS ? c : m));

  const plastico = (historia ? historia.sMax[0] : sRaiz) > p.sy;
  const estado = rota ? 'falla' : sRaiz > p.sy ? 'plastico' : plastico ? 'permanente' : 'elastico';

  return {
    p, sp, sm, masa, a, Lp,
    W, Wp, Wc, Wm, Mvolc, Mest, Mneto, mContraIdeal,
    xs, M, sig, eps, epsP, v, vRes,
    sRaiz, eRaiz, epRaiz: epsP[0], ratioRaiz: sRaiz / p.sy,
    deltaPunta: v[N_PUNTOS], deltaCarga: vEnCarga, deltaFormula, deltaResidual: vRes[N_PUNTOS],
    th, thRes, giroPunta: th[N_PUNTOS],
    masaFluencia, masaRuptura, largoPlastico,
    P, sAxial, sFlexM, sMastil, Pcr, deltaMastil, ratioMastil: sMastil / p.sy,
    FSflex, FSrupt, FSmastil, FSpandeo, critico,
    estado, rota,
  };
}

// Integra la curvatura con cinemática de rotaciones grandes (la pluma no se estira):
//   θ' = κ  ;  v' = sen θ   → para giros pequeños es la teoría de vigas de siempre (v'' = κ)
function integrarDeflexion(kap, dx) {
  const n = kap.length;
  const th = new Float64Array(n);
  const v = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    th[i] = Math.min(th[i - 1] + 0.5 * (kap[i - 1] + kap[i]) * dx, Math.PI / 2);
    v[i] = v[i - 1] + 0.5 * (Math.sin(th[i - 1]) + Math.sin(th[i])) * dx;
  }
  return { th, v };
}

function ultimoIndice(arr, umbral) {
  let k = 0;
  for (let i = 0; i < arr.length; i++) if (arr[i] > umbral) k = i;
  return k;
}

/** Interpola un arreglo muestreado uniformemente en s ∈ [0, 1]. */
export function interpolar(arr, s) {
  const n = arr.length - 1;
  const u = Math.min(Math.max(s, 0), 1) * n;
  const i = Math.min(Math.floor(u), n - 1);
  const f = u - i;
  return arr[i] * (1 - f) + arr[i + 1] * f;
}

/** Deflexión elástica en la punta para una masa (para elegir la escala visual). */
export function deflexionElastica(mat, geo, masa, factorImpresion = 1) {
  const p = propiedades(mat, factorImpresion);
  const sp = tuboCuadrado(geo.bP, geo.tP);
  const EI = p.E * sp.I;
  const a = Math.min(geo.a, geo.Lp);
  const W = masa * G;
  const wp = (geo.mPluma * G) / geo.Lp;
  return (W * a * a * (3 * geo.Lp - a)) / (6 * EI) + (wp * geo.Lp ** 4) / (8 * EI);
}
