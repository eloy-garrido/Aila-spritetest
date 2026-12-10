> **DESCARTADO.** Este plan (animación de brazos t0–t4) ya no se usa. El plan vigente es `plan-imagenes-avergonzada.md`.

# Plan: imágenes para la animación "Aila avergonzada"

Este documento es para el agente que va a **generar las imágenes**. La integración en el código la hace otra sesión después; **no toques `assets/` ni `src/`**.

## Contexto

Aila es un personaje 2.5D animado en Canvas (`F:\Aila`). Tiene 3 niveles de vergüenza:

| Nivel | Cómo se ve | Cómo se anima |
|---|---|---|
| 1 | Rubor, lágrimas leves | Capas sobre la cara del rig (ya hecho) |
| 2 | Más rubor, ojos llorosos | Capas sobre la cara del rig (ya hecho) |
| 3 | Se tapa la boca subiendo el cuello de la chaqueta | Imagen completa fija |

El paso del nivel 2 al 3 es una **secuencia de cuadros completos** (animación limitada, estilo anime): cada cuadro se muestra ~80–90 ms y se corta al siguiente. Para salir, se usa la misma secuencia al revés. Mientras más cuadros intermedios haya y más parejos sean los saltos entre ellos, más fluido se ve.

## Lo que ya existe (en `F:\Aila`)

| Orden | Archivo | Qué muestra |
|---|---|---|
| 0 | `aila avergonzada nivel2.png` | Nivel 2: mano izquierda en la cadera, mano derecha en el hombro, chaqueta caída en los brazos |
| 1 | `aila avergonzada t1 - mano sale de la cadera.png` | La mano izquierda sube a la altura del estómago |
| 2 | `aila avergonzada t2 - agarra la chaqueta.png` | Ambas manos toman los bordes de la chaqueta a la altura del pecho |
| 3 | **falta** | La chaqueta sube a los hombros |
| 4 | `aila avergonzada t4 - agarra el cuello.png` | Chaqueta puesta, manos sostienen el cuello bajo el mentón (brazos ya idénticos al nivel 3) |
| 5 | `aila avergonzada nivel 3 experimental.png` | Nivel 3: el cuello tapa la boca, vapor y marcas de nervios |

## Reglas técnicas (obligatorias para todas las imágenes)

1. **Lienzo:** 1530×2720 px, PNG **RGBA con fondo transparente** (como las imágenes existentes, ~45% de píxeles transparentes).
2. **Encuadre idéntico:** misma posición, misma escala y mismo tamaño del personaje que la imagen de referencia. El rig superpone y corta entre imágenes: si el personaje se mueve aunque sea un poco, se nota un salto.
3. **Qué puede cambiar:** solo lo que indica cada prompt (normalmente brazos, manos, chaqueta y cuello). **Cabeza, pelo, flor, cara, choker, aretes, cintura para abajo, shorts, cinturón, liga y medias deben quedar iguales.**
4. **Estilo:** el mismo estilo de ilustración anime, la misma iluminación y el mismo grosor de línea.
5. **Fondo: transparente, nunca blanco.** Todos los prompts piden "transparent background (no background at all, NOT white, NOT a checkerboard pattern)". Gemini a veces igual devuelve fondo blanco o un **cuadriculado gris/blanco dibujado** que parece transparencia pero no lo es: el script lo detecta, porque mide el canal alfa real. Si eso pasa, quita el fondo con una herramienta de eliminación de fondo y deja bordes limpios, sin halo blanco. Nunca entregues una imagen con fondo blanco o cuadriculado sin avisarlo en el reporte.
6. **Cuidado con las zonas claras al quitar el fondo:** la herramienta no debe borrar el vapor ni las marcas de nervios del nivel 3, ni el brillo de la piel.

## Cómo generar cada cuadro

- Usa **edición de imagen** (Gemini, con la cuenta del usuario), no generación desde cero.
- **Adjunta primero la imagen a editar** y después la de referencia, si el cuadro la tiene. El prompt habla de "FIRST image" y "SECOND image" en ese orden.
- Edita siempre **a partir del cuadro vecino ya existente**, como indica cada ficha. Así el resultado sale más consistente.
- Genera **3–4 variantes** de cada cuadro y quédate con la que mejor conserve cabeza, piernas y encuadre, y cuya pose quede justo "a mitad de camino" entre sus vecinos.
- Revisa que las manos tengan 5 dedos y que las mangas, cordones y cintas moradas se vean coherentes con los cuadros vecinos.

