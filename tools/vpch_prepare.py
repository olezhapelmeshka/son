#!/usr/bin/env python3
"""Готовит запись переговоров «Алло, это ВПЧ-2?» для игры.

Вырезает отрезок от «Алло, это ВПЧ-2?» до «А там люди есть?» и обрывает на ней (в настоящей записи дальше идут
«Да.» и «Поднимай наш состав» — их нет: так решено), выравнивает громкость, кодирует в MP3 и кладёт
в audio/vpch2.js (base64) вместе с таймингами субтитров.

  python3 tools/vpch_prepare.py <входной файл> . [--start S --end E] [--model small] [--subs JSON]

Без --subs границы и субтитры ищет распознавание речи (faster-whisper, ru) — это черновик: проверь распечатку слов.
Без faster-whisper нужны --start и --end, субтитры тогда расставятся по долям длины.
Нынешний audio/vpch2.js собран из записи длиной 1:10 так (границы и субтитры выверены вручную; «есть?» кончается
на 12,45 с, «Да.» начинается на 12,70 с — срез на 12,62 с с затуханием):

  python3 tools/vpch_prepare.py <файл> . --start 0.27 --end 12.32 --subs '[[0.25, "«Алло, это ВПЧ-2?»"],
    [1.85, "«Да.»"], [2.25, "«Что у вас там горит?»"], [5.05, "«…взрыв… на главном корпусе, между третьим
    и четвёртым…»"], [10.75, "«А там люди есть?»"]]'
"""
import argparse
import base64
import json
import os
import re
import subprocess
import sys
import tempfile

PHRASES = ['«Алло, это ВПЧ-2?»', '«Да.»', '«Что у вас там горит?»', '«…взрыв… на главном корпусе, между третьим и четвёртым…»',
           '«А там люди есть?»']
SHARE = [0.0, 0.14, 0.18, 0.41, 0.88]  # доли длины отрезка — по настоящей записи
LEAD = 0.12  # отрезок начинается чуть раньше «Алло»


def norm(w):
    return re.sub(r'[^0-9а-яa-z-]', '', w.lower().replace('ё', 'е'))


def transcribe(wav, model_name):
    from faster_whisper import WhisperModel
    model = WhisperModel(model_name, device='cpu', compute_type='int8')
    # без initial_prompt: с подсказкой модель «слышит» текст подсказки, которого нет в записи
    segs, _ = model.transcribe(wav, language='ru', word_timestamps=True, beam_size=5, vad_filter=False,
                               condition_on_previous_text=False)
    words = []
    for s in segs:
        for w in s.words or []:
            words.append((w.start, w.end, w.word.strip()))
    return words


