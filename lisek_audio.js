/**
 * LisekAudio — Procedural Web Audio API Engine for "Lisek na Polanie"
 * Pure ES6, zero external audio assets or CDN dependencies.
 * Exposes `window.LisekAudio` (and safe fallback in headless/Node environments).
 */
(function (root) {
  'use strict';

  const STORAGE_SFX_KEY = 'lisek_audio_sfx_muted';
  const STORAGE_MUSIC_KEY = 'lisek_audio_music_muted';

  const MUSIC_TARGET_GAIN = 0.072; // Gentle ~0.07 level for 20+ min relaxing play
  const SFX_TARGET_GAIN = 0.85;
  const MASTER_TARGET_GAIN = 0.9;

  // MIDI note number to Hz helper
  const midiToHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

  const nowMs = () => {
    if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
      return performance.now();
    }
    return Date.now();
  };

  const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);

  function safeStorageGet(key) {
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        return localStorage.getItem(key);
      }
    } catch (_) {
      // Ignore storage access restrictions
    }
    return null;
  }

  function safeStorageSet(key, val) {
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        localStorage.setItem(key, val);
      }
    } catch (_) {
      // Ignore storage access restrictions
    }
  }

  function getAudioContextCtor() {
    if (typeof window !== 'undefined') {
      return window.AudioContext || window.webkitAudioContext || null;
    }
    if (typeof globalThis !== 'undefined') {
      return globalThis.AudioContext || globalThis.webkitAudioContext || null;
    }
    return null;
  }

  /* ==========================================================================
     BIOME MUSICAL PALETTES (60–82 BPM, Pentatonic / Modal Fairytale Scales)
     ========================================================================== */

  const BIOMES = {
    // Słoneczna Polana — D Major / G Lydian sunlit Celtic harp & celesta
    meadow: {
      bpm: 74,
      padCutoff: 560,
      padGain: 0.42,
      harpGain: 0.68,
      celestaGain: 0.36,
      celestaChance: 0.42,
      drumPulse: false,
      arpPatterns: [
        [0, 2, 4, 5, 4, 2, 3, -1],
        [0, 1, 3, 5, -1, 4, 2, 1],
        [0, 2, 3, 4, 5, -1, 3, 2],
        [1, 3, 4, 5, 4, 3, -1, 2]
      ],
      chords: [
        // Dmaj9
        {
          pad: [50, 57, 62, 66],
          arp: [62, 66, 69, 73, 74, 76],
          melody: [74, 76, 78, 81, 83, 86]
        },
        // Gmaj7 (Lydian glow)
        {
          pad: [43, 55, 59, 66],
          arp: [59, 62, 66, 69, 71, 74],
          melody: [74, 76, 78, 81, 83, 86]
        },
        // Bm7
        {
          pad: [47, 54, 59, 62],
          arp: [59, 62, 66, 69, 71, 76],
          melody: [74, 76, 78, 81, 83, 86]
        },
        // A6sus4 -> Aadd9
        {
          pad: [45, 52, 57, 64],
          arp: [57, 61, 64, 66, 69, 73],
          melody: [73, 74, 76, 78, 81, 85]
        }
      ]
    },

    // Złoty Las Jesieni — A Dorian warm amber nostalgia
    autumn: {
      bpm: 66,
      padCutoff: 470,
      padGain: 0.46,
      harpGain: 0.66,
      celestaGain: 0.30,
      celestaChance: 0.36,
      drumPulse: false,
      arpPatterns: [
        [0, 2, 3, 5, 4, -1, 2, 1],
        [0, 1, 3, 4, -1, 5, 3, 2],
        [0, 2, 4, 3, 5, 4, -1, 1],
        [1, 2, 4, 5, 3, 2, -1, 0]
      ],
      chords: [
        // Am9
        {
          pad: [45, 52, 57, 60],
          arp: [57, 60, 64, 67, 69, 71],
          melody: [72, 74, 76, 79, 81, 83]
        },
        // Fmaj7
        {
          pad: [41, 53, 57, 60],
          arp: [57, 60, 64, 67, 69, 72],
          melody: [72, 74, 76, 79, 81, 84]
        },
        // Dm9
        {
          pad: [50, 53, 57, 64],
          arp: [57, 62, 64, 65, 69, 72],
          melody: [72, 74, 76, 77, 81, 84]
        },
        // Em7
        {
          pad: [40, 52, 55, 59],
          arp: [55, 59, 62, 64, 67, 71],
          melody: [71, 74, 76, 79, 81, 83]
        }
      ]
    },

    // Kryształowa Grota — E Lydian shimmering glass cavern
    crystal: {
      bpm: 62,
      padCutoff: 620,
      padGain: 0.40,
      harpGain: 0.56,
      celestaGain: 0.50,
      celestaChance: 0.58,
      drumPulse: false,
      arpPatterns: [
        [0, 3, 5, 4, -1, 2, 4, -1],
        [0, 2, 4, 5, -1, 3, 5, 2],
        [1, 3, 5, -1, 4, 2, 3, -1],
        [0, 4, 3, 5, 4, -1, 2, 1]
      ],
      chords: [
        // Emaj9
        {
          pad: [40, 52, 56, 63],
          arp: [64, 66, 68, 71, 75, 76],
          melody: [76, 78, 80, 83, 85, 87]
        },
        // C#m9
        {
          pad: [49, 56, 61, 64],
          arp: [61, 64, 68, 71, 73, 75],
          melody: [75, 76, 78, 80, 83, 85]
        },
        // Amaj7#11
        {
          pad: [45, 52, 57, 63],
          arp: [61, 64, 68, 71, 73, 76],
          melody: [76, 78, 80, 81, 83, 87]
        },
        // Badd11
        {
          pad: [47, 54, 59, 64],
          arp: [59, 63, 66, 68, 71, 75],
          melody: [75, 76, 78, 80, 83, 87]
        }
      ]
    },

    // Mroźna Zorza — C Lydian / Am9 aurora stillness & frost chimes
    frost: {
      bpm: 60,
      padCutoff: 640,
      padGain: 0.44,
      harpGain: 0.52,
      celestaGain: 0.52,
      celestaChance: 0.54,
      drumPulse: false,
      arpPatterns: [
        [0, 2, 5, -1, 4, 3, -1, 2],
        [0, 3, 4, 5, -1, 2, 4, -1],
        [1, 4, 5, -1, 3, 2, 4, -1],
        [0, 2, 4, -1, 5, 3, 2, -1]
      ],
      chords: [
        // Cmaj9
        {
          pad: [48, 55, 60, 64],
          arp: [60, 64, 67, 71, 74, 76],
          melody: [76, 79, 81, 83, 86, 88]
        },
        // Am9
        {
          pad: [45, 52, 57, 64],
          arp: [60, 64, 67, 71, 72, 76],
          melody: [76, 79, 81, 83, 84, 88]
        },
        // Fmaj7#11
        {
          pad: [41, 53, 57, 64],
          arp: [60, 64, 67, 69, 71, 76],
          melody: [76, 77, 79, 81, 83, 88]
        },
        // G6add9
        {
          pad: [43, 55, 59, 62],
          arp: [59, 62, 64, 67, 71, 74],
          melody: [74, 76, 79, 81, 83, 86]
        }
      ]
    },

    // Podniebna Cytadela Gwiazd — F Lydian celestial harp & shimmering star-bells (78 BPM)
    sky: {
      bpm: 78,
      padCutoff: 740,
      padGain: 0.46,
      harpGain: 0.66,
      celestaGain: 0.56,
      celestaChance: 0.64,
      drumPulse: false,
      arpPatterns: [
        [0, 2, 4, 5, 3, 5, 4, 2],
        [0, 1, 3, 5, 4, 2, 5, -1],
        [1, 3, 5, 4, 2, 4, 3, -1],
        [0, 2, 5, 3, 4, 5, 3, 1]
      ],
      chords: [
        // Fmaj9#11 (celestial Lydian)
        {
          pad: [41, 53, 60, 64],
          arp: [60, 64, 67, 71, 72, 76],
          melody: [76, 79, 81, 83, 84, 88]
        },
        // G6add9/F
        {
          pad: [43, 55, 59, 64],
          arp: [62, 64, 67, 71, 74, 76],
          melody: [74, 76, 79, 81, 83, 86]
        },
        // Am9
        {
          pad: [45, 52, 60, 64],
          arp: [60, 64, 67, 71, 72, 76],
          melody: [76, 79, 81, 83, 86, 88]
        },
        // Cmaj9
        {
          pad: [48, 55, 60, 64],
          arp: [64, 67, 71, 72, 74, 79],
          melody: [76, 79, 81, 83, 84, 88]
        }
      ]
    },

    // Poświata Bossa — D Dorian dramatic yet warm woodland fairytale tension
    boss: {
      bpm: 82,
      padCutoff: 520,
      padGain: 0.52,
      harpGain: 0.72,
      celestaGain: 0.34,
      celestaChance: 0.38,
      drumPulse: true,
      arpPatterns: [
        [0, 2, 4, 2, 5, 3, 4, 1],
        [0, 3, 2, 4, 5, 4, 3, 2],
        [0, 1, 3, 5, 4, 2, 3, 1],
        [0, 2, 5, 3, 4, 5, 2, 1]
      ],
      chords: [
        // Dm9
        {
          pad: [38, 50, 57, 62],
          arp: [50, 57, 60, 62, 65, 69],
          melody: [69, 72, 74, 76, 77, 81]
        },
        // Bbmaj7
        {
          pad: [34, 46, 53, 58],
          arp: [53, 57, 58, 62, 65, 69],
          melody: [69, 70, 74, 77, 81, 82]
        },
        // Gm9
        {
          pad: [43, 50, 55, 58],
          arp: [55, 58, 62, 65, 67, 70],
          melody: [70, 74, 77, 79, 81, 82]
        },
        // A7sus4
        {
          pad: [33, 45, 52, 57],
          arp: [52, 55, 57, 61, 64, 69],
          melody: [69, 73, 74, 76, 79, 81]
        }
      ]
    },

    // Finał Kronik — Heroiczny 98 BPM motyw ostatecznego starcia i Boss Rush
    finale: {
      bpm: 98,
      padCutoff: 640,
      padGain: 0.54,
      harpGain: 0.78,
      celestaGain: 0.44,
      celestaChance: 0.56,
      drumPulse: true,
      arpPatterns: [
        [0, 2, 4, 5, 3, 4, 2, 1],
        [0, 3, 5, 4, 2, 5, 3, 1],
        [0, 1, 4, 5, 4, 2, 3, 5],
        [0, 2, 5, 3, 5, 4, 2, 1]
      ],
      chords: [
        // Em9 heroic
        {
          pad: [40, 52, 59, 64],
          arp: [52, 59, 62, 64, 67, 71],
          melody: [71, 74, 76, 78, 79, 83]
        },
        // Cmaj9 soaring
        {
          pad: [36, 48, 55, 60],
          arp: [55, 59, 60, 64, 67, 71],
          melody: [71, 72, 76, 79, 83, 84]
        },
        // Dadd9 radiant
        {
          pad: [38, 50, 57, 62],
          arp: [57, 62, 64, 66, 69, 74],
          melody: [74, 76, 78, 81, 83, 86]
        },
        // B7sus4 dramatic lift
        {
          pad: [35, 47, 54, 59],
          arp: [54, 57, 59, 63, 66, 71],
          melody: [71, 75, 76, 78, 81, 83]
        }
      ]
    }
  };

  function normalizeBiome(style) {
    if (typeof style === 'string' && Object.prototype.hasOwnProperty.call(BIOMES, style)) {
      return style;
    }
    return 'meadow';
  }

  /* ==========================================================================
     CORE ENGINE CLASS
     ========================================================================== */

  class LisekAudioEngine {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.compressor = null;
      this.masterWarmth = null;
      this.sfxBus = null;
      this.sfxReverbSend = null;
      this.musicBus = null;
      this.musicTransitionGain = null;
      this.musicBaseBus = null;
      this.musicPulseBus = null;
      this.musicDramaBus = null;
      this.reverbInput = null;
      this.noiseBuffer = null;

      this.sfxMuted = safeStorageGet(STORAGE_SFX_KEY) === '1';
      this.musicMuted = safeStorageGet(STORAGE_MUSIC_KEY) === '1';

      // Music scheduler & dynamic intensity state (0..1)
      this.currentBiome = 'meadow';
      this.musicIntensity = 0;
      this._pulseTargetGain = 0.0001;
      this._dramaTargetGain = 0.0001;
      this.musicWanted = false;
      this.musicTimer = null;
      this.nextNoteTime = 0;
      this.stepIndex = 0;
      this.chordIndex = 0;
      this.barCount = 0;

      // Throttling & streaks
      this.lastPlayMap = Object.create(null);
      this.xpAutoCombo = 0;
      this.lastXpMs = 0;
      this.shrinePulseStep = 0;
      this.lastShrineMs = 0;
    }

    /* ------------------------------------------------------------------------
       1. SAFE INITIALIZATION & MUTE CONTROLS
       ------------------------------------------------------------------------ */

    _initGraph() {
      if (this.ctx) return this.ctx;
      const AudioCtx = getAudioContextCtor();
      if (!AudioCtx) return null;

      try {
        const ctx = new AudioCtx();
        this.ctx = ctx;

        // Warm master lowpass tilt so dense spells stay silky and never harsh
        const warmth = ctx.createBiquadFilter();
        warmth.type = 'lowpass';
        warmth.frequency.value = 9800;
        warmth.Q.value = 0.5;

        // Master compressor / soft limiter preventing clipping even with 10+ spells
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -16;
        comp.knee.value = 24;
        comp.ratio.value = 6;
        comp.attack.value = 0.004;
        comp.release.value = 0.18;

        const master = ctx.createGain();
        master.gain.value = MASTER_TARGET_GAIN;

        warmth.connect(comp);
        comp.connect(master);
        master.connect(ctx.destination);

        // SFX bus
        const sfxBus = ctx.createGain();
        sfxBus.gain.value = this.sfxMuted ? 0.0001 : SFX_TARGET_GAIN;
        sfxBus.connect(warmth);

        // Music bus (with separate biome crossfade/transition gain & dynamic layer sub-buses)
        const musicTransition = ctx.createGain();
        musicTransition.gain.value = 1.0;

        const musicBaseBus = ctx.createGain();
        musicBaseBus.gain.value = 1.0;
        musicBaseBus.connect(musicTransition);

        const initPulseGain = this._computePulseGain(this.musicIntensity);
        const musicPulseBus = ctx.createGain();
        musicPulseBus.gain.value = initPulseGain;
        musicPulseBus.connect(musicTransition);

        const initDramaGain = this._computeDramaGain(this.musicIntensity);
        const musicDramaBus = ctx.createGain();
        musicDramaBus.gain.value = initDramaGain;
        musicDramaBus.connect(musicTransition);

        this._pulseTargetGain = initPulseGain;
        this._dramaTargetGain = initDramaGain;

        const musicBus = ctx.createGain();
        musicBus.gain.value = this.musicMuted ? 0.0001 : MUSIC_TARGET_GAIN;

        musicTransition.connect(musicBus);
        musicBus.connect(warmth);

        // Lightweight procedural fairytale reverb (dual damped delay network)
        const revIn = ctx.createGain();
        revIn.gain.value = 1.0;

        const revOut = ctx.createGain();
        revOut.gain.value = 0.38;
        revOut.connect(warmth);

        const delayA = ctx.createDelay(1.0);
        delayA.delayTime.value = 0.23;
        const dampA = ctx.createBiquadFilter();
        dampA.type = 'lowpass';
        dampA.frequency.value = 2400;
        const fbA = ctx.createGain();
        fbA.gain.value = 0.31;

        const delayB = ctx.createDelay(1.0);
        delayB.delayTime.value = 0.37;
        const dampB = ctx.createBiquadFilter();
        dampB.type = 'lowpass';
        dampB.frequency.value = 2100;
        const fbB = ctx.createGain();
        fbB.gain.value = 0.29;

        // Cross-coupled gentle feedback for spacious woodland tail
        revIn.connect(delayA);
        revIn.connect(delayB);

        delayA.connect(dampA);
        dampA.connect(revOut);
        dampA.connect(fbA);
        fbA.connect(delayB);

        delayB.connect(dampB);
        dampB.connect(revOut);
        dampB.connect(fbB);
        fbB.connect(delayA);

        // Sends into reverb
        const sfxRevSend = ctx.createGain();
        sfxRevSend.gain.value = 0.24;
        sfxBus.connect(sfxRevSend);
        sfxRevSend.connect(revIn);

        const musicRevSend = ctx.createGain();
        musicRevSend.gain.value = 0.55;
        musicBus.connect(musicRevSend);
        musicRevSend.connect(revIn);

        this.masterWarmth = warmth;
        this.compressor = comp;
        this.masterGain = master;
        this.sfxBus = sfxBus;
        this.sfxReverbSend = sfxRevSend;
        this.musicTransitionGain = musicTransition;
        this.musicBaseBus = musicBaseBus;
        this.musicPulseBus = musicPulseBus;
        this.musicDramaBus = musicDramaBus;
        this.musicBus = musicBus;
        this.reverbInput = revIn;

        // Pre-bake reusable pink-tinted noise buffer for wind/fire/frost/drums
        this._buildNoiseBuffer(ctx);

        return ctx;
      } catch (_) {
        this.ctx = null;
        return null;
      }
    }

    _buildNoiseBuffer(ctx) {
      try {
        const len = Math.floor(ctx.sampleRate * 1.4);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        // Gentle Paul Kellet pink-noise approximation for warm organic air/fire
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.96900 * b2 + white * 0.1538520;
          b3 = 0.86650 * b3 + white * 0.3104856;
          b4 = 0.55000 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.0168980;
          const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
          b6 = white * 0.115926;
          data[i] = clamp(pink, -1, 1);
        }
        this.noiseBuffer = buf;
      } catch (_) {
        this.noiseBuffer = null;
      }
    }

    // Aplikacja w tle (zminimalizowana, wygaszony ekran): cisza i brak pracy w tle
    setBackground(hidden) {
      this.inBackground = Boolean(hidden);
      const ctx = this.ctx;
      if (!ctx) return;
      try {
        if (this.inBackground) {
          this._clearMusicTimer();
          const p = ctx.suspend();
          if (p && typeof p.catch === 'function') p.catch(() => {});
          return;
        }
        const resumed = () => {
          if (!this.inBackground && this.musicWanted && !this.musicMuted && !this.musicTimer) {
            this._startMusicScheduler();
          }
        };
        const p = ctx.resume();
        if (p && typeof p.then === 'function') p.then(resumed).catch(() => {});
        else resumed();
      } catch (_) {
        // Non-fatal
      }
    }

    _ensureContext() {
      const ctx = this._initGraph();
      if (!ctx) return null;
      if (ctx.state === 'suspended' && !this.inBackground) {
        try {
          const p = ctx.resume();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        } catch (_) {
          // Ignore resume errors before user gesture
        }
      }
      return ctx;
    }

    _ensureSfx() {
      if (this.sfxMuted) return null;
      const ctx = this._ensureContext();
      if (!ctx || !this.sfxBus) return null;
      return ctx;
    }

    unlock() {
      const ctx = this._ensureContext();
      if (!ctx) return false;

      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        try {
          const p = ctx.resume();
          if (p && typeof p.then === 'function') {
            p.then(() => {
              if (this.musicWanted && !this.musicMuted) {
                if (!this.musicTimer) this._startMusicScheduler();
                else this._scheduleMusicWindow();
              }
            }).catch(() => {});
          }
        } catch (_) {
          // Non-fatal
        }
      }

      // Silent 1-sample unlock impulse for iOS/Safari reliability
      try {
        const buf = ctx.createBuffer(1, 1, ctx.sampleRate);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(ctx.destination);
        src.start(0);
      } catch (_) {
        // Non-fatal
      }

      if (this.musicWanted && !this.musicMuted && !this.musicTimer) {
        this._startMusicScheduler();
      }
      return true;
    }

    isSfxMuted() {
      return this.sfxMuted;
    }

    isMusicMuted() {
      return this.musicMuted;
    }

    setSfxMuted(muted) {
      this.sfxMuted = Boolean(muted);
      safeStorageSet(STORAGE_SFX_KEY, this.sfxMuted ? '1' : '0');
      if (this.ctx && this.sfxBus) {
        const t = this.ctx.currentTime;
        this.sfxBus.gain.cancelScheduledValues(t);
        this.sfxBus.gain.setTargetAtTime(this.sfxMuted ? 0.0001 : SFX_TARGET_GAIN, t, 0.025);
      }
      return this.sfxMuted;
    }

    setMusicMuted(muted) {
      this.musicMuted = Boolean(muted);
      safeStorageSet(STORAGE_MUSIC_KEY, this.musicMuted ? '1' : '0');
      if (this.ctx && this.musicBus) {
        const t = this.ctx.currentTime;
        this.musicBus.gain.cancelScheduledValues(t);
        this.musicBus.gain.setTargetAtTime(this.musicMuted ? 0.0001 : MUSIC_TARGET_GAIN, t, 0.08);
      }
      if (this.musicMuted) {
        this._clearMusicTimer();
      } else if (this.musicWanted) {
        this._ensureContext();
        this._startMusicScheduler();
      }
      return this.musicMuted;
    }

    toggleSfx() {
      return this.setSfxMuted(!this.sfxMuted);
    }

    toggleMusic() {
      return this.setMusicMuted(!this.musicMuted);
    }

    getBiome() {
      return this.currentBiome;
    }

    isMusicPlaying() {
      return Boolean(this.musicWanted && !this.musicMuted && this.musicTimer);
    }

    _canPlay(key, minGapMs) {
      const t = nowMs();
      const prev = this.lastPlayMap[key];
      if (prev !== undefined && t - prev < minGapMs) {
        return false;
      }
      this.lastPlayMap[key] = t;
      return true;
    }

    /* ------------------------------------------------------------------------
       SYNTHESIS PRIMITIVES (Fairytale Harp, Celesta, Pad, Horn, Filtered Noise)
       ------------------------------------------------------------------------ */

    _playTone({
      freq,
      freqEnd = null,
      dur = 0.2,
      type = 'sine',
      vol = 0.08,
      attack = 0.008,
      delay = 0,
      time = null,
      bus = null,
      filterFreq = null,
      filterEnd = null,
      filterType = 'lowpass',
      q = 0.8
    }) {
      const ctx = this.ctx;
      const dest = bus || this._resolveSfxDest();
      if (!ctx || !dest) return;

      const t = (time !== null ? time : ctx.currentTime) + delay;
      const safeDur = Math.max(0.02, dur);
      const safeFreq = Math.max(24, Number(freq) || 440);
      const safeVol = Math.max(0.0002, Number(vol) || 0.05);

      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(safeFreq, t);
      if (freqEnd !== null && Number.isFinite(freqEnd)) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(24, freqEnd), t + safeDur);
      }

      const gain = ctx.createGain();
      const atk = Math.min(attack, safeDur * 0.4);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(safeVol, t + atk);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + safeDur);

      if (filterFreq !== null) {
        const flt = ctx.createBiquadFilter();
        flt.type = filterType;
        flt.Q.value = q;
        flt.frequency.setValueAtTime(Math.max(40, filterFreq), t);
        if (filterEnd !== null) {
          flt.frequency.exponentialRampToValueAtTime(Math.max(40, filterEnd), t + safeDur);
        }
        osc.connect(flt);
        flt.connect(gain);
      } else {
        osc.connect(gain);
      }

      gain.connect(dest);
      osc.start(t);
      osc.stop(t + safeDur + 0.03);
    }

    _playHarp(freq, startTime, dur, vol, bus) {
      const ctx = this.ctx;
      const dest = bus || this.sfxBus;
      if (!ctx || !dest) return;

      const t = startTime;
      const safeDur = Math.max(0.12, dur);

      // Plucked triangle fundamental through decaying lowpass
      const osc1 = ctx.createOscillator();
      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(freq, t);

      // Warm 2nd harmonic pluck shimmer
      const osc2 = ctx.createOscillator();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(freq * 2, t);

      const flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.Q.value = 0.7;
      flt.frequency.setValueAtTime(Math.min(7200, freq * 5.2), t);
      flt.frequency.exponentialRampToValueAtTime(Math.max(280, freq * 1.35), t + safeDur * 0.78);

      const g1 = ctx.createGain();
      g1.gain.setValueAtTime(0.0001, t);
      g1.gain.linearRampToValueAtTime(vol, t + 0.007);
      g1.gain.exponentialRampToValueAtTime(0.0001, t + safeDur);

      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.0001, t);
      g2.gain.linearRampToValueAtTime(vol * 0.26, t + 0.005);
      g2.gain.exponentialRampToValueAtTime(0.0001, t + safeDur * 0.42);

      osc1.connect(flt);
      flt.connect(g1);
      g1.connect(dest);

      osc2.connect(g2);
      g2.connect(dest);

      osc1.start(t);
      osc2.start(t);
      osc1.stop(t + safeDur + 0.04);
      osc2.stop(t + safeDur * 0.45 + 0.04);
    }

    _playCelesta(freq, startTime, dur, vol, bus) {
      const ctx = this.ctx;
      const dest = bus || this.sfxBus;
      if (!ctx || !dest) return;

      const t = startTime;
      const safeDur = Math.max(0.14, dur);

      // Pure bell fundamental
      this._playTone({
        freq,
        dur: safeDur,
        type: 'sine',
        vol,
        attack: 0.004,
        time: t,
        bus: dest
      });

      // Gentle octave shimmer
      this._playTone({
        freq: freq * 2.0,
        dur: safeDur * 0.55,
        type: 'sine',
        vol: vol * 0.24,
        attack: 0.003,
        time: t,
        bus: dest
      });

      // Delicate crystalline 3rd overtone tap (bell chime bloom)
      this._playTone({
        freq: freq * 3.004,
        dur: Math.min(0.14, safeDur * 0.22),
        type: 'sine',
        vol: vol * 0.09,
        attack: 0.002,
        time: t,
        bus: dest
      });
    }

    _playPadChord(midiNotes, startTime, dur, vol, cutoff, bus) {
      const ctx = this.ctx;
      const dest = bus || this.musicTransitionGain;
      if (!ctx || !dest || !Array.isArray(midiNotes)) return;

      const t = startTime;
      const safeDur = Math.max(1.2, dur);
      const perVoice = vol / Math.max(1, midiNotes.length);

      const flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.Q.value = 0.6;
      flt.frequency.setValueAtTime(cutoff * 0.78, t);
      flt.frequency.linearRampToValueAtTime(cutoff, t + safeDur * 0.42);
      flt.frequency.linearRampToValueAtTime(cutoff * 0.72, t + safeDur);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(1.0, t + safeDur * 0.34);
      env.gain.setValueAtTime(1.0, t + safeDur * 0.62);
      env.gain.exponentialRampToValueAtTime(0.0001, t + safeDur + 0.45);

      flt.connect(env);
      env.connect(dest);

      for (let i = 0; i < midiNotes.length; i++) {
        const hz = midiToHz(midiNotes[i]);
        // Two softly detuned voices for lush warmth
        const oscA = ctx.createOscillator();
        const oscB = ctx.createOscillator();
        oscA.type = i === 0 ? 'triangle' : 'sine';
        oscB.type = 'sine';
        oscA.frequency.setValueAtTime(hz, t);
        oscB.frequency.setValueAtTime(hz, t);
        oscA.detune.value = -4.5;
        oscB.detune.value = 4.5;

        const g = ctx.createGain();
        g.gain.value = perVoice * (i === 0 ? 0.68 : 0.48);

        oscA.connect(g);
        oscB.connect(g);
        g.connect(flt);

        oscA.start(t);
        oscB.start(t);
        oscA.stop(t + safeDur + 0.5);
        oscB.stop(t + safeDur + 0.5);
      }
    }

    _playNoise({
      startTime = null,
      delay = 0,
      dur = 0.18,
      vol = 0.08,
      attack = 0.015,
      filterType = 'bandpass',
      freqStart = 1000,
      freqEnd = 2200,
      q = 1.2,
      bus = null
    }) {
      const ctx = this.ctx;
      const dest = bus || this._resolveSfxDest();
      if (!ctx || !dest || !this.noiseBuffer) return;

      const t = (startTime !== null ? startTime : ctx.currentTime) + delay;
      const safeDur = Math.max(0.03, dur);

      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;

      const flt = ctx.createBiquadFilter();
      flt.type = filterType;
      flt.Q.value = q;
      flt.frequency.setValueAtTime(Math.max(40, freqStart), t);
      if (freqEnd !== null && Number.isFinite(freqEnd)) {
        flt.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t + safeDur);
      }

      const gain = ctx.createGain();
      const atk = Math.min(attack, safeDur * 0.45);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(Math.max(0.0002, vol), t + atk);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + safeDur);

      src.connect(flt);
      flt.connect(gain);
      gain.connect(dest);

      const maxOffset = Math.max(0, this.noiseBuffer.duration - 0.1);
      const offset = Math.random() * maxOffset;
      src.start(t, offset);
      src.stop(t + safeDur + 0.03);
    }

    _playForestHorn(freq, startTime, dur, vol, bus) {
      const ctx = this.ctx;
      const dest = bus || this.sfxBus;
      if (!ctx || !dest) return;

      const t = startTime;
      const safeDur = Math.max(0.25, dur);

      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.setValueAtTime(freq, t);

      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(freq * 0.5, t);

      // Gentle horn vibrato
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 4.6;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = freq * 0.009;
      lfo.connect(lfoGain);
      lfoGain.connect(osc1.frequency);

      const flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.Q.value = 1.6;
      flt.frequency.setValueAtTime(freq * 1.3, t);
      flt.frequency.exponentialRampToValueAtTime(freq * 3.6, t + safeDur * 0.35);
      flt.frequency.exponentialRampToValueAtTime(freq * 1.7, t + safeDur);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + safeDur * 0.18);
      g.gain.setValueAtTime(vol * 0.88, t + safeDur * 0.68);
      g.gain.exponentialRampToValueAtTime(0.0001, t + safeDur);

      osc1.connect(flt);
      osc2.connect(flt);
      flt.connect(g);
      g.connect(dest);

      osc1.start(t);
      osc2.start(t);
      lfo.start(t);
      osc1.stop(t + safeDur + 0.04);
      osc2.stop(t + safeDur + 0.04);
      lfo.stop(t + safeDur + 0.04);
    }

    _playPizzicatoBass(freq, startTime, dur, vol, bus) {
      const ctx = this.ctx;
      const dest = bus || this.musicDramaBus || this.musicTransitionGain;
      if (!ctx || !dest) return;

      const t = startTime;
      const safeFreq = Math.max(32, Number(freq) || 65.41);
      const safeDur = Math.max(0.16, dur);
      const safeVol = Math.max(0.0002, Number(vol) || 0.3);

      // Plucked cello / contrabass fundamental + warm sub body
      const osc1 = ctx.createOscillator();
      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(safeFreq * 1.012, t);
      osc1.frequency.exponentialRampToValueAtTime(safeFreq, t + 0.028);

      const osc2 = ctx.createOscillator();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(safeFreq, t);

      const flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.Q.value = 1.1;
      flt.frequency.setValueAtTime(Math.min(1400, safeFreq * 4.4), t);
      flt.frequency.exponentialRampToValueAtTime(Math.max(90, safeFreq * 1.35), t + safeDur * 0.7);

      const g1 = ctx.createGain();
      g1.gain.setValueAtTime(0.0001, t);
      g1.gain.linearRampToValueAtTime(safeVol * 0.72, t + 0.006);
      g1.gain.exponentialRampToValueAtTime(0.0001, t + safeDur);

      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.0001, t);
      g2.gain.linearRampToValueAtTime(safeVol * 0.45, t + 0.008);
      g2.gain.exponentialRampToValueAtTime(0.0001, t + safeDur * 0.85);

      osc1.connect(flt);
      flt.connect(g1);
      g1.connect(dest);

      osc2.connect(g2);
      g2.connect(dest);

      osc1.start(t);
      osc2.start(t);
      osc1.stop(t + safeDur + 0.04);
      osc2.stop(t + safeDur * 0.88 + 0.04);
    }

    _playFrameDrum(startTime, accent, vol, bus) {
      const ctx = this.ctx;
      const dest = bus || this.musicPulseBus || this.musicTransitionGain;
      if (!ctx || !dest) return;

      const t = startTime;
      const safeVol = Math.max(0.0002, Number(vol) || 0.35);

      // Warm wooden bodhrán membrane thump
      this._playTone({
        freq: accent ? 96 : 78,
        freqEnd: accent ? 48 : 44,
        dur: accent ? 0.22 : 0.17,
        type: 'sine',
        vol: safeVol,
        attack: 0.004,
        time: t,
        bus: dest
      });

      // Soft woody body resonance + gentle skin tap
      this._playNoise({
        startTime: t,
        dur: accent ? 0.075 : 0.055,
        vol: safeVol * 0.28,
        attack: 0.002,
        filterType: 'lowpass',
        freqStart: accent ? 480 : 380,
        freqEnd: 165,
        q: 0.95,
        bus: dest
      });
    }

    _playTambourine(startTime, vol, bus) {
      const ctx = this.ctx;
      const dest = bus || this.musicPulseBus || this.musicTransitionGain;
      if (!ctx || !dest) return;

      const t = startTime;
      const safeVol = Math.max(0.0002, Number(vol) || 0.12);

      // Airy wooden tambourine brush shimmer
      this._playNoise({
        startTime: t,
        dur: 0.068,
        vol: safeVol * 0.72,
        attack: 0.004,
        filterType: 'bandpass',
        freqStart: 5000,
        freqEnd: 6800,
        q: 2.1,
        bus: dest
      });

      // Delicate metallic jingle pair (soft, fairy-light, never piercing)
      this._playTone({
        freq: 5620,
        dur: 0.048,
        type: 'sine',
        vol: safeVol * 0.16,
        attack: 0.002,
        time: t,
        bus: dest
      });
      this._playTone({
        freq: 7140,
        dur: 0.042,
        type: 'sine',
        vol: safeVol * 0.12,
        attack: 0.002,
        delay: 0.005,
        time: t,
        bus: dest
      });
    }

    /* ------------------------------------------------------------------------
       2. PROCEDURAL BIOME MUSIC (Dynamic Layered Fairytale Harp, Celesta, Pad)
       ------------------------------------------------------------------------ */

    _computePulseGain(intensity) {
      if (intensity < 0.35) return 0.0001;
      return clamp(0.45 + ((intensity - 0.35) / 0.4) * 0.55, 0.45, 1.0);
    }

    _computeDramaGain(intensity) {
      if (intensity < 0.75) return 0.0001;
      return clamp(0.55 + ((intensity - 0.75) / 0.25) * 0.45, 0.55, 1.0);
    }

    _getEffectiveEighthDur(biome) {
      const baseEighth = 60 / biome.bpm / 2;
      if (this.musicIntensity >= 0.75) {
        const boost = 1 + ((this.musicIntensity - 0.75) / 0.25) * 0.08;
        return baseEighth / boost;
      }
      return baseEighth;
    }

    /**
     * Smoothly adjusts layered music intensity from 0 (calm fairytale) to 1 (boss/elite drama).
     * Click-free exponential smoothing on dedicated layer sub-buses.
     */
    setIntensity(level) {
      const num = Number(level);
      if (!Number.isFinite(num)) {
        return this.musicIntensity;
      }
      const next = clamp(num, 0, 1);
      this.musicIntensity = next;

      const targetPulse = this._computePulseGain(next);
      const targetDrama = this._computeDramaGain(next);

      if (this.ctx && this.musicPulseBus && this.musicDramaBus) {
        const t = this.ctx.currentTime;
        if (Math.abs(targetPulse - this._pulseTargetGain) > 0.002) {
          this._pulseTargetGain = targetPulse;
          this.musicPulseBus.gain.cancelScheduledValues(t);
          this.musicPulseBus.gain.setTargetAtTime(targetPulse, t, 0.32);
        }
        if (Math.abs(targetDrama - this._dramaTargetGain) > 0.002) {
          this._dramaTargetGain = targetDrama;
          this.musicDramaBus.gain.cancelScheduledValues(t);
          this.musicDramaBus.gain.setTargetAtTime(targetDrama, t, 0.32);
        }
      } else {
        this._pulseTargetGain = targetPulse;
        this._dramaTargetGain = targetDrama;
      }

      return this.musicIntensity;
    }

    getIntensity() {
      return this.musicIntensity;
    }

    startMusic(biomeStyle = 'meadow') {
      this.currentBiome = normalizeBiome(biomeStyle);
      this.musicWanted = true;

      if (this.musicMuted) return false;
      const ctx = this._ensureContext();
      if (!ctx) return false;

      // Fade music bus gently in
      if (this.musicBus) {
        const t = ctx.currentTime;
        this.musicBus.gain.cancelScheduledValues(t);
        this.musicBus.gain.setValueAtTime(Math.max(0.0001, this.musicBus.gain.value), t);
        this.musicBus.gain.setTargetAtTime(MUSIC_TARGET_GAIN, t, 0.25);
      }

      if (!this.musicTimer) {
        this._startMusicScheduler();
      }
      return true;
    }

    stopMusic() {
      this.musicWanted = false;
      this._clearMusicTimer();
      if (this.ctx && this.musicBus) {
        const t = this.ctx.currentTime;
        this.musicBus.gain.cancelScheduledValues(t);
        this.musicBus.gain.setTargetAtTime(0.0001, t, 0.14);
      }
    }

    setBiome(biomeStyle) {
      const nextBiome = normalizeBiome(biomeStyle);
      if (nextBiome === this.currentBiome) return this.currentBiome;
      this.currentBiome = nextBiome;

      // Smooth crossfade breath if music is running
      if (this.ctx && this.musicTransitionGain && this.musicWanted && !this.musicMuted) {
        const t = this.ctx.currentTime;
        this.musicTransitionGain.gain.cancelScheduledValues(t);
        this.musicTransitionGain.gain.setValueAtTime(this.musicTransitionGain.gain.value, t);
        this.musicTransitionGain.gain.linearRampToValueAtTime(0.42, t + 0.22);
        this.musicTransitionGain.gain.linearRampToValueAtTime(1.0, t + 0.85);
        // Align next bar gracefully onto the new biome's tonic chord
        this.chordIndex = 0;
        this.stepIndex = 0;
      }
      return this.currentBiome;
    }

    _clearMusicTimer() {
      if (this.musicTimer !== null) {
        clearInterval(this.musicTimer);
        this.musicTimer = null;
      }
    }

    _startMusicScheduler() {
      if (!this.ctx) return;
      this._clearMusicTimer();

      this.nextNoteTime = this.ctx.currentTime + 0.08;
      this.stepIndex = 0;
      this.chordIndex = 0;
      this.barCount = 0;

      // Lookahead scheduler (110ms tick, 260ms audio lookahead)
      this.musicTimer = setInterval(() => {
        this._scheduleMusicWindow();
      }, 110);
      this._scheduleMusicWindow();
    }

    _scheduleMusicWindow() {
      if (!this.ctx || !this.musicWanted || this.musicMuted) return;
      if (this.ctx.state !== 'running') return;

      const lookaheadSec = 0.26;
      const now = this.ctx.currentTime;

      // Recover cleanly if tab was backgrounded
      if (this.nextNoteTime < now - 0.5) {
        this.nextNoteTime = now + 0.06;
      }

      let guard = 0;
      while (this.nextNoteTime < now + lookaheadSec && guard < 12) {
        this._scheduleMusicStep(this.nextNoteTime);
        const biome = BIOMES[this.currentBiome] || BIOMES.meadow;
        const eighthDur = this._getEffectiveEighthDur(biome);
        this.nextNoteTime += eighthDur;
        guard++;
      }
    }

    _scheduleMusicStep(stepTime) {
      const biome = BIOMES[this.currentBiome] || BIOMES.meadow;
      const chord = biome.chords[this.chordIndex % biome.chords.length];
      const eighthDur = this._getEffectiveEighthDur(biome);
      const barDur = eighthDur * 8;
      const baseBus = this.musicBaseBus || this.musicTransitionGain;
      const pulseBus = this.musicPulseBus || baseBus;
      const dramaBus = this.musicDramaBus || baseBus;
      if (!baseBus) return;

      const intensity = this.musicIntensity;
      const hasPulseLayer = intensity >= 0.35;
      const hasDramaLayer = intensity >= 0.75;

      // 1. Warm breathing pad at start of each bar (base calm layer)
      if (this.stepIndex === 0) {
        const dynamicCutoff = biome.padCutoff * (1 + intensity * 0.22);
        this._playPadChord(
          chord.pad,
          stepTime,
          barDur * 1.12,
          biome.padGain,
          dynamicCutoff,
          baseBus
        );
      }

      // 2. Fairytale harp arpeggio step (with subtle human rubato & velocity variation)
      const pat = biome.arpPatterns[this.barCount % biome.arpPatterns.length];
      const noteSlot = pat[this.stepIndex % pat.length];
      if (noteSlot >= 0) {
        const midi = chord.arp[noteSlot % chord.arp.length];
        const rubato = (Math.random() - 0.5) * 0.012;
        const velAccent = this.stepIndex === 0 ? 1.12 : this.stepIndex === 4 ? 1.0 : 0.84;
        const humanVel = velAccent * (0.9 + Math.random() * 0.2);
        const harpDur = eighthDur * (this.stepIndex === 0 ? 4.4 : 3.2);
        const harpTime = Math.max(this.ctx.currentTime, stepTime + rubato);
        this._playHarp(
          midiToHz(midi),
          harpTime,
          harpDur,
          biome.harpGain * humanVel * 0.42,
          baseBus
        );

        // Layer 2 (intensity >= 0.35): richer harmonic arpeggio doubling on pulse bus
        if (hasPulseLayer) {
          const isStrongBeat = this.stepIndex === 0 || this.stepIndex === 4;
          const doubleMidi = isStrongBeat ? midi - 12 : midi + 12;
          const doubleVol = biome.harpGain * humanVel * (isStrongBeat ? 0.28 : 0.2);
          this._playHarp(
            midiToHz(doubleMidi),
            harpTime + 0.011,
            harpDur * 0.88,
            doubleVol,
            pulseBus
          );
        }
      } else if (hasDramaLayer) {
        // Layer 3 (intensity >= 0.75): fill rest slots for flowing fairytale urgency
        const fillMidi = chord.arp[(this.stepIndex + this.barCount) % chord.arp.length];
        this._playHarp(
          midiToHz(fillMidi),
          Math.max(this.ctx.currentTime, stepTime),
          eighthDur * 2.4,
          biome.harpGain * 0.3,
          dramaBus
        );
      }

      // 3. Delicate celesta melodic sparkle on lyrical off-beats
      const isCelestaSlot = this.stepIndex === 2 || this.stepIndex === 5 || this.stepIndex === 7;
      if (isCelestaSlot && Math.random() < biome.celestaChance) {
        const melIdx = (this.barCount + this.stepIndex + Math.floor(Math.random() * 2)) % chord.melody.length;
        const melMidi = chord.melody[melIdx];
        const celVol = biome.celestaGain * (0.34 + Math.random() * 0.14);
        this._playCelesta(
          midiToHz(melMidi),
          stepTime + 0.008,
          eighthDur * 4.5,
          celVol,
          baseBus
        );
      } else if (hasPulseLayer && (this.stepIndex === 0 || this.stepIndex === 4) && Math.random() < 0.4) {
        // Richer melodic sparkle on pulse layer
        const melIdx = (this.barCount + this.stepIndex) % chord.melody.length;
        this._playCelesta(
          midiToHz(chord.melody[melIdx]),
          stepTime + 0.014,
          eighthDur * 3.8,
          biome.celestaGain * 0.28,
          pulseBus
        );
      }

      // 4. Rhythmic woodland frame-drum & tambourine layers
      if (hasPulseLayer) {
        // Soft, warm rhythmic pulse on musicPulseBus (wooden frame-drum + tambourine)
        if (this.stepIndex === 0) {
          this._playFrameDrum(stepTime, true, biome.drumPulse ? 0.56 : 0.44, pulseBus);
        } else if (this.stepIndex === 3) {
          this._playFrameDrum(stepTime, false, 0.24, pulseBus);
        } else if (this.stepIndex === 4) {
          this._playNoise({
            startTime: stepTime,
            dur: 0.055,
            vol: 0.12,
            attack: 0.002,
            filterType: 'bandpass',
            freqStart: 700,
            freqEnd: 420,
            q: 1.8,
            bus: pulseBus
          });
          this._playTambourine(stepTime, 0.12, pulseBus);
        } else if (this.stepIndex === 6) {
          this._playFrameDrum(stepTime, false, biome.drumPulse ? 0.38 : 0.32, pulseBus);
          this._playTambourine(stepTime, 0.15, pulseBus);
        } else if (this.stepIndex === 2) {
          this._playTambourine(stepTime, 0.15, pulseBus);
        }
      } else if (biome.drumPulse) {
        // Backward-compatible soft woodland frame-drum pulse for boss biome at low intensity
        if (this.stepIndex === 0 || this.stepIndex === 6) {
          this._playTone({
            freq: this.stepIndex === 0 ? 86 : 74,
            freqEnd: 46,
            dur: 0.22,
            type: 'sine',
            vol: this.stepIndex === 0 ? 0.55 : 0.36,
            attack: 0.005,
            time: stepTime,
            bus: baseBus
          });
          this._playNoise({
            startTime: stepTime,
            dur: 0.08,
            vol: 0.14,
            attack: 0.003,
            filterType: 'lowpass',
            freqStart: 420,
            freqEnd: 160,
            q: 0.9,
            bus: baseBus
          });
        } else if (this.stepIndex === 4) {
          this._playNoise({
            startTime: stepTime,
            dur: 0.055,
            vol: 0.11,
            attack: 0.002,
            filterType: 'bandpass',
            freqStart: 680,
            freqEnd: 420,
            q: 1.8,
            bus: baseBus
          });
        }
      }

      // 5. Layer 3 (intensity >= 0.75): Dramatic fairytale energy — pizzicato bass & faster note density
      if (hasDramaLayer) {
        // Warm low pizzicato bass driving along chord root & fifth
        let bassRoot = chord.pad[0];
        while (bassRoot > 45) bassRoot -= 12;
        if (bassRoot < 33) bassRoot += 12;

        if (this.stepIndex === 0) {
          this._playPizzicatoBass(midiToHz(bassRoot), stepTime, eighthDur * 2.4, 0.48, dramaBus);
        } else if (this.stepIndex === 3) {
          this._playPizzicatoBass(midiToHz(bassRoot + 7), stepTime, eighthDur * 1.7, 0.34, dramaBus);
        } else if (this.stepIndex === 4) {
          this._playPizzicatoBass(midiToHz(bassRoot + 12), stepTime, eighthDur * 2.0, 0.38, dramaBus);
        } else if (this.stepIndex === 6) {
          this._playPizzicatoBass(midiToHz(bassRoot + 7), stepTime, eighthDur * 1.9, 0.36, dramaBus);
        }

        // Faster note density: 16th-note harp arpeggio subdivisions on driving beats
        if (this.stepIndex === 0 || this.stepIndex === 2 || this.stepIndex === 4 || this.stepIndex === 6 || this.stepIndex === 7) {
          const subIdx = (this.stepIndex + this.barCount + 2) % chord.arp.length;
          const subMidi = chord.arp[subIdx];
          this._playHarp(
            midiToHz(subMidi),
            stepTime + eighthDur * 0.5,
            eighthDur * 2.1,
            biome.harpGain * 0.25,
            dramaBus
          );
        }

        // Extra driving tambourine off-beat & soaring celesta counter-sparkle
        if (this.stepIndex === 1 || this.stepIndex === 5 || this.stepIndex === 7) {
          this._playTambourine(stepTime + eighthDur * 0.5, 0.1, dramaBus);
        }
        if ((this.stepIndex === 3 || this.stepIndex === 6) && Math.random() < 0.55) {
          const highMidi = chord.melody[(this.stepIndex + this.barCount) % chord.melody.length];
          this._playCelesta(
            midiToHz(highMidi),
            stepTime + 0.005,
            eighthDur * 3.2,
            biome.celestaGain * 0.32,
            dramaBus
          );
        }
      }

      // Advance musical bar counters
      this.stepIndex++;
      if (this.stepIndex >= 8) {
        this.stepIndex = 0;
        this.barCount++;
        // Hold each chord for 2 bars in calm biomes, 1 bar in boss biome or high dramatic intensity
        if (biome.drumPulse || hasDramaLayer || this.barCount % 2 === 0) {
          this.chordIndex = (this.chordIndex + 1) % biome.chords.length;
        }
      }
    }

    /* ------------------------------------------------------------------------
       3. FAIRYTALE SFX PALETTE (Throttled, Soft, Warm, Expressive)
       ------------------------------------------------------------------------ */

    /**
     * Crystal XP chime ascending a pentatonic scale with streak/combo.
     * Supports both explicit `xp(combo)` and automatic streak when `combo` is omitted.
     */
    xp(combo) {
      const ctx = this._ensureSfx();
      if (!ctx) return;
      if (!this._canPlay('xp', 38)) return;

      let step;
      if (typeof combo === 'number' && Number.isFinite(combo)) {
        step = clamp(Math.floor(combo), 0, 14);
      } else {
        const now = nowMs();
        if (now - this.lastXpMs < 540) {
          this.xpAutoCombo = Math.min(14, this.xpAutoCombo + 1);
        } else {
          this.xpAutoCombo = 0;
        }
        this.lastXpMs = now;
        step = this.xpAutoCombo;
      }

      // Lush D-major / C-major pentatonic crystal ladder
      const scale = [
        523.25, 587.33, 659.25, 783.99, 880.0,
        1046.5, 1174.66, 1318.51, 1567.98, 1760.0,
        2093.0, 2349.32, 2637.02, 3135.96, 3520.0
      ];
      const f = scale[step % scale.length];
      const t = ctx.currentTime;

      this._playCelesta(f, t, 0.19, 0.072, this.sfxBus);
      // Tiny fairy sparkle overtone on streaks >= 4
      if (step >= 4) {
        this._playTone({
          freq: f * 1.5,
          dur: 0.11,
          type: 'sine',
          vol: 0.025,
          attack: 0.004,
          delay: 0.018,
          time: t
        });
      }
    }

    /**
     * Soft wooden/plush hit impact + bright crystalline chime on critical hits.
     */
    hit(isCrit = false) {
      const ctx = this._ensureSfx();
      if (!ctx) return;
      const key = isCrit ? 'hit_crit' : 'hit_norm';
      if (!this._canPlay(key, isCrit ? 48 : 58)) return;

      const t = ctx.currentTime;
      if (isCrit) {
        const base = 780 + Math.random() * 90;
        // Soft punch
        this._playTone({
          freq: 220,
          freqEnd: 95,
          dur: 0.075,
          type: 'triangle',
          vol: 0.07,
          attack: 0.003,
          time: t
        });
        // Bright golden crit chime
        this._playCelesta(base, t, 0.16, 0.075, this.sfxBus);
        this._playCelesta(base * 1.5, t + 0.028, 0.18, 0.055, this.sfxBus);
      } else {
        const base = 210 + Math.random() * 55;
        this._playTone({
          freq: base,
          freqEnd: 105,
          dur: 0.065,
          type: 'triangle',
          vol: 0.052,
          attack: 0.003,
          time: t,
          filterFreq: 1400,
          filterEnd: 420
        });
      }
    }

    /**
     * Muted deep thump with gentle pitch drop when the fox takes damage.
     */
    playerHurt() {
      const ctx = this._ensureSfx();
      if (!ctx) return;
      if (!this._canPlay('player_hurt', 160)) return;

      const t = ctx.currentTime;
      // Warm dull body thump
      this._playTone({
        freq: 165,
        freqEnd: 58,
        dur: 0.24,
        type: 'triangle',
        vol: 0.14,
        attack: 0.004,
        time: t,
        filterFreq: 540,
        filterEnd: 160
      });
      // Soft muted sighing overtone (never harsh buzz)
      this._playTone({
        freq: 235,
        freqEnd: 118,
        dur: 0.2,
        type: 'sine',
        vol: 0.075,
        attack: 0.008,
        delay: 0.015,
        time: t
      });
      this._playNoise({
        startTime: t,
        dur: 0.12,
        vol: 0.05,
        attack: 0.004,
        filterType: 'lowpass',
        freqStart: 480,
        freqEnd: 150
      });
    }

    /**
     * Airy woodland wind whoosh + two sparkling fairy dash notes.
     */
    dash() {
      const ctx = this._ensureSfx();
      if (!ctx) return;
      if (!this._canPlay('dash', 110)) return;

      const t = ctx.currentTime;
      // Breezy rising whoosh
      this._playNoise({
        startTime: t,
        dur: 0.2,
        vol: 0.095,
        attack: 0.02,
        filterType: 'bandpass',
        freqStart: 750,
        freqEnd: 2600,
        q: 1.5
      });
      // Two sparkling fairy-step notes (fifth -> octave)
      this._playCelesta(587.33, t + 0.01, 0.18, 0.068, this.sfxBus);
      this._playCelesta(880.0, t + 0.065, 0.22, 0.062, this.sfxBus);
    }

    /**
     * Subtle, signature fairytale SFX per weapon (both new and classic weapons).
     */
    spell(weaponId) {
      const ctx = this._ensureSfx();
      if (!ctx) return;

      const id = String(weaponId || 'default').toLowerCase();
      if (!this._canPlay('spell_' + id, 105)) return;

      const t = ctx.currentTime;

      switch (id) {
        // Warm crackling fire lantern poof
        case 'lanterns':
        case 'lantern':
        case 'fire_lanterns':
        case 'sun_crown': {
          this._playNoise({
            startTime: t,
            dur: 0.2,
            vol: 0.085,
            attack: 0.018,
            filterType: 'bandpass',
            freqStart: 320,
            freqEnd: 920,
            q: 1.1
          });
          this._playTone({
            freq: 210,
            freqEnd: 340,
            dur: 0.16,
            type: 'triangle',
            vol: 0.055,
            attack: 0.012,
            time: t,
            filterFreq: 850,
            filterEnd: 380
          });
          this._playCelesta(659.25, t + 0.025, 0.14, 0.03, this.sfxBus);
          break;
        }

        // Silvery lunar crescent swoosh
        case 'crescents':
        case 'crescent':
        case 'moon_crescent': {
          this._playNoise({
            startTime: t,
            dur: 0.15,
            vol: 0.068,
            attack: 0.01,
            filterType: 'bandpass',
            freqStart: 1600,
            freqEnd: 3800,
            q: 2.2
          });
          this._playTone({
            freq: 980,
            freqEnd: 1480,
            dur: 0.14,
            type: 'sine',
            vol: 0.048,
            attack: 0.006,
            time: t
          });
          this._playCelesta(1567.98, t + 0.02, 0.16, 0.032, this.sfxBus);
          break;
        }

        // Lush fairytale harp chord
        case 'harp':
        case 'fairy_harp':
        case 'harp_wave': {
          const chord = [587.33, 739.99, 880.0, 1174.66]; // Dmaj sparkle
          for (let i = 0; i < chord.length; i++) {
            this._playHarp(chord[i], t + i * 0.024, 0.38, 0.052, this.sfxBus);
          }
          break;
        }

        // Sharp tactile fox-claw slash rip
        case 'claws':
        case 'feral_claws': {
          this._playNoise({
            startTime: t,
            dur: 0.11,
            vol: 0.082,
            attack: 0.004,
            filterType: 'bandpass',
            freqStart: 2800,
            freqEnd: 920,
            q: 2.1
          });
          this._playTone({
            freq: 520,
            freqEnd: 170,
            dur: 0.09,
            type: 'sawtooth',
            vol: 0.036,
            attack: 0.003,
            time: t
          });
          break;
        }

        // Heavy sweeping fluffy fox-tail whip whoosh + soft thump
        case 'tailwhip':
        case 'nine_tails': {
          this._playNoise({
            startTime: t,
            dur: 0.21,
            vol: 0.088,
            attack: 0.015,
            filterType: 'bandpass',
            freqStart: 420,
            freqEnd: 1380,
            q: 1.4
          });
          this._playTone({
            freq: 190,
            freqEnd: 74,
            dur: 0.17,
            type: 'triangle',
            vol: 0.068,
            attack: 0.008,
            time: t
          });
          break;
        }

        // Iconic Cast-Iron Frying Pan metallic "BONK / DONG!"
        case 'skillet':
        case 'golden_wok': {
          const evo = weaponId === 'golden_wok';
          this._playTone({ freq: evo ? 520 : 415, freqEnd: evo ? 490 : 392, dur: 0.28, type: 'triangle', vol: 0.11, attack: 0.003, time: t });
          this._playTone({ freq: evo ? 892 : 718, freqEnd: evo ? 860 : 690, dur: 0.22, type: 'sine', vol: 0.075, attack: 0.002, time: t });
          this._playTone({ freq: evo ? 1480 : 1190, freqEnd: evo ? 1410 : 1130, dur: 0.14, type: 'sine', vol: 0.045, attack: 0.002, time: t });
          this._playNoise({ startTime: t, dur: 0.06, vol: 0.075, attack: 0.002, filterType: 'bandpass', freqStart: 1600, freqEnd: 650, q: 1.8 });
          break;
        }

        // Classic Rubber Duck "PISK / KWAK!" pitch-bent squeak
        case 'duck':
        case 'viking_ducks':
        case 'duckQuack': {
          const pShift = 0.92 + Math.random() * 0.18;
          this._playTone({ freq: 760 * pShift, freqEnd: 1380 * pShift, dur: 0.065, type: 'sawtooth', vol: 0.052, attack: 0.004, time: t });
          this._playTone({ freq: 1380 * pShift, freqEnd: 690 * pShift, dur: 0.085, type: 'triangle', vol: 0.065, attack: 0.004, time: t + 0.058 });
          break;
        }

        // Classic Cartoon Banana Peel upward slide-whistle "WHOOP-SLIP!"
        case 'banana':
        case 'royal_slip':
        case 'bananaSlip': {
          this._playTone({ freq: 340, freqEnd: 1220, dur: 0.18, type: 'sine', vol: 0.075, attack: 0.006, time: t });
          this._playTone({ freq: 1220, freqEnd: 580, dur: 0.11, type: 'triangle', vol: 0.050, attack: 0.004, time: t + 0.16 });
          break;
        }

        // Grandma's Wool Slipper sharp cartoon slap "KLAP!"
        case 'slipper':
        case 'golden_slippers':
        case 'slipperSlap': {
          this._playNoise({ startTime: t, dur: 0.07, vol: 0.105, attack: 0.002, filterType: 'highpass', freqStart: 1200, freqEnd: 2600, q: 1.2 });
          this._playTone({ freq: 240, freqEnd: 88, dur: 0.08, type: 'triangle', vol: 0.082, attack: 0.002, time: t });
          break;
        }

        // Bouncy Woodland Puffball Mushroom "BOING-PUF!"
        case 'puffball':
        case 'mega_puffball':
        case 'puffPop': {
          this._playTone({ freq: 185, freqEnd: 410, dur: 0.10, type: 'sine', vol: 0.068, attack: 0.005, time: t });
          this._playNoise({ startTime: t + 0.04, dur: 0.18, vol: 0.072, attack: 0.012, filterType: 'lowpass', freqStart: 1350, freqEnd: 320, q: 1.2 });
          break;
        }

        // Rebellious Wooden Broom bristle "SZUR-SWISH!"
        case 'broom':
        case 'tidy_tornado': {
          this._playNoise({ startTime: t, dur: 0.16, vol: 0.064, attack: 0.014, filterType: 'bandpass', freqStart: 780, freqEnd: 2100, q: 1.6 });
          break;
        }

        // Summoner Guardian Turret wooden planting THUNK + emerald crystal chime
        case 'totem':
        case 'grove_citadel': {
          const evo = weaponId === 'grove_citadel';
          this._playTone({ freq: 145, freqEnd: 72, dur: 0.14, type: 'triangle', vol: 0.088, attack: 0.004, time: t });
          this._playTone({ freq: evo ? 784 : 659, freqEnd: evo ? 1175 : 880, dur: 0.22, type: 'sine', vol: 0.068, attack: 0.012, time: t + 0.04 });
          this._playTone({ freq: evo ? 1175 : 988, freqEnd: evo ? 1568 : 1318, dur: 0.20, type: 'triangle', vol: 0.046, attack: 0.01, time: t + 0.08 });
          break;
        }

        // Crisp rapid Guardian Turret crystal dart shot
        case 'turretShot': {
          const p = 0.94 + Math.random() * 0.14;
          this._playTone({ freq: 880 * p, freqEnd: 460 * p, dur: 0.075, type: 'triangle', vol: 0.042, attack: 0.003, time: t });
          break;
        }

        // Blood Eclipse resonant dark-crimson slash
        case 'blood_eclipse': {
          this._playTone({ freq: 310, freqEnd: 148, dur: 0.22, type: 'sawtooth', vol: 0.058, attack: 0.006, time: t });
          this._playTone({ freq: 620, freqEnd: 930, dur: 0.18, type: 'sine', vol: 0.052, attack: 0.005, time: t + 0.02 });
          break;
        }

        // Cute, soft fairy-bee buzz (warm modulated hum)
        case 'bees':
        case 'bee':
        case 'hive_queen':
        case 'honey_bees': {
          const osc = ctx.createOscillator();
          osc.type = 'triangle';
          const base = 215 + Math.random() * 25;
          osc.frequency.setValueAtTime(base, t);
          osc.frequency.linearRampToValueAtTime(base * 1.18, t + 0.11);
          osc.frequency.linearRampToValueAtTime(base * 0.96, t + 0.22);

          // Gentle wing-flutter AM
          const lfo = ctx.createOscillator();
          lfo.type = 'sine';
          lfo.frequency.value = 34;
          const lfoGain = ctx.createGain();
          lfoGain.gain.value = 0.016;

          const flt = ctx.createBiquadFilter();
          flt.type = 'bandpass';
          flt.frequency.value = 620;
          flt.Q.value = 1.4;

          const env = ctx.createGain();
          env.gain.setValueAtTime(0.0001, t);
          env.gain.linearRampToValueAtTime(0.048, t + 0.03);
          env.gain.exponentialRampToValueAtTime(0.0001, t + 0.23);

          lfo.connect(lfoGain);
          lfoGain.connect(env.gain);
          osc.connect(flt);
          flt.connect(env);
          env.connect(this.sfxBus);

          osc.start(t);
          lfo.start(t);
          osc.stop(t + 0.25);
          lfo.stop(t + 0.25);
          break;
        }

        // Crisp magical golden spark
        case 'lightning':
        case 'chain_spark':
        case 'spark': {
          this._playTone({
            freq: 1480,
            freqEnd: 520,
            dur: 0.095,
            type: 'triangle',
            vol: 0.052,
            attack: 0.002,
            time: t,
            filterFreq: 3400,
            filterEnd: 900
          });
          this._playNoise({
            startTime: t,
            dur: 0.07,
            vol: 0.055,
            attack: 0.002,
            filterType: 'highpass',
            freqStart: 2800,
            freqEnd: 4600,
            q: 1.0
          });
          this._playCelesta(1760, t + 0.015, 0.13, 0.035, this.sfxBus);
          break;
        }

        // Shimmering meteor bell & soft starfall impact
        case 'starfall':
        case 'meteor':
        case 'stars': {
          this._playCelesta(1318.51, t, 0.24, 0.058, this.sfxBus);
          this._playTone({
            freq: 820,
            freqEnd: 240,
            dur: 0.22,
            type: 'sine',
            vol: 0.055,
            attack: 0.005,
            time: t
          });
          this._playTone({
            freq: 175,
            freqEnd: 72,
            dur: 0.19,
            type: 'triangle',
            vol: 0.062,
            attack: 0.004,
            delay: 0.05,
            time: t
          });
          break;
        }

        // Crystalline frost bell expansion
        case 'dewnova':
        case 'dew_ring':
        case 'frost_nova':
        case 'frost_ring': {
          this._playCelesta(783.99, t, 0.34, 0.06, this.sfxBus);
          this._playCelesta(1174.66, t + 0.032, 0.36, 0.048, this.sfxBus);
          this._playNoise({
            startTime: t,
            dur: 0.24,
            vol: 0.042,
            attack: 0.02,
            filterType: 'highpass',
            freqStart: 3200,
            freqEnd: 5200,
            q: 1.2
          });
          break;
        }

        // Classic weapons: leaf boomerang, acorn wisps, fireflies
        case 'boomerang':
        case 'leaf_boomerang': {
          this._playNoise({
            startTime: t,
            dur: 0.13,
            vol: 0.048,
            attack: 0.015,
            filterType: 'bandpass',
            freqStart: 900,
            freqEnd: 1700,
            q: 1.6
          });
          this._playTone({
            freq: 410,
            freqEnd: 650,
            dur: 0.12,
            type: 'sine',
            vol: 0.042,
            attack: 0.01,
            time: t
          });
          break;
        }

        case 'acorn_wisps':
        case 'acorn': {
          this._playTone({
            freq: 360,
            freqEnd: 590,
            dur: 0.09,
            type: 'triangle',
            vol: 0.052,
            attack: 0.004,
            time: t
          });
          this._playCelesta(1046.5, t + 0.025, 0.16, 0.034, this.sfxBus);
          break;
        }

        case 'fireflies':
        default: {
          this._playCelesta(880 + Math.random() * 120, t, 0.16, 0.045, this.sfxBus);
          break;
        }
      }
    }

    /**
     * Warm ascending fairytale harp fanfare on Level Up.
     */
    levelUp() {
      const ctx = this._ensureSfx();
      if (!ctx) return;
      if (!this._canPlay('level_up', 220)) return;
      this.duckMusic(1.0, 0.34);

      const t = ctx.currentTime;
      // D major 9th uplifting harp flourish
      const notes = [587.33, 739.99, 880.0, 1108.73, 1174.66, 1479.98];
      for (let i = 0; i < notes.length; i++) {
        const dt = i * 0.06;
        this._playHarp(notes[i], t + dt, 0.52, 0.082, this.sfxBus);
        if (i >= 3) {
          this._playCelesta(notes[i], t + dt + 0.015, 0.45, 0.042, this.sfxBus);
        }
      }
    }

    /**
     * Majestic, luminous chord for Legendary Weapon Evolution!
     */
    evolution() {
      const ctx = this._ensureSfx();
      if (!ctx) return;
      if (!this._canPlay('evolution', 350)) return;
      this.duckMusic(1.8, 0.18);

      const t = ctx.currentTime;

      // Airy magical shimmer swell
      this._playNoise({
        startTime: t,
        dur: 0.75,
        vol: 0.065,
        attack: 0.18,
        filterType: 'bandpass',
        freqStart: 900,
        freqEnd: 3800,
        q: 1.4
      });

      // Warm golden root foundation (D3 + A3)
      this._playTone({
        freq: 146.83,
        dur: 1.5,
        type: 'triangle',
        vol: 0.095,
        attack: 0.08,
        time: t,
        filterFreq: 520
      });
      this._playTone({
        freq: 220.0,
        dur: 1.4,
        type: 'sine',
        vol: 0.07,
        attack: 0.1,
        time: t
      });

      // Sweeping golden harp cascade (D Lydian major 9 #11)
      const cascade = [293.66, 369.99, 440.0, 554.37, 587.33, 659.25, 739.99, 880.0, 1174.66, 1479.98];
      for (let i = 0; i < cascade.length; i++) {
        this._playHarp(cascade[i], t + i * 0.048, 0.95, 0.072, this.sfxBus);
      }

      // Radiant crystalline crown chord
      const crown = [880.0, 1108.73, 1318.51, 1479.98, 1760.0];
      for (let i = 0; i < crown.length; i++) {
        this._playCelesta(crown[i], t + 0.42 + i * 0.03, 1.05, 0.056, this.sfxBus);
      }
    }

    /**
     * Treasure chest wooden pop + golden cascading arpeggio.
     */
    chest() {
      const ctx = this._ensureSfx();
      if (!ctx) return;
      if (!this._canPlay('chest', 220)) return;

      const t = ctx.currentTime;
      // Cozy wooden latch pop
      this._playTone({
        freq: 210,
        freqEnd: 330,
        dur: 0.075,
        type: 'triangle',
        vol: 0.08,
        attack: 0.004,
        time: t
      });
      // Golden treasure cascade
      const arpeggio = [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.51, 1567.98, 2093.0];
      for (let i = 0; i < arpeggio.length; i++) {
        const dt = 0.06 + i * 0.052;
        this._playHarp(arpeggio[i], t + dt, 0.5, 0.072, this.sfxBus);
        this._playCelesta(arpeggio[i], t + dt + 0.01, 0.42, 0.044, this.sfxBus);
      }
    }

    /**
     * Mystical runic stone resonance while charging a shrine.
     * Optional `progress` (0..1) gently raises harmonic pitch as it charges.
     */
    shrineCharge(progress) {
      const ctx = this._ensureSfx();
      if (!ctx) return;
      if (!this._canPlay('shrine_charge', 180)) return;

      const now = nowMs();
      if (now - this.lastShrineMs > 900) {
        this.shrinePulseStep = 0;
      } else {
        this.shrinePulseStep = Math.min(8, this.shrinePulseStep + 1);
      }
      this.lastShrineMs = now;

      const p = typeof progress === 'number' && Number.isFinite(progress)
        ? clamp(progress, 0, 1)
        : this.shrinePulseStep / 8;

      const scale = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25, 739.99, 880.0];
      const f = scale[Math.min(scale.length - 1, Math.round(p * (scale.length - 1)))];
      const t = ctx.currentTime;

      // Deep resonant stone hum + glassy harmonic shimmer
      this._playTone({
        freq: f * 0.5,
        dur: 0.36,
        type: 'sine',
        vol: 0.065,
        attack: 0.04,
        time: t
      });
      this._playCelesta(f, t + 0.01, 0.32, 0.052, this.sfxBus);
      this._playTone({
        freq: f * 1.5,
        dur: 0.28,
        type: 'sine',
        vol: 0.028,
        attack: 0.03,
        time: t
      });
    }

    /**
     * Transcendent runic bloom when a shrine finishes charging!
     */
    shrineComplete() {
      const ctx = this._ensureSfx();
      if (!ctx) return;
      if (!this._canPlay('shrine_complete', 300)) return;

      const t = ctx.currentTime;
      this.shrinePulseStep = 0;

      // Resonant ancient stone bell
      this._playTone({
        freq: 220.0,
        dur: 1.2,
        type: 'triangle',
        vol: 0.09,
        attack: 0.02,
        time: t,
        filterFreq: 700
      });
      // Luminous Lydian runic bloom
      const bloom = [440.0, 554.37, 659.25, 830.61, 880.0, 1108.73, 1318.51];
      for (let i = 0; i < bloom.length; i++) {
        this._playHarp(bloom[i], t + i * 0.055, 0.85, 0.074, this.sfxBus);
        this._playCelesta(bloom[i], t + i * 0.055 + 0.02, 0.78, 0.05, this.sfxBus);
      }
    }

    /**
     * Deep fairytale forest horn + resonant woodland warning bell for Boss arrival.
     */
    bossWarn() {
      const ctx = this._ensureSfx();
      if (!ctx) return;
      if (!this._canPlay('boss_warn', 600)) return;

      const t = ctx.currentTime;
      // Deep ancient forest horn call (D3 -> A2)
      this._playForestHorn(146.83, t, 0.72, 0.11, this.sfxBus);
      this._playForestHorn(220.0, t + 0.06, 0.65, 0.065, this.sfxBus);
      this._playForestHorn(130.81, t + 0.68, 0.92, 0.115, this.sfxBus);

      // Resonant woodland warning temple bell (two tolls)
      const tollTimes = [t + 0.02, t + 0.68];
      for (let i = 0; i < tollTimes.length; i++) {
        const tt = tollTimes[i];
        this._playTone({
          freq: 293.66,
          dur: 0.95,
          type: 'sine',
          vol: 0.085,
          attack: 0.006,
          time: tt
        });
        this._playTone({
          freq: 293.66 * 2.41, // Inharmonic bell partial for authentic bronze ring
          dur: 0.52,
          type: 'sine',
          vol: 0.036,
          attack: 0.004,
          time: tt
        });
      }
    }

    /**
     * Phoenix Rise — fiery warm whoosh + soaring triumphant harp & celesta ascent!
     */
    revive() {
      const ctx = this._ensureSfx();
      if (!ctx) return;
      if (!this._canPlay('revive', 350)) return;

      const t = ctx.currentTime;
      // Rising Phoenix wing flame whoosh
      this._playNoise({
        startTime: t,
        dur: 0.78,
        vol: 0.1,
        attack: 0.12,
        filterType: 'bandpass',
        freqStart: 280,
        freqEnd: 2900,
        q: 1.15
      });

      // Warm golden foundation
      this._playTone({
        freq: 196.0,
        freqEnd: 293.66,
        dur: 0.9,
        type: 'triangle',
        vol: 0.095,
        attack: 0.06,
        time: t,
        filterFreq: 800
      });

      // Soaring golden Phoenix arpeggio (G -> D major radiant lift)
      const notes = [392.0, 493.88, 587.33, 739.99, 880.0, 1174.66, 1479.98, 1760.0];
      for (let i = 0; i < notes.length; i++) {
        const dt = 0.08 + i * 0.055;
        this._playHarp(notes[i], t + dt, 0.85, 0.075, this.sfxBus);
        this._playCelesta(notes[i], t + dt + 0.02, 0.72, 0.052, this.sfxBus);
      }
    }

    /**
     * Triumphant, joyful fairytale victory melody.
     */
    victory() {
      const ctx = this._ensureSfx();
      if (!ctx) return;
      if (!this._canPlay('victory', 400)) return;

      const t = ctx.currentTime;
      // Heroic gentle D major melody: D5 -> E5 -> F#5 -> A5 -> B5 -> D6
      const melody = [
        { f: 587.33, dt: 0.00, d: 0.35 },
        { f: 659.25, dt: 0.16, d: 0.35 },
        { f: 739.99, dt: 0.32, d: 0.38 },
        { f: 880.00, dt: 0.50, d: 0.48 },
        { f: 1108.73, dt: 0.72, d: 0.42 },
        { f: 1174.66, dt: 0.92, d: 1.35 }
      ];

      for (let i = 0; i < melody.length; i++) {
        const m = melody[i];
        this._playHarp(m.f, t + m.dt, m.d + 0.3, 0.088, this.sfxBus);
        this._playCelesta(m.f, t + m.dt + 0.012, m.d + 0.25, 0.058, this.sfxBus);
      }

      // Warm final chord bloom
      const finalChord = [293.66, 440.0, 587.33, 739.99, 880.0, 1479.98];
      for (let i = 0; i < finalChord.length; i++) {
        this._playHarp(finalChord[i], t + 0.92 + i * 0.028, 1.4, 0.065, this.sfxBus);
      }
    }

    /**
     * Gentle, comforting fairytale lullaby ending on Game Over.
     */
    gameOver() {
      const ctx = this._ensureSfx();
      if (!ctx) return;
      if (!this._canPlay('game_over', 400)) return;

      const t = ctx.currentTime;
      // Soft descending music-box lullaby resolving warmly (A4 -> G4 -> F4 -> E4 -> D4)
      const notes = [
        { f: 440.00, dt: 0.00, d: 0.55 },
        { f: 392.00, dt: 0.28, d: 0.55 },
        { f: 349.23, dt: 0.56, d: 0.58 },
        { f: 329.63, dt: 0.86, d: 0.65 },
        { f: 293.66, dt: 1.18, d: 1.45 }
      ];

      for (let i = 0; i < notes.length; i++) {
        const n = notes[i];
        this._playHarp(n.f, t + n.dt, n.d + 0.25, 0.078, this.sfxBus);
        this._playCelesta(n.f * 2, t + n.dt + 0.015, n.d * 0.85, 0.032, this.sfxBus);
      }

      // Soft warm sigh chord (D3 + A3)
      this._playTone({
        freq: 146.83,
        dur: 1.5,
        type: 'sine',
        vol: 0.068,
        attack: 0.14,
        delay: 1.15,
        time: t
      });
      this._playTone({
        freq: 220.0,
        dur: 1.4,
        type: 'sine',
        vol: 0.048,
        attack: 0.16,
        delay: 1.18,
        time: t
      });
    }

    /**
     * Crisp, tactile wooden-crystal UI click.
     */
    uiClick() {
      const ctx = this._ensureSfx();
      if (!ctx) return;
      if (!this._canPlay('ui_click', 40)) return;

      const t = ctx.currentTime;
      // Soft marimba-wood knock
      this._playTone({
        freq: 520,
        freqEnd: 310,
        dur: 0.048,
        type: 'triangle',
        vol: 0.065,
        attack: 0.002,
        time: t,
        filterFreq: 1800,
        filterEnd: 650
      });
      // Subtle crystal tick
      this._playTone({
        freq: 1560,
        dur: 0.055,
        type: 'sine',
        vol: 0.028,
        attack: 0.002,
        delay: 0.006,
        time: t
      });
    }

    /**
     * Satisfying Shrine shop purchase sound (warm wood chime + golden crystal coins).
     */
    shopBuy() {
      const ctx = this._ensureSfx();
      if (!ctx) return;
      if (!this._canPlay('shop_buy', 90)) return;

      const t = ctx.currentTime;
      // Tactile wooden knock
      this._playTone({
        freq: 420,
        freqEnd: 290,
        dur: 0.055,
        type: 'triangle',
        vol: 0.06,
        attack: 0.002,
        time: t
      });
      // Ascending golden crystal bells (B5 -> E6 -> G#6 / D6 -> A6)
      this._playCelesta(880.0, t + 0.025, 0.22, 0.072, this.sfxBus);
      this._playCelesta(1174.66, t + 0.095, 0.26, 0.078, this.sfxBus);
      this._playHarp(587.33, t + 0.095, 0.36, 0.058, this.sfxBus);
      this._playCelesta(1760.0, t + 0.165, 0.34, 0.052, this.sfxBus);
    }

    /**
     * Sparkling achievement / milestone unlock flourish.
     */
    achievement() {
      const ctx = this._ensureSfx();
      if (!ctx) return;
      if (!this._canPlay('achievement', 240)) return;

      const t = ctx.currentTime;
      const notes = [659.25, 783.99, 1046.5, 1318.51, 1567.98];
      for (let i = 0; i < notes.length; i++) {
        const dt = i * 0.065;
        this._playCelesta(notes[i], t + dt, 0.45, 0.07, this.sfxBus);
        this._playHarp(notes[i] * 0.5, t + dt, 0.52, 0.055, this.sfxBus);
      }
    }

    /**
     * Bonus restorative chime for healing pickups.
     */
    heal() {
      const ctx = this._ensureSfx();
      if (!ctx) return;
      if (!this._canPlay('heal', 140)) return;

      const t = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      for (let i = 0; i < notes.length; i++) {
        this._playCelesta(notes[i], t + i * 0.06, 0.32, 0.06, this.sfxBus);
      }
    }

    /**
     * Bonus fairy magnet sparkle sweep.
     */
    magnet() {
      const ctx = this._ensureSfx();
      if (!ctx) return;
      if (!this._canPlay('magnet', 200)) return;

      const t = ctx.currentTime;
      const notes = [587.33, 739.99, 880.0, 1174.66, 1479.98];
      for (let i = 0; i < notes.length; i++) {
        this._playCelesta(notes[i], t + i * 0.045, 0.25, 0.055, this.sfxBus);
      }
    }

    /* ------------------------------------------------------------------------
       4. COLLECTOR'S EDITION SFX (Ultimates, Penta-Chest, Merchant, Pact, Cover)
       ------------------------------------------------------------------------ */

    /**
     * Pure, shimmering two-note readiness chime for the Fox Ultimate ("Wielki Czar").
     */
    ultReady() {
      const ctx = this._ensureSfx();
      if (!ctx) return;
      if (!this._canPlay('ult_ready', 260)) return;

      const t = ctx.currentTime;
      // Soft airy sparkle lift
      this._playNoise({
        startTime: t,
        dur: 0.24,
        vol: 0.026,
        attack: 0.03,
        filterType: 'bandpass',
        freqStart: 3000,
        freqEnd: 5800,
        q: 2.0
      });
      // First luminous chime (A5 + warm harp anchor A4)
      this._playHarp(440.0, t, 0.42, 0.045, this.sfxBus);
      this._playCelesta(880.0, t, 0.36, 0.072, this.sfxBus);
      // Second radiant fifth-leap chime (E6 + high crystal halo)
      this._playHarp(659.25, t + 0.085, 0.56, 0.052, this.sfxBus);
      this._playCelesta(1318.51, t + 0.085, 0.58, 0.082, this.sfxBus);
      this._playTone({
        freq: 2637.02,
        dur: 0.3,
        type: 'sine',
        vol: 0.022,
        attack: 0.005,
        delay: 0.095,
        time: t
      });
    }

    /**
     * Signature fairytale Ultimate cast sound tailored to each Fox class:
     * `star`, `autumn`, `frost`, `flame`, `moon`, `royal`.
     */
    ultimate(foxId = 'star') {
      const ctx = this._ensureSfx();
      if (!ctx) return;
      if (!this._canPlay('ultimate', 320)) return;

      const id = String(foxId || 'star').toLowerCase();
      const t = ctx.currentTime;

      switch (id) {
        // Burza Pazurów i Liści (`lynx` / legacy `autumn`)
        case 'lynx':
        case 'autumn': {
          // Primary swirling wind gust
          this._playNoise({
            startTime: t,
            dur: 0.92,
            vol: 0.095,
            attack: 0.1,
            filterType: 'bandpass',
            freqStart: 260,
            freqEnd: 1650,
            q: 1.35
          });
          // Secondary high swirling autumn leaf rustle bursts
          const rustleTimes = [0.06, 0.22, 0.39, 0.56];
          for (let i = 0; i < rustleTimes.length; i++) {
            this._playNoise({
              startTime: t + rustleTimes[i],
              dur: 0.2,
              vol: 0.052,
              attack: 0.025,
              filterType: 'bandpass',
              freqStart: 2200 + i * 320,
              freqEnd: 4200 - i * 180,
              q: 2.0
            });
          }
          // Warm autumn woodland foundation
          this._playTone({
            freq: 146.83,
            freqEnd: 220.0,
            dur: 0.85,
            type: 'triangle',
            vol: 0.075,
            attack: 0.06,
            time: t,
            filterFreq: 680
          });
          // Swirling A-Dorian harp cyclone
          const whirl = [440.0, 523.25, 587.33, 659.25, 739.99, 880.0, 1046.5, 1318.51, 880.0];
          for (let i = 0; i < whirl.length; i++) {
            this._playHarp(whirl[i], t + 0.03 + i * 0.055, 0.55, 0.062, this.sfxBus);
          }
          this._playCelesta(1318.51, t + 0.42, 0.55, 0.044, this.sfxBus);
          break;
        }

        // Zatrzymanie Czasu Mrozu (`bear` / legacy `frost`)
        case 'bear':
        case 'frost': {
          // Icy crystal flash
          this._playNoise({
            startTime: t,
            dur: 0.48,
            vol: 0.068,
            attack: 0.015,
            filterType: 'highpass',
            freqStart: 3400,
            freqEnd: 6400,
            q: 1.5
          });
          // Dramatic time-slowing harmonic bend (time grinding to a crystalline halt)
          this._playTone({
            freq: 720,
            freqEnd: 128,
            dur: 0.72,
            type: 'triangle',
            vol: 0.088,
            attack: 0.012,
            time: t,
            filterFreq: 2400,
            filterEnd: 320
          });
          this._playTone({
            freq: 360,
            freqEnd: 82,
            dur: 0.78,
            type: 'sine',
            vol: 0.065,
            attack: 0.02,
            time: t
          });
          // Descending enchanted frost bells slowing down in tempo
          const frostBells = [
            { f: 1318.51, dt: 0.04, d: 0.55 },
            { f: 987.77, dt: 0.14, d: 0.58 },
            { f: 783.99, dt: 0.27, d: 0.65 },
            { f: 587.33, dt: 0.43, d: 0.78 },
            { f: 493.88, dt: 0.62, d: 0.98 }
          ];
          for (let i = 0; i < frostBells.length; i++) {
            const b = frostBells[i];
            this._playCelesta(b.f, t + b.dt, b.d, 0.066, this.sfxBus);
            // Glassy crystalline bell partial
            this._playTone({
              freq: b.f * 2.756,
              dur: b.d * 0.4,
              type: 'sine',
              vol: 0.02,
              attack: 0.002,
              time: t + b.dt
            });
          }
          break;
        }

        // Alchemia Płomienia Feniksa (`raccoon` / legacy `flame`)
        case 'raccoon':
        case 'flame': {
          // Deep warm phoenix ignition thump
          this._playTone({
            freq: 168,
            freqEnd: 46,
            dur: 0.46,
            type: 'triangle',
            vol: 0.105,
            attack: 0.006,
            time: t,
            filterFreq: 640,
            filterEnd: 150
          });
          // Surging phoenix wing-flame roar
          this._playNoise({
            startTime: t,
            dur: 0.88,
            vol: 0.105,
            attack: 0.06,
            filterType: 'bandpass',
            freqStart: 220,
            freqEnd: 2900,
            q: 1.05
          });
          // Ember sparkle crackles
          this._playNoise({
            startTime: t + 0.12,
            dur: 0.45,
            vol: 0.048,
            attack: 0.02,
            filterType: 'highpass',
            freqStart: 3200,
            freqEnd: 5200,
            q: 1.4
          });
          // Heroic phoenix horn cry
          this._playForestHorn(293.66, t + 0.04, 0.72, 0.088, this.sfxBus);
          this._playForestHorn(440.0, t + 0.1, 0.68, 0.056, this.sfxBus);
          // Blazing ascending harp & celesta flare
          const flare = [587.33, 739.99, 880.0, 1174.66, 1479.98, 1760.0];
          for (let i = 0; i < flare.length; i++) {
            this._playHarp(flare[i], t + 0.08 + i * 0.046, 0.68, 0.06, this.sfxBus);
            if (i >= 2) {
              this._playCelesta(flare[i], t + 0.1 + i * 0.046, 0.56, 0.046, this.sfxBus);
            }
          }
          break;
        }

        // Taniec Klonów Księżyca (`hare` / legacy `moon`)
        case 'hare':
        case 'moon': {
          // Deep velvety eclipse bass foundation (G2 + D3)
          this._playTone({
            freq: 98.0,
            freqEnd: 82.41,
            dur: 1.25,
            type: 'triangle',
            vol: 0.092,
            attack: 0.07,
            time: t,
            filterFreq: 380,
            filterEnd: 180
          });
          this._playTone({
            freq: 146.83,
            dur: 1.15,
            type: 'sine',
            vol: 0.062,
            attack: 0.09,
            time: t
          });
          // Silvery lunar mist whoosh
          this._playNoise({
            startTime: t,
            dur: 0.85,
            vol: 0.058,
            attack: 0.12,
            filterType: 'bandpass',
            freqStart: 420,
            freqEnd: 1950,
            q: 1.8
          });
          // Haunting silver shadow chord (Em9 voicing)
          const shadowChord = [329.63, 493.88, 659.25, 739.99, 783.99, 1174.66, 1479.98];
          for (let i = 0; i < shadowChord.length; i++) {
            const dt = 0.04 + i * 0.052;
            this._playHarp(shadowChord[i], t + dt, 0.95, 0.058, this.sfxBus);
            this._playCelesta(shadowChord[i], t + dt + 0.018, 0.88, 0.044, this.sfxBus);
          }
          // Silvery descending crescent sigh
          this._playTone({
            freq: 1479.98,
            freqEnd: 987.77,
            dur: 0.42,
            type: 'sine',
            vol: 0.036,
            attack: 0.02,
            delay: 0.22,
            time: t
          });
          break;
        }

        // Forteca Bobra (`beaver` / legacy `royal`)
        case 'beaver':
        case 'royal': {
          // Regal golden forest horn fifth
          this._playForestHorn(293.66, t, 0.78, 0.082, this.sfxBus);
          this._playForestHorn(440.0, t + 0.05, 0.74, 0.058, this.sfxBus);
          // Grand sweeping emerald-gold harp glissando (Dmaj9)
          const royalHarp = [293.66, 440.0, 587.33, 739.99, 880.0, 1108.73, 1174.66, 1479.98, 1760.0];
          for (let i = 0; i < royalHarp.length; i++) {
            this._playHarp(royalHarp[i], t + i * 0.036, 0.92, 0.064, this.sfxBus);
          }
          // Sparkling builder chime & golden coins
          const coinFreqs = [2217.46, 2637.02, 2349.32, 2959.96, 3135.96, 2793.83, 3520.0, 2637.02, 3951.07];
          for (let i = 0; i < coinFreqs.length; i++) {
            const dt = 0.2 + i * 0.072 + (i % 2) * 0.016;
            const cf = coinFreqs[i];
            this._playTone({
              freq: cf,
              dur: 0.14,
              type: 'sine',
              vol: 0.034,
              attack: 0.002,
              time: t + dt
            });
            this._playTone({
              freq: cf * 1.498,
              dur: 0.095,
              type: 'sine',
              vol: 0.02,
              attack: 0.002,
              time: t + dt + 0.006
            });
          }
          break;
        }

        // Wielka Uczta Borsuka (`badger`) — resonant cast-iron skillet BONK gong + festive sizzle & brass chord!
        case 'badger': {
          // Giant cast-iron skillet BONK!
          this._playTone({
            freq: 220.0,
            freqEnd: 74.0,
            dur: 0.55,
            type: 'triangle',
            vol: 0.115,
            attack: 0.004,
            time: t,
            filterFreq: 1400,
            filterEnd: 260
          });
          const gongPartials = [415.3, 622.25, 892.0, 1244.5];
          for (let i = 0; i < gongPartials.length; i++) {
            this._playTone({
              freq: gongPartials[i],
              dur: 0.62 - i * 0.08,
              type: 'sine',
              vol: 0.048 / (i * 0.45 + 1),
              attack: 0.003,
              time: t
            });
          }
          // Sizzling pancake burst
          this._playNoise({
            startTime: t + 0.08,
            dur: 0.52,
            vol: 0.062,
            attack: 0.03,
            filterType: 'highpass',
            freqStart: 2800,
            freqEnd: 5400,
            q: 1.2
          });
          // Jolly warm feast horn & harp arpeggio
          this._playForestHorn(261.63, t + 0.06, 0.72, 0.082, this.sfxBus);
          this._playForestHorn(392.0, t + 0.12, 0.68, 0.058, this.sfxBus);
          const feastNotes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
          for (let i = 0; i < feastNotes.length; i++) {
            this._playHarp(feastNotes[i], t + 0.12 + i * 0.045, 0.65, 0.06, this.sfxBus);
          }
          break;
        }

        // Supernowa Gwiazd (`star` & default) — cosmic resonant bell + sweeping starlight wave
        case 'star':
        default: {
          // Deep cosmic nebula wave sweep
          this._playTone({
            freq: 110.0,
            freqEnd: 220.0,
            dur: 0.52,
            type: 'triangle',
            vol: 0.088,
            attack: 0.04,
            time: t,
            filterFreq: 720,
            filterEnd: 1800
          });
          this._playTone({
            freq: 220.0,
            freqEnd: 73.42,
            dur: 0.72,
            type: 'sine',
            vol: 0.072,
            attack: 0.02,
            delay: 0.36,
            time: t
          });
          this._playNoise({
            startTime: t,
            dur: 0.88,
            vol: 0.078,
            attack: 0.08,
            filterType: 'bandpass',
            freqStart: 460,
            freqEnd: 4200,
            q: 1.3
          });
          // Resonant cosmic bell strike with shimmering bell partials
          this._playTone({
            freq: 587.33,
            dur: 1.15,
            type: 'sine',
            vol: 0.085,
            attack: 0.005,
            time: t + 0.02
          });
          this._playTone({
            freq: 587.33 * 2.41,
            dur: 0.65,
            type: 'sine',
            vol: 0.036,
            attack: 0.004,
            time: t + 0.02
          });
          this._playTone({
            freq: 587.33 * 3.82,
            dur: 0.36,
            type: 'sine',
            vol: 0.02,
            attack: 0.003,
            time: t + 0.025
          });
          // Prismatic ascending supernova starlight cascade
          const starNotes = [587.33, 739.99, 880.0, 1108.73, 1318.51, 1760.0, 2349.32];
          for (let i = 0; i < starNotes.length; i++) {
            const dt = 0.08 + i * 0.055;
            this._playHarp(starNotes[i], t + dt, 0.76, 0.058, this.sfxBus);
            this._playCelesta(starNotes[i], t + dt + 0.015, 0.72, 0.048, this.sfxBus);
          }
          break;
        }
      }
    }

    /**
     * Rising wooden-crystal roulette click for the Treasure Chest spin animation.
     * Pitch climbs smoothly as `step` increases.
     */
    chestSpinTick(step = 0) {
      const ctx = this._ensureSfx();
      if (!ctx) return;
      if (!this._canPlay('chest_spin_tick', 28)) return;

      const rawStep = Number(step);
      const s = Number.isFinite(rawStep) ? clamp(Math.floor(rawStep), 0, 32) : 0;
      const pitchMul = Math.pow(1.042, Math.min(s, 26));
      const t = ctx.currentTime;

      // Crisp hollow woodblock / marimba roulette peg click
      this._playTone({
        freq: 360 * pitchMul,
        freqEnd: 220 * pitchMul,
        dur: 0.044,
        type: 'triangle',
        vol: 0.064,
        attack: 0.002,
        time: t,
        filterFreq: Math.min(4800, 1700 * pitchMul),
        filterEnd: Math.min(2200, 680 * pitchMul)
      });

      // Rising crystal roulette tick
      this._playTone({
        freq: Math.min(4200, 960 * pitchMul),
        dur: 0.068,
        type: 'sine',
        vol: 0.04,
        attack: 0.002,
        delay: 0.004,
        time: t
      });

      // Extra bright shimmer harmonic on higher roulette steps
      if (s >= 6) {
        this._playTone({
          freq: Math.min(5400, 1440 * pitchMul),
          dur: 0.06,
          type: 'sine',
          vol: 0.022,
          attack: 0.002,
          delay: 0.008,
          time: t
        });
      }
    }

    /**
     * Tiered Treasure Chest reveal fanfare:
     * - `tier === 1`: warm golden major-9th chord
     * - `tier === 3`: triple ascending arpeggio cascade
     * - `tier === 5`: epic Five-Fold Penta-Chest Fanfare with harp & bell burst!
     */
    chestReveal(tier = 1) {
      const ctx = this._ensureSfx();
      if (!ctx) return;
      if (!this._canPlay('chest_reveal', 200)) return;

      const rawTier = Number(tier);
      const level = !Number.isFinite(rawTier) ? 1 : rawTier >= 5 ? 5 : rawTier >= 3 ? 3 : 1;
      this.duckMusic(level >= 5 ? 2.1 : level >= 3 ? 1.5 : 1.1, level >= 5 ? 0.16 : 0.26);
      const t = ctx.currentTime;

      // Cozy wooden chest latch pop shared across tiers
      this._playTone({
        freq: 220,
        freqEnd: 350,
        dur: 0.075,
        type: 'triangle',
        vol: 0.075,
        attack: 0.003,
        time: t
      });

      if (level === 1) {
        // Warm golden chord bloom (Cmaj9)
        const chord = [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98];
        for (let i = 0; i < chord.length; i++) {
          const dt = 0.045 + i * 0.032;
          this._playHarp(chord[i], t + dt, 0.72, 0.068, this.sfxBus);
          this._playCelesta(chord[i], t + dt + 0.01, 0.6, 0.044, this.sfxBus);
        }
        return;
      }

      if (level === 3) {
        // Triple ascending golden arpeggio cascades
        this._playNoise({
          startTime: t + 0.03,
          dur: 0.65,
          vol: 0.048,
          attack: 0.1,
          filterType: 'bandpass',
          freqStart: 1200,
          freqEnd: 3800,
          q: 1.5
        });

        const cascades = [
          { dt: 0.05, notes: [523.25, 659.25, 783.99, 987.77] },
          { dt: 0.27, notes: [587.33, 739.99, 880.0, 1108.73] },
          { dt: 0.50, notes: [783.99, 987.77, 1174.66, 1479.98, 1760.0, 2093.0] }
        ];
        for (let c = 0; c < cascades.length; c++) {
          const grp = cascades[c];
          for (let i = 0; i < grp.notes.length; i++) {
            const noteTime = t + grp.dt + i * 0.042;
            const isFinal = c === cascades.length - 1;
            this._playHarp(grp.notes[i], noteTime, isFinal ? 0.85 : 0.45, 0.064, this.sfxBus);
            this._playCelesta(grp.notes[i], noteTime + 0.01, isFinal ? 0.78 : 0.38, 0.044, this.sfxBus);
          }
        }
        return;
      }

      // level === 5: Epic Five-Fold Penta-Chest Fanfare!
      this._playNoise({
        startTime: t + 0.02,
        dur: 1.35,
        vol: 0.062,
        attack: 0.16,
        filterType: 'bandpass',
        freqStart: 900,
        freqEnd: 4800,
        q: 1.35
      });

      // Warm golden orchestral root + triumphant forest horn swell
      this._playTone({
        freq: 146.83,
        dur: 1.85,
        type: 'triangle',
        vol: 0.088,
        attack: 0.08,
        time: t + 0.04,
        filterFreq: 560
      });
      this._playForestHorn(293.66, t + 0.08, 0.9, 0.075, this.sfxBus);
      this._playForestHorn(440.0, t + 0.32, 0.95, 0.062, this.sfxBus);
      this._playForestHorn(587.33, t + 0.84, 1.05, 0.07, this.sfxBus);

      // Five escalating sparkling fanfare waves (one per Penta-Chest reward!)
      const fiveWaves = [
        { dt: 0.05, notes: [587.33, 739.99, 880.0] },
        { dt: 0.24, notes: [659.25, 880.0, 1108.73] },
        { dt: 0.44, notes: [739.99, 987.77, 1174.66] },
        { dt: 0.65, notes: [880.0, 1108.73, 1479.98] },
        { dt: 0.88, notes: [1174.66, 1479.98, 1760.0, 2217.46, 2349.32] }
      ];
      for (let w = 0; w < fiveWaves.length; w++) {
        const wave = fiveWaves[w];
        const isClimax = w === fiveWaves.length - 1;
        for (let i = 0; i < wave.notes.length; i++) {
          const nt = t + wave.dt + i * (isClimax ? 0.044 : 0.036);
          this._playHarp(wave.notes[i], nt, isClimax ? 1.25 : 0.56, isClimax ? 0.068 : 0.056, this.sfxBus);
          this._playCelesta(wave.notes[i], nt + 0.012, isClimax ? 1.15 : 0.48, isClimax ? 0.054 : 0.042, this.sfxBus);
        }
      }

      // Grand harp burst & shimmering bell crown at the peak
      const grandBurst = [293.66, 440.0, 587.33, 739.99, 880.0, 1174.66, 1479.98, 1760.0, 2349.32];
      for (let i = 0; i < grandBurst.length; i++) {
        this._playHarp(grandBurst[i], t + 0.9 + i * 0.028, 1.35, 0.052, this.sfxBus);
      }
      const bellCrown = [1479.98, 1760.0, 2217.46, 2349.32];
      for (let i = 0; i < bellCrown.length; i++) {
        this._playTone({
          freq: bellCrown[i],
          dur: 0.95,
          type: 'sine',
          vol: 0.032,
          attack: 0.004,
          time: t + 1.12 + i * 0.038
        });
      }
    }

    /**
     * Cozy woodland shopkeeper brass doorbell jingle + soft clink of glass potion vials
     * for the Badger Merchant ("Sklepik Borsuka").
     */
    merchantOpen() {
      const ctx = this._ensureSfx();
      if (!ctx) return;
      if (!this._canPlay('merchant_open', 220)) return;

      const t = ctx.currentTime;

      // Cozy wooden door latch tap
      this._playTone({
        freq: 250,
        freqEnd: 165,
        dur: 0.058,
        type: 'triangle',
        vol: 0.062,
        attack: 0.003,
        time: t,
        filterFreq: 1100
      });

      // Cheerful brass shop-door bell jingle (3 bouncing rings with warm metallic partial)
      const bellNotes = [
        { f: 1396.91, dt: 0.03, vol: 0.058 },
        { f: 1760.0, dt: 0.11, vol: 0.066 },
        { f: 1567.98, dt: 0.19, vol: 0.052 }
      ];
      for (let i = 0; i < bellNotes.length; i++) {
        const b = bellNotes[i];
        this._playCelesta(b.f, t + b.dt, 0.34, b.vol, this.sfxBus);
        this._playTone({
          freq: b.f * 2.42,
          dur: 0.15,
          type: 'sine',
          vol: b.vol * 0.3,
          attack: 0.002,
          time: t + b.dt
        });
      }

      // Delicate clinking of glass potion vials on the Badger's shelf
      const vials = [
        { f: 2680, dt: 0.28, vol: 0.034 },
        { f: 3160, dt: 0.35, vol: 0.03 },
        { f: 2920, dt: 0.43, vol: 0.026 }
      ];
      for (let i = 0; i < vials.length; i++) {
        const v = vials[i];
        this._playTone({
          freq: v.f,
          dur: 0.12,
          type: 'sine',
          vol: v.vol,
          attack: 0.002,
          time: t + v.dt
        });
        this._playTone({
          freq: v.f * 1.38,
          dur: 0.075,
          type: 'sine',
          vol: v.vol * 0.42,
          attack: 0.002,
          time: t + v.dt + 0.004
        });
      }
    }

    /**
     * Mystical, deep Pact Altar resonance (deep bass drone + enigmatic crystalline two-note toll).
     */
    pactAccept() {
      const ctx = this._ensureSfx();
      if (!ctx) return;
      if (!this._canPlay('pact_accept', 260)) return;

      const t = ctx.currentTime;

      // Deep sacred-mystical altar bass foundation (D2 + A2 + subtle sub drop)
      this._playTone({
        freq: 92.5,
        freqEnd: 73.42,
        dur: 1.35,
        type: 'triangle',
        vol: 0.1,
        attack: 0.07,
        time: t,
        filterFreq: 340,
        filterEnd: 150
      });
      this._playTone({
        freq: 110.0,
        dur: 1.25,
        type: 'sine',
        vol: 0.07,
        attack: 0.1,
        time: t + 0.02
      });

      // Ethereal shadowed altar breath
      this._playNoise({
        startTime: t,
        dur: 0.85,
        vol: 0.048,
        attack: 0.14,
        filterType: 'bandpass',
        freqStart: 360,
        freqEnd: 1320,
        q: 1.8
      });

      // Enigmatic mystical two-note toll (A4 -> C5/E5 veiled minor-sixth resonance)
      this._playHarp(440.0, t + 0.06, 0.92, 0.062, this.sfxBus);
      this._playCelesta(440.0, t + 0.06, 0.85, 0.056, this.sfxBus);
      this._playTone({
        freq: 440.0 * 2.41,
        dur: 0.42,
        type: 'sine',
        vol: 0.022,
        attack: 0.005,
        time: t + 0.06
      });

      this._playHarp(523.25, t + 0.28, 1.15, 0.066, this.sfxBus);
      this._playCelesta(659.25, t + 0.29, 1.05, 0.052, this.sfxBus);
      this._playTone({
        freq: 523.25 * 2.41,
        dur: 0.5,
        type: 'sine',
        vol: 0.024,
        attack: 0.005,
        time: t + 0.28
      });
    }

    /**
     * Short, crisp wooden-stone cover impact + sparkling ricochet ping when a tree or runic stone
     * blocks an enemy projectile.
     */
    projectileBlock() {
      const ctx = this._ensureSfx();
      if (!ctx) return;
      if (!this._canPlay('projectile_block', 48)) return;

      const t = ctx.currentTime;
      const jitter = 0.94 + Math.random() * 0.14;

      // Crisp woody-stone knock
      this._playTone({
        freq: 355 * jitter,
        freqEnd: 145 * jitter,
        dur: 0.058,
        type: 'triangle',
        vol: 0.072,
        attack: 0.002,
        time: t,
        filterFreq: 1650,
        filterEnd: 460
      });

      // Short stone-chip / runic tap transient
      this._playNoise({
        startTime: t,
        dur: 0.048,
        vol: 0.055,
        attack: 0.002,
        filterType: 'bandpass',
        freqStart: 1450 * jitter,
        freqEnd: 2900 * jitter,
        q: 2.0
      });

      // Clean sparkling deflection ping
      this._playTone({
        freq: 1680 * jitter,
        freqEnd: 2380 * jitter,
        dur: 0.088,
        type: 'sine',
        vol: 0.038,
        attack: 0.002,
        delay: 0.005,
        time: t
      });
    }
  }

  const instance = new LisekAudioEngine();

  if (typeof document !== 'undefined' && typeof window !== 'undefined') {
    document.addEventListener('visibilitychange', () => instance.setBackground(document.hidden));
    window.addEventListener('pagehide', () => instance.setBackground(true));
    window.addEventListener('pageshow', () => instance.setBackground(document.hidden));
    // iOS bywa, że wznawia dźwięk dopiero po dotknięciu ekranu
    document.addEventListener('pointerdown', () => {
      if (instance.ctx && instance.ctx.state !== 'running' && !document.hidden) instance.setBackground(false);
    }, true);
  }

  // Public façade with bound methods so destructuring works safely
  const LisekAudio = {
    unlock: () => instance.unlock(),
    isSfxMuted: () => instance.isSfxMuted(),
    isMusicMuted: () => instance.isMusicMuted(),
    toggleSfx: () => instance.toggleSfx(),
    toggleMusic: () => instance.toggleMusic(),
    setSfxMuted: (b) => instance.setSfxMuted(b),
    setMusicMuted: (b) => instance.setMusicMuted(b),

    startMusic: (biomeStyle = 'meadow') => instance.startMusic(biomeStyle),
    stopMusic: () => instance.stopMusic(),
    setBiome: (biomeStyle) => instance.setBiome(biomeStyle),
    getBiome: () => instance.getBiome(),
    isMusicPlaying: () => instance.isMusicPlaying(),
    setIntensity: (level) => instance.setIntensity(level),
    getIntensity: () => instance.getIntensity(),

    xp: (combo) => instance.xp(combo),
    hit: (isCrit = false) => instance.hit(isCrit),
    playerHurt: () => instance.playerHurt(),
    dash: () => instance.dash(),
    spell: (weaponId) => instance.spell(weaponId),
    levelUp: () => instance.levelUp(),
    evolution: () => instance.evolution(),
    chest: () => instance.chest(),
    shrineCharge: (progress) => instance.shrineCharge(progress),
    shrineComplete: () => instance.shrineComplete(),
    bossWarn: () => instance.bossWarn(),
    revive: () => instance.revive(),
    victory: () => instance.victory(),
    gameOver: () => instance.gameOver(),
    uiClick: () => instance.uiClick(),
    shopBuy: () => instance.shopBuy(),
    achievement: () => instance.achievement(),

    // Collector's Edition SFX
    ultReady: () => instance.ultReady(),
    ultimate: (foxId) => instance.ultimate(foxId),
    chestSpinTick: (step = 0) => instance.chestSpinTick(step),
    chestReveal: (tier = 1) => instance.chestReveal(tier),
    merchantOpen: () => instance.merchantOpen(),
    pactAccept: () => instance.pactAccept(),
    projectileBlock: () => instance.projectileBlock(),

    // Helpful extras
    heal: () => instance.heal(),
    magnet: () => instance.magnet(),
    duckMusic: (durationSec = 1.3, depth = 0.24) => instance.duckMusic(durationSec, depth),
    footstep: (biomeStyle = 'meadow') => instance.footstep(biomeStyle),
    setPan: (pan = 0) => instance.setPan(pan),
    foliageRustle: () => instance.foliageRustle(),
    waterSplash: () => instance.waterSplash(),
    comboMilestone: (tier = 1) => instance.comboMilestone(tier),
    weaponUnlock: () => instance.weaponUnlock(),
    cometImpact: () => instance.cometImpact(),
    prismBeam: () => instance.prismBeam(),
    synergyBurst: () => instance.synergyBurst()
  };

  // v1.3.0 & v2.0.0 Audio 2.0 methods attached cleanly onto instance prototype
  Object.assign(Object.getPrototypeOf(instance), {
    setPan(pan = 0) {
      this._activePan = clamp(Number(pan) || 0, -0.85, 0.85);
      this._panExpiryMs = nowMs() + 45;
    },
    _resolveSfxDest() {
      if (!this.ctx || !this.sfxBus) return this.sfxBus;
      const pan = (this._activePan && nowMs() <= (this._panExpiryMs || 0)) ? this._activePan : 0;
      if (Math.abs(pan) < 0.04 || typeof this.ctx.createStereoPanner !== 'function') {
        return this.sfxBus;
      }
      // Cache a small 9-bucket stereo panner pool (-0.8..+0.8) -> ZERO node GC churn at 60 FPS!
      if (!this._panPool) this._panPool = Object.create(null);
      const bucket = Math.round(pan * 5) / 5;
      const key = String(bucket);
      if (!this._panPool[key]) {
        try {
          const pNode = this.ctx.createStereoPanner();
          pNode.pan.value = bucket;
          pNode.connect(this.sfxBus);
          this._panPool[key] = pNode;
        } catch (_) {
          return this.sfxBus;
        }
      }
      return this._panPool[key];
    },
    duckMusic(durationSec = 1.3, depth = 0.24) {
      if (!this.ctx || !this.musicBus || this.musicMuted) return;
      const t = this.ctx.currentTime;
      const dur = Math.max(0.25, Math.min(4.0, Number(durationSec) || 1.3));
      const d = Math.max(0.08, Math.min(0.85, Number(depth) || 0.24));
      try {
        this.musicBus.gain.cancelScheduledValues(t);
        this.musicBus.gain.setTargetAtTime(MUSIC_TARGET_GAIN * d, t, 0.06);
        this.musicBus.gain.setTargetAtTime(MUSIC_TARGET_GAIN, t + dur, 0.28);
      } catch (_) {}
    },
    footstep(biomeStyle = 'meadow') {
      const ctx = this._ensureSfx();
      if (!ctx) return;
      if (!this._canPlay('footstep', 230)) return;
      const t = ctx.currentTime;
      const jitter = 0.9 + Math.random() * 0.22;
      const centerBus = this.sfxBus;
      if (biomeStyle === 'autumn') {
        this._playNoise({ startTime: t, dur: 0.055, vol: 0.015, attack: 0.006, filterType: 'bandpass', freqStart: 2200 * jitter, freqEnd: 1400 * jitter, q: 1.6, bus: centerBus });
      } else if (biomeStyle === 'crystal') {
        this._playTone({ freq: 520 * jitter, freqEnd: 340 * jitter, dur: 0.04, type: 'triangle', vol: 0.010, attack: 0.003, time: t, bus: centerBus });
        this._playNoise({ startTime: t, dur: 0.032, vol: 0.008, attack: 0.003, filterType: 'highpass', freqStart: 1800, freqEnd: 2400, q: 1.0, bus: centerBus });
      } else if (biomeStyle === 'frost') {
        this._playNoise({ startTime: t, dur: 0.068, vol: 0.016, attack: 0.008, filterType: 'bandpass', freqStart: 1650 * jitter, freqEnd: 950 * jitter, q: 1.1, bus: centerBus });
      } else if (biomeStyle === 'sky') {
        this._playTone({ freq: 720 * jitter, freqEnd: 460 * jitter, dur: 0.036, type: 'sine', vol: 0.010, attack: 0.002, time: t, bus: centerBus });
        this._playNoise({ startTime: t, dur: 0.028, vol: 0.007, attack: 0.003, filterType: 'highpass', freqStart: 2400, freqEnd: 3200, q: 1.0, bus: centerBus });
      } else {
        this._playNoise({ startTime: t, dur: 0.045, vol: 0.011, attack: 0.006, filterType: 'bandpass', freqStart: 1400 * jitter, freqEnd: 900 * jitter, q: 1.2, bus: centerBus });
      }
    },
    foliageRustle() {
      const ctx = this._ensureSfx();
      if (!ctx) return;
      if (!this._canPlay('foliageRustle', 210)) return;
      const t = ctx.currentTime;
      const jitter = 0.88 + Math.random() * 0.26;
      this._playNoise({ startTime: t, dur: 0.095, vol: 0.026, attack: 0.012, filterType: 'bandpass', freqStart: 2400 * jitter, freqEnd: 1300 * jitter, q: 1.4 });
    },
    waterSplash() {
      const ctx = this._ensureSfx();
      if (!ctx) return;
      if (!this._canPlay('waterSplash', 160)) return;
      const t = ctx.currentTime;
      const jitter = 0.92 + Math.random() * 0.2;
      this._playNoise({ startTime: t, dur: 0.13, vol: 0.036, attack: 0.006, filterType: 'bandpass', freqStart: 1800 * jitter, freqEnd: 3600 * jitter, q: 1.5 });
      this._playTone({ freq: 620 * jitter, freqEnd: 1180 * jitter, dur: 0.09, type: 'sine', vol: 0.024, attack: 0.004, time: t });
    },
    comboMilestone(tier = 1) {
      const ctx = this._ensureSfx();
      if (!ctx) return;
      if (!this._canPlay('comboMilestone', 420)) return;
      const t = ctx.currentTime;
      const base = tier >= 4 ? 78 : tier >= 3 ? 74 : tier >= 2 ? 71 : 69;
      [0, 4, 7, 12].forEach((semi, idx) => {
        this._playTone({
          freq: midiToHz(base + semi),
          dur: 0.16,
          type: 'triangle',
          vol: 0.034,
          attack: 0.004,
          delay: idx * 0.04,
          time: t
        });
      });
    },
    weaponUnlock() {
      const ctx = this._ensureSfx();
      if (!ctx) return;
      if (!this._canPlay('weaponUnlock', 600)) return;
      const t = ctx.currentTime;
      [67, 71, 74, 79, 83, 86].forEach((midi, idx) => {
        this._playHarp(midiToHz(midi), t + idx * 0.055, 0.45, 0.072, this.sfxBus);
      });
    },
    cometImpact() {
      const ctx = this._ensureSfx();
      if (!ctx) return;
      if (!this._canPlay('cometImpact', 120)) return;
      const t = ctx.currentTime;
      this._playTone({ freq: 210, freqEnd: 52, dur: 0.26, type: 'triangle', vol: 0.085, attack: 0.005, time: t });
      this._playNoise({ startTime: t, dur: 0.22, vol: 0.055, attack: 0.006, filterType: 'lowpass', freqStart: 1600, freqEnd: 320, q: 0.9 });
    },
    prismBeam() {
      const ctx = this._ensureSfx();
      if (!ctx) return;
      if (!this._canPlay('prismBeam', 120)) return;
      const t = ctx.currentTime;
      this._playTone({ freq: 880, freqEnd: 1320, dur: 0.14, type: 'sine', vol: 0.042, attack: 0.004, time: t });
      this._playTone({ freq: 1320, freqEnd: 1760, dur: 0.12, type: 'triangle', vol: 0.028, attack: 0.006, delay: 0.025, time: t });
    },
    synergyBurst() {
      const ctx = this._ensureSfx();
      if (!ctx) return;
      if (!this._canPlay('synergyBurst', 140)) return;
      const t = ctx.currentTime;
      this._playTone({ freq: 520, freqEnd: 1040, dur: 0.18, type: 'triangle', vol: 0.052, attack: 0.004, time: t });
      this._playNoise({ startTime: t, dur: 0.15, vol: 0.04, attack: 0.005, filterType: 'bandpass', freqStart: 2200, freqEnd: 900, q: 1.3 });
    }
  });

  if (typeof window !== 'undefined') {
    window.LisekAudio = LisekAudio;
  }
  if (root && typeof root === 'object') {
    root.LisekAudio = LisekAudio;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = LisekAudio;
  }
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this);
