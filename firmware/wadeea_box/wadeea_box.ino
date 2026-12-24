// WADEEA - main box: keypad, screen, lock, door sensor, item sensor.  Board: ESP32 Dev Module
// Libraries: "Keypad" by Mark Stanley, "LiquidCrystal I2C" by Frank de Brabander, "ArduinoJson" by Benoit Blanchon

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <Keypad.h>

// ============ 1) CHANGE THESE 5 LINES ============
const char* WIFI_NAME    = "WIFI-NAME";
const char* WIFI_PASS    = "WIFI-PASSWORD";
const char* SUPABASE_URL = "https://xxxx.supabase.co";
const char* SUPABASE_KEY = "sb_publishable_xxxx";
const char* BOX_SECRET   = "DEVICE-SECRET-HERE";

// ============ 2) PINS AND PARTS ============
const char* BOX_ID = "WD-01";
const int PIN_SDA = 21, PIN_SCL = 22;
const int PIN_DOOR = 18;               // magnetic door sensor, other wire to GND
const int PIN_ITEM = 19;               // IR sensor OUT
const int PIN_RELAY = 23;              // relay IN
const bool HAS_ITEM_SENSOR = true;     // no IR sensor in the box? write false
const int RELAY_ON = LOW;              // lock works backwards? change to HIGH
const int DOOR_CLOSED = LOW;
const int ITEM_SEEN = LOW;             // sensor works backwards? change to HIGH

byte rowPins[4] = {13, 14, 27, 26};
byte colPins[4] = {25, 33, 32, 4};
char keys[4][4] = {
  {'1', '2', '3', 'A'},
  {'4', '5', '6', 'B'},
  {'7', '8', '9', 'C'},
  {'*', '0', '#', 'D'}
};

// ============ 3) NOTHING TO CHANGE BELOW ============
const unsigned long HEARTBEAT_MS = 20000;    // the site shows "offline" after 60 s without one
const unsigned long MAX_UNLOCK_MS = 10000;   // never keep the lock powered longer than this
const unsigned long LEFT_OPEN_MS = 60000;

Keypad pad = Keypad(makeKeymap(keys), rowPins, colPins, 4, 4);
LiquidCrystal_I2C* lcd = nullptr;
WiFiClientSecure net;
HTTPClient http;

String typed = "";                    // digits typed so far
unsigned long lastKeyAt = 0, lastBeatAt = 0, lockedUntil = 0, messageUntil = 0;
bool doorIsOpen = false;
unsigned long doorOpenedAt = 0;       // 0 = not opened since power on
bool leftOpenSent = false;
bool mustSendOpen = false, mustSendClosed = false;   // door news not delivered yet
unsigned long nextDoorTry = 0;
String line1Now, line2Now;

// ---------- screen ----------
void show(const String& line1, const String& line2 = "", unsigned long keepMs = 0) {
  messageUntil = keepMs ? millis() + keepMs : 0;
  if (line1 == line1Now && line2 == line2Now) return;
  line1Now = line1; line2Now = line2;
  Serial.println("[LCD] " + line1 + " | " + line2);
  if (!lcd) return;
  char row[17];
  snprintf(row, 17, "%-16s", line1.c_str()); lcd->setCursor(0, 0); lcd->print(row);
  snprintf(row, 17, "%-16s", line2.c_str()); lcd->setCursor(0, 1); lcd->print(row);
}

void showReady() {
  if (WiFi.status() != WL_CONNECTED) show("NO WIFI", "RECONNECTING...");
  else show("WADEEA", "ENTER CODE");
}

// ---------- talking to Supabase ----------
// Returns the HTTP code (200 = good). Every request carries the box id and its secret.
int callSupabase(const char* function, JsonDocument& body, JsonDocument& reply) {
  reply.clear();
  if (WiFi.status() != WL_CONNECTED) return -1;
  body["p_locker"] = BOX_ID;
  body["p_secret"] = BOX_SECRET;
  String json;
  serializeJson(body, json);

  http.setReuse(true);
  http.setConnectTimeout(8000);
  http.setTimeout(8000);
  if (!http.begin(net, String(SUPABASE_URL) + "/rest/v1/rpc/" + function)) return -2;
  http.addHeader("Content-Type", "application/json");
  http.addHeader("apikey", SUPABASE_KEY);
  http.addHeader("Authorization", String("Bearer ") + SUPABASE_KEY);
  int code = http.POST(json);
  String answer = code > 0 ? http.getString() : String("");
  http.end();

  Serial.printf("%s -> %d %s\n", function, code, answer.c_str());
  if (code == 200) deserializeJson(reply, answer);
  if (code == 401) Serial.println("  fix: SUPABASE_KEY is wrong");
  if (code == 403) Serial.println("  fix: BOX_SECRET is wrong");
  if (code == 404) Serial.println("  fix: run setup_new_project.sql in Supabase");
  return code;
}