## Si Gemini rechaza un prompt ("no puedo por mis lineamientos")

El traje tiene escote y el filtro a veces malinterpreta los gestos con la ropa. En orden:
1. **Chat nuevo.** Después de un rechazo, el mismo chat queda más estricto.
2. **Redacción neutral.** Los prompts ya están escritos así ("putting her jacket on properly to cover up"). No agregues palabras como *shy*, *tense*, *pulling*, *body language* ni descripciones del cuerpo.
3. **Recorte.** Adjunta solo la parte superior (de la cabeza a la cintura, aprox. y = 0–1700 px) de las imágenes, y en el prompt cambia "full body" por "upper body, same crop". Guarda el resultado con `- RECORTE` al final del nombre y **no** lo pases por `check_frame.py`: la otra sesión lo pegará y alineará en el lienzo completo.
4. **Sin segunda imagen.** Adjunta solo la imagen a editar; la descripción del prompt basta.
5. Si nada funciona, sáltate esa imagen y anótala en el reporte.

## Verificación (obligatoria)

Hay un script que comprueba tamaño, transparencia y que no se haya movido lo que no debe:

```powershell
python tools/check_frame.py "<imagen nueva>" "aila avergonzada nivel2.png"
```

- Cuadros de transición (`t0`–`t3`): compara contra `aila avergonzada nivel2.png` (modo por defecto). Revisa cabeza y piernas.
- Variantes del nivel 3 (ojos): compara contra `aila avergonzada nivel 3 experimental.png` con `--mode eyes`. Revisa que solo cambien los ojos.

Solo se entrega una imagen si el resultado es `RESULTADO: PASS`. Si falla, genera otra variante. Si después de varios intentos sigue fallando por poco (diferencias de 6 a 10), guárdala igual, agrega `- REVISAR` al final del nombre y anótalo en el reporte.

Además del script, **revísalas visualmente en secuencia**: ponlas una al lado de la otra en orden (0 → 5) y comprueba que cada salto sea parejo y que ningún cuadro "retroceda".

---

## Imágenes a generar

Prioridades:
- **ALTA:** lo que más se nota.
- **MEDIA:** mejora clara.
- **BAJA:** pulido extra.

Hazlas en el orden de la lista.

### 1. `t3` — la chaqueta sube a los hombros · ALTA
Es el salto más grande que queda: entre t2 y t4 la chaqueta pasa de caída a puesta de un tirón.

- **Adjuntar:** 1° `aila avergonzada t2 - agarra la chaqueta.png` (se edita) · 2° `aila avergonzada t4 - agarra el cuello.png` (referencia)
- **Guardar como:** `aila avergonzada t3 - sube la chaqueta.png`
- **Verificar contra:** `aila avergonzada nivel2.png`

```
Edit the FIRST image. Keep the exact same canvas size, framing, character position, scale and art style. Keep the head, face, hair, flower hairpin, choker, earrings, legs, shorts, belt and stockings identical.

Animation in-between frame: the girl is putting her jacket on properly to cover up. This frame is halfway between the FIRST image and the SECOND image. Both hands hold the front edges of the black jacket at collarbone height, lifting it onto her shoulders. The jacket sleeves are halfway up her arms, almost on the shoulders. The jacket collar is still below the choker.

Same anime illustration style, same lighting and line weight, transparent background (no background at all, NOT white, NOT a checkerboard pattern), PNG with alpha, full body, no new objects, no text.
```

### 2. `n3 ojos cerrados` — parpadeo del nivel 3 · ALTA
El nivel 3 se mantiene varios segundos y, sin esta imagen, no parpadea.

- **Adjuntar:** solo `aila avergonzada nivel 3 experimental.png`
- **Guardar como:** `aila avergonzada nivel 3 ojos cerrados.png`
- **Verificar contra:** `aila avergonzada nivel 3 experimental.png` con `--mode eyes`

```
Edit this image. Change ONLY the eyes: both eyes gently closed (curved closed eyelids with lashes), keeping the same tears, blush and eyebrows. Everything else must stay identical: same canvas, framing, pose, hands, jacket collar, steam, flustered marks and hair.

Same anime illustration style, transparent background (no background at all, NOT white, NOT a checkerboard pattern), PNG with alpha, no text.
```

### 3. `n3 ojos entrecerrados` — parpadeo más suave · MEDIA
Es el cuadro intermedio del parpadeo (abierto → entrecerrado → cerrado).

