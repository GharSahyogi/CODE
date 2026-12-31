/* ruido 0.2.8 by Ana (https://ruido.ana.sh), packed into one file.
MIT License

Copyright (c) 2026 ruido contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
(function () {
const M = {};
M['chunk-47Q2M7PZ.js'] = (function () {
// src/core/effect.ts
function defineEffect(definition) {
  return {
    kind: definition.kind,
    mode: definition.mode,
    mix: Math.min(1, Math.max(0, definition.mix ?? (definition.mode === "send" ? 0.25 : 1))),
    tail: Math.max(0, definition.tail ?? 0),
    build: definition.build
  };
}
var SEND_LINGER = 0.5;
var sends = /* @__PURE__ */ new WeakMap();
function entry(context, effect, destination) {
  let cache = sends.get(context);
  if (!cache) sends.set(context, cache = /* @__PURE__ */ new Map());
  const existing = cache.get(effect);
  if (existing) return existing;
  const nodes = effect.build(context);
  nodes.output.connect(destination);
  const created = { nodes, users: 0 };
  cache.set(effect, created);
  return created;
}
function sharedSend(context, effect, destination) {
  return entry(context, effect, destination).nodes;
}
function acquireSend(context, effect, destination) {
  const send = entry(context, effect, destination);
  if (send.timer !== void 0) clearTimeout(send.timer);
  send.timer = void 0;
  send.users += 1;
  return send.nodes;
}
function releaseSend(context, effect) {
  const cache = sends.get(context);
  const send = cache?.get(effect);
  if (!cache || !send || send.users === 0) return;
  send.users -= 1;
  if (send.users > 0) return;
  send.timer = setTimeout(() => {
    if (send.users > 0 || cache.get(effect) !== send) return;
    cache.delete(effect);
    send.nodes.output.disconnect();
  }, (effect.tail + SEND_LINGER) * 1e3);
}
function insert(context, effect, source) {
  const nodes = effect.build(context);
  const output = context.createGain();
  if (effect.mix >= 1) {
    source.connect(nodes.input);
    nodes.output.connect(output);
    return output;
  }
  const dry = context.createGain();
  dry.gain.value = 1 - effect.mix;
  const wet = context.createGain();
  wet.gain.value = effect.mix;
  source.connect(dry).connect(output);
  source.connect(nodes.input);
  nodes.output.connect(wet).connect(output);
  return output;
}
return {acquireSend: acquireSend, defineEffect: defineEffect, insert: insert, releaseSend: releaseSend, sharedSend: sharedSend};
})();
M['chunk-FQ7SDB3Y.js'] = (function () {
// src/core/random.ts
function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = state + 1831565813 >>> 0;
    let mixed = Math.imul(state ^ state >>> 15, 1 | state);
    mixed = mixed + Math.imul(mixed ^ mixed >>> 7, 61 | mixed) ^ mixed;
    return ((mixed ^ mixed >>> 14) >>> 0) / 2 ** 32;
  };
}
var nudge = (amount, random = Math.random) => 1 + (random() * 2 - 1) * amount;
return {nudge: nudge, seeded: seeded};
})();
M['chunk-L7I56JRA.js'] = (function () {
const { defineEffect } = M['chunk-47Q2M7PZ.js'];
const { seeded } = M['chunk-FQ7SDB3Y.js'];

// src/effects/reverb.ts
var EARLY_TAPS = 10;
var EARLY_WINDOW = 0.045;
function fillImpulse(left, right, rate, { decay = 1.2, predelay = 0.01, damping = 0.5, width = 1, seed = 7 }) {
  const fall = Math.log(1e3) / Math.max(0.05, decay);
  const darken = 1 + damping * 12;
  const start = Math.floor(predelay * rate);
  const channels = [left, right];
  channels.forEach((data, channel) => {
    const random = seeded(seed + channel * 7919);
    let low = 0;
    let energy = 0;
    for (let i = start; i < data.length; i++) {
      const t = (i - start) / rate;
      const coefficient = Math.exp(-darken * t / Math.max(0.05, decay));
      low += coefficient * (random() * 2 - 1 - low);
      data[i] = low * Math.exp(-fall * t);
    }
    for (let tap = 0; tap < EARLY_TAPS; tap++) {
      const at = start + Math.floor(random() * EARLY_WINDOW * rate);
      if (at < data.length) data[at] = (data[at] ?? 0) + (random() * 2 - 1) * 0.6 * (1 - tap / EARLY_TAPS);
    }
    for (let i = 0; i < data.length; i++) energy += (data[i] ?? 0) ** 2;
    const scale = energy > 0 ? 1 / Math.sqrt(energy) : 0;
    for (let i = 0; i < data.length; i++) data[i] = (data[i] ?? 0) * scale;
  });
  const blend = Math.min(1, Math.max(0, width));
  for (let i = 0; i < right.length; i++) {
    const l = left[i] ?? 0;
    const r = right[i] ?? 0;
    const mid = (l + r) / 2;
    left[i] = mid + (l - mid) * blend;
    right[i] = mid + (r - mid) * blend;
  }
}
function reverb(options = {}) {
  const decay = options.decay ?? 1.2;
  const predelay = options.predelay ?? 0.01;
  return defineEffect({
    kind: "reverb",
    mode: "send",
    mix: options.mix ?? 0.25,
    tail: decay + predelay,
    build(context) {
      const rate = context.sampleRate;
      const length = Math.max(1, Math.ceil((decay + predelay) * rate));
      const impulse = context.createBuffer(2, length, rate);
      fillImpulse(impulse.getChannelData(0), impulse.getChannelData(1), rate, options);
      const tone = context.createBiquadFilter();
      tone.type = "lowpass";
      tone.frequency.value = options.tone ?? 6e3;
      tone.Q.value = 0.5;
      const convolver = context.createConvolver();
      convolver.normalize = false;
      convolver.buffer = impulse;
      tone.connect(convolver);
      return { input: tone, output: convolver };
    }
  });
}
function room(options = {}) {
  return reverb({ decay: 0.32, predelay: 8e-3, damping: 0.6, tone: 3800, mix: 0.08, ...options });
}
function hall(options = {}) {
  return reverb({ decay: 2.4, predelay: 0.025, damping: 0.45, tone: 5e3, mix: 0.22, ...options });
}
return {fillImpulse: fillImpulse, hall: hall, reverb: reverb, room: room};
})();
M['chunk-DIKASXDS.js'] = (function () {
const { room } = M['chunk-L7I56JRA.js'];

// src/core/cue.ts
var EMPHASIS_GAIN = { subtle: 0.8, normal: 1, strong: 1.12 };
var RANK = { subtle: 0, normal: 1, strong: 2 };
var defaultSpace = room();
function flatten(inputs, into = []) {
  for (const input of inputs) {
    if (Array.isArray(input)) flatten(input, into);
    else into.push(input);
  }
  return into;
}
function isCue(value) {
  return typeof value === "object" && value !== null && value.__ruido === "cue";
}
function isTheme(value) {
  return typeof value === "object" && value !== null && value.__ruido === "theme";
}
function isDefinition(sound) {
  return "layers" in sound;
}
function defineKeys(keys) {
  return Object.fromEntries(Object.entries(keys).map(([key, sound]) => [key, isDefinition(sound) ? defineCue(sound) : sound]));
}
function isFinished(cue) {
  if (cue.release && !isCue(cue.release)) return false;
  return Object.values(cue.keys ?? {}).every((sound) => !isDefinition(sound) || isCue(sound));
}
function defineCue(definition) {
  if (isCue(definition) && isFinished(definition)) return definition;
  return {
    layers: flatten(definition.layers),
    gain: definition.gain ?? 1,
    ...definition.vary ? { vary: definition.vary } : {},
    room: definition.room ?? 1,
    retrigger: definition.retrigger ?? "replace",
    minInterval: definition.minInterval ?? 0.02,
    effects: definition.effects ?? [],
    ...definition.keys ? { keys: defineKeys(definition.keys) } : {},
    ...definition.release ? { release: defineCue(definition.release) } : {},
    __ruido: "cue"
  };
}
function arrange(layers, emphasis) {
  const rank = RANK[emphasis] ?? RANK.normal;
  return layers.filter((layer) => !layer.from || RANK[layer.from] <= rank);
}
function cueLength(cue, emphasis = "strong", stretch = 1) {
  const layers = arrange(cue.layers, emphasis);
  if (layers.length === 0) return 0;
  return Math.max(...layers.map((layer) => (layer.offset + layer.length) * stretch));
}
function defineTheme(definition) {
  const base = definition.extends;
  const cues = { ...base?.cues ?? {} };
  for (const [name, cue] of Object.entries(definition.cues)) cues[name] = defineCue(cue);
  return {
    name: definition.name,
    cues,
    gain: definition.gain ?? base?.gain ?? 1,
    room: definition.room ?? base?.room ?? 1,
    space: definition.space !== void 0 ? definition.space : base?.space ?? defaultSpace,
    __ruido: "theme"
  };
}
function chainTails(effects, start) {
  let linger = start;
  let tail = start;
  for (const effect of effects) {
    if (effect.mode === "insert") linger += effect.tail;
    else if (effect.mix > 0) tail = Math.max(tail, linger + effect.tail);
  }
  return { tail: Math.max(tail, linger), linger };
}
function activeSpace(cue, theme) {
  return theme.space && theme.space.mix * cue.room * theme.room > 0 ? theme.space : null;
}
function effectTails(cue, layers, space) {
  let tail = 0;
  let groups = 0;
  const seen = /* @__PURE__ */ new Set();
  for (const layer of layers) {
    if (!layer.effects?.length || seen.has(layer.effects)) continue;
    seen.add(layer.effects);
    const group = chainTails(layer.effects, 0);
    tail = Math.max(tail, group.tail);
    groups = Math.max(groups, group.linger);
  }
  const chain = chainTails(cue.effects, groups);
  tail = Math.max(tail, chain.tail, space ? chain.linger + space.tail : 0);
  return { tail, linger: chain.linger };
}
function cueTail(cue, emphasis, space) {
  return effectTails(cue, arrange(cue.layers, emphasis), space).tail;
}
return {EMPHASIS_GAIN: EMPHASIS_GAIN, activeSpace: activeSpace, arrange: arrange, cueLength: cueLength, cueTail: cueTail, defineCue: defineCue, defineTheme: defineTheme, effectTails: effectTails, isCue: isCue, isTheme: isTheme};
})();
M['chunk-EV4Y4ZG2.js'] = (function () {
// src/core/envelope.ts
var LN_1000 = Math.log(1e3);
var timeConstant = (seconds) => Math.max(seconds, 1e-4) / LN_1000;
var clamp = (value, min, max) => Math.min(max, Math.max(min, value));
function resolveEnvelope(options, defaults = {}) {
  const pick = (key, fallback) => options[key] ?? defaults[key] ?? fallback;
  return {
    attack: Math.max(5e-4, pick("attack", 2e-3)),
    decay: Math.max(1e-3, pick("decay", 0.2)),
    sustain: clamp(pick("sustain", 0), 0, 1),
    release: Math.max(5e-3, pick("release", 0.15)),
    hold: Math.max(0, pick("hold", 0.4)),
    peak: Math.max(0, pick("peak", 0.2))
  };
}
function stretchEnvelope(env, stretch) {
  if (stretch === 1) return env;
  return {
    ...env,
    attack: env.attack * stretch,
    decay: env.decay * stretch,
    release: env.release * stretch,
    hold: env.hold * stretch
  };
}
function envelopeLength(env) {
  return env.sustain > 0 ? env.attack + env.hold + env.release : env.attack + env.decay;
}
function envelopeValue(env, peak, elapsed) {
  if (elapsed <= 0) return 0;
  if (elapsed < env.attack) return peak * elapsed / env.attack;
  const target = env.sustain * peak;
  return target + (peak - target) * Math.exp(-(elapsed - env.attack) / timeConstant(env.decay));
}
function scheduleEnvelope(param, env, peak, start, held) {
  param.setValueAtTime(0, start);
  param.linearRampToValueAtTime(peak, start + env.attack);
  param.setTargetAtTime(env.sustain * peak, start + env.attack, timeConstant(env.decay));
  let end = env.sustain > 0 ? Infinity : start + env.attack + env.decay;
  let released = false;
  let rampEnd = start + env.attack;
  const cut = (at) => {
    param.cancelScheduledValues(at);
    if (at <= start || at >= rampEnd) return;
    param.linearRampToValueAtTime(envelopeValue(env, peak, at - start), at);
    rampEnd = at;
  };
  const release = (at) => {
    if (released || env.sustain === 0) return end;
    released = true;
    const time = Math.max(at, start);
    cut(time);
    param.setValueAtTime(envelopeValue(env, peak, time - start), time);
    param.setTargetAtTime(0, time, timeConstant(env.release));
    end = time + env.release;
    return end;
  };
  if (!held && env.sustain > 0) release(start + env.attack + env.hold);
  return {
    get end() {
      return end;
    },
    release,
    cut
  };
}

// src/core/layer.ts
var STOP_PADDING = 0.05;
var STOP_FADE = 6e-3;
var MODULATION_FADE_IN = 0.12;
var clamp2 = (value, min, max) => Math.min(max, Math.max(min, value));
var finite = (value, fallback) => value !== void 0 && Number.isFinite(value) ? value : fallback;
function clampFrequency(context, frequency) {
  return clamp2(frequency, 10, context.sampleRate / 2 * 0.95);
}
function glide(context, param, from, to, duration, start) {
  param.setValueAtTime(clampFrequency(context, from), start);
  if (to === void 0) return;
  param.exponentialRampToValueAtTime(clampFrequency(context, to), start + Math.max(1e-3, duration));
}
function modulate(rc, modulation, target, depth) {
  const { context, time } = rc;
  const lfo = context.createOscillator();
  lfo.frequency.value = modulation.rate;
  const amount = context.createGain();
  const onset = time + (modulation.delay ?? 0) * rc.stretch;
  amount.gain.setValueAtTime(0, time);
  amount.gain.setValueAtTime(0, onset);
  amount.gain.linearRampToValueAtTime(depth, onset + MODULATION_FADE_IN);
  lfo.connect(amount).connect(target);
  lfo.start(time);
  return lfo;
}
function createFilter(rc, filter, env) {
  const { context, time } = rc;
  const node = context.createBiquadFilter();
  node.type = filter.type ?? "lowpass";
  const scale = (filter.track === false ? 1 : rc.pitch) * rc.force;
  const glideTo = filter.glideTo === void 0 ? void 0 : filter.glideTo * scale;
  const glideTime = filter.glideTime === void 0 ? env.attack + env.decay : filter.glideTime * rc.stretch;
  glide(context, node.frequency, filter.frequency * scale, glideTo, glideTime, time);
  if (filter.q !== void 0) node.Q.value = filter.q;
  return node;
}
function buildChain(rc, options, baseEnv) {
  const { context, time } = rc;
  const env = stretchEnvelope(baseEnv, rc.stretch);
  const amp = context.createGain();
  const scheduled = scheduleEnvelope(amp.gain, env, env.peak * rc.force, time, rc.held);
  if (options.pan) {
    const panner = context.createStereoPanner();
    panner.pan.value = clamp2(options.pan, -1, 1);
    amp.connect(panner).connect(rc.destination);
  } else {
    amp.connect(rc.destination);
  }
  let input = amp;
  const modulators = [];
  if (options.tremolo && options.tremolo.depth > 0) {
    const depth = clamp2(options.tremolo.depth, 0, 1);
    const tremolo = context.createGain();
    tremolo.gain.value = 1 - depth / 2;
    modulators.push(modulate(rc, options.tremolo, tremolo.gain, depth / 2));
    tremolo.connect(input);
    input = tremolo;
  }
  if (options.filter) {
    const filter = createFilter(rc, options.filter, env);
    filter.connect(input);
    input = filter;
  }
  return {
    input,
    env,
    voice(sources) {
      const all = [...sources, ...modulators];
      const stopAt = (at) => {
        for (const source of all) {
          try {
            source.stop(at);
          } catch {
          }
        }
      };
      if (Number.isFinite(scheduled.end)) stopAt(scheduled.end + STOP_PADDING);
      return {
        get end() {
          return scheduled.end;
        },
        release(at) {
          const end = scheduled.release(at);
          if (Number.isFinite(end)) stopAt(end + STOP_PADDING);
          return end;
        },
        stop(at) {
          scheduled.cut(at);
          amp.gain.setTargetAtTime(0, at, STOP_FADE);
          stopAt(at + STOP_FADE * 8);
        }
      };
    }
  };
}
function defineLayer(kind, options, defaults, render) {
  const env = resolveEnvelope(options, defaults);
  return {
    kind,
    offset: Math.max(0, options.offset ?? 0),
    length: envelopeLength(env),
    ...options.from ? { from: options.from } : {},
    ...options.effects?.length ? { effects: options.effects } : {},
    render: (rc) => render(rc, env)
  };
}
return {buildChain: buildChain, clamp: clamp2, defineLayer: defineLayer, finite: finite, glide: glide, modulate: modulate, timeConstant: timeConstant};
})();
M['chunk-QZWYYKJX.js'] = (function () {
const { defineLayer, buildChain } = M['chunk-EV4Y4ZG2.js'];

// src/layers/noise.ts
function noise(options = {}) {
  const filter = options.frequency === void 0 ? void 0 : {
    type: options.type ?? "bandpass",
    frequency: options.frequency,
    ...options.q !== void 0 ? { q: options.q } : {},
    ...options.glideTo !== void 0 ? { glideTo: options.glideTo } : {},
    ...options.glideTime !== void 0 ? { glideTime: options.glideTime } : {},
    ...options.track !== void 0 ? { track: options.track } : {}
  };
  return defineLayer("noise", options, { decay: 0.02 }, (rc, baseEnv) => {
    const chain = buildChain(rc, { ...options, ...filter ? { filter } : {} }, baseEnv);
    const buffer = rc.noise(options.color ?? "white");
    const source = rc.context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(chain.input);
    source.start(rc.time, rc.random() * buffer.duration);
    return chain.voice([source]);
  });
}
return {noise: noise};
})();
M['chunk-X6EYWDFJ.js'] = (function () {
const { defineLayer, buildChain, glide, modulate } = M['chunk-EV4Y4ZG2.js'];

// src/layers/tone.ts
function tone(options) {
  return defineLayer("tone", options, {}, (rc, baseEnv) => {
    const chain = buildChain(rc, options, baseEnv);
    const { context, time } = rc;
    const oscillator = context.createOscillator();
    oscillator.type = options.waveform ?? "sine";
    const glideTime = options.glideTime === void 0 ? chain.env.attack + chain.env.decay : options.glideTime * rc.stretch;
    glide(
      context,
      oscillator.frequency,
      options.frequency * rc.pitch,
      options.glideTo === void 0 ? void 0 : options.glideTo * rc.pitch,
      glideTime,
      time
    );
    if (options.detune) oscillator.detune.value = options.detune;
    const sources = [oscillator];
    if (options.vibrato && options.vibrato.depth > 0) {
      sources.push(modulate(rc, options.vibrato, oscillator.detune, options.vibrato.depth));
    }
    oscillator.connect(chain.input);
    oscillator.start(time);
    return chain.voice(sources);
  });
}
return {tone: tone};
})();
M['chunk-PUM6UFEA.js'] = (function () {
const { noise } = M['chunk-QZWYYKJX.js'];
const { tone } = M['chunk-X6EYWDFJ.js'];

// src/layers/struck.ts
var materials = {
  glass: [[1, 1], [2.756, 0.3], [5.404, 0.1]],
  marimba: [[1, 1], [3.99, 0.22], [9.85, 0.04]],
  bell: [[0.5, 0.3], [1, 1], [1.19, 0.4], [1.5, 0.22], [2, 0.3], [2.51, 0.14], [3.01, 0.08]],
  metal: [[1, 1], [1.594, 0.45], [2.136, 0.32], [2.296, 0.2], [2.653, 0.14]],
  wood: [[1, 1], [2.57, 0.18], [4.2, 0.05]]
};
var SHORTEST_MODE = 0.03;
var ORNAMENT_LEVEL = 0.5;
var STRIKE_ATTACK = 25e-4;
function struck(options) {
  const {
    frequency,
    material = "glass",
    hardness = 2500,
    contact,
    damping = 0.75,
    ceiling = 6e3,
    shimmer = 0,
    decay = 0.4,
    peak = 0.1,
    attack = STRIKE_ATTACK,
    from,
    offset,
    pan,
    effects
  } = options;
  const modes = typeof material === "string" ? materials[material] : material;
  const shared = {
    ...offset !== void 0 ? { offset } : {},
    ...pan !== void 0 ? { pan } : {},
    ...effects ? { effects } : {}
  };
  const layers = modes.filter(([ratio]) => frequency * ratio <= ceiling).map(([ratio, level]) => {
    const ornament = level < ORNAMENT_LEVEL;
    const layerFrom = ornament ? from ?? "normal" : from;
    return tone({
      ...shared,
      frequency: frequency * ratio,
      attack,
      decay: Math.max(SHORTEST_MODE, decay / Math.max(ratio, 1) ** damping),
      peak: peak * level,
      ...layerFrom ? { from: layerFrom } : {}
    });
  });
  if (shimmer > 0) {
    layers.push(
      tone({
        ...shared,
        frequency,
        detune: shimmer,
        attack,
        decay: decay * 0.9,
        peak: peak * 0.5,
        from: from ?? "normal"
      })
    );
  }
  if (hardness > 0) {
    layers.push(
      noise({
        ...shared,
        type: "lowpass",
        frequency: hardness,
        q: 0.5,
        track: false,
        attack: 8e-4,
        decay: 4e-3,
        peak: contact ?? peak * 1.2,
        ...from ? { from } : {}
      })
    );
  }
  return layers;
}
return {materials: materials, struck: struck};
})();
M['chunk-IW3UUCOJ.js'] = (function () {
const { noise } = M['chunk-QZWYYKJX.js'];
const { tone } = M['chunk-X6EYWDFJ.js'];

// src/layers/kit.ts
var KNOCK_DROP = 1.6;
var KNOCK_DROP_TIME = 0.018;
function knock(frequency, options = {}) {
  return tone({
    attack: 1e-3,
    decay: 0.03,
    peak: 0.2,
    ...options,
    frequency: frequency * KNOCK_DROP,
    glideTo: frequency,
    glideTime: KNOCK_DROP_TIME
  });
}
function tick(frequency, options = {}) {
  return noise({ type: "bandpass", q: 1.2, attack: 8e-4, decay: 5e-3, peak: 0.25, ...options, frequency });
}
function click(frequency, options = {}) {
  const peak = options.peak ?? 0.3;
  return [
    noise({ type: "bandpass", q: 8, attack: 8e-4, decay: 6e-3, ...options, peak, frequency }),
    noise({ type: "bandpass", q: 2, attack: 8e-4, decay: 6e-3, ...options, peak: peak * 0.5, frequency: frequency * 0.66 })
  ];
}
function air(from, to, options = {}) {
  const decay = options.decay ?? 0.2;
  return noise({
    type: "bandpass",
    q: 1.4,
    attack: 0.012,
    peak: 0.2,
    color: "pink",
    ...options,
    decay,
    frequency: from,
    glideTo: to,
    glideTime: options.attack !== void 0 ? options.attack + decay : 0.012 + decay
  });
}
function thud(frequency, options = {}) {
  return noise({ type: "lowpass", q: 0.7, attack: 1e-3, decay: 0.05, peak: 0.3, color: "brown", ...options, frequency });
}
return {air: air, click: click, knock: knock, thud: thud, tick: tick};
})();
M['chunk-QFB6L2RC.js'] = (function () {
const { defineTheme } = M['chunk-DIKASXDS.js'];
const { struck } = M['chunk-PUM6UFEA.js'];
const { thud, air, tick, knock } = M['chunk-IW3UUCOJ.js'];
const { noise } = M['chunk-QZWYYKJX.js'];
const { tone } = M['chunk-X6EYWDFJ.js'];

// src/themes/glass.ts
var glass = defineTheme({
  name: "glass",
  cues: {
    tap: {
      gain: 0.94,
      vary: { pitch: 0.012, level: 0.12 },
      layers: [
        tick(4500, { peak: 0.12, from: "normal" }),
        struck({ frequency: 1174.66, material: "glass", decay: 0.18, peak: 0.07, shimmer: 9, hardness: 0 }),
        knock(300, { decay: 0.026, peak: 0.16, from: "normal" }),
        struck({ frequency: 587.33, material: "glass", decay: 0.26, peak: 0.06, hardness: 0, from: "strong" }),
        knock(150, { decay: 0.05, peak: 0.14, from: "strong" })
      ]
    },
    type: {
      gain: 2.7,
      minInterval: 0.035,
      vary: { pitch: 0.07, level: 0.2 },
      layers: [
        noise({ type: "bandpass", frequency: 3900, q: 1.4, attack: 15e-4, decay: 5e-3, peak: 0.09 }),
        noise({ type: "bandpass", frequency: 1550, q: 3.5, attack: 8e-4, decay: 0.014, peak: 0.42, from: "normal" }),
        noise({ type: "bandpass", frequency: 310, q: 2.5, attack: 15e-4, decay: 0.026, peak: 0.6 }),
        noise({ type: "bandpass", frequency: 140, q: 2, attack: 2e-3, decay: 0.04, peak: 0.7, from: "strong" })
      ]
    },
    select: {
      gain: 1.23,
      vary: { pitch: 0.01, level: 0.08 },
      layers: [
        tick(2800, { q: 2.2, decay: 75e-4, peak: 0.22, from: "normal" }),
        knock(415, { decay: 0.02, peak: 0.24 }),
        struck({ frequency: 1661, material: "glass", decay: 0.06, peak: 0.025, hardness: 0, from: "normal" }),
        knock(208, { decay: 0.032, peak: 0.2, from: "strong" })
      ]
    },
    toggle: {
      gain: 0.81,
      layers: [
        tick(1830, { q: 1.6, decay: 0.015, peak: 0.24 }),
        knock(330, { decay: 0.034, peak: 0.3 }),
        tick(3150, { q: 1.6, decay: 0.012, peak: 0.16, offset: 0.012, from: "normal" }),
        knock(165, { decay: 0.04, peak: 0.2, from: "strong" })
      ]
    },
    open: {
      gain: 1.48,
      room: 1.4,
      layers: [
        air(700, 2600, { attack: 0.03, decay: 0.2, peak: 0.16 }),
        struck({ frequency: 1318.5, material: "glass", decay: 0.32, peak: 0.05, offset: 0.05, hardness: 1800, contact: 0.04 }),
        struck({ frequency: 659.25, material: "glass", decay: 0.4, peak: 0.045, offset: 0.05, hardness: 0, from: "strong" })
      ]
    },
    close: {
      gain: 1.74,
      layers: [
        air(2400, 600, { attack: 0.01, decay: 0.18, peak: 0.15 }),
        struck({ frequency: 587.33, material: "glass", decay: 0.16, peak: 0.055, offset: 0.03, hardness: 1200, contact: 0.04 }),
        thud(220, { decay: 0.06, peak: 0.22, offset: 0.03, from: "strong" })
      ]
    },
    success: {
      gain: 0.99,
      room: 2,
      retrigger: "stack",
      layers: [
        struck({ frequency: 1046.5, material: "glass", decay: 0.7, peak: 0.07, shimmer: 6, hardness: 2200, contact: 0.05 }),
        struck({ frequency: 1567.98, material: "glass", decay: 0.8, peak: 0.06, offset: 0.075, hardness: 2200, contact: 0.04 }),
        struck({ frequency: 2093, material: "glass", decay: 0.9, peak: 0.04, offset: 0.15, hardness: 0, from: "strong" }),
        tone({ frequency: 523.25, attack: 0.04, decay: 0.9, peak: 0.03, from: "strong" })
      ]
    },
    warning: {
      gain: 1.67,
      room: 1.5,
      layers: [
        struck({ frequency: 880, material: "glass", decay: 0.45, peak: 0.07, hardness: 2e3, contact: 0.05 }),
        struck({ frequency: 880, material: "glass", decay: 0.5, peak: 0.055, offset: 0.14, hardness: 2e3, contact: 0.04, from: "normal" }),
        struck({ frequency: 659.25, material: "glass", decay: 0.5, peak: 0.04, offset: 0.14, hardness: 0, from: "strong" })
      ]
    },
    error: {
      gain: 1.04,
      layers: [
        struck({ frequency: 392, material: "marimba", decay: 0.24, peak: 0.12, hardness: 1200, contact: 0.06 }),
        struck({ frequency: 311.13, material: "marimba", decay: 0.32, peak: 0.12, offset: 0.09, hardness: 1200, contact: 0.06 }),
        thud(380, { decay: 0.05, peak: 0.18, from: "normal" }),
        struck({ frequency: 155.56, material: "marimba", decay: 0.4, peak: 0.1, offset: 0.09, hardness: 0, from: "strong" })
      ]
    },
    notify: {
      gain: 1.4,
      room: 2.4,
      retrigger: "stack",
      layers: [
        struck({ frequency: 1760, material: "glass", decay: 1.1, peak: 0.055, shimmer: 5, hardness: 3e3, contact: 0.04 }),
        struck({ frequency: 2637, material: "glass", decay: 1.2, peak: 0.04, offset: 0.09, hardness: 0, from: "normal" }),
        struck({ frequency: 880, material: "glass", decay: 1.3, peak: 0.04, hardness: 0, from: "strong" })
      ]
    },
    loading: {
      gain: 1.41,
      room: 1.5,
      minInterval: 0,
      layers: [
        tone({ frequency: 220, attack: 0.3, decay: 0.4, sustain: 0.7, release: 0.5, hold: 1.2, peak: 0.05, tremolo: { rate: 3.2, depth: 0.35 } }),
        tone({ frequency: 330, detune: 4, attack: 0.4, decay: 0.4, sustain: 0.6, release: 0.6, hold: 1.2, peak: 0.03, tremolo: { rate: 2.4, depth: 0.4, delay: 0.1 } }),
        noise({ color: "pink", type: "bandpass", frequency: 1200, q: 0.8, attack: 0.4, decay: 0.3, sustain: 0.8, release: 0.5, hold: 1.2, peak: 0.02, from: "normal" }),
        tone({ frequency: 110, attack: 0.5, decay: 0.5, sustain: 0.7, release: 0.7, hold: 1.2, peak: 0.04, from: "strong" })
      ]
    }
  }
});
return {glass: glass};
})();
M['chunk-572FCWIH.js'] = (function () {
const { glass } = M['chunk-QFB6L2RC.js'];
const { isTheme, isCue, arrange, EMPHASIS_GAIN, activeSpace, effectTails } = M['chunk-DIKASXDS.js'];
const { insert, releaseSend, sharedSend, acquireSend } = M['chunk-47Q2M7PZ.js'];
const { nudge, seeded } = M['chunk-FQ7SDB3Y.js'];
const { finite, clamp } = M['chunk-EV4Y4ZG2.js'];

// src/core/registry.ts
var themes = /* @__PURE__ */ new Map([[glass.name, glass]]);
var current = glass;
function registerTheme(theme) {
  themes.set(theme.name, theme);
}
function setTheme(theme) {
  if (isTheme(theme)) {
    registerTheme(theme);
    current = theme;
    return;
  }
  const found = themes.get(theme);
  if (found) current = found;
}
function getTheme(name) {
  if (name === void 0) return current;
  if (isTheme(name)) {
    if (!themes.has(name.name)) registerTheme(name);
    return name;
  }
  return themes.get(name) ?? current;
}
function listThemes() {
  return [...themes.keys()];
}
function resolveCue(cue, theme) {
  const active2 = getTheme(theme);
  if (isCue(cue)) return { cue, key: cue, theme: active2 };
  if (typeof cue !== "string") return null;
  const found = Object.prototype.hasOwnProperty.call(active2.cues, cue) ? active2.cues[cue] : void 0;
  return found ? { cue: found, key: cue, theme: active2 } : null;
}

// src/core/output.ts
var SUBSONIC_HZ = 35;
var CLIP_KNEE = 0.75;
var CLIP_POINTS = 2049;
var NOISE_SECONDS = 2;
function softClip(level) {
  const over = Math.abs(level) - CLIP_KNEE;
  if (over <= 0) return level;
  const shoulder = 1 - CLIP_KNEE;
  return Math.sign(level) * (CLIP_KNEE + shoulder * Math.tanh(over / shoulder));
}
function createBus(context2, volume2 = 1) {
  const input = context2.createGain();
  const level = context2.createGain();
  level.gain.value = volume2;
  const subsonic = context2.createBiquadFilter();
  subsonic.type = "highpass";
  subsonic.frequency.value = SUBSONIC_HZ;
  subsonic.Q.value = 0.5;
  const compressor = context2.createDynamicsCompressor();
  compressor.threshold.value = -12;
  compressor.knee.value = 8;
  compressor.ratio.value = 4;
  compressor.attack.value = 2e-3;
  compressor.release.value = 0.12;
  const clip = context2.createWaveShaper();
  clip.curve = Float32Array.from({ length: CLIP_POINTS }, (_, i) => softClip(2 * i / (CLIP_POINTS - 1) - 1));
  input.connect(subsonic).connect(compressor).connect(clip).connect(level).connect(context2.destination);
  return { input, level };
}
var noiseCache = /* @__PURE__ */ new WeakMap();
var NOISE_SEEDS = { white: 1, pink: 2, brown: 3 };
function fillNoise(data, color, seed = NOISE_SEEDS[color]) {
  const random = seeded(seed);
  if (color === "white") {
    for (let i = 0; i < data.length; i++) data[i] = random() * 2 - 1;
    return;
  }
  if (color === "pink") {
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < data.length; i++) {
      const white = random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
    return;
  }
  let last = 0;
  for (let i = 0; i < data.length; i++) {
    last = (last + 0.02 * (random() * 2 - 1)) / 1.02;
    data[i] = last * 3.5;
  }
}
function getNoise(context2, color) {
  let cache = noiseCache.get(context2);
  if (!cache) noiseCache.set(context2, cache = /* @__PURE__ */ new Map());
  const cached = cache.get(color);
  if (cached) return cached;
  const length = Math.max(1, Math.floor(NOISE_SECONDS * context2.sampleRate));
  const buffer = context2.createBuffer(1, length, context2.sampleRate);
  fillNoise(buffer.getChannelData(0), color);
  cache.set(color, buffer);
  return buffer;
}

// src/core/render.ts
var EMPHASES = ["subtle", "normal", "strong"];
function toEmphasis(value) {
  return EMPHASES.includes(value) ? value : "normal";
}
function renderCue(context2, bus2, cue, theme, options, held, startTime) {
  const emphasis = toEmphasis(options.emphasis);
  const layers = arrange(cue.layers, emphasis);
  if (layers.length === 0) return null;
  const { vary } = cue;
  const pitch = 2 ** (finite(options.pitch, 0) / 12) * (vary?.pitch ? nudge(vary.pitch) : 1);
  const force = vary?.level ? nudge(vary.level) : 1;
  const stretch = Math.max(0.1, finite(options.stretch, 1)) * (vary?.time ? nudge(vary.time) : 1);
  const master = context2.createGain();
  const level = cue.gain * theme.gain * EMPHASIS_GAIN[emphasis] * clamp(finite(options.volume, 1), 0, 1);
  master.gain.value = level;
  const pan = options.pan ? clamp(options.pan, -1, 1) : 0;
  const space = activeSpace(cue, theme);
  const { tail, linger } = effectTails(cue, layers, space);
  const owned = [master];
  const faders = [master.gain];
  let used = [];
  const tap = (from, effect, amount, panned) => {
    if (amount <= 0) return null;
    const gain = context2.createGain();
    gain.gain.value = amount;
    owned.push(gain);
    let node = from.connect(gain);
    if (pan && !panned) {
      const panner = context2.createStereoPanner();
      panner.pan.value = pan;
      owned.push(panner);
      node = node.connect(panner);
    }
    node.connect(acquireSend(context2, effect, bus2.input).input);
    used.push(effect);
    return gain.gain;
  };
  let output = master;
  const sends = [];
  for (const effect of cue.effects) {
    if (effect.mode === "insert") {
      output = insert(context2, effect, output);
      owned.push(output);
    } else sends.push({ effect, from: output });
  }
  const chainEnd = output;
  if (pan) {
    const panner = context2.createStereoPanner();
    panner.pan.value = pan;
    output.connect(panner);
    output = panner;
    owned.push(panner);
  }
  output.connect(bus2.input);
  for (const { effect, from } of sends) {
    if (from === chainEnd) tap(output, effect, effect.mix, true);
    else tap(from, effect, effect.mix, false);
  }
  if (space) tap(output, space, space.mix * cue.room * theme.room, true);
  const groups = /* @__PURE__ */ new Map();
  const destinationOf = (layer) => {
    const effects = layer.effects;
    if (!effects?.length) return master;
    const existing = groups.get(effects);
    if (existing) return existing;
    const input = context2.createGain();
    owned.push(input);
    let node = input;
    for (const effect of effects) {
      if (effect.mode === "insert") {
        node = insert(context2, effect, node);
        owned.push(node);
        continue;
      }
      const fader = tap(node, effect, effect.mix * level, false);
      if (fader) faders.push(fader);
    }
    node.connect(master);
    groups.set(effects, input);
    return input;
  };
  const base = {
    context: context2,
    pitch,
    force,
    stretch,
    held,
    random: Math.random,
    noise: (color) => getNoise(context2, color)
  };
  const voices = layers.map(
    (layer) => layer.render({ ...base, destination: destinationOf(layer), time: startTime + layer.offset * stretch })
  );
  return {
    get end() {
      return Math.max(...voices.map((voice) => voice.end));
    },
    tail,
    linger,
    release(at) {
      return Math.max(...voices.map((voice) => voice.release(at)));
    },
    stop(at) {
      for (const voice of voices) voice.stop(at);
    },
    fade(at, duration) {
      for (const param of faders) {
        param.cancelScheduledValues(at);
        param.setValueAtTime(param.value, at);
        param.setTargetAtTime(0, at, duration / 4);
      }
      for (const voice of voices) voice.stop(at + duration);
    },
    disconnect() {
      for (const node of owned) node.disconnect();
      for (const effect of used) releaseSend(context2, effect);
      used = [];
    }
  };
}

// src/core/engine.ts
var LEAD = 4e-3;
var MAX_VOICES = 32;
var REPLACE_FADE = 0.05;
var STEAL_FADE = 0.02;
var CLEANUP_PADDING = 0.25;
var RESUME_TIMEOUT = 300;
var SLOW_RESUME_TIMEOUT = 3e3;
var IDLE_MIN = 1500;
var context = null;
var bus = null;
var enabled = true;
var volume = 1;
var armed = false;
var blocked = false;
var hasRun = false;
var tailUntil = 0;
var idleTimer;
var active = /* @__PURE__ */ new Set();
var latest = /* @__PURE__ */ new Map();
var lastPlayed = /* @__PURE__ */ new Map();
function audioConstructor() {
  if (typeof window === "undefined") return null;
  const scope = window;
  return scope.AudioContext ?? scope.webkitAudioContext ?? null;
}
var now = () => typeof performance !== "undefined" ? performance.now() : Date.now();
function arm() {
  if (armed || typeof window === "undefined") return;
  armed = true;
  const wake = () => {
    if (!blocked || !enabled || !context || context.state === "running") return;
    context.resume().then(
      () => {
        if (context?.state === "running") {
          blocked = false;
          hasRun = true;
        }
      },
      () => {
      }
    );
  };
  for (const type of ["pointerdown", "keydown", "touchend"]) {
    window.addEventListener(type, wake, { capture: true, passive: true });
  }
}
function getContext() {
  if (context && context.state !== "closed") return context;
  const Constructor = audioConstructor();
  if (!Constructor) return null;
  try {
    context = new Constructor({ latencyHint: "interactive" });
  } catch {
    return null;
  }
  bus = null;
  active.clear();
  latest.clear();
  blocked = false;
  hasRun = false;
  arm();
  return context;
}
function getBus(audio) {
  if (!bus) bus = createBus(audio, volume);
  return bus;
}
function whenRunning(audio, timeout = hasRun ? SLOW_RESUME_TIMEOUT : RESUME_TIMEOUT) {
  if (audio.state === "running") {
    hasRun = true;
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    let settled = false;
    const settle = (running) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (running) {
        hasRun = true;
      } else {
        blocked = true;
      }
      resolve(running);
    };
    const timer = setTimeout(() => settle(false), timeout);
    audio.resume().then(
      () => settle(audio.state === "running"),
      () => settle(false)
    );
  });
}
function clearIdle() {
  if (idleTimer !== void 0) clearTimeout(idleTimer);
  idleTimer = void 0;
}
function scheduleIdle() {
  clearIdle();
  const audio = context;
  if (!audio || active.size > 0) return;
  const wait = Math.max(IDLE_MIN, (tailUntil - audio.currentTime + 0.5) * 1e3);
  idleTimer = setTimeout(() => {
    idleTimer = void 0;
    if (active.size === 0 && audio.state === "running") {
      hasRun = true;
      audio.suspend().catch(() => {
      });
    }
  }, wait);
}
function finish(voice) {
  if (voice.ended) return;
  voice.ended = true;
  if (voice.timer !== void 0) clearTimeout(voice.timer);
  voice.rendered.disconnect();
  active.delete(voice);
  if (latest.get(voice.key) === voice) latest.delete(voice.key);
  if (active.size === 0) scheduleIdle();
}
function finishAt(voice, end) {
  const audio = context;
  if (!audio || !Number.isFinite(end)) return;
  if (voice.timer !== void 0) clearTimeout(voice.timer);
  const { tail, linger } = voice.rendered;
  tailUntil = Math.max(tailUntil, end + tail);
  voice.timer = setTimeout(() => finish(voice), Math.max(0, end + linger - audio.currentTime + CLEANUP_PADDING) * 1e3);
}
function fadeVoice(voice, at, duration) {
  if (voice.ended) return;
  voice.fading = true;
  voice.rendered.fade(at, duration);
  finishAt(voice, at + duration);
}
function startVoice(audio, resolved, options, held) {
  clearIdle();
  const output = getBus(audio);
  const at = audio.currentTime + LEAD + Math.max(0, finite(options.delay, 0));
  if (resolved.cue.retrigger === "replace") {
    const previous = latest.get(resolved.key);
    if (previous) fadeVoice(previous, at, REPLACE_FADE);
  }
  let oldest;
  let sounding = 0;
  for (const voice2 of active) {
    if (voice2.fading) continue;
    oldest ??= voice2;
    sounding++;
  }
  if (oldest && sounding >= MAX_VOICES) fadeVoice(oldest, at, STEAL_FADE);
  const rendered = renderCue(audio, output, resolved.cue, resolved.theme, options, held, at);
  if (!rendered) return null;
  const voice = { key: resolved.key, rendered, ended: false };
  active.add(voice);
  latest.set(resolved.key, voice);
  finishAt(voice, rendered.end);
  return voice;
}
var VoiceHandle = class {
  voice = null;
  releasedEarly = false;
  cancelled = false;
  get playing() {
    if (this.cancelled) return false;
    return this.voice ? !this.voice.ended : true;
  }
  attach(voice) {
    if (!voice) {
      this.cancelled = true;
      return;
    }
    this.voice = voice;
    if (this.releasedEarly) this.release();
  }
  get isCancelled() {
    return this.cancelled;
  }
  release() {
    const voice = this.voice;
    if (!voice) {
      this.releasedEarly = true;
      return;
    }
    if (voice.ended || !context) return;
    finishAt(voice, voice.rendered.release(context.currentTime + LEAD));
  }
  stop() {
    this.cancelled = true;
    const voice = this.voice;
    if (!voice || voice.ended || !context) return;
    fadeVoice(voice, context.currentTime, STEAL_FADE);
  }
};
var silent = Object.freeze({ playing: false, release() {
}, stop() {
} });
function trigger(cue, options, held) {
  if (!enabled) return silent;
  const resolved = resolveCue(cue, options.theme);
  if (!resolved) return silent;
  const audio = getContext();
  if (!audio) return silent;
  if (!held && resolved.cue.minInterval > 0) {
    const gap = resolved.cue.minInterval * 1e3;
    const time = now();
    const due = time + Math.max(0, finite(options.delay, 0)) * 1e3;
    const recent = (lastPlayed.get(resolved.key) ?? []).filter((at) => time - at < gap);
    if (recent.some((at) => Math.abs(due - at) < gap)) return silent;
    lastPlayed.set(resolved.key, [...recent, due]);
  }
  const handle = new VoiceHandle();
  const go = (running = true) => {
    if (handle.isCancelled) return;
    handle.attach(running && enabled ? startVoice(audio, resolved, options, held) : null);
  };
  if (audio.state === "running") {
    hasRun = true;
    go();
  } else void whenRunning(audio).then(go);
  return handle;
}
function play(cue = "tap", options = {}) {
  return trigger(cue, options, false);
}
function start(cue, options = {}) {
  return trigger(cue, options, true);
}
function stopAll() {
  const audio = context;
  if (!audio) return;
  for (const voice of [...active]) fadeVoice(voice, audio.currentTime, STEAL_FADE);
}
function setEnabled(value) {
  enabled = Boolean(value);
  if (!enabled) stopAll();
}
function isEnabled() {
  return enabled;
}
function setVolume(value) {
  if (!Number.isFinite(value)) return;
  volume = clamp(value, 0, 1);
  if (context && bus) bus.level.gain.setTargetAtTime(volume, context.currentTime, 0.02);
}
function getVolume() {
  return volume;
}
async function unlock() {
  const audio = getContext();
  if (!audio) return false;
  const running = await whenRunning(audio, 2e3);
  if (!running) return false;
  blocked = false;
  const output = getBus(audio);
  getNoise(audio, "white");
  getNoise(audio, "pink");
  const { space } = getTheme();
  if (space) sharedSend(audio, space, output.input);
  return true;
}

