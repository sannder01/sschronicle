# Картинки нового мира: как собрать заново

Здесь скрипты, которые готовят картинки комнат для сайта. Как и чем рисуем: `docs/world-progress.md`, раздел 4.

Исходники и модели держим вне репозитория, они большие. На компьютере хозяина это `~/Tools/world-art`: `raw/` рисунки, `depth/` глубина, `src/` исходники моделей, `.venv/` Python.

## Инструменты

- Python 3.11, `torch` с CUDA, `torchvision`, `opencv-python`, `scipy`, `safetensors`, `huggingface_hub`, `einops`, `omegaconf`, `addict`, `pillow-avif-plugin`.
- [Depth Anything 3](https://github.com/ByteDance-Seed/Depth-Anything-3), код Apache-2.0, папку `src` добавить в `PYTHONPATH`. Веса `DA3MONO-LARGE` и `DA3-BASE` тоже Apache-2.0. Веса `DA3-LARGE` и `DA3-GIANT` не брать: они только для некоммерческого использования.

## Порядок

```bash
python scripts/world/bake_depth.py ~/Tools/world-art/raw ~/Tools/world-art/depth home_day
```

## Что ещё здесь лежит

`kit.py` и `fetch_assets.py` остались от первой попытки собрать комнаты в Blender. Сейчас они не нужны, запускать их не надо.
