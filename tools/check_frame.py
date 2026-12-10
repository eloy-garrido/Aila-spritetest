"""Check that a generated Aila frame is usable by the rig.

Usage:
    python tools/check_frame.py "<new image>" "<reference image>" [--mode body|eyes|face]

--mode body (default): transition frames. Head and legs must match the reference
                       (only arms / jacket / collar may change).
--mode face:           level-3 face (default pose). Body, arms and legs (from the neck down) must
                       match the reference, and the face must actually change.
--mode eyes:           level-3 eye variants. Everything except the eyes must match
                       the reference, and the eyes must actually change.

Exit code 0 = PASS, 1 = FAIL.
"""
import sys

import numpy as np
from PIL import Image

W, H = 1530, 2720
# Regions in model pixels: (y0, y1, x0, x1)
HEAD = (150, 640, 520, 1050)   # hair + upper face (above the collar)
LEGS = (2000, 2700, 300, 1200)
EYES = (468, 632, 580, 980)
FACE = (420, 700, 600, 980)    # eyes, blush, mouth
BODY = (780, 2700, 250, 1300)  # from the neck down: torso, arms, legs
MAX_DIFF = 6.0   # mean per-pixel difference allowed in regions that must not change
MIN_EYE_CHANGE = 8.0


def flat(img):
    bg = Image.new('RGBA', img.size, (255, 255, 255, 255))
    bg.alpha_composite(img)
    return np.asarray(bg.convert('RGB'), dtype=np.int16)


def region_diff(a, b, r):
    y0, y1, x0, x1 = r
    return float(np.abs(a[y0:y1, x0:x1] - b[y0:y1, x0:x1]).max(2).mean())


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    mode = sys.argv[sys.argv.index('--mode') + 1] if '--mode' in sys.argv else 'body'
    if len(args) < 2:
        print(__doc__)
        return 1
    new_img = Image.open(args[0])
    ref_img = Image.open(args[1])
    ok = True

    print(f'Archivo: {args[0]}')
    print(f'  tamaño {new_img.size}, modo {new_img.mode}')
    if new_img.size != (W, H):
        print(f'  FAIL tamaño: debe ser {W}x{H}')
        ok = False
    if new_img.mode != 'RGBA':
        print('  FAIL sin canal alfa: el fondo debe ser transparente (PNG RGBA)')
        ok = False
    else:
        alpha = np.asarray(new_img)[..., 3]
        transparent = (alpha == 0).mean() * 100
        print(f'  fondo transparente: {transparent:.1f}% de los píxeles')
        if transparent < 30:
            print('  FAIL el fondo no parece transparente (se espera ~40-50%)')
            ok = False
    if not ok:
        print('RESULTADO: FAIL')
        return 1

    a = flat(new_img.convert('RGBA'))
    b = flat(ref_img.convert('RGBA'))
    if mode == 'body':
        for name, r in (('cabeza', HEAD), ('piernas', LEGS)):
            d = region_diff(a, b, r)
            status = 'ok' if d <= MAX_DIFF else 'FAIL (se movió o cambió)'
            print(f'  diferencia {name}: {d:.2f} -> {status}')
            ok &= d <= MAX_DIFF
    elif mode == 'face':
        body = region_diff(a, b, BODY)
        face = region_diff(a, b, FACE)
        print(f'  diferencia cuerpo/brazos/piernas: {body:.2f} -> {"ok" if body <= MAX_DIFF else "FAIL (cambió la pose o el cuerpo)"}')
        print(f'  cambio en la cara: {face:.2f} -> {"ok" if face >= MIN_EYE_CHANGE else "FAIL (la cara casi no cambió)"}')
        ok &= body <= MAX_DIFF and face >= MIN_EYE_CHANGE
    else:
        mask = np.ones((H, W), bool)
        y0, y1, x0, x1 = EYES
        mask[y0:y1, x0:x1] = False
        rest = float(np.abs(a - b).max(2)[mask].mean())
        eyes = region_diff(a, b, EYES)
        print(f'  diferencia fuera de los ojos: {rest:.2f} -> {"ok" if rest <= MAX_DIFF else "FAIL (cambió algo más que los ojos)"}')
        print(f'  cambio en los ojos: {eyes:.2f} -> {"ok" if eyes >= MIN_EYE_CHANGE else "FAIL (los ojos casi no cambiaron)"}')
        ok &= rest <= MAX_DIFF and eyes >= MIN_EYE_CHANGE

    print('RESULTADO: ' + ('PASS' if ok else 'FAIL'))
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
