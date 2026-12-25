// Animation au démarrage (mêmes vidéos que l'appli Android) : longue la 1re fois, courte ensuite
import { Settings } from './db.js';

export const Intro = {
  on: () => Settings.get('intro_on', true),
  sound: () => Settings.get('intro_sound', true),
};

/** Joue l'animation par-dessus l'appli. On peut la passer en touchant l'écran. */
export function playIntro() {
  if (!Intro.on()) return;
  const full = !Settings.get('intro_seen', false);
  const ov = document.createElement('div');
  ov.id = 'intro';
  ov.innerHTML = `<video playsinline webkit-playsinline preload="auto" disablepictureinpicture disableremoteplayback controlslist="nodownload nofullscreen noremoteplayback" src="video/intro_${full ? 'long' : 'short'}.mp4"></video>`;
  document.body.appendChild(ov);
  const v = ov.querySelector('video');
  let done = false;
  const end = () => {
    if (done) return;
    done = true;
    clearTimeout(safety);
    Settings.set('intro_seen', true);
    ov.classList.add('out');
    setTimeout(() => ov.remove(), 380);
  };
  // Sécurité : jamais bloqué sur l'animation
  const safety = setTimeout(end, full ? 8000 : 4000);
  ov.addEventListener('click', end);
  v.addEventListener('ended', end);
  v.addEventListener('error', end);
  v.muted = !Intro.sound();
  const p = v.play();
  // Le son est refusé au démarrage (iPhone, Chrome) : on rejoue sans le son
  if (p && p.catch) p.catch(() => { v.muted = true; v.play().catch(end); });
}
