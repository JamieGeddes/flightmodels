// Synthesised orbiter sound. The main engines are silent on entry, so the sound is the air: a rush that
// grows and brightens with dynamic pressure, a crackle from the plasma sheath, the whine of the hydraulic
// power units (APUs), thumps from the reaction control jets, and events: the double sonic boom heard at
// the landing site, the gear coming down, tyres touching the runway and the drag chute opening.
export function createAudio() {
  let ctx = null, on = false, master, noiseBuf;
  let rush, rushLp, crackle, crackleGain, apu, apuGain;
  const last = { boom: -1, gear: 0, ttd: -1, chute: 0, rcsT: 0 };

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
    const len = ctx.sampleRate * 2;
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource(); noise.buffer = noiseBuf; noise.loop = true;

    rushLp = ctx.createBiquadFilter(); rushLp.type = 'lowpass'; rushLp.frequency.value = 300; rushLp.Q.value = 0.5;
    rush = ctx.createGain(); rush.gain.value = 0;
    noise.connect(rushLp).connect(rush).connect(master);

    // crackle: band-passed noise chopped by a fast random amplitude
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 0.7;
    crackleGain = ctx.createGain(); crackleGain.gain.value = 0;
    crackle = ctx.createGain(); crackle.gain.value = 0;
    noise.connect(bp).connect(crackle).connect(crackleGain).connect(master);

    // APU whine: two detuned tones through a band-pass
    apuGain = ctx.createGain(); apuGain.gain.value = 0;
    const abp = ctx.createBiquadFilter(); abp.type = 'bandpass'; abp.frequency.value = 2200; abp.Q.value = 3;
    abp.connect(apuGain).connect(master);
    apu = [1540, 1563].map((f) => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(abp); o.start(); return o; });
    noise.start();
  }

  // a short filtered noise burst: thumps, booms, tyre chirps, the chute's pop
  function burst({ at = 0, dur = 0.2, freq = 200, type = 'lowpass', q = 0.7, gain = 0.6, attack = 0.005 }) {
    const t0 = ctx.currentTime + at;
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.playbackRate.value = 1;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(f).connect(g).connect(master);
    src.start(t0, Math.random()); src.stop(t0 + dur + 0.05);
  }
  // sonic boom: a sharp N-wave shock, twice (nose and tail), with a rumbling tail
  function boom(at) {
    burst({ at, dur: 0.5, freq: 90, gain: 1.6, attack: 0.002 });
    burst({ at, dur: 0.12, freq: 900, type: 'bandpass', gain: 0.8, attack: 0.001 });
  }

  return {
    enable() { if (!ctx) build(); ctx.resume(); on = true; },
    disable() { on = false; if (ctx) master.gain.setTargetAtTime(0, ctx.currentTime, 0.1); },
    update(st, dist, playing) {
      if (!ctx || !on) return;
      const now = ctx.currentTime;
      const near = 1 / (1 + dist / 120);
      master.gain.setTargetAtTime(playing ? Math.min(1, 1.2 * near + 0.15) : 0, now, 0.2);
      // air rush with dynamic pressure (log scale: from a whisper at 10 Pa to a roar at 15 kPa)
      const qn = Math.max(0, Math.min(1, Math.log10(Math.max(1, st.q)) / 4.2));
      rush.gain.setTargetAtTime(st.wow && st.v < 1 ? 0 : 0.08 + 0.6 * qn * qn, now, 0.3);
      rushLp.frequency.setTargetAtTime(160 + 1500 * qn * qn, now, 0.3);
      crackleGain.gain.setTargetAtTime(0.45 * st.plasma, now, 0.3);
      crackle.gain.setValueAtTime(Math.random() < 0.35 ? 1 : 0.15, now);
      // APUs run from before entry until shut down after wheels stop
      const apuOn = st.wow && st.v < 0.1 ? 0 : 1;
      apuGain.gain.setTargetAtTime(0.025 * apuOn, now, 0.8);

      if (playing) {
        // reaction control jet thumps during roll manoeuvres
        if (st.rcsFire > 0.05 && now - last.rcsT > 0.12 && Math.random() < st.rcsFire * 0.5) {
          last.rcsT = now;
          burst({ dur: 0.09, freq: 260, gain: 0.5, attack: 0.002 });
        }
        if (st.boom >= 0 && last.boom < 0 && st.boom < 3) { boom(0); boom(0.45); }
        if (st.gear > 0.05 && last.gear <= 0.05) { burst({ dur: 0.35, freq: 120, gain: 0.7 }); burst({ at: 0.6, dur: 0.25, freq: 160, gain: 0.6 }); }
        if (st.ttd >= 0 && last.ttd < 0 && st.ttd < 1) { burst({ dur: 0.5, freq: 2200, type: 'bandpass', q: 1.2, gain: 0.5 }); burst({ dur: 0.3, freq: 90, gain: 0.9 }); }
        if (st.chute > 0.3 && last.chute <= 0.3) burst({ dur: 0.6, freq: 400, gain: 0.6, attack: 0.01 });
        if (st.chute > 0.75 && last.chute <= 0.75) burst({ dur: 0.5, freq: 300, gain: 0.7, attack: 0.01 });
      }
      last.boom = st.boom; last.gear = st.gear; last.ttd = st.ttd; last.chute = st.chute;
    },
  };
}
