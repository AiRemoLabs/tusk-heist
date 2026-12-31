// Progress and settings in localStorage. Works without storage too (private windows).
const KEY = 'tusk-heist-save-1', base = { done: [], at: null, settings: { quality: 'high', volume: 0.8, sens: 1, invertY: false, subtitles: true }, stats: { arrests: 0, snares: 0 } };
Object.assign(base.settings, { viewFoot: 'third', viewCar: 'chase', eyeJeep: 5, eyeBike: 5, music: 'forest', rev: 2, musicVol: 0.6, life: 'few', costume: 'uniform', time: 'auto', timeSpeed: 'normal', voice: 'on' });
// Settings from before `rev` had silence as the default music.
export function loadSave() { try { const s = JSON.parse(localStorage.getItem(KEY)) || {}; return { ...base, ...s, done: [...(s.done || [])], settings: { ...base.settings, ...s.settings, ...(s.settings && !s.settings.rev ? { rev: 2, music: !s.settings.music || s.settings.music === 'off' ? 'forest' : s.settings.music } : null) }, stats: { ...base.stats, ...s.stats } }; } catch { return structuredClone(base); } }
export function writeSave(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage unavailable */ } }
