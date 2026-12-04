// Gemelo 3D: carga el modelo de Blender, lo mueve con los datos de la grúa real
// y deforma la pluma según el cálculo estructural (con un factor de escala visual).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const rad = THREE.MathUtils.degToRad;
const NU = 33;                                   // muestras de la deformada que llegan al shader
const MATERIALES_ESTRUCTURA = ['material', 'frame'];
const CARRO = ['Cube.062', 'Cube.063', 'Cube.064', 'Cube.065', 'Cube.066', 'Cube.067', 'Cylinder.010', 'Cylinder.011'];

// ---------------------------------------------------------------- shaders
const GLSL_UNIFORMES = /* glsl */`
uniform mat4 uPivot;
uniform mat4 uPivotInv;
uniform float uX0;
uniform float uX1;
uniform float uYb;
uniform float uYTop;
uniform float uMx;
uniform float uMw;
uniform float uLean;
uniform float uSm;
uniform float uYAxis;
uniform float uTh[${NU}];
uniform float uDx[${NU}];
uniform float uDy[${NU}];
uniform float uS[${NU}];
uniform float uH[${NU}];
`;

const GLSL_PROYECCION = (conColor) => /* glsl */`
vec4 gPos = uPivotInv * (modelMatrix * vec4(transformed, 1.0));
float ox = gPos.x;
float gCalor = -1.0;
float gHist = 0.0;
// Mástil: se inclina con el momento no compensado (curva cuadrática, empotrado en la base)
if (gPos.y < uYTop) {
  float r = max(gPos.y, 0.0) / uYTop;
  gPos.x += uLean * r * r;
  if (abs(ox - uMx) < uMw && gPos.y > 1.0) { gCalor = uSm; gHist = uSm; }
} else {
  gPos.x += uLean;
}
// Pluma: cada sección se traslada con la línea elástica y gira el ángulo θ(s)
if (ox > uX0 && gPos.y > uYb) {
  float s = clamp((ox - uX0) / (uX1 - uX0), 0.0, 1.0);
  float u = s * ${(NU - 1).toFixed(1)};
  int i = int(min(floor(u), ${(NU - 2).toFixed(1)}));
  float f = u - float(i);
  float th = mix(uTh[i], uTh[i + 1], f);
  float h = gPos.y - uYAxis;
  gPos.x += mix(uDx[i], uDx[i + 1], f) + h * sin(th);
  gPos.y = uYAxis - mix(uDy[i], uDy[i + 1], f) + h * cos(th);
  gCalor = mix(uS[i], uS[i + 1], f);
  gHist = mix(uH[i], uH[i + 1], f);
}
${conColor ? 'vCalor = gCalor; vHist = gHist;' : ''}
vec4 mvPosition = viewMatrix * (uPivot * gPos);
gl_Position = projectionMatrix * mvPosition;
`;

const GLSL_MAPA_CALOR = /* glsl */`
varying float vCalor;
varying float vHist;
uniform float uCalorMix;
vec3 mapaCalor(float r) {
  r = clamp(r, 0.0, 1.3);
  vec3 c0 = vec3(0.10, 0.36, 0.80), c1 = vec3(0.16, 0.70, 0.45), c2 = vec3(0.96, 0.80, 0.18);
  vec3 c3 = vec3(0.97, 0.45, 0.12), c4 = vec3(0.82, 0.08, 0.10);
  if (r < 0.4) return mix(c0, c1, r / 0.4);
  if (r < 0.75) return mix(c1, c2, (r - 0.4) / 0.35);
  if (r < 1.0) return mix(c2, c3, (r - 0.75) / 0.25);
  return mix(c3, c4, min((r - 1.0) / 0.08, 1.0));
}
`;

