// What a hand feels and an ear hears. main.js calls play() with a cue; what is seen belongs to view.js and ui.js.
// Pulses are ranked, so a hover tick never cuts off "refused". Sounds are made here, quiet and placed at the event.

// pulse: [strength, ms, times]. rank: refused 3, commit 2, step 1, hover 0. gapMs: at most one per source in that time.
const cue = (pulse, rank, sound = null, gapMs = 0) => ({ pulse, rank, sound, gapMs });
export const CUES = {
  target: cue([0.15, 8, 1], 0), peek: cue([0.10, 5, 1], 0),
  press: cue([0.5, 25, 1], 1, 'click'), select: cue([0.5, 25, 1], 2, 'click'),
  'toggle-on': cue([0.3, 12, 1], 1, 'up'), 'toggle-off': cue([0.2, 10, 2], 1, 'down'),
  'hold-fill': cue([0.2, 10, 1], 1), menu: cue([0.5, 25, 1], 2, 'pop'),
  grab: cue([0.3, 15, 1], 1, 'low'), drop: cue([0.4, 20, 1], 2, 'high'),
  catch: cue([0.2, 6, 1], 1, 'tick', 60), strand: cue([0.25, 8, 1], 1, 'ratchet'),
  arrive: cue([0.3, 40, 1], 2, 'bloom'), remove: cue([0.4, 15, 2], 2, 'falling'), clear: cue([0.2, 10, 1], 1),
  hop: cue([0.35, 18, 1], 2, 'hop'), cut: cue([0.6, 22, 1], 2, 'cut'), whoosh: cue([0.4, 30, 1], 2, 'whoosh'), boom: cue([1, 60, 1], 2, 'boom'), notch: cue([0.35, 10, 1], 1, 'ratchet', 25), detent: cue([0.75, 45, 1], 2, 'click', 25), // a notch at which much happened
  shutter: cue([0.5, 20, 2], 2, 'shutter'),
  undo: cue([0.3, 15, 1], 2, 'fall'), redo: cue([0.3, 15, 1], 2, 'rise'), refused: cue([0.6, 12, 2], 3, 'knock'),
};

const PAUSE = 60, VOICES = 12, VOLUME = 0.22; // ms between two pulses; notes at once; quiet
// A sound is a few notes: [wave, from Hz, to Hz, ms, loudness, delay ms]
const SOUNDS = {
  click: [['triangle', 1500, 900, 28, 0.6, 0]], up: [['sine', 620, 930, 70, 0.6, 0]], down: [['sine', 780, 520, 70, 0.6, 0]],
  pop: [['sine', 320, 720, 60, 0.8, 0]], low: [['triangle', 300, 240, 45, 0.8, 0]], high: [['triangle', 700, 560, 45, 0.7, 0]],
  tick: [['sine', 700, 720, 35, 0.45, 0]], ratchet: [['square', 210, 180, 16, 0.25, 0]],
  bloom: [['sine', 392, 392, 260, 0.4, 0], ['sine', 494, 494, 260, 0.35, 50], ['sine', 587, 587, 320, 0.35, 100]],
  hop: [['sine', 294, 294, 240, 0.6, 0], ['triangle', 588, 588, 160, 0.2, 0]], cut: [['sawtooth', 1800, 240, 90, 0.35, 0], ['sine', 880, 1760, 60, 0.3, 20]],
  whoosh: [['sine', 180, 620, 260, 0.5, 0]], boom: [['sine', 120, 42, 340, 1, 0], ['triangle', 240, 70, 160, 0.5, 0]],
  shutter: [['square', 1900, 900, 18, 0.35, 0], ['square', 1300, 600, 26, 0.35, 70]],
  falling: [['triangle', 620, 230, 130, 0.6, 0]], fall: [['sine', 660, 440, 100, 0.5, 0]], rise: [['sine', 440, 660, 100, 0.5, 0]],
  knock: [['sine', 150, 95, 70, 1, 0], ['sine', 140, 90, 70, 0.8, 90]],
};
const makeContext = () => { const C = globalThis.AudioContext || globalThis.webkitAudioContext; return C ? new C({ latencyHint: 'interactive' }) : null; };
const turn = ([x, y, z, w], [a, b, c]) => { const u = 2 * (y * c - z * b), v = 2 * (z * a - x * c), t = 2 * (x * b - y * a); return [a + w * u + y * t - z * v, b + w * v + z * u - x * t, c + w * t + x * v - y * u]; };

