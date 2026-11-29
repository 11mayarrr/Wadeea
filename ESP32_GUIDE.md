# دليل ESP32 لوديعة

Supabase هو الوسيط. الجهاز يتصل بـ HTTPS فقط ولا يحتاج سيرفر.

## الثوابت
```
BASE   = https://fzgzjdoqpszwgkinlsiu.supabase.co
ANON   = sb_publishable_PoCCybL-eafqeGfMhpmVmg_WcyKroGl   (عام، آمن في الجهاز)
LOCKER = WD-01
SECRET = wadeea-dev-secret      (غيّره قبل التشغيل الفعلي، انظر "تغيير السر")
```
كل طلب POST إلى `BASE/rest/v1/rpc/<function>` وهذي الـheaders:
```
apikey: <ANON>
Authorization: Bearer <ANON>
Content-Type: application/json
```
مع مفتاح `sb_publishable_` الـ`Authorization` اختياري، لكن حطه للتوافق.
الجسم دايماً يحتوي `p_locker` و`p_secret`. سر غلط يرجع خطأ HTTP 4xx مع `unauthorized`.

## ESP32 الرئيسي

### 1. Heartbeat (كل 20 ثانية)
بدونه الصندوق يظهر "غير متصل" بعد 60 ثانية.
```
POST /rest/v1/rpc/device_heartbeat
{"p_locker":"WD-01","p_secret":"…"}
→ {"ok":true,"server_time":"…","keypad_locked":false}
```
إذا `keypad_locked` = true اعرض "الكيباد مقفل" وتجاهل الإدخال.

### 2. التحقق من الرمز (بعد 4 أرقام)
```
POST /rest/v1/rpc/device_verify_code
{"p_locker":"WD-01","p_secret":"…","p_code":"3932"}
→ {"ok":true,"item_id":"<uuid>","unlock_ms":10000}      افتح القفل unlock_ms
→ {"ok":false,"reason":"invalid"}                        رمز خطأ
→ {"ok":false,"reason":"locked"}                         5 محاولات غلط، قفل دقيقتين
→ {"ok":false,"reason":"expired"}                        الرمز صحيح لكن انتهت صلاحيته (اعرض "انتهى الرمز")
```
الرمز صالح 5 دقايق ومرة وحدة. بعد 5 محاولات غلط يقفل الكيباد دقيقتين.

### 3. حالة الباب (من حساس الباب)
```
POST /rest/v1/rpc/device_door   {"p_locker":"WD-01","p_secret":"…","p_state":"open"}
POST /rest/v1/rpc/device_door   {"p_locker":"WD-01","p_secret":"…","p_state":"closed"}
POST /rest/v1/rpc/device_door   {"p_locker":"WD-01","p_secret":"…","p_state":"left_open"}   اختياري، باب مفتوح مدة طويلة
→ {"ok":true,"item_id":"<uuid>","purpose":"deposit"|"pickup"}   (الرد بدون item_id إذا ما في رمز صالح)
   purpose=pickup يعني صاحب الغرض يستلم: لا تنتظر صورة، الغرض يصير "رجع لصاحبه" عند فتح الباب.
   item_id يجي عند فتح باب برمز صالح، وعند إغلاق باب إيداع
```
أرسل `open` خلال 60 ثانية من نجاح `device_verify_code`، ولازم يكون الرمز اتحقق منه على الكيباد أول، وإلا الباب ما ينسب لأي غرض.

### آلة الحالات
| الحالة | LCD | الانتقال |
|---|---|---|
| IDLE | `ادخل الرمز` | أول رقم → CODE_ENTRY |
| CODE_ENTRY | `****` (يظهر ما انكتب) | 4 أرقام → VERIFYING، `#` يمسح |
| VERIFYING | `...` | ok → UNLOCKED، invalid → `رمز خطأ` ثم IDLE، locked → `مقفل دقيقتين` ثم IDLE |
| UNLOCKED | `افتح الباب` | فتح القفل unlock_ms، الباب يفتح → DOOR_OPEN، انتهت المدة بدون فتح → IDLE |
| DOOR_OPEN | `حط الغرض وسكّر` | الباب يسكر → DOOR_CLOSED |
| DOOR_CLOSED | `نوثّق الإيداع…` | بعد إرسال `closed` وقفل القفل → IDLE (والكاميرا تكمل) |

## ESP32-CAM

### حلقة الكاميرا (كل ثانيتين)
```
POST /rest/v1/rpc/device_photo_job   {"p_locker":"WD-01","p_secret":"…"}
→ {}                         ما في شي
→ {"item_id":"<uuid>"}       التقط صورة
```
### رفع الصورة (JPEG، أقل من 2MB، واسم الملف `<item_id>-<millis>.jpg` فقط وإلا يُرفض)
```
POST /storage/v1/object/deposit-photos/<item_id>-<millis>.jpg
apikey: <ANON>
Authorization: Bearer <ANON>
Content-Type: image/jpeg
<bytes>
→ 200 {"Key":"deposit-photos/…"}
```
### نجاح أو فشل
```
POST /rest/v1/rpc/device_photo_saved
{"p_locker":"WD-01","p_secret":"…","p_item_id":"<uuid>","p_path":"<item_id>-<millis>.jpg"}
→ {"ok":true}                                  الغرض صار متاح في الموقع

POST /rest/v1/rpc/device_photo_failed
{"p_locker":"WD-01","p_secret":"…","p_item_id":"<uuid>"}
→ {"ok":true,"retry":true}                     جرّب مرة ثانية
→ {"ok":true,"retry":false}                    فشل 3 مرات، الغرض يصير متاح مع علامة "يحتاج مراجعة"
```
`p_path` هو المسار داخل الـbucket بدون اسم الـbucket.

### حساس وجود الغرض (اختياري، بعد تشغيل migration_002)
```
POST /rest/v1/rpc/device_item_detected
{"p_locker":"WD-01","p_secret":"…","p_detected":true}
→ {"ok":true}
```
يتخزن ويسجل فقط. ما يغيّر حالة أي غرض حالياً.

## تغيير السر
في Supabase SQL Editor:
```sql
update lockers set device_secret_hash = encode(extensions.digest('سرك-الجديد','sha256'),'hex') where id = 'WD-01';
```

## اختبار بدون جهاز
افتح `dev-device.html`، نفس الطلبات بأزرار. أو من الطرفية:
```
curl -X POST "$BASE/rest/v1/rpc/device_heartbeat" -H "apikey: $ANON" -H "Content-Type: application/json" -d '{"p_locker":"WD-01","p_secret":"wadeea-dev-secret"}'
```

## ملاحظات ESP32
- استخدم `WiFiClientSecure` مع `setCACert` لشهادة الجذر (أو `setInsecure()` للتجربة فقط).
- حط timeout للطلبات 8 ثواني، وأعد المحاولة عند فشل الشبكة. الدوال آمنة للتكرار.
- ما تحتاج مكتبة JSON كبيرة. `ArduinoJson` يكفي.