def find(words, pred, after=0.0):
    for i, (a, b, w) in enumerate(words):
        if a >= after and pred(i, norm(w)):
            return i
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('src')
    ap.add_argument('game')
    ap.add_argument('--start', type=float)
    ap.add_argument('--end', type=float)
    ap.add_argument('--model', default='small')
    ap.add_argument('--subs', help='готовые субтитры JSON: [[сек от начала отрезка, "текст"], ...] — тогда без распознавания')
    a = ap.parse_args()
    if a.subs:
        if a.start is None or a.end is None:
            sys.exit('С --subs нужны и --start, и --end.')
        return write(a, a.start, a.end, json.loads(a.subs))

    tmp = tempfile.mkdtemp(prefix='vpch_')
    wav = os.path.join(tmp, 'in16k.wav')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', a.src, '-ac', '1', '-ar', '16000', wav], check=True)

    try:
        words = transcribe(wav, a.model)
    except ImportError:
        if a.start is None or a.end is None:
            sys.exit('Нет faster-whisper (pip install faster-whisper) — или задай --start и --end вручную.')
        words = []
    for s, e, w in words:
        print(f'{s:7.2f} {e:7.2f}  {w}')
    W = [norm(w) for _, _, w in words]

    def near(i, keys, span=4):
        return any(any(k in W[j] for k in keys) for j in range(i + 1, min(len(W), i + 1 + span)))

    i0 = find(words, lambda i, w: w.startswith('ал') and len(w) <= 5 and near(i, ['впч', 'вэпэ', 'пч', 'это']))
    if i0 is None:
        i0 = find(words, lambda i, w: w in ('алло', 'ало', 'але', 'алле'))
    t0 = a.start if a.start is not None else (words[i0][0] if i0 is not None else 0.0)
    i_ppl = find(words, lambda i, w: w.startswith('люд') and near(i, ['есть'], 2), after=t0)
    i_end = next((j for j in range(i_ppl + 1, min(len(W), i_ppl + 3)) if 'есть' in W[j]), i_ppl) if i_ppl is not None else None
    t1 = a.end if a.end is not None else (words[i_end][1] if i_end is not None else None)
    if t1 is None:
        sys.exit('Не нашёл «А там люди есть?». Задай --end вручную по распечатке выше.')
    # хвост после «есть?» — до следующего слова, не дальше (в записи сразу отвечают «Да.»)
    to = t1 + 0.3
    if a.end is None and i_end + 1 < len(words):
        to = min(to, words[i_end + 1][0] - 0.08)
    print(f'\nОтрезок: {t0:.2f} – {t1:.2f} с (срез на {to:.2f})')

    # тайминги субтитров — от начала вырезанного отрезка (он начинается на LEAD раньше t0)
    d = t1 - t0
    rel = lambda t: round(max(0.0, t - t0 + LEAD), 2)
    times = [rel(t0 + d * k) for k in SHARE]  # запасные — по долям длины
    if words:
        inside = lambda i: i is not None and t0 - 0.05 <= words[i][0] <= t1
        i_gor = find(words, lambda i, w: w.startswith('горит'), after=t0)
        i_chto = next((j for j in range(max(0, i_gor - 4), i_gor) if W[j] == 'что'), i_gor) if i_gor is not None else None
        i_da1 = find(words, lambda i, w: w == 'да', after=t0)
        i_vzr = find(words, lambda i, w: w.startswith(('взрыв', 'корпус')), after=t0)
        i_a = next((j for j in range(max(0, i_ppl - 3), i_ppl) if W[j] == 'а'), i_ppl) if i_ppl is not None else None
        for k, i in ((1, i_da1), (2, i_chto), (3, i_vzr), (4, i_a)):
            if inside(i):
                times[k] = rel(words[i][0])
    subs = sorted(([t, s] for t, s in zip(times, PHRASES)), key=lambda x: x[0])
    write(a, t0, t1, subs, to)


def write(a, t0, t1, subs, to=None):
    tmp = tempfile.mkdtemp(prefix='vpch_')
    mp3 = os.path.join(tmp, 'vpch2.mp3')
    ss, to = max(0.0, t0 - LEAD), (to if to is not None else t1 + 0.3)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{ss:.3f}', '-to', f'{to:.3f}', '-i', a.src,
                    '-af', 'highpass=f=110,lowpass=f=5200,loudnorm=I=-16:TP=-1.5:LRA=11,afade=t=out:st=%.3f:d=0.12' % (to - ss - 0.12),
                    '-ac', '1', '-ar', '24000', '-c:a', 'libmp3lame', '-b:a', '64k', mp3], check=True)
    b64 = base64.b64encode(open(mp3, 'rb').read()).decode('ascii')
    out_dir = os.path.join(a.game, 'audio')
    os.makedirs(out_dir, exist_ok=True)
    with open(os.path.join(out_dir, 'vpch2.js'), 'w', encoding='utf-8') as f:
        f.write(f'// Переговоры диспетчеров пожарной охраны, ночь на 26 апреля 1986 г.: от {subs[0][1]} до {subs[-1][1]}\n')
        f.write('(window.G_CLIPS = window.G_CLIPS || { data: {} }).data.vpch2 = ')
        f.write(json.dumps({'mime': 'audio/mpeg', 'subs': subs, 'data': b64}, ensure_ascii=False))
        f.write(';\n')
    clips = os.path.join(out_dir, 'clips.js')
    s = open(clips, encoding='utf-8').read()
    m = re.search(r'G_CLIPS\.files = (\[.*?\]);', s)
    files = json.loads(m.group(1).replace("'", '"')) if m else []
    if 'vpch2' not in files:
        files.append('vpch2')
    s = re.sub(r'G_CLIPS\.files = \[.*?\];', 'G_CLIPS.files = ' + json.dumps(files) + ';', s)
    open(clips, 'w', encoding='utf-8').write(s)
    print('Субтитры:', subs)
    print('Готово:', os.path.join(out_dir, 'vpch2.js'), f'{len(b64) // 1024} КБ, длительность {to - ss:.1f} с')


if __name__ == '__main__':
    main()
