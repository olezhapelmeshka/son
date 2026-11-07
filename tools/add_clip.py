#!/usr/bin/env python3
"""Положить свой звук в игру.

  python3 tools/add_clip.py <файл> <имя> [--start С] [--end С] [--mono] [--kbps 128]

Имя menu — музыка заставки: играет по кругу вместо встроенной темы.
Нужен ffmpeg. Файл кодируется в MP3 (его понимают все браузеры) и кладётся в audio/<имя>.js (base64),
имя дописывается в audio/clips.js — игра подхватит запись сама.
Убрать запись: удалить audio/<имя>.js и имя из списка в audio/clips.js.
"""
import argparse
import base64
import json
import os
import re
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def register(name):
    clips = os.path.join(ROOT, 'audio', 'clips.js')
    s = open(clips, encoding='utf-8').read()
    m = re.search(r'G_CLIPS\.files = (\[.*?\]);', s)
    files = json.loads(m.group(1).replace("'", '"')) if m else []
    if name not in files:
        files.append(name)
    s = re.sub(r'G_CLIPS\.files = \[.*?\];', 'G_CLIPS.files = ' + json.dumps(files) + ';', s)
    open(clips, 'w', encoding='utf-8').write(s)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('src')
    ap.add_argument('name')
    ap.add_argument('--start', type=float)
    ap.add_argument('--end', type=float)
    ap.add_argument('--mono', action='store_true')
    ap.add_argument('--kbps', type=int, default=128)
    a = ap.parse_args()
    if not re.fullmatch(r'[a-z][a-z0-9_]*', a.name):
        sys.exit('Имя — латиница, цифры и _, например: menu')
    out = os.path.join(tempfile.mkdtemp(prefix='clip_'), a.name + '.mp3')
    cmd = ['ffmpeg', '-v', 'error', '-y']
    if a.start is not None:
        cmd += ['-ss', f'{a.start:.3f}']
    if a.end is not None:
        cmd += ['-to', f'{a.end:.3f}']
    cmd += ['-i', a.src, '-vn', '-af', 'loudnorm=I=-18:TP=-1.5:LRA=11', '-ac', '1' if a.mono else '2',
            '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', f'{a.kbps}k', out]
    subprocess.run(cmd, check=True)
    b64 = base64.b64encode(open(out, 'rb').read()).decode('ascii')
    adir = os.path.join(ROOT, 'audio')
    with open(os.path.join(adir, a.name + '.js'), 'w', encoding='utf-8') as f:
        f.write('// ' + os.path.basename(a.src).replace('\n', ' ') + '\n')
        f.write('(window.G_CLIPS = window.G_CLIPS || { data: {} }).data.' + a.name + ' = ')
        f.write(json.dumps({'mime': 'audio/mpeg', 'data': b64}))
        f.write(';\n')
    register(a.name)
    print(f'Готово: audio/{a.name}.js — {len(b64) // 1024} КБ')


if __name__ == '__main__':
    main()
