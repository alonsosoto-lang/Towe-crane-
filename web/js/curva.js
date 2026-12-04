// Curva esfuerzo–deformación (σ–ε) en vivo, dibujada en canvas.
import { esfuerzoDeDeformacion } from './estructura.js';

const COL = {
  rejilla: '#222932', eje: '#3a4450', texto: '#6b7683', texto2: '#9aa5b1',
  elastica: 'rgba(76, 195, 138, 0.07)', plastica: 'rgba(242, 169, 59, 0.07)',
  curva: '#e8ecf1', fluencia: '#e5b84b', punto: '#f2a93b', falla: '#e5675b', descarga: '#5cc8e6',
};

export class CurvaSE {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.alto = Number(canvas.getAttribute('height')) || 240;
    this.xMaxVista = null;
    this.yMaxVista = null;
    new ResizeObserver(() => this._dimensionar()).observe(canvas);
    this._dimensionar();
  }

  _dimensionar() {
    const dpr = window.devicePixelRatio || 1;
    const w = this.canvas.clientWidth || 360;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(this.alto * dpr);
    this.canvas.style.height = this.alto + 'px';
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.w = w;
    this.h = this.alto;
    if (this._ultimo) this.dibujar(this._ultimo, true);
  }

  /**
   * d = { p, color, nombre, e, s, eHist, sHist, epHist, rota, completa, otros: [{p, nombre, color}] }
   * p con E, sy, su, ey, eu en SI. e en fracción, s en Pa.
   */
  dibujar(d, sinAnimar = false) {
    this._ultimo = d;
    const { ctx, w, h } = this;
    const m = { izq: 46, der: 14, arr: 14, aba: 30 };
    const { p } = d;
    ctx.clearRect(0, 0, w, h);

    // ---- Rango (sigue al punto: en zona elástica se ve la recta; al fluir se abre)
    let xObj;
    if (d.completa) xObj = p.eu * 1.08;
    else xObj = Math.min(Math.max(3.2 * p.ey, 1.35 * d.e, 1.15 * (d.eHist || 0)), p.eu * 1.08);
    const yObj = p.su * 1.18;
    if (sinAnimar || this.xMaxVista == null) { this.xMaxVista = xObj; this.yMaxVista = yObj; }
    this.xMaxVista += (xObj - this.xMaxVista) * 0.25;
    this.yMaxVista += (yObj - this.yMaxVista) * 0.25;
    const xMax = this.xMaxVista, yMax = this.yMaxVista;

    const X = (e) => m.izq + (e / xMax) * (w - m.izq - m.der);
    const Y = (s) => h - m.aba - (s / yMax) * (h - m.arr - m.aba);

    // ---- Zonas
    ctx.fillStyle = COL.elastica;
    ctx.fillRect(m.izq, m.arr, Math.max(X(p.ey) - m.izq, 0), h - m.arr - m.aba);
    ctx.fillStyle = COL.plastica;
    ctx.fillRect(X(p.ey), m.arr, Math.max(Math.min(X(p.eu), w - m.der) - X(p.ey), 0), h - m.arr - m.aba);

    // ---- Rejilla
    ctx.font = '10.5px "JetBrains Mono", Consolas, monospace';
    ctx.textBaseline = 'middle';
    const pasoY = pasoBonito(yMax / 1e6 / 4) * 1e6;
    for (let v = 0; v <= yMax + 1; v += pasoY) {
      const y = Y(v);
      ctx.strokeStyle = v === 0 ? COL.eje : COL.rejilla;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(m.izq, y); ctx.lineTo(w - m.der, y); ctx.stroke();
      ctx.fillStyle = COL.texto; ctx.textAlign = 'right';
      ctx.fillText(fmt(v / 1e6), m.izq - 6, y);
    }
    const pasoX = pasoBonito((xMax * 100) / 3.5) / 100;
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    for (let v = 0; v <= xMax + 1e-12; v += pasoX) {
      const x = X(v);
      ctx.strokeStyle = v === 0 ? COL.eje : COL.rejilla;
      ctx.beginPath(); ctx.moveTo(x, m.arr); ctx.lineTo(x, h - m.aba); ctx.stroke();
      ctx.fillStyle = COL.texto;
      ctx.fillText(fmt(v * 100), x, h - m.aba + 5);
    }
    ctx.fillStyle = COL.texto2;
    ctx.textAlign = 'right';
    ctx.fillText('ε (%)', w - m.der, h - 12);
    ctx.save();
    ctx.translate(11, m.arr + (h - m.arr - m.aba) / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.fillText('σ (MPa)', 0, 0);
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.rect(m.izq, m.arr - 2, w - m.izq - m.der, h - m.arr - m.aba + 2);
    ctx.clip();

    // ---- Otros materiales (comparación)
    for (const o of d.otros || []) {
      ctx.strokeStyle = o.color;
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 1.2;
      this._trazarCurva(o.p, X, Y, xMax);
      ctx.globalAlpha = 0.6;
      const eTxt = Math.min(o.p.eu, xMax * 0.97);
      const sTxt = esfuerzoDeDeformacion(o.p, eTxt);
      const yTxt = Y(sTxt);
      if (sTxt < yMax * 0.95 && yTxt > m.arr + 12) {
        ctx.fillStyle = o.color; ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
        ctx.font = '10px "Segoe UI", system-ui, sans-serif';
        ctx.fillText(o.nombre, X(eTxt) - 2, yTxt - 2);
      }
      ctx.globalAlpha = 1;
    }

    // ---- Curva del material
    ctx.strokeStyle = d.color || COL.curva;
    ctx.lineWidth = 2.2;
    this._trazarCurva(p, X, Y, xMax);
    // Ruptura
    if (p.eu <= xMax) {
      ctx.strokeStyle = COL.falla; ctx.lineWidth = 2;
      const xr = X(p.eu), yr = Y(p.su);
      ctx.beginPath(); ctx.moveTo(xr - 5, yr - 5); ctx.lineTo(xr + 5, yr + 5);
      ctx.moveTo(xr + 5, yr - 5); ctx.lineTo(xr - 5, yr + 5); ctx.stroke();
    }

    // ---- Descarga (deformación permanente)
    if (d.eHist > p.ey && d.sHist > p.sy * 1.0005) {
      const ep = d.epHist;
      ctx.strokeStyle = COL.descarga; ctx.lineWidth = 1.4; ctx.setLineDash([5, 4]);
      ctx.beginPath(); ctx.moveTo(X(d.eHist), Y(d.sHist)); ctx.lineTo(X(ep), Y(0)); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = COL.descarga;
      ctx.beginPath(); ctx.arc(X(ep), Y(0), 3.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();

    // ---- Anotaciones
    ctx.font = '11px "Segoe UI", system-ui, sans-serif';
    // Pendiente E
    const eT = Math.min(p.ey * 0.45, xMax * 0.25);
    const x1 = X(eT * 0.55), x2 = X(eT), y1 = Y(p.E * eT * 0.55), y2 = Y(p.E * eT);
    ctx.strokeStyle = COL.texto2; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.fillStyle = COL.texto2; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(`E = ${fmtE(p.E)}`, x2 + 6, (y1 + y2) / 2);
    // Fluencia
    if (X(p.ey) < w - m.der) {
      ctx.fillStyle = COL.fluencia;
      ctx.beginPath(); ctx.arc(X(p.ey), Y(p.sy), 4, 0, Math.PI * 2); ctx.fill();
      ctx.textAlign = X(p.ey) > w * 0.6 ? 'right' : 'left';
      ctx.textBaseline = 'bottom';
      const dxT = ctx.textAlign === 'left' ? 6 : -6;
      ctx.fillText(`σy = ${fmt(p.sy / 1e6)} MPa`, X(p.ey) + dxT, Y(p.sy) - 6);
    }
    ctx.fillStyle = COL.texto;
    ctx.textBaseline = 'top'; ctx.textAlign = 'left';
    ctx.font = '10px "Segoe UI", system-ui, sans-serif';
    if (X(p.ey) - m.izq > 70) ctx.fillText('ZONA ELÁSTICA', m.izq + 6, m.arr + 4);
    if (Math.min(X(p.eu), w - m.der) - X(p.ey) > 80) ctx.fillText('ZONA PLÁSTICA', X(p.ey) + 6, m.arr + 4);

    // ---- Punto actual
    if (d.e != null) {
      const e = Math.min(d.e, xMax), s = Math.min(d.s, yMax);
      const col = d.rota ? COL.falla : d.s > p.sy * 1.0005 ? COL.falla : COL.punto;
      const px = X(e), py = Y(s);
      const g = ctx.createRadialGradient(px, py, 0, px, py, 14);
      g.addColorStop(0, col + 'aa'); g.addColorStop(1, col + '00');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(px, py, 14, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(px, py, 5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#0d1014'; ctx.lineWidth = 1.5; ctx.stroke();
    }

    // Sigue animando mientras el rango no llegue a su objetivo
    if (Math.abs(xObj - this.xMaxVista) > xObj * 0.002 || Math.abs(yObj - this.yMaxVista) > yObj * 0.002) {
      cancelAnimationFrame(this._raf);
      this._raf = requestAnimationFrame(() => this.dibujar(this._ultimo));
    }
  }

  _trazarCurva(p, X, Y, xMax) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(X(0), Y(0));
    ctx.lineTo(X(Math.min(p.ey, xMax * 1.5)), Y(Math.min(p.ey, xMax * 1.5) * p.E));
    const fin = Math.min(p.eu, xMax * 1.05);
    const n = 80;
    for (let i = 0; i <= n; i++) {
      const e = p.ey + ((fin - p.ey) * i) / n;
      if (e < p.ey) continue;
      ctx.lineTo(X(e), Y(esfuerzoDeDeformacion(p, e)));
    }
    ctx.stroke();
  }
}

function pasoBonito(v) {
  if (!(v > 0)) return 1;
  const e = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / e;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * e;
}

function fmt(v) {
  const a = Math.abs(v);
  if (a < 1e-9) return '0';
  if (a >= 100) return v.toFixed(0);
  if (a >= 10) return v.toFixed(a % 1 ? 1 : 0);
  if (a >= 1) return v.toFixed(a % 1 ? 1 : 0);
  return v.toFixed(a >= 0.1 ? 2 : 3);
}

function fmtE(E) {
  return `${(E / 1e9).toFixed(E >= 1e10 ? 0 : 1)} GPa`;
}