export class Gemelo {
  constructor(contenedor, alProgreso) {
    this.contenedor = contenedor;
    this.listo = false;
    this.L0 = 3.941;
    this.objetivo = { phi: 0, L: 3.941 };
    this.actual = { ...this.objetivo };
    this.calorMix = 0;
    this.calorObjetivo = 0;

    // Uniformes compartidos por todos los materiales deformables
    this.U = {
      uPivot: { value: new THREE.Matrix4() },
      uPivotInv: { value: new THREE.Matrix4() },
      uX0: { value: 1 }, uX1: { value: 37 }, uYb: { value: 41 }, uYTop: { value: 44 },
      uMx: { value: 0 }, uMw: { value: 1.3 },
      uLean: { value: 0 }, uSm: { value: 0 }, uYAxis: { value: 45 },
      uTh: { value: new Array(NU).fill(0) },
      uDx: { value: new Array(NU).fill(0) },
      uDy: { value: new Array(NU).fill(0) },
      uS: { value: new Array(NU).fill(0) },
      uH: { value: new Array(NU).fill(0) },
      uCalorMix: { value: 0 },
    };
    this.def = { th: new Array(NU).fill(0), s: new Array(NU).fill(0), h: new Array(NU).fill(0), lean: 0, sm: 0, aFrac: 1, hinge: 0 };
    this.defActual = { th: new Array(NU).fill(0), lean: 0, hinge: 0 };

    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    contenedor.prepend(r.domElement);

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(r);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.75;

    this.camera = new THREE.PerspectiveCamera(36, 1, 0.5, 2000);
    this.camera.position.set(30, 42, 88);
    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.target.set(12, 28, 0);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.minDistance = 20;
    this.controls.maxDistance = 260;
    this._autoEncuadre = true;                     // hasta que el usuario mueva la cámara
    this.controls.addEventListener('start', () => { this._autoEncuadre = false; });

    this._luces();
    this._piso();
    this._cargar(alProgreso);

    new ResizeObserver(() => this._redimensionar()).observe(contenedor);
    this._redimensionar();
    this._tPrev = performance.now();
    r.setAnimationLoop(() => this._cuadro());
  }

