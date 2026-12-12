// Synthesised Olympus 593 sound: four pure turbojets give a harsher, louder roar than a turbofan,
// a compressor howl that climbs with engine speed, and a deep, crackling rumble in reheat.
export function createAudio() {
  let ctx = null, on = false, master, roar, roarLp, howl, howlGain, burner, burnerGain, crackle, crackleGain;

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource(); noise.buffer = buf; noise.loop = true;

    roarLp = ctx.createBiquadFilter(); roarLp.type = 'lowpass'; roarLp.frequency.value = 500; roarLp.Q.value = 0.7;
    roar = ctx.createGain(); roar.gain.value = 0;
    noise.connect(roarLp).connect(roar).connect(master);

    // reheat: low rumble plus sparse crackle (noise gated by a fast, irregular square wave)
    const lp2 = ctx.createBiquadFilter(); lp2.type = 'lowpass'; lp2.frequency.value = 140;
    burnerGain = ctx.createGain(); burnerGain.gain.value = 0;
    noise.connect(lp2).connect(burnerGain).connect(master);
    burner = ctx.createOscillator(); burner.type = 'sawtooth'; burner.frequency.value = 31;
    const bLp = ctx.createBiquadFilter(); bLp.type = 'lowpass'; bLp.frequency.value = 110;
    burner.connect(bLp).connect(burnerGain);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
    crackle = ctx.createOscillator(); crackle.type = 'square'; crackle.frequency.value = 23;
    const gate = ctx.createGain(); gate.gain.value = 0;
    crackle.connect(gate.gain);
    crackleGain = ctx.createGain(); crackleGain.gain.value = 0;
    noise.connect(hp).connect(gate).connect(crackleGain).connect(master);

    howl = ctx.createOscillator(); howl.type = 'sawtooth'; howl.frequency.value = 500;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = 3;
    howlGain = ctx.createGain(); howlGain.gain.value = 0;
    howl.connect(bp).connect(howlGain).connect(master);
    noise.start(); howl.start(); burner.start(); crackle.start();
  }

  return {
    enable() { if (!ctx) build(); ctx.resume(); on = true; },
    disable() { on = false; if (ctx) master.gain.setTargetAtTime(0, ctx.currentTime, 0.1); },
    update(st, dist, playing) {
      if (!ctx || !on) return;
      const now = ctx.currentTime, rpm = playing ? st.rpm : 0;
      // above Mach 1 the jet noise trails behind the aircraft, so a camera alongside hears less of it
      const supersonic = Math.max(0.35, 1 - 0.65 * Math.max(0, st.mach - 0.9));
      master.gain.setTargetAtTime(Math.min(1, 1.1 * Math.min(1, rpm * 1.4) * supersonic / (1 + dist / 90)), now, 0.15);
      roar.gain.setTargetAtTime(0.3 + 0.6 * Math.max(st.power, st.reverse * 0.9), now, 0.2);
      roarLp.frequency.setTargetAtTime(300 + 1900 * rpm * rpm, now, 0.25);
      howl.frequency.setTargetAtTime(380 + 1900 * rpm, now, 0.3);
      howlGain.gain.setTargetAtTime(0.05 * rpm, now, 0.3);
      burnerGain.gain.setTargetAtTime(0.95 * st.reheat, now, 0.15);
      crackle.frequency.setTargetAtTime(17 + 13 * Math.random(), now, 0.05);
      crackleGain.gain.setTargetAtTime(0.35 * st.reheat, now, 0.1);
    },
  };
}
