"""Рисует предметы мира местной моделью и вырезает их из белого фона.

Модель FLUX.2 klein 4B и программа stable-diffusion.cpp бесплатные, лицензия Apache 2.0 и MIT, работают на своей
видеокарте. Список предметов и описания: props.json. Готовое не перерисовывается, пока не удалён лист.

    python paint_props.py <папка sdcpp> <куда складывать листы> <public/world/props> [имя листа ...]
"""
import json
import subprocess
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

LONG = 560  # больше на экране не бывает, кроме бумаги и книг
BIG = {'compass-dial', 'scroll-side', 'tray', 'scroll', 'scroll-open', 'diary-cover', 'book-open', 'arch', 'rail', 'dial', 'moon', 'drawer', 'diary-lying'}


def paint(tool, sheet, style, target):
    models = tool / 'models'
    w, h = sheet['size']
    command = [
        tool / 'bin' / 'sd-cli.exe', '--diffusion-model', models / 'flux-2-klein-4b-Q8_0.gguf',
        '--llm', models / 'Qwen3-4B-Q6_K.gguf', '--vae', models / 'flux2-vae.safetensors',
        '--params-backend', 'disk', '--max-vram', '7', '--cfg-scale', '1.0', '--steps', str(sheet.get('steps', 5)),
        '-W', w, '-H', h, '--seed', sheet.get('seed', 11), '--disable-image-metadata',
        '-p', style + sheet['prompt'], '-o', target,
    ]
    done = subprocess.run([str(x) for x in command], capture_output=True, timeout=400)
    if done.returncode or not target.exists():
        raise RuntimeError(done.stderr.decode(errors='replace')[-600:])


def cut(image, holes, shadow=True):
    """Белое снаружи обводки становится прозрачным, край остаётся мягким. Серая и голубая тень под предметом тоже уходит.
    holes: с какой площади белое пятно внутри предмета считать дыркой (True: только большие)."""
    rgb = image.astype(np.float32)
    away = 255 - rgb.min(axis=2)
    pale = away < 26
    if shadow:
        smooth = cv2.GaussianBlur(rgb, (0, 0), 1)
        light, tint = smooth.mean(axis=2), smooth.max(axis=2) - smooth.min(axis=2)
        cold = (smooth[..., 2] >= smooth[..., 0] - 3) & (smooth[..., 2] >= smooth[..., 1] - 2)
        pale |= (tint < 13) & (light > 158)
        if shadow != 'grey':  # у стекла обводка бледная, там голубое не трогать
            pale |= cold & (tint < 46) & (light > 138)
    pale = pale.astype(np.uint8)
    count, labels, stats, _ = cv2.connectedComponentsWithStats(pale, connectivity=4)
    edge = np.unique(np.concatenate([labels[0], labels[-1], labels[:, 0], labels[:, -1]]))
    outside = np.isin(labels, edge[edge > 0])
    if holes:
        white = np.bincount(labels.ravel(), weights=away.ravel()) / np.maximum(np.bincount(labels.ravel()), 1)
        least = 4000 if holes is True else holes
        inside = [i for i in range(1, count) if stats[i, cv2.CC_STAT_AREA] > least and (holes is True or white[i] < 7)]
        outside |= np.isin(labels, inside)
    outside = outside & (pale > 0)
    near = cv2.dilate(outside.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    ink = cv2.dilate(np.where(outside, 0, away).astype(np.float32), np.ones((7, 7), np.uint8))
    alpha = np.where(outside, 0, np.where(near, np.clip(away / np.maximum(ink * 0.82, 40), 0, 1), 1))
    # цвет края без примеси белого
    clean = np.where(alpha[..., None] > 0.02, (rgb - 255 * (1 - alpha[..., None])) / np.maximum(alpha[..., None], 0.02), rgb)
    return np.dstack([np.clip(clean, 0, 255), alpha * 255]).round().astype(np.uint8)


def smooth_paper(part, amount=46):
    """Убирает с бумаги тёмные царапины и крапины: на ней будут писать. Края остаются как были."""
    k = max(part.shape[:2]) / 900
    size = round(15 * k) | 1
    clean = cv2.morphologyEx(part[..., :3], cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (size, size)))
    clean = cv2.GaussianBlur(clean, (0, 0), 2 * k)
    dark = (clean.astype(int).sum(axis=2) - part[..., :3].astype(int).sum(axis=2) > amount).astype(np.uint8) * 255
    dark = cv2.GaussianBlur(cv2.dilate(dark, np.ones((5, 5), np.uint8)), (0, 0), 1.2 * k)
    solid = cv2.copyMakeBorder((part[..., 3] > 200).astype(np.uint8), 1, 1, 1, 1, cv2.BORDER_CONSTANT)
    edge = round(min(part.shape[:2]) * 0.05) * 2 + 1
    inner = cv2.erode(solid, np.ones((edge, edge), np.uint8))[1:-1, 1:-1] * 255
    inner = cv2.GaussianBlur(inner, (0, 0), 5 * k)
    a = (np.minimum(dark, inner).astype(np.float32) / 255)[..., None]
    part[..., :3] = (part[..., :3] * (1 - a) + clean * a).round().astype(np.uint8)
    return part


def round_edge(part):
    """Кнопки и монеты: остаётся только овал, без цветной тени сбоку."""
    strong = (part[..., :3].min(axis=2) < 118) & (part[..., 3] > 120)
    ys, xs = np.nonzero(cv2.morphologyEx(strong.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)))
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    mask = np.zeros((part.shape[0] * 4, part.shape[1] * 4), np.uint8)
    cv2.ellipse(mask, ((x0 + x1 + 1) * 2, (y0 + y1 + 1) * 2), ((x1 - x0 + 1) * 2, (y1 - y0 + 1) * 2), 0, 0, 360, 255, -1)
    part[..., 3] = np.minimum(part[..., 3], cv2.resize(mask, part.shape[1::-1], interpolation=cv2.INTER_AREA))
    return part[y0:y1 + 1, x0:x1 + 1]


