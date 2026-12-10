// Frases con pista de audio pregrabada en /assets/voice (suenan al instante)
export const DEMO_PHRASES = [
  { text: 'Hola, soy Aila. Estoy aquí para ayudarte.', emotion: 'happy', audio: './assets/voice/saludo.wav' },
  { text: 'Mmh… ¿otra vez tú? No es que me alegre de verte ni nada. Bueno… ¿qué necesitas?', emotion: 'neutral', audio: './assets/voice/otra_vez_tu.wav' },
  { text: '¡N-no me mires así! No es lo que piensas, ¿ya?', emotion: 'embarrassed', audio: './assets/voice/no_me_mires.wav' },
  { text: 'Déjame pensarlo un segundo… creo que tengo una idea.', emotion: 'thinking', audio: './assets/voice/pensando.wav' },
  { text: '¿En serio? Eso fue lo más tonto que he escuchado hoy.', emotion: 'angry', audio: './assets/voice/en_serio.wav' },
];

const TTS_ENDPOINT = '/tts';

/** Divide el texto en frases para empezar a hablar antes de tener todo el audio. */
export function splitSentences(text) {
  const parts = text.match(/[^.!?…]+(?:[.!?…]+["»”)]*|$)/g) || [text];
  const out = [];
  for (const raw of parts) {
    const s = raw.trim();
    if (!s) continue;
    // Une fragmentos muy cortos ("Mmh…") con la frase siguiente
    if (out.length && out[out.length - 1].length < 12) out[out.length - 1] += ' ' + s;
    else out.push(s);
  }
  return out.length ? out : [text.trim()];
}

export class LipSyncController {
  constructor() {
    // Micrófono
    this.audioCtx = null;
    this.analyser = null;
    this.micStream = null;
    this.dataArray = null;
    this.micActive = false;

    // Voz real (TTS vía VoiceStudio)
    this.ttsCtx = null;
    this.ttsAnalyser = null;
    this.ttsData = null;
    this.ttsActive = false;
    this.ttsSource = null;
    this.ttsToken = 0;

    // Simulación (sin audio)
    this.simActive = false;
    this.simStart = 0;
    this.simDuration = 0;
    this.simEnvelope = [];
    this.phraseIndex = 0;
    this.onSimEnd = null;
  }

  get speaking() {
    return this.ttsActive || this.simActive;
  }

  // ───────────────────────── Micrófono ─────────────────────────

  async toggleMic() {
    if (this.micActive) {
      this.stopMic();
      return false;
    }
    return this.startMic();
  }

  async startMic() {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Tu navegador no soporta captura de micrófono.');
    }
    this.micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    this.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const source = this.audioCtx.createMediaStreamSource(this.micStream);
    this.analyser = this.audioCtx.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyser.smoothingTimeConstant = 0.65;
    source.connect(this.analyser);
    this.dataArray = new Uint8Array(this.analyser.frequencyBinCount);
    this.micActive = true;
    return true;
  }

  stopMic() {
    this.micActive = false;
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.analyser = null;
  }

  // ───────────────────────── Voz real (TTS) ─────────────────────────

  _ensureTtsContext() {
    if (!this.ttsCtx) {
      this.ttsCtx = new (window.AudioContext || window.webkitAudioContext)();
      this.ttsAnalyser = this.ttsCtx.createAnalyser();
      this.ttsAnalyser.fftSize = 1024; // ~21 ms de ventana a 48 kHz
      this.ttsAnalyser.connect(this.ttsCtx.destination);
      this.ttsData = new Float32Array(this.ttsAnalyser.fftSize);
    }
    if (this.ttsCtx.state === 'suspended') this.ttsCtx.resume().catch(() => {});
    return this.ttsCtx;
  }

  async _fetchSentence(text) {
    const res = await fetch(TTS_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try {
        msg = (await res.json()).error || msg;
      } catch {
        // respuesta sin JSON
      }
      throw new Error(msg);
    }
    const bytes = await res.arrayBuffer();
    return this.ttsCtx.decodeAudioData(bytes);
  }

  _playBuffer(buffer, token) {
    return new Promise((resolve) => {
      if (token !== this.ttsToken) return resolve();
      const src = this.ttsCtx.createBufferSource();
      src.buffer = buffer;
      src.connect(this.ttsAnalyser);
      src.onended = () => {
        if (this.ttsSource === src) this.ttsSource = null;
        resolve();
      };
      this.ttsSource = src;
      src.start();
    });
  }

  /**
   * Habla con la voz de Aila. Genera frase por frase y precarga la siguiente
   * mientras suena la actual.
   * @param {string} text
   * @param {{onStart?:Function, onSentence?:Function, onEnd?:Function}} [hooks]
   */
  async speak(text, hooks = {}) {
    this.stopSpeaking();
    this.stopSimulation();
    this._ensureTtsContext();
    const token = ++this.ttsToken;
    const sentences = splitSentences(text);

    this.ttsActive = true;
    let started = false;
    try {
      let next = this._fetchSentence(sentences[0]);
      for (let i = 0; i < sentences.length; i++) {
        const buffer = await next;
        if (token !== this.ttsToken) return;
        if (i + 1 < sentences.length) {
          next = this._fetchSentence(sentences[i + 1]);
          next.catch(() => {}); // evita "unhandled rejection" si se cancela
        }
        if (!started) {
          started = true;
          hooks.onStart?.();
        }
        hooks.onSentence?.(sentences[i], i);
        await this._playBuffer(buffer, token);
        if (token !== this.ttsToken) return;
      }
    } finally {
      if (token === this.ttsToken) {
        this.ttsActive = false;
        hooks.onEnd?.();
      }
    }
  }

  /**
   * Reproduce una pista de audio ya grabada (sin generar nada), con lip-sync.
   * @param {string} url
   * @param {{onStart?:Function, onEnd?:Function}} [hooks]
   */
  /** Descarga pistas grabadas por adelantado para que suenen sin espera. */
  preloadClips(urls) {
    this.clipBytes ??= new Map();
    for (const url of urls) {
      if (this.clipBytes.has(url)) continue;
      const p = fetch(url)
        .then((res) => (res.ok ? res.arrayBuffer() : null))
        .catch(() => null);
      this.clipBytes.set(url, p);
    }
  }

  async playClip(url, hooks = {}) {
    this.stopSpeaking();
    this.stopSimulation();
    this._ensureTtsContext();
    const token = ++this.ttsToken;
    this.ttsActive = true;
    try {
      let buffer = this.clipCache?.get(url);
      if (!buffer) {
        let bytes = await this.clipBytes?.get(url);
        if (!bytes) {
          const res = await fetch(url);
          if (!res.ok) throw new Error(`No se encontró la pista ${url} (HTTP ${res.status})`);
          bytes = await res.arrayBuffer();
        }
        // decodeAudioData consume el buffer: se le pasa una copia
        buffer = await this.ttsCtx.decodeAudioData(bytes.slice(0));
        (this.clipCache ??= new Map()).set(url, buffer);
      }
      if (token !== this.ttsToken) return;
      hooks.onStart?.();
      await this._playBuffer(buffer, token);
    } finally {
      if (token === this.ttsToken) {
        this.ttsActive = false;
        hooks.onEnd?.();
      }
    }
  }

  stopSpeaking() {
    this.ttsToken++;
    if (this.ttsSource) {
      try {
        this.ttsSource.stop();
      } catch {
        // ya detenido
      }
      this.ttsSource = null;
    }
    this.ttsActive = false;
  }

  // ───────────────────────── Simulación ─────────────────────────

  startSimulation(onPhrase, onEnd, phraseText) {
    const phrase = phraseText ?? DEMO_PHRASES[this.phraseIndex++ % DEMO_PHRASES.length].text;

    // Envolvente de amplitud basada en sílabas (~62 ms por carácter)
    const tokens = phrase.split('');
    this.simEnvelope = tokens.map((ch) => {
      if ('.,¡!¿? '.includes(ch)) return ch === ' ' ? 0.12 : 0.0;
      if ('aáoóeé'.includes(ch.toLowerCase())) return 0.92;
      if ('iíuú'.includes(ch.toLowerCase())) return 0.58;
      return 0.35;
    });
    this.simDuration = Math.max(2.0, tokens.length * 0.062);
    this.simStart = performance.now() / 1000;
    this.simActive = true;
    this.onSimEnd = onEnd;

    if (onPhrase) onPhrase(phrase);
  }

  stopSimulation() {
    if (!this.simActive) return;
    this.simActive = false;
    if (this.onSimEnd) {
      const cb = this.onSimEnd;
      this.onSimEnd = null;
      cb();
    }
  }

  // ───────────────────────── Muestreo ─────────────────────────

  _voiceLevel(analyser, data, gate, gain) {
    analyser.getByteFrequencyData(data);
    // Rango de frecuencias de la voz humana (bins ~2..48)
    let sum = 0;
    const startBin = 2;
    const endBin = Math.min(48, data.length);
    for (let i = startBin; i < endBin; i++) sum += data[i];
    const avg = sum / (endBin - startBin) / 255;
    return Math.max(0, (avg - gate) * gain);
  }

  /**
   * Devuelve la apertura de boca normalizada [0..1]
   */
  sample(nowSec, sensitivity = 1.2) {
    let level = 0;

    if (this.ttsActive && this.ttsAnalyser) {
      // Voz limpia y fuerte: el volumen de la onda (RMS) sigue mejor las sílabas
      this.ttsAnalyser.getFloatTimeDomainData(this.ttsData);
      let sumSq = 0;
      for (let i = 0; i < this.ttsData.length; i++) sumSq += this.ttsData[i] * this.ttsData[i];
      const rms = Math.sqrt(sumSq / this.ttsData.length);
      const x = Math.max(0, (rms - 0.015) * 3.0 * sensitivity);
      const target = x / (1 + 0.4 * x); // compresión suave: picos fuertes no saturan la boca
      // Envolvente: abre rápido (~35 ms) y cierra más lento (~80 ms) para que no tiemble
      const dt = Math.min(0.1, Math.max(0, nowSec - (this.ttsEnvTime ?? nowSec)));
      this.ttsEnvTime = nowSec;
      const tau = target > (this.ttsEnv ?? 0) ? 0.035 : 0.08;
      this.ttsEnv = (this.ttsEnv ?? 0) + (target - (this.ttsEnv ?? 0)) * (1 - Math.exp(-dt / tau));
      level = this.ttsEnv;
    } else if (this.micActive && this.analyser && this.dataArray) {
      level = this._voiceLevel(this.analyser, this.dataArray, 0.04, 2.8 * sensitivity);
    } else if (this.simActive) {
      const elapsed = nowSec - this.simStart;
      if (elapsed >= this.simDuration) {
        this.stopSimulation();
        return 0;
      }
      const progress = elapsed / this.simDuration;
      const idx = Math.min(
        this.simEnvelope.length - 1,
        Math.floor(progress * this.simEnvelope.length)
      );
      const base = this.simEnvelope[idx] || 0;
      const syllablePulse = 0.65 + 0.35 * Math.sin(elapsed * 26.0);
      level = base * syllablePulse * Math.min(1.4, sensitivity);
    }

    return Math.max(0, Math.min(1, level));
  }
}
