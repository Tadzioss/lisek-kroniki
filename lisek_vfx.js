/**
 * LisekVFX — Fairytale 2D Shader-Like Lighting, Atmosphere & VFX Engine
 * Inspired by Ori and the Blind Forest, Studio Ghibli & Hades.
 * Pure ES6 HTML5 Canvas2D, zero dependencies, 60 FPS optimized.
 */
(function (global) {
  'use strict';

  const TAU = Math.PI * 2;
  const LIGHT_SCALE = 1 / 3;

  // ---------------------------------------------------------------------------
  // Math & Color Utilities
  // ---------------------------------------------------------------------------
  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function mod(n, m) {
    return ((n % m) + m) % m;
  }

  // Fast deterministic hash in [0, 1)
  function hash2(ix, iy) {
    let h = (ix * 374761393 + iy * 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function hash1(n) {
    let h = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function parseRGB(colorStr) {
    if (!colorStr || typeof colorStr !== 'string') return [255, 232, 160];
    const s = colorStr.trim();
    if (s[0] === '#') {
      if (s.length === 4) {
        return [
          parseInt(s[1] + s[1], 16) || 255,
          parseInt(s[2] + s[2], 16) || 232,
          parseInt(s[3] + s[3], 16) || 160
        ];
      }
      if (s.length >= 7) {
        return [
          parseInt(s.slice(1, 3), 16) || 0,
          parseInt(s.slice(3, 5), 16) || 0,
          parseInt(s.slice(5, 7), 16) || 0
        ];
      }
    }
    const m = s.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
    if (m) {
      return [
        clamp(Math.round(parseFloat(m[1])), 0, 255),
        clamp(Math.round(parseFloat(m[2])), 0, 255),
        clamp(Math.round(parseFloat(m[3])), 0, 255)
      ];
    }
    return [255, 232, 160];
  }

  function lerpRGB(a, b, t) {
    return [
      Math.round(lerp(a[0], b[0], t)),
      Math.round(lerp(a[1], b[1], t)),
      Math.round(lerp(a[2], b[2], t))
    ];
  }

  function rgbStr(c, a) {
    if (a === undefined) return `rgb(${c[0]},${c[1]},${c[2]})`;
    return `rgba(${c[0]},${c[1]},${c[2]},${a.toFixed(3)})`;
  }

  function isImageReady(img) {
    return !!(img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0);
  }

  let _assets = null;

  function setAssets(a) {
    _assets = a || null;
  }

  function getWeaponSprite(key, optsAssets) {
    const src = optsAssets || _assets;
    if (!src || !key) return null;
    const img = src[key];
    return isImageReady(img) ? img : null;
  }

  function drawSoftGroundShadow(ctx, x, y, rx, ry, alpha) {
    const a = clamp(alpha !== undefined ? alpha : 0.30, 0, 1);
    if (a <= 0.005 || rx <= 0.5 || ry <= 0.5) return;
    if (state.shadowStamp) {
      const prevA = ctx.globalAlpha;
      ctx.globalAlpha = clamp(prevA * a, 0, 1);
      ctx.drawImage(state.shadowStamp, x - rx, y - ry, rx * 2, ry * 2);
      ctx.globalAlpha = prevA;
    } else {
      ctx.save();
      ctx.fillStyle = `rgba(18, 22, 16, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  // ---------------------------------------------------------------------------
  // Day / Time-of-Day Color Palette Interpolation
  // 0.00 Morning -> 0.33 Golden Sunset -> 0.66 Moonlit Night -> 1.00 Boss/Eclipse
  // ---------------------------------------------------------------------------
  const DAY_STOPS = [
    {
      p: 0.0,
      ambient: [247, 244, 228],     // #f7f4e4 crisp warm morning (no darkening!)
      ray: [255, 244, 196],
      rayAlpha: 0.115,
      cloudAlpha: 0.125,
      sunPoolAlpha: 0.085,
      grassA: [78, 152, 68],
      grassB: [152, 212, 92],
      vignette: [18, 38, 22],
      vignetteAlpha: 0.24,
      bloomBoost: 0.9,
      nightness: 0.0
    },
    {
      p: 0.33,
      ambient: [242, 185, 138],     // #f2b98a golden peach sunset
      ray: [255, 198, 128],
      rayAlpha: 0.15,
      cloudAlpha: 0.115,
      sunPoolAlpha: 0.095,
      grassA: [88, 124, 58],
      grassB: [210, 178, 92],
      vignette: [44, 22, 24],
      vignetteAlpha: 0.32,
      bloomBoost: 1.15,
      nightness: 0.28
    },
    {
      p: 0.66,
      ambient: [58, 84, 122],       // #344d73 lifted slightly for cozy fairytale readability
      ray: [152, 218, 255],
      rayAlpha: 0.095,
      cloudAlpha: 0.065,
      sunPoolAlpha: 0.04,
      grassA: [36, 92, 86],
      grassB: [88, 174, 158],
      vignette: [10, 18, 36],
      vignetteAlpha: 0.44,
      bloomBoost: 1.45,
      nightness: 0.88
    },
    {
      p: 1.0,
      ambient: [64, 62, 114],       // #3c3a6e mystic emerald-violet eclipse/boss
      ray: [148, 240, 212],
      rayAlpha: 0.105,
      cloudAlpha: 0.075,
      sunPoolAlpha: 0.05,
      grassA: [42, 96, 84],
      grassB: [112, 206, 174],
      vignette: [16, 12, 34],
      vignetteAlpha: 0.48,
      bloomBoost: 1.55,
      nightness: 0.92
    }
  ];

  const BOSS_AMBIENT = [60, 58, 110];
  const BOSS_RAY = [140, 245, 205];

  function normalizeBiome(biomeStyle) {
    if (biomeStyle === 'autumn' || biomeStyle === 'crystal' || biomeStyle === 'frost' || biomeStyle === 'sky') {
      return biomeStyle;
    }
    return 'meadow';
  }

  function sampleDayState(dayProgress, bossActive, biomeStyle) {
    const dp = clamp(Number.isFinite(dayProgress) ? dayProgress : 0, 0, 1);
    const biome = normalizeBiome(biomeStyle);
    let i = 0;
    while (i < DAY_STOPS.length - 2 && dp > DAY_STOPS[i + 1].p) i++;
    const a = DAY_STOPS[i];
    const b = DAY_STOPS[i + 1];
    const t = smoothstep(a.p, b.p, dp);

    let ambient = lerpRGB(a.ambient, b.ambient, t);
    let ray = lerpRGB(a.ray, b.ray, t);
    let rayAlpha = lerp(a.rayAlpha, b.rayAlpha, t);
    let cloudAlpha = lerp(a.cloudAlpha, b.cloudAlpha, t);
    let sunPoolAlpha = lerp(a.sunPoolAlpha, b.sunPoolAlpha, t);
    let grassA = lerpRGB(a.grassA, b.grassA, t);
    let grassB = lerpRGB(a.grassB, b.grassB, t);
    let bloomBoost = lerp(a.bloomBoost, b.bloomBoost, t);
    let nightness = lerp(a.nightness, b.nightness, t);
    let vignette = lerpRGB(a.vignette, b.vignette, t);
    let vignetteAlpha = lerp(a.vignetteAlpha, b.vignetteAlpha, t);

    // Biome-specific atmospheric color grading (meadow remains 100% untouched)
    if (biome === 'autumn') {
      const autAmbDay = [250, 218, 174];
      const autAmbNight = [84, 58, 92];
      ambient = lerpRGB(ambient, lerpRGB(autAmbDay, autAmbNight, nightness), 0.56);
      ray = lerpRGB([255, 202, 112], [244, 158, 96], clamp(nightness * 0.85, 0, 1));
      rayAlpha = Math.max(rayAlpha * 1.14, 0.115);
      cloudAlpha *= 1.05;
      sunPoolAlpha *= 1.15;
      grassA = lerpRGB([158, 86, 36], [96, 52, 42], nightness);
      grassB = lerpRGB([232, 162, 64], [164, 98, 56], nightness);
      vignette = lerpRGB([54, 24, 14], [26, 12, 22], nightness);
      vignetteAlpha = Math.max(vignetteAlpha, 0.30 + nightness * 0.16);
      bloomBoost *= 1.08;
    } else if (biome === 'crystal') {
      const crysAmbDay = [148, 206, 216];
      const crysAmbNight = [56, 98, 142];
      ambient = lerpRGB(crysAmbDay, crysAmbNight, clamp(0.28 + nightness * 0.72, 0, 1));
      ray = lerpRGB([104, 250, 232], [116, 218, 255], nightness);
      rayAlpha = 0.125 + (1 - nightness) * 0.025;
      cloudAlpha = 0.095;
      sunPoolAlpha = 0.0;
      vignette = lerpRGB([6, 28, 38], [5, 16, 32], nightness);
      vignetteAlpha = Math.max(vignetteAlpha, 0.44 + nightness * 0.12);
      bloomBoost = Math.max(bloomBoost * 1.24, 1.38);
      nightness = Math.max(nightness, 0.52);
    } else if (biome === 'frost') {
      const frostAmbDay = [166, 196, 232];
      const frostAmbNight = [74, 108, 166];
      ambient = lerpRGB(frostAmbDay, frostAmbNight, clamp(0.20 + nightness * 0.80, 0, 1));
      ray = lerpRGB([176, 242, 255], [140, 236, 224], nightness);
      rayAlpha = 0.068; // kept gentle so Aurora Borealis takes center stage
      cloudAlpha = 0.068;
      sunPoolAlpha = 0.025;
      vignette = lerpRGB([22, 46, 84], [12, 24, 54], nightness);
      vignetteAlpha = Math.max(vignetteAlpha, 0.34 + nightness * 0.14);
      bloomBoost = Math.min(bloomBoost * 0.62, 0.68);
    } else if (biome === 'sky') {
      const skyAmbDay = [212, 198, 244];
      const skyAmbNight = [92, 82, 152];
      ambient = lerpRGB(skyAmbDay, skyAmbNight, clamp(0.24 + nightness * 0.76, 0, 1));
      ray = lerpRGB([255, 228, 152], [186, 210, 255], nightness);
      rayAlpha = 0.125;
      cloudAlpha = 0.055;
      sunPoolAlpha = 0.075;
      vignette = lerpRGB([26, 20, 62], [14, 12, 42], nightness);
      vignetteAlpha = Math.max(vignetteAlpha, 0.32 + nightness * 0.14);
      bloomBoost = Math.max(bloomBoost * 1.18, 1.26);
    }

    if (bossActive) {
      ambient = lerpRGB(ambient, BOSS_AMBIENT, 0.52);
      ray = lerpRGB(ray, BOSS_RAY, 0.55);
      rayAlpha = Math.max(rayAlpha, 0.105);
      bloomBoost = Math.max(bloomBoost, 1.48);
      nightness = Math.max(nightness, 0.72);
      vignette = lerpRGB(vignette, [18, 12, 38], 0.5);
      vignetteAlpha = Math.max(vignetteAlpha, 0.44);
    }

    return {
      biome,
      ambient,
      ray,
      rayAlpha,
      cloudAlpha,
      sunPoolAlpha,
      grassA,
      grassB,
      vignette,
      vignetteAlpha,
      bloomBoost,
      nightness
    };
  }

  // ---------------------------------------------------------------------------
  // Internal State & Offscreen Caches
  // ---------------------------------------------------------------------------
  const state = {
    initialized: false,
    viewW: 1280,
    viewH: 720,

    // 1/3-scale dynamic lighting buffer
    lightCanvas: null,
    lightCtx: null,
    lightW: 427,
    lightH: 240,

    // Exact PNG silhouette hit-flash buffer
    tintCanvas: null,
    tintCtx: null,

    // Pre-baked soft stamps for ultra-fast 60 FPS rendering
    shadowStamp: null,
    cloudStamp: null,
    sunPoolStamp: null,
    godRayMask: null,
    godRayTinted: null,
    godRayTintedCtx: null,
    godRayKey: '',
    auroraStamps: null,
    glowCache: new Map(),

    // Fallback foreground motes (petals, fireflies, maple leaves, crystal spores, snow)
    fgMotes: [],

    // Subtle corner canopy foliage definitions
    cornerFoliage: null,

    // Player spell opacity slider (0.3 .. 1.0, default 1.0)
    spellOpacity: 1.0,
    activeSpellAlpha: 1.0
  };

  function createOffscreen(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, w | 0);
    c.height = Math.max(1, h | 0);
    return c;
  }

  function buildPrebakedStamps() {
    // 1. Soft painterly ground contact shadow (deep forest teal-plum, never harsh black)
    const sh = createOffscreen(128, 128);
    const shc = sh.getContext('2d');
    const sg = shc.createRadialGradient(64, 64, 4, 64, 64, 62);
    sg.addColorStop(0, 'rgba(10, 22, 18, 0.92)');
    sg.addColorStop(0.45, 'rgba(12, 26, 22, 0.55)');
    sg.addColorStop(0.78, 'rgba(14, 28, 24, 0.16)');
    sg.addColorStop(1, 'rgba(14, 28, 24, 0)');
    shc.fillStyle = sg;
    shc.fillRect(0, 0, 128, 128);
    state.shadowStamp = sh;

    // 2. Soft organic Ghibli cloud shadow stamp
    const cl = createOffscreen(256, 160);
    const clc = cl.getContext('2d');
    const drawCloudLobe = (cx, cy, rx, ry, a) => {
      clc.save();
      clc.translate(cx, cy);
      clc.scale(1, ry / rx);
      const g = clc.createRadialGradient(0, 0, 0, 0, 0, rx);
      g.addColorStop(0, `rgba(18, 36, 48, ${a})`);
      g.addColorStop(0.55, `rgba(22, 42, 54, ${a * 0.52})`);
      g.addColorStop(1, 'rgba(22, 42, 54, 0)');
      clc.fillStyle = g;
      clc.beginPath();
      clc.arc(0, 0, rx, 0, TAU);
      clc.fill();
      clc.restore();
    };
    drawCloudLobe(118, 84, 88, 56, 0.72);
    drawCloudLobe(168, 76, 68, 46, 0.62);
    drawCloudLobe(78, 92, 62, 42, 0.55);
    state.cloudStamp = cl;

    // 3. Soft warm dappled sunbeam pool stamp
    const sp = createOffscreen(220, 160);
    const spc = sp.getContext('2d');
    spc.save();
    spc.translate(110, 80);
    spc.scale(1, 0.7);
    const spg = spc.createRadialGradient(0, 0, 0, 0, 0, 102);
    spg.addColorStop(0, 'rgba(255, 246, 198, 0.9)');
    spg.addColorStop(0.5, 'rgba(255, 236, 165, 0.35)');
    spg.addColorStop(1, 'rgba(255, 236, 165, 0)');
    spc.fillStyle = spg;
    spc.beginPath();
    spc.arc(0, 0, 102, 0, TAU);
    spc.fill();
    spc.restore();
    state.sunPoolStamp = sp;

    // 4. Ultra-soft 2D feathered volumetric god-ray mask (Gaussian lateral + smooth longitudinal fade)
    const gr = createOffscreen(256, 128);
    const grc = gr.getContext('2d');
    const lat = grc.createLinearGradient(0, 0, 0, 128);
    lat.addColorStop(0.00, 'rgba(255,255,255,0)');
    lat.addColorStop(0.14, 'rgba(255,255,255,0.05)');
    lat.addColorStop(0.28, 'rgba(255,255,255,0.26)');
    lat.addColorStop(0.41, 'rgba(255,255,255,0.74)');
    lat.addColorStop(0.50, 'rgba(255,255,255,1.00)');
    lat.addColorStop(0.59, 'rgba(255,255,255,0.74)');
    lat.addColorStop(0.72, 'rgba(255,255,255,0.26)');
    lat.addColorStop(0.86, 'rgba(255,255,255,0.05)');
    lat.addColorStop(1.00, 'rgba(255,255,255,0)');
    grc.fillStyle = lat;
    grc.fillRect(0, 0, 256, 128);

    grc.globalCompositeOperation = 'destination-in';
    const lon = grc.createLinearGradient(0, 0, 256, 0);
    lon.addColorStop(0.00, 'rgba(255,255,255,0)');
    lon.addColorStop(0.10, 'rgba(255,255,255,0.78)');
    lon.addColorStop(0.30, 'rgba(255,255,255,1.00)');
    lon.addColorStop(0.62, 'rgba(255,255,255,0.44)');
    lon.addColorStop(0.86, 'rgba(255,255,255,0.09)');
    lon.addColorStop(1.00, 'rgba(255,255,255,0)');
    grc.fillStyle = lon;
    grc.fillRect(0, 0, 256, 128);
    grc.globalCompositeOperation = 'source-over';

    state.godRayMask = gr;
    state.godRayTinted = createOffscreen(256, 128);
    state.godRayTintedCtx = state.godRayTinted.getContext('2d');
    state.godRayKey = '';

    // 5. Pre-baked silky Aurora Borealis vertical curtain stamps (emerald, turquoise, sapphire)
    const auroraSpecs = [
      { top: [120, 110, 255], mid: [44, 245, 198], rim: [96, 255, 178] },
      { top: [92, 138, 255],  mid: [56, 232, 255], rim: [108, 252, 224] },
      { top: [164, 102, 255], mid: [82, 184, 255], rim: [72, 246, 232] }
    ];
    state.auroraStamps = auroraSpecs.map((spec) => {
      const ac = createOffscreen(64, 192);
      const actx = ac.getContext('2d');
      // Vertical aurora drape: brightest near lower curtain edge (0.72), long silky fade upward
      const vGrad = actx.createLinearGradient(0, 0, 0, 192);
      vGrad.addColorStop(0.00, rgbStr(spec.top, 0.0));
      vGrad.addColorStop(0.22, rgbStr(spec.top, 0.24));
      vGrad.addColorStop(0.52, rgbStr(spec.mid, 0.62));
      vGrad.addColorStop(0.74, rgbStr(spec.rim, 1.0));
      vGrad.addColorStop(0.88, rgbStr(spec.rim, 0.34));
      vGrad.addColorStop(1.00, rgbStr(spec.rim, 0.0));
      actx.fillStyle = vGrad;
      actx.fillRect(0, 0, 64, 192);

      // Soft Gaussian horizontal feathering so overlapping curtain pillars melt seamlessly
      actx.globalCompositeOperation = 'destination-in';
      const hGrad = actx.createLinearGradient(0, 0, 64, 0);
      hGrad.addColorStop(0.00, 'rgba(255,255,255,0)');
      hGrad.addColorStop(0.18, 'rgba(255,255,255,0.22)');
      hGrad.addColorStop(0.38, 'rgba(255,255,255,0.78)');
      hGrad.addColorStop(0.50, 'rgba(255,255,255,1.0)');
      hGrad.addColorStop(0.62, 'rgba(255,255,255,0.78)');
      hGrad.addColorStop(0.82, 'rgba(255,255,255,0.22)');
      hGrad.addColorStop(1.00, 'rgba(255,255,255,0)');
      actx.fillStyle = hGrad;
      actx.fillRect(0, 0, 64, 192);
      actx.globalCompositeOperation = 'source-over';
      return ac;
    });

    state.glowCache.clear();
  }

  function getGodRayStamp(rgb) {
    const qr = (rgb[0] >> 1) << 1;
    const qg = (rgb[1] >> 1) << 1;
    const qb = (rgb[2] >> 1) << 1;
    const key = `${qr},${qg},${qb}`;
    if (key !== state.godRayKey && state.godRayMask && state.godRayTintedCtx) {
      const gctx = state.godRayTintedCtx;
      gctx.globalCompositeOperation = 'source-over';
      gctx.clearRect(0, 0, 256, 128);
      gctx.drawImage(state.godRayMask, 0, 0);
      gctx.globalCompositeOperation = 'source-in';
      gctx.fillStyle = `rgb(${qr},${qg},${qb})`;
      gctx.fillRect(0, 0, 256, 128);
      gctx.globalCompositeOperation = 'source-over';
      state.godRayKey = key;
    }
    return state.godRayTinted;
  }

  /**
   * Returns a cached 128x128 soft radial glow canvas for the given color.
   * Drawing this stamp via drawImage is 15-30x faster than createRadialGradient per frame.
   */
  function getGlowStamp(colorStr) {
    const key = colorStr || '#ffe494';
    let stamp = state.glowCache.get(key);
    if (stamp) return stamp;

    if (state.glowCache.size >= 64) {
      const oldestKey = state.glowCache.keys().next().value;
      state.glowCache.delete(oldestKey);
    }

    const rgb = parseRGB(key);
    const c = createOffscreen(128, 128);
    const gctx = c.getContext('2d');
    const grad = gctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0.0, rgbStr([
      Math.min(255, Math.round(rgb[0] * 0.55 + 115)),
      Math.min(255, Math.round(rgb[1] * 0.55 + 115)),
      Math.min(255, Math.round(rgb[2] * 0.55 + 115))
    ], 1.0));
    grad.addColorStop(0.24, rgbStr(rgb, 0.78));
    grad.addColorStop(0.55, rgbStr(rgb, 0.30));
    grad.addColorStop(0.82, rgbStr(rgb, 0.08));
    grad.addColorStop(1.0, rgbStr(rgb, 0.0));
    gctx.fillStyle = grad;
    gctx.fillRect(0, 0, 128, 128);

    state.glowCache.set(key, c);
    return c;
  }

  const AUTUMN_LEAF_COLORS = ['#dc3f2b', '#f2a829', '#e26a26', '#c63b2b', '#f5c742', '#b84b24'];
  const CRYSTAL_SPORE_COLORS = ['#5cf8ff', '#5cffb2', '#9ee8ff', '#c694ff'];

  function initForegroundMotes() {
    const motes = [];
    for (let i = 0; i < 48; i++) {
      const r1 = hash1(i * 17 + 3);
      const r2 = hash1(i * 31 + 11);
      const r3 = hash1(i * 53 + 29);
      const r4 = hash1(i * 71 + 7);
      const isPetal = r3 < 0.36;
      const isFirefly = !isPetal && r3 < 0.76;
      motes.push({
        x: r1 * 1800,
        y: r2 * 1200,
        r: isPetal ? 3.2 + r4 * 2.8 : isFirefly ? 2.2 + r4 * 2.1 : 1.4 + r4 * 1.4,
        vx: isPetal ? 14 + r4 * 16 : 6 + r4 * 10,
        vy: isPetal ? 8 + r1 * 10 : -4 - r2 * 7,
        phase: r4 * TAU,
        spinSpeed: (r1 - 0.5) * 2.8,
        kind: isPetal ? 'petal' : isFirefly ? 'firefly' : 'pollen',
        tint: r2 < 0.5 ? '#ffe7f2' : '#fff7d6',
        leafColor: AUTUMN_LEAF_COLORS[i % AUTUMN_LEAF_COLORS.length],
        leafSize: 5.2 + r4 * 4.8,
        sporeColor: CRYSTAL_SPORE_COLORS[i % CRYSTAL_SPORE_COLORS.length],
        snowSize: 1.5 + r4 * 3.1,
        snowFall: 22 + r2 * 28,
        snowCrystal: r3 > 0.76
      });
    }
    state.fgMotes = motes;
  }

  function initCornerFoliage() {
    // Organic leaf boughs tucked gently in the 4 outer corners (never obstructing HUD/gameplay)
    state.cornerFoliage = [
      { cx: 0, cy: 0, baseAngle: 0.42, dir: 1, len: 108, leaves: 6, phase: 0.2 },
      { cx: 0, cy: 0, baseAngle: 1.02, dir: 1, len: 82, leaves: 5, phase: 1.4 },
      { cx: 1, cy: 0, baseAngle: Math.PI - 0.44, dir: -1, len: 112, leaves: 6, phase: 2.3 },
      { cx: 1, cy: 0, baseAngle: Math.PI - 1.05, dir: -1, len: 84, leaves: 5, phase: 3.1 },
      { cx: 0, cy: 1, baseAngle: -0.38, dir: 1, len: 116, leaves: 6, phase: 4.0 },
      { cx: 0, cy: 1, baseAngle: -0.98, dir: 1, len: 86, leaves: 5, phase: 4.9 },
      { cx: 1, cy: 1, baseAngle: Math.PI + 0.4, dir: -1, len: 118, leaves: 6, phase: 5.5 },
      { cx: 1, cy: 1, baseAngle: Math.PI + 0.98, dir: -1, len: 88, leaves: 5, phase: 0.8 }
    ];
  }

  function ensureInit(viewW, viewH) {
    if (typeof document === 'undefined') return;
    if (!state.initialized) {
      init(viewW || 1280, viewH || 720);
    } else if (
      viewW > 0 && viewH > 0 &&
      (Math.abs(state.viewW - viewW) > 1 || Math.abs(state.viewH - viewH) > 1)
    ) {
      resize(viewW, viewH);
    }
  }

  function ensureTintSize(w, h) {
    const needW = Math.max(64, Math.ceil(w));
    const needH = Math.max(64, Math.ceil(h));
    if (!state.tintCanvas) {
      state.tintCanvas = createOffscreen(Math.max(256, needW), Math.max(256, needH));
      state.tintCtx = state.tintCanvas.getContext('2d');
      return;
    }
    if (state.tintCanvas.width < needW || state.tintCanvas.height < needH) {
      state.tintCanvas.width = Math.max(state.tintCanvas.width, needW);
      state.tintCanvas.height = Math.max(state.tintCanvas.height, needH);
      state.tintCtx = state.tintCanvas.getContext('2d');
    }
  }

  // ---------------------------------------------------------------------------
  // Helper Drawing Primitives
  // ---------------------------------------------------------------------------
  function drawStarPath(ctx, cx, cy, outerR, innerR, points, rot) {
    const step = Math.PI / points;
    ctx.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const r = (i & 1) === 0 ? outerR : innerR;
      const a = rot + i * step;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function setSpellOpacity(alpha) {
    const v = Number(alpha);
    if (Number.isFinite(v)) {
      state.spellOpacity = clamp(v, 0.3, 1.0);
    }
    return state.spellOpacity;
  }

  // Automatyczne przygaszanie zaklęć w dalszej części wyprawy
  function setFxDim(v) {
    state.fxDim = clamp(Number(v) || 1, 0.2, 1);
  }

  function getSpellOpacity() {
    return state.spellOpacity;
  }

  function beginSpellOpacity(ctx) {
    const prev = state.activeSpellAlpha;
    const so = state.spellOpacity * (state.fxDim || 1);
    state.activeSpellAlpha = prev * so;
    ctx.save();
    const cur = Number.isFinite(ctx.globalAlpha) ? ctx.globalAlpha : 1;
    ctx.globalAlpha = clamp(cur * so, 0, 1);
    return prev;
  }

  function endSpellOpacity(ctx, prev) {
    state.activeSpellAlpha = prev;
    ctx.restore();
  }

  function drawSparkle4(ctx, x, y, r, rot, color, alpha) {
    const a = alpha * state.activeSpellAlpha;
    if (a <= 0.01 || r <= 0.4) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.globalAlpha = clamp(a, 0, 1);
    ctx.fillStyle = color;
    ctx.beginPath();
    const ir = r * 0.24;
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(ir * 0.4, -ir * 0.4, r, 0);
    ctx.quadraticCurveTo(ir * 0.4, ir * 0.4, 0, r);
    ctx.quadraticCurveTo(-ir * 0.4, ir * 0.4, -r, 0);
    ctx.quadraticCurveTo(-ir * 0.4, -ir * 0.4, 0, -r);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawSoftGlow(ctx, x, y, radius, color, alpha, composite) {
    if (typeof document === 'undefined') return;
    const a = alpha * state.activeSpellAlpha;
    if (radius <= 0.5 || a <= 0.005) return;
    const stamp = getGlowStamp(color);
    const prevOp = ctx.globalCompositeOperation;
    const prevAlpha = ctx.globalAlpha;
    if (composite) ctx.globalCompositeOperation = composite;
    ctx.globalAlpha = clamp(a, 0, 1);
    ctx.drawImage(stamp, x - radius, y - radius, radius * 2, radius * 2);
    ctx.globalAlpha = prevAlpha;
    if (composite) ctx.globalCompositeOperation = prevOp;
  }

  function drawTaperedRibbon(ctx, points, maxW, outerColor, innerColor, headX, headY) {
    const pts = [];
    if (Array.isArray(points) && points.length > 0) {
      for (let i = 0; i < points.length; i++) {
        const p = points[i];
        if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) pts.push(p);
      }
    }
    if (Number.isFinite(headX) && Number.isFinite(headY)) {
      const last = pts[pts.length - 1];
      if (!last || Math.hypot(last.x - headX, last.y - headY) > 1.5) {
        pts.push({ x: headX, y: headY });
      }
    }
    if (pts.length < 2) return;

    const prevCap = ctx.lineCap;
    const prevJoin = ctx.lineJoin;
    const prevAlpha = ctx.globalAlpha;
    const sa = state.activeSpellAlpha;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const n = pts.length;
    for (let i = 1; i < n; i++) {
      const p0 = pts[i - 1];
      const p1 = pts[i];
      // Skip teleport jumps
      if (Math.hypot(p1.x - p0.x, p1.y - p0.y) > 180) continue;
      const t = i / (n - 1);
      const w = Math.max(0.8, maxW * t * t);

      ctx.globalAlpha = clamp(t * 0.55 * sa, 0, 1);
      ctx.strokeStyle = outerColor;
      ctx.lineWidth = w * 1.9;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();

      ctx.globalAlpha = clamp(t * 0.9 * sa, 0, 1);
      ctx.strokeStyle = innerColor;
      ctx.lineWidth = w * 0.78;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }

    ctx.globalAlpha = prevAlpha;
    ctx.lineCap = prevCap;
    ctx.lineJoin = prevJoin;
  }

  // ---------------------------------------------------------------------------
  // 1. init & resize
  // ---------------------------------------------------------------------------
  function init(viewW, viewH) {
    state.viewW = Math.max(1, Math.round(viewW || 1280));
    state.viewH = Math.max(1, Math.round(viewH || 720));

    state.lightW = Math.max(64, Math.ceil(state.viewW * LIGHT_SCALE));
    state.lightH = Math.max(64, Math.ceil(state.viewH * LIGHT_SCALE));
    state.lightCanvas = createOffscreen(state.lightW, state.lightH);
    state.lightCtx = state.lightCanvas.getContext('2d');

    ensureTintSize(256, 256);
    buildPrebakedStamps();
    initForegroundMotes();
    initCornerFoliage();
    state.initialized = true;
  }

  function resize(viewW, viewH) {
    if (!state.initialized) {
      init(viewW, viewH);
      return;
    }
    state.viewW = Math.max(1, Math.round(viewW || state.viewW));
    state.viewH = Math.max(1, Math.round(viewH || state.viewH));
    const lw = Math.max(64, Math.ceil(state.viewW * LIGHT_SCALE));
    const lh = Math.max(64, Math.ceil(state.viewH * LIGHT_SCALE));
    if (lw !== state.lightW || lh !== state.lightH) {
      state.lightW = lw;
      state.lightH = lh;
      state.lightCanvas.width = lw;
      state.lightCanvas.height = lh;
      state.lightCtx = state.lightCanvas.getContext('2d');
    }
  }

  // ---------------------------------------------------------------------------
  // 2. drawMeadow (Screen Space 0..viewW, 0..viewH)
  // Supports 4 unique biomes: 'meadow' | 'autumn' | 'crystal' | 'frost'
  // ---------------------------------------------------------------------------
  function drawMeadow(ctx, bgImg, camX, camY, viewW, viewH, time, dayProgress, biomeStyle = 'meadow') {
    ensureInit(viewW, viewH);
    const t = Number.isFinite(time) ? time : 0;
    const biome = normalizeBiome(biomeStyle);
    const day = sampleDayState(dayProgress, false, biome);
    const worldLeft = camX - viewW * 0.5;
    const worldTop = camY - viewH * 0.5;

    ctx.save();

    // 2A. Seamlessly tiled painted biome texture (cached at target size to skip per-frame resampling)
    if (isImageReady(bgImg)) {
      const tileScale = 0.70;
      const tileW = Math.max(280, Math.round(bgImg.naturalWidth * tileScale));
      const tileH = Math.max(280, Math.round(bgImg.naturalHeight * tileScale));
      let drawSrc = bgImg;
      if (typeof document !== 'undefined') {
        const key = `${biome}:${bgImg.naturalWidth}x${bgImg.naturalHeight}:${tileW}x${tileH}`;
        let cached = state.groundTileCache && state.groundTileCache.get(key);
        if (!cached || cached.srcImg !== bgImg) {
          const tc = createOffscreen(tileW, tileH);
          const tctx = tc.getContext('2d');
          tctx.imageSmoothingEnabled = true;
          tctx.imageSmoothingQuality = 'high';
          tctx.drawImage(bgImg, 0, 0, tileW, tileH);
          cached = { canvas: tc, srcImg: bgImg };
          if (!state.groundTileCache) state.groundTileCache = new Map();
          if (state.groundTileCache.size >= 8) state.groundTileCache.delete(state.groundTileCache.keys().next().value);
          state.groundTileCache.set(key, cached);
        }
        drawSrc = cached.canvas;
      }
      const startX = -mod(worldLeft, tileW);
      const startY = -mod(worldTop, tileH);

      for (let y = startY; y < viewH; y += tileH) {
        for (let x = startX; x < viewW; x += tileW) {
          ctx.drawImage(drawSrc, Math.floor(x), Math.floor(y), tileW + 1, tileH + 1);
        }
      }
      // Subtle readability veil: gently softens ground micro-contrast (~15%) so sprites & shots pop cleanly
      if (biome === 'autumn') {
        ctx.fillStyle = 'rgba(28, 18, 10, 0.17)';
        ctx.fillRect(0, 0, viewW, viewH);
      } else if (biome === 'frost') {
        ctx.fillStyle = 'rgba(22, 42, 74, 0.18)';
        ctx.fillRect(0, 0, viewW, viewH);
      } else if (biome === 'meadow') {
        ctx.fillStyle = 'rgba(14, 30, 18, 0.09)';
        ctx.fillRect(0, 0, viewW, viewH);
      }
    } else {
      // Rich multi-tone biome fallback while image loads
      const g = ctx.createLinearGradient(0, 0, viewW * 0.35, viewH);
      let patchLight = 'rgba(136, 198, 92, 0.14)';
      let patchDark = 'rgba(26, 62, 40, 0.14)';
      if (biome === 'autumn') {
        g.addColorStop(0, '#8d532a');
        g.addColorStop(0.5, '#723f21');
        g.addColorStop(1, '#502a18');
        patchLight = 'rgba(232, 154, 58, 0.16)';
        patchDark = 'rgba(66, 26, 16, 0.18)';
      } else if (biome === 'crystal') {
        g.addColorStop(0, '#1e424e');
        g.addColorStop(0.5, '#15313f');
        g.addColorStop(1, '#0d202d');
        patchLight = 'rgba(72, 224, 218, 0.12)';
        patchDark = 'rgba(8, 18, 30, 0.22)';
      } else if (biome === 'frost') {
        g.addColorStop(0, '#bcd8ee');
        g.addColorStop(0.5, '#99bddb');
        g.addColorStop(1, '#789ec2');
        patchLight = 'rgba(236, 248, 255, 0.22)';
        patchDark = 'rgba(86, 122, 168, 0.14)';
      } else if (biome === 'sky') {
        g.addColorStop(0, '#362d68');
        g.addColorStop(0.5, '#2b2458');
        g.addColorStop(1, '#1d1842');
        patchLight = 'rgba(255, 224, 148, 0.16)';
        patchDark = 'rgba(18, 14, 48, 0.22)';
      } else {
        g.addColorStop(0, '#5a944a');
        g.addColorStop(0.5, '#467e42');
        g.addColorStop(1, '#346438');
      }
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, viewW, viewH);

      // Soft painterly rolling terrain patches
      const pCell = 320;
      const minPx = Math.floor(worldLeft / pCell) - 1;
      const maxPx = Math.floor((worldLeft + viewW) / pCell) + 1;
      const minPy = Math.floor(worldTop / pCell) - 1;
      const maxPy = Math.floor((worldTop + viewH) / pCell) + 1;
      for (let py = minPy; py <= maxPy; py++) {
        for (let px = minPx; px <= maxPx; px++) {
          const h = hash2(px, py);
          const wx = (px + 0.5 + (h - 0.5) * 0.5) * pCell;
          const wy = (py + 0.5 + (hash2(px + 9, py - 5) - 0.5) * 0.5) * pCell;
          const sx = wx - worldLeft;
          const sy = wy - worldTop;
          const rad = 110 + h * 90;
          ctx.fillStyle = h > 0.5 ? patchLight : patchDark;
          ctx.beginPath();
          ctx.ellipse(sx, sy, rad, rad * 0.72, h * Math.PI, 0, TAU);
          ctx.fill();
        }
      }
    }

    // Subtle biome ground sheen
    if (biome === 'autumn') {
      ctx.fillStyle = 'rgba(255, 162, 64, 0.045)';
      ctx.fillRect(0, 0, viewW, viewH);
    } else if (biome === 'crystal') {
      ctx.fillStyle = 'rgba(42, 198, 212, 0.05)';
      ctx.fillRect(0, 0, viewW, viewH);
    }

    // 2B. Drifting Studio Ghibli cloud / canopy / cavern shadows & dappled pools
    const cloudCell = biome === 'crystal' ? 580 : 540;
    const windSpeedX = biome === 'crystal' ? 6.5 : biome === 'frost' ? 14 : 18;
    const windSpeedY = biome === 'crystal' ? 2.5 : biome === 'frost' ? 5.5 : 7.5;
    const windX = t * windSpeedX;
    const windY = t * windSpeedY;
    const cMinX = Math.floor((worldLeft - windX) / cloudCell) - 1;
    const cMaxX = Math.floor((worldLeft + viewW - windX) / cloudCell) + 1;
    const cMinY = Math.floor((worldTop - windY) / cloudCell) - 1;
    const cMaxY = Math.floor((worldTop + viewH - windY) / cloudCell) + 1;

    if (day.cloudAlpha > 0.01 && state.cloudStamp) {
      for (let cy = cMinY; cy <= cMaxY; cy++) {
        for (let cx = cMinX; cx <= cMaxX; cx++) {
          const h = hash2(cx * 3 + 17, cy * 5 - 11);
          if (h < 0.34) continue;
          const h2 = hash2(cx * 7 - 3, cy * 2 + 19);
          const h3 = hash2(cx * 11 + 5, cy * 13 + 1);
          const wx = (cx + h2) * cloudCell + windX;
          const wy = (cy + h3) * cloudCell + windY;
          const sx = wx - worldLeft;
          const sy = wy - worldTop;
          const cw = 320 + h * 260;
          const ch = cw * (0.56 + h2 * 0.14);

          if (sx + cw * 0.6 < 0 || sx - cw * 0.6 > viewW || sy + ch * 0.6 < 0 || sy - ch * 0.6 > viewH) {
            continue;
          }

          if (h > 0.78 && day.sunPoolAlpha > 0.01 && state.sunPoolStamp) {
            // Warm drifting sunlit patch
            ctx.globalCompositeOperation = 'lighter';
            ctx.globalAlpha = day.sunPoolAlpha * (0.75 + 0.25 * Math.sin(t * 0.45 + h * 10));
            ctx.drawImage(state.sunPoolStamp, sx - cw * 0.48, sy - ch * 0.48, cw * 0.96, ch * 0.96);
            ctx.globalCompositeOperation = 'source-over';
          } else {
            // Soft organic cloud / canopy / cavern shadow
            ctx.globalAlpha = day.cloudAlpha * (0.75 + h2 * 0.45);
            ctx.drawImage(state.cloudStamp, sx - cw * 0.5, sy - ch * 0.5, cw, ch);
          }
        }
      }
      ctx.globalAlpha = 1;
    }

    // 2C. Biome-specific living ground micro-details (World Space)
    if (biome === 'meadow' || biome === 'autumn') {
      // Living Wind-Swaying Painterly Grass Tufts (lush green in meadow, copper-gold in autumn)
      const grassCell = 132;
      const gMinX = Math.floor(worldLeft / grassCell) - 1;
      const gMaxX = Math.floor((worldLeft + viewW) / grassCell) + 1;
      const gMinY = Math.floor(worldTop / grassCell) - 1;
      const gMaxY = Math.floor((worldTop + viewH) / grassCell) + 1;

      const grassStrokeA = rgbStr(day.grassA, 0.52);
      const grassStrokeB = rgbStr(day.grassB, 0.46);
      ctx.lineCap = 'round';

      for (let gy = gMinY; gy <= gMaxY; gy++) {
        for (let gx = gMinX; gx <= gMaxX; gx++) {
          const h = hash2(gx + 101, gy - 73);
          if (h < 0.46) continue;

          const hx = hash2(gx * 13 + 7, gy * 17 - 3);
          const hy = hash2(gx * 19 - 5, gy * 23 + 11);
          const wx = (gx + 0.12 + hx * 0.76) * grassCell;
          const wy = (gy + 0.12 + hy * 0.76) * grassCell;
          const sx = wx - worldLeft;
          const sy = wy - worldTop;

          if (sx < -24 || sx > viewW + 24 || sy < -24 || sy > viewH + 24) continue;

          // Travelling Ghibli meadow wind wave
          const gust = Math.sin(t * 2.15 + wx * 0.0075 + wy * 0.0042) * 5.2
            + Math.sin(t * 0.85 + wx * 0.003 - wy * 0.005) * 2.4;

          const blades = h > 0.78 ? 4 : 3;
          const baseH = 9 + (h - 0.46) * 14;

          ctx.strokeStyle = h > 0.72 ? grassStrokeB : grassStrokeA;
          ctx.lineWidth = 1.65;
          ctx.beginPath();
          for (let b = 0; b < blades; b++) {
            const frac = (b / (blades - 1)) - 0.5; // -0.5..0.5
            const bx = sx + frac * 11;
            const bh = baseH * (1 - Math.abs(frac) * 0.32);
            const lean = frac * 7.5 + gust * (0.75 + 0.35 * b / blades);
            ctx.moveTo(bx, sy);
            ctx.quadraticCurveTo(bx + lean * 0.42, sy - bh * 0.55, bx + lean, sy - bh);
          }
          ctx.stroke();

          // Occasional tiny pastel wildflower speck (meadow) or golden berry/leaf speck (autumn)
          if (h > 0.89) {
            const tipX = sx + gust * 0.88;
            const tipY = sy - baseH - 1;
            if (biome === 'autumn') {
              ctx.fillStyle = hx > 0.5
                ? 'rgba(255, 198, 78, 0.76)'
                : 'rgba(226, 88, 48, 0.72)';
            } else {
              ctx.fillStyle = hx > 0.5
                ? 'rgba(255, 250, 212, 0.78)'
                : 'rgba(255, 224, 240, 0.72)';
            }
            ctx.beginPath();
            ctx.arc(tipX, tipY, 2.0, 0, TAU);
            ctx.fill();
          }
        }
      }

      // Autumn-only: small ground-level leaf gusts swirling briefly across the woodland floor
      if (biome === 'autumn') {
        const eddyCell = 290;
        const eMinX = Math.floor(worldLeft / eddyCell) - 1;
        const eMaxX = Math.floor((worldLeft + viewW) / eddyCell) + 1;
        const eMinY = Math.floor(worldTop / eddyCell) - 1;
        const eMaxY = Math.floor((worldTop + viewH) / eddyCell) + 1;

        for (let ey = eMinY; ey <= eMaxY; ey++) {
          for (let ex = eMinX; ex <= eMaxX; ex++) {
            const h = hash2(ex * 29 + 7, ey * 31 - 13);
            if (h < 0.52) continue;
            const cycle = (t * (0.28 + (h - 0.5) * 0.3) + h * 7.3) % 1;
            const lift = Math.sin(cycle * Math.PI);
            if (lift < 0.08) continue;

            const baseWx = (ex + 0.2 + hash2(ex + 3, ey * 5) * 0.6) * eddyCell;
            const baseWy = (ey + 0.2 + hash2(ex * 7, ey - 9) * 0.6) * eddyCell;
            const sx = baseWx - worldLeft + cycle * 64;
            const sy = baseWy - worldTop + Math.sin(cycle * TAU) * 14 - lift * 12;

            if (sx < -40 || sx > viewW + 40 || sy < -40 || sy > viewH + 40) continue;

            for (let k = 0; k < 3; k++) {
              const ang = t * 3.4 + h * 15 + k * 2.1;
              const lx = sx + Math.cos(ang) * (10 + k * 6);
              const ly = sy + Math.sin(ang * 1.2) * (5 + k * 3);
              ctx.save();
              ctx.translate(lx, ly);
              ctx.rotate(ang * 1.4);
              ctx.globalAlpha = lift * 0.68;
              ctx.fillStyle = AUTUMN_LEAF_COLORS[(Math.abs(ex * 3 + ey * 5 + k)) % AUTUMN_LEAF_COLORS.length];
              ctx.beginPath();
              ctx.ellipse(0, 0, 4.4, 2.2, 0, 0, TAU);
              ctx.fill();
              ctx.restore();
            }
          }
        }
      }
    } else if (biome === 'crystal') {
      // Crystal Cavern: shimmering crystal reflections in shallow cave puddles + turquoise floor glints
      const pudCell = 340;
      const pMinX = Math.floor(worldLeft / pudCell) - 1;
      const pMaxX = Math.floor((worldLeft + viewW) / pudCell) + 1;
      const pMinY = Math.floor(worldTop / pudCell) - 1;
      const pMaxY = Math.floor((worldTop + viewH) / pudCell) + 1;

      for (let py = pMinY; py <= pMaxY; py++) {
        for (let px = pMinX; px <= pMaxX; px++) {
          const h = hash2(px * 19 + 11, py * 23 - 7);
          if (h < 0.56) continue;

          const hx = hash2(px * 31 + 5, py * 13 + 3);
          const hy = hash2(px * 17 - 9, py * 29 + 1);
          const wx = (px + 0.18 + hx * 0.64) * pudCell;
          const wy = (py + 0.18 + hy * 0.64) * pudCell;
          const sx = wx - worldLeft;
          const sy = wy - worldTop;
          const rx = 34 + (h - 0.56) * 86;
          const ry = rx * (0.48 + hx * 0.18);

          if (sx + rx < -10 || sx - rx > viewW + 10 || sy + ry < -10 || sy - ry > viewH + 10) continue;

          // Translucent reflective cavern puddle
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate((hx - 0.5) * 0.6);

          ctx.fillStyle = 'rgba(12, 46, 62, 0.34)';
          ctx.beginPath();
          ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
          ctx.fill();

          ctx.strokeStyle = 'rgba(116, 248, 242, 0.22)';
          ctx.lineWidth = 1.25;
          ctx.stroke();

          // Shimmering reflected crystal facets inside puddle
          ctx.globalCompositeOperation = 'lighter';
          const shimmer = 0.45 + 0.55 * Math.sin(t * 2.1 + h * 18);
          for (let c = 0; c < 3; c++) {
            const cxOff = (c - 1) * rx * 0.34;
            const cyOff = Math.sin(h * 11 + c * 2.3) * ry * 0.28;
            const cw = 5.5 + c * 2.2;
            const ch = (9 + (c % 2) * 5) * (0.85 + 0.15 * Math.sin(t * 3 + c));
            ctx.fillStyle = c === 1
              ? `rgba(120, 252, 255, ${(0.22 * shimmer).toFixed(3)})`
              : `rgba(112, 232, 210, ${(0.16 * shimmer).toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(cxOff, cyOff - ch);
            ctx.lineTo(cxOff + cw, cyOff);
            ctx.lineTo(cxOff, cyOff + ch * 0.72);
            ctx.lineTo(cxOff - cw, cyOff);
            ctx.closePath();
            ctx.fill();
          }

          // Gentle cavern water drip ripple
          const rp = (t * 0.32 + h * 4.7) % 1;
          ctx.strokeStyle = `rgba(176, 252, 255, ${(Math.sin(rp * Math.PI) * 0.32).toFixed(3)})`;
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.ellipse(rx * 0.12, -ry * 0.08, 4 + rp * rx * 0.52, (4 + rp * rx * 0.52) * 0.5, 0, 0, TAU);
          ctx.stroke();
          ctx.restore();
        }
      }

      // Subtle turquoise mineral sparkle glints across the cavern floor
      const glintCell = 155;
      const gMinX = Math.floor(worldLeft / glintCell) - 1;
      const gMaxX = Math.floor((worldLeft + viewW) / glintCell) + 1;
      const gMinY = Math.floor(worldTop / glintCell) - 1;
      const gMaxY = Math.floor((worldTop + viewH) / glintCell) + 1;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let gy = gMinY; gy <= gMaxY; gy++) {
        for (let gx = gMinX; gx <= gMaxX; gx++) {
          const h = hash2(gx * 41 + 3, gy * 37 - 11);
          if (h < 0.68) continue;
          const tw = Math.pow(Math.max(0, Math.sin(t * (1.6 + h * 1.8) + h * 25)), 4);
          if (tw < 0.08) continue;
          const wx = (gx + hash2(gx + 9, gy - 2)) * glintCell;
          const wy = (gy + hash2(gx - 4, gy + 13)) * glintCell;
          const sx = wx - worldLeft;
          const sy = wy - worldTop;
          if (sx < -16 || sx > viewW + 16 || sy < -16 || sy > viewH + 16) continue;
          drawSparkle4(
            ctx,
            sx,
            sy,
            3.2 + tw * 3.8,
            t * 0.6 + h * 6,
            h > 0.86 ? '#d4b8ff' : '#8efbff',
            tw * 0.65
          );
        }
      }
      ctx.restore();
    } else if (biome === 'frost') {
      // Frost Summit: delicate shimmering frost glints (world-space twinkling snow stars) + wind snow wisps
      const glintCell = 108;
      const gMinX = Math.floor(worldLeft / glintCell) - 1;
      const gMaxX = Math.floor((worldLeft + viewW) / glintCell) + 1;
      const gMinY = Math.floor(worldTop / glintCell) - 1;
      const gMaxY = Math.floor((worldTop + viewH) / glintCell) + 1;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let gy = gMinY; gy <= gMaxY; gy++) {
        for (let gx = gMinX; gx <= gMaxX; gx++) {
          const h = hash2(gx * 53 + 17, gy * 47 - 29);
          if (h < 0.56) continue;

          // Angle-dependent snow sparkle (twinkles delicately as time or camera glides)
          const camSpark = (camX * 0.008 + camY * 0.006) * (0.5 + h);
          const tw = Math.pow(Math.max(0, Math.sin(t * (2.0 + h * 2.4) + h * 31 + camSpark)), 5);
          if (tw < 0.07) continue;

          const wx = (gx + 0.1 + hash2(gx * 7 + 3, gy * 11) * 0.8) * glintCell;
          const wy = (gy + 0.1 + hash2(gx * 13, gy * 17 - 5) * 0.8) * glintCell;
          const sx = wx - worldLeft;
          const sy = wy - worldTop;
          if (sx < -16 || sx > viewW + 16 || sy < -16 || sy > viewH + 16) continue;

          const col = h > 0.86 ? '#b8f6ff' : h > 0.72 ? '#ffffff' : '#d8eeff';
          drawSparkle4(ctx, sx, sy, 2.8 + tw * 4.4, h * Math.PI + t * 0.4, col, tw * 0.82);
        }
      }

      // Soft wind-blown snowdrift streaks skimming across the snow
      const wispCell = 360;
      const wOffX = t * 44;
      const wOffY = t * 10;
      const wMinX = Math.floor((worldLeft - wOffX) / wispCell) - 1;
      const wMaxX = Math.floor((worldLeft + viewW - wOffX) / wispCell) + 1;
      const wMinY = Math.floor((worldTop - wOffY) / wispCell) - 1;
      const wMaxY = Math.floor((worldTop + viewH - wOffY) / wispCell) + 1;
      ctx.lineCap = 'round';
      for (let wyi = wMinY; wyi <= wMaxY; wyi++) {
        for (let wxi = wMinX; wxi <= wMaxX; wxi++) {
          const h = hash2(wxi * 23 + 5, wyi * 19 - 3);
          if (h < 0.62) continue;
          const wx = (wxi + h) * wispCell + wOffX;
          const wy = (wyi + hash2(wxi - 7, wyi + 11)) * wispCell + wOffY;
          const sx = wx - worldLeft;
          const sy = wy - worldTop;
          if (sx < -120 || sx > viewW + 120 || sy < -40 || sy > viewH + 40) continue;
          const len = 68 + h * 74;
          const a = (0.08 + 0.08 * Math.sin(t * 1.4 + h * 10));
          ctx.strokeStyle = `rgba(232, 248, 255, ${a.toFixed(3)})`;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(sx - len * 0.5, sy);
          ctx.quadraticCurveTo(sx, sy - 7 * Math.sin(t + h * 9), sx + len * 0.5, sy + 5);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // 3. drawSpriteEntity (World Space, x/y = feet/ground contact)
  // ---------------------------------------------------------------------------
  function drawSpriteEntity(ctx, img, x, y, drawW, drawH, opts) {
    ensureInit();
    const o = opts || {};
    const facing = o.facing !== undefined ? (o.facing < 0 ? -1 : 1) : 1;
    const facingScale = o.facingScale !== undefined ? o.facingScale : facing;
    const srcRect = o.srcRect || null;
    const hopY = o.hopY || 0;
    const scaleX = o.scaleX !== undefined ? o.scaleX : 1;
    const scaleY = o.scaleY !== undefined ? o.scaleY : 1;
    const tilt = o.tilt || 0;
    const flash = clamp(o.flash || 0, 0, 1);
    const shadowRadius = o.shadowRadius !== undefined ? o.shadowRadius : 24;
    const shadowAlpha = o.shadowAlpha !== undefined ? o.shadowAlpha : 0.35;
    const glowColor = o.glowColor || null;
    const glowRadius = o.glowRadius || 0;
    const alpha = o.alpha !== undefined ? clamp(o.alpha, 0, 1) : 1;
    const wingFlap = o.wingFlap || 0;
    const time = o.time || 0;
    const anchorY = o.anchorY !== undefined ? o.anchorY : 0.78;

    if (alpha <= 0.005) return;

    ctx.save();

    // 3A. Soft elliptical ground contact shadow (narrows & softens as hopY rises)
    if (shadowRadius > 0 && shadowAlpha > 0 && state.shadowStamp) {
      const airFactor = clamp(1 - Math.max(0, hopY) / 145, 0.42, 1);
      const rx = shadowRadius * airFactor * Math.abs(scaleX);
      const ry = shadowRadius * 0.42 * airFactor;
      ctx.globalAlpha = shadowAlpha * airFactor * alpha;
      ctx.drawImage(state.shadowStamp, x - rx, y - ry * 0.72, rx * 2, ry * 2);
      ctx.globalAlpha = 1;
    }

    // 3B. Optional soft additive aura/glow behind entity
    if (glowColor && glowRadius > 0) {
      const pulse = 0.88 + 0.12 * Math.sin(time * 4.2 + x * 0.02);
      const gy = y - hopY - drawH * (anchorY - 0.48);
      drawSoftGlow(ctx, x, gy, glowRadius * pulse, glowColor, 0.44 * alpha, 'lighter');
    }

    // 3C. Entity transform (facing, squash & stretch, tilt, organic wing flap)
    let flapSX = 1;
    let flapSY = 1;
    let flapTilt = 0;
    let flapLift = 0;
    if (wingFlap > 0) {
      const wf = Math.sin(time * 13.5 + x * 0.03);
      flapSX = 1 + wf * 0.065 * wingFlap;
      flapSY = 1 - wf * 0.055 * wingFlap;
      flapTilt = Math.sin(time * 6.75 + y * 0.02) * 0.045 * wingFlap;
      flapLift = Math.cos(time * 13.5 + x * 0.03) * 2.8 * wingFlap;
    }

    ctx.translate(x, y - hopY - flapLift);
    if (tilt !== 0 || flapTilt !== 0) ctx.rotate(tilt + flapTilt);
    ctx.scale(facingScale * scaleX * flapSX, scaleY * flapSY);

    const dx = -drawW * 0.5;
    const dy = -drawH * anchorY;

    if (isImageReady(img)) {
      ctx.globalAlpha = alpha;
      if (srcRect) {
        ctx.drawImage(img, srcRect.sx, srcRect.sy, srcRect.sw, srcRect.sh, dx, dy, drawW, drawH);
      } else {
        ctx.drawImage(img, dx, dy, drawW, drawH);
      }

      // 3D. Exact PNG silhouette hit-flash using offscreen tintCanvas (source-in)
      if (flash > 0.01) {
        const cw = Math.max(8, Math.ceil(drawW));
        const ch = Math.max(8, Math.ceil(drawH));
        ensureTintSize(cw, ch);
        const tctx = state.tintCtx;

        tctx.globalCompositeOperation = 'source-over';
        tctx.clearRect(0, 0, cw, ch);
        if (srcRect) {
          tctx.drawImage(img, srcRect.sx, srcRect.sy, srcRect.sw, srcRect.sh, 0, 0, cw, ch);
        } else {
          tctx.drawImage(img, 0, 0, cw, ch);
        }
        tctx.globalCompositeOperation = 'source-in';
        tctx.fillStyle = o.flashColor || '#fffbe8';
        tctx.fillRect(0, 0, cw, ch);
        tctx.globalCompositeOperation = 'source-over';

        // Solid warm-white silhouette flash + subtle additive bloom
        ctx.globalAlpha = clamp(flash * 0.85, 0, 1) * alpha;
        ctx.drawImage(state.tintCanvas, 0, 0, cw, ch, dx, dy, drawW, drawH);

        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = clamp(flash * 0.42, 0, 1) * alpha;
        ctx.drawImage(state.tintCanvas, 0, 0, cw, ch, dx, dy, drawW, drawH);
        ctx.globalCompositeOperation = 'source-over';
      }
    } else {
      // Graceful fallback silhouette while sprite loads
      ctx.globalAlpha = alpha;
      const r = Math.min(drawW, drawH) * 0.34;
      const g = ctx.createRadialGradient(0, -r * 0.9, r * 0.15, 0, -r * 0.8, r);
      g.addColorStop(0, flash > 0.1 ? '#ffffff' : (glowColor || '#ffe29c'));
      g.addColorStop(1, 'rgba(255,220,140,0.18)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, -r * 0.85, r, 0, TAU);
      ctx.fill();
    }

    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // 4. drawProp (World Space — living props with micro-animations)
  // ---------------------------------------------------------------------------
  const PROP_SPECS = {
    // Original 7 props (100% preserved)
    mushrooms:          { key: 'prop_mushrooms',         w: 84,  h: 84,  anchorY: 0.84, shadowR: 28 },
    runestone:          { key: 'prop_runestone',         w: 108, h: 118, anchorY: 0.86, shadowR: 34 },
    lantern_stump:      { key: 'prop_lantern_stump',     w: 108, h: 89,  anchorY: 0.84, shadowR: 32 },
    fern:               { key: 'prop_fern',              w: 76,  h: 68,  anchorY: 0.85, shadowR: 22 },
    pond:               { key: 'prop_pond',              w: 196, h: 136, anchorY: 0.50, shadowR: 0  },
    tree:               { key: 'prop_tree',              w: 220, h: 244, anchorY: 0.88, shadowR: 66 },
    chest:              { key: 'prop_chest',             w: 68,  h: 64,  anchorY: 0.82, shadowR: 24 },

    // Autumn Biome Props
    autumn_tree:        { key: 'prop_autumn_tree',       w: 226, h: 240, anchorY: 0.87, shadowR: 66, fitAspect: true },
    autumn_stump:       { key: 'prop_autumn_stump',      w: 118, h: 93,  anchorY: 0.84, shadowR: 34, fitAspect: true, lanternNX: 0.8211, lanternNY: 0.3334 },
    autumn_mushrooms:   { key: 'prop_autumn_mushrooms',  w: 96,  h: 81,  anchorY: 0.84, shadowR: 28, fitAspect: true },
    autumn_shrine:      { key: 'prop_autumn_shrine',     w: 96,  h: 126, anchorY: 0.87, shadowR: 34, fitAspect: true },

    // Crystal Cavern Props
    crystal_cluster:    { key: 'prop_crystal_cluster',   w: 124, h: 132, anchorY: 0.84, shadowR: 40, fitAspect: true },
    crystal_stalagmite: { key: 'prop_crystal_stalagmite',w: 105, h: 134, anchorY: 0.86, shadowR: 36, fitAspect: true },
    crystal_pool:       { key: 'prop_crystal_pool',      w: 190, h: 133, anchorY: 0.56, shadowR: 0,  fitAspect: true },
    crystal_mushrooms:  { key: 'prop_crystal_mushrooms', w: 100, h: 97,  anchorY: 0.84, shadowR: 30, fitAspect: true },

    // Frost Summit Props
    frost_pine:         { key: 'prop_frost_pine',        w: 173, h: 250, anchorY: 0.89, shadowR: 54, fitAspect: true },
    frost_crystal:      { key: 'prop_frost_crystal',     w: 120, h: 128, anchorY: 0.85, shadowR: 38, fitAspect: true },
    frost_lantern:      { key: 'prop_frost_lantern',     w: 97,  h: 129, anchorY: 0.88, shadowR: 30, fitAspect: true, lanternNX: 0.7121, lanternNY: 0.3915 },
    frost_pond:         { key: 'prop_frost_pond',        w: 196, h: 119, anchorY: 0.54, shadowR: 0,  fitAspect: true },

    // Sky Citadel Props
    sky_tree:           { key: 'prop_sky_tree',          w: 215, h: 242, anchorY: 0.88, shadowR: 62, fitAspect: true },
    sky_pillar:         { key: 'prop_sky_pillar',        w: 108, h: 148, anchorY: 0.88, shadowR: 34, fitAspect: true },
    sky_pool:           { key: 'prop_sky_pool',          w: 196, h: 132, anchorY: 0.54, shadowR: 0,  fitAspect: true },
    sky_blossoms:       { key: 'prop_sky_blossoms',      w: 94,  h: 82,  anchorY: 0.84, shadowR: 26, fitAspect: true },

    // Encounters / NPCs
    badger_merchant:    { key: 'npc_badger_merchant',    w: 121, h: 134, anchorY: 0.88, shadowR: 40, fitAspect: true },
    pact_altar:         { key: 'prop_pact_altar',        w: 100, h: 161, anchorY: 0.88, shadowR: 38, fitAspect: true, orbNX: 0.4764, orbNY: 0.1461 }
  };

  function drawFallbackProp(ctx, type, w, h, anchorY) {
    const cy = -h * (anchorY - 0.5);
    ctx.save();
    if (type === 'pond' || type === 'crystal_pool' || type === 'frost_pond' || type === 'sky_pool') {
      const g = ctx.createRadialGradient(-w * 0.1, -h * 0.05, 8, 0, 0, w * 0.48);
      if (type === 'frost_pond') {
        g.addColorStop(0, '#eefaff');
        g.addColorStop(0.65, '#9ed4f0');
        g.addColorStop(1, 'rgba(120, 165, 205, 0.25)');
      } else if (type === 'crystal_pool') {
        g.addColorStop(0, '#7cfff6');
        g.addColorStop(0.65, '#1d8ea8');
        g.addColorStop(1, 'rgba(18, 52, 68, 0.25)');
      } else {
        g.addColorStop(0, '#8ef0ff');
        g.addColorStop(0.65, '#3b9fc2');
        g.addColorStop(1, 'rgba(34, 92, 108, 0.2)');
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, w * 0.46, h * 0.40, 0, 0, TAU);
      ctx.fill();
    } else if (type === 'tree' || type === 'autumn_tree') {
      ctx.fillStyle = '#5a3a26';
      ctx.fillRect(-w * 0.08, -h * 0.32, w * 0.16, h * 0.34);
      ctx.fillStyle = type === 'autumn_tree' ? '#d45a28' : '#2d6e47';
      ctx.beginPath();
      ctx.arc(0, -h * 0.52, w * 0.34, 0, TAU);
      ctx.fill();
    } else if (type === 'frost_pine') {
      ctx.fillStyle = '#5c4132';
      ctx.fillRect(-w * 0.08, -h * 0.22, w * 0.16, h * 0.24);
      ctx.fillStyle = '#3c7a6e';
      ctx.beginPath();
      ctx.moveTo(0, -h * 0.88);
      ctx.lineTo(w * 0.36, -h * 0.2);
      ctx.lineTo(-w * 0.36, -h * 0.2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#e8f6ff';
      ctx.beginPath();
      ctx.moveTo(0, -h * 0.88);
      ctx.lineTo(w * 0.18, -h * 0.58);
      ctx.lineTo(-w * 0.18, -h * 0.58);
      ctx.closePath();
      ctx.fill();
    } else if (type === 'mushrooms' || type === 'crystal_mushrooms' || type === 'autumn_mushrooms') {
      ctx.fillStyle = type === 'autumn_mushrooms' ? '#e89d34' : '#4de8f0';
      ctx.beginPath();
      ctx.arc(-8, cy - 4, 15, Math.PI, 0);
      ctx.arc(12, cy + 4, 11, Math.PI, 0);
      ctx.fill();
    } else if (type === 'crystal_cluster' || type === 'frost_crystal' || type === 'crystal_stalagmite') {
      ctx.fillStyle = type === 'crystal_stalagmite' ? '#546874' : type === 'frost_crystal' ? '#8ce4ff' : '#3ee8e6';
      ctx.beginPath();
      ctx.moveTo(0, -h * 0.85);
      ctx.lineTo(w * 0.26, -h * 0.25);
      ctx.lineTo(w * 0.18, 0);
      ctx.lineTo(-w * 0.18, 0);
      ctx.lineTo(-w * 0.26, -h * 0.25);
      ctx.closePath();
      ctx.fill();
    } else if (type === 'autumn_shrine' || type === 'pact_altar') {
      ctx.fillStyle = type === 'pact_altar' ? '#6d6978' : '#7b786a';
      ctx.fillRect(-w * 0.26, -h * 0.72, w * 0.52, h * 0.72);
      ctx.fillStyle = type === 'pact_altar' ? '#7cd4ff' : '#ffbf54';
      ctx.beginPath();
      ctx.arc(0, type === 'pact_altar' ? -h * 0.76 : -h * 0.45, w * 0.16, 0, TAU);
      ctx.fill();
    } else if (type === 'badger_merchant') {
      ctx.fillStyle = '#3a6e4c';
      ctx.beginPath();
      ctx.ellipse(0, cy + 4, w * 0.30, h * 0.34, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#e8e4dc';
      ctx.beginPath();
      ctx.arc(0, cy - h * 0.22, w * 0.20, 0, TAU);
      ctx.fill();
    } else if (type === 'autumn_stump' || type === 'frost_lantern') {
      ctx.fillStyle = '#6c482d';
      ctx.fillRect(-w * 0.14, -h * 0.65, w * 0.28, h * 0.65);
      ctx.fillStyle = '#ffd266';
      ctx.beginPath();
      ctx.arc(w * 0.26, -h * 0.48, 8, 0, TAU);
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(120, 165, 130, 0.6)';
      ctx.beginPath();
      ctx.arc(0, cy, Math.min(w, h) * 0.28, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawProp(ctx, assets, prop, time) {
    ensureInit();
    if (!prop) return;
    const type = prop.type || 'fern';
    const spec = PROP_SPECS[type] || PROP_SPECS.fern;
    const x = prop.x || 0;
    const y = prop.y || 0;
    const s = prop.scale !== undefined ? prop.scale : 1;
    const seed = prop.seed !== undefined ? prop.seed : (x * 0.013 + y * 0.017);
    const t = Number.isFinite(time) ? time : 0;
    const propAlpha = prop.alpha !== undefined ? clamp(prop.alpha, 0, 1) : 1;
    const coverFlash = prop.coverFlash > 0 ? clamp(prop.coverFlash, 0, 1) : 0;
    const img = assets ? assets[spec.key] : null;
    let drawW = (prop.w || spec.w) * s;
    let drawH = (prop.h || spec.h) * s;
    if (spec.fitAspect && isImageReady(img) && !prop.w && !prop.h) {
      const natW = img.naturalWidth;
      const natH = img.naturalHeight;
      const scaleFit = Math.min(spec.w / natW, spec.h / natH);
      drawW = natW * scaleFit * s;
      drawH = natH * scaleFit * s;
    }

    ctx.save();
    ctx.globalAlpha = propAlpha;

    // Ground shadow
    if (spec.shadowR > 0 && state.shadowStamp) {
      const isTallTree = type === 'tree' || type === 'autumn_tree' || type === 'frost_pine';
      const rx = spec.shadowR * s;
      const ry = rx * (isTallTree ? 0.38 : 0.44);
      ctx.globalAlpha = (isTallTree ? 0.38 : 0.30) * propAlpha;
      ctx.drawImage(state.shadowStamp, x - rx, y - ry * 0.72, rx * 2, ry * 2);
      ctx.globalAlpha = propAlpha;
    }

    // Pre-sprite ground magic halos & encounter camp circles
    if (type === 'mushrooms' || type === 'crystal_mushrooms') {
      const pulse = 0.8 + 0.2 * Math.sin(t * 2.6 + seed);
      drawSoftGlow(ctx, x, y - 16 * s, (type === 'crystal_mushrooms' ? 54 : 46) * s * pulse, '#48f5ff', (type === 'crystal_mushrooms' ? 0.32 : 0.26) * propAlpha, 'lighter');
    } else if (type === 'autumn_mushrooms') {
      const pulse = 0.84 + 0.16 * Math.sin(t * 2.2 + seed);
      drawSoftGlow(ctx, x, y - 14 * s, 40 * s * pulse, '#ffbd4a', 0.20 * propAlpha, 'lighter');
    } else if (type === 'runestone' || type === 'autumn_shrine') {
      const pulse = 0.78 + 0.22 * Math.sin(t * 2.1 + seed);
      const isAutShrine = type === 'autumn_shrine';
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, 0.45);
      ctx.strokeStyle = isAutShrine
        ? `rgba(255, 184, 76, ${(0.28 * pulse * propAlpha).toFixed(3)})`
        : `rgba(255, 224, 128, ${(0.24 * pulse * propAlpha).toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 8]);
      ctx.beginPath();
      ctx.arc(0, 0, 44 * s, t * 0.25 + seed, t * 0.25 + seed + TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
      drawSoftGlow(ctx, x, y - 34 * s, 58 * s * pulse, isAutShrine ? '#ffaa3e' : '#ffd76a', (isAutShrine ? 0.28 : 0.24) * propAlpha, 'lighter');
    } else if (type === 'crystal_cluster') {
      const pulse = 0.80 + 0.20 * Math.sin(t * 2.4 + seed);
      drawSoftGlow(ctx, x, y - 38 * s, 72 * s * pulse, '#3cf6ee', 0.34 * propAlpha, 'lighter');
    } else if (type === 'crystal_stalagmite') {
      const pulse = 0.78 + 0.22 * Math.sin(t * 2.2 + seed);
      drawSoftGlow(ctx, x, y - 42 * s, 56 * s * pulse, '#38e8ff', 0.26 * propAlpha, 'lighter');
    } else if (type === 'frost_crystal') {
      const pulse = 0.80 + 0.20 * Math.sin(t * 2.5 + seed);
      drawSoftGlow(ctx, x, y - 42 * s, 68 * s * pulse, '#8aeaff', 0.30 * propAlpha, 'lighter');
    } else if (type === 'chest') {
      const pulse = 0.82 + 0.18 * Math.sin(t * 3.4 + seed);
      drawSoftGlow(ctx, x, y - 18 * s, (prop.opened ? 58 : 44) * s * pulse, '#ffda6b', (prop.opened ? 0.38 : 0.28) * propAlpha, 'lighter');
    } else if (type === 'badger_merchant') {
      // Cozy pulsing gold-and-emerald sanctuary camp circle beneath the Badger Alchemist
      const pulse = 0.82 + 0.18 * Math.sin(t * 2.4 + seed);
      drawSoftGlow(ctx, x, y - 6 * s, 96 * s * pulse, '#ffd666', 0.26 * propAlpha, 'lighter');
      drawSoftGlow(ctx, x, y - 10 * s, 74 * s * pulse, '#48e89e', 0.20 * propAlpha, 'lighter');
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, 0.48);
      ctx.globalCompositeOperation = 'lighter';
      // Warm emerald sanctuary floor wash
      const campGrad = ctx.createRadialGradient(0, 0, 12 * s, 0, 0, 76 * s);
      campGrad.addColorStop(0, `rgba(255, 224, 124, ${(0.20 * pulse * propAlpha).toFixed(3)})`);
      campGrad.addColorStop(0.62, `rgba(72, 228, 154, ${(0.14 * pulse * propAlpha).toFixed(3)})`);
      campGrad.addColorStop(1, 'rgba(72, 228, 154, 0)');
      ctx.fillStyle = campGrad;
      ctx.beginPath();
      ctx.arc(0, 0, 76 * s, 0, TAU);
      ctx.fill();
      // Outer golden camp filigree ring
      ctx.strokeStyle = `rgba(255, 220, 118, ${(0.48 * pulse * propAlpha).toFixed(3)})`;
      ctx.lineWidth = 2.4;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.arc(0, 0, 68 * s, t * 0.35 + seed, t * 0.35 + seed + TAU);
      ctx.stroke();
      // Inner emerald counter-rotating ring
      ctx.strokeStyle = `rgba(98, 248, 174, ${(0.40 * pulse * propAlpha).toFixed(3)})`;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 9]);
      ctx.beginPath();
      ctx.arc(0, 0, 56 * s, -t * 0.45 + seed, -t * 0.45 + seed + TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    } else if (type === 'pact_altar') {
      // Mystical pulsing violet-and-gold runic circle beneath the Pact Altar
      const pulse = 0.78 + 0.22 * Math.sin(t * 2.8 + seed);
      drawSoftGlow(ctx, x, y - 8 * s, 96 * s * pulse, '#a468ff', 0.32 * propAlpha, 'lighter');
      drawSoftGlow(ctx, x, y - 12 * s, 64 * s * pulse, '#ffd262', 0.20 * propAlpha, 'lighter');
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, 0.48);
      ctx.globalCompositeOperation = 'lighter';
      const altarGrad = ctx.createRadialGradient(0, 0, 10 * s, 0, 0, 78 * s);
      altarGrad.addColorStop(0, `rgba(176, 118, 255, ${(0.24 * pulse * propAlpha).toFixed(3)})`);
      altarGrad.addColorStop(0.65, `rgba(255, 204, 92, ${(0.12 * pulse * propAlpha).toFixed(3)})`);
      altarGrad.addColorStop(1, 'rgba(130, 64, 220, 0)');
      ctx.fillStyle = altarGrad;
      ctx.beginPath();
      ctx.arc(0, 0, 78 * s, 0, TAU);
      ctx.fill();
      // Outer violet mystic ring
      ctx.strokeStyle = `rgba(186, 128, 255, ${(0.56 * pulse * propAlpha).toFixed(3)})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, 70 * s, 0, TAU);
      ctx.stroke();
      // Rotating golden runic dash ring
      ctx.strokeStyle = `rgba(255, 218, 108, ${(0.48 * pulse * propAlpha).toFixed(3)})`;
      ctx.lineWidth = 1.8;
      ctx.setLineDash([7, 9]);
      ctx.beginPath();
      ctx.arc(0, 0, 58 * s, -t * 0.55 + seed, -t * 0.55 + seed + TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Main prop image (with gentle wind sway, organic NPC breathing, and coverFlash recoil)
    ctx.save();
    ctx.translate(x, y);
    const rustle = prop._rustle || 0;
    if (type === 'fern' || type === 'tree' || type === 'autumn_tree' || type === 'frost_pine') {
      const swayAmp = type === 'fern' ? 0.068 : type === 'frost_pine' ? 0.022 : 0.030;
      const sway = Math.sin(t * 1.55 + seed * 3.7 + x * 0.004) * swayAmp
        + Math.sin(t * 0.72 + y * 0.003) * (swayAmp * 0.45)
        + rustle;
      ctx.transform(1, 0, sway, 1, 0, 0);
    } else if ((type === 'mushrooms' || type === 'autumn_mushrooms' || type === 'crystal_mushrooms') && Math.abs(rustle) > 0.002) {
      ctx.transform(1, 0, rustle * 0.85, 1, 0, 0);
      ctx.scale(1 + Math.abs(rustle) * 0.14, 1 - Math.abs(rustle) * 0.12);
    } else if (type === 'chest' && !prop.opened) {
      const breath = 1 + Math.sin(t * 3.2 + seed) * 0.025;
      ctx.scale(breath, 2 - breath);
    } else if (type === 'badger_merchant') {
      // Soft friendly breathing & gentle scholarly sway/nod
      const breath = Math.sin(t * 2.5 + seed);
      const nod = Math.sin(t * 1.35 + seed * 1.7) * 0.028;
      ctx.rotate(nod);
      ctx.scale(1 + breath * 0.018, 1 - breath * 0.022);
    }

    // Subtle deflection recoil squash when prop blocked an enemy projectile
    if (coverFlash > 0.01) {
      const recoil = coverFlash * coverFlash;
      ctx.scale(1 + recoil * 0.048, 1 - recoil * 0.036);
    }

    const imgDx = -drawW * 0.5;
    const imgDy = -drawH * spec.anchorY;
    if (isImageReady(img)) {
      ctx.drawImage(img, imgDx, imgDy, drawW, drawH);

      // Exact PNG silhouette flash when blocking an enemy projectile (prop.coverFlash > 0)
      if (coverFlash > 0.01) {
        const cw = Math.max(8, Math.ceil(drawW));
        const ch = Math.max(8, Math.ceil(drawH));
        ensureTintSize(cw, ch);
        const tctx = state.tintCtx;

        tctx.globalCompositeOperation = 'source-over';
        tctx.clearRect(0, 0, cw, ch);
        tctx.drawImage(img, 0, 0, cw, ch);
        tctx.globalCompositeOperation = 'source-in';
        tctx.fillStyle = '#fffbe8';
        tctx.fillRect(0, 0, cw, ch);
        tctx.globalCompositeOperation = 'source-over';

        ctx.globalAlpha = clamp(coverFlash * 0.55, 0, 1) * propAlpha;
        ctx.drawImage(state.tintCanvas, 0, 0, cw, ch, imgDx, imgDy, drawW, drawH);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = clamp(coverFlash * 0.34, 0, 1) * propAlpha;
        ctx.drawImage(state.tintCanvas, 0, 0, cw, ch, imgDx, imgDy, drawW, drawH);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = propAlpha;
      }
    } else {
      drawFallbackProp(ctx, type, drawW, drawH, spec.anchorY);
    }
    ctx.restore();

    // Soft additive protective glint when prop.coverFlash > 0
    if (coverFlash > 0.01) {
      const flashCenterY = y - drawH * (spec.anchorY - 0.45);
      drawSoftGlow(ctx, x, flashCenterY, Math.max(drawW, drawH) * 0.48, '#fff4cc', coverFlash * 0.46 * propAlpha, 'lighter');
    }

    // Post-sprite living micro-animations!
    if (type === 'pond') {
      // Shimmering expanding water ripples + twinkling glints
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 3; i++) {
        const p = (t * 0.38 + seed * 0.7 + i * 0.333) % 1;
        const rx = (12 + p * 54) * s;
        const ry = rx * 0.52;
        const ox = Math.sin(seed * 9 + i * 2.1) * 24 * s;
        const oy = Math.cos(seed * 7 + i * 3.3) * 12 * s;
        ctx.strokeStyle = `rgba(195, 248, 255, ${(Math.sin(p * Math.PI) * 0.42 * propAlpha).toFixed(3)})`;
        ctx.lineWidth = (1.6 - p * 0.8) * s;
        ctx.beginPath();
        ctx.ellipse(x + ox, y + oy, rx, ry, 0, 0, TAU);
        ctx.stroke();
      }
      // Sparkling surface reflections
      for (let i = 0; i < 6; i++) {
        const tw = Math.pow(Math.max(0, Math.sin(t * (2.2 + i * 0.45) + seed * 5 + i * 1.7)), 3);
        if (tw < 0.08) continue;
        const gx = x + Math.sin(seed * 13 + i * 2.3) * drawW * 0.28;
        const gy = y + Math.cos(seed * 11 + i * 1.9) * drawH * 0.20;
        drawSparkle4(ctx, gx, gy, (3.5 + tw * 4.5) * s, t * 0.6 + i, '#e6fcff', tw * 0.78 * propAlpha);
      }
      ctx.restore();
    } else if (type === 'lantern_stump') {
      // Warm swaying lantern glow + 3 rising fairy fire-motes centered on the hanging glass lantern
      const swayX = Math.sin(t * 2.05 + seed) * 1.9 * s;
      const swayY = Math.cos(t * 1.65 + seed) * 1.0 * s;
      const lx = x - drawW * 0.326 + swayX;
      const ly = y - drawH * (spec.anchorY - 0.361) + swayY;
      const flicker = 0.86 + 0.14 * Math.sin(t * 6.4 + seed) * Math.cos(t * 3.1 + seed);

      drawSoftGlow(ctx, lx, ly, 56 * s * flicker, '#ffbe55', 0.44 * propAlpha, 'lighter');
      drawSoftGlow(ctx, lx, ly, 20 * s * flicker, '#fff6cc', 0.64 * propAlpha, 'lighter');

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 3; i++) {
        const p = (t * 0.42 + seed + i * 0.33) % 1;
        const mx = lx + Math.sin(t * 2.3 + i * 2.4 + seed) * (10 + p * 8) * s;
        const my = ly - p * 30 * s;
        const ma = Math.sin(p * Math.PI) * 0.85 * propAlpha;
        ctx.fillStyle = `rgba(255, 240, 175, ${ma.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(mx, my, (1.4 + (1 - p) * 1.1) * s, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    } else if (type === 'runestone') {
      // Pulsing golden rune glow + orbiting magic dust
      const pulse = 0.72 + 0.28 * Math.sin(t * 2.4 + seed);
      drawSoftGlow(ctx, x, y - 48 * s, 34 * s * pulse, '#ffe588', 0.36 * propAlpha, 'lighter');
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 4; i++) {
        const a = t * 1.15 + seed + i * (TAU / 4);
        const hFrac = (t * 0.32 + i * 0.25 + seed) % 1;
        const px = x + Math.cos(a) * (22 + Math.sin(hFrac * Math.PI) * 10) * s;
        const py = y - (14 + hFrac * 68) * s;
        const pa = Math.sin(hFrac * Math.PI) * 0.85 * propAlpha;
        drawSparkle4(ctx, px, py, 3.8 * s, a, '#fff0a8', pa);
      }
      ctx.restore();
    } else if (type === 'mushrooms') {
      // Cyan bioluminescent cap shimmer + drifting luminescent spores
      const pulse = 0.78 + 0.22 * Math.sin(t * 2.9 + seed);
      drawSoftGlow(ctx, x, y - 28 * s, 32 * s * pulse, '#68f8ff', 0.34 * propAlpha, 'lighter');
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 4; i++) {
        const p = (t * 0.35 + seed * 1.3 + i * 0.25) % 1;
        const mx = x + Math.sin(t * 1.7 + i * 1.9 + seed) * 18 * s;
        const my = y - (18 + p * 44) * s;
        const ma = Math.sin(p * Math.PI) * 0.78 * propAlpha;
        ctx.fillStyle = `rgba(140, 255, 255, ${ma.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(mx, my, (1.4 + (1 - p) * 1.3) * s, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    } else if (type === 'chest') {
      // Golden rays & twinkling stars around the lid (extra dazzling when opened!)
      const intensity = prop.opened ? 1.0 : 0.65;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const rayCount = prop.opened ? 5 : 3;
      const ly = y - 24 * s;
      for (let i = 0; i < rayCount; i++) {
        const spread = (i - (rayCount - 1) * 0.5) * 0.32;
        const ang = -Math.PI * 0.5 + spread + Math.sin(t * 1.9 + i) * 0.06;
        const len = (prop.opened ? 54 : 34) * s * (0.85 + 0.15 * Math.sin(t * 3.1 + i * 1.7));
        const rayGrad = ctx.createLinearGradient(x, ly, x + Math.cos(ang) * len, ly + Math.sin(ang) * len);
        rayGrad.addColorStop(0, `rgba(255, 240, 160, ${(0.45 * intensity * propAlpha).toFixed(3)})`);
        rayGrad.addColorStop(1, 'rgba(255, 215, 100, 0)');
        ctx.fillStyle = rayGrad;
        ctx.beginPath();
        ctx.moveTo(x - Math.sin(ang) * 3 * s, ly + Math.cos(ang) * 3 * s);
        ctx.lineTo(x + Math.cos(ang - 0.14) * len, ly + Math.sin(ang - 0.14) * len);
        ctx.lineTo(x + Math.cos(ang + 0.14) * len, ly + Math.sin(ang + 0.14) * len);
        ctx.lineTo(x + Math.sin(ang) * 3 * s, ly - Math.cos(ang) * 3 * s);
        ctx.closePath();
        ctx.fill();
      }
      for (let i = 0; i < 5; i++) {
        const tw = 0.3 + 0.7 * Math.abs(Math.sin(t * 3.5 + seed + i * 1.3));
        const sx = x + Math.cos(t * 1.2 + i * 1.26) * (20 + (i % 2) * 10) * s;
        const sy = ly - 6 * s + Math.sin(t * 1.6 + i * 1.7) * 16 * s;
        drawSparkle4(ctx, sx, sy, (3.2 + tw * 3.4) * s, t + i, '#fff6c2', tw * intensity * propAlpha);
      }
      ctx.restore();
    } else if (type === 'autumn_tree') {
      // Gentle rustling autumn leaves drifting lazily from the canopy in the breeze
      ctx.save();
      for (let i = 0; i < 4; i++) {
        const p = (t * 0.24 + seed * 1.7 + i * 0.25) % 1;
        const lifeA = Math.sin(p * Math.PI) * 0.78 * propAlpha;
        if (lifeA <= 0.04) continue;
        const lx = x + (Math.sin(seed * 7 + i * 2.3) * 0.32 * drawW) + p * 38 * s + Math.sin(t * 2.4 + i * 1.9) * 10 * s;
        const ly = y - drawH * (0.64 - p * 0.56) + Math.cos(t * 2.1 + i) * 4 * s;
        const flutter = 0.45 + 0.55 * Math.abs(Math.cos(t * 3.2 + i * 1.5));
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(t * 1.6 + i * 1.4);
        ctx.scale(1, flutter);
        ctx.globalAlpha = lifeA;
        ctx.fillStyle = AUTUMN_LEAF_COLORS[(i + Math.abs(Math.round(seed * 10))) % AUTUMN_LEAF_COLORS.length];
        drawMapleLeafPath(ctx, 4.4 * s);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    } else if (type === 'autumn_stump') {
      // Warm copper hanging lantern glow on the right-side branch + rising autumn fire-motes
      const swayX = Math.sin(t * 2.1 + seed) * 1.7 * s;
      const swayY = Math.cos(t * 1.7 + seed) * 0.9 * s;
      const lx = x + drawW * (spec.lanternNX - 0.5) + swayX;
      const ly = y - drawH * (spec.anchorY - spec.lanternNY) + swayY;
      const flicker = 0.86 + 0.14 * Math.sin(t * 6.8 + seed) * Math.cos(t * 3.3 + seed);

      drawSoftGlow(ctx, lx, ly, 58 * s * flicker, '#ff9c38', 0.46 * propAlpha, 'lighter');
      drawSoftGlow(ctx, lx, ly, 22 * s * flicker, '#fff4bf', 0.68 * propAlpha, 'lighter');

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 4; i++) {
        const p = (t * 0.46 + seed + i * 0.25) % 1;
        const mx = lx + Math.sin(t * 2.5 + i * 2.1 + seed) * (8 + p * 9) * s;
        const my = ly - p * 34 * s;
        const ma = Math.sin(p * Math.PI) * 0.88 * propAlpha;
        ctx.fillStyle = i % 2 === 0
          ? `rgba(255, 236, 158, ${ma.toFixed(3)})`
          : `rgba(255, 174, 78, ${ma.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(mx, my, (1.3 + (1 - p) * 1.2) * s, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    } else if (type === 'autumn_mushrooms') {
      // Subtle warm golden woodland spores drifting gently above the chanterelles
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 3; i++) {
        const p = (t * 0.30 + seed * 1.2 + i * 0.33) % 1;
        const mx = x + Math.sin(t * 1.5 + i * 2.2 + seed) * 18 * s;
        const my = y - (16 + p * 36) * s;
        const ma = Math.sin(p * Math.PI) * 0.65 * propAlpha;
        ctx.fillStyle = `rgba(255, 224, 128, ${ma.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(mx, my, (1.2 + (1 - p) * 1.0) * s, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    } else if (type === 'autumn_shrine') {
      // Pulsing carved amber runes down the monolith + rising amber sparkles
      const pulse = 0.68 + 0.32 * Math.sin(t * 2.5 + seed);
      const rx = x - drawW * 0.04;
      drawSoftGlow(ctx, rx, y - drawH * 0.44, 40 * s * pulse, '#ffb442', 0.42 * propAlpha, 'lighter');
      drawSoftGlow(ctx, rx, y - drawH * 0.30, 26 * s * pulse, '#ffe58c', 0.36 * propAlpha, 'lighter');
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 4; i++) {
        const a = t * 1.05 + seed + i * (TAU / 4);
        const hFrac = (t * 0.30 + i * 0.25 + seed) % 1;
        const px = rx + Math.cos(a) * (18 + Math.sin(hFrac * Math.PI) * 10) * s;
        const py = y - (14 + hFrac * 74) * s;
        const pa = Math.sin(hFrac * Math.PI) * 0.86 * propAlpha;
        drawSparkle4(ctx, px, py, 3.8 * s, a, '#ffd878', pa);
      }
      ctx.restore();
    } else if (type === 'crystal_cluster') {
      // Pulsing turquoise geode glow + twinkling crystalline facet sparkles
      const pulse = 0.76 + 0.24 * Math.sin(t * 2.7 + seed);
      drawSoftGlow(ctx, x, y - drawH * 0.46, 54 * s * pulse, '#42f8f0', 0.38 * propAlpha, 'lighter');
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 5; i++) {
        const tw = Math.pow(Math.max(0, Math.sin(t * (2.6 + i * 0.5) + seed * 4 + i * 1.6)), 3);
        if (tw < 0.08) continue;
        const gx = x + Math.sin(seed * 9 + i * 2.4) * drawW * 0.26;
        const gy = y - drawH * (0.30 + (i / 5) * 0.44);
        drawSparkle4(ctx, gx, gy, (3.2 + tw * 4.4) * s, t * 1.4 + i, i % 2 === 0 ? '#d8ffff' : '#76fff5', tw * 0.90 * propAlpha);
      }
      ctx.restore();
    } else if (type === 'crystal_stalagmite') {
      // Pulsing cyan energy veins rising vertically through the cavern rock spire
      const pulse = 0.70 + 0.30 * Math.sin(t * 2.4 + seed);
      const waveY = (t * 0.38 + seed) % 1;
      drawSoftGlow(ctx, x + drawW * 0.04, y - drawH * (0.28 + waveY * 0.42), 34 * s * pulse, '#48f2ff', 0.40 * propAlpha, 'lighter');
      drawSoftGlow(ctx, x, y - drawH * 0.46, 44 * s * pulse, '#2cd8e8', 0.26 * propAlpha, 'lighter');
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 3; i++) {
        const p = (t * 0.36 + seed + i * 0.33) % 1;
        const gx = x + Math.sin(p * TAU + i * 2.0) * 14 * s;
        const gy = y - drawH * (0.18 + p * 0.62);
        const ga = Math.sin(p * Math.PI) * 0.85 * propAlpha;
        drawSparkle4(ctx, gx, gy, 3.6 * s, t * 2 + i, '#a8fbff', ga);
      }
      ctx.restore();
    } else if (type === 'crystal_pool') {
      // Expanding mineral-water ripples + luminous cyan reflections & glints
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 3; i++) {
        const p = (t * 0.36 + seed * 0.8 + i * 0.333) % 1;
        const rx = (10 + p * 46) * s;
        const ry = rx * 0.48;
        const ox = Math.sin(seed * 7 + i * 2.2) * 18 * s;
        const oy = Math.cos(seed * 5 + i * 2.9) * 8 * s - 2 * s;
        ctx.strokeStyle = `rgba(118, 252, 255, ${(Math.sin(p * Math.PI) * 0.50 * propAlpha).toFixed(3)})`;
        ctx.lineWidth = (1.7 - p * 0.8) * s;
        ctx.beginPath();
        ctx.ellipse(x + ox, y + oy, rx, ry, 0, 0, TAU);
        ctx.stroke();
      }
      drawSoftGlow(ctx, x, y - 4 * s, 58 * s, '#3cf2f0', 0.22 * propAlpha, 'lighter');
      for (let i = 0; i < 6; i++) {
        const tw = Math.pow(Math.max(0, Math.sin(t * (2.3 + i * 0.4) + seed * 6 + i * 1.5)), 3);
        if (tw < 0.08) continue;
        const gx = x + Math.sin(seed * 11 + i * 2.5) * drawW * 0.26;
        const gy = y + Math.cos(seed * 9 + i * 1.8) * drawH * 0.18 - 3 * s;
        drawSparkle4(ctx, gx, gy, (3.2 + tw * 4.2) * s, t * 0.9 + i, '#c8ffff', tw * 0.88 * propAlpha);
      }
      ctx.restore();
    } else if (type === 'crystal_mushrooms') {
      // Ethereal bioluminescent cyan spores drifting up from cavern mushroom caps
      const pulse = 0.78 + 0.22 * Math.sin(t * 2.8 + seed);
      drawSoftGlow(ctx, x, y - drawH * 0.42, 40 * s * pulse, '#48f8ff', 0.38 * propAlpha, 'lighter');
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 5; i++) {
        const p = (t * 0.32 + seed * 1.5 + i * 0.20) % 1;
        const mx = x + Math.sin(t * 1.6 + i * 1.7 + seed) * 22 * s;
        const my = y - (18 + p * 54) * s;
        const ma = Math.sin(p * Math.PI) * 0.84 * propAlpha;
        ctx.fillStyle = i % 2 === 0
          ? `rgba(112, 255, 250, ${ma.toFixed(3)})`
          : `rgba(156, 255, 212, ${ma.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(mx, my, (1.4 + (1 - p) * 1.4) * s, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    } else if (type === 'frost_pine') {
      // Delicate snow motes shaking gently down from snow-laden pine boughs
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 4; i++) {
        const p = (t * 0.26 + seed * 1.3 + i * 0.25) % 1;
        const ma = Math.sin(p * Math.PI) * 0.76 * propAlpha;
        if (ma <= 0.04) continue;
        const sx = x + Math.sin(seed * 11 + i * 2.1) * drawW * 0.28 + Math.sin(t * 2.0 + i) * 8 * s + p * 14 * s;
        const sy = y - drawH * (0.72 - p * 0.62);
        ctx.fillStyle = `rgba(232, 248, 255, ${ma.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, (1.3 + (i % 2) * 0.8) * s, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    } else if (type === 'frost_crystal') {
      // Twinkling engraved icy star rune centered on the glacial spire + frost glints
      const pulse = 0.72 + 0.28 * Math.sin(t * 3.1 + seed);
      const runeY = y - drawH * 0.48;
      drawSoftGlow(ctx, x, runeY, 38 * s * pulse, '#a4f2ff', 0.42 * propAlpha, 'lighter');
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      drawSparkle4(ctx, x, runeY, (10 + pulse * 6) * s, t * 0.55, '#eefcff', (0.55 + pulse * 0.38) * propAlpha);
      for (let i = 0; i < 4; i++) {
        const tw = Math.pow(Math.max(0, Math.sin(t * (2.5 + i * 0.45) + seed * 3 + i * 1.8)), 3);
        if (tw < 0.08) continue;
        const gx = x + Math.cos(i * 1.7 + seed) * drawW * 0.24;
        const gy = y - drawH * (0.28 + i * 0.14);
        drawSnowflakeGlyph(ctx, gx, gy, (4.2 + tw * 2.5) * s, t + i, '#dffaff', tw * 0.82 * propAlpha);
      }
      ctx.restore();
    } else if (type === 'frost_lantern') {
      // Warm cozy golden hanging lantern glow contrasting against the snow + rising sparks!
      const swayX = Math.sin(t * 1.9 + seed) * 1.8 * s;
      const swayY = Math.cos(t * 1.5 + seed) * 0.9 * s;
      const lx = x + drawW * (spec.lanternNX - 0.5) + swayX;
      const ly = y - drawH * (spec.anchorY - spec.lanternNY) + swayY;
      const flicker = 0.86 + 0.14 * Math.sin(t * 6.1 + seed) * Math.cos(t * 2.9 + seed);

      drawSoftGlow(ctx, lx, ly, 66 * s * flicker, '#ffb648', 0.48 * propAlpha, 'lighter');
      drawSoftGlow(ctx, lx, ly, 24 * s * flicker, '#fff7cc', 0.72 * propAlpha, 'lighter');

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 4; i++) {
        const p = (t * 0.44 + seed + i * 0.25) % 1;
        const mx = lx + Math.sin(t * 2.2 + i * 2.3 + seed) * (9 + p * 8) * s;
        const my = ly - p * 34 * s;
        const ma = Math.sin(p * Math.PI) * 0.90 * propAlpha;
        ctx.fillStyle = `rgba(255, 238, 166, ${ma.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(mx, my, (1.4 + (1 - p) * 1.2) * s, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    } else if (type === 'frost_pond') {
      // Mirror-like sweeping ice sheen + twinkling crystalline frost sparkles
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      // Diagonal sweeping ice highlight streak
      const sweep = ((t * 0.26 + seed) % 1.6) - 0.3;
      if (sweep > 0 && sweep < 1) {
        const sheenA = Math.sin(sweep * Math.PI) * 0.34 * propAlpha;
        const sx0 = x + (sweep - 0.5) * drawW * 0.62;
        const sy0 = y - 2 * s;
        ctx.strokeStyle = `rgba(235, 252, 255, ${sheenA.toFixed(3)})`;
        ctx.lineWidth = 7 * s;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sx0 - 16 * s, sy0 + 10 * s);
        ctx.lineTo(sx0 + 16 * s, sy0 - 10 * s);
        ctx.stroke();
      }
      // Sparkling frost stars on mirror ice
      for (let i = 0; i < 6; i++) {
        const tw = Math.pow(Math.max(0, Math.sin(t * (2.4 + i * 0.45) + seed * 5 + i * 1.9)), 4);
        if (tw < 0.08) continue;
        const gx = x + Math.sin(seed * 13 + i * 2.2) * drawW * 0.28;
        const gy = y + Math.cos(seed * 9 + i * 2.0) * drawH * 0.18 - 2 * s;
        drawSparkle4(ctx, gx, gy, (3.6 + tw * 5.2) * s, t * 0.5 + i, '#ffffff', tw * 0.92 * propAlpha);
      }
      ctx.restore();
    } else if (type === 'badger_merchant') {
      // Rising colorful luminous potion/elixir bubbles & golden camp sparkles from backpack flasks
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const elixirCols = ['#62f5ff', '#ffe278', '#68ff9c', '#ffba5c'];
      const packX = x - drawW * 0.20;
      const packY = y - drawH * 0.62;
      for (let i = 0; i < 5; i++) {
        const p = (t * 0.38 + seed * 1.4 + i * 0.20) % 1;
        const mx = packX + Math.sin(t * 2.1 + i * 2.2 + seed) * (12 + p * 10) * s + (i - 2) * 5 * s;
        const my = packY - p * 44 * s;
        const ma = Math.sin(p * Math.PI) * 0.86 * propAlpha;
        const col = elixirCols[i % elixirCols.length];
        drawSoftGlow(ctx, mx, my, (5.5 + (1 - p) * 3) * s, col, ma * 0.55, 'lighter');
        ctx.fillStyle = col;
        ctx.globalAlpha = clamp(ma, 0, 1);
        ctx.beginPath();
        ctx.arc(mx, my, (1.6 + (1 - p) * 1.4) * s, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = propAlpha;
      // Warm friendly sparkle near the badger's glasses/hand
      const tw = 0.4 + 0.6 * Math.abs(Math.sin(t * 2.8 + seed));
      drawSparkle4(ctx, x + drawW * 0.28, y - drawH * 0.54, (4.2 + tw * 2.8) * s, t * 2, '#fff5bd', tw * 0.82 * propAlpha);
      ctx.restore();
    } else if (type === 'pact_altar') {
      // Levitating azure-violet-gold crystal orb glow + orbiting golden runes!
      const bob = Math.sin(t * 2.8 + seed) * 2.5 * s;
      const ox = x + drawW * (spec.orbNX - 0.5);
      const oy = y - drawH * (spec.anchorY - spec.orbNY) + bob;
      const pulse = 0.80 + 0.20 * Math.sin(t * 3.4 + seed);

      drawSoftGlow(ctx, ox, oy, 56 * s * pulse, '#a86eff', 0.48 * propAlpha, 'lighter');
      drawSoftGlow(ctx, ox, oy, 34 * s * pulse, '#60dcff', 0.54 * propAlpha, 'lighter');
      drawSoftGlow(ctx, ox, oy, 18 * s * pulse, '#fff4bd', 0.66 * propAlpha, 'lighter');

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      // 4 orbiting mystical golden runes around the crystal orb
      for (let i = 0; i < 4; i++) {
        const a = t * 1.45 + seed + i * (Math.PI * 0.5);
        const rx = ox + Math.cos(a) * 26 * s;
        const ry = oy + Math.sin(a) * 14 * s - 2 * s;
        const depthA = 0.55 + 0.45 * Math.sin(a);
        drawRuneGlyph(ctx, i + 1, rx, ry, 9.2 * s, i % 2 === 0 ? '#ffe588' : '#d2b4ff', depthA * 0.90 * propAlpha);
      }
      // Subtle twinkling star atop the orb
      drawSparkle4(ctx, ox, oy - 4 * s, (6 + pulse * 4) * s, t * 2.2, '#ffffff', 0.85 * propAlpha);
      ctx.restore();
    }

    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // 5. Spectacular Fairytale Spells & Pickups (World Space)
  // ---------------------------------------------------------------------------

  // 5.1 Firefly Spirit Orb
  function drawSpellFirefly(ctx, x, y, trail, time, level) {
    ensureInit();
    const t = Number.isFinite(time) ? time : 0;
    const lvl = Math.max(1, level || 1);
    const scale = 1 + Math.min(0.45, (lvl - 1) * 0.08);

    const _prevSA = beginSpellOpacity(ctx);
    ctx.globalCompositeOperation = 'lighter';

    // Tapered gold-to-cyan spirit ribbon tail
    if (Array.isArray(trail) && trail.length >= 2) {
      const n = trail.length;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 1; i < n; i++) {
        const p0 = trail[i - 1];
        const p1 = trail[i];
        if (!p0 || !p1 || Math.hypot(p1.x - p0.x, p1.y - p0.y) > 160) continue;
        const frac = i / (n - 1);
        const rgb = lerpRGB([92, 245, 255], [255, 224, 110], frac);
        const w = (1.5 + frac * 7.5) * scale;

        ctx.strokeStyle = rgbStr(rgb, frac * 0.48);
        ctx.lineWidth = w * 1.7;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();

        ctx.strokeStyle = `rgba(255, 252, 232, ${(frac * 0.78).toFixed(3)})`;
        ctx.lineWidth = w * 0.52;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }
    }

    // Multi-layered additive halo
    const pulse = 0.9 + 0.1 * Math.sin(t * 11 + x * 0.05);
    drawSoftGlow(ctx, x, y, 26 * scale * pulse, '#5cf2ff', 0.32, 'lighter');
    drawSoftGlow(ctx, x, y, 18 * scale * pulse, '#ffdf78', 0.72, 'lighter');

    // Delicate fluttering veined gossamer fairy wings + warm honey-lantern body
    const wingBeat = Math.sin(t * 34 + x * 0.1) * 0.42;
    ctx.save();
    ctx.translate(x, y);
    for (let side = -1; side <= 1; side += 2) {
      ctx.save();
      ctx.scale(side, 1);
      ctx.rotate(-0.45 + wingBeat);
      const wg = ctx.createRadialGradient(5 * scale, -2 * scale, 1, 6.5 * scale, -2 * scale, 7 * scale);
      wg.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
      wg.addColorStop(0.6, 'rgba(210, 250, 255, 0.52)');
      wg.addColorStop(1, 'rgba(180, 235, 255, 0.14)');
      ctx.fillStyle = wg;
      ctx.beginPath();
      ctx.ellipse(6.5 * scale, -2 * scale, 6.8 * scale, 2.8 * scale, -0.25, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 240, 0.52)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.restore();
    }
    const bodyG = ctx.createRadialGradient(-0.8 * scale, -0.8 * scale, 0.6, 0, 1.2 * scale, 5.4 * scale);
    bodyG.addColorStop(0, '#ffffff');
    bodyG.addColorStop(0.5, '#fff4b8');
    bodyG.addColorStop(1, 'rgba(255, 190, 72, 0.72)');
    ctx.fillStyle = bodyG;
    ctx.beginPath();
    ctx.ellipse(0, 1.2 * scale, 3.6 * scale, 5.2 * scale, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    drawSparkle4(ctx, x, y, 9.5 * scale * pulse, t * 4.5, '#fffbe0', 0.90);

    endSpellOpacity(ctx, _prevSA);
  }

  // 5.2 Enchanted Gold-Emerald Leaf Boomerang
  function drawSpellBoomerang(ctx, x, y, angle, trail, time, level) {
    ensureInit();
    const t = Number.isFinite(time) ? time : 0;
    const lvl = Math.max(1, level || 1);
    const isGolden = lvl >= 3;
    const scale = 1 + Math.min(0.45, (lvl - 1) * 0.07);

    const _prevSA = beginSpellOpacity(ctx);

    // Swirling wind ribbon behind the leaf
    ctx.globalCompositeOperation = 'lighter';
    drawTaperedRibbon(
      ctx,
      trail,
      8.5 * scale,
      isGolden ? 'rgba(255, 212, 86, 0.65)' : 'rgba(96, 238, 152, 0.65)',
      'rgba(248, 255, 224, 0.85)',
      x,
      y
    );

    // Trailing wind sparks along trail
    if (Array.isArray(trail) && trail.length > 2) {
      for (let i = 1; i < trail.length; i += 2) {
        const pt = trail[i];
        if (!pt) continue;
        const frac = i / trail.length;
        drawSparkle4(
          ctx,
          pt.x + Math.sin(t * 14 + i) * 4,
          pt.y + Math.cos(t * 14 + i) * 4,
          3.8 * frac * scale,
          t * 5 + i,
          isGolden ? '#fff0a6' : '#c8ffe0',
          frac * 0.85
        );
      }
    }

    // Soft aura + spinning Hades-style wind slash crescents
    drawSoftGlow(ctx, x, y, 26 * scale, isGolden ? '#ffd85c' : '#6cf0a2', 0.46, 'lighter');

    ctx.translate(x, y);
    ctx.rotate(angle || 0);

    const isEvo = lvl >= 6;
    const spr = getWeaponSprite(isEvo ? 'wpn_boomerang_evo' : 'wpn_boomerang');
    if (spr) {
      ctx.globalCompositeOperation = 'source-over';
      const drawSz = isEvo ? 56 : Math.round(42 * scale);
      ctx.drawImage(spr, -drawSz * 0.5, -drawSz * 0.5, drawSz, drawSz);
      ctx.globalCompositeOperation = 'lighter';
      drawSparkle4(ctx, drawSz * 0.14, -drawSz * 0.04, 5.5 * scale, -angle + t * 3, '#ffffff', 0.78);
    } else {
      // Twin spinning wind vortex arcs
      ctx.strokeStyle = isGolden ? 'rgba(255, 238, 152, 0.72)' : 'rgba(168, 255, 210, 0.68)';
      ctx.lineWidth = 2.4 * scale;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, 17.5 * scale, -0.5, 1.35);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 17.5 * scale, Math.PI - 0.5, Math.PI + 1.35);
      ctx.stroke();

      // Painted golden-emerald curved leaf blade
      ctx.globalCompositeOperation = 'source-over';
      const r = 16 * scale;
      const leafGrad = ctx.createLinearGradient(-r, -r * 0.3, r, r * 0.3);
      if (isGolden) {
        leafGrad.addColorStop(0, '#4be08d');
        leafGrad.addColorStop(0.45, '#ffd75e');
        leafGrad.addColorStop(1, '#fff6c2');
      } else {
        leafGrad.addColorStop(0, '#2bb873');
        leafGrad.addColorStop(0.55, '#6ff29d');
        leafGrad.addColorStop(1, '#ffe47c');
      }

      ctx.fillStyle = leafGrad;
      ctx.beginPath();
      ctx.moveTo(-r * 1.05, 0);
      ctx.bezierCurveTo(-r * 0.45, -r * 0.68, r * 0.48, -r * 0.58, r * 1.12, -r * 0.08);
      ctx.bezierCurveTo(r * 0.52, r * 0.56, -r * 0.42, r * 0.62, -r * 1.05, 0);
      ctx.closePath();
      ctx.fill();

      // Crisp sunlit gold rim & delicate leaf vein
      ctx.strokeStyle = '#fff9d6';
      ctx.lineWidth = 1.6 * scale;
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 252, 224, 0.85)';
      ctx.lineWidth = 1.4 * scale;
      ctx.beginPath();
      ctx.moveTo(-r * 0.82, 0);
      ctx.quadraticCurveTo(0, -r * 0.08, r * 0.86, -r * 0.05);
      ctx.stroke();

      // Core glint
      ctx.globalCompositeOperation = 'lighter';
      drawSparkle4(ctx, r * 0.25, -r * 0.06, 6.2 * scale, -angle + t * 3, '#ffffff', 0.9);
    }

    endSpellOpacity(ctx, _prevSA);
  }

  // 5.3 Starfall Runic Telegraph + Falling Comet Streak
  function drawSpellStarfallTelegraph(ctx, x, y, radius, progress, time) {
    ensureInit();
    const p = clamp(progress || 0, 0, 1);
    const t = Number.isFinite(time) ? time : 0;
    const r = Math.max(12, radius || 60);

    const _prevSA = beginSpellOpacity(ctx);

    // Soft glowing ground wash
    drawSoftGlow(ctx, x, y, r * 1.18, '#ffd97a', 0.16 + p * 0.22, 'lighter');

    ctx.translate(x, y);

    // Subtle enchanted floor tint
    ctx.fillStyle = `rgba(255, 228, 128, ${(0.07 + p * 0.13).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();

    // Outer runic border ring
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = `rgba(255, 232, 148, ${(0.48 + p * 0.45).toFixed(3)})`;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.stroke();

    // Secondary rotating runic tick ring
    ctx.save();
    ctx.rotate(t * 0.85);
    ctx.strokeStyle = `rgba(174, 240, 255, ${(0.36 + p * 0.38).toFixed(3)})`;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 9]);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.91, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);

    // 8 tiny constellation rune nodes
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const nx = Math.cos(a) * r * 0.91;
      const ny = Math.sin(a) * r * 0.91;
      ctx.fillStyle = i % 2 === 0 ? '#fff5c2' : '#aef2ff';
      ctx.beginPath();
      ctx.arc(nx, ny, 2.2, 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    // Rotating sacred 6-pointed star inside the circle
    ctx.save();
    ctx.rotate(-t * 1.15 - p * 1.4);
    ctx.strokeStyle = `rgba(255, 238, 168, ${(0.34 + p * 0.48).toFixed(3)})`;
    ctx.lineWidth = 1.6;
    const sr = r * (0.68 + 0.12 * Math.sin(p * Math.PI));
    for (let k = 0; k < 2; k++) {
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const a = k * (Math.PI / 3) + i * (TAU / 3);
        const px = Math.cos(a) * sr;
        const py = Math.sin(a) * sr;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
    ctx.restore();

    // Tightening countdown ring (contracts smoothly from r -> 4 as p -> 1)
    const shrinkR = Math.max(4, r * (1 - p));
    ctx.strokeStyle = `rgba(255, 250, 210, ${(0.55 + p * 0.45).toFixed(3)})`;
    ctx.lineWidth = 2.6 + p * 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, shrinkR, 0, TAU);
    ctx.stroke();

    // Center focus spark
    drawSparkle4(ctx, 0, 0, 7 + p * 10, t * 3.5, '#fffbe0', 0.45 + p * 0.55);

    // Falling comet streak in final phase (progress > 0.65)
    if (p > 0.65) {
      const c = clamp((p - 0.65) / 0.35, 0, 1);
      const easeC = c * c;
      const cometX = (1 - easeC) * 145;
      const cometY = -(1 - easeC) * 430;
      const tailLen = 135 + c * 55;
      const dirX = 145 / Math.hypot(145, 430);
      const dirY = -430 / Math.hypot(145, 430);
      const tailX = cometX + dirX * tailLen;
      const tailY = cometY + dirY * tailLen;

      // Outer prismatic cyan-gold tail
      const cg = ctx.createLinearGradient(cometX, cometY, tailX, tailY);
      cg.addColorStop(0, 'rgba(255, 255, 240, 0.98)');
      cg.addColorStop(0.28, 'rgba(255, 224, 118, 0.85)');
      cg.addColorStop(0.65, 'rgba(130, 238, 255, 0.42)');
      cg.addColorStop(1, 'rgba(180, 140, 255, 0)');

      ctx.strokeStyle = cg;
      ctx.lineWidth = 11 + c * 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cometX, cometY);
      ctx.lineTo(tailX, tailY);
      ctx.stroke();

      // Hot incandescent core line
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
      ctx.lineWidth = 3.8;
      ctx.beginPath();
      ctx.moveTo(cometX, cometY);
      ctx.lineTo(cometX + dirX * tailLen * 0.48, cometY + dirY * tailLen * 0.48);
      ctx.stroke();

      // Blazing star head
      drawSoftGlow(ctx, cometX, cometY, 30 + c * 14, '#ffe588', 0.95, 'lighter');
      drawStarPath(ctx, cometX, cometY, 13 + c * 5, 5.5, 4, t * 8);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    }

    endSpellOpacity(ctx, _prevSA);
  }

  // 5.4 Starfall Prismatic Impact Explosion
  function drawSpellStarfallImpact(ctx, x, y, radius, progress, time) {
    ensureInit();
    const p = clamp(progress || 0, 0, 1);
    const inv = 1 - p;
    if (inv <= 0.01) return;
    const t = Number.isFinite(time) ? time : 0;
    const r = Math.max(18, radius || 72);

    const _prevSA = beginSpellOpacity(ctx);
    ctx.globalCompositeOperation = 'lighter';

    // 1. Multi-layer prismatic flash bloom
    const flash = inv * inv;
    drawSoftGlow(ctx, x, y, r * (0.95 + p * 0.65), '#c99bff', flash * 0.55, 'lighter');
    drawSoftGlow(ctx, x, y, r * (0.78 + p * 0.45), '#7bf2ff', flash * 0.62, 'lighter');
    drawSoftGlow(ctx, x, y, r * (0.55 + p * 0.35), '#ffe680', flash * 0.95, 'lighter');

    ctx.translate(x, y);

    // 2. Primary golden-white shockwave ring
    const easeOut = 1 - Math.pow(1 - p, 2.6);
    const ring1R = r * (0.18 + easeOut * 0.98);
    ctx.strokeStyle = `rgba(255, 246, 198, ${(inv * 0.95).toFixed(3)})`;
    ctx.lineWidth = Math.max(1.2, 8.5 * inv * inv);
    ctx.beginPath();
    ctx.arc(0, 0, ring1R, 0, TAU);
    ctx.stroke();

    // 3. Secondary trailing prismatic cyan-violet shockwave ring
    const ring2R = r * (0.08 + Math.pow(p, 0.72) * 0.86);
    ctx.strokeStyle = `rgba(136, 240, 255, ${(inv * 0.75).toFixed(3)})`;
    ctx.lineWidth = Math.max(1, 5.2 * inv);
    ctx.beginPath();
    ctx.arc(0, 0, ring2R, 0, TAU);
    ctx.stroke();

    // 4. 8-pointed radiant star burst at epicenter
    const starScale = (0.35 + easeOut * 0.85) * inv;
    if (starScale > 0.02) {
      ctx.save();
      ctx.rotate(p * 1.15 + t * 0.25);
      drawStarPath(ctx, 0, 0, r * 0.88 * (0.3 + easeOut * 0.7), r * 0.16 * inv, 8, 0);
      ctx.fillStyle = `rgba(255, 250, 224, ${(inv * 0.85).toFixed(3)})`;
      ctx.fill();

      drawStarPath(ctx, 0, 0, r * 0.56 * (0.3 + easeOut * 0.7), r * 0.12 * inv, 8, Math.PI / 8);
      ctx.fillStyle = `rgba(166, 244, 255, ${(inv * 0.72).toFixed(3)})`;
      ctx.fill();
      ctx.restore();
    }

    // 5. Bursting prismatic stardust sparks
    const sparkColors = ['#fff5b8', '#8cf4ff', '#f4b8ff', '#ffffff'];
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * TAU + (i % 3) * 0.14;
      const dist = r * (0.2 + easeOut * (0.75 + (i % 3) * 0.16));
      const sx = Math.cos(ang + p * 0.25) * dist;
      const sy = Math.sin(ang + p * 0.25) * dist;
      const sz = (3.8 + (i % 3) * 1.9) * inv;
      drawSparkle4(ctx, sx, sy, sz * 1.6, ang + p * 3, sparkColors[i % sparkColors.length], inv * 0.95);
    }

    endSpellOpacity(ctx, _prevSA);
  }

  // 5.5 Iridescent Dew / Frost Nova Bubble
  function drawSpellDewNova(ctx, x, y, radius, progress, time) {
    ensureInit();
    const p = clamp(progress || 0, 0, 1);
    const t = Number.isFinite(time) ? time : 0;
    const inv = 1 - p;
    const fade = Math.min(1, p * 4.5) * Math.pow(inv, 0.55);
    if (fade <= 0.01) return;

    const r = Math.max(14, (radius || 85) * (0.28 + 0.72 * (1 - Math.pow(1 - p, 2.2))));

    const _prevSA = beginSpellOpacity(ctx);
    ctx.translate(x, y);

    // 1. Soft translucent frost-dew mist fill
    const bg = ctx.createRadialGradient(0, 0, r * 0.15, 0, 0, r);
    bg.addColorStop(0, `rgba(190, 250, 255, ${(0.05 * fade).toFixed(3)})`);
    bg.addColorStop(0.68, `rgba(130, 232, 255, ${(0.14 * fade).toFixed(3)})`);
    bg.addColorStop(0.92, `rgba(215, 198, 255, ${(0.24 * fade).toFixed(3)})`);
    bg.addColorStop(1, `rgba(255, 255, 255, ${(0.34 * fade).toFixed(3)})`);
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();

    // 2. Opalescent / rainbow iridescent bubble rim
    ctx.globalCompositeOperation = 'lighter';
    const rimLayers = [
      { dr: 2.2, color: `rgba(120, 245, 255, ${(0.55 * fade).toFixed(3)})`, lw: 3.4 },
      { dr: -1.4, color: `rgba(218, 178, 255, ${(0.52 * fade).toFixed(3)})`, lw: 2.6 },
      { dr: 0.6, color: `rgba(150, 255, 218, ${(0.46 * fade).toFixed(3)})`, lw: 2.0 },
      { dr: 0, color: `rgba(255, 255, 255, ${(0.82 * fade).toFixed(3)})`, lw: 1.5 }
    ];
    for (let i = 0; i < rimLayers.length; i++) {
      const rl = rimLayers[i];
      ctx.strokeStyle = rl.color;
      ctx.lineWidth = rl.lw;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(4, r + rl.dr), 0, TAU);
      ctx.stroke();
    }

    // 3. Glossy dew-bubble specular highlight arc (top-left)
    ctx.strokeStyle = `rgba(255, 255, 255, ${(0.65 * fade).toFixed(3)})`;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.87, -Math.PI * 0.82, -Math.PI * 0.42);
    ctx.stroke();

    // 4. Orbiting crystalline snowflake / dew-star glyphs
    const glyphCount = 6;
    const glyphR = r * 0.84;
    ctx.strokeStyle = `rgba(225, 252, 255, ${(0.78 * fade).toFixed(3)})`;
    ctx.lineWidth = 1.45;
    for (let i = 0; i < glyphCount; i++) {
      const ang = t * 1.1 + p * 1.6 + (i / glyphCount) * TAU;
      const gx = Math.cos(ang) * glyphR;
      const gy = Math.sin(ang) * glyphR;
      const gs = (5.5 + 2.2 * Math.sin(t * 4 + i)) * Math.min(1, r / 48);

      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(ang + t * 1.8);
      ctx.beginPath();
      for (let b = 0; b < 3; b++) {
        const ba = (b / 3) * Math.PI;
        const bx = Math.cos(ba) * gs;
        const by = Math.sin(ba) * gs;
        ctx.moveTo(-bx, -by);
        ctx.lineTo(bx, by);
      }
      ctx.stroke();
      ctx.restore();
    }

    // 5. Shimmering frost mist glints inside
    for (let i = 0; i < 8; i++) {
      const a = i * 2.399 + t * 0.7;
      const dr = r * (0.25 + ((i * 0.19 + p * 0.4) % 0.65));
      drawSparkle4(
        ctx,
        Math.cos(a) * dr,
        Math.sin(a) * dr,
        3.6 * fade,
        t * 2 + i,
        i % 2 === 0 ? '#d8fbff' : '#f2d9ff',
        0.75 * fade
      );
    }

    endSpellOpacity(ctx, _prevSA);
  }

  // 5.6 Branching Crackling Gold-Violet Fairytale Lightning
  function buildLightningPath(x1, y1, x2, y2, seed, depth) {
    const pts = [{ x: x1, y: y1 }, { x: x2, y: y2 }];
    const dist = Math.hypot(x2 - x1, y2 - y1);
    if (dist < 10) return pts;

    let current = pts;
    const iterations = depth || 3;
    for (let iter = 0; iter < iterations; iter++) {
      const next = [current[0]];
      const dispScale = (dist * 0.17) / Math.pow(1.85, iter);
      for (let i = 0; i < current.length - 1; i++) {
        const a = current[i];
        const b = current[i + 1];
        const mx = (a.x + b.x) * 0.5;
        const my = (a.y + b.y) * 0.5;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const jitter = (hash1(seed + iter * 97 + i * 31) - 0.5) * 2 * dispScale;
        next.push({ x: mx + nx * jitter, y: my + ny * jitter });
        next.push(b);
      }
      current = next;
    }
    return current;
  }

  function strokePolyline(ctx, pts) {
    if (pts.length < 2) return;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.stroke();
  }

  function drawSpellLightning(ctx, points, alpha, time) {
    ensureInit();
    if (!Array.isArray(points) || points.length === 0) return;
    const a = clamp(alpha !== undefined ? alpha : 1, 0, 1);
    if (a <= 0.01) return;
    const t = Number.isFinite(time) ? time : 0;
    const tick = Math.floor(t * 24);

    // Normalize both polyline [{x,y}, ...] and segment list [{x1,y1,x2,y2}, ...]
    const segments = [];
    if (points[0] && points[0].x1 !== undefined && points[0].x2 !== undefined) {
      for (let i = 0; i < points.length; i++) {
        segments.push(points[i]);
      }
    } else if (points.length >= 2) {
      for (let i = 0; i < points.length - 1; i++) {
        segments.push({
          x1: points[i].x,
          y1: points[i].y,
          x2: points[i + 1].x,
          y2: points[i + 1].y
        });
      }
    }
    if (segments.length === 0) return;

    const _prevSA = beginSpellOpacity(ctx);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let s = 0; s < segments.length; s++) {
      const seg = segments[s];
      const seed = tick * 131 + s * 43 + Math.round(seg.x1 + seg.y2);
      const mainPts = buildLightningPath(seg.x1, seg.y1, seg.x2, seg.y2, seed, 3);

      // Optional crackling side branches off midpoints
      const branches = [];
      for (let b = 0; b < 2; b++) {
        const idx = Math.floor(mainPts.length * (0.3 + b * 0.35));
        const origin = mainPts[idx];
        if (!origin) continue;
        const baseAng = Math.atan2(seg.y2 - seg.y1, seg.x2 - seg.x1);
        const sideAng = baseAng + (b === 0 ? 1 : -1) * (0.55 + hash1(seed + b * 19) * 0.5);
        const segLen = Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1);
        const branchLen = Math.min(54, segLen * (0.24 + hash1(seed + b * 29) * 0.18));
        branches.push(
          buildLightningPath(
            origin.x,
            origin.y,
            origin.x + Math.cos(sideAng) * branchLen,
            origin.y + Math.sin(sideAng) * branchLen,
            seed + 500 + b * 71,
            2
          )
        );
      }

      // Pass 1: Wide violet-amethyst plasma halo
      ctx.strokeStyle = `rgba(176, 118, 255, ${(a * 0.42).toFixed(3)})`;
      ctx.lineWidth = 12 * a + 2;
      strokePolyline(ctx, mainPts);
      ctx.lineWidth = 6 * a + 1;
      for (let b = 0; b < branches.length; b++) strokePolyline(ctx, branches[b]);

      // Pass 2: Crackling golden fairytale lightning body
      ctx.strokeStyle = `rgba(255, 224, 118, ${(a * 0.85).toFixed(3)})`;
      ctx.lineWidth = 4.8 * a + 1;
      strokePolyline(ctx, mainPts);
      ctx.lineWidth = 2.4 * a + 0.5;
      for (let b = 0; b < branches.length; b++) strokePolyline(ctx, branches[b]);

      // Pass 3: Razor-hot pure white core
      ctx.strokeStyle = `rgba(255, 255, 255, ${(a * 0.98).toFixed(3)})`;
      ctx.lineWidth = 1.9 * a + 0.4;
      strokePolyline(ctx, mainPts);
      ctx.lineWidth = 1.0 * a + 0.2;
      for (let b = 0; b < branches.length; b++) strokePolyline(ctx, branches[b]);

      // Node impact flares
      drawSoftGlow(ctx, seg.x2, seg.y2, 22 * a, '#c69cff', a * 0.55, 'lighter');
      drawSparkle4(ctx, seg.x2, seg.y2, 11 * a, t * 9 + s, '#fff9d6', a);
    }

    // Start node flare
    drawSoftGlow(ctx, segments[0].x1, segments[0].y1, 18 * a, '#ffe285', a * 0.65, 'lighter');
    endSpellOpacity(ctx, _prevSA);
  }

  // 5.7 Emerald-Gold Acorn Wisp Spirit
  function drawSpellAcorn(ctx, x, y, angle, trail, time, evolved) {
    ensureInit();
    const t = Number.isFinite(time) ? time : 0;
    const isEvo = Boolean(evolved);

    const _prevSA = beginSpellOpacity(ctx);
    ctx.globalCompositeOperation = 'lighter';

    // Undulating emerald-to-gold luminous wisp tail
    if (Array.isArray(trail) && trail.length >= 2) {
      const n = trail.length;
      ctx.lineCap = 'round';
      for (let i = 1; i < n; i++) {
        const p0 = trail[i - 1];
        const p1 = trail[i];
        if (!p0 || !p1 || Math.hypot(p1.x - p0.x, p1.y - p0.y) > 160) continue;
        const frac = i / (n - 1);
        const wave0 = Math.sin(t * 14 + i * 0.8) * (1 - frac) * 3.2;
        const wave1 = Math.sin(t * 14 + (i + 1) * 0.8) * (1 - frac) * 3.2;
        const rgb = isEvo
          ? lerpRGB([74, 248, 128], [240, 255, 168], frac)
          : lerpRGB([74, 240, 158], [255, 224, 110], frac);

        ctx.strokeStyle = rgbStr(rgb, frac * 0.55);
        ctx.lineWidth = (isEvo ? 3 : 2) + frac * (isEvo ? 9 : 8);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y + wave0);
        ctx.lineTo(p1.x, p1.y + wave1);
        ctx.stroke();

        ctx.strokeStyle = `rgba(248, 255, 225, ${(frac * 0.82).toFixed(3)})`;
        ctx.lineWidth = 1 + frac * 2.8;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y + wave0);
        ctx.lineTo(p1.x, p1.y + wave1);
        ctx.stroke();
      }
    }

    // Soft emerald-gold spirit halo
    const pulse = 0.9 + 0.1 * Math.sin(t * 9);
    drawSoftGlow(ctx, x, y, (isEvo ? 28 : 22) * pulse, isEvo ? '#7ef566' : '#5cf2a8', isEvo ? 0.52 : 0.40, 'lighter');
    drawSoftGlow(ctx, x, y, (isEvo ? 16 : 13) * pulse, '#ffe480', 0.55, 'lighter');

    // Painted magical acorn body
    ctx.globalCompositeOperation = 'source-over';
    ctx.translate(x, y);

    const spr = getWeaponSprite(isEvo ? 'wpn_acorn_evo' : 'wpn_acorn');
    if (spr) {
      // Both wpn_acorn and wpn_acorn_evo are painted pointing down-right (+45 deg) -> offset -PI/4!
      ctx.rotate((angle || 0) - Math.PI * 0.25);
      const drawSz = isEvo ? 44 : 34;
      ctx.drawImage(spr, -drawSz * 0.5, -drawSz * 0.5, drawSz, drawSz);
      ctx.globalCompositeOperation = 'lighter';
      drawSparkle4(ctx, Math.cos(t * 7) * 11, Math.sin(t * 7) * 9, 3.8, -t * 5, '#9effcc', 0.82);
    } else {
      ctx.rotate((angle || 0) * 0.25 + Math.sin(t * 8) * 0.14);

      // Golden-amber nut
      const nutGrad = ctx.createRadialGradient(-2.5, 1, 1, 0, 3, 9);
      nutGrad.addColorStop(0, '#fff7cf');
      nutGrad.addColorStop(0.55, '#ffd466');
      nutGrad.addColorStop(1, '#c8802a');
      ctx.fillStyle = nutGrad;
      ctx.beginPath();
      ctx.moveTo(-6.2, -1);
      ctx.quadraticCurveTo(-6.8, 7.5, 0, 10.2);
      ctx.quadraticCurveTo(6.8, 7.5, 6.2, -1);
      ctx.closePath();
      ctx.fill();

      // Emerald-bronze enchanted cap
      const capGrad = ctx.createLinearGradient(-8, -6, 8, 1);
      capGrad.addColorStop(0, '#36b877');
      capGrad.addColorStop(0.55, '#7c532d');
      capGrad.addColorStop(1, '#4b3119');
      ctx.fillStyle = capGrad;
      ctx.beginPath();
      ctx.ellipse(0, -2.2, 7.8, 4.4, 0, Math.PI, TAU);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#a8ffcf';
      ctx.lineWidth = 1.1;
      ctx.stroke();

      // Cute curved stem
      ctx.strokeStyle = '#d4ffba';
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -6.2);
      ctx.quadraticCurveTo(1.5, -9.8, 3.8, -9.4);
      ctx.stroke();

      // Specular glint + orbiting fairy spark
      ctx.globalCompositeOperation = 'lighter';
      drawSparkle4(ctx, -2.5, 2.2, 4.5, t * 4, '#ffffff', 0.9);
      drawSparkle4(ctx, Math.cos(t * 7) * 11, Math.sin(t * 7) * 9, 3.8, -t * 5, '#9effcc', 0.85);
    }

    endSpellOpacity(ctx, _prevSA);
  }

  // 5.8 High-Readability Crimson-Gold Boss Telegraph ('circle' | 'ring' | 'line' | 'cone')
  function drawBossTelegraph(ctx, x, y, radius, progress, type, time, extra) {
    ensureInit();
    const p = clamp(progress || 0, 0, 1);
    const t = Number.isFinite(time) ? time : 0;
    const kind = type || 'circle';
    const urgent = p > 0.82 ? (p - 0.82) / 0.18 : 0;
    const pulse = 0.82 + 0.18 * Math.sin(t * (10 + urgent * 14));

    ctx.save();

    if (kind === 'circle') {
      const r = Math.max(12, radius || 70);
      ctx.translate(x, y);

      // Crimson-rose hazard wash
      const g = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
      g.addColorStop(0, `rgba(255, 68, 96, ${(0.12 + p * 0.16).toFixed(3)})`);
      g.addColorStop(0.75, `rgba(220, 32, 74, ${(0.18 + p * 0.22).toFixed(3)})`);
      g.addColorStop(1, `rgba(255, 198, 92, ${(0.28 + urgent * 0.32).toFixed(3)})`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.fill();

      // Expanding inner charge disc showing exact strike timing
      ctx.fillStyle = `rgba(255, 92, 114, ${(0.20 + p * 0.26).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(0, 0, r * p, 0, TAU);
      ctx.fill();

      ctx.strokeStyle = `rgba(255, 224, 132, ${(0.55 + p * 0.45).toFixed(3)})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, r * p, 0, TAU);
      ctx.stroke();

      // Marching crimson-gold outer perimeter
      ctx.strokeStyle = urgent > 0.1 ? '#fff0b0' : '#ff4d6d';
      ctx.lineWidth = 3.0 + urgent * 1.5;
      ctx.setLineDash([12, 8]);
      ctx.lineDashOffset = -t * 48;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);

      // Crisp golden inner hair-ring
      ctx.strokeStyle = `rgba(255, 214, 112, ${(0.65 * pulse).toFixed(3)})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(4, r - 4), 0, TAU);
      ctx.stroke();

      // 4 cardinal danger chevrons pointing inward
      ctx.fillStyle = `rgba(255, 222, 128, ${(0.75 * pulse).toFixed(3)})`;
      for (let i = 0; i < 4; i++) {
        ctx.save();
        ctx.rotate(i * (Math.PI * 0.5) + t * 0.45);
        ctx.beginPath();
        ctx.moveTo(r - 12, 0);
        ctx.lineTo(r - 2, -5);
        ctx.lineTo(r - 2, 5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    } else if (kind === 'ring') {
      const outerR = Math.max(24, radius || 140);
      const innerR = (extra && Number.isFinite(extra.innerRadius))
        ? extra.innerRadius
        : outerR * 0.52;
      ctx.translate(x, y);

      // Donut fill (even-odd)
      ctx.fillStyle = `rgba(240, 48, 86, ${(0.18 + p * 0.24).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(0, 0, outerR, 0, TAU, false);
      ctx.arc(0, 0, innerR, 0, TAU, true);
      ctx.fill('evenodd');

      // Expanding wave inside the donut band
      const midR = lerp(innerR, outerR, p);
      ctx.strokeStyle = `rgba(255, 226, 134, ${(0.65 + p * 0.35).toFixed(3)})`;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(0, 0, midR, 0, TAU);
      ctx.stroke();

      // Marching borders on both inner & outer rings
      ctx.strokeStyle = urgent > 0.1 ? '#fff2b8' : '#ff5674';
      ctx.lineWidth = 2.8;
      ctx.setLineDash([11, 7]);
      ctx.lineDashOffset = -t * 52;
      ctx.beginPath();
      ctx.arc(0, 0, outerR, 0, TAU);
      ctx.stroke();
      ctx.lineDashOffset = t * 52;
      ctx.beginPath();
      ctx.arc(0, 0, innerR, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (kind === 'line') {
      // Flexible parameter support:
      // 1) extra = { x2, y2, width }
      // 2) extra = { angle, length, width }
      // 3) extra = { width }, radius = length (angle = 0) or extra = angle (number)
      let ang = 0;
      let len = Math.max(40, radius || 340);
      let width = 46;

      if (extra && typeof extra === 'object') {
        if (Number.isFinite(extra.x2) && Number.isFinite(extra.y2)) {
          ang = Math.atan2(extra.y2 - y, extra.x2 - x);
          len = Math.max(20, Math.hypot(extra.x2 - x, extra.y2 - y));
        } else {
          if (Number.isFinite(extra.angle)) ang = extra.angle;
          if (Number.isFinite(extra.length)) len = extra.length;
        }
        if (Number.isFinite(extra.width)) width = extra.width;
      } else if (typeof extra === 'number' && Number.isFinite(extra)) {
        ang = extra;
      }

      const hw = width * 0.5;
      ctx.translate(x, y);
      ctx.rotate(ang);

      // Base crimson danger corridor
      const lg = ctx.createLinearGradient(0, -hw, 0, hw);
      lg.addColorStop(0, `rgba(255, 206, 108, ${(0.34 + urgent * 0.25).toFixed(3)})`);
      lg.addColorStop(0.22, `rgba(245, 52, 88, ${(0.20 + p * 0.18).toFixed(3)})`);
      lg.addColorStop(0.78, `rgba(245, 52, 88, ${(0.20 + p * 0.18).toFixed(3)})`);
      lg.addColorStop(1, `rgba(255, 206, 108, ${(0.34 + urgent * 0.25).toFixed(3)})`);
      ctx.fillStyle = lg;
      ctx.fillRect(0, -hw, len, width);

      // Charging surge sweep along corridor
      ctx.fillStyle = `rgba(255, 96, 120, ${(0.24 + p * 0.28).toFixed(3)})`;
      ctx.fillRect(0, -hw, len * p, width);

      // Leading edge spark bar
      ctx.fillStyle = `rgba(255, 242, 178, ${(0.75 + urgent * 0.25).toFixed(3)})`;
      ctx.fillRect(len * p - 2.5, -hw, 5, width);

      // Animated golden chevrons indicating travel direction
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, -hw, len, width);
      ctx.clip();
      ctx.strokeStyle = `rgba(255, 224, 128, ${(0.42 * pulse).toFixed(3)})`;
      ctx.lineWidth = 2.2;
      const spacing = 42;
      const offset = (t * 95) % spacing;
      for (let cx = -spacing + offset; cx < len + spacing; cx += spacing) {
        ctx.beginPath();
        ctx.moveTo(cx - 10, -hw * 0.62);
        ctx.lineTo(cx + 6, 0);
        ctx.lineTo(cx - 10, hw * 0.62);
        ctx.stroke();
      }
      ctx.restore();

      // Marching hazard borders
      ctx.strokeStyle = urgent > 0.1 ? '#fff2b8' : '#ff5674';
      ctx.lineWidth = 2.6 + urgent * 1.2;
      ctx.setLineDash([12, 8]);
      ctx.lineDashOffset = -t * 60;
      ctx.strokeRect(0, -hw, len, width);
      ctx.setLineDash([]);
    } else if (kind === 'cone') {
      const r = Math.max(24, radius || 180);
      const ang = (extra && Number.isFinite(extra.angle)) ? extra.angle : 0;
      const spread = (extra && Number.isFinite(extra.spread)) ? extra.spread : 0.9;
      ctx.translate(x, y);

      ctx.fillStyle = `rgba(240, 56, 98, ${(0.16 + p * 0.16).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, r, ang - spread * 0.5, ang + spread * 0.5);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = `rgba(255, 112, 134, ${(0.24 + p * 0.28).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, r * p, ang - spread * 0.5, ang + spread * 0.5);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = urgent > 0.1 ? '#fff0b2' : '#ff6884';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, r, ang - spread * 0.5, ang + spread * 0.5);
      ctx.closePath();
      ctx.stroke();
    }

    ctx.restore();
  }

  // 5.9 Painterly Dew-Crystals (XP), Forest Berries, Fairy Magnet & Celestial Stardust
  function drawPickup(ctx, type, x, y, tier, time) {
    ensureInit();
    const t = Number.isFinite(time) ? time : 0;
    const bob = Math.sin(t * 4.4 + x * 0.05 + y * 0.03) * 3.0;
    const py = y + bob;

    ctx.save();

    // Soft ground shadow
    if (state.shadowStamp) {
      const sr = type === 'xp' || type === 'gem' ? (7.5 + (tier || 0) * 2.2) : 13;
      ctx.globalAlpha = 0.28;
      ctx.drawImage(state.shadowStamp, x - sr, y + 6 - sr * 0.42, sr * 2, sr * 0.84);
      ctx.globalAlpha = 1;
    }

    if (type === 'xp' || type === 'gem') {
      const tr = tier || 0;
      const size = tr >= 2 ? 12.2 : tr === 1 ? 9.4 : 7.4;
      const palette = tr >= 2
        ? { glow: '#ffd659', ink: 'rgba(110, 56, 12, 0.56)', deep: '#c8721a', mid: '#ffca44', light: '#fff8c4', spec: '#ffffff' }
        : tr === 1
          ? { glow: '#48f2a2', ink: 'rgba(12, 74, 48, 0.54)', deep: '#178c5a', mid: '#44e098', light: '#d8ffec', spec: '#f6fffb' }
          : { glow: '#5ae4ff', ink: 'rgba(14, 62, 96, 0.54)', deep: '#1978b0', mid: '#56d2ff', light: '#dcf8ff', spec: '#f6feff' };

      drawSoftGlow(ctx, x, py, size * 2.45, palette.glow, 0.44, 'lighter');

      ctx.translate(x, py);
      const w = size * 0.72;

      // Soft organic beveled crystal-dew silhouette (gentle curves instead of sharp geometric diamond!)
      const traceGem = () => {
        ctx.beginPath();
        ctx.moveTo(0, -size * 1.02);
        ctx.quadraticCurveTo(w * 0.88, -size * 0.46, w * 0.94, -size * 0.04);
        ctx.quadraticCurveTo(w * 0.72, size * 0.62, 0, size * 0.98);
        ctx.quadraticCurveTo(-w * 0.72, size * 0.62, -w * 0.94, -size * 0.04);
        ctx.quadraticCurveTo(-w * 0.88, -size * 0.46, 0, -size * 1.02);
        ctx.closePath();
      };

      // Rich painterly watercolor radial-linear fill
      const gemGrad = ctx.createRadialGradient(-w * 0.28, -size * 0.34, size * 0.10, 0, size * 0.06, size * 1.12);
      gemGrad.addColorStop(0.0, palette.light);
      gemGrad.addColorStop(0.45, palette.mid);
      gemGrad.addColorStop(1.0, palette.deep);
      traceGem();
      ctx.fillStyle = gemGrad;
      ctx.fill();

      // Soft translucent upper-left painterly bevel highlight
      const hiGrad = ctx.createLinearGradient(-w, -size, w * 0.4, size * 0.3);
      hiGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.76)');
      hiGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.18)');
      hiGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = hiGrad;
      ctx.beginPath();
      ctx.moveTo(0, -size * 0.94);
      ctx.quadraticCurveTo(-w * 0.78, -size * 0.42, -w * 0.84, -size * 0.04);
      ctx.quadraticCurveTo(-w * 0.25, size * 0.18, w * 0.18, -size * 0.12);
      ctx.closePath();
      ctx.fill();

      // Soft warm bounce light along lower rim
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-w * 0.45, size * 0.42);
      ctx.quadraticCurveTo(0, size * 0.86, w * 0.48, size * 0.38);
      ctx.stroke();

      // Gentle watercolor dark-ink contour (Ghibli style)
      traceGem();
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 1.35;
      ctx.lineJoin = 'round';
      ctx.stroke();

      // Glossy oval pinpoint specular + soft twinkling glint
      ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
      ctx.beginPath();
      ctx.ellipse(-w * 0.28, -size * 0.36, size * 0.16, size * 0.26, 0.36, 0, TAU);
      ctx.fill();
      const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * 5.2 + x * 0.1));
      ctx.globalCompositeOperation = 'lighter';
      drawSparkle4(ctx, -w * 0.30, -size * 0.48, (2.4 + tw * 2.4) * (tr >= 2 ? 1.25 : 1), t * 2, '#ffffff', tw * 0.92);
    } else if (type === 'stardust') {
      // Dedicated Celestial Stardust (pearl-lavender-gold sparkling star with orbital dust ring — distinct from XP!)
      const pulse = 0.90 + 0.10 * Math.sin(t * 5.4 + x * 0.07);
      drawSoftGlow(ctx, x, py, 26 * pulse, '#d4a6ff', 0.46, 'lighter');
      drawSoftGlow(ctx, x, py, 16 * pulse, '#fff2b8', 0.42, 'lighter');

      ctx.translate(x, py);

      // Tilted glowing golden-lavender orbital stardust ring
      ctx.save();
      ctx.rotate(-0.42 + Math.sin(t * 2.2) * 0.08);
      ctx.strokeStyle = 'rgba(255, 224, 138, 0.62)';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.ellipse(0, 0, 12.5, 4.8, 0, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(218, 182, 255, 0.48)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(0, 0, 14.0, 5.8, 0, 0.3, Math.PI + 0.3);
      ctx.stroke();
      ctx.restore();

      // Soft curved 4-point pearlescent fairytale star
      const traceStar = (rad, inner) => {
        ctx.beginPath();
        for (let i = 0; i < 4; i++) {
          const a = -Math.PI * 0.5 + i * (Math.PI * 0.5);
          const aNext = a + Math.PI * 0.25;
          const x0 = Math.cos(a) * rad, y0 = Math.sin(a) * rad;
          const xm = Math.cos(aNext) * inner, ym = Math.sin(aNext) * inner;
          if (i === 0) ctx.moveTo(x0, y0);
          else ctx.quadraticCurveTo(Math.cos(a - Math.PI * 0.25) * inner, Math.sin(a - Math.PI * 0.25) * inner, x0, y0);
          ctx.quadraticCurveTo(xm, ym, Math.cos(a + Math.PI * 0.5) * rad, Math.sin(a + Math.PI * 0.5) * rad);
        }
        ctx.closePath();
      };
      const sg = ctx.createRadialGradient(-2, -2, 1, 0, 0, 12.5);
      sg.addColorStop(0.0, '#ffffff');
      sg.addColorStop(0.36, '#fff6cc');
      sg.addColorStop(0.72, '#e2b8ff');
      sg.addColorStop(1.0, '#8d7ae6');
      traceStar(12.2 * pulse, 3.8 * pulse);
      ctx.fillStyle = sg;
      ctx.fill();
      ctx.strokeStyle = 'rgba(72, 46, 114, 0.48)';
      ctx.lineWidth = 1.25;
      ctx.lineJoin = 'round';
      ctx.stroke();

      // Tiny companion dust glints
      ctx.globalCompositeOperation = 'lighter';
      drawSparkle4(ctx, 8.5, -7.5, 3.8, t * 3.5, '#fff4b8', 0.90);
      drawSparkle4(ctx, -8.0, 6.5, 3.0, -t * 4.0, '#d8e8ff', 0.85);
    } else if (type === 'berry' || type === 'heal') {
      drawSoftGlow(ctx, x, py, 24, '#7af5b8', 0.42, 'lighter');

      ctx.translate(x, py);

      // Painterly curved stem & shaded botanical leaf
      ctx.strokeStyle = '#3b6b38';
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -5);
      ctx.quadraticCurveTo(1, -11, -3, -13);
      ctx.stroke();

      const leafG = ctx.createLinearGradient(0, -12, 12, -5);
      leafG.addColorStop(0, '#8cf5a2');
      leafG.addColorStop(0.55, '#3ec972');
      leafG.addColorStop(1, '#227a48');
      ctx.fillStyle = leafG;
      ctx.beginPath();
      ctx.moveTo(0, -6.5);
      ctx.quadraticCurveTo(6.5, -13.5, 12.5, -9.5);
      ctx.quadraticCurveTo(7.5, -3.5, 0, -6.5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(22, 62, 34, 0.52)';
      ctx.lineWidth = 1.1;
      ctx.stroke();

      // Plump watercolor forest berry cluster (3 soft-contoured glossy berries)
      const berries = [
        { bx: -5.0, by: 2.4, r: 5.8, c0: '#ff96cc', c1: '#b8256a' },
        { bx: 5.0,  by: 2.4, r: 5.8, c0: '#a6b0ff', c1: '#453db0' },
        { bx: 0,    by: -1.8, r: 6.4, c0: '#ffa2d4', c1: '#c82664' }
      ];
      for (let i = 0; i < berries.length; i++) {
        const b = berries[i];
        const bg = ctx.createRadialGradient(b.bx - 2.0, b.by - 2.2, 0.8, b.bx, b.by, b.r);
        bg.addColorStop(0, '#fff0f8');
        bg.addColorStop(0.32, b.c0);
        bg.addColorStop(0.85, b.c1);
        bg.addColorStop(1, 'rgba(66, 16, 48, 0.92)');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.arc(b.bx, b.by, b.r, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(54, 16, 42, 0.45)';
        ctx.lineWidth = 1.1;
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
        ctx.beginPath();
        ctx.ellipse(b.bx - 2.0, b.by - 2.2, 1.8, 1.1, -0.5, 0, TAU);
        ctx.fill();
      }

      ctx.globalCompositeOperation = 'lighter';
      drawSparkle4(ctx, 6.5, -4.5, 4.4, t * 3, '#c8ffe6', 0.84);
    } else if (type === 'magnet') {
      const pulse = 0.85 + 0.15 * Math.sin(t * 5.6);
      drawSoftGlow(ctx, x, py, 28 * pulse, '#ffd65c', 0.50, 'lighter');

      ctx.translate(x, py);

      // Soft pulsing golden attraction halo
      const waveP = (t * 1.1) % 1;
      ctx.strokeStyle = `rgba(255, 232, 132, ${((1 - waveP) * 0.56).toFixed(3)})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 10 + waveP * 15, 0, TAU);
      ctx.stroke();

      // Painterly antique-brass fairytale horseshoe magnet (warm contour + gradient + rounded gem tips)
      ctx.rotate(Math.sin(t * 3.5) * 0.16);
      ctx.lineCap = 'round';
      const traceU = () => {
        ctx.beginPath();
        ctx.moveTo(-8.8, 6.8);
        ctx.lineTo(-8.8, -1.2);
        ctx.arc(0, -1.2, 8.8, Math.PI, 0, false);
        ctx.lineTo(8.8, 6.8);
      };
      // Warm dark-ink contour
      traceU();
      ctx.strokeStyle = 'rgba(66, 36, 12, 0.65)';
      ctx.lineWidth = 8.0;
      ctx.stroke();

      // Burnished gold gradient arc
      const mg = ctx.createLinearGradient(-10, -10, 10, 8);
      mg.addColorStop(0.0, '#fff2ad');
      mg.addColorStop(0.45, '#ffca44');
      mg.addColorStop(1.0, '#c87e1e');
      traceU();
      ctx.strokeStyle = mg;
      ctx.lineWidth = 5.6;
      ctx.stroke();

      // Soft specular highlight along top arch
      ctx.strokeStyle = 'rgba(255, 252, 224, 0.85)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, -1.2, 8.8, Math.PI + 0.3, -0.3, false);
      ctx.stroke();

      // Rounded ruby & sapphire gem tips (no rigid fillRect!)
      for (const tip of [
        { tx: -8.8, c0: '#ffb2c2', c1: '#e0365a' },
        { tx: 8.8,  c0: '#b8ecff', c1: '#288ce0' }
      ]) {
        const tg = ctx.createRadialGradient(tip.tx - 1, 5.2, 0.5, tip.tx, 6.2, 4.2);
        tg.addColorStop(0, tip.c0);
        tg.addColorStop(1, tip.c1);
        ctx.fillStyle = tg;
        ctx.beginPath();
        ctx.arc(tip.tx, 6.5, 3.6, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(50, 26, 16, 0.55)';
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }

      // Orbiting fairy sparks
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 3; i++) {
        const a = t * 3.6 + i * (TAU / 3);
        drawSparkle4(ctx, Math.cos(a) * 15, Math.sin(a) * 12, 4.2, a, '#fff7c4', 0.88);
      }
    } else if (type === 'chest') {
      drawSoftGlow(ctx, x, py, 32, '#ffd864', 0.52, 'lighter');
      ctx.translate(x, py);
      ctx.fillStyle = '#8b4e24';
      ctx.beginPath();
      ctx.roundRect(-14, -9, 28, 19, 5);
      ctx.fill();
      ctx.strokeStyle = '#ffd966';
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.fillStyle = '#ffd966';
      ctx.fillRect(-14, -2, 28, 3);
      ctx.beginPath();
      ctx.arc(0, 0, 3.8, 0, TAU);
      ctx.fill();
      ctx.globalCompositeOperation = 'lighter';
      drawSparkle4(ctx, 0, -11, 6, t * 3, '#fff7cc', 0.9);
    }

    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // 5B. Expanded Fairytale Spells, Evolutions, Shrines, Boss Projectiles & Revive
  // ---------------------------------------------------------------------------

  // Helper: Crisp 5-lobe maple leaf path centered at (0, 0)
  function drawMapleLeafPath(ctx, r) {
    ctx.beginPath();
    ctx.moveTo(0, r * 0.95);
    ctx.lineTo(-r * 0.14, r * 0.42);
    ctx.lineTo(-r * 0.85, r * 0.36);
    ctx.lineTo(-r * 0.44, -r * 0.02);
    ctx.lineTo(-r * 0.92, -r * 0.32);
    ctx.lineTo(-r * 0.32, -r * 0.34);
    ctx.lineTo(0, -r * 1.02);
    ctx.lineTo(r * 0.32, -r * 0.34);
    ctx.lineTo(r * 0.92, -r * 0.32);
    ctx.lineTo(r * 0.44, -r * 0.02);
    ctx.lineTo(r * 0.85, r * 0.36);
    ctx.lineTo(r * 0.14, r * 0.42);
    ctx.closePath();
  }

  // Helper: Delicate 6-spoke frost crystal / snowflake glyph
  function drawSnowflakeGlyph(ctx, x, y, r, rot, color, alpha) {
    const a = alpha * state.activeSpellAlpha;
    if (a <= 0.01 || r <= 0.5) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.strokeStyle = color;
    ctx.globalAlpha = clamp(a, 0, 1);
    ctx.lineWidth = Math.max(0.9, r * 0.16);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI;
      const ca = Math.cos(ang) * r;
      const sa = Math.sin(ang) * r;
      ctx.moveTo(-ca, -sa);
      ctx.lineTo(ca, sa);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Helper: Procedural geometric rune glyph (zero font dependencies)
  function drawRuneGlyph(ctx, idx, x, y, size, color, alpha) {
    const a = alpha * state.activeSpellAlpha;
    if (a <= 0.01) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = color;
    ctx.globalAlpha = clamp(a, 0, 1);
    ctx.lineWidth = Math.max(1.2, size * 0.18);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const s = size * 0.5;
    const m = Math.abs(idx | 0) % 8;
    ctx.beginPath();
    if (m === 0) {
      ctx.moveTo(0, -s); ctx.lineTo(0, s);
      ctx.moveTo(0, -s * 0.6); ctx.lineTo(s * 0.65, -s * 0.1);
      ctx.moveTo(0, -s * 0.1); ctx.lineTo(s * 0.55, s * 0.4);
    } else if (m === 1) {
      ctx.moveTo(0, -s); ctx.lineTo(s * 0.6, 0); ctx.lineTo(0, s); ctx.lineTo(-s * 0.6, 0); ctx.closePath();
    } else if (m === 2) {
      ctx.moveTo(-s * 0.5, s); ctx.lineTo(0, -s); ctx.lineTo(s * 0.5, s);
      ctx.moveTo(-s * 0.35, s * 0.2); ctx.lineTo(s * 0.35, s * 0.2);
    } else if (m === 3) {
      ctx.moveTo(0, -s); ctx.lineTo(0, s);
      ctx.moveTo(-s * 0.6, -s * 0.35); ctx.lineTo(0, s * 0.1); ctx.lineTo(s * 0.6, -s * 0.35);
    } else if (m === 4) {
      ctx.moveTo(-s * 0.5, -s); ctx.lineTo(s * 0.5, s);
      ctx.moveTo(s * 0.5, -s); ctx.lineTo(-s * 0.5, s);
    } else if (m === 5) {
      ctx.moveTo(0, -s); ctx.lineTo(0, s);
      ctx.moveTo(0, -s * 0.8); ctx.lineTo(s * 0.55, -s * 0.25); ctx.lineTo(0, s * 0.2);
    } else if (m === 6) {
      ctx.moveTo(-s * 0.55, -s * 0.7); ctx.lineTo(s * 0.55, -s * 0.7);
      ctx.lineTo(-s * 0.55, s * 0.7); ctx.lineTo(s * 0.55, s * 0.7);
    } else {
      ctx.moveTo(0, -s); ctx.lineTo(0, s);
      ctx.moveTo(-s * 0.55, -s * 0.3); ctx.lineTo(s * 0.55, s * 0.3);
      ctx.moveTo(-s * 0.55, s * 0.3); ctx.lineTo(s * 0.55, -s * 0.3);
    }
    ctx.stroke();
    ctx.restore();
  }

  // 5.10 Flying Burning Fairytale Lantern (+ Phoenix Lantern evolution)
  function drawSpellLantern(ctx, x, y, angle, time, evolved) {
    ensureInit();
    const t = Number.isFinite(time) ? time : 0;
    const ang = Number.isFinite(angle) ? angle : 0;
    const isEvo = !!evolved;
    const scale = isEvo ? 1.24 : 1.0;
    const flicker = 0.9 + 0.1 * Math.sin(t * 14 + x * 0.04);

    const _prevSA = beginSpellOpacity(ctx);

    // 1. Trailing glowing ember wake flowing backward from lantern flight direction
    const bx = -Math.cos(ang);
    const by = -Math.sin(ang);
    const px = -by;
    const py = bx;

    ctx.globalCompositeOperation = 'lighter';
    const wakeLen = (isEvo ? 54 : 38) * scale;
    const wakeGrad = ctx.createLinearGradient(x, y, x + bx * wakeLen, y + by * wakeLen);
    if (isEvo) {
      wakeGrad.addColorStop(0, 'rgba(255, 240, 175, 0.78)');
      wakeGrad.addColorStop(0.45, 'rgba(255, 118, 86, 0.48)');
      wakeGrad.addColorStop(1, 'rgba(255, 62, 132, 0)');
    } else {
      wakeGrad.addColorStop(0, 'rgba(255, 224, 128, 0.70)');
      wakeGrad.addColorStop(0.5, 'rgba(255, 136, 42, 0.38)');
      wakeGrad.addColorStop(1, 'rgba(220, 68, 18, 0)');
    }
    ctx.strokeStyle = wakeGrad;
    ctx.lineWidth = (isEvo ? 12 : 9) * scale;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(
      x + bx * wakeLen * 0.5 + px * Math.sin(t * 12) * 5,
      y + by * wakeLen * 0.5 + py * Math.sin(t * 12) * 5,
      x + bx * wakeLen,
      y + by * wakeLen
    );
    ctx.stroke();

    // Floating sparks in ember wake
    const emberCount = isEvo ? 7 : 5;
    for (let i = 0; i < emberCount; i++) {
      const p = (t * 2.4 + i / emberCount) % 1;
      const dist = 10 + p * wakeLen * 1.15;
      const sway = Math.sin(t * 9 + i * 2.3) * (3 + p * 9);
      const ex = x + bx * dist + px * sway;
      const ey = y + by * dist + py * sway - p * 6;
      const ea = (1 - p) * 0.92;
      ctx.fillStyle = isEvo
        ? (i % 2 === 0 ? `rgba(255, 232, 138, ${ea.toFixed(3)})` : `rgba(255, 122, 152, ${ea.toFixed(3)})`)
        : `rgba(255, 198, 92, ${ea.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(ex, ey, (1.4 + (1 - p) * 1.8) * scale, 0, TAU);
      ctx.fill();
    }

    // 2. Warm additive flame halos
    drawSoftGlow(ctx, x, y, 36 * scale * flicker, isEvo ? '#ff6288' : '#ff8a2b', isEvo ? 0.52 : 0.42, 'lighter');
    drawSoftGlow(ctx, x, y, 21 * scale * flicker, '#ffe48a', 0.68, 'lighter');

    // 3. Lantern body (gently leans with velocity while staying gracefully fairytale-upright)
    ctx.translate(x, y);
    const lean = Math.cos(ang) * 0.24 + Math.sin(t * 7) * 0.06;
    ctx.rotate(lean);

    const spr = getWeaponSprite(isEvo ? 'wpn_lantern_evo' : 'wpn_lantern');
    if (spr) {
      ctx.globalCompositeOperation = 'source-over';
      const drawSz = isEvo ? 54 : 46;
      ctx.drawImage(spr, -drawSz * 0.5, -drawSz * 0.5, drawSz, drawSz);
      ctx.globalCompositeOperation = 'lighter';
      drawSparkle4(ctx, 0, -2, (isEvo ? 7.5 : 5.5) * flicker, t * 3, '#fffdf0', 0.85);
    } else {
      ctx.scale(scale, scale);

      // Evolved Phoenix Lantern: twin radiant golden-flame feather wings!
      if (isEvo) {
        const wingBeat = Math.sin(t * 18) * 0.28;
        ctx.globalCompositeOperation = 'lighter';
        for (let side = -1; side <= 1; side += 2) {
          ctx.save();
          ctx.scale(side, 1);
          ctx.rotate(-0.2 + wingBeat);
          const wg = ctx.createLinearGradient(6, 0, 26, -12);
          wg.addColorStop(0, 'rgba(255, 244, 178, 0.92)');
          wg.addColorStop(0.55, 'rgba(255, 140, 62, 0.72)');
          wg.addColorStop(1, 'rgba(255, 68, 124, 0)');
          ctx.fillStyle = wg;
          ctx.beginPath();
          ctx.moveTo(6, 2);
          ctx.quadraticCurveTo(18, -12, 27, -7);
          ctx.quadraticCurveTo(21, 0, 23, 5);
          ctx.quadraticCurveTo(14, 7, 6, 4);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }

      // Hanging golden silk tassel beneath lantern
      ctx.globalCompositeOperation = 'source-over';
      const tasselSway = Math.sin(t * 9 - lean * 2) * 3.5;
      ctx.strokeStyle = isEvo ? '#ff9eb8' : '#ffd262';
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 10.5);
      ctx.quadraticCurveTo(tasselSway * 0.5, 15, tasselSway, 19.5);
      ctx.stroke();

      // Glowing paper/glass lantern belly
      const bodyGrad = ctx.createRadialGradient(-1.5, -1, 1.2, 0, 0, 11.5);
      if (isEvo) {
        bodyGrad.addColorStop(0, '#ffffff');
        bodyGrad.addColorStop(0.42, '#ffea86');
        bodyGrad.addColorStop(0.78, '#ff7346');
        bodyGrad.addColorStop(1, '#c42458');
      } else {
        bodyGrad.addColorStop(0, '#fffce2');
        bodyGrad.addColorStop(0.46, '#ffcf5c');
        bodyGrad.addColorStop(0.82, '#f07224');
        bodyGrad.addColorStop(1, '#a83614');
      }
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.ellipse(0, 0, 8.8, 10.4, 0, 0, TAU);
      ctx.fill();

      // Delicate lantern ribs & warm gold rim
      ctx.strokeStyle = isEvo ? 'rgba(255, 238, 175, 0.85)' : 'rgba(138, 56, 20, 0.55)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(0, 0, 4.3, 10.1, 0, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = '#ffe9a6';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 8.8, 10.4, 0, 0, TAU);
      ctx.stroke();

      // Ornate bronze-gold top and bottom caps + bail ring
      ctx.fillStyle = isEvo ? '#ffcb52' : '#5e341c';
      ctx.fillRect(-5.6, -11.4, 11.2, 2.8);
      ctx.fillRect(-4.6, 8.8, 9.2, 2.4);
      ctx.strokeStyle = '#ffdf84';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(0, -13.2, 2.5, Math.PI, TAU);
      ctx.stroke();

      // Bright inner dancing flame core
      ctx.globalCompositeOperation = 'lighter';
      drawSparkle4(ctx, 0, -1, (isEvo ? 7.8 : 5.8) * flicker, t * 3, '#fffdf0', 0.95);
    }

    endSpellOpacity(ctx, _prevSA);
  }

  // 5.11 Pulsing Ground Fire Pool / Phoenix Fire Pool with Rising Sparks
  function drawSpellFirePool(ctx, x, y, radius, alpha, time, evolved) {
    ensureInit();
    const a = clamp(alpha !== undefined ? alpha : 1, 0, 1);
    if (a <= 0.01) return;
    const t = Number.isFinite(time) ? time : 0;
    const r = Math.max(16, radius || 56);
    const isEvo = !!evolved;
    const pulse = 0.92 + 0.08 * Math.sin(t * 6.5 + x * 0.02);

    const _prevSA = beginSpellOpacity(ctx);

    // 1. Soft wide additive thermal floor glow
    drawSoftGlow(ctx, x, y, r * 1.32 * pulse, isEvo ? '#ff5882' : '#ff7b24', a * 0.36, 'lighter');
    drawSoftGlow(ctx, x, y, r * 0.92 * pulse, '#ffd25a', a * 0.42, 'lighter');

    ctx.translate(x, y);

    // 2. Warm translucent fire-pool base disc
    const bg = ctx.createRadialGradient(0, 0, r * 0.08, 0, 0, r);
    if (isEvo) {
      bg.addColorStop(0.0, `rgba(255, 250, 210, ${(0.58 * a).toFixed(3)})`);
      bg.addColorStop(0.38, `rgba(255, 194, 68, ${(0.44 * a).toFixed(3)})`);
      bg.addColorStop(0.76, `rgba(255, 76, 98, ${(0.32 * a).toFixed(3)})`);
      bg.addColorStop(1.0, 'rgba(186, 28, 96, 0)');
    } else {
      bg.addColorStop(0.0, `rgba(255, 242, 178, ${(0.50 * a).toFixed(3)})`);
      bg.addColorStop(0.45, `rgba(255, 152, 46, ${(0.38 * a).toFixed(3)})`);
      bg.addColorStop(0.82, `rgba(218, 62, 18, ${(0.24 * a).toFixed(3)})`);
      bg.addColorStop(1.0, 'rgba(160, 28, 12, 0)');
    }
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();

    // 3. Counter-rotating undulating flame perimeter waves
    ctx.globalCompositeOperation = 'lighter';
    const waveSegs = 28;
    for (let layer = 0; layer < 2; layer++) {
      const dir = layer === 0 ? 1 : -1;
      const baseR = r * (layer === 0 ? 0.88 : 0.64) * pulse;
      ctx.beginPath();
      for (let i = 0; i <= waveSegs; i++) {
        const ang = (i / waveSegs) * TAU;
        const ripple = Math.sin(ang * (layer === 0 ? 7 : 5) + t * (4.6 + layer * 1.8) * dir) * (r * 0.075);
        const px = Math.cos(ang) * (baseR + ripple);
        const py = Math.sin(ang) * (baseR + ripple);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.strokeStyle = layer === 0
        ? (isEvo ? `rgba(255, 134, 152, ${(0.62 * a).toFixed(3)})` : `rgba(255, 166, 62, ${(0.58 * a).toFixed(3)})`)
        : `rgba(255, 236, 148, ${(0.68 * a).toFixed(3)})`;
      ctx.lineWidth = layer === 0 ? 2.6 : 1.9;
      ctx.stroke();
    }

    // Evolved Phoenix Fire Pool: sacred rotating phoenix rune ring around perimeter
    if (isEvo) {
      ctx.save();
      ctx.rotate(t * 0.85);
      ctx.strokeStyle = `rgba(255, 224, 122, ${(0.52 * a).toFixed(3)})`;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([7, 7]);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.96, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // 4. Rising fire sparks & flame wisps
    const sparkCount = isEvo ? 11 : 8;
    for (let i = 0; i < sparkCount; i++) {
      const seed = hash1(i * 43 + Math.round(x * 0.1 + y * 0.1));
      const p = (t * (0.95 + seed * 0.65) + i / sparkCount) % 1;
      const lift = Math.sin(p * Math.PI);
      const ang = seed * TAU + t * (isEvo ? 1.1 : 0.45);
      const dist = r * (0.15 + hash1(i * 19 + 7) * 0.72) * (1 - p * 0.25);
      const sx = Math.cos(ang) * dist + Math.sin(t * 5 + i * 2) * 4;
      const sy = Math.sin(ang) * dist - p * (isEvo ? 38 : 28);
      const sz = (2.0 + (1 - p) * 2.8) * (isEvo ? 1.2 : 1.0);

      if (i % 3 === 0) {
        drawSparkle4(ctx, sx, sy, sz * 1.9, t * 4 + i, isEvo ? '#ffe8a8' : '#ffd878', lift * a * 0.9);
      } else {
        ctx.fillStyle = isEvo && i % 2 === 1
          ? `rgba(255, 126, 168, ${(lift * a * 0.88).toFixed(3)})`
          : `rgba(255, 214, 96, ${(lift * a * 0.88).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(sx, sy, sz * 0.65, sz * 1.25, 0, 0, TAU);
        ctx.fill();
      }
    }

    endSpellOpacity(ctx, _prevSA);
  }

  // 5.12 Gleaming Silver-Blue (or Crimson Blood Eclipse) Lunar Crescent Blade with Starry Wake
  function drawSpellCrescent(ctx, x, y, angle, radius, alpha, time, evolved) {
    ensureInit();
    const a = clamp(alpha !== undefined ? alpha : 1, 0, 1);
    if (a <= 0.01) return;
    const t = Number.isFinite(time) ? time : 0;
    const ang = Number.isFinite(angle) ? angle : 0;
    const r = Math.max(12, radius || 28);
    const evo = Boolean(evolved);

    const _prevSA = beginSpellOpacity(ctx);
    ctx.translate(x, y);
    ctx.rotate(ang);

    // 1. Soft moonlit cyan-indigo (or crimson-violet Blood Eclipse) glow
    ctx.globalCompositeOperation = 'lighter';
    drawSoftGlow(ctx, r * 0.15, 0, r * 1.55, evo ? '#ff3a66' : '#68d8ff', a * 0.50, 'lighter');
    drawSoftGlow(ctx, r * 0.28, 0, r * 0.95, evo ? '#a84cff' : '#d2c2ff', a * 0.44, 'lighter');

    // 2. Trailing starry moonlit afterimage arcs
    for (let k = 1; k <= 2; k++) {
      const offX = -k * r * 0.34;
      const ka = a * (0.44 / k);
      ctx.strokeStyle = evo
        ? (k === 1 ? `rgba(255, 86, 128, ${ka.toFixed(3)})` : `rgba(176, 72, 235, ${ka.toFixed(3)})`)
        : (k === 1 ? `rgba(150, 232, 255, ${ka.toFixed(3)})` : `rgba(176, 162, 255, ${ka.toFixed(3)})`);
      ctx.lineWidth = Math.max(1.2, (r * 0.16) / k);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(offX, 0, r * (0.94 - k * 0.06), -Math.PI * 0.46, Math.PI * 0.46);
      ctx.stroke();
    }

    // Starry wake dust motes behind the blade
    for (let i = 0; i < 6; i++) {
      const frac = (i + 0.5) / 6;
      const sx = -r * (0.35 + frac * 1.35) + Math.sin(t * 14 + i * 2.1) * 3;
      const sy = Math.sin(i * 1.7 + t * 6) * r * (0.72 - frac * 0.28);
      const tw = 0.45 + 0.55 * Math.abs(Math.sin(t * 9 + i * 1.9));
      drawSparkle4(
        ctx,
        sx,
        sy,
        (2.4 + (1 - frac) * 3.4) * tw,
        t * 5 + i,
        evo ? (i % 2 === 0 ? '#ffd0dc' : '#d48aff') : (i % 2 === 0 ? '#e6faff' : '#d2ccff'),
        a * (1 - frac * 0.65) * tw
      );
    }

    // 3. Razor-sharp gleaming silver-blue (or crimson ruby) crescent blade geometry
    ctx.globalCompositeOperation = 'source-over';
    const bladeGrad = ctx.createLinearGradient(-r * 0.2, -r, r, r * 0.4);
    if (evo) {
      bladeGrad.addColorStop(0.0, `rgba(178, 22, 72, ${(0.95 * a).toFixed(3)})`);
      bladeGrad.addColorStop(0.45, `rgba(255, 72, 118, ${(0.98 * a).toFixed(3)})`);
      bladeGrad.addColorStop(0.75, `rgba(255, 226, 236, ${(1.0 * a).toFixed(3)})`);
      bladeGrad.addColorStop(1.0, `rgba(196, 62, 180, ${(0.94 * a).toFixed(3)})`);
    } else {
      bladeGrad.addColorStop(0.0, `rgba(130, 212, 255, ${(0.95 * a).toFixed(3)})`);
      bladeGrad.addColorStop(0.45, `rgba(224, 248, 255, ${(0.98 * a).toFixed(3)})`);
      bladeGrad.addColorStop(0.75, `rgba(255, 255, 255, ${(1.0 * a).toFixed(3)})`);
      bladeGrad.addColorStop(1.0, `rgba(166, 206, 255, ${(0.92 * a).toFixed(3)})`);
    }

    ctx.fillStyle = bladeGrad;
    ctx.beginPath();
    ctx.arc(0, 0, r, -Math.PI * 0.54, Math.PI * 0.54, false);
    ctx.quadraticCurveTo(r * 0.34, r * 0.44, r * 0.42, 0);
    ctx.quadraticCurveTo(r * 0.34, -r * 0.44, Math.cos(-Math.PI * 0.54) * r, Math.sin(-Math.PI * 0.54) * r);
    ctx.closePath();
    ctx.fill();

    // 4. Crisp leading cutting edge & tip glints
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = evo
      ? `rgba(255, 224, 236, ${(0.96 * a).toFixed(3)})`
      : `rgba(255, 255, 255, ${(0.95 * a).toFixed(3)})`;
    ctx.lineWidth = Math.max(1.8, r * 0.08);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.99, -Math.PI * 0.52, Math.PI * 0.52);
    ctx.stroke();

    drawSparkle4(ctx, r * 0.92, 0, r * 0.32, t * 4, '#ffffff', a * 0.95);
    drawSparkle4(ctx, Math.cos(Math.PI * 0.52) * r, Math.sin(Math.PI * 0.52) * r, r * 0.18, -t * 5, evo ? '#ff9eb8' : '#c6f4ff', a * 0.8);
    drawSparkle4(ctx, Math.cos(-Math.PI * 0.52) * r, Math.sin(-Math.PI * 0.52) * r, r * 0.18, t * 5, '#c6f4ff', a * 0.8);

    endSpellOpacity(ctx, _prevSA);
  }

  // 5.13 Expanding Golden Musical Harp Wave (+ Astral Symphony evolution)
  function drawSpellHarpWave(ctx, x, y, radius, progress, time, evolved) {
    ensureInit();
    const p = clamp(progress || 0, 0, 1);
    const inv = 1 - p;
    const fade = Math.min(1, p * 5.0) * Math.pow(inv, 0.52);
    if (fade <= 0.01) return;

    const t = Number.isFinite(time) ? time : 0;
    const isEvo = !!evolved;
    const easeOut = 1 - Math.pow(1 - p, 2.25);
    const r = Math.max(14, (radius || 96) * (0.24 + 0.76 * easeOut));

    const _prevSA = beginSpellOpacity(ctx);
    ctx.translate(x, y);

    // 1. Soft harmonic inner resonance wash
    const wash = ctx.createRadialGradient(0, 0, r * 0.45, 0, 0, r);
    if (isEvo) {
      wash.addColorStop(0, 'rgba(170, 130, 255, 0)');
      wash.addColorStop(0.74, `rgba(164, 136, 255, ${(0.12 * fade).toFixed(3)})`);
      wash.addColorStop(0.94, `rgba(255, 224, 124, ${(0.24 * fade).toFixed(3)})`);
      wash.addColorStop(1, 'rgba(255, 248, 210, 0)');
    } else {
      wash.addColorStop(0, 'rgba(255, 228, 128, 0)');
      wash.addColorStop(0.75, `rgba(255, 216, 98, ${(0.11 * fade).toFixed(3)})`);
      wash.addColorStop(0.95, `rgba(255, 240, 168, ${(0.22 * fade).toFixed(3)})`);
      wash.addColorStop(1, 'rgba(255, 250, 214, 0)');
    }
    ctx.fillStyle = wash;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();

    // 2. Vibrating plucked-string harmonic soundwave ring
    ctx.globalCompositeOperation = 'lighter';
    const segs = 48;
    const amp = (3.5 + (isEvo ? 2.5 : 0)) * inv;
    ctx.beginPath();
    for (let i = 0; i <= segs; i++) {
      const ang = (i / segs) * TAU;
      const vib = Math.sin(ang * (isEvo ? 12 : 8) + t * 14) * amp;
      const px = Math.cos(ang) * (r + vib);
      const py = Math.sin(ang) * (r + vib);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.strokeStyle = isEvo
      ? `rgba(255, 232, 146, ${(0.88 * fade).toFixed(3)})`
      : `rgba(255, 224, 114, ${(0.85 * fade).toFixed(3)})`;
    ctx.lineWidth = (isEvo ? 3.8 : 3.0) * (0.5 + 0.5 * inv);
    ctx.stroke();

    // Crisp golden-white secondary stave rings
    const ringOffsets = isEvo ? [0.93, 0.85, 0.77] : [0.91, 0.82];
    for (let k = 0; k < ringOffsets.length; k++) {
      ctx.strokeStyle = isEvo && k === 1
        ? `rgba(148, 228, 255, ${(0.56 * fade).toFixed(3)})`
        : isEvo && k === 2
          ? `rgba(208, 152, 255, ${(0.52 * fade).toFixed(3)})`
          : `rgba(255, 244, 188, ${(0.52 * fade).toFixed(3)})`;
      ctx.lineWidth = 1.45;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(4, r * ringOffsets[k]), 0, TAU);
      ctx.stroke();
    }

    // 3. Floating luminous musical notes (♪, ♫) ascending around the wave crest
    const noteCount = isEvo ? 9 : 6;
    const canDrawText = typeof ctx.fillText === 'function';
    if (canDrawText) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
    }

    for (let i = 0; i < noteCount; i++) {
      const ang = (i / noteCount) * TAU + p * (isEvo ? 0.95 : 0.55) + t * 0.4;
      const nr = r * (0.94 + Math.sin(i * 2.3) * 0.08);
      const nx = Math.cos(ang) * nr;
      const ny = Math.sin(ang) * nr - p * 18 - Math.sin(t * 5 + i) * 3;
      const noteCol = isEvo
        ? (i % 3 === 0 ? '#fff6c2' : i % 3 === 1 ? '#b2f4ff' : '#e8beff')
        : (i % 2 === 0 ? '#fff8cc' : '#ffdf78');

      drawSoftGlow(ctx, nx, ny, isEvo ? 16 : 13, noteCol, fade * 0.52, 'lighter');

      if (canDrawText) {
        const fontSize = Math.round((isEvo ? 17 : 15) * (0.85 + 0.25 * Math.sin(p * Math.PI)));
        ctx.font = `700 ${fontSize}px Georgia, serif`;
        ctx.fillStyle = noteCol;
        ctx.globalAlpha = clamp(fade * 0.96 * state.activeSpellAlpha, 0, 1);
        ctx.fillText(i % 2 === 0 ? '♪' : '♫', nx, ny);
      } else {
        drawSparkle4(ctx, nx, ny, 5.5, t * 3 + i, noteCol, fade);
      }
    }
    ctx.globalAlpha = clamp(state.activeSpellAlpha, 0, 1);

    // 4. Shimmering harmonic stardust sparks along crest
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * TAU - t * 0.9 + 0.5;
      drawSparkle4(
        ctx,
        Math.cos(ang) * r,
        Math.sin(ang) * r,
        4.6 * fade,
        t * 4 + i,
        isEvo && i % 2 === 1 ? '#d8c4ff' : '#fffbe0',
        fade * 0.85
      );
    }

    endSpellOpacity(ctx, _prevSA);
  }

  // 5.14 Adorable Glowing Golden Spirit Bee with Fluttering Wings & Honey Trail
  function drawSpellBee(ctx, x, y, angle, trail, time, evolved) {
    ensureInit();
    const t = Number.isFinite(time) ? time : 0;
    const ang = Number.isFinite(angle) ? angle : 0;
    const isEvo = Boolean(evolved);

    const _prevSA = beginSpellOpacity(ctx);

    // 1. Warm honey-gold luminous tapered ribbon trail
    ctx.globalCompositeOperation = 'lighter';
    drawTaperedRibbon(
      ctx,
      trail,
      isEvo ? 8.0 : 6.5,
      isEvo ? 'rgba(255, 184, 42, 0.64)' : 'rgba(255, 194, 52, 0.58)',
      'rgba(255, 250, 200, 0.88)',
      x,
      y
    );

    if (Array.isArray(trail) && trail.length > 2) {
      for (let i = 1; i < trail.length; i += 2) {
        const pt = trail[i];
        if (!pt) continue;
        const frac = i / trail.length;
        ctx.fillStyle = `rgba(255, 232, 126, ${(frac * 0.72).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(pt.x + Math.sin(t * 16 + i) * 3, pt.y + Math.cos(t * 16 + i) * 3, 1.5 * frac + 0.6, 0, TAU);
        ctx.fill();
      }
    }

    // 2. Soft golden spirit aura
    const pulse = 0.9 + 0.1 * Math.sin(t * 14 + x * 0.08);
    drawSoftGlow(ctx, x, y, (isEvo ? 24 : 20) * pulse, isEvo ? '#ffc438' : '#ffd654', isEvo ? 0.44 : 0.36, 'lighter');

    const bob = Math.sin(t * 22 + x * 0.05) * 1.5;
    const spr = getWeaponSprite(isEvo ? 'wpn_bee_evo' : 'wpn_bee');
    if (spr) {
      // Upright chibi Studio Ghibli bee: flipX when flying left so it never turns upside-down!
      const flipX = Math.cos(ang) < 0;
      const tilt = Math.sin(ang) * 0.28 * (flipX ? -1 : 1);
      const buzz = 1 + Math.sin(t * 48 + x * 0.12) * 0.06;
      const drawSz = isEvo ? 40 : 35;
      ctx.globalCompositeOperation = 'source-over';
      ctx.translate(x, y + bob);
      ctx.rotate(tilt);
      if (flipX) ctx.scale(-1, 1);
      ctx.drawImage(spr, -drawSz * 0.5 * buzz, -drawSz * 0.5, drawSz * buzz, drawSz);
    } else {
      // 3. Cute glowing fairy bee body (procedural fallback)
      ctx.translate(x, y);
      ctx.rotate(ang);
      ctx.translate(0, bob);

      // Rapidly fluttering translucent iridescent wings
      const flap = Math.sin(t * 52 + x * 0.15) * 0.45;
      ctx.globalCompositeOperation = 'lighter';
      for (let side = -1; side <= 1; side += 2) {
        ctx.save();
        ctx.scale(1, side);
        ctx.rotate(-0.42 + flap);
        ctx.fillStyle = 'rgba(226, 252, 255, 0.68)';
        ctx.beginPath();
        ctx.ellipse(-1.2, -7.2, 5.8, 3.3, -0.3, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.82)';
        ctx.lineWidth = 0.85;
        ctx.stroke();
        ctx.restore();
      }

      // Plump honey-gold oval abdomen
      ctx.globalCompositeOperation = 'source-over';
      const bodyGrad = ctx.createRadialGradient(2.2, -1.5, 1, 0, 0, 8.5);
      bodyGrad.addColorStop(0, '#fffbe0');
      bodyGrad.addColorStop(0.48, '#ffd94e');
      bodyGrad.addColorStop(1, '#dc8618');
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.ellipse(0, 0, 7.6, 5.4, 0, 0, TAU);
      ctx.fill();

      // Cute warm-amber stripes
      ctx.strokeStyle = '#5c3110';
      ctx.lineWidth = 1.9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-2.4, -4.4);
      ctx.lineTo(-2.4, 4.4);
      ctx.moveTo(1.2, -4.6);
      ctx.lineTo(1.2, 4.6);
      ctx.stroke();

      // Tiny glowing stinger & sweet antennae
      ctx.fillStyle = '#fff5b8';
      ctx.beginPath();
      ctx.moveTo(-7.2, -1.2);
      ctx.lineTo(-10.4, 0);
      ctx.lineTo(-7.2, 1.2);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#ffe994';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(6.6, -1.6);
      ctx.quadraticCurveTo(9.8, -4.2, 10.8, -3.4);
      ctx.moveTo(6.6, 1.6);
      ctx.quadraticCurveTo(9.8, 4.2, 10.8, 3.4);
      ctx.stroke();

      // Cute sparkling eye dot
      ctx.fillStyle = '#2d1a0b';
      ctx.beginPath();
      ctx.arc(4.6, -1.5, 1.25, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(4.9, -1.9, 0.45, 0, TAU);
      ctx.fill();

      // Bright spirit highlight sparkle
      ctx.globalCompositeOperation = 'lighter';
      drawSparkle4(ctx, 1, -2.2, 4.2, t * 6, '#ffffff', 0.85);
    }

    endSpellOpacity(ctx, _prevSA);
  }

  // 5.15 Legendary Evolution Auras (supports all 8 evolutions + graceful fallback)
  function drawEvolutionAura(ctx, evoId, x, y, radius, time) {
    ensureInit();
    const t = Number.isFinite(time) ? time : 0;
    const r = Math.max(24, radius || 76);
    const id = String(evoId || '');

    const _prevSA = beginSpellOpacity(ctx);
    ctx.translate(x, y);
    ctx.globalCompositeOperation = 'lighter';

    if (id === 'sun_crown') {
      // Korona Słońca: blazing solar ring with rotating flame spikes & orbiting solar fireflies
      const pulse = 0.94 + 0.06 * Math.sin(t * 4.5);
      drawSoftGlow(ctx, 0, 0, r * 1.15 * pulse, '#ffc848', 0.26, 'lighter');

      ctx.strokeStyle = 'rgba(255, 224, 118, 0.62)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, r * pulse, 0, TAU);
      ctx.stroke();

      ctx.save();
      ctx.rotate(t * 0.75);
      const spikes = 12;
      for (let i = 0; i < spikes; i++) {
        const a = (i / spikes) * TAU;
        const spLen = (i % 2 === 0 ? 15 : 9) * (0.85 + 0.15 * Math.sin(t * 6 + i));
        const rIn = r * 0.94 * pulse;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 232, 134, 0.72)' : 'rgba(255, 166, 66, 0.56)';
        ctx.beginPath();
        ctx.moveTo(Math.cos(a - 0.08) * rIn, Math.sin(a - 0.08) * rIn);
        ctx.lineTo(Math.cos(a) * (rIn + spLen), Math.sin(a) * (rIn + spLen));
        ctx.lineTo(Math.cos(a + 0.08) * rIn, Math.sin(a + 0.08) * rIn);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      for (let i = 0; i < 4; i++) {
        const a = -t * 1.8 + i * (TAU / 4);
        const ox = Math.cos(a) * r;
        const oy = Math.sin(a) * r;
        drawSoftGlow(ctx, ox, oy, 14, '#ffe47c', 0.7, 'lighter');
        drawSparkle4(ctx, ox, oy, 7.5, t * 4 + i, '#ffffff', 0.92);
      }
    } else if (id === 'season_cyclone') {
      // Cyklon Czterech Pór: swirling 4-season emerald/gold/crimson/ice wind ribbons
      const seasons = [
        { col: 'rgba(98, 242, 154, 0.68)', spark: '#98ffbe' }, // Wiosna
        { col: 'rgba(255, 218, 92, 0.68)', spark: '#fff09c' }, // Lato
        { col: 'rgba(255, 114, 68, 0.68)', spark: '#ff9e74' }, // Jesień
        { col: 'rgba(128, 238, 255, 0.68)', spark: '#c8f8ff' } // Zima
      ];
      ctx.lineCap = 'round';
      for (let i = 0; i < 4; i++) {
        const baseA = t * 2.1 + i * (Math.PI * 0.5);
        ctx.strokeStyle = seasons[i].col;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(0, 0, r * (0.84 + 0.08 * Math.sin(t * 3 + i)), baseA, baseA + 1.15);
        ctx.stroke();

        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.68, baseA + 0.35, baseA + 1.25);
        ctx.stroke();

        const tipA = baseA + 1.15;
        drawSparkle4(ctx, Math.cos(tipA) * r * 0.88, Math.sin(tipA) * r * 0.88, 6.2, t * 5 + i, seasons[i].spark, 0.9);
      }
    } else if (id === 'eternal_frost') {
      // Pałac Wiecznego Szronu: rotating hexagonal ice crystal filigree + frost shards
      const pulse = 0.95 + 0.05 * Math.sin(t * 3.6);
      drawSoftGlow(ctx, 0, 0, r * 1.12, '#7ceeff', 0.24, 'lighter');

      ctx.save();
      ctx.rotate(t * 0.55);
      // Outer & inner hexagonal palace runes
      for (let k = 0; k < 2; k++) {
        const hr = r * (k === 0 ? 0.96 : 0.78) * pulse;
        ctx.strokeStyle = k === 0 ? 'rgba(176, 246, 255, 0.72)' : 'rgba(218, 200, 255, 0.48)';
        ctx.lineWidth = k === 0 ? 2.1 : 1.4;
        ctx.beginPath();
        for (let i = 0; i <= 6; i++) {
          const a = (i / 6) * TAU + k * (Math.PI / 6);
          const px = Math.cos(a) * hr;
          const py = Math.sin(a) * hr;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
      }
      // 6 crystal spire tips
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        const cx = Math.cos(a) * r * 0.98 * pulse;
        const cy = Math.sin(a) * r * 0.98 * pulse;
        drawSnowflakeGlyph(ctx, cx, cy, 8.5, a + t, '#e2fcff', 0.85);
      }
      ctx.restore();
    } else if (id === 'ancient_oak') {
      // Gniew Pradawnego Dębu: emerald-gold druidic root bursts & sacred forest rune ring
      const pulse = 0.92 + 0.08 * Math.sin(t * 3.8);
      drawSoftGlow(ctx, 0, 0, r * 1.1, '#4ce896', 0.24, 'lighter');

      ctx.strokeStyle = 'rgba(116, 244, 162, 0.62)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.92 * pulse, 0, TAU);
      ctx.stroke();

      // Radiating glowing emerald-gold root tendrils
      ctx.lineCap = 'round';
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + Math.sin(t * 0.6) * 0.15;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const pa = -sa;
        const pb = ca;
        const flare = 0.6 + 0.4 * Math.sin(t * 4.2 + i * 1.1);
        const r0 = r * 0.68;
        const r1 = r * (1.02 + flare * 0.14);
        ctx.strokeStyle = i % 2 === 0
          ? `rgba(112, 248, 166, ${(0.55 + flare * 0.35).toFixed(3)})`
          : `rgba(255, 224, 114, ${(0.52 + flare * 0.35).toFixed(3)})`;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(ca * r0, sa * r0);
        ctx.quadraticCurveTo(
          ca * ((r0 + r1) * 0.5) + pa * 7 * (i % 2 === 0 ? 1 : -1),
          sa * ((r0 + r1) * 0.5) + pb * 7 * (i % 2 === 0 ? 1 : -1),
          ca * r1,
          sa * r1
        );
        ctx.stroke();
        drawSparkle4(ctx, ca * r1, sa * r1, 5.2 * flare, t * 3 + i, '#d8ffba', flare * 0.9);
      }
    } else if (id === 'fairy_storm') {
      // Burza Wróżek: crackling gold-amethyst storm halo with mini perimeter arcs
      drawSoftGlow(ctx, 0, 0, r * 1.08, '#b882ff', 0.24, 'lighter');
      ctx.strokeStyle = 'rgba(196, 146, 255, 0.55)';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.92, 0, TAU);
      ctx.stroke();

      const tick = Math.floor(t * 16);
      ctx.lineCap = 'round';
      for (let i = 0; i < 4; i++) {
        const a0 = t * 1.4 + i * (Math.PI * 0.5);
        const a1 = a0 + 0.95;
        const pts = buildLightningPath(
          Math.cos(a0) * r * 0.92,
          Math.sin(a0) * r * 0.92,
          Math.cos(a1) * r * 0.92,
          Math.sin(a1) * r * 0.92,
          tick * 37 + i * 19,
          2
        );
        ctx.strokeStyle = 'rgba(255, 232, 134, 0.85)';
        ctx.lineWidth = 2.4;
        strokePolyline(ctx, pts);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.lineWidth = 1.0;
        strokePolyline(ctx, pts);
      }
    } else if (id === 'supernova_rain') {
      // Deszcz Supernowych: cosmic astrolabe ring with orbiting mini-supernovae
      drawSoftGlow(ctx, 0, 0, r * 1.12, '#a89eff', 0.22, 'lighter');
      ctx.save();
      ctx.rotate(-t * 0.7);
      ctx.strokeStyle = 'rgba(255, 230, 144, 0.62)';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.95, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      for (let i = 0; i < 5; i++) {
        const a = t * 1.25 + (i / 5) * TAU;
        const sx = Math.cos(a) * r * 0.95;
        const sy = Math.sin(a) * r * 0.95;
        drawSparkle4(ctx, sx, sy, 8.2, t * 5 + i, i % 2 === 0 ? '#fff2b0' : '#9cf4ff', 0.92);
      }
    } else if (id === 'phoenix_lantern') {
      // Lampiony Feniksa: sweeping golden-crimson flame arcs & orbiting phoenix plumes
      drawSoftGlow(ctx, 0, 0, r * 1.15, '#ff687c', 0.26, 'lighter');
      ctx.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        const a = t * 1.9 + i * (TAU / 3);
        ctx.strokeStyle = 'rgba(255, 198, 92, 0.72)';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.92, a, a + 1.35);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 92, 128, 0.62)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.82, a + 0.25, a + 1.45);
        ctx.stroke();
        const tx = Math.cos(a + 1.35) * r * 0.92;
        const ty = Math.sin(a + 1.35) * r * 0.92;
        drawSparkle4(ctx, tx, ty, 7.5, t * 5 + i, '#fff4b8', 0.95);
      }
    } else if (id === 'astral_symphony') {
      // Astralna Symfonia: golden-violet harmonic stave rings + floating starlight notes
      drawSoftGlow(ctx, 0, 0, r * 1.1, '#c89eff', 0.24, 'lighter');
      ctx.strokeStyle = 'rgba(255, 226, 128, 0.62)';
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.94, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(154, 224, 255, 0.48)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.84, 0, TAU);
      ctx.stroke();

      const canText = typeof ctx.fillText === 'function';
      if (canText) {
        ctx.font = '700 13px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
      }
      for (let i = 0; i < 4; i++) {
        const a = t * 1.1 + i * (Math.PI * 0.5);
        const nx = Math.cos(a) * r * 0.94;
        const ny = Math.sin(a) * r * 0.94;
        if (canText) {
          ctx.fillStyle = i % 2 === 0 ? '#fff4be' : '#c6ecff';
          ctx.fillText(i % 2 === 0 ? '♪' : '♫', nx, ny);
        } else {
          drawSparkle4(ctx, nx, ny, 6, t * 4 + i, '#fff4be', 0.9);
        }
      }
    } else {
      // Generic radiant legendary golden-cyan double rune ring
      drawSoftGlow(ctx, 0, 0, r * 1.05, '#ffe082', 0.22, 'lighter');
      ctx.strokeStyle = 'rgba(255, 228, 134, 0.64)';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.92, 0, TAU);
      ctx.stroke();
      for (let i = 0; i < 6; i++) {
        const a = t * 1.2 + (i / 6) * TAU;
        drawSparkle4(ctx, Math.cos(a) * r * 0.92, Math.sin(a) * r * 0.92, 5.5, a, '#fff6c6', 0.88);
      }
    }

    endSpellOpacity(ctx, _prevSA);
  }

  // 5.16 Ancient Runic Shrine Circle with Filling Progress Arc & Completion Burst
  function drawShrineCircle(ctx, x, y, radius, progress, active, time) {
    ensureInit();
    const p = clamp(progress || 0, 0, 1);
    const t = Number.isFinite(time) ? time : 0;
    const r = Math.max(24, radius || 76);
    const isActive = !!active;
    const charged = p >= 0.99;
    const pulse = 0.86 + 0.14 * Math.sin(t * (isActive ? 5.2 : 2.4));

    ctx.save();
    ctx.translate(x, y);

    // 1. Ambient mystic floor glow (cyan-gold when idle, radiant solar-gold when charging/charged)
    const glowCol = charged ? '#fff0a2' : (isActive || p > 0.05) ? '#ffd662' : '#7aeaff';
    drawSoftGlow(ctx, 0, 0, r * (charged ? 1.55 : 1.22) * pulse, glowCol, charged ? 0.56 : isActive ? 0.34 : 0.20, 'lighter');

    // Subtle ground fill inside circle
    const fillGrad = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
    fillGrad.addColorStop(0, charged
      ? 'rgba(255, 248, 198, 0.36)'
      : isActive
        ? `rgba(255, 222, 114, ${(0.12 + p * 0.18).toFixed(3)})`
        : 'rgba(116, 232, 255, 0.08)');
    fillGrad.addColorStop(1, 'rgba(255, 214, 102, 0)');
    ctx.fillStyle = fillGrad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();

    // 2. Carved outer stone-magic perimeter & inner rotating sacred ring
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = isActive || charged
      ? `rgba(255, 224, 122, ${(0.42 + p * 0.32).toFixed(3)})`
      : 'rgba(138, 236, 255, 0.38)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.stroke();

    ctx.save();
    ctx.rotate(t * (isActive ? 0.65 : 0.22));
    ctx.strokeStyle = isActive || charged
      ? 'rgba(255, 236, 160, 0.36)'
      : 'rgba(148, 240, 255, 0.28)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([6, 10]);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.84, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);

    // 8 procedural ancient runes lighting up sequentially with progress
    for (let i = 0; i < 8; i++) {
      const a = -Math.PI * 0.5 + (i / 8) * TAU;
      const rx = Math.cos(a) * r * 0.84;
      const ry = Math.sin(a) * r * 0.84;
      const lit = p >= (i + 0.35) / 8 || charged;
      drawRuneGlyph(
        ctx,
        i,
        rx,
        ry,
        10.5,
        lit ? '#fff6bd' : (isActive ? '#ffd56e' : '#8ceeff'),
        lit ? 0.95 : 0.44
      );
    }
    ctx.restore();

    // 3. Golden charging progress arc (0..1)
    if (p > 0.005) {
      const startAng = -Math.PI * 0.5;
      const endAng = startAng + p * TAU;
      ctx.lineCap = 'round';

      // Soft wide golden bloom arc
      ctx.strokeStyle = `rgba(255, 206, 78, ${(0.48 + p * 0.36).toFixed(3)})`;
      ctx.lineWidth = 8.5;
      ctx.beginPath();
      ctx.arc(0, 0, r, startAng, endAng);
      ctx.stroke();

      // Crisp incandescent gold-white core arc
      ctx.strokeStyle = 'rgba(255, 250, 212, 0.96)';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(0, 0, r, startAng, endAng);
      ctx.stroke();

      // Blazing leading spark at progress tip
      if (!charged) {
        const tipX = Math.cos(endAng) * r;
        const tipY = Math.sin(endAng) * r;
        drawSoftGlow(ctx, tipX, tipY, 18, '#ffe680', 0.85, 'lighter');
        drawSparkle4(ctx, tipX, tipY, 9.5, t * 5, '#ffffff', 0.98);
      }
    }

    // 4. Rising luminous runes & inward energy motes when charging or charged
    if (isActive || charged) {
      const moteCount = charged ? 10 : 6;
      for (let i = 0; i < moteCount; i++) {
        const cyc = (t * (charged ? 0.95 : 0.55) + i / moteCount) % 1;
        const lift = Math.sin(cyc * Math.PI);
        const a = i * 1.9 + t * 0.8;
        const mr = r * (0.88 - cyc * (isActive && !charged ? 0.42 : 0.12));
        const mx = Math.cos(a) * mr;
        const my = Math.sin(a) * mr - cyc * (charged ? 64 : 40);
        if (i % 2 === 0) {
          drawRuneGlyph(ctx, i + 2, mx, my, 9, '#fff5ba', lift * 0.88);
        } else {
          drawSparkle4(ctx, mx, my, 5.2 * lift, t * 4 + i, '#ffe68c', lift * 0.92);
        }
      }
    }

    // 5. Charged Completion Burst: radiant golden sky pillar + starburst + shockwave
    if (charged) {
      const burstPulse = 0.72 + 0.28 * Math.sin(t * 7);
      const colGrad = ctx.createLinearGradient(0, 12, 0, -r * 2.5);
      colGrad.addColorStop(0, `rgba(255, 246, 188, ${(0.55 * burstPulse).toFixed(3)})`);
      colGrad.addColorStop(0.45, `rgba(255, 218, 108, ${(0.28 * burstPulse).toFixed(3)})`);
      colGrad.addColorStop(1, 'rgba(255, 218, 108, 0)');
      ctx.fillStyle = colGrad;
      ctx.fillRect(-r * 0.42, -r * 2.5, r * 0.84, r * 2.5 + 12);

      // Expanding rhythmic radiance wave
      const wp = (t * 0.9) % 1;
      ctx.strokeStyle = `rgba(255, 248, 200, ${((1 - wp) * 0.78).toFixed(3)})`;
      ctx.lineWidth = 3.2 * (1 - wp) + 0.8;
      ctx.beginPath();
      ctx.arc(0, 0, r * (0.9 + wp * 0.65), 0, TAU);
      ctx.stroke();

      drawStarPath(ctx, 0, 0, r * 0.56 * burstPulse, r * 0.14, 8, t * 0.9);
      ctx.fillStyle = `rgba(255, 252, 224, ${(0.72 * burstPulse).toFixed(3)})`;
      ctx.fill();
    }

    ctx.restore();
  }

  // 5.17 Stylized High-Readability Enemy & Boss Projectiles
  // Types: 'thorn' | 'orb' | 'crystal' | 'frost' | 'spore' | 'feather' | 'acorn' | 'star'
  function drawEnemyProjectile(ctx, proj, time) {
    ensureInit();
    if (!proj) return;
    const x = proj.x || 0;
    const y = proj.y || 0;
    const t = Number.isFinite(time) ? time : 0;
    const r = Math.max(4, proj.r || proj.radius || 9);
    const kind = proj.kind || proj.type || proj.projectileType || proj.style || 'orb';
    const ang = Number.isFinite(proj.angle)
      ? proj.angle
      : ((proj.vx || proj.vy) ? Math.atan2(proj.vy || 0, proj.vx || 0) : 0);

    ctx.save();
    ctx.translate(x, y);

    // Universal high-contrast danger halo so enemy shots never blend with player spells or bright snow
    ctx.fillStyle = 'rgba(22, 6, 14, 0.52)';
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.24, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 72, 104, 0.88)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.18, 0, TAU);
    ctx.stroke();

    if (kind === 'thorn') {
      // Zielono-złoty cierń (sharp curved emerald-gold thorn barb)
      drawSoftGlow(ctx, 0, 0, r * 2.2, '#b2f058', 0.45, 'lighter');
      ctx.rotate(ang);
      const grad = ctx.createLinearGradient(-r * 1.4, 0, r * 1.5, 0);
      grad.addColorStop(0, '#2a6b28');
      grad.addColorStop(0.55, '#68c948');
      grad.addColorStop(1, '#ffe67a');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(r * 1.55, 0);
      ctx.quadraticCurveTo(r * 0.2, -r * 0.78, -r * 1.35, -r * 0.34);
      ctx.lineTo(-r * 0.85, 0);
      ctx.lineTo(-r * 1.35, r * 0.34);
      ctx.quadraticCurveTo(r * 0.2, r * 0.78, r * 1.55, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#fff5b8';
      ctx.lineWidth = 1.3;
      ctx.stroke();
    } else if (kind === 'orb') {
      // Bursztynowa kula lampionu (glowing amber lantern orb)
      const pulse = 0.9 + 0.1 * Math.sin(t * 14 + x * 0.05);
      drawSoftGlow(ctx, 0, 0, r * 2.6 * pulse, '#ff9c38', 0.56, 'lighter');
      const g = ctx.createRadialGradient(-r * 0.2, -r * 0.2, r * 0.1, 0, 0, r);
      g.addColorStop(0, '#fffce6');
      g.addColorStop(0.45, '#ffcb52');
      g.addColorStop(0.85, '#e8681c');
      g.addColorStop(1, '#8c2810');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r * pulse, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#ffe9a0';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.globalCompositeOperation = 'lighter';
      drawSparkle4(ctx, 0, 0, r * 0.95, t * 4, '#fff6cc', 0.8);
    } else if (kind === 'crystal') {
      // Ostry turkusowy kryształ (razor-sharp faceted turquoise crystal shard)
      drawSoftGlow(ctx, 0, 0, r * 2.4, '#38f5e8', 0.52, 'lighter');
      ctx.rotate(ang);
      ctx.fillStyle = '#24b8c8';
      ctx.beginPath();
      ctx.moveTo(r * 1.65, 0);
      ctx.lineTo(0, -r * 0.72);
      ctx.lineTo(-r * 1.25, 0);
      ctx.lineTo(0, r * 0.72);
      ctx.closePath();
      ctx.fill();
      // Upper luminous facet
      ctx.fillStyle = '#9cfbff';
      ctx.beginPath();
      ctx.moveTo(r * 1.65, 0);
      ctx.lineTo(0, -r * 0.72);
      ctx.lineTo(-r * 0.3, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(r * 1.65, 0);
      ctx.lineTo(0, -r * 0.72);
      ctx.lineTo(-r * 1.25, 0);
      ctx.lineTo(0, r * 0.72);
      ctx.closePath();
      ctx.stroke();
      ctx.globalCompositeOperation = 'lighter';
      drawSparkle4(ctx, r * 0.65, 0, r * 0.55, t * 5, '#ffffff', 0.9);
    } else if (kind === 'frost') {
      // Lodowy sopel (tapered glacial icicle dart)
      drawSoftGlow(ctx, 0, 0, r * 2.3, '#8ce8ff', 0.48, 'lighter');
      ctx.rotate(ang);
      const fg = ctx.createLinearGradient(-r * 1.4, 0, r * 1.7, 0);
      fg.addColorStop(0, '#56a4e8');
      fg.addColorStop(0.55, '#b8f0ff');
      fg.addColorStop(1, '#ffffff');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(r * 1.75, 0);
      ctx.lineTo(-r * 0.75, -r * 0.58);
      ctx.lineTo(-r * 1.35, -r * 0.22);
      ctx.lineTo(-r * 1.0, 0);
      ctx.lineTo(-r * 1.35, r * 0.22);
      ctx.lineTo(-r * 0.75, r * 0.58);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#e8fbff';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.globalCompositeOperation = 'lighter';
      drawSnowflakeGlyph(ctx, -r * 0.9, 0, r * 0.48, t * 4, '#d8faff', 0.8);
    } else if (kind === 'spore') {
      // Trujący krwistozielony zarodnik (toxic crimson-venomous green spore)
      const pulse = 0.88 + 0.12 * Math.sin(t * 11 + y * 0.08);
      drawSoftGlow(ctx, 0, 0, r * 2.5 * pulse, '#80f542', 0.52, 'lighter');
      const sg = ctx.createRadialGradient(-r * 0.18, -r * 0.18, r * 0.12, 0, 0, r * 1.05);
      sg.addColorStop(0, '#e8ff78');
      sg.addColorStop(0.45, '#58cc34');
      sg.addColorStop(0.82, '#a8224a');
      sg.addColorStop(1, '#4c1028');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(0, 0, r * pulse, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#c8ff6e';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      // Orbiting tiny toxic spore pustules
      for (let i = 0; i < 3; i++) {
        const a = t * 4.2 + i * (TAU / 3);
        ctx.fillStyle = i === 0 ? '#ff4a6e' : '#a6ff58';
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72, r * 0.26, 0, TAU);
        ctx.fill();
      }
    } else if (kind === 'feather') {
      // Świetliste pióro sowy (luminous moonlit owl quill feather)
      drawSoftGlow(ctx, 0, 0, r * 2.5, '#b8b2ff', 0.52, 'lighter');
      ctx.rotate(ang);
      const qg = ctx.createLinearGradient(-r * 1.5, 0, r * 1.6, 0);
      qg.addColorStop(0, '#7c6cf0');
      qg.addColorStop(0.45, '#d4dcff');
      qg.addColorStop(0.8, '#fff7d4');
      qg.addColorStop(1, '#ffffff');
      ctx.fillStyle = qg;
      ctx.beginPath();
      ctx.moveTo(r * 1.65, 0);
      ctx.quadraticCurveTo(r * 0.4, -r * 0.76, -r * 1.15, -r * 0.34);
      ctx.lineTo(-r * 0.65, -r * 0.12);
      ctx.lineTo(-r * 1.5, 0);
      ctx.lineTo(-r * 0.65, r * 0.12);
      ctx.lineTo(-r * 1.15, r * 0.34);
      ctx.quadraticCurveTo(r * 0.4, r * 0.76, r * 1.65, 0);
      ctx.closePath();
      ctx.fill();
      // Luminous center quill shaft
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-r * 1.45, 0);
      ctx.lineTo(r * 1.45, 0);
      ctx.stroke();
      ctx.globalCompositeOperation = 'lighter';
      drawSparkle4(ctx, r * 0.55, 0, r * 0.52, t * 5, '#fff6cc', 0.9);
    } else if (kind === 'acorn') {
      // Płonący żołądź enta (blazing ancient ent acorn)
      const pulse = 0.92 + 0.08 * Math.sin(t * 16);
      drawSoftGlow(ctx, 0, 0, r * 2.6 * pulse, '#ff7626', 0.58, 'lighter');
      ctx.rotate(ang);
      // Flame wake behind acorn
      ctx.globalCompositeOperation = 'lighter';
      const fg = ctx.createLinearGradient(0, 0, -r * 2.3, 0);
      fg.addColorStop(0, 'rgba(255, 232, 124, 0.9)');
      fg.addColorStop(0.55, 'rgba(255, 112, 34, 0.58)');
      fg.addColorStop(1, 'rgba(220, 42, 18, 0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.78);
      ctx.quadraticCurveTo(-r * 1.3, -r * 0.5, -r * 2.3, Math.sin(t * 22) * r * 0.25);
      ctx.quadraticCurveTo(-r * 1.3, r * 0.5, 0, r * 0.78);
      ctx.closePath();
      ctx.fill();

      // Blazing nut body pointing forward
      ctx.globalCompositeOperation = 'source-over';
      const ng = ctx.createRadialGradient(r * 0.2, 0, r * 0.1, 0, 0, r * 1.15);
      ng.addColorStop(0, '#fff7bf');
      ng.addColorStop(0.5, '#ff9c34');
      ng.addColorStop(1, '#8c2e12');
      ctx.fillStyle = ng;
      ctx.beginPath();
      ctx.moveTo(-r * 0.2, -r * 0.74);
      ctx.quadraticCurveTo(r * 0.95, -r * 0.72, r * 1.28, 0);
      ctx.quadraticCurveTo(r * 0.95, r * 0.72, -r * 0.2, r * 0.74);
      ctx.closePath();
      ctx.fill();
      // Scorched ember oak cap
      ctx.fillStyle = '#5c2a14';
      ctx.beginPath();
      ctx.ellipse(-r * 0.35, 0, r * 0.45, r * 0.84, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#ffd266';
      ctx.lineWidth = 1.25;
      ctx.stroke();
    } else if (kind === 'star') {
      // Astralna gwiazda Królowej Zorzy (spinning aurora emerald-cyan-violet astral star)
      const pulse = 0.9 + 0.1 * Math.sin(t * 10 + x * 0.04);
      const hueShift = Math.sin(t * 3.5 + x * 0.02) * 0.5 + 0.5;
      const outerCol = hueShift > 0.5 ? '#54f6d8' : '#b28cff';
      drawSoftGlow(ctx, 0, 0, r * 2.8 * pulse, outerCol, 0.58, 'lighter');

      ctx.globalCompositeOperation = 'lighter';
      drawStarPath(ctx, 0, 0, r * 1.48 * pulse, r * 0.52, 5, t * 3.6);
      ctx.fillStyle = hueShift > 0.5 ? 'rgba(92, 248, 224, 0.9)' : 'rgba(182, 148, 255, 0.9)';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.3;
      ctx.stroke();

      drawStarPath(ctx, 0, 0, r * 0.92 * pulse, r * 0.32, 4, -t * 5.2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    } else {
      // High-readability crimson-gold fallback projectile
      drawSoftGlow(ctx, 0, 0, r * 2.3, proj.color || '#ff5c7c', 0.5, 'lighter');
      ctx.fillStyle = proj.color || '#ff5678';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#fff2c2';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    ctx.restore();
  }

  // 5.18 Phenomenal Phoenix Resurrection Wave with Golden Feathers & Solar Burst
  function drawPhoenixRevive(ctx, x, y, progress, time) {
    ensureInit();
    const p = clamp(progress || 0, 0, 1);
    const inv = 1 - p;
    if (inv <= 0.005) return;
    const t = Number.isFinite(time) ? time : 0;
    const easeOut = 1 - Math.pow(1 - p, 2.5);

    ctx.save();
    ctx.translate(x, y);
    ctx.globalCompositeOperation = 'lighter';

    // 1. Blazing solar flash bloom & rising sacred pillar of fire
    const flash = Math.pow(inv, 1.5);
    drawSoftGlow(ctx, 0, 0, 190 + easeOut * 140, '#ff6a42', flash * 0.58, 'lighter');
    drawSoftGlow(ctx, 0, 0, 120 + easeOut * 85, '#ffe066', flash * 0.88, 'lighter');
    drawSoftGlow(ctx, 0, 0, 64 + easeOut * 36, '#ffffff', flash * 0.95, 'lighter');

    const pillarW = (54 + easeOut * 48) * inv;
    const pillarH = 260 + easeOut * 180;
    if (pillarW > 2) {
      const pg = ctx.createLinearGradient(0, 30, 0, -pillarH);
      pg.addColorStop(0.0, `rgba(255, 248, 200, ${(0.82 * flash).toFixed(3)})`);
      pg.addColorStop(0.35, `rgba(255, 194, 72, ${(0.52 * flash).toFixed(3)})`);
      pg.addColorStop(0.75, `rgba(255, 86, 62, ${(0.24 * flash).toFixed(3)})`);
      pg.addColorStop(1.0, 'rgba(255, 64, 112, 0)');
      ctx.fillStyle = pg;
      ctx.fillRect(-pillarW * 0.5, -pillarH, pillarW, pillarH + 30);
    }

    // 2. Triple expanding golden-crimson resurrection shockwaves
    const ring1 = 22 + easeOut * 240;
    ctx.strokeStyle = `rgba(255, 250, 212, ${(inv * 0.95).toFixed(3)})`;
    ctx.lineWidth = Math.max(1.5, 10 * inv * inv);
    ctx.beginPath();
    ctx.arc(0, 0, ring1, 0, TAU);
    ctx.stroke();

    const ring2 = 14 + Math.pow(p, 0.72) * 205;
    ctx.strokeStyle = `rgba(255, 134, 62, ${(inv * 0.78).toFixed(3)})`;
    ctx.lineWidth = Math.max(1.2, 6.2 * inv);
    ctx.beginPath();
    ctx.arc(0, 0, ring2, 0, TAU);
    ctx.stroke();

    const ring3 = 10 + Math.pow(p, 0.58) * 155;
    ctx.strokeStyle = `rgba(255, 214, 96, ${(inv * 0.65).toFixed(3)})`;
    ctx.lineWidth = 2.0;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.arc(0, 0, ring3, t, t + TAU);
    ctx.stroke();
    ctx.setLineDash([]);

    // 3. Majestic spreading luminous Phoenix Wings silhouette
    const wingAlpha = Math.sin(Math.min(1, p * 1.18) * Math.PI) * 0.85;
    if (wingAlpha > 0.02) {
      const spread = 0.55 + easeOut * 0.95;
      const liftY = -12 - easeOut * 36;
      for (let side = -1; side <= 1; side += 2) {
        ctx.save();
        ctx.translate(0, liftY);
        ctx.scale(side * spread, spread);
        ctx.rotate(-0.18 + easeOut * 0.16);
        for (let f = 0; f < 5; f++) {
          const flen = (92 - f * 11);
          const fang = -0.52 + f * 0.24;
          ctx.save();
          ctx.rotate(fang);
          const wg = ctx.createLinearGradient(8, 0, flen, 0);
          wg.addColorStop(0, `rgba(255, 248, 198, ${(0.85 * wingAlpha).toFixed(3)})`);
          wg.addColorStop(0.55, `rgba(255, 174, 58, ${(0.62 * wingAlpha).toFixed(3)})`);
          wg.addColorStop(1, 'rgba(255, 72, 108, 0)');
          ctx.fillStyle = wg;
          ctx.beginPath();
          ctx.moveTo(6, 0);
          ctx.quadraticCurveTo(flen * 0.45, -13, flen, -2);
          ctx.quadraticCurveTo(flen * 0.52, 10, 6, 4);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();
      }
    }

    // 4. 18 Soaring Golden Phoenix Feathers spiraling outward & upward
    const featherCount = 18;
    for (let i = 0; i < featherCount; i++) {
      const seed = hash1(i * 59 + 13);
      const ang = (i / featherCount) * TAU + p * (1.1 + seed * 0.8);
      const dist = 24 + easeOut * (120 + seed * 125);
      const fx = Math.cos(ang) * dist;
      const fy = Math.sin(ang) * dist * 0.78 - easeOut * (36 + seed * 72);
      const fa = Math.min(1, p * 4) * inv;
      const fSize = (8.5 + seed * 5.5) * (0.7 + 0.3 * inv);

      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(ang + Math.sin(t * 7 + i * 2) * 0.45);
      ctx.globalAlpha = clamp(fa, 0, 1);

      const fg = ctx.createLinearGradient(-fSize, 0, fSize, 0);
      fg.addColorStop(0, '#ff5c4a');
      fg.addColorStop(0.45, '#ffd052');
      fg.addColorStop(1, '#fffbe0');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(fSize, 0);
      ctx.quadraticCurveTo(0, -fSize * 0.42, -fSize, 0);
      ctx.quadraticCurveTo(0, fSize * 0.42, fSize, 0);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(-fSize * 0.9, 0);
      ctx.lineTo(fSize * 0.9, 0);
      ctx.stroke();
      ctx.restore();

      // Sparkling golden trail dust behind every second feather
      if (i % 2 === 0) {
        drawSparkle4(ctx, fx * 0.86, fy + 8, 5.2 * inv, t * 5 + i, '#fff4b8', fa * 0.9);
      }
    }

    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // 5C. Collector's Edition Ground Interactions & 6 Spectacular Class Ultimates
  // ---------------------------------------------------------------------------

  // 5.19 Subtle Biome-Aware Double Fox Pawprints ('meadow' | 'autumn' | 'crystal' | 'frost')
  function drawPawprint(ctx, x, y, angle, alpha, biomeStyle) {
    ensureInit();
    const a = clamp(alpha !== undefined ? alpha : 1, 0, 1);
    if (a <= 0.005) return;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const ang = Number.isFinite(angle) ? angle : 0;
    const biome = normalizeBiome(biomeStyle);

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);

    // Helper: draw one delicate fox paw (main pad + 3 tiny toe beans pointing +X)
    const stampPaw = (ox, oy, fillCol, rimCol, isGlow) => {
      ctx.save();
      ctx.translate(ox, oy);

      if (isGlow) {
        ctx.globalCompositeOperation = 'lighter';
      }

      // Soft outer rim / snow depression highlight
      if (rimCol) {
        ctx.fillStyle = rimCol;
        ctx.beginPath();
        ctx.ellipse(-0.6, 0.7, 3.0, 2.35, 0, 0, TAU);
        ctx.fill();
      }

      // Main heart-oval heel pad
      ctx.fillStyle = fillCol;
      ctx.beginPath();
      ctx.ellipse(-1.2, 0, 2.4, 1.95, 0, 0, TAU);
      ctx.fill();

      // 3 adorable tiny toe beans ahead of pad
      const toes = [
        { tx: 2.0, ty: -1.85, rx: 1.15, ry: 0.85, rot: -0.32 },
        { tx: 2.9, ty: 0.0,   rx: 1.25, ry: 0.90, rot: 0.0   },
        { tx: 2.0, ty: 1.85,  rx: 1.15, ry: 0.85, rot: 0.32  }
      ];
      for (let i = 0; i < toes.length; i++) {
        const tb = toes[i];
        ctx.beginPath();
        ctx.ellipse(tb.tx, tb.ty, tb.rx, tb.ry, tb.rot, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    };

    if (biome === 'frost') {
      // Crisp sky-blue snow depressions with bright frosted sun-rim
      const fill = `rgba(110, 164, 218, ${(0.56 * a).toFixed(3)})`;
      const rim = `rgba(240, 252, 255, ${(0.44 * a).toFixed(3)})`;
      stampPaw(-3.2, -3.6, fill, rim, false);
      stampPaw(3.4, 3.6, fill, rim, false);
    } else if (biome === 'autumn') {
      // Warm darker leaf-bed impressions with subtle amber rim
      const fill = `rgba(62, 28, 12, ${(0.48 * a).toFixed(3)})`;
      const rim = `rgba(224, 134, 52, ${(0.22 * a).toFixed(3)})`;
      stampPaw(-3.2, -3.6, fill, rim, false);
      stampPaw(3.4, 3.6, fill, rim, false);
    } else if (biome === 'crystal') {
      // Ethereal glowing cyan bioluminescent crystal-dust pawprints!
      drawSoftGlow(ctx, 0, 0, 14, '#5cf6ff', 0.24 * a, 'lighter');
      const fill = `rgba(128, 252, 255, ${(0.62 * a).toFixed(3)})`;
      const rim = `rgba(72, 216, 240, ${(0.30 * a).toFixed(3)})`;
      stampPaw(-3.2, -3.6, fill, rim, true);
      stampPaw(3.4, 3.6, fill, rim, true);
    } else {
      // Meadow: soft dewy prints pressed into lush moss with gentle morning dew glint
      const fill = `rgba(20, 62, 34, ${(0.40 * a).toFixed(3)})`;
      const rim = `rgba(198, 252, 224, ${(0.26 * a).toFixed(3)})`;
      stampPaw(-3.2, -3.6, fill, rim, false);
      stampPaw(3.4, 3.6, fill, rim, false);
    }

    ctx.restore();
  }

  // 5.20 Clean Cover Block Deflection Spark & Shards (Tree / Crystal / Stone Cover)
  function drawCoverBlockSpark(ctx, x, y, progress) {
    ensureInit();
    const p = clamp(progress || 0, 0, 1);
    const inv = 1 - p;
    if (inv <= 0.01) return;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;

    const easeOut = 1 - Math.pow(inv, 2.4);
    const seed = Math.round(x * 13 + y * 29);

    ctx.save();
    ctx.translate(x, y);
    ctx.globalCompositeOperation = 'lighter';

    // 1. Crisp protective deflection flash bloom
    const flash = inv * inv;
    drawSoftGlow(ctx, 0, 0, 26 + easeOut * 16, '#ffe694', flash * 0.78, 'lighter');
    drawSoftGlow(ctx, 0, 0, 14 + easeOut * 8, '#ffffff', flash * 0.92, 'lighter');

    // 2. Clean expanding deflection shock ring
    const ringR = 5 + easeOut * 28;
    ctx.strokeStyle = `rgba(255, 248, 206, ${(inv * 0.90).toFixed(3)})`;
    ctx.lineWidth = Math.max(1.0, 3.8 * inv);
    ctx.beginPath();
    ctx.arc(0, 0, ringR, 0, TAU);
    ctx.stroke();

    // Secondary crisp cyan-white rim
    ctx.strokeStyle = `rgba(186, 246, 255, ${(inv * 0.56).toFixed(3)})`;
    ctx.lineWidth = Math.max(0.8, 1.8 * inv);
    ctx.beginPath();
    ctx.arc(0, 0, ringR * 0.76, 0, TAU);
    ctx.stroke();

    // 3. Central 4-point deflection impact flare
    if (flash > 0.05) {
      drawSparkle4(ctx, 0, 0, (12 + easeOut * 10) * inv, p * 1.4, '#ffffff', flash * 0.96);
    }

    // 4. Radiating sparks & tumbling angular cover splinters/chips
    const count = 9;
    ctx.lineCap = 'round';
    for (let i = 0; i < count; i++) {
      const h1 = hash1(seed + i * 37 + 5);
      const h2 = hash1(seed + i * 71 + 19);
      const ang = (i / count) * TAU + (h1 - 0.5) * 0.45;
      const dist = (6 + easeOut * (24 + h2 * 24));
      const sx = Math.cos(ang) * dist;
      const sy = Math.sin(ang) * dist + p * p * 10; // slight gravity on shards

      if (i % 3 === 0) {
        // Tumbling angular bark/stone/crystal chip shard
        const chipSz = (2.6 + h1 * 2.4) * inv;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(ang + p * (4.2 + h2 * 3.5));
        ctx.fillStyle = i === 0
          ? `rgba(255, 232, 168, ${(inv * 0.92).toFixed(3)})`
          : `rgba(216, 246, 255, ${(inv * 0.88).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(chipSz * 1.3, 0);
        ctx.lineTo(-chipSz * 0.6, -chipSz * 0.75);
        ctx.lineTo(-chipSz * 1.1, chipSz * 0.45);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else {
        // Crisp high-velocity golden-white spark streak
        const tailDist = Math.max(2, dist - (7 + h2 * 7) * inv);
        ctx.strokeStyle = i % 2 === 0
          ? `rgba(255, 244, 178, ${(inv * 0.95).toFixed(3)})`
          : `rgba(255, 198, 92, ${(inv * 0.88).toFixed(3)})`;
        ctx.lineWidth = Math.max(0.9, 2.2 * inv);
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * tailDist, Math.sin(ang) * tailDist + p * p * 7);
        ctx.lineTo(sx, sy);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  // 5.21 6 Spectacular Class Ultimates ('star' | 'autumn' | 'frost' | 'flame' | 'moon' | 'royal')
  function drawUltimate(ctx, foxId, x, y, radius, progress, time) {
    ensureInit();
    const p = clamp(progress || 0, 0, 1);
    const inv = 1 - p;
    if (inv <= 0.004) return;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;

    const t = Number.isFinite(time) ? time : 0;
    const r = Math.max(36, (Number.isFinite(radius) && radius > 0) ? radius : 220);
    const id = String(foxId || 'star');
    const easeOut = 1 - Math.pow(inv, 2.35);
    const fadeIn = Math.min(1, p * 7.5);
    const fadeOut = Math.pow(inv, 0.72);
    const env = fadeIn * fadeOut;

    ctx.save();
    ctx.translate(x, y);

    if (id === 'lynx' || id === 'autumn') {
      // -----------------------------------------------------------------------
      // AUTUMN: Tornado Złotych Liści — swirling fiery & golden maple cyclone
      // -----------------------------------------------------------------------
      const curR = r * (0.45 + 0.55 * easeOut);

      // Warm amber cyclone aura wash
      const wash = ctx.createRadialGradient(0, 0, curR * 0.12, 0, 0, curR * 1.05);
      wash.addColorStop(0.0, `rgba(255, 224, 124, ${(0.12 * env).toFixed(3)})`);
      wash.addColorStop(0.55, `rgba(242, 128, 38, ${(0.22 * env).toFixed(3)})`);
      wash.addColorStop(0.86, `rgba(218, 66, 32, ${(0.18 * env).toFixed(3)})`);
      wash.addColorStop(1.0, 'rgba(180, 44, 18, 0)');
      ctx.fillStyle = wash;
      ctx.beginPath();
      ctx.arc(0, 0, curR * 1.05, 0, TAU);
      ctx.fill();

      // Sweeping golden-amber & cream wind-gust cyclone ribbons
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        const ringFrac = 0.32 + (i / 6) * 0.68;
        const arcR = curR * ringFrac;
        const speed = (3.4 + (i % 3) * 1.1) * (i % 2 === 0 ? 1 : 0.85);
        const startA = t * speed + i * 1.15 + p * 3.8;
        const spanA = 1.25 + (i % 3) * 0.35;
        ctx.strokeStyle = i % 3 === 0
          ? `rgba(255, 236, 152, ${(0.68 * env).toFixed(3)})`
          : i % 3 === 1
            ? `rgba(255, 148, 52, ${(0.62 * env).toFixed(3)})`
            : `rgba(255, 248, 220, ${(0.48 * env).toFixed(3)})`;
        ctx.lineWidth = (3.4 + (i % 2) * 2.2) * (0.65 + 0.35 * inv);
        ctx.beginPath();
        ctx.arc(0, 0, arcR, startA, startA + spanA);
        ctx.stroke();

        // Spiral trailing wind whisk
        ctx.strokeStyle = `rgba(255, 212, 118, ${(0.36 * env).toFixed(3)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(8, arcR - 10), startA + 0.35, startA + spanA + 0.45);
        ctx.stroke();
      }

      // 24 Swirling fiery crimson & golden maple leaves spinning in the vortex!
      ctx.globalCompositeOperation = 'source-over';
      const leafCount = 24;
      for (let i = 0; i < leafCount; i++) {
        const h1 = hash1(i * 41 + 7);
        const h2 = hash1(i * 67 + 13);
        const orbitR = curR * (0.24 + h1 * 0.78);
        const ang = (i / leafCount) * TAU + t * (4.2 + h2 * 2.8) + p * 4.5;
        const lx = Math.cos(ang) * orbitR;
        const ly = Math.sin(ang) * orbitR;
        const flutter = 0.42 + 0.58 * Math.abs(Math.cos(t * 7.5 + i * 1.4));
        const leafSz = (7.5 + h2 * 6.5) * (0.75 + 0.25 * env);

        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(ang + Math.PI * 0.5 + Math.sin(t * 6 + i) * 0.4);
        ctx.scale(1, flutter);
        ctx.globalAlpha = clamp(env * 0.94, 0, 1);
        ctx.fillStyle = AUTUMN_LEAF_COLORS[i % AUTUMN_LEAF_COLORS.length];
        drawMapleLeafPath(ctx, leafSz);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 246, 186, 0.72)';
        ctx.lineWidth = 1.0;
        ctx.stroke();
        ctx.restore();
      }

      // Fiery golden sparks riding the tornado perimeter
      ctx.globalCompositeOperation = 'lighter';
      drawSoftGlow(ctx, 0, 0, curR * 0.72, '#ffad38', 0.32 * env, 'lighter');
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * TAU + t * 4.8 + p * 3.0;
        const sr = curR * (0.58 + (i % 3) * 0.16);
        drawSparkle4(ctx, Math.cos(ang) * sr, Math.sin(ang) * sr, 6.2 * env, t * 6 + i, i % 2 === 0 ? '#fff4b8' : '#ff9848', 0.9 * env);
      }
    } else if (id === 'bear' || id === 'frost') {
      // -----------------------------------------------------------------------
      // FROST: Zatrzymanie Czasu w Lodzie — crystalline runic clock & ice prism
      // -----------------------------------------------------------------------
      const curR = r * (0.28 + 0.72 * easeOut);

      // Glacial time-freeze translucent dome wash
      const dome = ctx.createRadialGradient(0, 0, curR * 0.1, 0, 0, curR);
      dome.addColorStop(0.0, `rgba(218, 250, 255, ${(0.08 * env).toFixed(3)})`);
      dome.addColorStop(0.65, `rgba(116, 218, 255, ${(0.18 * env).toFixed(3)})`);
      dome.addColorStop(0.92, `rgba(176, 198, 255, ${(0.28 * env).toFixed(3)})`);
      dome.addColorStop(1.0, `rgba(255, 255, 255, ${(0.42 * env).toFixed(3)})`);
      ctx.fillStyle = dome;
      ctx.beginPath();
      ctx.arc(0, 0, curR, 0, TAU);
      ctx.fill();

      ctx.globalCompositeOperation = 'lighter';
      drawSoftGlow(ctx, 0, 0, curR * 0.92, '#7ce8ff', 0.34 * env, 'lighter');

      // Prismatic double clock dial borders
      ctx.strokeStyle = `rgba(212, 250, 255, ${(0.88 * env).toFixed(3)})`;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(0, 0, curR, 0, TAU);
      ctx.stroke();

      ctx.strokeStyle = `rgba(148, 224, 255, ${(0.62 * env).toFixed(3)})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, curR * 0.88, 0, TAU);
      ctx.stroke();

      // Rotating hexagonal & dodecagonal ice prism crystal geometry
      ctx.save();
      ctx.rotate(t * 0.14 + easeOut * 0.35);
      for (let k = 0; k < 2; k++) {
        const pr = curR * (k === 0 ? 0.86 : 0.62);
        ctx.strokeStyle = k === 0
          ? `rgba(168, 244, 255, ${(0.55 * env).toFixed(3)})`
          : `rgba(210, 196, 255, ${(0.48 * env).toFixed(3)})`;
        ctx.lineWidth = k === 0 ? 1.9 : 1.4;
        ctx.beginPath();
        for (let i = 0; i <= 6; i++) {
          const a = (i / 6) * TAU + k * (Math.PI / 6);
          const px = Math.cos(a) * pr;
          const py = Math.sin(a) * pr;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
      }
      ctx.restore();

      // 12 Crystalline Runic Clock Hour Markers & Runes
      ctx.lineCap = 'round';
      for (let i = 0; i < 12; i++) {
        const a = -Math.PI * 0.5 + (i / 12) * TAU;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const major = i % 3 === 0;
        ctx.strokeStyle = major
          ? `rgba(255, 255, 255, ${(0.92 * env).toFixed(3)})`
          : `rgba(172, 242, 255, ${(0.66 * env).toFixed(3)})`;
        ctx.lineWidth = major ? 2.6 : 1.5;
        ctx.beginPath();
        ctx.moveTo(ca * curR * (major ? 0.88 : 0.91), sa * curR * (major ? 0.88 : 0.91));
        ctx.lineTo(ca * curR * 0.99, sa * curR * 0.99);
        ctx.stroke();

        // Runic hour glyph inside dial
        drawRuneGlyph(
          ctx,
          i,
          ca * curR * 0.77,
          sa * curR * 0.77,
          (major ? 13 : 9.5) * clamp(curR / 180, 0.55, 1.25),
          major ? '#ffffff' : '#b2f4ff',
          (major ? 0.92 : 0.68) * env
        );
      }

      // Ornate Frozen Clock Hands (sweep quickly on cast, then decelerate into frozen time!)
      const handFreeze = 1 - Math.pow(inv, 4.2);
      const minAng = -Math.PI * 0.5 + handFreeze * TAU * 0.75 + t * 0.04;
      const hourAng = -Math.PI * 0.5 + handFreeze * 1.45 - 0.55;

      // Minute hand (long icy crystal needle)
      ctx.save();
      ctx.rotate(minAng);
      ctx.fillStyle = `rgba(226, 252, 255, ${(0.92 * env).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(curR * 0.72, 0);
      ctx.lineTo(curR * 0.14, -4.2);
      ctx.lineTo(-curR * 0.12, 0);
      ctx.lineTo(curR * 0.14, 4.2);
      ctx.closePath();
      ctx.fill();
      drawSparkle4(ctx, curR * 0.72, 0, 9 * env, t * 2, '#ffffff', 0.95 * env);
      ctx.restore();

      // Hour hand (ornate sapphire-white spear)
      ctx.save();
      ctx.rotate(hourAng);
      ctx.fillStyle = `rgba(156, 236, 255, ${(0.88 * env).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(curR * 0.48, 0);
      ctx.lineTo(curR * 0.10, -5.5);
      ctx.lineTo(-curR * 0.08, 0);
      ctx.lineTo(curR * 0.10, 5.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Clock center crystal jewel
      drawSoftGlow(ctx, 0, 0, 22, '#ffffff', 0.85 * env, 'lighter');
      drawStarPath(ctx, 0, 0, 11 * env, 4.5 * env, 6, t * 0.5);
      ctx.fillStyle = '#ffffff';
      ctx.fill();

      // 12 Orbiting crystalline snowflakes around the frozen dial
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU - t * 0.25 + p * 0.4;
        const sr = curR * (0.96 + Math.sin(i * 2.1 + t * 2) * 0.06);
        drawSnowflakeGlyph(ctx, Math.cos(a) * sr, Math.sin(a) * sr, (7.5 + (i % 3) * 2.5) * env, a + t * 0.6, '#e8fbff', 0.88 * env);
      }
    } else if (id === 'raccoon' || id === 'flame') {
      // -----------------------------------------------------------------------
      // FLAME: Lot Ognistego Feniksa — gigantic flaming phoenix wings & ember wave
      // -----------------------------------------------------------------------
      const curR = r * (0.34 + 0.66 * easeOut);

      ctx.globalCompositeOperation = 'lighter';

      // Blazing multi-layer solar-crimson thermal aura
      drawSoftGlow(ctx, 0, 0, curR * 1.15, '#ff4e42', 0.42 * env, 'lighter');
      drawSoftGlow(ctx, 0, 0, curR * 0.78, '#ffbe44', 0.58 * env, 'lighter');
      drawSoftGlow(ctx, 0, 0, curR * 0.36, '#fffbe0', 0.78 * env, 'lighter');

      // Expanding undulating wave of searing fire
      const segs = 40;
      ctx.beginPath();
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * TAU;
        const flameLip = Math.sin(a * 9 + t * 10) * curR * 0.055 + Math.cos(a * 5 - t * 7) * curR * 0.03;
        const px = Math.cos(a) * (curR + flameLip);
        const py = Math.sin(a) * (curR + flameLip);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.strokeStyle = `rgba(255, 198, 78, ${(0.88 * env).toFixed(3)})`;
      ctx.lineWidth = Math.max(2.2, 8.5 * inv);
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 92, 62, ${(0.72 * env).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.4, 4.5 * inv);
      ctx.beginPath();
      ctx.arc(0, 0, curR * 0.84, 0, TAU);
      ctx.stroke();

      // Gigantic Unfurling Fiery Phoenix Wings (7 majestic feather plumes per side!)
      const wingScale = (0.58 + easeOut * 0.68) * (curR / 150);
      const wingFlap = Math.sin(t * 7.5 + p * 4.5) * 0.14;
      const liftY = -8 - easeOut * 22;
      for (let side = -1; side <= 1; side += 2) {
        ctx.save();
        ctx.translate(0, liftY);
        ctx.scale(side * wingScale, wingScale);
        ctx.rotate(-0.22 + wingFlap + easeOut * 0.12);
        for (let f = 0; f < 7; f++) {
          const flen = (146 - f * 13) * (0.92 + 0.08 * Math.sin(t * 9 + f));
          const fang = -0.68 + f * 0.21;
          ctx.save();
          ctx.rotate(fang);
          const wg = ctx.createLinearGradient(8, 0, flen, 0);
          wg.addColorStop(0.0, `rgba(255, 252, 212, ${(0.92 * env).toFixed(3)})`);
          wg.addColorStop(0.35, `rgba(255, 206, 68, ${(0.78 * env).toFixed(3)})`);
          wg.addColorStop(0.72, `rgba(255, 92, 42, ${(0.56 * env).toFixed(3)})`);
          wg.addColorStop(1.0, 'rgba(220, 28, 72, 0)');
          ctx.fillStyle = wg;
          ctx.beginPath();
          ctx.moveTo(6, 0);
          ctx.quadraticCurveTo(flen * 0.45, -18, flen, -3);
          ctx.quadraticCurveTo(flen * 0.52, 13, 6, 5);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();
      }

      // 20 Soaring golden phoenix feathers & fiery sparks radiating outward
      for (let i = 0; i < 20; i++) {
        const h1 = hash1(i * 53 + 11);
        const ang = (i / 20) * TAU + p * (0.95 + h1 * 0.65) + t * 0.8;
        const dist = curR * (0.28 + h1 * 0.78);
        const fx = Math.cos(ang) * dist;
        const fy = Math.sin(ang) * dist * 0.84 - easeOut * (18 + h1 * 28);
        const fSz = (7.5 + h1 * 6.0) * (0.65 + 0.35 * inv);

        ctx.save();
        ctx.translate(fx, fy);
        ctx.rotate(ang + Math.sin(t * 8 + i) * 0.4);
        ctx.globalAlpha = clamp(env * 0.92, 0, 1);
        const fg = ctx.createLinearGradient(-fSz, 0, fSz, 0);
        fg.addColorStop(0, '#ff4c38');
        fg.addColorStop(0.5, '#ffd04c');
        fg.addColorStop(1, '#fffbe0');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.moveTo(fSz, 0);
        ctx.quadraticCurveTo(0, -fSz * 0.42, -fSz, 0);
        ctx.quadraticCurveTo(0, fSz * 0.42, fSz, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    } else if (id === 'hare' || id === 'moon') {
      // -----------------------------------------------------------------------
      // MOON: Zaćmienie Cieni — violet-silver eclipse ring, 4 crescents & star mist
      // -----------------------------------------------------------------------
      const curR = r * (0.38 + 0.62 * easeOut);

      // Subtle dark velvety twilight eclipse veil inside the ring (makes silver corona pop!)
      const veil = ctx.createRadialGradient(0, 0, curR * 0.15, 0, 0, curR * 1.02);
      veil.addColorStop(0.0, `rgba(24, 14, 52, ${(0.34 * env).toFixed(3)})`);
      veil.addColorStop(0.76, `rgba(42, 22, 86, ${(0.28 * env).toFixed(3)})`);
      veil.addColorStop(0.95, `rgba(142, 92, 232, ${(0.22 * env).toFixed(3)})`);
      veil.addColorStop(1.0, 'rgba(110, 72, 200, 0)');
      ctx.fillStyle = veil;
      ctx.beginPath();
      ctx.arc(0, 0, curR * 1.02, 0, TAU);
      ctx.fill();

      ctx.globalCompositeOperation = 'lighter';
      drawSoftGlow(ctx, 0, 0, curR * 0.96, '#9668ff', 0.36 * env, 'lighter');

      // Radiant Silver-Violet Eclipse Corona Ring with plasma flares
      const coronaSegs = 48;
      ctx.beginPath();
      for (let i = 0; i <= coronaSegs; i++) {
        const a = (i / coronaSegs) * TAU;
        const flare = Math.sin(a * 8 - t * 4.5) * curR * 0.032 + Math.cos(a * 13 + t * 6.5) * curR * 0.018;
        const px = Math.cos(a) * (curR * 0.94 + flare);
        const py = Math.sin(a) * (curR * 0.94 + flare);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.strokeStyle = `rgba(192, 154, 255, ${(0.82 * env).toFixed(3)})`;
      ctx.lineWidth = 4.6 * (0.6 + 0.4 * inv);
      ctx.stroke();

      // Razor-bright silver-white inner eclipse rim
      ctx.strokeStyle = `rgba(240, 246, 255, ${(0.94 * env).toFixed(3)})`;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.arc(0, 0, curR * 0.93, 0, TAU);
      ctx.stroke();

      // Diamond-ring eclipse flare blazing along the rim
      const diaA = -Math.PI * 0.25 + t * 0.55;
      const dx = Math.cos(diaA) * curR * 0.93;
      const dy = Math.sin(diaA) * curR * 0.93;
      drawSoftGlow(ctx, dx, dy, 34 * env, '#d8c8ff', 0.85 * env, 'lighter');
      drawSparkle4(ctx, dx, dy, 18 * env, t * 2.5, '#ffffff', 0.98 * env);

      // 4 Orbiting Silver-Violet Lunar Crescents circling the eclipse!
      const cR = clamp(curR * 0.13, 14, 28);
      for (let i = 0; i < 4; i++) {
        const a = t * 2.35 + i * (Math.PI * 0.5) + p * 2.2;
        const cx = Math.cos(a) * curR * 0.72;
        const cy = Math.sin(a) * curR * 0.72;

        drawSoftGlow(ctx, cx, cy, cR * 1.6, '#b498ff', 0.55 * env, 'lighter');
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(a + Math.PI * 0.5);
        ctx.fillStyle = `rgba(232, 244, 255, ${(0.94 * env).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(0, 0, cR, -Math.PI * 0.56, Math.PI * 0.56, false);
        ctx.quadraticCurveTo(cR * 0.28, cR * 0.42, cR * 0.36, 0);
        ctx.quadraticCurveTo(cR * 0.28, -cR * 0.42, Math.cos(-Math.PI * 0.56) * cR, Math.sin(-Math.PI * 0.56) * cR);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Starry nebula mist & twinkling silver-lavender stars inside the eclipse
      for (let i = 0; i < 16; i++) {
        const h1 = hash1(i * 31 + 5);
        const h2 = hash1(i * 47 + 17);
        const a = h1 * TAU + t * (0.45 + h2 * 0.55);
        const sr = curR * (0.18 + h2 * 0.74);
        const tw = 0.45 + 0.55 * Math.abs(Math.sin(t * 5.2 + i * 1.9));
        drawSparkle4(
          ctx,
          Math.cos(a) * sr,
          Math.sin(a) * sr,
          (3.6 + h1 * 4.4) * tw * env,
          t * 3 + i,
          i % 2 === 0 ? '#eef4ff' : '#d2b4ff',
          tw * 0.90 * env
        );
      }
    } else if (id === 'beaver' || id === 'badger' || id === 'royal') {
      // -----------------------------------------------------------------------
      // ROYAL: Złoty Deszcz Pyłu — harp light beams, swirling notes & golden rain
      // -----------------------------------------------------------------------
      const curR = r * (0.40 + 0.60 * easeOut);

      ctx.globalCompositeOperation = 'lighter';
      drawSoftGlow(ctx, 0, 0, curR * 1.08, '#ffd452', 0.40 * env, 'lighter');
      drawSoftGlow(ctx, 0, 0, curR * 0.62, '#fff5be', 0.38 * env, 'lighter');

      // Triple golden harmonic harp-stave rings
      const staves = [1.0, 0.91, 0.82];
      for (let k = 0; k < staves.length; k++) {
        ctx.strokeStyle = k === 0
          ? `rgba(255, 232, 128, ${(0.84 * env).toFixed(3)})`
          : `rgba(255, 246, 196, ${(0.52 * env).toFixed(3)})`;
        ctx.lineWidth = k === 0 ? 3.2 : 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, curR * staves[k], 0, TAU);
        ctx.stroke();
      }

      // 8 Plucked Golden Harp-String Beams cascading down across the aura!
      ctx.lineCap = 'round';
      for (let i = 0; i < 8; i++) {
        const frac = (i / 7) * 2 - 1; // -1..1
        const bx = frac * curR * 0.74;
        const chordH = Math.sqrt(Math.max(0.08, 1 - frac * frac * 0.62)) * curR;
        const vib = Math.sin(t * 16 + i * 1.4) * 5.5 * env;
        const beamGrad = ctx.createLinearGradient(bx, -chordH * 1.15, bx, chordH * 0.92);
        beamGrad.addColorStop(0.0, 'rgba(255, 246, 184, 0)');
        beamGrad.addColorStop(0.28, `rgba(255, 224, 108, ${(0.56 * env).toFixed(3)})`);
        beamGrad.addColorStop(0.65, `rgba(255, 248, 206, ${(0.72 * env).toFixed(3)})`);
        beamGrad.addColorStop(1.0, 'rgba(255, 206, 78, 0)');
        ctx.strokeStyle = beamGrad;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(bx, -chordH * 1.15);
        ctx.quadraticCurveTo(bx + vib, 0, bx, chordH * 0.92);
        ctx.stroke();
      }

      // 24 Shimmering Falling Golden Stardust Rain Streaks
      for (let i = 0; i < 24; i++) {
        const h1 = hash1(i * 37 + 9);
        const h2 = hash1(i * 61 + 3);
        const dropP = (t * (0.9 + h2 * 0.7) + h1 * 3.7) % 1;
        const rx = (h1 * 2 - 1) * curR * 0.92;
        const maxY = Math.sqrt(Math.max(100, curR * curR - rx * rx));
        const ry = lerp(-maxY * 1.05, maxY * 0.95, dropP);
        const dropA = Math.sin(dropP * Math.PI) * env;
        const len = 14 + h2 * 18;

        ctx.strokeStyle = i % 3 === 0
          ? `rgba(255, 252, 224, ${(0.92 * dropA).toFixed(3)})`
          : `rgba(255, 218, 92, ${(0.82 * dropA).toFixed(3)})`;
        ctx.lineWidth = 1.6 + h2 * 1.2;
        ctx.beginPath();
        ctx.moveTo(rx, ry - len);
        ctx.lineTo(rx, ry);
        ctx.stroke();

        if (i % 2 === 0) {
          drawSparkle4(ctx, rx, ry, 4.4 * dropA, t * 5 + i, '#fff9d6', 0.92 * dropA);
        }
      }

      // 12 Swirling Golden Musical Notes (♪, ♫) ascending around the royal symphony
      const canText = typeof ctx.fillText === 'function';
      if (canText) {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
      }
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU + t * 1.35 + p * 1.6;
        const nr = curR * (0.52 + (i % 3) * 0.21);
        const nx = Math.cos(a) * nr;
        const ny = Math.sin(a) * nr - Math.sin(t * 4 + i) * 8;
        const noteCol = i % 3 === 0 ? '#ffffff' : i % 3 === 1 ? '#fff4b4' : '#ffd254';
        drawSoftGlow(ctx, nx, ny, 15, noteCol, 0.45 * env, 'lighter');
        if (canText) {
          ctx.font = `700 ${16 + (i % 3) * 3}px Georgia, serif`;
          ctx.fillStyle = noteCol;
          ctx.globalAlpha = clamp(env * 0.95, 0, 1);
          ctx.fillText(i % 2 === 0 ? '♪' : '♫', nx, ny);
        } else {
          drawSparkle4(ctx, nx, ny, 6.5 * env, t * 4 + i, noteCol, env);
        }
      }
      ctx.globalAlpha = 1;
    } else {
      // -----------------------------------------------------------------------
      // STAR (default): Supernowa Gwiazd — gold-cyan supernova, beams & prism rings
      // -----------------------------------------------------------------------
      const curR = r * (0.24 + 0.76 * easeOut);
      const flash = Math.pow(inv, 1.35) * fadeIn;

      ctx.globalCompositeOperation = 'lighter';

      // Multi-layered cosmic gold-cyan-violet supernova bloom
      drawSoftGlow(ctx, 0, 0, curR * 1.24, '#b88cff', 0.48 * flash, 'lighter');
      drawSoftGlow(ctx, 0, 0, curR * 0.98, '#54f0ff', 0.62 * flash, 'lighter');
      drawSoftGlow(ctx, 0, 0, curR * 0.66, '#ffe270', 0.85 * flash, 'lighter');
      drawSoftGlow(ctx, 0, 0, curR * 0.34, '#ffffff', 0.96 * flash, 'lighter');

      // 12 Radiant alternating gold & cyan supernova light beams
      const beamCount = 12;
      for (let i = 0; i < beamCount; i++) {
        const a = (i / beamCount) * TAU + t * 0.45 + p * 0.85;
        const major = i % 2 === 0;
        const bLen = curR * (major ? 1.12 : 0.82) * (0.9 + 0.1 * Math.sin(t * 7 + i));
        const halfSpread = major ? 0.085 : 0.055;
        const bg = ctx.createLinearGradient(0, 0, Math.cos(a) * bLen, Math.sin(a) * bLen);
        bg.addColorStop(0.0, `rgba(255, 255, 240, ${(0.82 * env).toFixed(3)})`);
        bg.addColorStop(0.45, major
          ? `rgba(255, 224, 112, ${(0.56 * env).toFixed(3)})`
          : `rgba(104, 244, 255, ${(0.56 * env).toFixed(3)})`);
        bg.addColorStop(1.0, 'rgba(176, 134, 255, 0)');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a - halfSpread) * bLen, Math.sin(a - halfSpread) * bLen);
        ctx.lineTo(Math.cos(a + halfSpread) * bLen, Math.sin(a + halfSpread) * bLen);
        ctx.closePath();
        ctx.fill();
      }

      // 3 Expanding Prismatic Shockwave Rings (gold, cyan, violet)
      ctx.strokeStyle = `rgba(255, 246, 188, ${(0.95 * env).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.8, 10 * inv * inv);
      ctx.beginPath();
      ctx.arc(0, 0, curR, 0, TAU);
      ctx.stroke();

      ctx.strokeStyle = `rgba(112, 246, 255, ${(0.82 * env).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.4, 6.2 * inv);
      ctx.beginPath();
      ctx.arc(0, 0, curR * 0.86, 0, TAU);
      ctx.stroke();

      ctx.save();
      ctx.rotate(-t * 0.9);
      ctx.strokeStyle = `rgba(210, 158, 255, ${(0.72 * env).toFixed(3)})`;
      ctx.lineWidth = 2.4;
      ctx.setLineDash([12, 9]);
      ctx.beginPath();
      ctx.arc(0, 0, curR * 0.72, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // Blazing double 8-pointed supernova star core
      ctx.save();
      ctx.rotate(t * 0.8 + p * 1.2);
      drawStarPath(ctx, 0, 0, curR * 0.56 * (0.45 + 0.55 * inv), curR * 0.14 * inv, 8, 0);
      ctx.fillStyle = `rgba(255, 250, 214, ${(0.90 * env).toFixed(3)})`;
      ctx.fill();
      drawStarPath(ctx, 0, 0, curR * 0.40 * (0.45 + 0.55 * inv), curR * 0.10 * inv, 8, Math.PI / 8);
      ctx.fillStyle = `rgba(134, 248, 255, ${(0.82 * env).toFixed(3)})`;
      ctx.fill();
      ctx.restore();

      // 18 Outward-streaming prismatic star shards
      const shardCols = ['#fff8c4', '#86f6ff', '#e4b8ff', '#ffffff'];
      for (let i = 0; i < 18; i++) {
        const h1 = hash1(i * 47 + 5);
        const a = (i / 18) * TAU + p * 0.42;
        const dist = curR * (0.28 + easeOut * (0.56 + h1 * 0.34));
        drawSparkle4(
          ctx,
          Math.cos(a) * dist,
          Math.sin(a) * dist,
          (5.5 + h1 * 5.0) * env,
          a + t * 4,
          shardCols[i % shardCols.length],
          0.95 * env
        );
      }
    }

    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // 6. drawLightingAndAtmosphere (Screen Space 0..viewW, 0..viewH)
  // Supports 4 unique biomes: 'meadow' | 'autumn' | 'crystal' | 'frost'
  // ---------------------------------------------------------------------------
  function drawAuroraBorealis(ctx, camX, viewW, viewH, time, day) {
    if (!state.auroraStamps || state.auroraStamps.length === 0) return;
    const prevSmooth = ctx.imageSmoothingEnabled;
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.globalCompositeOperation = 'lighter';

    const maxH = Math.max(150, viewH * 0.38);
    const intensityBoost = 0.78 + day.nightness * 0.42;

    // 3 flowing layered aurora curtains (emerald, turquoise, sapphire-violet)
    const ribbons = [
      { stampIdx: 0, baseY: maxH * 0.44, amp1: 26, amp2: 14, freq1: 0.0042, freq2: 0.0095, speed1: 0.55, speed2: 0.92, hScale: 0.98, alpha: 0.30, parallax: 0.032 },
      { stampIdx: 1, baseY: maxH * 0.30, amp1: 22, amp2: 12, freq1: 0.0051, freq2: 0.0110, speed1: -0.44, speed2: 0.76, hScale: 0.84, alpha: 0.27, parallax: 0.022 },
      { stampIdx: 2, baseY: maxH * 0.22, amp1: 18, amp2: 10, freq1: 0.0036, freq2: 0.0082, speed1: 0.38, speed2: -0.64, hScale: 0.76, alpha: 0.22, parallax: 0.015 }
    ];

    const steps = 26;
    const stepW = (viewW + 140) / steps;

    for (let r = 0; r < ribbons.length; r++) {
      const rb = ribbons[r];
      const stamp = state.auroraStamps[rb.stampIdx % state.auroraStamps.length];
      const pShift = -camX * rb.parallax;

      for (let i = 0; i <= steps; i++) {
        const sx = -70 + i * stepW;
        const wx = sx - pShift;
        const edgeFade = Math.sin(clamp(i / steps, 0, 1) * Math.PI);
        if (edgeFade <= 0.02) continue;

        const wave = Math.sin(wx * rb.freq1 + time * rb.speed1 + r * 1.7) * rb.amp1
          + Math.cos(wx * rb.freq2 - time * rb.speed2 + r * 2.9) * rb.amp2;
        const fold = 0.52 + 0.48 * Math.sin(wx * 0.013 + time * (1.1 + r * 0.25) + i * 0.55);
        const curtainH = maxH * rb.hScale * (0.76 + 0.32 * fold);
        const curtainW = stepW * 2.55;
        const cy = rb.baseY + wave;
        const tilt = Math.cos(wx * rb.freq1 + time * rb.speed1 + r * 1.7) * 0.12;
        const a = clamp(rb.alpha * intensityBoost * edgeFade * (0.55 + 0.45 * fold), 0, 0.42);

        ctx.save();
        ctx.translate(sx, cy);
        ctx.rotate(tilt);
        ctx.globalAlpha = a;
        ctx.drawImage(stamp, -curtainW * 0.5, -curtainH * 0.74, curtainW, curtainH);
        ctx.restore();
      }
    }

    // Soft shimmering emerald-cyan sky crown sheen along top edge
    const crownGrad = ctx.createLinearGradient(0, 0, 0, maxH * 0.72);
    crownGrad.addColorStop(0.0, `rgba(74, 244, 212, ${(0.11 * intensityBoost).toFixed(3)})`);
    crownGrad.addColorStop(0.45, `rgba(78, 178, 255, ${(0.06 * intensityBoost).toFixed(3)})`);
    crownGrad.addColorStop(1.0, 'rgba(92, 120, 255, 0)');
    ctx.globalAlpha = 1;
    ctx.fillStyle = crownGrad;
    ctx.fillRect(0, 0, viewW, maxH * 0.72);

    ctx.imageSmoothingEnabled = prevSmooth;
    ctx.restore();
  }

  function drawCornerFoliage(ctx, viewW, viewH, time, day, biome) {
    if (!state.cornerFoliage) return;
    const cornerScale = clamp(Math.min(viewW, viewH) / 760, 0.55, 1.15);
    const bStyle = biome || day.biome || 'meadow';

    if (bStyle === 'crystal') {
      // Subtle silhouetted translucent crystal cavern shards tucked in the 4 outer corners
      const corners = [
        { x: 0, y: 0, ang: 0.62 },
        { x: viewW, y: 0, ang: Math.PI - 0.62 },
        { x: 0, y: viewH, ang: -0.62 },
        { x: viewW, y: viewH, ang: Math.PI + 0.62 }
      ];
      ctx.save();
      for (let c = 0; c < corners.length; c++) {
        const cn = corners[c];
        ctx.save();
        ctx.translate(cn.x, cn.y);
        ctx.rotate(cn.ang);
        for (let k = -1; k <= 1; k++) {
          const len = (k === 0 ? 74 : 52) * cornerScale;
          const w = (k === 0 ? 15 : 11) * cornerScale;
          ctx.save();
          ctx.rotate(k * 0.36);
          ctx.fillStyle = 'rgba(8, 34, 46, 0.56)';
          ctx.beginPath();
          ctx.moveTo(-6, -w * 0.7);
          ctx.lineTo(len, 0);
          ctx.lineTo(-6, w * 0.7);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = `rgba(98, 246, 240, ${(0.22 + 0.1 * Math.sin(time * 2.1 + c + k)).toFixed(3)})`;
          ctx.lineWidth = 1.1;
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();
      }
      ctx.restore();
      return;
    }

    if (bStyle === 'frost') {
      // Delicate frosted ice-fern filigree hugging the 4 outer corners with soft icy sparkle
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < state.cornerFoliage.length; i++) {
        const b = state.cornerFoliage[i];
        const ox = b.cx * viewW;
        const oy = b.cy * viewH;
        const len = b.len * 0.86 * cornerScale;
        ctx.save();
        ctx.translate(ox, oy);
        ctx.rotate(b.baseAngle);

        ctx.strokeStyle = 'rgba(202, 242, 255, 0.24)';
        ctx.lineWidth = 1.6 * cornerScale;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-4, 0);
        ctx.quadraticCurveTo(len * 0.5, b.dir * 6 * cornerScale, len, b.dir * 2 * cornerScale);
        ctx.stroke();

        for (let k = 0; k < b.leaves; k++) {
          const frac = (k + 0.7) / b.leaves;
          const lx = frac * len;
          const ly = b.dir * Math.sin(frac * Math.PI) * 5 * cornerScale;
          const side = k % 2 === 0 ? 1 : -1;
          const barb = (13 - frac * 5) * cornerScale;
          ctx.strokeStyle = 'rgba(222, 248, 255, 0.22)';
          ctx.lineWidth = 1.15 * cornerScale;
          ctx.beginPath();
          ctx.moveTo(lx, ly);
          ctx.lineTo(lx + barb * 0.65, ly + side * barb * 0.72);
          ctx.stroke();
        }
        ctx.restore();
      }
      ctx.restore();
      return;
    }

    // Meadow (dark emerald foliage) or Autumn (warm russet/crimson/gold autumn boughs)
    const isAutumn = bStyle === 'autumn';
    const twigCol = isAutumn
      ? lerpRGB([68, 34, 18], [38, 20, 24], day.nightness)
      : lerpRGB([14, 44, 30], [10, 22, 34], day.nightness);
    const leafColDark = isAutumn
      ? lerpRGB([154, 46, 26], [88, 28, 28], day.nightness)
      : lerpRGB([14, 44, 30], [10, 22, 34], day.nightness);
    const leafColMid = isAutumn
      ? lerpRGB([212, 118, 34], [128, 66, 32], day.nightness)
      : lerpRGB([24, 68, 44], [18, 42, 54], day.nightness);
    const leafColGold = lerpRGB([236, 174, 52], [148, 102, 42], day.nightness);

    ctx.save();
    for (let i = 0; i < state.cornerFoliage.length; i++) {
      const b = state.cornerFoliage[i];
      const ox = b.cx * viewW;
      const oy = b.cy * viewH;
      const sway = Math.sin(time * 1.15 + b.phase) * 0.055;
      const len = b.len * cornerScale;

      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(b.baseAngle + sway);

      // Slender curved twig
      ctx.strokeStyle = rgbStr(twigCol, 0.44);
      ctx.lineWidth = 2.4 * cornerScale;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-6, 0);
      ctx.quadraticCurveTo(len * 0.5, b.dir * 8 * cornerScale, len, b.dir * 3 * cornerScale);
      ctx.stroke();

      // Soft painterly leaves tucked along the corner bough
      for (let k = 0; k < b.leaves; k++) {
        const frac = (k + 0.7) / b.leaves;
        const lx = frac * len;
        const ly = b.dir * Math.sin(frac * Math.PI) * 6 * cornerScale;
        const side = k % 2 === 0 ? 1 : -1;
        const leafR = (16 - frac * 5) * cornerScale;
        const leafW = leafR * 0.48;
        const leafAng = side * (0.55 + frac * 0.25) + Math.sin(time * 1.8 + b.phase + k) * 0.06;

        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(leafAng);
        if (isAutumn) {
          const c = (k + i) % 3 === 0 ? leafColDark : (k + i) % 3 === 1 ? leafColMid : leafColGold;
          ctx.fillStyle = rgbStr(c, 0.48);
          ctx.translate(leafR * 0.45, 0);
          drawMapleLeafPath(ctx, leafR * 0.62);
          ctx.fill();
        } else {
          ctx.fillStyle = k % 2 === 0 ? rgbStr(leafColDark, 0.48) : rgbStr(leafColMid, 0.40);
          ctx.beginPath();
          ctx.ellipse(leafR * 0.45, 0, leafR * 0.62, leafW, 0, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  function drawLightingAndAtmosphere(ctx, camX, camY, viewW, viewH, time, dayProgress, bossActive, lights, motes, biomeStyle = 'meadow') {
    ensureInit(viewW, viewH);
    const t = Number.isFinite(time) ? time : 0;
    const biome = normalizeBiome(biomeStyle);
    const day = sampleDayState(dayProgress, !!bossActive, biome);
    const halfW = viewW * 0.5;
    const halfH = viewH * 0.5;
    const lightList = Array.isArray(lights) ? lights : [];

    // Pre-project visible lights once for both Layer 1 (multiply) & Layer 2 (bloom)
    const visibleLights = [];
    for (let i = 0; i < lightList.length; i++) {
      const l = lightList[i];
      if (!l || !Number.isFinite(l.x) || !Number.isFinite(l.y)) continue;
      const r = Math.max(12, l.r || 120);
      const sx = l.x - camX + halfW;
      const sy = l.y - camY + halfH;
      if (sx + r * 1.2 < 0 || sx - r * 1.2 > viewW || sy + r * 1.2 < 0 || sy - r * 1.2 > viewH) {
        continue;
      }
      visibleLights.push({
        sx,
        sy,
        r,
        color: l.color || '#ffe494',
        intensity: l.intensity !== undefined ? clamp(l.intensity, 0, 1.5) : 0.9
      });
    }

    ctx.save();

    // -------------------------------------------------------------------------
    // LAYER 1: Dynamic Multiply Lighting (1/3-scale offscreen lightCanvas)
    // -------------------------------------------------------------------------
    const lctx = state.lightCtx;
    const lw = state.lightW;
    const lh = state.lightH;
    const sxScale = lw / viewW;
    const syScale = lh / viewH;

    lctx.globalCompositeOperation = 'source-over';
    lctx.globalAlpha = 1;
    lctx.fillStyle = rgbStr(day.ambient);
    lctx.fillRect(0, 0, lw, lh);

    // Punch warm/magical radial light pools into the multiply lightmap
    lctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < visibleLights.length; i++) {
      const vl = visibleLights[i];
      const stamp = getGlowStamp(vl.color);
      const rx = vl.r * sxScale;
      const ry = vl.r * syScale;
      lctx.globalAlpha = clamp(vl.intensity * (0.68 + day.nightness * 0.36), 0, 1);
      lctx.drawImage(stamp, vl.sx * sxScale - rx, vl.sy * syScale - ry, rx * 2, ry * 2);
    }
    lctx.globalAlpha = 1;
    lctx.globalCompositeOperation = 'source-over';

    // Composite smooth upscaled lightmap onto scene with 'multiply'
    const prevSmooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = true;
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = 0.92;
    ctx.drawImage(state.lightCanvas, 0, 0, lw, lh, 0, 0, viewW, viewH);
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = prevSmooth;

    // -------------------------------------------------------------------------
    // LAYER 2: Soft Additive Bloom ('lighter') for Lamps, Mushrooms, Fireflies, Wand
    // -------------------------------------------------------------------------
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < visibleLights.length; i++) {
      const vl = visibleLights[i];
      const stamp = getGlowStamp(vl.color);
      const bloomR = vl.r * 0.72;
      const bloomAlpha = clamp(vl.intensity * 0.175 * day.bloomBoost, 0.05, 0.28);
      ctx.globalAlpha = bloomAlpha;
      ctx.drawImage(stamp, vl.sx - bloomR, vl.sy - bloomR, bloomR * 2, bloomR * 2);
    }
    ctx.globalAlpha = 1;

    // -------------------------------------------------------------------------
    // LAYER 3: Volumetric Shafts (Sun/Moon/Amber/Crystal) + Frost Aurora Borealis
    // -------------------------------------------------------------------------
    const rayStamp = getGodRayStamp(day.ray);
    if (rayStamp) {
      const rayParallax = -camX * (biome === 'crystal' ? 0.055 : 0.075);
      const diag = Math.hypot(viewW, viewH);
      const rayCount = biome === 'frost' ? 3 : 5;
      const prevRaySmooth = ctx.imageSmoothingEnabled;
      ctx.imageSmoothingEnabled = true;

      for (let i = 0; i < rayCount; i++) {
        const baseFrac = biome === 'frost' ? (0.20 + i * 0.30) : (0.24 + i * 0.19);
        const drift = Math.sin(t * (0.26 + i * 0.065) + i * 1.9) * (biome === 'crystal' ? 22 : 38);
        const originX = mod(viewW * baseFrac + rayParallax + drift, viewW * 1.2) - viewW * 0.06;
        const originY = -95;
        const rayHalfW = (biome === 'crystal' ? (98 + (i % 3) * 38) : (135 + (i % 3) * 52)) * clamp(viewW / 1280, 0.65, 1.35);
        // Crystal cavern features steeper near-vertical emerald-cyan light pillars
        const baseAngle = biome === 'crystal' ? 1.76 : biome === 'autumn' ? 2.24 : 2.18;
        const angle = baseAngle + Math.sin(t * 0.20 + i) * 0.022;
        const len = diag * 1.02;
        const breathe = 0.58 + 0.42 * Math.sin(t * (0.52 + i * 0.12) + i * 2.1);
        const rAlpha = clamp(day.rayAlpha * 0.96 * breathe, 0, 0.24);

        if (rAlpha <= 0.004) continue;

        ctx.save();
        ctx.translate(originX, originY);
        ctx.rotate(angle);
        ctx.globalAlpha = rAlpha;
        ctx.drawImage(rayStamp, 0, -rayHalfW, len, rayHalfW * 2);
        ctx.restore();
      }

      ctx.globalAlpha = 1;
      ctx.imageSmoothingEnabled = prevRaySmooth;
    }

    // Breathtaking Animated Aurora Borealis across upper sky in Frost biome!
    if (biome === 'frost') {
      drawAuroraBorealis(ctx, camX, viewW, viewH, t, day);
    }

    // -------------------------------------------------------------------------
    // LAYER 4: Biome Foreground Parallax Motes (1.18x Camera Parallax Depth!)
    // - meadow: flower petals, golden fireflies & fairy pollen
    // - autumn: swirling colorful maple leaves (crimson, gold, russet) & amber fireflies
    // - crystal: rising bioluminescent cyan/emerald/amethyst spores
    // - frost: gentle drifting fairytale snow & crystalline snowflakes
    // -------------------------------------------------------------------------
    const spanW = viewW + 80;
    const spanH = viewH + 80;

    // 4A. Render caller-provided motes (if passed) with enhanced 1.18x parallax & biome tinting
    if (Array.isArray(motes) && motes.length > 0) {
      for (let i = 0; i < motes.length; i++) {
        const m = motes[i];
        if (!m) continue;
        const px = mod((m.x || 0) - camX * 1.18 + t * (m.speed || 12), spanW) - 40;
        const py = mod((m.y || 0) - camY * 1.18 + Math.sin(t * 1.3 + (m.phase || i)) * 28, spanH) - 40;
        const tw = 0.38 + 0.62 * Math.abs(Math.sin(t * 2.4 + (m.phase || i)));
        const r = (m.r || 2.2) * (m.isFirefly ? 1.25 : 0.95);

        if (m.isFirefly) {
          const fAlpha = tw * (0.48 + day.nightness * 0.48);
          const fGlow = biome === 'crystal' ? '#5ef8ff' : biome === 'frost' ? '#b8f2ff' : '#ffe880';
          const fCore = biome === 'crystal'
            ? `rgba(186, 255, 255, ${fAlpha.toFixed(3)})`
            : biome === 'frost'
              ? `rgba(232, 250, 255, ${fAlpha.toFixed(3)})`
              : `rgba(255, 250, 200, ${fAlpha.toFixed(3)})`;
          drawSoftGlow(ctx, px, py, r * 5.2, fGlow, fAlpha * 0.52, 'lighter');
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = fCore;
          ctx.beginPath();
          ctx.arc(px, py, r * 0.78, 0, TAU);
          ctx.fill();
        } else if (biome === 'meadow') {
          // Soft sunlit petal / fairy pollen
          ctx.save();
          ctx.globalCompositeOperation = 'source-over';
          ctx.translate(px, py);
          ctx.rotate(t * 0.9 + (m.phase || i));
          ctx.fillStyle = `rgba(255, 244, 248, ${(tw * 0.42).toFixed(3)})`;
          ctx.beginPath();
          ctx.ellipse(0, 0, r * 1.5, r * 0.78, 0, 0, TAU);
          ctx.fill();
          ctx.restore();
        }
      }
    }

    // 4B. Built-in biome foreground motes (always rich & expressive for every biome)
    const hasCallerMotes = Array.isArray(motes) && motes.length > 0;
    const fgLimit = biome === 'meadow'
      ? (hasCallerMotes ? 18 : 42)
      : state.fgMotes.length;

    for (let i = 0; i < fgLimit; i++) {
      const m = state.fgMotes[i];
      const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * 2.1 + m.phase));

      if (biome === 'autumn') {
        // Swirling colorful autumn maple leaves + occasional warm amber fireflies
        if (i % 5 === 0) {
          const px = mod(m.x - camX * 1.18 + t * m.vx * 0.8, spanW) - 40;
          const py = mod(m.y - camY * 1.18 + t * m.vy + Math.sin(t * 1.5 + m.phase) * 22, spanH) - 40;
          const a = tw * (0.45 + day.nightness * 0.48);
          drawSoftGlow(ctx, px, py, m.r * 5.2, '#ffbe58', a * 0.52, 'lighter');
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = `rgba(255, 236, 178, ${a.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(px, py, m.r * 0.75, 0, TAU);
          ctx.fill();
        } else {
          const px = mod(m.x - camX * 1.18 + t * (24 + m.vx * 1.15) + Math.sin(t * 1.6 + m.phase) * 26, spanW) - 40;
          const py = mod(m.y - camY * 1.18 + t * (16 + Math.abs(m.vy) * 1.2) + Math.cos(t * 1.3 + m.phase) * 18, spanH) - 40;
          const flutter = 0.42 + 0.58 * Math.abs(Math.cos(t * 2.4 + m.phase));
          ctx.save();
          ctx.globalCompositeOperation = 'source-over';
          ctx.translate(px, py);
          ctx.rotate(t * m.spinSpeed * 1.25 + m.phase);
          ctx.scale(1, flutter);
          ctx.globalAlpha = 0.68 - day.nightness * 0.22;
          ctx.fillStyle = m.leafColor;
          drawMapleLeafPath(ctx, m.leafSize);
          ctx.fill();
          ctx.restore();
        }
      } else if (biome === 'crystal') {
        // Rising bioluminescent cavern spores (cyan, emerald, lavender)
        const px = mod(m.x - camX * 1.18 + Math.sin(t * 0.95 + m.phase) * 34 + t * 5, spanW) - 40;
        const py = mod(m.y - camY * 1.18 - t * (10 + m.r * 3.2), spanH) - 40;
        const pulse = 0.42 + 0.58 * Math.abs(Math.sin(t * 2.2 + m.phase));
        const sr = 1.6 + (m.r * 0.55);
        drawSoftGlow(ctx, px, py, sr * 5.8, m.sporeColor, pulse * 0.52, 'lighter');
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = m.sporeColor;
        ctx.globalAlpha = clamp(pulse * 0.92, 0, 1);
        ctx.beginPath();
        ctx.arc(px, py, sr * 0.78, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 1;
      } else if (biome === 'frost') {
        // Gently drifting fairytale snow & crystalline foreground snowflakes
        const px = mod(m.x - camX * 1.18 + t * 18 + Math.sin(t * 1.35 + m.phase) * 28, spanW) - 40;
        const py = mod(m.y - camY * 1.18 + t * m.snowFall, spanH) - 40;
        const snowAlpha = 0.42 + 0.44 * tw;
        ctx.globalCompositeOperation = 'lighter';
        if (m.snowCrystal) {
          drawSoftGlow(ctx, px, py, m.snowSize * 3.4, '#c4f4ff', snowAlpha * 0.28, 'lighter');
          drawSnowflakeGlyph(ctx, px, py, m.snowSize * 1.45, t * 0.8 + m.phase, '#eefaff', snowAlpha * 0.88);
        } else {
          ctx.fillStyle = `rgba(238, 250, 255, ${(snowAlpha * 0.82).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(px, py, m.snowSize * 0.78, 0, TAU);
          ctx.fill();
        }
      } else if (biome === 'sky') {
        // Golden celestial stardust & drifting high-altitude golden feathers/petals
        const px = mod(m.x - camX * 1.18 + t * (16 + m.vx * 0.7) + Math.sin(t * 1.2 + m.phase) * 26, spanW) - 40;
        const py = mod(m.y - camY * 1.18 - t * (12 + Math.abs(m.vy) * 0.9), spanH) - 40;
        const a = 0.44 + 0.52 * tw;
        const glowCol = i % 3 === 0 ? '#a8d8ff' : '#ffe28a';
        drawSoftGlow(ctx, px, py, m.r * 5.4, glowCol, a * 0.54, 'lighter');
        ctx.globalCompositeOperation = 'lighter';
        if (i % 4 === 0) {
          drawSparkle4(ctx, px, py, 3.2 + m.r * 1.1, t * 0.9 + m.phase, '#fff8d6', a * 0.9);
        } else {
          ctx.fillStyle = `rgba(255, 244, 198, ${(a * 0.88).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(px, py, m.r * 0.78, 0, TAU);
          ctx.fill();
        }
      } else {
        // Original meadow petals, fireflies & pollen (100% preserved)
        const px = mod(m.x - camX * 1.18 + t * m.vx, spanW) - 40;
        const py = mod(m.y - camY * 1.18 + t * m.vy + Math.sin(t * 1.45 + m.phase) * 24, spanH) - 40;

        if (m.kind === 'firefly') {
          const a = tw * (0.42 + day.nightness * 0.54);
          drawSoftGlow(ctx, px, py, m.r * 5.0, '#ffea88', a * 0.5, 'lighter');
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = `rgba(255, 252, 215, ${a.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(px, py, m.r * 0.72, 0, TAU);
          ctx.fill();
        } else if (m.kind === 'petal') {
          ctx.save();
          ctx.globalCompositeOperation = 'source-over';
          ctx.translate(px, py);
          ctx.rotate(t * m.spinSpeed + m.phase);
          const flutter = 0.55 + 0.45 * Math.abs(Math.cos(t * 2.6 + m.phase));
          ctx.globalAlpha = (0.42 - day.nightness * 0.14);
          ctx.fillStyle = m.tint;
          ctx.beginPath();
          ctx.ellipse(0, 0, m.r * 1.35, m.r * 0.68 * flutter, 0, 0, TAU);
          ctx.fill();
          ctx.restore();
        } else {
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = `rgba(226, 252, 255, ${(tw * 0.36).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(px, py, m.r, 0, TAU);
          ctx.fill();
        }
      }
    }

    ctx.globalCompositeOperation = 'source-over';

    // -------------------------------------------------------------------------
    // LAYER 5: Painterly Corner Framing & Biome Atmospheric Edge Vignette
    // -------------------------------------------------------------------------
    drawCornerFoliage(ctx, viewW, viewH, t, day, biome);

    const innerR = Math.min(viewW, viewH) * (biome === 'crystal' ? 0.30 : 0.34);
    const outerR = Math.max(viewW, viewH) * 0.76;
    const vigRgb = [day.vignette[0] | 0, day.vignette[1] | 0, day.vignette[2] | 0];
    const vigAlphaQ = Math.round(day.vignetteAlpha * 200) / 200;
    const vigKey = `${biome}:${viewW}x${viewH}:${vigRgb[0]},${vigRgb[1]},${vigRgb[2]}:${vigAlphaQ}`;
    if (!state.vigGradCache || state.vigGradCache.ctx !== ctx || state.vigGradCache.key !== vigKey) {
      const vg = ctx.createRadialGradient(halfW, halfH, innerR, halfW, halfH, outerR);
      vg.addColorStop(0.0, 'rgba(0, 0, 0, 0)');
      vg.addColorStop(0.68, rgbStr(vigRgb, vigAlphaQ * 0.32));
      vg.addColorStop(1.0, rgbStr(vigRgb, vigAlphaQ));
      state.vigGradCache = { ctx, key: vigKey, grad: vg };
    }
    ctx.fillStyle = state.vigGradCache.grad;
    ctx.fillRect(0, 0, viewW, viewH);

    // Subtle icy frosted rime rim on Frost biome edges
    if (biome === 'frost') {
      const rimKey = `frost:${viewW}x${viewH}`;
      if (!state.rimGradCache || state.rimGradCache.ctx !== ctx || state.rimGradCache.key !== rimKey) {
        const fg = ctx.createRadialGradient(halfW, halfH, Math.min(viewW, viewH) * 0.46, halfW, halfH, outerR * 1.02);
        fg.addColorStop(0.0, 'rgba(210, 244, 255, 0)');
        fg.addColorStop(0.76, 'rgba(186, 236, 255, 0.04)');
        fg.addColorStop(1.0, 'rgba(214, 246, 255, 0.22)');
        state.rimGradCache = { ctx, key: rimKey, grad: fg };
      }
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = state.rimGradCache.grad;
      ctx.fillRect(0, 0, viewW, viewH);
      ctx.globalCompositeOperation = 'source-over';
    } else if (biome === 'sky') {
      const rimKey = `sky:${viewW}x${viewH}`;
      if (!state.rimGradCache || state.rimGradCache.ctx !== ctx || state.rimGradCache.key !== rimKey) {
        const sg = ctx.createRadialGradient(halfW, halfH, Math.min(viewW, viewH) * 0.48, halfW, halfH, outerR * 1.02);
        sg.addColorStop(0.0, 'rgba(255, 224, 148, 0)');
        sg.addColorStop(0.78, 'rgba(255, 218, 130, 0.04)');
        sg.addColorStop(1.0, 'rgba(255, 224, 152, 0.16)');
        state.rimGradCache = { ctx, key: rimKey, grad: sg };
      }
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = state.rimGradCache.grad;
      ctx.fillRect(0, 0, viewW, viewH);
      ctx.globalCompositeOperation = 'source-over';
    }

    ctx.restore();
  }

  function drawWaterRipple(ctx, x, y, progress, biome) {
    const p = clamp(progress || 0, 0, 1);
    const alpha = (1 - p) * (1 - p) * 0.72;
    if (alpha <= 0.01) return;
    const rx = 10 + p * 44;
    const ry = rx * 0.52;
    const col = biome === 'crystal' ? '120, 248, 255' : biome === 'frost' ? '210, 244, 255' : biome === 'sky' ? '255, 232, 168' : '195, 242, 255';
    ctx.save();
    ctx.strokeStyle = `rgba(${col}, ${alpha.toFixed(3)})`;
    ctx.lineWidth = Math.max(0.8, 2.4 * (1 - p * 0.65));
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
    ctx.stroke();
    if (p > 0.18) {
      const p2 = (p - 0.18) / 0.82;
      const rx2 = 6 + p2 * 28;
      ctx.strokeStyle = `rgba(${col}, ${(alpha * 0.65).toFixed(3)})`;
      ctx.lineWidth = Math.max(0.6, 1.5 * (1 - p2 * 0.6));
      ctx.beginPath();
      ctx.ellipse(x, y, rx2, rx2 * 0.52, 0, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // 5. DISTINCT ORGANIC BIOME ARCHITECTURES (v4.0.0 — Non-Repetitive Layouts!)
  // Single source of truth for WebGL2 shaders, Canvas 2D fallback, collision & minimap!
  // ---------------------------------------------------------------------------

  // --- 5A & 5B. MEADOW & FROST: C1-Continuous Warped Marching-Arc Truchet Rivers & Glacial Rifts ---
  // Guaranteed constant natural width, ZERO pinches/breaks, ZERO seams, ZERO parallel stripes, O(1) GPU match!
  const MEADOW_RIVER_HALF = 59;
  const FROST_CREV_HALF = 60;

  function makeTruchetContourSystem(cfg) {
    const {
      T, rot, shiftX, shiftY,
      w1A, w1F1, w1F2, w2A, w2F1, w2F2,
      vFreqs, vBias, baseHalfW, halfWPhase, minBridgeSep
    } = cfg;
    const rc = Math.cos(rot);
    const rs = Math.sin(rot);
    const rawCache = new Map();
    const activeCache = new Map();
    const bankCache = new Map();
    const _wTmp = { qx: 0, qy: 0, j00: 1, j01: 0, j10: 0, j11: 1 };

    function warp(x, y, out) {
      const sx = x + shiftX;
      const sy = y + shiftY;
      const rx = sx * rc - sy * rs;
      const ry = sx * rs + sy * rc;
      const a1 = ry * w1F1 + 0.72;
      const a2 = rx * w1F2 - 0.64;
      const b1 = rx * w2F1 + ry * w2F2 + 1.55;
      const b2 = rx * w2F2 - ry * w2F1 + 2.85;
      out.qx = rx + w1A * Math.sin(a1) + w2A * Math.cos(b1);
      out.qy = ry + w1A * Math.cos(a2) + w2A * Math.sin(b2);
      const k00 = 1.0 - w2A * w2F1 * Math.sin(b1);
      const k01 = w1A * w1F1 * Math.cos(a1) - w2A * w2F2 * Math.sin(b1);
      const k10 = -w1A * w1F2 * Math.sin(a2) + w2A * w2F2 * Math.cos(b2);
      const k11 = 1.0 - w2A * w2F1 * Math.cos(b2);
      out.j00 = k00 * rc + k01 * rs;
      out.j01 = -k00 * rs + k01 * rc;
      out.j10 = k10 * rc + k11 * rs;
      out.j11 = -k10 * rs + k11 * rc;
      return out;
    }

    function invWarp(qx, qy) {
      let rx = qx;
      let ry = qy;
      for (let i = 0; i < 10; i++) {
        const a1 = ry * w1F1 + 0.72;
        const a2 = rx * w1F2 - 0.64;
        const b1 = rx * w2F1 + ry * w2F2 + 1.55;
        const b2 = rx * w2F2 - ry * w2F1 + 2.85;
        const wqx = rx + w1A * Math.sin(a1) + w2A * Math.cos(b1);
        const wqy = ry + w1A * Math.cos(a2) + w2A * Math.sin(b2);
        rx += (qx - wqx) * 0.85;
        ry += (qy - wqy) * 0.85;
      }
      const sx = rx * rc + ry * rs;
      const sy = -rx * rs + ry * rc;
      return [sx - shiftX, sy - shiftY];
    }

    function vertexBit(vx, vy) {
      if (vx === 0 && vy === 0) return 0;
      if (vx === 1 && vy === 0) return 0;
      if (vx === 0 && vy === 1) return 0;
      if (vx === 1 && vy === 1) return 1;
      const v = Math.sin(vx * vFreqs[0] + vy * vFreqs[1] + 0.55)
        + 0.72 * Math.cos(vx * vFreqs[2] - vy * vFreqs[3] + 1.95)
        + 0.48 * Math.sin(vx * vFreqs[4] + vy * vFreqs[5] + 3.80)
        + 0.34 * Math.cos(vx * vFreqs[6] - vy * vFreqs[7] + 0.90);
      return v >= vBias ? 1 : 0;
    }

    function getHalfW(x, y) {
      return baseHalfW + 5.5 * Math.sin(x * 0.0019 + y * 0.0015 + halfWPhase);
    }

    function evalFieldGrad(x, y, out) {
      warp(x, y, _wTmp);
      const qx = _wTmp.qx;
      const qy = _wTmp.qy;
      const tx = Math.floor(qx / T);
      const ty = Math.floor(qy / T);
      const ux = qx / T - tx;
      const uy = qy / T - ty;
      const mask = vertexBit(tx, ty)
        | (vertexBit(tx + 1, ty) << 1)
        | (vertexBit(tx, ty + 1) << 2)
        | (vertexBit(tx + 1, ty + 1) << 3);

      let sdQ = 9999.0;
      let nqx = 0.0;
      let nqy = 1.0;

      if (mask === 0) {
        sdQ = -9999.0;
      } else if (mask === 15) {
        sdQ = 9999.0;
      } else if (mask === 1 || mask === 14) {
        const r = Math.hypot(ux, uy) || 1e-6;
        const s = mask === 1 ? -1.0 : 1.0;
        sdQ = (r - 0.5) * T * s;
        nqx = (ux / r) * s;
        nqy = (uy / r) * s;
      } else if (mask === 2 || mask === 13) {
        const dx = ux - 1.0;
        const r = Math.hypot(dx, uy) || 1e-6;
        const s = mask === 2 ? -1.0 : 1.0;
        sdQ = (r - 0.5) * T * s;
        nqx = (dx / r) * s;
        nqy = (uy / r) * s;
      } else if (mask === 4 || mask === 11) {
        const dy = uy - 1.0;
        const r = Math.hypot(ux, dy) || 1e-6;
        const s = mask === 4 ? -1.0 : 1.0;
        sdQ = (r - 0.5) * T * s;
        nqx = (ux / r) * s;
        nqy = (dy / r) * s;
      } else if (mask === 8 || mask === 7) {
        const dx = ux - 1.0;
        const dy = uy - 1.0;
        const r = Math.hypot(dx, dy) || 1e-6;
        const s = mask === 8 ? -1.0 : 1.0;
        sdQ = (r - 0.5) * T * s;
        nqx = (dx / r) * s;
        nqy = (dy / r) * s;
      } else if (mask === 3 || mask === 12) {
        const s = mask === 3 ? -1.0 : 1.0;
        sdQ = (uy - 0.5) * T * s;
        nqx = 0.0;
        nqy = s;
      } else if (mask === 5 || mask === 10) {
        const s = mask === 5 ? -1.0 : 1.0;
        sdQ = (ux - 0.5) * T * s;
        nqx = s;
        nqy = 0.0;
      } else {
        const flip = Math.sin(tx * 2.13 + ty * 3.47 + 0.9) >= 0;
        const c1x = flip ? 1.0 : 0.0;
        const c1y = 0.0;
        const c2x = flip ? 0.0 : 1.0;
        const c2y = 1.0;
        const insideSign = (!flip ? (mask === 9) : (mask === 6)) ? -1.0 : 1.0;
        const d1x = ux - c1x;
        const d1y = uy - c1y;
        const r1 = Math.hypot(d1x, d1y) || 1e-6;
        const d2x = ux - c2x;
        const d2y = uy - c2y;
        const r2 = Math.hypot(d2x, d2y) || 1e-6;
        if (r1 < r2) {
          sdQ = (r1 - 0.5) * T * insideSign;
          nqx = (d1x / r1) * insideSign;
          nqy = (d1y / r1) * insideSign;
        } else {
          sdQ = (r2 - 0.5) * T * insideSign;
          nqx = (d2x / r2) * insideSign;
          nqy = (d2y / r2) * insideSign;
        }
      }

      const wxg = nqx * _wTmp.j00 + nqy * _wTmp.j10;
      const wyg = nqx * _wTmp.j01 + nqy * _wTmp.j11;
      const gmag = Math.max(0.55, Math.hypot(wxg, wyg));
      out.val = sdQ;
      out.gx = wxg / gmag;
      out.gy = wyg / gmag;
      out.g = 1.0;
      out.sd = sdQ / gmag;
      out.halfW = getHalfW(x, y);
      return out;
    }

    function getRawTileBridges(tx, ty) {
      const key = `${tx},${ty}`;
      if (rawCache.has(key)) return rawCache.get(key);
      if (rawCache.size > 480) rawCache.clear();

      const mask = vertexBit(tx, ty)
        | (vertexBit(tx + 1, ty) << 1)
        | (vertexBit(tx, ty + 1) << 2)
        | (vertexBit(tx + 1, ty + 1) << 3);
      if (mask === 0 || mask === 15) {
        rawCache.set(key, []);
        return [];
      }

      const hPos = 0.5 + 0.5 * Math.cos(tx * 19.1 - ty * 15.7 + 2.4);
      const prio = (tx === 0 && ty === 0) ? 9.9 : (0.5 + 0.5 * Math.sin(tx * 12.7 + ty * 23.3 + 1.1));
      const cands = [];
      const arcPt = (cx, cy, a0, a1, frac, pr) => {
        const a = a0 + (a1 - a0) * frac;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        return [cx + 0.5 * ca, cy + 0.5 * sa, ca, sa, pr];
      };
      const f = 0.30 + 0.40 * hPos;

      if (mask === 1 || mask === 14) cands.push(arcPt(0, 0, 0, Math.PI * 0.5, f, prio));
      else if (mask === 2 || mask === 13) cands.push(arcPt(1, 0, Math.PI * 0.5, Math.PI, f, prio));
      else if (mask === 4 || mask === 11) cands.push(arcPt(0, 1, -Math.PI * 0.5, 0, f, prio));
      else if (mask === 8 || mask === 7) cands.push(arcPt(1, 1, Math.PI, Math.PI * 1.5, f, prio));
      else if (mask === 3 || mask === 12) cands.push([f, 0.5, 0, 1, prio]);
      else if (mask === 5 || mask === 10) cands.push([0.5, f, 1, 0, prio]);
      else {
        const flip = Math.sin(tx * 2.13 + ty * 3.47 + 0.9) >= 0;
        const endFrac1 = hPos < 0.5 ? 0.18 : 0.82;
        const endFrac2 = hPos < 0.5 ? 0.82 : 0.18;
        if (!flip) {
          cands.push(arcPt(0, 0, 0, Math.PI * 0.5, endFrac1, prio));
          cands.push(arcPt(1, 1, Math.PI, Math.PI * 1.5, endFrac2, prio - 0.15));
        } else {
          cands.push(arcPt(1, 0, Math.PI * 0.5, Math.PI, endFrac1, prio));
          cands.push(arcPt(0, 1, -Math.PI * 0.5, 0, endFrac2, prio - 0.15));
        }
      }

      const list = [];
      for (let i = 0; i < cands.length; i++) {
        const c = cands[i];
        const pt = invWarp((tx + c[0]) * T, (ty + c[1]) * T);
        warp(pt[0], pt[1], _wTmp);
        const wnx = c[2] * _wTmp.j00 + c[3] * _wTmp.j10;
        const wny = c[2] * _wTmp.j01 + c[3] * _wTmp.j11;
        const ang = Math.atan2(wny, wnx) - Math.PI * 0.5;
        list.push({
          x: pt[0], y: pt[1], ang,
          cos: Math.cos(ang), sin: Math.sin(ang),
          prio: c[4]
        });
      }
      rawCache.set(key, list);
      return list;
    }

    function getActiveTileBridges(tx, ty) {
      const key = `${tx},${ty}`;
      if (activeCache.has(key)) return activeCache.get(key);
      if (activeCache.size > 480) activeCache.clear();

      const raw = getRawTileBridges(tx, ty);
      if (!raw.length) {
        activeCache.set(key, raw);
        return raw;
      }
      const active = [];
      for (let i = 0; i < raw.length; i++) {
        const b = raw[i];
        let suppressed = false;
        for (let dy = -1; dy <= 1 && !suppressed; dy++) {
          for (let dx = -1; dx <= 1 && !suppressed; dx++) {
            const nbs = getRawTileBridges(tx + dx, ty + dy);
            for (let j = 0; j < nbs.length; j++) {
              if (dx === 0 && dy === 0 && j === i) continue;
              const nb = nbs[j];
              if (Math.hypot(b.x - nb.x, b.y - nb.y) < minBridgeSep && nb.prio > b.prio) {
                suppressed = true;
                break;
              }
            }
          }
        }
        if (!suppressed) active.push(b);
      }
      activeCache.set(key, active);
      return active;
    }

    function getTileRangeForRect(left, top, right, bottom, pad) {
      const p = pad || 220;
      const x0 = left - p;
      const x1 = right + p;
      const y0 = top - p;
      const y1 = bottom + p;
      const corners = [
        [x0, y0], [x1, y0], [x0, y1], [x1, y1],
        [(x0 + x1) * 0.5, y0], [(x0 + x1) * 0.5, y1],
        [x0, (y0 + y1) * 0.5], [x1, (y0 + y1) * 0.5]
      ];
      let minQx = 1e12, maxQx = -1e12, minQy = 1e12, maxQy = -1e12;
      for (let i = 0; i < corners.length; i++) {
        warp(corners[i][0], corners[i][1], _wTmp);
        if (_wTmp.qx < minQx) minQx = _wTmp.qx;
        if (_wTmp.qx > maxQx) maxQx = _wTmp.qx;
        if (_wTmp.qy < minQy) minQy = _wTmp.qy;
        if (_wTmp.qy > maxQy) maxQy = _wTmp.qy;
      }
      return {
        minTx: Math.floor(minQx / T) - 1,
        maxTx: Math.floor(maxQx / T) + 1,
        minTy: Math.floor(minQy / T) - 1,
        maxTy: Math.floor(maxQy / T) + 1
      };
    }

    function getBridgesNear(x, y, out) {
      const arr = out || [];
      warp(x, y, _wTmp);
      const tx = Math.floor(_wTmp.qx / T);
      const ty = Math.floor(_wTmp.qy / T);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const list = getActiveTileBridges(tx + dx, ty + dy);
          for (let i = 0; i < list.length; i++) arr.push(list[i]);
        }
      }
      return arr;
    }

    function getBridgesInRect(left, top, right, bottom, out) {
      const arr = out || [];
      const rg = getTileRangeForRect(left, top, right, bottom, 260);
      for (let ty = rg.minTy; ty <= rg.maxTy; ty++) {
        for (let tx = rg.minTx; tx <= rg.maxTx; tx++) {
          const list = getActiveTileBridges(tx, ty);
          for (let i = 0; i < list.length; i++) arr.push(list[i]);
        }
      }
      return arr;
    }

    // Analytic shoreline / crevasse-rim boulder clusters projected onto exact curve banks (avoiding bridges)
    function getTileBanks(tx, ty, bankDist) {
      const key = `${tx},${ty}`;
      if (bankCache.has(key)) return bankCache.get(key);
      if (bankCache.size > 480) bankCache.clear();

      const mask = vertexBit(tx, ty)
        | (vertexBit(tx + 1, ty) << 1)
        | (vertexBit(tx, ty + 1) << 2)
        | (vertexBit(tx + 1, ty + 1) << 3);
      if (mask === 0 || mask === 15) {
        bankCache.set(key, []);
        return [];
      }

      const curves = [];
      if (mask === 1 || mask === 14) curves.push(['arc', 0, 0, 0, Math.PI * 0.5]);
      else if (mask === 2 || mask === 13) curves.push(['arc', 1, 0, Math.PI * 0.5, Math.PI]);
      else if (mask === 4 || mask === 11) curves.push(['arc', 0, 1, -Math.PI * 0.5, 0]);
      else if (mask === 8 || mask === 7) curves.push(['arc', 1, 1, Math.PI, Math.PI * 1.5]);
      else if (mask === 3 || mask === 12) curves.push(['h']);
      else if (mask === 5 || mask === 10) curves.push(['v']);
      else {
        const flip = Math.sin(tx * 2.13 + ty * 3.47 + 0.9) >= 0;
        if (!flip) {
          curves.push(['arc', 0, 0, 0, Math.PI * 0.5]);
          curves.push(['arc', 1, 1, Math.PI, Math.PI * 1.5]);
        } else {
          curves.push(['arc', 1, 0, Math.PI * 0.5, Math.PI]);
          curves.push(['arc', 0, 1, -Math.PI * 0.5, 0]);
        }
      }

      const nearBridges = [];
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const list = getActiveTileBridges(tx + dx, ty + dy);
          for (let i = 0; i < list.length; i++) nearBridges.push(list[i]);
        }
      }

      const list = [];
      for (let ci = 0; ci < curves.length; ci++) {
        const cv = curves[ci];
        for (let s = 0; s < 3; s++) {
          const h1 = hash2(tx * 37 + ci * 29 + s * 19 + 3, ty * 53 - s * 11 + ci * 7);
          const h2 = hash2(tx * 61 - s * 13 + ci * 5, ty * 29 + s * 23 + 7);
          if (h1 < 0.24) continue;
          const frac = (s + 0.16 + h2 * 0.68) / 3.0;
          let ux, uy, nqx, nqy;
          if (cv[0] === 'arc') {
            const a = cv[3] + (cv[4] - cv[3]) * frac;
            const ca = Math.cos(a);
            const sa = Math.sin(a);
            ux = cv[1] + 0.5 * ca;
            uy = cv[2] + 0.5 * sa;
            nqx = ca;
            nqy = sa;
          } else if (cv[0] === 'h') {
            ux = frac;
            uy = 0.5;
            nqx = 0;
            nqy = 1;
          } else {
            ux = 0.5;
            uy = frac;
            nqx = 1;
            nqy = 0;
          }
          const side = ((tx + ty + s + ci) & 1) === 0 ? 1 : -1;
          const centerPt = invWarp((tx + ux) * T, (ty + uy) * T);
          const localHalfW = getHalfW(centerPt[0], centerPt[1]);
          const padOut = Math.max(14, bankDist - baseHalfW);
          const targetDist = localHalfW + padOut + (h1 - 0.5) * 8;
          warp(centerPt[0], centerPt[1], _wTmp);
          const wxg = nqx * _wTmp.j00 + nqy * _wTmp.j10;
          const wyg = nqx * _wTmp.j01 + nqy * _wTmp.j11;
          const gmag = Math.max(0.55, Math.hypot(wxg, wyg));
          const px = centerPt[0] + (wxg / gmag) * side * targetDist;
          const py = centerPt[1] + (wyg / gmag) * side * targetDist;

          let nearBr = false;
          for (let bi = 0; bi < nearBridges.length; bi++) {
            if (Math.hypot(px - nearBridges[bi].x, py - nearBridges[bi].y) < 164) {
              nearBr = true;
              break;
            }
          }
          if (nearBr) continue;
          list.push({ x: px, y: py, sc: 0.42 + h2 * 0.16, flipX: h1 > 0.56 });
        }
      }
      bankCache.set(key, list);
      return list;
    }

    function getBanksInRect(left, top, right, bottom, bankDist, out) {
      const arr = out || [];
      const rg = getTileRangeForRect(left, top, right, bottom, 180);
      for (let ty = rg.minTy; ty <= rg.maxTy; ty++) {
        for (let tx = rg.minTx; tx <= rg.maxTx; tx++) {
          const list = getTileBanks(tx, ty, bankDist);
          for (let i = 0; i < list.length; i++) arr.push(list[i]);
        }
      }
      return arr;
    }

    return { evalFieldGrad, getBridgesNear, getBridgesInRect, getBanksInRect, getHalfW, T };
  }

  const MEADOW_CONT = makeTruchetContourSystem({
    T: 720, rot: 0.463, shiftX: 165, shiftY: 245,
    w1A: 122, w1F1: 0.00122, w1F2: 0.00116, w2A: 32, w2F1: 0.00080, w2F2: 0.00182,
    vFreqs: [0.84, 0.52, 0.58, 0.92, 1.31, 1.07, 1.79, 1.43], vBias: 0.06,
    baseHalfW: MEADOW_RIVER_HALF, halfWPhase: 0.4, minBridgeSep: 640
  });

  const FROST_CONT = makeTruchetContourSystem({
    T: 700, rot: -0.56, shiftX: 205, shiftY: 215,
    w1A: 112, w1F1: 0.00130, w1F2: 0.00124, w2A: 28, w2F1: 0.00088, w2F2: 0.00190,
    vFreqs: [0.54, 0.87, 0.91, 0.53, 1.11, 1.36, 1.47, 1.82], vBias: 0.08,
    baseHalfW: FROST_CREV_HALF, halfWPhase: 2.1, minBridgeSep: 620
  });

  function meadowFieldGrad(x, y, out) {
    return MEADOW_CONT.evalFieldGrad(x, y, out);
  }

  function frostFieldGrad(x, y, out) {
    return FROST_CONT.evalFieldGrad(x, y, out);
  }

  const _fgTmp = { val: 0, gx: 0, gy: 0, g: 1, sd: 0, halfW: MEADOW_RIVER_HALF };
  const _nearBrTmp = [];

  // --- 5C. AUTUMN: Asymmetric Connected Forest Ruins (merged halls, crumbled wings, glades) ---
  const AUTUMN_CELL = 860;
  const AUTUMN_HALF = 430;
  const AUTUMN_WALL_T = 46;
  const AUTUMN_GATE_HALF = 104;

  function getAutumnEdgeType(cx, cy, horiz) {
    // Guaranteed spanning tree: every cell guarantees either South (horiz=true) or East (horiz=false) is passable
    const treeHoriz = hash2(cx * 37 + 11, cy * 53 - 7) < 0.5;
    const forcedPassable = (horiz === treeHoriz);
    // Iconic asymmetric spawn sanctuary around (0, 0)
    if (cx === 0 && cy === 0 && horiz) return 'gate';
    if (cx === 0 && cy === 0 && !horiz) return 'crumbled_a';
    if (cx === -1 && cy === 0 && !horiz) return 'open';
    if (cx === 0 && cy === -1 && horiz) return 'crumbled_b';
    const h = hash2(cx * (horiz ? 97 : 61) + 19, cy * (horiz ? 43 : 83) - 23);
    if (forcedPassable) {
      if (h < 0.44) return 'open';
      if (h < 0.74) return 'gate';
      return h < 0.87 ? 'crumbled_a' : 'crumbled_b';
    }
    if (h < 0.34) return 'open';
    if (h < 0.58) return 'gate';
    if (h < 0.72) return 'crumbled_a';
    if (h < 0.84) return 'crumbled_b';
    return 'solid';
  }

  function getAutumnCellInfo(cx, cy) {
    const ox = cx * AUTUMN_CELL;
    const oy = cy * AUTUMN_CELL;
    const hasPlaza = (cx === 0 && cy === 0) || hash2(cx * 41 + 7, cy * 67 - 3) < 0.34;
    const hasCloister = !hasPlaza && hash2(cx * 29 - 11, cy * 53 + 17) < 0.24;
    return { ox, oy, hasPlaza, hasCloister };
  }

  function getAutumnEdgeSegments(edgeType) {
    if (edgeType === 'open') return [];
    if (edgeType === 'solid') return [[-AUTUMN_HALF, AUTUMN_HALF]];
    if (edgeType === 'gate') return [[-AUTUMN_HALF, -AUTUMN_GATE_HALF], [AUTUMN_GATE_HALF, AUTUMN_HALF]];
    if (edgeType === 'crumbled_a') return [[-AUTUMN_HALF, -44]];
    if (edgeType === 'crumbled_b') return [[44, AUTUMN_HALF]];
    return [];
  }

  // --- 5D. CRYSTAL: Varied Caverns, Twin-Hall Merges & Selective Angled Bridges ---
  const CRYSTAL_CELL = 840;
  const CRYSTAL_CELL_CACHE = new Map();

  function getCrystalCell(cx, cy) {
    const key = `${cx},${cy}`;
    let c = CRYSTAL_CELL_CACHE.get(key);
    if (c) return c;
    if (CRYSTAL_CELL_CACHE.size > 420) CRYSTAL_CELL_CACHE.clear();
    if (cx === 0 && cy === 0) {
      c = { cx, cy, ox: 0, oy: 0, hall: 320, oct: 525 };
    } else {
      const jx = (hash2(cx * 23 + 5, cy * 41 - 9) - 0.5) * 84;
      const jy = (hash2(cx * 59 - 3, cy * 19 + 13) - 0.5) * 84;
      const hall = 278 + hash2(cx * 71 + 1, cy * 37 + 11) * 64;
      const oct = hall * (1.58 + hash2(cx * 13 - 7, cy * 83 + 5) * 0.20);
      c = { cx, cy, ox: cx * CRYSTAL_CELL + jx, oy: cy * CRYSTAL_CELL + jy, hall, oct };
    }
    CRYSTAL_CELL_CACHE.set(key, c);
    return c;
  }

  function getCrystalEdge(cx, cy, horiz) {
    const treeH = hash2(cx * 31 + 7, cy * 67 - 11) < 0.5;
    if (cx === 0 && cy === 0 && horiz) return 'bridge';
    if (cx === 0 && cy === 0 && !horiz) return 'bridge';
    if (cx === -1 && cy === 0 && !horiz) return 'merge';
    if (cx === 0 && cy === -1 && horiz) return 'bridge';
    const h = hash2(cx * (horiz ? 89 : 53) + 17, cy * (horiz ? 37 : 79) - 13);
    if (horiz === treeH) return h < 0.30 ? 'merge' : 'bridge';
    if (h < 0.24) return 'merge';
    if (h < 0.68) return 'bridge';
    return 'none';
  }

  // --- 5E. SKY CITADEL: Varied Floating Island Archipelago & Selective Golden Bridges ---
  const SKY_CELL = 880;
  const SKY_BRIDGE_HALF = 94;
  const SKY_CELL_CACHE = new Map();

  function getSkyCell(cx, cy) {
    const key = `${cx},${cy}`;
    let c = SKY_CELL_CACHE.get(key);
    if (c) return c;
    if (SKY_CELL_CACHE.size > 420) SKY_CELL_CACHE.clear();
    if (cx === 0 && cy === 0) {
      c = { cx, cy, ox: 0, oy: 0, rad: 396 };
    } else {
      // Naprzemienne wielkie tarasy (even) i ogrody/bastiony (odd) z delikatnym przesunięciem rzędów
      // Zachowuje ścisłe rozłączenie okręgów (dist > r1 + r2 + 20) dla WebGL2 oraz Canvas 2D clip('evenodd')
      const even = ((cx + cy) & 1) === 0;
      const rowStag = (cy & 1) !== 0 ? 74 : 0;
      const jx = (hash2(cx * 29 + 11, cy * 43 - 5) - 0.5) * 64;
      const jy = (hash2(cx * 61 - 7, cy * 17 + 19) - 0.5) * 64;
      const hSize = hash2(cx * 83 + 3, cy * 31 + 13);
      const rad = even
        ? (382 + hSize * 44)   // Wielkie Sanktuaria (382..426 px, średnica ~810 px — miejsce na kite bossa!)
        : (312 + hSize * 56);  // Zróżnicowane Tarasy i Bastiony (312..368 px)
      c = { cx, cy, ox: cx * SKY_CELL + rowStag + jx, oy: cy * SKY_CELL + jy, rad };
    }
    SKY_CELL_CACHE.set(key, c);
    return c;
  }

  function getSkyEdge(cx, cy, horiz) {
    // Sanktuarium startowe (0,0) połączone we wszystkich 4 kierunkach (koniec ze ślepą wyspą (0,-1)!)
    if (cx === 0 && cy === 0) return 'bridge';
    if (cx === -1 && cy === 0 && !horiz) return 'bridge';
    if (cx === 0 && cy === -1 && horiz) return 'bridge';
    // Parzysta kratownica mostów: każda wyspa parzysta ma S+E (>=2), każda nieparzysta dostaje N+W (>=2) + drzewo rozpinające (>=3) -> ZERO ślepych wysp (deg>=2 wszędzie)!
    const even = ((cx + cy) & 1) === 0;
    if (even) return 'bridge';
    const treeH = hash2(cx * 41 + 3, cy * 59 - 7) < 0.5;
    if (horiz === treeH) return 'bridge';
    const h = hash2(cx * (horiz ? 73 : 47) + 11, cy * (horiz ? 29 : 89) - 5);
    return h < 0.48 ? 'bridge' : 'none';
  }

  // Oriented segment-box containment + push helper for angled Crystal/Sky bridges & merges
  function evalSegmentCorridor(x, y, x1, y1, x2, y2, halfW) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const rx = x - x1;
    const ry = y - y1;
    const along = rx * ux + ry * uy;
    const perp = -rx * uy + ry * ux;
    const clampedAlong = clamp(along, 0, len);
    const clampedPerp = clamp(perp, -halfW, halfW);
    const inside = along >= 0 && along <= len && Math.abs(perp) <= halfW;
    const px = (clampedAlong - along) * ux - (clampedPerp - perp) * uy;
    const py = (clampedAlong - along) * uy + (clampedPerp - perp) * ux;
    const d = Math.hypot(px, py);
    return { inside, px, py, d, along, perp, len };
  }

  // ---------------------------------------------------------------------------
  // Single Source of Truth: evalBiomeArchitecture(x, y, biomeStyle)
  // ---------------------------------------------------------------------------
  function evalBiomeArchitecture(x, y, biomeStyle) {
    const biome = normalizeBiome(biomeStyle);

    if (biome === 'meadow' || biome === 'frost') {
      const isMeadow = biome === 'meadow';
      const fieldFn = isMeadow ? meadowFieldGrad : frostFieldGrad;
      const cont = isMeadow ? MEADOW_CONT : FROST_CONT;

      _nearBrTmp.length = 0;
      cont.getBridgesNear(x, y, _nearBrTmp);

      let nearestBridge = null;
      let nearestAlong = 0;
      let nearestAcross = 0;
      let nearestD2 = 1e12;

      for (let i = 0; i < _nearBrTmp.length; i++) {
        const br = _nearBrTmp[i];
        const rx = x - br.x;
        const ry = y - br.y;
        const d2 = rx * rx + ry * ry;
        if (d2 < nearestD2) {
          nearestD2 = d2;
          nearestBridge = br;
          nearestAlong = rx * br.cos + ry * br.sin;
          nearestAcross = -rx * br.sin + ry * br.cos;
        }
      }

      if (nearestBridge && Math.abs(nearestAlong) <= 74 && Math.abs(nearestAcross) <= 122) {
        return { kind: 'bridge', walkable: true, isGap: false, isWater: false, isBridge: true, isRoad: true, nearBank: false, pushX: 0, pushY: 0 };
      }

      fieldFn(x, y, _fgTmp);
      const halfW = _fgTmp.halfW;
      const absSd = Math.abs(_fgTmp.sd);
      if (absSd < halfW) {
        const sign = _fgTmp.sd >= 0 ? 1 : -1;
        const nx = sign * _fgTmp.gx;
        const ny = sign * _fgTmp.gy;
        const pushMag = halfW - absSd + 2.5;
        let px = nx * pushMag;
        let py = ny * pushMag;

        if (nearestBridge && Math.abs(nearestAlong) < 126 && Math.abs(nearestAcross) <= 122) {
          const pushAlong = (nearestAlong >= 0 ? -1 : 1) * (Math.abs(nearestAlong) - 72);
          if (Math.abs(pushAlong) < pushMag) {
            px = pushAlong * nearestBridge.cos;
            py = pushAlong * nearestBridge.sin;
          }
        }
        return {
          kind: isMeadow ? 'water' : 'chasm',
          walkable: false, isGap: true, isWater: isMeadow, isBridge: false, isRoad: false, nearBank: true,
          pushX: px, pushY: py
        };
      }

      if (nearestBridge && Math.abs(nearestAlong) < 82 && Math.abs(nearestAcross) < 210) {
        return { kind: 'road', walkable: true, isGap: false, isWater: false, isBridge: false, isRoad: true, nearBank: absSd < halfW + 28, pushX: 0, pushY: 0 };
      }
      return { kind: 'ground', walkable: true, isGap: false, isWater: false, isBridge: false, isRoad: false, nearBank: absSd < halfW + 28, pushX: 0, pushY: 0 };
    }

    if (biome === 'autumn') {
      const cx = Math.floor((x + AUTUMN_HALF) / AUTUMN_CELL);
      const cy = Math.floor((y + AUTUMN_HALF) / AUTUMN_CELL);
      const ox = cx * AUTUMN_CELL;
      const oy = cy * AUTUMN_CELL;

      const edgeTouchesEnd = (edgeType, side) => {
        if (edgeType === 'solid' || edgeType === 'gate') return true;
        return side < 0 ? edgeType === 'crumbled_a' : edgeType === 'crumbled_b';
      };

      let hitH = false, hPushX = 0, hPushY = 0, hDist = 1e9;
      let hitV = false, vPushX = 0, vPushY = 0, vDist = 1e9;

      const testWallBox = (isHorizWall, xMin, xMax, yMin, yMax, seamL, seamR, seamT, seamB) => {
        if (x >= xMin && x <= xMax && y >= yMin && y <= yMax) {
          const dL = seamL ? 1e9 : (x - xMin);
          const dR = seamR ? 1e9 : (xMax - x);
          const dT = seamT ? 1e9 : (y - yMin);
          const dB = seamB ? 1e9 : (yMax - y);
          const m = Math.min(dL, dR, dT, dB);
          let px = 0, py = 0;
          if (m === dL) px = -(dL + 2);
          else if (m === dR) px = dR + 2;
          else if (m === dT) py = -(dT + 2);
          else py = dB + 2;

          if (isHorizWall) {
            hitH = true;
            if (m < hDist) { hDist = m; hPushX = px; hPushY = py; }
          } else {
            hitV = true;
            if (m < vDist) { vDist = m; vPushX = px; vPushY = py; }
          }
        }
      };

      const checkHorizEdge = (edgeCy, wallY) => {
        const segs = getAutumnEdgeSegments(getAutumnEdgeType(cx, edgeCy, true));
        if (!segs.length) return;
        const leftConnected =
          edgeTouchesEnd(getAutumnEdgeType(cx - 1, edgeCy, true), 1) ||
          edgeTouchesEnd(getAutumnEdgeType(cx - 1, edgeCy, false), 1) ||
          edgeTouchesEnd(getAutumnEdgeType(cx - 1, edgeCy + 1, false), -1);
        const rightConnected =
          edgeTouchesEnd(getAutumnEdgeType(cx + 1, edgeCy, true), -1) ||
          edgeTouchesEnd(getAutumnEdgeType(cx, edgeCy, false), 1) ||
          edgeTouchesEnd(getAutumnEdgeType(cx, edgeCy + 1, false), -1);
        for (let i = 0; i < segs.length; i++) {
          const s0 = segs[i][0], s1 = segs[i][1];
          testWallBox(
            true, ox + s0, ox + s1, wallY - AUTUMN_WALL_T, wallY + AUTUMN_WALL_T,
            s0 === -AUTUMN_HALF && leftConnected,
            s1 === AUTUMN_HALF && rightConnected,
            false, false
          );
        }
      };

      const checkVertEdge = (edgeCx, wallX) => {
        const segs = getAutumnEdgeSegments(getAutumnEdgeType(edgeCx, cy, false));
        if (!segs.length) return;
        const topConnected =
          edgeTouchesEnd(getAutumnEdgeType(edgeCx, cy - 1, false), 1) ||
          edgeTouchesEnd(getAutumnEdgeType(edgeCx, cy - 1, true), 1) ||
          edgeTouchesEnd(getAutumnEdgeType(edgeCx + 1, cy - 1, true), -1);
        const botConnected =
          edgeTouchesEnd(getAutumnEdgeType(edgeCx, cy + 1, false), -1) ||
          edgeTouchesEnd(getAutumnEdgeType(edgeCx, cy, true), 1) ||
          edgeTouchesEnd(getAutumnEdgeType(edgeCx + 1, cy, true), -1);
        for (let i = 0; i < segs.length; i++) {
          const s0 = segs[i][0], s1 = segs[i][1];
          testWallBox(
            false, wallX - AUTUMN_WALL_T, wallX + AUTUMN_WALL_T, oy + s0, oy + s1,
            false, false,
            s0 === -AUTUMN_HALF && topConnected,
            s1 === AUTUMN_HALF && botConnected
          );
        }
      };

      // Check the 4 boundary walls around cell (cx, cy) — seam-aware & corner-safe!
      checkHorizEdge(cy, oy + AUTUMN_HALF);
      checkHorizEdge(cy - 1, oy - AUTUMN_HALF);
      checkVertEdge(cx, ox + AUTUMN_HALF);
      checkVertEdge(cx - 1, ox - AUTUMN_HALF);

      if (hitH || hitV) {
        let bestPushX = 0, bestPushY = 0;
        if (hitH && hitV) {
          bestPushX = vPushX || hPushX;
          bestPushY = hPushY || vPushY;
        } else if (hitH) {
          bestPushX = hPushX; bestPushY = hPushY;
        } else {
          bestPushX = vPushX; bestPushY = vPushY;
        }
        return { kind: 'wall', walkable: false, isGap: false, isWater: false, isBridge: false, isRoad: false, pushX: bestPushX, pushY: bestPushY };
      }

      // Clearance for plaza / stepping-stone pathways leading through actual gates/crumbled openings
      const info = getAutumnCellInfo(cx, cy);
      const lx = x - ox;
      const ly = y - oy;
      if (info.hasPlaza && Math.hypot(lx, ly) <= 142) {
        return { kind: 'road', walkable: true, isGap: false, isWater: false, isBridge: false, isRoad: true, pushX: 0, pushY: 0 };
      }
      if (
        (Math.abs(lx) <= 72 && ly >= 0 && getAutumnEdgeType(cx, cy, true) !== 'solid') ||
        (Math.abs(lx) <= 72 && ly <= 0 && getAutumnEdgeType(cx, cy - 1, true) !== 'solid') ||
        (Math.abs(ly) <= 72 && lx >= 0 && getAutumnEdgeType(cx, cy, false) !== 'solid') ||
        (Math.abs(ly) <= 72 && lx <= 0 && getAutumnEdgeType(cx - 1, cy, false) !== 'solid')
      ) {
        return { kind: 'road', walkable: true, isGap: false, isWater: false, isBridge: false, isRoad: true, pushX: 0, pushY: 0 };
      }
      return { kind: 'ground', walkable: true, isGap: false, isWater: false, isBridge: false, isRoad: false, pushX: 0, pushY: 0 };
    }

    if (biome === 'crystal') {
      const bcx = Math.round(x / CRYSTAL_CELL);
      const bcy = Math.round(y / CRYSTAL_CELL);
      let bestDist = 1e9;
      let bestPx = 0;
      let bestPy = 0;
      let onBridge = false;
      let onRoad = false;

      // 1. Check nearby varied octagonal cavern chambers
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const c = getCrystalCell(bcx + dx, bcy + dy);
          const lx = x - c.ox;
          const ly = y - c.oy;
          const alx = Math.abs(lx);
          const aly = Math.abs(ly);
          if (alx <= c.hall && aly <= c.hall && (alx + aly) <= c.oct) {
            if (Math.max(alx, aly) >= c.hall - 80 && Math.min(alx, aly) <= 88) onRoad = true;
            return { kind: onRoad ? 'road' : 'ground', walkable: true, isGap: false, isWater: false, isBridge: false, isRoad: onRoad, pushX: 0, pushY: 0 };
          }
          const penX = Math.max(0, alx - c.hall);
          const penY = Math.max(0, aly - c.hall);
          const penDiag = Math.max(0, (alx + aly) - c.oct) * 0.55;
          const hx = (lx >= 0 ? -1 : 1) * (penX + penDiag + 2);
          const hy = (ly >= 0 ? -1 : 1) * (penY + penDiag + 2);
          const d = Math.hypot(hx, hy);
          if (d < bestDist) { bestDist = d; bestPx = hx; bestPy = hy; }
        }
      }

      // 2. Check connecting merged halls & selective crystal bridges
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const ccx = bcx + dx;
          const ccy = bcy + dy;
          const c1 = getCrystalCell(ccx, ccy);
          for (let h = 0; h < 2; h++) {
            const horiz = h === 0;
            const et = getCrystalEdge(ccx, ccy, horiz);
            if (et === 'none') continue;
            const c2 = horiz ? getCrystalCell(ccx, ccy + 1) : getCrystalCell(ccx + 1, ccy);
            const res = evalSegmentCorridor(x, y, c1.ox, c1.oy, c2.ox, c2.oy, et === 'merge' ? 118 : 88);
            if (res.inside) {
              if (et === 'merge') {
                return { kind: 'ground', walkable: true, isGap: false, isWater: false, isBridge: false, isRoad: false, pushX: 0, pushY: 0 };
              }
              onBridge = true;
            } else if (res.d < bestDist) {
              bestDist = res.d;
              bestPx = res.px + (res.px > 0 ? 2 : res.px < 0 ? -2 : 0);
              bestPy = res.py + (res.py > 0 ? 2 : res.py < 0 ? -2 : 0);
            }
          }
        }
      }
      if (onBridge) {
        return { kind: 'bridge', walkable: true, isGap: false, isWater: false, isBridge: true, isRoad: true, pushX: 0, pushY: 0 };
      }
      return { kind: 'chasm', walkable: false, isGap: true, isWater: false, isBridge: false, isRoad: false, pushX: bestPx, pushY: bestPy };
    }

    // biome === 'sky': Varied floating marble island archipelago & selective golden bridges
    const scx = Math.round(x / SKY_CELL);
    const scy = Math.round(y / SKY_CELL);
    let bestDist = 1e9;
    let bestPx = 0;
    let bestPy = 0;

    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const c = getSkyCell(scx + dx, scy + dy);
        const lx = x - c.ox;
        const ly = y - c.oy;
        const dist = Math.hypot(lx, ly);
        if (dist <= c.rad) {
          const nearRim = dist >= c.rad - 62;
          return { kind: nearRim ? 'road' : 'ground', walkable: true, isGap: false, isWater: false, isBridge: false, isRoad: nearRim, pushX: 0, pushY: 0 };
        }
        const pushR = dist - c.rad + 2;
        if (pushR < bestDist) {
          bestDist = pushR;
          bestPx = (-lx / (dist || 1)) * pushR;
          bestPy = (-ly / (dist || 1)) * pushR;
        }
      }
    }

    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const ccx = scx + dx;
        const ccy = scy + dy;
        if (getSkyEdge(ccx, ccy, true) === 'bridge') {
          const c1 = getSkyCell(ccx, ccy);
          const c2 = getSkyCell(ccx, ccy + 1);
          const res = evalSegmentCorridor(x, y, c1.ox, c1.oy, c2.ox, c2.oy, SKY_BRIDGE_HALF);
          if (res.inside) {
            return { kind: 'bridge', walkable: true, isGap: false, isWater: false, isBridge: true, isRoad: true, pushX: 0, pushY: 0 };
          }
          if (res.d < bestDist) {
            bestDist = res.d;
            bestPx = res.px + (res.px > 0 ? 2 : res.px < 0 ? -2 : 0);
            bestPy = res.py + (res.py > 0 ? 2 : res.py < 0 ? -2 : 0);
          }
        }
        if (getSkyEdge(ccx, ccy, false) === 'bridge') {
          const c1 = getSkyCell(ccx, ccy);
          const c2 = getSkyCell(ccx + 1, ccy);
          const res = evalSegmentCorridor(x, y, c1.ox, c1.oy, c2.ox, c2.oy, SKY_BRIDGE_HALF);
          if (res.inside) {
            return { kind: 'bridge', walkable: true, isGap: false, isWater: false, isBridge: true, isRoad: true, pushX: 0, pushY: 0 };
          }
          if (res.d < bestDist) {
            bestDist = res.d;
            bestPx = res.px + (res.px > 0 ? 2 : res.px < 0 ? -2 : 0);
            bestPy = res.py + (res.py > 0 ? 2 : res.py < 0 ? -2 : 0);
          }
        }
      }
    }

    return { kind: 'chasm', walkable: false, isGap: true, isWater: false, isBridge: false, isRoad: false, pushX: bestPx, pushY: bestPy };
  }

  // ---------------------------------------------------------------------------
  // Shared Sprite Collector for Biome Ground Architecture (Used by WebGL2 & 2D!)
  // ---------------------------------------------------------------------------
  function collectBiomeGroundItems(biomeStyle, camX, camY, viewW, viewH, assets, outList, outLights, time) {
    const biome = normalizeBiome(biomeStyle);
    const A = assets || {};
    const t = Number.isFinite(time) ? time : 0;
    const left = camX - viewW * 0.5 - 260;
    const right = camX + viewW * 0.5 + 260;
    const top = camY - viewH * 0.5 - 260;
    const bottom = camY + viewH * 0.5 + 260;

    if (biome === 'meadow' || biome === 'frost') {
      const isMeadow = biome === 'meadow';
      const cont = isMeadow ? MEADOW_CONT : FROST_CONT;
      const bankImg = isMeadow ? A.arch_bank_meadow : A.arch_bank_frost;
      const bridgeImg = isMeadow ? A.arch_bridge_meadow : A.arch_bridge_frost;

      // 1. Shoreline / crevasse-edge boulders
      if (isImageReady(bankImg)) {
        const banks = cont.getBanksInRect(left, top, right, bottom, isMeadow ? 77 : 94);
        const baseW = 200;
        const baseH = isMeadow ? 164 : 166;
        for (let i = 0; i < banks.length; i++) {
          const bk = banks[i];
          outList.push({
            kind: 'bank', img: bankImg,
            x: bk.x, y: bk.y, w: baseW * bk.sc, h: baseH * bk.sc,
            rot: 0, flipX: bk.flipX, alpha: 1,
            shadowAlpha: isMeadow ? 0.24 : 0.20,
            shadowRx: baseW * bk.sc * 0.42, shadowRy: baseH * bk.sc * 0.22, shadowOffY: baseH * bk.sc * 0.14
          });
        }
      }

      // 2. Perpendicular hand-painted bridges
      const bridges = cont.getBridgesInRect(left, top, right, bottom);
      const bw = isMeadow ? 212 : 204;
      const bh = isMeadow ? 314 : 316;
      for (let i = 0; i < bridges.length; i++) {
        const br = bridges[i];
        outList.push({
          kind: 'bridge', img: bridgeImg,
          x: br.x, y: br.y, w: bw, h: bh,
          rot: br.ang, flipX: false, alpha: 1,
          shadowW: bw * 0.78, shadowH: 126, shadowAlpha: isMeadow ? 0.36 : 0.42,
          glowColor: isMeadow ? '#ffd678' : '#9ef6ff',
          glowAlpha: isMeadow ? 0.34 : 0.36,
          glowR: isMeadow ? 30 : 28,
          glowPts: isMeadow
            ? [[-65, -66], [65, -66], [-65, 66], [65, 66]]
            : [[-70, -105], [70, -105], [-70, 105], [70, 105]]
        });
        if (outLights && isMeadow) {
          outLights.push({ x: br.x, y: br.y, r: 145, color: '#ffcf74', intensity: 0.52 });
        }
      }
      return;
    }

    if (biome === 'autumn') {
      const cMinX = Math.floor((left + AUTUMN_HALF) / AUTUMN_CELL) - 1;
      const cMaxX = Math.ceil((right + AUTUMN_HALF) / AUTUMN_CELL) + 1;
      const cMinY = Math.floor((top + AUTUMN_HALF) / AUTUMN_CELL) - 1;
      const cMaxY = Math.ceil((bottom + AUTUMN_HALF) / AUTUMN_CELL) + 1;
      const plazaImg = A.arch_plaza_autumn;
      const stepImg = A.arch_stepping_autumn;

      const pushStep = (sx, sy, horiz, seed) => {
        if (!isImageReady(stepImg)) return;
        const sc = 0.48 + ((seed & 0xff) % 100) * 0.0011;
        outList.push({
          kind: 'step', img: stepImg,
          x: sx, y: sy,
          w: 177 * sc * (horiz ? 1.08 : 1.0),
          h: 200 * sc * (horiz ? 0.78 : 0.96),
          rot: (((seed * 13) % 19) - 9) * 0.012,
          flipX: (seed & 1) === 1,
          alpha: 0.90
        });
      };

      for (let cy = cMinY; cy <= cMaxY; cy++) {
        for (let cx = cMinX; cx <= cMaxX; cx++) {
          const info = getAutumnCellInfo(cx, cy);
          const ox = info.ox;
          const oy = info.oy;
          const baseSeed = ((cx * 73 + cy * 151) & 0xffff);
          const eS = getAutumnEdgeType(cx, cy, true);
          const eN = getAutumnEdgeType(cx, cy - 1, true);
          const eE = getAutumnEdgeType(cx, cy, false);
          const eW = getAutumnEdgeType(cx - 1, cy, false);

          // Stepping stones only along actual gateways & paths (never straight into a solid wall!)
          if (eS === 'gate') {
            pushStep(ox, oy + AUTUMN_HALF, false, baseSeed + 71);
            if (info.hasPlaza) {
              pushStep(ox + (hash2(cx * 17, cy * 29) - 0.5) * 12, oy + 200, false, baseSeed + 19);
              pushStep(ox + (hash2(cx * 19, cy * 31) - 0.5) * 12, oy + 312, false, baseSeed + 23);
            }
          }
          if (eN === 'gate' && info.hasPlaza) {
            pushStep(ox + (hash2(cx * 21, cy * 37) - 0.5) * 12, oy - 200, false, baseSeed + 29);
            pushStep(ox + (hash2(cx * 23, cy * 41) - 0.5) * 12, oy - 312, false, baseSeed + 31);
          }
          if (eE === 'gate') {
            pushStep(ox + AUTUMN_HALF, oy, true, baseSeed + 97);
            if (info.hasPlaza) {
              pushStep(ox + 200, oy + (hash2(cx * 29, cy * 17) - 0.5) * 12, true, baseSeed + 41);
              pushStep(ox + 312, oy + (hash2(cx * 31, cy * 19) - 0.5) * 12, true, baseSeed + 43);
            }
          }
          if (eW === 'gate' && info.hasPlaza) {
            pushStep(ox - 200, oy + (hash2(cx * 37, cy * 23) - 0.5) * 12, true, baseSeed + 53);
            pushStep(ox - 312, oy + (hash2(cx * 41, cy * 29) - 0.5) * 12, true, baseSeed + 59);
          }

          if (info.hasPlaza && isImageReady(plazaImg)) {
            outList.push({
              kind: 'plaza', img: plazaImg,
              x: ox, y: oy, w: 256, h: 198, rot: 0, flipX: false, alpha: 1,
              shadowAlpha: 0.24, shadowRx: 125, shadowRy: 95, shadowOffY: 4,
              glowColor: '#ffcf70', glowAlpha: 0.14, glowR: 92, glowPts: [[0, 0]]
            });
          }
        }
      }
      return;
    }

    if (biome === 'crystal') {
      const cMinX = Math.floor(left / CRYSTAL_CELL) - 1;
      const cMaxX = Math.ceil(right / CRYSTAL_CELL) + 1;
      const cMinY = Math.floor(top / CRYSTAL_CELL) - 1;
      const cMaxY = Math.ceil(bottom / CRYSTAL_CELL) + 1;
      const crystalBridgeImg = A.arch_bridge_crystal;

      for (let cy = cMinY; cy <= cMaxY; cy++) {
        for (let cx = cMinX; cx <= cMaxX; cx++) {
          const c1 = getCrystalCell(cx, cy);
          for (let h = 0; h < 2; h++) {
            const horiz = h === 0;
            if (getCrystalEdge(cx, cy, horiz) !== 'bridge') continue;
            const c2 = horiz ? getCrystalCell(cx, cy + 1) : getCrystalCell(cx + 1, cy);
            const dx = c2.ox - c1.ox;
            const dy = c2.oy - c1.oy;
            const dist = Math.hypot(dx, dy) || CRYSTAL_CELL;
            const ux = dx / dist;
            const uy = dy / dist;
            // Span cleanly from edge of chamber 1 to edge of chamber 2
            const r1 = Math.min(c1.hall, c1.oct * 0.65);
            const r2 = Math.min(c2.hall, c2.oct * 0.65);
            const tMid = (r1 + (dist - r2)) * 0.5;
            const bx = c1.ox + ux * tMid;
            const by = c1.oy + uy * tMid;
            const span = Math.max(240, (dist - r1 - r2) + 135);
            const rot = Math.atan2(dy, dx) - Math.PI * 0.5;
            const pulse = 0.5 + 0.5 * Math.sin(t * 2.2 + bx * 0.007 + by * 0.009);
            const cGlowY = Math.max(40, span * 0.5 - Math.min(span * 0.36, 214 * (300 / 175) * 0.35) * 0.36);
            outList.push({
              kind: 'bridge', img: crystalBridgeImg, sliceV: [0.35, 0.65],
              x: bx, y: by, w: 214, h: span, rot, flipX: false, alpha: 1,
              shadowW: 178, shadowH: span * 0.72, shadowAlpha: 0.46,
              glowColor: '#6cf6ff', glowAlpha: 0.22 + pulse * 0.14, glowR: 32,
              glowPts: [[-74, -cGlowY], [74, -cGlowY], [-74, cGlowY], [74, cGlowY]]
            });
          }
        }
      }
      return;
    }

    if (biome === 'sky') {
      const cMinX = Math.floor(left / SKY_CELL) - 1;
      const cMaxX = Math.ceil(right / SKY_CELL) + 1;
      const cMinY = Math.floor(top / SKY_CELL) - 1;
      const cMaxY = Math.ceil(bottom / SKY_CELL) + 1;
      const skyBridgeImg = A.arch_bridge_sky;

      for (let cy = cMinY; cy <= cMaxY; cy++) {
        for (let cx = cMinX; cx <= cMaxX; cx++) {
          const c1 = getSkyCell(cx, cy);
          for (let h = 0; h < 2; h++) {
            const horiz = h === 0;
            if (getSkyEdge(cx, cy, horiz) !== 'bridge') continue;
            const c2 = horiz ? getSkyCell(cx, cy + 1) : getSkyCell(cx + 1, cy);
            const dx = c2.ox - c1.ox;
            const dy = c2.oy - c1.oy;
            const dist = Math.hypot(dx, dy) || SKY_CELL;
            const ux = dx / dist;
            const uy = dy / dist;
            const tMid = (c1.rad + (dist - c2.rad)) * 0.5;
            const bx = c1.ox + ux * tMid;
            const by = c1.oy + uy * tMid;
            const span = Math.max(216, (dist - c1.rad - c2.rad) + 128);
            const rot = Math.atan2(dy, dx) - Math.PI * 0.5;
            const sGlowY = Math.max(44, span * 0.5 - Math.min(span * 0.36, 222 * (320 / 188) * 0.35) * 0.30);
            outList.push({
              kind: 'bridge', img: skyBridgeImg, sliceV: [0.35, 0.65],
              x: bx, y: by, w: 222, h: span, rot, flipX: false, alpha: 1,
              shadowW: 186, shadowH: span * 0.72, shadowAlpha: 0.34,
              glowColor: '#ffe494', glowAlpha: 0.36, glowR: 30,
              glowPts: [[-78, -sGlowY], [78, -sGlowY], [-78, sGlowY], [78, sGlowY]]
            });
          }
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Canvas 2D Fallback Cached Organic River / Crevasse Tile Renderer
  // (WebGL2 replaces this entire pass with a 1-draw-call live water shader!)
  // ---------------------------------------------------------------------------
  const PAINTED_PAT_CACHE = new WeakMap();
  function getPaintedTilePattern(ctx, img, tileSize) {
    if (!isImageReady(img) || typeof document === 'undefined' || typeof ctx.createPattern !== 'function') return null;
    let perImg = PAINTED_PAT_CACHE.get(img);
    if (!perImg) {
      const c = createOffscreen(tileSize, tileSize);
      const g = c.getContext('2d');
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = 'high';
      g.drawImage(img, 0, 0, tileSize, tileSize);
      perImg = { canvas: c, patterns: new WeakMap() };
      PAINTED_PAT_CACHE.set(img, perImg);
    }
    let pat = perImg.patterns.get(ctx);
    if (!pat) {
      pat = ctx.createPattern(perImg.canvas, 'repeat');
      perImg.patterns.set(ctx, pat);
    }
    return pat;
  }

  const SDF_TILE_CACHE = new Map();
  const SDF_TILE_WORLD = 320;
  const SDF_TILE_RES = 128; // 2.5 world px per sample -> smooth bilinear upscale in Canvas 2D fallback

  function getOrganicContourTile(biome, tx, ty, subImg) {
    const hasImg = isImageReady(subImg);
    const key = `${biome}:${tx},${ty}:${hasImg ? 1 : 0}`;
    const existing = SDF_TILE_CACHE.get(key);
    if (existing !== undefined) return existing;
    if (SDF_TILE_CACHE.size > 56) {
      SDF_TILE_CACHE.delete(SDF_TILE_CACHE.keys().next().value);
    }
    if (typeof document === 'undefined') return null;

    const isMeadow = biome === 'meadow';
    const fieldFn = isMeadow ? meadowFieldGrad : frostFieldGrad;
    const x0 = tx * SDF_TILE_WORLD;
    const y0 = ty * SDF_TILE_WORLD;
    // Quick reject: if corners + center are all far from river/crevasse (> 260px), tile is empty!
    let near = false;
    const chk = [[0,0],[1,0],[0,1],[1,1],[0.5,0.5],[0.5,0],[0.5,1],[0,0.5],[1,0.5]];
    for (let i = 0; i < chk.length; i++) {
      fieldFn(x0 + chk[i][0] * SDF_TILE_WORLD, y0 + chk[i][1] * SDF_TILE_WORLD, _fgTmp);
      if (Math.abs(_fgTmp.sd) < 235) { near = true; break; }
    }
    if (!near) {
      SDF_TILE_CACHE.set(key, null);
      return null;
    }

    const c = createOffscreen(SDF_TILE_RES, SDF_TILE_RES);
    const g = c.getContext('2d');
    const id = g.createImageData(SDF_TILE_RES, SDF_TILE_RES);
    const d = id.data;
    const maskC = createOffscreen(SDF_TILE_RES, SDF_TILE_RES);
    const mg = maskC.getContext('2d');
    const mid = mg.createImageData(SDF_TILE_RES, SDF_TILE_RES);
    const md = mid.data;
    const step = SDF_TILE_WORLD / SDF_TILE_RES;

    for (let py = 0; py < SDF_TILE_RES; py++) {
      const wy = y0 + (py + 0.5) * step;
      for (let px = 0; px < SDF_TILE_RES; px++) {
        const wx = x0 + (px + 0.5) * step;
        fieldFn(wx, wy, _fgTmp);
        const halfW = _fgTmp.halfW;
        const wob = isMeadow
          ? 4.2 * (Math.sin(wx * 0.039 + wy * 0.027) * 0.6 + Math.cos(wx * 0.068 - wy * 0.059) * 0.4)
          : 5.5 * (Math.abs(Math.sin(wx * 0.036 + wy * 0.029)) * 1.1 - 0.55 + Math.cos(wx * 0.088 - wy * 0.072) * 0.35);
        const dist = Math.abs(_fgTmp.sd) + wob;
        const idx = (py * SDF_TILE_RES + px) * 4;
        const sign = _fgTmp.sd >= 0 ? 1 : -1;
        const sunDot = (_fgTmp.gx * sign) * (-0.552) + (_fgTmp.gy * sign) * (-0.834);
        const shadeSide = clamp((sunDot + 0.42) / 1.04, 0, 1);

        if (dist < halfW) {
          const edgeFade = clamp((halfW - dist) * 0.28, 0, 1);
          md[idx] = 255; md[idx + 1] = 255; md[idx + 2] = 255;
          md[idx + 3] = Math.round(edgeFade * 255);
          const inBank = halfW - dist;
          const bankShadow = clamp(1 - inBank / 22, 0, 1);
          const foam = inBank < 4.5 ? clamp(1 - Math.abs(inBank - 2.4) / 2.2, 0, 1) : 0;
          if (isMeadow) {
            const shA = bankShadow * (0.14 + 0.42 * shadeSide);
            d[idx] = Math.round(14 + foam * 206);
            d[idx + 1] = Math.round(44 + foam * 206);
            d[idx + 2] = Math.round(44 + foam * 200);
            d[idx + 3] = Math.round(clamp(shA + foam * (0.22 + 0.16 * (1 - shadeSide)), 0, 0.72) * edgeFade * 255);
          } else {
            d[idx] = 6; d[idx + 1] = 16; d[idx + 2] = 42;
            d[idx + 3] = Math.round(bankShadow * (0.34 + 0.40 * shadeSide) * edgeFade * 255);
          }
        } else if (dist < halfW + 20) {
          const f = clamp(1 - (dist - halfW) / 20, 0, 1);
          if (isMeadow) {
            d[idx] = Math.round(74 - 28 * shadeSide);
            d[idx + 1] = Math.round(98 - 26 * shadeSide);
            d[idx + 2] = Math.round(58 - 16 * shadeSide);
            d[idx + 3] = Math.round(f * 0.54 * 255);
          } else {
            d[idx] = 196; d[idx + 1] = 232; d[idx + 2] = 252;
            d[idx + 3] = Math.round(f * (0.58 + 0.20 * (1 - shadeSide)) * 255);
          }
        }
      }
    }

    mg.putImageData(mid, 0, 0);
    g.putImageData(id, 0, 0);

    // Composite painted water / glacier abyss texture inside the mask
    const finalC = createOffscreen(SDF_TILE_RES, SDF_TILE_RES);
    const fg = finalC.getContext('2d');
    if (hasImg) {
      const pat = getPaintedTilePattern(fg, subImg, 128);
      if (pat) {
        fg.save();
        fg.fillStyle = pat;
        fg.fillRect(0, 0, SDF_TILE_RES, SDF_TILE_RES);
        fg.globalCompositeOperation = 'destination-in';
        fg.drawImage(maskC, 0, 0);
        fg.restore();
      }
    } else {
      fg.save();
      fg.fillStyle = isMeadow ? '#1d7584' : '#0d2042';
      fg.fillRect(0, 0, SDF_TILE_RES, SDF_TILE_RES);
      fg.globalCompositeOperation = 'destination-in';
      fg.drawImage(maskC, 0, 0);
      fg.restore();
    }
    fg.drawImage(c, 0, 0);

    SDF_TILE_CACHE.set(key, finalC);
    return finalC;
  }

  const CLOUD_STAMP_CACHE = Object.create(null);
  function getCloudStamp(color) {
    const key = color || '#ffffff';
    if (key in CLOUD_STAMP_CACHE) return CLOUD_STAMP_CACHE[key];
    if (typeof document === 'undefined') return null;
    const c = createOffscreen(256, 128);
    const g = c.getContext('2d');
    g.fillStyle = key;
    const puffs = [[-0.32, 0.08, 0.36], [0, -0.12, 0.44], [0.3, 0.04, 0.38], [-0.08, 0.18, 0.4], [0.16, 0.2, 0.34]];
    for (const [px, py, pr] of puffs) {
      g.beginPath();
      g.ellipse(128 + px * 168, 64 + py * 64, pr * 168, pr * 64 * 1.25, 0, 0, TAU);
      g.fill();
    }
    CLOUD_STAMP_CACHE[key] = c;
    return c;
  }

  function drawSoftCloud(ctx, x, y, w, h, color, alpha, cloudImg, flipX) {
    if (isImageReady(cloudImg)) {
      const dw = w * 1.12;
      const dh = dw * (cloudImg.naturalHeight / Math.max(1, cloudImg.naturalWidth));
      ctx.save();
      ctx.globalAlpha *= alpha;
      ctx.translate(x, y);
      if (flipX) ctx.scale(-1, 1);
      ctx.drawImage(cloudImg, -dw * 0.5, -dh * 0.5, dw, dh);
      ctx.restore();
      return;
    }
    const stamp = getCloudStamp(color);
    if (stamp) {
      const dw = w * (256 / 168);
      const dh = h * (128 / 64);
      ctx.save();
      ctx.globalAlpha *= alpha;
      ctx.drawImage(stamp, x - dw * 0.5, y - dh * 0.5, dw, dh);
      ctx.restore();
    }
  }

  function drawRoundedRectPath(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  function drawGroundItem2D(ctx, it) {
    ctx.save();
    ctx.translate(it.x, it.y);
    if (it.rot) ctx.rotate(it.rot);
    if (it.flipX) ctx.scale(-1, 1);
    if (it.alpha !== undefined && it.alpha < 1) ctx.globalAlpha *= it.alpha;

    if (it.shadowW && it.shadowH) {
      ctx.fillStyle = `rgba(8, 20, 32, ${(it.shadowAlpha || 0.36).toFixed(2)})`;
      drawRoundedRectPath(ctx, -it.shadowW * 0.5 + 8, -it.shadowH * 0.5 + 8, it.shadowW, it.shadowH, 14);
      ctx.fill();
    } else if (it.shadowRx && it.shadowRy) {
      ctx.fillStyle = `rgba(14, 18, 12, ${(it.shadowAlpha || 0.24).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(0, it.shadowOffY || 0, it.shadowRx, it.shadowRy, 0, 0, TAU);
      ctx.fill();
    }

    if (isImageReady(it.img)) {
      if (it.sliceV) {
        const iw = it.img.naturalWidth || 1;
        const ih = it.img.naturalHeight || 1;
        const vTop = it.sliceV[0];
        const vBot = it.sliceV[1];
        const natH = it.w * (ih / iw);
        const capTop = Math.min(it.h * 0.36, natH * vTop);
        const capBot = Math.min(it.h * 0.36, natH * (1 - vBot));
        const midTotal = Math.max(0, it.h - capTop - capBot);
        const tileNatH = Math.max(16, natH * (vBot - vTop));
        const nTiles = midTotal > 2 ? Math.max(1, Math.round(midTotal / tileNatH)) : 0;
        const segH = nTiles > 0 ? (midTotal / nTiles) : 0;
        const syTop = Math.round(ih * vTop);
        const syBot = Math.round(ih * vBot);
        const halfW = -it.w * 0.5;
        const topY = -it.h * 0.5;
        ctx.drawImage(it.img, 0, 0, iw, syTop, halfW, topY, it.w, capTop + 1);
        for (let k = 0; k < nTiles; k++) {
          ctx.drawImage(it.img, 0, syTop, iw, Math.max(1, syBot - syTop), halfW, topY + capTop + k * segH, it.w, segH + 1.2);
        }
        ctx.drawImage(it.img, 0, syBot, iw, Math.max(1, ih - syBot), halfW, it.h * 0.5 - capBot - 0.5, it.w, capBot + 1);
      } else {
        ctx.drawImage(it.img, -it.w * 0.5, -it.h * 0.5, it.w, it.h);
      }
    } else if (it.kind === 'bridge') {
      ctx.fillStyle = '#8b5e38';
      drawRoundedRectPath(ctx, -74, -it.h * 0.42, 148, it.h * 0.84, 12);
      ctx.fill();
    }

    if (it.glowPts && it.glowColor) {
      for (let k = 0; k < it.glowPts.length; k++) {
        drawSoftGlow(ctx, it.glowPts[k][0], it.glowPts[k][1], it.glowR || 30, it.glowColor, it.glowAlpha || 0.32, 'lighter');
      }
    }
    ctx.restore();
  }

  function drawBiomeArchitecture(ctx, biomeStyle, camX, camY, viewW, viewH, time, assets) {
    const biome = normalizeBiome(biomeStyle);
    const t = Number.isFinite(time) ? time : 0;
    const A = assets || {};
    const left = camX - viewW * 0.5 - 240;
    const right = camX + viewW * 0.5 + 240;
    const top = camY - viewH * 0.5 - 240;
    const bottom = camY + viewH * 0.5 + 240;

    ctx.save();

    if (biome === 'meadow' || biome === 'frost') {
      const subImg = biome === 'meadow' ? A.arch_water_meadow : A.arch_abyss_frost;
      const minTx = Math.floor(left / SDF_TILE_WORLD);
      const maxTx = Math.floor(right / SDF_TILE_WORLD);
      const minTy = Math.floor(top / SDF_TILE_WORLD);
      const maxTy = Math.floor(bottom / SDF_TILE_WORLD);
      for (let ty = minTy; ty <= maxTy; ty++) {
        for (let tx = minTx; tx <= maxTx; tx++) {
          const tile = getOrganicContourTile(biome, tx, ty, subImg);
          if (tile) {
            ctx.drawImage(tile, tx * SDF_TILE_WORLD, ty * SDF_TILE_WORLD, SDF_TILE_WORLD + 1, SDF_TILE_WORLD + 1);
          }
        }
      }
    } else if (biome === 'crystal') {
      // Masking outside varied octagons + merged mega-caverns with deep glowing abyss
      const cMinX = Math.floor(left / CRYSTAL_CELL) - 1;
      const cMaxX = Math.ceil(right / CRYSTAL_CELL) + 1;
      const cMinY = Math.floor(top / CRYSTAL_CELL) - 1;
      const cMaxY = Math.ceil(bottom / CRYSTAL_CELL) + 1;

      // Invert clip using evenodd rule: fill viewport rectangle MINUS walkable chambers & merges!
      ctx.save();
      ctx.beginPath();
      ctx.rect(left - 60, top - 60, (right - left) + 120, (bottom - top) + 120);
      for (let cy = cMinY; cy <= cMaxY; cy++) {
        for (let cx = cMinX; cx <= cMaxX; cx++) {
          const c = getCrystalCell(cx, cy);
          const cut = c.oct - c.hall;
          ctx.moveTo(c.ox - cut, c.oy - c.hall);
          ctx.lineTo(c.ox + cut, c.oy - c.hall);
          ctx.lineTo(c.ox + c.hall, c.oy - cut);
          ctx.lineTo(c.ox + c.hall, c.oy + cut);
          ctx.lineTo(c.ox + cut, c.oy + c.hall);
          ctx.lineTo(c.ox - cut, c.oy + c.hall);
          ctx.lineTo(c.ox - c.hall, c.oy + cut);
          ctx.lineTo(c.ox - c.hall, c.oy - cut);
          ctx.closePath();
          for (let h = 0; h < 2; h++) {
            const horiz = h === 0;
            if (getCrystalEdge(cx, cy, horiz) !== 'merge') continue;
            const c2 = horiz ? getCrystalCell(cx, cy + 1) : getCrystalCell(cx + 1, cy);
            const dx = c2.ox - c.ox;
            const dy = c2.oy - c.oy;
            const len = Math.hypot(dx, dy) || 1;
            const nx = (-dy / len) * 116;
            const ny = (dx / len) * 116;
            ctx.moveTo(c.ox + nx, c.oy + ny);
            ctx.lineTo(c2.ox + nx, c2.oy + ny);
            ctx.lineTo(c2.ox - nx, c2.oy - ny);
            ctx.lineTo(c.ox - nx, c.oy - ny);
            ctx.closePath();
          }
        }
      }
      ctx.fillStyle = '#0c0d2a';
      ctx.fill('evenodd');
      ctx.restore();

      // Glowing slate cavern rims on chambers
      for (let cy = cMinY; cy <= cMaxY; cy++) {
        for (let cx = cMinX; cx <= cMaxX; cx++) {
          const c = getCrystalCell(cx, cy);
          const cut = c.oct - c.hall;
          ctx.beginPath();
          ctx.moveTo(c.ox - cut, c.oy - c.hall);
          ctx.lineTo(c.ox + cut, c.oy - c.hall);
          ctx.lineTo(c.ox + c.hall, c.oy - cut);
          ctx.lineTo(c.ox + c.hall, c.oy + cut);
          ctx.lineTo(c.ox + cut, c.oy + c.hall);
          ctx.lineTo(c.ox - cut, c.oy + c.hall);
          ctx.lineTo(c.ox - c.hall, c.oy + cut);
          ctx.lineTo(c.ox - c.hall, c.oy - cut);
          ctx.closePath();
          ctx.strokeStyle = 'rgba(48, 86, 98, 0.72)';
          ctx.lineWidth = 7;
          ctx.stroke();
          ctx.strokeStyle = 'rgba(116, 238, 250, 0.34)';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }
    } else if (biome === 'sky') {
      const cMinX = Math.floor(left / SKY_CELL) - 1;
      const cMaxX = Math.ceil(right / SKY_CELL) + 1;
      const cMinY = Math.floor(top / SKY_CELL) - 1;
      const cMaxY = Math.ceil(bottom / SKY_CELL) + 1;
      const skyCloudImg = A.arch_cloud_sky;

      ctx.save();
      ctx.beginPath();
      ctx.rect(left - 60, top - 60, (right - left) + 120, (bottom - top) + 120);
      for (let cy = cMinY; cy <= cMaxY; cy++) {
        for (let cx = cMinX; cx <= cMaxX; cx++) {
          const c = getSkyCell(cx, cy);
          ctx.moveTo(c.ox + c.rad, c.oy);
          ctx.arc(c.ox, c.oy, c.rad, 0, TAU, true);
        }
      }
      ctx.clip('evenodd');
      ctx.fillStyle = '#584b9c';
      ctx.fillRect(left - 60, top - 60, (right - left) + 120, (bottom - top) + 120);

      for (let cy = cMinY; cy <= cMaxY; cy++) {
        for (let cx = cMinX; cx <= cMaxX; cx++) {
          const ox = cx * SKY_CELL;
          const oy = cy * SKY_CELL;
          for (let k = 0; k < 3; k++) {
            const drift = ((t * 10 + k * 170 + cx * 60) % 340 + 340) % 340 - 170;
            const clx = ox + (k - 1) * 320 + drift + (camX - ox) * 0.25;
            const cly = oy + ((k & 1) ? 310 : -310) + (camY - oy) * 0.25;
            drawSoftCloud(ctx, clx, cly, 260, 170, '#efe4ff', 0.48, skyCloudImg, ((cx + cy + k) & 1) === 1);
          }
        }
      }
      ctx.restore();

      for (let cy = cMinY; cy <= cMaxY; cy++) {
        for (let cx = cMinX; cx <= cMaxX; cx++) {
          const c = getSkyCell(cx, cy);
          ctx.beginPath();
          ctx.arc(c.ox, c.oy, c.rad + 2, 0, TAU);
          ctx.strokeStyle = 'rgba(26, 20, 52, 0.58)';
          ctx.lineWidth = 14;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(c.ox, c.oy, c.rad, 0, TAU);
          ctx.strokeStyle = '#e5dcc8';
          ctx.lineWidth = 9;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(c.ox, c.oy, c.rad + 4.5, 0, TAU);
          ctx.strokeStyle = 'rgba(224, 180, 92, 0.85)';
          ctx.lineWidth = 2.2;
          ctx.stroke();
        }
      }
    }

    // Shared ground sprites (bridges, riverbank boulders, autumn plazas & stepping stones)
    const items = [];
    collectBiomeGroundItems(biome, camX, camY, viewW, viewH, A, items, null, t);
    for (let i = 0; i < items.length; i++) {
      drawGroundItem2D(ctx, items[i]);
    }

    ctx.restore();
  }

  // 3/4 Y-sorted Biome Architecture (Organic Autumn mossy ruin walls, crumbled wings & cloister pillars!)
  function collectBiomeYItems(biomeStyle, camX, camY, viewW, viewH, assets, ySorted, lights) {
    const biome = normalizeBiome(biomeStyle);
    if (biome !== 'autumn' || !Array.isArray(ySorted)) return;
    const A = assets || {};
    const wallH = A.arch_wall_autumn_h;
    const wallV = A.arch_wall_autumn_v;
    const pillar = A.arch_pillar_autumn;

    const left = camX - viewW * 0.5 - 260;
    const right = camX + viewW * 0.5 + 260;
    const top = camY - viewH * 0.5 - 260;
    const bottom = camY + viewH * 0.5 + 260;

    const cMinX = Math.floor((left + AUTUMN_HALF) / AUTUMN_CELL) - 1;
    const cMaxX = Math.ceil((right + AUTUMN_HALF) / AUTUMN_CELL);
    const cMinY = Math.floor((top + AUTUMN_HALF) / AUTUMN_CELL) - 1;
    const cMaxY = Math.ceil((bottom + AUTUMN_HALF) / AUTUMN_CELL);

    const pushLight = (lx, ly) => {
      if (Array.isArray(lights) && Math.abs(lx - camX) < viewW * 0.68 && Math.abs(ly - camY) < viewH * 0.68) {
        lights.push({ x: lx, y: ly, r: 155, color: '#ffb84d', intensity: 0.86 });
      }
    };

    for (let cy = cMinY; cy <= cMaxY; cy++) {
      const oy = cy * AUTUMN_CELL;
      const wy = oy + AUTUMN_HALF;

      for (let cx = cMinX; cx <= cMaxX; cx++) {
        const ox = cx * AUTUMN_CELL;
        const wx = ox + AUTUMN_HALF;

        // 1. Horizontal wall edge along y = wy
        const eH = getAutumnEdgeType(cx, cy, true);
        if (eH === 'gate') {
          ySorted.push({ kind: 'arch', sub: 'wall_h', img: wallH, x: ox - 270, y: wy + 52, w: 336, h: 164, flipX: false, sortY: wy + 48 });
          ySorted.push({ kind: 'arch', sub: 'wall_h', img: wallH, x: ox + 270, y: wy + 52, w: 336, h: 164, flipX: true, sortY: wy + 48 });
          for (const sg of [-1, 1]) {
            const px = ox + sg * 128;
            ySorted.push({ kind: 'arch', sub: 'pillar', img: pillar, x: px, y: wy + 52, w: 82, h: 166, flipX: sg > 0, sortY: wy + 53 });
            pushLight(px, wy - 92);
          }
        } else if (eH === 'solid') {
          ySorted.push({ kind: 'arch', sub: 'wall_h', img: wallH, x: ox - 215, y: wy + 52, w: 430, h: 168, flipX: false, sortY: wy + 48 });
          ySorted.push({ kind: 'arch', sub: 'wall_h', img: wallH, x: ox + 215, y: wy + 52, w: 430, h: 168, flipX: true, sortY: wy + 48 });
          ySorted.push({ kind: 'arch', sub: 'pillar', img: pillar, x: ox, y: wy + 53, w: 84, h: 170, flipX: (cx & 1) === 1, sortY: wy + 54 });
          pushLight(ox, wy - 92);
        } else if (eH === 'crumbled_a') {
          ySorted.push({ kind: 'arch', sub: 'wall_h', img: wallH, x: ox - 238, y: wy + 52, w: 392, h: 164, flipX: false, sortY: wy + 48 });
          ySorted.push({ kind: 'arch', sub: 'pillar', img: pillar, x: ox - 44, y: wy + 52, w: 80, h: 162, flipX: false, sortY: wy + 53 });
          pushLight(ox - 44, wy - 90);
        } else if (eH === 'crumbled_b') {
          ySorted.push({ kind: 'arch', sub: 'wall_h', img: wallH, x: ox + 238, y: wy + 52, w: 392, h: 164, flipX: true, sortY: wy + 48 });
          ySorted.push({ kind: 'arch', sub: 'pillar', img: pillar, x: ox + 44, y: wy + 52, w: 80, h: 162, flipX: true, sortY: wy + 53 });
          pushLight(ox + 44, wy - 90);
        }

        // 2. Vertical wall edge along x = wx
        const eV = getAutumnEdgeType(cx, cy, false);
        if (eV === 'gate') {
          ySorted.push({ kind: 'arch', sub: 'wall_v', img: wallV, x: wx, y: oy - 266, w: 146, h: 342, flipX: ((cx + cy) & 1) === 1, sortY: oy - 96 });
          ySorted.push({ kind: 'arch', sub: 'wall_v', img: wallV, x: wx, y: oy + 266, w: 146, h: 342, flipX: ((cx + cy) & 1) === 0, sortY: oy + 422 });
          ySorted.push({ kind: 'arch', sub: 'pillar', img: pillar, x: wx, y: oy - 96, w: 82, h: 166, flipX: false, sortY: oy - 94 });
          ySorted.push({ kind: 'arch', sub: 'pillar', img: pillar, x: wx, y: oy + 134, w: 82, h: 166, flipX: true, sortY: oy + 132 });
          pushLight(wx, oy - 238);
          pushLight(wx, oy - 8);
        } else if (eV === 'solid') {
          ySorted.push({ kind: 'arch', sub: 'wall_v', img: wallV, x: wx, y: oy - 210, w: 150, h: 436, flipX: ((cx + cy) & 1) === 1, sortY: oy + 8 });
          ySorted.push({ kind: 'arch', sub: 'wall_v', img: wallV, x: wx, y: oy + 210, w: 150, h: 436, flipX: ((cx + cy) & 1) === 0, sortY: oy + 422 });
          ySorted.push({ kind: 'arch', sub: 'pillar', img: pillar, x: wx, y: oy + 24, w: 84, h: 168, flipX: (cy & 1) === 1, sortY: oy + 26 });
          pushLight(wx, oy - 118);
        } else if (eV === 'crumbled_a') {
          ySorted.push({ kind: 'arch', sub: 'wall_v', img: wallV, x: wx, y: oy - 236, w: 146, h: 396, flipX: ((cx + cy) & 1) === 1, sortY: oy - 38 });
          ySorted.push({ kind: 'arch', sub: 'pillar', img: pillar, x: wx, y: oy - 36, w: 80, h: 162, flipX: false, sortY: oy - 34 });
          pushLight(wx, oy - 178);
        } else if (eV === 'crumbled_b') {
          ySorted.push({ kind: 'arch', sub: 'wall_v', img: wallV, x: wx, y: oy + 236, w: 146, h: 396, flipX: ((cx + cy) & 1) === 0, sortY: oy + 422 });
          ySorted.push({ kind: 'arch', sub: 'pillar', img: pillar, x: wx, y: oy + 76, w: 80, h: 162, flipX: true, sortY: oy + 78 });
          pushLight(wx, oy - 66);
        }

        // 3. Corner pillar at (wx, wy) ONLY if at least one incident wall actually reaches that corner!
        const eHNext = getAutumnEdgeType(cx + 1, cy, true);
        const eVNext = getAutumnEdgeType(cx, cy + 1, false);
        const touchesCorner =
          (eH === 'gate' || eH === 'solid' || eH === 'crumbled_b') ||
          (eHNext === 'gate' || eHNext === 'solid' || eHNext === 'crumbled_a') ||
          (eV === 'gate' || eV === 'solid' || eV === 'crumbled_b') ||
          (eVNext === 'gate' || eVNext === 'solid' || eVNext === 'crumbled_a');
        if (touchesCorner) {
          ySorted.push({ kind: 'arch', sub: 'pillar', img: pillar, x: wx, y: wy + 54, w: 90, h: 182, flipX: (cx & 1) === 1, sortY: wy + 55 });
        }

        // 4. Optional Ruined Cloister pillars in overgrown glades
        const info = getAutumnCellInfo(cx, cy);
        if (info.hasCloister) {
          for (const [dxp, dyp] of [[-165, -145], [165, -145], [-165, 165], [165, 165]]) {
            if (hash2(cx * 31 + dxp, cy * 47 + dyp) < 0.72) {
              ySorted.push({
                kind: 'arch', sub: 'pillar', img: pillar,
                x: ox + dxp, y: oy + dyp, w: 76, h: 154, flipX: dxp > 0, sortY: oy + dyp + 2
              });
              pushLight(ox + dxp, oy + dyp - 125);
            }
          }
        }
      }
    }
  }

  function drawBiomeYItem(ctx, item) {
    if (!item) return;
    const { sub, img, x, y, w, h, flipX } = item;
    ctx.save();
    if (sub === 'wall_h') {
      ctx.fillStyle = 'rgba(18, 10, 4, 0.30)';
      ctx.beginPath();
      ctx.ellipse(x, y - 14, w * 0.48, 28, 0, 0, TAU);
      ctx.fill();
      if (isImageReady(img)) {
        ctx.translate(x, y);
        if (flipX) ctx.scale(-1, 1);
        ctx.drawImage(img, -w * 0.5, -h, w, h);
      } else {
        ctx.fillStyle = '#6c5a49';
        ctx.fillRect(x - w * 0.5, y - 96, w, 96);
      }
    } else if (sub === 'wall_v') {
      ctx.fillStyle = 'rgba(18, 10, 4, 0.28)';
      ctx.beginPath();
      ctx.ellipse(x + 4, y, w * 0.38, h * 0.47, 0, 0, TAU);
      ctx.fill();
      if (isImageReady(img)) {
        ctx.translate(x, y);
        if (flipX) ctx.scale(-1, 1);
        ctx.drawImage(img, -w * 0.5, -h * 0.5, w, h);
      } else {
        ctx.fillStyle = '#6c5a49';
        ctx.fillRect(x - 48, y - h * 0.5, 96, h);
      }
    } else if (sub === 'pillar') {
      ctx.fillStyle = 'rgba(16, 8, 4, 0.34)';
      ctx.beginPath();
      ctx.ellipse(x, y - 8, w * 0.44, 18, 0, 0, TAU);
      ctx.fill();
      if (isImageReady(img)) {
        ctx.translate(x, y);
        if (flipX) ctx.scale(-1, 1);
        ctx.drawImage(img, -w * 0.5, -h, w, h);
        drawSoftGlow(ctx, 0, -h * 0.84, 34, '#ffca68', 0.38, 'lighter');
      } else {
        ctx.fillStyle = '#5c4b3c';
        ctx.beginPath();
        ctx.arc(x, y - 24, 24, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function getBiomeLayoutApi() {
    return {
      MEADOW_RIVER_HALF, FROST_CREV_HALF,
      MEADOW_CONT, FROST_CONT,
      CRYSTAL_CELL, SKY_CELL, AUTUMN_CELL, AUTUMN_HALF,
      getCrystalCell, getCrystalEdge,
      getSkyCell, getSkyEdge,
      getAutumnEdgeType, getAutumnCellInfo,
      meadowFieldGrad, frostFieldGrad,
      collectBiomeGroundItems
    };
  }

  function getInternalRenderHelpers() {
    ensureInit();
    return {
      PROP_SPECS,
      sampleDayState,
      normalizeBiome,
      getGlowStamp,
      getGodRayStamp,
      getShadowStamp: () => state.shadowStamp,
      getFgMotes: () => state.fgMotes || [],
      getCornerFoliage: () => state.cornerFoliage || [],
      getSpellOpacity: () => state.spellOpacity * (state.fxDim || 1)
    };
  }

  // ---------------------------------------------------------------------------
  // 6. NEW v3.0.0 SPELL VFX (Comet, Prism Beam, Elemental Synergy Burst)
  // ---------------------------------------------------------------------------
  function drawSpellComet(ctx, x, y, vx, vy, radius, trail, evolved, time) {
    const prev = beginSpellOpacity(ctx);
    const t = time || 0;
    const r = Math.max(10, radius || 18);
    const outer = evolved ? '#ff6238' : '#ff9852';
    const inner = evolved ? '#fff2b0' : '#ffe6a0';

    drawTaperedRibbon(ctx, trail, r * 1.15, outer, inner, x, y);
    drawSoftGlow(ctx, x, y, r * (evolved ? 3.2 : 2.5), outer, evolved ? 0.72 : 0.58, 'lighter');

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(vy || 0, vx || 1));
    ctx.globalCompositeOperation = 'lighter';
    // Soft layered watercolor flame plumes sweeping backward (-X)
    const plumeG = ctx.createLinearGradient(r * 0.9, 0, -r * 1.9, 0);
    plumeG.addColorStop(0.0, inner);
    plumeG.addColorStop(0.55, outer);
    plumeG.addColorStop(1.0, 'rgba(255, 96, 36, 0)');
    ctx.fillStyle = plumeG;
    ctx.beginPath();
    ctx.moveTo(r * 1.05, 0);
    ctx.bezierCurveTo(r * 0.65, -r * 0.95, -r * 0.45, -r * 1.05, -r * 1.85, -r * 0.45);
    ctx.quadraticCurveTo(-r * 1.1, 0, -r * 1.85, r * 0.45);
    ctx.bezierCurveTo(-r * 0.45, r * 1.05, r * 0.65, r * 0.95, r * 1.05, 0);
    ctx.closePath();
    ctx.fill();

    const grad = ctx.createRadialGradient(r * 0.15, 0, 1, 0, 0, r * 1.15);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.42, inner);
    grad.addColorStop(0.82, outer);
    grad.addColorStop(1, 'rgba(255, 110, 48, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.15, 0, TAU);
    ctx.fill();
    drawSparkle4(ctx, 0, 0, r * 1.35, t * 5.2, '#fff9d6', 0.86);
    ctx.restore();
    endSpellOpacity(ctx, prev);
  }

  function drawSpellPrism(ctx, x1, y1, x2, y2, width, alpha, evolved, time) {
    const prev = beginSpellOpacity(ctx);
    const a = clamp(alpha || 0, 0, 1);
    if (a <= 0.01) { endSpellOpacity(ctx, prev); return; }
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 2) { endSpellOpacity(ctx, prev); return; }
    const ang = Math.atan2(dy, dx);
    const w = Math.max(18, (width || 24) * (evolved ? 1.45 : 1.25)) * (0.72 + 0.28 * a);
    const t = time || 0;
    const bands = ['#ff2e44', '#ff8c24', '#ffe438', '#36e05c', '#22d8ff', '#3b74ff', '#b44cff'];

    ctx.save();
    ctx.translate(x1, y1);
    ctx.rotate(ang);
    ctx.globalCompositeOperation = 'source-over';

    // Subtle dark backing rim so 7 vivid colors read clearly over sunlit grass and snow
    const halfStart = w * 0.34;
    const halfEnd = w * 0.56;
    ctx.fillStyle = 'rgba(18, 12, 34, 0.28)';
    ctx.globalAlpha = a * 0.85 * state.activeSpellAlpha;
    ctx.beginPath();
    ctx.moveTo(10, -halfStart - 3);
    ctx.lineTo(len, -halfEnd - 4);
    ctx.lineTo(len, halfEnd + 4);
    ctx.lineTo(10, halfStart + 3);
    ctx.closePath();
    ctx.fill();

    // 7 distinct saturated rainbow stripes fanned across beam width (Red -> Violet)
    const n = bands.length;
    const shimmer = 0.88 + 0.12 * Math.sin(t * 16);
    for (let i = 0; i < n; i++) {
      const f0 = (i / n) * 2 - 1;
      const f1 = ((i + 1) / n) * 2 - 1;
      ctx.fillStyle = bands[i];
      ctx.globalAlpha = a * (evolved ? 0.96 : 0.90) * shimmer * state.activeSpellAlpha;
      ctx.beginPath();
      ctx.moveTo(11, f0 * halfStart);
      ctx.lineTo(len, f0 * halfEnd);
      ctx.lineTo(len, f1 * halfEnd);
      ctx.lineTo(11, f1 * halfStart);
      ctx.closePath();
      ctx.fill();
    }

    // Crisp traveling prism glint dashes along the dispersion fan (does NOT wash out colors!)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
    ctx.lineWidth = Math.max(1.2, w * 0.045);
    ctx.globalAlpha = a * 0.62 * state.activeSpellAlpha;
    const dashOff = (t * 280) % 72;
    for (let d = 24 + dashOff; d < len - 18; d += 72) {
      const frac = d / len;
      const hw = halfStart + (halfEnd - halfStart) * frac;
      const bandY = Math.sin(d * 0.07 + t * 5) * hw * 0.72;
      ctx.beginPath();
      ctx.moveTo(d - 12, bandY);
      ctx.lineTo(d + 14, bandY);
      ctx.stroke();
    }

    // Painterly beveled pearlescent arcane crystal prism at origin (0, 0)
    const prR = Math.max(14, w * 0.54);
    ctx.globalAlpha = clamp(a * 1.15, 0, 1) * state.activeSpellAlpha;
    const traceCrystal = () => {
      ctx.beginPath();
      ctx.moveTo(prR * 1.18, 0);
      ctx.quadraticCurveTo(prR * 0.52, -prR * 0.68, -prR * 0.34, -prR * 0.94);
      ctx.quadraticCurveTo(-prR * 0.88, -prR * 0.78, -prR * 0.92, 0);
      ctx.quadraticCurveTo(-prR * 0.88, prR * 0.78, -prR * 0.34, prR * 0.94);
      ctx.quadraticCurveTo(prR * 0.52, prR * 0.68, prR * 1.18, 0);
      ctx.closePath();
    };
    const bodyG = ctx.createLinearGradient(-prR, -prR, prR, prR);
    bodyG.addColorStop(0.0, '#f5feff');
    bodyG.addColorStop(0.42, '#c4f0ff');
    bodyG.addColorStop(1.0, '#8d98e8');
    traceCrystal();
    ctx.fillStyle = bodyG;
    ctx.fill();

    // Inner specular crystal facet & soft watercolor contour
    ctx.fillStyle = 'rgba(255, 255, 255, 0.86)';
    ctx.beginPath();
    ctx.moveTo(prR * 0.94, 0);
    ctx.quadraticCurveTo(prR * 0.42, -prR * 0.55, -prR * 0.30, -prR * 0.78);
    ctx.lineTo(-prR * 0.62, -prR * 0.20);
    ctx.lineTo(prR * 0.12, 0);
    ctx.closePath();
    ctx.fill();

    traceCrystal();
    ctx.strokeStyle = 'rgba(54, 68, 122, 0.62)';
    ctx.lineWidth = 1.8;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Subtle spectral tip sparkle (tinted, not blown-out white)
    drawSparkle4(ctx, len, 0, w * 0.58, -t * 5, '#ffe438', a * 0.72);
    drawSparkle4(ctx, len, 0, w * 0.36, t * 7 + 0.6, '#b44cff', a * 0.68);
    ctx.restore();
    endSpellOpacity(ctx, prev);
  }

  function drawMeleeSlash(ctx, ms, time) {
    if (!ms || ms.t < 0 || !ms.dur) return;
    const p = clamp(ms.t / ms.dur, 0, 1);
    if (p >= 1) return;
    const frame = Math.min(5, Math.floor(p * 6)); // 6 discrete crisp animation frames!
    const flip = ms.flip ? -1 : 1;
    const evo = Boolean(ms.evolved);

    ctx.save();
    ctx.translate(ms.x, ms.y);
    ctx.rotate(ms.angle || 0);
    ctx.scale(1, flip);
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (ms.kind === 'claw') {
      const range = ms.range || 86;
      const arcWidth = ms.arcWidth || 0.68;
      const clawSpr = getWeaponSprite(evo ? 'wpn_claw_slash_evo' : 'wpn_claw_slash');
      if (clawSpr) {
        const ease = 1 - Math.pow(1 - clamp(p * 2.2, 0, 1), 2.5);
        const alpha = p < 0.14 ? (0.65 + 0.35 * (p / 0.14)) : (p < 0.56 ? 1.0 : Math.pow(clamp((1 - p) / 0.44, 0, 1), 1.25));
        const reachOff = range * (0.34 + 0.24 * ease);
        const lungeW = p < 0.25 ? (0.72 + 0.28 * (p / 0.25)) : 1.0;
        const drawW = range * (0.96 + 0.20 * ease) * lungeW;
        const arcScaleY = clamp(arcWidth / 1.15, 0.50, 1.46);
        const drawH = drawW * arcScaleY;

        if (evo) {
          drawSoftGlow(ctx, reachOff, 0, range * 0.72, '#ff5c68', alpha * 0.34, 'lighter');
        }
        ctx.globalCompositeOperation = 'source-over';

        const drawClawLayer = (angOff, aMult, szMult) => {
          ctx.save();
          ctx.rotate(angOff);
          ctx.translate(reachOff * szMult, 0);
          // Flip X so the 3 sharp claw tips lead forward (+X) while watercolor slash trails taper behind!
          ctx.scale(-1, 1);
          ctx.globalAlpha = clamp(alpha * aMult, 0, 1);
          const w = drawW * szMult;
          const h = drawH * szMult;
          ctx.drawImage(clawSpr, -w * 0.5, -h * 0.5, w, h);
          ctx.restore();
        };

        if (arcWidth >= 1.55 || evo) {
          const fan = Math.min(0.52, arcWidth * 0.22);
          drawClawLayer(-fan, 0.76, 0.93);
          drawClawLayer(fan, 0.76, 0.93);
        }
        drawClawLayer(0, 1.0, 1.0);
      } else {
        const halfArc = Math.max(0.30, arcWidth * 0.5);
        const alpha = frame <= 1 ? 0.92 : (frame <= 3 ? 1.0 : (frame === 4 ? 0.72 : 0.38));
        const startNorm = [-1.00, -0.94, -0.88, -0.52, -0.08, 0.34];
        const endNorm   = [-0.28,  0.32,  0.96,  1.00,  1.00, 1.00];
        const sweepStart = startNorm[frame] * halfArc;
        const sweepEnd = endNorm[frame] * halfArc;
        const inkCol = evo ? '#4f0c1e' : '#261410';
        const bladeCol = evo ? '#ffe28c' : '#fff8ea';
        const midCol = evo ? '#ff4a5e' : '#f2c17d';

        ctx.globalAlpha = alpha;
        for (let c = -1; c <= 1; c++) {
          const rad = range * (0.68 + c * 0.14);
          const wInk = (c === 0 ? 10 : 7.5) * (frame <= 2 ? 1.05 : 1 - (frame - 2) * 0.22);
          const a0 = sweepStart + c * Math.min(0.06, halfArc * 0.08);
          const a1 = sweepEnd + c * Math.min(0.06, halfArc * 0.08);
          if (a1 <= a0 + 0.04) continue;

          ctx.strokeStyle = inkCol;
          ctx.lineWidth = Math.max(2, wInk + 4);
          ctx.beginPath();
          ctx.arc(range * 0.16, 0, rad, a0, a1);
          ctx.stroke();

          ctx.strokeStyle = midCol;
          ctx.lineWidth = Math.max(1.5, wInk);
          ctx.beginPath();
          ctx.arc(range * 0.16, 0, rad, a0 + 0.02, a1);
          ctx.stroke();

          ctx.strokeStyle = bladeCol;
          ctx.lineWidth = Math.max(1, wInk * 0.45);
          ctx.beginPath();
          ctx.arc(range * 0.16, 0, rad + 1.5, a0 + 0.08, a1);
          ctx.stroke();
        }
        if (frame >= 1 && frame <= 3) {
          ctx.strokeStyle = inkCol;
          ctx.lineWidth = 1.8;
          ctx.globalAlpha = alpha * 0.55;
          ctx.beginPath();
          ctx.arc(range * 0.16, 0, range * 0.94, sweepStart + 0.06, sweepEnd - 0.04);
          ctx.stroke();
        }
      }
    } else if (ms.kind === 'tail') {
      const radius = ms.radius || 88;
      const totalArc = clamp(ms.arcRad || ms.arcWidth || 1.05, 0.85, TAU);
      const halfA = totalArc * 0.5;
      const baseTailSpr = getWeaponSprite(evo ? 'wpn_tail_sweep_evo' : 'wpn_tail_sweep');
      // Optional ethereal spirit tint for non-fox heroes (cached offscreen canvas!)
      let tailSpr = baseTailSpr;
      const tailTint = ms.tailTint || null;
      const tailAlphaMult = tailTint ? 0.88 : 1.0;
      if (baseTailSpr && tailTint && typeof document !== 'undefined') {
        const cache = state._tailTintCache || (state._tailTintCache = new Map());
        const cKey = (evo ? 'e:' : 'b:') + tailTint;
        if (cache.has(cKey)) {
          tailSpr = cache.get(cKey);
        } else {
          const tc = createOffscreen(baseTailSpr.naturalWidth || 256, baseTailSpr.naturalHeight || 256);
          const tg = tc.getContext('2d');
          tg.drawImage(baseTailSpr, 0, 0);
          tg.globalCompositeOperation = 'color';
          tg.globalAlpha = 0.78;
          tg.fillStyle = tailTint;
          tg.fillRect(0, 0, tc.width, tc.height);
          tg.globalCompositeOperation = 'destination-in';
          tg.globalAlpha = 1;
          tg.drawImage(baseTailSpr, 0, 0);
          cache.set(cKey, tc);
          tailSpr = tc;
        }
      }
      if (tailSpr) {
        const ease = 1 - Math.pow(1 - p, 2.2);
        const alpha = p < 0.14 ? (0.55 + 0.45 * (p / 0.14)) : (p < 0.62 ? 1.0 : Math.pow(clamp((1 - p) / 0.38, 0, 1), 1.3));
        if (evo) {
          drawSoftGlow(ctx, 0, 0, radius * 1.12, tailTint || '#ffb84d', alpha * 0.34, 'lighter');
          ctx.globalCompositeOperation = 'source-over';
          const sz = radius * 2.15 * (0.76 + 0.28 * ease);
          const spinAng = p * 2.9;
          // Motion-echo layer
          ctx.save();
          ctx.rotate(spinAng - 0.36);
          ctx.globalAlpha = clamp(alpha * 0.34 * tailAlphaMult, 0, 1);
          ctx.drawImage(tailSpr, -sz * 0.5, -sz * 0.5, sz, sz);
          ctx.restore();
          // Main Nine-Tails vortex
          ctx.save();
          ctx.rotate(spinAng);
          ctx.globalAlpha = clamp(alpha * tailAlphaMult, 0, 1);
          ctx.drawImage(tailSpr, -sz * 0.5, -sz * 0.5, sz, sz);
          ctx.restore();
        } else {
          const headAng = -halfA + ease * totalArc;
          const tailStart = Math.max(-halfA, headAng - Math.min(totalArc, 2.5));
          const rMid = radius * 0.72;
          // Soft painterly wind ribbon showing exact sweep arc (60° Lv1 -> 330° Lv5)
          const swSpan = headAng - tailStart;
          if (swSpan > 0.06) {
            ctx.save();
            ctx.globalAlpha = clamp(alpha * 0.42, 0, 1);
            ctx.strokeStyle = tailTint || 'rgba(255, 245, 224, 0.78)';
            ctx.lineWidth = Math.max(8, radius * 0.14) * (1 - p * 0.35);
            ctx.beginPath();
            ctx.arc(0, 0, rMid, tailStart, headAng);
            ctx.stroke();
            ctx.strokeStyle = tailTint || 'rgba(246, 178, 96, 0.48)';
            ctx.lineWidth = Math.max(4, radius * 0.06);
            ctx.beginPath();
            ctx.arc(0, 0, rMid + radius * 0.10, tailStart + swSpan * 0.15, headAng);
            ctx.stroke();
            ctx.restore();
          }

          const drawTailLayer = (ang, aMult) => {
            ctx.save();
            ctx.rotate(ang - 0.35);
            ctx.translate(radius * 0.42, 0);
            ctx.scale(1, -1); // Fluffy cream tip leads clockwise sweep direction!
            ctx.globalAlpha = clamp(alpha * aMult * tailAlphaMult, 0, 1);
            const sz = radius * 1.18;
            ctx.drawImage(tailSpr, -sz * 0.5, -sz * 0.5, sz, sz);
            ctx.restore();
          };
          if (totalArc >= 2.2 && p > 0.12 && p < 0.78) {
            drawTailLayer(headAng - 0.42, 0.34);
          }
          drawTailLayer(headAng, 1.0);
        }
      } else {
        const headFrac = [0.35, 0.74, 0.96, 1.00, 1.02, 1.04];
        const tailFrac = [0.00, 0.00, 0.04, 0.24, 0.58, 0.78];
        const alpha = frame <= 1 ? 0.92 : (frame <= 3 ? 0.98 : (frame === 4 ? 0.68 : 0.34));
        const headAng = -halfA + headFrac[frame] * totalArc;
        const tailAng = Math.max(-halfA + tailFrac[frame] * totalArc, headAng - Math.min(totalArc, 3.65));
        const rMid = radius * 0.72;
        const inkCol = evo ? '#3c160c' : '#2d1910';
        const furOuter = tailTint || (evo ? '#ff7a28' : '#de6a24');
        const furMid = tailTint || (evo ? '#ffbe48' : '#f4983a');
        const tipCol = '#fff4de';

        ctx.globalAlpha = alpha * tailAlphaMult;
        ctx.strokeStyle = 'rgba(46, 32, 22, 0.45)';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.arc(0, 0, rMid + 16, tailAng + 0.08, headAng + 0.06);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(248, 240, 224, 0.55)';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.arc(0, 0, rMid - 14, tailAng + 0.05, headAng - 0.04);
        ctx.stroke();

        const baseW = (evo ? 28 : 22) * (frame <= 3 ? 1 : 0.78);
        ctx.strokeStyle = inkCol;
        ctx.lineWidth = baseW + 5;
        ctx.beginPath();
        ctx.arc(0, 0, rMid, tailAng, headAng);
        ctx.stroke();

        ctx.strokeStyle = furOuter;
        ctx.lineWidth = baseW;
        ctx.beginPath();
        ctx.arc(0, 0, rMid, tailAng + 0.02, headAng);
        ctx.stroke();

        ctx.strokeStyle = furMid;
        ctx.lineWidth = baseW * 0.56;
        ctx.beginPath();
        ctx.arc(0, 0, rMid + 2, tailAng + 0.08, headAng - 0.03);
        ctx.stroke();

        ctx.strokeStyle = tipCol;
        ctx.lineWidth = baseW * 0.70;
        ctx.beginPath();
        ctx.arc(0, 0, rMid, Math.max(tailAng, headAng - Math.min(0.45, (headAng - tailAng) * 0.36)), headAng + 0.03);
        ctx.stroke();
      }
    } else if (ms.kind === 'skillet') {
      const range = ms.range || 102;
      const arcVal = clamp(ms.arcWidth || 1.45, 0.9, TAU);
      const halfArc = arcVal * 0.5;
      const panSpr = getWeaponSprite(evo ? 'wpn_wok' : 'wpn_skillet');
      if (panSpr) {
        const swingEase = p < 0.65 ? (1 - Math.pow(1 - p / 0.65, 2.4)) : 1.0;
        const panAng = -halfArc + swingEase * arcVal;
        const trailStart = Math.max(-halfArc, panAng - Math.min(arcVal, 2.45));
        const alpha = p < 0.12 ? (0.7 + 0.3 * (p / 0.12)) : (p < 0.68 ? 1.0 : clamp((1 - p) / 0.32, 0, 1));
        const rMid = range * 0.68;

        // Soft painterly motion swoosh along actual arcWidth (Lv1 1.45 -> Evo 360°)
        const swSteps = 18;
        const swSpan = panAng - trailStart;
        if (swSpan > 0.08) {
          const outP = [];
          const inP = [];
          const maxSw = evo ? 22 : 15;
          for (let s = 0; s <= swSteps; s++) {
            const f = s / swSteps;
            const a = trailStart + swSpan * f;
            const halfW = maxSw * 0.5 * Math.pow(f, 0.82) * (1 - 0.14 * f);
            outP.push([Math.cos(a) * (rMid + halfW), Math.sin(a) * (rMid + halfW)]);
            inP.push([Math.cos(a) * (rMid - halfW), Math.sin(a) * (rMid - halfW)]);
          }
          ctx.save();
          ctx.globalAlpha = clamp(alpha * 0.56, 0, 1);
          ctx.fillStyle = evo ? 'rgba(255, 224, 118, 0.72)' : 'rgba(248, 240, 224, 0.62)';
          ctx.beginPath();
          ctx.moveTo(outP[0][0], outP[0][1]);
          for (let s = 1; s < outP.length; s++) ctx.lineTo(outP[s][0], outP[s][1]);
          for (let s = inP.length - 1; s >= 0; s--) ctx.lineTo(inP[s][0], inP[s][1]);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        const panSz = Math.max(evo ? 74 : 64, range * (evo ? 0.68 : 0.62));
        const cx = range * 0.60;
        const drawPanUpright = (ang) => {
          // Keep 3/4 concave pan bowl always upright regardless of swing flip or left-facing angle!
          const worldAng = (ms.angle || 0) + flip * ang;
          if (flip * Math.cos(worldAng) < 0) ctx.scale(1, -1);
          ctx.drawImage(panSpr, cx - panSz * 0.5, -panSz * 0.5, panSz, panSz);
        };

        // Subtle motion-blur ghost behind fast-swinging pan
        if (p > 0.08 && p < 0.58) {
          ctx.save();
          ctx.rotate(panAng - 0.18);
          ctx.globalAlpha = clamp(alpha * 0.28, 0, 1);
          drawPanUpright(panAng - 0.18);
          ctx.restore();
        }

        // Sharp hand-painted Cast-Iron Skillet / Golden Master Wok (handle -X, bowl +X)
        ctx.save();
        ctx.rotate(panAng);
        if (evo) {
          drawSoftGlow(ctx, cx + panSz * 0.12, 0, panSz * 0.55, '#ffe070', alpha * 0.36, 'lighter');
        }
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = clamp(alpha, 0, 1);
        drawPanUpright(panAng);

        // Soft warm BONK gleam on peak impact frames
        if (p >= 0.22 && p <= 0.55) {
          ctx.globalCompositeOperation = 'lighter';
          drawSparkle4(ctx, cx + panSz * 0.42, 4, evo ? 14 : 11, p * 6, evo ? '#fff3a0' : '#ffe892', alpha * 0.9);
        }
        ctx.restore();
      } else {
        const headFrac = [0.22, 0.62, 0.94, 1.00, 1.02, 1.03];
        const tailFrac = [0.00, 0.00, 0.14, 0.40, 0.66, 0.82];
        const alpha = frame <= 1 ? 0.95 : (frame <= 3 ? 1.0 : (frame === 4 ? 0.74 : 0.36));
        const panAng = -halfArc + headFrac[frame] * arcVal;
        const trailStart = Math.max(-halfArc + tailFrac[frame] * arcVal, panAng - Math.min(arcVal, 2.35));
        const rMid = range * 0.72;

        ctx.globalAlpha = alpha;
        // Sleek tapered comic motion swoosh (razor-thin tail -> bold behind the swinging pan!)
        const swSteps = 16;
        const swSpan = panAng - trailStart;
        if (swSpan > 0.08) {
          const outP = [];
          const inP = [];
          const maxSw = evo ? 15 : 11.5;
          for (let s = 0; s <= swSteps; s++) {
            const f = s / swSteps;
            const a = trailStart + swSpan * f;
            const halfW = maxSw * 0.5 * Math.pow(f, 0.85) * (1 - 0.15 * f);
            outP.push([Math.cos(a) * (rMid + halfW), Math.sin(a) * (rMid + halfW)]);
            inP.push([Math.cos(a) * (rMid - halfW), Math.sin(a) * (rMid - halfW)]);
          }
          ctx.fillStyle = evo ? 'rgba(255, 232, 128, 0.72)' : 'rgba(246, 240, 228, 0.66)';
          ctx.beginPath();
          ctx.moveTo(outP[0][0], outP[0][1]);
          for (let s = 1; s < outP.length; s++) ctx.lineTo(outP[s][0], outP[s][1]);
          for (let s = inP.length - 1; s >= 0; s--) ctx.lineTo(inP[s][0], inP[s][1]);
          ctx.closePath();
          ctx.fill();

          // Crisp comic ink speed-lines framing the swoosh
          ctx.strokeStyle = evo ? 'rgba(130, 68, 12, 0.56)' : 'rgba(34, 30, 36, 0.48)';
          ctx.lineWidth = 1.9;
          ctx.beginPath();
          ctx.arc(0, 0, rMid + maxSw * 0.68, trailStart + swSpan * 0.15, panAng - 0.04);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(0, 0, rMid - maxSw * 0.68, trailStart + swSpan * 0.25, panAng - 0.08);
          ctx.stroke();
        }

        // Physical Cast-Iron Frying Pan / Golden Master Wok at leading angle!
        ctx.save();
        ctx.rotate(panAng);
        const panR = evo ? 19.5 : 17.5;
        const panX = rMid + 3;
        const ink = '#1e1614';

        // Wooden handle extending from fox grip toward pan with hanging eyelet
        ctx.fillStyle = evo ? '#a85220' : '#7a4522';
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(panX - panR - 25, -4.4, 28, 8.8, 3.5) : ctx.rect(panX - panR - 25, -4.4, 28, 8.8);
        ctx.fill();
        ctx.stroke();
        // Hanging hole + rivets
        ctx.fillStyle = '#241812';
        ctx.beginPath();
        ctx.arc(panX - panR - 20.5, 0, 1.9, 0, TAU);
        ctx.fill();
        ctx.fillStyle = evo ? '#ffe278' : '#a8b2be';
        ctx.beginPath();
        ctx.arc(panX - panR - 4.5, -1.6, 1.4, 0, TAU);
        ctx.arc(panX - panR - 4.5, 1.6, 1.4, 0, TAU);
        ctx.fill();

        // Opposite helper loop handle on Golden Wok!
        if (evo) {
          ctx.strokeStyle = ink;
          ctx.lineWidth = 4.2;
          ctx.beginPath();
          ctx.arc(panX + panR + 2, 0, 5.2, -Math.PI * 0.45, Math.PI * 0.45);
          ctx.stroke();
          ctx.strokeStyle = '#ffd95a';
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.arc(panX + panR + 2, 0, 5.2, -Math.PI * 0.45, Math.PI * 0.45);
          ctx.stroke();
        }

        // Heavy outer pan rim
        ctx.fillStyle = evo ? '#c47b16' : '#2a2e36';
        ctx.strokeStyle = ink;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(panX, 0, panR, 0, TAU);
        ctx.fill();
        ctx.stroke();

        // Recessed inner cooking bowl with metallic sheen gradient
        const pg = ctx.createRadialGradient(panX - 4.5, -4.5, 2, panX, 0, panR * 0.82);
        if (evo) {
          pg.addColorStop(0, '#fff5b0');
          pg.addColorStop(0.55, '#eab032');
          pg.addColorStop(1, '#995810');
        } else {
          pg.addColorStop(0, '#788290');
          pg.addColorStop(0.52, '#3c424d');
          pg.addColorStop(1, '#1d2026');
        }
        ctx.fillStyle = pg;
        ctx.strokeStyle = evo ? '#754108' : '#15181e';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(panX, 0, panR * 0.82, 0, TAU);
        ctx.fill();
        ctx.stroke();

        // Crisp specular highlight crescent
        ctx.strokeStyle = evo ? 'rgba(255, 252, 218, 0.80)' : 'rgba(224, 236, 248, 0.56)';
        ctx.lineWidth = 2.3;
        ctx.beginPath();
        ctx.arc(panX, 0, panR * 0.62, -Math.PI * 0.80, -Math.PI * 0.16);
        ctx.stroke();

        // Comic BONK impact star burst on peak swing frames
        if (frame === 2 || frame === 3) {
          ctx.fillStyle = evo ? '#fff3a0' : '#ffe878';
          ctx.strokeStyle = ink;
          ctx.lineWidth = 1.9;
          drawStarPath(ctx, panX + panR + 6, 4, 11.5, 4.5, 6, frame * 0.5);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    ctx.restore();
  }

  function drawJokeObject(ctx, kind, x, y, opts) {
    const o = opts || {};
    const t = Number.isFinite(o.time) ? o.time : 0;
    const alpha = o.alpha !== undefined ? clamp(o.alpha, 0, 1) : 1;
    if (alpha <= 0.01) return;
    const evo = Boolean(o.evolved);
    const ink = '#281810';

    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Hand-painted Studio Ghibli sprite path (falls back seamlessly to procedural art when images are not ready)
    if (kind === 'duck') {
      const spr = getWeaponSprite(evo ? 'wpn_duck_evo' : 'wpn_duck', o.assets);
      if (spr) {
        const sz = Math.max(16, o.radius || 17);
        const drawSz = Math.max(44, sz * (evo ? 3.0 : 2.75));
        const faceX = (o.vx || 1) < 0 ? -1 : 1;
        const wob = Math.sin(o.wobble || t * 12) * 0.14;
        drawSoftGroundShadow(ctx, x, y + drawSz * 0.34, drawSz * 0.34, drawSz * 0.13, 0.32 * alpha);
        if (o.panBoosted) {
          drawSoftGlow(ctx, x, y, drawSz * 0.72, '#ff8e2b', 0.62 * alpha, 'lighter');
        }
        ctx.translate(x, y);
        ctx.rotate(wob);
        ctx.scale(faceX, 1);
        ctx.drawImage(spr, -drawSz * 0.5, -drawSz * 0.5, drawSz, drawSz);
        ctx.restore();
        return;
      }
    } else if (kind === 'banana') {
      const spr = getWeaponSprite(evo ? 'wpn_banana_evo' : 'wpn_banana', o.assets);
      if (spr) {
        const drawSz = Math.max(46, (o.radius || 24) * 2.35);
        drawSoftGroundShadow(ctx, x, y + drawSz * 0.22, drawSz * 0.36, drawSz * 0.15, 0.30 * alpha);
        if (evo) {
          drawSoftGlow(ctx, x, y - drawSz * 0.10, drawSz * 0.52, '#ffe46b', 0.30 * alpha, 'lighter');
        }
        ctx.translate(x, y);
        ctx.rotate(o.rot || 0);
        ctx.drawImage(spr, -drawSz * 0.5, -drawSz * 0.5, drawSz, drawSz);
        ctx.restore();
        return;
      }
    } else if (kind === 'slipper') {
      const spr = getWeaponSprite(evo ? 'wpn_slipper_evo' : 'wpn_slipper', o.assets);
      if (spr) {
        const drawSz = Math.max(46, (o.radius || 18) * 2.65);
        drawSoftGlow(ctx, x, y, drawSz * 0.62, evo ? '#ffe266' : '#ffd8e4', (evo ? 0.44 : 0.24) * alpha, 'lighter');
        ctx.translate(x, y);
        ctx.rotate(o.spin || 0);
        ctx.drawImage(spr, -drawSz * 0.5, -drawSz * 0.5, drawSz, drawSz);
        ctx.restore();
        return;
      }
    } else if (kind === 'puffball') {
      const spr = getWeaponSprite(evo ? 'wpn_puffball_evo' : 'wpn_puffball', o.assets);
      if (spr) {
        const hopY = o.hopY || 0;
        const drawSz = Math.max(42, (o.radius || 15) * 2.85);
        const shSc = clamp(1 - hopY / 58, 0.45, 1);
        // Ground shadow stays planted at y+12 while mushroom hops cleanly above it!
        drawSoftGroundShadow(ctx, x, y + 12, drawSz * 0.34 * shSc, drawSz * 0.14 * shSc, 0.34 * alpha);
        ctx.translate(x, y - hopY);
        ctx.rotate(Math.sin(t * 9) * 0.08);
        ctx.drawImage(spr, -drawSz * 0.5, -drawSz * 0.5, drawSz, drawSz);
        ctx.restore();
        return;
      }
    } else if (kind === 'spore_cloud' || kind === 'sporeCloud') {
      const spr = getWeaponSprite(evo ? 'wpn_spore_cloud_evo' : 'wpn_spore_cloud', o.assets);
      if (spr) {
        const r = Math.max(24, o.radius || 68);
        const pulse = 0.94 + 0.06 * Math.sin(t * 4.5);
        const drawSz = r * 2.25 * pulse;
        ctx.translate(x, y);
        ctx.rotate(o.rot || 0);
        ctx.globalAlpha = clamp(alpha * (evo ? 0.58 : 0.52), 0, 1);
        ctx.drawImage(spr, -drawSz * 0.5, -drawSz * 0.5, drawSz, drawSz);
        ctx.restore();
        return;
      }
    } else if (kind === 'broom') {
      const spr = getWeaponSprite(evo ? 'wpn_broom_evo' : 'wpn_broom', o.assets);
      if (spr) {
        const drawSz = evo ? 84 : 70;
        // Ground shadow drawn before rotation so it never spins with the broom!
        drawSoftGroundShadow(ctx, x, y + drawSz * 0.24, drawSz * 0.28, drawSz * 0.11, 0.28 * alpha);
        if (evo) {
          drawSoftGlow(ctx, x, y, drawSz * 0.52, '#ffe48a', 0.26 * alpha, 'lighter');
        }
        ctx.translate(x, y);
        ctx.rotate((o.angle || 0) + Math.sin(t * 14) * 0.14);
        ctx.drawImage(spr, -drawSz * 0.5, -drawSz * 0.5, drawSz, drawSz);
        ctx.restore();
        return;
      }
    } else if (kind === 'pancake') {
      const spr = getWeaponSprite('wpn_pancake', o.assets);
      if (spr) {
        const bob = Math.sin(t * 4.5 + (o.seed || 0)) * 2.5;
        const drawSz = 48;
        drawSoftGroundShadow(ctx, x, y + 10, 18, 8, 0.30 * alpha);
        drawSoftGlow(ctx, x, y + bob, 28, '#ffe07a', 0.34 * alpha, 'lighter');
        ctx.drawImage(spr, x - drawSz * 0.5, y + bob - drawSz * 0.5, drawSz, drawSz);
        ctx.restore();
        return;
      }
    }

    if (kind === 'duck') {
      const sz = Math.max(16, o.radius || 17);
      const faceX = (o.vx || 1) < 0 ? -1 : 1;
      const wob = Math.sin(o.wobble || t * 12) * 0.14;
      ctx.translate(x, y);
      // Soft ground shadow
      ctx.fillStyle = 'rgba(20, 16, 12, 0.28)';
      ctx.beginPath();
      ctx.ellipse(0, sz * 0.78, sz * 0.85, sz * 0.34, 0, 0, TAU);
      ctx.fill();

      // Pan-boosted fiery ring (Kitchen Chaos synergy!)
      if (o.panBoosted) {
        ctx.strokeStyle = '#ff7b24';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(0, 0, sz * 1.15, 0, TAU);
        ctx.stroke();
      }

      ctx.rotate(wob);
      ctx.scale(faceX, 1);
      const s = sz / 17;
      ctx.scale(s, s);

      // Viking red cape fluttering behind if evolved
      if (evo) {
        ctx.fillStyle = '#c92a2a';
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-4, -1);
        ctx.quadraticCurveTo(-18, -5, -22, 6);
        ctx.quadraticCurveTo(-13, 9, -6, 7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Plump yellow duck body + cute upturned tail
      const bg = ctx.createRadialGradient(-2, -4, 2, 0, 4, 17);
      bg.addColorStop(0, '#fff478');
      bg.addColorStop(0.55, '#ffd92e');
      bg.addColorStop(1, '#e69b10');
      ctx.fillStyle = bg;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-14, 1);
      ctx.quadraticCurveTo(-16, -6, -10, -4);
      ctx.quadraticCurveTo(-5, -2, 0, -2);
      ctx.bezierCurveTo(12, -2, 14, 11, 2, 12);
      ctx.bezierCurveTo(-10, 13, -16, 8, -14, 1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Cozy curved wing
      ctx.fillStyle = '#f5be18';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(-7, 2);
      ctx.quadraticCurveTo(2, 0, 4, 6);
      ctx.quadraticCurveTo(-3, 9, -8, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Round yellow duck head
      ctx.fillStyle = bg;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(5, -7, 8.2, 0, TAU);
      ctx.fill();
      ctx.stroke();

      // Orange rubber duck beak
      ctx.fillStyle = '#ff6e14';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.moveTo(11, -8);
      ctx.quadraticCurveTo(19, -7, 18, -3.5);
      ctx.quadraticCurveTo(14, -1.5, 10.5, -4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Glossy eye with sparkle
      ctx.fillStyle = '#1b1410';
      ctx.beginPath();
      ctx.arc(8.2, -9.0, 2.0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(8.9, -9.7, 0.75, 0, TAU);
      ctx.fill();

      // Glossy rubber highlight on head
      ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.beginPath();
      ctx.ellipse(3.0, -11.5, 3.0, 1.4, -0.35, 0, TAU);
      ctx.fill();

      // Viking horned steel helmet on evolution!
      if (evo) {
        // Curved ivory horns
        ctx.fillStyle = '#fff5dc';
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(-1, -13);
        ctx.quadraticCurveTo(-8, -18, -5, -24);
        ctx.quadraticCurveTo(-2, -19, 2, -15);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(10, -13);
        ctx.quadraticCurveTo(16, -18, 13, -24);
        ctx.quadraticCurveTo(10, -19, 7, -15);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Steel helmet dome + gold band
        ctx.fillStyle = '#9aa5b4';
        ctx.beginPath();
        ctx.arc(5, -11, 8.6, Math.PI, TAU);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f2c144';
        ctx.fillRect(-3.6, -13.2, 17.2, 2.8);
        ctx.strokeRect(-3.6, -13.2, 17.2, 2.8);
        // Fierce Viking brow
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        ctx.moveTo(5.6, -11.6);
        ctx.lineTo(10.6, -10.2);
        ctx.stroke();
      }
    } else if (kind === 'banana') {
      const s = Math.max(0.85, (o.radius || 24) / 22);
      ctx.translate(x, y);
      ctx.rotate(o.rot || 0);
      // Soft ground shadow beneath splayed peel
      ctx.fillStyle = 'rgba(20, 16, 10, 0.30)';
      ctx.beginPath();
      ctx.ellipse(0, 8 * s, 19 * s, 7.5 * s, 0, 0, TAU);
      ctx.fill();
      ctx.scale(s, s);

      // Chunky classic cartoon 3-petal splayed banana peel!
      // 1) Back-left curved yellow peel flap (curls outward & slightly up at tip)
      ctx.fillStyle = '#f5cb22';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-2, -9);
      ctx.bezierCurveTo(-11, -8, -19, 0, -20, 7);
      ctx.quadraticCurveTo(-15, 11, -11, 7);
      ctx.bezierCurveTo(-9, 3, -5, -1, 0, -3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 2) Back-right curved yellow peel flap
      ctx.fillStyle = '#ffd92e';
      ctx.beginPath();
      ctx.moveTo(2, -9);
      ctx.bezierCurveTo(11, -8, 19, 0, 20, 7);
      ctx.quadraticCurveTo(15, 11, 11, 7);
      ctx.bezierCurveTo(9, 3, 5, -1, 0, -3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 3) Creamy inner lining peeking under the front arch
      ctx.fillStyle = '#fff6cf';
      ctx.beginPath();
      ctx.ellipse(0, 1, 7.5, 5.2, 0, 0, TAU);
      ctx.fill();

      // 4) Plump front-center curled yellow peel tongue
      ctx.fillStyle = '#ffe844';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-4, -8);
      ctx.bezierCurveTo(-7, 2, -6, 12, 1, 13);
      ctx.bezierCurveTo(8, 13, 10, 6, 4, -8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Glossy sunny highlight curve on front petal
      ctx.strokeStyle = '#fffbe0';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(-1, -4);
      ctx.quadraticCurveTo(-2, 4, 2, 9);
      ctx.stroke();

      // Chunky dark brown banana stem tip at apex
      ctx.fillStyle = '#5c3a1d';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-3.8, -8);
      ctx.lineTo(-2.5, -15);
      ctx.lineTo(2.8, -15);
      ctx.lineTo(3.8, -8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Tiny royal ruby-gold crown perched on stem for evolution!
      if (evo) {
        ctx.fillStyle = '#ffd54a';
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        ctx.moveTo(-7, -14);
        ctx.lineTo(-8, -22);
        ctx.lineTo(-3, -18);
        ctx.lineTo(0, -24);
        ctx.lineTo(3, -18);
        ctx.lineTo(8, -22);
        ctx.lineTo(7, -14);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#e62e4d';
        ctx.beginPath();
        ctx.arc(0, -17.5, 2.0, 0, TAU);
        ctx.fill();
      }
    } else if (kind === 'slipper') {
      const s = Math.max(0.85, (o.radius || 18) / 16);
      ctx.translate(x, y);
      ctx.rotate(o.spin || 0);
      ctx.scale(s, s);

      // Motion swoosh ring around spinning slipper
      ctx.strokeStyle = evo ? 'rgba(255, 224, 92, 0.65)' : 'rgba(255, 232, 240, 0.58)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, 17, 0.4, 2.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 17, 3.5, 5.6);
      ctx.stroke();

      // Sturdy outer sole rim
      ctx.fillStyle = evo ? '#8c5310' : '#4a3128';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(0, 1, 15.5, 8.8, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();

      // Cozy knitted slipper vamp (red-berry plaid for Grandma, royal gold for Golden Discipline!)
      const sg = ctx.createLinearGradient(-14, -7, 14, 7);
      if (evo) {
        sg.addColorStop(0, '#fff199');
        sg.addColorStop(0.5, '#f2b82e');
        sg.addColorStop(1, '#c47914');
      } else {
        sg.addColorStop(0, '#e85d7c');
        sg.addColorStop(0.5, '#c73c5c');
        sg.addColorStop(1, '#8c223c');
      }
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.ellipse(1, -0.5, 13.8, 7.2, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();

      // Cozy stitch / plaid stripes across toe cap
      ctx.strokeStyle = evo ? 'rgba(255, 250, 212, 0.75)' : 'rgba(255, 226, 234, 0.65)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(4, -6); ctx.lineTo(4, 5);
      ctx.moveTo(9, -5); ctx.lineTo(9, 4);
      ctx.stroke();

      // Fluffy cream wool heel cuff & opening
      ctx.fillStyle = '#3d1e26';
      ctx.beginPath();
      ctx.ellipse(-5.5, -0.5, 5.2, 4.0, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = evo ? '#fff6cc' : '#fff3e0';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.ellipse(-2.5, -0.5, 4.2, 7.2, 0, -Math.PI * 0.55, Math.PI * 0.55);
      ctx.fill();
      ctx.stroke();

      // Ruby pom-pom / gem on toe
      ctx.fillStyle = evo ? '#e62445' : '#ffecd2';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(9.5, -0.5, 2.8, 0, TAU);
      ctx.fill();
      ctx.stroke();
    } else if (kind === 'puffball') {
      const hopY = o.hopY || 0;
      const s = Math.max(0.85, (o.radius || 15) / 15);
      ctx.translate(x, y);
      // Ground shadow shrinks nicely as puffball bounces high!
      const shSc = clamp(1 - hopY / 56, 0.45, 1);
      ctx.fillStyle = 'rgba(20, 16, 10, 0.30)';
      ctx.beginPath();
      ctx.ellipse(0, 6 * s, 14 * s * shSc, 5.5 * s * shSc, 0, 0, TAU);
      ctx.fill();

      ctx.translate(0, -hopY);
      ctx.scale(s, s);
      // Plump woodland puffball pear silhouette
      const mg = ctx.createRadialGradient(-4, -6, 2, 0, 0, 17);
      if (evo) {
        mg.addColorStop(0, '#ebff9e');
        mg.addColorStop(0.55, '#a8dc4a');
        mg.addColorStop(1, '#588224');
      } else {
        mg.addColorStop(0, '#fff4dc');
        mg.addColorStop(0.58, '#dec69b');
        mg.addColorStop(1, '#9c7d52');
      }
      ctx.fillStyle = mg;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-7, 10);
      ctx.bezierCurveTo(-15, 6, -15, -10, 0, -13);
      ctx.bezierCurveTo(15, -10, 15, 6, 7, 10);
      ctx.quadraticCurveTo(0, 13, -7, 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Cute darker mushroom freckles/warts
      ctx.fillStyle = evo ? '#5e8f26' : '#96764c';
      const spots = [[-6, -3, 2.5], [5, -5, 2.2], [7, 2, 2.0], [-4, 4, 2.3], [1, -1, 1.8]];
      for (let i = 0; i < spots.length; i++) {
        ctx.beginPath();
        ctx.arc(spots[i][0], spots[i][1], spots[i][2], 0, TAU);
        ctx.fill();
      }

      // Top spore vent puffing lime-olive spores!
      ctx.fillStyle = '#6c9c24';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(0, -12, 4.5, 2.2, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#c4f25a';
      ctx.beginPath();
      ctx.arc(-4, -17, 2.4, 0, TAU);
      ctx.arc(3.5, -19, 2.0, 0, TAU);
      ctx.arc(0, -15.5, 2.6, 0, TAU);
      ctx.fill();
    } else if (kind === 'spore_cloud') {
      const r = Math.max(24, o.radius || 68);
      ctx.translate(x, y);
      ctx.rotate(o.rot || 0);

      // Painterly multi-lobe olive-lime Ghibli spore mist (normal blend!)
      const cg = ctx.createRadialGradient(0, 0, r * 0.12, 0, 0, r);
      if (evo) {
        cg.addColorStop(0, 'rgba(182, 238, 72, 0.56)');
        cg.addColorStop(0.65, 'rgba(128, 196, 52, 0.42)');
        cg.addColorStop(1, 'rgba(84, 140, 38, 0.0)');
      } else {
        cg.addColorStop(0, 'rgba(168, 214, 78, 0.50)');
        cg.addColorStop(0.65, 'rgba(116, 166, 56, 0.36)');
        cg.addColorStop(1, 'rgba(80, 120, 42, 0.0)');
      }
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.fill();

      // Fluffy scalloped cloud puffs around ring
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * TAU;
        const lx = Math.cos(a) * r * 0.52;
        const ly = Math.sin(a) * r * 0.52;
        const lr = r * (0.32 + (i % 2) * 0.08);
        ctx.fillStyle = evo ? 'rgba(186, 238, 86, 0.34)' : 'rgba(164, 206, 82, 0.30)';
        ctx.strokeStyle = 'rgba(66, 94, 34, 0.36)';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.arc(lx, ly, lr, 0, TAU);
        ctx.fill();
        ctx.stroke();
      }
      // Floating spore dots inside
      ctx.fillStyle = evo ? '#e8ff8c' : '#d6f27e';
      for (let i = 0; i < 9; i++) {
        const a = i * 2.399 + t * 0.8;
        const d = r * (0.18 + ((i * 0.17) % 0.58));
        ctx.beginPath();
        ctx.arc(Math.cos(a) * d, Math.sin(a) * d, 2.4 + (i % 2), 0, TAU);
        ctx.fill();
      }
    } else if (kind === 'broom') {
      ctx.translate(x, y);
      // Soft ground shadow
      ctx.fillStyle = 'rgba(20, 16, 10, 0.25)';
      ctx.beginPath();
      ctx.ellipse(0, 16, 18, 7, 0, 0, TAU);
      ctx.fill();

      ctx.rotate((o.angle || 0) + Math.sin(t * 14) * 0.14);
      const s = evo ? 1.22 : 1.05;
      ctx.scale(s, s);

      // Wind-swirl motion arcs behind sweeping bristles!
      ctx.strokeStyle = evo ? 'rgba(255, 236, 148, 0.72)' : 'rgba(246, 238, 220, 0.62)';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(-6, 10, 20, 1.9, 3.3);
      ctx.stroke();

      // Long oak wooden broomstick handle
      ctx.fillStyle = '#9c5f2c';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-3, -28);
      ctx.lineTo(3, -28);
      ctx.lineTo(3.5, 4);
      ctx.lineTo(-3.5, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Handle highlight
      ctx.strokeStyle = '#cf9254';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-1, -25);
      ctx.lineTo(-1, 1);
      ctx.stroke();

      // Flared golden straw bristles fan
      const sg = ctx.createLinearGradient(0, 2, 0, 26);
      sg.addColorStop(0, evo ? '#ffe57a' : '#e8be4e');
      sg.addColorStop(1, evo ? '#f2a424' : '#b88224');
      ctx.fillStyle = sg;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-6, 2);
      ctx.lineTo(6, 2);
      ctx.lineTo(15, 25);
      ctx.lineTo(7, 23);
      ctx.lineTo(2, 27);
      ctx.lineTo(-4, 24);
      ctx.lineTo(-10, 27);
      ctx.lineTo(-15, 23);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Hand-inked straw bristle texture lines
      ctx.strokeStyle = 'rgba(66, 40, 14, 0.65)';
      ctx.lineWidth = 1.4;
      for (const sx of [-7, -2, 3, 8]) {
        ctx.beginPath();
        ctx.moveTo(sx * 0.45, 6);
        ctx.lineTo(sx, 23);
        ctx.stroke();
      }

      // Crimson (or royal gold for Evo) binding ribbon bow!
      ctx.fillStyle = evo ? '#ffd54a' : '#d9323c';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.rect(-7.5, 1, 15, 5.5);
      ctx.fill();
      ctx.stroke();
      // Cute fluttering ribbon tails
      ctx.beginPath();
      ctx.moveTo(6, 3.5);
      ctx.lineTo(14, 0);
      ctx.lineTo(12, 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (kind === 'pancake') {
      const bob = Math.sin(t * 4.5 + (o.seed || 0)) * 2.5;
      ctx.translate(x, y + bob);
      // Shadow
      ctx.fillStyle = 'rgba(20, 14, 8, 0.28)';
      ctx.beginPath();
      ctx.ellipse(0, 7 - bob * 0.4, 15, 7, 0, 0, TAU);
      ctx.fill();
      // Fluffy stacked golden pancakes
      ctx.fillStyle = '#c97e24';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(0, 3, 14, 8.2, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f2b84b';
      ctx.beginPath();
      ctx.ellipse(0, -1, 13.5, 7.8, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
      // Melting butter pat + forest berry on top
      ctx.fillStyle = '#fff3a0';
      ctx.lineWidth = 1.7;
      ctx.fillRect(-4.5, -5.5, 9, 5.5);
      ctx.strokeRect(-4.5, -5.5, 9, 5.5);
      ctx.fillStyle = '#e0314b';
      ctx.beginPath();
      ctx.arc(5, -4, 3.2, 0, TAU);
      ctx.fill();
      ctx.stroke();
    } else if (kind === 'deflected') {
      const rad = Math.max(10, o.radius || 13);
      ctx.translate(x, y);
      ctx.rotate(o.angle || 0);
      ctx.fillStyle = '#ffe866';
      ctx.strokeStyle = '#3b200a';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, rad * 0.78, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(rad * 0.16, -rad * 0.12, rad * 0.34, 0, TAU);
      ctx.fill();
      // Parry chevron shock arcs behind reflected shot
      ctx.strokeStyle = '#fff5b0';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(-rad * 0.25, 0, rad * 1.05, Math.PI * 0.65, Math.PI * 1.35);
      ctx.stroke();
    } else if (kind === 'dizzy_stars') {
      const rad = Math.max(12, o.radius || 16);
      const confused = Boolean(o.confused);
      ctx.translate(x, y);
      // Faint dotted orbit halo
      ctx.strokeStyle = confused ? 'rgba(184, 240, 82, 0.55)' : 'rgba(255, 232, 92, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, 0, rad, rad * 0.36, 0, 0, TAU);
      ctx.stroke();
      for (let k = 0; k < 3; k++) {
        const a = t * 5.2 + (k / 3) * TAU;
        const sx = Math.cos(a) * rad;
        const sy = Math.sin(a) * rad * 0.36;
        ctx.fillStyle = confused ? (k % 2 ? '#c4f558' : '#ffe870') : '#ffe44c';
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.6;
        drawStarPath(ctx, sx, sy, 5.2, 2.3, 5, t * 4 + k);
        ctx.fill();
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // 5.18 Summon & Arsenal Polish Objects (Guardian Turret, Royal Beehive,
  //      Turret Bolts, Harp Notes, Harp Emblem, Fallen Fox Defeat Motifs)
  // ---------------------------------------------------------------------------
  function drawSummonObject(ctx, kind, x, y, opts) {
    ensureInit();
    const o = opts || {};
    const t = Number.isFinite(o.time) ? o.time : 0;
    const evo = Boolean(o.evolved);
    const alpha = o.alpha !== undefined ? clamp(o.alpha, 0, 1) : 1;
    if (alpha <= 0.01) return;
    const ink = '#281810';

    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Hand-painted Studio Ghibli sprite path (falls back seamlessly to procedural art when images are not ready)
    if (kind === 'turret_base') {
      const spr = getWeaponSprite(evo ? 'wpn_turret_base_evo' : 'wpn_turret_base', o.assets);
      if (spr) {
        const drawSz = evo ? 70 : 64;
        drawSoftGroundShadow(ctx, x, y + 3, evo ? 26 : 24, evo ? 10 : 9, 0.36 * alpha);
        ctx.drawImage(spr, x - drawSz * 0.5, y - drawSz * 0.78, drawSz, drawSz);
        ctx.restore();
        return;
      }
    } else if (kind === 'turret_head') {
      const spr = getWeaponSprite(evo ? 'wpn_turret_head_evo' : 'wpn_turret_head', o.assets);
      if (spr) {
        const drawSz = evo ? 54 : 50;
        const aim = o.aimAngle || 0;
        ctx.translate(x, y);
        ctx.rotate(aim);
        if (!evo && Math.cos(aim) < 0) ctx.scale(1, -1);
        ctx.drawImage(spr, -drawSz * 0.5, -drawSz * 0.5, drawSz, drawSz);
        ctx.restore();
        return;
      }
    } else if (kind === 'hive') {
      const spr = getWeaponSprite('wpn_hive_queen', o.assets);
      if (spr) {
        const bob = o.bob || 0;
        const drawSz = 62;
        drawSoftGlow(ctx, x, y + bob, 32, '#ffd858', 0.30 * alpha, 'lighter');
        ctx.translate(x, y + bob);
        ctx.rotate(Math.sin(t * 2.6) * 0.08);
        ctx.drawImage(spr, -drawSz * 0.5, -drawSz * 0.5, drawSz, drawSz);
        ctx.restore();
        return;
      }
    } else if (kind === 'turretBolt') {
      const spr = getWeaponSprite(evo ? 'wpn_turret_bolt_evo' : 'wpn_turret_bolt', o.assets);
      if (spr) {
        const drawSz = Math.max(32, (o.radius || 10) * (evo ? 3.1 : 2.9));
        drawSoftGlow(ctx, x, y, drawSz * 0.62, evo ? '#ffe678' : '#7ef5a8', 0.48 * alpha, 'lighter');
        ctx.translate(x, y);
        ctx.rotate(o.angle || 0);
        ctx.drawImage(spr, -drawSz * 0.5, -drawSz * 0.5, drawSz, drawSz);
        ctx.restore();
        return;
      }
    } else if (kind === 'fallen_crown' || kind === 'fallen_mallet' || kind === 'fallen_toque') {
      const spr = getWeaponSprite('prop_' + kind, o.assets);
      if (spr) {
        const drawSz = 44;
        // Soft shadow planted on the ground before rotation so it never spins with the tumbling prop!
        drawSoftGroundShadow(ctx, x, y + 10, 16, 6.5, 0.30 * alpha);
        ctx.translate(x, y);
        ctx.rotate(o.rot || 0);
        ctx.drawImage(spr, -drawSz * 0.5, -drawSz * 0.5, drawSz, drawSz);
        ctx.restore();
        return;
      }
    }

    if (kind === 'turret_base') {
      ctx.translate(x, y);
      // Ground shadow
      ctx.fillStyle = 'rgba(18, 22, 16, 0.34)';
      ctx.beginPath();
      ctx.ellipse(0, 6, evo ? 26 : 22, evo ? 10 : 8.5, 0, 0, TAU);
      ctx.fill();

      if (evo) {
        // Cytadela Gaju: ivory-marble & brushed gold arcane temple pedestal
        // Flanking golden filigree buttresses
        ctx.fillStyle = '#d9a432';
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-21, 3);
        ctx.lineTo(-16, -15);
        ctx.lineTo(16, -15);
        ctx.lineTo(21, 3);
        ctx.quadraticCurveTo(0, 10, -21, 3);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Marble fluted tower body
        const mg = ctx.createLinearGradient(-15, -24, 15, 4);
        mg.addColorStop(0, '#fffbf0');
        mg.addColorStop(0.55, '#e8e2d2');
        mg.addColorStop(1, '#bfb7a4');
        ctx.fillStyle = mg;
        ctx.beginPath();
        ctx.moveTo(-15, 2);
        ctx.lineTo(-12, -23);
        ctx.lineTo(12, -23);
        ctx.lineTo(15, 2);
        ctx.quadraticCurveTo(0, 8, -15, 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Glowing golden-emerald portal rune arch on front
        const rg = ctx.createRadialGradient(0, -10, 1, 0, -10, 10);
        rg.addColorStop(0, '#f4fff2');
        rg.addColorStop(0.5, '#5ef5a8');
        rg.addColorStop(1, '#1e8a5e');
        ctx.fillStyle = rg;
        ctx.strokeStyle = '#c48d1e';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(-5.5, 1);
        ctx.lineTo(-5.5, -10);
        ctx.arc(0, -10, 5.5, Math.PI, 0);
        ctx.lineTo(5.5, 1);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Golden capital crown rim on top of pedestal
        ctx.fillStyle = '#ffd558';
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(0, -23, 15, 5.5, 0, 0, TAU);
        ctx.fill();
        ctx.stroke();
        // Tiny emerald leaves peeking at base
        ctx.fillStyle = '#4ec46a';
        ctx.beginPath();
        ctx.ellipse(-16, 4, 5.5, 3, -0.35, 0, TAU);
        ctx.ellipse(16, 4, 5.5, 3, 0.35, 0, TAU);
        ctx.fill();
        ctx.stroke();
      } else {
        // Leśna Wieżyczka: chunky hand-painted mossy oak stump + forest runestone base
        // Gnarled roots clutching the ground
        ctx.fillStyle = '#6c4223';
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-19, 4);
        ctx.quadraticCurveTo(-15, -4, -12, -16);
        ctx.lineTo(12, -16);
        ctx.quadraticCurveTo(15, -4, 19, 4);
        ctx.quadraticCurveTo(8, 9, 0, 7);
        ctx.quadraticCurveTo(-8, 9, -19, 4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Warm bark tower trunk with wood grain
        const wg = ctx.createLinearGradient(-13, -20, 13, 2);
        wg.addColorStop(0, '#a66d3b');
        wg.addColorStop(0.55, '#824f27');
        wg.addColorStop(1, '#593317');
        ctx.fillStyle = wg;
        ctx.beginPath();
        ctx.moveTo(-13, 1);
        ctx.lineTo(-10.5, -20);
        ctx.lineTo(10.5, -20);
        ctx.lineTo(13, 1);
        ctx.quadraticCurveTo(0, 6, -13, 1);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Glowing carved emerald forest rune in center of trunk
        ctx.strokeStyle = '#7dffb2';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(0, -15);
        ctx.lineTo(-4.5, -8.5);
        ctx.lineTo(0, -2.5);
        ctx.lineTo(4.5, -8.5);
        ctx.closePath();
        ctx.stroke();
        ctx.fillStyle = '#d4ffe6';
        ctx.beginPath();
        ctx.arc(0, -8.5, 2.2, 0, TAU);
        ctx.fill();

        // Lush moss cap + tiny oak leaves at top collar
        ctx.fillStyle = '#4ea848';
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(0, -20, 13, 5.2, 0, 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#7ad45c';
        ctx.beginPath();
        ctx.arc(-6, -21, 3.8, 0, TAU);
        ctx.arc(5, -20.5, 3.4, 0, TAU);
        ctx.fill();
      }
    } else if (kind === 'turret_head') {
      ctx.translate(x, y);
      ctx.rotate(o.aimAngle || 0);
      if (evo) {
        // Cytadela Gaju: ornate gold triple-prong crystal emitter pointing +X
        // Glowing emerald-gold faceted prism barrel
        const cg = ctx.createLinearGradient(-8, -8, 22, 8);
        cg.addColorStop(0, '#5ef5a8');
        cg.addColorStop(0.55, '#fff394');
        cg.addColorStop(1, '#ffffff');
        ctx.fillStyle = cg;
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-7, -7);
        ctx.lineTo(10, -8);
        ctx.lineTo(23, 0);
        ctx.lineTo(10, 8);
        ctx.lineTo(-7, 7);
        ctx.lineTo(-12, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Twin golden side prongs + central ruby socket
        ctx.fillStyle = '#f2c144';
        ctx.beginPath();
        ctx.moveTo(-4, -11);
        ctx.lineTo(14, -10);
        ctx.lineTo(10, -5);
        ctx.lineTo(-6, -5);
        ctx.closePath();
        ctx.moveTo(-4, 11);
        ctx.lineTo(14, 10);
        ctx.lineTo(10, 5);
        ctx.lineTo(-6, 5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#e83456';
        ctx.beginPath();
        ctx.arc(-2, 0, 4.2, 0, TAU);
        ctx.fill();
        ctx.stroke();
      } else {
        // Leśna Wieżyczka: brass-bound emerald crystal turret head pointing +X
        const cg = ctx.createLinearGradient(-8, -6, 20, 6);
        cg.addColorStop(0, '#2ea868');
        cg.addColorStop(0.55, '#68f29e');
        cg.addColorStop(1, '#e6fff0');
        ctx.fillStyle = cg;
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-6, -6.5);
        ctx.lineTo(8, -6.5);
        ctx.lineTo(19.5, 0);
        ctx.lineTo(8, 6.5);
        ctx.lineTo(-6, 6.5);
        ctx.lineTo(-10, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Wooden/brass mounting band
        ctx.fillStyle = '#d99e3b';
        ctx.fillRect(-5, -8, 6, 16);
        ctx.strokeRect(-5, -8, 6, 16);

        // Specular crystal gleam
        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.beginPath();
        ctx.moveTo(4, -3.5);
        ctx.lineTo(13, -0.8);
        ctx.lineTo(4, 0.5);
        ctx.closePath();
        ctx.fill();
      }
    } else if (kind === 'turret') {
      const aim = o.aimAngle || 0;
      const recoil = o.recoil || 0;
      const boosted = Boolean(o.boosted);
      const lifeFrac = o.lifeFrac !== undefined ? clamp(o.lifeFrac, 0, 1) : 1;

      // Subtle guard aura ring on ground (warm gold when fox boosts Grove Citadel!)
      ctx.save();
      ctx.translate(x, y + 3);
      ctx.scale(1, 0.45);
      ctx.strokeStyle = boosted
        ? `rgba(255, 224, 96, ${(0.55 + 0.25 * Math.sin(t * 7)).toFixed(3)})`
        : (evo ? 'rgba(130, 245, 195, 0.36)' : 'rgba(120, 228, 148, 0.28)');
      ctx.lineWidth = boosted ? 3.2 : 2.0;
      ctx.setLineDash([7, 7]);
      ctx.beginPath();
      ctx.arc(0, 0, evo ? 42 : 34, t * 0.6, t * 0.6 + TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      const hasSpr = Boolean(getWeaponSprite(evo ? 'wpn_turret_base_evo' : 'wpn_turret_base', o.assets));
      drawSummonObject(ctx, 'turret_base', x, y, { evolved: evo, time: t, assets: o.assets });
      const rx = -Math.cos(aim) * recoil * 5.5;
      const ry = -Math.sin(aim) * recoil * 5.5;
      const bob = Math.sin(t * 4.2 + x * 0.03) * 1.6;
      const headOffY = hasSpr ? (evo ? 34 : 29) : 23;
      drawSummonObject(ctx, 'turret_head', x + rx, y - headOffY + bob + ry, { aimAngle: aim, evolved: evo, time: t, assets: o.assets });

      // Compact lifespan progress bar below base
      const bw = 28;
      ctx.fillStyle = 'rgba(18, 22, 18, 0.68)';
      ctx.fillRect(x - bw * 0.5, y + 11, bw, 4);
      ctx.fillStyle = boosted ? '#ffe466' : (evo ? '#6ef5c8' : '#7ae884');
      ctx.fillRect(x - bw * 0.5 + 1, y + 12, Math.max(0, (bw - 2) * lifeFrac), 2);
    } else if (kind === 'hive') {
      const bob = o.bob || 0;
      const wingFlap = Math.sin(t * 18) * 0.28;
      ctx.translate(x, y + bob);

      // Cute fluttering translucent fairy wings on left & right of Royal Beehive
      ctx.save();
      ctx.fillStyle = 'rgba(232, 250, 255, 0.78)';
      ctx.strokeStyle = '#5c7c94';
      ctx.lineWidth = 1.6;
      ctx.save();
      ctx.translate(-14, -4);
      ctx.rotate(-0.35 + wingFlap);
      ctx.beginPath();
      ctx.ellipse(-6, -2, 8.5, 4.6, -0.25, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      ctx.save();
      ctx.translate(14, -4);
      ctx.rotate(0.35 - wingFlap);
      ctx.beginPath();
      ctx.ellipse(6, -2, 8.5, 4.6, 0.25, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      ctx.restore();

      // Stacked plump golden honey-straw beehive coils (dark-inked Ghibli style!)
      const coils = [
        { y: 11, rx: 11.5, ry: 4.5, c1: '#f2b830', c2: '#bf7914' },
        { y: 5, rx: 14.8, ry: 5.2, c1: '#ffd24c', c2: '#d48d1e' },
        { y: -1.5, rx: 14.0, ry: 5.0, c1: '#ffe066', c2: '#e09a24' },
        { y: -7.5, rx: 10.6, ry: 4.4, c1: '#ffea80', c2: '#e6a82c' }
      ];
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.4;
      for (let i = 0; i < coils.length; i++) {
        const c = coils[i];
        const cg = ctx.createLinearGradient(-c.rx, c.y - c.ry, c.rx, c.y + c.ry);
        cg.addColorStop(0, c.c1);
        cg.addColorStop(1, c.c2);
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.ellipse(0, c.y, c.rx, c.ry, 0, 0, TAU);
        ctx.fill();
        ctx.stroke();
      }

      // Cozy dark arch doorway + glossy honey drip!
      ctx.fillStyle = '#381e0e';
      ctx.beginPath();
      ctx.arc(0, 5.5, 4.4, Math.PI, 0);
      ctx.lineTo(4.4, 11);
      ctx.lineTo(-4.4, 11);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Glossy amber honey drop oozing from rim
      ctx.fillStyle = '#ffbe2e';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(6, 7);
      ctx.quadraticCurveTo(9, 12, 6, 15.5);
      ctx.quadraticCurveTo(3, 12, 6, 7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Tiny Royal Golden Crown with Ruby perched on top of the Beehive!
      ctx.fillStyle = '#ffd54a';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(-7.5, -11);
      ctx.lineTo(-9, -19.5);
      ctx.lineTo(-3.5, -15.5);
      ctx.lineTo(0, -21.5);
      ctx.lineTo(3.5, -15.5);
      ctx.lineTo(9, -19.5);
      ctx.lineTo(7.5, -11);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e8294a';
      ctx.beginPath();
      ctx.arc(0, -14.5, 2.2, 0, TAU);
      ctx.fill();
    } else if (kind === 'turretBolt') {
      const s = Math.max(0.85, (o.radius || 10) / 10);
      ctx.translate(x, y);
      ctx.rotate(o.angle || 0);
      ctx.scale(s, s);

      // Crystal dart body pointing +X
      const bg = ctx.createLinearGradient(-12, 0, 14, 0);
      if (evo) {
        bg.addColorStop(0, '#5ef5a8');
        bg.addColorStop(0.55, '#ffe86b');
        bg.addColorStop(1, '#ffffff');
      } else {
        bg.addColorStop(0, '#28a862');
        bg.addColorStop(0.55, '#7affb0');
        bg.addColorStop(1, '#f0fff6');
      }
      ctx.fillStyle = bg;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(-2, -6.2);
      ctx.lineTo(-10, -2.2);
      ctx.lineTo(-6, 0);
      ctx.lineTo(-10, 2.2);
      ctx.lineTo(-2, 6.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // White-hot faceted core
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(9, 0);
      ctx.lineTo(-1, -2.4);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-1, 2.4);
      ctx.closePath();
      ctx.fill();
    } else if (kind === 'harpNote') {
      const so = typeof getSpellOpacity === 'function' ? getSpellOpacity() : 1;
      ctx.globalAlpha *= so;
      const trail = o.trail || [];
      const col = evo
        ? (o.colorIdx === 1 ? '#7ef4ff' : o.colorIdx === 2 ? '#e6a2ff' : '#ffe878')
        : (o.colorIdx === 1 ? '#fff4b0' : '#ffd858');

      // Flowing golden/astral musical stave ribbon behind note
      if (trail.length >= 2) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = col;
        ctx.lineWidth = evo ? 4.2 : 3.2;
        ctx.beginPath();
        ctx.moveTo(trail[0].x, trail[0].y);
        for (let k = 1; k < trail.length; k++) ctx.lineTo(trail[k].x, trail[k].y);
        ctx.lineTo(x, y);
        ctx.stroke();
        ctx.restore();
      }

      drawSoftGlow(ctx, x, y, evo ? 28 : 22, col, 0.56, 'lighter');
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.sin(t * 7 + (o.colorIdx || 0) * 1.5) * 0.2);
      ctx.font = `700 ${evo ? 28 : 24}px Georgia, "Times New Roman", serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = ink;
      const glyph = o.noteType ? '♫' : '♪';
      ctx.strokeText(glyph, 0, 0);
      ctx.fillStyle = col;
      ctx.fillText(glyph, 0, 0);
      ctx.restore();
    } else if (kind === 'harpEmblem') {
      const so = typeof getSpellOpacity === 'function' ? getSpellOpacity() : 1;
      ctx.globalAlpha *= so;
      ctx.translate(x, y);
      drawSoftGlow(ctx, 0, 0, evo ? 46 : 36, evo ? '#c894ff' : '#ffe066', 0.48, 'lighter');
      // Golden fairy harp frame + vibrating strings
      ctx.strokeStyle = evo ? '#e6c2ff' : '#ffe478';
      ctx.lineWidth = 3.0;
      ctx.beginPath();
      ctx.moveTo(-12, 16);
      ctx.lineTo(-12, -16);
      ctx.bezierCurveTo(-2, -22, 14, -14, 15, -2);
      ctx.bezierCurveTo(16, 10, 4, 18, -12, 16);
      ctx.stroke();
      ctx.lineWidth = 1.4;
      for (let s = 0; s < 5; s++) {
        const sx = -8 + s * 4.5;
        const vib = Math.sin(t * 48 + s * 1.5) * 2.2;
        ctx.beginPath();
        ctx.moveTo(sx, -13 + s * 1.4);
        ctx.quadraticCurveTo(sx + vib, 0, sx, 14 - s * 1.2);
        ctx.stroke();
      }
    } else if (kind === 'broken_heart') {
      ctx.translate(x, y);
      const s = o.scale || 1;
      ctx.scale(s, s);
      // Left cracked half of ruby heart
      ctx.fillStyle = '#e83856';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.4;
      ctx.save();
      ctx.translate(-2.2, 0);
      ctx.rotate(-0.14);
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.bezierCurveTo(-5, -14, -15, -10, -14, -1);
      ctx.bezierCurveTo(-13, 6, -4, 11, 0, 14);
      ctx.lineTo(-2, 7);
      ctx.lineTo(2, 2);
      ctx.lineTo(-2, -3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      // Right cracked half of ruby heart
      ctx.save();
      ctx.translate(2.2, 0);
      ctx.rotate(0.14);
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.bezierCurveTo(5, -14, 15, -10, 14, -1);
      ctx.bezierCurveTo(13, 6, 4, 11, 0, 14);
      ctx.lineTo(1, 7);
      ctx.lineTo(-2, 2);
      ctx.lineTo(2, -3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (kind === 'fallen_crown') {
      ctx.translate(x, y);
      ctx.rotate(o.rot || 0);
      // Ground shadow
      ctx.fillStyle = 'rgba(20, 14, 8, 0.28)';
      ctx.beginPath();
      ctx.ellipse(0, 7, 13, 4.5, 0, 0, TAU);
      ctx.fill();
      // Royal golden crown rolled off beside Royal Fox!
      ctx.fillStyle = '#ffd54a';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-10, 4);
      ctx.lineTo(-12, -8);
      ctx.lineTo(-5, -2);
      ctx.lineTo(0, -11);
      ctx.lineTo(5, -2);
      ctx.lineTo(12, -8);
      ctx.lineTo(10, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e8294a';
      ctx.beginPath();
      ctx.arc(0, -1, 2.6, 0, TAU);
      ctx.fill();
    } else if (kind === 'fallen_mallet') {
      ctx.translate(x, y);
      ctx.rotate(o.rot || 0);
      // Ground shadow
      ctx.fillStyle = 'rgba(20, 14, 8, 0.28)';
      ctx.beginPath();
      ctx.ellipse(0, 8, 15, 4.5, 0, 0, TAU);
      ctx.fill();
      // Wooden carpenter handle
      ctx.fillStyle = '#b87a42';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.roundRect(-14, -2.5, 16, 5, 2.5);
      ctx.fill();
      ctx.stroke();
      // Chunky oak mallet head
      ctx.fillStyle = '#d49a5a';
      ctx.beginPath();
      ctx.roundRect(0, -9, 12, 18, 3.5);
      ctx.fill();
      ctx.stroke();
      // Glowing emerald crystal embedded on top of mallet
      ctx.fillStyle = '#6cf7b0';
      ctx.beginPath();
      ctx.moveTo(6, -15);
      ctx.lineTo(11, -9);
      ctx.lineTo(6, -5);
      ctx.lineTo(1, -9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (kind === 'fallen_toque') {
      ctx.translate(x, y);
      ctx.rotate(o.rot || 0);
      // Ground shadow
      ctx.fillStyle = 'rgba(20, 14, 8, 0.26)';
      ctx.beginPath();
      ctx.ellipse(0, 8, 14, 4.5, 0, 0, TAU);
      ctx.fill();
      // Fluffy white chef toque puff
      ctx.fillStyle = '#fffdf7';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.arc(-6, -5, 6.5, 0, TAU);
      ctx.arc(6, -5, 6.5, 0, TAU);
      ctx.arc(0, -9, 7.5, 0, TAU);
      ctx.fill();
      ctx.stroke();
      // Toque headband + crimson chef stripe
      ctx.fillStyle = '#f2ede2';
      ctx.beginPath();
      ctx.roundRect(-9.5, -2, 19, 8.5, 2.5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#d94436';
      ctx.fillRect(-8.5, 3, 17, 2.5);
    }

    ctx.restore();
  }

  function drawSynergyNova(ctx, x, y, radius, progress, color, time) {
    const prev = beginSpellOpacity(ctx);
    const p = clamp(progress || 0, 0, 1);
    const inv = 1 - p;
    const r = Math.max(8, (radius || 96) * (0.25 + 0.75 * p));
    const col = color || '#ffe28c';

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    drawSoftGlow(ctx, x, y, r * 1.35, col, inv * 0.56, 'lighter');
    ctx.strokeStyle = col;
    ctx.lineWidth = Math.max(2, 9 * inv);
    ctx.globalAlpha = inv * 0.88 * state.activeSpellAlpha;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.stroke();

    drawStarPath(ctx, x, y, r * 0.72, r * 0.28, 6, (time || 0) * 2.5 + p * 2);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(1, 3 * inv);
    ctx.globalAlpha = inv * 0.65 * state.activeSpellAlpha;
    ctx.stroke();
    ctx.restore();
    endSpellOpacity(ctx, prev);
  }

  // ---------------------------------------------------------------------------
  // Public API Export (38 methods)
  // ---------------------------------------------------------------------------
  global.LisekVFX = {
    init,
    resize,
    setAssets,
    setSpellOpacity,
    getSpellOpacity,
    setFxDim,
    drawMeadow,
    evalBiomeArchitecture,
    drawBiomeArchitecture,
    collectBiomeGroundItems,
    collectBiomeYItems,
    drawBiomeYItem,
    getBiomeLayoutApi,
    getInternalRenderHelpers,
    drawSpriteEntity,
    drawProp,
    drawSpellFirefly,
    drawSpellBoomerang,
    drawSpellStarfallTelegraph,
    drawSpellStarfallImpact,
    drawSpellDewNova,
    drawSpellLightning,
    drawSpellAcorn,
    drawBossTelegraph,
    drawPickup,
    drawLightingAndAtmosphere,
    drawSpellLantern,
    drawSpellFirePool,
    drawSpellCrescent,
    drawSpellHarpWave,
    drawSpellBee,
    drawSpellComet,
    drawSpellPrism,
    drawMeleeSlash,
    drawJokeObject,
    drawSummonObject,
    drawSynergyNova,
    drawEvolutionAura,
    drawShrineCircle,
    drawEnemyProjectile,
    drawPhoenixRevive,
    drawPawprint,
    drawCoverBlockSpark,
    drawUltimate,
    drawWaterRipple
  };
})(typeof window !== 'undefined' ? window : globalThis);
