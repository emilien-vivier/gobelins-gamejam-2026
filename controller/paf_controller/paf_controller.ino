// paf_controller: the arcade ring controller (Arduino UNO R4).
// A VL53L0X laser reads the ring's height in the tube (mm), a pressure sensor on A0 how hard it is
// squeezed. The game reads it in the browser through Web Serial: see ../README.md for the wiring
// and the protocol.
#include <Wire.h>
#include <VL53L0X.h>

VL53L0X sensor;

const long BAUD_RATE = 115200;
const char* CONTROLLER_NAME = "paf_controller";

const char* MESSAGE_KEY = "sensor"; // key sent in type:alternative__key:...
const int PRESSURE_THRESHOLD = 10;
const int POSITION_THRESHOLD = 5; // mm
const int VELOCITY_THRESHOLD = 20; // mm/s
const int ACCELERATION_THRESHOLD = 100; // mm/s²

String incomingLine;
int sentPressure = 0, sentPosition = 0, sentVelocity = 0, sentAcceleration = 0;
bool firstSend = true;

const int PRESSURE_SENSOR = A0;

int pressure = 0;
float position = 0, positionOld = 0;
float velocity = 0, velocityOld = 0;
float acceleration = 0;

const float ALPHA_POS = 0.3; // can go up to about 0.5 for less lag in the game (noisier)
const float ALPHA_VEL = 0.3;
const float ALPHA_ACC = 0.3;

unsigned long tOld = 0;
bool firstSample = true;

/**
 * Protocol
 */

void sendReady() {
  Serial.print("type:ready__controller:");
  Serial.println(CONTROLLER_NAME);
}

void sendSensors(int p, int pos, int vel, int acc) {
  Serial.print("type:alternative__key:");
  Serial.print(MESSAGE_KEY);
  Serial.print("__pressure:");
  Serial.print(p);
  Serial.print("__position:");
  Serial.print(pos);
  Serial.print("__velocity:");
  Serial.print(vel);
  Serial.print("__acceleration:");
  Serial.print(acc);
  Serial.print("\r\n");
}

void readSerial() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\n') {
      incomingLine.trim();
      if (incomingLine == "type:ping") sendReady();
      incomingLine = "";
    } else if (incomingLine.length() < 64) {
      incomingLine += c;
    }
  }
}

void transmit() {

  float outPressure = pressure;
  float outPosition = position; // mm
  float outVelocity = velocity; // mm/s
  float outAcceleration = acceleration; // mm/s²

  bool changed = firstSend
    || abs(outPressure - sentPressure) >= PRESSURE_THRESHOLD
    || abs(outPosition - sentPosition) >= POSITION_THRESHOLD
    || abs(outVelocity - sentVelocity) >= VELOCITY_THRESHOLD
    || abs(outAcceleration - sentAcceleration) >= ACCELERATION_THRESHOLD;
  if (!changed) return;

  firstSend = false;
  sentPressure = outPressure;
  sentPosition = outPosition;
  sentVelocity = outVelocity;
  sentAcceleration = outAcceleration;
  sendSensors(outPressure, outPosition, outVelocity, outAcceleration);
}

/**
 * Data capture
 */

void computePressure() {
  pressure = analogRead(PRESSURE_SENSOR);
}

void computePosition() {
  uint16_t distance = sensor.readRangeContinuousMillimeters();

  if (sensor.timeoutOccurred() || distance > 2000) {
    return;
  }

  unsigned long t = millis();
  float posBrute = distance;

  if (firstSample) {
    position = posBrute;
    positionOld = posBrute;
    tOld = t;
    firstSample = false;
    return;
  }

  float dt = (t - tOld) / 1000.0;
  tOld = t;

  if (dt <= 0) return;

  position = ALPHA_POS * posBrute + (1 - ALPHA_POS) * position;

  float velBrute = (position - positionOld) / dt;
  velocity = ALPHA_VEL * velBrute + (1 - ALPHA_VEL) * velocity;

  float accBrute = (velocity - velocityOld) / dt;
  acceleration = ALPHA_ACC * accBrute + (1 - ALPHA_ACC) * acceleration;

  positionOld = position;
  velocityOld = velocity;
}

/**
 * Lifecycle
 */

void setup() {
  Serial.begin(BAUD_RATE);
  while (!Serial && millis() < 2000) {}

  Wire.begin(); // Required for sensor init

  sensor.setTimeout(500);
  if (!sensor.init()) {
    Serial.println("Sensor init failed");
    while (1) {}
  }

  // About 50 readings a second: 20 ms per reading (the minimum), back to back. A little noisier
  // and shorter range, fine for the tube's 30 to 110 mm.
  sensor.setMeasurementTimingBudget(20000);
  sensor.startContinuous();
  sendReady();
}

void loop() {
  readSerial();
  computePressure();
  computePosition();
  transmit();
}