export function createFeedback({ audio = makeContext, now = () => performance.now() } = {}) {
  let ctx = null, out = null, sound = true, haptics = true, loud = 1, dead = false;
  const running = new Map(), last = new Map(), voices = new Set(), none = {}; // running: gamepad -> { rank, until, timers }

  function pulse(c, source, force = 1) {
    const pad = source?.gamepad; if (!haptics || !c.pulse || !pad || source.kind === 'hand') return false;
    const motor = pad.hapticActuators?.[0]; if (typeof motor?.pulse !== 'function') return false;
    const t = now(), before = running.get(pad); if (before && t < before.until && before.rank > c.rank) return false;
    before?.timers.forEach(clearTimeout); const [least, ms, times] = c.pulse, power = Math.min(1, least * force), me = { rank: c.rank, until: t + ms * times + PAUSE * (times - 1), timers: [] };
    const fire = () => { try { motor.pulse(power, ms)?.catch?.(() => {}); return true; } catch { return false; } };
    if (!fire()) { running.delete(pad); return false; }
    for (let i = 1; i < times; i++) me.timers.push(setTimeout(fire, i * (ms + PAUSE)));
    running.set(pad, me); return true;
  }

  function note([wave, from, to, ms, loud, delay], at, pitch, force) {
    const t = ctx.currentTime + delay / 1000, end = t + ms / 1000, osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = wave; osc.frequency.setValueAtTime(from * pitch, t); osc.frequency.exponentialRampToValueAtTime(to * pitch, end);
    gain.gain.setValueAtTime(0.0001, t); gain.gain.exponentialRampToValueAtTime(loud * force, t + 0.004); gain.gain.exponentialRampToValueAtTime(0.0001, end + 0.02);
    osc.connect(gain); let tail = gain;
    if (at?.every?.(Number.isFinite) && ctx.createPanner) {
      const p = ctx.createPanner(); p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = 1; p.rolloffFactor = 0.5;
      if (p.positionX) { p.positionX.value = at[0]; p.positionY.value = at[1]; p.positionZ.value = at[2]; } else p.setPosition(...at);
      gain.connect(p); tail = p;
    }
    tail.connect(out); const v = { osc, tail }; voices.add(v); osc.onended = () => { voices.delete(v); try { tail.disconnect(); } catch { /* already gone */ } };
    osc.start(t); osc.stop(end + 0.03);
  }
  function ring(c, at, count, pitch, force = 1) {
    const notes = SOUNDS[c.sound]; if (!sound || !notes || !ctx || ctx.state !== 'running' || voices.size + notes.length > VOICES) return false;
    const up = Number.isFinite(pitch) ? Math.max(0, Math.min(1, pitch)) : c.sound === 'tick' && count > 1 ? Math.min(1, (count - 1) / 24) : 0; // each node caught sounds a little higher
    try { notes.forEach(n => note(n, at, 2 ** up, force)); return true; } catch { return false; }
  }

  function stop() {
    for (const [pad, r] of running) { r.timers.forEach(clearTimeout); if (now() < r.until) try { pad.hapticActuators[0].pulse(0, 1)?.catch?.(() => {}); } catch { /* no haptics */ } }
    running.clear(); last.clear(); for (const v of voices) { try { v.osc.stop(); v.tail.disconnect(); } catch { /* already over */ } } voices.clear();
  }

  return {
    /** power: how much stronger than usual it is felt and heard, for an event that has a size. */
    play(event, { source = null, at = null, count = 0, pitch, power = 1 } = {}) {
      const c = CUES[event]; if (!c || dead) return { pulse: false, sound: false };
      if (c.gapMs) { const who = source?.gamepad || source || none, seen = last.get(who) || {}; if (now() - (seen[event] ?? -Infinity) < c.gapMs) return { pulse: false, sound: false }; last.set(who, { ...seen, [event]: now() }); }
      return { pulse: pulse(c, source, power), sound: ring(c, at, count, pitch, power) };
    },
    async resume() {
      if (dead) return false;
      try {
        if (!ctx) { ctx = audio(); if (!ctx) return false; out = ctx.createGain(); out.gain.value = VOLUME * loud; out.connect(ctx.destination); }
        if (ctx.state !== 'running') await ctx.resume(); return ctx.state === 'running';
      } catch { return false; }
    },
    listener(p, q) {
      const l = ctx?.listener; if (!l) return; const f = turn(q, [0, 0, -1]), u = turn(q, [0, 1, 0]);
      try {
        if (l.positionX) { [l.positionX.value, l.positionY.value, l.positionZ.value] = p; [l.forwardX.value, l.forwardY.value, l.forwardZ.value] = f; [l.upX.value, l.upY.value, l.upZ.value] = u; } else { l.setPosition(...p); l.setOrientation(...f, ...u); }
      } catch { /* a bad pose for one frame is not worth a stop */ }
    },
    set(next) { if (Number.isFinite(next.volume)) { loud = Math.max(0, next.volume); if (out) out.gain.value = VOLUME * loud; } if (next.sound !== undefined) { sound = !!next.sound; if (!sound) { for (const v of voices) { try { v.osc.stop(); } catch { /* already over */ } } } } if (next.haptics !== undefined) { haptics = !!next.haptics; if (!haptics) { for (const r of running.values()) r.timers.forEach(clearTimeout); running.clear(); } } },
    stop,
    dispose() { if (dead) return; stop(); dead = true; try { ctx?.close?.()?.catch?.(() => {}); } catch { /* already closed */ } ctx = out = null; },
  };
}