// src/core/bind.ts
var TRIGGERS = ["click", "press", "change", "key", "hover", "focus"];
var SELECTOR = "[data-ruido]";
var TEXT_TYPES = /* @__PURE__ */ new Set(["", "text", "search", "email", "url", "tel", "number"]);
var CHOICE_TYPES = /* @__PURE__ */ new Set(["radio", "checkbox", "range", "color", "date", "time", "datetime-local", "month", "week", "file"]);
function isPassword(element) {
  return element instanceof HTMLInputElement && element.type === "password";
}
function isTextEntry(element) {
  if (element instanceof HTMLTextAreaElement) return true;
  if (element instanceof HTMLInputElement) return TEXT_TYPES.has(element.type) || element.type === "password";
  return element instanceof HTMLElement && element.isContentEditable;
}
function isChoice(element) {
  if (element instanceof HTMLSelectElement) return true;
  return element instanceof HTMLInputElement && CHOICE_TYPES.has(element.type);
}
function triggerOf(element) {
  const explicit = element.getAttribute("data-ruido-on");
  if (explicit && TRIGGERS.includes(explicit)) return explicit;
  if (isTextEntry(element)) return "key";
  if (isChoice(element)) return "change";
  return element.hasAttribute("data-ruido-release") ? "press" : "click";
}
function isEmptyField(element) {
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    return element.value.length === 0 || element.selectionStart === 0 && element.selectionEnd === 0;
  }
  return element instanceof HTMLElement && element.textContent === "";
}
function keyKind(event, element) {
  if (event.isComposing || event.key === "Process" || event.key === "Dead") return null;
  const deleting = event.key === "Backspace" || event.key === "Delete";
  if ((event.metaKey || event.ctrlKey) && !deleting) return null;
  if (event.repeat && !deleting) return null;
  if (deleting) return event.key === "Backspace" && isEmptyField(element) ? null : "delete";
  if (event.key === " ") return "space";
  if (event.key === "Enter") return "enter";
  return event.key.length === 1 ? "printable" : null;
}
var KEY_SHAPES = {
  printable: {},
  space: { pitch: -1.5 },
  delete: { pitch: -3 },
  enter: { emphasis: "strong", pitch: -1 }
};
function keyNames(key) {
  if (key === " ") return [key, "Space"];
  if (key === "Delete") return [key, "Backspace"];
  return key.length === 1 ? [key, key.toLowerCase()] : [key];
}
function keySound(cue, key, theme) {
  const keys = resolveCue(cue, theme)?.cue.keys;
  if (!keys) return void 0;
  const name = keyNames(key).find((candidate) => Object.prototype.hasOwnProperty.call(keys, candidate));
  return name === void 0 ? void 0 : keys[name];
}
function inherited(element, attribute) {
  return element.closest(`[${attribute}]`)?.getAttribute(attribute) ?? null;
}
function optionsFor(element) {
  const options = {};
  const emphasis = inherited(element, "data-ruido-emphasis");
  if (emphasis) options.emphasis = emphasis;
  const theme = inherited(element, "data-ruido-theme");
  if (theme) options.theme = theme;
  const volume2 = Number.parseFloat(element.getAttribute("data-ruido-volume") ?? "");
  if (Number.isFinite(volume2)) options.volume = volume2;
  const pitch = Number.parseFloat(element.getAttribute("data-ruido-pitch") ?? "");
  if (Number.isFinite(pitch)) options.pitch = pitch;
  return options;
}
function isDisabled(element) {
  return element.matches(":disabled") || element.closest('[aria-disabled="true"]') !== null;
}
var UNSET = /* @__PURE__ */ new Set(["", "true"]);
function cueOf(value, fallback, theme) {
  if (UNSET.has(value)) return fallback;
  return resolveCue(value, theme) ? value : fallback;
}
var DEFAULT_CUE = {
  click: "tap",
  press: "tap",
  change: "select",
  key: "type",
  hover: "select",
  focus: "select"
};
var PRESS_PITCH = -2;
var RELEASE_PITCH = 3;
function pressId(event) {
  return "key" in event ? event.key : event.pointerId;
}
var pending = /* @__PURE__ */ new WeakMap();
function prepare(event, root, trigger2, extra, held, key) {
  if (pending.has(event)) return;
  const target = event.target;
  if (!(target instanceof Element)) return;
  const element = target.closest(SELECTOR);
  if (!element || !root.contains(element)) return;
  if (triggerOf(element) !== trigger2 || isDisabled(element) || isPassword(element)) return;
  const preset = extra ? extra(element) : {};
  if (preset === null) return;
  const name = element.getAttribute("data-ruido")?.trim() ?? "";
  const base = optionsFor(element);
  const cue = cueOf(name, DEFAULT_CUE[trigger2], base.theme);
  const own = key === void 0 ? void 0 : keySound(cue, key, base.theme);
  if (isCue(own)) {
    pending.set(event, () => play(own, base));
    return;
  }
  const shape = { ...preset, ...own };
  const merged = { ...shape, ...base };
  if (shape.emphasis && base.emphasis !== "subtle") merged.emphasis = shape.emphasis;
  if (shape.pitch !== void 0) merged.pitch = shape.pitch + (base.pitch ?? 0);
  if (shape.volume !== void 0) merged.volume = shape.volume * (base.volume ?? 1);
  const release = held ? element.getAttribute("data-ruido-release")?.trim() : void 0;
  if (!held || release === void 0) {
    pending.set(event, () => play(cue, merged));
    return;
  }
  const pitch = merged.pitch ?? 0;
  const named = !UNSET.has(release) && resolveCue(release, merged.theme) !== null;
  const designed = named ? void 0 : resolveCue(cue, merged.theme)?.cue.release;
  const shifted = !named && !designed;
  const down = shifted ? { ...merged, pitch: pitch + PRESS_PITCH } : merged;
  const up = shifted ? { ...merged, emphasis: "subtle", pitch: pitch + RELEASE_PITCH } : merged;
  pending.set(event, () => {
    held.set(pressId(event), () => play(named ? release : designed ?? cue, up));
    play(cue, down);
  });
}
function listen(root) {
  const target = root;
  const page = root.ownerDocument ?? target;
  const held = /* @__PURE__ */ new Map();
  const flush = (event) => {
    const run = pending.get(event);
    if (!run) return;
    pending.delete(event);
    run();
  };
  const press = (event) => {
    held.delete(pressId(event));
    prepare(event, root, "press", null, held);
  };
  const cancel = (event) => {
    held.delete(pressId(event));
  };
  const release = (event) => {
    const run = held.get(pressId(event));
    cancel(event);
    run?.();
  };
  const endings = [
    ["pointerup", release],
    ["pointercancel", cancel],
    ["keyup", release]
  ];
  const listeners = [
    ["click", (event) => prepare(event, root, "click")],
    ["pointerdown", press],
    [
      "keydown",
      (event) => {
        const keyboard = event;
        const shape = (element) => {
          const kind = keyKind(keyboard, element);
          return kind ? KEY_SHAPES[kind] : null;
        };
        prepare(keyboard, root, "key", shape, void 0, keyboard.key);
        if ((keyboard.key === "Enter" || keyboard.key === " ") && !keyboard.repeat) press(keyboard);
      }
    ],
    ["change", (event) => prepare(event, root, "change")],
    ["focusin", (event) => prepare(event, root, "focus")],
    [
      "pointerover",
      (event) => {
        const pointer = event;
        if (pointer.pointerType && pointer.pointerType !== "mouse") return;
        prepare(pointer, root, "hover", (element) => {
          const from = pointer.relatedTarget;
          return from instanceof Node && element.contains(from) ? null : {};
        });
      }
    ]
  ];
  for (const [type, listener] of listeners) {
    target.addEventListener(type, listener, { capture: true, passive: true });
    target.addEventListener(type, flush, { passive: true });
  }
  for (const [type, listener] of endings) page.addEventListener(type, listener, { capture: true, passive: true });
  return () => {
    for (const [type, listener] of listeners) target.removeEventListener(type, listener, { capture: true });
    setTimeout(() => {
      for (const [type] of listeners) target.removeEventListener(type, flush);
    });
    for (const [type, listener] of endings) page.removeEventListener(type, listener, { capture: true });
    held.clear();
  };
}
var bound = /* @__PURE__ */ new WeakMap();
function bind(root) {
  const scope = root ?? (typeof document !== "undefined" ? document : void 0);
  if (!scope) return () => {
  };
  const existing = bound.get(scope);
  if (existing) existing.count++;
  else bound.set(scope, { count: 1, teardown: listen(scope) });
  let done = false;
  return () => {
    if (done) return;
    done = true;
    const entry = bound.get(scope);
    if (!entry) return;
    entry.count--;
    if (entry.count === 0) {
      entry.teardown();
      bound.delete(scope);
    }
  };
}
function attrs(param = "tap") {
  const value = typeof param === "string" ? { cue: param } : param;
  const result = { "data-ruido": value.cue ?? "" };
  if (value.on) result["data-ruido-on"] = value.on;
  if (value.release) result["data-ruido-release"] = value.release === true ? "" : value.release;
  if (value.emphasis) result["data-ruido-emphasis"] = value.emphasis;
  if (value.theme) result["data-ruido-theme"] = value.theme;
  if (value.volume !== void 0) result["data-ruido-volume"] = String(value.volume);
  if (value.pitch !== void 0) result["data-ruido-pitch"] = String(value.pitch);
  return result;
}
var ATTRIBUTES = ["data-ruido", "data-ruido-on", "data-ruido-release", "data-ruido-emphasis", "data-ruido-theme", "data-ruido-volume", "data-ruido-pitch"];
function attach(element, param = "tap") {
  const apply = (next) => {
    for (const name of ATTRIBUTES) element.removeAttribute(name);
    for (const [name, value] of Object.entries(attrs(next))) element.setAttribute(name, value);
  };
  apply(param);
  const unbind = bind();
  return {
    update: apply,
    destroy() {
      unbind();
      for (const name of ATTRIBUTES) element.removeAttribute(name);
    }
  };
}
return {attach: attach, attrs: attrs, bind: bind, createBus: createBus, getTheme: getTheme, getVolume: getVolume, isEnabled: isEnabled, listThemes: listThemes, play: play, registerTheme: registerTheme, renderCue: renderCue, resolveCue: resolveCue, setEnabled: setEnabled, setTheme: setTheme, setVolume: setVolume, start: start, stopAll: stopAll, toEmphasis: toEmphasis, unlock: unlock};
})();
M['index.js'] = (function () {
const { resolveCue, toEmphasis, createBus, renderCue } = M['chunk-572FCWIH.js'];


const { cueTail, activeSpace, cueLength } = M['chunk-DIKASXDS.js'];








const { finite } = M['chunk-EV4Y4ZG2.js'];


// src/core/offline.ts
async function renderToBuffer(cue, options = {}) {
  const resolved = resolveCue(cue, options.theme);
  if (!resolved) throw new Error(`ruido: unknown cue "${String(cue)}"`);
  const Offline = globalThis.OfflineAudioContext;
  if (!Offline) throw new Error("ruido: OfflineAudioContext is not available here");
  const sampleRate = options.sampleRate ?? 48e3;
  const stretch = Math.max(0.1, finite(options.stretch, 1)) * (1 + (resolved.cue.vary?.time ?? 0));
  const emphasis = toEmphasis(options.emphasis);
  const tail = options.tail === false ? 0 : cueTail(resolved.cue, emphasis, activeSpace(resolved.cue, resolved.theme));
  const delay = Math.max(0, finite(options.delay, 0));
  const seconds = delay + cueLength(resolved.cue, emphasis, stretch) + tail + 0.05;
  const context = new Offline(2, Math.max(1, Math.ceil(seconds * sampleRate)), sampleRate);
  const bus = createBus(context);
  renderCue(context, bus, resolved.cue, resolved.theme, options, false, delay);
  return context.startRendering();
}

// src/index.ts
var cues = [
  "tap",
  "type",
  "select",
  "toggle",
  "open",
  "close",
  "success",
  "warning",
  "error",
  "notify",
  "loading"
];
return {cues: cues, renderToBuffer: renderToBuffer, attach: M['chunk-572FCWIH.js'].attach, attrs: M['chunk-572FCWIH.js'].attrs, bind: M['chunk-572FCWIH.js'].bind, getTheme: M['chunk-572FCWIH.js'].getTheme, getVolume: M['chunk-572FCWIH.js'].getVolume, isEnabled: M['chunk-572FCWIH.js'].isEnabled, listThemes: M['chunk-572FCWIH.js'].listThemes, play: M['chunk-572FCWIH.js'].play, registerTheme: M['chunk-572FCWIH.js'].registerTheme, setEnabled: M['chunk-572FCWIH.js'].setEnabled, setTheme: M['chunk-572FCWIH.js'].setTheme, setVolume: M['chunk-572FCWIH.js'].setVolume, start: M['chunk-572FCWIH.js'].start, stopAll: M['chunk-572FCWIH.js'].stopAll, unlock: M['chunk-572FCWIH.js'].unlock, glass: M['chunk-QFB6L2RC.js'].glass, cueLength: M['chunk-DIKASXDS.js'].cueLength, defineCue: M['chunk-DIKASXDS.js'].defineCue, defineTheme: M['chunk-DIKASXDS.js'].defineTheme, isCue: M['chunk-DIKASXDS.js'].isCue, isTheme: M['chunk-DIKASXDS.js'].isTheme, defineEffect: M['chunk-47Q2M7PZ.js'].defineEffect, buildChain: M['chunk-EV4Y4ZG2.js'].buildChain, defineLayer: M['chunk-EV4Y4ZG2.js'].defineLayer};
})();
M['chunk-NFIWU3V4.js'] = (function () {
const { defineTheme } = M['chunk-DIKASXDS.js'];
const { struck } = M['chunk-PUM6UFEA.js'];
const { thud, air, knock, tick } = M['chunk-IW3UUCOJ.js'];
const { noise } = M['chunk-QZWYYKJX.js'];
const { reverb } = M['chunk-L7I56JRA.js'];
const { tone } = M['chunk-X6EYWDFJ.js'];

// src/themes/wood.ts
var wood = defineTheme({
  name: "wood",
  space: reverb({ decay: 0.55, predelay: 0.012, damping: 0.75, tone: 2800, mix: 0.1 }),
  cues: {
    tap: {
      gain: 1.04,
      vary: { pitch: 0.015, level: 0.12 },
      layers: [
        struck({ frequency: 523.25, material: "wood", decay: 0.09, peak: 0.12, hardness: 1600, contact: 0.07 }),
        knock(240, { decay: 0.03, peak: 0.16, from: "normal" }),
        struck({ frequency: 261.63, material: "wood", decay: 0.14, peak: 0.1, hardness: 0, from: "strong" })
      ]
    },
    type: {
      gain: 0.85,
      minInterval: 0.035,
      vary: { pitch: 0.08, level: 0.22 },
      layers: [
        noise({ type: "bandpass", frequency: 2400, q: 1.2, attack: 8e-4, decay: 6e-3, peak: 0.16, from: "normal" }),
        noise({ color: "pink", type: "bandpass", frequency: 700, q: 3, attack: 12e-4, decay: 0.022, peak: 0.6 }),
        knock(190, { decay: 0.025, peak: 0.18 }),
        thud(160, { decay: 0.04, peak: 0.5, from: "strong" })
      ]
    },
    select: {
      gain: 1.88,
      vary: { pitch: 0.01, level: 0.08 },
      layers: [
        struck({ frequency: 783.99, material: "wood", decay: 0.05, peak: 0.1, hardness: 1400, contact: 0.06 }),
        tick(1900, { q: 3, decay: 6e-3, peak: 0.12, from: "normal" }),
        knock(196, { decay: 0.03, peak: 0.14, from: "strong" })
      ]
    },
    toggle: {
      gain: 0.81,
      layers: [
        knock(280, { decay: 0.04, peak: 0.28 }),
        tick(1400, { q: 2, decay: 0.014, peak: 0.22 }),
        knock(420, { decay: 0.03, peak: 0.16, offset: 0.035, from: "normal" }),
        thud(140, { decay: 0.05, peak: 0.3, from: "strong" })
      ]
    },
    open: {
      gain: 1.01,
      room: 1.4,
      layers: [
        air(400, 1600, { attack: 0.04, decay: 0.2, peak: 0.13, color: "brown" }),
        struck({ frequency: 587.33, material: "marimba", decay: 0.35, peak: 0.08, offset: 0.06, hardness: 1200, contact: 0.05 }),
        struck({ frequency: 880, material: "marimba", decay: 0.35, peak: 0.05, offset: 0.12, hardness: 0, from: "strong" })
      ]
    },
    close: {
      gain: 1.05,
      layers: [
        air(1500, 350, { attack: 0.01, decay: 0.18, peak: 0.12, color: "brown" }),
        struck({ frequency: 392, material: "marimba", decay: 0.2, peak: 0.09, offset: 0.03, hardness: 900, contact: 0.05 }),
        thud(180, { decay: 0.07, peak: 0.3, offset: 0.03, from: "strong" })
      ]
    },
    success: {
      gain: 1.02,
      room: 1.8,
      retrigger: "stack",
      layers: [
        struck({ frequency: 523.25, material: "marimba", decay: 0.8, peak: 0.1, hardness: 1300, contact: 0.06 }),
        struck({ frequency: 659.25, material: "marimba", decay: 0.8, peak: 0.08, offset: 0.07, hardness: 1300, contact: 0.05 }),
        struck({ frequency: 783.99, material: "marimba", decay: 0.9, peak: 0.08, offset: 0.14, hardness: 1300, contact: 0.05, from: "normal" }),
        struck({ frequency: 1046.5, material: "marimba", decay: 1, peak: 0.06, offset: 0.21, hardness: 0, from: "strong" })
      ]
    },
    warning: {
      gain: 0.94,
      room: 1.4,
      layers: [
        struck({ frequency: 440, material: "marimba", decay: 0.5, peak: 0.1, hardness: 1200, contact: 0.06 }),
        struck({ frequency: 659.25, material: "marimba", decay: 0.5, peak: 0.07, hardness: 0, from: "normal" }),
        struck({ frequency: 220, material: "marimba", decay: 0.6, peak: 0.08, hardness: 0, from: "strong" })
      ]
    },
    error: {
      gain: 0.79,
      layers: [
        struck({ frequency: 233.08, material: "wood", decay: 0.22, peak: 0.16, hardness: 900, contact: 0.08 }),
        struck({ frequency: 196, material: "wood", decay: 0.3, peak: 0.16, offset: 0.1, hardness: 900, contact: 0.08 }),
        thud(260, { decay: 0.06, peak: 0.3, from: "normal" }),
        thud(120, { decay: 0.12, peak: 0.4, offset: 0.1, from: "strong" })
      ]
    },
    notify: {
      gain: 1.45,
      room: 2.2,
      retrigger: "stack",
      layers: [
        struck({ frequency: 1046.5, material: "marimba", decay: 0.9, peak: 0.07, hardness: 1800, contact: 0.05 }),
        struck({ frequency: 1567.98, material: "marimba", decay: 0.9, peak: 0.05, offset: 0.11, hardness: 1800, contact: 0.04, from: "normal" }),
        struck({ frequency: 523.25, material: "marimba", decay: 1.1, peak: 0.05, hardness: 0, from: "strong" })
      ]
    },
    loading: {
      gain: 1.32,
      room: 1.4,
      minInterval: 0,
      layers: [
        tone({ frequency: 196, waveform: "triangle", attack: 0.35, decay: 0.4, sustain: 0.7, release: 0.6, hold: 1.2, peak: 0.05, tremolo: { rate: 2.8, depth: 0.3 }, filter: { frequency: 900, q: 0.5 } }),
        tone({ frequency: 293.66, waveform: "triangle", detune: -5, attack: 0.45, decay: 0.4, sustain: 0.6, release: 0.7, hold: 1.2, peak: 0.035, tremolo: { rate: 2.1, depth: 0.35 }, filter: { frequency: 1100, q: 0.5 } }),
        noise({ color: "brown", type: "lowpass", frequency: 600, attack: 0.5, decay: 0.3, sustain: 0.8, release: 0.6, hold: 1.2, peak: 0.05, from: "normal" }),
        tone({ frequency: 98, attack: 0.6, decay: 0.5, sustain: 0.7, release: 0.8, hold: 1.2, peak: 0.04, from: "strong" })
      ]
    }
  }
});
return {wood: wood};
})();
M['themes/wood.js'] = (function () {

return { wood: M['chunk-NFIWU3V4.js'].wood};
})();
window.ruido = Object.assign({}, M['index.js'], { wood: M['themes/wood.js'].wood });
})();
