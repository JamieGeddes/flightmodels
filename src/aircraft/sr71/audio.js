// Synthesised sound: the J58s' roar and compressor howl, a deep crackling rumble in afterburner, the
// lumpy beat of the start carts' V8 engines, and a sharp bang when an inlet unstarts.
export function createAudio() {
  let ctx = null, on = false, master, roar, roarLp, howl, howlGain, burnerGain, crackle, crackleGain, cart, cartLp, cartGain, cartBeat, bangGain, bangLp;
  let lastUnstart = null;

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource(); noise.buffer = buf; noise.loop = true;

    roarLp = ctx.createBiquadFilter(); roarLp.type = 'lowpass'; roarLp.frequency.value = 500; roarLp.Q.value = 0.7;
    roar = ctx.createGain(); roar.gain.value = 0;
    noise.connect(roarLp).connect(roar).connect(master);

    // afterburner: low rumble plus sparse crackle (noise gated by a fast, irregular square wave)
    const lp2 = ctx.createBiquadFilter(); lp2.type = 'lowpass'; lp2.frequency.value = 130;
    burnerGain = ctx.createGain(); burnerGain.gain.value = 0;
    noise.connect(lp2).connect(burnerGain).connect(master);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
    crackle = ctx.createOscillator(); crackle.type = 'square'; crackle.frequency.value = 23;
    const gate = ctx.createGain(); gate.gain.value = 0;
    crackle.connect(gate.gain);
    crackleGain = ctx.createGain(); crackleGain.gain.value = 0;
    noise.connect(hp).connect(gate).connect(crackleGain).connect(master);

    howl = ctx.createOscillator(); howl.type = 'sawtooth'; howl.frequency.value = 500;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2200; bp.Q.value = 3;
    howlGain = ctx.createGain(); howlGain.gain.value = 0;
    howl.connect(bp).connect(howlGain).connect(master);

    // start carts: a pulsing low sawtooth (the V8 firing beat) through a low-pass
    cart = ctx.createOscillator(); cart.type = 'sawtooth'; cart.frequency.value = 48;
    cartLp = ctx.createBiquadFilter(); cartLp.type = 'lowpass'; cartLp.frequency.value = 300;
    cartGain = ctx.createGain(); cartGain.gain.value = 0;
    cartBeat = ctx.createOscillator(); cartBeat.type = 'square'; cartBeat.frequency.value = 12;
    const beatDepth = ctx.createGain(); beatDepth.gain.value = 0.4;
    const am = ctx.createGain(); am.gain.value = 0.6;
    cartBeat.connect(beatDepth).connect(am.gain);
    cart.connect(cartLp).connect(am).connect(cartGain).connect(master);

    // unstart bang: a burst of noise, shaped by an envelope on demand
    bangLp = ctx.createBiquadFilter(); bangLp.type = 'lowpass'; bangLp.frequency.value = 900;
    bangGain = ctx.createGain(); bangGain.gain.value = 0;
    noise.connect(bangLp).connect(bangGain).connect(ctx.destination);

    noise.start(); howl.start(); crackle.start(); cart.start(); cartBeat.start();
  }

  return {
    enable() { if (!ctx) build(); ctx.resume(); on = true; },
    disable() { on = false; if (ctx) { master.gain.setTargetAtTime(0, ctx.currentTime, 0.1); bangGain.gain.setTargetAtTime(0, ctx.currentTime, 0.05); } },
    update(st, dist, playing) {
      if (!ctx || !on) return;
      const now = ctx.currentTime;
      const rpm = playing ? (st.rpm[0] + st.rpm[1]) / 2 : 0, rh = playing ? (st.reheat[0] + st.reheat[1]) / 2 : 0;
      // above Mach 1 the jet noise trails behind the aircraft, so a camera alongside hears less of it
      const supersonic = Math.max(0.3, 1 - 0.6 * Math.max(0, st.mach - 0.9));
      const spin = playing && st.cart ? Math.max(st.cartSpin[0], st.cartSpin[1]) : 0;
      master.gain.setTargetAtTime(Math.min(1, (1.1 * Math.min(1, rpm * 1.4) * supersonic + 0.7 * spin) / (1 + dist / 90)), now, 0.15);
      roar.gain.setTargetAtTime(0.3 + 0.6 * st.power, now, 0.2);
      roarLp.frequency.setTargetAtTime(300 + 1800 * rpm * rpm, now, 0.25);
      howl.frequency.setTargetAtTime(360 + 1800 * rpm, now, 0.3);
      howlGain.gain.setTargetAtTime(0.05 * rpm, now, 0.3);
      burnerGain.gain.setTargetAtTime(0.95 * rh, now, 0.15);
      crackle.frequency.setTargetAtTime(17 + 13 * Math.random(), now, 0.05);
      crackleGain.gain.setTargetAtTime(0.35 * rh, now, 0.1);
      cartGain.gain.setTargetAtTime(0.5 * spin, now, 0.2);
      cart.frequency.setTargetAtTime(40 + 22 * spin, now, 0.3);
      cartBeat.frequency.setTargetAtTime(9 + 6 * spin, now, 0.3);
      // the bang, once, when an unstart begins while playing
      const u = st.unstart;
      if (u !== null && u < 0.3 && lastUnstart === null && playing) {
        bangGain.gain.cancelScheduledValues(now);
        bangGain.gain.setValueAtTime(0.0001, now);
        bangGain.gain.exponentialRampToValueAtTime(1.2, now + 0.01);
        bangGain.gain.exponentialRampToValueAtTime(0.001, now + 1.1);
      }
      lastUnstart = u;
    },
  };
}
