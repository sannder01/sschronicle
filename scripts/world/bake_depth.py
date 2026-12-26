"""Глубина нарисованной комнаты.

Берёт картинку и считает для каждого пикселя расстояние до него и угол обзора «камеры».
Модели: Depth Anything 3 (код и веса DA3MONO-LARGE и DA3-BASE под Apache-2.0).

    python bake_depth.py <папка с картинками> <папка для глубины> [имя ...]

Нужны torch с CUDA, safetensors, omegaconf, addict, opencv и исходники Depth-Anything-3 в PYTHONPATH.
"""
import sys
import time
from pathlib import Path

import cv2
import numpy as np
import torch
from huggingface_hub import hf_hub_download
from safetensors.torch import load_file

from depth_anything_3.cfg import create_object, load_config
from depth_anything_3.registry import MODEL_REGISTRY

MEAN = torch.tensor([0.485, 0.456, 0.406]).view(3, 1, 1)
STD = torch.tensor([0.229, 0.224, 0.225]).view(3, 1, 1)


def load(preset, repo):
    net = create_object(load_config(MODEL_REGISTRY[preset]))
    state = load_file(hf_hub_download(repo, 'model.safetensors'))
    state = {key.removeprefix('model.'): value for key, value in state.items()}
    missing, extra = net.load_state_dict(state, strict=False)
    print(preset, 'missing', len(missing), 'extra', len(extra), flush=True)
    return net.eval().cuda()


def tensor(image, width):
    height = round(image.shape[0] / image.shape[1] * width / 14) * 14
    small = cv2.resize(image, (width, height), interpolation=cv2.INTER_AREA)
    rgb = torch.from_numpy(small[:, :, ::-1].copy()).permute(2, 0, 1).float() / 255
    return ((rgb - MEAN) / STD)[None, None].cuda()


@torch.inference_mode()
def main(source, target, names):
    source, target = Path(source), Path(target)
    target.mkdir(parents=True, exist_ok=True)
    names = names or sorted(path.stem for path in source.glob('*.jpeg'))
    images = {name: cv2.imread(str(source / f'{name}.jpeg')) for name in names}

    camera = load('da3-base', 'depth-anything/DA3-BASE')
    view = {}
    for name, image in images.items():
        out = camera(tensor(image, 504))
        k = out['intrinsics'].reshape(3, 3).float().cpu().numpy()
        height = tensor(image, 504).shape[-2]
        view[name] = float(np.degrees(2 * np.arctan(height / 2 / k[1, 1])))
    del camera
    torch.cuda.empty_cache()

    mono = load('da3mono-large', 'depth-anything/DA3MONO-LARGE')
    for name, image in images.items():
        started = time.time()
        with torch.autocast('cuda', dtype=torch.float16):
            coarse = mono(tensor(image, 504))
            fine = mono(tensor(image, 1204))
        low = coarse['depth'].squeeze().float()
        high = fine['depth'].squeeze().float()
        # Крупный размер даёт чёткие края, мелкий честнее держит общую форму: берём общую форму у мелкого.
        size = high.shape
        low_up = torch.nn.functional.interpolate(low[None, None], size=size, mode='bilinear', align_corners=False)[0, 0]

        def blur(x, k=61):
            x = torch.nn.functional.pad(x[None, None], (k // 2,) * 4, mode='replicate')
            return torch.nn.functional.avg_pool2d(x, k, 1)[0, 0]

        depth = high.log() - blur(high.log()) + blur(low_up.log())
        sky = fine['sky'].squeeze().float() if 'sky' in fine else torch.zeros_like(high)
        np.savez_compressed(
            target / f'{name}.npz',
            depth=depth.exp().cpu().numpy().astype(np.float32),
            high=high.cpu().numpy().astype(np.float32),
            low=low.cpu().numpy().astype(np.float32),
            sky=sky.cpu().numpy().astype(np.float16),
            fov=np.float32(view[name]),
        )
        print(name, 'fov', round(view[name], 1), 'depth', round(float(high.min()), 2), round(float(high.max()), 2),
              'sky', round(float((sky > 0.3).float().mean()), 3), f'{time.time() - started:.1f}s', flush=True)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], sys.argv[3:])
