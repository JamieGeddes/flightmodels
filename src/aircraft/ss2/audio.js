import { smooth } from '../../core/math.js';

// Synthesised sound: the carrier's four turbofans, the hybrid rocket's ragged roar and crackle,
// and wind noise that rises with dynamic pressure. Above the atmosphere there is nothing to carry
// the rocket's sound to an outside listener, so it fades with the air's density.
export function createAudio() {
  let ctx = null, on = false, master, jet, jetLp, whine, whineGain, roar, roarLp, rumble, rumbleGain, crackle, crackleGain, wind, windBp;

  function noiseBuffer(seconds, fill) {
    const len = ctx.sampleRate * seconds, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    fill(d, len);
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    return src;
  }

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
    const white = noiseBuffer(2, (d, n) => { for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; });
    // sparse impulses for the crackle of a rough rocket exhaust
    const pops = noiseBuffer(3, (d, n) => { for (let i = 0; i < n; i++) d[i] = Math.random() < 0.0015 ? (Math.random() * 2 - 1) : d[i - 1] * 0.82 || 0; });

    jetLp = ctx.createBiquadFilter(); jetLp.type = 'lowpass'; jetLp.frequency.value = 500; jetLp.Q.value = 0.5;
    jet = ctx.createGain(); jet.gain.value = 0;
    white.connect(jetLp).connect(jet).connect(master);
    whine = ctx.createOscillator(); whine.type = 'triangle'; whine.frequency.value = 900;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2800; bp.Q.value = 5;
    whineGain = ctx.createGain(); whineGain.gain.value = 0;
    whine.connect(bp).connect(whineGain).connect(master);

    roarLp = ctx.createBiquadFilter(); roarLp.type = 'lowpass'; roarLp.frequency.value = 900; roarLp.Q.value = 0.7;
    roar = ctx.createGain(); roar.gain.value = 0;
    white.connect(roarLp).connect(roar).connect(master);
    rumble = ctx.createOscillator(); rumble.type = 'sawtooth'; rumble.frequency.value = 31;
    const rLp = ctx.createBiquadFilter(); rLp.type = 'lowpass'; rLp.frequency.value = 110;
    rumbleGain = ctx.createGain(); rumbleGain.gain.value = 0;
    rumble.connect(rLp).connect(rumbleGain).connect(master);
    crackle = ctx.createBiquadFilter(); crackle.type = 'highpass'; crackle.frequency.value = 900;
    crackleGain = ctx.createGain(); crackleGain.gain.value = 0;
    pops.connect(crackle).connect(crackleGain).connect(master);

    windBp = ctx.createBiquadFilter(); windBp.type = 'bandpass'; windBp.frequency.value = 400; windBp.Q.value = 0.8;
    wind = ctx.createGain(); wind.gain.value = 0;
    white.connect(windBp).connect(wind).connect(master);

    white.start(); pops.start(); whine.start(); rumble.start();
  }

  return {
    enable() { if (!ctx) build(); ctx.resume(); on = true; },
    disable() { on = false; if (ctx) master.gain.setTargetAtTime(0, ctx.currentTime, 0.1); },
    update(st, dist, playing) {
      if (!ctx || !on) return;
      const now = ctx.currentTime, k = playing ? 1 : 0;
      const air = 1 - smooth(25000, 70000, st.altMSL);        // a thin atmosphere carries little sound
      const near = 1 / (1 + dist / 80);
      master.gain.setTargetAtTime(k * Math.min(1, 1.6 * near + 0.25), now, 0.15);
      const jets = st.wk.visible ? st.wk.power * (st.mated ? 1 : 0.35) : 0;
      jet.gain.setTargetAtTime(0.35 * jets, now, 0.25);
      jetLp.frequency.setTargetAtTime(300 + 900 * jets, now, 0.3);
      whineGain.gain.setTargetAtTime(0.05 * jets, now, 0.3);
      whine.frequency.setTargetAtTime(700 + 1500 * jets, now, 0.4);
      const m = st.motor * (0.25 + 0.75 * air);
      roar.gain.setTargetAtTime(1.1 * m, now, 0.08);
      roarLp.frequency.setTargetAtTime(500 + 1800 * m, now, 0.15);
      rumbleGain.gain.setTargetAtTime(0.9 * m, now, 0.08);
      crackleGain.gain.setTargetAtTime(0.6 * m, now, 0.1);
      const q = Math.min(1, (st.q || 0) / 15000);
      wind.gain.setTargetAtTime(0.5 * Math.sqrt(q) + 0.08 * (st.mated ? 0 : Math.min(1, st.airspeed / 120)) * air, now, 0.3);
      windBp.frequency.setTargetAtTime(250 + 900 * Math.sqrt(q), now, 0.3);
    },
  };
}
