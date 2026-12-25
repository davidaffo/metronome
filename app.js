const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const elements = {
  bpmInput: document.querySelector('#bpmInput'),
  slider: document.querySelector('#tempoSlider'),
  interval: document.querySelector('#intervalReadout'),
  label: document.querySelector('#tempoLabel'),
  unitButtons: [...document.querySelectorAll('.unit-option')],
  play: document.querySelector('#playButton'),
  tap: document.querySelector('#tapButton'),
  sound: document.querySelector('#soundButton'),
  haptic: document.querySelector('#hapticButton'),
  orbit: document.querySelector('#pulseOrbit'),
  meter: document.querySelector('#meterSelect'),
  beatGrid: document.querySelector('#beatGrid'),
  settings: document.querySelector('#settingsPanel'),
  settingsButton: document.querySelector('#settingsButton'),
  closeSettings: document.querySelector('#closeSettings'),
  scrim: document.querySelector('#scrim'),
  volume: document.querySelector('#volumeSlider'),
  subdivision: document.querySelector('#subdivisionSelect'),
  flash: document.querySelector('#flashToggle'),
  install: document.querySelector('#installButton'),
};

const defaults = { bpm: 92, unit: 'bpm', meter: 4, accents: [2, 1, 1, 1], volume: .75, subdivision: 1, haptic: false, sound: true, flash: false };
let saved = {};
try { saved = JSON.parse(localStorage.getItem('tempo-settings') || '{}'); } catch { saved = {}; }
const state = { ...defaults, ...saved, playing: false, currentBeat: 0 };
let audioContext;
let audioOutput;
let silenceSource;
let timerId;
let nextNoteTime = 0;
let tapTimes = [];
let deferredInstallPrompt;
let wakeLock;

function tempoName(bpm) {
  if (bpm < 40) return 'GRAVE';
  if (bpm < 60) return 'LARGO';
  if (bpm < 76) return 'ADAGIO';
  if (bpm < 108) return 'ANDANTE';
  if (bpm < 120) return 'MODERATO';
  if (bpm < 168) return 'ALLEGRO';
  if (bpm < 200) return 'PRESTO';
  return 'PRESTISSIMO';
}

function save() {
  const { playing, currentBeat, ...settings } = state;
  localStorage.setItem('tempo-settings', JSON.stringify(settings));
}

function setBpm(raw, persist = true) {
  state.bpm = clamp(Math.round(Number(raw) || defaults.bpm), 20, 300);
  renderTempo();
  if (persist) save();
}

function renderTempo() {
  const interval = Math.round(60000 / state.bpm);
  elements.bpmInput.value = state.unit === 'bpm' ? state.bpm : interval;
  elements.bpmInput.classList.toggle('ms-value', state.unit === 'ms');
  elements.bpmInput.min = state.unit === 'bpm' ? 20 : 200;
  elements.bpmInput.max = state.unit === 'bpm' ? 300 : 3000;
  elements.bpmInput.setAttribute('aria-label', state.unit === 'bpm' ? 'Tempo in battiti per minuto' : 'Intervallo in millisecondi');
  elements.slider.value = state.bpm;
  elements.slider.style.setProperty('--range-progress', `${((state.bpm - 20) / 280) * 100}%`);
  elements.interval.textContent = `${interval} ms`;
  elements.label.textContent = tempoName(state.bpm);
}

