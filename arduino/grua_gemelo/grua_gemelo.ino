// =====================================================================
//  Grúa torre - gemelo digital (plataforma de deformación por material)
//  Arduino Uno + 2 servos + 2 potenciómetros + celda de carga con HX711 (opcional)
//
//  Conexiones:
//    Servo de giro        -> D9   (alimentación externa 5-6 V, GND común)
//    Servo de elevación   -> D10  (alimentación externa 5-6 V, GND común)
//    Potenciómetro giro   -> A0   (extremos a 5 V y GND)
//    Potenciómetro altura -> A1   (extremos a 5 V y GND)
//    HX711 DT (DOUT)      -> D3   (opcional: si no está conectado se envía "nan")
//    HX711 SCK            -> D2
//    HX711 VCC -> 5 V, GND -> GND; la celda de carga a E+, E-, A+, A- del HX711
//
//  Envía 50 veces por segundo por USB (115200 baudios):
//    D,ms,servoGiro,servoAltura,masa_g
//  Recibe:
//    T   -> tara (pone la celda en cero con lo que tenga colgado en ese momento)
//
//  Calibración de la celda: cuelguen una masa conocida (por ejemplo 500 g),
//  lean la masa que reporta la plataforma y ajusten FACTOR_CELDA:
//    FACTOR_CELDA_nuevo = FACTOR_CELDA_actual × (masa_leída / masa_real)
// =====================================================================
#include <Servo.h>

const int PIN_SERVO_GIRO = 9;
const int PIN_SERVO_ALTURA = 10;
const int PIN_POT_GIRO = A0;
const int PIN_POT_ALTURA = A1;
const int PIN_HX_DT = 3;
const int PIN_HX_SCK = 2;

const float FACTOR_CELDA = 420.0;        // cuentas del HX711 por gramo (CALIBRAR)
const unsigned long PERIODO_US = 20000;  // 50 Hz
const float SUAVIZADO = 0.25;            // filtro del potenciómetro (0..1)
const float ZONA_MUERTA = 0.4;           // grados: evita que el servo tiemble

Servo servoGiro, servoAltura;
float angGiro = 90, angAltura = 90;
float escritoGiro = -1, escritoAltura = -1;
unsigned long siguiente = 0;

long cero = 0;            // lectura del HX711 sin carga (tara)
bool hayCelda = false;
float masa_g = NAN;

int gradosAMicros(float g) {
  return 544 + (int)(g * (2400.0 - 544.0) / 180.0);
}

// ---------------- HX711 (lectura directa, canal A, ganancia 128) ----------------
bool hxListo() {
  return digitalRead(PIN_HX_DT) == LOW;
}

long hxLeer() {
  long v = 0;
  noInterrupts();
  for (int i = 0; i < 24; i++) {
    digitalWrite(PIN_HX_SCK, HIGH);
    delayMicroseconds(1);
    v = (v << 1) | digitalRead(PIN_HX_DT);
    digitalWrite(PIN_HX_SCK, LOW);
    delayMicroseconds(1);
  }
  digitalWrite(PIN_HX_SCK, HIGH);  // pulso 25: canal A, ganancia 128
  delayMicroseconds(1);
  digitalWrite(PIN_HX_SCK, LOW);
  interrupts();
  if (v & 0x800000) v |= 0xFF000000;  // signo de 24 bits
  return v;
}

bool hxPromedio(int n, long &salida) {
  long suma = 0;
  int leidas = 0;
  unsigned long t0 = millis();
  while (leidas < n && millis() - t0 < 1500) {
    if (hxListo()) { suma += hxLeer(); leidas++; }
  }
  if (leidas == 0) return false;
  salida = suma / leidas;
  return true;
}

void tara() {
  long v;
  hayCelda = hxPromedio(10, v);
  if (hayCelda) cero = v;
  Serial.println(hayCelda ? "# Celda de carga: tara hecha" : "# SIN celda de carga (HX711 no responde): se envia nan");
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_HX_DT, INPUT);
  pinMode(PIN_HX_SCK, OUTPUT);
  digitalWrite(PIN_HX_SCK, LOW);
  tara();

  angGiro = analogRead(PIN_POT_GIRO) * 180.0 / 1023.0;
  angAltura = analogRead(PIN_POT_ALTURA) * 180.0 / 1023.0;
  servoGiro.attach(PIN_SERVO_GIRO);
  servoAltura.attach(PIN_SERVO_ALTURA);
  siguiente = micros();
}

void loop() {
  // --- Comandos desde la plataforma
  while (Serial.available()) {
    char c = Serial.read();
    if (c == 'T' || c == 't') tara();
  }

  // --- Celda de carga: se lee cuando el HX711 tiene dato (~10 Hz)
  static unsigned long ultimaCelda = 0;
  if (hxListo()) {
    long v = hxLeer();
    masa_g = (v - cero) / FACTOR_CELDA;
    hayCelda = true;
    ultimaCelda = millis();
  } else if (hayCelda && millis() - ultimaCelda > 1000) {
    hayCelda = false;  // se desconectó
    masa_g = NAN;
  }

  if ((long)(micros() - siguiente) < 0) return;
  siguiente += PERIODO_US;

  // --- Potenciómetros -> servos (con suavizado y zona muerta)
  float objGiro = analogRead(PIN_POT_GIRO) * 180.0 / 1023.0;
  float objAltura = analogRead(PIN_POT_ALTURA) * 180.0 / 1023.0;
  angGiro += SUAVIZADO * (objGiro - angGiro);
  angAltura += SUAVIZADO * (objAltura - angAltura);
  if (fabs(angGiro - escritoGiro) >= ZONA_MUERTA) {
    escritoGiro = angGiro;
    servoGiro.writeMicroseconds(gradosAMicros(escritoGiro));
  }
  if (fabs(angAltura - escritoAltura) >= ZONA_MUERTA) {
    escritoAltura = angAltura;
    servoAltura.writeMicroseconds(gradosAMicros(escritoAltura));
  }

  // --- Envío
  Serial.print("D,");
  Serial.print(millis()); Serial.print(',');
  Serial.print(escritoGiro, 1); Serial.print(',');
  Serial.print(escritoAltura, 1); Serial.print(',');
  if (hayCelda && !isnan(masa_g)) Serial.println(masa_g, 1);
  else Serial.println("nan");
}
