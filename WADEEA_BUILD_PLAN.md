# Wadeea (وديعة) — Build Plan for Claude Code

Smart Lost & Found Box. Static website (HTML/CSS/JS) + **Supabase as the middle layer** between the website and the box hardware (ESP32 + sensors). Arabic-first (RTL). Build **one phase at a time**.

---

## 0. Rules for Claude Code (read first)

- Do **one phase only**. When it's done, **STOP** and reply with what you built (max 5 lines) + how to test it. Wait for "next".
- Token-saving:
  - Only open files you need for the current phase. Don't explore the repo.
  - Open a file in `/design` only when the phase names it.
  - Make small, focused edits. Don't rewrite files that already work.
  - No long summaries, and don't explain code back to me. Keep replies short.
  - No frameworks, no build step, no npm unless I ask. Plain HTML + CSS + vanilla JS (ES modules).
- If something here is unclear or contradicts itself, ask one short question. Don't guess.

---

## 1. Architecture

```
 Website (static HTML/JS)  ⇄  Supabase (Postgres + Storage + RPC)  ⇄  Box hardware
   - finder form                - items, lockers, codes, events       - ESP32 main: keypad, LCD,
   - show deposit code          - RPC functions = all logic             solenoid lock, reed switch
   - live status                - Storage: photos                     - ESP32-CAM: deposit photo
```

- The website and the hardware **never talk to each other directly**. Both read and write Supabase.
- All important logic (generating codes, checking codes, changing status) lives in **Postgres RPC functions** (`security definer`). Neither the browser nor the ESP32 edits tables directly.
- Website: `supabase-js` v2 from CDN (`https://esm.sh/@supabase/supabase-js@2`), anon key.
- ESP32 boards: HTTPS REST calls to `/rest/v1/rpc/<function>` and `/storage/v1/object/...` with the anon key + a **device secret** passed to each RPC.
- Hosting: GitHub Pages or Netlify (static).

### Hardware in the box (one door, one lock)
| Part | Role |
|---|---|
| ESP32 (main) | Keypad input, LCD messages, solenoid lock (via relay/MOSFET), reed switch (door open/closed), heartbeat |
| Keypad | Finder types the deposit code |
| LCD | Shows status messages to the finder |
| Solenoid lock | Opens only after a valid code |
| Reed switch | Confirms door opened → closed |
| ESP32-CAM | Takes the deposit photo when Supabase asks for it |

The two boards coordinate **through Supabase** too: the main ESP32 sets a photo request, and the ESP32-CAM polls for it, captures the photo, and uploads it.

---

## 2. Approved design (final)

Final = **E · Fusion** for public pages + **A · Glow** calm treatment for task screens.

| Where | Use |
|---|---|
| Home (mobile + desktop), Items browse | **E** layout: bento tiles, glow behind the 3D locker, curved lavender ribbon, black ticker section, oversized category rows, outlined numerals 01/02/03 |
| Hand-in form, Go-to-box, Code screen, Done | **A** feel: white screen, soft lavender glow at the top only, glass lavender cards, nothing loud |

Reference files (static mockups with inline styles). Read them for the look, **don't copy their runtime**: ignore `support.js`, `<x-dc>`, `<sc-for>` and the `{{…}}` placeholders.

- `design/E-Home-mobile.html` (375) · `design/E-Desktop.html` (1440)
- `design/E-States.html`: locker card (available / full / offline), item card, code card
- `design/E-Form.html`: form step + stepper
- `design/A-Home-mobile.html`, `design/A-Desktop.html`: glow + 3D glass locker hero
- `design/A-Form.html`, `design/A-States.html`: calm form & states

### Design tokens → `css/tokens.css`
```
--bg #FFFFFF · --bg-warm #F6F5F2 · --ink #0B0A10 · --text-2 #5E5873
--brand #6D3BF5 · --brand-hover #5A2BE0 · --lavender #C9B8FF · --glass #EEE8FF
--coral #FF6B3D (small marks/tiles/icons only: never text, never errors)
--glow: #8B5CF6 → #EC4899 → #FDBA74 (hero glow + one accent word only)
--line rgba(11,10,16,0.08)
Status: available #15803D/#DCFCE7 · pending #92400E/#FEF3C7 · neutral #4B5563/#F1F2F4
Error #B42318 (form validation only). No red as a brand color.
```
**Type:**
- Readex Pro 600/700: headlines, numbers, outlined 01/02/03.
- Aref Ruqaa 700: **one** word per headline (e.g. "يلقاه.") and kickers ("ببساطة." / "خطوتين وبس.").
- IBM Plex Sans Arabic 400/500/600: body and UI.

