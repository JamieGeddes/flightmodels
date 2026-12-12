// Synthesised jet sound: broadband roar that brightens with engine speed, turbine whine,
// and a deep afterburner rumble.
export function createAudio() {
  let ctx = null, on = false, master, roar, roarLp, whine, whineGain, burner, burnerGain;

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource(); noise.buffer = buf; noise.loop = true;

    roarLp = ctx.createBiquadFilter(); roarLp.type = 'lowpass'; roarLp.frequency.value = 400; roarLp.Q.value = 0.6;
    roar = ctx.createGain(); roar.gain.value = 0;
    noise.connect(roarLp).connect(roar).connect(master);

    const lp2 = ctx.createBiquadFilter(); lp2.type = 'lowpass'; lp2.frequency.value = 160;
    burnerGain = ctx.createGain(); burnerGain.gain.value = 0;
    noise.connect(lp2).connect(burnerGain).connect(master);
    burner = ctx.createOscillator(); burner.type = 'sawtooth'; burner.frequency.value = 38;
    const bLp = ctx.createBiquadFilter(); bLp.type = 'lowpass'; bLp.frequency.value = 120;
    burner.connect(bLp).connect(burnerGain);

    whine = ctx.createOscillator(); whine.type = 'triangle'; whine.frequency.value = 600;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3000; bp.Q.value = 4;
    whineGain = ctx.createGain(); whineGain.gain.value = 0;
    whine.connect(bp).connect(whineGain).connect(master);
    noise.start(); whine.start(); burner.start();
  }

  return {
    enable() { if (!ctx) build(); ctx.resume(); on = true; },
    disable() { on = false; if (ctx) master.gain.setTargetAtTime(0, ctx.currentTime, 0.1); },
    update(st, dist, playing) {
      if (!ctx || !on) return;
      const now = ctx.currentTime, rpm = playing ? st.rpm : 0;
      master.gain.setTargetAtTime(Math.min(1, 1.1 * Math.min(1, rpm * 1.4) / (1 + dist / 60)), now, 0.15);
      roar.gain.setTargetAtTime(0.25 + 0.55 * st.power, now, 0.2);
      roarLp.frequency.setTargetAtTime(250 + 1600 * rpm * rpm, now, 0.25);
      whine.frequency.setTargetAtTime(500 + 2600 * rpm, now, 0.3);
      whineGain.gain.setTargetAtTime(0.06 * rpm, now, 0.3);
      burnerGain.gain.setTargetAtTime(0.9 * st.ab, now, 0.15);
    },
  };
}