- **Adjuntar:** solo `aila avergonzada nivel 3 experimental.png`
- **Guardar como:** `aila avergonzada nivel 3 ojos entrecerrados.png`
- **Verificar contra:** `aila avergonzada nivel 3 experimental.png` con `--mode eyes`

```
Edit this image. Change ONLY the eyes: both eyes half-closed (upper eyelids lowered to cover the top half of the irises), same tears, blush and eyebrows. Everything else must stay identical: same canvas, framing, pose, hands, jacket collar, steam, flustered marks and hair.

Same anime illustration style, transparent background (no background at all, NOT white, NOT a checkerboard pattern), PNG with alpha, no text.
```

### 4. `n3 mira al espectador` — variación mientras se esconde · MEDIA
Mientras está tapada, de vez en cuando mira de reojo al espectador y vuelve a apartar la mirada. Da vida a la pose fija.

- **Adjuntar:** solo `aila avergonzada nivel 3 experimental.png`
- **Guardar como:** `aila avergonzada nivel 3 mira al espectador.png`
- **Verificar contra:** `aila avergonzada nivel 3 experimental.png` con `--mode eyes`

```
Edit this image. Change ONLY the eyes: the irises look straight at the viewer (peeking over the jacket collar), eyes slightly wider and teary. Same eyebrows, blush and tears. Everything else must stay identical: same canvas, framing, pose, hands, jacket collar, steam, flustered marks and hair.

Same anime illustration style, transparent background (no background at all, NOT white, NOT a checkerboard pattern), PNG with alpha, no text.
```

### 5. `t0` — anticipación · BAJA
Es un pequeño encogimiento antes de que la mano deje la cadera y hace que el gesto arranque con más naturalidad. El salto entre el nivel 2 y t1 ya es chico, así que es solo pulido.

- **Adjuntar:** 1° `aila avergonzada nivel2.png` (se edita) · 2° `aila avergonzada t1 - mano sale de la cadera.png` (referencia)
- **Guardar como:** `aila avergonzada t0 - anticipacion.png`
- **Verificar contra:** `aila avergonzada nivel2.png`

```
Edit the FIRST image. Keep the exact same canvas size, framing, character position, scale and art style. Do NOT change the head, face, hair, legs, shorts, belt or stockings.

Anticipation frame just before the SECOND image: the shoulders rise slightly, the left hand lifts just off the hip (fingers still near the waist), the right hand on the shoulder grips a little tighter. The jacket stays as in the first image.

Same anime illustration style, same lighting and line weight, transparent background (no background at all, NOT white, NOT a checkerboard pattern), PNG with alpha, full body, no new objects, no text.
```

---

## Resultado esperado

Al terminar, en `F:\Aila` deberían estar (más las existentes):

- `aila avergonzada t3 - sube la chaqueta.png`
- `aila avergonzada nivel 3 ojos cerrados.png`
- `aila avergonzada nivel 3 ojos entrecerrados.png`
- `aila avergonzada nivel 3 mira al espectador.png`
- `aila avergonzada t0 - anticipacion.png`

Secuencia final de entrada al nivel 3 (siete imágenes contando el nivel 2):
`nivel2 → t0 → t1 → t2 → t3 → t4 → nivel 3`

**No hace falta un cuadro entre t4 y el nivel 3:** los brazos son idénticos y solo cambian el cuello y la cara, así que el rig hace un fundido suave entre ambas.

## Reporte al terminar

Entrega una lista breve con:
- cada archivo guardado y el resultado de `check_frame.py` (PASS / FAIL con sus números),
- los que quedaron marcados `- REVISAR` y por qué,
- cualquier imagen que no se pudo generar,
- si alguna quedó con fondo blanco.

No modifiques ni borres las imágenes existentes, ni nada en `assets/` o `src/`.

---

## Ronda 2: cuadros extra para los saltos grandes

Medición del cambio entre cuadros vecinos (zona de torso y brazos): t1 → t2 cambia ~20% y t3 → t4 ~23%. Los demás pasos cambian 11–12% o menos. Estos dos cuadros parten esos saltos a la mitad.

**Importante:** Gemini tiende a devolver la primera imagen casi sin cambios cuando se le pide "a mitad de camino". Por eso los prompts describen posiciones concretas. Rechaza cualquier resultado que se vea igual a la imagen adjunta.

