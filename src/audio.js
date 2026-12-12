// Synthesised rotor sound: low-passed noise chopped at blade-pass frequency, plus turbine whine.
export function createAudio() {
  let ctx = null, on = false, master, slapGain, lfo, whine, whineGain, rumble;

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
    const noise = ctx.createBufferSource(); noise.buffer = buf; noise.loop = true;

    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
    slapGain = ctx.createGain(); slapGain.gain.value = 0.25;
    lfo = ctx.createOscillator(); lfo.frequency.value = 0;
    const shaper = ctx.createWaveShaper(), curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const x = i / 127.5 - 1; curve[i] = Math.pow(Math.max(0, x), 3) * 1.8; }
    shaper.curve = curve;
    lfo.connect(shaper).connect(slapGain.gain);
    noise.connect(lp).connect(slapGain).connect(master);

    const lp2 = ctx.createBiquadFilter(); lp2.type = 'lowpass'; lp2.frequency.value = 1100;
    rumble = ctx.createGain(); rumble.gain.value = 0.1;
    noise.connect(lp2).connect(rumble).connect(master);

    whine = ctx.createOscillator(); whine.type = 'sawtooth'; whine.frequency.value = 400;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = 5;
    whineGain = ctx.createGain(); whineGain.gain.value = 0;
    whine.connect(bp).connect(whineGain).connect(master);
    noise.start(); lfo.start(); whine.start();
  }

  return {
    enable() { if (!ctx) build(); ctx.resume(); on = true; },
    disable() { on = false; if (ctx) master.gain.setTargetAtTime(0, ctx.currentTime, 0.1); },
    update(st, dist, playing) {
      if (!ctx || !on) return;
      const now = ctx.currentTime, spin = playing ? st.rotor : 0;
      master.gain.setTargetAtTime(Math.min(1, 0.9 * spin / (1 + dist / 45)), now, 0.15);
      lfo.frequency.setTargetAtTime(3 * 6.6 * (st.nr / 100) * spin, now, 0.2);
      whine.frequency.setTargetAtTime(300 + 1300 * spin, now, 0.3);
      whineGain.gain.setTargetAtTime(0.05 * spin, now, 0.3);
    },
  };
}
