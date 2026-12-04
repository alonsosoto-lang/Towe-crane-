# Gemelo digital · Grúa torre

Plataforma local que muestra la grúa en 3D moviéndose igual que la física y analiza la oscilación de la carga en tiempo real.

- **Izquierda:** gemelo 3D (modelo de Blender en `web/assets/grua.glb`). La pluma gira con el servo de giro, el hilo cambia de largo con el servo de elevación y la carga oscila con los datos del MPU6050. El péndulo azul transparente es la predicción del modelo matemático.
- **Derecha:** el flujo de medición (Listo → Mueva la grúa → Deje de mover → Analizando → Resultados) y el panel de datos.

## Cómo iniciarla

1. Instalar Python 3.10 o más nuevo (marcar "Add Python to PATH").
2. Doble clic en **`iniciar.bat`**. La primera vez instala las dependencias.
3. Se abre el navegador en `http://127.0.0.1:8000`.

Si hay un Arduino conectado lo detecta solo. Si no, arranca el **simulador**, que tiene deslizadores en lugar de potenciómetros para probar todo sin hardware.

Opciones (desde una terminal):

```
iniciar.bat --simulador        fuerza el simulador
iniciar.bat --puerto COM3      usa ese puerto
```

## Arduino

Sketch: `arduino/grua_gemelo/grua_gemelo.ino` (Arduino Uno, librerías `Wire` y `Servo`, ya incluidas en el IDE).

| Componente | Pin |
|---|---|
| Servo de giro | D9 |
| Servo de elevación | D10 |
| Potenciómetro de giro | A0 |
| Potenciómetro de elevación | A1 |
| MPU6050 SDA / SCL | A4 / A5 |

Los servos van con fuente externa de 5–6 V y tierra común con el Arduino. Cierren el Monitor Serie del IDE antes de iniciar la plataforma: el puerto solo lo puede usar un programa a la vez.

## Ajustes (`servidor/config.py`)

Antes de medir con la grúa real, ajusten:

- `R_REAL`: distancia del eje de giro al punto donde cuelga el hilo (m).
- `L_EN_SERVO_0` y `L_EN_SERVO_180`: largo del hilo con el servo de elevación en 0° y en 180° (m).
- `SERVO_GIRO_CENTRO`: ángulo del servo de giro que se toma como 0°.
- `EJE_TANGENCIAL` / `SIGNO_TANGENCIAL`: qué eje del MPU6050 ve el balanceo de lado. Si la carga del gemelo se mueve al revés que la real, cambien el signo.

## Qué calcula

| Dato | Cómo |
|---|---|
| Ángulo de la carga θ(t) | Giroscopio del MPU6050 sin sesgo (calibrado en reposo), integrado con un integrador con fuga |
| Periodo y frecuencia | Ajuste de curva θ(t) = A·e^(−ζωn·t)·sen(ωd·t + φ), verificado con cruces por cero y FFT |
| Amortiguamiento ζ | Del ajuste de curva y por decremento logarítmico de los picos |
| ωn y polos | ωn = √(ωd² + (ζωn)²), polos s = −ζωn ± jωd |
| Periodo teórico | T = 2π√(L/g) con el largo del hilo del servo |
| Amplitud residual predicha | Modelo Θ(s)/Φ(s) = −(r/L)s² / (s² + 2ζωn s + ωn²) simulado con el giro real de la pluma |

El ζ medido en cada prueba se usa en el modelo de la siguiente.

> Nota: el acelerómetro de una carga que oscila libremente casi no ve la inclinación (siempre "siente" la tensión del hilo), por eso el ángulo se obtiene del giroscopio y no del acelerómetro.

## Estructura

```
servidor/   main.py (servidor web), motor.py (flujo), analisis.py (modelo y análisis),
            fuentes.py (Arduino y simulador), config.py (ajustes)
web/        index.html, css/, js/ (gemelo 3D con Three.js, gráficas), assets/grua.glb
arduino/    sketch para el Arduino Uno
```