### 6. `t1b` — las manos suben al pecho · ALTA
- **Adjuntar:** 1° `aila avergonzada t1 - mano sale de la cadera.png` (se edita) · 2° `aila avergonzada t2 - agarra la chaqueta.png` (referencia)
- **Guardar como:** `aila avergonzada t1b - manos suben al pecho.png`
- **Verificar contra:** `aila avergonzada nivel2.png`

```
Change this image (the FIRST one): move both hands to new positions. The left hand moves up from the stomach to the lower ribs, reaching toward the front edge of the black jacket. The right hand leaves the shoulder and moves down and inward toward the front edge of the jacket at upper-chest height. The hands are clearly in a different position than in the first image, on their way to the pose in the SECOND image. The jacket itself stays as in the first image.

Keep the head, face, hair, flower hairpin, choker, earrings, legs, shorts, belt and stockings identical. Same canvas size, framing, position and scale.

Same anime illustration style and line weight, transparent background (no background at all, NOT white, NOT a checkerboard pattern), full body, no text.
```

### 7. `t3b` — las manos suben al cuello · ALTA
- **Adjuntar:** 1° `aila avergonzada t3 - sube la chaqueta.png` (se edita) · 2° `aila avergonzada t4 - agarra el cuello.png` (referencia)
- **Guardar como:** `aila avergonzada t3b - manos suben al cuello.png`
- **Verificar contra:** `aila avergonzada nivel2.png`

```
Change this image (the FIRST one): the black jacket is now fully on both shoulders. Both hands hold the front edges of the jacket and move up from the collarbone to the base of the neck. The jacket collar starts to rise and now reaches the choker, partly covering it, but it is still below the chin. The hands are clearly higher than in the first image, on their way to the pose in the SECOND image.

Keep the head, face, hair, flower hairpin, earrings, legs, shorts, belt and stockings identical. Same canvas size, framing, position and scale.

Same anime illustration style and line weight, transparent background (no background at all, NOT white, NOT a checkerboard pattern), full body, no text.
```

Secuencia con la ronda 2:
`nivel2 → t0 → t1 → t1b → t2 → t3 → t3b → t4 → nivel 3`

---

## Ronda 3 — Nivel 3 sin cambio de brazos (solo cara + vapor)

Se descarta la secuencia de brazos. El nivel 3 será la pose normal del rig con otra cara, vapor y marquitas encima.
Imagen a adjuntar en todos: `aila avergonzada nivel2.png`. Pedir siempre fondo transparente. Si Gemini rechaza, abrir un chat nuevo.

### 1. `aila avergonzada nivel 3 cara.png`
```
Edit this exact image. Keep the character, pose, arms, hands, clothes, hair, purple flower hair ornament, framing, size and position exactly the same, pixel for pixel. Only change the face: make her even more flustered — swirly spiral purple eyes, stronger red blush across the cheeks and nose, small tears at the corners of the eyes, a couple of sweat drops, and a small wavy embarrassed mouth. Add small cartoon "flustered" curved lines floating beside the top of her head, and soft white steam puffs coming out from both sides of her head near the ears, drifting outward. Same anime art style, line weight and colors. Transparent background, no background, no white background.
```

### 2. `aila avergonzada nivel 3 cara ojos entrecerrados.png` (adjuntar la imagen 1)
```
Edit this exact image. Keep everything exactly the same, pixel for pixel — pose, hair, flower ornament, blush, tears, steam, flustered lines, mouth. Only change the eyes: half-closed, squinting shyly, eyelids covering half of the swirly eyes. Transparent background, no background, no white background.
```

### 3. `aila avergonzada nivel 3 cara ojos cerrados.png` (adjuntar la imagen 2)
```
Edit this exact image. Keep everything exactly the same, pixel for pixel. Only change the eyes: fully closed, squeezed shut in embarrassment, with the tears still at the corners. Transparent background, no background, no white background.
```

### 4. `aila avergonzada nivel 3 cara mira al espectador.png` (adjuntar la imagen 1)
```
Edit this exact image. Keep everything exactly the same, pixel for pixel. Only change the eyes: normal (not spiral) teary purple eyes looking straight at the viewer, shy and flustered. Transparent background, no background, no white background.
```

Verificación: la imagen 1 se revisa a mano (tamaño 1530x2720, fondo transparente, cuerpo y brazos iguales a nivel 2; el chequeo de cabeza de `check_frame.py` fallará a propósito porque la cara cambia). Las 2–4: `python tools/check_frame.py "<nueva>" "aila avergonzada nivel 3 cara.png" --mode eyes`.