function setUnit(unit) {
  state.unit = unit;
  elements.unitButtons.forEach(button => {
    const active = button.dataset.unit === unit;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  renderTempo();
  save();
}

function normalizeAccents() {
  const count = Number(state.meter);
  state.accents = Array.from({ length: count }, (_, i) => {
    const level = state.accents[i] ?? (i === 0 ? 2 : 1);
    return level === 2 ? 2 : 1;
  });
}

function renderBeats() {
  normalizeAccents();
  elements.beatGrid.style.setProperty('--beats', state.meter);
  elements.beatGrid.innerHTML = '';
  state.accents.forEach((level, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `beat ${level === 2 ? 'accent' : ''}`;
    button.dataset.index = index;
    button.setAttribute('aria-label', `Battito ${index + 1}: ${level === 2 ? 'forte' : 'normale'}`);
    button.innerHTML = `<strong>${index + 1}</strong>`;
    button.addEventListener('click', () => {
      state.accents[index] = level === 2 ? 1 : 2;
      renderBeats();
      save();
    });
    elements.beatGrid.append(button);
  });
}

function ensureAudio() {
  if (!audioContext) audioContext = new (window.AudioContext || window.webkitAudioContext)();
  if (audioContext.state === 'suspended') audioContext.resume();
  audioOutput = audioContext.createGain();
  updateAudioVolume();
  audioOutput.connect(audioContext.destination);

  // Keep the output connected between clicks while the metronome is running.
  silenceSource = audioContext.createConstantSource();
  silenceSource.offset.value = 0;
  silenceSource.connect(audioOutput);
  silenceSource.start();
}

function updateAudioVolume() {
  if (audioOutput) audioOutput.gain.value = state.sound ? state.volume : 0;
}

function scheduleClick(time, level, subdivisionIndex) {
  if (level === 0) return;
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  const isSubdivision = subdivisionIndex > 0;
  oscillator.frequency.value = isSubdivision ? 620 : level === 2 ? 1180 : 880;
  gain.gain.setValueAtTime(0, time);
  gain.gain.linearRampToValueAtTime(1, time + .002);
  gain.gain.setValueAtTime(1, time + .012);
  gain.gain.linearRampToValueAtTime(0, time + .045);
  oscillator.connect(gain).connect(audioOutput);
  oscillator.start(time);
  oscillator.stop(time + .045);
}

function visualBeat(beatIndex, delay) {
  window.setTimeout(() => {
    if (!state.playing) return;
    document.querySelectorAll('.beat').forEach((beat, i) => beat.classList.toggle('current', i === beatIndex));
    elements.orbit.classList.remove('pulse');
    void elements.orbit.offsetWidth;
    elements.orbit.classList.add('pulse');
    if (state.haptic && navigator.vibrate) navigator.vibrate(beatIndex === 0 ? 28 : 14);
    if (state.flash) {
      document.body.classList.remove('screen-flash');
      void document.body.offsetWidth;
      document.body.classList.add('screen-flash');
    }
  }, Math.max(0, delay));
}

function scheduler() {
  const secondsPerBeat = 60 / state.bpm;
  const subdivision = Number(state.subdivision);
  while (nextNoteTime < audioContext.currentTime + .12) {
    const level = state.accents[state.currentBeat];
    for (let sub = 0; sub < subdivision; sub += 1) {
      scheduleClick(nextNoteTime + sub * secondsPerBeat / subdivision, sub === 0 ? level : 1, sub);
    }
    visualBeat(state.currentBeat, (nextNoteTime - audioContext.currentTime) * 1000);
    nextNoteTime += secondsPerBeat;
    state.currentBeat = (state.currentBeat + 1) % state.meter;
  }
  timerId = window.setTimeout(scheduler, 25);
}

function togglePlay() {
  state.playing = !state.playing;
  elements.play.classList.toggle('playing', state.playing);
  elements.play.setAttribute('aria-pressed', String(state.playing));
  elements.play.setAttribute('aria-label', state.playing ? 'Ferma metronomo' : 'Avvia metronomo');
  if (state.playing) {
    ensureAudio();
    state.currentBeat = 0;
    nextNoteTime = audioContext.currentTime + .05;
    scheduler();
    requestWakeLock();
  } else {
    clearTimeout(timerId);
    silenceSource.stop();
    audioOutput.disconnect();
    silenceSource = undefined;
    audioOutput = undefined;
    document.querySelectorAll('.beat').forEach(beat => beat.classList.remove('current'));
    wakeLock?.release();
    wakeLock = undefined;
  }
}

async function requestWakeLock() {
  if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
  try { wakeLock = await navigator.wakeLock.request('screen'); } catch { /* Non disponibile o negato. */ }
}

function tapTempo() {
  const now = performance.now();
  if (tapTimes.length && now - tapTimes.at(-1) > 2000) tapTimes = [];
  tapTimes.push(now);
  tapTimes = tapTimes.slice(-6);
  if (tapTimes.length > 1) {
    const intervals = tapTimes.slice(1).map((time, index) => time - tapTimes[index]);
    const mean = intervals.reduce((sum, value) => sum + value, 0) / intervals.length;
    setBpm(60000 / mean);
  }
  elements.tap.animate([{ transform: 'scale(.94)' }, { transform: 'scale(1)' }], { duration: 120 });
}

function openSettings(open) {
  elements.settings.classList.toggle('open', open);
  elements.settings.setAttribute('aria-hidden', String(!open));
  elements.settingsButton.setAttribute('aria-expanded', String(open));
  elements.scrim.hidden = !open;
}

elements.slider.addEventListener('input', event => setBpm(event.target.value));
elements.bpmInput.addEventListener('change', event => setBpm(state.unit === 'bpm' ? event.target.value : 60000 / Number(event.target.value)));
elements.bpmInput.addEventListener('keydown', event => { if (event.key === 'Enter') event.target.blur(); });
elements.unitButtons.forEach(button => button.addEventListener('click', () => setUnit(button.dataset.unit)));
elements.play.addEventListener('click', togglePlay);
elements.tap.addEventListener('click', tapTempo);
elements.sound.addEventListener('click', () => {
  state.sound = !state.sound;
  updateAudioVolume();
  elements.sound.classList.toggle('muted', !state.sound);
  elements.sound.setAttribute('aria-pressed', String(state.sound));
  elements.sound.setAttribute('aria-label', state.sound ? 'Disattiva suono' : 'Attiva suono');
  save();
});
elements.haptic.addEventListener('click', () => {
  state.haptic = !state.haptic;
  elements.haptic.classList.toggle('active', state.haptic);
  elements.haptic.setAttribute('aria-pressed', String(state.haptic));
  if (state.haptic && navigator.vibrate) navigator.vibrate(20);
  save();
});
elements.meter.addEventListener('change', event => { state.meter = Number(event.target.value); state.currentBeat = 0; renderBeats(); save(); });
elements.settingsButton.addEventListener('click', () => openSettings(true));
elements.closeSettings.addEventListener('click', () => openSettings(false));
elements.scrim.addEventListener('click', () => openSettings(false));
elements.volume.addEventListener('input', event => {
  state.volume = Number(event.target.value);
  updateAudioVolume();
  save();
});
elements.subdivision.addEventListener('change', event => { state.subdivision = Number(event.target.value); save(); });
elements.flash.addEventListener('change', event => { state.flash = event.target.checked; save(); });

window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); deferredInstallPrompt = event; elements.install.hidden = false; });
elements.install.addEventListener('click', async () => {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  elements.install.hidden = true;
});
window.addEventListener('appinstalled', () => { elements.install.hidden = true; });
document.addEventListener('visibilitychange', () => { if (state.playing) requestWakeLock(); });
document.addEventListener('keydown', event => {
  if (event.code === 'Space' && !['INPUT', 'SELECT', 'BUTTON'].includes(document.activeElement.tagName)) {
    event.preventDefault();
    togglePlay();
  }
});

if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js'));

elements.meter.value = String(state.meter);
elements.volume.value = String(state.volume);
elements.subdivision.value = String(state.subdivision);
elements.flash.checked = state.flash;
elements.sound.classList.toggle('muted', !state.sound);
elements.sound.setAttribute('aria-pressed', String(state.sound));
elements.sound.setAttribute('aria-label', state.sound ? 'Disattiva suono' : 'Attiva suono');
elements.haptic.classList.toggle('active', state.haptic);
elements.haptic.setAttribute('aria-pressed', String(state.haptic));
setUnit(state.unit);
renderBeats();
