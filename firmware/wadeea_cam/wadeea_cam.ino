// WADEEA - camera inside the box.  Board: AI Thinker ESP32-CAM
// Library: "ArduinoJson" by Benoit Blanchon
// Every 2 seconds it asks Supabase: "is a photo needed?". If yes: flash, photo, upload, done.

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include "esp_camera.h"

// ============ 1) CHANGE THESE 5 LINES (same values as the box) ============
const char* WIFI_NAME    = "WIFI-NAME";
const char* WIFI_PASS    = "WIFI-PASSWORD";
const char* SUPABASE_URL = "https://xxxx.supabase.co";
const char* SUPABASE_KEY = "sb_publishable_xxxx";
const char* BOX_SECRET   = "DEVICE-SECRET-HERE";

// ============ 2) NOTHING TO CHANGE BELOW ============
const char* BOX_ID = "WD-01";
const int PIN_FLASH = 4;
const unsigned long ASK_EVERY_MS = 2000;

WiFiClientSecure net;
HTTPClient http;

int post(const String& path, const char* type, uint8_t* data, size_t size, String& answer) {
  http.setReuse(true);
  http.setConnectTimeout(8000);
  http.setTimeout(15000);
  if (!http.begin(net, String(SUPABASE_URL) + path)) return -2;
  http.addHeader("Content-Type", type);
  http.addHeader("apikey", SUPABASE_KEY);
  http.addHeader("Authorization", String("Bearer ") + SUPABASE_KEY);
  int code = http.POST(data, size);
  answer = code > 0 ? http.getString() : String("");
  http.end();
  return code;
}

int callSupabase(const char* function, JsonDocument& body, JsonDocument& reply, bool quiet = false) {
  reply.clear();
  body["p_locker"] = BOX_ID;
  body["p_secret"] = BOX_SECRET;
  String json, answer;
  serializeJson(body, json);
  int code = post(String("/rest/v1/rpc/") + function, "application/json", (uint8_t*)json.c_str(), json.length(), answer);
  if (code == 200) deserializeJson(reply, answer);
  if (!quiet || code != 200) Serial.printf("%s -> %d %s\n", function, code, answer.c_str());
  if (code == 401) Serial.println("  fix: SUPABASE_KEY is wrong");
  if (code == 403) Serial.println("  fix: BOX_SECRET is wrong");
  return code;
}

bool startCamera() {
  camera_config_t c = {};
  c.ledc_channel = LEDC_CHANNEL_0;
  c.ledc_timer = LEDC_TIMER_0;
  // AI Thinker ESP32-CAM pins
  c.pin_d0 = 5;   c.pin_d1 = 18;  c.pin_d2 = 19;  c.pin_d3 = 21;
  c.pin_d4 = 36;  c.pin_d5 = 39;  c.pin_d6 = 34;  c.pin_d7 = 35;
  c.pin_xclk = 0; c.pin_pclk = 22; c.pin_vsync = 25; c.pin_href = 23;
  c.pin_sccb_sda = 26; c.pin_sccb_scl = 27;
  c.pin_pwdn = 32; c.pin_reset = -1;
  c.xclk_freq_hz = 20000000;
  c.pixel_format = PIXFORMAT_JPEG;
  c.fb_count = 1;
  c.grab_mode = CAMERA_GRAB_WHEN_EMPTY;
  if (psramFound()) { c.fb_location = CAMERA_FB_IN_PSRAM; c.frame_size = FRAMESIZE_SVGA; c.jpeg_quality = 12; }
  else              { c.fb_location = CAMERA_FB_IN_DRAM;  c.frame_size = FRAMESIZE_VGA;  c.jpeg_quality = 14; }
  esp_err_t err = esp_camera_init(&c);
  if (err != ESP_OK) Serial.printf("camera error 0x%x: check the ribbon cable and the 5V 2A power\n", err);
  return err == ESP_OK;
}

// The box is dark inside, so the flash stays on and the first 4 frames are thrown away.
bool takeAndUpload(const String& itemId, String& fileName) {
  digitalWrite(PIN_FLASH, HIGH);
  delay(250);
  for (int i = 0; i < 4; i++) {
    camera_fb_t* old = esp_camera_fb_get();
    if (old) esp_camera_fb_return(old);
    delay(60);
  }
  camera_fb_t* photo = esp_camera_fb_get();
  digitalWrite(PIN_FLASH, LOW);
  if (!photo) { Serial.println("no photo from the camera"); return false; }

  fileName = itemId + "-" + String(millis()) + ".jpg";
  String answer;
  int code = post("/storage/v1/object/deposit-photos/" + fileName, "image/jpeg", photo->buf, photo->len, answer);
  Serial.printf("upload %u bytes -> %d %s\n", (unsigned)photo->len, code, answer.c_str());
  esp_camera_fb_return(photo);
  return code == 200;
}

void keepWifi() {
  static unsigned long lastTry = 0;
  static bool wasOn = false;
  bool on = WiFi.status() == WL_CONNECTED;
  if (on && !wasOn) Serial.println("WiFi OK");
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
  pinMode(PIN_FLASH, OUTPUT);
  digitalWrite(PIN_FLASH, LOW);
#if ESP_ARDUINO_VERSION_MAJOR >= 4
  net.useBuiltinCACertBundle();     // makes sure we really talk to Supabase
#else
  net.setInsecure();                // older esp32 package: update it from Boards Manager
#endif
  WiFi.mode(WIFI_STA);
  while (!startCamera()) delay(5000);
  Serial.println("camera OK");
}

void loop() {
  keepWifi();
  static unsigned long lastAsk = 0;
  if (WiFi.status() != WL_CONNECTED || (lastAsk && millis() - lastAsk < ASK_EVERY_MS)) { delay(20); return; }
  lastAsk = millis();

  JsonDocument body, reply;
  if (callSupabase("device_photo_job", body, reply, true) != 200) return;
  String itemId = reply["item_id"] | "";
  if (itemId == "") return;

  Serial.println("photo needed for " + itemId);
  String fileName;
  bool ok = takeAndUpload(itemId, fileName);
  JsonDocument done, answer;
  done["p_item_id"] = itemId;
  if (ok) {
    done["p_path"] = fileName;
    callSupabase("device_photo_saved", done, answer);
  } else {
    callSupabase("device_photo_failed", done, answer);   // after 3 failures the item is listed for the admin to check
  }
}