**Scale:** radius 12 / 20 / 28 / pill · spacing 4·8·12·16·24·32·48·80 · tap targets ≥ 44px · focus ring 3px `--brand`.

**Motion:** the glow drifts slowly, cards lift 2px on hover, and the status dot pulses only while the locker is online. Respect `prefers-reduced-motion`.

**Layout:**
- `<html lang="ar" dir="rtl">`. Use logical CSS properties only (`margin-inline-start`, `inset-inline-end`).
- The two CTAs ("سلّم غرض لقيته" / "أدوّر على غرضي") are always the strongest elements.
- The locker card reads like an Apple Wallet pass.
- Mobile bottom nav: الرئيسية · الأغراض · طلباتي · حسابي.

---

## 3. Finder flow (final)

No login. One door, so **only one active deposit code per locker at a time**.

**On the website**
1. User opens the site → taps **سلّم غرض لقيته**.
2. Fills the form (all required):
   - اسم الغرض (Item Name)
   - التصنيف (Category): إلكترونيات · بطاقات ومفاتيح · ملابس وشنط · كتب وأدوات · أخرى
   - الوصف (Description). Hint: "لا تكتب التفاصيل الدقيقة (اللون الداخلي، الملصقات). نسأل عنها صاحبه نتأكد إنه له."
   - مكان العثور (Found Location)
   - صورة الغرض (Item Photo): camera or upload, compressed in the browser to ≤ 500 KB
3. Item saved → status `pending`. **No code yet.**
4. Screen "اتجه للصندوق": locker card (WD-01 · مبنى 3 · الدور الأرضي · جنب مدخل المكتبة) + live locker status + button **أظهر الرمز**, with the note "اضغطه لما توصل عند الصندوق".
5. User taps **أظهر الرمز** → RPC checks:
   - The locker is online (heartbeat < 60 s).
   - The door is closed.
   - No other active code exists.
   - If any check fails → show the "busy / offline" state and a retry button.
   - If all pass → generate a **4-digit code, valid 5 minutes**, and show it with a countdown.

**At the box**

6. LCD idle: "وديعة · أدخل الرمز".
7. User types the code on the keypad and presses `#`.
8. ESP32 calls `device_verify_code`.
9. Valid → LCD "افتح الباب" → solenoid unlocks for 10 s. Invalid → LCD "رمز غلط" (5 wrong tries → keypad locked 2 min).
10. Reed switch: door opened → status `depositing` → LCD "حط الغرض وسكّر الباب". Website shows "الصندوق مفتوح".
11. Door closed → lock secured → ESP32 calls `device_door_closed` → Supabase sets a photo request for this item.
12. ESP32-CAM sees the request → takes the photo → uploads → calls `device_photo_saved`.
13. Item status → **`available`** → it appears on the website. LCD "شكرًا! تم الإيداع". Website step 3: **تم**.

**Edge cases**
| Case | Behavior |
|---|---|
| Code expires (5 min) unused | Item stays `pending`. Button "اطلب رمز جديد" |
| Unlocked but door not opened in 10 s | Relock. The code stays valid until it expires |
| Door left open > 60 s | LCD "سكّر الباب لو سمحت" + event `door_left_open` |
| Photo fails 3 times | Item becomes `available` with `needs_review = true` (admin checks later) |
| Item `pending` > 24 h with no deposit | Status `expired` |
| Locker offline / busy | States from `design/E-States.html` |

UI stepper (3 steps): **الوصف → فتح الصندوق → تم**. Steps 4–5 and 10–12 are all part of "فتح الصندوق".

---

## 4. Supabase

