// WADEEA - test every part, no Wi-Fi needed.
// Libraries: "Keypad" by Mark Stanley, "LiquidCrystal I2C" by Frank de Brabander

#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <Keypad.h>

// ---- pins (same numbers as wadeea_box) ----
const int PIN_SDA = 21, PIN_SCL = 22;
const int PIN_DOOR = 18;    // magnetic door sensor, other wire to GND
const int PIN_ITEM = 19;    // IR sensor OUT
const int PIN_RELAY = 23;   // relay IN

const int RELAY_ON = LOW;   // lock works backwards? change to HIGH
const int DOOR_CLOSED = LOW;
const int ITEM_SEEN = LOW;  // sensor works backwards? change to HIGH

byte rowPins[4] = {13, 14, 27, 26};
byte colPins[4] = {25, 33, 32, 4};
char keys[4][4] = {
  {'1', '2', '3', 'A'},
  {'4', '5', '6', 'B'},
  {'7', '8', '9', 'C'},
  {'*', '0', '#', 'D'}
};
Keypad pad = Keypad(makeKeymap(keys), rowPins, colPins, 4, 4);
LiquidCrystal_I2C* lcd = nullptr;
char lastKey = '-';

void setup() {
  Serial.begin(115200);
  pinMode(PIN_RELAY, OUTPUT);
  digitalWrite(PIN_RELAY, !RELAY_ON);
  pinMode(PIN_DOOR, INPUT_PULLUP);
  pinMode(PIN_ITEM, INPUT);

  Wire.begin(PIN_SDA, PIN_SCL);
  for (byte address : {0x27, 0x3F}) {
    Wire.beginTransmission(address);
    if (Wire.endTransmission() == 0) {
      lcd = new LiquidCrystal_I2C(address, 16, 2);
      Serial.printf("LCD found at 0x%02X\n", address);
      break;
    }
  }
  if (lcd) { lcd->init(); lcd->backlight(); }
  else Serial.println("LCD not found: check the SDA, SCL, 5V and GND wires");
  Serial.println("Press any key. Press A to open the lock for 2 seconds.");
}

void loop() {
  char key = pad.getKey();
  if (key) {
    lastKey = key;
    Serial.printf("key: %c\n", key);
    if (key == 'A') {
      Serial.println("relay ON");
      digitalWrite(PIN_RELAY, RELAY_ON);
      delay(2000);
      digitalWrite(PIN_RELAY, !RELAY_ON);
      Serial.println("relay OFF");
    }
  }

  static unsigned long last = 0;
  if (millis() - last < 300) return;
  last = millis();
  bool doorClosed = digitalRead(PIN_DOOR) == DOOR_CLOSED;
  bool itemInside = digitalRead(PIN_ITEM) == ITEM_SEEN;
  char line1[17], line2[17];
  snprintf(line1, 17, "DOOR:%-6s KEY%c", doorClosed ? "CLOSED" : "OPEN", lastKey);
  snprintf(line2, 17, "ITEM:%-11s", itemInside ? "YES" : "NO");
  if (lcd) {
    lcd->setCursor(0, 0); lcd->print(line1);
    lcd->setCursor(0, 1); lcd->print(line2);
  }
  static String before;
  String now = String(line1) + " | " + line2;
  if (now != before) { Serial.println(now); before = now; }
}