void showProblem(int code) {
  if (code == 401) show("KEY IS WRONG", "CHECK THE CODE", 4000);
  else if (code == 403) show("SECRET IS WRONG", "CHECK THE CODE", 4000);
  else if (code == 404) show("DATABASE EMPTY", "RUN THE SQL FILE", 4000);
  else show("NO ANSWER", "TRY AGAIN", 3000);
}

void heartbeat() {
  lastBeatAt = millis();
  JsonDocument body, reply;
  int code = callSupabase("device_heartbeat", body, reply);
  if (code != 200) { showProblem(code); return; }
  if (reply["keypad_locked"].as<bool>()) {
    if (lockedUntil == 0) lockedUntil = millis() + 120000;
  } else {
    lockedUntil = 0;
  }
}

// ---------- sensors ----------
bool readDoorOpen() {               // the reading must stay the same for 60 ms
  static bool stable = false, last = false;
  static unsigned long since = 0;
  bool now = digitalRead(PIN_DOOR) != DOOR_CLOSED;
  if (now != last) { last = now; since = millis(); }
  if (millis() - since > 60) stable = last;
  return stable;
}

bool itemInside() {                 // 5 readings, the majority wins
  int yes = 0;
  for (int i = 0; i < 5; i++) { if (digitalRead(PIN_ITEM) == ITEM_SEEN) yes++; delay(20); }
  return yes >= 3;
}

void lockPower(bool on) { digitalWrite(PIN_RELAY, on ? RELAY_ON : !RELAY_ON); }

// ---------- code typed ----------
void openTheLock(unsigned long ms) {
  if (ms == 0 || ms > MAX_UNLOCK_MS) ms = MAX_UNLOCK_MS;
  unsigned long start = millis();
  lockPower(true);
  while (millis() - start < ms) {
    show("OPEN THE DOOR", String((ms - (millis() - start) + 999) / 1000) + " SECONDS");
    if (readDoorOpen()) break;
    delay(10);
  }
  lockPower(false);                 // the lock is always off after this line
  if (readDoorOpen()) watchDoor();
  else show("DOOR NOT OPENED", "TYPE CODE AGAIN", 3000);
}

void checkCode() {
  show("CODE: " + typed, "CHECKING...");
  JsonDocument body, reply;
  body["p_code"] = typed;
  typed = "";
  int code = callSupabase("device_verify_code", body, reply);
  lastBeatAt = 0;                   // tell the site we are alive right after this
  if (code != 200) { showProblem(code); return; }
  if (reply["ok"].as<bool>()) { openTheLock(reply["unlock_ms"].as<unsigned long>()); return; }
  String reason = reply["reason"].as<String>();
  if (reason == "locked") {
    lockedUntil = millis() + 120000;
    show("LOCKED", "WAIT 2 MINUTES", 5000);
  } else if (reason == "expired") {
    show("CODE EXPIRED", "GET A NEW ONE", 3000);
  } else {
    show("WRONG CODE", "TRY AGAIN", 2000);
  }
}

void readKeypad() {
  char key = pad.getKey();
  if (!key) {
    if (typed.length() && millis() - lastKeyAt > 15000) { typed = ""; showReady(); }
    return;
  }
  lastKeyAt = millis();
  if (lockedUntil) { show("LOCKED", "PLEASE WAIT", 2000); return; }
  if (key == '*' || key == '#') { typed = ""; showReady(); return; }
  if (key < '0' || key > '9') return;
  typed += key;
  String dots = typed;
  while (dots.length() < 4) dots += "_";
  show("CODE: " + dots, "* TO CLEAR");
  if (typed.length() == 4) checkCode();
}

