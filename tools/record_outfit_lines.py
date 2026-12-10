"""Record Aila's outfit reaction lines with her VoiceStudio voice and save them to assets/voice/.

Usage:
    python tools/record_outfit_lines.py            # records only the missing clips
    python tools/record_outfit_lines.py --force    # re-records all of them

The same list (file -> text) lives in src/outfitLines.js, which the app plays at random.
Keep both in sync when adding lines.
"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from server import synthesize  # noqa: E402

VOICE_DIR = ROOT / 'assets' / 'voice'

LINES = {
    # Bikini
    'outfit_bikini_1.wav': '¿U-un bikini? ¡No te quedes mirando tanto!',
    'outfit_bikini_2.wav': 'Solo me lo puse porque hace calor, ¿entendido?',
    'outfit_bikini_3.wav': 'No vamos a ir a la playa, ¿verdad? Entonces, ¿para qué es esto?',
    # Ropa interior
    'outfit_lingerie_1.wav': '¡¿Por qué tengo que estar en ropa interior?! Idiota…',
    'outfit_lingerie_2.wav': 'N-no es para ti, ¿ya? Es solo porque es cómoda.',
    'outfit_lingerie_3.wav': '¿Y mi chaqueta? Devuélvemela ahora mismo.',
    # Encaje
    'outfit_sheer_1.wav': 'Esto se transparenta demasiado… ¡no mires!',
    'outfit_sheer_2.wav': '¡Deja de sonreír así! Me muero de vergüenza…',
    'outfit_sheer_3.wav': '¿Quién eligió este encaje? Fuiste tú, ¿cierto?',
    # Cualquier outfit sexy
    'outfit_any_1.wav': 'Si le cuentas a alguien de esto, te las verás conmigo.',
    'outfit_any_2.wav': 'Bueno… ¿me queda bien? ¡No, no respondas!',
    'outfit_any_3.wav': 'Mira hacia otro lado un segundo, ¿sí?',
}


def main():
    force = '--force' in sys.argv
    VOICE_DIR.mkdir(parents=True, exist_ok=True)
    for name, text in LINES.items():
        out = VOICE_DIR / name
        if out.exists() and not force:
            print(f'ya existe  {name}')
            continue
        audio = synthesize(text)
        out.write_bytes(audio)
        print(f'grabado    {name}  ({len(audio) // 1024} KB)  "{text}"')


if __name__ == '__main__':
    main()
