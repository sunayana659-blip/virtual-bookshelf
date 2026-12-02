/* Sound for The Enchanted Library (Web Audio API)
   Small effects for books and the scroll; app.js calls window.librarySound.play(name, opts).
   Everything is silent until the speaker button is clicked (browser autoplay rules);
   toggling fades the output in / out.

   Sounds: bookOut, bookBack, unroll, rollup, appear, dropAway, place, remove,
           rate (opts.value 0.5–5), tag (opts.tag "tbr" | "want" | "reading" | "read" | null), tick */

(() => {
  "use strict";

  const STORAGE_KEY = "enchanted-library:sound";
  const FADE = 0.8;             // seconds to fade everything in / out on toggle

  // Audio may only start from a click on the toggle, so a page always opens silent;
  // a remembered "on" just turns the button into "Resume sound".
  let enabled = false;
  let remembered = localStorage.getItem(STORAGE_KEY) === "on";
  let ctx = null, master = null, dry = null, wet = null, noiseBuf = null;
  let out = null;

  // ---------- audio graph ----------
  //   master → (dry + small hall reverb) → limiter → out (fade) → speakers

  function ensureContext() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();

    master = ctx.createGain();
    master.gain.value = 0.55;

    // gentle limiter so overlapping sounds never clip
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.2;

    dry = ctx.createGain();
    dry.gain.value = 1;
    wet = ctx.createGain();
    wet.gain.value = 0.22;

    const reverb = ctx.createConvolver();
    reverb.buffer = hallImpulse(1.8);

    out = ctx.createGain();
    out.gain.value = 0.0001;

    master.connect(dry).connect(comp);
    master.connect(reverb).connect(wet).connect(comp);
    comp.connect(out).connect(ctx.destination);

    ctx.onstatechange = render;

    // one reusable second of white noise for rustles, slides and thuds
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  }

  function hallImpulse(seconds) {
    const len = Math.round(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        // dark, smooth decay, a little denser early on
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.2) * (t < 0.02 ? t / 0.02 : 1);
      }
    }
    return buf;
  }

  // ---------- building blocks ----------

  /** Filtered noise burst with an amplitude envelope. */
  function noise({ at = 0, dur = 0.3, type = "bandpass", freq = 1200, freqTo = null, q = 1, gain = 0.3,
                   attack = 0.01, release = null, crackle = 0 } = {}) {
    const t0 = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    src.playbackRate.value = 0.9 + Math.random() * 0.2;

    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t0);
    if (freqTo) f.frequency.exponentialRampToValueAtTime(freqTo, t0 + dur);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    // paper crackle: small random dips in loudness
    if (crackle) {
      const steps = Math.round(dur * 40);
      for (let i = 1; i < steps; i++) {
        const tt = t0 + attack + (i / steps) * (dur - attack) * 0.85;
        g.gain.setValueAtTime(gain * (1 - crackle * Math.random()), tt);
      }
    }
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + (release ?? dur * 0.3));

    src.connect(f).connect(g).connect(master);
    src.start(t0, Math.random() * 0.5);
    src.stop(t0 + dur + (release ?? dur * 0.3) + 0.05);
  }

  /** A soft wooden knock: a low sine that drops in pitch plus a muffled click. */
  function thud({ at = 0, freq = 120, gain = 0.5, dur = 0.22 } = {}) {
    const t0 = ctx.currentTime + at;
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(freq, t0);
    o.frequency.exponentialRampToValueAtTime(freq * 0.55, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(master);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
    noise({ at, dur: 0.05, type: "lowpass", freq: 900, gain: gain * 0.5, attack: 0.002, release: 0.06 });
  }

  /** A small bell: a few inharmonic partials with long soft decay. */
  function bell({ at = 0, freq = 880, gain = 0.16, dur = 1.6 } = {}) {
    const t0 = ctx.currentTime + at;
    const partials = [[1, 1], [2.01, 0.42], [3.0, 0.2], [4.17, 0.1]];
    for (const [mult, amp] of partials) {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = freq * mult;
      const g = ctx.createGain();
      const d = dur / (1 + (mult - 1) * 0.6);   // higher partials fade first
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gain * amp, t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
      o.connect(g).connect(master);
      o.start(t0);
      o.stop(t0 + d + 0.05);
    }
  }

  // notes of a warm major pentatonic (D) for chimes
  const NOTE = (semi) => 587.33 * Math.pow(2, semi / 12);
  const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];

  // ---------- the sounds ----------

  const SOUNDS = {
    // a book slid off the shelf toward you: wood scrape rising, light knock as it leaves
    bookOut() {
      thud({ freq: 150, gain: 0.25, dur: 0.12 });
      noise({ dur: 0.42, type: "bandpass", freq: 500, freqTo: 1600, q: 1.4, gain: 0.2, attack: 0.04, crackle: 0.25 });
      noise({ at: 0.18, dur: 0.35, type: "highpass", freq: 3500, gain: 0.05, attack: 0.08 });   // air as it turns
    },
    // slid back into place: scrape falling, then a soft knock against its neighbours
    bookBack() {
      noise({ dur: 0.4, type: "bandpass", freq: 1500, freqTo: 450, q: 1.4, gain: 0.17, attack: 0.03, crackle: 0.25 });
      thud({ at: 0.42, freq: 115, gain: 0.45 });
    },
    // parchment unrolling: crackly paper, opening up in brightness
    unroll() {
      noise({ dur: 0.7, type: "bandpass", freq: 1800, freqTo: 4200, q: 0.9, gain: 0.13, attack: 0.05, crackle: 0.6 });
      noise({ dur: 0.6, type: "lowpass", freq: 700, gain: 0.05, attack: 0.1 });
    },
    rollup() {
      noise({ dur: 0.38, type: "bandpass", freq: 4000, freqTo: 1600, q: 0.9, gain: 0.12, attack: 0.02, crackle: 0.6 });
    },
    // a new (blank) book rising into view
    appear() {
      noise({ dur: 0.6, type: "bandpass", freq: 400, freqTo: 1400, q: 0.8, gain: 0.08, attack: 0.25 });
      bell({ at: 0.25, freq: NOTE(12), gain: 0.06, dur: 1.4 });
    },
    // closing a scroll without a shelf to return to (cancelled add / removed)
    dropAway() {
      noise({ dur: 0.45, type: "bandpass", freq: 1400, freqTo: 300, q: 0.8, gain: 0.1, attack: 0.02 });
    },
    // a new book takes its place: knock plus a little rising arpeggio
    place() {
      thud({ freq: 120, gain: 0.45 });
      [0, 4, 7].forEach((n, i) => bell({ at: 0.12 + i * 0.09, freq: NOTE(PENTA[n] ?? n), gain: 0.07, dur: 1.4 }));
    },
    // taken off the shelf: paper whoosh down, soft low knock
    remove() {
      noise({ dur: 0.35, type: "bandpass", freq: 2200, freqTo: 500, q: 1, gain: 0.14, attack: 0.02, crackle: 0.3 });
      thud({ at: 0.28, freq: 95, gain: 0.3 });
    },
    // star rating: pitch climbs with the rating, half stars sit between
    rate({ value } = {}) {
      if (!value) return SOUNDS.tick();
      const idx = Math.max(0, Math.min(PENTA.length - 1, Math.round(value * 2) - 1));
      bell({ freq: NOTE(PENTA[idx]), gain: 0.13, dur: 1.3 });
      if (value === 5) bell({ at: 0.12, freq: NOTE(PENTA[idx] + 12), gain: 0.06, dur: 1.6 });
    },
    // tags each get their own small motif
    tag({ tag } = {}) {
      if (tag === "tbr")  { bell({ freq: NOTE(4), gain: 0.11 }); bell({ at: 0.11, freq: NOTE(9), gain: 0.1 }); }
      else if (tag === "want") { [7, 12, 16].forEach((n, i) => bell({ at: i * 0.07, freq: NOTE(n), gain: 0.075, dur: 1.1 })); }
      else if (tag === "reading") { bell({ freq: NOTE(7), gain: 0.1, dur: 1.4 }); bell({ at: 0.16, freq: NOTE(4), gain: 0.08, dur: 1.6 }); }
      else if (tag === "read") { [0, 4, 7].forEach((n) => bell({ freq: NOTE(n), gain: 0.07, dur: 1.8 })); }
      else SOUNDS.tick();
    },
    tick() {
      noise({ dur: 0.03, type: "bandpass", freq: 2600, q: 3, gain: 0.12, attack: 0.002, release: 0.04 });
    },
  };

  function fadeTo(param, value, seconds) {
    const t = ctx.currentTime;
    param.cancelScheduledValues(t);
    param.setValueAtTime(Math.max(0.0001, param.value), t);
    param.exponentialRampToValueAtTime(Math.max(0.0001, value), t + seconds);
  }

  // ---------- public API + speaker button ----------

  function play(name, opts) {
    if (!enabled || !ctx || !SOUNDS[name]) return;
    if (ctx.state !== "running") return;
    try { SOUNDS[name](opts); } catch (err) { console.warn("sound:", err); }
  }

  const button = document.getElementById("soundBtn");

  /** The button shows what is actually happening: playing, off, or ready to resume. */
  function render() {
    if (!button) return;
    const playing = enabled && ctx?.state === "running";
    const label = playing ? "Sound on" : remembered ? "Resume sound" : "Sound off";
    button.setAttribute("aria-pressed", String(playing));
    button.setAttribute("aria-label", playing ? "Sound on. Turn sound off" : `${label}. Turn sound on`);
    button.title = playing ? "Book and scroll sounds on" : "Play book and scroll sounds";
    button.querySelector(".sound__waves")?.toggleAttribute("hidden", !playing);
    button.querySelector(".sound__mute")?.toggleAttribute("hidden", playing);
    const text = button.querySelector(".btn__label");
    if (text) text.textContent = label;
  }

  function setEnabled(on) {
    enabled = on;
    remembered = on;
    localStorage.setItem(STORAGE_KEY, on ? "on" : "off");
    if (on) {
      if (!ensureContext()) { enabled = false; render(); return; }
      // don't wait on resume(): the button label follows ctx.onstatechange instead
      ctx.resume().catch(() => {});
      // some browsers drop a resume that lands right after a suspend: try once more
      setTimeout(() => { if (enabled && ctx.state !== "running") ctx.resume().catch(() => {}); }, 350);
      fadeTo(out.gain, 1, FADE);
      play("tick");
    } else if (ctx) {
      // the (silent) context stays open so turning sound back on never depends on a
      // resume that some devices refuse
      fadeTo(out.gain, 0.0001, FADE);
    }
    render();
  }

  // a click turns sound off only if it is actually playing; otherwise it (re)starts it
  button?.addEventListener("click", () => setEnabled(!(enabled && ctx?.state === "running")));
  render();

  window.librarySound = { play, setEnabled, get enabled() { return enabled; } };
})();
