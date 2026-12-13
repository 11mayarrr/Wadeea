# Wadeea (وديعة): Smart Lost & Found Box

A smart lost-and-found box for campuses. A finder describes the item on a website, gets a one-time deposit code, types it on the box's keypad, and the box unlocks. The owner later claims the item with a separate code. The interface is Arabic-first (RTL).

> **Status: early prototype.** The design system, home page and the full Supabase backend (schema, security functions, seed data) are in place. The finder flow pages, hardware simulator and ESP32 guide are still to be built. See [`WADEEA_BUILD_PLAN.md`](WADEEA_BUILD_PLAN.md) for the phase-by-phase plan.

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

## What's built

- **Design system:** tokens, base and component styles (`css/`), plus a living `styleguide.html`.
- **Home page:** `index.html`.
- **Backend:** `supabase/schema.sql`, `functions.sql` (e.g. `create_item`, `request_deposit_code`, `deposit_status`, `device_verify_code`, `device_door`, `device_heartbeat`) and `seed.sql`.
- **Design explorations:** HTML mockups of the desktop, mobile, form and state screens in `design/`.

## Tech

Plain HTML, CSS and vanilla JavaScript (ES modules) with `supabase-js`, no build step. Hardware: ESP32, ESP32-CAM, keypad, LCD, solenoid lock, reed switch.

## Run it

1. Create a Supabase project and run `supabase/schema.sql`, `functions.sql` and `seed.sql` in the SQL editor.
2. Put your project URL and anon key in `js/supabase.js` (the anon key is public by design; never commit a service-role key).
3. Serve the folder statically: `python3 -m http.server 8000`, then open `http://localhost:8000`.

Without step 2 the site still loads, but backend features stay disabled.
