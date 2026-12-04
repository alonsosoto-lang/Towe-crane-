"""
Fuentes de datos: el Arduino real por puerto serie, o un simulador
que se comporta como el Arduino para poder probar sin hardware.

Cada muestra trae: tiempo, ángulo del servo de giro, ángulo del servo de
elevación y, si hay celda de carga, la masa colgada (kg).
"""
import math
import threading
import time
from dataclasses import dataclass
from typing import Optional

import config as C


@dataclass
class Muestra:
    t: float                      # s
    servo_giro: float             # °
    servo_altura: float           # °
    masa: Optional[float] = None  # kg (None = no hay celda de carga)


class Simulador:
    """Servos simulados: los deslizadores de la página hacen de potenciómetros."""

    nombre = "Simulador"

    def __init__(self, hz=60):
        self.hz = hz
        self.pot_giro = C.SERVO_GIRO_CENTRO   # lo que marcan los potenciómetros
        self.pot_altura = C.SERVO_ALTURA_EN_Z0
        self._giro = self.pot_giro            # posición real del servo
        self._giro_v = 0.0
        self._altura = self.pot_altura
        self._stop = threading.Event()

    # Comandos desde la página (sustituyen a los potenciómetros físicos)
    def mover_potenciometros(self, giro=None, altura=None):
        if giro is not None:
            self.pot_giro = float(giro)
        if altura is not None:
            self.pot_altura = float(altura)

    def tara(self):
        pass

    def detener(self):
        self._stop.set()

    def _paso(self, dt):
        # Servo de giro: segundo orden con velocidad máxima (~400 °/s, como un SG90)
        wn_s, vmax = 22.0, 400.0
        acc = wn_s ** 2 * (self.pot_giro - self._giro) - 2 * wn_s * self._giro_v
        self._giro_v = max(-vmax, min(vmax, self._giro_v + acc * dt))
        self._giro += self._giro_v * dt
        # Servo de elevación: más lento
        da = self.pot_altura - self._altura
        self._altura += max(-150 * dt, min(150 * dt, da))

    def correr(self, callback):
        periodo = 1.0 / self.hz
        sub = 5
        t0 = time.perf_counter()
        siguiente = t0
        while not self._stop.is_set():
            for _ in range(sub):
                self._paso(periodo / sub)
            callback(Muestra(
                t=time.perf_counter() - t0,
                servo_giro=round(self._giro, 2),
                servo_altura=round(self._altura, 1),
                masa=None,
            ))
            siguiente += periodo
            espera = siguiente - time.perf_counter()
            if espera > 0:
                time.sleep(espera)
            else:
                siguiente = time.perf_counter()


class FuenteSerial:
    """Lee las líneas que manda el Arduino.

    Formato actual:   D,ms,servoGiro,servoAltura,masa_g
      (masa_g = nan si no hay celda de carga)
    Formato anterior: D,ms,servoGiro,servoAltura,ax,ay,az,gx,gy,gz
      (sketch viejo con MPU6050: se usan solo los servos)
    """

    pot_giro = None
    pot_altura = None

    def __init__(self, puerto, baudios=C.BAUDIOS):
        import serial  # pyserial
        self.nombre = f"Arduino ({puerto})"
        self.puerto = puerto
        self.baudios = baudios
        self.ser = serial.Serial(puerto, baudios, timeout=1)
        self._stop = threading.Event()

    def mover_potenciometros(self, giro=None, altura=None):
        pass  # en modo real mandan los potenciómetros físicos

    def tara(self):
        """Pide al Arduino que ponga la celda de carga en cero."""
        try:
            self.ser.write(b"T\n")
        except Exception:  # noqa: BLE001
            pass

    def detener(self):
        self._stop.set()

    def _reconectar(self):
        """Si el USB se desconecta (o el Arduino se reinicia), reintenta hasta recuperarlo."""
        import serial
        try:
            self.ser.close()
        except Exception:  # noqa: BLE001
            pass
        print(f"[!] Se perdió la conexión con {self.puerto}. Reintentando...", flush=True)
        while not self._stop.is_set():
            time.sleep(1.0)
            try:
                self.ser = serial.Serial(self.puerto, self.baudios, timeout=1)
                time.sleep(2.0)
                self.ser.reset_input_buffer()
                print(f"[OK] Reconectado a {self.puerto}", flush=True)
                return
            except Exception:  # noqa: BLE001
                continue

    @staticmethod
    def interpretar(linea):
        """Convierte una línea del Arduino en Muestra (o None si no es válida)."""
        if not linea.startswith("D,"):
            return None
        partes = linea.split(",")[1:]
        if len(partes) not in (3, 4, 9):
            return None
        try:
            ms, giro, altura = (float(x) for x in partes[:3])
        except ValueError:
            return None
        masa = None
        if len(partes) == 4:
            try:
                g = float(partes[3])
                if math.isfinite(g) and -1000 < g < C.MASA_MAX_VALIDA_KG * 1000:
                    masa = max(g, 0.0) / 1000.0
            except ValueError:
                masa = None
        return Muestra(ms / 1000.0, giro, altura, masa)

    def correr(self, callback):
        time.sleep(2.0)  # el Arduino se reinicia al abrir el puerto
        self.ser.reset_input_buffer()
        while not self._stop.is_set():
            try:
                crudo = self.ser.readline()
            except Exception:  # noqa: BLE001  (USB desconectado, puerto tomado por otro programa)
                self._reconectar()
                continue
            m = self.interpretar(crudo.decode("ascii", errors="ignore").strip())
            if m:
                callback(m)


def buscar_arduino():
    """Devuelve el puerto de un Arduino conectado, o None."""
    try:
        from serial.tools import list_ports
    except ImportError:
        return None
    for p in list_ports.comports():
        texto = f"{p.description} {p.manufacturer} {p.hwid}".lower()
        if any(k in texto for k in ("arduino", "ch340", "wch", "usb serial", "2341:", "1a86:")):
            return p.device
    return None
