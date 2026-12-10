"""Convert the rig's PNG layers in assets/ to WebP for faster web loading.

The PNGs stay as the editable source (other tools write them); the web app loads the .webp files.
Colour is lossy (quality 90, visually identical); alpha is kept lossless so layer edges and
masks line up exactly. Re-run after changing any PNG:

    python tools/build_webp.py          # only PNGs newer than their .webp
    python tools/build_webp.py --all    # everything
"""
import sys
from pathlib import Path

from PIL import Image

ASSETS = Path(__file__).resolve().parent.parent / 'assets'
QUALITY = 90


def main():
    force = '--all' in sys.argv
    before = after = 0
    for png in sorted(ASSETS.glob('*.png')):
        webp = png.with_suffix('.webp')
        if not force and webp.exists() and webp.stat().st_mtime >= png.stat().st_mtime:
            before += png.stat().st_size
            after += webp.stat().st_size
            continue
        with Image.open(png) as im:
            im = im.convert('RGBA')
            im.save(webp, 'WEBP', quality=QUALITY, alpha_quality=100, method=6)
        b, a = png.stat().st_size, webp.stat().st_size
        before += b
        after += a
        print(f'{png.name:40s} {b / 1e6:6.2f} MB -> {a / 1e6:6.2f} MB')
    print(f'\nTotal: {before / 1e6:.1f} MB -> {after / 1e6:.1f} MB')


if __name__ == '__main__':
    main()
