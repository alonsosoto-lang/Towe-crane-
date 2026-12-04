"""
Estado en vivo de la grúa: giro de la pluma, largo del hilo y masa de la celda de carga.

El cálculo estructural (esfuerzos, deformaciones, curva σ–ε) se hace en la página
(web/js/estructura.js) para que responda al instante al cambiar material o masa.
"""
import threading
import time

import config as C


class Motor:
    def __init__(self, fuente_nombre="", simulado=False):
        self.lock = threading.Lock()
        self.fuente_nombre = fuente_nombre
        self.simulado = simulado
        self._ultima = None
        self._phi = 0.0
        self._L = C.largo_hilo(C.SERVO_ALTURA_EN_Z0, permitir_fijo=not simulado)
        self._masa = None
        self._t_masa = 0.0
        self.t_ultima_muestra = 0.0

    def procesar(self, m):
        with self.lock:
            self._ultima = m
            self.t_ultima_muestra = time.time()
            self._phi = C.angulo_grua(m.servo_giro)
            self._L = C.largo_hilo(m.servo_altura, permitir_fijo=not self.simulado)
            if m.masa is not None:
                # Filtro ligero: la celda de carga tiene algo de ruido
                self._masa = m.masa if self._masa is None else self._masa + 0.3 * (m.masa - self._masa)
                self._t_masa = time.time()

    def instantanea(self):
        with self.lock:
            m = self._ultima
            ahora = time.time()
            hay_celda = self._masa is not None and (ahora - self._t_masa) < 2.0
            return {
                "tipo": "estado",
                "fuente": self.fuente_nombre,
                "simulado": self.simulado,
                "conectado": m is not None and (ahora - self.t_ultima_muestra) < 1.5,
                "t": m.t if m else 0.0,
                "phi": self._phi,
                "servo_giro": m.servo_giro if m else C.SERVO_GIRO_CENTRO,
                "servo_altura": m.servo_altura if m else C.SERVO_ALTURA_EN_Z0,
                "L": self._L,
                "L_modelo": C.largo_modelo(self._L),
                "z": C.altura_z(self._L),
                "masa_celda": self._masa if hay_celda else None,
            }
