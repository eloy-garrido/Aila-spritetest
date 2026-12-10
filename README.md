# Aila 2.5D — Asistente Virtual Interactiva

Aplicación web modular en **HTML5 Canvas 2D + ES Modules** que anima capas PNG transparentes alineadas (`1530x2720`) estilo Live2D / VTuber a 60 FPS.

## Ejecución local (sin errores de CORS)

```bash
python server.py
```

Luego abre `http://127.0.0.1:8080` en tu navegador (o `http://127.0.0.1:8080/?overlay=1` para modo transparente tipo widget/OBS).

## Controles

- **Tecla `H`**: Mostrar / ocultar el panel de calibración y rigging.
- **Hablar / Probar Voz**: Simula habla con patrón de sílabas y globo de diálogo.
- **Micrófono**: Activa lip-sync en tiempo real usando `Web Audio API` (`AnalyserNode`).
- **Cursor de mano** (`src/handCursor.js`): al pasar sobre Aila (cabeza, mejillas, mariposa, cuerpo) aparece la mano de arrastre del sistema (`grab`); al mantener el clic se cierra (`grabbing`). Fuera de ella, flecha normal.
- **Outfits (Tecla `O` / botón 👗)**: Chaqueta, Bikini, Ropa interior y Encaje, con fundido y destellos. Con los outfits sexys se queda sonrojada todo el rato, hace gestos nerviosos y dice una frase grabada distinta cada vez (`src/outfitLines.js`; para grabar más: añádelas también en `tools/record_outfit_lines.py` y ejecútalo con VoiceStudio encendido). También desde el panel (sección *Outfit*) o por consola: `ailaRig.setOutfit('bikini')`. Para añadir otro outfit: render alineado `1530x2720` con la misma pose → agrégalo a `OUTFITS` en `tools/build_outfits.py` y en `src/config.js`, y ejecuta `python tools/build_outfits.py`.
- **Editar Pivotes**: Permite arrastrar los puntos de rotación de cabeza y brazos directamente sobre el lienzo y exportar la configuración en JSON.

## Capas en `/assets/`

Todas las capas están alineadas a `1530x2720` RGBA con soporte de fallback procedural para capas opcionales (`07_accessories.png`, `eyes_half.png`, `eyes_closed.png`, `eyebrows.png`, `mouth_half.png`, `mouth_open.png`).
