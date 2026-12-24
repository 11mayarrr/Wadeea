<div dir="rtl">

# وديعة

صندوق مفقودات ذكي للجامعة. اللي تلقى غرض تحطه في الصندوق برمز، وصاحبته تستلمه برمز ثاني.

![الصفحة الرئيسية لموقع وديعة](assets/preview.png)

## نربط الصندوق بالموقع

1. نضغط زر **Code** الأخضر فوق، ثم **Download ZIP**، ونفك الضغط.
2. نفتح ملف `guide.html`. فيه 10 خطوات ورا بعض، والكود جاهز للنسخ.

بتكمّل وحدة ثانية؟ في آخر كل خطوة رسالة جاهزة، ننسخها ونرسلها لها.

## نعدّل التصميم

| نبي نغيّر | الملف |
|---|---|
| الألوان والخطوط | `css/tokens.css` |
| الأزرار والبطاقات والقائمة | `css/components.css` |
| الصفحة الرئيسية | `index.html` و `css/home.css` |
| صفحة الأغراض | `items.html` و `css/items.css` |
| خطوات التسليم والاستلام | `found.html` و `claim.html` و `css/flow.css` |
| صفحة المشرفة | `admin.html` و `css/admin.css` |
| رسمة الصندوق | `js/box.js` |

بدون تحميل: نفتح الـrepo ونضغط النقطة `.` من الكيبورد، ويفتح محرّر في المتصفح. نسوي branch جديد، نعدّل، ونرسل Pull request. و`styleguide.html` فيها كل القطع في صفحة وحدة.

## وين كل شي

| المكان | وش فيه |
|---|---|
| `guide.html` | الدليل |
| `firmware/` | كود الأردوينو: فحص القطع، والصندوق، والكاميرا |
| `supabase/setup_new_project.sql` | قاعدة البيانات كاملة في ملف واحد |
| `js/supabase.js` | رابط الموقع بـ Supabase |
| `dev-device.html` | صندوق وهمي نجرّب فيه الموقع بدون القطع |
| `ESP32_GUIDE.md` | مرجع الأرجل والطلبات |

كلمات السر ما نكتبها في أي ملف هنا.

**الحالة:** القطع مركّبة. الموقع وقاعدة البيانات وكود الصندوق مجرّبين مع بعض على الكمبيوتر، وباقي التجربة على الصندوق نفسه وعلى Supabase حقيقي.

</div>

<details>
<summary><b>Technical details (English)</b></summary>

## How it works

```
Website (static HTML/JS)  ⇄  Supabase (Postgres + Storage + RPC)  ⇄  Box hardware
  finder form                  items, lockers, codes, events          ESP32: keypad, LCD,
  deposit code, live status    all logic in RPC functions             solenoid lock, reed switch
                               Storage: photos                        ESP32-CAM: deposit photo
```

- The website and the hardware never talk to each other; both read and write Supabase.
- All important logic (generating and checking codes, changing status) lives in `security definer` Postgres functions. Neither the browser nor the ESP32 edits tables directly, and row-level security is on for every table.
- Codes are stored hashed, and devices authenticate with a device secret.

## Rules the system follows

- One item in the box at a time, because there is one door. No deposit code while it is full.
- A deposit counts only if the item sensor sees something when the door closes.
- If the owner closes the door with the item still inside, the claim stays open and they can get another code.
- Items older than 48 hours are flagged for the admin, who can open the box with an admin code and move them to the university lost property office.
- The public sees a blurred photo, never the description. The clear photo and the claims are for the admin only.

## Tech

Plain HTML, CSS and vanilla JavaScript (ES modules) with `supabase-js`, no build step. Hardware: ESP32, ESP32-CAM, keypad, LCD, solenoid lock, reed switch, IR sensor.

## Run it

1. Create a Supabase project. In `supabase/setup_new_project.sql` change the two secrets and the box location at the top (in the SQL Editor, not in the repo), run it, and check that every value in the result is `true`.
2. Put the project URL and publishable key in `js/supabase.js`. Both are public by design. Never commit an `sb_secret_` or service-role key.
3. Serve the folder: `python3 -m http.server 8000`, then open `http://localhost:8000`.

Already have a database from an earlier version? Run only `supabase/migration_005_one_item.sql`.

## Font

The design uses the [Thmanyah font](https://font.thmanyah.com). Its licence does not allow the font files to be uploaded for download, so they are not in the repo and a fallback font shows until you add it: download it, then run `python3 tools/embed_thmanyah.py path/to/folder`. It writes the font inside `css/thmanyah.css`.

## After changing files

- Any SQL file: `bash supabase/build_setup.sh`
- SQL, firmware or `js/supabase.js`: `python3 tools/build_guide.py`, so the guide shows the current code

</details>
