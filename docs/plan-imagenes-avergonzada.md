# Plan: imágenes del nivel 3 de "Aila avergonzada" (solo cara)

Este documento es para el agente que va a **generar las imágenes**. La integración en el código la hace otra sesión; **no toques `assets/` ni `src/`**.

## Qué cambió

Se descartó animar los brazos (las imágenes `t0`–`t4` y `nivel 3 experimental` cambian la pose y **no se usan como base**). El nivel 3 será **la misma pose por defecto del modelo**, solo con otra cara, vapor y marquitas de nervios. Así se superpone sobre el rig sin saltos.

## Imágenes base válidas (pose por defecto)

Solo estas dos tienen el cuerpo, los brazos y la chaqueta del modelo original:

| Archivo | Qué es |
|---|---|
| `aila avergonzada.webp` | Nivel 1 |
| `aila avergonzada nivel2.png` | Nivel 2 — **esta es la imagen que se edita** |

**No adjuntes** `t0`, `t1`, `t1b`, `t2`, `t3`, `t3b`, `t4` ni `nivel 3 experimental`: tienen los brazos movidos y Gemini copiaría esa pose.

## Reglas técnicas (obligatorias)

1. **Lienzo:** 1530×2720 px, PNG **RGBA con fondo transparente** (~45% de píxeles transparentes).
2. **Encuadre y pose idénticos** al nivel 2: misma posición, escala, brazos, manos, chaqueta, choker, aretes, cintura, piernas.
3. **Solo cambia** la cara (ojos, cejas, rubor, lágrimas, sudor, boca) y se agregan el vapor y las marquitas alrededor de la cabeza.
4. **Adorno del pelo: la flor morada** (no mariposa). Debe quedar igual.
5. **Fondo transparente, nunca blanco ni cuadriculado dibujado.** Si sale así, quita el fondo con cuidado de **no borrar el vapor ni las marquitas** (son claros). Avísalo en el reporte.
6. Mismo estilo anime, iluminación y grosor de línea.

## Si Gemini rechaza

1. Chat nuevo (tras un rechazo el chat queda más estricto).
2. No agregues palabras sobre el cuerpo o la ropa; los prompts solo hablan de la cara.
3. Si sigue rechazando, adjunta solo la parte de arriba (cabeza a cintura, y = 0–1700 px), cambia "Edit this exact image" por "Edit this exact image (upper body crop)" y guarda con `- RECORTE` al final del nombre; la otra sesión la alinea.
4. Si nada funciona, sáltala y anótalo.

## Imágenes a generar

### 1. `aila avergonzada nivel 3 cara.png` · ALTA
- **Adjuntar:** solo `aila avergonzada nivel2.png`
```
Edit this exact image. Keep the character, pose, arms, hands, jacket, clothes, hair, purple flower hair ornament, framing, size and position exactly the same, pixel for pixel. Only change the face: make her extremely flustered — swirly spiral purple eyes, a much stronger red blush across the cheeks and nose, small tears at the corners of the eyes, a couple of sweat drops on the forehead, and a small wavy embarrassed mouth. Add small cartoon flustered curved lines floating beside the top of her head, and soft white steam puffs coming out from both sides of her head near the ears, drifting outward. Same anime art style, line weight and colors. Transparent background, no background at all, NOT white, NOT a checkerboard pattern.
```

### 2. `aila avergonzada nivel 3 cara ojos entrecerrados.png` · ALTA
- **Adjuntar:** solo `aila avergonzada nivel 3 cara.png` (la que generaste en el paso 1)
```
Edit this exact image. Keep everything exactly the same, pixel for pixel — pose, arms, hair, flower ornament, blush, tears, sweat, steam, flustered lines and mouth. Only change the eyes: half-closed, eyelids covering the top half of the swirly eyes. Transparent background, no background at all, NOT white, NOT a checkerboard pattern.
```

### 3. `aila avergonzada nivel 3 cara ojos cerrados.png` · ALTA
- **Adjuntar:** solo `aila avergonzada nivel 3 cara ojos entrecerrados.png` (la del paso 2)
```
Edit this exact image. Keep everything exactly the same, pixel for pixel. Only change the eyes: fully closed, squeezed shut, with the tears still at the corners. Transparent background, no background at all, NOT white, NOT a checkerboard pattern.
```

### 4. `aila avergonzada nivel 3 cara mira al espectador.png` · MEDIA
- **Adjuntar:** solo `aila avergonzada nivel 3 cara.png` (la del paso 1)
```
Edit this exact image. Keep everything exactly the same, pixel for pixel. Only change the eyes: normal (not spiral) teary purple eyes looking straight at the viewer. Transparent background, no background at all, NOT white, NOT a checkerboard pattern.
```

## Verificación (obligatoria)

```powershell
python tools/check_frame.py "aila avergonzada nivel 3 cara.png" "aila avergonzada nivel2.png" --mode face
```
Comprueba que el cuerpo y los brazos no se movieron y que la cara sí cambió.

Para las imágenes 2–4, contra `aila avergonzada nivel 3 cara.png`:
```powershell
python tools/check_frame.py "<imagen nueva>" "aila avergonzada nivel 3 cara.png" --mode eyes
```

Solo se entrega con `RESULTADO: PASS`. Si falla por poco (diferencias de 6 a 10) tras varios intentos, guárdala con `- REVISAR` al final del nombre y anótalo.

Además, ponlas lado a lado con el nivel 2 y confirma a ojo que la flor, el pelo y los brazos son los mismos.

## Reporte al terminar

- Cada archivo guardado con el resultado de `check_frame.py` (PASS / FAIL y números).
- Los marcados `- REVISAR` y por qué.
- Los que no se pudieron generar.
- Si alguno quedó con fondo blanco o se tuvo que recortar el fondo.

No modifiques ni borres imágenes existentes, ni nada en `assets/` o `src/`.
