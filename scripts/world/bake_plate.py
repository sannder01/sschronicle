"""Готовит нарисованную комнату для сайта.

Из картинки и её глубины получаются:
  <имя>.avif       рисунок 2688 px
  <имя>-s.avif     рисунок 1344 px: первый показ и телефоны
  <имя>-f.avif     дорисованный дальний план за краями предметов
  <основа>-n.webp  RGB нормаль, A слой: 0 там, где за краем предмета виден дальний план
  <основа>-g.webp  сетка 337x190: R близость переднего слоя, G близость дальнего
  plates.json      размеры, угол обзора, границы близости всех комнат

Варианты той же комнаты (ночь, осень) берут глубину у основы: `home_day=home_night,home_dusk`.

    python bake_plate.py <картинки> <глубина> <куда> <plates.json> имя [имя=вариант,вариант ...]
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np
import pillow_avif  # noqa: F401  (включает AVIF в Pillow)
import torch
import torch.nn.functional as F
from huggingface_hub import hf_hub_download
from PIL import Image

HALF = 1344  # ширина рабочей картинки
GRID = (337, 190)  # вершины сетки на сайте
MARGIN = 11  # передний план вылезает за свой край на столько пикселей рабочей картинки, шаг сетки меньше
REACH = 30  # насколько далеко за край предмета может заглянуть камера, в тех же пикселях
GAP = 0.06  # с какого скачка близости это уже край предмета: меньший сдвиг камера не покажет


def read(path):
    image = cv2.imread(str(path))
    if image is None:
        raise SystemExit(f'нет картинки {path}')
    return image


def resize(image, width, interpolation=cv2.INTER_AREA):
    return cv2.resize(image, (width, round(image.shape[0] / image.shape[1] * width)), interpolation=interpolation)


def save(image, path, quality):
    Image.fromarray(image[:, :, ::-1]).save(path, quality=quality, speed=4, subsampling='4:2:0')
    return path.stat().st_size // 1024


def reach_of(near, size):
    box = np.ones((size, size), np.uint8)
    return cv2.erode(near, box), cv2.dilate(near, box)


def median_edges(near, gap, rounds=3):
    """Убирает размытые переходы на краях: каждый пиксель решает, он ближе или дальше.

    У обрыва весь скачок умещается в пять пикселей, у наклонного стола он растёт вместе с окном.
    """
    for _ in range(rounds):
        low, high = reach_of(near, 5)
        wide_low, wide_high = reach_of(near, 13)
        edge = (high - low > gap) & (high - low > 0.6 * (wide_high - wide_low))
        near = np.where(edge, np.where(near - low < high - near, low, high), near)
    return near


def cut_to(values, axis, lag, first):
    part = slice(None, -lag) if first else slice(lag, None)
    return values[part] if axis == 0 else values[:, part]


def steps(near, gap):
    """Настоящие обрывы глубины: соседние пиксели далеко друг от друга. Крутой наклон стола сюда не попадает."""
    front = np.zeros_like(near)
    behind = np.full_like(near, 9.0)
    low, high = reach_of(near, 9)
    gap = np.maximum(gap, 0.5 * (high - low))
    for axis in (0, 1):
        for lag in (1, 2):
            a, b = cut_to(near, axis, lag, True), cut_to(near, axis, lag, False)
            edge = np.abs(a - b) > np.minimum(cut_to(gap, axis, lag, True), cut_to(gap, axis, lag, False))
            top, low = np.where(edge, np.maximum(a, b), 0), np.where(edge, np.minimum(a, b), 9.0)
            for part in (slice(None, -lag), slice(lag, None)):
                index = (part, slice(None)) if axis == 0 else (slice(None), part)
                front[index] = np.maximum(front[index], top)
                behind[index] = np.minimum(behind[index], low)
    return front, behind


def spread(values, radius, op):
    return op(values, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * radius + 1,) * 2))


def normals(depth, fov):
    h, w = depth.shape
    focal = h / 2 / np.tan(np.radians(fov) / 2)
    u, v = np.meshgrid(np.arange(w) - w / 2 + 0.5, np.arange(h) - h / 2 + 0.5)
    points = np.stack([u / focal * depth, -v / focal * depth, -depth], -1).astype(np.float32)
    points = cv2.GaussianBlur(points, (0, 0), 1.6)
    normal = np.cross(np.gradient(points, axis=0), np.gradient(points, axis=1))
    normal *= np.sign(-(normal * points).sum(-1, keepdims=True) + 1e-12)
    normal /= np.linalg.norm(normal, axis=-1, keepdims=True) + 1e-9
    normal = cv2.GaussianBlur(normal.astype(np.float32), (0, 0), 1.2)
    return normal / (np.linalg.norm(normal, axis=-1, keepdims=True) + 1e-9)


def inpaint(lama, image, mask):
    x = torch.from_numpy(image[:, :, ::-1].copy()).permute(2, 0, 1)[None].float().cuda() / 255
    m = torch.from_numpy(mask.astype(np.float32))[None, None].cuda()
    pad = (0, -image.shape[1] % 8, 0, -image.shape[0] % 8)
    with torch.inference_mode():
        y = lama(F.pad(x, pad, mode='reflect'), F.pad(m, pad))
    y = y[0, :, :image.shape[0], :image.shape[1]].clamp(0, 1).permute(1, 2, 0).cpu().numpy()
    return (y[:, :, ::-1] * 255).round().astype(np.uint8)


def grow_back(crisp, solid):
    """Близость дальнего плана под предметом: тянем из ближайших видимых мест."""
    known = (~solid).astype(np.float32)
    back, weight = crisp * known, known.copy()
    for sigma in (3, 7, 15, 31, 63):
        b, k = cv2.GaussianBlur(back, (0, 0), sigma), cv2.GaussianBlur(weight, (0, 0), sigma)
        todo = (weight < 0.5) & (k > 0.02)
        back = np.where(todo, b / np.maximum(k, 1e-6), back)
        weight = np.where(todo, 1, weight)
    back = np.where(weight > 0, back, crisp)
    return np.where(solid, np.minimum(back, crisp), crisp)


def bake(name, variants, source, depths, target, lama, quality=58):
    image = read(source / f'{name}.jpeg')
    half = resize(image, HALF)
    data = np.load(depths / f'{name}.npz')
    fov = float(data['fov'])
    depth = cv2.resize(data['depth'].astype(np.float32), half.shape[1::-1], interpolation=cv2.INTER_LINEAR)
    depth = np.clip(depth, max(0.2, np.percentile(depth, 0.05)), np.percentile(depth, 99.5) * 1.02)
    lo, hi = float(1 / depth.max()), float(1 / depth.min())
    near = ((1 / depth - lo) / (hi - lo)).astype(np.float32)
    normal = normals(depth, fov)

    gap = max(0.008, GAP / (hi - lo))
    crisp = median_edges(near, gap)
    front, behind = steps(crisp, gap)

    # Дальний план у самого края предмета показывает нижний слой, а передний чуть вылезает за свой край:
    # так сетка не тянет за собой чужие пиксели.
    around = spread(front, MARGIN, cv2.dilate)
    cut = around - crisp > gap / 2
    top = np.where(cut, around, cv2.GaussianBlur(crisp, (0, 0), 0.8))

    # Спрятано за предметом, но камера может туда заглянуть: дорисовываем.
    solid = crisp - spread(behind, REACH, cv2.erode) > gap / 2
    solid = cv2.dilate(solid.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool) & ~cut
    back = grow_back(crisp, solid)
    back = np.where(solid | cut, cv2.GaussianBlur(back, (0, 0), 1.5), back)

    alpha = cv2.GaussianBlur(np.where(cut, 0, 255).astype(np.uint8), (0, 0), 0.7)
    packed = np.dstack([(normal * 0.5 + 0.5) * 255, alpha]).round().clip(0, 255).astype(np.uint8)
    Image.fromarray(packed, 'RGBA').save(target / f'{name}-n.webp', quality=82, alpha_quality=90, method=6, exact=True)

    at = lambda x: cv2.resize(x, GRID, interpolation=cv2.INTER_AREA)
    grid = np.dstack([at(top), at(back), np.zeros(GRID[::-1])])
    Image.fromarray((grid * 255).round().clip(0, 255).astype(np.uint8)).save(target / f'{name}-g.webp', lossless=True, method=6)

    # Там, где нижний слой никогда не виден, оставляем спокойный цвет: файл меньше.
    shown = cv2.dilate((solid | cut).astype(np.uint8), np.ones((15, 15), np.uint8)).astype(np.float32)
    shown = cv2.GaussianBlur(shown, (0, 0), 3)[..., None]
    sizes = {}
    for item in [name, *variants]:
        picture = image if item == name else read(source / f'{item}.jpeg')
        small = resize(picture, HALF)
        under = inpaint(lama, small, solid)
        under = (under * shown + cv2.GaussianBlur(small, (0, 0), 24) * (1 - shown)).round().astype(np.uint8)
        sizes[item] = [save(picture, target / f'{item}.avif', quality), save(small, target / f'{item}-s.avif', quality - 4),
                       save(under, target / f'{item}-f.avif', 46)]
    extra = [(target / f'{name}-{kind}.webp').stat().st_size // 1024 for kind in 'ng']
    print(name, 'fov', round(fov, 1), 'КБ', sizes, 'n/g', extra,
          'спрятано', round(float(solid.mean()), 3), 'край', round(float(cut.mean()), 3), flush=True)
    return {'w': image.shape[1], 'h': image.shape[0], 'fov': round(fov, 2), 'near': [round(lo, 5), round(hi, 5)]}


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    source, depths, target, table = map(Path, sys.argv[1:5])
    target.mkdir(parents=True, exist_ok=True)
    lama = torch.jit.load(hf_hub_download('okaris/simple-lama', 'big-lama.pt'), map_location='cuda').eval()
    for item in sys.argv[5:]:
        name, _, rest = item.partition('=')
        done = bake(name, [x for x in rest.split(',') if x], source, depths, target, lama)
        # Таблицу перечитываем каждый раз: сборщиков может быть запущено несколько.
        plates = json.loads(table.read_text(encoding='utf-8')) if table.exists() else {}
        plates[name] = done
        table.parent.mkdir(parents=True, exist_ok=True)
        table.write_text(json.dumps(dict(sorted(plates.items())), indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
