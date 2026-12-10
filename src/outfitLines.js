// Frases grabadas que Aila dice al ponerse un outfit sexy (audio en assets/voice/,
// generado con tools/record_outfit_lines.py — mantener ambas listas iguales).
const V = './assets/voice/';

const ANY = [
  { text: '¡N-no me mires así! No es lo que piensas, ¿ya?', audio: `${V}no_me_mires.wav` },
  { text: 'Si le cuentas a alguien de esto, te las verás conmigo.', audio: `${V}outfit_any_1.wav` },
  { text: 'Bueno… ¿me queda bien? ¡No, no respondas!', audio: `${V}outfit_any_2.wav` },
  { text: 'Mira hacia otro lado un segundo, ¿sí?', audio: `${V}outfit_any_3.wav` },
];

const BY_OUTFIT = {
  bikini: [
    { text: '¿U-un bikini? ¡No te quedes mirando tanto!', audio: `${V}outfit_bikini_1.wav` },
    { text: 'Solo me lo puse porque hace calor, ¿entendido?', audio: `${V}outfit_bikini_2.wav` },
    { text: 'No vamos a ir a la playa, ¿verdad? Entonces, ¿para qué es esto?', audio: `${V}outfit_bikini_3.wav` },
  ],
  lingerie: [
    { text: '¡¿Por qué tengo que estar en ropa interior?! Idiota…', audio: `${V}outfit_lingerie_1.wav` },
    { text: 'N-no es para ti, ¿ya? Es solo porque es cómoda.', audio: `${V}outfit_lingerie_2.wav` },
    { text: '¿Y mi chaqueta? Devuélvemela ahora mismo.', audio: `${V}outfit_lingerie_3.wav` },
  ],
  lingerie_sheer: [
    { text: 'Esto se transparenta demasiado… ¡no mires!', audio: `${V}outfit_sheer_1.wav` },
    { text: '¡Deja de sonreír así! Me muero de vergüenza…', audio: `${V}outfit_sheer_2.wav` },
    { text: '¿Quién eligió este encaje? Fuiste tú, ¿cierto?', audio: `${V}outfit_sheer_3.wav` },
  ],
};

/** Todas las pistas, para precargarlas al iniciar. */
export const OUTFIT_LINE_URLS = [...ANY, ...Object.values(BY_OUTFIT).flat()].map((l) => l.audio);

// Bolsa barajada por outfit: no repite una frase hasta haber dicho todas las de ese outfit
const bags = new Map();
let lastText = null;

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function pickOutfitLine(outfitId) {
  let bag = bags.get(outfitId);
  if (!bag || bag.length === 0) {
    // Las frases propias del outfit + dos generales al azar por vuelta
    const extra = shuffle([...ANY]).slice(0, 2);
    bag = shuffle([...(BY_OUTFIT[outfitId] || []), ...extra]);
    bags.set(outfitId, bag);
  }
  // Nunca la misma frase dos veces seguidas (aunque venga de otro outfit)
  let i = bag.length - 1;
  while (i > 0 && bag[i].text === lastText) i--;
  const [line] = bag.splice(i, 1);
  lastText = line.text;
  return line;
}
