// Голос Мику: вокалоид-озвучка по буквам, свои звуки, системный голос (TTS), внешний TTS (Fish Audio и др.).
const Voice = (() => {
  let cfg = null, ctx = null, tick = 0, bufs = {}, cur = null, noise = null;
  const SCALE = [.944, 1, 1.059, 1.122, 1.189, 1.26, 1.335];
  const FORM = { a: [800, 1200], e: [500, 1800], i: [300, 2300], o: [500, 900], u: [320, 800] };
  const AC = () => ctx || (ctx = new (window.AudioContext || window.webkitAudioContext)());
  const mode = () => (cfg && cfg.mode) || 'builtin';
  const cls = (ch) => {
    const c = String(ch).toLowerCase();
    if ('аяa'.includes(c)) return 'a'; if ('еэёe'.includes(c)) return 'e'; if ('иыйiy'.includes(c)) return 'i'; if ('оo'.includes(c)) return 'o'; if ('уюu'.includes(c)) return 'u';
    if ('мнлрвmnlrwj'.includes(c)) return 'son'; if ('сшщжзчхцфszfhc'.includes(c)) return 'hiss'; if ('птквдгptkbdgqx'.includes(c)) return 'pop';
    return /[a-zа-я0-9]/i.test(c) ? 'e' : null;
  };
  async function load() {
    try { cfg = await miku.invoke('voice:get'); } catch (_) { cfg = null; }
    bufs = {};
    if (cfg && cfg.mode === 'samples' && cfg.samples) {
      for (const [k, v] of Object.entries(cfg.samples)) {
        try { const bin = atob(String(v).split('base64,').pop()), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); bufs[k.toLowerCase()] = await AC().decodeAudioData(u.buffer); } catch (_) {}
      }
    }
  }
  function noiseBuf() { if (noise) return noise; const a = AC(), b = a.createBuffer(1, a.sampleRate * 0.2, a.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return (noise = b); }
  function env(g, t, peak, dur) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); }
  function synth(c, vol, rate) {
    const a = AC(), t = a.currentTime, out = a.createGain(); out.connect(a.destination);
    if (FORM[c]) {                                    // гласные: пила + две форманты
      const o = a.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 523 * rate;
      FORM[c].forEach((f, i) => { const bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = 6; const g = a.createGain(); g.gain.value = i ? 0.45 : 1; o.connect(bp); bp.connect(g); g.connect(out); });
      env(out, t, vol * 0.9, 0.11); o.start(t); o.stop(t + 0.13);
    } else if (c === 'son') { const o = a.createOscillator(); o.type = 'triangle'; o.frequency.value = 262 * rate; o.connect(out); env(out, t, vol * 0.4, 0.08); o.start(t); o.stop(t + 0.1); }
    else { const n = a.createBufferSource(); n.buffer = noiseBuf(); const f = a.createBiquadFilter(); f.type = c === 'hiss' ? 'highpass' : 'lowpass'; f.frequency.value = c === 'hiss' ? 4800 : 1300; n.connect(f); f.connect(out); env(out, t, vol * (c === 'hiss' ? 0.25 : 0.4), c === 'hiss' ? 0.06 : 0.035); n.start(t); n.stop(t + 0.08); }
  }
  /** true — звук обработан голосом (обычный писк не нужен). */
  function playChar(ch, on) {
    const m = mode(); if (!on) return true;
    if (m === 'system' || m === 'http' || m === 'fish') return true;      // говорит TTS, печать молчит
    const c = cls(ch); if (!c) return true; const vowel = c.length === 1; tick++;
    if (!vowel && tick % 2) return true;
    const vol = (vowel ? 0.5 : 0.3) * 0.5, code = String(ch).toLowerCase().charCodeAt(0);
    try {
      if (m === 'samples') {
        const b = bufs[String(ch).toLowerCase()] || bufs[c] || bufs[vowel ? 'vowel' : 'consonant'] || bufs.default; if (!b) return true;
        const bp = (cfg.base_pitch || 1), va = cfg.variation == null ? 0.15 : cfg.variation, s = AC().createBufferSource(), g = AC().createGain();
        s.buffer = b; s.playbackRate.value = Math.min(2, Math.max(0.5, bp * (1 - va + ((code * 7) % 11) / 10 * va * 2))); g.gain.value = vol * 2; s.connect(g); g.connect(AC().destination); s.start(); return true;
      }
      synth(c, vol, SCALE[(tick + code) % SCALE.length]); return true;
    } catch (_) { return false; }
  }
  function stop() { try { speechSynthesis.cancel(); } catch (_) {} if (cur) { try { cur.pause(); } catch (_) {} cur = null; } }
  async function speak(text) {
    const m = mode(); stop(); if (!text || (m !== 'system' && m !== 'http' && m !== 'fish')) return;
    if (m === 'system') {
      try {
        const sy = cfg.system || {}, u = new SpeechSynthesisUtterance(String(text).replace(/[«»]/g, ''));
        u.lang = sy.language || 'ru-RU'; u.pitch = Math.min(2, Math.max(0.3, sy.pitch || 1.3)); u.rate = Math.min(2.5, Math.max(0.3, sy.rate || 1.05));
        if (sy.voice) { const v = speechSynthesis.getVoices().find((x) => x.name === sy.voice); if (v) u.voice = v; }
        speechSynthesis.speak(u);
      } catch (_) {}
      return;
    }
    try {
      const r = await miku.invoke('voice:tts', text); if (!r || r.error) { console.warn('tts', r && r.error); return; }
      cur = new Audio('data:' + r.mime + ';base64,' + r.data); cur.play().catch(() => {});
    } catch (_) {}
  }
  return { load, playChar, speak, stop, mode };
})();
