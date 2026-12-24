#!/usr/bin/env bash
# Rebuilds everything that is made from other files: setup SQL, guide, PDF (if playwright is there) and wadeea-files.zip.
# Run after changing the site, firmware, SQL or guide:  bash tools/build_zip.sh
set -e
cd "$(dirname "$0")/.."
bash supabase/build_setup.sh
python3 tools/build_guide.py
node tools/guide_pdf.js wadeea-steps.pdf 2>/dev/null || echo "PDF not rebuilt (needs playwright)"
python3 - <<'PY'
import pathlib, zipfile
files = {'START-HERE.html': 'guide.html', 'wadeea-steps.pdf': 'wadeea-steps.pdf',
         '1_supabase/setup_new_project.sql': 'supabase/setup_new_project.sql',
         '2_website/tools/embed_thmanyah.py': 'tools/embed_thmanyah.py'}
for page in ('index', 'items', 'found', 'claim', 'admin', 'dev-device'):
    files[f'2_website/{page}.html'] = f'{page}.html'
for folder, to in (('css', '2_website/css'), ('js', '2_website/js'), ('assets/logo', '2_website/assets/logo'), ('firmware', '3_arduino')):
    for f in sorted(pathlib.Path(folder).rglob('*')):
        if f.is_file() and not f.name.startswith('.'):
            files[f'{to}/{f.relative_to(folder).as_posix()}'] = str(f)
with zipfile.ZipFile('wadeea-files.zip', 'w', zipfile.ZIP_DEFLATED) as z:
    for name, src in files.items():
        info = zipfile.ZipInfo(f'wadeea-files/{name}', (2026, 1, 1, 0, 0, 0))   # fixed date: same files give the same zip
        info.compress_type, info.external_attr = zipfile.ZIP_DEFLATED, 0o644 << 16
        z.writestr(info, pathlib.Path(src).read_bytes())
print(f'wadeea-files.zip: {len(files)} files, {pathlib.Path("wadeea-files.zip").stat().st_size // 1024} KB')
PY
