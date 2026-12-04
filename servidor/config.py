"""
Configuración del gemelo digital de la grúa torre.
Ajusten estos valores con las medidas reales del prototipo.

Nota: los parámetros del ANÁLISIS ESTRUCTURAL (largo de la pluma, perfiles,
masas, materiales) se editan desde la plataforma, en el panel izquierdo.
Aquí solo va lo que depende del hardware: servos, hilo y celda de carga.
"""

import math

G = 9.81  # m/s²

# ---------------------------------------------------------------
# Geometría física del prototipo con servos (para el movimiento del gemelo 3D)
# ---------------------------------------------------------------
ALTURA_TORRE = 0.157   # m: del engrane de la base giratoria a la pluma

# ---------------------------------------------------------------
# Giro: el servo mueve un piñón que hace girar la corona de la base
#   ángulo de la grúa = (dientes del piñón / dientes de la corona) × ángulo del servo
# ---------------------------------------------------------------
DIENTES_CORONA = 48        # engrane grande de la base giratoria
DIENTES_PINON = 12         # engrane chico del servo (POR CONFIRMAR: cuenten los dientes)
RELACION_GIRO = DIENTES_PINON / DIENTES_CORONA

# Servo de giro: ángulo del servo que corresponde a la pluma "al frente" (φ = 0)
SERVO_GIRO_CENTRO = 90.0
# Si en la plataforma la grúa gira al revés que la real, cambien a -1.0
SIGNO_GIRO = 1.0

# ---------------------------------------------------------------
# Altura de la carga
#   Z = 0 es la posición de referencia: la carga a 87 mm debajo de la pluma.
#   El servo de elevación enrolla el hilo en su carrete: ΔL = radio × ángulo.
# ---------------------------------------------------------------
L_Z0 = 0.087               # m: largo del hilo (pluma → carga) en Z = 0
SERVO_ALTURA_EN_Z0 = 0.0   # °: ángulo del servo de elevación cuando la carga está en Z = 0
CARRETE_RADIO = 0.008      # m: radio donde se enrolla el hilo (POR MEDIR)
SENTIDO_ALTURA = 1.0       # 1: al aumentar el ángulo del servo la carga sube; -1: baja
L_MINIMO = 0.02            # m: largo mínimo permitido (la carga pegada a la pluma)

# Mientras el servo de elevación y su potenciómetro no estén conectados,
# usen un largo fijo (en metros). Pongan None cuando ya estén conectados.
L_FIJO = None

# ---------------------------------------------------------------
# Celda de carga (HX711) — opcional
#   El Arduino manda la masa ya calibrada en gramos (ver el sketch).
#   Si no hay celda, la masa se controla con el deslizador de la plataforma.
# ---------------------------------------------------------------
MASA_MAX_VALIDA_KG = 60.0  # lecturas por encima de esto se descartan (ruido / celda desconectada)

# ---------------------------------------------------------------
# Escala del modelo 3D: el modelo de Blender mide 44.25 unidades del engrane a la pluma
# ---------------------------------------------------------------
ALTURA_TORRE_MODELO = 44.25
ESCALA_MODELO = ALTURA_TORRE_MODELO / ALTURA_TORRE   # unidades del modelo por metro real

# ---------------------------------------------------------------
# Comunicación
# ---------------------------------------------------------------
BAUDIOS = 115200
FRECUENCIA_ENVIO_HZ = 30    # actualizaciones por segundo hacia la página


def angulo_grua(servo_giro_deg: float) -> float:
    """Ángulo real de la grúa (°) a partir del ángulo del servo de giro y la relación de engranes."""
    return SIGNO_GIRO * RELACION_GIRO * (servo_giro_deg - SERVO_GIRO_CENTRO)


def largo_hilo(servo_altura_deg: float, permitir_fijo: bool = True) -> float:
    """Largo real del hilo (m) a partir del ángulo del servo de elevación.
    L_FIJO solo se usa con el Arduino real (permitir_fijo=True), nunca en el simulador."""
    if permitir_fijo and L_FIJO is not None:
        return L_FIJO
    a = min(max(servo_altura_deg, 0.0), 180.0)
    L = L_Z0 - SENTIDO_ALTURA * CARRETE_RADIO * math.radians(a - SERVO_ALTURA_EN_Z0)
    return max(L, L_MINIMO)


def altura_z(L_real: float) -> float:
    """Altura de la carga respecto al cero (m): positiva si la carga subió."""
    return L_Z0 - L_real


def largo_modelo(L_real: float) -> float:
    """Convierte el largo real del hilo a la escala del modelo 3D."""
    return L_real * ESCALA_MODELO
