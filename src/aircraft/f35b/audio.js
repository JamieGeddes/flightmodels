// Synthesised F-35B sound: the F135's broadband roar and turbine whine, plus the lift fan,
// whose big counter-rotating blades add a deep, buzzing blade-passing tone and a rush of air.
export function createAudio() {
  let ctx = null, on = false, master, roar, roarLp, whine, whineGain, fanTone, fanToneGain, fanAir, fanAirBp;

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource(); noise.buffer = buf; noise.loop = true;

    roarLp = ctx.createBiquadFilter(); roarLp.type = 'lowpass'; roarLp.frequency.value = 400; roarLp.Q.value = 0.6;
    roar = ctx.createGain(); roar.gain.value = 0;
    noise.connect(roarLp).connect(roar).connect(master);

    whine = ctx.createOscillator(); whine.type = 'triangle'; whine.frequency.value = 600;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3000; bp.Q.value = 4;
    whineGain = ctx.createGain(); whineGain.gain.value = 0;
    whine.connect(bp).connect(whineGain).connect(master);

    // lift fan: a sawtooth blade-passing buzz and band-passed air rush
    fanTone = ctx.createOscillator(); fanTone.type = 'sawtooth'; fanTone.frequency.value = 60;
    const fLp = ctx.createBiquadFilter(); fLp.type = 'lowpass'; fLp.frequency.value = 900;
    fanToneGain = ctx.createGain(); fanToneGain.gain.value = 0;
    fanTone.connect(fLp).connect(fanToneGain).connect(master);
    fanAirBp = ctx.createBiquadFilter(); fanAirBp.type = 'bandpass'; fanAirBp.frequency.value = 500; fanAirBp.Q.value = 0.8;
    fanAir = ctx.createGain(); fanAir.gain.value = 0;
    noise.connect(fanAirBp).connect(fanAir).connect(master);

    noise.start(); whine.start(); fanTone.start();
  }

  return {
    enable() { if (!ctx) build(); ctx.resume(); on = true; },
    disable() { on = false; if (ctx) master.gain.setTargetAtTime(0, ctx.currentTime, 0.1); },
    update(st, dist, playing) {
      if (!ctx || !on) return;
      const now = ctx.currentTime, rpm = playing ? st.rpm : 0, fan = playing ? st.fan : 0;
      master.gain.setTargetAtTime(Math.min(1, 1.1 * Math.min(1, rpm * 1.4) / (1 + dist / 60)), now, 0.15);
      roar.gain.setTargetAtTime(0.25 + 0.55 * st.power, now, 0.2);
      roarLp.frequency.setTargetAtTime(250 + 1500 * rpm * rpm, now, 0.25);
      whine.frequency.setTargetAtTime(500 + 2400 * rpm, now, 0.3);
      whineGain.gain.setTargetAtTime(0.05 * rpm, now, 0.3);
      fanTone.frequency.setTargetAtTime(35 + 95 * fan, now, 0.3);
      fanToneGain.gain.setTargetAtTime(0.12 * fan * (0.4 + 0.6 * st.power), now, 0.25);
      fanAirBp.frequency.setTargetAtTime(300 + 600 * fan, now, 0.3);
      fanAir.gain.setTargetAtTime(0.5 * fan * st.power, now, 0.25);
    },
  };
}