// ---------- door ----------
void sendDoorNews() {               // keeps trying until Supabase gets it, always "open" before "closed"
  if (!mustSendOpen && !mustSendClosed) return;
  if ((long)(millis() - nextDoorTry) < 0) return;
  bool sendingOpen = mustSendOpen;
  JsonDocument body, reply;
  body["p_state"] = sendingOpen ? "open" : "closed";
  if (!sendingOpen && HAS_ITEM_SENSOR) body["p_item"] = itemInside();
  int code = callSupabase("device_door", body, reply);
  if (code != 200) { nextDoorTry = millis() + 3000; return; }
  lastBeatAt = millis();

  String purpose = reply["purpose"] | "";
  if (sendingOpen) {
    mustSendOpen = false;
    if (mustSendClosed) return;     // already closed again
    if (purpose == "deposit") show("PUT THE ITEM IN", "CLOSE THE DOOR");
    else if (purpose == "pickup") show("TAKE YOUR ITEM", "CLOSE THE DOOR");
    else show("DOOR IS OPEN", "CLOSE THE DOOR");
    return;
  }
  mustSendClosed = false;
  if (reply["empty"].as<bool>()) show("NOTHING INSIDE", "GET A NEW CODE", 5000);
  else if (reply["left_inside"].as<bool>()) show("ITEM STILL HERE", "GET A NEW CODE", 5000);
  else if (purpose == "deposit") show("THANK YOU!", "SAVING PHOTO", 5000);
  else if (doorOpenedAt) show("THANK YOU!", "DOOR IS LOCKED", 3000);
}

void watchDoor() {
  bool open = readDoorOpen();
  if (open != doorIsOpen) {
    doorIsOpen = open;
    nextDoorTry = millis();
    if (open) {
      mustSendOpen = true; mustSendClosed = false;
      doorOpenedAt = millis(); leftOpenSent = false; typed = "";
      show("DOOR IS OPEN", "CLOSE THE DOOR");
    } else {
      mustSendClosed = true;
      show("ONE MOMENT", "");
      delay(300);                   // let the door settle before reading the item sensor
    }
  }
  if (doorIsOpen && !leftOpenSent && millis() - doorOpenedAt > LEFT_OPEN_MS) {
    leftOpenSent = true;
    JsonDocument body, reply;
    body["p_state"] = "left_open";
    callSupabase("device_door", body, reply);
    show("PLEASE CLOSE", "THE DOOR");
  }
}

// ---------- Wi-Fi ----------
void keepWifi() {
  static unsigned long lastTry = 0;
  static bool wasOn = false;
  bool on = WiFi.status() == WL_CONNECTED;
  if (on && !wasOn) { Serial.println("WiFi OK, IP " + WiFi.localIP().toString()); lastBeatAt = 0; }
  if (!on && (lastTry == 0 || millis() - lastTry > 15000)) {
    lastTry = millis();
    Serial.println("WiFi: connecting... (name and password right? 2.4 GHz network?)");
    WiFi.disconnect();
    WiFi.begin(WIFI_NAME, WIFI_PASS);
  }
  wasOn = on;
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_RELAY, OUTPUT);
  lockPower(false);
  pinMode(PIN_DOOR, INPUT_PULLUP);
  pinMode(PIN_ITEM, INPUT);

  Wire.begin(PIN_SDA, PIN_SCL);
  for (byte address : {0x27, 0x3F}) {
    Wire.beginTransmission(address);
    if (Wire.endTransmission() == 0) { lcd = new LiquidCrystal_I2C(address, 16, 2); break; }
  }
  if (lcd) { lcd->init(); lcd->backlight(); }
  else Serial.println("LCD not found: check the SDA, SCL, 5V and GND wires");
  show("WADEEA", "STARTING...");

#if ESP_ARDUINO_VERSION_MAJOR >= 4
  net.useBuiltinCACertBundle();     // makes sure we really talk to Supabase
#else
  net.setInsecure();                // older esp32 package: update it from Boards Manager
#endif

  WiFi.mode(WIFI_STA);
  for (int i = 0; i < 10; i++) { readDoorOpen(); delay(10); }
  doorIsOpen = readDoorOpen();      // tell Supabase how the door is after a power cut
  (doorIsOpen ? mustSendOpen : mustSendClosed) = true;
  if (doorIsOpen) doorOpenedAt = millis();
}

void loop() {
  keepWifi();
  watchDoor();
  if (WiFi.status() == WL_CONNECTED) {
    sendDoorNews();
    bool typing = typed.length() > 0;
    unsigned long wait = typing ? 40000 : HEARTBEAT_MS;     // do not interrupt someone typing
    if (lastBeatAt == 0 || millis() - lastBeatAt > wait) heartbeat();
  }
  if (lockedUntil && (long)(millis() - lockedUntil) > 0) lockedUntil = 0;
  if (!doorIsOpen) readKeypad();

  bool messageOver = messageUntil && (long)(millis() - messageUntil) > 0;
  if (!doorIsOpen && !typed.length() && !mustSendClosed && (messageOver || !messageUntil)) showReady();
  delay(5);
}
