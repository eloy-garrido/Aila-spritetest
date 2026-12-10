"""Build rig layers for Aila's alternate outfits.

Each outfit render (1530x2720, same pose and framing as sprite.png) is cut into:
  assets/outfit_<id>_body.png   torso + arms + legs (head and hair removed, the rig draws those live)
  assets/outfit_<id>_chest.png  bust region for the soft-body bounce (same mask as chest_soft.png)

Usage:
    python tools/build_outfits.py

Add new outfits to OUTFITS below (source file -> id) and re-run.
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / 'assets'

OUTFITS = {
    'bikini': 'aila bikini.png',
    'lingerie': 'ropa interior.png',
    'lingerie_sheer': 'ropa interior semi.png',
}

# Layers the rig draws in the body group (their area is taken from the outfit render)
BODY_LAYERS = ['body_core', 'chest_soft', 'cord_left', 'cord_right', 'jacket_tail_left',
               'jacket_tail_right', 'arm_left_base', 'arm_right_base', 'ribbon_left', 'ribbon_right',
               '02_body_base', '03_arm_left', '04_arm_right']
# Layers drawn live on top of / behind the body (removed from the outfit body so they can move)
HEAD_LAYERS = ['05_head_base', 'earring_cross', 'choker_cross', 'hair_crown', 'hair_bangs_center',
               'hair_side_left', 'hair_side_right', '06_front_hair', '07_accessories']
BACK_HAIR_LAYERS = ['hair_back_base', 'hair_back_left', 'hair_back_right', '01_back_hair']


def alpha(name):
    p = ASSETS / f'{name}.png'
    if not p.exists():
        return None
    return np.asarray(Image.open(p).convert('RGBA'))[..., 3] > 24


def union(names):
    m = None
    for n in names:
        a = alpha(n)
        if a is not None:
            m = a if m is None else (m | a)
    return m


def dilate(mask, px):
    img = Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(px * 2 + 1))
    return np.asarray(img) > 127


def drop_specks(rgba, min_px=4000):
    """Clear small leftover islands (loose hair tips cut off by the mask)."""
    from scipy import ndimage
    labels, n = ndimage.label(rgba[..., 3] > 24)
    if n == 0:
        return
    sizes = ndimage.sum(np.ones_like(labels), labels, range(1, n + 1))
    small = np.isin(labels, np.nonzero(sizes < min_px)[0] + 1)
    rgba[small, 3] = 0


def main():
    body = union(BODY_LAYERS)
    head = union(HEAD_LAYERS)
    back_hair = union(BACK_HAIR_LAYERS)
    # Pixels that are hair or head in the base rig and never body: the rig draws them live.
    # Where the base body sits under the head / hair (neck, shoulders) the outfit pixel is kept,
    # so a head tilt or hair swing never opens a hole.
    remove = (head | back_hair) & ~body
    remove = dilate(remove, 1)

    chest = alpha('chest_soft')

    for oid, src in OUTFITS.items():
        rgba = np.asarray(Image.open(ROOT / src).convert('RGBA')).copy()
        body_rgba = rgba.copy()
        body_rgba[remove, 3] = 0
        drop_specks(body_rgba)
        Image.fromarray(body_rgba).save(ASSETS / f'outfit_{oid}_body.png', optimize=True)
        if chest is not None:
            chest_rgba = rgba.copy()
            chest_rgba[~chest, 3] = 0
            Image.fromarray(chest_rgba).save(ASSETS / f'outfit_{oid}_chest.png', optimize=True)
        print(f'OK {oid}: {src}')


if __name__ == '__main__':
    main()
