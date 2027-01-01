// Scan du code-barres avec l'appareil photo (iPhone : Safari ; Android/PC : Chrome)
// Le détecteur intégré du navigateur s'il existe, sinon la bibliothèque ZXing (fichier lib/zxing.min.js).

let zxingP = null;
function loadZxing() {
  if (window.ZXing) return Promise.resolve(window.ZXing);
  if (!zxingP) {
    zxingP = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'lib/zxing.min.js';
      s.onload = () => resolve(window.ZXing);
      s.onerror = () => { zxingP = null; reject(new Error('Lecteur de code-barres indisponible.')); };
      document.head.appendChild(s);
    });
  }
  return zxingP;
}

/**
 * Ouvre la caméra dans <video>, appelle onCode(texte) au premier code lu (à chaque code si keep : rafale).
 * Renvoie une fonction pour tout arrêter.
 */
export async function startScan(video, onCode, keep = false) {
  let stopped = false;
  let stream = null;
  let zxReader = null;
  const stop = () => {
    stopped = true;
    if (zxReader) { try { zxReader.reset(); } catch (e) { /* rien */ } }
    if (stream) stream.getTracks().forEach(t => t.stop());
    video.srcObject = null;
  };

  const formats = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39'];
  let native = null;
  if ('BarcodeDetector' in window) {
    try {
      const supported = await window.BarcodeDetector.getSupportedFormats();
      const f = formats.filter(x => supported.includes(x));
      if (f.length) native = new window.BarcodeDetector({ formats: f });
    } catch (e) { native = null; }
  }

  if (native) {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    video.srcObject = stream;
    video.setAttribute('playsinline', '');
    await video.play();
    const loop = async () => {
      if (stopped) return;
      try {
        const codes = await native.detect(video);
        if (codes.length) { const t = codes[0].rawValue; if (!keep) { stop(); onCode(t); return; } onCode(t); }
      } catch (e) { /* image pas prête */ }
      setTimeout(loop, 180);
    };
    loop();
    return stop;
  }

  // iPhone (Safari) : ZXing
  const ZX = await loadZxing();
  const hints = new Map();
  hints.set(ZX.DecodeHintType.POSSIBLE_FORMATS, [
    ZX.BarcodeFormat.EAN_13, ZX.BarcodeFormat.EAN_8, ZX.BarcodeFormat.UPC_A, ZX.BarcodeFormat.UPC_E,
    ZX.BarcodeFormat.CODE_128, ZX.BarcodeFormat.CODE_39,
  ]);
  zxReader = new ZX.BrowserMultiFormatReader(hints, 300);
  video.setAttribute('playsinline', '');
  await zxReader.decodeFromConstraints({ video: { facingMode: { ideal: 'environment' } }, audio: false }, video, (result) => {
    if (result && !stopped) { const t = result.getText(); if (!keep) stop(); onCode(t); }
  });
  return stop;
}
