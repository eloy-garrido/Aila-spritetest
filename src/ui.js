import { DEMO_PHRASES } from './lipSync.js';
import { OUTFIT_LINE_URLS, pickOutfitLine } from './outfitLines.js';

const STORAGE_KEY = 'aila_rig_config_v2';

export function initUI(rig, lipSync, assetStatus) {
  const panel = document.getElementById('debug-panel');
  const btnTogglePanel = document.getElementById('btn-toggle-panel');
  const btnClosePanel = document.getElementById('btn-close-panel');
  const btnSpeak = document.getElementById('btn-speak');
  const btnMic = document.getElementById('btn-mic');
  const btnOutfit = document.getElementById('btn-outfit');
  const outfitGrid = document.getElementById('outfit-buttons');
  const speechBubble = document.getElementById('speech-bubble');
  const speechText = document.getElementById('speech-text');
  const btnPivotMode = document.getElementById('btn-pivot-mode');
  const btnParticles = document.getElementById('btn-particles');
  const btnExportJson = document.getElementById('btn-export-json');
  const btnResetConfig = document.getElementById('btn-reset-config');
  const pivotHint = document.getElementById('pivot-hint');
  const assetList = document.getElementById('asset-status-list');

  const sliderBindings = [
    ['ctrl-breathing', 'val-breathing', 'breathingIntensity'],
    ['ctrl-wind', 'val-wind', 'windIntensity'],
    ['ctrl-body', 'val-body', 'bodyPhysicsIntensity'],
    ['ctrl-tracking', 'val-tracking', 'trackingSensitivity'],
    ['ctrl-blink', 'val-blink', 'blinkSpeed'],
    ['ctrl-lipsync', 'val-lipsync', 'lipSyncSensitivity'],
  ];

  function saveState() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ params: rig.params, pivots: rig.pivots })
      );
    } catch {
      // Ignore storage quota errors
    }
  }

  function syncUIFromRig() {
    for (const [inputId, outId, paramKey] of sliderBindings) {
      const input = document.getElementById(inputId);
      const out = document.getElementById(outId);
      if (input && out && typeof rig.params[paramKey] === 'number') {
        input.value = rig.params[paramKey];
        out.textContent = rig.params[paramKey].toFixed(2);
      }
    }
    document.querySelectorAll('#emotion-buttons .chip').forEach((b) => {
      b.classList.toggle('active', b.dataset.emotion === rig.params.emotion);
    });
    const outfit = rig.availableOutfits().find((o) => o.id === rig.params.outfit);
    if (btnOutfit && outfit) btnOutfit.textContent = `${outfit.icon} Outfit: ${outfit.label}`;
    outfitGrid?.querySelectorAll('.chip').forEach((b) => {
      b.classList.toggle('active', b.dataset.outfit === rig.params.outfit);
    });
    if (btnParticles) {
      btnParticles.textContent = rig.params.particlesEnabled ? '✨ Partículas: ON' : '✨ Partículas: OFF';
      btnParticles.classList.toggle('active', rig.params.particlesEnabled);
    }
  }

  // Restore persisted settings if available
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.params) Object.assign(rig.params, parsed.params);
      if (parsed.pivots) {
        for (const [k, v] of Object.entries(parsed.pivots)) {
          if (rig.pivots[k] && typeof v?.x === 'number' && typeof v?.y === 'number') {
            rig.pivots[k].x = v.x;
            rig.pivots[k].y = v.y;
          }
        }
      }
    }
  } catch {
    // Ignore corrupted storage
  }

  // A saved outfit whose layers are missing falls back to the default one
  if (!rig.availableOutfits().some((o) => o.id === rig.params.outfit)) rig.params.outfit = 'default';
  // Outfit chips (only outfits whose layers loaded)
  for (const o of rig.availableOutfits()) {
    const chip = document.createElement('button');
    chip.className = 'chip';
    chip.dataset.outfit = o.id;
    chip.textContent = `${o.icon} ${o.label}`;
    outfitGrid?.appendChild(chip);
  }

  // Support ?overlay=1 URL param for transparent widget mode
  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get('overlay') === '1') {
    document.body.setAttribute('data-bg', 'transparent');
    panel.classList.add('collapsed');
    rig.params.particlesEnabled = false;
  }

  syncUIFromRig();
  rig.onPivotChange = saveState;

  function togglePanel() {
    panel.classList.toggle('collapsed');
  }

  btnTogglePanel.addEventListener('click', togglePanel);
  btnClosePanel.addEventListener('click', togglePanel);

  // Keyboard shortcuts: H = toggle panel, 1 = Nod, 2 = Shake, 3 = Wink
  window.addEventListener('keydown', (e) => {
    if (document.activeElement?.tagName === 'INPUT') return;
    if (e.key === 'h' || e.key === 'H') togglePanel();
    else if (e.key === '1') rig.triggerGesture('nod');
    else if (e.key === '2') rig.triggerGesture('shake');
    else if (e.key === '3') rig.triggerGesture('wink');
    else if (e.key === 'o' || e.key === 'O') cycleOutfit();
  });

  // Sliders
  for (const [inputId, outId, paramKey] of sliderBindings) {
    const input = document.getElementById(inputId);
    const out = document.getElementById(outId);
    if (!input || !out) continue;
    input.addEventListener('input', () => {
      const val = parseFloat(input.value);
      rig.params[paramKey] = val;
      out.textContent = val.toFixed(2);
      saveState();
    });
  }

  // Emotion buttons
  const emotionBtns = document.querySelectorAll('#emotion-buttons .chip');
  emotionBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      emotionBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      rig.params.emotion = btn.dataset.emotion;
      saveState();
    });
  });

  // Quick Gesture buttons
  document.querySelectorAll('#gesture-buttons .chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      rig.triggerGesture(btn.dataset.gesture);
    });
  });

  // Background buttons
  const bgBtns = document.querySelectorAll('#bg-buttons .chip');
  bgBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      bgBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      document.body.setAttribute('data-bg', btn.dataset.bg);
    });
  });

  // Particles toggle
  if (btnParticles) {
    btnParticles.addEventListener('click', () => {
      rig.params.particlesEnabled = !rig.params.particlesEnabled;
      syncUIFromRig();
      saveState();
    });
  }

  // ── Voz: Aila habla con su voz real (VoiceStudio) ──
  let bubbleTimer = null;
  let emotionBeforeSpeech = null;

  function showBubble(text) {
    clearTimeout(bubbleTimer);
    speechText.textContent = text;
    speechBubble.classList.remove('hidden');
  }

  function hideBubbleSoon() {
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => {
      if (!lipSync.speaking) speechBubble.classList.add('hidden');
    }, 1200);
  }

  function setEmotion(emotion) {
    rig.params.emotion = emotion;
    syncUIFromRig();
  }

  function finishSpeech() {
    btnSpeak.classList.remove('active');
    if (emotionBeforeSpeech !== null) {
      setEmotion(emotionBeforeSpeech);
      emotionBeforeSpeech = null;
    }
    hideBubbleSoon();
  }

  function stopSpeech() {
    lipSync.stopSpeaking();
    lipSync.stopSimulation();
    finishSpeech();
  }

  function beginSpeech(emotion) {
    btnSpeak.classList.add('active');
    if (emotion) {
      emotionBeforeSpeech ??= rig.params.emotion;
      setEmotion(emotion);
    }
  }

  /**
   * Hace hablar a Aila.
   * 1) Si hay pista grabada (audioUrl), la reproduce al instante.
   * 2) Si no, genera la voz con VoiceStudio.
   * 3) Si nada de eso funciona, simula el habla.
   * @param {string} text
   * @param {string} [emotion] emoción a mostrar mientras habla
   * @param {string} [audioUrl] pista de audio ya grabada
   */
  async function say(text, emotion, audioUrl) {
    stopSpeech();
    const hooks = { onStart: () => showBubble(text), onEnd: finishSpeech };

    if (audioUrl) {
      beginSpeech(emotion);
      try {
        await lipSync.playClip(audioUrl, hooks);
        return;
      } catch (err) {
        console.warn('[Aila] Pista no disponible, generando voz:', err.message);
      }
    }

    beginSpeech(emotion);
    showBubble('…');
    try {
      await lipSync.speak(text, hooks);
    } catch (err) {
      console.warn('[Aila] Voz no disponible, simulando habla:', err.message);
      beginSpeech(emotion);
      lipSync.startSimulation(showBubble, finishSpeech, text);
    }
  }

  let demoIndex = 0;
  btnSpeak.addEventListener('click', () => {
    if (lipSync.speaking) {
      stopSpeech();
      return;
    }
    const line = DEMO_PHRASES[demoIndex++ % DEMO_PHRASES.length];
    say(line.text, line.emotion, line.audio);
  });

  // ── Outfits ──
  lipSync.preloadClips(OUTFIT_LINE_URLS);

  /** Cambia el outfit (con reacción: se avergüenza con los outfits reveladores). */
  function setOutfit(id, { react = true } = {}) {
    if (!rig.setOutfit(id)) return false;
    syncUIFromRig();
    saveState();
    const outfit = rig.availableOutfits().find((o) => o.id === id);
    if (react && outfit?.shy) {
      // Una frase grabada distinta cada vez (interrumpe la anterior si seguía hablando)
      const line = pickOutfitLine(id);
      say(line.text, 'embarrassed', line.audio);
    } else if (react && lipSync.speaking) {
      stopSpeech();
    }
    return true;
  }

  function cycleOutfit() {
    const list = rig.availableOutfits();
    const i = list.findIndex((o) => o.id === rig.params.outfit);
    setOutfit(list[(i + 1) % list.length].id);
  }

  btnOutfit?.addEventListener('click', cycleOutfit);
  outfitGrid?.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (chip) setOutfit(chip.dataset.outfit);
  });

  // Microphone lip-sync
  btnMic.addEventListener('click', async () => {
    try {
      const active = await lipSync.toggleMic();
      btnMic.textContent = active ? '🎙️ Micrófono: ON' : '🎙️ Micrófono: OFF';
      btnMic.classList.toggle('active', active);
    } catch (err) {
      alert(`No se pudo activar el micrófono: ${err.message}`);
    }
  });

  // Pivot edit mode
  btnPivotMode.addEventListener('click', () => {
    rig.pivotEditMode = !rig.pivotEditMode;
    btnPivotMode.textContent = rig.pivotEditMode
      ? '🎯 Editar Pivotes: ON'
      : '🎯 Editar Pivotes: OFF';
    btnPivotMode.classList.toggle('active', rig.pivotEditMode);
    pivotHint.textContent = rig.pivotEditMode
      ? 'Arrastra pivotes (Magenta: cuerpo, Cian: cabello, Ámbar: ropa/accesorios).'
      : 'Los ajustes y pivotes se guardan automáticamente en este navegador.';
  });

  // Export JSON
  btnExportJson.addEventListener('click', async () => {
    const json = rig.exportConfigJSON();
    try {
      await navigator.clipboard.writeText(json);
      pivotHint.textContent = '✅ Configuración JSON copiada al portapapeles.';
    } catch {
      const blob = new Blob([json], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'aila-rig-config.json';
      a.click();
      pivotHint.textContent = '✅ Descargado aila-rig-config.json.';
    }
  });

  // Reset calibration
  if (btnResetConfig) {
    btnResetConfig.addEventListener('click', () => {
      rig.resetConfig();
      localStorage.removeItem(STORAGE_KEY);
      syncUIFromRig();
      pivotHint.textContent = '↺ Calibración y pivotes restaurados a los valores de fábrica.';
    });
  }

  // Expose LLM-ready global control hook
  window.ailaRig = {
    setEmotion,
    triggerGesture: (type) => rig.triggerGesture(type),
    /** ailaRig.setOutfit('bikini' | 'lingerie' | 'lingerie_sheer' | 'default') */
    setOutfit,
    outfits: () => rig.availableOutfits().map((o) => o.id),
    /** ailaRig.say('texto', 'embarrassed') — habla con su voz real */
    say,
    stop: stopSpeech,
    rig,
  };

  // Asset load status list
  for (const item of assetStatus) {
    const li = document.createElement('li');
    const nameSpan = document.createElement('span');
    nameSpan.textContent = item.file;
    const statusSpan = document.createElement('span');
    if (item.loaded) {
      statusSpan.textContent = 'OK';
      statusSpan.className = 'status-ok';
    } else if (item.fallback) {
      statusSpan.textContent = 'Fallback';
      statusSpan.className = 'status-fallback';
    } else {
      statusSpan.textContent = 'Falta';
      statusSpan.className = 'status-fallback';
    }
    li.appendChild(nameSpan);
    li.appendChild(statusSpan);
    assetList.appendChild(li);
  }
}