### Tables
```sql
lockers (
  id text primary key,                 -- 'WD-01'
  name text, location text, location_hint text,
  device_secret_hash text not null,    -- bcrypt/sha256 of the device secret
  last_seen_at timestamptz,
  door_state text default 'closed',    -- closed | open
  photo_request_item uuid,             -- set by main ESP32, cleared by ESP32-CAM
  keypad_locked_until timestamptz
)

items (
  id uuid primary key default gen_random_uuid(),
  ref text unique,                     -- 'LF-0142'
  name text not null, category text not null,
  description text not null, found_location text not null,
  photo_path text not null,            -- bucket item-photos
  status text not null default 'pending',
     -- pending | depositing | available | claimed | returned | expired
  locker_id text references lockers(id) default 'WD-01',
  deposit_photo_path text,             -- bucket deposit-photos
  needs_review boolean default false,
  created_at timestamptz default now(),
  deposited_at timestamptz
)

deposit_codes (
  id uuid primary key default gen_random_uuid(),
  item_id uuid references items(id) on delete cascade,
  locker_id text references lockers(id),
  code_hash text not null,             -- never store the plain code
  expires_at timestamptz not null,
  used_at timestamptz,
  wrong_attempts int default 0
)

events (id bigserial primary key, item_id uuid, locker_id text,
        type text, data jsonb, created_at timestamptz default now())
```

### RLS (row level security), on for every table
- anon **can't** read or write tables directly, except:
  - `select` on a view `public_items` (only `available`, without `description`).
  - `select` on a view `locker_status` (id, name, location, online, door_state, busy).
- Everything else goes through RPC functions.

### RPC functions (`security definer`)
| Function | Called by | Does |
|---|---|---|
| `create_item(name, category, description, found_location, photo_path)` | website | inserts a `pending` item, returns `{item_id, ref, token}` (token = random secret so only this browser can request its code) |
| `request_deposit_code(item_id, token)` | website | checks online + door closed + no active code → returns `{code, expires_at}` or `{error:'offline'\|'busy'\|'door_open'}` |
| `deposit_status(item_id, token)` | website (poll every 2 s) | returns `{status, code_expires_at}` |
| `device_heartbeat(locker_id, secret)` | main ESP32 every 20 s | updates `last_seen_at` |
| `device_verify_code(locker_id, secret, code)` | main ESP32 | `{ok:true, unlock_ms:10000}` or `{ok:false, reason:'invalid'\|'expired'\|'locked'}`; counts wrong attempts |
| `device_door(locker_id, secret, state)` | main ESP32 | `open` → item `depositing`; `closed` → sets `photo_request_item` |
| `device_photo_job(locker_id, secret)` | ESP32-CAM poll every 1 s | returns `{item_id}` or `{}` |
| `device_photo_saved(locker_id, secret, item_id, path)` | ESP32-CAM | saves path, clears request, item → `available` |
| `device_photo_failed(locker_id, secret, item_id)` | ESP32-CAM | after 3 fails → `available` + `needs_review` |

Every device function checks `secret` against `device_secret_hash` first. Every function writes to `events`.

### Storage
- `item-photos`: public read, anon insert only (jpeg/webp, ≤ 1 MB).
- `deposit-photos`: private. ESP32-CAM uploads with a policy limited to this bucket.

---

## 5. File structure
```
/index.html        home
/items.html        browse available items
/found.html        hand-in flow (3 steps in one page)
/styleguide.html   tokens + components (dev)
/dev-device.html   hardware simulator (dev only)
/css/tokens.css  /css/base.css  /css/components.css
/js/supabase.js  (client + config)   /js/found.js   /js/items.js   /js/home.js
/supabase/schema.sql  /supabase/functions.sql  /supabase/seed.sql
/design/...        approved mockups (reference only)
/ESP32_GUIDE.md
```

---

## 6. Phases (do ONE, then STOP)

### Phase 1: Tokens + styleguide
- `css/tokens.css`, `css/base.css` (fonts, RTL, focus), `css/components.css` (buttons, input, select, pills, glass card, locker card, stepper, code digits).
- `styleguide.html` showing all of them.
- Open only: `design/E-Form.html`.
- ✅ Test: open `styleguide.html` → it matches the design, RTL is correct.

