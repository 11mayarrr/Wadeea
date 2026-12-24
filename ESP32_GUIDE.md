# مرجع الـESP32

للي يعدّل الكود. الخطوات موجودة في `guide.html` (نفسه `START-HERE.html` داخل `wadeea-files.zip`)، والكود الجاهز في `firmware/`. الأرقام تحت هي الأساسية، ولو الأسلاك عندنا غيرها نغيّر الرقم في الكود مو السلك.

| الملف | القطعة | المكتبات |
|---|---|---|
| `firmware/parts_test/parts_test.ino` | فحص القطع بدون واي فاي | Keypad، LiquidCrystal I2C |
| `firmware/wadeea_box/wadeea_box.ino` | ESP32 الرئيسي (ESP32 Dev Module) | Keypad، LiquidCrystal I2C، ArduinoJson 7 |
| `firmware/wadeea_cam/wadeea_cam.ino` | الكاميرا (AI Thinker ESP32-CAM) | ArduinoJson 7 |

الأسطر الخمسة اللي تتغير في أول كود الصندوق والكاميرا: `WIFI_NAME`، `WIFI_PASS`، `SUPABASE_URL`، `SUPABASE_KEY`، `BOX_SECRET`. لا تنحفظ قيمها الحقيقية في الـrepo.

## الأرجل

| القطعة | الرجل |
|---|---|
| LCD | SDA 21، SCL 22 |
| Keypad | الصفوف 13 14 27 26، الأعمدة 25 33 32 4 |
| حساس الباب | 18 و GND (INPUT_PULLUP، LOW = مسكّر) |
| حساس الغرض IR | 19 على 3.3V (LOW = فيه غرض) |
| ريليه القفل | 23 (LOW = شغّال)، والقفل ما يشتغل أكثر من 10 ثواني |
| فلاش الكاميرا | 4 على الـESP32-CAM |

## الطلبات

كل طلب POST إلى `SUPABASE_URL/rest/v1/rpc/<function>` بهذي الـheaders:
```
apikey: <publishable key>
Authorization: Bearer <publishable key>
Content-Type: application/json
```
الجسم فيه دايم `p_locker` و`p_secret`. الردود: 200 تمام، 401 المفتاح غلط، 403 سر الصندوق غلط، 404 ملف الـSQL ما اشتغل.

### `device_heartbeat` كل 20 ثانية
بدونه الموقع يقول «غير متصل» بعد 60 ثانية.
```
{} → {"ok":true,"server_time":"…","keypad_locked":false}
```

### `device_verify_code` بعد 4 أرقام
```
{"p_code":"3932"}
→ {"ok":true,"item_id":"…","unlock_ms":10000}
→ {"ok":false,"reason":"invalid" | "expired" | "locked"}
```
الرمز يشتغل 5 دقايق ومرة وحدة. بعد 5 محاولات غلط تتقفل الأزرار دقيقتين.

### `device_door` كل ما تغيّر الباب
```
{"p_state":"open"}                     خلال 60 ثانية من الرمز الصح
→ {"ok":true,"item_id":"…","purpose":"deposit" | "pickup" | "admin"}

{"p_state":"closed","p_item":true}     p_item = حساس الغرض شاف شي داخل (اختياري)
→ {"ok":true,"item_id":"…","purpose":"deposit"}                 الكاميرا تصوّر
→ {"ok":true,"item_id":"…","purpose":"deposit","empty":true}    تسكّر وهو فاضي، الإيداع ما انحسب
→ {"ok":true,"item_id":"…","purpose":"pickup","left_inside":true}   الغرض للحين داخل، صاحبه يقدر ياخذ رمز ثاني

{"p_state":"left_open"}                الباب مفتوح أكثر من دقيقة
```
إذا انقطع النت، الكود يحفظ خبر الباب ويرسله لما يرجع، و`open` دايم قبل `closed`.

### الكاميرا
```
device_photo_job     {} → {} أو {"item_id":"…"}          كل ثانيتين
POST /storage/v1/object/deposit-photos/<item_id>-<millis>.jpg     Content-Type: image/jpeg، أقل من 2MB
device_photo_saved   {"p_item_id":"…","p_path":"<item_id>-<millis>.jpg"} → {"ok":true}
device_photo_failed  {"p_item_id":"…"} → {"ok":true,"retry":true}   بعد 3 مرات ينزل الغرض وعليه «يحتاج مراجعة»
```

## كم غرض يشيل الصندوق
غرض واحد، لأن الباب واحد. لو صار فيه خانات لها أبواب، كل خانة صف جديد في `lockers`.

## تغيير السر
نشغّل `supabase/setup_new_project.sql` مرة ثانية بالسر الجديد. الأغراض والطلبات تبقى زي ما هي.