  _luces() {
    this.scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x1a1d22, 0.7));
    const sol = new THREE.DirectionalLight(0xfff4e5, 2.4);
    sol.position.set(45, 90, 35);
    sol.castShadow = true;
    sol.shadow.mapSize.set(2048, 2048);
    const s = sol.shadow.camera;
    s.left = -55; s.right = 55; s.top = 55; s.bottom = -55; s.near = 10; s.far = 220;
    sol.shadow.bias = -0.0004;
    sol.shadow.normalBias = 0.04;
    this.scene.add(sol);
  }

  _piso() {
    const piso = new THREE.Mesh(
      new THREE.CircleGeometry(160, 96),
      new THREE.MeshStandardMaterial({ color: 0x1a2028, roughness: 0.95, metalness: 0 })
    );
    piso.rotation.x = -Math.PI / 2;
    piso.receiveShadow = true;
    this.scene.add(piso);
    const rejilla = new THREE.GridHelper(240, 48, 0x34404d, 0x242c36);
    rejilla.position.y = 0.02;
    rejilla.material.transparent = true;
    rejilla.material.opacity = 0.55;
    this.scene.add(rejilla);
  }

  _cargar(alProgreso) {
    new GLTFLoader().load('assets/grua.glb', (gltf) => {
      const raiz = gltf.scene;
      this.giro = raiz.getObjectByName('Pivote_Giro');
      this.pendulo = raiz.getObjectByName('Pivote_Pendulo');
      this.gancho = raiz.getObjectByName('Gancho_Control');
      if (!this.giro || !this.pendulo || !this.gancho) {
        alProgreso?.(1, 'El modelo no tiene Pivote_Giro / Pivote_Pendulo / Gancho_Control');
        return;
      }
      this.L0 = this.pendulo.userData?.Longitud_Hilo ?? 3.941;
      this.cables = this.pendulo.children.filter((o) => o !== this.gancho);

      // Eje de giro en el origen y la base sobre el piso
      raiz.updateMatrixWorld(true);
      const caja = new THREE.Box3().setFromObject(raiz);
      raiz.position.set(-this.giro.position.x, -caja.min.y, -this.giro.position.z);
      raiz.traverse((o) => {
        if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
      });
      this.scene.add(raiz);
      raiz.updateMatrixWorld(true);

      this._calibrar(raiz);
      this._prepararMateriales(raiz);
      this.listo = true;
      if (this._vistaPendiente) this.setMaterial(this._vistaPendiente);
      alProgreso?.(1, '');
    }, (ev) => {
      if (ev.total) alProgreso?.(ev.loaded / ev.total, 'Cargando modelo 3D…');
    }, (err) => {
      console.error(err);
      alProgreso?.(1, 'No se pudo cargar assets/grua.glb');
    });
  }

  /** Ubica la raíz de la pluma, la punta y el mástil en el marco de giro. */
  _calibrar(raiz) {
    const inv = new THREE.Matrix4().copy(this.giro.matrixWorld).invert();
    let x0 = -Infinity, x1 = -Infinity, mx = 0, mw = 1.2;
    const enPendulo = new Set();
    this.pendulo.traverse((o) => enPendulo.add(o));
    const cajas = [];
    this.giro.traverse((o) => {
      if (!o.isMesh || enPendulo.has(o)) return;
      const b = new THREE.Box3().setFromObject(o).applyMatrix4(inv);
      cajas.push(b);
      x1 = Math.max(x1, b.max.x);
      if (b.max.y - b.min.y > 20) {           // piezas largas verticales: el mástil
        x0 = Math.max(x0, b.max.x);
        mx = (b.min.x + b.max.x) / 2;
        mw = Math.max(mw, (b.max.x - b.min.x) / 2 + 0.3);
      }
    });
    // Cordones de la pluma: piezas largas en x y delgadas en y, a la derecha del mástil
    let yMin = Infinity, yMax = -Infinity;
    for (const b of cajas) {
      if (b.min.x > x0 - 1 && b.max.x - b.min.x > 10 && b.max.y - b.min.y < 3) {
        yMin = Math.min(yMin, b.min.y);
        yMax = Math.max(yMax, b.max.y);
      }
    }
    const yTop = this.pendulo.position.y;
    if (!Number.isFinite(yMin)) { yMin = yTop; yMax = yTop + 2; }
    const yAxis = (yMin + yMax) / 2;
    this.geo3d = { x0, x1, yTop, yAxis, xGancho0: this.pendulo.position.x, yGancho0: this.pendulo.position.y };
    this.U.uX0.value = x0;
    this.U.uX1.value = x1;
    this.U.uYTop.value = Math.min(yTop, yMin);
    this.U.uYb.value = Math.min(yMin, yTop) - 1.3;   // incluye el carro, que cuelga bajo la pluma
    this.U.uYAxis.value = yAxis;
    this.U.uMx.value = mx;
    this.U.uMw.value = mw;

    // Carro: se desplaza a lo largo de la pluma según el radio de la carga
    const pivoteAMundo = this.giro.matrixWorld;
    this.carro = [];
    for (const nombre of CARRO) {
      const n = raiz.getObjectByName(nombre);
      if (!n) continue;
      const p0 = new THREE.Vector3(0, 0, 0).applyMatrix4(pivoteAMundo);
      const p1 = new THREE.Vector3(1, 0, 0).applyMatrix4(pivoteAMundo);
      n.parent.worldToLocal(p0);
      n.parent.worldToLocal(p1);
      this.carro.push({ nodo: n, origen: n.position.clone(), dir: p1.sub(p0) });
    }
  }

  _prepararMateriales(raiz) {
    const enPendulo = new Set();
    this.pendulo.traverse((o) => enPendulo.add(o));
    const deformables = new Map();
    this.estructura = [];
    this.giro.traverse((o) => {
      if (!o.isMesh) return;
      if (enPendulo.has(o)) {                 // gancho y cable: se mueven como objeto, sin deformarse
        o.material = o.material.clone();
        return;
      }
      const m = o.material;
      if (!deformables.has(m)) deformables.set(m, this._parchear(m));
      o.customDepthMaterial = this._materialProfundidad();
    });
    for (const m of deformables.keys()) {
      if (MATERIALES_ESTRUCTURA.includes(m.name)) {
        this.estructura.push(m);
        m.userData.original = { map: m.map, color: m.color.clone(), metalness: m.metalness, roughness: m.roughness, metalnessMap: m.metalnessMap, roughnessMap: m.roughnessMap };
      }
    }
  }

  _parchear(material) {
    const U = this.U;
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, U);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${GLSL_UNIFORMES}\nvarying float vCalor;\nvarying float vHist;`)
        .replace('#include <project_vertex>', GLSL_PROYECCION(true));
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${GLSL_MAPA_CALOR}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          if (vCalor >= 0.0) {
            vec3 gC = mapaCalor(vCalor);
            diffuseColor.rgb = mix(diffuseColor.rgb, gC * 0.35, uCalorMix);
            float gPl = smoothstep(1.0, 1.03, max(vHist, vCalor));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.16, 0.12), gPl * (1.0 - uCalorMix) * 0.7);
          }`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          if (vCalor >= 0.0) roughnessFactor = mix(roughnessFactor, 0.85, uCalorMix);`)
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
          if (vCalor >= 0.0) metalnessFactor = mix(metalnessFactor, 0.0, uCalorMix);`)
        .replace('#include <opaque_fragment>', `
          if (vCalor >= 0.0) outgoingLight = mix(outgoingLight, pow(mapaCalor(vCalor), vec3(2.2)) * (0.6 + 0.5 * clamp(outgoingLight.g, 0.0, 1.0)), 0.88 * uCalorMix);
          #include <opaque_fragment>`);
    };
    material.customProgramCacheKey = () => 'grua-deformable';
    material.needsUpdate = true;
    return material;
  }

  _materialProfundidad() {
    if (this._prof) return this._prof;
    const m = this._prof = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.U);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${GLSL_UNIFORMES}`)
        .replace('#include <project_vertex>', GLSL_PROYECCION(false));
    };
    m.customProgramCacheKey = () => 'grua-profundidad';
    return m;
  }

  // ---------------------------------------------------------------- API

  /** Movimiento de la grúa real: giro de la pluma (°) y largo del hilo (unidades del modelo). */
  actualizar(datos) {
    Object.assign(this.objetivo, datos);
  }

  /** Color y acabado del material seleccionado. */
  setMaterial(vista) {
    if (!this.listo) { this._vistaPendiente = vista; return; }
    for (const m of this.estructura) {
      m.map = null;
      m.metalnessMap = null;
      m.roughnessMap = null;
      m.color.set(vista.color);
      m.metalness = vista.metal;
      m.roughness = vista.rugosidad;
      m.needsUpdate = true;
    }
  }

  /** Vista de mapa de esfuerzos (true) o color del material (false). */
  setVistaEsfuerzo(activa) {
    this.calorObjetivo = activa ? 1 : 0;
  }

  /**
   * Deformación a mostrar.
   *  v:   deflexión real (m) muestreada uniformemente de la raíz a la punta
   *  s, h: σ/σy actual e histórico máximo, en las mismas muestras
   *  lean: inclinación de la punta del mástil (m); sm: σ/σy del mástil
   *  Lp:  largo real de la pluma (m); aFrac: radio de la carga / Lp
   *  escala: factor de exageración visual; falla: la pluma se rompió
   */
  setDeformacion({ th, s, h, lean, sm, Lp, aFrac, escala, falla }) {
    if (!this.listo) return;
    const { x0, x1 } = this.geo3d;
    const k = (x1 - x0) / Lp;                      // unidades del modelo por metro real
    const topeGiro = 1.15;                         // rad: límite visual del giro (≈ 66°)
    for (let j = 0; j < NU; j++) {
      const t = j / (NU - 1);
      const g = falla ? 0 : muestrear(th, t) * escala;   // en la falla: pluma rígida quebrada en la raíz
      this.def.th[j] = topeGiro * Math.tanh(g / topeGiro);
      this.def.s[j] = muestrear(s, t);
      this.def.h[j] = muestrear(h, t);
    }
    const topeLean = 0.12 * (x1 - x0);
    this.def.lean = topeLean * Math.tanh((lean * k * escala) / topeLean);
    this.def.sm = sm;
    this.def.aFrac = Math.min(Math.max(aFrac, 0), 1);
    this.def.hinge = falla ? rad(28) : 0;
  }

  /** Línea elástica en unidades del modelo a partir de los giros θ (más la articulación de falla). */
  _lineaElastica(thArr, hinge) {
    const { x0, x1 } = this.geo3d;
    const ds = (x1 - x0) / (NU - 1);
    const dX = this.U.uDx.value, dY = this.U.uDy.value, T = this.U.uTh.value;
    let X = 0, Y = 0;
    for (let j = 0; j < NU; j++) {
      const th = thArr[j] + hinge;
      if (j > 0) {
        const thPrev = thArr[j - 1] + hinge;
        X += 0.5 * (Math.cos(thPrev) + Math.cos(th)) * ds;
        Y += 0.5 * (Math.sin(thPrev) + Math.sin(th)) * ds;
      } else if (hinge > 0) {
        X = 0; Y = 0;
      }
      T[j] = th;
      dX[j] = X - j * ds;
      dY[j] = Y;
    }
  }

  _redimensionar() {
    const w = this.contenedor.clientWidth, h = this.contenedor.clientHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(h, 1);
    this.camera.updateProjectionMatrix();
    if (this._autoEncuadre) {
      // Que toda la grúa (≈ 35 unidades de radio con la pluma deformada) quepa en pantalla
      const v = THREE.MathUtils.degToRad(this.camera.fov);
      const hfov = 2 * Math.atan(Math.tan(v / 2) * this.camera.aspect);
      const dist = 31 / Math.sin(Math.min(v, hfov) / 2);
      const dir = new THREE.Vector3(10, 18, 122).normalize();
      this.camera.position.copy(this.controls.target).addScaledVector(dir, dist);
    }
  }

  _cuadro() {
    const ahora = performance.now();
    const dt = Math.min((ahora - this._tPrev) / 1000, 0.1);
    this._tPrev = ahora;
    this.controls.update();
    if (this.listo) {
      const k = 1 - Math.exp(-dt * 25);
      for (const c of ['phi', 'L']) this.actual[c] += (this.objetivo[c] - this.actual[c]) * k;
      const a = this.actual;
      this.giro.rotation.y = rad(a.phi);
      this.gancho.position.y = -a.L;
      for (const c of this.cables) c.scale.y = a.L / this.L0;

      // Deformación (suavizada para que se vea continua)
      const kd = 1 - Math.exp(-dt * 12);
      const D = this.defActual, T = this.def;
      for (let j = 0; j < NU; j++) {
        D.th[j] += (T.th[j] - D.th[j]) * kd;
        this.U.uS.value[j] = T.s[j];
        this.U.uH.value[j] = T.h[j];
      }
      D.lean += (T.lean - D.lean) * kd;
      D.hinge += (T.hinge - D.hinge) * (1 - Math.exp(-dt * 4));
      this._lineaElastica(D.th, D.hinge);
      this.U.uLean.value = D.lean;
      this.U.uSm.value = T.sm;
      this.calorMix += (this.calorObjetivo - this.calorMix) * (1 - Math.exp(-dt * 8));
      this.U.uCalorMix.value = this.calorMix;

      // Carro y gancho siguen el radio de la carga y la línea elástica
      const { x0, x1, yAxis, xGancho0, yGancho0 } = this.geo3d;
      const xBase = x0 + T.aFrac * (x1 - x0);
      const dxCarro = xBase - xGancho0;
      for (const c of this.carro) c.nodo.position.copy(c.origen).addScaledVector(c.dir, dxCarro);
      const thG = muestrear(this.U.uTh.value, T.aFrac);
      const hG = yGancho0 - yAxis;
      this.pendulo.position.x = xBase + D.lean + muestrear(this.U.uDx.value, T.aFrac) + hG * Math.sin(thG);
      this.pendulo.position.y = yAxis - muestrear(this.U.uDy.value, T.aFrac) + hG * Math.cos(thG);

      this.giro.updateMatrixWorld(true);
      this.U.uPivot.value.copy(this.giro.matrixWorld);
      this.U.uPivotInv.value.copy(this.giro.matrixWorld).invert();
    }
    this.renderer.render(this.scene, this.camera);
  }
}

function muestrear(arr, t) {
  const n = arr.length - 1;
  const u = Math.min(Math.max(t, 0), 1) * n;
  const i = Math.min(Math.floor(u), n - 1);
  const f = u - i;
  return arr[i] * (1 - f) + arr[i + 1] * f;
}
