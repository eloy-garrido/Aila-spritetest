import array
import http.server
import io
import json
import math
import os
import socketserver
import threading
import time
import urllib.error
import urllib.request
import wave

PORT = int(os.environ.get('AILA_PORT', '8080'))

# VoiceStudio (local) — perfil de voz clonado "Aila"
VOICESTUDIO_URL = os.environ.get('VOICESTUDIO_URL', 'http://127.0.0.1:3900')
AILA_VOICE = os.environ.get('AILA_VOICE', 'Aila')
AILA_LANGUAGE = 'es'
MAX_TTS_CHARS = 600
MIN_SPEECH_RMS = 1500  # por debajo de esto el audio es aire/silencio
TTS_RETRIES = 2


def _voicestudio_speech(text, seed=None):
    payload = {
        'model': 'omnivoice',
        'input': text,
        'voice': AILA_VOICE,
        'language': AILA_LANGUAGE,
        'response_format': 'wav',
    }
    if seed is not None:
        payload['seed'] = seed
    req = urllib.request.Request(
        f'{VOICESTUDIO_URL}/v1/audio/speech',
        data=json.dumps(payload).encode('utf-8'),
        headers={'Content-Type': 'application/json'},
        method='POST',
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        return resp.read()


def _speech_rms(wav_bytes):
    try:
        with wave.open(io.BytesIO(wav_bytes)) as w:
            if w.getsampwidth() != 2:
                return None
            samples = array.array('h', w.readframes(w.getnframes()))
    except (wave.Error, EOFError):
        return None
    if not samples:
        return 0.0
    mean = sum(samples) / len(samples)
    return math.sqrt(sum((s - mean) ** 2 for s in samples) / len(samples))


def synthesize(text):
    """Genera la voz de Aila; reintenta si el resultado sale mudo."""
    best, best_rms = None, -1.0
    for attempt in range(TTS_RETRIES + 1):
        audio = _voicestudio_speech(text, seed=None if attempt == 0 else 1000 + attempt)
        rms = _speech_rms(audio)
        if rms is None or rms >= MIN_SPEECH_RMS:
            return audio
        if rms > best_rms:
            best, best_rms = audio, rms
        print(f'[tts] audio casi mudo (rms={rms:.0f}), reintento {attempt + 1}')
    return best


def warm_up():
    """Carga el modelo en la GPU al arrancar para que la primera frase no tarde ~15 s."""
    t0 = time.time()
    try:
        _voicestudio_speech('Hola.')
        print(f'[tts] VoiceStudio listo ({time.time() - t0:.1f}s de calentamiento)')
    except (urllib.error.URLError, OSError) as err:
        print(f'[tts] VoiceStudio no disponible en {VOICESTUDIO_URL}: {err}')


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        '.js': 'application/javascript; charset=utf-8',
        '.mjs': 'application/javascript; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.png': 'image/png',
        '.webp': 'image/webp',
        '.json': 'application/json; charset=utf-8',
    }

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Access-Control-Allow-Origin', '*')
        super().end_headers()

    def _send_json(self, status, obj):
        body = json.dumps(obj).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if self.path != '/tts':
            self._send_json(404, {'error': 'not found'})
            return
        try:
            length = int(self.headers.get('Content-Length', 0))
            data = json.loads(self.rfile.read(length) or b'{}')
            text = str(data.get('text', '')).strip()[:MAX_TTS_CHARS]
        except (ValueError, json.JSONDecodeError):
            self._send_json(400, {'error': 'JSON inválido'})
            return
        if not text:
            self._send_json(400, {'error': 'Falta "text"'})
            return

        t0 = time.time()
        try:
            audio = synthesize(text)
        except urllib.error.HTTPError as err:
            self._send_json(502, {'error': f'VoiceStudio respondió {err.code}'})
            return
        except (urllib.error.URLError, OSError) as err:
            self._send_json(503, {'error': f'VoiceStudio no disponible: {err}'})
            return
        print(f'[tts] {time.time() - t0:.2f}s · "{text[:60]}"')

        self.send_response(200)
        self.send_header('Content-Type', 'audio/wav')
        self.send_header('Content-Length', str(len(audio)))
        self.end_headers()
        self.wfile.write(audio)


class ThreadingServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    daemon_threads = True
    allow_reuse_address = True


if __name__ == '__main__':
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    threading.Thread(target=warm_up, daemon=True).start()
    with ThreadingServer(('127.0.0.1', PORT), NoCacheHandler) as httpd:
        print(f'Aila 2.5D Virtual Assistant server running at http://127.0.0.1:{PORT}')
        httpd.serve_forever()
