"""Готовит раскрытую книгу дневника: убирает с бумаги лишние царапины и вырезает левую и правую страницу,
ими обтянут лист, который переворачивается. Запускать после paint_props.py.

    python cut_book.py <папка с листами> <public/world/props>
"""
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

from paint_props import cut, pieces

SPINE = 528
WIDE = 458
# края страниц на картинке книги 1057x668, обход по часовой стрелке
RIGHT = [(529, 52), (540, 38), (560, 26), (590, 14), (620, 7), (660, 4), (700, 4), (745, 7), (790, 13), (840, 17), (900, 18), (957, 13),
         (962, 60), (968, 200), (975, 360), (982, 500), (986, 576), (930, 580), (880, 578), (820, 571), (760, 566), (690, 566), (630, 569), (590, 577), (560, 589), (538, 602), (529, 607)]


def outline(w, h, side, grow=0):
    k = w / 1057
    points = np.array([((x if side == 'right' else 2 * SPINE - x) * k, y * k) for x, y in RIGHT])
    mask = np.zeros((h * 4, w * 4), np.uint8)
    cv2.fillPoly(mask, [(points * 4).round().astype(np.int32)], 255, cv2.LINE_AA)
    mask = cv2.resize(mask, (w, h), interpolation=cv2.INTER_AREA)
    if grow:
        mask = cv2.erode(mask, np.ones((grow, grow), np.uint8))
    return cv2.GaussianBlur(mask, (0, 0), 0.6)


def main():
    raw, folder = Path(sys.argv[1]), Path(sys.argv[2])
    sheet = np.array(Image.open(raw / 'book-open.png').convert('RGB'))
    book = pieces(cut(sheet, False), 1)[0]
    h, w = book.shape[:2]
    k = w / 1057
    # тонкие тёмные царапины на бумаге мешают читать: их закрывает цвет бумаги вокруг
    size = round(13 * k) | 1
    clean = cv2.morphologyEx(book[..., :3], cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (size, size)))
    clean = cv2.GaussianBlur(clean, (0, 0), 2 * k)
    dark = (clean.astype(int).sum(axis=2) - book[..., :3].astype(int).sum(axis=2) > 46).astype(np.uint8) * 255
    dark = cv2.GaussianBlur(cv2.dilate(dark, np.ones((5, 5), np.uint8)), (0, 0), 1.2 * k)
    inner = np.maximum(outline(w, h, 'left', round(9 * k)), outline(w, h, 'right', round(9 * k)))
    a = (np.minimum(dark, inner).astype(np.float32) / 255)[..., None]
    book[..., :3] = (book[..., :3] * (1 - a) + clean * a).round().astype(np.uint8)
    # чуть темнее и теплее, чем рисует модель: книга лежит при свече
    rgb = book[..., :3].astype(np.float32) / 255
    old = rgb @ np.array([[.393, .349, .272], [.769, .686, .534], [.189, .168, .131]], np.float32)
    rgb = rgb * .84 + old * .16
    grey = (rgb @ np.array([.213, .715, .072], np.float32))[..., None]
    book[..., :3] = (np.clip((grey + (rgb - grey) * 1.1) * .96, 0, 1) * 255).round().astype(np.uint8)
    Image.fromarray(book, 'RGBA').save(folder / 'book-open.webp', quality=90, alpha_quality=95, method=6)
    for side in ('left', 'right'):
        page = book.copy()
        page[..., 3] = np.minimum(page[..., 3], outline(w, h, side))
        x0 = round((SPINE if side == 'right' else SPINE - WIDE) * k)
        page = page[:, x0:x0 + round(WIDE * k)]
        Image.fromarray(page, 'RGBA').save(folder / f'leaf-{side}.webp', quality=90, alpha_quality=95, method=6)
        print(side, page.shape)


if __name__ == '__main__':
    main()