### Phase 2: Home page
- `index.html`: header (desktop), bottom nav (mobile), hero (glow + 3D locker placeholder), 2 CTAs, search bar, bento stats, ticker "لقينا مؤخراً", steps 01/02/03 ("خطوتين وبس."), locker card, categories, latest items, footer. Mock data.
- Open only: `design/E-Home-mobile.html`, `design/E-Desktop.html`.
- ✅ Test: responsive from 375 to 1440, and the CTAs are the strongest elements.

### Phase 3: Supabase setup
- `supabase/schema.sql` (tables + views + RLS), `supabase/functions.sql` (all RPCs in section 4), `supabase/seed.sql` (locker WD-01 with a device secret, plus 4 available items).
- `js/supabase.js` with `SUPABASE_URL` / `SUPABASE_ANON_KEY` placeholders.
- Home reads `public_items` + `locker_status`.
- ✅ Test: I run the SQL in the Supabase SQL editor, and home shows the real data.

### Phase 4: Hand-in step 1 (الوصف)
- `found.html` + `js/found.js`: stepper, form, validation (Arabic messages), photo preview + compression, upload → `create_item`.
- Save `{item_id, token}` in `sessionStorage` so a refresh doesn't lose it.
- Open only: `design/E-Form.html`, `design/A-Form.html`.
- ✅ Test: the item row (`pending`) and the photo appear in Supabase.

### Phase 5: Step 2 (فتح الصندوق)
- "اتجه للصندوق" screen: locker card with live status (poll `locker_status` every 5 s) + **أظهر الرمز**.
- On tap → `request_deposit_code` → big 4 digit boxes + 5:00 countdown + steps: اكتب الرمز ← افتح الباب ← حط الغرض ← سكّر الباب.
- Poll `deposit_status` every 2 s: "بانتظار الرمز" → "الصندوق مفتوح" → "نوثّق الإيداع…" → step 3.
- Expired → "انتهت صلاحية الرمز." + "اطلب رمز جديد". Busy / offline / door open → matching state.
- Open only: `design/E-States.html`, `design/A-States.html`.
- ✅ Test: the code shows, the countdown and expiry work, a new code works, and the busy state shows when a second browser tries.

### Phase 6: Hardware simulator
- `dev-device.html`: buttons that call the device RPCs with the seed secret: Heartbeat · Enter code · Door open · Door closed · Photo saved · Photo failed. Also shows the live locker row.
- ✅ Test: full flow without hardware. The website moves to "تم" by itself, and the item appears on home and `items.html`.

### Phase 7: Step 3 (تم) + Items page
- Done screen: success, item ref (LF-xxxx), thank-you line, buttons الرئيسية / سلّم غرض ثاني.
- `items.html`: grid from `public_items`, search by name, category filter, empty state.
- ✅ Test: the finder flow works end to end with the simulator.

### Phase 8: ESP32 guide
- `ESP32_GUIDE.md`, short and practical:
  - Exact HTTP requests for each device RPC (URL, headers `apikey` + `Authorization: Bearer <anon>`, JSON body, example response).
  - The ESP32-CAM upload request to Storage.
  - A state machine for the main ESP32: IDLE → CODE_ENTRY → VERIFYING → UNLOCKED → DOOR_OPEN → DOOR_CLOSED → IDLE, with the LCD text for each state.
  - The ESP32-CAM loop: poll job → capture → upload → saved/failed.
- Don't write full firmware: I'll connect it to my existing IoT system.
- ✅ Test: I can follow it to make one real call from an ESP32.

### Phase 9: Polish
- Loading, empty and error states everywhere. Reduced motion. Keyboard + focus. Contrast check. Meta tags + favicon.
- ✅ Test: Lighthouse mobile accessibility ≥ 90.

### Later (ask before starting)
- Owner flow: "أدوّر على غرضي" → claim with hidden details → admin verifies → pickup code at the box.
- Admin page: verify claims, view deposit photos, `needs_review` items, locker events.
- Item-presence sensor (IR or load cell), so `available` also requires "item detected". Keep the code ready for an extra `device_item_detected` RPC.
