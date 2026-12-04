# Gemelo digital · Deformación de la grúa torre

Plataforma de **Introducción al Diseño Mecánico**: muestra la grúa en 3D y calcula en vivo cómo se deforma su estructura según el **material** y la **masa** que carga, hasta indicar cuándo entra en deformación plástica y cuándo falla.

- **Izquierda:** selector de material (PLA, PETG, Delrín y aluminios 1100, 3003, 5052 y 6061 con su temple). La grúa toma el color y acabado del material. Las propiedades (E, σy, σu, εu) y la geometría del Avance 2 se pueden editar.
- **Centro:** gemelo 3D. La pluma se flexiona según la línea elástica calculada (con escala de exageración ajustable), el mástil se inclina por el momento no compensado y la vista **Esfuerzos** colorea la estructura por σ/σy. La zona que ya fluyó queda marcada en rojo; si se rompe, la pluma se quiebra en la raíz.
- **Derecha:** masa en el gancho, **curva esfuerzo–deformación en vivo** (el punto sube por la recta del módulo de Young y, al pasar σy, entra en la zona plástica; al descargar muestra la deformación permanente), resultados, comparación de materiales, registro de mediciones físicas, memoria de cálculo y el control de giro/altura de la grúa.

## Cómo iniciarla

1. Instalar Python 3.10 o más nuevo (marcar "Add Python to PATH").
2. Doble clic en **`iniciar.bat`**. La primera vez instala las dependencias.
3. Se abre el navegador en `http://127.0.0.1:8000`.

Si hay un Arduino conectado lo detecta solo. Si no, arranca el **simulador**, que tiene deslizadores en lugar de potenciómetros.

```
iniciar.bat --simulador        fuerza el simulador
iniciar.bat --puerto COM3      usa ese puerto
```

## Qué calcula (Avance 2, sección 7)

| Dato | Cómo |
|---|---|
| Momento volcador, estabilizador y neto | M = W·a + W_pluma·L/2 ; M_est = W_contrapeso·r_c |
| Esfuerzo de flexión en la raíz de la pluma | σ = M·c/I (tubo cuadrado 15 × 15 × 1.5 mm) |
| Deformación unitaria | ε = σ/E en zona elástica; curva del material en zona plástica |
| Deflexión de la pluma | Integración de la curvatura κ = ε/c a lo largo de la pluma (en zona elástica coincide con δ = W·a²(3L − a)/(6EI) + wL⁴/(8EI)) |
| Deformación permanente | Al descargar, cada sección regresa por una recta paralela a E |
| Masa de fluencia y de ruptura | m = (σ·S − W_pluma·L/2)/(a·g) con σy y con σu |
| Mástil | σ = P/A + M_neto·c/I, pandeo de Euler con K = 2 |
| Factores de seguridad | Flexión, ruptura, mástil y pandeo; indica el elemento crítico |

Con los valores del Avance 2 y 0.5 kg reproduce el documento: σ = 9.23 MPa, FS = 5.42 (PLA) y 5.20 (PETG), Pcr = 188.84 N (PLA), M_neto = 1.30 N·m.

> Las propiedades de los materiales son valores típicos de referencia. Las piezas impresas suelen quedar por debajo de la hoja de datos del filamento: usen el **factor de impresión** o capturen lo que midan en el panel de propiedades.

## Arduino

Sketch: `arduino/grua_gemelo/grua_gemelo.ino` (Arduino Uno, solo usa la librería `Servo`, que ya viene en el IDE).

| Componente | Pin |
|---|---|
| Servo de giro | D9 |
| Servo de elevación | D10 |
| Potenciómetro de giro | A0 |
| Potenciómetro de elevación | A1 |
| HX711 DT / SCK (celda de carga, opcional) | D3 / D2 |

- Con la **celda de carga** conectada, la plataforma la detecta y la masa se actualiza sola (se puede volver al deslizador). El botón **Tara** pone la celda en cero. Calibren `FACTOR_CELDA` en el sketch con una masa conocida.
- Sin celda, la masa se controla con el deslizador.
- Los servos van con fuente externa de 5–6 V y tierra común con el Arduino. Cierren el Monitor Serie del IDE antes de iniciar la plataforma.

## Ajustes del hardware (`servidor/config.py`)

- `SERVO_GIRO_CENTRO`, `DIENTES_PINON`, `DIENTES_CORONA`, `SIGNO_GIRO`: giro de la pluma.
- `L_Z0`, `CARRETE_RADIO`, `SENTIDO_ALTURA`: largo del hilo con el servo de elevación.

La geometría y las masas del **análisis** se editan desde la plataforma (panel izquierdo, "Geometría y masas").

## Estructura

```
servidor/   main.py (servidor web), motor.py (estado de la grúa), fuentes.py (Arduino y simulador), config.py
web/        index.html, css/, js/
              materiales.js  base de datos de materiales
              estructura.js  cálculo estructural
              curva.js       curva σ–ε en vivo
              gemelo.js      grúa 3D (Three.js) con deformación por shader
              app.js         interfaz
            assets/grua.glb
arduino/    sketch para el Arduino Uno
```
