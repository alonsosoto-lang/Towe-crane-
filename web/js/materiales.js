// Base de datos de materiales.
// Valores típicos de referencia (hojas de datos / ASM). Son editables desde la plataforma:
// las piezas impresas en 3D suelen quedar por debajo de la hoja de datos del filamento.
//
//   E   módulo de Young (GPa)
//   sy  esfuerzo de fluencia σy (MPa)      -> fin de la zona elástica
//   su  esfuerzo último σu (MPa)           -> resistencia máxima (ruptura en este modelo)
//   eu  deformación a la ruptura εu (fracción, 0.05 = 5 %)
//   rho densidad (kg/m³), solo informativa
//   vista: color y acabado de la grúa en el gemelo 3D

export const MATERIALES = [
  // ---------------- Plásticos de impresión 3D ----------------
  {
    id: 'pla', nombre: 'PLA', grupo: 'Impresión 3D',
    E: 3.5, sy: 50, su: 55, eu: 0.05, rho: 1240, impreso: true,
    falla: 'Frágil',
    descripcion: 'Rígido y fácil de imprimir, pero quebradizo: casi no se deforma plásticamente antes de romperse.',
    fuente: 'Avance 2 (E y σy); σu y εu típicos de filamento',
    vista: { color: '#ebe4d2', metal: 0.0, rugosidad: 0.5 },
  },
  {
    id: 'petg', nombre: 'PETG', grupo: 'Impresión 3D',
    E: 2.1, sy: 48, su: 50, eu: 0.20, rho: 1270, impreso: true,
    falla: 'Dúctil',
    descripcion: 'Menos rígido que el PLA pero mucho más tenaz: se dobla y se queda doblado antes de romperse.',
    fuente: 'Avance 2 (E y σy); σu y εu típicos de filamento',
    vista: { color: '#a9dbe0', metal: 0.0, rugosidad: 0.18 },
  },

  // ---------------- Plástico de ingeniería ----------------
  {
    id: 'delrin', nombre: 'Delrín (POM)', grupo: 'Plástico de ingeniería',
    E: 3.1, sy: 71, su: 72, eu: 0.45, rho: 1420, impreso: false,
    falla: 'Dúctil',
    descripcion: 'Acetal maquinable: buena rigidez, baja fricción y gran tenacidad. Se usa en engranes y bujes.',
    fuente: 'DuPont Delrin 100 (ISO 527)',
    vista: { color: '#f5f4ef', metal: 0.0, rugosidad: 0.32 },
  },

  // ---------------- Aluminio (por serie y temple) ----------------
  // E prácticamente igual en todas las aleaciones: lo que cambia es la resistencia.
  {
    id: 'al1100-o', nombre: '1100-O', serie: '1100', temple: 'O', grupo: 'Aluminio',
    E: 69, sy: 34, su: 90, eu: 0.35, rho: 2710, falla: 'Dúctil',
    descripcion: 'Aluminio puro: muy blando y resistente a la corrosión. Es el más fácil de doblar.',
    usos: 'Utensilios de cocina, repujado, molduras, ductos simples.',
    fuente: 'ASM, valores típicos',
    vista: { color: '#dde1e5', metal: 1.0, rugosidad: 0.26 },
  },
  {
    id: 'al1100-h14', nombre: '1100-H14', serie: '1100', temple: 'H14', grupo: 'Aluminio',
    E: 69, sy: 117, su: 124, eu: 0.09, rho: 2710, falla: 'Dúctil',
    descripcion: 'Aluminio puro endurecido por deformación (medio duro).',
    usos: 'Utensilios de cocina, repujado, molduras, ductos simples.',
    fuente: 'ASM, valores típicos',
    vista: { color: '#dde1e5', metal: 1.0, rugosidad: 0.22 },
  },
  {
    id: 'al3003-o', nombre: '3003-O', serie: '3003', temple: 'O', grupo: 'Aluminio',
    E: 69, sy: 42, su: 110, eu: 0.30, rho: 2730, falla: 'Dúctil',
    descripcion: 'Aleado con manganeso: ~20 % más resistente que el 1100, sigue siendo muy manejable y soldable.',
    usos: 'Hojalatería, tanques, revestimientos, piezas estampadas.',
    fuente: 'ASM, valores típicos',
    vista: { color: '#cdd2d7', metal: 1.0, rugosidad: 0.32 },
  },
  {
    id: 'al3003-h14', nombre: '3003-H14', serie: '3003', temple: 'H14', grupo: 'Aluminio',
    E: 69, sy: 145, su: 150, eu: 0.08, rho: 2730, falla: 'Dúctil',
    descripcion: 'Aleado con manganeso, endurecido por deformación (medio duro).',
    usos: 'Hojalatería, tanques, revestimientos, piezas estampadas.',
    fuente: 'ASM, valores típicos',
    vista: { color: '#cdd2d7', metal: 1.0, rugosidad: 0.28 },
  },
  {
    id: 'al5052-o', nombre: '5052-O', serie: '5052', temple: 'O', grupo: 'Aluminio',
    E: 70.3, sy: 90, su: 195, eu: 0.25, rho: 2680, falla: 'Dúctil',
    descripcion: 'Aleado con magnesio: buen equilibrio entre fuerza y flexibilidad; resiste ambientes marinos.',
    usos: 'Carrocerías, piezas automotrices, embarcaciones, gabinetes.',
    fuente: 'ASM, valores típicos',
    vista: { color: '#bfc5cb', metal: 1.0, rugosidad: 0.38 },
  },
  {
    id: 'al5052-h32', nombre: '5052-H32', serie: '5052', temple: 'H32', grupo: 'Aluminio',
    E: 70.3, sy: 193, su: 228, eu: 0.12, rho: 2680, falla: 'Dúctil',
    descripcion: 'Aleado con magnesio, endurecido y estabilizado (cuarto duro).',
    usos: 'Carrocerías, piezas automotrices, embarcaciones, gabinetes.',
    fuente: 'ASM, valores típicos',
    vista: { color: '#bfc5cb', metal: 1.0, rugosidad: 0.34 },
  },
  {
    id: 'al6061-o', nombre: '6061-O', serie: '6061', temple: 'O', grupo: 'Aluminio',
    E: 68.9, sy: 55, su: 124, eu: 0.25, rho: 2700, falla: 'Dúctil',
    descripcion: 'Aleado con magnesio y silicio, recocido: el temple que permite doblarlo.',
    usos: 'Estructuras, marcos, piezas mecanizadas.',
    fuente: 'ASM, valores típicos',
    vista: { color: '#aab1b8', metal: 1.0, rugosidad: 0.44 },
  },
  {
    id: 'al6061-t6', nombre: '6061-T6', serie: '6061', temple: 'T6', grupo: 'Aluminio',
    E: 68.9, sy: 276, su: 310, eu: 0.12, rho: 2700, falla: 'Dúctil',
    descripcion: 'El más común en estructuras: tratado térmicamente, muy rígido y resistente en su estado estándar.',
    usos: 'Estructuras, marcos, piezas mecanizadas.',
    fuente: 'ASM, valores típicos',
    vista: { color: '#aab1b8', metal: 1.0, rugosidad: 0.4 },
  },

  // ---------------- Para capturar uno propio ----------------
  {
    id: 'personalizado', nombre: 'Personalizado', grupo: 'Otro',
    E: 2.5, sy: 40, su: 45, eu: 0.10, rho: 1200, falla: '—',
    descripcion: 'Capture las propiedades de un material medido por ustedes (por ejemplo, de una probeta impresa).',
    fuente: 'Capturado por el usuario',
    vista: { color: '#c98a4b', metal: 0.0, rugosidad: 0.45 },
  },
];

export const SERIES_ALUMINIO = ['1100', '3003', '5052', '6061'];

export const SERIE_INFO = {
  '1100': { titulo: '1100 · Aluminio puro', deformacion: 'Extrema (el más fácil de doblar)' },
  '3003': { titulo: '3003 · Con manganeso', deformacion: 'Muy alta' },
  '5052': { titulo: '5052 · Con magnesio', deformacion: 'Alta' },
  '6061': { titulo: '6061 · Con magnesio y silicio', deformacion: 'Baja a media (requiere temple O para doblar)' },
};

export function buscarMaterial(id) {
  return MATERIALES.find((m) => m.id === id) ?? MATERIALES[0];
}