def biggest(part):
    """Только сам предмет, без оторванных пятен (нарисованное пламя заменяет живое)."""
    n, labels, stats, _ = cv2.connectedComponentsWithStats((part[..., 3] > 40).astype(np.uint8), connectivity=8)
    main = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    part[cv2.dilate((labels == main).astype(np.uint8), np.ones((3, 3), np.uint8)) == 0] = 0
    ys, xs = np.nonzero(part[..., 3] > 6)
    return part[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def hue(part, shift):
    """Тот же предмет другого цвета: сдвиг по цветовому кругу в градусах."""
    hsv = cv2.cvtColor(part[..., :3], cv2.COLOR_RGB2HSV).astype(int)
    hsv[..., 0] = (hsv[..., 0] + shift // 2) % 180
    return np.dstack([cv2.cvtColor(hsv.astype(np.uint8), cv2.COLOR_HSV2RGB), part[..., 3]])


def pieces(rgba, count):
    """Находит отдельные предметы и отдаёт их слева направо, сверху вниз."""
    solid = (rgba[..., 3] > 40).astype(np.uint8)
    for size in (9, 17, 27, 5, 1):
        joined = cv2.dilate(solid, np.ones((size, size), np.uint8))
        n, labels, stats, _ = cv2.connectedComponentsWithStats(joined, connectivity=8)
        found = [i for i in range(1, n) if stats[i, cv2.CC_STAT_AREA] > solid.size * 0.0025]
        if len(found) == count:
            break
    else:
        return None
    boxes = [(i, *stats[i, :4]) for i in found]
    boxes.sort(key=lambda b: b[2] + b[4] / 2)
    rows, row = [], []
    for box in boxes:
        if row and box[2] > max(b[2] + b[4] * 0.62 for b in row):
            rows.append(row)
            row = []
        row.append(box)
    rows.append(row)
    out = []
    for row in rows:
        for i, *_ in sorted(row, key=lambda b: b[1] + b[3] / 2):
            part = rgba.copy()
            part[labels != i] = 0
            ys, xs = np.nonzero(part[..., 3] > 6)
            out.append(part[max(0, ys.min() - 1):ys.max() + 2, max(0, xs.min() - 1):xs.max() + 2])
    return out


def columns(rgba, cols):
    """Предметы, что стоят вплотную: режутся по линиям, записанным руками ([x0, x1] или [x0, y0, x1, y1])."""
    out = []
    for box in cols:
        part = rgba[box[1]:box[3], box[0]:box[2]] if len(box) == 4 else rgba[:, box[0]:box[1]]
        ys, xs = np.nonzero(part[..., 3] > 6)
        out.append(part[ys.min():ys.max() + 1, xs.min():xs.max() + 1])
    return out


ACTS = {'paper': smooth_paper, 'round': round_edge, 'main': biggest}


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    tool, raw, target = map(Path, sys.argv[1:4])
    wanted = set(sys.argv[4:])
    raw.mkdir(parents=True, exist_ok=True)
    target.mkdir(parents=True, exist_ok=True)
    book = json.loads((Path(__file__).parent / 'props.json').read_text(encoding='utf-8'))
    table_path = target.parents[2] / 'world' / 'data' / 'props.json'
    for sheet in book['sheets']:
        if wanted and sheet['name'] not in wanted:
            continue
        path = raw / f"{sheet['name']}.png"
        try:
            if not path.exists():
                paint(tool, sheet, book['style'], path)
            image = np.array(Image.open(path).convert('RGB'))
            clear = cut(image, sheet.get('holes', False), sheet.get('shadow', True)) if sheet.get('cut', True) else np.dstack([image, np.full(image.shape[:2], 255, np.uint8)])
            parts = columns(clear, sheet['cols']) if 'cols' in sheet else pieces(clear, sheet.get('count', len(sheet['parts'])))
        except Exception as error:
            print('ОШИБКА', sheet['name'], error, flush=True)
            continue
        if parts is None:
            print('НЕ РАЗРЕЗАЛОСЬ', sheet['name'], flush=True)
            continue
        # take: какой по счёту предмет листа годится для этого имени (None: никакой, он на другом листе)
        parts = [None if i is None else parts[i] for i in sheet.get('take', range(len(parts)))]
        parts = [part if part is None else ACTS[sheet['act']](part) if 'act' in sheet else part for part in parts]
        names = sheet['parts'] + list(sheet.get('dye', {}))
        parts += [hue(parts[sheet['parts'].index(name)], shift) for name, shift in sheet.get('dye', {}).values()]
        table = json.loads(table_path.read_text(encoding='utf-8')) if table_path.exists() else {}
        for name, part in zip(names, parts):
            if part is None:
                continue
            picture = Image.fromarray(part, 'RGBA')
            long = 1200 if name in BIG else sheet.get('long', LONG)
            if max(picture.size) > long:
                k = long / max(picture.size)
                picture = picture.resize((round(picture.width * k), round(picture.height * k)), Image.LANCZOS)
            picture.save(target / f'{name}.webp', quality=84, alpha_quality=90, method=6)
            table[name] = list(picture.size)
        table_path.write_text(json.dumps(dict(sorted(table.items())), indent=0) + '\n', encoding='utf-8')
        print('готово', sheet['name'], [p.shape[1::-1] for p in parts if p is not None], flush=True)


if __name__ == '__main__':
    main()
