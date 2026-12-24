#!/usr/bin/env python3
"""Puts the Thmanyah font inside css/thmanyah.css.

1. Get the font from https://font.thmanyah.com (it arrives by email) and unzip it.
2. python3 tools/embed_thmanyah.py path/to/unzipped-folder

The licence allows the font on a website only as part of the packaged site, not as font files people can download,
so the letters are written into the CSS and the font files themselves stay out of the project.
"""
import base64, pathlib, re, sys

WANT = [('Thmanyah Sans', 400, 'sans', 'regular'), ('Thmanyah Sans', 500, 'sans', 'medium'),
        ('Thmanyah Sans', 700, 'sans', 'bold'), ('Thmanyah Serif Display', 900, 'serifdisplay', 'black')]
KIND = {'.woff2': ('font/woff2', 'woff2'), '.otf': ('font/otf', 'opentype'), '.ttf': ('font/ttf', 'truetype')}

if len(sys.argv) != 2 or not pathlib.Path(sys.argv[1]).is_dir():
    sys.exit(__doc__)
files = {}
for f in sorted(pathlib.Path(sys.argv[1]).rglob('*')):
    if f.suffix.lower() in KIND and not f.name.startswith('.') and '__MACOSX' not in f.parts:
        key = re.sub(r'[^a-z]', '', f.stem.lower())
        if key not in files or f.suffix.lower() == '.woff2':
            files[key] = f
css, missing = ['/* Thmanyah font (c) Thmanyah, https://font.thmanyah.com/licenses . Written by tools/embed_thmanyah.py */'], []
for family, weight, name, style in WANT:
    f = next((files[k] for k in files if name in k and k.endswith(style)), None)
    if not f:
        missing.append(f'{name} {style}')
        continue
    mime, fmt = KIND[f.suffix.lower()]
    data = base64.b64encode(f.read_bytes()).decode()
    css.append(f"@font-face{{font-family:'{family}';font-weight:{weight};font-display:swap;src:url(data:{mime};base64,{data}) format('{fmt}')}}")
    print('added', f.name)
if missing:
    sys.exit('not found: ' + ', '.join(missing) + '\nfiles seen: ' + ', '.join(f.name for f in files.values()))
out = pathlib.Path(__file__).resolve().parent.parent / 'css' / 'thmanyah.css'
out.write_text('\n'.join(css) + '\n')
print('wrote', out, f'{out.stat().st_size // 1024} KB')
