/**
 * Lisek na Zaczarowanej Polanie — Kroniki Gwiazd
 * Główny silnik rozgrywki roguelike 60 FPS (window.LisekGame).
 * Czysty ES6 JS, ZERO zewnętrznych zależności.
 * Współpracuje 1:1 z window.LisekData, window.LisekVFX, window.LisekAudio oraz lisek_polana.html.
 */
(function (global) {
  'use strict';

  const TAU = Math.PI * 2;
  const CHUNK_SIZE = 440;
  const MAX_WEAPONS = 6;
  const MAX_PASSIVES = 6;
  const MAX_ENEMIES = 165;
  const MAX_PICKUPS = 320;
  const MAX_PARTICLES = 260;
  const MAX_FLOAT_TEXTS = 40;

  // --- BALANS SIŁY BOHATERA (stroić tutaj) ---
  const AREA_SOFT_CAP = 1.2;       // do tej wartości zasięg rośnie normalnie
  const AREA_OVERFLOW = 0.25;      // powyżej liczy się tylko 25% przyrostu
  const COOLDOWN_FLOOR = 0.45;     // było 0.32
  const MOB_HP_BOOST = 0.9;        // dodatkowe HP zwykłych wrogów w drugiej części wyprawy (+90%)
  const MOB_HP_BOOST_FROM = 0.25;  // początek narastania (ułamek czasu wyprawy)
  const MOB_HP_BOOST_TO = 0.65;    // od tego momentu pełna wartość
  // Krainy I i II: mocniej i wcześniej (ok. 2.–5. minuty)
  // Tempo progresji bohatera (stroić tutaj)
  const EVO_FIRST_AT = 210;        // pierwsza ewolucja najwcześniej w 3:30
  const EVO_EVERY = 90;            // kolejna co 1:30 (5:00, 6:30, 8:00, 9:30)
  const MIDBOSS_HP_BOOST = 2.2;    // HP bossów (poza finałowym) w krainach I i II
  const EARLY_HP_BOOST = 1.6;      // +160% HP zwykłych wrogów
  const EARLY_FROM = 0.15;
  const EARLY_TO = 0.40;
  const EARLY_ELITE_HP = 2.0;      // elity dodatkowo x2
  const EARLY_DMG_BOOST = 0.35;    // +35% obrażeń wrogów

  /* ==========================================================================
     NARZĘDZIA MATEMATYCZNE I DETERMINISTYCZNY HASH ŚWIATA
  ========================================================================== */

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function randRange(a, b) {
    return a + Math.random() * (b - a);
  }

  function randInt(a, b) {
    return Math.floor(randRange(a, b + 1));
  }

  function distSq(x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    return dx * dx + dy * dy;
  }

  function hash2(ix, iy) {
    let h = (ix * 374761393 + iy * 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function fitSpriteSize(img, targetMax) {
    if (img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
      const ratio = img.naturalWidth / img.naturalHeight;
      if (ratio >= 1) {
        return { w: targetMax, h: targetMax / ratio };
      }
      return { w: targetMax * ratio, h: targetMax };
    }
    return { w: targetMax, h: targetMax };
  }

  function getData() {
    return global.LisekData || (typeof window !== 'undefined' ? window.LisekData : null);
  }

  function getVFX() {
    return global.LisekVFX || (typeof window !== 'undefined' ? window.LisekVFX : null);
  }

  function getAudio() {
    return global.LisekAudio || (typeof window !== 'undefined' ? window.LisekAudio : null);
  }

  const _i18nModule = (typeof require === 'function' ? (() => {
    try { return require('./lisek_i18n.js'); } catch (_) { return null; }
  })() : null);

  function getI18n() {
    return (typeof window !== 'undefined' && window.LisekI18n) ||
      (global && global.LisekI18n) ||
      _i18nModule ||
      null;
  }

  function getActiveLang() {
    const i18n = getI18n();
    if (i18n && typeof i18n.getLang === 'function') return i18n.getLang();
    return 'pl';
  }

  function _tr(pl, en, vars) {
    const i18n = getI18n();
    if (i18n && typeof i18n.fmt === 'function') {
      return vars ? i18n.fmt(pl, en, vars) : i18n.pick(pl, en);
    }
    const base = (i18n && typeof i18n.isEn === 'function' && i18n.isEn() && en !== undefined && en !== null) ? en : pl;
    if (!vars || typeof base !== 'string') return base;
    return base.replace(/\{([a-zA-Z0-9_]+)\}/g, (m, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : m));
  }

  function safeAudio(fnName, ...args) {
    const audio = getAudio();
    if (audio && typeof audio[fnName] === 'function') {
      try {
        audio[fnName](...args);
      } catch (_) {}
    }
  }

  function nowSec() {
    if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
      return performance.now() / 1000;
    }
    return Date.now() / 1000;
  }

  /* ==========================================================================
     KLASA SILNIKA ROZGRYWKI
  ========================================================================== */

  const COVER_PROP_RADII = {
    tree: 32,
    runestone: 28,
    autumn_tree: 33,
    autumn_shrine: 28,
    crystal_cluster: 31,
    crystal_stalagmite: 27,
    frost_pine: 30,
    frost_crystal: 29
  };

  const GROUND_PROP_TYPES = new Set(['pond', 'crystal_pool', 'frost_pond', 'sky_pool']);

  // Fizyczne kolizje przeszkód (elipsy dokładnie u podstawy pnia / brzegu jeziora — zero blokowania na liściach!)
  const PROP_COLLIDERS = {
    pond:               { rx: 74, ry: 44, oy: -2, kind: 'water' },
    crystal_pool:       { rx: 70, ry: 42, oy: -4, kind: 'water' },
    frost_pond:         { rx: 72, ry: 38, oy: -4, kind: 'water' },
    sky_pool:           { rx: 70, ry: 40, oy: -4, kind: 'water' },
    tree:               { rx: 28, ry: 17, oy: -8, kind: 'solid' },
    autumn_tree:        { rx: 28, ry: 17, oy: -8, kind: 'solid' },
    frost_pine:         { rx: 24, ry: 15, oy: -8, kind: 'solid' },
    sky_tree:           { rx: 28, ry: 17, oy: -8, kind: 'solid' },
    sky_pillar:         { rx: 24, ry: 15, oy: -6, kind: 'solid' },
    lantern_stump:      { rx: 26, ry: 16, oy: -6, kind: 'solid' },
    autumn_stump:       { rx: 28, ry: 16, oy: -6, kind: 'solid' },
    runestone:          { rx: 25, ry: 15, oy: -6, kind: 'solid' },
    autumn_shrine:      { rx: 26, ry: 16, oy: -6, kind: 'solid' },
    crystal_cluster:    { rx: 31, ry: 19, oy: -8, kind: 'solid' },
    crystal_stalagmite: { rx: 24, ry: 15, oy: -6, kind: 'solid' },
    frost_crystal:      { rx: 28, ry: 17, oy: -7, kind: 'solid' },
    frost_lantern:      { rx: 20, ry: 13, oy: -5, kind: 'solid' }
  };

  // Minimalny odstęp między rekwizytami na mapie (zapobiega przenikaniu drzew z jeziorami i sobą nawzajem!)
  const PROP_CLEARANCE = {
    pond: 114,
    crystal_pool: 112,
    frost_pond: 112,
    sky_pool: 110,
    tree: 90,
    autumn_tree: 90,
    frost_pine: 80,
    sky_tree: 88,
    sky_pillar: 64,
    sky_blossoms: 46,
    crystal_cluster: 68,
    frost_crystal: 66,
    crystal_stalagmite: 62,
    runestone: 62,
    autumn_shrine: 62,
    lantern_stump: 60,
    autumn_stump: 62,
    frost_lantern: 58,
    mushrooms: 48,
    autumn_mushrooms: 48,
    crystal_mushrooms: 50,
    fern: 44
  };

  const TALL_TREE_TYPES = new Set(['tree', 'autumn_tree', 'frost_pine', 'sky_tree']);
  const FLYING_ENEMY_IDS = new Set([
    'moth', 'bat', 'lantern', 'wasp', 'crow', 'pumpkin', 'crystal_wisp', 'ice_spirit',
    'sky_seraph', 'sun_construct',
    'moon_owl', 'crystal_dragon', 'aurora_queen', 'astral_phoenix'
  ]);

  const MERCHANT_GREETINGS = [
    '„Witaj, dzielny wędrowcze! Stary Borsuk Zielarz ma świeże zioła z porannej rosy — wybieraj śmiało!”',
    '„Zajrzyj do mego plecaka! Za garść Gwiezdnego Pyłu podratuję zdrowie i moc!”',
    '„Stary Borsuk Zielarz do usług! Mam rzadkie zwoje, magnesy i nawet Przeklętą Fiolkę…”'
  ];

  const MERCHANT_GREETINGS_BY_HERO = {
    badger: [
      '„Wnusiu! Ależ od Ciebie pachnie ciepłymi naleśnikami! Dziadek przygotował dla Ciebie najlepsze zioła i eliksiry!”',
      '„O, mój kochany Wnusiu! Pamiętasz przepis babci na napar z porannej rosy? Wybieraj, co tylko chcesz!”'
    ],
    star: [
      '„Witaj, mały Lisku! Świeże zioła z porannej rosy i gwiazdkowe napary — w sam raz przed kolejną falą!”',
      '„Ach, Lisku Gwiazdkowy! Twój kapelusz aż błyszczy — zajrzyj do kramu Starego Zielarza!”'
    ],
    lynx: [
      '„Cześć, zwinny Rysiu! Ciche łapki i ostre pazurki — mam ziołowe mikstury, które dodadzą Ci jeszcze więcej wigoru!”',
      '„Bursztynowy szalik pięknie pasuje do jesieni, Rysiu! Wybierz sobie coś dobrego z mego plecaka.”'
    ],
    bear: [
      '„Dzień dobry, dzielny Misiu! Rozgrzewający napar z leśnych jagód na mroźne futro? Stary Zielarz zawsze pomoże!”',
      '„Witaj, puchaty Misiu! Z taką siłą i moim eliksirem żadna fala cieni Ci nie straszna!”'
    ],
    raccoon: [
      '„Oho, kolega po fachu! Witaj, Szopie Alchemiku — zajrzyj, jakich rzadkich ziół i fiolek dziś nazbierałem!”',
      '„Hej, Szopie! Twoje płonące lampiony ogrzały mi herbatkę — w zamian wybierz coś wyjątkowego z kramu!”'
    ],
    hare: [
      '„Kogo moje stare oczy widzą — szybki Zając Księżycowy! Zatrzymaj się na chwilkę, mam skarby pod pelerynkę!”',
      '„Witaj, skoczny Zajączku! Srebrne sierpy pięknie lśnią — dobierz do nich magiczny zwój lub eliksir!”'
    ],
    beaver: [
      '„Witaj, mistrzu Bobrze! Słyszałem stukot Twojego młotka aż w lesie — weź ziołowy napar na siły przy budowie wieżyczek!”',
      '„Cześć, pracowity Bobrze! Dla takiego inżyniera Stary Borsuk Zielarz zawsze trzyma najlepsze skarby!”'
    ]
  };

  function pickMerchantGreeting(foxId) {
    const i18n = getI18n();
    if (i18n && typeof i18n.getMerchantGreetings === 'function') {
      const locList = i18n.getMerchantGreetings(foxId);
      if (Array.isArray(locList) && locList.length > 0) {
        return locList[randInt(0, locList.length - 1)];
      }
    }
    const list = (foxId && MERCHANT_GREETINGS_BY_HERO[foxId]) || MERCHANT_GREETINGS;
    return list[randInt(0, list.length - 1)];
  }

  function isReducedFx() {
    return typeof window !== 'undefined' && Boolean(window.__LISEK_REDUCED_FX__);
  }

  class LisekGameEngine {
    constructor() {
      this.canvas = null;
      this.ctx = null;
      this.callbacks = {};
      this.viewW = 1280;
      this.viewH = 720;
      this.dpr = 1;

      this.headless = false;
      this.customMetaStore = null;
      this.botInput = { moveX: 0, moveY: 0, wantDash: false, wantUlt: false };

      this.assets = {};
      this.assetsLoaded = 0;
      this.assetsTotal = 0;

      // Stan pętli i wejścia
      this.rafId = null;
      this.lastFrameTime = 0;
      this.time = 0;
      this.initialized = false;
      this.keys = Object.create(null);

      // Stan Gamepad API (wykrywanie zbocza narastającego przycisków)
      this._gpPrev = { dash: false, ult: false, pause: false };
      this._gpAxis = { x: 0, y: 0 };

      // Wirtualny joystick (mysz/dotyk)
      this.pointer = {
        active: false,
        id: null,
        originX: 0,
        originY: 0,
        curX: 0,
        curY: 0,
        dx: 0,
        dy: 0
      };

      // Cache chunków rekwizytów polany
      this.chunkCache = new Map();
      this.chunkBiome = 'meadow';

      // Stan rundy i pamięć sesji
      this.modeState = 'hub'; // 'hub' | 'playing' | 'paused' | 'levelup' | 'chest' | 'merchant' | 'pact' | 'victory' | 'gameover'
      this.run = null;
      this._sessionStorage = null;
      this.audio = getAudio();

      // Handlery zdarzeń (aby nie podpinać wielokrotnie)
      this._boundResize = () => this._handleResize();
      this._boundKeyDown = (e) => this._handleKeyDown(e);
      this._boundKeyUp = (e) => this._handleKeyUp(e);
      this._boundBlur = () => {
        this.keys = Object.create(null);
        this._resetPointer();
        if (this.run && this._isSaveableState()) {
          this.saveSessionSnapshot();
        }
      };
      this._boundVisibility = () => {
        if (typeof document !== 'undefined' && document.hidden) {
          this.keys = Object.create(null);
          this._resetPointer();
          if (this.run && this.modeState === 'playing') {
            this.setPaused(true);
          } else if (this.run && this._isSaveableState()) {
            this.saveSessionSnapshot();
          }
        }
      };
      this._boundPageHide = () => {
        if (this.run && this._isSaveableState()) {
          this.saveSessionSnapshot();
        }
      };
      this._boundPointerDown = (e) => this._handlePointerDown(e);
      this._boundPointerMove = (e) => this._handlePointerMove(e);
      this._boundPointerUp = (e) => this._handlePointerUp(e);
      this._boundContextMenu = (e) => this._handleContextMenu(e);
      this._boundLoop = (ts) => this._loop(ts);
    }

    _getMetaStore() {
      if (this.customMetaStore) return this.customMetaStore;
      const data = getData();
      return data ? data.MetaStore : null;
    }

    _getSessionStorage() {
      if (this._sessionStorage) return this._sessionStorage;
      if (this.headless) return null;
      try {
        if (typeof localStorage !== 'undefined') return localStorage;
      } catch (_) {}
      return null;
    }

    setSessionStorage(storage) {
      this._sessionStorage = storage || null;
    }

    _isSaveableState() {
      if (this.run && this.run.dyingAnim) return false;
      return this.modeState === 'playing' ||
        this.modeState === 'paused' ||
        this.modeState === 'levelup' ||
        this.modeState === 'chest' ||
        this.modeState === 'merchant' ||
        this.modeState === 'pact';
    }

    _audio(fnName, ...args) {
      if (this.headless) return;
      safeAudio(fnName, ...args);
    }

    _pushBanner(text, dur = 3.2, opts = null) {
      const r = this.run;
      if (!r || !text) return;
      const o = opts || {};
      const d = Math.max(0.6, Number(dur) || 3.2);
      if (!Array.isArray(r.bannerQueue)) r.bannerQueue = [];
      if (o.urgent) {
        r.bannerText = text;
        r.bannerTimer = d;
        return;
      }
      if (r.bannerTimer > 0 && r.bannerText === text) return;
      if (r.bannerQueue.length > 0 && r.bannerQueue[r.bannerQueue.length - 1].text === text) return;
      if (r.bannerTimer > 0 && r.bannerText) {
        if (r.bannerQueue.length < 6) {
          r.bannerQueue.push({ text, dur: d });
        }
      } else {
        r.bannerText = text;
        r.bannerTimer = d;
      }
    }

    /* ------------------------------------------------------------------------
       1. INICJALIZACJA, TRYB HEADLESS, ZASOBY I WEJŚCIE
    ------------------------------------------------------------------------ */

    init(canvas, callbacks) {
      this.headless = false;
      this.audio = getAudio();
      this.customMetaStore = null;
      this.canvas = canvas || null;
      this.callbacks = callbacks || {};
      this.glRenderer = null;
      this.ctx = null;
      this._frameLights = [];
      this._frameGroundProps = [];
      this._frameYSorted = [];

      const vfx = getVFX();
      if (vfx && typeof vfx.init === 'function') {
        try {
          vfx.init(this.viewW || 1280, this.viewH || 720);
        } catch (_) {}
      }

      const force2d = (typeof window !== 'undefined' && window.location && /renderer=2d/.test(window.location.search || ''));
      const webglMod = !force2d && (typeof window !== 'undefined' ? window.LisekWebGL : global.LisekWebGL);
      if (this.canvas && webglMod && typeof webglMod.createRenderer === 'function') {
        this.glRenderer = webglMod.createRenderer(this.canvas);
      }
      if (!this.glRenderer && this.canvas && typeof this.canvas.getContext === 'function') {
        this.ctx = this.canvas.getContext('2d');
      }

      this._loadAssets();
      this._handleResize();

      if (!this.initialized && typeof window !== 'undefined') {
        window.addEventListener('resize', this._boundResize);
        window.addEventListener('keydown', this._boundKeyDown);
        window.addEventListener('keyup', this._boundKeyUp);
        window.addEventListener('blur', this._boundBlur);
        window.addEventListener('pagehide', this._boundPageHide);
        window.addEventListener('beforeunload', this._boundPageHide);
        if (typeof document !== 'undefined') {
          document.addEventListener('visibilitychange', this._boundVisibility);
        }
        this.initialized = true;
      }

      if (this.canvas && typeof this.canvas.addEventListener === 'function') {
        this.canvas.removeEventListener('pointerdown', this._boundPointerDown);
        this.canvas.addEventListener('pointerdown', this._boundPointerDown);
        this.canvas.removeEventListener('contextmenu', this._boundContextMenu);
        this.canvas.addEventListener('contextmenu', this._boundContextMenu);
        if (typeof window !== 'undefined') {
          window.removeEventListener('pointermove', this._boundPointerMove);
          window.removeEventListener('pointerup', this._boundPointerUp);
          window.removeEventListener('pointercancel', this._boundPointerUp);
          window.addEventListener('pointermove', this._boundPointerMove);
          window.addEventListener('pointerup', this._boundPointerUp);
          window.addEventListener('pointercancel', this._boundPointerUp);
        }
      }

      // Synchronizuj zapisany suwak przezroczystości zaklęć i tryb jakości grafiki
      const ms = this._getMetaStore();
      if (ms) {
        const savedSettings = ms.getState().settings || {};
        if (vfx && typeof vfx.setSpellOpacity === 'function' && typeof savedSettings.vfxOpacity === 'number') {
          vfx.setSpellOpacity(savedSettings.vfxOpacity);
        }
        if (this.glRenderer && typeof this.glRenderer.setQuality === 'function') {
          this.glRenderer.setQuality(savedSettings.graphicsQuality || 'ultra');
        }
      }

      this._startLoop();
      return true;
    }

    _isTallTree(type) {
      return TALL_TREE_TYPES.has(type);
    }

    getRendererInfo() {
      if (this.glRenderer && typeof this.glRenderer.getStats === 'function') {
        return this.glRenderer.getStats();
      }
      return { backend: this.headless ? 'headless' : 'canvas2d', drawCalls: 0, quads: 0 };
    }

    initHeadless(customMetaStore, callbacks) {
      this.headless = true;
      this.audio = null;
      this.canvas = null;
      this.ctx = null;
      this.customMetaStore = customMetaStore || null;
      this.callbacks = callbacks || {};
      this.viewW = 1280;
      this.viewH = 720;
      this.dpr = 1;
      this.time = 0;
      this.keys = Object.create(null);
      this.botInput = { moveX: 0, moveY: 0, wantDash: false, wantUlt: false };
      this._resetPointer();
      this.chunkCache.clear();
      this.modeState = 'hub';
      this.run = null;
      return true;
    }

    setBotInput(input) {
      const inp = input || {};
      const mx = Number(inp.moveX);
      const my = Number(inp.moveY);
      this.botInput.moveX = Number.isFinite(mx) ? clamp(mx, -1, 1) : 0;
      this.botInput.moveY = Number.isFinite(my) ? clamp(my, -1, 1) : 0;
      if (inp.wantDash !== undefined) this.botInput.wantDash = Boolean(inp.wantDash);
      if (inp.wantUlt !== undefined) this.botInput.wantUlt = Boolean(inp.wantUlt);
    }

    setVfxOpacity(v) {
      const val = clamp(Number.isFinite(Number(v)) ? Number(v) : 1.0, 0.3, 1.0);
      const vfx = getVFX();
      if (vfx && typeof vfx.setSpellOpacity === 'function') {
        vfx.setSpellOpacity(val);
      }
      const ms = this._getMetaStore();
      if (ms && typeof ms.setVfxOpacity === 'function') {
        return ms.setVfxOpacity(val);
      }
      return val;
    }

    getVfxOpacity() {
      const vfx = getVFX();
      if (vfx && typeof vfx.getSpellOpacity === 'function') {
        return vfx.getSpellOpacity();
      }
      const ms = this._getMetaStore();
      if (ms) {
        const s = ms.getState().settings;
        if (s && typeof s.vfxOpacity === 'number') return s.vfxOpacity;
      }
      return 1.0;
    }

    setGraphicsQuality(q) {
      const val = (q === 'low' || q === 'medium' || q === 'ultra') ? q : 'ultra';
      if (this.glRenderer && typeof this.glRenderer.setQuality === 'function') {
        this.glRenderer.setQuality(val);
      }
      const ms = this._getMetaStore();
      if (ms && typeof ms.setGraphicsQuality === 'function') {
        return ms.setGraphicsQuality(val);
      }
      return val;
    }

    getGraphicsQuality() {
      if (this.glRenderer && typeof this.glRenderer.getQuality === 'function') {
        return this.glRenderer.getQuality();
      }
      const ms = this._getMetaStore();
      if (ms) {
        const s = ms.getState().settings;
        if (s && (s.graphicsQuality === 'low' || s.graphicsQuality === 'medium' || s.graphicsQuality === 'ultra')) {
          return s.graphicsQuality;
        }
      }
      return 'ultra';
    }

    _loadAssets() {
      const data = getData();
      const paths = (data && data.ASSET_PATHS) || {};
      const entries = Object.entries(paths);
      this.assetsTotal = entries.length;
      this.assetsLoaded = 0;

      if (entries.length === 0) {
        this._emit('onAssetsProgress', 0, 0);
        return;
      }

      const hasImageCtor = typeof Image !== 'undefined';
      for (const [key, src] of entries) {
        if (this.assets[key] && this.assets[key].complete) {
          this.assetsLoaded++;
          continue;
        }
        if (!hasImageCtor) {
          this.assets[key] = { src, complete: false, naturalWidth: 0, naturalHeight: 0 };
          this.assetsLoaded++;
          continue;
        }
        const img = new Image();
        const done = () => {
          this.assetsLoaded = Math.min(this.assetsTotal, this.assetsLoaded + 1);
          this._emit('onAssetsProgress', this.assetsLoaded, this.assetsTotal);
        };
        img.onload = done;
        img.onerror = done;
        img.src = src;
        this.assets[key] = img;
      }

      const vfx = getVFX();
      if (vfx && typeof vfx.setAssets === 'function') {
        vfx.setAssets(this.assets);
      }

      this._emit('onAssetsProgress', this.assetsLoaded, this.assetsTotal);
    }

    _handleResize() {
      if (!this.canvas) return;
      const w = (typeof window !== 'undefined' && window.innerWidth) || this.canvas.width || 1280;
      const h = (typeof window !== 'undefined' && window.innerHeight) || this.canvas.height || 720;
      const rawDpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
      this.dpr = clamp(rawDpr, 1, this.dprCap || 2);
      this.viewW = Math.max(320, Math.round(w));
      this.viewH = Math.max(240, Math.round(h));

      this.canvas.width = Math.round(this.viewW * this.dpr);
      this.canvas.height = Math.round(this.viewH * this.dpr);
      if (this.canvas.style) {
        this.canvas.style.width = `${this.viewW}px`;
        this.canvas.style.height = `${this.viewH}px`;
      }

      const vfx = getVFX();
      if (vfx && typeof vfx.resize === 'function') {
        try {
          vfx.resize(this.viewW, this.viewH);
        } catch (_) {}
      }
      if (this.glRenderer && typeof this.glRenderer.resize === 'function') {
        try {
          this.glRenderer.resize(this.viewW, this.viewH, this.dpr);
        } catch (_) {}
      }
    }

    _handleKeyDown(e) {
      if (!e) return;
      const tag = e.target && e.target.tagName ? e.target.tagName.toUpperCase() : '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      this._audio('unlock');
      const code = e.code || '';
      const key = (e.key || '').toLowerCase();
      this.keys[code] = true;
      this.keys[key] = true;

      if (this.modeState === 'levelup') {
        if (code === 'Digit1' || key === '1') { e.preventDefault(); this.chooseCard(0); return; }
        if (code === 'Digit2' || key === '2') { e.preventDefault(); this.chooseCard(1); return; }
        if (code === 'Digit3' || key === '3') { e.preventDefault(); this.chooseCard(2); return; }
      }

      if (code === 'KeyP' || code === 'Escape' || key === 'p' || key === 'escape') {
        if (this.modeState === 'playing' || this.modeState === 'paused') {
          e.preventDefault();
          this.togglePause();
        }
        return;
      }

      if (code === 'KeyE' || key === 'e') {
        if (this.modeState === 'playing') {
          e.preventDefault();
          this.triggerUltimate();
        }
        return;
      }

      if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight' || key === ' ') {
        if (this.modeState === 'playing') {
          e.preventDefault();
          this.triggerDash();
        }
      }
    }

    _handleKeyUp(e) {
      if (!e) return;
      const code = e.code || '';
      const key = (e.key || '').toLowerCase();
      this.keys[code] = false;
      this.keys[key] = false;
    }

    _handleContextMenu(e) {
      if (!e) return;
      if (this.modeState === 'playing') {
        e.preventDefault();
      }
    }

    _handlePointerDown(e) {
      if (!e) return;
      this._audio('unlock');
      if (this.modeState !== 'playing') return;
      // Prawy przycisk myszy na canvasie odpala Wielki Czar (Ult)!
      if (e.pointerType === 'mouse' && e.button === 2) {
        e.preventDefault();
        this.triggerUltimate();
        return;
      }
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const rect = this.canvas && this.canvas.getBoundingClientRect
        ? this.canvas.getBoundingClientRect()
        : { left: 0, top: 0 };
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      this.pointer.active = true;
      this.pointer.id = e.pointerId;
      this.pointer.originX = x;
      this.pointer.originY = y;
      this.pointer.curX = x;
      this.pointer.curY = y;
      this.pointer.dx = 0;
      this.pointer.dy = 0;
    }

    _handlePointerMove(e) {
      if (!this.pointer.active || !e) return;
      if (this.pointer.id !== null && e.pointerId !== this.pointer.id) return;
      const rect = this.canvas && this.canvas.getBoundingClientRect
        ? this.canvas.getBoundingClientRect()
        : { left: 0, top: 0 };
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      this.pointer.curX = x;
      this.pointer.curY = y;
      const vx = x - this.pointer.originX;
      const vy = y - this.pointer.originY;
      const len = Math.hypot(vx, vy);
      if (len > 8) {
        const mag = Math.min(1, len / 62);
        this.pointer.dx = (vx / len) * mag;
        this.pointer.dy = (vy / len) * mag;
      } else {
        this.pointer.dx = 0;
        this.pointer.dy = 0;
      }
    }

    _handlePointerUp(e) {
      if (!this.pointer.active) return;
      if (e && this.pointer.id !== null && e.pointerId !== this.pointer.id) return;
      this._resetPointer();
    }

    _resetPointer() {
      this.pointer.active = false;
      this.pointer.id = null;
      this.pointer.dx = 0;
      this.pointer.dy = 0;
    }

    _pollGamepad() {
      this._gpAxis.x = 0;
      this._gpAxis.y = 0;
      if (this.headless || typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
        return;
      }
      let pads;
      try {
        pads = navigator.getGamepads();
      } catch (_) {
        return;
      }
      if (!pads) return;
      let gp = null;
      for (let i = 0; i < pads.length; i++) {
        if (pads[i] && pads[i].connected) {
          gp = pads[i];
          break;
        }
      }
      if (!gp) {
        this._gpPrev.dash = false;
        this._gpPrev.ult = false;
        this._gpPrev.pause = false;
        return;
      }

      const axes = gp.axes || [];
      let ax = Number(axes[0]) || 0;
      let ay = Number(axes[1]) || 0;
      if (Math.hypot(ax, ay) < 0.18) {
        ax = 0;
        ay = 0;
      }
      const btns = gp.buttons || [];
      const isPressed = (idx) => Boolean(btns[idx] && (btns[idx].pressed || btns[idx].value > 0.5));
      if (ax === 0 && ay === 0) {
        if (isPressed(12)) ay -= 1;
        if (isPressed(13)) ay += 1;
        if (isPressed(14)) ax -= 1;
        if (isPressed(15)) ax += 1;
      }
      this._gpAxis.x = ax;
      this._gpAxis.y = ay;

      const dashNow = isPressed(0) || isPressed(5); // A lub RB
      const ultNow = isPressed(2) || isPressed(4);  // X lub LB
      const pauseNow = isPressed(9);                // Start

      if (pauseNow && !this._gpPrev.pause) {
        if (this.modeState === 'playing' || this.modeState === 'paused') {
          this.togglePause();
        }
      }
      if (dashNow && !this._gpPrev.dash && this.modeState === 'playing') {
        this.triggerDash();
      }
      if (ultNow && !this._gpPrev.ult && this.modeState === 'playing') {
        this.triggerUltimate();
      }

      this._gpPrev.dash = dashNow;
      this._gpPrev.ult = ultNow;
      this._gpPrev.pause = pauseNow;
    }

    _emit(name, ...args) {
      const fn = this.callbacks && this.callbacks[name];
      if (typeof fn === 'function') {
        try {
          fn(...args);
        } catch (err) {
          if (typeof console !== 'undefined' && console.error) {
            console.error(`[LisekGame] callback ${name} error:`, err);
          }
        }
      }
    }

    _startLoop() {
      if (this.headless) return;
      if (this.rafId !== null) return;
      if (typeof requestAnimationFrame !== 'function') return;
      this.lastFrameTime = nowSec();
      this.rafId = requestAnimationFrame(this._boundLoop);
    }

    // Gdy gra przez ok. 3 s trzyma mniej niż ~45 FPS, obniż rozdzielczość, a potem efekty.
    // Działa tylko na czas tego uruchomienia i nie nadpisuje ustawień gracza.
    _autoPerf(dt) {
      if (this.modeState !== 'playing') return;
      this._perfTime = (this._perfTime || 0) + dt;
      this._perfFrames = (this._perfFrames || 0) + 1;
      if (this._perfTime < 3) return;
      const avg = this._perfTime / this._perfFrames;
      this._perfTime = 0;
      this._perfFrames = 0;
      if (avg < 0.022) return;
      const cap = this.dprCap || 2;
      if (this.dpr > 1.5 && cap > 1.5) this.dprCap = 1.5;
      else if (this.dpr > 1.15 && cap > 1.15) this.dprCap = 1.15;
      else {
        const gl = this.glRenderer;
        if (gl && gl.getQuality && gl.getQuality() === 'ultra') gl.setQuality('medium');
        return;
      }
      this._handleResize();
    }

    _loop(ts) {
      const now = Number.isFinite(ts) ? ts / 1000 : nowSec();
      let dt = now - this.lastFrameTime;
      this.lastFrameTime = now;
      if (!Number.isFinite(dt) || dt < 0) dt = 0.016;
      dt = Math.min(dt, 0.05);

      this._pollGamepad();
      this._autoPerf(dt);
      this.step(dt);
      this.render();

      if (typeof requestAnimationFrame === 'function') {
        this.rafId = requestAnimationFrame(this._boundLoop);
      }
    }

    /* ------------------------------------------------------------------------
       2. PUBLICZNE METODY STEROWANIA RUNDĄ
    ------------------------------------------------------------------------ */

    getAssets() {
      return this.assets;
    }

    isRunning() {
      return this.modeState === 'playing' || this.modeState === 'paused' ||
             this.modeState === 'levelup' || this.modeState === 'chest' ||
             this.modeState === 'merchant' || this.modeState === 'pact' ||
             this.modeState === 'victory';
    }

    startRun(opts) {
      const data = getData();
      if (!data) throw new Error('LisekData is required before startRun');

      const ms = this._getMetaStore();
      const o = opts || {};

      // Obsługa Wyzwania Dnia (nadpisuje Liska, etap, tryb i modyfikatory Mrocznego Księżyca)
      const daily = o.dailyChallenge && typeof o.dailyChallenge === 'object' ? { ...o.dailyChallenge } : null;
      const foxId = daily && daily.foxId ? daily.foxId : o.foxId;
      const stageId = daily && daily.stageId ? daily.stageId : o.stageId;
      const modeId = daily && daily.modeId ? daily.modeId : o.modeId;

      const fox = data.getFox(foxId);
      const foxSkinId = fox.id === 'star'
        ? (o.foxSkinId || (ms && ms.getState().selectedFoxSkin) || 'star')
        : null;
      const foxSkinDef = (fox.id === 'star' && typeof data.getFoxSkin === 'function')
        ? data.getFoxSkin(foxSkinId)
        : null;
      const foxAsset = foxSkinDef ? foxSkinDef.asset : fox.asset;
      const foxImgSrc = foxSkinDef ? foxSkinDef.imgSrc : fox.imgSrc;
      const foxPalette = foxSkinDef ? foxSkinDef.palette : fox.palette;
      const stage = data.getStage(stageId);
      const mode = data.getSessionMode(modeId);
      const meta = ms ? ms.getMetaBonuses() : {};

      if (ms && !daily) {
        ms.updateSelection({ foxId: fox.id, stageId: stage.id, modeId: mode.id });
      }

      // Mroczny Księżyc (Hades Heat)
      let rawDarkMoonIds;
      if (daily && Array.isArray(daily.darkMoonIds)) {
        rawDarkMoonIds = daily.darkMoonIds.slice();
      } else if (Array.isArray(o.darkMoonIds)) {
        rawDarkMoonIds = o.darkMoonIds.slice();
      } else if (ms && ms.getState().activeDarkMoonIds) {
        rawDarkMoonIds = ms.getState().activeDarkMoonIds.slice();
      } else {
        rawDarkMoonIds = [];
      }
      const darkMoon = typeof data.computeDarkMoonTotals === 'function'
        ? data.computeDarkMoonTotals(rawDarkMoonIds)
        : { level: 0, stardustBonusPct: 0, stardustMult: 1, enemySpeedMult: 1, enemyHpMult: 1, bossHpMult: 1, bossSpeedMult: 1, spawnRateMult: 1, healMult: 1, enemyDmgMult: 1 };

      // Specjalna reguła Wyzwania Dnia
      let dailyMods = {};
      if (daily) {
        if (daily.specialRuleModifiers && typeof daily.specialRuleModifiers === 'object') {
          dailyMods = { ...daily.specialRuleModifiers };
        } else if (daily.specialRuleId && data.DAILY_SPECIAL_RULES_BY_ID && data.DAILY_SPECIAL_RULES_BY_ID[daily.specialRuleId]) {
          dailyMods = { ...data.DAILY_SPECIAL_RULES_BY_ID[daily.specialRuleId].modifiers };
        }
      }

      // Synchronizuj przezroczystość zaklęć z MetaStore
      if (!this.headless && ms) {
        const vfx = getVFX();
        const savedOpacity = ms.getState().settings.vfxOpacity;
        if (vfx && typeof vfx.setSpellOpacity === 'function' && typeof savedOpacity === 'number') {
          vfx.setSpellOpacity(savedOpacity);
        }
      }

      const ultDef = typeof data.getUltimate === 'function'
        ? data.getUltimate(fox.id)
        : { id: 'star_supernova', foxId: fox.id, name: _tr('Supernowa Gwiazd', 'Starlight Supernova'), icon: '🌟', color: '#ffe484', chargeKills: 38, duration: 1.8, params: {} };

      const baseMaxHp = Math.max(25, Math.round((100 + (fox.bonuses.maxHpBonus || 0) + (meta.maxHpBonus || 0)) * (dailyMods.maxHpMult || 1)));
      const startWeaponId = fox.startWeapon || 'fireflies';

      this.chunkCache.clear();
      this.chunkBiome = stage.biomeStyle || 'meadow';
      this.keys = Object.create(null);
      this._resetPointer();

      const scarabRate = dailyMods.scarabRateMult || 1;
      const startBanner = daily
        ? `📅 ${daily.title} — ${daily.specialRuleDesc || stage.name}`
        : darkMoon.level > 0
          ? _tr('{stage} — 🌙 Mroczny Księżyc {lvl}', '{stage} — 🌙 Dark Moon {lvl}', { stage: stage.name, lvl: darkMoon.level })
          : `${stage.name} — ${stage.subtitle}`;

      this.run = {
        localeLang: getActiveLang(),
        fox,
        foxSkinId: foxSkinDef ? foxSkinDef.id : null,
        foxAsset,
        foxImgSrc,
        foxPalette,
        stage,
        mode,
        meta,
        darkMoonIds: rawDarkMoonIds,
        darkMoon,
        dailyChallenge: daily,
        dailyMods,

        runUid: `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
        elapsed: 0,
        targetDuration: mode.durationSec,
        endless: false,
        victory: false,
        victoryRecorded: false,
        recordedSnapshot: null,
        hudTimer: 0,
        musicIntensityTimer: 0,
        hitStopTimer: 0,
        hitStopCd: 0,
        bannerText: startBanner,
        bannerTimer: 3.6,
        bannerQueue: [],

        // Gracz
        player: {
          x: 0,
          y: 0,
          vx: 0,
          vy: 0,
          facing: 1,
          lastDirX: 1,
          lastDirY: 0,
          hp: baseMaxHp,
          maxHp: baseMaxHp,
          radius: 17,
          xp: 0,
          xpNeed: 18,
          level: 1,
          invulnTimer: 0.6,
          hitFlash: 0,
          walkPhase: 0,
          pawDistAccum: 0,
          dashCd: 0,
          dashMaxCd: 2.8,
          dashTimer: 0,
          dashDirX: 1,
          dashDirY: 0,
          afterimages: [],
          revivesLeft: meta.revives || 0,
          harpSpeedTimer: 0,
          shieldPulseTimer: 0,
          regenAccum: 0,
          anim: {
            state: 'idle',
            facingScale: 1,
            turnTimer: 0,
            turnDur: 0.18,
            turnFromFacing: 1,
            runDist: 0,
            runFrame: 0,
            moveBlend: 0,
            idleTime: 0,
            blinkCd: 2.8 + Math.random() * 2.2,
            blinkTimer: 0,
            doubleBlinkQueued: false,
            castTimer: 0,
            castDuration: 0.24,
            castThrottle: 0,
            lungeTimer: 0,
            lungeDirX: 1,
            lungeDirY: 0,
            spinTimer: 0,
            dashLandTimer: 0,
            hurtTimer: 0,
            celebrateTimer: 0,
            ultTime: 0,
            springS: 0,
            springVel: 0,
            col: 0,
            row: 1
          }
        },

        // Wielki Czar (Ult)
        ult: {
          def: ultDef,
          charge: 0,
          maxCharge: Math.round((ultDef.chargeKills || 38) * (darkMoon.ultChargeMult || (1 + (darkMoon.level || 0) * 0.12))),
          ready: false,
          active: false,
          activeTimeLeft: 0,
          activeDuration: ultDef.duration || 2.0,
          originX: 0,
          originY: 0,
          tickTimer: 0,
          waveTimer: 0,
          wavesFired: 0,
          orbits: [],
          orbitAngle: 0,
          royalKillsAccum: 0,
          royalDustEarned: 0
        },

        // Permanentne premie/ryzyka z kramu Borsuka, Ołtarza Paktu i Limit Break w bieżącej rundzie
        runBonuses: {
          dmgPct: 0,
          areaPct: 0,
          speedPct: 0,
          cdReductionPct: 0,
          critPct: 0,
          critMultBonus: 0,
          maxHpFlat: 0,
          pickupRadiusPct: 0,
          stardustPct: 0,
          maxHpMult: 1.0,
          pactEnemySpeedMult: 1.0,
          pactEnemyDmgMult: 1.0,
          eliteChestDrop: false,
          eliteStardustDrop: 0,
          limitBreakDmg: 0,
          limitBreakArea: 0,
          limitBreakCd: 0,
          limitBreakTotal: 0
        },

        // Kamera i wstrząs
        camX: 0,
        camY: 0,
        shakeTime: 0,
        shakeMag: 0,

        // Postęp, telemetria i meta
        score: 0,
        kills: 0,
        killsByType: Object.create(null),
        bossesDefeated: [],
        stardustInRun: 0,
        shrinesCleared: 0,
        merchantPurchases: 0,
        pactsAccepted: 0,
        ultimatesUsed: 0,
        chestsOpened: 0,
        newlyUnlockedWeaponsInRun: [],
        activeSynergies: [],
        activeSynergyIds: new Set(),
        weaponDamageMap: Object.create(null),
        weaponKillsMap: Object.create(null),
        lastDamageSource: null,
        causeOfDeath: null,

        // Ekwipunek
        weapons: { [startWeaponId]: 1 },
        weaponOrder: [startWeaponId],
        passives: Object.create(null),
        passiveOrder: [],
        evolutions: Object.create(null), // weaponId -> evoId
        evolutionIds: [],
        banishedWeapons: new Set(),
        banishedPassives: new Set(),
        rerollsLeft: 1 + (meta.rerolls || 0) + (fox.bonuses.extraRerolls || 0),
        banishesLeft: 1 + (meta.banishes || 0) + (fox.bonuses.extraBanishes || 0),

        // Kolejka awansów i modali
        pendingLevelUps: 0,
        currentCards: null,
        pendingChest: null,
        queuedChests: 0,
        queuedPocketChests: 0,

        // Timery broni i stan chowańców
        weaponTimers: Object.create(null),
        fireflyAngle: 0,
        fireflyTrails: [],
        fireflyMeteorTimer: 0,
        sunFlareTimer: 0,
        bees: [],
        hiveCompanion: null,
        broomAngle: 0,
        brooms: [],
        turrets: [],
        harpEmblemTimer: 0,
        harpEmblemEvolved: false,
        dyingAnim: null,

        // Obiekty na polu bitwy
        enemies: [],
        enemyProjectiles: [],
        playerProjectiles: [], // boomerang, acorn, crescent, lantern, comet, starShard, solarFlare, cyclonePetal, duck, slipper, puffball, deflected, harpNote, turretBolt
        starfalls: [],
        firePools: [],
        bananaPeels: [],
        sporeClouds: [],
        pancakes: [],
        shockwaves: [], // dewnova, harp, frost_pulse, oak_root, moon_burst, synergy_nova
        lightningBolts: [],
        prismBeams: [],
        meleeSlashes: [], // physical animated melee frames: claw, tail, skillet
        moonClones: [],
        bossTelegraphs: [],
        pickups: [],
        chests: [],
        particles: [],
        floatTexts: [],
        pawprints: [],
        coverSparks: [],
        flashingProps: [],
        waterRipples: [],
        rustlingProps: [],

        // Filmowy Slow-Mo, Combo i Boss Rush (6 Bossów pod rząd — aż po Astralnego Feniksa!)
        slowMoTimer: 0,
        slowMoDur: 0.45,
        combo: 0,
        comboTimer: 0,
        maxCombo: 0,
        lastComboTier: 0,
        bossRush: mode.isBossRush ? {
          queue: ['mushroom_king', 'moon_owl', 'autumn_ent', 'crystal_dragon', 'aurora_queen', 'astral_phoenix'],
          index: 0,
          nextSpawnAt: 10,
          total: 6
        } : null,

        // Wydarzenia, bossowie, kapliczki, spotkania
        spawnTimer: 2.6, // Bezpieczny start: pierwsze fale dopiero po ~2.6 s
        rareScarabTimer: randRange(48, 72) / scarabRate,
        waveEventTimer: randRange(78, 92),
        waveEventIdx: 0,
        waveEliteTimer: randRange(44, 56),
        waveEliteCount: 0,
        miniBoss1Spawned: false,
        miniBoss2Spawned: false,
        finalBossSpawned: false,
        nextEndlessBossAt: mode.durationSec + 140,
        activeBoss: null,

        shrine: null,
        nextShrineAt: randRange(52, 68),

        merchant: null,
        merchant1Spawned: false,
        merchant2Spawned: false,
        nextEndlessMerchantAt: mode.durationSec + 180,

        pactAltar: null,
        pact1Spawned: false,
        pact2Spawned: false,
        nextEndlessPactAt: mode.durationSec + 220,

        activeBuffs: [], // { id, name, icon, timeLeft, dmgBonus, speedBonus }

        phoenixAnim: null,
        evoBannerAnim: null,
        autoSaveTimer: 0,

        // Bufor przeliczonych statystyk
        stats: null
      };

      this._recomputeStats();
      this.run.player.hp = this.run.player.maxHp;
      this.modeState = 'playing';

      this._audio('unlock');
      this._audio('startMusic', mode.isBossRush ? 'boss' : (stage.biomeStyle || 'meadow'));
      this._audio('setIntensity', mode.isBossRush ? 0.35 : 0.15);

      // Początkowa lekka grupka przyjaznych celów na start
      this._spawnInitialWave();
      this.saveSessionSnapshot();
      this._pushHudUpdate(true);
      this._emit('onToast',
        mode.isBossRush
          ? _tr(
              '⚔️ Polowanie na Bossów: Zbierz startowy krąg XP i pokonaj {total} Bossów!',
              '⚔️ Boss Rush: Gather the starting XP ring and defeat all {total} Bosses!',
              { total: this.run.bossRush.total }
            )
          : daily
            ? _tr('📅 Wyzwanie Dnia: {title}!', '📅 Daily Challenge: {title}!', { title: daily.title })
            : _tr('🗺️ Rozpoczynasz wyprawę: {stage}!', '🗺️ Beginning expedition: {stage}!', { stage: stage.name }),
        (daily || mode.isBossRush) ? 'gold' : 'info'
      );
    }

    _spawnInitialWave() {
      if (!this.run) return;
      const r = this.run;
      if (r.bossRush) {
        // Startowy krąg kryształów XP (natychmiastowe 3 awanse przed 1. Bossem!)
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * TAU;
          this._spawnPickup('xp', Math.cos(a) * 76, Math.sin(a) * 76, 14, 2);
        }
      }
      const pool = r.stage.enemyPool;
      // Startowa fala = najsłabszy stwór z pierwszych 3 w puli (np. w Grocie nie 6 Golemów na starcie!)
      const data0 = getData();
      let firstType = pool[0] || 'slime';
      let minHp = Infinity;
      for (const id of pool.slice(0, 4)) {
        const d = data0 && data0.ENEMIES ? data0.ENEMIES[id] : null;
        // Strzelające stwory nie otwierają wyprawy (zero obrażeń z dystansu w pierwszych sekundach)
        const ranged = d && typeof d.behavior === 'string' && d.behavior.indexOf('ranged') === 0;
        const score = d ? d.hp * (ranged ? 3 : 1) : Infinity;
        if (score < minHp) { minHp = score; firstType = id; }
      }
      const cnt = r.bossRush ? 4 : 5;
      for (let i = 0; i < cnt; i++) {
        const a = (i / cnt) * TAU + randRange(-0.2, 0.2);
        const dist = randRange(480, 590);
        this._spawnEnemy(firstType, Math.cos(a) * dist, Math.sin(a) * dist);
      }
    }

    // Podpowiedź Synergii Żywiołów na karcie broni (np. „🔗 Szok Termiczny z 🏮 Lampiony”)
    _buildSynergyHint(weaponId) {
      const r = this.run;
      const data = getData();
      if (!r || !data || !Array.isArray(data.SYNERGIES)) return null;
      const matches = [];
      const hasSelf = (r.weapons[weaponId] || 0) > 0 || !!r.evolutions[weaponId];
      for (const syn of data.SYNERGIES) {
        if (!syn.weapons.includes(weaponId)) continue;
        const partnerId = syn.weapons.find((x) => x !== weaponId);
        const pDef = data.WEAPONS[partnerId];
        if (!pDef) continue;
        const owned = (r.weapons[partnerId] || 0) > 0 || !!r.evolutions[partnerId];
        const active = owned && hasSelf;
        matches.push({
          id: syn.id,
          name: syn.name,
          icon: syn.icon,
          color: syn.color,
          partnerId,
          partnerName: pDef.name,
          partnerIcon: pDef.icon,
          partnerIconSrc: pDef.iconSrc || null,
          ownedPartner: owned,
          active
        });
      }
      if (matches.length === 0) return null;
      if (matches.length === 1) return matches[0];

      // Priorytet: 1) nowa gotowa do odpalenia, 2) aktywna, 3) pozostałe (z zachowaniem listy allSynergies)
      const ready = matches.filter((m) => m.ownedPartner && !m.active);
      const activeList = matches.filter((m) => m.active);
      const pickList = ready.length > 0 ? ready : (activeList.length > 0 ? activeList : matches);
      const primary = pickList[0];
      if (pickList.length === 1) {
        return Object.assign({}, primary, { allSynergies: matches });
      }
      return {
        id: primary.id,
        name: pickList.map((m) => m.name).join(' / '),
        icon: primary.icon,
        color: primary.color,
        partnerId: primary.partnerId,
        partnerName: pickList.map((m, idx) => idx === 0 ? m.partnerName : `${m.partnerIcon} ${m.partnerName}`).join(', '),
        partnerIcon: primary.partnerIcon,
        partnerIconSrc: primary.partnerIconSrc || null,
        ownedPartner: primary.ownedPartner,
        active: primary.active,
        allSynergies: matches
      };
    }

    _checkLiveWeaponUnlocks() {
      const r = this.run;
      const metaStore = this._getMetaStore();
      const data = getData();
      if (!r || !metaStore || !data || typeof metaStore.checkWeaponUnlocks !== 'function') return;
      const newly = metaStore.checkWeaponUnlocks({
        level: r.player.level,
        kills: r.kills,
        maxCombo: r.maxCombo || 0,
        bossKills: r.bossesDefeated ? r.bossesDefeated.length : 0,
        timeSec: r.elapsed || 0,
        chestsOpened: r.chestsOpened || 0,
        shrinesCleared: r.shrinesCleared || 0,
        merchantPurchases: r.merchantPurchases || 0,
        evolutionsCount: r.evolutionIds ? r.evolutionIds.length : 0
      });
      if (newly && newly.length > 0) {
        for (const wid of newly) {
          if (!r.newlyUnlockedWeaponsInRun.includes(wid)) {
            r.newlyUnlockedWeaponsInRun.push(wid);
            const w = data.WEAPONS[wid];
            if (w) {
              this._pushBanner(_tr('🔓 ODBLOKOWANO BROŃ: {icon} {name}!', '🔓 WEAPON UNLOCKED: {icon} {name}!', { icon: w.icon, name: w.name }), 3.8);
              this._audio('weaponUnlock');
              this._addFloatText(r.player.x, r.player.y - 52, `🔓 ${w.icon} ${w.name}!`, '#ffe875', 1.4);
            }
          }
        }
      }
    }

    _recomputeStats(opts) {
      const r = this.run;
      if (!r) return;
      const o = opts || {};
      const data = getData();
      const foxB = r.fox.bonuses || {};
      const meta = r.meta || {};
      const p = r.passives;
      const rb = r.runBonuses;
      const dm = r.dailyMods || {};

      // Aktywne Synergie Żywiołów (11 par broni)
      const prevSynSet = r.activeSynergyIds || new Set();
      const activeSyns = data && typeof data.getActiveSynergies === 'function'
        ? data.getActiveSynergies(r.weapons)
        : [];
      const nextSynSet = new Set(activeSyns.map((s) => s.id));
      if (!o.silentSynergies) {
        for (const syn of activeSyns) {
          if (!prevSynSet.has(syn.id)) {
            this._pushBanner(_tr('✨ SYNERGIA ŻYWIOŁÓW: {icon} {name}!', '✨ ELEMENTAL SYNERGY: {icon} {name}!', { icon: syn.icon, name: syn.name }), 3.6);
            this._audio('synergyBurst');
          }
        }
      }
      r.activeSynergies = activeSyns;
      r.activeSynergyIds = nextSynSet;

      const windLvl = p.windcloak || 0;
      const magLvl = p.magnet || 0;
      const cloverLvl = p.clover || 0;
      const tomeLvl = p.tome || 0;
      const heartLvl = p.honeyheart || 0;
      const powerLvl = p.powercrystal || 0;
      const moonLvl = p.moonamulet || 0;
      const dustLvl = p.dustpouch || 0;

      // Aktywne wzmocnienia Kapliczki i Harfy
      let buffDmg = 0;
      let buffSpeed = 0;
      for (const b of r.activeBuffs) {
        if (b.dmgBonus) buffDmg += b.dmgBonus;
        if (b.speedBonus) buffSpeed += b.speedBonus;
      }
      if (r.player.harpSpeedTimer > 0) buffSpeed += 0.14;

      // Premie aktywnego Wielkiego Czaru (Ult)
      let ultSpeedMult = 1.0;
      let ultDashCdMult = 1.0;
      let ultDmgMult = 1.0;
      if (r.ult && r.ult.active) {
        const up = r.ult.def.params || {};
        if (r.fox.id === 'lynx') {
          ultSpeedMult = up.speedMult || 1.55;
          ultDashCdMult = up.dashCdMult || 0.50;
        } else if (r.fox.id === 'hare') {
          ultSpeedMult = up.speedMult || 1.28;
        } else if (r.fox.id === 'badger') {
          ultSpeedMult = up.speedMult || 1.30;
          ultDmgMult = up.dmgMult || 1.35;
        }
      }

      const P = (data && data.PASSIVES) || {};
      const plv = (id, key, fb) => (P[id] && P[id].perLevel && typeof P[id].perLevel[key] === 'number') ? P[id].perLevel[key] : fb;

      const dmgMult = (foxB.dmgMult || 1) * (meta.dmgMult || 1) * (1 + powerLvl * plv('powercrystal', 'dmgPct', 0.12) + buffDmg + (rb.dmgPct || 0)) * (dm.dmgMult || 1) * ultDmgMult;
      const speedMult = (foxB.speedMult || 1) * (meta.speedMult || 1) * (1 + windLvl * plv('windcloak', 'speedPct', 0.10) + buffSpeed + (rb.speedPct || 0)) * (dm.speedMult || 1) * ultSpeedMult;
      const speed = 225 * speedMult;

      const tomeCdPct = plv('tome', 'cooldownReductionPct', 0.10);
      const rbCdRed = clamp(rb.cdReductionPct || 0, 0, 0.45);
      const rawCdMult = (foxB.cdMult || 1) * (meta.cooldownMult || 1) * (1 - tomeLvl * tomeCdPct) * (1 - rbCdRed) * (dm.cooldownMult || 1);
      const cdFloor = dm.cooldownMult && dm.cooldownMult < 0.7 ? 0.18 : COOLDOWN_FLOOR;
      const cdMult = Math.max(cdFloor, rawCdMult);

      const rawAreaMult = (foxB.areaMult || 1) * (meta.areaMult || 1) * (1 + moonLvl * plv('moonamulet', 'areaPct', 0.12) + (rb.areaPct || 0));
      const areaMult = rawAreaMult <= AREA_SOFT_CAP ? rawAreaMult : AREA_SOFT_CAP + (rawAreaMult - AREA_SOFT_CAP) * AREA_OVERFLOW;
      const dmgTakenMult = clamp(foxB.dmgTakenMult || 1.0, 0.45, 1.5);
      const healBonusMult = Math.max(0.5, foxB.healBonusMult || 1.0);
      const synCritBonus = nextSynSet.has('lunar_ballad') ? 0.15 : 0;
      const critChance = clamp(0.06 + (foxB.critBonus || 0) + (meta.critChanceBonus || 0) + cloverLvl * plv('clover', 'critChance', 0.08) + (dm.critBonus || 0) + synCritBonus + (rb.critPct || 0), 0.05, 0.94);
      const baseCritMult = 1.65 + cloverLvl * plv('clover', 'critMult', 0.12) + (rb.critMultBonus || 0);
      const critMult = dm.critMultOverride ? Math.max(baseCritMult, dm.critMultOverride) : baseCritMult;
      const luck = (foxB.luckBonus || 0) + cloverLvl * plv('clover', 'luck', 0.10) + (dm.luckBonus || 0);
      const pickupRadius = 96 * (1 + magLvl * plv('magnet', 'pickupRadiusPct', 0.35) + (rb.pickupRadiusPct || 0));
      const xpMult = (meta.xpMult || 1) * (r.stage.xpMult || 1) * (r.mode.xpRateMult || 1) * (1 + dustLvl * plv('dustpouch', 'xpPct', 0.15));
      const stardustPassiveMult = 1 + dustLvl * plv('dustpouch', 'stardustPct', 0.08) + (rb.stardustPct || 0);
      const regenPerSec = heartLvl * plv('honeyheart', 'regenPerSec', 0.8);

      const dashMaxCd = Math.max(0.45, 2.75 * (foxB.dashCdMult || 1) * Math.max(0.38, 1 - windLvl * plv('windcloak', 'dashCdReductionPct', 0.12)) * (dm.dashCdMult || 1) * ultDashCdMult);
      const rawMaxHp = (100 + (foxB.maxHpBonus || 0) + (meta.maxHpBonus || 0) + heartLvl * plv('honeyheart', 'maxHpBonus', 22) + (rb.maxHpFlat || 0)) * (dm.maxHpMult || 1) * rb.maxHpMult;
      const maxHp = Math.max(20, Math.round(rawMaxHp));

      const prevMax = r.player.maxHp;
      r.player.maxHp = maxHp;
      if (maxHp > prevMax) {
        const hpGain = Math.round((maxHp - prevMax) * healBonusMult);
        r.player.hp = Math.min(maxHp, r.player.hp + hpGain);
      } else {
        r.player.hp = Math.min(maxHp, r.player.hp);
      }
      r.player.dashMaxCd = dashMaxCd;

      r.stats = {
        dmgMult,
        dmgTakenMult,
        healBonusMult,
        speed,
        speedMult,
        cdMult,
        areaMult,
        critChance,
        critMult,
        luck,
        pickupRadius,
        xpMult,
        stardustPassiveMult,
        regenPerSec,
        tomeSpeedBonus: (1 + tomeLvl * tomeCdPct) * (dm.orbitSpeedMult || 1),
        dashMaxCd
      };
    }

    togglePause() {
      if (!this.run) return;
      if (this.modeState === 'playing') {
        this.setPaused(true);
      } else if (this.modeState === 'paused') {
        this.setPaused(false);
      }
    }

    setPaused(paused) {
      if (!this.run) return;
      if (paused && this.modeState === 'playing') {
        this.modeState = 'paused';
        this._resetPointer();
        this.keys = Object.create(null);
        this.saveSessionSnapshot();
        this._emit('onPauseChange', true, this._buildPauseSummary());
      } else if (!paused && this.modeState === 'paused') {
        this.modeState = 'playing';
        this._emit('onPauseChange', false, this._buildPauseSummary());
      }
    }

    _buildPauseSummary() {
      const r = this.run;
      if (!r) return null;
      this._recomputeStats();
      return {
        weapons: this._serializeWeapons(),
        passives: this._serializePassives(),
        vfxOpacity: this.getVfxOpacity(),
        stats: {
          dmgMult: +r.stats.dmgMult.toFixed(2),
          speed: Math.round(r.stats.speed),
          critChance: Math.round(r.stats.critChance * 100),
          cdMult: +r.stats.cdMult.toFixed(2),
          areaMult: +r.stats.areaMult.toFixed(2),
          revivesLeft: r.player.revivesLeft,
          kills: r.kills,
          score: Math.round(r.score),
          stardustInRun: Math.round(r.stardustInRun),
          stageName: r.stage.name,
          foxName: r.fox.name,
          modeName: r.mode.name,
          darkMoonLevel: r.darkMoon.level
        }
      };
    }

    continueEndless() {
      if (!this.run) return;
      this.run.endless = true;
      this.run.nextEndlessBossAt = this.run.elapsed + 135;
      this._pushBanner(_tr('∞ Tryb Nieskończony — Kronika trwa dalej!', '∞ Endless Mode — The Chronicle continues!'), 4.0);
      this.modeState = 'playing';
      this._audio('setBiome', this.run.stage.biomeStyle || 'meadow');
      this._emit('onToast', _tr('∞ Wkraczasz w Tryb Nieskończony! Fale rosną w siłę!', '∞ Entering Endless Mode! The waves grow ever stronger!'), 'gold');
      this.saveSessionSnapshot();
      this._pushHudUpdate(true);
    }

    _localizeBuffName(id, fallbackName) {
      if (id === 'star_bless') return _tr('Blask Świetlików (+20% Dmg)', 'Firefly Glow (+20% Dmg)');
      if (id === 'wind_surge') return _tr('Zryw Wiatru (+22% Prędk.)', 'Wind Surge (+22% SPD)');
      if (id === 'shrine_power') return _tr('Moc Kapliczki (+30% Dmg)', 'Shrine Might (+30% Dmg)');
      return fallbackName || id;
    }

    refreshLocale() {
      const r = this.run;
      if (!r) return false;
      const data = getData();
      const curLang = getActiveLang();

      if (r.localeLang && r.localeLang !== curLang) {
        r.bannerText = '';
        r.bannerTimer = 0;
        r.bannerQueue = [];
      }
      r.localeLang = curLang;

      if (r.dailyChallenge && r.dailyChallenge.dateKey && data && typeof data.getDailyChallenge === 'function') {
        const freshDaily = data.getDailyChallenge(r.dailyChallenge.dateKey);
        if (freshDaily) {
          r.dailyChallenge = {
            ...r.dailyChallenge,
            title: freshDaily.title,
            subtitle: freshDaily.subtitle,
            specialRuleName: freshDaily.specialRuleName,
            specialRuleDesc: freshDaily.specialRuleDesc
          };
        }
      }

      if (r.ult && r.ult.def) {
        if (data && typeof data.getUltimate === 'function' && r.fox) {
          r.ult.def = data.getUltimate(r.fox.id);
        } else if (r.ult.def.id === 'star_supernova') {
          r.ult.def.name = _tr('Supernowa Gwiazd', 'Starlight Supernova');
        }
      }

      if (data && typeof data.getActiveSynergies === 'function') {
        r.activeSynergies = data.getActiveSynergies(r.weapons);
      }

      if (Array.isArray(r.activeBuffs)) {
        for (const b of r.activeBuffs) {
          if (b && b.id) b.name = this._localizeBuffName(b.id, b.name);
        }
      }

      if (Array.isArray(r.currentCards)) {
        r.currentCards = r.currentCards.map((c) => this._refreshCardLocale(c));
      }
      if (r.pendingChest) {
        r.pendingChest = this._refreshChestLocale(r.pendingChest);
      }
      if (r.merchant && r.merchant.greetingLang !== curLang) {
        r.merchant.greeting = pickMerchantGreeting(r.fox && r.fox.id);
        r.merchant.greetingLang = curLang;
      }

      this._pushHudUpdate(true);
      if (this.modeState === 'paused') {
        this._emit('onPauseChange', true, this._buildPauseSummary());
      } else if (this.modeState === 'merchant' && r.merchant) {
        this._emit('onMerchantOpen', this._buildMerchantPayload());
      } else if (this.modeState === 'pact' && r.pactAltar) {
        this._emit('onPactOpen', this._buildPactPayload());
      } else if (this.modeState === 'levelup' && Array.isArray(r.currentCards)) {
        this._emit('onLevelUp', {
          level: r.player.level,
          cards: r.currentCards,
          rerollsLeft: r.rerollsLeft,
          banishesLeft: r.banishesLeft
        });
      }
      return true;
    }

    quitToHub() {
      if (this.run && this._isSaveableState()) {
        const snap = this.run.recordedSnapshot;
        if (!this.run.victoryRecorded && !snap) {
          // Zapisz częściowe postępy przy wyjściu po co najmniej 20s lub 5 zabójstwach
          if (this.run.elapsed >= 20 || this.run.kills >= 5) {
            this._recordMetaProgress(false);
          }
        } else if (snap) {
          // Tryb Nieskończony: zapisz przyrost postępów (Pył, zabójstwa, czas, rekordy) od poprzedniego zapisu!
          const hasDelta = (this.run.elapsed - (snap.elapsed || 0)) >= 1 ||
            (this.run.kills - (snap.kills || 0)) > 0 ||
            (this.run.stardustInRun - (snap.stardustInRun || 0)) > 0 ||
            (this.run.bossesDefeated.length - (snap.bossesDefeated || 0)) > 0;
          if (hasDelta) {
            this._recordMetaProgress(false);
          }
        }
      }
      this.clearSavedSession();
      this.modeState = 'hub';
      this.run = null;
      this._resetPointer();
      this.keys = Object.create(null);
      this._audio('stopMusic');
    }

    /* ------------------------------------------------------------------------
       1B. AUTO-ZAPIS I WZNAWIANIE PRZERWANEJ WYPRAWY (lisek_active_run_v1)
    ------------------------------------------------------------------------ */

    saveSessionSnapshot() {
      const storage = this._getSessionStorage();
      const r = this.run;
      if (!storage || !r || !this._isSaveableState()) return false;
      try {
        const pl = r.player;
        const enemiesOut = [];
        // Zachowaj wszystkich bossów/elity oraz do 120 najbliższych wrogów
        const sortedEnemies = r.enemies
          .filter((e) => e && e.hp > 0)
          .slice()
          .sort((a, b) => {
            if (a.isBoss !== b.isBoss) return a.isBoss ? -1 : 1;
            if (a.isElite !== b.isElite) return a.isElite ? -1 : 1;
            return distSq(a.x, a.y, pl.x, pl.y) - distSq(b.x, b.y, pl.x, pl.y);
          });
        for (let i = 0; i < Math.min(120, sortedEnemies.length); i++) {
          const e = sortedEnemies[i];
          enemiesOut.push({
            id: e.id,
            isBoss: Boolean(e.isBoss),
            isFinalBoss: Boolean(e.isFinalBoss),
            isElite: Boolean(e.isElite),
            isPactElite: Boolean(e.isPactElite),
            eliteDropsChest: Boolean(e.eliteDropsChest),
            isSplitShard: Boolean(e.isSplitShard),
            phase: e.phase || 1,
            x: Math.round(e.x),
            y: Math.round(e.y),
            facing: e.facing || 1,
            hp: Math.round(e.hp),
            maxHp: Math.round(e.maxHp),
            speed: +Number(e.speed || 60).toFixed(1),
            dmg: Math.round(e.dmg || 8),
            radius: Math.round(e.radius || 18),
            spriteSize: Math.round(e.spriteSize || 52),
            slowTimer: +(e.slowTimer || 0).toFixed(2),
            slowFactor: +(e.slowFactor || 1).toFixed(2),
            freezeTimer: +(e.freezeTimer || 0).toFixed(2),
            burnTimer: +(e.burnTimer || 0).toFixed(2),
            burnDps: +(e.burnDps || 0).toFixed(1),
            burnTick: +(e.burnTick || 0).toFixed(2),
            burnSourceId: e.burnSourceId || null,
            bleedTimer: +(e.bleedTimer || 0).toFixed(2),
            bleedDps: +(e.bleedDps || 0).toFixed(1),
            bleedTick: +(e.bleedTick || 0).toFixed(2),
            bleedSourceId: e.bleedSourceId || null,
            vulnTimer: +(e.vulnTimer || 0).toFixed(2),
            vulnPct: +(e.vulnPct || 0).toFixed(2),
            stingStacks: Math.max(0, Math.floor(e.stingStacks || 0)),
            stunTimer: +(e.stunTimer || 0).toFixed(2),
            confuseTimer: +(e.confuseTimer || 0).toFixed(2),
            slipTimer: +(e.slipTimer || 0).toFixed(2),
            slipVx: +(e.slipVx || 0).toFixed(1),
            slipVy: +(e.slipVy || 0).toFixed(1),
            slipDmg: Math.round(e.slipDmg || 0),
            slipSourceId: e.slipSourceId || null,
            cleanSweepBonus: Boolean(e.cleanSweepBonus),
            astralMarked: Boolean(e.astralMarked),
            patternIdx: e.patternIdx || 0,
            patternTimer: +(e.patternTimer || 1.6).toFixed(2)
          });
        }

        const sortedPickups = r.pickups
          .slice()
          .sort((a, b) => distSq(a.x, a.y, pl.x, pl.y) - distSq(b.x, b.y, pl.x, pl.y));
        const pickupsOut = [];
        for (let i = 0; i < Math.min(240, sortedPickups.length); i++) {
          const pk = sortedPickups[i];
          pickupsOut.push({
            type: pk.type,
            tier: pk.tier || 0,
            x: Math.round(pk.x),
            y: Math.round(pk.y),
            value: pk.value || 1,
            magnetized: Boolean(pk.magnetized),
            life: +(pk.life || 30).toFixed(1)
          });
        }

        const snap = {
          v: 1,
          savedAt: Date.now(),
          modeState: this.modeState,
          summary: {
            foxId: r.fox.id,
            foxSkinId: r.foxSkinId || null,
            foxName: r.fox.name,
            foxImgSrc: r.foxImgSrc || r.fox.imgSrc,
            stageId: r.stage.id,
            stageName: r.stage.name,
            stageRoman: r.stage.roman || '',
            modeId: r.mode.id,
            modeName: r.mode.name,
            elapsed: Math.round(r.elapsed),
            targetDuration: r.targetDuration,
            endless: Boolean(r.endless),
            level: pl.level,
            hp: Math.max(1, Math.round(pl.hp)),
            maxHp: Math.round(pl.maxHp),
            kills: r.kills,
            stardustInRun: Math.round(r.stardustInRun),
            darkMoonLevel: r.darkMoon ? (r.darkMoon.level || 0) : 0,
            isDaily: Boolean(r.dailyChallenge)
          },
          runUid: r.runUid || null,
          foxId: r.fox.id,
          foxSkinId: r.foxSkinId || null,
          stageId: r.stage.id,
          modeId: r.mode.id,
          darkMoonIds: Array.isArray(r.darkMoonIds) ? r.darkMoonIds.slice() : [],
          dailyChallenge: r.dailyChallenge ? { ...r.dailyChallenge } : null,
          elapsed: +r.elapsed.toFixed(2),
          targetDuration: r.targetDuration,
          endless: Boolean(r.endless),
          victory: Boolean(r.victory),
          victoryRecorded: Boolean(r.victoryRecorded),
          recordedSnapshot: r.recordedSnapshot
            ? {
                runUid: r.recordedSnapshot.runUid || r.runUid || null,
                elapsed: Math.round(r.recordedSnapshot.elapsed || 0),
                kills: r.recordedSnapshot.kills || 0,
                killsByType: { ...(r.recordedSnapshot.killsByType || {}) },
                stardustInRun: +(r.recordedSnapshot.stardustInRun || 0).toFixed(1),
                shrinesCleared: r.recordedSnapshot.shrinesCleared || 0,
                bossesDefeated: r.recordedSnapshot.bossesDefeated || 0,
                merchantPurchases: r.recordedSnapshot.merchantPurchases || 0,
                pactsAccepted: r.recordedSnapshot.pactsAccepted || 0,
                ultimatesUsed: r.recordedSnapshot.ultimatesUsed || 0,
                chestsOpened: r.recordedSnapshot.chestsOpened || 0,
                stardustAwarded: r.recordedSnapshot.stardustAwarded || 0,
                victory: Boolean(r.recordedSnapshot.victory)
              }
            : null,
          camX: Math.round(r.camX),
          camY: Math.round(r.camY),
          score: Math.round(r.score),
          kills: r.kills,
          killsByType: { ...r.killsByType },
          bossesDefeated: r.bossesDefeated.slice(),
          stardustInRun: +r.stardustInRun.toFixed(1),
          shrinesCleared: r.shrinesCleared,
          merchantPurchases: r.merchantPurchases,
          pactsAccepted: r.pactsAccepted,
          ultimatesUsed: r.ultimatesUsed,
          chestsOpened: r.chestsOpened,
          newlyUnlockedWeaponsInRun: (r.newlyUnlockedWeaponsInRun || []).slice(),
          activeSynergyIds: Array.from(r.activeSynergyIds || []),
          weaponDamageMap: { ...r.weaponDamageMap },
          weaponKillsMap: { ...r.weaponKillsMap },
          combo: r.combo,
          comboTimer: +(r.comboTimer || 0).toFixed(2),
          maxCombo: r.maxCombo,
          lastComboTier: r.lastComboTier,
          player: {
            x: +pl.x.toFixed(1),
            y: +pl.y.toFixed(1),
            facing: pl.facing || 1,
            lastDirX: +(pl.lastDirX || 1).toFixed(3),
            lastDirY: +(pl.lastDirY || 0).toFixed(3),
            hp: +pl.hp.toFixed(1),
            maxHp: Math.round(pl.maxHp),
            xp: +pl.xp.toFixed(1),
            xpNeed: Math.round(pl.xpNeed),
            level: pl.level,
            dashCd: +(pl.dashCd || 0).toFixed(2),
            revivesLeft: pl.revivesLeft || 0,
            harpSpeedTimer: +(pl.harpSpeedTimer || 0).toFixed(2),
            shieldPulseTimer: +(pl.shieldPulseTimer || 0).toFixed(2)
          },
          ult: {
            charge: r.ult.charge,
            maxCharge: r.ult.maxCharge,
            ready: Boolean(r.ult.ready),
            active: Boolean(r.ult.active),
            activeTimeLeft: +(r.ult.activeTimeLeft || 0).toFixed(2),
            activeDuration: +(r.ult.activeDuration || (r.ult.def && r.ult.def.duration) || 2.0).toFixed(2),
            originX: Math.round(r.ult.originX || 0),
            originY: Math.round(r.ult.originY || 0),
            tickTimer: +(r.ult.tickTimer || 0).toFixed(3),
            waveTimer: +(r.ult.waveTimer || 0).toFixed(3),
            wavesFired: Math.max(0, Math.floor(r.ult.wavesFired || 0)),
            orbitAngle: +(r.ult.orbitAngle || 0).toFixed(3),
            orbits: Array.isArray(r.ult.orbits)
              ? r.ult.orbits.map((cl) => ({
                  angleOffset: +(cl.angleOffset || 0).toFixed(4),
                  x: Math.round(cl.x || 0),
                  y: Math.round(cl.y || 0)
                }))
              : [],
            royalKillsAccum: r.ult.royalKillsAccum || 0,
            royalDustEarned: r.ult.royalDustEarned || 0
          },
          runBonuses: { ...r.runBonuses },
          weapons: { ...r.weapons },
          weaponOrder: r.weaponOrder.slice(),
          passives: { ...r.passives },
          passiveOrder: r.passiveOrder.slice(),
          evolutions: { ...r.evolutions },
          evolutionIds: r.evolutionIds.slice(),
          banishedWeapons: Array.from(r.banishedWeapons || []),
          banishedPassives: Array.from(r.banishedPassives || []),
          rerollsLeft: r.rerollsLeft,
          banishesLeft: r.banishesLeft,
          pendingLevelUps: r.pendingLevelUps || 0,
          currentCards: r.currentCards || null,
          pendingChest: r.pendingChest || null,
          queuedChests: r.queuedChests || 0,
          queuedPocketChests: r.queuedPocketChests || 0,
          weaponTimers: { ...r.weaponTimers },
          spawnTimer: +(r.spawnTimer || 1).toFixed(2),
          rareScarabTimer: +(r.rareScarabTimer || 30).toFixed(2),
          waveEventTimer: +(r.waveEventTimer || 45).toFixed(2),
          waveEventIdx: r.waveEventIdx || 0,
          waveEliteTimer: +(r.waveEliteTimer || 35).toFixed(2),
          waveEliteCount: r.waveEliteCount || 0,
          miniBoss1Spawned: Boolean(r.miniBoss1Spawned),
          miniBoss2Spawned: Boolean(r.miniBoss2Spawned),
          finalBossSpawned: Boolean(r.finalBossSpawned),
          nextEndlessBossAt: Math.round(r.nextEndlessBossAt || (r.targetDuration + 140)),
          bossRush: r.bossRush ? { ...r.bossRush, queue: r.bossRush.queue.slice() } : null,
          shrine: r.shrine ? { ...r.shrine } : null,
          nextShrineAt: Math.round(r.nextShrineAt || 60),
          merchant: r.merchant ? { ...r.merchant, items: (r.merchant.items || []).map((it) => ({ ...it })) } : null,
          merchant1Spawned: Boolean(r.merchant1Spawned),
          merchant2Spawned: Boolean(r.merchant2Spawned),
          nextEndlessMerchantAt: Math.round(r.nextEndlessMerchantAt || (r.targetDuration + 180)),
          pactAltar: r.pactAltar ? { ...r.pactAltar, offers: (r.pactAltar.offers || []).map((of) => ({ ...of })) } : null,
          pact1Spawned: Boolean(r.pact1Spawned),
          pact2Spawned: Boolean(r.pact2Spawned),
          nextEndlessPactAt: Math.round(r.nextEndlessPactAt || (r.targetDuration + 220)),
          activeBuffs: (r.activeBuffs || []).map((b) => ({ ...b })),
          enemies: enemiesOut,
          pickups: pickupsOut,
          chests: (r.chests || []).map((c) => ({ ...c })),
          firePools: (r.firePools || []).map((fp) => ({ ...fp })),
          turrets: (r.turrets || []).map((t) => ({
            sourceId: t.sourceId || (t.evolved ? 'grove_citadel' : 'totem'),
            evolved: Boolean(t.evolved),
            x: Math.round(t.x),
            y: Math.round(t.y),
            aimAngle: +(t.aimAngle || 0).toFixed(3),
            damage: +(t.damage || 18).toFixed(1),
            fireRate: +(t.fireRate || 0.72).toFixed(3),
            fireTimer: +(t.fireTimer || 0.15).toFixed(3),
            range: Math.round(t.range || 340),
            burst: t.burst || 1,
            pierce: t.pierce || 0,
            auraFireBoost: +(t.auraFireBoost || 0).toFixed(3),
            life: +(t.life || 1).toFixed(2),
            maxLife: +(t.maxLife || t.life || 12).toFixed(2),
            boosted: Boolean(t.boosted),
            pulsePhase: +(t.pulsePhase || 0).toFixed(2)
          })),
          pancakes: (r.pancakes || []).map((p) => ({
            x: Math.round(p.x),
            y: Math.round(p.y),
            heal: +(p.heal || 5).toFixed(1),
            life: +(p.life || 1).toFixed(2),
            maxLife: +(p.maxLife || 14).toFixed(2),
            bobPhase: +(p.bobPhase || 0).toFixed(2),
            seed: +(p.seed || 0).toFixed(2)
          })),
          bananaPeels: (r.bananaPeels || []).map((b) => ({
            sourceId: b.sourceId || (b.evolved ? 'royal_slip' : 'banana'),
            evolved: Boolean(b.evolved),
            x: Math.round(b.x),
            y: Math.round(b.y),
            radius: +(b.radius || 24).toFixed(1),
            damage: +(b.damage || 16).toFixed(1),
            slipDmg: +(b.slipDmg || 46).toFixed(1),
            slipDur: +(b.slipDur || 0.8).toFixed(2),
            slipSpeed: Math.round(b.slipSpeed || 420),
            life: +(b.life || 1).toFixed(2),
            maxLife: +(b.maxLife || b.life || 9).toFixed(2),
            rot: +(b.rot || 0).toFixed(3)
          })),
          sporeClouds: (r.sporeClouds || []).map((cl) => ({
            sourceId: cl.sourceId || (cl.evolved ? 'mega_puffball' : 'puffball'),
            evolved: Boolean(cl.evolved),
            x: Math.round(cl.x),
            y: Math.round(cl.y),
            radius: +(cl.radius || 68).toFixed(1),
            dps: +(cl.dps || 18).toFixed(1),
            life: +(cl.life || 1).toFixed(2),
            maxLife: +(cl.maxLife || cl.life || 3.2).toFixed(2),
            tickTimer: +(cl.tickTimer || 0.05).toFixed(2),
            rot: +(cl.rot || 0).toFixed(3),
            detonated: Boolean(cl.detonated)
          })),
          moonClones: (r.moonClones || []).map((mc) => ({
            x: Math.round(mc.x),
            y: Math.round(mc.y),
            facing: mc.facing || 1,
            timer: +(mc.timer || 0).toFixed(3),
            delay: +(mc.delay || 0.58).toFixed(3),
            radius: +(mc.radius || 122).toFixed(1),
            damage: +(mc.damage || 56).toFixed(1)
          })),
          tempBees: (r.bees || [])
            .filter((b) => b && b.tempLife !== undefined && b.tempLife > 0)
            .map((b) => ({
              x: Math.round(b.x),
              y: Math.round(b.y),
              vx: Math.round(b.vx || 0),
              vy: Math.round(b.vy || 0),
              angle: +(b.angle || 0).toFixed(3),
              orbitOffset: +(b.orbitOffset || 0).toFixed(3),
              attackCd: +(b.attackCd || 0.08).toFixed(2),
              evolved: Boolean(b.evolved),
              tempLife: +(b.tempLife || 1).toFixed(2),
              sourceId: b.sourceId || 'bees'
            }))
        };

        storage.setItem('lisek_active_run_v1', JSON.stringify(snap));
        return true;
      } catch (_) {
        return false;
      }
    }

    getSavedSessionSummary() {
      const storage = this._getSessionStorage();
      if (!storage) return null;
      try {
        const raw = storage.getItem('lisek_active_run_v1');
        if (!raw) return null;
        const snap = JSON.parse(raw);
        if (!snap || snap.v !== 1 || !snap.summary || !snap.foxId || !snap.stageId) return null;
        const data = getData();
        const fox = data ? data.getFox(snap.foxId) : null;
        const stage = data ? data.getStage(snap.stageId) : null;
        const mode = data ? data.getSessionMode(snap.modeId || 'classic') : null;
        if (data && (!fox || !stage)) return null;
        return {
          ...snap.summary,
          foxName: (fox && fox.name) || snap.summary.foxName,
          stageName: (stage && stage.name) || snap.summary.stageName,
          modeName: (mode && mode.name) || snap.summary.modeName,
          savedAt: snap.savedAt || 0,
          modeState: snap.modeState || 'paused'
        };
      } catch (_) {
        return null;
      }
    }

    clearSavedSession() {
      const storage = this._getSessionStorage();
      if (!storage) return;
      try {
        storage.removeItem('lisek_active_run_v1');
      } catch (_) {}
    }

    resumeSavedSession() {
      const storage = this._getSessionStorage();
      const data = getData();
      if (!storage || !data) return null;
      let snap = null;
      try {
        const raw = storage.getItem('lisek_active_run_v1');
        if (!raw) return null;
        snap = JSON.parse(raw);
      } catch (_) {
        this.clearSavedSession();
        return null;
      }
      if (!snap || snap.v !== 1 || !snap.foxId || !snap.stageId) {
        this.clearSavedSession();
        return null;
      }

      const fox = data.getFox(snap.foxId);
      const stage = data.getStage(snap.stageId);
      const mode = data.getSessionMode(snap.modeId || 'classic');
      const ms = this._getMetaStore();
      const foxSkinId = fox.id === 'star'
        ? (snap.foxSkinId || (ms && ms.getState().selectedFoxSkin) || 'star')
        : null;
      const foxSkinDef = (fox.id === 'star' && typeof data.getFoxSkin === 'function')
        ? data.getFoxSkin(foxSkinId)
        : null;
      const foxAsset = foxSkinDef ? foxSkinDef.asset : fox.asset;
      const foxImgSrc = foxSkinDef ? foxSkinDef.imgSrc : fox.imgSrc;
      const foxPalette = foxSkinDef ? foxSkinDef.palette : fox.palette;
      const meta = ms && typeof ms.getMetaBonuses === 'function' ? ms.getMetaBonuses() : {};
      const rawDarkMoonIds = Array.isArray(snap.darkMoonIds) ? snap.darkMoonIds.slice() : [];
      const darkMoon = typeof data.computeDarkMoonTotals === 'function'
        ? data.computeDarkMoonTotals(rawDarkMoonIds)
        : { level: 0, stardustBonusPct: 0, stardustMult: 1, enemySpeedMult: 1, enemyHpMult: 1, bossHpMult: 1, bossSpeedMult: 1, spawnRateMult: 1, healMult: 1, enemyDmgMult: 1 };
      let daily = snap.dailyChallenge ? { ...snap.dailyChallenge } : null;
      if (daily && daily.dateKey && typeof data.getDailyChallenge === 'function') {
        const freshDaily = data.getDailyChallenge(daily.dateKey);
        if (freshDaily) {
          daily = {
            ...daily,
            title: freshDaily.title,
            subtitle: freshDaily.subtitle,
            specialRuleName: freshDaily.specialRuleName,
            specialRuleDesc: freshDaily.specialRuleDesc
          };
        }
      }
      let dailyMods = {};
      if (daily) {
        if (daily.specialRuleModifiers && typeof daily.specialRuleModifiers === 'object') {
          dailyMods = { ...daily.specialRuleModifiers };
        } else if (daily.specialRuleId && data.DAILY_SPECIAL_RULES_BY_ID && data.DAILY_SPECIAL_RULES_BY_ID[daily.specialRuleId]) {
          dailyMods = { ...data.DAILY_SPECIAL_RULES_BY_ID[daily.specialRuleId].modifiers };
        }
      }
      const ultDef = typeof data.getUltimate === 'function'
        ? data.getUltimate(fox.id)
        : { id: 'star_supernova', foxId: fox.id, name: _tr('Supernowa Gwiazd', 'Starlight Supernova'), icon: '🌟', color: '#ffe484', chargeKills: 38, duration: 1.8, params: {} };

      this.chunkCache.clear();
      this.chunkBiome = stage.biomeStyle || 'meadow';
      this.keys = Object.create(null);
      this._resetPointer();

      const sp = snap.player || {};
      const su = snap.ult || {};
      const restoredEnemies = [];
      let activeBoss = null;
      for (const se of (snap.enemies || [])) {
        const def = se.isBoss
          ? (data.BOSSES[se.id] || data.BOSSES.mushroom_king)
          : (data.ENEMIES[se.id] || data.ENEMIES.slime);
        const restoredSlipTimer = Number(se.slipTimer) || 0;
        const e = {
          id: def.id,
          def,
          isBoss: Boolean(se.isBoss),
          isFinalBoss: Boolean(se.isFinalBoss),
          isElite: Boolean(se.isElite),
          isPactElite: Boolean(se.isPactElite),
          eliteDropsChest: Boolean(se.eliteDropsChest),
          isSplitShard: Boolean(se.isSplitShard),
          phase: se.phase || 1,
          x: Number(se.x) || 0,
          y: Number(se.y) || 0,
          vx: 0,
          vy: 0,
          knockVx: 0,
          knockVy: 0,
          facing: se.facing || 1,
          hp: Math.max(1, Number(se.hp) || def.hp),
          maxHp: Math.max(1, Number(se.maxHp) || def.hp),
          speed: Number(se.speed) || def.speed,
          dmg: Math.max(3, Number(se.dmg) || def.dmg),
          radius: Number(se.radius) || def.size,
          spriteSize: Number(se.spriteSize) || def.spriteSize,
          hitFlash: 0,
          slowTimer: Number(se.slowTimer) || 0,
          slowFactor: Number(se.slowFactor) || 1,
          freezeTimer: Number(se.freezeTimer) || 0,
          burnTimer: Number(se.burnTimer) || 0,
          burnDps: Number(se.burnDps) || 0,
          burnTick: Number(se.burnTick) || 0,
          burnSourceId: se.burnSourceId || null,
          bleedTimer: Number(se.bleedTimer) || 0,
          bleedDps: Number(se.bleedDps) || 0,
          bleedTick: Number(se.bleedTick) || 0,
          bleedSourceId: se.bleedSourceId || null,
          vulnTimer: Number(se.vulnTimer) || 0,
          vulnPct: Number(se.vulnPct) || 0,
          stingStacks: Math.max(0, Math.floor(Number(se.stingStacks) || 0)),
          stunTimer: Number(se.stunTimer) || 0,
          confuseTimer: Number(se.confuseTimer) || 0,
          slipTimer: restoredSlipTimer,
          slipVx: Number(se.slipVx) || 0,
          slipVy: Number(se.slipVy) || 0,
          slipDmg: Number(se.slipDmg) || 0,
          slipSourceId: se.slipSourceId || null,
          cleanSweepBonus: Boolean(se.cleanSweepBonus),
          slipHitSet: null,
          astralMarked: Boolean(se.astralMarked),
          animPhase: Math.random() * TAU,
          actionTimer: randRange(1.2, 2.8),
          chargeTimer: 0,
          chargeDirX: 0,
          chargeDirY: 0,
          patternIdx: se.patternIdx || 0,
          patternTimer: Number(se.patternTimer) || 1.6,
          leapState: null,
          dashState: null,
          fireflyHitCd: 0
        };
        if (restoredSlipTimer > 0) e.slipHitSet = new Set([e]);
        restoredEnemies.push(e);
        if (e.isBoss && (!activeBoss || e.isFinalBoss)) activeBoss = e;
      }

      const startWeaponId = fox.startWeapon || 'fireflies';
      const weaponsObj = Object.assign(Object.create(null), snap.weapons || { [startWeaponId]: 1 });
      const passivesObj = Object.assign(Object.create(null), snap.passives || {});
      const evosObj = Object.assign(Object.create(null), snap.evolutions || {});
      const restoredRunUid = (typeof snap.runUid === 'string' && snap.runUid)
        ? snap.runUid
        : `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      const rs = snap.recordedSnapshot && typeof snap.recordedSnapshot === 'object'
        ? {
            runUid: snap.recordedSnapshot.runUid || restoredRunUid,
            elapsed: Number(snap.recordedSnapshot.elapsed) || 0,
            kills: Number(snap.recordedSnapshot.kills) || 0,
            killsByType: Object.assign(Object.create(null), snap.recordedSnapshot.killsByType || {}),
            stardustInRun: Number(snap.recordedSnapshot.stardustInRun) || 0,
            shrinesCleared: Number(snap.recordedSnapshot.shrinesCleared) || 0,
            bossesDefeated: Number(snap.recordedSnapshot.bossesDefeated) || 0,
            merchantPurchases: Number(snap.recordedSnapshot.merchantPurchases) || 0,
            pactsAccepted: Number(snap.recordedSnapshot.pactsAccepted) || 0,
            ultimatesUsed: Number(snap.recordedSnapshot.ultimatesUsed) || 0,
            chestsOpened: Number(snap.recordedSnapshot.chestsOpened) || 0,
            stardustAwarded: Number(snap.recordedSnapshot.stardustAwarded) || 0,
            victory: Boolean(snap.recordedSnapshot.victory)
          }
        : null;
      const initialSynergyIds = Array.isArray(snap.activeSynergyIds)
        ? new Set(snap.activeSynergyIds)
        : new Set((typeof data.getActiveSynergies === 'function' ? data.getActiveSynergies(weaponsObj) : []).map((s) => s.id));

      this.run = {
        localeLang: getActiveLang(),
        fox,
        foxSkinId: foxSkinDef ? foxSkinDef.id : null,
        foxAsset,
        foxImgSrc,
        foxPalette,
        stage,
        mode,
        meta,
        darkMoonIds: rawDarkMoonIds,
        darkMoon,
        dailyChallenge: daily,
        dailyMods,

        runUid: restoredRunUid,
        elapsed: Number(snap.elapsed) || 0,
        targetDuration: Number(snap.targetDuration) || mode.durationSec,
        endless: Boolean(snap.endless),
        victory: Boolean(snap.victory),
        victoryRecorded: Boolean(snap.victoryRecorded),
        recordedSnapshot: rs,
        hudTimer: 0,
        musicIntensityTimer: 0,
        hitStopTimer: 0,
        hitStopCd: 0,
        bannerText: _tr('▶ Wznowiono wyprawę: {stage}', '▶ Run resumed: {stage}', { stage: stage.name }),
        bannerTimer: 2.6,
        bannerQueue: [],

        player: {
          x: Number(sp.x) || 0,
          y: Number(sp.y) || 0,
          vx: 0,
          vy: 0,
          facing: sp.facing || 1,
          lastDirX: Number(sp.lastDirX) || 1,
          lastDirY: Number(sp.lastDirY) || 0,
          hp: Math.max(1, Number(sp.hp) || 100),
          maxHp: Math.max(25, Number(sp.maxHp) || 100),
          radius: 17,
          xp: Number(sp.xp) || 0,
          xpNeed: Math.max(10, Number(sp.xpNeed) || 18),
          level: Math.max(1, Number(sp.level) || 1),
          invulnTimer: 1.25, // Bezpieczna nietykalność po wznowieniu sesji!
          hitFlash: 0,
          walkPhase: 0,
          pawDistAccum: 0,
          dashCd: Number(sp.dashCd) || 0,
          dashMaxCd: 2.8,
          dashTimer: 0,
          dashDirX: 1,
          dashDirY: 0,
          afterimages: [],
          revivesLeft: Number(sp.revivesLeft) || 0,
          harpSpeedTimer: Number(sp.harpSpeedTimer) || 0,
          shieldPulseTimer: Number(sp.shieldPulseTimer) || 0,
          regenAccum: 0,
          anim: {
            state: 'idle',
            facingScale: sp.facing || 1,
            turnTimer: 0,
            turnDur: 0.18,
            turnFromFacing: sp.facing || 1,
            runDist: 0,
            runFrame: 0,
            moveBlend: 0,
            idleTime: 0,
            blinkCd: 3.0,
            blinkTimer: 0,
            doubleBlinkQueued: false,
            castTimer: 0,
            castDuration: 0.24,
            castThrottle: 0,
            lungeTimer: 0,
            lungeDirX: 1,
            lungeDirY: 0,
            spinTimer: 0,
            dashLandTimer: 0,
            hurtTimer: 0,
            celebrateTimer: 0,
            ultTime: 0,
            springS: 0,
            springVel: 0,
            col: 0,
            row: 1
          }
        },

        ult: {
          def: ultDef,
          charge: Number(su.charge) || 0,
          maxCharge: Number(su.maxCharge) || Math.round((ultDef.chargeKills || 38) * (darkMoon.ultChargeMult || (1 + (darkMoon.level || 0) * 0.12))),
          ready: Boolean(su.ready),
          active: Boolean(su.active),
          activeTimeLeft: Number(su.activeTimeLeft) || 0,
          activeDuration: Number(su.activeDuration) || ultDef.duration || 2.0,
          originX: Number(su.originX) || 0,
          originY: Number(su.originY) || 0,
          tickTimer: Number(su.tickTimer) || 0,
          waveTimer: Number(su.waveTimer) || 0,
          wavesFired: Math.max(0, Math.floor(Number(su.wavesFired) || 0)),
          orbits: Array.isArray(su.orbits)
            ? su.orbits.map((cl) => ({
                angleOffset: Number(cl.angleOffset) || 0,
                x: Number(cl.x) || 0,
                y: Number(cl.y) || 0,
                hitCooldowns: new Map()
              }))
            : [],
          orbitAngle: Number(su.orbitAngle) || 0,
          royalKillsAccum: Number(su.royalKillsAccum) || 0,
          royalDustEarned: Number(su.royalDustEarned) || 0
        },

        runBonuses: Object.assign({
          dmgPct: 0, areaPct: 0, speedPct: 0, cdReductionPct: 0, critPct: 0, critMultBonus: 0, maxHpFlat: 0,
          pickupRadiusPct: 0, stardustPct: 0,
          maxHpMult: 1.0, pactEnemySpeedMult: 1.0, pactEnemyDmgMult: 1.0,
          eliteChestDrop: false, eliteStardustDrop: 0,
          limitBreakDmg: 0, limitBreakArea: 0, limitBreakCd: 0, limitBreakTotal: 0
        }, snap.runBonuses || {}),

        camX: Number(snap.camX) || Number(sp.x) || 0,
        camY: Number(snap.camY) || Number(sp.y) || 0,
        shakeTime: 0,
        shakeMag: 0,

        score: Number(snap.score) || 0,
        kills: Number(snap.kills) || 0,
        killsByType: Object.assign(Object.create(null), snap.killsByType || {}),
        bossesDefeated: Array.isArray(snap.bossesDefeated) ? snap.bossesDefeated.slice() : [],
        stardustInRun: Number(snap.stardustInRun) || 0,
        shrinesCleared: Number(snap.shrinesCleared) || 0,
        merchantPurchases: Number(snap.merchantPurchases) || 0,
        pactsAccepted: Number(snap.pactsAccepted) || 0,
        ultimatesUsed: Number(snap.ultimatesUsed) || 0,
        chestsOpened: Number(snap.chestsOpened) || 0,
        newlyUnlockedWeaponsInRun: Array.isArray(snap.newlyUnlockedWeaponsInRun) ? snap.newlyUnlockedWeaponsInRun.slice() : [],
        activeSynergies: [],
        activeSynergyIds: initialSynergyIds,
        weaponDamageMap: Object.assign(Object.create(null), snap.weaponDamageMap || {}),
        weaponKillsMap: Object.assign(Object.create(null), snap.weaponKillsMap || {}),
        lastDamageSource: null,
        causeOfDeath: null,

        weapons: weaponsObj,
        weaponOrder: Array.isArray(snap.weaponOrder) && snap.weaponOrder.length > 0 ? snap.weaponOrder.slice() : Object.keys(weaponsObj),
        passives: passivesObj,
        passiveOrder: Array.isArray(snap.passiveOrder) ? snap.passiveOrder.slice() : Object.keys(passivesObj),
        evolutions: evosObj,
        evolutionIds: Array.isArray(snap.evolutionIds) ? snap.evolutionIds.slice() : Object.values(evosObj),
        banishedWeapons: new Set(Array.isArray(snap.banishedWeapons) ? snap.banishedWeapons : []),
        banishedPassives: new Set(Array.isArray(snap.banishedPassives) ? snap.banishedPassives : []),
        rerollsLeft: Number(snap.rerollsLeft) || 0,
        banishesLeft: Number(snap.banishesLeft) || 0,

        pendingLevelUps: Number(snap.pendingLevelUps) || 0,
        currentCards: snap.currentCards || null,
        pendingChest: snap.pendingChest || null,
        queuedChests: Number(snap.queuedChests) || 0,
        queuedPocketChests: Number(snap.queuedPocketChests) || 0,

        weaponTimers: Object.assign(Object.create(null), snap.weaponTimers || {}),
        fireflyAngle: 0,
        fireflyTrails: [],
        fireflyMeteorTimer: 0,
        sunFlareTimer: 0,
        bees: Array.isArray(snap.tempBees)
          ? snap.tempBees.map((b) => ({
              x: Number(b.x) || 0,
              y: Number(b.y) || 0,
              vx: Number(b.vx) || 0,
              vy: Number(b.vy) || 0,
              angle: Number(b.angle) || 0,
              orbitOffset: Number(b.orbitOffset) || 0,
              attackCd: Number(b.attackCd) || 0.08,
              evolved: Boolean(b.evolved),
              tempLife: Math.max(0.1, Number(b.tempLife) || 1),
              sourceId: b.sourceId || 'bees',
              trail: []
            }))
          : [],
        hiveCompanion: null,
        broomAngle: 0,
        brooms: [],
        turrets: Array.isArray(snap.turrets)
          ? snap.turrets.map((t) => ({
              sourceId: t.sourceId || (t.evolved ? 'grove_citadel' : 'totem'),
              evolved: Boolean(t.evolved),
              x: Number(t.x) || 0,
              y: Number(t.y) || 0,
              aimAngle: Number(t.aimAngle) || 0,
              damage: Number(t.damage) || 18,
              fireRate: Number(t.fireRate) || 0.72,
              fireTimer: Number(t.fireTimer) || 0.15,
              range: Number(t.range) || 340,
              burst: Number(t.burst) || 1,
              pierce: Number(t.pierce) || 0,
              auraFireBoost: Number(t.auraFireBoost) || 0,
              life: Math.max(0.1, Number(t.life) || 1),
              maxLife: Math.max(0.1, Number(t.maxLife) || Number(t.life) || 12),
              recoil: 0,
              boosted: Boolean(t.boosted),
              pulsePhase: Number(t.pulsePhase) || 0
            }))
          : [],
        harpEmblemTimer: 0,
        harpEmblemEvolved: false,
        dyingAnim: null,

        enemies: restoredEnemies,
        enemyProjectiles: [],
        playerProjectiles: [],
        starfalls: [],
        firePools: Array.isArray(snap.firePools) ? snap.firePools.map((fp) => ({ ...fp })) : [],
        bananaPeels: Array.isArray(snap.bananaPeels)
          ? snap.bananaPeels.map((b) => ({
              sourceId: b.sourceId || (b.evolved ? 'royal_slip' : 'banana'),
              evolved: Boolean(b.evolved),
              x: Number(b.x) || 0,
              y: Number(b.y) || 0,
              radius: Number(b.radius) || 24,
              damage: Number(b.damage) || 16,
              slipDmg: Number(b.slipDmg) || 46,
              slipDur: Number(b.slipDur) || 0.8,
              slipSpeed: Number(b.slipSpeed) || 420,
              life: Math.max(0.1, Number(b.life) || 1),
              maxLife: Math.max(0.1, Number(b.maxLife) || Number(b.life) || 9),
              rot: Number(b.rot) || 0
            }))
          : [],
        sporeClouds: Array.isArray(snap.sporeClouds)
          ? snap.sporeClouds.map((cl) => ({
              sourceId: cl.sourceId || (cl.evolved ? 'mega_puffball' : 'puffball'),
              evolved: Boolean(cl.evolved),
              x: Number(cl.x) || 0,
              y: Number(cl.y) || 0,
              radius: Number(cl.radius) || 68,
              dps: Number(cl.dps) || 18,
              life: Math.max(0.1, Number(cl.life) || 1),
              maxLife: Math.max(0.1, Number(cl.maxLife) || Number(cl.life) || 3.2),
              tickTimer: Number(cl.tickTimer) || 0.05,
              rot: Number(cl.rot) || 0,
              detonated: Boolean(cl.detonated)
            }))
          : [],
        pancakes: Array.isArray(snap.pancakes)
          ? snap.pancakes.map((p) => ({
              x: Number(p.x) || 0,
              y: Number(p.y) || 0,
              heal: Number(p.heal) || 5,
              life: Math.max(0.1, Number(p.life) || 1),
              maxLife: Math.max(0.1, Number(p.maxLife) || 14),
              bobPhase: Number(p.bobPhase) || 0,
              seed: Number(p.seed) || 0
            }))
          : [],
        shockwaves: [],
        lightningBolts: [],
        prismBeams: [],
        meleeSlashes: [],
        moonClones: Array.isArray(snap.moonClones)
          ? snap.moonClones.map((mc) => ({
              x: Number(mc.x) || 0,
              y: Number(mc.y) || 0,
              facing: mc.facing || 1,
              timer: Number(mc.timer) || 0,
              delay: Number(mc.delay) || 0.58,
              radius: Number(mc.radius) || 122,
              damage: Number(mc.damage) || 56
            }))
          : [],
        bossTelegraphs: [],
        pickups: Array.isArray(snap.pickups) ? snap.pickups.map((pk) => ({ ...pk })) : [],
        chests: Array.isArray(snap.chests) ? snap.chests.map((c) => ({ ...c })) : [],
        particles: [],
        floatTexts: [],
        pawprints: [],
        coverSparks: [],
        flashingProps: [],
        waterRipples: [],
        rustlingProps: [],

        slowMoTimer: 0,
        slowMoDur: 0.45,
        combo: Number(snap.combo) || 0,
        comboTimer: Number(snap.comboTimer) || 0,
        maxCombo: Number(snap.maxCombo) || 0,
        lastComboTier: Number(snap.lastComboTier) || 0,
        bossRush: snap.bossRush ? { ...snap.bossRush, queue: (snap.bossRush.queue || []).slice() } : null,

        spawnTimer: Number(snap.spawnTimer) || 1.2,
        rareScarabTimer: Number(snap.rareScarabTimer) || 40,
        waveEventTimer: Number(snap.waveEventTimer) || 50,
        waveEventIdx: Number(snap.waveEventIdx) || 0,
        waveEliteTimer: Number(snap.waveEliteTimer) || 40,
        waveEliteCount: Number(snap.waveEliteCount) || 0,
        miniBoss1Spawned: Boolean(snap.miniBoss1Spawned),
        miniBoss2Spawned: Boolean(snap.miniBoss2Spawned),
        finalBossSpawned: Boolean(snap.finalBossSpawned),
        nextEndlessBossAt: Number(snap.nextEndlessBossAt) || (mode.durationSec + 140),
        activeBoss,

        shrine: snap.shrine ? { ...snap.shrine } : null,
        nextShrineAt: Number(snap.nextShrineAt) || 60,
        merchant: snap.merchant ? { ...snap.merchant, items: (snap.merchant.items || []).map((it) => ({ ...it })) } : null,
        merchant1Spawned: Boolean(snap.merchant1Spawned),
        merchant2Spawned: Boolean(snap.merchant2Spawned),
        nextEndlessMerchantAt: Number(snap.nextEndlessMerchantAt) || (mode.durationSec + 180),
        pactAltar: snap.pactAltar ? { ...snap.pactAltar, offers: (snap.pactAltar.offers || []).map((of) => ({ ...of })) } : null,
        pact1Spawned: Boolean(snap.pact1Spawned),
        pact2Spawned: Boolean(snap.pact2Spawned),
        nextEndlessPactAt: Number(snap.nextEndlessPactAt) || (mode.durationSec + 220),

        activeBuffs: Array.isArray(snap.activeBuffs) ? snap.activeBuffs.map((b) => ({ ...b, name: b && b.id ? this._localizeBuffName(b.id, b.name) : b.name })) : [],

        phoenixAnim: null,
        evoBannerAnim: null,
        autoSaveTimer: 0,
        stats: null
      };

      if (!this.headless) this.audio = getAudio();
      this._recomputeStats({ silentSynergies: true });
      this.run.player.hp = clamp(Number(sp.hp) || this.run.player.maxHp, 1, this.run.player.maxHp);
      if (Array.isArray(this.run.currentCards)) {
        this.run.currentCards = this.run.currentCards.map((c) => this._refreshCardLocale(c));
      }
      if (this.run.pendingChest) {
        this.run.pendingChest = this._refreshChestLocale(this.run.pendingChest);
      }

      this._audio('unlock');
      this._audio('startMusic', mode.isBossRush ? 'boss' : (stage.biomeStyle || 'meadow'));
      this._audio('setIntensity', activeBoss ? 0.55 : 0.25);

      const savedMode = snap.modeState || 'paused';
      if (savedMode === 'levelup' && Array.isArray(this.run.currentCards) && this.run.currentCards.length > 0) {
        this.modeState = 'levelup';
        this._pushHudUpdate(true);
        this._emit('onLevelUp', {
          level: this.run.player.level,
          cards: this.run.currentCards,
          rerollsLeft: this.run.rerollsLeft,
          banishesLeft: this.run.banishesLeft
        });
      } else if (savedMode === 'chest' && this.run.pendingChest) {
        this.modeState = 'chest';
        this._pushHudUpdate(true);
        this._emit('onChestOpen', this.run.pendingChest);
      } else if (savedMode === 'merchant' && this.run.merchant) {
        this.modeState = 'merchant';
        this._pushHudUpdate(true);
        this._emit('onMerchantOpen', this._buildMerchantPayload());
      } else if (savedMode === 'pact' && this.run.pactAltar) {
        this.modeState = 'pact';
        this._pushHudUpdate(true);
        this._emit('onPactOpen', this._buildPactPayload());
      } else {
        // Bezpiecznie otwórz z pauzą, aby gracz zdążył złapać joystick po powrocie!
        this.modeState = 'paused';
        this._pushHudUpdate(true);
        this._emit('onPauseChange', true, this._buildPauseSummary());
      }

      const resumeTime = `${Math.floor(this.run.elapsed / 60)}:${String(Math.floor(this.run.elapsed % 60)).padStart(2, '0')}`;
      this._emit('onToast', _tr('▶ Wznowiono wyprawę ({stage}, {time})!', '▶ Run resumed ({stage}, {time})!', { stage: stage.name, time: resumeTime }), 'gold');
      return {
        foxId: fox.id,
        stageId: stage.id,
        modeId: mode.id,
        darkMoonIds: rawDarkMoonIds,
        dailyChallenge: daily
      };
    }

    _triggerFoxAnim(kind, dirX, dirY) {
      const r = this.run;
      if (!r || !r.player || !r.player.anim) return;
      const a = r.player.anim;
      const moving = a.moveBlend > 0.35;
      if (kind === 'cast') {
        if (a.castThrottle > 0) return;
        a.castDuration = moving ? 0.20 : 0.26;
        a.castTimer = a.castDuration;
        a.castThrottle = moving ? 1.05 : 0.56;
        a.springVel = Math.max(a.springVel, 1.5);
      } else if (kind === 'claw_lunge') {
        a.lungeTimer = 0.18;
        a.lungeDirX = dirX || r.player.facing || 1;
        a.lungeDirY = dirY || 0;
        a.springVel = Math.max(a.springVel, 3.2);
      } else if (kind === 'tail_spin') {
        a.spinTimer = 0.28;
        a.springVel = Math.max(a.springVel, 3.4);
      } else if (kind === 'dash') {
        a.dashLandTimer = 0;
        a.springVel = 3.8;
      } else if (kind === 'dash_land') {
        a.dashLandTimer = 0.13;
        a.springVel = -3.2;
      } else if (kind === 'hurt') {
        a.hurtTimer = 0.34;
        a.springVel = -3.8;
      } else if (kind === 'ult') {
        a.ultTime = 0;
        a.springVel = 3.2;
      } else if (kind === 'celebrate') {
        a.celebrateTimer = 0.78;
        a.springVel = 3.5;
      }
    }

    triggerDash() {
      const r = this.run;
      if (!r || this.modeState !== 'playing') return false;
      const pl = r.player;
      if (pl.dashCd > 0 || pl.dashTimer > 0) return false;

      let dx = pl.lastDirX;
      let dy = pl.lastDirY;
      const move = this._readMoveInput();
      if (move.len > 0.1) {
        dx = move.x;
        dy = move.y;
      }
      const n = Math.hypot(dx, dy) || 1;
      dx /= n;
      dy /= n;

      // Zając Księżycowy: zostawia świetlisty wybuchowy klon w miejscu startu Susu!
      if (r.fox.bonuses && r.fox.bonuses.dashStarClone) {
        r.moonClones.push({
          x: pl.x,
          y: pl.y,
          facing: pl.facing,
          timer: 0,
          delay: r.fox.bonuses.cloneDelay || 0.58,
          radius: (r.fox.bonuses.cloneRadius || 122) * r.stats.areaMult,
          damage: (r.fox.bonuses.cloneDamage || 56) * r.stats.dmgMult * (1 + r.player.level * 0.08)
        });
      }

      pl.dashDirX = dx;
      pl.dashDirY = dy;
      if (Math.abs(dx) > 0.08) pl.facing = dx < 0 ? -1 : 1;
      pl.dashTimer = 0.22;
      pl.dashCd = pl.dashMaxCd;
      pl.invulnTimer = Math.max(pl.invulnTimer, 0.34);
      this._triggerFoxAnim('dash');

      this._audio('dash');
      const dashPal = r.foxPalette || (r.fox && r.fox.palette) || {};
      this._spawnBurst(pl.x, pl.y, dashPal.accent || '#ffe484', 12, 160);
      this._pushHudUpdate(true);
      return true;
    }

    /* ------------------------------------------------------------------------
       2B. 6 KLASOWYCH WIELKICH CZARÓW (ULTIMATE)
    ------------------------------------------------------------------------ */

    triggerUltimate() {
      const r = this.run;
      if (!r || this.modeState !== 'playing') return false;
      const u = r.ult;
      if (!u || !u.ready || u.active) return false;

      const pl = r.player;
      const foxId = r.fox.id;
      const def = u.def;
      const p = def.params || {};

      u.charge = 0;
      u.ready = false;
      u.active = true;
      u.activeDuration = def.duration || 2.0;
      u.activeTimeLeft = u.activeDuration;
      u.originX = pl.x;
      u.originY = pl.y;
      u.tickTimer = 0;
      u.waveTimer = 0;
      u.wavesFired = 0;
      u.orbits = [];
      u.orbitAngle = 0;
      u.royalKillsAccum = 0;
      u.royalDustEarned = 0;
      r.ultimatesUsed++;

      r.bannerText = _tr('{icon} WIELKI CZAR: {name}!', '{icon} GRAND SPELL: {name}!', { icon: def.icon, name: def.name });
      r.bannerTimer = 2.8;
      this._triggerFoxAnim('ult');

      this._audio('ultimate', foxId);
      this._triggerHitStop(0.04, true);
      this._addShake(0.38, 10);
      this._spawnBurst(pl.x, pl.y, def.color || '#ffe484', 36, 290);

      if (foxId === 'star') {
        // Supernowa Gwiazd: zmiata wszystkie pociski wrogów + ogromne obrażenia AoE na ekranie!
        r.enemyProjectiles.length = 0;
        const rad = (p.shockwaveRadius || 960);
        const baseDmg = (p.screenWideDamage || 320) * r.stats.dmgMult;
        for (const e of r.enemies) {
          if (e.hp <= 0) continue;
          if (distSq(pl.x, pl.y, e.x, e.y) <= (rad + e.radius) ** 2) {
            const mult = e.isBoss ? (p.bossDamageMult || 1.25) : 1.0;
            this._hitEnemy(e, baseDmg * mult, {
              sourceId: 'ultimate',
              color: '#ffe484',
              forceCrit: true,
              knockback: p.knockback || 360,
              fromX: pl.x,
              fromY: pl.y,
              freezeDur: e.isBoss ? 0 : (p.stunDuration || 1.2)
            });
          }
        }
      } else if (foxId === 'lynx') {
        // Burza Pazurów i Liści: +prędkość, krótszy CD Susu, ciągłe cięcie i silny magnes XP
        pl.invulnTimer = Math.max(pl.invulnTimer, p.invulnStartSec || 0.65);
        this._recomputeStats();
      } else if (foxId === 'bear') {
        // Zatrzymanie Czasu Mrozu: zamraża wszystkich wrogów i pociski + początkowe obrażenia
        const initDmg = (p.initialDamage || 105) * r.stats.dmgMult;
        for (const e of r.enemies) {
          if (e.hp <= 0) continue;
          if (distSq(pl.x, pl.y, e.x, e.y) <= 950 * 950) {
            if (!e.isBoss) {
              e.freezeTimer = Math.max(e.freezeTimer, u.activeDuration);
            } else {
              e.slowTimer = Math.max(e.slowTimer, u.activeDuration);
              e.slowFactor = Math.min(e.slowFactor || 1, p.bossSlowFactor || 0.20);
            }
            this._hitEnemy(e, initDmg, { sourceId: 'ultimate', color: '#8ce8ff' });
          }
        }
      } else if (foxId === 'raccoon') {
        // Alchemia Płomienia Feniksa: natychmiastowe leczenie + 3 fale ognia podpalające ekran
        const healAmt = this._healPlayer(pl.maxHp * (p.healPct || 0.12));
        this._addFloatText(pl.x, pl.y - 42, `+${healAmt} HP`, '#78f5ad', 1.3);
        this._audio('heal');
        this._fireFlameUltWave();
        u.wavesFired = 1;
        u.waveTimer = (u.activeDuration / Math.max(1, p.waves || 3));
      } else if (foxId === 'hare') {
        // Taniec Klonów Księżyca: 3.5s nietykalności + 4 orbitujące wybuchowe klony księżycowe
        pl.invulnTimer = Math.max(pl.invulnTimer, u.activeDuration);
        const cloneCount = p.cloneCount || 4;
        for (let i = 0; i < cloneCount; i++) {
          const a = (i / cloneCount) * TAU;
          const orbR = p.orbitRadius || 118;
          u.orbits.push({
            angleOffset: a,
            x: pl.x + Math.cos(a) * orbR,
            y: pl.y + Math.sin(a) * orbR,
            hitCooldowns: new Map()
          });
        }
        this._recomputeStats();
      } else if (foxId === 'beaver') {
        // Forteca Bobra: magnes XP + 2 natychmiastowe szmaragdowe wieżyczki + fale palisady i bonusowy Pył!
        if (p.xpMagnet) {
          for (const pk of r.pickups) {
            if (pk.type === 'xp' || pk.type === 'stardust') pk.magnetized = true;
          }
        }
        const summonMult = (r.fox && r.fox.bonuses && r.fox.bonuses.summonPowerMult) || 1.0;
        const ultTurretLife = 14.0 * summonMult;
        const bonusTurrets = p.bonusTurrets || 2;
        const baseAng = Math.atan2(pl.lastDirY || 0, pl.lastDirX || pl.facing || 1);
        for (let ti = 0; ti < bonusTurrets; ti++) {
          const a = baseAng + (ti === 0 ? -0.95 : 0.95);
          const pt = this._findClearGroundPoint(pl.x + Math.cos(a) * 68, pl.y + Math.sin(a) * 68, 22);
          r.turrets.push({
            sourceId: 'ultimate',
            evolved: true,
            x: pt.x,
            y: pt.y,
            aimAngle: a,
            damage: 44 * r.stats.dmgMult * summonMult,
            fireRate: 0.42,
            fireTimer: 0.08,
            range: 390 * r.stats.areaMult,
            burst: 2,
            pierce: 1,
            auraFireBoost: 0.15,
            life: ultTurretLife,
            maxLife: ultTurretLife,
            recoil: 0,
            boosted: true,
            pulsePhase: Math.random() * TAU
          });
          this._spawnPhysicalBurst(pt.x, pt.y, 'dust_puff', '#9effdf', 5, 95);
          this._spawnBurst(pt.x, pt.y - 12, '#78f0a4', 12, 160);
        }
        this._fireRoyalUltWave();
        u.wavesFired = 1;
        u.waveTimer = (u.activeDuration / Math.max(1, p.waves || 5));
      } else if (foxId === 'badger') {
        // Wielka Uczta Borsuka: potężny 360° BONK zmiatający pociski + 4 placki leczące + szał kuchni!
        if (p.clearEnemyProjectiles) {
          r.enemyProjectiles.length = 0;
        }
        const slamR = (p.slamRadius || 360) * r.stats.areaMult;
        const slamDmg = (p.slamDamage || 245) * r.stats.dmgMult;
        r.shockwaves.push({
          kind: 'synergy_nova',
          x: pl.x,
          y: pl.y,
          radius: slamR,
          color: '#ffd066',
          t: 0,
          dur: 0.56
        });
        for (const e of r.enemies) {
          if (e.hp <= 0) continue;
          if (distSq(pl.x, pl.y, e.x, e.y) <= (slamR + e.radius) ** 2) {
            if (!e.isBoss) {
              e.stunTimer = Math.max(e.stunTimer || 0, p.stunDuration || 1.6);
            }
            this._hitEnemy(e, slamDmg, {
              sourceId: 'ultimate',
              color: '#ffd066',
              forceCrit: true,
              knockback: p.knockback || 440,
              fromX: pl.x,
              fromY: pl.y
            });
          }
        }
        const pancakeCnt = p.pancakes || 4;
        const baseAng = Math.random() * TAU;
        for (let pi = 0; pi < pancakeCnt; pi++) {
          const a = baseAng + (pi / pancakeCnt) * TAU;
          const dist = randRange(58, 108);
          const ppt = this._snapTowardPlayerGround(pl.x + Math.cos(a) * dist, pl.y + Math.sin(a) * dist, 14);
          r.pancakes.push({
            x: ppt.x,
            y: ppt.y,
            heal: p.pancakeHeal || 12,
            life: 14.0,
            bobPhase: Math.random() * TAU
          });
        }
        this._spawnBurst(pl.x, pl.y, '#ffd066', 26, 260);
        this._addFloatText(pl.x, pl.y - 46, _tr('🍳 BONK! UCZTA!', '🍳 BONK! FEAST!'), '#ffe078', 1.35);
        this._recomputeStats();
      }

      this._emit('onToast', `${def.icon} ${def.name}!`, 'gold');
      this._pushHudUpdate(true);
      return true;
    }

    _fireFlameUltWave() {
      const r = this.run;
      const pl = r.player;
      const p = r.ult.def.params || {};
      if (p.clearProjectilesInWave) {
        r.enemyProjectiles.length = 0;
      }
      const waveDmg = (p.waveDamage || 145) * r.stats.dmgMult;
      const burnDps = (p.burnDps || 42) * r.stats.dmgMult;
      const burnDur = p.burnDuration || 4.5;
      for (const e of r.enemies) {
        if (e.hp <= 0) continue;
        if (distSq(pl.x, pl.y, e.x, e.y) <= 880 * 880) {
          e.burnTimer = Math.max(e.burnTimer, burnDur);
          e.burnDps = Math.max(e.burnDps || 0, burnDps);
          e.burnSourceId = 'ultimate';
          this._hitEnemy(e, waveDmg, {
            sourceId: 'ultimate',
            color: '#ff7b3b',
            forceBurn: true,
            knockback: 180,
            fromX: pl.x,
            fromY: pl.y
          });
        }
      }
      this._spawnBurst(pl.x, pl.y, '#ff7b3b', 22, 260);
    }

    _fireRoyalUltWave() {
      const r = this.run;
      const pl = r.player;
      const p = r.ult.def.params || {};
      const rad = (p.waveRadius || 340) * r.stats.areaMult;
      const dmg = (p.waveDamage || 118) * r.stats.dmgMult;
      r.shockwaves.push({
        kind: 'palisade',
        evolved: true,
        sourceId: 'ultimate',
        color: '#78f0a4',
        x: pl.x,
        y: pl.y,
        radius: rad,
        damage: dmg,
        vulnPct: 0.20,
        bonusDustChance: 0.35,
        knockback: 145,
        delay: 0,
        t: 0,
        dur: 0.58,
        hitIds: new Set(),
        magnetDone: false
      });
      this._spawnPhysicalBurst(pl.x, pl.y, 'shell_chip', '#9b6434', 6, 160);
      this._spawnPhysicalBurst(pl.x, pl.y, 'dust_puff', '#9effdf', 5, 115);
      this._audio('spell', 'grove_citadel');
    }

    _updateUltimate(dt) {
      const r = this.run;
      const u = r.ult;
      if (!u || !u.active) return;

      const pl = r.player;
      const foxId = r.fox.id;
      const p = u.def.params || {};

      u.activeTimeLeft -= dt;

      if (foxId === 'lynx') {
        // Ciągły wir pazurów i liści tnący wrogów wokół i wciągający XP
        const pullR2 = (p.pullXpRadius || 720) ** 2;
        for (const pk of r.pickups) {
          if ((pk.type === 'xp' || pk.type === 'stardust') && !pk.magnetized) {
            if (distSq(pl.x, pl.y, pk.x, pk.y) <= pullR2) pk.magnetized = true;
          }
        }
        u.tickTimer -= dt;
        if (u.tickTimer <= 0) {
          u.tickTimer = p.tickInterval || 0.22;
          const vRad = (p.vortexRadius || 215) * r.stats.areaMult;
          const dmg = (p.tickDamage || 52) * r.stats.dmgMult;
          for (const e of r.enemies) {
            if (e.hp <= 0) continue;
            if (distSq(pl.x, pl.y, e.x, e.y) <= (vRad + e.radius) ** 2) {
              this._hitEnemy(e, dmg, {
                sourceId: 'ultimate',
                color: '#ff9d47',
                knockback: 95,
                fromX: pl.x,
                fromY: pl.y
              });
            }
          }
        }
      } else if (foxId === 'bear') {
        // Utrzymuj zamrożenie wrogów w zasięgu ekranu podczas Zatrzymania Czasu Mrozu
        for (const e of r.enemies) {
          if (e.hp <= 0) continue;
          if (distSq(pl.x, pl.y, e.x, e.y) <= 950 * 950) {
            if (!e.isBoss) {
              e.freezeTimer = Math.max(e.freezeTimer, 0.25);
            } else {
              e.slowTimer = Math.max(e.slowTimer, 0.25);
              e.slowFactor = Math.min(e.slowFactor || 1, p.bossSlowFactor || 0.20);
            }
          }
        }
      } else if (foxId === 'raccoon') {
        const totalWaves = p.waves || 3;
        if (u.wavesFired < totalWaves) {
          u.waveTimer -= dt;
          if (u.waveTimer <= 0) {
            u.wavesFired++;
            u.waveTimer = u.activeDuration / totalWaves;
            this._fireFlameUltWave();
          }
        }
      } else if (foxId === 'hare') {
        pl.invulnTimer = Math.max(pl.invulnTimer, 0.25);
        u.orbitAngle += (p.orbitSpeed || 4.4) * dt;
        const orbR = (p.orbitRadius || 118) * r.stats.areaMult;
        const touchDmg = (p.cloneExplosionDamage || 175) * 0.42 * r.stats.dmgMult;
        for (const cl of u.orbits) {
          const a = u.orbitAngle + cl.angleOffset;
          cl.x = pl.x + Math.cos(a) * orbR;
          cl.y = pl.y + Math.sin(a) * orbR;
          for (const e of r.enemies) {
            if (e.hp <= 0) continue;
            const prev = cl.hitCooldowns.get(e) || -99;
            if (r.elapsed - prev < 0.35) continue;
            if (distSq(cl.x, cl.y, e.x, e.y) <= (32 + e.radius) ** 2) {
              cl.hitCooldowns.set(e, r.elapsed);
              this._hitEnemy(e, touchDmg, { sourceId: 'ultimate', color: '#c2d8ff' });
            }
          }
        }
      } else if (foxId === 'beaver') {
        const totalWaves = p.waves || 5;
        if (u.wavesFired < totalWaves) {
          u.waveTimer -= dt;
          if (u.waveTimer <= 0) {
            u.wavesFired++;
            u.waveTimer = u.activeDuration / totalWaves;
            this._fireRoyalUltWave();
          }
        }
      }

      if (u.activeTimeLeft <= 0) {
        // Zakończenie Wielkiego Czaru
        if (foxId === 'hare' && u.orbits.length > 0) {
          const expR = (p.cloneExplosionRadius || 150) * r.stats.areaMult;
          const expDmg = (p.cloneExplosionDamage || 175) * r.stats.dmgMult;
          for (const cl of u.orbits) {
            r.shockwaves.push({ kind: 'moon_burst', x: cl.x, y: cl.y, radius: expR, t: 0, dur: 0.44 });
            this._spawnBurst(cl.x, cl.y, '#c2d8ff', 18, 220);
            for (const e of r.enemies) {
              if (e.hp <= 0) continue;
              if (distSq(cl.x, cl.y, e.x, e.y) <= (expR + e.radius) ** 2) {
                this._hitEnemy(e, expDmg, {
                  sourceId: 'ultimate',
                  color: '#c2d8ff',
                  knockback: 210,
                  fromX: cl.x,
                  fromY: cl.y
                });
              }
            }
          }
          this._audio('spell', 'starfall');
        }
        u.active = false;
        u.activeTimeLeft = 0;
        u.orbits = [];
        this._recomputeStats();
        this._pushHudUpdate(true);
      }
    }

    /* ------------------------------------------------------------------------
       2C. SPOTKANIA W TRAKCIE RUNDY: BORSUK-ALCHEMIK I OŁTARZ PAKTU
    ------------------------------------------------------------------------ */

    _buildMerchantPayload() {
      const r = this.run;
      if (!r || !r.merchant) return null;
      const pl = r.player;
      const data = getData();
      const curLang = getActiveLang();
      if (!r.merchant.greeting || r.merchant.greetingLang !== curLang) {
        r.merchant.greeting = pickMerchantGreeting(r.fox && r.fox.id);
        r.merchant.greetingLang = curLang;
      }
      const roundedHp = Math.max(0, Math.round(pl.hp));
      const items = r.merchant.items.map((it, idx) => {
        const live = data && Array.isArray(data.MERCHANT_ITEMS)
          ? data.MERCHANT_ITEMS.find((m) => m.id === it.id)
          : null;
        const hpCost = it.costType === 'hp_pct' ? Math.max(1, Math.round(roundedHp * (it.hpCostPct || 0.20))) : 0;
        const canAfford = !it.bought && (it.costType === 'hp_pct' ? roundedHp > hpCost : r.stardustInRun >= it.cost);
        return {
          index: idx,
          id: it.id,
          name: (live && live.name) || it.name,
          icon: it.icon,
          iconSrc: it.iconSrc || null,
          color: it.color,
          costType: it.costType,
          cost: it.cost,
          hpCostPct: it.hpCostPct || 0,
          hpCost,
          shortEffect: (live && live.shortEffect) || it.shortEffect,
          description: (live && live.description) || it.description,
          bought: Boolean(it.bought),
          canAfford
        };
      });
      return {
        foxId: r.fox ? r.fox.id : 'star',
        stardustInRun: Math.round(r.stardustInRun),
        hp: roundedHp,
        maxHp: Math.round(pl.maxHp),
        greeting: r.merchant.greeting,
        items
      };
    }

    _buildPactPayload() {
      const r = this.run;
      if (!r || !r.pactAltar) return null;
      const data = getData();
      const offers = (r.pactAltar.offers || []).map((of) => {
        const live = data && Array.isArray(data.PACT_OFFERS)
          ? data.PACT_OFFERS.find((p) => p.id === of.id)
          : null;
        if (!live) return { ...of };
        return {
          ...of,
          name: live.name,
          rewardText: live.rewardText,
          costText: live.costText,
          description: live.description
        };
      });
      return {
        hp: Math.max(0, Math.round(r.player.hp)),
        maxHp: r.player.maxHp,
        offers
      };
    }

    buyMerchantItem(idx) {
      const r = this.run;
      if (!r || this.modeState !== 'merchant' || !r.merchant) return false;
      const item = r.merchant.items[idx];
      if (!item || item.bought) return false;

      const pl = r.player;
      const data = getData();

      if (item.costType === 'hp_pct') {
        const roundedHp = Math.max(0, Math.round(pl.hp));
        const hpCost = Math.max(1, Math.round(roundedHp * (item.hpCostPct || 0.20)));
        if (roundedHp <= hpCost) {
          this._emit('onToast', _tr('❤️ Zbyt mało HP na Przeklętą Fiolkę!', '❤️ Not enough HP for the Cursed Vial!'), 'danger');
          return false;
        }
        pl.hp = Math.max(1, roundedHp - hpCost);
        this._addFloatText(pl.x, pl.y - 34, `-${hpCost} HP`, '#ff5e7e', 1.15);
      } else {
        if (r.stardustInRun < item.cost) {
          this._emit('onToast', _tr('✨ Za mało Gwiezdnego Pyłu w tej rundzie!', '✨ Not enough Stardust this run!'), 'info');
          return false;
        }
        r.stardustInRun -= item.cost;
      }

      item.bought = true;
      r.merchantPurchases++;
      this._audio('shopBuy');

      const eff = item.effect || {};
      if (eff.type === 'heal_pct') {
        const healAmt = this._healPlayer(pl.maxHp * (eff.value || 0.65));
        this._addFloatText(pl.x, pl.y - 38, `+${healAmt} HP`, '#7ef2a6', 1.25);
        this._audio('heal');
        this._emit('onToast', _tr('🧪 Eliksir Pełni przywrócił +{amt} HP!', '🧪 Full Moon Elixir restored +{amt} HP!', { amt: healAmt }), 'gold');
      } else if (eff.type === 'upgrade_random_weapon') {
        const upgradeable = [];
        for (const wId of r.weaponOrder) {
          if (r.evolutions[wId]) continue;
          const wDef = data && data.WEAPONS[wId];
          if (wDef && (r.weapons[wId] || 0) < wDef.maxLevel) upgradeable.push({ kind: 'weapon', def: wDef });
        }
        if (upgradeable.length > 0) {
          const pick = upgradeable[randInt(0, upgradeable.length - 1)];
          r.weapons[pick.def.id] = (r.weapons[pick.def.id] || 0) + 1;
          this._emit('onToast', _tr('📜 Zwój Mistrzostwa: {icon} {name} Poz. {lvl}!', '📜 Scroll of Mastery: {icon} {name} Lv. {lvl}!', { icon: pick.def.icon, name: pick.def.name, lvl: r.weapons[pick.def.id] }), 'gold');
        } else {
          // Fallback jeśli bronie wymaksowane — ulepsz losowy relikt lub daj +15% obrażeń
          const passUp = [];
          for (const pId of r.passiveOrder) {
            const pDef = data && data.PASSIVES[pId];
            if (pDef && (r.passives[pId] || 0) < pDef.maxLevel) passUp.push(pDef);
          }
          if (passUp.length > 0) {
            const pickP = passUp[randInt(0, passUp.length - 1)];
            r.passives[pickP.id] = (r.passives[pickP.id] || 0) + 1;
            this._emit('onToast', _tr('📜 Zwój Mistrzostwa: {icon} {name} Poz. {lvl}!', '📜 Scroll of Mastery: {icon} {name} Lv. {lvl}!', { icon: pickP.icon, name: pickP.name, lvl: r.passives[pickP.id] }), 'gold');
          } else {
            r.runBonuses.dmgPct += 0.15;
            this._emit('onToast', _tr('📜 Zwój Mistrzostwa: +15% obrażeń do końca rundy!', '📜 Scroll of Mastery: +15% damage for the rest of the run!'), 'gold');
          }
        }
      } else if (eff.type === 'open_chest') {
        r.queuedPocketChests = (r.queuedPocketChests || 0) + 1;
        this._emit('onToast', _tr('🎁 Kieszonkowa Skrzynia kupiona! Otworzy się po wyjściu z kramu!', '🎁 Pocket Chest purchased! It will open once you leave the stall!'), 'gold');
      } else if (eff.type === 'magnet_all_and_buff') {
        for (const pk of r.pickups) {
          if (pk.type === 'xp' || pk.type === 'stardust') pk.magnetized = true;
        }
        r.runBonuses.pickupRadiusPct += (eff.pickupRadiusPct || 0.25);
        this._audio('magnet');
        this._emit('onToast', _tr('🧲 Złoty Magnes Borsuka: całe XP leci do bohatera (+25% zasięgu)!', "🧲 Badger's Golden Magnet: all XP rushes to you (+25% pickup radius)!"), 'gold');
      } else if (eff.type === 'buff_damage') {
        r.runBonuses.dmgPct += (eff.dmgPct || 0.35);
        this._emit('onToast', _tr('⚗️ Przeklęta Fiolka Furii: +35% obrażeń do końca rundy!', '⚗️ Cursed Fury Vial: +35% damage for the rest of the run!'), 'gold');
      } else if (eff.type === 'buff_speed_haste') {
        r.runBonuses.speedPct += (eff.speedPct || 0.15);
        r.runBonuses.cdReductionPct += (eff.cooldownReductionPct || 0.12);
        this._emit('onToast', _tr('⚡ Esencja Szybkości: +15% prędkości i -12% CD!', '⚡ Essence of Swiftness: +15% move speed & -12% CD!'), 'gold');
      }

      this._recomputeStats();
      const payload = this._buildMerchantPayload();
      this._emit('onMerchantOpen', payload);
      this._pushHudUpdate(true);
      return true;
    }

    closeMerchantModal() {
      const r = this.run;
      if (!r || this.modeState !== 'merchant') return false;
      r.merchant = null;

      if ((r.queuedPocketChests || 0) > 0) {
        r.queuedPocketChests--;
        this._openTreasureChest({ stardust: 0, fromMerchant: true });
      } else if (r.queuedChests > 0) {
        r.queuedChests--;
        this._openTreasureChest({ stardust: 10 });
      } else if (r.pendingLevelUps > 0) {
        this._openNextLevelUp();
      } else {
        this.modeState = 'playing';
      }
      this._pushHudUpdate(true);
      this.saveSessionSnapshot();
      return true;
    }

    acceptPact(idx) {
      const r = this.run;
      if (!r || this.modeState !== 'pact' || !r.pactAltar) return false;
      const offer = r.pactAltar.offers[idx];
      if (!offer) return false;

      const pl = r.player;
      const altarX = r.pactAltar.x;
      const altarY = r.pactAltar.y;
      r.pactAltar = null;
      r.pactsAccepted++;

      this._audio('pactAccept');
      this._spawnBurst(altarX, altarY, offer.color || '#c084fc', 30, 240);
      this._addShake(0.28, 7);

      let shouldOpenChest = false;

      if (offer.id === 'blood_pact') {
        r.runBonuses.maxHpMult *= (1 - (offer.risk && offer.risk.maxHpPctLoss || 0.25));
        const dust = (offer.reward && offer.reward.stardust) || 22;
        r.stardustInRun += dust;
        shouldOpenChest = true;
        this._emit('onToast', _tr('🩸 Pakt Krwi zawarty! -25% maks. HP, +{dust} ✨ i Skrzynia Skarbów!', '🩸 Blood Pact sealed! -25% max HP, +{dust} ✨ & Treasure Chest!', { dust }), 'gold');
      } else if (offer.id === 'wrath_pact') {
        r.runBonuses.dmgPct += (offer.reward && offer.reward.dmgPct) || 0.40;
        r.runBonuses.pactEnemySpeedMult *= (offer.risk && offer.risk.enemySpeedMult) || 1.20;
        this._emit('onToast', _tr('🔥 Pakt Gniewu: +40% obrażeń (wrogowie +20% szybsi)!', '🔥 Pact of Wrath: +40% damage (enemies +20% faster)!'), 'gold');
      } else if (offer.id === 'hunter_pact') {
        r.runBonuses.eliteChestDrop = true;
        r.runBonuses.eliteStardustDrop = Math.max(r.runBonuses.eliteStardustDrop, (offer.reward && offer.reward.eliteStardustDrop) || 25);
        const count = (offer.risk && offer.risk.spawnElites) || 2;
        const pool = r.stage.enemyPool || ['mushroom'];
        for (let k = 0; k < count; k++) {
          const a = (k / count) * TAU + Math.random() * 0.5;
          const typeId = pool[Math.min(pool.length - 1, Math.max(0, pool.length - 1 - (k % 2)))];
          this._spawnEnemy(typeId, altarX + Math.cos(a) * 180, altarY + Math.sin(a) * 180, {
            allowNear: true,
            isElite: true,
            isPactElite: true,
            eliteDropsChest: k === 0,
            hpMult: 3.8,
            speedMult: 1.15,
            sizeMult: 1.38
          });
        }
        this._emit('onToast', _tr('🎯 Pakt Łowcy: przyzwano 2 Elity! (1. = Skrzynia, 2. = +25 ✨ i Magnes!)', "🎯 Hunter's Pact: 2 Elites summoned! (1st = Chest, 2nd = +25 ✨ & Magnet!)"), 'gold');
      } else if (offer.id === 'golden_storm_pact') {
        r.ult.charge = r.ult.maxCharge;
        r.ult.ready = true;
        r.runBonuses.stardustPct += (offer.reward && offer.reward.stardustPct) || 0.30;
        r.runBonuses.pactEnemyDmgMult *= (offer.risk && offer.risk.enemyDmgMult) || 1.20;
        this._audio('ultReady');
        this._emit('onToast', _tr('⚡ Pakt Złotej Burzy: Wielki Czar 100% i +30% Pyłu (wrogowie +20% dmg)!', '⚡ Golden Storm Pact: Grand Spell 100% & +30% Stardust (enemies +20% dmg)!'), 'gold');
      } else if (offer.id === 'rebirth_pact') {
        r.runBonuses.maxHpMult *= (1 - (offer.risk && offer.risk.maxHpPctLoss || 0.15));
        pl.revivesLeft += (offer.reward && offer.reward.extraRevives) || 1;
        this._emit('onToast', _tr('🪶 Pakt Odrodzenia: +1 Odrodzenie Feniksa (-15% maks. HP)!', '🪶 Pact of Rebirth: +1 Phoenix Revival (-15% max HP)!'), 'gold');
      }

      this._recomputeStats();

      if (shouldOpenChest) {
        this._openTreasureChest({ stardust: 10 });
      } else if (r.pendingLevelUps > 0) {
        this._openNextLevelUp();
      } else {
        this.modeState = 'playing';
      }
      this._pushHudUpdate(true);
      this.saveSessionSnapshot();
      return true;
    }

    declinePact() {
      const r = this.run;
      if (!r || this.modeState !== 'pact') return false;
      r.pactAltar = null;
      if (r.pendingLevelUps > 0) {
        this._openNextLevelUp();
      } else {
        this.modeState = 'playing';
      }
      this._pushHudUpdate(true);
      this.saveSessionSnapshot();
      return true;
    }

    /* ------------------------------------------------------------------------
       3. AWANS POZIOMU, KARTY, PRZELOSOWANIE, WYGNANIE, SKRZYNIE
    ------------------------------------------------------------------------ */

    _buildLimitBreakPool(r) {
      const rb = (r && r.runBonuses) || {};
      const lbTotal = rb.limitBreakTotal || 0;
      const nextXpPct = (lbTotal + 1) * 25;
      const lbDmgLvl = (rb.limitBreakDmg || 0) + 1;
      const lbAreaLvl = (rb.limitBreakArea || 0) + 1;
      const lbCdLvl = (rb.limitBreakCd || 0) + 1;
      const canLbCd = (rb.cdReductionPct || 0) < 0.36;

      return [
        {
          kind: 'limitbreak',
          id: 'lb_damage',
          name: _tr('Przełamanie Mocy', 'Limit Break: Might'),
          icon: '🔥',
          color: '#ff7e5f',
          rarity: 'epic',
          tag: `LIMIT BREAK +${lbDmgLvl}`,
          desc: _tr(
            'Trwale zwiększa obrażenia wszystkich zaklęć o +8% (koszt kolejnego poziomu: +{pct}% XP).',
            'Permanently increases all spell damage by +8% (next level cost: +{pct}% XP).',
            { pct: nextXpPct }
          ),
          pairHint: _tr('⚡ Stackuje się bez limitu ponad Poz. 5', '⚡ Stacks infinitely beyond Lv. 5'),
          evoHint: null
        },
        {
          kind: 'limitbreak',
          id: 'lb_area',
          name: _tr('Przełamanie Zasięgu', 'Limit Break: Reach'),
          icon: '🌌',
          color: '#7ee0ff',
          rarity: 'epic',
          tag: `LIMIT BREAK +${lbAreaLvl}`,
          desc: _tr(
            'Trwale zwiększa obszar i zasięg zaklęć o +7% (koszt kolejnego poziomu: +{pct}% XP).',
            'Permanently increases all spell area and reach by +7% (next level cost: +{pct}% XP).',
            { pct: nextXpPct }
          ),
          pairHint: _tr('⚡ Stackuje się bez limitu ponad Poz. 5', '⚡ Stacks infinitely beyond Lv. 5'),
          evoHint: null
        },
        canLbCd
          ? {
              kind: 'limitbreak',
              id: 'lb_cooldown',
              name: _tr('Przełamanie Tempa', 'Limit Break: Haste'),
              icon: '⚡',
              color: '#ffe066',
              rarity: 'epic',
              tag: `LIMIT BREAK +${lbCdLvl}`,
              desc: _tr(
                'Trwale skraca czas odnowienia zaklęć o -4% (koszt kolejnego poziomu: +{pct}% XP).',
                'Permanently reduces all spell cooldowns by -4% (next level cost: +{pct}% XP).',
                { pct: nextXpPct }
              ),
              pairHint: _tr('⚡ Stackuje się aż do limitu tempa', '⚡ Stacks up to the haste cap'),
              evoHint: null
            }
          : {
              kind: 'limitbreak',
              id: 'lb_crit',
              name: _tr('Przełamanie Krytyka', 'Limit Break: Crit'),
              icon: '🎯',
              color: '#ffd166',
              rarity: 'epic',
              tag: `LIMIT BREAK +${lbTotal + 1}`,
              desc: _tr(
                'Trwale dodaje +5% szansy na krytyk i +10% obrażeń krytycznych (kolejny poziom: +{pct}% XP).',
                'Permanently adds +5% crit chance and +10% crit damage (next level cost: +{pct}% XP).',
                { pct: nextXpPct }
              ),
              pairHint: _tr('⚡ Stackuje się bez limitu ponad Poz. 5', '⚡ Stacks infinitely beyond Lv. 5'),
              evoHint: null
            }
      ];
    }

    _buildFillerPool() {
      return [
        {
          kind: 'heal',
          id: 'meadow_feast',
          name: _tr('Miodowa Uczta Polany', 'Glade Honey Feast'),
          icon: '🍓',
          color: '#78f0a8',
          rarity: 'rare',
          tag: _tr('LECZENIE', 'HEALING'),
          desc: _tr(
            'Przywraca 45% maksymalnego zdrowia i rozsyła falę ochronną odpychającą wrogów.',
            'Restores 45% max HP and unleashes a protective wave pushing enemies back.'
          ),
          pairHint: '',
          evoHint: null
        },
        {
          kind: 'stardust',
          id: 'star_cache',
          name: _tr('Garść Gwiezdnego Pyłu', 'Handful of Stardust'),
          icon: '✨',
          color: '#ffe066',
          rarity: 'epic',
          tag: _tr('SKARB', 'TREASURE'),
          desc: _tr(
            'Dodaje +25 Gwiezdnego Pyłu do łupów wyprawy oraz +500 pkt wyniku.',
            'Adds +25 Stardust to your expedition loot and +500 score points.'
          ),
          pairHint: '',
          evoHint: null
        },
        {
          kind: 'heal',
          id: 'starlight_blessing',
          name: _tr('Błogosławieństwo Świetlików', 'Firefly Blessing'),
          icon: '🌟',
          color: '#9ee8ff',
          rarity: 'epic',
          tag: _tr('WZMOCNIENIE', 'BUFF'),
          desc: _tr(
            'Odnawia 30% HP oraz zwiększa obrażenia o +20% na 25 sekund.',
            'Restores 30% HP and boosts damage by +20% for 25 seconds.'
          ),
          pairHint: '',
          evoHint: null
        },
        {
          kind: 'utility',
          id: 'wind_surge',
          name: _tr('Zryw Leśnego Wiatru', 'Woodland Wind Surge'),
          icon: '🍃',
          color: '#7ef2a6',
          rarity: 'rare',
          tag: _tr('IMPULS', 'SURGE'),
          desc: _tr(
            'Zwiększa prędkość o +22% na 30 s i przyciąga wszystkie kryształy XP oraz Pył na mapie.',
            'Boosts move speed by +22% for 30 s and pulls every XP gem and Stardust on the map.'
          ),
          pairHint: '',
          evoHint: null
        },
        {
          kind: 'utility',
          id: 'ult_overcharge',
          name: _tr('Astralne Przeładowanie', 'Astral Overcharge'),
          icon: '🌠',
          color: '#c89cff',
          rarity: 'epic',
          tag: _tr('WIELKI CZAR', 'GRAND SPELL'),
          desc: _tr(
            'Natychmiast ładuje +60% paska Wielkiego Czaru i odnawia 20% maksymalnego HP.',
            'Instantly charges +60% of your Grand Spell gauge and restores 20% max HP.'
          ),
          pairHint: '',
          evoHint: null
        },
        {
          kind: 'utility',
          id: 'iron_bark_tonic',
          name: _tr('Nektar Żelaznej Kory', 'Ironbark Nectar'),
          icon: '🛡️',
          color: '#f2b866',
          rarity: 'rare',
          tag: _tr('WYTRZYMAŁOŚĆ', 'VITALITY'),
          desc: _tr(
            'Trwale zwiększa maksymalne zdrowie o +18 HP i natychmiast przywraca 25% HP.',
            'Permanently increases max HP by +18 and instantly restores 25% HP.'
          ),
          pairHint: '',
          evoHint: null
        }
      ];
    }

    _refreshCardLocale(card) {
      if (!card || !this.run) return card;
      const r = this.run;
      const data = getData();
      const metaStore = this._getMetaStore();

      if (card.kind === 'evolution' && data && data.EVOLUTIONS && data.EVOLUTIONS[card.id]) {
        const evo = data.EVOLUTIONS[card.id];
        const wDef = data.WEAPONS && data.WEAPONS[evo.weaponId];
        const pDef = data.PASSIVES && data.PASSIVES[evo.passiveId];
        return {
          ...card,
          name: evo.name,
          tag: _tr('✨ EWOLUCJA!', '✨ EVOLUTION!'),
          desc: evo.description,
          pairHint: _tr('🌟 Połączenie: {w} + {p}', '🌟 Combo: {w} + {p}', { w: wDef ? wDef.name : evo.weaponId, p: pDef ? pDef.name : evo.passiveId })
        };
      }
      if (card.kind === 'weapon' && data && data.WEAPONS && data.WEAPONS[card.id]) {
        const w = data.WEAPONS[card.id];
        const curLvl = r.weapons[w.id] || 0;
        const nextLvl = Math.min(w.maxLevel || 5, curLvl + 1);
        const pDef = w.pairPassiveId ? data.PASSIVES[w.pairPassiveId] : null;
        const eDef = w.evolutionId ? data.EVOLUTIONS[w.evolutionId] : null;
        let pairHint = '';
        let evoHint = null;
        if (pDef && eDef) {
          const hasPair = (r.passives[pDef.id] || 0) > 0;
          pairHint = hasPair
            ? _tr('✨ Para gotowa: {icon} {pName} → {eName}', '✨ Pair ready: {icon} {pName} → {eName}', { icon: pDef.icon, pName: pDef.name, eName: eDef.name })
            : _tr('🔗 Ewolucja z: {icon} {pName} → {eName}', '🔗 Evolves with: {icon} {pName} → {eName}', { icon: pDef.icon, pName: pDef.name, eName: eDef.name });
          evoHint = {
            partnerId: pDef.id,
            partnerName: pDef.name,
            partnerIcon: pDef.icon,
            partnerIconSrc: pDef.iconSrc || null,
            evoId: eDef.id,
            evoName: eDef.name,
            evoIcon: eDef.icon,
            evoIconSrc: eDef.iconSrc || null,
            ownedPartner: hasPair
          };
        }
        return {
          ...card,
          name: w.name,
          tag: curLvl === 0 ? _tr('NOWE ZAKLĘCIE', 'NEW SPELL') : _tr('POZ. {lvl}', 'LV. {lvl}', { lvl: nextLvl }),
          desc: w.levelDescs[nextLvl - 1] || w.shortDesc,
          pairHint,
          evoHint,
          synergyHint: this._buildSynergyHint(w.id)
        };
      }
      if (card.kind === 'passive' && data && data.PASSIVES && data.PASSIVES[card.id]) {
        const p = data.PASSIVES[card.id];
        const curLvl = r.passives[p.id] || 0;
        const nextLvl = Math.min(p.maxLevel || 5, curLvl + 1);
        const pairedEvos = (data.EVOLUTIONS_LIST || []).filter((e) => e.passiveId === p.id && data.WEAPONS[e.weaponId]);
        const ownedReadyEvos = pairedEvos
          .filter((e) => (r.weapons[e.weaponId] || 0) > 0 && !r.evolutions[e.weaponId])
          .sort((a, b) => (r.weapons[b.weaponId] || 0) - (r.weapons[a.weaponId] || 0));
        let pairHint = '';
        let evoHint = null;
        if (pairedEvos.length > 0) {
          if (ownedReadyEvos.length > 0) {
            const primary = ownedReadyEvos[0];
            const w0 = data.WEAPONS[primary.weaponId];
            const partnerNames = ownedReadyEvos.map((ev, idx) => {
              const wd = data.WEAPONS[ev.weaponId];
              return idx === 0 ? wd.name : `${wd.icon} ${wd.name}`;
            }).join(', ');
            const evoLabel = ownedReadyEvos.length > 1
              ? `${primary.name} (+${ownedReadyEvos.length - 1})`
              : primary.name;
            pairHint = _tr('✨ Ewoluuje: {icon} {names} → {evo}', '✨ Evolves: {icon} {names} → {evo}', { icon: w0.icon, names: partnerNames, evo: evoLabel });
            evoHint = {
              partnerId: w0.id,
              partnerName: partnerNames,
              partnerIcon: w0.icon,
              partnerIconSrc: w0.iconSrc || null,
              evoId: primary.id,
              evoName: evoLabel,
              evoIcon: primary.icon,
              evoIconSrc: primary.iconSrc || null,
              ownedPartner: true,
              allPairs: ownedReadyEvos.map((ev) => ({ weaponId: ev.weaponId, evoId: ev.id, evoName: ev.name }))
            };
          } else {
            const visiblePairs = pairedEvos.filter((ev) => !metaStore || typeof metaStore.isWeaponUnlocked !== 'function' || metaStore.isWeaponUnlocked(ev.weaponId));
            const displayPairs = visiblePairs.length > 0 ? visiblePairs : pairedEvos;
            const firstW = data.WEAPONS[displayPairs[0].weaponId];
            const partnerNames = displayPairs.map((ev, idx) => {
              const wd = data.WEAPONS[ev.weaponId];
              return idx === 0 ? wd.name : `${wd.icon} ${wd.name}`;
            }).join(', ');
            pairHint = _tr('🔗 Para dla: {icon} {names}', '🔗 Pairs with: {icon} {names}', { icon: firstW.icon, names: partnerNames });
            evoHint = {
              partnerId: firstW.id,
              partnerName: partnerNames,
              partnerIcon: firstW.icon,
              partnerIconSrc: firstW.iconSrc || null,
              evoId: displayPairs[0].id,
              evoName: displayPairs[0].name,
              evoIcon: displayPairs[0].icon,
              evoIconSrc: displayPairs[0].iconSrc || null,
              ownedPartner: false,
              allPairs: displayPairs.map((ev) => ({ weaponId: ev.weaponId, evoId: ev.id, evoName: ev.name }))
            };
          }
        }
        return {
          ...card,
          name: p.name,
          tag: curLvl === 0 ? _tr('NOWY RELIKT', 'NEW RELIC') : _tr('POZ. {lvl}', 'LV. {lvl}', { lvl: nextLvl }),
          desc: p.levelDescs[nextLvl - 1] || p.descPerLevel,
          pairHint,
          evoHint
        };
      }
      if (card.kind === 'limitbreak') {
        const rb = r.runBonuses || {};
        const lbTotal = rb.limitBreakTotal || 0;
        const nextXpPct = (lbTotal + 1) * 25;
        if (card.id === 'lb_damage') {
          return {
            ...card,
            name: _tr('Przełamanie Mocy', 'Limit Break: Might'),
            desc: _tr('Trwale zwiększa obrażenia wszystkich zaklęć o +8% (koszt kolejnego poziomu: +{pct}% XP).', 'Permanently increases all spell damage by +8% (next level cost: +{pct}% XP).', { pct: nextXpPct }),
            pairHint: _tr('⚡ Stackuje się bez limitu ponad Poz. 5', '⚡ Stacks infinitely beyond Lv. 5')
          };
        }
        if (card.id === 'lb_area') {
          return {
            ...card,
            name: _tr('Przełamanie Zasięgu', 'Limit Break: Reach'),
            desc: _tr('Trwale zwiększa obszar i zasięg zaklęć o +7% (koszt kolejnego poziomu: +{pct}% XP).', 'Permanently increases all spell area and reach by +7% (next level cost: +{pct}% XP).', { pct: nextXpPct }),
            pairHint: _tr('⚡ Stackuje się bez limitu ponad Poz. 5', '⚡ Stacks infinitely beyond Lv. 5')
          };
        }
        if (card.id === 'lb_cooldown') {
          return {
            ...card,
            name: _tr('Przełamanie Tempa', 'Limit Break: Haste'),
            desc: _tr('Trwale skraca czas odnowienia zaklęć o -4% (koszt kolejnego poziomu: +{pct}% XP).', 'Permanently reduces all spell cooldowns by -4% (next level cost: +{pct}% XP).', { pct: nextXpPct }),
            pairHint: _tr('⚡ Stackuje się aż do limitu tempa', '⚡ Stacks up to the haste cap')
          };
        }
        if (card.id === 'lb_crit') {
          return {
            ...card,
            name: _tr('Przełamanie Krytyka', 'Limit Break: Crit'),
            desc: _tr('Trwale dodaje +5% szansy na krytyk i +10% obrażeń krytycznych (kolejny poziom: +{pct}% XP).', 'Permanently adds +5% crit chance and +10% crit damage (next level cost: +{pct}% XP).', { pct: nextXpPct }),
            pairHint: _tr('⚡ Stackuje się bez limitu ponad Poz. 5', '⚡ Stacks infinitely beyond Lv. 5')
          };
        }
      }
      const fillerMatch = this._buildFillerPool().find((f) => f.id === card.id);
      if (fillerMatch) {
        return { ...card, name: fillerMatch.name, tag: fillerMatch.tag, desc: fillerMatch.desc };
      }
      return card;
    }

    _refreshChestLocale(chestPayload) {
      if (!chestPayload || typeof chestPayload !== 'object') return chestPayload;
      const data = getData();
      const tier = Number(chestPayload.tier) || 1;
      const tierLabel = tier >= 5
        ? _tr('👑 LEGENDARNA PIĘCIOKROTNA SKRZYNIA!', '👑 LEGENDARY QUINTUPLE CHEST!')
        : tier >= 3
          ? _tr('✨ POTRÓJNA ZŁOTA SKRZYNIA!', '✨ TRIPLE GOLDEN CHEST!')
          : _tr('🎁 ZŁOTA SKRZYNIA SKARBÓW', '🎁 GOLDEN TREASURE CHEST');
      const items = Array.isArray(chestPayload.items)
        ? chestPayload.items.map((it) => {
            if (!it) return it;
            if (it.kind === 'evolution' && data && data.EVOLUTIONS && data.EVOLUTIONS[it.id]) {
              const ev = data.EVOLUTIONS[it.id];
              return { ...it, name: ev.name, tag: _tr('✨ EWOLUCJA!', '✨ EVOLUTION!'), desc: ev.description };
            }
            if (it.kind === 'weapon' && data && data.WEAPONS && data.WEAPONS[it.id]) {
              const w = data.WEAPONS[it.id];
              const m = /(\d+)/.exec(String(it.tag || ''));
              const lvl = m ? Number(m[1]) : 1;
              const isNew = /NOWE|NEW/i.test(String(it.tag || ''));
              return {
                ...it,
                name: w.name,
                tag: isNew ? _tr('NOWE ZAKLĘCIE', 'NEW SPELL') : _tr('POZ. {lvl}', 'LV. {lvl}', { lvl }),
                desc: w.levelDescs[Math.max(0, lvl - 1)] || w.shortDesc
              };
            }
            if (it.kind === 'passive' && data && data.PASSIVES && data.PASSIVES[it.id]) {
              const p = data.PASSIVES[it.id];
              const m = /(\d+)/.exec(String(it.tag || ''));
              const lvl = m ? Number(m[1]) : 1;
              const isNew = /NOWY|NEW/i.test(String(it.tag || ''));
              return {
                ...it,
                name: p.name,
                tag: isNew ? _tr('NOWY RELIKT', 'NEW RELIC') : _tr('POZ. {lvl}', 'LV. {lvl}', { lvl }),
                desc: p.levelDescs[Math.max(0, lvl - 1)] || p.descPerLevel
              };
            }
            if (it.id === 'chest_mastery_blessing') {
              return {
                ...it,
                name: _tr('Błogosławieństwo Mistrza', "Master's Blessing"),
                tag: _tr('+5% OBR.', '+5% DMG'),
                desc: _tr('Starożytna pieczęć wzmacnia wszystkie Twoje zaklęcia o +5% obrażeń do końca wyprawy.', 'An ancient seal empowers all your spells with +5% damage for the rest of the run.')
              };
            }
            if (it.id === 'chest_lb_area') {
              return {
                ...it,
                name: _tr('Przełamanie Zasięgu', 'Limit Break: Reach'),
                tag: 'LIMIT BREAK',
                desc: _tr('Starożytna runa rozszerza obszar wszystkich zaklęć o +5% do końca wyprawy.', 'An ancient rune expands the area of all your spells by +5% for the rest of the run.')
              };
            }
            if (it.id === 'chest_lb_damage') {
              return {
                ...it,
                name: _tr('Przełamanie Mocy', 'Limit Break: Might'),
                tag: 'LIMIT BREAK',
                desc: _tr('Skarb skrzyni wzmacnia wszystkie Twoje zaklęcia o +6% obrażeń do końca wyprawy.', 'Chest treasure empowers all your spells with +6% damage for the rest of the run.')
              };
            }
            if (it.id === 'chest_stardust_cache') {
              return {
                ...it,
                name: _tr('Sakiewka Gwiezdnego Pyłu', 'Stardust Pouch'),
                tag: '+10 ✨',
                desc: _tr('Lśniąca garść Gwiezdnego Pyłu z głębi skrzyni.', 'A gleaming handful of Stardust from deep within the chest.')
              };
            }
            return it;
          })
        : [];
      return { ...chestPayload, tierLabel, items };
    }

    _generateLevelUpCards() {
      const data = getData();
      const r = this.run;
      const cards = [];
      const usedKeys = new Set();

      const maxWeapons = (r.dailyMods && r.dailyMods.maxWeapons) ? r.dailyMods.maxWeapons : MAX_WEAPONS;
      const weaponCount = r.weaponOrder.length;
      const passiveCount = r.passiveOrder.length;

      // 1. Sprawdź dostępne ewolucje (wysoka szansa pojawienia się jako Złota Legendarna Karta!)
      const readyEvos = this._readyEvolutions();
      if (readyEvos.length > 0 && Math.random() < 0.78) {
        const evo = readyEvos[randInt(0, readyEvos.length - 1)];
        const wDef = data.WEAPONS[evo.weaponId];
        const pDef = data.PASSIVES[evo.passiveId];
        cards.push({
          kind: 'evolution',
          id: evo.id,
          weaponId: evo.weaponId,
          passiveId: evo.passiveId,
          name: evo.name,
          icon: evo.icon,
          iconSrc: evo.iconSrc || null,
          color: evo.color,
          rarity: 'legendary',
          tag: _tr('✨ EWOLUCJA!', '✨ EVOLUTION!'),
          desc: evo.description,
          pairHint: _tr('🌟 Połączenie: {w} + {p}', '🌟 Combo: {w} + {p}', { w: wDef ? wDef.name : evo.weaponId, p: pDef ? pDef.name : evo.passiveId }),
          evoHint: null
        });
        usedKeys.add('evo:' + evo.id);
      }

      // 2. Zbuduj ważoną pulę kandydatów (bronie odblokowane za osiągnięcia + relikty)
      const candidates = [];
      const metaStore = this._getMetaStore();

      for (const w of data.WEAPONS_LIST) {
        if (r.banishedWeapons.has(w.id)) continue;
        if (r.evolutions[w.id]) continue;
        const curLvl = r.weapons[w.id] || 0;
        if (curLvl >= w.maxLevel) continue;
        if (curLvl === 0 && weaponCount >= maxWeapons) continue;
        // Nowe bronie wymagają odblokowania poprzez kamienie milowe/osiągnięcia!
        if (curLvl === 0 && metaStore && typeof metaStore.isWeaponUnlocked === 'function' && !metaStore.isWeaponUnlocked(w.id)) {
          continue;
        }

        let weight = curLvl > 0 ? 15 + curLvl * 3 : 9;
        // Synergia: wyższa waga, jeśli gracz ma już sparowany relikt!
        if (w.pairPassiveId && (r.passives[w.pairPassiveId] || 0) > 0) weight += 10;
        if (curLvl === w.maxLevel - 1) weight += 6;

        const nextLvl = curLvl + 1;
        const pDef = w.pairPassiveId ? data.PASSIVES[w.pairPassiveId] : null;
        const eDef = w.evolutionId ? data.EVOLUTIONS[w.evolutionId] : null;
        let pairHint = '';
        let evoHint = null;
        if (pDef && eDef) {
          const hasPair = (r.passives[pDef.id] || 0) > 0;
          pairHint = hasPair
            ? _tr('✨ Para gotowa: {icon} {pName} → {eName}', '✨ Pair ready: {icon} {pName} → {eName}', { icon: pDef.icon, pName: pDef.name, eName: eDef.name })
            : _tr('🔗 Ewolucja z: {icon} {pName} → {eName}', '🔗 Evolves with: {icon} {pName} → {eName}', { icon: pDef.icon, pName: pDef.name, eName: eDef.name });
          evoHint = {
            partnerId: pDef.id,
            partnerName: pDef.name,
            partnerIcon: pDef.icon,
            partnerIconSrc: pDef.iconSrc || null,
            evoId: eDef.id,
            evoName: eDef.name,
            evoIcon: eDef.icon,
            evoIconSrc: eDef.iconSrc || null,
            ownedPartner: hasPair
          };
        }

        candidates.push({
          weight,
          key: 'w:' + w.id,
          card: {
            kind: 'weapon',
            id: w.id,
            name: w.name,
            icon: w.icon,
            iconSrc: w.iconSrc || null,
            color: w.color,
            rarity: nextLvl >= 5 ? 'epic' : nextLvl >= 3 ? 'rare' : 'common',
            tag: curLvl === 0 ? _tr('NOWE ZAKLĘCIE', 'NEW SPELL') : _tr('POZ. {lvl}', 'LV. {lvl}', { lvl: nextLvl }),
            desc: w.levelDescs[nextLvl - 1] || w.shortDesc,
            pairHint,
            evoHint,
            synergyHint: this._buildSynergyHint(w.id)
          }
        });
      }

      for (const p of data.PASSIVES_LIST) {
        if (r.banishedPassives.has(p.id)) continue;
        const curLvl = r.passives[p.id] || 0;
        if (curLvl >= p.maxLevel) continue;
        if (curLvl === 0 && passiveCount >= MAX_PASSIVES) continue;

        let weight = curLvl > 0 ? 11 + curLvl * 2 : 9;
        // Wyższa waga jeśli gracz posiada dowolną (nieewoluowaną) broń parującą się z tym reliktem!
        const pairedEvos = (data.EVOLUTIONS_LIST || []).filter((e) => e.passiveId === p.id && data.WEAPONS[e.weaponId]);
        const ownedReadyEvos = pairedEvos
          .filter((e) => (r.weapons[e.weaponId] || 0) > 0 && !r.evolutions[e.weaponId])
          .sort((a, b) => (r.weapons[b.weaponId] || 0) - (r.weapons[a.weaponId] || 0));
        const maxPairedWLvl = ownedReadyEvos.length > 0 ? (r.weapons[ownedReadyEvos[0].weaponId] || 0) : 0;
        if (maxPairedWLvl > 0) {
          weight += curLvl === 0 ? (maxPairedWLvl >= 4 ? 28 : 18) : 7;
        }

        const nextLvl = curLvl + 1;
        let pairHint = '';
        let evoHint = null;
        if (pairedEvos.length > 0) {
          if (ownedReadyEvos.length > 0) {
            const primary = ownedReadyEvos[0];
            const w0 = data.WEAPONS[primary.weaponId];
            const partnerNames = ownedReadyEvos.map((ev, idx) => {
              const wd = data.WEAPONS[ev.weaponId];
              return idx === 0 ? wd.name : `${wd.icon} ${wd.name}`;
            }).join(', ');
            const evoLabel = ownedReadyEvos.length > 1
              ? `${primary.name} (+${ownedReadyEvos.length - 1})`
              : primary.name;
            pairHint = _tr('✨ Ewoluuje: {icon} {names} → {evo}', '✨ Evolves: {icon} {names} → {evo}', { icon: w0.icon, names: partnerNames, evo: evoLabel });
            evoHint = {
              partnerId: w0.id,
              partnerName: partnerNames,
              partnerIcon: w0.icon,
              partnerIconSrc: w0.iconSrc || null,
              evoId: primary.id,
              evoName: evoLabel,
              evoIcon: primary.icon,
              evoIconSrc: primary.iconSrc || null,
              ownedPartner: true,
              allPairs: ownedReadyEvos.map((ev) => ({ weaponId: ev.weaponId, evoId: ev.id, evoName: ev.name }))
            };
          } else {
            const visiblePairs = pairedEvos.filter((ev) => !metaStore || typeof metaStore.isWeaponUnlocked !== 'function' || metaStore.isWeaponUnlocked(ev.weaponId));
            const displayPairs = visiblePairs.length > 0 ? visiblePairs : pairedEvos;
            const firstW = data.WEAPONS[displayPairs[0].weaponId];
            const partnerNames = displayPairs.map((ev, idx) => {
              const wd = data.WEAPONS[ev.weaponId];
              return idx === 0 ? wd.name : `${wd.icon} ${wd.name}`;
            }).join(', ');
            pairHint = _tr('🔗 Para dla: {icon} {names}', '🔗 Pairs with: {icon} {names}', { icon: firstW.icon, names: partnerNames });
            evoHint = {
              partnerId: firstW.id,
              partnerName: partnerNames,
              partnerIcon: firstW.icon,
              partnerIconSrc: firstW.iconSrc || null,
              evoId: displayPairs[0].id,
              evoName: displayPairs[0].name,
              evoIcon: displayPairs[0].icon,
              evoIconSrc: displayPairs[0].iconSrc || null,
              ownedPartner: false,
              allPairs: displayPairs.map((ev) => ({ weaponId: ev.weaponId, evoId: ev.id, evoName: ev.name }))
            };
          }
        }

        candidates.push({
          weight,
          key: 'p:' + p.id,
          card: {
            kind: 'passive',
            id: p.id,
            name: p.name,
            icon: p.icon,
            color: p.color,
            rarity: nextLvl >= 5 ? 'epic' : nextLvl >= 3 ? 'rare' : 'common',
            tag: curLvl === 0 ? _tr('NOWY RELIKT', 'NEW RELIC') : _tr('POZ. {lvl}', 'LV. {lvl}', { lvl: nextLvl }),
            desc: p.levelDescs[nextLvl - 1] || p.descPerLevel,
            pairHint,
            evoHint
          }
        });
      }

      // Losowanie bez powtórzeń do 3 kart
      while (cards.length < 3 && candidates.length > 0) {
        let totalW = 0;
        for (const c of candidates) totalW += c.weight;
        let roll = Math.random() * totalW;
        let pickedIdx = 0;
        for (let i = 0; i < candidates.length; i++) {
          roll -= candidates[i].weight;
          if (roll <= 0) { pickedIdx = i; break; }
        }
        const [picked] = candidates.splice(pickedIdx, 1);
        if (!usedKeys.has(picked.key)) {
          usedKeys.add(picked.key);
          cards.push(picked.card);
        }
      }

      // Karty LIMIT BREAK i zapasowe (gdy wszystkie sloty broni/reliktów wymaksowane lub wygnane)
      if (cards.length < 3) {
        const limitBreakPool = this._buildLimitBreakPool(r);
        const fillerPool = this._buildFillerPool();

        // Najpierw przetasuj pulę Limit Break i dobierz do 2 kart Limit Break (zostawiając miejsce na 1 kartę użytkową)
        for (let i = limitBreakPool.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          const tmp = limitBreakPool[i]; limitBreakPool[i] = limitBreakPool[j]; limitBreakPool[j] = tmp;
        }
        const needSlots = 3 - cards.length;
        const lbSlots = needSlots >= 2 ? 2 : 1;
        for (let i = 0; i < lbSlots && i < limitBreakPool.length && cards.length < 3; i++) {
          const c = limitBreakPool[i];
          if (!usedKeys.has('lb:' + c.id)) {
            usedKeys.add('lb:' + c.id);
            cards.push(c);
          }
        }

        // Jeśli gracz ma mało HP (<65%), priorytetowo dopuść Miodową Ucztę; inaczej tasuj 6 wypełniaczy
        const lowHp = r.player && r.player.maxHp > 0 && (r.player.hp / r.player.maxHp) < 0.65;
        if (lowHp && cards.length < 3 && !usedKeys.has('f:meadow_feast')) {
          usedKeys.add('f:meadow_feast');
          cards.push(fillerPool[0]);
        }
        for (let i = fillerPool.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          const tmp = fillerPool[i]; fillerPool[i] = fillerPool[j]; fillerPool[j] = tmp;
        }
        for (let i = 0; i < fillerPool.length && cards.length < 3; i++) {
          const c = fillerPool[i];
          if (!usedKeys.has('f:' + c.id)) {
            usedKeys.add('f:' + c.id);
            cards.push(c);
          }
        }
      }

      return cards.slice(0, 3);
    }

    _openNextLevelUp() {
      const r = this.run;
      if (!r || r.pendingLevelUps <= 0) return;
      r.pendingLevelUps--;
      r.currentCards = this._generateLevelUpCards();
      this.modeState = 'levelup';
      this._resetPointer();
      this.keys = Object.create(null);
      this._audio('levelUp');
      this._emit('onLevelUp', {
        level: r.player.level,
        cards: r.currentCards,
        rerollsLeft: r.rerollsLeft,
        banishesLeft: r.banishesLeft
      });
      this._pushHudUpdate(true);
    }

    chooseCard(cardIndex) {
      const r = this.run;
      if (!r || this.modeState !== 'levelup' || !r.currentCards) return false;
      const card = r.currentCards[cardIndex];
      if (!card) return false;

      this._applyCard(card);
      r.currentCards = null;

      if (r.pendingLevelUps > 0) {
        this._openNextLevelUp();
      } else {
        this.modeState = 'playing';
        this._triggerFoxAnim('celebrate');
      }
      this.saveSessionSnapshot();
      this._pushHudUpdate(true);
      return true;
    }

    _applyCard(card) {
      const data = getData();
      const r = this.run;
      if (!card || !r) return;

      if (card.kind === 'evolution') {
        const evo = data.EVOLUTIONS[card.id];
        if (evo) this._grantEvolution(evo);
      } else if (card.kind === 'weapon') {
        const cur = r.weapons[card.id] || 0;
        if (cur === 0) r.weaponOrder.push(card.id);
        r.weapons[card.id] = Math.min(5, cur + 1);
        this._audio('uiClick');
      } else if (card.kind === 'passive') {
        const cur = r.passives[card.id] || 0;
        if (cur === 0) r.passiveOrder.push(card.id);
        r.passives[card.id] = Math.min(5, cur + 1);
        this._audio('uiClick');
      } else if (card.kind === 'limitbreak') {
        const rb = r.runBonuses;
        rb.limitBreakTotal = (rb.limitBreakTotal || 0) + 1;
        let label = 'LIMIT BREAK!';
        if (card.id === 'lb_damage') {
          rb.dmgPct = (rb.dmgPct || 0) + 0.08;
          rb.limitBreakDmg = (rb.limitBreakDmg || 0) + 1;
          label = _tr('LIMIT BREAK: +8% OBR.!', 'LIMIT BREAK: +8% DMG!');
        } else if (card.id === 'lb_area') {
          rb.areaPct = (rb.areaPct || 0) + 0.07;
          rb.limitBreakArea = (rb.limitBreakArea || 0) + 1;
          label = _tr('LIMIT BREAK: +7% OBSZ.!', 'LIMIT BREAK: +7% AOE!');
        } else if (card.id === 'lb_cooldown') {
          rb.cdReductionPct = Math.min(0.45, (rb.cdReductionPct || 0) + 0.04);
          rb.limitBreakCd = (rb.limitBreakCd || 0) + 1;
          label = 'LIMIT BREAK: -4% CD!';
        } else if (card.id === 'lb_crit') {
          rb.critPct = (rb.critPct || 0) + 0.05;
          rb.critMultBonus = (rb.critMultBonus || 0) + 0.10;
          label = _tr('LIMIT BREAK: +5% KRYT!', 'LIMIT BREAK: +5% CRIT!');
        }
        r.score += 650;
        this._addFloatText(r.player.x, r.player.y - 42, label, card.color || '#ffe066', 1.25);
        this._spawnBurst(r.player.x, r.player.y, card.color || '#ffe066', 22, 220);
        this._audio('evolution');
      } else if (card.kind === 'heal') {
        const healAmt = this._healPlayer(r.player.maxHp * (card.id === 'starlight_blessing' ? 0.30 : 0.45));
        this._addFloatText(r.player.x, r.player.y - 38, `+${healAmt} HP`, '#78f5ad', 1.2);
        if (card.id === 'meadow_feast') {
          // Prawdziwa fala ochronna: odpycha pobliskich wrogów i czyści bliskie pociski!
          const pl = r.player;
          const waveR = 250 * ((r.stats && r.stats.areaMult) || 1);
          r.shockwaves.push({ kind: 'synergy_nova', x: pl.x, y: pl.y, radius: waveR, color: '#78f0a8', t: 0, dur: 0.44 });
          for (const e of r.enemies) {
            if (e.hp <= 0) continue;
            const dx = e.x - pl.x;
            const dy = e.y - pl.y;
            const d = Math.hypot(dx, dy) || 1;
            if (d <= waveR + e.radius) {
              const push = e.isBoss ? 140 : 420;
              e.knockVx += (dx / d) * push;
              e.knockVy += (dy / d) * push;
            }
          }
          const clearR2 = (210 * ((r.stats && r.stats.areaMult) || 1)) ** 2;
          for (let pi = r.enemyProjectiles.length - 1; pi >= 0; pi--) {
            const ep = r.enemyProjectiles[pi];
            if (distSq(ep.x, ep.y, pl.x, pl.y) <= clearR2) {
              r.enemyProjectiles.splice(pi, 1);
            }
          }
        } else if (card.id === 'starlight_blessing') {
          this._addBuff('star_bless', this._localizeBuffName('star_bless'), '🌟', 25, 0.20, 0);
        }
        this._audio('heal');
      } else if (card.kind === 'utility') {
        const pl = r.player;
        if (card.id === 'wind_surge') {
          this._addBuff('wind_surge', this._localizeBuffName('wind_surge'), '🍃', 30, 0, 0.22);
          for (const pk of r.pickups) {
            if (pk.type === 'xp' || pk.type === 'stardust') pk.magnetized = true;
          }
          this._addFloatText(pl.x, pl.y - 38, _tr('ZRYW + MAGNES! 🍃', 'SURGE + MAGNET! 🍃'), '#7ef2a6', 1.2);
          this._audio('magnet');
        } else if (card.id === 'ult_overcharge') {
          if (r.ult && !r.ult.active) {
            r.ult.charge = Math.min(r.ult.maxCharge, (r.ult.charge || 0) + Math.ceil((r.ult.maxCharge || 38) * 0.60));
            if (r.ult.charge >= r.ult.maxCharge) r.ult.ready = true;
          }
          const healAmt = this._healPlayer(pl.maxHp * 0.20);
          this._addFloatText(pl.x, pl.y - 38, `+60% ULT • +${healAmt} HP`, '#c89cff', 1.2);
          this._audio('shrine');
        } else if (card.id === 'iron_bark_tonic') {
          r.runBonuses.maxHpFlat = (r.runBonuses.maxHpFlat || 0) + 18;
          const healAmt = this._healPlayer(pl.maxHp * 0.25);
          this._addFloatText(pl.x, pl.y - 38, `+18 MAX HP • +${healAmt} HP`, '#f2b866', 1.2);
          this._audio('heal');
        }
      } else if (card.kind === 'stardust') {
        r.stardustInRun += 25;
        r.score += 500;
        this._addFloatText(r.player.x, r.player.y - 38, '+25 ✨', '#ffe066', 1.25);
        this._audio('chest');
      }

      this._recomputeStats();
    }

    // Ewolucje gotowe do przyznania TERAZ (najwyżej jedna, zgodnie z harmonogramem; Boss Rush bez limitu)
    _readyEvolutions() {
      const r = this.run;
      const ready = getData().getAvailableEvolutions(r.weapons, r.passives, r.evolutionIds);
      if (r.bossRush) return ready;
      const unlockedAt = EVO_FIRST_AT + r.evolutionIds.length * EVO_EVERY;
      return r.elapsed >= unlockedAt ? ready.slice(0, 1) : [];
    }

    _grantEvolution(evo) {
      const r = this.run;
      if (!r || !evo) return;
      if (r.evolutions[evo.weaponId]) return;
      r.evolutions[evo.weaponId] = evo.id;
      if (!r.evolutionIds.includes(evo.id)) r.evolutionIds.push(evo.id);
      r.score += 1000;
      this._pushBanner(_tr('✨ EWOLUCJA: {name}!', '✨ EVOLUTION: {name}!', { name: evo.name }), 4.2);
      r.evoBannerAnim = { evo, timer: 0, dur: 2.2 };
      this._triggerFoxAnim('celebrate');
      this._triggerSlowMo(0.42);

      this._audio('evolution');
      this._spawnBurst(r.player.x, r.player.y, evo.color || '#ffe066', 32, 260);
      this._addShake(0.32, 8);
      this._emit('onEvolution', evo);
      this._emit('onToast', _tr('✨ Legendarna Ewolucja: {icon} {name}!', '✨ Legendary Evolution: {icon} {name}!', { icon: evo.icon, name: evo.name }), 'evo');
    }

    rerollCards() {
      const r = this.run;
      if (!r || this.modeState !== 'levelup' || r.rerollsLeft <= 0) return false;
      r.rerollsLeft--;
      r.currentCards = this._generateLevelUpCards();
      this._audio('uiClick');
      this._emit('onLevelUp', {
        level: r.player.level,
        cards: r.currentCards,
        rerollsLeft: r.rerollsLeft,
        banishesLeft: r.banishesLeft
      });
      this._pushHudUpdate(true);
      return true;
    }

    banishCard(cardIndex) {
      const r = this.run;
      if (!r || this.modeState !== 'levelup' || r.banishesLeft <= 0 || !r.currentCards) return false;
      const card = r.currentCards[cardIndex];
      if (!card) return false;

      if (card.kind === 'weapon') {
        r.banishedWeapons.add(card.id);
      } else if (card.kind === 'passive') {
        r.banishedPassives.add(card.id);
      } else {
        // Nie pozwalamy zmarnować wygnania na ewolucję lub leczenie — jeśli jednak kliknięto, zwracamy false z podpowiedzią
        this._emit('onToast', _tr('Wygnanie działa na karty zaklęć i reliktów!', 'Banish only works on spell and relic cards!'), 'info');
        return false;
      }

      r.banishesLeft--;
      this._audio('uiClick');
      this._emit('onToast', _tr('🚫 Wygnano z puli: {name}', '🚫 Banished from pool: {name}', { name: card.name }), 'info');

      // Wylosuj świeżą kartę zastępczą (lub nowy zestaw 3 kart bez wygnanej)
      const freshSet = this._generateLevelUpCards();
      const existingIds = new Set(r.currentCards.filter((_, i) => i !== cardIndex).map((c) => `${c.kind}:${c.id}`));
      const replacement = freshSet.find((c) => !existingIds.has(`${c.kind}:${c.id}`));
      if (replacement) {
        r.currentCards = r.currentCards.map((c, i) => (i === cardIndex ? replacement : c));
      } else {
        r.currentCards = freshSet;
      }

      this._emit('onLevelUp', {
        level: r.player.level,
        cards: r.currentCards,
        rerollsLeft: r.rerollsLeft,
        banishesLeft: r.banishesLeft
      });
      this._pushHudUpdate(true);
      return true;
    }

    _openTreasureChest(chest) {
      const data = getData();
      const r = this.run;
      if (!r) return;
      r.chestsOpened = (r.chestsOpened || 0) + 1;
      this._checkLiveWeaponUnlocks();
      const metaStore = this._getMetaStore();

      // Ruletka Skrzyni Skarbów: 1× (Złota) / 3× (Potrójna) / 5× (Legendarna Pięciokrotna)!
      const luck = r.stats ? r.stats.luck : 0;
      const dailyChestBoost = (r.dailyMods && r.dailyMods.chestBonusChance) ? 0.12 : 0;
      const p5 = clamp(0.01 + luck * 0.03 + dailyChestBoost * 0.5, 0.01, 0.08);
      const p3 = clamp(0.10 + luck * 0.10 + dailyChestBoost, 0.10, 0.25);
      const roll = Math.random();
      let tier = 1;
      let tierLabel = _tr('🎁 ZŁOTA SKRZYNIA SKARBÓW', '🎁 GOLDEN TREASURE CHEST');
      if (roll < p5) {
        tier = 5;
        tierLabel = _tr('👑 LEGENDARNA PIĘCIOKROTNA SKRZYNIA!', '👑 LEGENDARY QUINTUPLE CHEST!');
      } else if (roll < p5 + p3) {
        tier = 3;
        tierLabel = _tr('✨ POTRÓJNA ZŁOTA SKRZYNIA!', '✨ TRIPLE GOLDEN CHEST!');
      }

      const items = [];
      const maxWeapons = (r.dailyMods && r.dailyMods.maxWeapons) ? r.dailyMods.maxWeapons : MAX_WEAPONS;

      // 1. GWARANTOWANA ewolucja (ma absolutne pierwszeństwo!)
      const readyEvos = this._readyEvolutions();
      for (let i = 0; i < readyEvos.length && items.length < tier; i++) {
        const evoGranted = readyEvos[i];
        this._grantEvolution(evoGranted);
        items.push({
          kind: 'evolution',
          id: evoGranted.id,
          name: evoGranted.name,
          icon: evoGranted.icon,
          iconSrc: evoGranted.iconSrc || null,
          color: evoGranted.color,
          tag: _tr('✨ EWOLUCJA!', '✨ EVOLUTION!'),
          desc: evoGranted.description,
          isEvolution: true
        });
      }

      // 2. Wypełnij pozostałe sloty do `tier` (ulepszenia posiadanych, potem nowe, potem skarby Pyłu)
      while (items.length < tier) {
        const upgradeable = [];
        for (const wId of r.weaponOrder) {
          if (r.evolutions[wId]) continue;
          const wDef = data.WEAPONS[wId];
          if (wDef && (r.weapons[wId] || 0) < wDef.maxLevel) {
            upgradeable.push({ kind: 'weapon', def: wDef, cur: r.weapons[wId] });
          }
        }
        for (const pId of r.passiveOrder) {
          const pDef = data.PASSIVES[pId];
          if (pDef && (r.passives[pId] || 0) < pDef.maxLevel) {
            upgradeable.push({ kind: 'passive', def: pDef, cur: r.passives[pId] });
          }
        }

        if (upgradeable.length > 0) {
          const pick = upgradeable[randInt(0, upgradeable.length - 1)];
          const nextLvl = pick.cur + 1;
          if (pick.kind === 'weapon') {
            r.weapons[pick.def.id] = nextLvl;
            items.push({
              kind: 'weapon',
              id: pick.def.id,
              name: pick.def.name,
              icon: pick.def.icon,
              iconSrc: pick.def.iconSrc || null,
              color: pick.def.color,
              tag: _tr('POZ. {lvl}', 'LV. {lvl}', { lvl: nextLvl }),
              desc: pick.def.levelDescs[nextLvl - 1] || pick.def.shortDesc,
              isEvolution: false
            });
          } else {
            r.passives[pick.def.id] = nextLvl;
            items.push({
              kind: 'passive',
              id: pick.def.id,
              name: pick.def.name,
              icon: pick.def.icon,
              color: pick.def.color,
              tag: _tr('POZ. {lvl}', 'LV. {lvl}', { lvl: nextLvl }),
              desc: pick.def.levelDescs[nextLvl - 1] || pick.def.descPerLevel,
              isEvolution: false
            });
          }
          // Jeśli właśnie odblokowano nową ewolucję i mamy jeszcze sloty w skrzyni 3x/5x — sprawdź!
          const nextEvos = this._readyEvolutions();
          if (nextEvos.length > 0 && items.length < tier) {
            const ev = nextEvos[0];
            this._grantEvolution(ev);
            items.push({
              kind: 'evolution',
              id: ev.id,
              name: ev.name,
              icon: ev.icon,
              iconSrc: ev.iconSrc || null,
              color: ev.color,
              tag: _tr('✨ EWOLUCJA!', '✨ EVOLUTION!'),
              desc: ev.description,
              isEvolution: true
            });
          }
        } else {
          // Spróbuj dobrać nowe zaklęcie/relikt jeśli jest wolny slot
          const newPool = [];
          if (r.weaponOrder.length < maxWeapons) {
            for (const w of data.WEAPONS_LIST) {
              if (!r.weapons[w.id] && !r.banishedWeapons.has(w.id)) {
                if (metaStore && typeof metaStore.isWeaponUnlocked === 'function' && !metaStore.isWeaponUnlocked(w.id)) continue;
                newPool.push({ kind: 'weapon', def: w });
              }
            }
          }
          if (r.passiveOrder.length < MAX_PASSIVES) {
            for (const p of data.PASSIVES_LIST) {
              if (!r.passives[p.id] && !r.banishedPassives.has(p.id)) newPool.push({ kind: 'passive', def: p });
            }
          }
          if (newPool.length > 0) {
            const np = newPool[randInt(0, newPool.length - 1)];
            if (np.kind === 'weapon') {
              r.weaponOrder.push(np.def.id);
              r.weapons[np.def.id] = 1;
              items.push({
                kind: 'weapon',
                id: np.def.id,
                name: np.def.name,
                icon: np.def.icon,
                iconSrc: np.def.iconSrc || null,
                color: np.def.color,
                tag: _tr('NOWE ZAKLĘCIE', 'NEW SPELL'),
                desc: np.def.levelDescs[0] || np.def.shortDesc,
                isEvolution: false
              });
            } else {
              r.passiveOrder.push(np.def.id);
              r.passives[np.def.id] = 1;
              items.push({
                kind: 'passive',
                id: np.def.id,
                name: np.def.name,
                icon: np.def.icon,
                color: np.def.color,
                tag: _tr('NOWY RELIKT', 'NEW RELIC'),
                desc: np.def.levelDescs[0] || np.def.descPerLevel,
                isEvolution: false
              });
            }
          } else if (chest && chest.fromMerchant) {
            // Kupiona Kieszonkowa Skrzynia nie może zwracać Pyłu (brak exploitu netto-dodatniego): daje trwałe +5% obrażeń!
            r.runBonuses.dmgPct += 0.05;
            items.push({
              kind: 'buff',
              id: 'chest_mastery_blessing',
              name: _tr('Błogosławieństwo Mistrza', "Master's Blessing"),
              icon: '⚔️',
              color: '#ffbe66',
              tag: _tr('+5% OBR.', '+5% DMG'),
              desc: _tr(
                'Starożytna pieczęć wzmacnia wszystkie Twoje zaklęcia o +5% obrażeń do końca wyprawy.',
                'An ancient seal empowers all your spells with +5% damage for the rest of the run.'
              ),
              isEvolution: false
            });
          } else if (Math.random() < 0.60) {
            // Wszystko wymaksowane — Przełamanie Skrzyni (Limit Break bez podnoszenia progu XP)!
            const pickArea = Math.random() < 0.45;
            if (pickArea) {
              r.runBonuses.areaPct = (r.runBonuses.areaPct || 0) + 0.05;
              r.runBonuses.limitBreakArea = (r.runBonuses.limitBreakArea || 0) + 1;
              items.push({
                kind: 'limitbreak',
                id: 'chest_lb_area',
                name: _tr('Przełamanie Zasięgu', 'Limit Break: Reach'),
                icon: '🌌',
                color: '#7ee0ff',
                tag: 'LIMIT BREAK',
                desc: _tr(
                  'Starożytna runa rozszerza obszar wszystkich zaklęć o +5% do końca wyprawy.',
                  'An ancient rune expands the area of all your spells by +5% for the rest of the run.'
                ),
                isEvolution: false
              });
            } else {
              r.runBonuses.dmgPct = (r.runBonuses.dmgPct || 0) + 0.06;
              r.runBonuses.limitBreakDmg = (r.runBonuses.limitBreakDmg || 0) + 1;
              items.push({
                kind: 'limitbreak',
                id: 'chest_lb_damage',
                name: _tr('Przełamanie Mocy', 'Limit Break: Might'),
                icon: '🔥',
                color: '#ff7e5f',
                tag: 'LIMIT BREAK',
                desc: _tr(
                  'Skarb skrzyni wzmacnia wszystkie Twoje zaklęcia o +6% obrażeń do końca wyprawy.',
                  'Chest treasure empowers all your spells with +6% damage for the rest of the run.'
                ),
                isEvolution: false
              });
            }
          } else {
            // Wszystko wymaksowane — sakiewka Gwiezdnego Pyłu!
            r.stardustInRun += 10;
            items.push({
              kind: 'stardust',
              id: 'chest_stardust_cache',
              name: _tr('Sakiewka Gwiezdnego Pyłu', 'Stardust Pouch'),
              icon: '✨',
              color: '#ffe066',
              tag: '+10 ✨',
              desc: _tr(
                'Lśniąca garść Gwiezdnego Pyłu z głębi skrzyni.',
                'A gleaming handful of Stardust from deep within the chest.'
              ),
              isEvolution: false
            });
          }
        }
      }

      this._recomputeStats();
      const tierMult = tier === 5 ? 1.8 : tier === 3 ? 1.35 : 1.0;
      const baseChestDust = (chest && chest.fromMerchant)
        ? 0
        : (chest && typeof chest.stardust === 'number' ? Math.max(0, chest.stardust) : 8);
      const stardustBonus = baseChestDust > 0
        ? Math.round(baseChestDust * tierMult * (1 + luck * 0.35))
        : 0;
      const healAmount = this._healPlayer(r.player.maxHp * (tier === 5 ? 0.45 : tier === 3 ? 0.35 : 0.28));
      r.stardustInRun += stardustBonus;
      r.score += 350 * tier;

      this._audio('chest');
      this._spawnBurst(r.player.x, r.player.y, '#ffe066', tier === 5 ? 42 : 26, 240);

      r.pendingChest = { tier, tierLabel, items, stardustBonus, healAmount };
      this.modeState = 'chest';
      this._resetPointer();
      this.keys = Object.create(null);

      this._emit('onChestOpen', r.pendingChest);
      this._pushHudUpdate(true);
    }

    closeChestModal() {
      const r = this.run;
      if (!r || this.modeState !== 'chest') return false;
      r.pendingChest = null;
      if ((r.queuedPocketChests || 0) > 0) {
        r.queuedPocketChests--;
        this._openTreasureChest({ stardust: 0, fromMerchant: true });
      } else if (r.queuedChests > 0) {
        r.queuedChests--;
        this._openTreasureChest({ stardust: 10 });
      } else if (r.pendingLevelUps > 0) {
        this._openNextLevelUp();
      } else {
        this.modeState = 'playing';
        this._triggerFoxAnim('celebrate');
      }
      this.saveSessionSnapshot();
      this._pushHudUpdate(true);
      return true;
    }

    /* ------------------------------------------------------------------------
       4. GŁÓWNY KROK SYMULACJI (60 FPS)
    ------------------------------------------------------------------------ */

    _triggerHitStop(sec, force) {
      if (this.headless || !this.run) return;
      const r = this.run;
      if (!force && r.hitStopCd > 0) return;
      r.hitStopTimer = Math.max(r.hitStopTimer, sec);
      if (!force) r.hitStopCd = 0.18;
    }

    step(dt) {
      const safeDt = clamp(Number.isFinite(dt) ? dt : 0.016, 0, 0.05);
      this.time += safeDt;
      this._lastFrameDt = safeDt;

      const r = this.run;
      if (!r || this.modeState !== 'playing') return;

      // Hit-Stop (wstrzymanie fizyki na ułamek sekundy przy wielkich trafieniach — wyłączone w headless!)
      if (!this.headless) {
        if (r.hitStopCd > 0) r.hitStopCd = Math.max(0, r.hitStopCd - safeDt);
        if (r.hitStopTimer > 0) {
          r.hitStopTimer = Math.max(0, r.hitStopTimer - safeDt);
          return;
        }
      }

      this._stepCore(safeDt);
    }

    stepHeadless(dt) {
      const safeDt = clamp(Number.isFinite(dt) ? dt : 0.016, 0, 0.1);
      this.time += safeDt;

      const r = this.run;
      if (!r || this.modeState !== 'playing') return;

      if (this.botInput.wantDash) {
        this.botInput.wantDash = false;
        this.triggerDash();
      }
      if (this.botInput.wantUlt) {
        this.botInput.wantUlt = false;
        this.triggerUltimate();
      }

      this._stepCore(safeDt);
    }

    _triggerSlowMo(durSec) {
      if (this.headless || !this.run) return;
      const d = Math.max(0.15, Number(durSec) || 0.45);
      this.run.slowMoTimer = Math.max(this.run.slowMoTimer || 0, d);
      this.run.slowMoDur = Math.max(this.run.slowMoDur || 0.45, d);
    }

    _audioPan(worldX) {
      if (this.headless || !this.run) return;
      const audio = this.audio || getAudio();
      if (!audio || typeof audio.setPan !== 'function') return;
      this.audio = audio;
      const halfW = Math.max(260, (this.viewW || 900) * 0.5);
      const pan = clamp((worldX - this.run.camX) / halfW, -0.82, 0.82);
      audio.setPan(pan);
    }

    _kickPropRustle(prop, impulse) {
      if (this.headless || !this.run || !prop) return;
      prop._rustle = prop._rustle || 0;
      prop._rustleVel = clamp((prop._rustleVel || 0) + impulse, -2.6, 2.6);
      if (!this.run.rustlingProps.includes(prop)) {
        this.run.rustlingProps.push(prop);
      }
    }

    _stepCore(rawDt) {
      const r = this.run;
      if (!r || this.modeState !== 'playing') return;

      // Kinowa sekwencja porażki Liska (spowolnienie czasu + animacja upadku + pożegnalny motyw każdego liska)
      if (r.dyingAnim) {
        this._updateDyingAnim(rawDt);
        return;
      }

      // Filmowe zwolnione tempo (Slow-Mo) przy pokonaniu Bossa i Legendarnej Ewolucji!
      let safeDt = rawDt;
      if (!this.headless && r.slowMoTimer > 0) {
        r.slowMoTimer = Math.max(0, r.slowMoTimer - rawDt);
        const tNorm = 1 - r.slowMoTimer / Math.max(0.01, r.slowMoDur || 0.45);
        // Płynny powrót z 0.28× do 1.0× (cubic ease-in)
        const timeScale = 0.28 + 0.72 * (tNorm * tNorm);
        safeDt = rawDt * timeScale;
      }

      r.elapsed += safeDt;
      if (r.bannerTimer > 0) {
        r.bannerTimer = Math.max(0, r.bannerTimer - safeDt);
        if (r.bannerTimer === 0) {
          if (Array.isArray(r.bannerQueue) && r.bannerQueue.length > 0) {
            const nextB = r.bannerQueue.shift();
            r.bannerText = nextB.text;
            r.bannerTimer = nextB.dur;
          } else {
            r.bannerText = '';
          }
        }
      } else if (Array.isArray(r.bannerQueue) && r.bannerQueue.length > 0) {
        const nextB = r.bannerQueue.shift();
        r.bannerText = nextB.text;
        r.bannerTimer = nextB.dur;
      }
      if (r.evoBannerAnim) {
        r.evoBannerAnim.timer += safeDt;
        if (r.evoBannerAnim.timer >= r.evoBannerAnim.dur) r.evoBannerAnim = null;
      }
      if (r.phoenixAnim) {
        r.phoenixAnim.t += safeDt;
        if (r.phoenixAnim.t >= r.phoenixAnim.dur) r.phoenixAnim = null;
      }

      // Licznik serii COMBO (wygasa po 3.2 s bez zabójstwa)
      if (r.comboTimer > 0) {
        r.comboTimer = Math.max(0, r.comboTimer - safeDt);
        if (r.comboTimer <= 0) {
          r.combo = 0;
          r.lastComboTier = 0;
        }
      }

      // Kręgi na wodzie i sprężyste kołysanie paproci/drzew
      if (!this.headless) {
        for (let i = r.waterRipples.length - 1; i >= 0; i--) {
          r.waterRipples[i].t += safeDt;
          if (r.waterRipples[i].t >= r.waterRipples[i].dur) r.waterRipples.splice(i, 1);
        }
        for (let i = r.rustlingProps.length - 1; i >= 0; i--) {
          const pr = r.rustlingProps[i];
          const acc = -95 * (pr._rustle || 0) - 9.5 * (pr._rustleVel || 0);
          pr._rustleVel = (pr._rustleVel || 0) + acc * safeDt;
          pr._rustle = clamp((pr._rustle || 0) + pr._rustleVel * safeDt, -0.24, 0.24);
          if (Math.abs(pr._rustle) < 0.002 && Math.abs(pr._rustleVel) < 0.01) {
            pr._rustle = 0;
            pr._rustleVel = 0;
            r.rustlingProps.splice(i, 1);
          }
        }
      }

      // Wstrząs ekranu
      if (r.shakeTime > 0) {
        r.shakeTime = Math.max(0, r.shakeTime - safeDt);
      }

      this._updateBuffs(safeDt);
      this._updatePlayer(safeDt);
      this._updateUltimate(safeDt);
      this._updateSpawning(safeDt);
      this._updateShrine(safeDt);
      this._updateEncounters(safeDt);
      if (this.modeState !== 'playing') return;
      this._updateWeapons(safeDt);
      this._updateMoonClones(safeDt);
      this._updatePlayerProjectiles(safeDt);
      this._updateStarfalls(safeDt);
      this._updateFirePools(safeDt);
      this._updateShockwaves(safeDt);
      this._updateLightning(safeDt);
      this._updateMeleeSlashes(safeDt);
      this._updateJokeHazards(safeDt);
      this._updateTurrets(safeDt);
      if (r.harpEmblemTimer > 0) r.harpEmblemTimer = Math.max(0, r.harpEmblemTimer - safeDt);
      if (r.fireflyMeteorTimer > 0) r.fireflyMeteorTimer = Math.max(0, r.fireflyMeteorTimer - safeDt);
      this._updateBossTelegraphs(safeDt);
      if (this.modeState !== 'playing') return;
      this._updateEnemies(safeDt);
      if (this.modeState !== 'playing') return;
      this._updateEnemyProjectiles(safeDt);
      if (this.modeState !== 'playing') return;
      this._updatePickupsAndChests(safeDt);
      if (this.modeState !== 'playing') return;
      this._updateParticlesAndText(safeDt);

      // Kamera płynnie podąża za Liskiem
      const camLerp = 1 - Math.exp(-8.5 * safeDt);
      r.camX = lerp(r.camX, r.player.x, camLerp);
      r.camY = lerp(r.camY, r.player.y, camLerp);

      // Dynamiczna intensywność muzyki warstwowej (~4 Hz, uwzględnia też COMBO!)
      if (!this.headless) {
        r.musicIntensityTimer += safeDt;
        if (r.musicIntensityTimer >= 0.25) {
          r.musicIntensityTimer = 0;
          const enemyPressure = clamp(r.enemies.length / 65, 0, 0.65);
          const lowHpBoost = (r.player.hp / Math.max(1, r.player.maxHp)) < 0.30 ? 0.28 : 0;
          const bossBoost = (r.activeBoss && r.activeBoss.hp > 0) ? 0.45 : 0;
          const comboBoost = r.combo >= 15 ? clamp((r.combo - 10) / 80, 0, 0.28) : 0;
          this._audio('setIntensity', clamp(enemyPressure + lowHpBoost + bossBoost + comboBoost, 0, 1));
        }
        // Okresowy auto-zapis sesji co 4 sekundy (ochrona przed zamknięciem karty / uśpieniem telefonu!)
        r.autoSaveTimer = (r.autoSaveTimer || 0) + safeDt;
        if (r.autoSaveTimer >= 4.0) {
          r.autoSaveTimer = 0;
          this.saveSessionSnapshot();
        }
      }

      // Sprawdź odblokowania nowych broni na żywo co ~1.2 s (COMBO, 5 min, 100 zabójstw, Poz. 8 itd.)
      r.weaponUnlockCheckCd = (r.weaponUnlockCheckCd || 0) - safeDt;
      if (r.weaponUnlockCheckCd <= 0) {
        r.weaponUnlockCheckCd = 1.2;
        this._checkLiveWeaponUnlocks();
      }

      // Sprawdź ewentualne oczekujące awanse poziomu
      if (r.pendingLevelUps > 0 && this.modeState === 'playing') {
        this._openNextLevelUp();
        return;
      }

      // HUD ~13 Hz (w headless tylko gdy zarejestrowany callback)
      if (!this.headless || (this.callbacks && typeof this.callbacks.onHudUpdate === 'function')) {
        r.hudTimer += safeDt;
        if (r.hudTimer >= 0.075) {
          r.hudTimer = 0;
          this._pushHudUpdate(false);
        }
      }
    }

    _readMoveInput() {
      if (this.headless) {
        let bx = this.botInput.moveX;
        let by = this.botInput.moveY;
        const blen = Math.hypot(bx, by);
        if (blen > 1) {
          bx /= blen;
          by /= blen;
        }
        return { x: bx, y: by, len: Math.min(1, blen) };
      }

      let ix = 0;
      let iy = 0;
      if (this.keys.KeyW || this.keys.ArrowUp || this.keys.w) iy -= 1;
      if (this.keys.KeyS || this.keys.ArrowDown || this.keys.s) iy += 1;
      if (this.keys.KeyA || this.keys.ArrowLeft || this.keys.a) ix -= 1;
      if (this.keys.KeyD || this.keys.ArrowRight || this.keys.d) ix += 1;

      if (ix === 0 && iy === 0 && (this._gpAxis.x !== 0 || this._gpAxis.y !== 0)) {
        ix = this._gpAxis.x;
        iy = this._gpAxis.y;
      }
      if (ix === 0 && iy === 0 && this.pointer.active) {
        ix = this.pointer.dx;
        iy = this.pointer.dy;
      }
      const len = Math.hypot(ix, iy);
      if (len > 1) {
        ix /= len;
        iy /= len;
      }
      return { x: ix, y: iy, len: Math.min(1, len) };
    }

    _updateBuffs(dt) {
      const r = this.run;
      let changed = false;
      for (let i = r.activeBuffs.length - 1; i >= 0; i--) {
        r.activeBuffs[i].timeLeft -= dt;
        if (r.activeBuffs[i].timeLeft <= 0) {
          r.activeBuffs.splice(i, 1);
          changed = true;
        }
      }
      if (r.player.harpSpeedTimer > 0) {
        r.player.harpSpeedTimer -= dt;
        if (r.player.harpSpeedTimer <= 0) {
          r.player.harpSpeedTimer = 0;
          changed = true;
        }
      }
      if (changed) this._recomputeStats();
    }

    _addBuff(id, name, icon, duration, dmgBonus, speedBonus) {
      const r = this.run;
      const existing = r.activeBuffs.find((b) => b.id === id);
      if (existing) {
        existing.timeLeft = Math.max(existing.timeLeft, duration);
      } else {
        r.activeBuffs.push({ id, name, icon, timeLeft: duration, dmgBonus: dmgBonus || 0, speedBonus: speedBonus || 0 });
      }
      this._recomputeStats();
    }

    _updatePlayer(dt) {
      const r = this.run;
      const pl = r.player;

      if (pl.invulnTimer > 0) pl.invulnTimer = Math.max(0, pl.invulnTimer - dt);
      if (pl.hitFlash > 0) pl.hitFlash = Math.max(0, pl.hitFlash - dt * 3.4);
      if (pl.dashCd > 0) pl.dashCd = Math.max(0, pl.dashCd - dt);

      // Regeneracja HP z Miodowego Serca (uwzględnia bonus leczenia Borsuka i Skąpą Rosę!)
      if (r.stats.regenPerSec > 0 && pl.hp < pl.maxHp) {
        const regenRate = r.stats.regenPerSec * (r.stats.healBonusMult || 1) * (r.darkMoon.healMult || 1);
        pl.regenAccum += regenRate * dt;
        if (pl.regenAccum >= 1) {
          const whole = Math.floor(pl.regenAccum);
          pl.regenAccum -= whole;
          this._healPlayer(whole, { alreadyScaled: true });
        }
      }

      const prevX = pl.x;
      const prevY = pl.y;
      const wasDashing = pl.dashTimer > 0;

      // Ruch lub Magiczny Sus
      if (pl.dashTimer > 0) {
        pl.dashTimer = Math.max(0, pl.dashTimer - dt);
        const dashSpeed = r.stats.speed * 3.25;
        pl.vx = pl.dashDirX * dashSpeed;
        pl.vy = pl.dashDirY * dashSpeed;
        pl.x += pl.vx * dt;
        pl.y += pl.vy * dt;

        // Magiczny Sus przeskakuje nad stawami/jeziorami, ale płynnie omija solidne pnie i głazy!
        const dashCol = this._resolveTerrainCollisions(pl, pl.radius - 2, { allowWater: true });
        if (!this.headless && dashCol.hitTree) {
          this._shakeTreeProp(dashCol.hitTree, pl.facing);
        }

        // Iskrzące kropelki wody + świetliste kręgi na powierzchni jeziora podczas Susu nad wodą!
        if (!this.headless && this._isOverWater(pl.x, pl.y, 10)) {
          if (r.particles.length < 180) {
            r.particles.push({
              x: pl.x + randRange(-8, 8),
              y: pl.y + 4 + randRange(-4, 4),
              vx: randRange(-38, 38),
              vy: -randRange(20, 48),
              size: randRange(2.2, 3.6),
              color: '#9cf4ff',
              life: 0.36,
              maxLife: 0.36
            });
          }
          if (r.waterRipples.length < 24 && (!pl._lastRippleAt || this.time - pl._lastRippleAt >= 0.09)) {
            pl._lastRippleAt = this.time;
            r.waterRipples.push({ x: pl.x, y: pl.y + 4, t: 0, dur: 0.72 });
            this._audio('waterSplash');
          }
        }

        // Powidok susu (z dokładnie tą samą klatką poziomego skoku)
        if (!this.headless && (pl.afterimages.length === 0 || distSq(pl.afterimages[pl.afterimages.length - 1].x, pl.afterimages[pl.afterimages.length - 1].y, pl.x, pl.y) > 210)) {
          const a = pl.anim;
          pl.afterimages.push({
            x: pl.x,
            y: pl.y,
            facing: pl.facing,
            facingScale: a ? a.facingScale : pl.facing,
            col: pl.dashTimer > 0.055 ? 2 : 3,
            row: 2,
            alpha: 0.68
          });
        }
        if (wasDashing && pl.dashTimer <= 0) {
          // Jeśli Sus skończył się nad wodą, łagodnie wyprowadź Liska na najbliższy suchy brzeg!
          this._resolveTerrainCollisions(pl, pl.radius - 2, { allowWater: false });
          this._triggerFoxAnim('dash_land');
        }
      } else {
        const move = this._readMoveInput();
        pl.vx = move.x * r.stats.speed;
        pl.vy = move.y * r.stats.speed;
        pl.x += pl.vx * dt;
        pl.y += pl.vy * dt;
        // Płynne ślizganie wzdłuż jezior, pni drzew, pieńków, głazów i kryształów (zero zacinania!)
        const walkCol = this._resolveTerrainCollisions(pl, pl.radius - 2, { allowWater: false });
        if (!this.headless) {
          if (walkCol.hitTree) this._shakeTreeProp(walkCol.hitTree, pl.facing);
          if (move.len > 0.15) this._checkFoliageRustle(pl.x, pl.y, pl.vx);
        }
        if (move.len > 0.08) {
          pl.lastDirX = move.x / (move.len || 1);
          pl.lastDirY = move.y / (move.len || 1);
          // Histereza |move.x| > 0.14 zapobiega migotaniu przy ruchu w górę/dół + uruchamia naturalny obrót frontowy!
          if (Math.abs(move.x) > 0.14) {
            const nextFacing = move.x < 0 ? -1 : 1;
            if (nextFacing !== pl.facing) {
              const a = pl.anim;
              if (a) {
                a.turnFromFacing = pl.facing;
                a.turnTimer = a.turnDur || 0.18;
                a.springVel -= 2.4;
              }
              pl.facing = nextFacing;
              if (!this.headless && move.len > 0.35 && r.particles.length < 180) {
                for (let k = 0; k < 3; k++) {
                  r.particles.push({
                    x: pl.x - nextFacing * randRange(4, 14),
                    y: pl.y + randRange(-2, 5),
                    vx: -nextFacing * randRange(28, 62),
                    vy: -randRange(10, 28),
                    size: randRange(2.4, 4.2),
                    color: '#f2e8cf',
                    life: 0.32,
                    maxLife: 0.32
                  });
                }
              }
            }
          }
          pl.walkPhase += dt * (8.5 * r.stats.speedMult);
        } else {
          pl.walkPhase *= Math.max(0, 1 - dt * 6);
        }
      }

      // 60 FPS FoxAnimator: maszyna stanów (Bieg 4f, Obrót Frontowy, Oddech/Mruganie 4f, Zaklęcie 2f, Sus 2f, Ult 2f, Trafienie, Triumf)
      const moved = Math.hypot(pl.x - prevX, pl.y - prevY);
      const anim = pl.anim;
      if (anim) {
        // Czysty obrót frontowy — ZERO kartonowego spłaszczania Paper-Mario!
        anim.facingScale = pl.facing < 0 ? -1 : 1;
        if (anim.turnTimer > 0) anim.turnTimer = Math.max(0, anim.turnTimer - dt);

        // Sprężysty squash & stretch (tłumiona sprężyna harmoniczna)
        const springAcc = -175 * anim.springS - 15 * anim.springVel;
        anim.springVel += springAcc * dt;
        anim.springS = clamp(anim.springS + anim.springVel * dt, -0.24, 0.24);

        // Liczniki stanów
        if (anim.castTimer > 0) anim.castTimer = Math.max(0, anim.castTimer - dt);
        if (anim.castThrottle > 0) anim.castThrottle = Math.max(0, anim.castThrottle - dt);
        if (anim.lungeTimer > 0) anim.lungeTimer = Math.max(0, anim.lungeTimer - dt);
        if (anim.spinTimer > 0) anim.spinTimer = Math.max(0, anim.spinTimer - dt);
        if (anim.dashLandTimer > 0) anim.dashLandTimer = Math.max(0, anim.dashLandTimer - dt);
        if (anim.hurtTimer > 0) anim.hurtTimer = Math.max(0, anim.hurtTimer - dt);
        if (anim.celebrateTimer > 0) anim.celebrateTimer = Math.max(0, anim.celebrateTimer - dt);
        if (r.ult && r.ult.active) anim.ultTime += dt;

        // Płynne przejście bieg <-> postój (eliminuje migotanie przy mikroruchach)
        const isMovingNow = pl.dashTimer <= 0 && moved > 0.35;
        anim.moveBlend = clamp(anim.moveBlend + (isMovingNow ? dt * 11 : -dt * 10), 0, 1);

        // Cykl biegu zsynchronizowany 1:1 z przebiegniętym dystansem (zero ślizgania i zero powrotu do Idle!)
        if (isMovingNow) {
          anim.runDist += moved;
          anim.runFrame = Math.floor(anim.runDist / 27) & 3;
        } else {
          anim.idleTime += dt;
        }

        // Naturalne, urocze mruganie (^ ^) podczas postoju co 2.8–5.2 s (czasem podwójne mrugnięcie)
        if (anim.blinkTimer > 0) {
          anim.blinkTimer = Math.max(0, anim.blinkTimer - dt);
          if (anim.blinkTimer <= 0 && anim.doubleBlinkQueued) {
            anim.doubleBlinkQueued = false;
            anim.blinkCd = 0.16;
          }
        } else {
          anim.blinkCd -= dt;
          if (anim.blinkCd <= 0) {
            anim.blinkTimer = 0.17;
            if (Math.random() < 0.24) {
              anim.doubleBlinkQueued = true;
              anim.blinkCd = 0.22;
            } else {
              anim.blinkCd = 2.8 + Math.random() * 2.5;
            }
          }
        }

        // Rozwiąż priorytet stanu -> dokładna komórka (col, row) w arkuszu 4x4
        if (anim.hurtTimer > 0) {
          anim.state = 'hurt';
          anim.col = 2;
          anim.row = 3;
        } else if (r.ult && r.ult.active) {
          anim.state = 'ult';
          anim.col = Math.floor(anim.ultTime * 4.8) & 1;
          anim.row = 3;
        } else if (pl.dashTimer > 0) {
          anim.state = 'dash';
          anim.col = pl.dashTimer > 0.055 ? 2 : 3;
          anim.row = 2;
        } else if (anim.dashLandTimer > 0) {
          anim.state = 'dash_land';
          anim.col = 3;
          anim.row = 2;
        } else if (anim.celebrateTimer > 0) {
          anim.state = 'celebrate';
          anim.col = 3;
          anim.row = 3;
        } else if (anim.lungeTimer > 0) {
          anim.state = 'cast';
          const lp = 1 - anim.lungeTimer / 0.18;
          anim.col = lp < 0.30 ? 0 : 1;
          anim.row = 2;
        } else if (anim.castTimer > 0) {
          anim.state = 'cast';
          const progress = 1 - anim.castTimer / Math.max(0.01, anim.castDuration);
          anim.col = progress < 0.36 ? 0 : 1;
          anim.row = 2;
        } else if (anim.moveBlend > 0.26) {
          anim.state = 'run';
          anim.col = anim.runFrame;
          anim.row = 0;
        } else {
          anim.state = 'idle';
          anim.row = 1;
          if (anim.blinkTimer > 0) {
            anim.col = 2; // Urocze mrugnięcie ^ ^
          } else {
            const idleSeq = [0, 1, 0, 3];
            anim.col = idleSeq[Math.floor(anim.idleTime * 1.85) & 3];
          }
        }
      }

      // Ślady łapek Liska + ciche kroki i mikro-efekty podłoża (liście / śnieg / para oddechu)
      if (!this.headless) {
        const biome = r.stage ? r.stage.biomeStyle : 'meadow';
        if (moved > 0.5) {
          pl.pawDistAccum += moved;
          if (pl.pawDistAccum >= 27) {
            pl.pawDistAccum %= 27;
            const moveAng = Math.atan2(pl.y - prevY, pl.x - prevX);
            r.pawprints.push({
              x: pl.x,
              y: pl.y + 4,
              angle: moveAng,
              life: 2.6,
              maxLife: 2.6
            });
            if (r.pawprints.length > 45) r.pawprints.shift();
            const stepAudio = this.audio || getAudio();
            if (stepAudio && typeof stepAudio.footstep === 'function') {
              this.audio = stepAudio;
              stepAudio.footstep(biome);
            }
            // Subtelne podrywane drobinki spod łapek (liście jesieni / puch śniegu / kryształowy pyłek / rosa)
            if (r.particles.length < 180) {
              const kickColor = biome === 'autumn'
                ? (Math.random() < 0.5 ? '#ff9d3b' : '#e04f26')
                : biome === 'frost'
                  ? '#dff4ff'
                  : biome === 'crystal'
                    ? '#72f0eb'
                    : '#c8f59c';
              r.particles.push({
                x: pl.x - Math.cos(moveAng) * 10 + randRange(-6, 6),
                y: pl.y + 6 + randRange(-3, 3),
                vx: -Math.cos(moveAng) * randRange(16, 42) + randRange(-14, 14),
                vy: -randRange(14, 34),
                size: biome === 'autumn' ? randRange(2.4, 3.8) : randRange(1.6, 2.8),
                color: kickColor,
                life: 0.42,
                maxLife: 0.42
              });
            }
          }
        }
        // Chmurka pary oddechu na Gwiezdnym Szczycie (mróz)
        if (biome === 'frost') {
          pl._breathTimer = (pl._breathTimer || 0) - dt;
          if (pl._breathTimer <= 0) {
            pl._breathTimer = 1.65 + Math.random() * 0.7;
            if (r.particles.length < 180) {
              r.particles.push({
                x: pl.x + pl.facing * 14,
                y: pl.y - 20,
                vx: pl.facing * 16 + randRange(-5, 5),
                vy: -14 - Math.random() * 8,
                size: 4.2,
                color: 'rgba(230, 246, 255, 0.55)',
                life: 0.75,
                maxLife: 0.75
              });
            }
          }
        }
        for (let i = r.pawprints.length - 1; i >= 0; i--) {
          r.pawprints[i].life -= dt;
          if (r.pawprints[i].life <= 0) r.pawprints.splice(i, 1);
        }
      }

      // Zanikanie powidoków
      for (let i = pl.afterimages.length - 1; i >= 0; i--) {
        pl.afterimages[i].alpha -= dt * 2.4;
        if (pl.afterimages[i].alpha <= 0) pl.afterimages.splice(i, 1);
      }
    }

    _healPlayer(amount, opts) {
      const r = this.run;
      if (!r || !r.player || amount <= 0) return 0;
      const pl = r.player;
      const o = opts || {};
      const bonusMult = o.ignoreBonus ? 1 : ((r.stats && r.stats.healBonusMult) || 1);
      const dmMult = o.ignoreDarkMoon ? 1 : ((r.darkMoon && r.darkMoon.healMult) || 1);
      const scaledRaw = o.alreadyScaled ? amount : (amount * bonusMult * dmMult);
      const scaled = o.fractional ? scaledRaw : Math.max(1, Math.round(scaledRaw));
      if (pl.hp < pl.maxHp) {
        pl.hp = Math.min(pl.maxHp, pl.hp + scaled);
      }
      return scaled;
    }

    _damagePlayer(amount, sourceName) {
      const r = this.run;
      const pl = r.player;
      if (pl.invulnTimer > 0 || this.modeState !== 'playing' || r.dyingAnim) return;

      const dmgMult = (r.stats && typeof r.stats.dmgTakenMult === 'number') ? r.stats.dmgTakenMult : 1.0;
      const dmg = Math.max(1, Math.round(amount * dmgMult));
      pl.hp -= dmg;
      pl.invulnTimer = 0.50;
      pl.hitFlash = 1.0;
      if (sourceName) r.lastDamageSource = sourceName;
      this._triggerFoxAnim('hurt');

      this._audio('playerHurt');
      this._addShake(0.20, 6);
      this._addFloatText(pl.x, pl.y - 34, `-${dmg}`, '#ff6b7a', 1.15);
      this._spawnBurst(pl.x, pl.y, '#ff6b7a', 10, 140);

      // Pasyw Misia Polarnego (slowOnHit): fala spowolnienia wokół po otrzymaniu obrażeń!
      if (r.fox.id === 'bear' || (r.fox.bonuses && r.fox.bonuses.slowOnHit)) {
        const rad = 185 * r.stats.areaMult;
        r.shockwaves.push({
          kind: 'frost_pulse',
          x: pl.x,
          y: pl.y,
          radius: rad,
          t: 0,
          dur: 0.45
        });
        for (const e of r.enemies) {
          const d2 = distSq(pl.x, pl.y, e.x, e.y);
          if (d2 <= rad * rad) {
            e.slowTimer = Math.max(e.slowTimer, 3.0);
            e.slowFactor = Math.min(e.slowFactor || 1, 0.55);
            const d = Math.sqrt(d2) || 1;
            const push = e.isBoss ? 25 : 135;
            e.knockVx += ((e.x - pl.x) / d) * push;
            e.knockVy += ((e.y - pl.y) / d) * push;
          }
        }
      }

      if (pl.hp <= 0) {
        if (pl.revivesLeft > 0) {
          this._triggerPhoenixRevive();
        } else {
          pl.hp = 0;
          r.causeOfDeath = r.lastDamageSource || _tr('Nieznany wróg', 'Unknown foe');
          if (this.headless) {
            this._finishRun(false);
          } else {
            this._startFoxDefeatAnim(r.causeOfDeath);
          }
        }
      }

      this._pushHudUpdate(true);
    }

    _startFoxDefeatAnim(causeOfDeath) {
      const r = this.run;
      if (!r || r.dyingAnim) return;
      const pl = r.player;
      const foxId = (r.fox && r.fox.id) || 'star';
      const cause = causeOfDeath || _tr('Nieznany wróg', 'Unknown foe');

      this.clearSavedSession();
      this._resetPointer();
      this.keys = Object.create(null);

      // Zatrzymaj ewentualny dash / ruch i przygotuj kinową animację upadku (2.05 s)
      pl.dashTimer = 0;
      pl.hitFlash = 1.0;
      if (pl.anim) {
        pl.anim.state = 'hurt';
        pl.anim.row = 3;
        pl.anim.col = 2;
        pl.anim.hurtTimer = 2.2;
      }

      const propKind = foxId === 'beaver'
        ? 'fallen_mallet'
        : foxId === 'badger'
          ? 'fallen_toque'
          : (foxId === 'star' && r.foxSkinId === 'royal')
            ? 'fallen_crown'
            : null;

      const fallDir = -(pl.facing || 1);
      r.dyingAnim = {
        t: 0,
        dur: 2.05,
        foxId,
        propKind,
        cause,
        fallDir,
        landed: false,
        crownX: pl.x,
        crownY: pl.y - 36,
        crownVx: (pl.facing || 1) * 92,
        crownVy: -195,
        crownRot: 0,
        crownBounces: 0,
        emitTimer: 0,
        audioPlayed: true
      };

      r.bannerText = _tr('💔 {hero} poległ! ({cause})', '💔 {hero} has fallen! ({cause})', {
        hero: r.fox ? r.fox.name : _tr('Bohater', 'Hero'),
        cause
      });
      r.bannerTimer = 2.2;
      this._addFloatText(pl.x, pl.y - 54, '💔 0 HP!', '#ff5c72', 1.38);
      this._addShake(0.32, 11);
      r.shockwaves.push({
        kind: 'synergy_nova',
        x: pl.x,
        y: pl.y,
        radius: 145,
        color: '#ff4d6a',
        t: 0,
        dur: 0.55
      });

      // Unikalny początkowy rozbłysk pożegnalny dla każdego z 7 bohaterów (z paletą aktywnej skórki!)
      const burstMap = {
        star: ['#ffe67a', 18, 165],
        lynx: ['#f28c38', 14, 150],
        bear: ['#9ef4ff', 18, 160],
        raccoon: ['#ff8a34', 20, 175],
        hare: ['#b8c8ff', 18, 155],
        beaver: ['#78f0a4', 18, 165],
        badger: ['#ffd066', 18, 165]
      };
      const bm = burstMap[foxId] || burstMap.star;
      const heroPal = r.foxPalette || (r.fox && r.fox.palette) || {};
      const burstCol = heroPal.accent || heroPal.lightColor || bm[0];
      this._spawnBurst(pl.x, pl.y - 12, burstCol, bm[1], bm[2]);
      if (foxId === 'lynx') {
        this._spawnPhysicalBurst(pl.x, pl.y - 18, 'leaf_chip', '#e85a2a', 8, 145);
        this._spawnPhysicalBurst(pl.x, pl.y - 18, 'leaf_chip', '#f5b038', 6, 125);
      }
      this._audio('gameOver');
    }

    _updateDyingAnim(rawDt) {
      const r = this.run;
      const da = r && r.dyingAnim;
      if (!da) return;
      const pl = r.player;

      da.t += rawDt;
      const worldDt = rawDt * (da.t < 0.22 ? 0.05 : 0.14);

      if (r.shakeTime > 0) r.shakeTime = Math.max(0, r.shakeTime - rawDt);
      if (pl.hitFlash > 0) pl.hitFlash = Math.max(0, pl.hitFlash - rawDt * 2.6);
      if (r.bannerTimer > 0) r.bannerTimer = Math.max(0, r.bannerTimer - rawDt);

      // Spowolnione dryfowanie otoczenia — świat zamiera, a uwaga skupia się na poległym bohaterze
      this._updateShockwaves(rawDt * 0.65);
      this._updateParticlesAndText(rawDt * 0.78);
      for (let i = 0; i < r.enemies.length; i++) {
        const e = r.enemies[i];
        if (e.hp <= 0) continue;
        const dx = pl.x - e.x;
        const dy = pl.y - e.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d > e.radius + pl.radius + 8) {
          const sp = (e.speed || 60) * 0.45;
          e.x += (dx / d) * sp * worldDt;
          e.y += (dy / d) * sp * worldDt;
        }
      }
      for (let i = r.enemyProjectiles.length - 1; i >= 0; i--) {
        const ep = r.enemyProjectiles[i];
        ep.x += (ep.vx || 0) * worldDt;
        ep.y += (ep.vy || 0) * worldDt;
        ep.life -= worldDt;
        if (ep.life <= 0) r.enemyProjectiles.splice(i, 1);
      }

      // Moment miękkiego upadku bohatera na ziemię (t = 0.44 s)
      if (!da.landed && da.t >= 0.44) {
        da.landed = true;
        this._spawnPhysicalBurst(pl.x + da.fallDir * 12, pl.y + 4, 'dust_puff', '#dfd2b8', 6, 85);
        this._addShake(0.10, 3.5);
        if (da.foxId === 'lynx') {
          this._spawnPhysicalBurst(pl.x + da.fallDir * 10, pl.y - 8, 'leaf_chip', '#d94826', 6, 105);
          this._spawnPhysicalBurst(pl.x + da.fallDir * 10, pl.y - 8, 'leaf_chip', '#f2b840', 5, 95);
        }
      }

      // Fizyka odbijającego się rekwizytu (młotek Bobra / czapka kucharska Borsuka / korona Królewskiej skórki Liska)!
      if (da.propKind) {
        const groundY = pl.y + 6;
        da.crownVy += 540 * rawDt;
        da.crownX += da.crownVx * rawDt;
        da.crownY += da.crownVy * rawDt;
        if (da.crownY >= groundY) {
          da.crownY = groundY;
          if (da.crownBounces < 2) {
            da.crownBounces++;
            da.crownVy = -Math.abs(da.crownVy) * 0.44;
            da.crownVx *= 0.62;
          } else {
            da.crownVy = 0;
            da.crownVx *= Math.max(0, 1 - rawDt * 6);
          }
        }
        da.crownRot += da.crownVx * rawDt * 0.045;
      }

      // Ciągłe, unikalne bajkowe cząsteczki pożegnalne dla każdego z 7 bohaterów!
      da.emitTimer -= rawDt;
      if (da.emitTimer <= 0 && da.t < da.dur - 0.12) {
        da.emitTimer = 0.075;
        const fx = pl.x + da.fallDir * (da.landed ? 14 : 6);
        const fy = pl.y - 4;
        if (da.foxId === 'star') {
          const skinPal = r.foxPalette || (r.fox && r.fox.palette) || {};
          r.particles.push({
            x: fx + randRange(-24, 24),
            y: fy + randRange(-14, 8),
            vx: randRange(-18, 18),
            vy: randRange(-68, -36),
            size: randRange(3.2, 5.8),
            color: Math.random() < 0.5 ? (skinPal.accent || '#ffe878') : (skinPal.wandTip || skinPal.lightColor || '#a6f4ff'),
            life: 0.95,
            maxLife: 0.95
          });
        } else if (da.foxId === 'lynx') {
          r.particles.push({
            kind: 'leaf_chip',
            x: fx + randRange(-36, 36),
            y: fy - randRange(24, 58),
            vx: randRange(-26, 26),
            vy: randRange(24, 52),
            rot: Math.random() * TAU,
            vrot: randRange(-5, 5),
            size: randRange(12, 18),
            color: Math.random() < 0.5 ? '#e85a2a' : '#f2b830',
            life: 1.05,
            maxLife: 1.05
          });
        } else if (da.foxId === 'bear') {
          r.particles.push({
            x: fx + randRange(-28, 28),
            y: fy + randRange(-12, 10),
            vx: randRange(-22, 22),
            vy: randRange(-54, -24),
            size: randRange(3.4, 6.2),
            color: Math.random() < 0.5 ? '#d8fcff' : '#8ce4ff',
            life: 1.0,
            maxLife: 1.0
          });
        } else if (da.foxId === 'raccoon') {
          r.particles.push({
            x: fx + randRange(-20, 20),
            y: fy + randRange(-10, 6),
            vx: randRange(-16, 16),
            vy: randRange(-74, -40),
            size: randRange(3.0, 5.5),
            color: Math.random() < 0.45 ? '#ff8834' : (Math.random() < 0.5 ? '#ffe066' : '#74f5a8'),
            life: 0.85,
            maxLife: 0.85
          });
          if (Math.random() < 0.45) {
            r.particles.push({
              kind: 'dust_puff',
              x: fx + randRange(-16, 16),
              y: fy - 6,
              vx: randRange(-12, 12),
              vy: randRange(-36, -18),
              size: randRange(11, 17),
              color: '#c8b8aa',
              life: 0.85,
              maxLife: 0.85
            });
          }
        } else if (da.foxId === 'hare') {
          const ang = da.t * 4.5 + Math.random() * 1.2;
          r.particles.push({
            x: fx + Math.cos(ang) * 20,
            y: fy + Math.sin(ang) * 8 - 8,
            vx: -Math.sin(ang) * 24,
            vy: randRange(-62, -34),
            size: randRange(3.2, 5.6),
            color: Math.random() < 0.5 ? '#c6d6ff' : '#b28cff',
            life: 1.0,
            maxLife: 1.0
          });
        } else if (da.foxId === 'beaver') {
          r.particles.push({
            x: fx + randRange(-26, 26),
            y: fy + randRange(-14, 10),
            vx: randRange(-18, 18),
            vy: randRange(-60, -30),
            size: randRange(3.2, 5.6),
            color: Math.random() < 0.55 ? '#74f5a8' : '#ffd858',
            life: 0.92,
            maxLife: 0.92
          });
        } else {
          // badger: przytulna złocista para kuchenna i okruszki!
          r.particles.push({
            kind: 'dust_puff',
            x: fx + randRange(-20, 20),
            y: fy - 6,
            vx: randRange(-14, 14),
            vy: randRange(-44, -22),
            size: randRange(10, 16),
            color: '#fff2d2',
            life: 0.88,
            maxLife: 0.88
          });
          r.particles.push({
            x: fx + randRange(-22, 22),
            y: fy + randRange(-12, 8),
            vx: randRange(-18, 18),
            vy: randRange(-58, -28),
            size: randRange(3.0, 5.0),
            color: '#ffd66b',
            life: 0.85,
            maxLife: 0.85
          });
        }
      }

      // Płynne wycentrowanie kamery na poległym lisku
      const camLerp = 1 - Math.exp(-9.0 * rawDt);
      r.camX = lerp(r.camX, pl.x + da.fallDir * 8, camLerp);
      r.camY = lerp(r.camY, pl.y, camLerp);

      if (da.t >= da.dur) {
        this._finishRun(false);
      }
    }

    _triggerPhoenixRevive() {
      const r = this.run;
      const pl = r.player;
      pl.revivesLeft--;
      pl.hp = Math.max(1, Math.round(pl.maxHp * 0.60));
      pl.invulnTimer = 2.5;
      pl.hitFlash = 0;

      r.phoenixAnim = { x: pl.x, y: pl.y, t: 0, dur: 1.45 };
      r.bannerText = _tr('🔥 ODRODZENIE FENIKSA!', '🔥 PHOENIX REVIVAL!');
      r.bannerTimer = 3.0;

      this._audio('revive');
      this._addShake(0.42, 12);
      this._spawnBurst(pl.x, pl.y, '#ffaa44', 38, 300);

      // Odrzuć i poparz wszystkich pobliskich wrogów, usuń pociski wroga
      const blastR = 340;
      for (const e of r.enemies) {
        const d2 = distSq(pl.x, pl.y, e.x, e.y);
        if (d2 <= blastR * blastR) {
          const d = Math.sqrt(d2) || 1;
          const force = e.isBoss ? 80 : 380;
          e.knockVx += ((e.x - pl.x) / d) * force;
          e.knockVy += ((e.y - pl.y) / d) * force;
          this._hitEnemy(e, (e.isBoss ? 120 : 180) * r.stats.dmgMult, { sourceId: 'phoenix', color: '#ff9642', forceBurn: true });
        }
      }
      r.enemyProjectiles.length = 0;

      this._emit('onToast', _tr('🔥 Pióro Feniksa! Odradzasz się z 60% HP i falą ognia!', '🔥 Phoenix Feather! You revive with 60% HP and a wave of flame!'), 'gold');
    }

    /* ------------------------------------------------------------------------
       5. FALE WROGÓW, BOSSOWIE, KAPLICZKA I SPOTKANIA (BORSUK / PAKT)
    ------------------------------------------------------------------------ */

    _getDayProgress() {
      const r = this.run;
      if (!r) return 0;
      if (!r.endless) {
        return clamp(r.elapsed / Math.max(1, r.targetDuration), 0, 1);
      }
      // W trybie nieskończonym delikatna pętla nocy i zorzy
      return 0.65 + 0.35 * (0.5 + 0.5 * Math.sin((r.elapsed - r.targetDuration) * 0.04));
    }

    _getPhaseLabel() {
      const r = this.run;
      if (!r) return '';
      if (r.endless) return _tr('∞ Nieskończona Noc', '∞ Endless Night');
      const labels = r.stage.phaseLabels || [_tr('Polana', 'Glade')];
      const p = this._getDayProgress();
      const idx = Math.min(labels.length - 1, Math.floor(p * labels.length));
      return labels[idx];
    }

    _getViewportSpawnPoint(angle, padMin, padMax) {
      const r = this.run;
      const pl = r.player;
      const vw = this.viewW || 1280;
      const vh = this.viewH || 720;
      const isPortrait = vh > vw * 1.12;
      const halfW = Math.max(180, vw * 0.5);
      const halfH = Math.max(180, vh * 0.5);
      const ca = Math.cos(angle);
      const sa = Math.sin(angle);
      const tx = Math.abs(ca) > 0.001 ? halfW / Math.abs(ca) : 1e9;
      const ty = Math.abs(sa) > 0.001 ? halfH / Math.abs(sa) : 1e9;
      const edgeDist = Math.min(tx, ty);
      const pMin = padMin !== undefined ? padMin : (isPortrait ? 20 : 36);
      const pMax = padMax !== undefined ? padMax : (isPortrait ? 56 : 92);
      const pad = randRange(pMin, pMax);
      const minSafe = isPortrait
        ? (r.elapsed < 22 ? 235 : 195)
        : (r.elapsed < 35 ? 320 : 245);
      const dist = Math.max(minSafe, edgeDist + pad);
      return { x: pl.x + ca * dist, y: pl.y + sa * dist };
    }

    _isInCombatView(x, y, margin) {
      const r = this.run;
      if (!r || !r.player) return true;
      const cx = Number.isFinite(r.camX) ? r.camX : r.player.x;
      const cy = Number.isFinite(r.camY) ? r.camY : r.player.y;
      const vw = this.viewW || 1280;
      const vh = this.viewH || 720;
      const isPortrait = vh > vw * 1.12;
      const m = margin !== undefined ? margin : -10;
      const halfW = Math.max(160, vw * 0.5 + m);
      const halfH = Math.max(160, vh * 0.5 + m);
      const topInset = isPortrait && m <= 0 ? 48 : 0;
      const botInset = isPortrait && m <= 0 ? 40 : 0;
      return Math.abs(x - cx) <= halfW && (y >= cy - halfH + topInset) && (y <= cy + halfH - botInset);
    }

    _triggerWaveEvent() {
      const r = this.run;
      const eventType = r.waveEventIdx % 2 === 0 ? 'ring' : 'scarab_rush';
      r.waveEventIdx++;

      if (eventType === 'ring') {
        const count = randInt(16, 22);
        const pool = r.stage.enemyPool || ['moth'];
        const ringEnemy = pool.includes('moth') ? 'moth' : (pool.includes('bat') ? 'bat' : pool[0]);
        const canSpawn = Math.max(4, Math.min(count, MAX_ENEMIES - r.enemies.length + 6));
        for (let i = 0; i < canSpawn; i++) {
          const a = (i / canSpawn) * TAU;
          const pt = this._getViewportSpawnPoint(a, 34, 66);
          this._spawnEnemy(ringEnemy, pt.x, pt.y);
        }
        r.bannerText = _tr('🌀 KRĄG LEŚNYCH STWORÓW OTACZA BOHATERA!', '🌀 A RING OF WOODLAND FOES SURROUNDS THE HERO!');
        r.bannerTimer = 3.6;
        this._emit('onToast', _tr('🌀 Wydarzenie Falowe: Krąg Stworów otacza polanę!', '🌀 Wave Event: A Ring of Foes encircles the glade!'), 'danger');
      } else {
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * TAU + Math.random() * 0.5;
          const pt = this._getViewportSpawnPoint(a, 24, 54);
          this._spawnEnemy(r.stage.rareEnemyId || 'scarab', pt.x, pt.y);
        }
        r.bannerText = _tr('🪲 ZŁOTA GORĄCZKA ŻUCZKÓW (3×)!', '🪲 GOLDEN SCARAB RUSH (3×)!');
        r.bannerTimer = 3.8;
        this._emit('onToast', _tr('🪲 Złota Gorączka Żuczków! Złap 3 Złote Żuczki naraz!', '🪲 Golden Scarab Rush! Catch all 3 Golden Scarabs!'), 'gold');
      }
      this._pushHudUpdate(true);
    }

    _updateSpawning(dt) {
      const r = this.run;
      const mode = r.mode;
      const stage = r.stage;
      const prog = r.elapsed / Math.max(1, r.targetDuration);
      const dm = r.darkMoon;
      const scarabRate = (r.dailyMods && r.dailyMods.scarabRateMult) || 1;

      // Tryb Boss Rush: 5 Bossów jeden po drugim!
      if (r.bossRush) {
        const br = r.bossRush;
        if (!r.activeBoss && br.index < br.queue.length && r.elapsed >= br.nextSpawnAt) {
          const bId = br.queue[br.index];
          const isFinal = br.index === br.queue.length - 1;
          br.index++;
          this._spawnBoss(bId, isFinal);
        }
      } else {
        // Mini-boss 1
        if (!r.miniBoss1Spawned && mode.miniBossFrac && prog >= mode.miniBossFrac) {
          r.miniBoss1Spawned = true;
          this._spawnBoss(stage.miniBossId, false);
        }
        // Mini-boss 2 (tryb Epicki)
        if (!r.miniBoss2Spawned && mode.secondMiniBossFrac && prog >= mode.secondMiniBossFrac) {
          r.miniBoss2Spawned = true;
          this._spawnBoss(stage.secondMiniBossId || stage.miniBossId, false);
        }
        // Finałowy Boss
        if (!r.finalBossSpawned && prog >= 1.0) {
          r.finalBossSpawned = true;
          this._spawnBoss(stage.finalBossId, true);
        }
        // Bossowie w trybie Nieskończonym
        if (r.endless && !r.activeBoss && r.elapsed >= r.nextEndlessBossAt) {
          const data = getData();
          const list = data.BOSSES_LIST;
          const pick = list[randInt(0, list.length - 1)];
          this._spawnBoss(pick.id, false);
          r.nextEndlessBossAt = r.elapsed + 145;
        }
      }

      // Okresowe Wydarzenia Falowe (co ~85s: Krąg Stworów lub Złota Gorączka 3 Żuczków)
      r.waveEventTimer -= dt;
      if (r.waveEventTimer <= 0) {
        r.waveEventTimer = randRange(80, 92);
        this._triggerWaveEvent();
      }

      // Okresowi Elitarni Strażnicy Fal (od ~35% wyprawy: złota aura, wyraźny pasek HP, żywsza walka!)
      if (!r.bossRush && (prog >= 0.35 || r.endless)) {
        r.waveEliteTimer -= dt;
        if (r.waveEliteTimer <= 0 && r.enemies.length < MAX_ENEMIES) {
          r.waveEliteCount = (r.waveEliteCount || 0) + 1;
          r.waveEliteTimer = r.endless ? randRange(30, 40) : randRange(46, 58);
          const pool = stage.enemyPool || ['mushroom'];
          const unlockedCount = Math.max(3, Math.min(pool.length, Math.floor(2 + prog * pool.length)));
          const data = getData();
          // Wybierz solidnego stwora z odblokowanej puli biomu
          let eliteId = pool[Math.min(unlockedCount - 1, randInt(Math.floor(unlockedCount * 0.4), unlockedCount - 1))];
          if (data && data.ENEMIES) {
            const sturdy = pool.slice(0, unlockedCount).filter((id) => data.ENEMIES[id] && data.ENEMIES[id].hp >= 48);
            if (sturdy.length > 0) eliteId = sturdy[randInt(0, sturdy.length - 1)];
          }
          const pt = this._getViewportSpawnPoint(Math.random() * TAU);
          const hasEvo = r.evolutionIds && r.evolutionIds.length > 0;
          this._spawnEnemy(eliteId, pt.x, pt.y, {
            isElite: true,
            hpMult: hasEvo ? 3.2 : 2.5,
            sizeMult: 1.25,
            speedMult: 1.03,
            eliteDropsChest: false
          });
        }
      }

      // Rzadki Złoty Żuczek (ucieka i upuszcza Skrzynię Skarbów!)
      r.rareScarabTimer -= dt;
      if (r.rareScarabTimer <= 0) {
        r.rareScarabTimer = randRange(65, 95) / scarabRate;
        const pt = this._getViewportSpawnPoint(Math.random() * TAU, 24, 52);
        this._spawnEnemy(stage.rareEnemyId || 'scarab', pt.x, pt.y);
        this._emit('onToast', _tr('🪲 Pojawił się rzadki Złoty Żuczek! Złap go po Skrzynię!', '🪲 A rare Golden Scarab appeared! Catch it for a Treasure Chest!'), 'gold');
      }

      // Regularne fale (skalowane przez Mroczny Księżyc: Chmara Lasu)
      r.spawnTimer -= dt;
      if (r.spawnTimer <= 0) {
        const intensity = r.endless ? 1.55 + (r.elapsed - r.targetDuration) / 360 : 0.45 + prog * 1.15;
        const spawnMult = (mode.spawnRateMult || 1) * (dm.spawnRateMult || 1);
        const targetCap = Math.min(MAX_ENEMIES, Math.floor((26 + intensity * 62) * Math.min(1.35, dm.spawnRateMult || 1)));
        let interval = Math.max(0.22, (1.42 / (intensity * spawnMult)));
        // Gdy mocny build błyskawicznie czyści ekran, dynamicznie uzupełniaj fale, by ekran nie był pusty!
        if (prog >= 0.15 && r.enemies.length < Math.max(8, Math.floor(targetCap * 0.24))) {
          interval = Math.max(0.20, interval * 0.72);
        }
        r.spawnTimer = interval;

        if (r.enemies.length < targetCap) {
          const pool = stage.enemyPool || ['slime'];
          // Stopniowo odblokowujemy trudniejsze stworki z puli biomu
          const unlockedCount = Math.max(2, Math.min(pool.length, Math.floor(2 + prog * pool.length)));
          const packSize = Math.min(targetCap - r.enemies.length, randInt(1, Math.ceil((2.2 + intensity * 2.1) * Math.sqrt(dm.spawnRateMult || 1))));
          const baseAngle = Math.random() * TAU;

          const chosenType = pool[randInt(0, unlockedCount - 1)];
          // Nietoperze latają w stadach
          const count = chosenType === 'bat' ? Math.min(packSize + 3, targetCap - r.enemies.length) : packSize;

          for (let i = 0; i < count; i++) {
            const ang = baseAngle + randRange(-0.42, 0.42);
            const pt = this._getViewportSpawnPoint(ang);
            const typeId = (i === 0 || chosenType === 'bat') ? chosenType : pool[randInt(0, unlockedCount - 1)];
            this._spawnEnemy(typeId, pt.x, pt.y);
          }
        }
      }
    }

    _spawnMerchant() {
      const data = getData();
      const r = this.run;
      const pl = r.player;
      const rolled = data && typeof data.rollMerchantItems === 'function'
        ? data.rollMerchantItems(4)
        : [];
      const pt = this._findReachableGroundPoint(pl.x, pl.y, 340, 440, 42);
      r.merchant = {
        x: pt.x,
        y: pt.y,
        radius: 68,
        life: 85,
        seed: Math.random() * 100,
        greeting: pickMerchantGreeting(r.fox && r.fox.id),
        greetingLang: getActiveLang(),
        items: rolled.map((it) => ({ ...it, bought: false }))
      };
      this._pushBanner(_tr('🦡 Stary Borsuk Zielarz rozbił swój wędrowny kram w pobliżu!', '🦡 Old Herbalist Badger has set up his traveling stall nearby!'), 4.0);
      this._emit('onToast', _tr('🦡 Stary Borsuk Zielarz zawitał na polanę! Znajdź zieloną ikonę B na radarze!', '🦡 Old Herbalist Badger visited the glade! Find the green B icon on the radar!'), 'gold');
      this._pushHudUpdate(true);
    }

    _spawnPactAltar() {
      const data = getData();
      const r = this.run;
      const pl = r.player;
      const offers = data && typeof data.rollPactOffers === 'function'
        ? data.rollPactOffers(2)
        : [];
      const pt = this._findReachableGroundPoint(pl.x, pl.y, 350, 460, 40);
      r.pactAltar = {
        x: pt.x,
        y: pt.y,
        radius: 64,
        life: 85,
        seed: Math.random() * 100,
        offers
      };
      this._pushBanner(_tr('🔮 Starożytny Ołtarz Paktu wyłonił się z mgły!', '🔮 An Ancient Pact Altar has emerged from the mist!'), 3.8);
      this._emit('onToast', _tr('🔮 Pojawił się Ołtarz Paktu! Podejdź, jeśli odważysz się zawrzeć umowę!', '🔮 A Pact Altar has appeared! Approach if you dare strike a bargain!'), 'gold');
      this._pushHudUpdate(true);
    }

    _updateEncounters(dt) {
      const r = this.run;
      const pl = r.player;
      const prog = r.elapsed / Math.max(1, r.targetDuration);

      // Borsuk-Alchemik: 52% (tuż po 1. Mini-Bossie, i 76% w Epickiej, oraz cyklicznie w Nieskończonej)
      if (!r.merchant) {
        if (!r.merchant1Spawned && prog >= 0.52) {
          r.merchant1Spawned = true;
          this._spawnMerchant();
        } else if (!r.merchant2Spawned && r.mode.id === 'epic' && prog >= 0.76) {
          r.merchant2Spawned = true;
          this._spawnMerchant();
        } else if (r.endless && r.elapsed >= r.nextEndlessMerchantAt) {
          r.nextEndlessMerchantAt = r.elapsed + 210;
          this._spawnMerchant();
        }
      } else {
        r.merchant.life -= dt;
        const d2 = distSq(pl.x, pl.y, r.merchant.x, r.merchant.y);
        if (d2 <= r.merchant.radius * r.merchant.radius) {
          this.modeState = 'merchant';
          this._resetPointer();
          this.keys = Object.create(null);
          this._audio('merchantOpen');
          this._emit('onMerchantOpen', this._buildMerchantPayload());
          this._pushHudUpdate(true);
          return;
        }
        if (r.merchant.life <= 0) {
          r.merchant = null;
          this._pushHudUpdate(true);
        }
      }

      // Ołtarz Paktu: 22% i 62% czasu rundy (oraz cyklicznie w Nieskończonej)
      if (!r.pactAltar) {
        if (!r.pact1Spawned && prog >= 0.22) {
          r.pact1Spawned = true;
          this._spawnPactAltar();
        } else if (!r.pact2Spawned && prog >= 0.62) {
          r.pact2Spawned = true;
          this._spawnPactAltar();
        } else if (r.endless && r.elapsed >= r.nextEndlessPactAt) {
          r.nextEndlessPactAt = r.elapsed + 240;
          this._spawnPactAltar();
        }
      } else {
        r.pactAltar.life -= dt;
        const d2 = distSq(pl.x, pl.y, r.pactAltar.x, r.pactAltar.y);
        if (d2 <= r.pactAltar.radius * r.pactAltar.radius) {
          this.modeState = 'pact';
          this._resetPointer();
          this.keys = Object.create(null);
          this._emit('onPactOpen', this._buildPactPayload());
          this._pushHudUpdate(true);
          return;
        }
        if (r.pactAltar.life <= 0) {
          r.pactAltar = null;
          this._pushHudUpdate(true);
        }
      }
    }

    _computeTimeScale(r) {
      const modeId = (r && r.mode && r.mode.id) || 'quick';
      const dur = Math.max(1, (r && r.targetDuration) || 360);
      const rawProg = Math.max(0, ((r && r.elapsed) || 0) / dur);
      const p = Math.min(1, rawProg);
      let endScale = 4.40;
      let baseScale = 1 + p * 1.95 + p * p * 1.45;
      if (modeId === 'epic') {
        // Epicka 18 min: spokojniejszy start, wyraźnie silniejszy finał pod 6 Ewolucji + Limit Break
        endScale = 7.40;
        baseScale = 0.88 + p * 1.22 + p * p * 3.10 + p * p * p * 2.20;
      } else if (modeId === 'classic') {
        endScale = 5.30;
        baseScale = 0.94 + p * 1.66 + p * p * 2.70;
      }
      if (r && (r.endless || rawProg > 1)) {
        // Monotoniczny wzrost od dokładnego poziomu z końca wyprawy (bez spadku 4.40 -> 3.20!)
        const extraSec = Math.max(0, (r.elapsed || 0) - dur);
        return endScale + extraSec / 75 + Math.pow(extraSec / 240, 2) * 1.2;
      }
      return baseScale;
    }

    _spawnEnemy(typeId, x, y, extraOpts) {
      const data = getData();
      const r = this.run;
      const def = data.ENEMIES[typeId] || data.ENEMIES.slime;
      const o = extraOpts || {};
      const dm = r.darkMoon;
      const rb = r.runBonuses;

      const prog = r.elapsed / Math.max(1, r.targetDuration);
      const dmLvl = dm.level || 0;
      const dmHpPressure = dm.hpPressureMult || (1 + dmLvl * 0.14);
      const dmDmgPressure = dm.dmgPressureMult || (1 + dmLvl * 0.12);
      const dmSpdPressure = dm.spdPressureMult || (1 + dmLvl * 0.04);
      const timeScale = this._computeTimeScale(r);
      // Łagodne skalowanie HP fal tylko dla mocno rozwiniętych buildów ponad poziom etapu (świeży gracz na Etapie I = 1.0x!)
      const stgIdx = r.stage.index || 0;
      const evoCount = (r.evolutionIds && r.evolutionIds.length) || 0;
      const evoPer = stgIdx === 0 ? 0.26 : (stgIdx === 1 ? 0.14 : 0.06);
      const evoMobScale = (o.isSplitShard || prog < 0.22) ? 1.0 : (1 + evoCount * evoPer);
      const curDmgMult = (r.stats && r.stats.dmgMult) || 1.0;
      const expectedDmg = 1.40 + stgIdx * 0.26;
      const powerAdapt = (!o.isSplitShard && prog >= 0.22 && curDmgMult > expectedDmg)
        ? (1 + Math.min(0.75, (curDmgMult - expectedDmg) * 0.42))
        : 1.0;
      // Etap I (Polana): przy bardzo mocno rozwiniętej Kapliczce Pyłu lekko podbij samo HP mobów (0 zmiany obrażeń!), żeby weszły na ekran
      const m = r.meta || {};
      const metaOffense = (m.dmgMult || 1) * (1 / Math.max(0.65, m.cooldownMult || 1)) * (1 + (m.critChanceBonus || 0) * 1.2);
      const shrineStage1Hp = (!o.isSplitShard && stgIdx === 0 && metaOffense > 1.35)
        ? (1 + Math.min(0.45, (metaOffense - 1.35) * 0.45))
        : 1.0;
      const boostT = clamp((prog - MOB_HP_BOOST_FROM) / (MOB_HP_BOOST_TO - MOB_HP_BOOST_FROM), 0, 1);
      const early = stgIdx <= 1;
      const earlyT = early ? clamp((prog - EARLY_FROM) / (EARLY_TO - EARLY_FROM), 0, 1) : 0;
      const lateHpBoost = early
        ? (1 + EARLY_HP_BOOST * earlyT) * (o.isElite ? 1 + (EARLY_ELITE_HP - 1) * earlyT : 1)
        : 1 + MOB_HP_BOOST * boostT;
      const hpScale = lateHpBoost * timeScale * (r.stage.difficultyMult || 1) * (o.hpMult || 1) * (dm.enemyHpMult || 1) * dmHpPressure * evoMobScale * powerAdapt * shrineStage1Hp;
      const dmgScale = (1 + EARLY_DMG_BOOST * earlyT) * (1 + prog * 0.95 + prog * prog * 0.50) * Math.pow(r.stage.difficultyMult || 1, 0.72) * (dm.enemyDmgMult || 1) * dmDmgPressure * (rb.pactEnemyDmgMult || 1);
      const stageSpdRamp = 1 + Math.min(0.45, prog * 0.25) * (1 + (r.stage.index || 0) * 0.08);
      const spdScale = (o.speedMult || 1) * stageSpdRamp * (dm.enemySpeedMult || 1) * dmSpdPressure * (rb.pactEnemySpeedMult || 1);

      // Najpierw szukaj czystego gruntu (dla naziemnych), dopiero POTEM weryfikuj minSafe i krawędź ekranu (koniec z pop-inem na mostach!)
      const isFlying = FLYING_ENEMY_IDS.has(def.id);
      const safePt = this._resolveSafeOffscreenGroundPoint(x, y, def.size || 18, isFlying, Boolean(o.allowNear));
      x = safePt.x;
      y = safePt.y;

      const maxHp = Math.max(8, Math.round(def.hp * hpScale));
      const enemy = {
        id: def.id,
        def,
        isBoss: false,
        isFinalBoss: false,
        isElite: Boolean(o.isElite),
        isPactElite: Boolean(o.isPactElite),
        eliteDropsChest: Boolean(o.eliteDropsChest),
        isSplitShard: Boolean(o.isSplitShard),
        x,
        y,
        vx: 0,
        vy: 0,
        knockVx: 0,
        knockVy: 0,
        facing: x < r.player.x ? 1 : -1,
        hp: maxHp,
        maxHp,
        speed: def.speed * spdScale,
        dmg: Math.max(3, Math.round(def.dmg * dmgScale * (o.isElite ? 1.30 : 1))),
        radius: def.size * (o.sizeMult || 1),
        spriteSize: def.spriteSize * (o.sizeMult || 1),
        hitFlash: 0,
        slowTimer: 0,
        slowFactor: 1,
        freezeTimer: 0,
        burnTimer: 0,
        burnDps: 0,
        burnTick: 0,
        burnSourceId: null,
        vulnTimer: 0,
        vulnPct: 0,
        animPhase: Math.random() * TAU,
        actionTimer: randRange(1.4, 3.2),
        chargeTimer: 0,
        chargeDirX: 0,
        chargeDirY: 0,
        fireflyHitCd: 0
      };

      r.enemies.push(enemy);
      return enemy;
    }

    _spawnBoss(bossId, isFinalBoss) {
      const data = getData();
      const r = this.run;
      const def = data.BOSSES[bossId] || data.BOSSES.mushroom_king;
      const dm = r.darkMoon;
      const rb = r.runBonuses;

      const prog = r.elapsed / Math.max(1, r.targetDuration);
      const dmLvl = dm.level || 0;
      const dmBossHpPressure = dm.bossHpPressureMult || (1 + dmLvl * 0.18);
      const dmBossSpdPressure = dm.bossSpdPressureMult || (1 + dmLvl * 0.04);
      const dmDmgPressure = dm.dmgPressureMult || (1 + dmLvl * 0.12);

      const stgIdx = r.stage.index || 0;
      const isStage1Regular = (stgIdx === 0 && !r.bossRush);
      const endlessExtraSec = Math.max(0, r.elapsed - r.targetDuration);
      const endlessScale = r.endless ? (1.7 + endlessExtraSec / 170) : 1.0;
      const brMult = r.bossRush ? (r.mode.bossHpMult || 0.86) * (0.72 + (r.bossRush.index - 1) * 0.16) : 1.0;
      const miniFactor = r.bossRush ? 1.0 : (isFinalBoss ? 1.0 : (isStage1Regular ? 0.60 : 0.68));

      // Skalowanie HP bossa od realnej siły gracza (Etap I: łagodne; Etapy II–V i Boss Rush: realne wyzwanie bez gąbek HP!)
      const m = r.meta || {};
      const st = r.stats || {};
      const metaOffense = (m.dmgMult || 1) * (1 / Math.max(0.65, m.cooldownMult || 1)) * (1 + (m.critChanceBonus || 0) * 1.2);
      const curOffense = (st.dmgMult || 1) * (1 / Math.max(0.40, st.cdMult || 1)) * (1 + (st.critChance || 0.08) * ((st.critMult || 1.65) - 1));
      const evoCount = (r.evolutionIds && r.evolutionIds.length) || 0;
      const synCount = (r.activeSynergyIds && r.activeSynergyIds.size) || 0;
      const plLvl = (r.player && r.player.level) || 1;
      const lbCount = (rb && rb.limitBreakTotal) || 0;

      let evoScale;
      let powerScale;
      if (isStage1Regular) {
        // Etap I zostaje przyjazny dla świeżego gracza / dziecka; weteran dostaje co najwyżej łagodne wzmocnienie
        evoScale = 1 + evoCount * 0.25 + synCount * 0.06;
        const vetBump = Math.min(0.40, Math.max(0, metaOffense - 1.35) * 0.28 + Math.max(0, curOffense - 2.3) * 0.10);
        const modeBump = r.mode.id === 'epic' ? 1.20 : (r.mode.id === 'classic' ? 1.08 : 1.0);
        powerScale = (1 + vetBump + lbCount * 0.06) * modeBump;
      } else {
        // Etapy II–V oraz Boss Rush: HP bossa skaluje się z ewolucjami, synergiami, poziomem i realnym DPS-em gracza (z rozsądnym sufitem przeciw timeoutom)
        evoScale = 1 + evoCount * (isFinalBoss ? 0.44 : 0.32) + synCount * 0.12;
        const lvlScale = 1 + Math.max(0, plLvl - 10) * (stgIdx >= 2 ? 0.026 : 0.022);
        const metaScale = 1 + Math.max(0, metaOffense - 1.05) * (0.24 + stgIdx * 0.03);
        const expectedOff = 1.45 + stgIdx * 0.18;
        const offenseAdapt = 1 + Math.min(0.55, Math.max(0, curOffense - expectedOff) * 0.20) + lbCount * 0.10;
        const modeBump = r.bossRush
          ? 1.0
          : (r.mode.id === 'epic' ? (isFinalBoss ? 1.40 : 1.22) : (r.mode.id === 'classic' ? (isFinalBoss ? 1.30 : 1.12) : 1.0));
        const powerCap = r.mode.id === 'epic' ? 3.2 : (r.mode.id === 'classic' ? 2.65 : 2.35);
        powerScale = Math.min(powerCap, lvlScale * metaScale * offenseAdapt * modeBump);
      }

      const hpMult = Math.pow(r.stage.difficultyMult || 1, 0.56) * miniFactor * brMult * endlessScale * evoScale * powerScale * (0.95 + Math.min(1.2, prog) * 0.25) * (dm.bossHpMult || 1) * dmBossHpPressure;

      const ang = Math.random() * TAU;
      const dist = 420;
      const midBossBoost = (!r.bossRush && !isFinalBoss && stgIdx <= 1) ? MIDBOSS_HP_BOOST : 1;
      const maxHp = Math.round(def.hp * hpMult * midBossBoost);
      const isFlyingBoss = FLYING_ENEMY_IDS.has(def.id);
      const bossPt = isFlyingBoss
        ? { x: r.player.x + Math.cos(ang) * dist, y: r.player.y + Math.sin(ang) * dist }
        : this._findReachableGroundPoint(r.player.x, r.player.y, 330, 440, def.size || 40, ang);

      const stageBossSpdBoost = (!isStage1Regular && def.id === 'mushroom_king') ? 1.12 : 1.0;
      const stageBossDmgBoost = isStage1Regular ? 0.84 : (r.bossRush ? 0.90 : (1.0 + stgIdx * 0.08));

      const boss = {
        id: def.id,
        def,
        isBoss: true,
        isFinalBoss: Boolean(isFinalBoss),
        isElite: false,
        phase: 1,
        phaseShieldTimer: 0,
        phase2FirstAttack: false,
        bossAttackFlash: 0,
        ccMeter: 0,
        ccImmuneTimer: 0,
        ccDiminishCount: 0,
        ccDecayTimer: 0,
        ccImmuneToastCd: 0,
        x: bossPt.x,
        y: bossPt.y,
        vx: 0,
        vy: 0,
        knockVx: 0,
        knockVy: 0,
        facing: 1,
        hp: maxHp,
        maxHp,
        speed: def.speed * stageBossSpdBoost * (dm.bossSpeedMult || 1) * dmBossSpdPressure * (rb.pactEnemySpeedMult || 1),
        dmg: Math.round(def.dmg * stageBossDmgBoost * Math.pow(r.stage.difficultyMult || 1, 0.68) * endlessScale * (dm.enemyDmgMult || 1) * dmDmgPressure * (rb.pactEnemyDmgMult || 1)),
        radius: def.size,
        spriteSize: def.spriteSize,
        hitFlash: 0,
        slowTimer: 0,
        slowFactor: 1,
        freezeTimer: 0,
        burnTimer: 0,
        burnDps: 0,
        burnTick: 0,
        burnSourceId: null,
        vulnTimer: 0,
        vulnPct: 0,
        animPhase: 0,
        patternIdx: 0,
        patternTimer: 1.6,
        leapState: null,
        dashState: null,
        bossOffGroundT: 0,
        bossStuckT: 0,
        fireflyHitCd: 0
      };

      r.enemies.push(boss);
      r.activeBoss = boss;
      const brTag = r.bossRush ? ` (${r.bossRush.index}/${r.bossRush.total})` : '';
      r.bannerText = isFinalBoss
        ? _tr('👑 FINAŁOWY BOSS{br}: {name}!', '👑 FINAL BOSS{br}: {name}!', { br: brTag, name: def.name })
        : _tr('⚠️ BOSS{br}: {name}!', '⚠️ BOSS{br}: {name}!', { br: brTag, name: def.name });
      r.bannerTimer = 4.2;

      const useFinaleMusic = isFinalBoss || (r.bossRush && r.bossRush.index >= 4);
      this._audioPan(boss.x);
      this._audio('bossWarn');
      this._audio('setBiome', useFinaleMusic ? 'finale' : 'boss');
      this._addShake(0.42, 9);
      this._emit('onBossIntro', {
        id: def.id,
        name: def.name,
        title: def.title || '',
        imgSrc: def.imgSrc || '',
        color: def.color || '#ffe066',
        isFinal: Boolean(isFinalBoss),
        bossNum: r.bossRush ? r.bossRush.index : null,
        totalBosses: r.bossRush ? r.bossRush.total : null
      });
      this._emit('onToast', _tr('{icon} Nadciąga {name} — {title}!', '{icon} {name} approaches — {title}!', {
        icon: isFinalBoss ? '👑' : '⚠️',
        name: def.name,
        title: def.title
      }), 'danger');
      this._pushHudUpdate(true);
      return boss;
    }

    _updateShrine(dt) {
      const r = this.run;
      if (!r.shrine && r.elapsed >= r.nextShrineAt) {
        const pt = this._findReachableGroundPoint(r.player.x, r.player.y, 400, 560, 56);
        r.shrine = {
          x: pt.x,
          y: pt.y,
          radius: 86,
          progress: 0,
          chargeTime: 3.8,
          playerInside: false,
          soundTick: 0
        };
        r.bannerText = _tr('⛩️ Kapliczka Runiczna przebudziła się w pobliżu!', '⛩️ A Runic Shrine has awakened nearby!');
        r.bannerTimer = 3.5;
        this._emit('onToast', _tr('⛩️ Odnajdź Kapliczkę Runiczną i postój w kręgu po Błogosławieństwo!', '⛩️ Find the Runic Shrine and stand in the circle for a Blessing!'), 'gold');
        this._pushHudUpdate(true);
      }

      if (r.shrine) {
        const sh = r.shrine;
        const d = Math.hypot(r.player.x - sh.x, r.player.y - sh.y);
        sh.playerInside = d <= sh.radius + r.player.radius * 0.5;
        if (sh.playerInside) {
          sh.progress = Math.min(1, sh.progress + dt / sh.chargeTime);
          sh.soundTick += dt;
          if (sh.soundTick >= 0.42) {
            sh.soundTick = 0;
            this._audio('shrineCharge', sh.progress);
          }
          if (sh.progress >= 1) {
            this._completeShrine(sh);
          }
        } else if (sh.progress > 0) {
          sh.progress = Math.max(0, sh.progress - dt * 0.18);
        }
      }
    }

    _completeShrine(sh) {
      const r = this.run;
      r.shrinesCleared++;
      r.score += 600;
      this._audio('shrineComplete');
      this._spawnBurst(sh.x, sh.y, '#ffe066', 32, 240);

      const roll = randInt(0, 3);
      if (roll === 0) {
        r.player.hp = r.player.maxHp;
        this._addFloatText(r.player.x, r.player.y - 42, _tr('PEŁNE HP!', 'FULL HP!'), '#7ef5ad', 1.35);
        this._emit('onToast', _tr('⛩️ Błogosławieństwo Kapliczki: Pełne Uzdrowienie!', '⛩️ Shrine Blessing: Full Healing!'), 'gold');
      } else if (roll === 1) {
        for (const pk of r.pickups) {
          if (pk.type === 'xp' || pk.type === 'stardust') pk.magnetized = true;
        }
        this._audio('magnet');
        this._addFloatText(r.player.x, r.player.y - 42, _tr('WIELKI MAGNES!', 'GRAND MAGNET!'), '#8ce8ff', 1.35);
        this._emit('onToast', _tr('⛩️ Błogosławieństwo Kapliczki: Wielki Magnes Wróżek!', '⛩️ Shrine Blessing: Grand Fairy Magnet!'), 'gold');
      } else if (roll === 2) {
        this._addBuff('shrine_power', this._localizeBuffName('shrine_power'), '⛩️', 25, 0.30, 0.15);
        this._addFloatText(r.player.x, r.player.y - 42, _tr('+30% MOCY (25s)!', '+30% MIGHT (25s)!'), '#ffd670', 1.35);
        this._emit('onToast', _tr('⛩️ Błogosławieństwo Kapliczki: +30% Obrażeń i +15% Prędkości (25s)!', '⛩️ Shrine Blessing: +30% Damage & +15% Move Speed (25s)!'), 'gold');
      } else {
        r.stardustInRun += 8;
        r.chests.push({ x: sh.x, y: sh.y, stardust: 10, seed: Math.random() * 100 });
        this._addFloatText(sh.x, sh.y - 36, _tr('ZŁOTA SKRZYNIA +8 ✨', 'GOLDEN CHEST +8 ✨'), '#ffe066', 1.3);
        this._emit('onToast', _tr('⛩️ Błogosławieństwo Kapliczki: Złota Skrzynia i +8 Pyłu!', '⛩️ Shrine Blessing: Golden Chest & +8 Stardust!'), 'gold');
      }

      r.shrine = null;
      r.nextShrineAt = r.elapsed + randRange(75, 105);
      this._pushHudUpdate(true);
    }

    /* ------------------------------------------------------------------------
       6. SYSTEM 10 BRONI + 8 LEGENDARNYCH EWOLUCJI
    ------------------------------------------------------------------------ */

    _findNearestEnemies(x, y, maxRange, limit, opts) {
      const r = this.run;
      const maxR2 = maxRange * maxRange;
      const checkView = !(opts && opts.allowOffscreen);
      const list = [];
      for (let i = 0; i < r.enemies.length; i++) {
        const e = r.enemies[i];
        if (e.hp <= 0) continue;
        if (checkView && !this._isInCombatView(e.x, e.y, -8)) continue;
        const d2 = distSq(x, y, e.x, e.y);
        if (d2 <= maxR2) list.push({ e, d2 });
      }
      list.sort((a, b) => a.d2 - b.d2);
      return list.slice(0, limit).map((item) => item.e);
    }

    _updateWeapons(dt) {
      const data = getData();
      const r = this.run;
      const pl = r.player;

      for (const wId of r.weaponOrder) {
        const lvl = r.weapons[wId] || 0;
        if (lvl <= 0) continue;
        const wDef = data.WEAPONS[wId];
        if (!wDef) continue;

        const evoId = r.evolutions[wId] || null;
        const evoDef = evoId ? data.EVOLUTIONS[evoId] : null;
        const st = evoDef ? evoDef.stats : wDef.stats[Math.min(wDef.stats.length - 1, lvl - 1)];

        if (wId === 'fireflies') {
          this._updateFireflies(dt, lvl, st, evoId);
          continue;
        }
        if (wId === 'bees') {
          this._updateBees(dt, lvl, st, evoId);
          continue;
        }
        if (wId === 'broom') {
          this._updateBrooms(dt, lvl, st, evoId);
          continue;
        }

        const cd = (st.cooldown || 1.5) * r.stats.cdMult;
        r.weaponTimers[wId] = (r.weaponTimers[wId] || 0) - dt;
        if (r.weaponTimers[wId] <= 0) {
          r.weaponTimers[wId] = cd;
          this._fireWeapon(wId, lvl, st, evoId);
        }
      }
      // Update any bonus temporary bees (e.g. from living_fortress / forest_hive) even if bees weapon isn't ticked above
      if (!r.weapons.bees && r.bees && r.bees.length > 0) {
        this._updateBees(dt, 1, { count: 0, damage: 24, cooldown: 0.72, speed: 460, honeySlow: true, stingStackPct: 0.14 }, null);
      }
    }

    _updateFireflies(dt, lvl, st, evoId) {
      const r = this.run;
      const pl = r.player;
      const isSunCrown = evoId === 'sun_crown';
      const meteorBoost = (r.fireflyMeteorTimer || 0) > 0;
      const srcId = isSunCrown ? 'sun_crown' : 'fireflies';
      const orbSpeed = st.orbitSpeed * r.stats.tomeSpeedBonus * (meteorBoost ? 1.55 : 1.0);
      r.fireflyAngle += orbSpeed * dt;

      const baseRadius = st.orbitRadius * r.stats.areaMult * (meteorBoost ? 1.15 : 1.0);
      const hitRad = st.hitRadius * r.stats.areaMult;
      const dmg = st.damage * r.stats.dmgMult * (meteorBoost ? 1.30 : 1.0);

      // Korona Słońca: podwójny pierścień płonących gwiazd (wewnętrzny + zewnętrzny)!
      const orbs = [];
      if (isSunCrown) {
        const innerCount = 4;
        const outerCount = st.count || 8;
        for (let i = 0; i < innerCount; i++) {
          const a = -r.fireflyAngle * 1.15 + (i / innerCount) * TAU;
          orbs.push({ x: pl.x + Math.cos(a) * (baseRadius * 0.58), y: pl.y + Math.sin(a) * (baseRadius * 0.58), idx: i });
        }
        for (let i = 0; i < outerCount; i++) {
          const a = r.fireflyAngle + (i / outerCount) * TAU;
          orbs.push({ x: pl.x + Math.cos(a) * baseRadius, y: pl.y + Math.sin(a) * baseRadius, idx: innerCount + i });
        }
      } else {
        const count = st.count || 2;
        for (let i = 0; i < count; i++) {
          const a = r.fireflyAngle + (i / count) * TAU;
          orbs.push({ x: pl.x + Math.cos(a) * baseRadius, y: pl.y + Math.sin(a) * baseRadius, idx: i });
        }
      }

      // Ślady świetlików
      if (!this.headless) {
        while (r.fireflyTrails.length < orbs.length) r.fireflyTrails.push([]);
        for (let i = 0; i < orbs.length; i++) {
          const tr = r.fireflyTrails[i];
          tr.push({ x: orbs[i].x, y: orbs[i].y });
          if (tr.length > 9) tr.shift();
        }
      }
      r._currentFireflyOrbs = orbs;

      // Kolizje z wrogami
      const fireflyCd = isSunCrown ? 0.22 : (st.hitCd || 0.30);
      for (let i = 0; i < r.enemies.length; i++) {
        const e = r.enemies[i];
        if (e.hp <= 0 || e.fireflyHitCd > 0) continue;
        for (let j = 0; j < orbs.length; j++) {
          const o = orbs[j];
          const radSum = hitRad + e.radius;
          if (distSq(o.x, o.y, e.x, e.y) <= radSum * radSum) {
            e.fireflyHitCd = fireflyCd;
            this._hitEnemy(e, dmg, {
              sourceId: srcId,
              synergyBonusId: meteorBoost ? 'meteor_swarm' : null,
              synergyBonusShare: meteorBoost ? (0.30 / 1.30) : 0,
              color: (isSunCrown || meteorBoost) ? '#ffae3b' : '#ffe066',
              knockback: isSunCrown ? 110 : 80,
              fromX: pl.x,
              fromY: pl.y,
              forceBurn: isSunCrown || meteorBoost
            });
            if (st.sparkBurst || isSunCrown || meteorBoost) {
              this._spawnBurst(o.x, o.y, meteorBoost ? '#ffbe42' : '#ffe066', 6, 120);
            }
            break;
          }
        }
      }

      // Korona Słońca: co 0,9 s wystrzeliwuje 4 przebijające promienie słonecznego żaru!
      if (isSunCrown) {
        r.sunFlareTimer -= dt;
        if (r.sunFlareTimer <= 0) {
          r.sunFlareTimer = (st.solarFlareInterval || 0.9) * r.stats.cdMult;
          const flareCount = st.solarFlareCount || 4;
          const targets = this._findNearestEnemies(pl.x, pl.y, 640, flareCount);
          for (let i = 0; i < flareCount; i++) {
            const t = targets[i % Math.max(1, targets.length)];
            const ang = t
              ? Math.atan2(t.y - pl.y, t.x - pl.x) + (targets.length < flareCount ? (i * 0.14) : 0)
              : (this.time * 1.6 + (i / flareCount) * TAU);
            r.playerProjectiles.push({
              kind: 'solarFlare',
              sourceId: 'sun_crown',
              x: pl.x,
              y: pl.y,
              vx: Math.cos(ang) * 640,
              vy: Math.sin(ang) * 640,
              angle: ang,
              radius: 20 * r.stats.areaMult,
              damage: dmg * 1.45,
              life: 1.05,
              hitIds: new Set(),
              trail: []
            });
          }
          if (targets.length > 0) this._audio('spell', 'fireflies');
        }
      }
    }

    _updateBees(dt, lvl, st, evoId) {
      const r = this.run;
      const pl = r.player;
      const isEvo = evoId === 'hive_queen';
      const srcId = isEvo ? 'hive_queen' : 'bees';
      const summonMult = (r.fox && r.fox.bonuses && r.fox.bonuses.summonPowerMult) || 1.0;
      const extraFoxBees = (st.count > 0 && r.fox && r.fox.bonuses && r.fox.bonuses.extraBees) ? r.fox.bonuses.extraBees : 0;
      const baseTargetCount = (st.count || 0) + extraFoxBees;

      // Ewolucja Królowa Ula: przywołuje unoszący się Złoty Ul Królowej towarzyszący Liskowi + leczy złotym miodem!
      if (isEvo) {
        if (!r.hiveCompanion) {
          r.hiveCompanion = { x: pl.x - 42, y: pl.y - 36, bob: 0, healTimer: 3.5 };
        }
        const hc = r.hiveCompanion;
        hc.bob += dt * 3.8;
        const goalX = pl.x - (pl.facing || 1) * 44;
        const goalY = pl.y - 36 + Math.sin(hc.bob) * 6;
        hc.x = lerp(hc.x, goalX, Math.min(1, dt * 6.5));
        hc.y = lerp(hc.y, goalY, Math.min(1, dt * 6.5));
        hc.healTimer -= dt;
        if (hc.healTimer <= 0) {
          hc.healTimer = 3.5;
          if (pl.hp < pl.maxHp && st.hiveHeal > 0) {
            const healAmt = this._healPlayer(st.hiveHeal);
            this._spawnBurst(pl.x, pl.y - 12, '#ffd94a', 7, 110);
            if (!this.headless) {
              this._addFloatText(pl.x, pl.y - 38, `+${healAmt} HP 🍯`, '#ffe066', 1.05);
            }
          }
        }
      } else {
        r.hiveCompanion = null;
      }

      // Count permanent bees (exclude temporary synergy bees with tempLife)
      let permCount = 0;
      for (let i = r.bees.length - 1; i >= 0; i--) {
        const b = r.bees[i];
        if (b.tempLife !== undefined) {
          b.tempLife -= dt;
          if (b.tempLife <= 0) r.bees.splice(i, 1);
        } else {
          permCount++;
        }
      }

      const spawnOriginX = r.hiveCompanion ? r.hiveCompanion.x : pl.x;
      const spawnOriginY = r.hiveCompanion ? r.hiveCompanion.y : pl.y;
      while (permCount < baseTargetCount) {
        const a = Math.random() * TAU;
        r.bees.push({
          x: spawnOriginX + Math.cos(a) * 32,
          y: spawnOriginY + Math.sin(a) * 32,
          vx: 0,
          vy: 0,
          angle: a,
          orbitOffset: a,
          attackCd: randRange(0, 0.35),
          evolved: isEvo,
          trail: []
        });
        permCount++;
      }

      const dmg = (st.damage || 18) * r.stats.dmgMult * summonMult;
      const spd = (st.speed || 420) * (1 + (r.stats.speedMult - 1) * 0.4);
      const hitCd = ((st.cooldown || 0.78) * r.stats.cdMult) / summonMult;
      const stingPct = st.stingStackPct || 0.14;
      const huntDur = st.duration || (isEvo ? 8.5 : 5.2);
      const huntRange = (340 + huntDur * 18) * r.stats.areaMult;
      const honeySlowDur = Math.max(1.6, huntDur * 0.30);
      const nearby = this._findNearestEnemies(pl.x, pl.y, huntRange, Math.max(8, r.bees.length + 2));

      for (let i = 0; i < r.bees.length; i++) {
        const bee = r.bees[i];
        if (isEvo && bee.tempLife === undefined) bee.evolved = true;
        bee.attackCd = Math.max(0, bee.attackCd - dt);
        bee.orbitOffset += dt * 3.5;

        // Prioritize bosses/elites for ~half the swarm so Bees shred tough targets via Sting Stacking!
        let target = null;
        if (nearby.length > 0) {
          if (i % 2 === 0) {
            const tough = nearby.find((e) => e.isBoss || e.isElite);
            target = tough || nearby[i % nearby.length];
          } else {
            target = nearby[i % nearby.length];
          }
        }

        let tx, ty;
        if (target && target.hp > 0) {
          tx = target.x + Math.cos(bee.orbitOffset * 1.9 + i) * 14;
          ty = target.y + Math.sin(bee.orbitOffset * 1.9 + i) * 14;
        } else {
          const ox = r.hiveCompanion ? r.hiveCompanion.x : pl.x;
          const oy = r.hiveCompanion ? r.hiveCompanion.y : pl.y;
          tx = ox + Math.cos(bee.orbitOffset + (i / Math.max(1, r.bees.length)) * TAU) * 68;
          ty = oy + Math.sin(bee.orbitOffset + (i / Math.max(1, r.bees.length)) * TAU) * 68;
        }

        const dx = tx - bee.x;
        const dy = ty - bee.y;
        const d = Math.hypot(dx, dy) || 1;
        const desiredVx = (dx / d) * spd;
        const desiredVy = (dy / d) * spd;
        bee.vx = lerp(bee.vx, desiredVx, Math.min(1, dt * 9.5));
        bee.vy = lerp(bee.vy, desiredVy, Math.min(1, dt * 9.5));
        bee.x += bee.vx * dt;
        bee.y += bee.vy * dt;
        bee.angle = Math.atan2(bee.vy, bee.vx);

        if (!this.headless) {
          bee.trail.push({ x: bee.x, y: bee.y });
          if (bee.trail.length > 7) bee.trail.shift();
        }

        if (target && target.hp > 0 && bee.attackCd <= 0) {
          const hitR = target.radius + (bee.evolved ? 22 : 18);
          if (distSq(bee.x, bee.y, target.x, target.y) <= hitR * hitR) {
            bee.attackCd = hitCd;
            target.stingStacks = Math.min(5, (target.stingStacks || 0) + 1);
            const stackMult = 1 + (target.stingStacks - 1) * stingPct;
            this._hitEnemy(target, dmg * stackMult, {
              sourceId: bee.sourceId || srcId,
              color: bee.evolved ? '#ffe45c' : '#ffd94a',
              slowDur: (st.honeySlow || bee.evolved) ? honeySlowDur : 0
            });
            this._audio('spell', isEvo ? 'hive_queen' : 'bees');
            this._spawnBurst(bee.x, bee.y, '#ffe066', 4, 85);
          }
        }
      }
    }

    _updateBrooms(dt, lvl, st, evoId) {
      const r = this.run;
      const pl = r.player;
      const isEvo = evoId === 'tidy_tornado';
      const srcId = isEvo ? 'tidy_tornado' : 'broom';
      const count = st.count || 1;
      const orbitR = (st.orbitRadius || 96) * r.stats.areaMult;
      const hitR = (st.hitRadius || 32) * r.stats.areaMult;
      const pullR = (st.pullRadius || 140) * r.stats.areaMult;
      const spd = (st.orbitSpeed || 2.8) * (r.stats.tomeSpeedBonus || 1);
      const dmg = (st.damage || 22) * r.stats.dmgMult;
      const hitCd = st.hitCd || 0.38;

      r.broomAngle = (r.broomAngle || 0) + spd * dt;
      while (r.brooms.length < count) {
        r.brooms.push({ x: pl.x, y: pl.y, angle: 0, spin: 0, evolved: isEvo, hitCooldowns: new Map(), dustTimer: 0 });
      }
      if (r.brooms.length > count) r.brooms.length = count;

      // Focus pile point slightly ahead of the fox so swept enemies clump cleanly for claws/starfall/acorns!
      const pileX = pl.x + (pl.lastDirX || pl.facing || 1) * (orbitR * 0.72);
      const pileY = pl.y + (pl.lastDirY || 0) * (orbitR * 0.72);

      for (let i = 0; i < count; i++) {
        const br = r.brooms[i];
        br.evolved = isEvo;
        const orbAng = r.broomAngle + (i / count) * TAU;
        br.x = pl.x + Math.cos(orbAng) * orbitR;
        br.y = pl.y + Math.sin(orbAng) * orbitR;
        br.angle = orbAng + Math.PI * 0.5;
        br.dustTimer = (br.dustTimer || 0) - dt;
        if (br.dustTimer <= 0) {
          br.dustTimer = isEvo ? 0.14 : 0.22;
          this._spawnPhysicalBurst(br.x, br.y + 6, 'dust_puff', '#dfd2b8', 1, 45);
        }

        // Decay hit cooldowns
        for (const [eid, cd] of br.hitCooldowns.entries()) {
          if (cd - dt <= 0) br.hitCooldowns.delete(eid);
          else br.hitCooldowns.set(eid, cd - dt);
        }

        // Sweep & group nearby enemies into a tidy clump + deal bristle damage!
        const sweepPullR2 = (hitR * 2.15) * (hitR * 2.15);
        for (const e of r.enemies) {
          if (e.hp <= 0) continue;
          const d2 = distSq(br.x, br.y, e.x, e.y);
          if (d2 <= sweepPullR2 && !e.isBoss) {
            // Pull enemy tangentially toward the clumping point!
            const tx = pileX - e.x;
            const ty = pileY - e.y;
            const tl = Math.hypot(tx, ty) || 1;
            const pullStrength = (isEvo ? 185 : 125) * dt;
            e.x += (tx / tl) * pullStrength;
            e.y += (ty / tl) * pullStrength;
          }
          const hSum = hitR + e.radius;
          if (d2 <= hSum * hSum && !br.hitCooldowns.has(e)) {
            br.hitCooldowns.set(e, hitCd);
            this._hitEnemy(e, dmg, {
              sourceId: srcId,
              color: isEvo ? '#ffd98c' : '#e6b873',
              knockback: isEvo ? 75 : 45,
              fromX: br.x,
              fromY: br.y
            });
            this._audio('spell', srcId);
          }
        }

        // Vacuum nearby XP gems (& berries only when below 100% HP) straight toward the hero!
        const pR2 = pullR * pullR;
        for (let p = 0; p < r.pickups.length; p++) {
          const pk = r.pickups[p];
          if (pk.type === 'berry' && pl.hp >= pl.maxHp) continue;
          if (distSq(br.x, br.y, pk.x, pk.y) <= pR2) {
            pk.magnetized = true;
            const dx = pl.x - pk.x;
            const dy = pl.y - pk.y;
            const dl = Math.hypot(dx, dy) || 1;
            const pullV = (isEvo ? 420 : 280) * dt;
            pk.x += (dx / dl) * pullV;
            pk.y += (dy / dl) * pullV;
          }
        }
      }
    }

    _spawnTempBee(x, y, srcId) {
      const r = this.run;
      if (!r || !r.bees) return;
      let tempCount = 0;
      for (let i = 0; i < r.bees.length; i++) {
        if (r.bees[i].tempLife !== undefined) tempCount++;
      }
      if (tempCount >= 18 || r.bees.length >= 38) return;
      const data = getData();
      const summonMult = (r.fox && r.fox.bonuses && r.fox.bonuses.summonPowerMult) || 1.0;
      const isEvo = Boolean(r.evolutions && r.evolutions.bees === 'hive_queen');
      let beeDur = 4.5;
      if (isEvo && data && data.EVOLUTIONS && data.EVOLUTIONS.hive_queen) {
        beeDur = data.EVOLUTIONS.hive_queen.stats.duration || 8.5;
      } else if (r.weapons && r.weapons.bees > 0 && data && data.WEAPONS && data.WEAPONS.bees) {
        const bSt = data.WEAPONS.bees.stats[clamp(r.weapons.bees - 1, 0, data.WEAPONS.bees.stats.length - 1)];
        if (bSt && bSt.duration) beeDur = bSt.duration;
      }
      const a = Math.random() * TAU;
      r.bees.push({
        x: x + Math.cos(a) * 14,
        y: y + Math.sin(a) * 14,
        vx: Math.cos(a) * 260,
        vy: Math.sin(a) * 260,
        angle: a,
        orbitOffset: a,
        attackCd: 0.08,
        evolved: isEvo,
        tempLife: beeDur * summonMult,
        sourceId: srcId || 'bees',
        trail: []
      });
    }

    _updateTurrets(dt) {
      const r = this.run;
      if (!r || !r.turrets || r.turrets.length === 0) return;
      const pl = r.player;
      const summonMult = (r.fox && r.fox.bonuses && r.fox.bonuses.summonPowerMult) || 1.0;
      const hasLivingFortress = Boolean(r.activeSynergyIds && r.activeSynergyIds.has('living_fortress'));

      for (let i = r.turrets.length - 1; i >= 0; i--) {
        const tur = r.turrets[i];
        tur.life -= dt;
        if (tur.life <= 0) {
          this._spawnPhysicalBurst(tur.x, tur.y, 'dust_puff', '#c8e8d0', 4, 75);
          r.turrets.splice(i, 1);
          continue;
        }
        if (tur.recoil > 0) tur.recoil = Math.max(0, tur.recoil - dt * 6);
        tur.pulsePhase = (tur.pulsePhase || 0) + dt * 3.2;

        // Grove Citadel evolution: standing inside a tower's aura boosts its fire rate by +20%!
        const playerNear = distSq(pl.x, pl.y, tur.x, tur.y) <= 165 * 165;
        tur.boosted = Boolean(tur.evolved && playerNear);
        const rateMult = summonMult * (tur.boosted ? (1 + (tur.auraFireBoost || 0.20)) : 1.0);

        // Synergy Żywa Forteca (Leśna Wieżyczka + Rój Pszczółek): wieżyczka regularnie przyzywa pszczółkę!
        if (hasLivingFortress) {
          tur.beeTimer = (tur.beeTimer !== undefined ? tur.beeTimer : 1.4) - dt;
          if (tur.beeTimer <= 0) {
            tur.beeTimer = 2.8;
            this._spawnTempBee(tur.x, tur.y - 18, 'living_fortress');
          }
        }

        // Track & shoot nearest enemy within turret range!
        tur.fireTimer -= dt * rateMult;
        const target = this._findNearestEnemies(tur.x, tur.y, tur.range, 1)[0];
        if (target) {
          const wantAng = Math.atan2(target.y - (tur.y - 14), target.x - tur.x);
          tur.aimAngle = wantAng;
          if (tur.fireTimer <= 0) {
            tur.fireTimer = Math.max(0.18, (tur.fireRate || 0.65) * r.stats.cdMult);
            tur.recoil = 1.0;
            const burst = tur.burst || 1;
            const spread = tur.evolved ? 0.16 : 0.13;
            const spd = tur.evolved ? 640 : 540;
            const srcId = tur.sourceId || (tur.evolved ? 'grove_citadel' : 'totem');
            for (let b = 0; b < burst; b++) {
              const ang = wantAng + (b - (burst - 1) * 0.5) * spread;
              r.playerProjectiles.push({
                kind: 'turretBolt',
                sourceId: srcId,
                evolved: Boolean(tur.evolved),
                x: tur.x + Math.cos(ang) * 16,
                y: tur.y - 14 + Math.sin(ang) * 16,
                vx: Math.cos(ang) * spd,
                vy: Math.sin(ang) * spd,
                angle: ang,
                radius: tur.evolved ? 13 : 10,
                damage: tur.damage,
                pierceLeft: tur.pierce || 0,
                hitIds: new Set(),
                life: (tur.range + 80) / spd
              });
            }
            this._audioPan(tur.x);
            this._audio('spell', 'turretShot');
          }
        }
      }
    }

    _fireWeapon(wId, lvl, st, evoId) {
      const r = this.run;
      const pl = r.player;
      const dmg = (st.damage || st.impactDamage || 20) * r.stats.dmgMult;
      this._triggerFoxAnim('cast');

      if (wId === 'boomerang') {
        const isEvo = evoId === 'season_cyclone';
        const srcId = isEvo ? 'season_cyclone' : 'boomerang';
        const count = st.count || 1;
        const targets = this._findNearestEnemies(pl.x, pl.y, 540, count);
        for (let i = 0; i < count; i++) {
          let ang;
          if (isEvo) {
            ang = this.time * 1.4 + (i / count) * TAU;
          } else if (targets[i]) {
            ang = Math.atan2(targets[i].y - pl.y, targets[i].x - pl.x);
          } else {
            ang = Math.atan2(pl.lastDirY, pl.lastDirX) + (i - (count - 1) * 0.5) * 0.36;
          }
          const bSpd = st.speed || 480;
          const bOutTime = ((st.range || 320) * r.stats.areaMult) / bSpd;
          r.playerProjectiles.push({
            kind: 'boomerang',
            sourceId: srcId,
            evolved: isEvo,
            level: isEvo ? 6 : lvl,
            x: pl.x,
            y: pl.y,
            vx: Math.cos(ang) * bSpd,
            vy: Math.sin(ang) * bSpd,
            speed: bSpd,
            angle: ang,
            spin: 0,
            radius: (st.radius || 20) * r.stats.areaMult,
            damage: dmg,
            outTime: bOutTime,
            t: 0,
            life: Math.max(isEvo ? 2.1 : 1.75, bOutTime * 2.4),
            petalTick: 0,
            hitCooldowns: new Map(),
            trail: []
          });
        }
        this._audio('spell', 'boomerang');
      } else if (wId === 'starfall') {
        const isEvo = evoId === 'supernova_rain';
        const srcId = isEvo ? 'supernova_rain' : 'starfall';
        const count = st.count || 1;
        const targets = this._findNearestEnemies(pl.x, pl.y, 490, count * 2);
        for (let i = 0; i < count; i++) {
          let tx, ty;
          if (targets.length > 0) {
            const pick = targets[i % targets.length];
            tx = pick.x + randRange(-30, 30);
            ty = pick.y + randRange(-30, 30);
          } else {
            const a = Math.random() * TAU;
            const d = randRange(90, 290);
            tx = pl.x + Math.cos(a) * d;
            ty = pl.y + Math.sin(a) * d;
          }
          r.starfalls.push({
            sourceId: srcId,
            x: tx,
            y: ty,
            radius: (st.radius || 80) * r.stats.areaMult,
            damage: dmg,
            evolved: isEvo,
            guaranteedCrit: Boolean(st.guaranteedCrit),
            shards: st.shards || 0,
            t: 0,
            delay: isEvo ? 0.42 : 0.55,
            impacted: false,
            impactDur: 0.48
          });
        }
        this._audio('spell', 'starfall');
      } else if (wId === 'dewnova') {
        const isEvo = evoId === 'eternal_frost';
        const srcId = isEvo ? 'eternal_frost' : 'dewnova';
        const pulses = st.pulses || 1;
        for (let p = 0; p < pulses; p++) {
          r.shockwaves.push({
            kind: 'dewnova',
            sourceId: srcId,
            evolved: isEvo,
            x: pl.x,
            y: pl.y,
            radius: (st.radius || 130) * r.stats.areaMult,
            damage: dmg,
            slowDur: st.slowDuration || 2.2,
            freezeDur: st.freezeDuration || 0,
            knockback: st.knockback || 160,
            healOnPulse: st.healOnPulse || 0,
            delay: p * 0.22,
            t: -p * 0.22,
            dur: 0.52,
            hitIds: new Set(),
            healed: false
          });
        }
        this._audio('spell', 'dewnova');
      } else if (wId === 'lightning') {
        const isEvo = evoId === 'fairy_storm';
        const srcId = isEvo ? 'fairy_storm' : 'lightning';
        const bolts = st.bolts || 1;
        const chains = st.chains || 3;
        const jumpRange = (st.jumpRange || 190) * r.stats.areaMult;
        const starts = this._findNearestEnemies(pl.x, pl.y, 440 * r.stats.areaMult, bolts);

        if (starts.length > 0) {
          this._audio('spell', 'lightning');
          for (const first of starts) {
            const pts = [{ x: pl.x, y: pl.y - 16 }];
            const visited = new Set();
            let cur = first;
            for (let c = 0; c < chains && cur; c++) {
              visited.add(cur);
              pts.push({ x: cur.x, y: cur.y - 10 });
              this._hitEnemy(cur, dmg, { sourceId: srcId, color: isEvo ? '#d6a8ff' : '#b89cff' });
              this._spawnBurst(cur.x, cur.y, '#c8a8ff', 5, 110);

              // Szukaj kolejnego celu w zasięgu skoku (widocznego na ekranie)
              let best = null;
              let bestD2 = jumpRange * jumpRange;
              for (const cand of r.enemies) {
                if (cand.hp <= 0 || visited.has(cand)) continue;
                if (!this._isInCombatView(cand.x, cand.y, 14)) continue;
                const d2 = distSq(cur.x, cur.y, cand.x, cand.y);
                if (d2 < bestD2) {
                  bestD2 = d2;
                  best = cand;
                }
              }
              cur = best;
            }
            if (!this.headless) {
              r.lightningBolts.push({ points: pts, evolved: isEvo, alpha: 1.0, life: 0.34, maxLife: 0.34 });
            }
          }

          if (isEvo && st.magnetPulse) {
            for (const pk of r.pickups) {
              if (pk.type === 'xp' && distSq(pl.x, pl.y, pk.x, pk.y) <= 460 * 460) {
                pk.magnetized = true;
              }
            }
          }
        }
      } else if (wId === 'acorns') {
        const isEvo = evoId === 'ancient_oak';
        const srcId = isEvo ? 'ancient_oak' : 'acorns';
        const count = st.count || 2;
        const targets = this._findNearestEnemies(pl.x, pl.y, 520, count);
        if (targets.length === 0) {
          r.weaponTimers[wId] = 0.22;
          return;
        }
        for (let i = 0; i < count; i++) {
          const ang = (i / count) * TAU + Math.random() * 0.4;
          r.playerProjectiles.push({
            kind: 'acorn',
            sourceId: srcId,
            evolved: isEvo,
            x: pl.x + Math.cos(ang) * 16,
            y: pl.y + Math.sin(ang) * 16,
            vx: Math.cos(ang) * (st.speed || 350),
            vy: Math.sin(ang) * (st.speed || 350),
            speed: st.speed || 350,
            angle: ang,
            radius: (isEvo ? 18 : 13) * r.stats.areaMult,
            explosionRadius: (st.explosionRadius || 62) * r.stats.areaMult,
            damage: dmg,
            target: targets[i % targets.length] || null,
            life: 2.0,
            trail: []
          });
        }
        this._audio('spell', 'acorns');
      } else if (wId === 'lanterns') {
        const isEvo = evoId === 'phoenix_lantern';
        const srcId = isEvo ? 'phoenix_lantern' : 'lanterns';
        const count = st.count || 1;
        const targets = this._findNearestEnemies(pl.x, pl.y, 440, count);
        for (let i = 0; i < count; i++) {
          let tx, ty;
          if (targets[i]) {
            tx = targets[i].x + randRange(-25, 25);
            ty = targets[i].y + randRange(-25, 25);
          } else {
            const a = Math.random() * TAU;
            const d = randRange(120, 260);
            tx = pl.x + Math.cos(a) * d;
            ty = pl.y + Math.sin(a) * d;
          }
          r.playerProjectiles.push({
            kind: 'lantern',
            sourceId: srcId,
            evolved: isEvo,
            startX: pl.x,
            startY: pl.y,
            x: pl.x,
            y: pl.y,
            targetX: tx,
            targetY: ty,
            angle: Math.atan2(ty - pl.y, tx - pl.x),
            t: 0,
            dur: 0.52,
            impactDamage: (st.impactDamage || 24) * r.stats.dmgMult,
            tickDamage: (st.tickDamage || 12) * r.stats.dmgMult,
            poolRadius: (st.poolRadius || 72) * r.stats.areaMult,
            poolDuration: st.poolDuration || 3.2,
            healInPool: st.healInPool || 0
          });
        }
        this._audio('spell', 'lanterns');
      } else if (wId === 'crescents') {
        const isEvo = evoId === 'blood_eclipse';
        const srcId = isEvo ? 'blood_eclipse' : 'crescents';
        const count = st.count || 1;
        const nearest = this._findNearestEnemies(pl.x, pl.y, 460, 1)[0];
        const baseAng = nearest
          ? Math.atan2(nearest.y - pl.y, nearest.x - pl.x)
          : Math.atan2(pl.lastDirY || 0, pl.lastDirX || pl.facing || 1);

        const spawnArc = (dirAng, qty) => {
          for (let i = 0; i < qty; i++) {
            const spread = qty > 1 ? (i - (qty - 1) * 0.5) * (isEvo ? 0.22 : 0.24) : 0;
            const a = dirAng + spread;
            r.playerProjectiles.push({
              kind: 'crescent',
              sourceId: srcId,
              evolved: isEvo,
              x: pl.x + Math.cos(a) * 18,
              y: pl.y + Math.sin(a) * 18,
              vx: Math.cos(a) * (st.speed || 540),
              vy: Math.sin(a) * (st.speed || 540),
              angle: a,
              radius: (st.radius || 40) * r.stats.areaMult,
              damage: dmg,
              critBonus: st.critBonus || 0.12,
              bleedDps: (st.bleedDps || 0) * r.stats.dmgMult,
              life: isEvo ? 1.05 : 0.85,
              maxLife: isEvo ? 1.05 : 0.85,
              hitIds: new Set()
            });
          }
        };

        if (st.bidirectional) {
          const half = Math.max(1, Math.floor(count / 2));
          spawnArc(baseAng, half);
          spawnArc(baseAng + Math.PI, count - half);
        } else {
          spawnArc(baseAng, count);
        }
        this._audio('spell', isEvo ? 'blood_eclipse' : 'crescents');
      } else if (wId === 'harp') {
        // Złota Harfa / Astralna Symfonia: kierunkowe arpeggio świecących przebijających nut lecących w grupę wrogów!
        const isEvo = evoId === 'astral_symphony';
        const srcId = isEvo ? 'astral_symphony' : 'harp';
        const noteCount = st.notes || 4;
        const spd = st.speed || 480;
        const range = (st.range || 400) * r.stats.areaMult;
        const nearest = this._findNearestEnemies(pl.x, pl.y, range + 90, 1)[0];
        const baseAng = nearest
          ? Math.atan2(nearest.y - pl.y, nearest.x - pl.x)
          : Math.atan2(pl.lastDirY || 0, pl.lastDirX || pl.facing || 1);
        const fanTotal = isEvo ? 1.55 : Math.min(1.18, 0.42 + noteCount * 0.09);

        for (let k = 0; k < noteCount; k++) {
          const frac = noteCount > 1 ? (k / (noteCount - 1) - 0.5) : 0;
          const ang = baseAng + frac * fanTotal;
          const travelLife = range / spd;
          r.playerProjectiles.push({
            kind: 'harpNote',
            sourceId: srcId,
            evolved: isEvo,
            noteType: k % 2,
            colorIdx: k % 3,
            x: pl.x + Math.cos(ang) * 16,
            y: pl.y - 8 + Math.sin(ang) * 16,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            baseAng: ang,
            speed: spd,
            wavePhase: k * 0.85,
            age: 0,
            delay: k * (isEvo ? 0.025 : 0.032),
            radius: (st.radius || 18) * r.stats.areaMult,
            damage: dmg,
            vulnPct: st.vulnerabilityPct || 0,
            bonusDustChance: st.bonusDustChance || 0,
            life: travelLife,
            maxLife: travelLife,
            hitIds: new Set(),
            trail: []
          });
        }

        // Lśniący emblemat harfy + drgające struny nad Liskiem przy szarpnięciu akordu!
        r.harpEmblemTimer = isEvo ? 0.65 : 0.52;
        r.harpEmblemEvolved = isEvo;

        // Astralna Symfonia: muzyczny magnes przyciągający okoliczne kryształy XP!
        if (isEvo && st.magnetWave) {
          const magR = 320 * r.stats.areaMult;
          for (const pk of r.pickups) {
            if (pk.type === 'xp' && distSq(pl.x, pl.y, pk.x, pk.y) <= magR * magR) {
              pk.magnetized = true;
            }
          }
        }

        // Synergia Księżycowa Ballada (Harfa + Sierpy): każda salwa nut wysyła 2 echa srebrnych sierpów!
        if (r.activeSynergyIds && r.activeSynergyIds.has('lunar_ballad')) {
          for (let k = 0; k < 2; k++) {
            const ang = baseAng + (k === 0 ? 0.24 : -0.24);
            r.playerProjectiles.push({
              kind: 'crescent',
              sourceId: 'lunar_ballad',
              evolved: false,
              x: pl.x,
              y: pl.y,
              vx: Math.cos(ang) * 580,
              vy: Math.sin(ang) * 580,
              angle: ang,
              radius: 36 * r.stats.areaMult,
              damage: dmg * 0.85,
              critBonus: 0.22,
              life: 0.72,
              maxLife: 0.72,
              hitIds: new Set()
            });
          }
        }
        // Złota Harfa daje krótkie, radosne przyspieszenie Liska!
        pl.harpSpeedTimer = Math.max(pl.harpSpeedTimer, 1.25);
        this._recomputeStats();
        this._audio('spell', 'harp');
      } else if (wId === 'comet') {
        const isEvo = evoId === 'supernova_comet';
        const srcId = isEvo ? 'supernova_comet' : 'comet';
        const count = st.count || 1;
        const targets = this._findNearestEnemies(pl.x, pl.y, 520, count * 2);
        if (targets.length === 0) {
          r.weaponTimers[wId] = 0.22;
          return;
        }
        for (let i = 0; i < count; i++) {
          const pick = targets[i % targets.length];
          const tx = pick.x + randRange(-24, 24);
          const ty = pick.y + randRange(-24, 24);
          const ang = Math.atan2(ty - pl.y, tx - pl.x);
          const spd = st.speed || 500;
          r.playerProjectiles.push({
            kind: 'comet',
            sourceId: srcId,
            evolved: isEvo,
            x: pl.x,
            y: pl.y,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            angle: ang,
            radius: isEvo ? 24 : 18,
            explosionRadius: (st.radius || 84) * r.stats.areaMult,
            damage: dmg,
            trailDamage: (st.trailDamage || 16) * r.stats.dmgMult,
            trailTick: 0.08,
            meteorShards: st.meteorShards || 0,
            life: clamp(Math.hypot(tx - pl.x, ty - pl.y) / spd, 0.28, 0.95),
            trail: []
          });
        }
        this._audio('spell', 'starfall');
      } else if (wId === 'prism') {
        const isEvo = evoId === 'celestial_beam';
        const srcId = isEvo ? 'celestial_beam' : 'prism';
        const beams = st.beams || 2;
        const range = (st.range || 380) * r.stats.areaMult;
        const width = (st.width || 24) * r.stats.areaMult;
        const nearest = this._findNearestEnemies(pl.x, pl.y, range + 90, 1)[0];
        const baseAng = nearest
          ? Math.atan2(nearest.y - pl.y, nearest.x - pl.x)
          : Math.atan2(pl.lastDirY || 0, pl.lastDirX || pl.facing || 1);
        const spread = isEvo ? 0.28 : 0.24;
        const hasStarBurst = Boolean(st.starBurst);
        for (let i = 0; i < beams; i++) {
          const ang = baseAng + (i - (beams - 1) * 0.5) * spread;
          this._firePrismBeam(pl.x, pl.y - 10, ang, range, width, dmg, srcId, isEvo, hasStarBurst);
        }
        this._audio('prismBeam');
      } else if (wId === 'claws') {
        const isEvo = evoId === 'feral_claws';
        const srcId = isEvo ? 'feral_claws' : 'claws';
        const slashes = st.slashes || 1;
        const range = (st.range || 86) * r.stats.areaMult;
        const arcWidth = st.arcWidth || 0.68;
        // Poz. 1–5: celowanie kierunkowe w stronę ruchu/spojrzenia; Ewolucja (Furia Pazurów): namierza najbliższego wroga i bije potrójnym frontem + tył 360°!
        let baseAng = Math.atan2(pl.lastDirY || 0, pl.lastDirX || pl.facing || 1);
        if (isEvo) {
          const nearest = this._findNearestEnemies(pl.x, pl.y, range + 90, 1)[0];
          if (nearest) baseAng = Math.atan2(nearest.y - pl.y, nearest.x - pl.x);
        }
        const evoOffsets = [0, 1.15, -1.15, Math.PI];
        for (let k = 0; k < slashes; k++) {
          let ang = baseAng;
          if (isEvo) {
            ang = baseAng + (k < evoOffsets.length ? evoOffsets[k] : (k / slashes) * TAU);
          } else if (slashes === 2) {
            ang = baseAng + (k === 0 ? -0.22 : 0.22);
          } else if (slashes >= 3) {
            const fan = lvl >= 5 ? 1.15 : 0.68;
            ang = baseAng + (k === 0 ? 0 : k === 1 ? fan : -fan);
          }
          r.meleeSlashes.push({
            kind: 'claw',
            sourceId: srcId,
            level: isEvo ? 6 : lvl,
            evolved: isEvo,
            x: pl.x,
            y: pl.y,
            angle: ang,
            flip: (k & 1) === 1,
            range,
            arcWidth,
            damage: dmg,
            critBonus: st.critBonus || 0.22,
            bleedDps: (st.bleedDps || 0) * r.stats.dmgMult,
            critHeal: st.critHeal || 0,
            t: -k * 0.085,
            dur: isEvo ? 0.25 : 0.22,
            hitDone: false
          });
        }
        this._triggerFoxAnim('claw_lunge', Math.cos(baseAng), Math.sin(baseAng));
        this._audio('spell', srcId);
      } else if (wId === 'tailwhip') {
        const isEvo = evoId === 'nine_tails';
        const srcId = isEvo ? 'nine_tails' : 'tailwhip';
        const sweeps = st.sweeps || 1;
        const radius = (st.radius || 88) * r.stats.areaMult;
        const arcRad = Math.min(TAU, st.arcRad || 1.05);
        // Celowanie kierunkowe DO TYŁU (za plecy Liska): Poz. 1 to zwarte 60° smagnięcie ścigających wrogów, a Poz. 5/Ewo wymiata 330°–360°!
        const baseAng = Math.atan2(pl.lastDirY || 0, pl.lastDirX || pl.facing || 1) + Math.PI;
        const hasSyn = Boolean(r.activeSynergyIds && r.activeSynergyIds.has('wild_instinct'));
        const kb = (st.knockback || 265) * (hasSyn ? 1.30 : 1.0);
        for (let k = 0; k < sweeps; k++) {
          r.meleeSlashes.push({
            kind: 'tail',
            sourceId: srcId,
            level: isEvo ? 6 : lvl,
            evolved: isEvo,
            x: pl.x,
            y: pl.y,
            angle: baseAng + (k * Math.PI),
            flip: (k & 1) === 1,
            radius,
            arcRad,
            damage: dmg,
            knockback: kb,
            synergyClaw: hasSyn,
            t: -k * 0.14,
            dur: isEvo ? 0.32 : 0.26,
            hitIds: new Set(),
            dustSpawned: false
          });
        }
        this._triggerFoxAnim('tail_spin');
        this._audio('spell', srcId);
      } else if (wId === 'skillet') {
        const isEvo = evoId === 'golden_wok';
        const srcId = isEvo ? 'golden_wok' : 'skillet';
        const swings = st.swings || 1;
        const range = (st.range || 102) * r.stats.areaMult;
        const arcWidth = Math.min(TAU, st.arcWidth || 1.45);
        const nearest = this._findNearestEnemies(pl.x, pl.y, range + 120, 1)[0];
        const baseAng = nearest
          ? Math.atan2(nearest.y - pl.y, nearest.x - pl.x)
          : Math.atan2(pl.lastDirY || 0, pl.lastDirX || pl.facing || 1);
        for (let k = 0; k < swings; k++) {
          const ang = isEvo ? baseAng + k * Math.PI : (swings === 2 ? baseAng + (k === 0 ? -0.35 : 0.72) : baseAng);
          r.meleeSlashes.push({
            kind: 'skillet',
            sourceId: srcId,
            level: isEvo ? 6 : lvl,
            evolved: isEvo,
            x: pl.x,
            y: pl.y,
            angle: ang,
            flip: (k & 1) === 1,
            range,
            arcWidth,
            damage: dmg,
            stunDur: st.stunDur || 0.65,
            knockback: st.knockback || 250,
            deflectMult: st.deflectMult || 3.0,
            pancakeHeal: st.pancakeHeal || 0,
            t: -k * 0.14,
            dur: isEvo ? 0.30 : 0.25,
            hitDone: false
          });
        }
        this._triggerFoxAnim('claw_lunge', Math.cos(baseAng), Math.sin(baseAng));
        this._audio('spell', srcId);
      } else if (wId === 'duck') {
        const isEvo = evoId === 'viking_ducks';
        const srcId = isEvo ? 'viking_ducks' : 'duck';
        const count = st.count || 1;
        const spd = st.speed || 380;
        const nearest = this._findNearestEnemies(pl.x, pl.y, 460, 1)[0];
        const baseAng = nearest
          ? Math.atan2(nearest.y - pl.y, nearest.x - pl.x)
          : Math.atan2(pl.lastDirY || 0, pl.lastDirX || pl.facing || 1);
        for (let i = 0; i < count; i++) {
          const ang = baseAng + (i - (count - 1) * 0.5) * 0.48 + randRange(-0.12, 0.12);
          r.playerProjectiles.push({
            kind: 'duck',
            sourceId: srcId,
            evolved: isEvo,
            x: pl.x,
            y: pl.y,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            speed: spd,
            angle: ang,
            radius: (st.radius || 17) * r.stats.areaMult,
            damage: dmg,
            baseDamage: dmg,
            bouncesLeft: st.bounces || 5,
            bounceCount: 0,
            bounceDmgPct: st.bounceDmgPct || 0.18,
            maxBounceMult: st.maxBounceMult || (isEvo ? 4.0 : 3.2),
            panBoosted: false,
            life: isEvo ? 7.5 : 5.5,
            hitCooldowns: new Map(),
            wobble: Math.random() * TAU
          });
        }
        this._audio('spell', srcId);
      } else if (wId === 'banana') {
        const isEvo = evoId === 'royal_slip';
        const srcId = isEvo ? 'royal_slip' : 'banana';
        const count = st.count || 1;
        const backAng = Math.atan2(pl.lastDirY || 0, pl.lastDirX || pl.facing || 1) + Math.PI;
        for (let i = 0; i < count; i++) {
          const spread = count > 1 ? ((i / (count - 1)) - 0.5) * (isEvo ? 2.4 : 1.35) : 0;
          const a = backAng + spread + randRange(-0.18, 0.18);
          const dist = randRange(34, isEvo ? 115 : 78);
          const bpt = this._snapTowardPlayerGround(pl.x + Math.cos(a) * dist, pl.y + Math.sin(a) * dist, 14);
          r.bananaPeels.push({
            sourceId: srcId,
            evolved: isEvo,
            x: bpt.x,
            y: bpt.y,
            radius: (st.radius || 24) * r.stats.areaMult,
            damage: dmg,
            slipDmg: (st.slipDmg || 46) * r.stats.dmgMult,
            slipDur: st.slipDur || 0.80,
            slipSpeed: st.slipSpeed || 420,
            life: st.life || 9.0,
            maxLife: st.life || 9.0,
            rot: randRange(-0.4, 0.4)
          });
        }
        if (r.bananaPeels.length > 24) r.bananaPeels.splice(0, r.bananaPeels.length - 24);
        this._audio('spell', 'puffball');
      } else if (wId === 'slipper') {
        const isEvo = evoId === 'golden_slippers';
        const srcId = isEvo ? 'golden_slippers' : 'slipper';
        const count = st.count || 1;
        // Snajper na bossy i elity: sortuj widocznych wrogów od najgroźniejszego (Boss > Elita > najwyższe HP)!
        const candidates = [];
        for (let i = 0; i < r.enemies.length; i++) {
          const e = r.enemies[i];
          if (e.hp <= 0) continue;
          if (!this._isInCombatView(e.x, e.y, 80)) continue;
          const prio = (e.isBoss ? 1e9 : (e.isElite ? 1e6 : 0)) + e.hp;
          candidates.push({ e, prio });
        }
        candidates.sort((a, b) => b.prio - a.prio);
        if (candidates.length === 0) {
          r.weaponTimers[wId] = 0.25;
          return;
        }
        const spd = st.speed || 590;
        for (let i = 0; i < count; i++) {
          const target = candidates[i % candidates.length].e;
          const ang = Math.atan2(target.y - pl.y, target.x - pl.x);
          r.playerProjectiles.push({
            kind: 'slipper',
            sourceId: srcId,
            evolved: isEvo,
            x: pl.x,
            y: pl.y,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            speed: spd,
            spin: 0,
            radius: (st.radius || 18) * r.stats.areaMult,
            damage: dmg,
            target,
            chainsLeft: (st.chains || 1) - 1,
            vulnDur: st.vulnDur || 0,
            vulnPct: st.vulnPct || 0,
            hitIds: new Set(),
            life: 2.8
          });
        }
        this._audio('spell', srcId);
      } else if (wId === 'puffball') {
        const isEvo = evoId === 'mega_puffball';
        const srcId = isEvo ? 'mega_puffball' : 'puffball';
        const count = st.count || 1;
        const targets = this._findNearestEnemies(pl.x, pl.y, 440, count);
        const baseAng = Math.atan2(pl.lastDirY || 0, pl.lastDirX || pl.facing || 1);
        const spd = st.speed || 340;
        for (let i = 0; i < count; i++) {
          const ang = targets[i]
            ? Math.atan2(targets[i].y - pl.y, targets[i].x - pl.x)
            : baseAng + (i - (count - 1) * 0.5) * 0.52;
          r.playerProjectiles.push({
            kind: 'puffball',
            sourceId: srcId,
            evolved: isEvo,
            x: pl.x,
            y: pl.y,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            speed: spd,
            radius: (isEvo ? 22 : 15) * r.stats.areaMult,
            damage: dmg,
            hopsLeft: st.hops || 2,
            hopTimer: 0.42,
            hopDur: 0.42,
            cloudRadius: (st.cloudRadius || 68) * r.stats.areaMult,
            cloudDur: st.cloudDur || 3.2,
            cloudDps: (st.cloudDps || 18) * r.stats.dmgMult,
            hitCooldowns: new Map(),
            life: 3.4
          });
        }
        this._audio('spell', srcId);
      } else if (wId === 'totem') {
        const isEvo = evoId === 'grove_citadel';
        const srcId = isEvo ? 'grove_citadel' : 'totem';
        const extraTurrets = (r.fox && r.fox.bonuses && r.fox.bonuses.extraTurrets) || 0;
        const summonMult = (r.fox && r.fox.bonuses && r.fox.bonuses.summonPowerMult) || 1.0;
        const maxT = (st.maxTurrets || 1) + extraTurrets;
        const fwdAng = Math.atan2(pl.lastDirY || 0, pl.lastDirX || pl.facing || 1) + randRange(-0.55, 0.55);
        const rawX = pl.x + Math.cos(fwdAng) * randRange(52, 86);
        const rawY = pl.y + Math.sin(fwdAng) * randRange(52, 86);
        const pt = this._findClearGroundPoint(rawX, rawY, 22);
        const life = (st.turretLife || 12.0) * summonMult;
        r.turrets.push({
          sourceId: srcId,
          evolved: isEvo,
          x: pt.x,
          y: pt.y,
          aimAngle: fwdAng,
          damage: dmg * summonMult,
          fireRate: st.fireRate || 0.72,
          fireTimer: 0.15,
          range: (st.range || 340) * r.stats.areaMult,
          burst: st.burst || 1,
          pierce: st.pierce || 0,
          auraFireBoost: st.auraFireBoost || 0,
          life,
          maxLife: life,
          recoil: 0,
          boosted: false,
          pulsePhase: Math.random() * TAU
        });
        let nonUltTurrets = 0;
        for (let i = 0; i < r.turrets.length; i++) {
          if (r.turrets[i].sourceId !== 'ultimate') nonUltTurrets++;
        }
        while (nonUltTurrets > maxT) {
          const idx = r.turrets.findIndex((t) => t.sourceId !== 'ultimate');
          if (idx === -1) break;
          r.turrets.splice(idx, 1);
          nonUltTurrets--;
        }
        this._spawnPhysicalBurst(pt.x, pt.y, 'dust_puff', isEvo ? '#9effdf' : '#d6e8c8', 4, 85);
        this._spawnBurst(pt.x, pt.y - 12, isEvo ? '#5effc6' : '#8ef5b0', 10, 140);
        this._audio('spell', srcId);
      }
    }

    _firePrismBeam(x1, y1, ang, range, width, dmg, srcId, evolved, starBurst) {
      const r = this.run;
      const x2 = x1 + Math.cos(ang) * range;
      const y2 = y1 + Math.sin(ang) * range;
      r.prismBeams.push({
        x1, y1, x2, y2,
        width,
        evolved: Boolean(evolved),
        life: evolved ? 0.34 : 0.26,
        maxLife: evolved ? 0.34 : 0.26,
        alpha: 1
      });
      const dx = x2 - x1;
      const dy = y2 - y1;
      const lenSq = dx * dx + dy * dy || 1;
      const halfW = width * 0.65;
      let burstsLeft = starBurst ? 4 : 0;
      for (const e of r.enemies) {
        if (e.hp <= 0) continue;
        const t = clamp(((e.x - x1) * dx + (e.y - y1) * dy) / lenSq, 0, 1);
        const cx = x1 + dx * t;
        const cy = y1 + dy * t;
        const hitR = halfW + e.radius;
        if (distSq(e.x, e.y, cx, cy) <= hitR * hitR) {
          this._hitEnemy(e, dmg, {
            sourceId: srcId || 'prism',
            color: evolved ? '#9bfaff' : '#c6f6ff',
            forceBurn: Boolean(evolved)
          });
          if (evolved && r.particles.length < 185) {
            this._spawnBurst(e.x, e.y, '#9bfaff', 4, 110);
          }
          // Promień Niebios (starBurst): rozszczepia światło w gwiazdę wybuchów przy trafieniu!
          if (burstsLeft > 0) {
            burstsLeft--;
            const bRad = 66 * r.stats.areaMult;
            const bDmg = Math.max(14, Math.round(dmg * 0.36));
            if (r.shockwaves.length < 36) {
              r.shockwaves.push({
                kind: 'synergy_nova',
                x: e.x,
                y: e.y,
                radius: bRad,
                color: '#9bfaff',
                t: 0,
                dur: 0.26
              });
            }
            for (const other of r.enemies) {
              if (other.hp <= 0 || other === e) continue;
              if (distSq(e.x, e.y, other.x, other.y) <= (bRad + other.radius) ** 2) {
                this._hitEnemy(other, bDmg, {
                  sourceId: srcId || 'celestial_beam',
                  color: '#b8fcff',
                  isSynergyBurst: true
                });
              }
            }
          }
        }
      }
    }

    _updateMoonClones(dt) {
      const r = this.run;
      for (let i = r.moonClones.length - 1; i >= 0; i--) {
        const mc = r.moonClones[i];
        mc.timer += dt;
        if (mc.timer >= mc.delay) {
          // Detonacja gwiezdnego klona!
          r.shockwaves.push({
            kind: 'moon_burst',
            x: mc.x,
            y: mc.y,
            radius: mc.radius,
            t: 0,
            dur: 0.42
          });
          for (const e of r.enemies) {
            if (e.hp <= 0) continue;
            if (distSq(mc.x, mc.y, e.x, e.y) <= (mc.radius + e.radius) * (mc.radius + e.radius)) {
              this._hitEnemy(e, mc.damage, {
                sourceId: 'moon_clone',
                color: '#c2d8ff',
                knockback: 180,
                fromX: mc.x,
                fromY: mc.y
              });
            }
          }
          this._audio('spell', 'starfall');
          this._spawnBurst(mc.x, mc.y, '#c2d8ff', 20, 210);
          r.moonClones.splice(i, 1);
        }
      }
    }

    _updatePlayerProjectiles(dt) {
      const r = this.run;
      const pl = r.player;

      for (let i = r.playerProjectiles.length - 1; i >= 0; i--) {
        const pr = r.playerProjectiles[i];

        if (pr.kind === 'boomerang') {
          pr.t += dt;
          pr.life -= dt;
          pr.spin += dt * (pr.evolved ? 16 : 12);

          if (pr.t > pr.outTime) {
            const dx = pl.x - pr.x;
            const dy = pl.y - pr.y;
            const d = Math.hypot(dx, dy) || 1;
            const retSpeed = pr.speed * 1.35;
            pr.vx = lerp(pr.vx, (dx / d) * retSpeed, Math.min(1, dt * 6.5));
            pr.vy = lerp(pr.vy, (dy / d) * retSpeed, Math.min(1, dt * 6.5));
            if (d < 28 && !pr.evolved) {
              r.playerProjectiles.splice(i, 1);
              continue;
            }
          }
          pr.x += pr.vx * dt;
          pr.y += pr.vy * dt;
          if (!this.headless) {
            pr.trail.push({ x: pr.x, y: pr.y });
            if (pr.trail.length > 10) pr.trail.shift();
          }

          // Ewolucja Cyklon Czterech Pór: rozrzuca ostre płatki liści wokół!
          if (pr.evolved) {
            pr.petalTick += dt;
            if (pr.petalTick >= 0.24) {
              pr.petalTick = 0;
              const pAng = pr.spin * 1.3;
              r.playerProjectiles.push({
                kind: 'cyclonePetal',
                sourceId: 'season_cyclone',
                x: pr.x,
                y: pr.y,
                vx: Math.cos(pAng) * 440,
                vy: Math.sin(pAng) * 440,
                angle: pAng,
                radius: 12 * r.stats.areaMult,
                damage: pr.damage * 0.45,
                life: 0.48,
                hitIds: new Set()
              });
            }
          }

          for (const e of r.enemies) {
            if (e.hp <= 0) continue;
            const lastHit = pr.hitCooldowns.get(e) || -99;
            if (pr.t - lastHit < 0.24) continue;
            const radSum = pr.radius + e.radius;
            if (distSq(pr.x, pr.y, e.x, e.y) <= radSum * radSum) {
              pr.hitCooldowns.set(e, pr.t);
              this._hitEnemy(e, pr.damage, {
                sourceId: pr.sourceId || (pr.evolved ? 'season_cyclone' : 'boomerang'),
                color: pr.evolved ? '#ffae42' : '#ff9d47'
              });
              // Synergia Burza Pyłków (Bumerang + Łańcuch Iskier): trafienie wyzwala 2-przeskokową błyskawicę!
              if (r.activeSynergyIds && r.activeSynergyIds.has('pollen_storm')) {
                const arcTargets = this._findNearestEnemies(e.x, e.y, 195 * r.stats.areaMult, 3).filter((t) => t !== e);
                if (arcTargets.length > 0) {
                  const pts = [{ x: e.x, y: e.y - 8 }];
                  const arcDmg = pr.damage * 0.58;
                  for (let k = 0; k < Math.min(2, arcTargets.length); k++) {
                    const at = arcTargets[k];
                    pts.push({ x: at.x, y: at.y - 8 });
                    this._hitEnemy(at, arcDmg, { sourceId: 'pollen_storm', color: '#b6ff8a', isSynergyBurst: true });
                  }
                  r.lightningBolts.push({ points: pts, life: 0.20, maxLife: 0.20, alpha: 1 });
                }
              }
            }
          }

          if (pr.life <= 0) r.playerProjectiles.splice(i, 1);
        } else if (pr.kind === 'acorn') {
          pr.life -= dt;
          if (!pr.target || pr.target.hp <= 0 || !this._isInCombatView(pr.target.x, pr.target.y, 32)) {
            pr.target = this._findNearestEnemies(pr.x, pr.y, 420, 1)[0] || null;
          }
          if (pr.target) {
            const dx = pr.target.x - pr.x;
            const dy = pr.target.y - pr.y;
            const d = Math.hypot(dx, dy) || 1;
            pr.vx = lerp(pr.vx, (dx / d) * pr.speed, Math.min(1, dt * 7.5));
            pr.vy = lerp(pr.vy, (dy / d) * pr.speed, Math.min(1, dt * 7.5));
          }
          pr.x += pr.vx * dt;
          pr.y += pr.vy * dt;
          pr.angle = Math.atan2(pr.vy, pr.vx);
          if (!this.headless) {
            pr.trail.push({ x: pr.x, y: pr.y });
            if (pr.trail.length > 8) pr.trail.shift();
          }

          if (!this._isInCombatView(pr.x, pr.y, 46)) {
            r.playerProjectiles.splice(i, 1);
            continue;
          }

          let hit = false;
          for (const e of r.enemies) {
            if (e.hp <= 0) continue;
            const radSum = pr.radius + e.radius;
            if (distSq(pr.x, pr.y, e.x, e.y) <= radSum * radSum) {
              hit = true;
              break;
            }
          }

          if (hit || pr.life <= 0) {
            const expR = pr.explosionRadius;
            for (const e of r.enemies) {
              if (e.hp <= 0) continue;
              if (distSq(pr.x, pr.y, e.x, e.y) <= (expR + e.radius) * (expR + e.radius)) {
                this._hitEnemy(e, pr.damage, {
                  sourceId: pr.sourceId || (pr.evolved ? 'ancient_oak' : 'acorns'),
                  color: pr.evolved ? '#80ff66' : '#a3e672',
                  knockback: pr.evolved ? 140 : 75,
                  fromX: pr.x,
                  fromY: pr.y
                });
              }
            }
            if (pr.evolved) {
              r.shockwaves.push({ kind: 'oak_root', x: pr.x, y: pr.y, radius: expR, t: 0, dur: 0.4 });
            }
            // Synergia Leśny Ul (Żołędzie + Pszczółki): wybuch żołędzia wypuszcza 2 wściekłe pszczółki!
            if (r.activeSynergyIds && r.activeSynergyIds.has('forest_hive')) {
              this._spawnTempBee(pr.x, pr.y, 'forest_hive');
              this._spawnTempBee(pr.x, pr.y, 'forest_hive');
            }
            this._spawnPhysicalBurst(pr.x, pr.y, 'shell_chip', '#7a4a24', pr.evolved ? 6 : 4, 155);
            this._spawnBurst(pr.x, pr.y, pr.evolved ? '#80ff66' : '#b8f288', pr.evolved ? 10 : 5, 130);
            r.playerProjectiles.splice(i, 1);
          }
        } else if (pr.kind === 'lantern') {
          pr.t += dt;
          const p = clamp(pr.t / pr.dur, 0, 1);
          pr.x = lerp(pr.startX, pr.targetX, p);
          pr.y = lerp(pr.startY, pr.targetY, p) - Math.sin(p * Math.PI) * 78;
          if (p >= 1) {
            // Wybuch lampionu + kałuża ognia DoT!
            const rad = pr.poolRadius;
            const srcId = pr.sourceId || (pr.evolved ? 'phoenix_lantern' : 'lanterns');
            for (const e of r.enemies) {
              if (e.hp <= 0) continue;
              if (distSq(pr.targetX, pr.targetY, e.x, e.y) <= (rad + e.radius) * (rad + e.radius)) {
                this._hitEnemy(e, pr.impactDamage, {
                  sourceId: srcId,
                  color: pr.evolved ? '#ff5868' : '#ff8c3b',
                  forceBurn: pr.evolved
                });
                if (!pr.evolved && e.hp > 0) {
                  e.burnTimer = Math.max(e.burnTimer || 0, 1.5);
                  e.burnDps = Math.max(e.burnDps || 0, Math.max(3, pr.tickDamage * 0.25));
                  e.burnSourceId = srcId;
                }
              }
            }
            r.firePools.push({
              sourceId: srcId,
              x: pr.targetX,
              y: pr.targetY,
              radius: rad,
              tickDamage: pr.tickDamage,
              evolved: pr.evolved,
              healInPool: pr.healInPool,
              life: pr.poolDuration,
              maxLife: pr.poolDuration,
              tickTimer: 0.25,
              secondBoomDone: !pr.evolved
            });
            this._spawnBurst(pr.targetX, pr.targetY, pr.evolved ? '#ff6442' : '#ff9842', pr.evolved ? 18 : 11, 165);
            r.playerProjectiles.splice(i, 1);
          }
        } else if (pr.kind === 'crescent' || pr.kind === 'solarFlare' || pr.kind === 'starShard' || pr.kind === 'cyclonePetal') {
          pr.life -= dt;
          pr.x += pr.vx * dt;
          pr.y += pr.vy * dt;
          if (!this.headless && pr.trail) {
            pr.trail.push({ x: pr.x, y: pr.y });
            if (pr.trail.length > 6) pr.trail.shift();
          }

          const defaultSrc = pr.kind === 'crescent' ? (pr.evolved ? 'blood_eclipse' : 'crescents')
            : pr.kind === 'solarFlare' ? 'sun_crown'
            : pr.kind === 'starShard' ? 'supernova_rain'
            : 'season_cyclone';

          for (const e of r.enemies) {
            if (e.hp <= 0 || pr.hitIds.has(e)) continue;
            const radSum = pr.radius + e.radius;
            if (distSq(pr.x, pr.y, e.x, e.y) <= radSum * radSum) {
              pr.hitIds.add(e);
              const hitRes = this._hitEnemy(e, pr.damage, {
                sourceId: pr.sourceId || defaultSrc,
                color: pr.kind === 'crescent' ? (pr.evolved ? '#ff5278' : '#b4d2ff') : pr.kind === 'cyclonePetal' ? '#ff9b42' : '#ffe066',
                critBonus: pr.critBonus || 0,
                bleedDps: pr.bleedDps || 0,
                forceBurn: pr.kind === 'solarFlare'
              });
              // Zaćmienie Krwawego Księżyca: przy trafieniu krytycznym wyzwala szkarłatną falę księżycową zadającą obrażenia!
              if (pr.kind === 'crescent' && pr.evolved && hitRes && hitRes.isCrit && !pr.eclipseWaveDone) {
                pr.eclipseWaveDone = true;
                const waveR = 92 * r.stats.areaMult;
                const waveDmg = Math.max(18, Math.round(pr.damage * 0.65));
                r.shockwaves.push({ kind: 'synergy_nova', x: e.x, y: e.y, radius: waveR, color: '#ff4f7b', t: 0, dur: 0.34 });
                for (const other of r.enemies) {
                  if (other.hp <= 0 || other === e) continue;
                  if (distSq(e.x, e.y, other.x, other.y) <= (waveR + other.radius) ** 2) {
                    this._hitEnemy(other, waveDmg, {
                      sourceId: 'blood_eclipse',
                      color: '#ff4f7b',
                      bleedDps: pr.bleedDps || 0,
                      isSynergyBurst: true
                    });
                  }
                }
                if (e.hp > 0) {
                  this._hitEnemy(e, Math.max(12, Math.round(pr.damage * 0.35)), {
                    sourceId: 'blood_eclipse',
                    color: '#ff6a8f',
                    isSynergyBurst: true
                  });
                }
              }
              if (pr.kind === 'starShard' || pr.kind === 'cyclonePetal') {
                pr.life = 0;
                break;
              }
            }
          }
          if (pr.life <= 0) r.playerProjectiles.splice(i, 1);
        } else if (pr.kind === 'comet') {
          pr.life -= dt;
          pr.x += pr.vx * dt;
          pr.y += pr.vy * dt;
          if (!this.headless) {
            pr.trail.push({ x: pr.x, y: pr.y });
            if (pr.trail.length > 12) pr.trail.shift();
          }
          // Pas płonącego pyłu za kometą (trailDamage)!
          if (pr.trailDamage > 0) {
            pr.trailTick = (pr.trailTick !== undefined ? pr.trailTick : 0.08) - dt;
            if (pr.trailTick <= 0) {
              pr.trailTick = 0.14;
              if (r.firePools.length < 36) {
                const tLife = pr.evolved ? 1.85 : 1.35;
                r.firePools.push({
                  sourceId: pr.sourceId || (pr.evolved ? 'supernova_comet' : 'comet'),
                  x: pr.x,
                  y: pr.y,
                  radius: (pr.evolved ? 40 : 28) * r.stats.areaMult,
                  tickDamage: pr.trailDamage,
                  evolved: false,
                  healInPool: 0,
                  life: tLife,
                  maxLife: tLife,
                  tickTimer: 0.18,
                  secondBoomDone: true
                });
              }
            }
          }
          let hit = false;
          for (const e of r.enemies) {
            if (e.hp <= 0) continue;
            const radSum = pr.radius + e.radius;
            if (distSq(pr.x, pr.y, e.x, e.y) <= radSum * radSum) {
              hit = true;
              break;
            }
          }
          if (hit || pr.life <= 0) {
            const expR = pr.explosionRadius || 90;
            const srcId = pr.sourceId || (pr.evolved ? 'supernova_comet' : 'comet');
            for (const e of r.enemies) {
              if (e.hp <= 0) continue;
              if (distSq(pr.x, pr.y, e.x, e.y) <= (expR + e.radius) * (expR + e.radius)) {
                this._hitEnemy(e, pr.damage, {
                  sourceId: srcId,
                  color: pr.evolved ? '#ff7c44' : '#ff9852',
                  knockback: pr.evolved ? 220 : 150,
                  fromX: pr.x,
                  fromY: pr.y,
                  forceBurn: true
                });
              }
            }
            r.shockwaves.push({
              kind: 'synergy_nova',
              x: pr.x,
              y: pr.y,
              radius: expR,
              color: pr.evolved ? '#ff7a42' : '#ffad5e',
              t: 0,
              dur: 0.44
            });
            if (pr.evolved && pr.trailDamage > 0 && r.firePools.length < 36) {
              r.firePools.push({
                sourceId: 'supernova_comet',
                x: pr.x,
                y: pr.y,
                radius: expR * 0.65,
                tickDamage: pr.trailDamage,
                evolved: false,
                healInPool: 0,
                life: 2.5,
                maxLife: 2.5,
                tickTimer: 0.30,
                secondBoomDone: true
              });
            }
            if (pr.evolved && pr.meteorShards > 0) {
              for (let s = 0; s < pr.meteorShards; s++) {
                const a = (s / pr.meteorShards) * TAU + this.time;
                r.playerProjectiles.push({
                  kind: 'starShard',
                  sourceId: 'supernova_comet',
                  x: pr.x,
                  y: pr.y,
                  vx: Math.cos(a) * 460,
                  vy: Math.sin(a) * 460,
                  angle: a,
                  radius: 13 * r.stats.areaMult,
                  damage: pr.damage * 0.45,
                  life: 0.55 * r.stats.areaMult,
                  hitIds: new Set()
                });
              }
            }
            // Synergia Konstelacja Gwiazd (Kometa + Pryzmat): uderzenie komety rozszczepia 4 tęczowe promienie!
            if (r.activeSynergyIds && r.activeSynergyIds.has('star_constellation')) {
              const baseA = this.time * 0.8;
              for (let k = 0; k < 4; k++) {
                const a = baseA + (k / 4) * TAU;
                this._firePrismBeam(pr.x, pr.y, a, 240 * r.stats.areaMult, 20 * r.stats.areaMult, pr.damage * 0.52, 'star_constellation', pr.evolved);
              }
              this._audio('synergyBurst');
            }
            this._audio('cometImpact');
            this._spawnBurst(pr.x, pr.y, pr.evolved ? '#ff7a42' : '#ffbe66', pr.evolved ? 20 : 13, 185);
            this._addShake(0.14, pr.evolved ? 5 : 3);
            r.playerProjectiles.splice(i, 1);
          }
        } else if (pr.kind === 'duck') {
          pr.life -= dt;
          pr.wobble = (pr.wobble || 0) + dt * 13;
          for (const [eid, cd] of pr.hitCooldowns.entries()) {
            if (cd - dt <= 0) pr.hitCooldowns.delete(eid);
            else pr.hitCooldowns.set(eid, cd - dt);
          }

          pr.x += pr.vx * dt;
          pr.y += pr.vy * dt;
          let bounced = false;

          // 1) Pinball bounce off solid terrain walls/trees/boulders (ducks happily glide over water!)
          const rawX = pr.x;
          const rawY = pr.y;
          const col = this._resolveTerrainCollisions(pr, pr.radius * 0.72, { allowWater: true });
          if (col && col.hit) {
            const pushX = pr.x - rawX;
            const pushY = pr.y - rawY;
            const pushLen = Math.hypot(pushX, pushY);
            if (pushLen > 0.01) {
              const nx = pushX / pushLen;
              const ny = pushY / pushLen;
              const dot = pr.vx * nx + pr.vy * ny;
              if (dot < 0) {
                pr.vx -= 2 * dot * nx;
                pr.vy -= 2 * dot * ny;
                bounced = true;
              }
            }
          }

          // 2) Pinball / DVD-screensaver bounce off camera viewport bounds!
          const camX = r.camX !== undefined ? r.camX : pl.x;
          const camY = r.camY !== undefined ? r.camY : pl.y;
          const halfW = clamp((this.viewW || 1280) * 0.46, 175, 620);
          const halfH = clamp((this.viewH || 720) * 0.44, 175, 420);
          if (pr.x < camX - halfW && pr.vx < 0) {
            pr.x = camX - halfW;
            pr.vx = Math.abs(pr.vx);
            bounced = true;
          } else if (pr.x > camX + halfW && pr.vx > 0) {
            pr.x = camX + halfW;
            pr.vx = -Math.abs(pr.vx);
            bounced = true;
          }
          if (pr.y < camY - halfH && pr.vy < 0) {
            pr.y = camY - halfH;
            pr.vy = Math.abs(pr.vy);
            bounced = true;
          } else if (pr.y > camY + halfH && pr.vy > 0) {
            pr.y = camY + halfH;
            pr.vy = -Math.abs(pr.vy);
            bounced = true;
          }

          if (bounced) {
            pr.bouncesLeft--;
            pr.bounceCount = (pr.bounceCount || 0) + 1;
            const maxSpd = pr.evolved ? 960 : 820;
            const curSpd = Math.hypot(pr.vx, pr.vy) || pr.speed || 380;
            const nextSpd = Math.min(maxSpd, curSpd * 1.10);
            pr.vx = (pr.vx / curSpd) * nextSpd;
            pr.vy = (pr.vy / curSpd) * nextSpd;
            pr.speed = nextSpd;
            const baseD = pr.baseDamage || pr.damage;
            const bMult = Math.min(pr.maxBounceMult || (pr.evolved ? 4.0 : 3.2), 1 + pr.bounceCount * (pr.bounceDmgPct || 0.18));
            pr.damage = Math.round(baseD * bMult * (pr.panBoosted ? 2.0 : 1.0));
            pr.hitCooldowns.clear();
            this._audioPan(pr.x);
            this._audio('spell', 'duckQuack');
            this._spawnPhysicalBurst(pr.x, pr.y, 'dust_puff', pr.panBoosted ? '#ffbe55' : '#9cf4ff', 3, 105);
            if (!this.headless && pr.bounceCount <= 6) {
              this._addFloatText(pr.x, pr.y - 18, pr.evolved ? _tr('KWAK! ⚔️', 'QUACK! ⚔️') : _tr('KWAK!', 'QUACK!'), pr.panBoosted ? '#ff9b42' : '#ffe45c', 0.96);
            }
          }

          pr.angle = Math.atan2(pr.vy, pr.vx);

          const srcId = pr.sourceId || (pr.evolved ? 'viking_ducks' : 'duck');
          for (const e of r.enemies) {
            if (e.hp <= 0 || pr.hitCooldowns.has(e)) continue;
            const radSum = pr.radius + e.radius;
            if (distSq(pr.x, pr.y, e.x, e.y) <= radSum * radSum) {
              pr.hitCooldowns.set(e, 0.26);
              this._hitEnemy(e, pr.damage, {
                sourceId: srcId,
                synergyBonusId: pr.panBoosted ? 'kitchen_chaos' : null,
                synergyBonusShare: pr.panBoosted ? 0.5 : 0,
                color: pr.panBoosted ? '#ff9b42' : '#ffe252',
                knockback: pr.evolved ? 175 : 120,
                fromX: pr.x,
                fromY: pr.y
              });
              // Slight playful ricochet off enemies so the duck bounces wildly through crowds!
              if (pr.bouncesLeft > 0) {
                const dx = pr.x - e.x;
                const dy = pr.y - e.y;
                const d = Math.hypot(dx, dy) || 1;
                const nx = dx / d;
                const ny = dy / d;
                const dot = pr.vx * nx + pr.vy * ny;
                if (dot < 0) {
                  pr.vx -= 2 * dot * nx;
                  pr.vy -= 2 * dot * ny;
                  pr.bouncesLeft--;
                  pr.bounceCount = (pr.bounceCount || 0) + 1;
                  const maxSpd = pr.evolved ? 960 : 820;
                  const curSpd = Math.hypot(pr.vx, pr.vy) || pr.speed || 380;
                  const nextSpd = Math.min(maxSpd, curSpd * 1.07);
                  pr.vx = (pr.vx / curSpd) * nextSpd;
                  pr.vy = (pr.vy / curSpd) * nextSpd;
                  pr.speed = nextSpd;
                  const baseD = pr.baseDamage || pr.damage;
                  const bMult = Math.min(pr.maxBounceMult || (pr.evolved ? 4.0 : 3.2), 1 + pr.bounceCount * (pr.bounceDmgPct || 0.18));
                  pr.damage = Math.round(baseD * bMult * (pr.panBoosted ? 2.0 : 1.0));
                  this._audio('spell', 'duckQuack');
                }
              }
              this._spawnPhysicalBurst(e.x, e.y - 4, 'claw_chip', '#ffe45c', 3, 125);
            }
          }

          if (pr.life <= 0 || pr.bouncesLeft < 0) {
            this._spawnPhysicalBurst(pr.x, pr.y, 'dust_puff', '#fff0a6', 4, 85);
            r.playerProjectiles.splice(i, 1);
          }
        } else if (pr.kind === 'slipper') {
          pr.life -= dt;
          pr.spin = (pr.spin || 0) + dt * (pr.evolved ? 24 : 18);

          // Acquire or refresh highest-priority target (Boss > Elite > max HP) — ignores obstacles!
          if (!pr.target || pr.target.hp <= 0 || pr.hitIds.has(pr.target)) {
            let best = null;
            let bestPrio = -1;
            for (const e of r.enemies) {
              if (e.hp <= 0 || pr.hitIds.has(e)) continue;
              if (distSq(pr.x, pr.y, e.x, e.y) > 560 * 560) continue;
              const prio = (e.isBoss ? 1e9 : (e.isElite ? 1e6 : 0)) + e.hp;
              if (prio > bestPrio) {
                bestPrio = prio;
                best = e;
              }
            }
            pr.target = best;
          }

          if (pr.target && pr.target.hp > 0) {
            const dx = pr.target.x - pr.x;
            const dy = pr.target.y - pr.y;
            const d = Math.hypot(dx, dy) || 1;
            const spd = pr.speed || 590;
            pr.vx = lerp(pr.vx, (dx / d) * spd, Math.min(1, dt * 16));
            pr.vy = lerp(pr.vy, (dy / d) * spd, Math.min(1, dt * 16));
          }
          pr.x += pr.vx * dt;
          pr.y += pr.vy * dt;

          const srcId = pr.sourceId || (pr.evolved ? 'golden_slippers' : 'slipper');
          let hitTarget = null;
          if (pr.target && pr.target.hp > 0 && !pr.hitIds.has(pr.target)) {
            const radSum = pr.radius + pr.target.radius + 6;
            if (distSq(pr.x, pr.y, pr.target.x, pr.target.y) <= radSum * radSum) {
              hitTarget = pr.target;
            }
          }
          if (!hitTarget) {
            for (const e of r.enemies) {
              if (e.hp <= 0 || pr.hitIds.has(e)) continue;
              const radSum = pr.radius + e.radius;
              if (distSq(pr.x, pr.y, e.x, e.y) <= radSum * radSum) {
                hitTarget = e;
                break;
              }
            }
          }

          if (hitTarget) {
            pr.hitIds.add(hitTarget);
            this._hitEnemy(hitTarget, pr.damage, {
              sourceId: srcId,
              color: pr.evolved ? '#ffe46b' : '#ffb8d2',
              forceCrit: true,
              knockback: pr.evolved ? 230 : 165,
              fromX: pr.x,
              fromY: pr.y,
              vulnDur: pr.vulnDur || 0,
              vulnPct: pr.vulnPct || 0
            });
            this._audioPan(hitTarget.x);
            this._audio('spell', 'slipperSlap');
            this._spawnPhysicalBurst(hitTarget.x, hitTarget.y - 8, 'claw_chip', pr.evolved ? '#ffe46b' : '#f7d5e8', 5, 165);
            if (!this.headless) {
              this._addFloatText(hitTarget.x, hitTarget.y - hitTarget.radius - 20, pr.evolved ? _tr('ZŁOTY KLAP!', 'GOLDEN SLAP!') : _tr('KLAP!', 'SLAP!'), pr.evolved ? '#ffe46b' : '#ffd2e4', 1.15);
            }

            // Synergia Grzybowa Dyscyplina (Kapeć + Purchawka): trafienie wroga w chmurze zarodników detonuje chmurę bez jej kasowania!
            if (r.activeSynergyIds && r.activeSynergyIds.has('fungal_discipline') && r.sporeClouds && r.sporeClouds.length > 0) {
              for (let c = r.sporeClouds.length - 1; c >= 0; c--) {
                const cl = r.sporeClouds[c];
                if (cl.detonated) continue;
                const triggerR = (cl.radius || 68) + hitTarget.radius + 16;
                if (distSq(hitTarget.x, hitTarget.y, cl.x, cl.y) <= triggerR * triggerR) {
                  cl.detonated = true;
                  const blastR = (cl.radius || 68) * 1.25;
                  const blastDmg = Math.max(24, Math.round((cl.dps || 24) * 2.2));
                  for (const e2 of r.enemies) {
                    if (e2.hp <= 0) continue;
                    const rr = blastR + e2.radius;
                    if (distSq(cl.x, cl.y, e2.x, e2.y) <= rr * rr) {
                      this._hitEnemy(e2, blastDmg, {
                        sourceId: 'fungal_discipline',
                        color: '#b4f552',
                        knockback: 145,
                        fromX: cl.x,
                        fromY: cl.y,
                        isSynergyBurst: true
                      });
                    }
                  }
                  r.shockwaves.push({
                    kind: 'synergy_nova',
                    x: cl.x,
                    y: cl.y,
                    radius: blastR,
                    color: '#aef554',
                    t: 0,
                    dur: 0.42
                  });
                  this._spawnPhysicalBurst(cl.x, cl.y, 'dust_puff', '#bdf562', 8, 175);
                  this._audio('synergyBurst');
                  if (!this.headless) {
                    this._addFloatText(cl.x, cl.y - 26, _tr('DETONACJA! 🥿🍄', 'SPORE BLAST! 🥿🍄'), '#c8ff6e', 1.2);
                  }
                }
              }
            }

            if ((pr.chainsLeft || 0) > 0) {
              pr.chainsLeft--;
              let nextBest = null;
              let nextPrio = -1;
              for (const e of r.enemies) {
                if (e.hp <= 0 || pr.hitIds.has(e)) continue;
                if (distSq(pr.x, pr.y, e.x, e.y) > 460 * 460) continue;
                const prio = (e.isBoss ? 1e9 : (e.isElite ? 1e6 : 0)) + e.hp;
                if (prio > nextPrio) {
                  nextPrio = prio;
                  nextBest = e;
                }
              }
              if (nextBest) {
                pr.target = nextBest;
                pr.life = Math.max(pr.life, 1.35);
                const dx = nextBest.x - pr.x;
                const dy = nextBest.y - pr.y;
                const d = Math.hypot(dx, dy) || 1;
                pr.vx = (dx / d) * pr.speed;
                pr.vy = (dy / d) * pr.speed;
              } else {
                r.playerProjectiles.splice(i, 1);
                continue;
              }
            } else {
              r.playerProjectiles.splice(i, 1);
              continue;
            }
          }

          if (pr.life <= 0) r.playerProjectiles.splice(i, 1);
        } else if (pr.kind === 'puffball') {
          pr.life -= dt;
          pr.hopTimer -= dt;
          for (const [eid, cd] of pr.hitCooldowns.entries()) {
            if (cd - dt <= 0) pr.hitCooldowns.delete(eid);
            else pr.hitCooldowns.set(eid, cd - dt);
          }

          pr.x += pr.vx * dt;
          pr.y += pr.vy * dt;

          const srcId = pr.sourceId || (pr.evolved ? 'mega_puffball' : 'puffball');
          let landed = pr.hopTimer <= 0;
          for (const e of r.enemies) {
            if (e.hp <= 0 || pr.hitCooldowns.has(e)) continue;
            const radSum = pr.radius + e.radius;
            if (distSq(pr.x, pr.y, e.x, e.y) <= radSum * radSum) {
              pr.hitCooldowns.set(e, 0.28);
              this._hitEnemy(e, pr.damage, {
                sourceId: srcId,
                color: '#b8e858',
                slowDur: 1.1,
                knockback: 95,
                fromX: pr.x,
                fromY: pr.y
              });
              landed = true;
              break;
            }
          }

          if (landed) {
            const spt = this._findClearGroundPoint(pr.x, pr.y, 18);
            r.sporeClouds.push({
              sourceId: srcId,
              evolved: Boolean(pr.evolved),
              x: spt.x,
              y: spt.y,
              radius: pr.cloudRadius || 68,
              dps: pr.cloudDps || 18,
              life: pr.cloudDur || 3.2,
              maxLife: pr.cloudDur || 3.2,
              tickTimer: 0.05,
              rot: Math.random() * TAU
            });
            if (r.sporeClouds.length > 36) r.sporeClouds.shift();
            this._audioPan(spt.x);
            this._audio('spell', 'puffPop');
            this._spawnPhysicalBurst(spt.x, spt.y, 'dust_puff', pr.evolved ? '#c2f060' : '#a9d65a', pr.evolved ? 4 : 2, 78);

            if ((pr.hopsLeft || 0) > 0) {
              pr.hopsLeft--;
              pr.hopTimer = pr.hopDur || 0.42;
              let nextT = null;
              let bestD2 = 340 * 340;
              for (const e of r.enemies) {
                if (e.hp <= 0 || pr.hitCooldowns.has(e)) continue;
                const d2 = distSq(pr.x, pr.y, e.x, e.y);
                if (d2 < bestD2) {
                  bestD2 = d2;
                  nextT = e;
                }
              }
              const ang = nextT
                ? Math.atan2(nextT.y - pr.y, nextT.x - pr.x)
                : Math.atan2(pr.vy, pr.vx) + randRange(-0.85, 0.85);
              pr.vx = Math.cos(ang) * (pr.speed || 340);
              pr.vy = Math.sin(ang) * (pr.speed || 340);
            } else {
              r.playerProjectiles.splice(i, 1);
              continue;
            }
          }

          if (pr.life <= 0) r.playerProjectiles.splice(i, 1);
        } else if (pr.kind === 'deflected') {
          pr.life -= dt;
          pr.x += pr.vx * dt;
          pr.y += pr.vy * dt;
          const srcId = pr.sourceId || 'skillet';
          let hit = false;
          for (const e of r.enemies) {
            if (e.hp <= 0 || (pr.hitIds && pr.hitIds.has(e))) continue;
            const radSum = pr.radius + e.radius + 4;
            if (distSq(pr.x, pr.y, e.x, e.y) <= radSum * radSum) {
              if (pr.hitIds) pr.hitIds.add(e);
              let hitDmg = pr.damage;
              if (e.isBoss) {
                // Odbicie patelnią na bossie max ~1.5× zamiast 3–5× (i bez gwarantowanego kryta)
                const origD = pr.origProjDmg || Math.round(pr.damage / 3.5);
                const panD = pr.panBaseDmg || origD;
                const bossCap = Math.round(Math.max(panD * 1.15, origD * 1.5 * ((r.stats && r.stats.dmgMult) || 1)));
                hitDmg = Math.min(pr.damage, bossCap);
              }
              this._hitEnemy(e, hitDmg, {
                sourceId: srcId,
                color: '#ffe266',
                forceCrit: !e.isBoss,
                knockback: 185,
                fromX: pr.x,
                fromY: pr.y
              });
              this._spawnBurst(e.x, e.y, '#ffe47a', 10, 165);
              hit = true;
              break;
            }
          }
          if (hit || pr.life <= 0) r.playerProjectiles.splice(i, 1);
        } else if (pr.kind === 'harpNote') {
          if ((pr.delay || 0) > 0) {
            pr.delay -= dt;
            if (pr.delay <= 0) {
              pr.x = pl.x + Math.cos(pr.baseAng || 0) * 16;
              pr.y = pl.y - 8 + Math.sin(pr.baseAng || 0) * 16;
            }
            continue;
          }
          pr.life -= dt;
          pr.age = (pr.age || 0) + dt;
          const bAng = pr.baseAng || 0;
          const perpX = -Math.sin(bAng);
          const perpY = Math.cos(bAng);
          const waveVel = Math.cos(pr.age * 11 + (pr.wavePhase || 0)) * (pr.evolved ? 175 : 135);
          pr.x += (pr.vx + perpX * waveVel) * dt;
          pr.y += (pr.vy + perpY * waveVel) * dt;
          if (!this.headless) {
            pr.trail.push({ x: pr.x, y: pr.y });
            if (pr.trail.length > 7) pr.trail.shift();
          }
          const srcId = pr.sourceId || (pr.evolved ? 'astral_symphony' : 'harp');
          for (const e of r.enemies) {
            if (e.hp <= 0 || pr.hitIds.has(e)) continue;
            const radSum = pr.radius + e.radius;
            if (distSq(pr.x, pr.y, e.x, e.y) <= radSum * radSum) {
              pr.hitIds.add(e);
              if (pr.vulnPct > 0) {
                e.vulnTimer = Math.max(e.vulnTimer || 0, 4.0);
                e.vulnPct = Math.max(e.vulnPct || 0, pr.vulnPct);
              }
              if (pr.bonusDustChance > 0) e.astralMarked = true;
              this._hitEnemy(e, pr.damage, {
                sourceId: srcId,
                color: pr.evolved ? '#f2b8ff' : '#ffe278'
              });
              this._spawnBurst(e.x, e.y, pr.evolved ? '#e8b4ff' : '#ffe47a', 3, 95);
            }
          }
          if (pr.life <= 0) r.playerProjectiles.splice(i, 1);
        } else if (pr.kind === 'turretBolt') {
          pr.life -= dt;
          pr.x += pr.vx * dt;
          pr.y += pr.vy * dt;
          const srcId = pr.sourceId || (pr.evolved ? 'grove_citadel' : 'totem');
          const hasFortress = Boolean(r.activeSynergyIds && r.activeSynergyIds.has('living_fortress'));
          let removeBolt = false;
          for (const e of r.enemies) {
            if (e.hp <= 0 || pr.hitIds.has(e)) continue;
            const radSum = pr.radius + e.radius;
            if (distSq(pr.x, pr.y, e.x, e.y) <= radSum * radSum) {
              pr.hitIds.add(e);
              const bonusSynergy = hasFortress && ((e.stingStacks || 0) > 0 || (e.slowTimer || 0) > 0);
              const hitDmg = bonusSynergy ? Math.round(pr.damage * 1.25) : pr.damage;
              this._hitEnemy(e, hitDmg, {
                sourceId: srcId,
                synergyBonusId: bonusSynergy ? 'living_fortress' : null,
                synergyBonusShare: bonusSynergy ? (0.25 / 1.25) : 0,
                color: pr.evolved ? '#ffe680' : '#7ef5a8',
                knockback: pr.evolved ? 90 : 55,
                fromX: pr.x,
                fromY: pr.y
              });
              this._spawnBurst(e.x, e.y, pr.evolved ? '#ffe680' : '#8ef5b4', 4, 110);
              if ((pr.pierceLeft || 0) > 0) {
                pr.pierceLeft--;
              } else {
                removeBolt = true;
                break;
              }
            }
          }
          if (removeBolt || pr.life <= 0) r.playerProjectiles.splice(i, 1);
        }
      }
    }

    _updateStarfalls(dt) {
      const r = this.run;
      for (let i = r.starfalls.length - 1; i >= 0; i--) {
        const sf = r.starfalls[i];
        sf.t += dt;
        if (!sf.impacted && sf.t >= sf.delay) {
          sf.impacted = true;
          sf.t = 0;
          const srcId = sf.sourceId || (sf.evolved ? 'supernova_rain' : 'starfall');
          for (const e of r.enemies) {
            if (e.hp <= 0) continue;
            if (distSq(sf.x, sf.y, e.x, e.y) <= (sf.radius + e.radius) * (sf.radius + e.radius)) {
              this._hitEnemy(e, sf.damage, {
                sourceId: srcId,
                color: '#ffe47a',
                forceCrit: sf.guaranteedCrit,
                knockback: 130,
                fromX: sf.x,
                fromY: sf.y
              });
            }
          }
          this._spawnBurst(sf.x, sf.y, '#ffe47a', sf.evolved ? 20 : 12, 190);
          this._addShake(0.12, sf.evolved ? 4.5 : 2.5);

          // Synergia Rój Meteorów (Świetliki + Deszcz Gwiazdek): doładowuje świetliki żarem na 2.5s!
          if (r.activeSynergyIds && r.activeSynergyIds.has('meteor_swarm')) {
            const wasOff = (r.fireflyMeteorTimer || 0) <= 0.1;
            r.fireflyMeteorTimer = 2.5;
            if (wasOff && !this.headless) {
              this._addFloatText(r.player.x, r.player.y - 44, _tr('RÓJ METEORÓW! ✨🌠', 'METEOR SWARM! ✨🌠'), '#ffae42', 1.12);
            }
          }

          // Deszcz Supernowych: zostawia strefy żaru + wystrzeliwuje wtórne odłamki!
          if (sf.evolved) {
            r.firePools.push({
              sourceId: 'supernova_rain',
              x: sf.x,
              y: sf.y,
              radius: sf.radius * 0.68,
              tickDamage: sf.damage * 0.24,
              evolved: false,
              healInPool: 0,
              life: 2.8,
              maxLife: 2.8,
              tickTimer: 0.35,
              secondBoomDone: true
            });
            const shards = sf.shards || 4;
            for (let s = 0; s < shards; s++) {
              const a = (s / shards) * TAU + Math.random() * 0.5;
              r.playerProjectiles.push({
                kind: 'starShard',
                sourceId: 'supernova_rain',
                x: sf.x,
                y: sf.y,
                vx: Math.cos(a) * 460,
                vy: Math.sin(a) * 460,
                angle: a,
                radius: 13 * r.stats.areaMult,
                damage: sf.damage * 0.48,
                life: 0.62 * r.stats.areaMult,
                hitIds: new Set(),
                trail: []
              });
            }
          }
        } else if (sf.impacted && sf.t >= sf.impactDur) {
          r.starfalls.splice(i, 1);
        }
      }
    }

    _updateFirePools(dt) {
      const r = this.run;
      const pl = r.player;
      for (let i = r.firePools.length - 1; i >= 0; i--) {
        const fp = r.firePools[i];
        fp.life -= dt;
        fp.tickTimer -= dt;
        const srcId = fp.sourceId || (fp.evolved ? 'phoenix_lantern' : 'lanterns');

        // Lampiony Feniksa: wtórny wybuch w połowie trwania kałuży!
        if (!fp.secondBoomDone && fp.life <= fp.maxLife * 0.55) {
          fp.secondBoomDone = true;
          for (const e of r.enemies) {
            if (e.hp <= 0) continue;
            if (distSq(fp.x, fp.y, e.x, e.y) <= (fp.radius * 1.15 + e.radius) ** 2) {
              this._hitEnemy(e, fp.tickDamage * 2.1, { sourceId: srcId, color: '#ff6442', forceBurn: true });
            }
          }
          this._spawnBurst(fp.x, fp.y, '#ff8842', 16, 175);
        }

        if (fp.tickTimer <= 0) {
          fp.tickTimer = 0.42;
          for (const e of r.enemies) {
            if (e.hp <= 0) continue;
            if (distSq(fp.x, fp.y, e.x, e.y) <= (fp.radius + e.radius) ** 2) {
              this._hitEnemy(e, fp.tickDamage, { sourceId: srcId, color: fp.evolved ? '#ff6452' : '#ff8c3b' });
              if (e.hp > 0) {
                e.burnTimer = Math.max(e.burnTimer || 0, 1.0);
                e.burnDps = Math.max(e.burnDps || 0, Math.max(3, fp.tickDamage * 0.25));
                e.burnSourceId = srcId;
              }
            }
          }
          // Lampiony Feniksa leczą bohatera stojącego w kręgu świętego ognia
          if (fp.healInPool > 0 && pl.hp < pl.maxHp && distSq(fp.x, fp.y, pl.x, pl.y) <= fp.radius * fp.radius) {
            this._healPlayer(fp.healInPool * 0.42, { fractional: true });
          }
        }

        if (fp.life <= 0) r.firePools.splice(i, 1);
      }
    }

    _updateShockwaves(dt) {
      const r = this.run;
      const pl = r.player;
      for (let i = r.shockwaves.length - 1; i >= 0; i--) {
        const sw = r.shockwaves[i];
        sw.t += dt;
        if (sw.t < 0) continue;

        if (sw.kind === 'dewnova' || sw.kind === 'harp' || sw.kind === 'palisade') {
          if (sw.kind !== 'palisade') {
            sw.x = pl.x;
            sw.y = pl.y;
          }
          const prog = clamp(sw.t / sw.dur, 0, 1);
          const curR = sw.radius * (0.25 + 0.75 * prog);

          if (sw.kind === 'dewnova' && sw.evolved && !sw.healed && sw.healOnPulse > 0) {
            sw.healed = true;
            if (pl.hp < pl.maxHp) {
              this._healPlayer(sw.healOnPulse, { fractional: true });
            }
          }

          if ((sw.kind === 'harp' || sw.kind === 'palisade') && sw.evolved && !sw.magnetDone) {
            sw.magnetDone = true;
            for (const pk of r.pickups) {
              if ((pk.type === 'xp' || (sw.kind === 'palisade' && pk.type === 'stardust')) && distSq(sw.x, sw.y, pk.x, pk.y) <= (sw.radius * 1.45) ** 2) {
                pk.magnetized = true;
              }
            }
          }

          const srcId = sw.sourceId || (sw.kind === 'dewnova' ? (sw.evolved ? 'eternal_frost' : 'dewnova') : sw.kind === 'palisade' ? 'ultimate' : (sw.evolved ? 'astral_symphony' : 'harp'));
          for (const e of r.enemies) {
            if (e.hp <= 0 || sw.hitIds.has(e)) continue;
            if (distSq(sw.x, sw.y, e.x, e.y) <= (curR + e.radius) ** 2) {
              sw.hitIds.add(e);
              if (sw.kind === 'dewnova') {
                this._hitEnemy(e, sw.damage, {
                  sourceId: srcId,
                  color: '#7ce8ff',
                  slowDur: sw.slowDur,
                  freezeDur: sw.evolved && !e.isBoss ? sw.freezeDur : 0,
                  knockback: sw.knockback,
                  fromX: sw.x,
                  fromY: sw.y
                });
                if (sw.evolved && !e.isBoss && pl.hp < pl.maxHp && (sw._drainHeals || 0) < 2 && Math.random() < 0.08) {
                  sw._drainHeals = (sw._drainHeals || 0) + 1;
                  this._healPlayer(1, { fractional: true });
                }
              } else {
                if (sw.vulnPct > 0) {
                  e.vulnTimer = Math.max(e.vulnTimer || 0, 4.0);
                  e.vulnPct = Math.max(e.vulnPct || 0, sw.vulnPct);
                }
                if (sw.bonusDustChance > 0) e.astralMarked = true;
                this._hitEnemy(e, sw.damage, {
                  sourceId: srcId,
                  color: sw.kind === 'palisade' ? '#78f0a4' : (sw.evolved ? '#f2b8ff' : '#f7d168'),
                  knockback: sw.knockback || 0,
                  fromX: sw.x,
                  fromY: sw.y
                });
              }
            }
          }
        }

        if (sw.t >= sw.dur) r.shockwaves.splice(i, 1);
      }
    }

    _updateLightning(dt) {
      const r = this.run;
      for (let i = r.lightningBolts.length - 1; i >= 0; i--) {
        const b = r.lightningBolts[i];
        b.life -= dt;
        b.alpha = clamp(b.life / b.maxLife, 0, 1);
        if (b.life <= 0) r.lightningBolts.splice(i, 1);
      }
      if (r.prismBeams && r.prismBeams.length > 0) {
        for (let i = r.prismBeams.length - 1; i >= 0; i--) {
          const pb = r.prismBeams[i];
          pb.life -= dt;
          pb.alpha = clamp(pb.life / pb.maxLife, 0, 1);
          if (pb.life <= 0) r.prismBeams.splice(i, 1);
        }
      }
    }

    _spawnPhysicalBurst(x, y, kind, color, count, speed) {
      if (this.headless || !this.run) return;
      const r = this.run;
      const n = Math.min(count || 5, 16);
      for (let i = 0; i < n && r.particles.length < 195; i++) {
        const a = Math.random() * TAU;
        const spd = randRange(speed * 0.45, speed);
        const life = kind === 'dust_puff' ? randRange(0.42, 0.72) : randRange(0.32, 0.58);
        r.particles.push({
          kind,
          x: x + randRange(-8, 8),
          y: y + randRange(-8, 8),
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - (kind === 'dust_puff' ? 18 : 26),
          rot: Math.random() * TAU,
          vrot: randRange(-10, 10),
          size: kind === 'dust_puff' ? randRange(12, 22) : kind === 'leaf_chip' ? randRange(14, 21) : randRange(7, 13),
          color,
          life,
          maxLife: life
        });
      }
    }

    _updateMeleeSlashes(dt) {
      const r = this.run;
      if (!r || !r.meleeSlashes || r.meleeSlashes.length === 0) return;
      const pl = r.player;

      const angleDiff = (a, b) => {
        let d = (a - b) % TAU;
        if (d > Math.PI) d -= TAU;
        if (d < -Math.PI) d += TAU;
        return Math.abs(d);
      };

      for (let i = r.meleeSlashes.length - 1; i >= 0; i--) {
        const ms = r.meleeSlashes[i];
        ms.t += dt;
        ms.x = pl.x;
        ms.y = pl.y;
        if (ms.t < 0) continue;

        const p = clamp(ms.t / Math.max(0.05, ms.dur), 0, 1);
        if (ms.kind === 'claw') {
          if (!ms.hitDone && p >= 0.18) {
            ms.hitDone = true;
            const halfArc = (ms.arcWidth || 0.68) * 0.5;
            const reach = ms.range || 86;
            for (const e of r.enemies) {
              if (e.hp <= 0) continue;
              const dx = e.x - ms.x;
              const dy = e.y - ms.y;
              const dist = Math.hypot(dx, dy);
              if (dist > reach + e.radius) continue;
              const eAng = Math.atan2(dy, dx);
              if (dist < e.radius + 6 || angleDiff(eAng, ms.angle) <= halfArc) {
                this._hitEnemy(e, ms.damage, {
                  sourceId: ms.sourceId || 'claws',
                  color: ms.evolved ? '#ff5872' : '#ffab80',
                  critBonus: ms.critBonus || 0.22,
                  bleedDps: ms.bleedDps || 0,
                  critHeal: ms.critHeal || 0,
                  knockback: ms.evolved ? 115 : 85,
                  fromX: ms.x,
                  fromY: ms.y
                });
                this._spawnPhysicalBurst(e.x, e.y - 6, 'claw_chip', ms.evolved ? '#d9324e' : '#f7e6cf', 4, 155);
              }
            }
          }
        } else if (ms.kind === 'tail') {
          const arcVal = ms.arcRad || 1.05;
          const halfArc = arcVal * 0.5;
          const reach = ms.radius || 88;
          if (!ms.dustSpawned && p >= 0.22) {
            ms.dustSpawned = true;
            const dCnt = ms.evolved ? 7 : Math.max(2, Math.min(6, Math.round(arcVal * 1.1)));
            for (let k = 0; k < dCnt; k++) {
              const frac = dCnt > 1 ? (k / (dCnt - 1)) : 0.5;
              const a = ms.angle - halfArc + frac * arcVal;
              const px = ms.x + Math.cos(a) * reach * 0.72;
              const py = ms.y + Math.sin(a) * reach * 0.72;
              this._spawnPhysicalBurst(px, py, 'dust_puff', '#dfd2b8', 1, 55);
              this._spawnPhysicalBurst(px, py, 'leaf_chip', k % 2 ? '#e67e22' : '#7cb852', 1, 120);
            }
          }
          if (p >= 0.12 && p <= 0.85) {
            for (const e of r.enemies) {
              if (e.hp <= 0 || (ms.hitIds && ms.hitIds.has(e))) continue;
              const dx = e.x - ms.x;
              const dy = e.y - ms.y;
              const dist = Math.hypot(dx, dy);
              if (dist > reach + e.radius) continue;
              const eAng = Math.atan2(dy, dx);
              if (arcVal >= 6.1 || dist < e.radius + 6 || angleDiff(eAng, ms.angle) <= halfArc) {
                if (ms.hitIds) ms.hitIds.add(e);
                this._hitEnemy(e, ms.damage, {
                  sourceId: ms.sourceId || 'tailwhip',
                  color: ms.evolved ? '#ff9844' : '#f5b064',
                  knockback: ms.knockback || 240,
                  fromX: ms.x,
                  fromY: ms.y,
                  bleedDps: ms.synergyClaw ? Math.max(10, ms.damage * 0.35) : 0
                });
                this._spawnPhysicalBurst(e.x, e.y, 'dust_puff', '#e6dac4', 2, 85);
                if (ms.synergyClaw) {
                  // Synergia Dziki Instynkt: dodatkowe rozcięcie Pazurków!
                  this._hitEnemy(e, Math.round(ms.damage * 0.48), {
                    sourceId: 'wild_instinct',
                    color: '#ff7a66',
                    critBonus: 0.25,
                    isSynergyBurst: true
                  });
                  this._spawnPhysicalBurst(e.x, e.y - 4, 'claw_chip', '#ff6454', 3, 140);
                }
              }
            }
          }
        } else if (ms.kind === 'skillet') {
          const arcVal = ms.arcWidth || 1.45;
          const halfArc = arcVal * 0.5;
          const reach = ms.range || 102;
          const srcId = ms.sourceId || (ms.evolved ? 'golden_wok' : 'skillet');

          // 1) Heavy BONK! impact + stun + knockback
          if (!ms.hitDone && p >= 0.20) {
            ms.hitDone = true;
            let hitAny = false;
            for (const e of r.enemies) {
              if (e.hp <= 0) continue;
              const dx = e.x - ms.x;
              const dy = e.y - ms.y;
              const dist = Math.hypot(dx, dy);
              if (dist > reach + e.radius) continue;
              const eAng = Math.atan2(dy, dx);
              if (arcVal >= 6.1 || dist < e.radius + 10 || angleDiff(eAng, ms.angle) <= halfArc) {
                hitAny = true;
                this._hitEnemy(e, ms.damage, {
                  sourceId: srcId,
                  color: ms.evolved ? '#ffe46b' : '#f2c272',
                  knockback: ms.knockback || 250,
                  stunDur: ms.stunDur || 0.65,
                  fromX: ms.x,
                  fromY: ms.y
                });
                this._spawnPhysicalBurst(e.x, e.y - 8, 'claw_chip', ms.evolved ? '#ffe46b' : '#e6ebf2', 4, 175);
                if (!this.headless) {
                  this._addFloatText(e.x, e.y - e.radius - 18, ms.evolved ? 'WOK BONK!' : 'BONK!', ms.evolved ? '#ffe46b' : '#f5d48c', 1.08);
                }
              }
            }
            if (hitAny) this._addShake(0.08, ms.evolved ? 3.5 : 2.2);

            // Ewolucja Złoty Wok Mistrza: przy celnym uderzeniu (lub co zamach, maks 6 na ziemi) zrzuca leczniczy naleśnik!
            if (ms.evolved && ms.pancakeHeal > 0 && hitAny && r.pancakes.length < 6) {
              const dropDist = Math.min(reach * 0.7, 74);
              const ppt = this._snapTowardPlayerGround(
                ms.x + Math.cos(ms.angle) * dropDist + randRange(-14, 14),
                ms.y + Math.sin(ms.angle) * dropDist + randRange(-14, 14),
                14
              );
              r.pancakes.push({
                x: ppt.x,
                y: ppt.y,
                heal: ms.pancakeHeal || 5,
                life: 14.0,
                maxLife: 14.0,
                seed: Math.random() * 100
              });
            }
          }

          // 2) Active parry window: deflect incoming enemy projectiles back at enemies for 3-5× dmg!
          if (p >= 0.10 && p <= 0.88) {
            for (let j = r.enemyProjectiles.length - 1; j >= 0; j--) {
              const ep = r.enemyProjectiles[j];
              const dx = ep.x - ms.x;
              const dy = ep.y - ms.y;
              const dist = Math.hypot(dx, dy);
              if (dist > reach + (ep.r || 9) + 24) continue;
              const pAng = Math.atan2(dy, dx);
              if (arcVal >= 6.1 || dist < 24 || angleDiff(pAng, ms.angle) <= halfArc + 0.35) {
                r.enemyProjectiles.splice(j, 1);
                const spd = Math.max(460, Math.hypot(ep.vx || 0, ep.vy || 0) * 1.75);
                // Aim deflected orb back toward nearest enemy, or reverse direction
                const tgt = this._findNearestEnemies(ep.x, ep.y, 460, 1)[0];
                const retAng = tgt
                  ? Math.atan2(tgt.y - ep.y, tgt.x - ep.x)
                  : Math.atan2(-(ep.vy || 0), -(ep.vx || 1));
                const defDmg = Math.max(ms.damage, Math.round((ep.dmg || 14) * (ms.deflectMult || 3.0) * r.stats.dmgMult));
                r.playerProjectiles.push({
                  kind: 'deflected',
                  sourceId: srcId,
                  evolved: Boolean(ms.evolved),
                  x: ep.x,
                  y: ep.y,
                  vx: Math.cos(retAng) * spd,
                  vy: Math.sin(retAng) * spd,
                  angle: retAng,
                  radius: Math.max(13, (ep.r || 9) * 1.35),
                  damage: defDmg,
                  origProjDmg: ep.dmg || 14,
                  panBaseDmg: ms.damage || 40,
                  life: 1.8,
                  hitIds: new Set()
                });
                this._audio('spell', 'skillet');
                this._spawnBurst(ep.x, ep.y, '#ffe878', 10, 170);
                if (!this.headless) {
                  this._addFloatText(ep.x, ep.y - 16, _tr('ODBITE! 🍳', 'PARRIED! 🍳'), '#ffe878', 1.18);
                }
              }
            }

            // 3) Synergia Kaczy Kocioł (Patelnia + Kaczuszka): podbita kaczka przyspiesza ×1.6, zadaje ×2 obrażeń i ma +3 odbicia!
            if (r.activeSynergyIds && r.activeSynergyIds.has('kitchen_chaos')) {
              for (let j = 0; j < r.playerProjectiles.length; j++) {
                const pr = r.playerProjectiles[j];
                if (pr.kind !== 'duck' || pr.panBoosted) continue;
                const dx = pr.x - ms.x;
                const dy = pr.y - ms.y;
                const dist = Math.hypot(dx, dy);
                if (dist <= reach + 38) {
                  pr.panBoosted = true;
                  pr.vx *= 1.6;
                  pr.vy *= 1.6;
                  pr.speed = Math.min(1080, (pr.speed || 380) * 1.6);
                  pr.damage = Math.round(pr.damage * 2.0);
                  pr.bouncesLeft = (pr.bouncesLeft || 2) + 3;
                  this._audio('synergyBurst');
                  this._spawnBurst(pr.x, pr.y, '#ffae42', 12, 165);
                  if (!this.headless) {
                    this._addFloatText(pr.x, pr.y - 22, _tr('KLAPS PATELNIĄ! 🍳🦆', 'SKILLET SMACK! 🍳🦆'), '#ffbe55', 1.22);
                  }
                }
              }
            }
          }
        }

        if (ms.t >= ms.dur) {
          r.meleeSlashes.splice(i, 1);
        }
      }
    }

    _updateJokeHazards(dt) {
      const r = this.run;
      if (!r) return;
      const pl = r.player;

      // 1) Skórki od Banana — śliska pułapka zamieniająca wroga w kulę do kręgli!
      if (r.bananaPeels && r.bananaPeels.length > 0) {
        const hasCleanSweep = Boolean(r.activeSynergyIds && r.activeSynergyIds.has('clean_sweep'));
        for (let i = r.bananaPeels.length - 1; i >= 0; i--) {
          const peel = r.bananaPeels[i];
          peel.life -= dt;
          if (peel.life <= 0) {
            r.bananaPeels.splice(i, 1);
            continue;
          }
          let tripped = false;
          for (const e of r.enemies) {
            if (e.hp <= 0 || e.slipTimer > 0) continue;
            const radSum = peel.radius + e.radius;
            if (distSq(peel.x, peel.y, e.x, e.y) <= radSum * radSum) {
              tripped = true;
              const srcId = peel.sourceId || (peel.evolved ? 'royal_slip' : 'banana');
              this._hitEnemy(e, peel.damage, {
                sourceId: srcId,
                color: '#ffe852',
                knockback: 40,
                fromX: peel.x,
                fromY: peel.y
              });

              if (e.hp > 0) {
                // Kierunek ślizgu: odrzut od Liska (albo na bok, prosto w grupę innych wrogów!)
                let dx = e.x - pl.x;
                let dy = e.y - pl.y;
                let d = Math.hypot(dx, dy);
                if (d < 4) {
                  dx = pl.lastDirX || 1;
                  dy = pl.lastDirY || 0;
                  d = Math.hypot(dx, dy) || 1;
                }
                const slipDur = e.isBoss ? this._applyBossCC(e, 'slip', peel.slipDur) : peel.slipDur;
                if (slipDur > 0) {
                  const slipSpd = e.isBoss ? (peel.slipSpeed * 0.35) : peel.slipSpeed;
                  let bonusMult = 1.0;
                  let cleanSweep = false;
                  if (hasCleanSweep && r.brooms && r.brooms.length > 0) {
                    for (let b = 0; b < r.brooms.length; b++) {
                      if (distSq(e.x, e.y, r.brooms[b].x, r.brooms[b].y) <= 240 * 240) {
                        bonusMult = 1.5;
                        cleanSweep = true;
                        break;
                      }
                    }
                  }
                  e.slipTimer = slipDur;
                  e.slipVx = (dx / d) * slipSpd;
                  e.slipVy = (dy / d) * slipSpd;
                  e.slipDmg = Math.round(peel.slipDmg * bonusMult);
                  e.slipHitSet = new Set([e]);
                  e.slipSourceId = srcId;
                  e.cleanSweepBonus = cleanSweep;
                }
              }
              this._audioPan(e.x);
              this._audio('spell', 'bananaSlip');
              this._spawnPhysicalBurst(peel.x, peel.y, 'leaf_chip', '#ffe852', 4, 130);
              if (!this.headless && (!e.isBoss || e.slipTimer > 0)) {
                this._addFloatText(e.x, e.y - e.radius - 16, peel.evolved ? _tr('KRÓLEWSKI POŚLIZG!', 'ROYAL SLIP!') : _tr('POŚLIZG!', 'SLIP!'), '#ffe852', 1.08);
              }
              break;
            }
          }
          if (tripped) r.bananaPeels.splice(i, 1);
        }
      }

      // 2) Chmury zarodników Skaczącej Purchawki — DoT + spowolnienie + zakręcona dezorientacja!
      if (r.sporeClouds && r.sporeClouds.length > 0) {
        for (let i = r.sporeClouds.length - 1; i >= 0; i--) {
          const cl = r.sporeClouds[i];
          cl.life -= dt;
          cl.rot = (cl.rot || 0) + dt * 0.45;
          cl.tickTimer -= dt;
          if (cl.tickTimer <= 0) {
            cl.tickTimer = 0.42;
            const tickDmg = Math.max(2, cl.dps * 0.42);
            const srcId = cl.sourceId || (cl.evolved ? 'mega_puffball' : 'puffball');
            for (const e of r.enemies) {
              if (e.hp <= 0) continue;
              const radSum = cl.radius + e.radius;
              if (distSq(cl.x, cl.y, e.x, e.y) <= radSum * radSum) {
                this._hitEnemy(e, tickDmg, {
                  sourceId: srcId,
                  color: cl.evolved ? '#c8f560' : '#a9d65a',
                  slowDur: 0.85
                });
                if (!e.isBoss && e.hp > 0) {
                  e.confuseTimer = Math.max(e.confuseTimer || 0, 1.05);
                }
              }
            }
          }
          if (cl.life <= 0) r.sporeClouds.splice(i, 1);
        }
      }

      // 3) Lecznicze naleśniki Złotego Woka Mistrza!
      if (r.pancakes && r.pancakes.length > 0) {
        for (let i = r.pancakes.length - 1; i >= 0; i--) {
          const pk = r.pancakes[i];
          pk.life -= dt;
          if (pk.life <= 0) {
            r.pancakes.splice(i, 1);
            continue;
          }
          const d2 = distSq(pl.x, pl.y, pk.x, pk.y);
          if (pl.hp < pl.maxHp && d2 <= 95 * 95) {
            const d = Math.sqrt(d2) || 1;
            pk.x += ((pl.x - pk.x) / d) * 240 * dt;
            pk.y += ((pl.y - pk.y) / d) * 240 * dt;
          }
          const touchR = pl.radius + 26;
          if (pl.hp < pl.maxHp && d2 <= touchR * touchR) {
            const healAmt = this._healPlayer(pk.heal || 5);
            this._audio('pickup');
            this._spawnBurst(pl.x, pl.y - 10, '#ffe484', 8, 120);
            if (!this.headless) {
              this._addFloatText(pl.x, pl.y - 36, `+${healAmt} HP 🥞`, '#8ef5a8', 1.15);
            }
            r.pancakes.splice(i, 1);
          }
        }
      }
    }

    /* ------------------------------------------------------------------------
       7. SYSTEM OBRAŻEŃ, EFEKTÓW STATUSOWYCH I ZABÓJSTW
    ------------------------------------------------------------------------ */

    _applyBossCC(b, kind, rawDur) {
      if (!b || !b.isBoss || !rawDur || rawDur <= 0) return 0;
      if ((b.phaseShieldTimer || 0) > 0) return 0;
      // Nie przerywaj skoku ani szarży bossa w locie
      if (b.leapState || b.dashState) return 0;

      if ((b.ccImmuneTimer || 0) > 0) {
        b.slowTimer = Math.max(b.slowTimer || 0, 0.45);
        b.slowFactor = Math.min(b.slowFactor || 1, 0.86);
        if (!this.headless && (b.ccImmuneToastCd || 0) <= 0) {
          b.ccImmuneToastCd = 1.6;
          this._addFloatText(b.x, b.y - b.radius - 16, _tr('ODPORNY! 🛡️', 'RESISTANT! 🛡️'), '#ffd884', 0.95);
        }
        return 0;
      }

      const count = b.ccDiminishCount || 0;
      const dr = 1 / (1 + count * 0.80);
      const baseScale = kind === 'slip' ? 0.34 : (kind === 'stun' ? 0.28 : 0.24);
      const cap = kind === 'slip' ? 0.48 : 0.42;
      const eff = Math.min(cap, rawDur * baseScale * dr);

      b.ccDiminishCount = count + 1;
      b.ccDecayTimer = 11.0;
      b.ccMeter = (b.ccMeter || 0) + (kind === 'slip' ? 42 : 38);

      if (b.ccMeter >= 75) {
        b.ccMeter = 0;
        b.ccImmuneTimer = 6.0;
        this._spawnBurst(b.x, b.y, '#ffe48c', 16, 175);
        if (!this.headless) {
          this._addFloatText(b.x, b.y - b.radius - 20, _tr('NIEPOWSTRZYMANY! 🛡️', 'UNSTOPPABLE! 🛡️'), '#ffe48c', 1.12);
        }
      } else {
        b.ccImmuneTimer = Math.max(b.ccImmuneTimer || 0, 2.4);
      }
      return eff >= 0.10 ? eff : 0;
    }

    _hitEnemy(e, baseDmg, opts) {
      const r = this.run;
      if (!r || !e || e.hp <= 0) return null;
      const o = opts || {};

      let dmg = baseDmg;
      if (e.vulnTimer > 0 && e.vulnPct > 0) dmg *= (1 + e.vulnPct);

      // Wielki Czar Misia Polarnego: +50% szansy na kryty i bonus shatter (pełny na zamrożonych, ×0.5 bonusu na bossach!)
      let frostCritBonus = 0;
      if (r.ult && r.ult.active && r.fox.id === 'bear' && (e.freezeTimer > 0 || e.slowTimer > 0)) {
        const up = r.ult.def.params || {};
        frostCritBonus = up.bonusCritOnFrozen || 0.50;
        if (up.shatterBonusMult) {
          if (e.freezeTimer > 0) {
            dmg *= up.shatterBonusMult;
          } else if (e.isBoss && e.slowTimer > 0) {
            dmg *= 1 + (up.shatterBonusMult - 1) * 0.5;
          }
        }
      }

      const critChance = clamp(r.stats.critChance + (o.critBonus || 0) + frostCritBonus, 0, 0.98);
      const isCrit = Boolean(o.forceCrit) || Math.random() < critChance;
      if (isCrit) dmg *= r.stats.critMult;
      if (e.isBoss) {
        dmg *= 0.78;
        if ((e.phaseShieldTimer || 0) > 0) dmg *= 0.15;
      }
      dmg = Math.max(1, Math.round(dmg));

      // Telemetria DPS broni (synergia dostaje własną kategorię za premię, nie zabierając DPS broni bazowej!)
      const srcId = o.sourceId || r.weaponOrder[0] || 'fireflies';
      if (o.synergyBonusId && o.synergyBonusShare > 0 && o.synergyBonusShare < 1) {
        const synBonus = Math.round(dmg * o.synergyBonusShare);
        const basePart = Math.max(1, dmg - synBonus);
        r.weaponDamageMap[srcId] = (r.weaponDamageMap[srcId] || 0) + basePart;
        if (synBonus > 0) {
          r.weaponDamageMap[o.synergyBonusId] = (r.weaponDamageMap[o.synergyBonusId] || 0) + synBonus;
        }
      } else {
        r.weaponDamageMap[srcId] = (r.weaponDamageMap[srcId] || 0) + dmg;
      }

      const prevHp = e.hp;
      e.hp -= dmg;
      // Próg przejścia Bossa w Fazę II (50% HP): pojedynczy burst nie może pominąć Fazy II!
      if (e.isBoss && e.phase === 1 && prevHp > e.maxHp * 0.5 && e.hp <= e.maxHp * 0.5) {
        const floorHp = Math.max(1, Math.floor(e.maxHp * 0.48));
        if (e.hp < floorHp) e.hp = floorHp;
        const isStage1 = ((r.stage && r.stage.index) || 0) === 0 && !r.bossRush;
        e.phaseShieldTimer = Math.max(e.phaseShieldTimer || 0, isStage1 ? 0.85 : 1.2);
      }
      e.hitFlash = 1.0;

      // Hit-Stop przy dużych krytach (wyłączony w headless)
      if (isCrit && dmg >= 55) {
        this._triggerHitStop(0.022, false);
      }

      // Furia Pazurów: kradzież życia przy trafieniach krytycznych
      if (isCrit && o.critHeal > 0 && r.player && r.player.hp < r.player.maxHp) {
        this._healPlayer(o.critHeal, { fractional: true });
      }

      let inFirePool = false;
      if (r.firePools && r.firePools.length > 0 && (e.burnTimer || 0) <= 0) {
        for (let fi = 0; fi < r.firePools.length; fi++) {
          const fp = r.firePools[fi];
          const fr = (fp.radius || 64) + e.radius;
          if (distSq(fp.x, fp.y, e.x, e.y) <= fr * fr) {
            inFirePool = true;
            break;
          }
        }
      }
      const wasBurning = (e.burnTimer || 0) > 0 || inFirePool;
      const wasChilled = (e.slowTimer || 0) > 0 || (e.freezeTimer || 0) > 0;

      // Pasyw Misia Polarnego (spowolnienie przy trafieniu zaklęciem)
      const bossShielded = e.isBoss && (e.phaseShieldTimer || 0) > 0;
      if (!bossShielded && r.fox.bonuses && r.fox.bonuses.slowOnHit) {
        e.slowTimer = Math.max(e.slowTimer, r.fox.bonuses.slowDuration || 1.8);
        e.slowFactor = Math.min(e.slowFactor || 1, r.fox.bonuses.slowFactor || 0.72);
      }
      if (!bossShielded && o.slowDur) {
        e.slowTimer = Math.max(e.slowTimer, o.slowDur);
        e.slowFactor = Math.min(e.slowFactor || 1, 0.56);
      }
      if (o.freezeDur && !e.isBoss) {
        e.freezeTimer = Math.max(e.freezeTimer, o.freezeDur);
      }
      if (o.stunDur && o.stunDur > 0) {
        const sd = e.isBoss ? this._applyBossCC(e, 'stun', o.stunDur) : o.stunDur;
        if (sd > 0) e.stunTimer = Math.max(e.stunTimer || 0, sd);
      }
      if (o.vulnDur && o.vulnDur > 0 && o.vulnPct && o.vulnPct > 0) {
        e.vulnTimer = Math.max(e.vulnTimer || 0, o.vulnDur);
        e.vulnPct = Math.max(e.vulnPct || 0, o.vulnPct);
      }

      // Krwawienie (Pazurki / Furia Pazurów / Zaćmienie Krwawego Księżyca)
      if (o.bleedDps && o.bleedDps > 0) {
        e.bleedTimer = Math.max(e.bleedTimer || 0, 2.5);
        e.bleedDps = Math.max(e.bleedDps || 0, o.bleedDps);
        e.bleedSourceId = srcId;
      }

      // Pasyw Szopa Alchemika: kryty podpalają wrogów na 2,8–3s!
      if (o.forceBurn || (isCrit && r.fox.bonuses && r.fox.bonuses.critBurn)) {
        const burnPct = (r.fox.bonuses && r.fox.bonuses.burnDpsPct) || 0.25;
        e.burnTimer = Math.max(e.burnTimer, (r.fox.bonuses && r.fox.bonuses.burnDuration) || 2.8);
        e.burnDps = Math.max(e.burnDps || 0, Math.max(5, dmg * burnPct));
        e.burnSourceId = srcId;
      }

      // Synergia Szok Termiczny (Lampiony Ognia + Bańka Rosy): ogień + mróz = eksplozja pary (+65% dmg AoE)!
      if (!o.isSynergyBurst && r.activeSynergyIds && r.activeSynergyIds.has('thermal_shock')) {
        const isFireHit = srcId === 'lanterns' || srcId === 'phoenix_lantern' || Boolean(o.forceBurn);
        const isFrostHit = srcId === 'dewnova' || srcId === 'eternal_frost' || Boolean(o.slowDur || o.freezeDur);
        if (((isFireHit && wasChilled) || (isFrostHit && wasBurning)) && (!e._thermalCd || this.time - e._thermalCd > 0.65)) {
          e._thermalCd = this.time;
          const burstR = 96 * r.stats.areaMult;
          const burstDmg = Math.max(12, Math.round(dmg * 0.65));
          r.shockwaves.push({ kind: 'synergy_nova', x: e.x, y: e.y, radius: burstR, color: '#ffad78', t: 0, dur: 0.36 });
          this._audio('synergyBurst');
          this._spawnBurst(e.x, e.y, '#ffd8b0', 10, 145);
          for (const other of r.enemies) {
            if (other.hp <= 0) continue;
            if (distSq(e.x, e.y, other.x, other.y) <= (burstR + other.radius) * (burstR + other.radius)) {
              this._hitEnemy(other, burstDmg, { sourceId: 'thermal_shock', color: '#ffae78', isSynergyBurst: true });
            }
          }
        }
      }

      // Odrzut
      if (o.knockback && o.fromX !== undefined) {
        const dx = e.x - o.fromX;
        const dy = e.y - o.fromY;
        const d = Math.hypot(dx, dy) || 1;
        const resist = e.isBoss ? 0.10 : (e.id === 'golem' ? 0.35 : 1.0);
        e.knockVx += (dx / d) * o.knockback * resist;
        e.knockVy += (dy / d) * o.knockback * resist;
      }

      this._audioPan(e.x);
      this._audio('hit', isCrit);

      if (!this.headless) {
        const ms = this._getMetaStore();
        const showNums = !ms || ms.getState().settings.damageNumbers !== false;
        if (showNums && (isCrit || e.isBoss || e.isElite)) {
          this._addFloatText(
            e.x + randRange(-10, 10),
            e.y - e.radius - 8,
            isCrit ? `${dmg}!` : `${dmg}`,
            isCrit ? '#ffe45c' : (o.color || '#ffffff'),
            isCrit ? 1.22 : 0.92
          );
        }
      }

      if (e.hp <= 0) {
        this._killEnemy(e, srcId);
      }
      return { dmg, isCrit };
    }

    // Dedykowana ścieżka obrażeń w czasie (DoT: podpalenie / krwawienie) — bez krytów, hit-stopu, SFX spamu ani podwójnej redukcji 0.78× na bossach!
    _applyDotDamage(e, rawDmg, opts) {
      const r = this.run;
      if (!r || !e || e.hp <= 0) return 0;
      const o = opts || {};
      let dmg = rawDmg;
      if (e.vulnTimer > 0 && e.vulnPct > 0) dmg *= (1 + e.vulnPct);
      if (e.isBoss && (e.phaseShieldTimer || 0) > 0) dmg *= 0.15;
      dmg = Math.max(1, Math.round(dmg));

      const srcId = o.sourceId || 'dot';
      r.weaponDamageMap[srcId] = (r.weaponDamageMap[srcId] || 0) + dmg;

      const prevHp = e.hp;
      e.hp -= dmg;
      if (e.isBoss && e.phase === 1 && prevHp > e.maxHp * 0.5 && e.hp <= e.maxHp * 0.5) {
        const floorHp = Math.max(1, Math.floor(e.maxHp * 0.48));
        if (e.hp < floorHp) e.hp = floorHp;
        const isStage1 = ((r.stage && r.stage.index) || 0) === 0 && !r.bossRush;
        e.phaseShieldTimer = Math.max(e.phaseShieldTimer || 0, isStage1 ? 0.85 : 1.2);
      }
      e.hitFlash = Math.max(e.hitFlash || 0, 0.35);

      if (!this.headless) {
        const ms = this._getMetaStore();
        const showNums = !ms || ms.getState().settings.damageNumbers !== false;
        if (showNums && (e.isBoss || e.isElite)) {
          this._addFloatText(
            e.x + randRange(-8, 8),
            e.y - e.radius - 6,
            `${dmg}`,
            o.color || '#ff8c42',
            0.78
          );
        }
      }

      if (e.hp <= 0) {
        this._killEnemy(e, srcId);
      }
      return dmg;
    }

    _killEnemy(e, sourceId) {
      const r = this.run;
      if (e._killed) return;
      e._killed = true;

      r.kills++;
      r.killsByType[e.id] = (r.killsByType[e.id] || 0) + 1;
      if (sourceId) {
        r.weaponKillsMap[sourceId] = (r.weaponKillsMap[sourceId] || 0) + 1;
      }

      // Dynamiczny system COMBO (wygasa po 3.2 s bez zabójstwa, premia punktowa + fanfary progów!)
      r.combo = (r.combo || 0) + (e.isBoss ? 10 : e.isElite ? 3 : 1);
      r.comboTimer = 3.2;
      if (r.combo > (r.maxCombo || 0)) r.maxCombo = r.combo;
      const comboTier = r.combo >= 100 ? 4 : r.combo >= 50 ? 3 : r.combo >= 25 ? 2 : r.combo >= 10 ? 1 : 0;
      if (comboTier > (r.lastComboTier || 0)) {
        r.lastComboTier = comboTier;
        this._audio('comboMilestone', comboTier);
      }
      const comboBonusMult = 1 + Math.min(1.0, Math.floor(r.combo / 10) * 0.08);
      r.score += Math.round((e.def.score || 15) * (e.isElite ? 4 : 1) * comboBonusMult);

      // Ładowanie Wielkiego Czaru (Ult) z zabójstw (2× szybciej przy regule dziennej 'ult_storm'!)
      if (r.ult && !r.ult.active && !r.ult.ready) {
        const rate = (r.dailyMods && r.dailyMods.ultChargeRateMult) || 1;
        const gain = (e.isBoss ? 10 : e.isElite ? 4 : 1) * rate;
        r.ult.charge = Math.min(r.ult.maxCharge, r.ult.charge + gain);
        if (r.ult.charge >= r.ult.maxCharge) {
          r.ult.ready = true;
          this._audio('ultReady');
          this._emit('onToast', _tr('{icon} Wielki Czar GOTOWY: {name}! (E / PPM)', '{icon} Grand Spell READY: {name}! (E / RMB)', { icon: r.ult.def.icon, name: r.ult.def.name }), 'gold');
          this._pushHudUpdate(true);
        }
      }

      // Hit-Stop + filmowy Slow-Mo przy zabójstwie Bossa!
      if (e.isBoss) {
        this._triggerHitStop(0.065, true);
        this._triggerSlowMo(0.52);
      } else if (e.isElite) {
        this._triggerHitStop(0.032, true);
      }

      this._spawnBurst(e.x, e.y, e.def.color || '#ffe066', e.isBoss ? 44 : e.isElite ? 22 : 11, e.isBoss ? 280 : 140);

      // Golem dzieli się po śmierci na 2 mniejsze kryształowe odłamki!
      if (e.id === 'golem' && !e.isSplitShard && r.enemies.length < MAX_ENEMIES) {
        for (let s = 0; s < 2; s++) {
          const a = s * Math.PI + randRange(-0.4, 0.4);
          this._spawnEnemy('golem', e.x + Math.cos(a) * 24, e.y + Math.sin(a) * 24, {
            allowNear: true,
            isSplitShard: true,
            hpMult: 0.40,
            speedMult: 1.35,
            sizeMult: 0.64
          });
        }
      }

      // Drop XP
      const xpVal = (e.def.xp || 2) * (e.isElite ? 4 : 1);
      const xpTier = xpVal >= 12 ? 2 : xpVal >= 4 ? 1 : 0;
      this._spawnPickup('xp', e.x, e.y, xpVal, xpTier);

      // Astralna Symfonia: szansa na bonusowy Pył z naznaczonych wrogów
      if (e.astralMarked && Math.random() < 0.06) {
        this._spawnPickup('stardust', e.x + randRange(-12, 12), e.y + randRange(-12, 12), 1, 2);
      }

      // Wielki Czar Liska Królewskiego (Złoty Deszcz Pyłu): +1 Pyłu co 4 pokonanych (max +25/Ulta) + szansa na jagodę!
      if (r.ult && r.ult.active && r.fox.id === 'beaver') {
        const up = r.ult.def.params || {};
        const kps = up.killsPerStardust || 4;
        const cap = up.maxStardustPerCast || 25;
        r.ult.royalKillsAccum = (r.ult.royalKillsAccum || 0) + 1;
        if (r.ult.royalKillsAccum >= kps && (r.ult.royalDustEarned || 0) < cap) {
          r.ult.royalKillsAccum = 0;
          r.ult.royalDustEarned = (r.ult.royalDustEarned || 0) + 1;
          r.stardustInRun += 1;
        }
        if (Math.random() < (up.berryDropChance || 0.16)) {
          this._spawnPickup('berry', e.x + randRange(-10, 10), e.y + randRange(-10, 10), 28, 0);
        }
      }

      // Elity: Pakt Łowcy (isPactElite) -> 1. Skrzynia, 2. +25 Pyłu i Wielki Magnes; zwykła Elita z fali -> +4 Pyłu!
      if (e.isElite) {
        if (e.eliteDropsChest) {
          const cpt = this._snapTowardPlayerGround(e.x, e.y, 24);
          r.chests.push({ x: cpt.x, y: cpt.y, stardust: 8, seed: Math.random() * 100 });
          this._addFloatText(cpt.x, cpt.y - 34, _tr('SKRZYNIA SKARBÓW!', 'TREASURE CHEST!'), '#ffe066', 1.3);
          this._emit('onToast', _tr('🎯 Pokonano Elitę! Upuściła Skrzynię Skarbów!', '🎯 Elite defeated! It dropped a Treasure Chest!'), 'gold');
        } else if (e.isPactElite) {
          const eliteDust = r.runBonuses.eliteStardustDrop || 25;
          r.stardustInRun += eliteDust;
          for (const pk of r.pickups) {
            if (pk.type === 'xp' || pk.type === 'stardust') pk.magnetized = true;
          }
          this._audio('magnet');
          this._addFloatText(e.x, e.y - 34, _tr('+{dust} ✨ MAGNES!', '+{dust} ✨ MAGNET!', { dust: eliteDust }), '#8ce8ff', 1.3);
          this._emit('onToast', _tr('🎯 Pokonano 2. Elitę! (+{dust} ✨ i Wielki Magnes!)', '🎯 2nd Elite defeated! (+{dust} ✨ & Grand Magnet!)', { dust: eliteDust }), 'gold');
        } else {
          const waveEliteDust = 4;
          r.stardustInRun += waveEliteDust;
          this._spawnPickup('stardust', e.x + randRange(-14, 14), e.y + randRange(-14, 14), 2, 2);
          this._addFloatText(e.x, e.y - 34, _tr('+{dust} ✨ ELITA!', '+{dust} ✨ ELITE!', { dust: waveEliteDust }), '#ffd86b', 1.18);
          this._emit('onToast', _tr('⭐ Pokonano Elitę fali! (+{dust} ✨)', '⭐ Wave Elite defeated! (+{dust} ✨)', { dust: waveEliteDust }), 'info');
        }
      } else if (e.id === 'scarab') {
        // Rzadki Złoty Żuczek: upuszcza Skrzynię Skarbów + Gwiezdny Pył!
        const cpt = this._snapTowardPlayerGround(e.x, e.y, 24);
        r.chests.push({ x: cpt.x, y: cpt.y, stardust: e.def.stardustDrop || 7, seed: Math.random() * 100 });
        this._spawnPickup('stardust', cpt.x + 18, cpt.y, 3, 2);
        this._emit('onToast', _tr('🪲 Złoty Żuczek pokonany! Upuścił Skrzynię Skarbów!', '🪲 Golden Scarab caught! It dropped a Treasure Chest!'), 'gold');
      } else if (!e.isBoss) {
        // Losowe jagody leczenia i magnesy
        const roll = Math.random();
        if (roll < 0.011 + r.stats.luck * 0.010) {
          this._spawnPickup('berry', e.x, e.y, 28, 0);
        } else if (roll < 0.015 + r.stats.luck * 0.006) {
          this._spawnPickup('magnet', e.x, e.y, 1, 0);
        } else if (roll < 0.020 + r.stats.luck * 0.008) {
          this._spawnPickup('stardust', e.x, e.y, 1, 2);
        }
      }

      // Boss pokonany!
      if (e.isBoss) {
        r.bossesDefeated.push(e.id);
        if (r.activeBoss === e) r.activeBoss = null;
        const bossDust = r.bossRush
          ? Math.max(4, Math.round((e.def.stardustDrop || 14) * 0.35))
          : (e.def.stardustDrop || 14);
        r.stardustInRun += bossDust;

        // Rozsyp kryształy + Skrzynię Skarbów
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * TAU;
          this._spawnPickup('xp', e.x + Math.cos(a) * 38, e.y + Math.sin(a) * 38, Math.ceil((e.def.xp || 40) / 6), 2);
        }
        const cpt = this._snapTowardPlayerGround(e.x, e.y, 24);
        r.chests.push({ x: cpt.x, y: cpt.y, stardust: r.bossRush ? 6 : 10, seed: Math.random() * 100 });

        // W Boss Rush: uleczenie +35% HP i szybkie nadejście kolejnego Bossa (za 7.5 s)!
        if (r.bossRush && !e.isFinalBoss) {
          const healAmt = this._healPlayer(r.player.maxHp * 0.35);
          this._addFloatText(r.player.x, r.player.y - 42, `+${healAmt} HP`, '#78f5ad', 1.25);
          r.bossRush.nextSpawnAt = r.elapsed + 7.5;
        }

        this._addShake(0.45, 11);
        this._audio('setBiome', r.bossRush ? 'boss' : (r.stage.biomeStyle || 'meadow'));

        if (e.isFinalBoss && !r.endless) {
          this._finishRun(true);
        } else {
          r.bannerText = r.bossRush
            ? _tr('🏆 Boss {idx}/{total} pokonany! Zbierz Skrzynię — kolejny za chwilę!', '🏆 Boss {idx}/{total} defeated! Grab the Chest — next one incoming!', { idx: r.bossRush.index, total: r.bossRush.total })
            : _tr('🏆 Pokonano: {name}! Otwórz Skrzynię Skarbów!', '🏆 Defeated: {name}! Open the Treasure Chest!', { name: e.def.name });
          r.bannerTimer = 4.0;
          this._emit('onToast', _tr('🏆 {name} pokonany! (+{dust} ✨ i Skrzynia!)', '🏆 {name} defeated! (+{dust} ✨ & Chest!)', { name: e.def.name, dust: bossDust }), 'gold');
          this._pushHudUpdate(true);
        }
      }
    }

    /* ------------------------------------------------------------------------
       8. AI 25 STWORKÓW + 6 WIELOFAZOWYCH BOSSÓW Z TELEGRAFAMI
    ------------------------------------------------------------------------ */

    _updateEnemies(dt) {
      const r = this.run;
      const pl = r.player;

      for (let i = r.enemies.length - 1; i >= 0; i--) {
        const e = r.enemies[i];
        if (e.hp <= 0) {
          r.enemies.splice(i, 1);
          continue;
        }

        if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt * 4.5);
        if (e.fireflyHitCd > 0) e.fireflyHitCd = Math.max(0, e.fireflyHitCd - dt);
        if (e.isBoss) {
          if (e.phaseShieldTimer > 0) e.phaseShieldTimer = Math.max(0, e.phaseShieldTimer - dt);
          if (e.bossAttackFlash > 0) e.bossAttackFlash = Math.max(0, e.bossAttackFlash - dt);
          if (e.ccImmuneTimer > 0) e.ccImmuneTimer = Math.max(0, e.ccImmuneTimer - dt);
          if (e.ccImmuneToastCd > 0) e.ccImmuneToastCd = Math.max(0, e.ccImmuneToastCd - dt);
          if (e.ccDecayTimer > 0) {
            e.ccDecayTimer -= dt;
            if (e.ccDecayTimer <= 0) {
              e.ccDiminishCount = 0;
              e.ccMeter = 0;
            }
          } else if (e.ccMeter > 0) {
            e.ccMeter = Math.max(0, e.ccMeter - dt * 10);
          }
        }
        if (e.slowTimer > 0) {
          e.slowTimer -= dt;
          if (e.slowTimer <= 0) e.slowFactor = 1;
        }
        if (e.vulnTimer > 0) {
          e.vulnTimer -= dt;
          if (e.vulnTimer <= 0) e.vulnPct = 0;
        }

        // Podpalenie (DoT — dedykowana ścieżka bez krytów, hit-stopu i podwójnej redukcji bossa)
        if (e.burnTimer > 0) {
          e.burnTimer -= dt;
          e.burnTick += dt;
          if (e.burnTick >= 0.5) {
            e.burnTick = 0;
            this._applyDotDamage(e, e.burnDps * 0.5, { sourceId: e.burnSourceId || 'lanterns', color: '#ff7b3b' });
            this._spawnBurst(e.x, e.y - 10, '#ff8c3b', 3, 55);
            if (e.hp <= 0) {
              r.enemies.splice(i, 1);
              continue;
            }
          }
        }

        // Krwawienie (DoT — dedykowana ścieżka bez krytów i hit-stopu)
        if (e.bleedTimer > 0) {
          e.bleedTimer -= dt;
          e.bleedTick = (e.bleedTick || 0) + dt;
          if (e.bleedTick >= 0.5) {
            e.bleedTick = 0;
            this._applyDotDamage(e, (e.bleedDps || 8) * 0.5, { sourceId: e.bleedSourceId || 'claws', color: '#e64258' });
            this._spawnPhysicalBurst(e.x, e.y - 6, 'claw_chip', '#c82842', 2, 75);
            if (e.hp <= 0) {
              r.enemies.splice(i, 1);
              continue;
            }
          }
        }

        // Zamrożenie (bossowie nigdy nie ulegają pełnemu zamrożeniu — spowolnienie obsługuje _updateBossAI)
        if (e.freezeTimer > 0) {
          if (e.isBoss) {
            e.freezeTimer = 0;
          } else {
            e.freezeTimer -= dt;
            e.x += e.knockVx * dt;
            e.y += e.knockVy * dt;
            e.knockVx *= Math.pow(0.05, dt);
            e.knockVy *= Math.pow(0.05, dt);
            continue;
          }
        }

        // Poślizg na Skórce od Banana — stwór leci jak kula do kręgli, zderzając się z kolegami!
        if (e.slipTimer > 0) {
          e.slipTimer -= dt;
          e.slipSpin = (e.slipSpin || 0) + dt * 18;
          e.x += (e.slipVx || 0) * dt;
          e.y += (e.slipVy || 0) * dt;
          e.slipVx = (e.slipVx || 0) * Math.pow(0.45, dt);
          e.slipVy = (e.slipVy || 0) * Math.pow(0.45, dt);
          if (!FLYING_ENEMY_IDS.has(e.id)) {
            this._resolveTerrainCollisions(e, e.radius * 0.8, { allowWater: false });
          }
          for (let j = 0; j < r.enemies.length; j++) {
            const other = r.enemies[j];
            if (!other || other === e || other.hp <= 0) continue;
            if (e.slipHitSet && e.slipHitSet.has(other)) continue;
            const hitR = e.radius + other.radius + 6;
            if (distSq(e.x, e.y, other.x, other.y) <= hitR * hitR) {
              if (!e.slipHitSet) e.slipHitSet = new Set([e]);
              e.slipHitSet.add(other);
              this._hitEnemy(other, e.slipDmg || 46, {
                sourceId: e.slipSourceId || 'banana',
                synergyBonusId: e.cleanSweepBonus ? 'clean_sweep' : null,
                synergyBonusShare: e.cleanSweepBonus ? (0.5 / 1.5) : 0,
                color: '#ffe852',
                knockback: 260,
                fromX: e.x,
                fromY: e.y
              });
              this._spawnPhysicalBurst(other.x, other.y, 'dust_puff', '#ffe852', 3, 125);
              if (!this.headless) {
                this._addFloatText(other.x, other.y - other.radius - 16, _tr('KRĘGLE! 🎳', 'STRIKE! 🎳'), '#ffe45c', 1.12);
              }
              if (e.cleanSweepBonus) {
                this._spawnPickup('xp', other.x + randRange(-10, 10), other.y + randRange(-10, 10), 2, 0);
              }
            }
          }
          if (e.slipTimer <= 0) {
            e.slipTimer = 0;
            e.slipSpin = 0;
            e.slipHitSet = null;
            e.cleanSweepBonus = false;
          }
          continue;
        }

        // Ogłuszenie Patelnią Borsuka — gwiazdki nad głową!
        if (e.stunTimer > 0) {
          e.stunTimer -= dt;
          e.x += e.knockVx * dt;
          e.y += e.knockVy * dt;
          e.knockVx *= Math.pow(0.05, dt);
          e.knockVy *= Math.pow(0.05, dt);
          continue;
        }

        e.animPhase += dt * (e.isBoss ? 4.2 : 6.0);

        // Krótki skok przez szczelinę/rzekę dla naziemnych mobów/elit zablokowanych po drugiej stronie
        if (e.gapLeap) {
          e.gapLeap.t += dt;
          const lp = clamp(e.gapLeap.t / e.gapLeap.dur, 0, 1);
          e.x = lerp(e.gapLeap.sx, e.gapLeap.tx, lp);
          e.y = lerp(e.gapLeap.sy, e.gapLeap.ty, lp);
          e.facing = e.gapLeap.tx < e.gapLeap.sx ? -1 : 1;
          if (lp >= 1) {
            e.gapLeap = null;
            e.stuckCount = 0;
            e.wallSideT = 0;
            this._spawnPhysicalBurst(e.x, e.y, 'dust_puff', '#dfd2b8', 3, 95);
          }
          continue;
        }

        if (e.isBoss) {
          this._updateBossAI(e, dt);
        } else if (e.confuseTimer > 0) {
          // Dezorientacja od zarodników Purchawki: stwór biega w zabawnych kółkach!
          e.confuseTimer -= dt;
          const dizzyAng = e.animPhase * 1.45 + ((e.seed || 0) % 6.28);
          const dizzySpd = (e.speed || 70) * 0.58 * (e.slowFactor || 1);
          const vx = Math.cos(dizzyAng) * dizzySpd;
          const vy = Math.sin(dizzyAng) * dizzySpd;
          e.x += vx * dt;
          e.y += vy * dt;
          e.facing = vx < 0 ? -1 : 1;
        } else {
          this._updateRegularEnemyAI(e, dt);
        }

        // Odrzut + lekkie rozpychanie
        e.x += e.knockVx * dt;
        e.y += e.knockVy * dt;
        e.knockVx *= Math.pow(0.02, dt);
        e.knockVy *= Math.pow(0.02, dt);

        // Naziemni wrogowie i naziemni bossowie płynnie obchodzą przeszkody (latający przelatują górą!)
        const isGroundEnt = !FLYING_ENEMY_IDS.has(e.id) && !(e.leapState && e.leapState.airborne);
        if (isGroundEnt) {
          const vfx = getVFX();
          const biome = (r.stage && r.stage.biomeStyle) || 'meadow';
          const hasArch = !!(vfx && typeof vfx.evalBiomeArchitecture === 'function');

          // W3: Bezpiecznik dla naziemnego bossa — jeśli znalazł się poza gruntem (np. w przepaści) > 1.2 s, przenieś go na pewny grunt
          if (e.isBoss && hasArch) {
            const bArch = vfx.evalBiomeArchitecture(e.x, e.y, biome);
            if (!bArch.walkable || this._isOverWater(e.x, e.y, e.radius * 0.45)) {
              e.bossOffGroundT = (e.bossOffGroundT || 0) + dt;
              if (e.bossOffGroundT >= 1.2) {
                const safeBossPt = this._findReachableGroundPoint(pl.x, pl.y, 240, 340, e.radius || 40);
                this._spawnPhysicalBurst(e.x, e.y, 'dust_puff', e.def.color || '#d9b87c', 8, 150);
                e.x = safeBossPt.x;
                e.y = safeBossPt.y;
                e.bossOffGroundT = 0;
                e.bossStuckT = 0;
                e.wallSideT = 0;
                this._spawnPhysicalBurst(e.x, e.y, 'dust_puff', e.def.color || '#d9b87c', 10, 170);
              }
            } else {
              e.bossOffGroundT = Math.max(0, (e.bossOffGroundT || 0) - dt * 2);
            }
          }

          const col = this._resolveTerrainCollisions(e, e.radius * 0.82, {
            allowWater: false,
            slideX: pl.x - e.x,
            slideY: pl.y - e.y,
            slideStrength: (e.speed || 70) * dt * (e.wallSideT > 0 ? 1.28 : 0.88),
            slideSide: e.wallSideT > 0 ? e.wallSide : 0
          });

          // Prawdziwy wall-follow z rozpoznaniem strony przejścia (sonda wzdłuż ściany w obie strony) i długą pamięcią (zero oscylacji!)
          if (col.hit) {
            if (e.rollSpeed) e.rollSpeed *= 0.65;
            if (!(e.wallSideT > 0)) {
              let chosenSide = col.side || 0;
              if (hasArch && (col.nx !== 0 || col.ny !== 0)) {
                const tx = -col.ny;
                const ty = col.nx;
                // Sprawdź po obu stronach wzdłuż krawędzi przeszkody, gdzie szybciej otwiera się przejście w stronę gracza
                let bestPlus = 9999;
                let bestMinus = 9999;
                const probeDists = [95, 195, 310, 420];
                for (let pi = 0; pi < probeDists.length; pi++) {
                  const pd = probeDists[pi];
                  if (bestPlus === 9999) {
                    const ax = e.x + tx * pd;
                    const ay = e.y + ty * pd;
                    if (vfx.evalBiomeArchitecture(ax, ay, biome).walkable &&
                        vfx.evalBiomeArchitecture(ax - col.nx * 68, ay - col.ny * 68, biome).walkable) {
                      bestPlus = pd;
                    }
                  }
                  if (bestMinus === 9999) {
                    const bx = e.x - tx * pd;
                    const by = e.y - ty * pd;
                    if (vfx.evalBiomeArchitecture(bx, by, biome).walkable &&
                        vfx.evalBiomeArchitecture(bx - col.nx * 68, by - col.ny * 68, biome).walkable) {
                      bestMinus = pd;
                    }
                  }
                }
                if (bestPlus !== bestMinus) {
                  chosenSide = bestPlus < bestMinus ? 1 : -1;
                } else {
                  const dotP = (pl.x - e.x) * tx + (pl.y - e.y) * ty;
                  chosenSide = Math.abs(dotP) > 20 ? (dotP >= 0 ? 1 : -1) : ((e.animPhase % TAU) < Math.PI ? 1 : -1);
                }
              }
              e.wallSide = chosenSide || ((e.animPhase % TAU) < Math.PI ? 1 : -1);
            }
            e.wallSideT = 2.4;
          } else if (e.wallSideT > 0) {
            e.wallSideT -= dt;
          }

          // Detektor zablokowania: długa cierpliwość na obejście muru/wyspy (5.6 s przed zmianą strony) + bezpiecznik repath/skok
          e.stuckCheckT = (e.stuckCheckT || 0) + dt;
          if (e.stuckCheckT >= 0.8) {
            e.stuckCheckT = 0;
            const dNow = Math.hypot(pl.x - e.x, pl.y - e.y);

            if (e.isBoss) {
              // Bezpiecznik dla naziemnego bossa utkniętego za przepaścią/murem (np. autumn_ent): przekop korzeniowy na pewny grunt!
              const blockedToPlayer = dNow > 185 && (e.wallSideT > 0 || (hasArch && this._countBarrierSteps(pl.x, pl.y, e.x, e.y, 8) > 0));
              if (blockedToPlayer && e.bossLastDist !== undefined && dNow >= e.bossLastDist - 14) {
                e.bossStuckT = (e.bossStuckT || 0) + 0.8;
                if (e.bossStuckT >= 4.0) {
                  const safeBossPt = this._findReachableGroundPoint(pl.x, pl.y, 230, 320, e.radius || 40);
                  this._spawnPhysicalBurst(e.x, e.y, 'dust_puff', e.def.color || '#d9b87c', 10, 165);
                  e.x = safeBossPt.x;
                  e.y = safeBossPt.y;
                  e.bossStuckT = 0;
                  e.wallSideT = 0;
                  this._spawnPhysicalBurst(e.x, e.y, 'dust_puff', e.def.color || '#d9b87c', 12, 190);
                }
              } else {
                e.bossStuckT = Math.max(0, (e.bossStuckT || 0) - 0.8);
              }
              e.bossLastDist = dNow;
            } else {
              const moved = e.stuckAnchorX !== undefined
                ? Math.hypot(e.x - e.stuckAnchorX, e.y - e.stuckAnchorY)
                : 999;
              e.stuckAnchorX = e.x;
              e.stuckAnchorY = e.y;

              if (e.wallSideT > 0) {
                if (e.bestStuckDist === undefined) e.bestStuckDist = dNow;
                // Wklęsły róg muru (prawie brak ruchu przez 0.8 s) -> natychmiast zawróć w drugą stronę ściany!
                if (moved < 26) {
                  e.wallSide = -(e.wallSide || 1);
                }
                if (dNow < e.bestStuckDist - 22) {
                  e.bestStuckDist = dNow;
                  e.stuckCount = 0;
                } else {
                  e.stuckCount = (e.stuckCount || 0) + 1;
                  // Na gładkiej krawędzi zmień stronę dopiero po 4.8 s, a po 5.6 s użyj skoku/repathu
                  if (e.stuckCount === 6 && moved >= 26) e.wallSide = -(e.wallSide || 1);
                  const offscreen = !this._isInCombatView(e.x, e.y, 18);
                  if (e.stuckCount >= 4 && offscreen) {
                    const ang = Math.atan2(e.y - pl.y, e.x - pl.x) + randRange(-0.9, 0.9);
                    const sp = this._getViewportSpawnPoint(ang, 34, 80);
                    const pt = this._resolveSafeOffscreenGroundPoint(sp.x, sp.y, e.radius, false, false);
                    e.x = pt.x;
                    e.y = pt.y;
                    e.stuckCount = 0;
                    e.wallSideT = 0;
                    e.bestStuckDist = undefined;
                  } else if (e.stuckCount >= 6 && dNow > 175) {
                    // Długo zablokowany na ekranie (np. za niepołączoną przepaścią/murem):
                    // Spróbuj przeskoku nad luką na stronę gracza, a jeśli brak — przejście na osiągalną ścieżkę
                    let leaped = false;
                    if (hasArch) {
                      for (let s = 3; s <= 8; s++) {
                        const f = s / 10;
                        const cx = lerp(e.x, pl.x, f);
                        const cy = lerp(e.y, pl.y, f);
                        if (vfx.evalBiomeArchitecture(cx, cy, biome).walkable && !this._isOverWater(cx, cy, 8)) {
                          const landPt = this._findClearGroundPoint(cx, cy, e.radius || 18);
                          if (Math.hypot(landPt.x - e.x, landPt.y - e.y) <= 360 &&
                              Math.hypot(landPt.x - pl.x, landPt.y - pl.y) >= 75 &&
                              this._countBarrierSteps(pl.x, pl.y, landPt.x, landPt.y, 6) === 0) {
                            e.gapLeap = { sx: e.x, sy: e.y, tx: landPt.x, ty: landPt.y, t: 0, dur: 0.48 };
                            this._spawnPhysicalBurst(e.x, e.y, 'dust_puff', '#dfd2b8', 3, 95);
                            e.bestStuckDist = undefined;
                            leaped = true;
                            break;
                          }
                        }
                      }
                    }
                    if (!leaped) {
                      if (e.isElite) {
                        const ePt = this._findReachableGroundPoint(pl.x, pl.y, 210, 310, e.radius || 22);
                        this._spawnPhysicalBurst(e.x, e.y, 'dust_puff', '#ffe066', 6, 130);
                        e.x = ePt.x;
                        e.y = ePt.y;
                        this._spawnPhysicalBurst(e.x, e.y, 'dust_puff', '#ffe066', 6, 130);
                      } else {
                        // Wybierz punkt poza ekranem z najlepszym dostępem do gracza
                        let bestRep = null;
                        let bestBar = 999;
                        for (let ri = 0; ri < 4; ri++) {
                          const sp = this._getViewportSpawnPoint(Math.random() * TAU, 38, 92);
                          const cand = this._resolveSafeOffscreenGroundPoint(sp.x, sp.y, e.radius, false, false);
                          const bar = this._countBarrierSteps(pl.x, pl.y, cand.x, cand.y, 6);
                          if (bar < bestBar) { bestBar = bar; bestRep = cand; }
                          if (bar === 0) break;
                        }
                        if (bestRep) { e.x = bestRep.x; e.y = bestRep.y; }
                      }
                      e.stuckCount = 0;
                      e.wallSideT = 0;
                      e.bestStuckDist = undefined;
                    }
                  }
                }
              } else {
                e.stuckCount = 0;
                e.bestStuckDist = dNow;
              }
            }
          }
        }

        // Przenoszenie dalekich zwykłych wrogów za krawędź ekranu (najpierw grunt, potem minSafe/poza ekranem — zero pop-inu!)
        const d2Player = distSq(e.x, e.y, pl.x, pl.y);
        const wrapR = Math.max(760, Math.max(this.viewW || 1280, this.viewH || 720) * 0.86 + 160);
        if (!e.isBoss && !e.isElite && e.id !== 'scarab' && d2Player > wrapR * wrapR) {
          const ang = Math.random() * TAU;
          const sp = this._getViewportSpawnPoint(ang, 48, 108);
          const pt = this._resolveSafeOffscreenGroundPoint(sp.x, sp.y, e.radius, FLYING_ENEMY_IDS.has(e.id), false);
          e.x = pt.x;
          e.y = pt.y;
          e.stuckCount = 0;
          e.wallSideT = 0;
        }

        // Kolizja z Liskiem
        const touchR = e.radius + pl.radius - 3;
        if (d2Player <= touchR * touchR && (!e.leapState || e.leapState.airborne === false)) {
          const srcName = e.isElite ? _tr('{name} (Elita)', '{name} (Elite)', { name: e.def.name }) : e.def.name;
          // Łagodny start: przez pierwsze 25 s obrażenia kontaktowe rosną od 60% do 100%
          const earlyRamp = e.isBoss ? 1 : Math.min(1, 0.6 + 0.4 * ((r.elapsed || 0) / 25));
          this._damagePlayer(e.dmg * earlyRamp, srcName);
          if (this.modeState !== 'playing') return;
        }
      }

      // Miękka separacja sąsiadujących wrogów (O(n) z lekkim próbkowaniem dla 60 FPS)
      const n = r.enemies.length;
      for (let i = 0; i < n; i++) {
        const a = r.enemies[i];
        const step = n > 70 ? 2 : 1;
        for (let j = i + 1; j < Math.min(n, i + 14); j += step) {
          const b = r.enemies[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const minD = (a.radius + b.radius) * 0.78;
          const d2 = dx * dx + dy * dy;
          if (d2 > 0.01 && d2 < minD * minD) {
            const d = Math.sqrt(d2);
            const push = (minD - d) * 0.35;
            const nx = dx / d;
            const ny = dy / d;
            if (!a.isBoss) { a.x -= nx * push; a.y -= ny * push; }
            if (!b.isBoss) { b.x += nx * push; b.y += ny * push; }
          }
        }
      }
    }

    _updateRegularEnemyAI(e, dt) {
      const r = this.run;
      const pl = r.player;
      const dx = pl.x - e.x;
      const dy = pl.y - e.y;
      const dist = Math.hypot(dx, dy) || 1;
      const dirX = dx / dist;
      const dirY = dy / dist;
      const spd = e.speed * (e.slowTimer > 0 ? e.slowFactor : 1);
      const beh = e.def.behavior;
      const srcName = e.isElite ? _tr('{name} (Elita)', '{name} (Elite)', { name: e.def.name }) : e.def.name;

      if (Math.abs(dx) > 4) e.facing = beh === 'flee_treasure' ? (dx < 0 ? 1 : -1) : (dx < 0 ? -1 : 1);

      if (beh === 'flee_treasure') {
        // Złoty Żuczek ucieka po łuku!
        const perpX = -dirY * Math.sin(e.animPhase * 0.45) * 0.45;
        const perpY = dirX * Math.sin(e.animPhase * 0.45) * 0.45;
        e.vx = (-dirX + perpX) * spd;
        e.vy = (-dirY + perpY) * spd;
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        return;
      }

      if (beh === 'roll') {
        // Turlająca Szyszka: rozpędza się z bezwładnością i turla łukiem w stronę bohatera!
        if (!e.rollDirX && !e.rollDirY) {
          e.rollDirX = dirX;
          e.rollDirY = dirY;
          e.rollSpeed = spd * 0.72;
        }
        const turnRate = clamp(dt * 2.5, 0, 1);
        let rdx = lerp(e.rollDirX, dirX, turnRate);
        let rdy = lerp(e.rollDirY, dirY, turnRate);
        const rLen = Math.hypot(rdx, rdy) || 1;
        e.rollDirX = rdx / rLen;
        e.rollDirY = rdy / rLen;
        const align = e.rollDirX * dirX + e.rollDirY * dirY;
        const targetRollSpd = align > 0.55 ? spd * 1.48 : spd * 0.85;
        e.rollSpeed = clamp(lerp(e.rollSpeed || spd * 0.75, targetRollSpd, dt * 1.35), spd * 0.65, spd * 1.52);
        e.animPhase += dt * (e.rollSpeed / Math.max(40, spd)) * 5.0;
        e.x += e.rollDirX * e.rollSpeed * dt;
        e.y += e.rollDirY * e.rollSpeed * dt;
        if (Math.abs(e.rollDirX) > 0.1) e.facing = e.rollDirX < 0 ? -1 : 1;
      } else if (beh === 'hop') {
        const hopBoost = 0.45 + 0.95 * Math.max(0, Math.sin(e.animPhase));
        e.x += dirX * spd * hopBoost * dt;
        e.y += dirY * spd * hopBoost * dt;
        // Ropucha Rosy (toad): podskakuje i pluje bąbelkami magicznej rosy!
        if (e.def.projectileType) {
          e.actionTimer -= dt;
          if (e.actionTimer <= 0 && dist < 350) {
            e.actionTimer = randRange(2.8, 3.8);
            this._spawnEnemyProj(e.def.projectileType, e.x, e.y, dirX * 190, dirY * 190, e.dmg * 0.72, 8, 2.3, srcName);
          }
        }
      } else if (beh === 'flutter' || beh === 'swoop') {
        const wave = Math.sin(e.animPhase * (beh === 'swoop' ? 1.3 : 0.85)) * 0.55;
        e.x += (dirX - dirY * wave) * spd * dt;
        e.y += (dirY + dirX * wave) * spd * dt;
        // Niebiański Serafin (sky_seraph): krąży falistym lotem i strzela gwiazdkami!
        if (e.def.projectileType) {
          e.actionTimer -= dt;
          if (e.actionTimer <= 0 && dist < 430) {
            e.actionTimer = randRange(2.6, 3.6);
            this._spawnEnemyProj(e.def.projectileType, e.x, e.y, dirX * 255, dirY * 255, e.dmg * 0.78, 8, 2.5, srcName);
          }
        }
      } else if (beh === 'charge') {
        e.actionTimer -= dt;
        if (e.chargeTimer > 0) {
          e.chargeTimer -= dt;
          e.x += e.chargeDirX * spd * 2.45 * dt;
          e.y += e.chargeDirY * spd * 2.45 * dt;
        } else if (e.actionTimer <= 0 && dist < 340) {
          e.actionTimer = randRange(2.6, 3.8);
          e.chargeTimer = 0.55;
          e.chargeDirX = dirX;
          e.chargeDirY = dirY;
        } else {
          e.x += dirX * spd * dt;
          e.y += dirY * spd * dt;
        }
      } else if (beh === 'ranged_orb') {
        // Trzyma dystans ~240px i strzela pociskiem z def (orb / crystal / star)!
        if (dist > 265) {
          e.x += dirX * spd * dt;
          e.y += dirY * spd * dt;
        } else if (dist < 175) {
          e.x -= dirX * spd * 0.75 * dt;
          e.y -= dirY * spd * 0.75 * dt;
        } else {
          e.x += -dirY * spd * 0.55 * dt;
          e.y += dirX * spd * 0.55 * dt;
        }
        e.actionTimer -= dt;
        if (e.actionTimer <= 0 && dist < 440) {
          e.actionTimer = randRange(2.3, 3.2);
          const pType = e.def.projectileType || 'orb';
          this._spawnEnemyProj(pType, e.x, e.y, dirX * 235, dirY * 235, e.dmg * 0.85, 9, 2.8, srcName);
        }
      } else if (beh === 'burst_thorn') {
        e.x += dirX * spd * dt;
        e.y += dirY * spd * dt;
        e.actionTimer -= dt;
        if (e.actionTimer <= 0 && dist < 370) {
          e.actionTimer = randRange(2.8, 4.0);
          const pType = e.def.projectileType || 'thorn';
          const baseA = Math.atan2(dy, dx);
          for (let k = 0; k < 4; k++) {
            const a = baseA + (k / 4) * TAU;
            this._spawnEnemyProj(pType, e.x, e.y, Math.cos(a) * 240, Math.sin(a) * 240, e.dmg * 0.8, 8, 2.2, srcName);
          }
        }
      } else if (beh === 'waddle_spore') {
        e.x += dirX * spd * dt;
        e.y += dirY * spd * dt;
        e.actionTimer -= dt;
        if (e.actionTimer <= 0 && dist < 245) {
          e.actionTimer = randRange(3.2, 4.4);
          const pType = e.def.projectileType || 'spore';
          for (let k = 0; k < 5; k++) {
            const a = (k / 5) * TAU + e.animPhase;
            this._spawnEnemyProj(pType, e.x, e.y, Math.cos(a) * 140, Math.sin(a) * 140, e.dmg * 0.75, 9, 2.0, srcName);
          }
        }
      } else if (beh === 'tank_slam') {
        e.x += dirX * spd * dt;
        e.y += dirY * spd * dt;
        e.actionTimer -= dt;
        if (e.actionTimer <= 0 && !e.isSplitShard && dist < 390) {
          e.actionTimer = randRange(3.0, 4.2);
          const pType = e.def.projectileType || 'crystal';
          if (dist < 165) {
            // Prawdziwe uderzenie obszarowe (slam) na bliskim dystansie: fala uderzeniowa + 6 odłamków wokół olbrzyma!
            r.shockwaves.push({
              kind: 'synergy_nova',
              x: e.x,
              y: e.y,
              radius: 130,
              color: e.def.color || '#66e3ff',
              t: 0,
              dur: 0.36
            });
            this._spawnPhysicalBurst(e.x, e.y, 'dust_puff', e.def.color || '#66e3ff', 5, 130);
            const baseA = Math.atan2(dy, dx);
            for (let k = 0; k < 6; k++) {
              const a = baseA + (k / 6) * TAU;
              this._spawnEnemyProj(pType, e.x, e.y, Math.cos(a) * 195, Math.sin(a) * 195, e.dmg * 0.78, 9, 1.15, srcName);
            }
          } else {
            const baseA = Math.atan2(dy, dx);
            for (let k = -1; k <= 1; k++) {
              const a = baseA + k * 0.24;
              this._spawnEnemyProj(pType, e.x, e.y, Math.cos(a) * 245, Math.sin(a) * 245, e.dmg * 0.8, 9, 2.4, srcName);
            }
          }
        }
      } else if (beh === 'skitter_frost') {
        e.actionTimer -= dt;
        const burst = Math.sin(e.animPhase * 1.4) > 0.35 ? 1.55 : 0.72;
        e.x += dirX * spd * burst * dt;
        e.y += dirY * spd * burst * dt;
        if (e.actionTimer <= 0 && dist < 380) {
          e.actionTimer = randRange(2.4, 3.4);
          const pType = e.def.projectileType || 'frost';
          this._spawnEnemyProj(pType, e.x, e.y, dirX * 270, dirY * 270, e.dmg * 0.82, 8, 2.3, srcName);
        }
      } else {
        e.x += dirX * spd * dt;
        e.y += dirY * spd * dt;
      }
    }

    _updateBossAI(b, dt) {
      const r = this.run;
      const pl = r.player;

      // Przejście w Fazę II (< 50% HP): tarcza fazowa, oczyszczenie CC/debuffów i podpisowy atak Fazy II!
      if (b.phase === 1 && b.hp <= b.maxHp * 0.5) {
        b.phase = 2;
        const isStage1 = ((r.stage && r.stage.index) || 0) === 0 && !r.bossRush;
        b.speed *= isStage1 ? 1.14 : 1.20;
        b.phaseShieldTimer = Math.max(b.phaseShieldTimer || 0, isStage1 ? 0.85 : 1.2);
        b.ccImmuneTimer = Math.max(b.ccImmuneTimer || 0, 3.2);
        b.ccMeter = 0;
        b.stunTimer = 0;
        b.slipTimer = 0;
        b.freezeTimer = 0;
        b.slowTimer = 0;
        b.slowFactor = 1;
        b.phase2FirstAttack = Boolean(b.def && b.def.phase2Pattern);
        b.patternTimer = Math.min(b.patternTimer || 1.2, 0.72);
        b.bossAttackFlash = 0.65;
        r.shockwaves.push({
          kind: 'synergy_nova',
          x: b.x,
          y: b.y,
          radius: 195,
          color: b.def.color || '#ff6688',
          t: 0,
          dur: 0.48
        });
        r.bannerText = _tr('🔥 {name} wkracza w FAZĘ II!', '🔥 {name} enters PHASE II!', { name: b.def.name });
        r.bannerTimer = 3.2;
        this._audio('bossWarn');
        this._addShake(0.35, 9);
        this._spawnBurst(b.x, b.y, b.def.color || '#ff6688', 28, 240);
        this._emit('onToast', _tr('🔥 {name} — Faza II! Nowy wzór ataków!', '🔥 {name} — Phase II! New attack pattern!', { name: b.def.name }), 'danger');
        this._pushHudUpdate(true);
      }

      const dx = pl.x - b.x;
      const dy = pl.y - b.y;
      const dist = Math.hypot(dx, dy) || 1;
      if (Math.abs(dx) > 6) b.facing = dx < 0 ? -1 : 1;

      // Aktywny skok (Król Muchomor)
      if (b.leapState) {
        b.leapState.t += dt;
        const p = clamp(b.leapState.t / b.leapState.dur, 0, 1);
        b.x = lerp(b.leapState.sx, b.leapState.tx, p);
        b.y = lerp(b.leapState.sy, b.leapState.ty, p);
        b.leapState.hopY = Math.sin(p * Math.PI) * 125;
        b.leapState.airborne = p < 0.92;
        if (p >= 1) {
          // Lądowanie — fala zarodników!
          const count = b.phase === 2 ? 14 : 9;
          for (let k = 0; k < count; k++) {
            const a = (k / count) * TAU;
            this._spawnEnemyProj('spore', b.x, b.y, Math.cos(a) * 215, Math.sin(a) * 215, b.dmg * 0.8, 10, 2.8, b.def.name);
          }
          if (distSq(b.x, b.y, pl.x, pl.y) <= (110 + pl.radius) ** 2) {
            this._damagePlayer(b.dmg, b.def.name);
          }
          this._addShake(0.25, 7);
          this._spawnBurst(b.x, b.y, '#e84c5c', 22, 200);
          b.leapState = null;
        }
        return;
      }

      // Aktywny nalot / zryw (Sowa, Smok, Królowa)
      if (b.dashState) {
        b.dashState.t += dt;
        b.x += b.dashState.vx * dt;
        b.y += b.dashState.vy * dt;
        b.dashState.trailTick += dt;
        if (b.dashState.trailTick >= 0.12) {
          b.dashState.trailTick = 0;
          const pType = b.id === 'moon_owl' ? 'feather' : b.id === 'crystal_dragon' ? 'crystal' : 'star';
          const perpA = Math.atan2(b.dashState.vy, b.dashState.vx) + Math.PI * 0.5;
          this._spawnEnemyProj(pType, b.x, b.y, Math.cos(perpA) * 150, Math.sin(perpA) * 150, b.dmg * 0.72, 9, 2.2, b.def.name);
          this._spawnEnemyProj(pType, b.x, b.y, -Math.cos(perpA) * 150, -Math.sin(perpA) * 150, b.dmg * 0.72, 9, 2.2, b.def.name);
        }
        if (b.dashState.t >= b.dashState.dur) b.dashState = null;
        return;
      }

      // Zwykły ruch bossa ku graczowi (Zatrzymanie Czasu Misia Polarnego może spowolnić do 0.25, zwykły slow max do 0.80!)
      const minBossSlow = (r.ult && r.ult.active && r.fox.id === 'bear') ? 0.25 : 0.80;
      const spd = b.speed * (b.slowTimer > 0 ? Math.max(minBossSlow, b.slowFactor) : 1);
      if (dist > 110) {
        b.x += (dx / dist) * spd * dt;
        b.y += (dy / dist) * spd * dt;
      }

      // Kolejne ataki specjalne z wyraźnymi telegrafami (w Fazie II dochodzi nowy wzór podpisowy każdego bossa!)
      b.patternTimer -= dt * (b.slowTimer > 0 && minBossSlow < 0.5 ? 0.35 : 1);
      if (b.patternTimer <= 0) {
        const basePatterns = b.def.patterns || ['spore_ring'];
        const p2Pat = b.def.phase2Pattern || null;
        let pat;
        if (b.phase === 2 && b.phase2FirstAttack && p2Pat) {
          b.phase2FirstAttack = false;
          pat = p2Pat;
        } else if (b.phase === 2 && p2Pat) {
          const p2List = basePatterns.concat([p2Pat]);
          pat = p2List[b.patternIdx % p2List.length];
          b.patternIdx++;
        } else {
          pat = basePatterns[b.patternIdx % basePatterns.length];
          b.patternIdx++;
        }
        const isStage1 = ((r.stage && r.stage.index) || 0) === 0 && !r.bossRush;
        b.patternTimer = b.phase === 2
          ? (isStage1 ? randRange(1.85, 2.45) : randRange(1.22, 1.72))
          : (isStage1 ? randRange(2.30, 2.95) : randRange(1.85, 2.40));
        this._executeBossPattern(b, pat);
      }
    }

    _executeBossPattern(b, pat) {
      const r = this.run;
      const pl = r.player;
      const p2 = b.phase === 2;
      const angToPlayer = Math.atan2(pl.y - b.y, pl.x - b.x);
      b.bossAttackFlash = Math.max(b.bossAttackFlash || 0, 0.55);

      if (pat === 'stomp_leap') {
        const tx = pl.x;
        const ty = pl.y;
        r.bossTelegraphs.push({
          type: 'circle', x: tx, y: ty, radius: 112, t: 0, dur: 0.95,
          onFire: () => {
            if (b.hp <= 0) return;
            b.leapState = { sx: b.x, sy: b.y, tx, ty, t: 0, dur: 0.42, hopY: 0, airborne: true };
          }
        });
      } else if (pat === 'spore_ring') {
        r.bossTelegraphs.push({
          type: 'ring', x: b.x, y: b.y, radius: 185, extra: { innerRadius: 55 }, t: 0, dur: 0.8,
          onFire: () => {
            if (b.hp <= 0) return;
            const n = p2 ? 16 : 11;
            for (let k = 0; k < n; k++) {
              const a = (k / n) * TAU;
              this._spawnEnemyProj('spore', b.x, b.y, Math.cos(a) * 210, Math.sin(a) * 210, b.dmg * 0.78, 10, 3.0, b.def.name);
            }
          }
        });
      } else if (pat === 'summon_mushrooms' || pat === 'summon_acorns') {
        const minionId = pat === 'summon_mushrooms' ? 'mushroom' : 'acorn';
        const cnt = p2 ? 5 : 3;
        for (let k = 0; k < cnt; k++) {
          const a = (k / cnt) * TAU + Math.random() * 0.4;
          const sx = b.x + Math.cos(a) * 115;
          const sy = b.y + Math.sin(a) * 115;
          r.bossTelegraphs.push({
            type: 'circle', x: sx, y: sy, radius: 36, t: 0, dur: 0.75,
            onFire: () => {
              if (r.enemies.length < MAX_ENEMIES) this._spawnEnemy(minionId, sx, sy, { allowNear: true });
            }
          });
        }
      } else if (pat === 'feather_fan') {
        r.bossTelegraphs.push({
          type: 'cone', x: b.x, y: b.y, radius: 290, extra: { angle: angToPlayer, spread: 1.05 }, t: 0, dur: 0.85,
          onFire: () => {
            if (b.hp <= 0) return;
            const n = p2 ? 11 : 7;
            for (let k = 0; k < n; k++) {
              const a = angToPlayer + ((k / (n - 1)) - 0.5) * 1.1;
              this._spawnEnemyProj('feather', b.x, b.y, Math.cos(a) * 305, Math.sin(a) * 305, b.dmg * 0.82, 9, 2.8, b.def.name);
            }
          }
        });
      } else if (pat === 'lunar_dive' || pat === 'dash_sweep' || pat === 'aurora_wave') {
        const len = 460;
        const tx = b.x + Math.cos(angToPlayer) * len;
        const ty = b.y + Math.sin(angToPlayer) * len;
        r.bossTelegraphs.push({
          type: 'line', x: b.x, y: b.y, radius: len, extra: { x2: tx, y2: ty, width: 64 }, t: 0, dur: 0.82,
          onFire: () => {
            if (b.hp <= 0) return;
            b.dashState = {
              vx: Math.cos(angToPlayer) * 690,
              vy: Math.sin(angToPlayer) * 690,
              t: 0,
              dur: 0.65,
              trailTick: 0
            };
          }
        });
      } else if (pat === 'star_spiral' || pat === 'star_rain') {
        const cnt = p2 ? 7 : 4;
        for (let k = 0; k < cnt; k++) {
          const a = (k / cnt) * TAU + Math.random() * 0.5;
          const d = k === 0 ? 0 : randRange(75, 210);
          const sx = pl.x + Math.cos(a) * d;
          const sy = pl.y + Math.sin(a) * d;
          r.bossTelegraphs.push({
            type: 'circle', x: sx, y: sy, radius: 66, t: 0, dur: 0.95,
            onFire: () => {
              this._spawnBurst(sx, sy, '#b8d8ff', 14, 150);
              if (distSq(sx, sy, pl.x, pl.y) <= (66 + pl.radius) ** 2) {
                this._damagePlayer(b.dmg * 0.95, b.def.name);
              }
            }
          });
        }
      } else if (pat === 'root_rings') {
        const lines = p2 ? 5 : 3;
        for (let k = 0; k < lines; k++) {
          const a = angToPlayer + ((k / lines) - 0.5 * ((lines - 1) / lines)) * 1.45;
          const len = 450;
          r.bossTelegraphs.push({
            type: 'line', x: b.x, y: b.y, radius: len, extra: { angle: a, length: len, width: 52 }, t: 0, dur: 0.84,
            onFire: () => {
              if (b.hp <= 0) return;
              for (let s = 1; s <= 5; s++) {
                const px = b.x + Math.cos(a) * (s * 82);
                const py = b.y + Math.sin(a) * (s * 82);
                this._spawnBurst(px, py, '#e89438', 7, 110);
                if (distSq(px, py, pl.x, pl.y) <= (40 + pl.radius) ** 2) {
                  this._damagePlayer(b.dmg * 0.95, b.def.name);
                }
              }
              this._spawnEnemyProj('acorn', b.x, b.y, Math.cos(a) * 320, Math.sin(a) * 320, b.dmg * 0.85, 10, 2.7, b.def.name);
            }
          });
        }
      } else if (pat === 'burning_acorns') {
        const n = p2 ? 15 : 10;
        r.bossTelegraphs.push({
          type: 'circle', x: b.x, y: b.y, radius: 135, t: 0, dur: 0.76,
          onFire: () => {
            if (b.hp <= 0) return;
            const liveA = Math.atan2(pl.y - b.y, pl.x - b.x);
            for (let k = 0; k < n; k++) {
              const a = liveA + (k / n) * TAU;
              this._spawnEnemyProj('acorn', b.x, b.y, Math.cos(a) * 285, Math.sin(a) * 285, b.dmg * 0.82, 10, 3.0, b.def.name);
            }
            // Celowana salwa płonących żołędzi prosto ku graczowi
            const fan = p2 ? 5 : 3;
            for (let f = 0; f < fan; f++) {
              const fa = liveA + (f - (fan - 1) / 2) * 0.16;
              this._spawnEnemyProj('orb', b.x, b.y, Math.cos(fa) * 340, Math.sin(fa) * 340, b.dmg * 0.86, 10, 2.6, b.def.name);
            }
          }
        });
      } else if (pat === 'prism_beam') {
        r.bossTelegraphs.push({
          type: 'cone', x: b.x, y: b.y, radius: 360, extra: { angle: angToPlayer, spread: 0.78 }, t: 0, dur: 0.9,
          onFire: () => {
            if (b.hp <= 0) return;
            const n = p2 ? 12 : 8;
            for (let k = 0; k < n; k++) {
              const a = angToPlayer + ((k / (n - 1)) - 0.5) * 0.82;
              this._spawnEnemyProj('crystal', b.x, b.y, Math.cos(a) * 340, Math.sin(a) * 340, b.dmg * 0.88, 10, 2.8, b.def.name);
            }
          }
        });
      } else if (pat === 'crystal_barrage') {
        r.bossTelegraphs.push({
          type: 'ring', x: b.x, y: b.y, radius: 220, extra: { innerRadius: 65 }, t: 0, dur: 0.82,
          onFire: () => {
            if (b.hp <= 0) return;
            const n = p2 ? 18 : 12;
            for (let k = 0; k < n; k++) {
              const a = (k / n) * TAU;
              this._spawnEnemyProj('crystal', b.x, b.y, Math.cos(a) * 270, Math.sin(a) * 270, b.dmg * 0.8, 9, 3.0, b.def.name);
            }
          }
        });
      } else if (pat === 'frost_nova') {
        r.bossTelegraphs.push({
          type: 'ring', x: b.x, y: b.y, radius: 275, extra: { innerRadius: 68 }, t: 0, dur: 0.85,
          onFire: () => {
            if (b.hp <= 0) return;
            const d = Math.hypot(pl.x - b.x, pl.y - b.y);
            if (d >= 60 && d <= 280) this._damagePlayer(b.dmg * 1.0, b.def.name);
            const n = p2 ? 18 : 12;
            for (let k = 0; k < n; k++) {
              const a = angToPlayer + (k / n) * TAU;
              this._spawnEnemyProj('frost', b.x, b.y, Math.cos(a) * 300, Math.sin(a) * 300, b.dmg * 0.86, 10, 2.8, b.def.name);
            }
          }
        });
      } else if (pat === 'astral_constellation') {
        // Astralny krzyż (4 promienie w X / +)
        const baseA = p2 ? angToPlayer : 0;
        for (let k = 0; k < 4; k++) {
          const a = baseA + (k / 4) * TAU;
          const len = 460;
          r.bossTelegraphs.push({
            type: 'line', x: b.x, y: b.y, radius: len, extra: { angle: a, length: len, width: 42 }, t: 0, dur: 0.92,
            onFire: () => {
              if (b.hp <= 0) return;
              for (let s = 1; s <= 4; s++) {
                this._spawnEnemyProj('star', b.x, b.y, Math.cos(a) * (190 + s * 60), Math.sin(a) * (190 + s * 60), b.dmg * 0.85, 10, 2.6, b.def.name);
              }
            }
          });
        }
      } else if (pat === 'solar_ring') {
        r.bossTelegraphs.push({
          type: 'ring', x: b.x, y: b.y, radius: 290, extra: { innerRadius: 72 }, t: 0, dur: 0.9,
          onFire: () => {
            if (b.hp <= 0) return;
            const d = Math.hypot(pl.x - b.x, pl.y - b.y);
            if (d >= 64 && d <= 295) this._damagePlayer(b.dmg * 0.95, b.def.name);
            const n = p2 ? 20 : 14;
            for (let k = 0; k < n; k++) {
              const a = (k / n) * TAU + this.time;
              this._spawnEnemyProj('star', b.x, b.y, Math.cos(a) * 285, Math.sin(a) * 285, b.dmg * 0.85, 10, 2.9, b.def.name);
            }
            this._spawnBurst(b.x, b.y, '#ffd966', 22, 220);
          }
        });
      } else if (pat === 'phoenix_dive') {
        const tx = pl.x;
        const ty = pl.y;
        const diveAng = Math.atan2(ty - b.y, tx - b.x);
        const len = 420;
        r.bossTelegraphs.push({
          type: 'line', x: b.x, y: b.y, radius: len, extra: { angle: diveAng, length: len, width: 78 }, t: 0, dur: 0.88,
          onFire: () => {
            if (b.hp <= 0) return;
            b.x += Math.cos(diveAng) * 260;
            b.y += Math.sin(diveAng) * 260;
            this._spawnBurst(b.x, b.y, '#ffae42', 24, 240);
            const n = p2 ? 12 : 8;
            for (let k = 0; k < n; k++) {
              const a = diveAng + (k / n) * TAU;
              this._spawnEnemyProj('orb', b.x, b.y, Math.cos(a) * 260, Math.sin(a) * 260, b.dmg * 0.82, 10, 2.6, b.def.name);
            }
          }
        });
      } else if (pat === 'constellation_burst') {
        const arms = p2 ? 6 : 5;
        for (let k = 0; k < arms; k++) {
          const a = angToPlayer + (k / arms) * TAU;
          r.bossTelegraphs.push({
            type: 'line', x: b.x, y: b.y, radius: 440, extra: { angle: a, length: 440, width: 38 }, t: 0, dur: 0.92,
            onFire: () => {
              if (b.hp <= 0) return;
              for (let s = 1; s <= 3; s++) {
                this._spawnEnemyProj('star', b.x, b.y, Math.cos(a) * (210 + s * 65), Math.sin(a) * (210 + s * 65), b.dmg * 0.85, 10, 2.7, b.def.name);
              }
            }
          });
        }
      } else if (pat === 'summon_seraphs') {
        const cnt = p2 ? 4 : 3;
        for (let k = 0; k < cnt; k++) {
          const a = (k / cnt) * TAU + Math.random() * 0.4;
          this._spawnEnemy('sky_seraph', b.x + Math.cos(a) * 120, b.y + Math.sin(a) * 120, { allowNear: true });
        }
        this._spawnBurst(b.x, b.y, '#ffe89c', 18, 175);
      } else if (pat === 'spore_eruption') {
        // Faza II Króla Muchomora: erupcja 4–5 grzybowych gejzerów z krzyżowym rozpryskiem zarodników!
        const isStage1 = ((r.stage && r.stage.index) || 0) === 0 && !r.bossRush;
        const cnt = isStage1 ? 4 : 5;
        for (let k = 0; k < cnt; k++) {
          const a = angToPlayer + (k / cnt) * TAU;
          const d = k === 0 ? 0 : randRange(105, 195);
          const sx = pl.x + Math.cos(a) * d;
          const sy = pl.y + Math.sin(a) * d;
          r.bossTelegraphs.push({
            type: 'circle', x: sx, y: sy, radius: 74, t: 0, dur: 0.98,
            onFire: () => {
              this._spawnBurst(sx, sy, '#e84c5c', 14, 160);
              if (distSq(sx, sy, pl.x, pl.y) <= (74 + pl.radius) ** 2) {
                this._damagePlayer(b.dmg * 0.92, b.def.name);
              }
              const petals = isStage1 ? 3 : 4;
              for (let p = 0; p < petals; p++) {
                const pa = (p / petals) * TAU + Math.PI * 0.25;
                this._spawnEnemyProj('spore', sx, sy, Math.cos(pa) * 185, Math.sin(pa) * 185, b.dmg * 0.72, 9, 2.5, b.def.name);
              }
            }
          });
        }
      } else if (pat === 'crescent_barrage') {
        // Faza II Wielkiej Sowy Księżycowej: podwójny krzyżujący się wachlarz piór + centralny gwiezdny pocisk!
        const isStage1 = ((r.stage && r.stage.index) || 0) === 0 && !r.bossRush;
        const offsets = [-0.36, 0.36];
        for (let w = 0; w < offsets.length; w++) {
          const waveAng = angToPlayer + offsets[w];
          r.bossTelegraphs.push({
            type: 'cone', x: b.x, y: b.y, radius: 320, extra: { angle: waveAng, spread: 0.85 }, t: 0, dur: 0.90 + w * 0.28,
            onFire: () => {
              if (b.hp <= 0) return;
              const liveAng = Math.atan2(pl.y - b.y, pl.x - b.x) + offsets[w] * 0.5;
              const n = isStage1 ? 6 : 8;
              for (let k = 0; k < n; k++) {
                const a = liveAng + ((k / (n - 1)) - 0.5) * 0.92;
                this._spawnEnemyProj('feather', b.x, b.y, Math.cos(a) * 320, Math.sin(a) * 320, b.dmg * 0.82, 9, 2.8, b.def.name);
              }
              this._spawnEnemyProj('star', b.x, b.y, Math.cos(liveAng) * 370, Math.sin(liveAng) * 370, b.dmg * 0.92, 11, 2.8, b.def.name);
            }
          });
        }
      } else if (pat === 'amber_tempest') {
        // Faza II Pradawnego Enta: pierścień korzeni + 3 promienie płonących żołędzi i kul żaru!
        r.bossTelegraphs.push({
          type: 'ring', x: b.x, y: b.y, radius: 235, extra: { innerRadius: 68 }, t: 0, dur: 0.92,
          onFire: () => {
            if (b.hp <= 0) return;
            const d = Math.hypot(pl.x - b.x, pl.y - b.y);
            if (d >= 64 && d <= 240) this._damagePlayer(b.dmg * 0.92, b.def.name);
            for (let k = 0; k < 12; k++) {
              const a = angToPlayer + (k / 12) * TAU;
              this._spawnEnemyProj('acorn', b.x, b.y, Math.cos(a) * 265, Math.sin(a) * 265, b.dmg * 0.82, 10, 2.9, b.def.name);
            }
            this._spawnBurst(b.x, b.y, '#e89438', 22, 210);
          }
        });
        for (let k = -1; k <= 1; k++) {
          const a = angToPlayer + k * 0.42;
          r.bossTelegraphs.push({
            type: 'line', x: b.x, y: b.y, radius: 440, extra: { angle: a, length: 440, width: 48 }, t: 0, dur: 1.02,
            onFire: () => {
              if (b.hp <= 0) return;
              for (let s = 1; s <= 4; s++) {
                const spd = 215 + s * 55;
                this._spawnEnemyProj(s % 2 === 0 ? 'orb' : 'acorn', b.x, b.y, Math.cos(a) * spd, Math.sin(a) * spd, b.dmg * 0.85, 10, 2.6, b.def.name);
              }
            }
          });
        }
      } else if (pat === 'prismatic_crossfire') {
        // Faza II Kryształowego Smoka: 6-ramienna gwiazda promieni + celowany ostrzał snajperski!
        const baseA = angToPlayer + Math.PI / 6;
        for (let k = 0; k < 6; k++) {
          const a = baseA + (k / 6) * TAU;
          r.bossTelegraphs.push({
            type: 'line', x: b.x, y: b.y, radius: 480, extra: { angle: a, length: 480, width: 40 }, t: 0, dur: 0.94,
            onFire: () => {
              if (b.hp <= 0) return;
              for (let s = 1; s <= 3; s++) {
                this._spawnEnemyProj('crystal', b.x, b.y, Math.cos(a) * (225 + s * 65), Math.sin(a) * (225 + s * 65), b.dmg * 0.86, 10, 2.8, b.def.name);
              }
            }
          });
        }
        r.bossTelegraphs.push({
          type: 'cone', x: b.x, y: b.y, radius: 380, extra: { angle: angToPlayer, spread: 0.56 }, t: 0, dur: 1.08,
          onFire: () => {
            if (b.hp <= 0) return;
            const liveAng = Math.atan2(pl.y - b.y, pl.x - b.x);
            for (let k = -2; k <= 2; k++) {
              const a = liveAng + k * 0.14;
              this._spawnEnemyProj('crystal', b.x, b.y, Math.cos(a) * 380, Math.sin(a) * 380, b.dmg * 0.9, 10, 2.7, b.def.name);
            }
          }
        });
      } else if (pat === 'polar_vortex') {
        // Faza II Królowej Zorzy Polarnej: podwójna przeciwbieżna spirala mrozu i gwiazd + 3 meteory zorzy!
        r.bossTelegraphs.push({
          type: 'ring', x: b.x, y: b.y, radius: 300, extra: { innerRadius: 92 }, t: 0, dur: 0.94,
          onFire: () => {
            if (b.hp <= 0) return;
            const d = Math.hypot(pl.x - b.x, pl.y - b.y);
            if (d >= 88 && d <= 305) this._damagePlayer(b.dmg * 0.95, b.def.name);
            for (let k = 0; k < 14; k++) {
              const a = (k / 14) * TAU;
              this._spawnEnemyProj('frost', b.x, b.y, Math.cos(a) * 265, Math.sin(a) * 265, b.dmg * 0.85, 10, 2.9, b.def.name);
            }
            // Druga, przesunięta fala gwiazd 0.45s później (czytelny rytm fal)
            r.bossTelegraphs.push({
              type: 'ring', x: b.x, y: b.y, radius: 220, extra: { innerRadius: 55 }, t: 0, dur: 0.48,
              onFire: () => {
                if (b.hp <= 0) return;
                for (let k = 0; k < 14; k++) {
                  const a = (k / 14) * TAU + Math.PI / 14;
                  this._spawnEnemyProj('star', b.x, b.y, Math.cos(a) * 305, Math.sin(a) * 305, b.dmg * 0.88, 10, 2.8, b.def.name);
                }
              }
            });
          }
        });
        for (let k = 0; k < 3; k++) {
          const a = angToPlayer + (k - 1) * 0.65;
          const distM = k === 1 ? 0 : 120;
          const sx = pl.x + Math.cos(a) * distM;
          const sy = pl.y + Math.sin(a) * distM;
          r.bossTelegraphs.push({
            type: 'circle', x: sx, y: sy, radius: 74, t: 0, dur: 1.02,
            onFire: () => {
              this._spawnBurst(sx, sy, '#7dffcf', 16, 175);
              if (distSq(sx, sy, pl.x, pl.y) <= (74 + pl.radius) ** 2) {
                this._damagePlayer(b.dmg * 1.0, b.def.name);
              }
            }
          });
        }
      } else if (pat === 'supernova_eclipse') {
        // Faza II Astralnego Feniksa: pierścień + jądro (bezpieczny korytarz pomiędzy!) oraz 8-ramienna supernowa!
        r.bossTelegraphs.push({
          type: 'circle', x: b.x, y: b.y, radius: 140, t: 0, dur: 0.96,
          onFire: () => {
            if (b.hp <= 0) return;
            if (distSq(b.x, b.y, pl.x, pl.y) <= (140 + pl.radius) ** 2) {
              this._damagePlayer(b.dmg * 1.0, b.def.name);
            }
            this._spawnBurst(b.x, b.y, '#ffd966', 26, 240);
          }
        });
        r.bossTelegraphs.push({
          type: 'ring', x: b.x, y: b.y, radius: 345, extra: { innerRadius: 215 }, t: 0, dur: 0.96,
          onFire: () => {
            if (b.hp <= 0) return;
            const d = Math.hypot(pl.x - b.x, pl.y - b.y);
            if (d >= 210 && d <= 350) this._damagePlayer(b.dmg * 0.98, b.def.name);
            for (let k = 0; k < 16; k++) {
              const a = angToPlayer + (k / 16) * TAU;
              const pKind = k % 2 === 0 ? 'star' : 'orb';
              const spd = k % 2 === 0 ? 320 : 250;
              this._spawnEnemyProj(pKind, b.x, b.y, Math.cos(a) * spd, Math.sin(a) * spd, b.dmg * 0.88, 10, 3.0, b.def.name);
            }
          }
        });
        for (let k = 0; k < 4; k++) {
          const a = angToPlayer + (k / 4) * TAU + Math.PI * 0.25;
          r.bossTelegraphs.push({
            type: 'line', x: b.x, y: b.y, radius: 460, extra: { angle: a, length: 460, width: 42 }, t: 0, dur: 1.04,
            onFire: () => {
              if (b.hp <= 0) return;
              for (let s = 1; s <= 3; s++) {
                this._spawnEnemyProj('star', b.x, b.y, Math.cos(a) * (230 + s * 65), Math.sin(a) * (230 + s * 65), b.dmg * 0.9, 10, 2.8, b.def.name);
              }
            }
          });
        }
      }
    }

    _updateBossTelegraphs(dt) {
      const r = this.run;
      // Zatrzymanie Czasu Mrozu (Miś Polarny): zamraża również telegrafy ataków bossów!
      if (r.ult && r.ult.active && r.fox.id === 'bear') {
        return;
      }
      for (let i = r.bossTelegraphs.length - 1; i >= 0; i--) {
        if (i >= r.bossTelegraphs.length) { i = r.bossTelegraphs.length; continue; }
        const tg = r.bossTelegraphs[i];
        if (!tg) continue;
        tg.t += dt;
        if (tg.t >= tg.dur) {
          r.bossTelegraphs.splice(i, 1);
          if (typeof tg.onFire === 'function') tg.onFire();
          if (this.modeState !== 'playing') return;
        }
      }
    }

    _spawnEnemyProj(kind, x, y, vx, vy, dmg, radius, life, sourceName) {
      const r = this.run;
      if (r.enemyProjectiles.length > 140) return;
      r.enemyProjectiles.push({
        kind,
        x,
        y,
        vx,
        vy,
        angle: Math.atan2(vy, vx),
        dmg: Math.max(2, Math.round(dmg)),
        r: radius || 9,
        life: life || 2.5,
        sourceName: sourceName || _tr('Pocisk wroga', 'Enemy projectile')
      });
    }

    _checkTerrainCoverHit(x, y, projR) {
      const r = this.run;
      const biome = r.stage.biomeStyle || 'meadow';
      const cx = Math.floor(x / CHUNK_SIZE);
      const cy = Math.floor(y / CHUNK_SIZE);
      const localX = x - cx * CHUNK_SIZE;
      const localY = y - cy * CHUNK_SIZE;
      const minDx = localX < 64 ? -1 : 0;
      const maxDx = localX > CHUNK_SIZE - 64 ? 1 : 0;
      const minDy = localY < 64 ? -1 : 0;
      const maxDy = localY > CHUNK_SIZE - 64 ? 1 : 0;

      for (let dy = minDy; dy <= maxDy; dy++) {
        for (let dx = minDx; dx <= maxDx; dx++) {
          const props = this._getChunkProps(cx + dx, cy + dy, biome);
          for (let j = 0; j < props.length; j++) {
            const prop = props[j];
            if (!prop.coverRadius) continue;
            const radSum = prop.coverRadius + projR;
            if (distSq(x, y, prop.x, prop.y + prop.coverOffsetY) <= radSum * radSum) {
              return prop;
            }
          }
        }
      }
      return null;
    }

    _resolveTerrainCollisions(ent, radius, opts) {
      const r = this.run;
      if (!r || !ent) return { hit: false, hitWater: false, hitSolid: false, nx: 0, ny: 0 };
      const o = opts || {};
      const allowWater = !!o.allowWater;
      const slideX = o.slideX || 0;
      const slideY = o.slideY || 0;
      const slideStrength = o.slideStrength || 0;
      const slideSide = o.slideSide || 0; // ±1 = stała strona obchodzenia ściany (bez drgania na narożnikach)
      let usedSide = 0;
      let archNx = 0;
      let archNy = 0;
      const biome = r.stage.biomeStyle || 'meadow';
      const pad = radius + 95;

      let hit = false;
      let hitWater = false;
      let hitSolid = false;
      let hitTree = null;

      // 1. Kolizje architektury biomu (rzeki, mury ruin, przepaście kryształowe, szczeliny lodowca, wyspy podniebne)
      const vfx = getVFX();
      const hasArch = !!(vfx && typeof vfx.evalBiomeArchitecture === 'function');
      if (hasArch) {
        for (let ap = 0; ap < 3; ap++) {
          const arch = vfx.evalBiomeArchitecture(ent.x, ent.y, biome);
          if (arch.walkable) break;
          if (allowWater && arch.isGap) break; // Magiczny Sus przeskakuje nad rzekami i przepaściami!
          if (arch.pushX !== 0 || arch.pushY !== 0) {
            const pLen = Math.hypot(arch.pushX, arch.pushY) || 1;
            if (ap === 0) {
              archNx = arch.pushX / pLen;
              archNy = arch.pushY / pLen;
            }
            ent.x += arch.pushX;
            ent.y += arch.pushY;
            hit = true;
            if (arch.isWater) hitWater = true;
            else hitSolid = true;
            if (slideStrength > 0 && ap === 0) {
              const tx = -archNy;
              const ty = archNx;
              const dir = slideSide !== 0 ? slideSide : ((slideX * tx + slideY * ty) >= 0 ? 1 : -1);
              usedSide = dir;
              ent.x += tx * dir * slideStrength * 1.35;
              ent.y += ty * dir * slideStrength * 1.35;
            }
          } else {
            break;
          }
        }
      }

      // 2 lekkie przebiegi relaksacji -> płynne ślizganie nawet w ciasnych przejściach między dwoma obiektami
      let anyPropHit = false;
      for (let pass = 0; pass < 2; pass++) {
        const cx = Math.floor(ent.x / CHUNK_SIZE);
        const cy = Math.floor(ent.y / CHUNK_SIZE);
        const localX = ent.x - cx * CHUNK_SIZE;
        const localY = ent.y - cy * CHUNK_SIZE;
        const minDx = localX < pad ? -1 : 0;
        const maxDx = localX > CHUNK_SIZE - pad ? 1 : 0;
        const minDy = localY < pad ? -1 : 0;
        const maxDy = localY > CHUNK_SIZE - pad ? 1 : 0;
        let passHit = false;

        for (let dy = minDy; dy <= maxDy; dy++) {
          for (let dx = minDx; dx <= maxDx; dx++) {
            const props = this._getChunkProps(cx + dx, cy + dy, biome);
            for (let j = 0; j < props.length; j++) {
              const prop = props[j];
              if (!prop.colRx || !prop.colRy) continue;
              if (allowWater && prop.colKind === 'water') continue;

              const ox = prop.x;
              const oy = prop.y + prop.colOy;
              const rx = prop.colRx + radius;
              const ry = prop.colRy + radius;
              const ex = ent.x - ox;
              const ey = ent.y - oy;
              // Szybki odrzut AABB zanim policzymy elipsę
              if (Math.abs(ex) >= rx || Math.abs(ey) >= ry) continue;

              const nx = ex / rx;
              const ny = ey / ry;
              const normSq = nx * nx + ny * ny;
              if (normSq < 1) {
                let px, py;
                if (normSq < 0.0001) {
                  // Dokładnie w środku (np. po końcu Susu) — wypchnij w stronę najkrótszego brzegu
                  px = 0;
                  py = 1;
                } else {
                  const inv = 1 / Math.sqrt(normSq);
                  px = nx * inv;
                  py = ny * inv;
                }
                ent.x = ox + px * (rx + 0.5);
                ent.y = oy + py * (ry + 0.5);
                hit = true;
                passHit = true;
                anyPropHit = true;
                if (prop.colKind === 'water') hitWater = true;
                else {
                  hitSolid = true;
                  if (!hitTree && TALL_TREE_TYPES.has(prop.type)) hitTree = prop;
                }

                // Delikatny poślizg styczny dla wrogów (żeby płynnie opływali jeziora i pnie zamiast utknąć!)
                if (slideStrength > 0 && pass === 0) {
                  const snx = px / rx;
                  const sny = py / ry;
                  const snLen = Math.hypot(snx, sny) || 1;
                  const unx = snx / snLen;
                  const uny = sny / snLen;
                  if (archNx === 0 && archNy === 0) {
                    archNx = unx;
                    archNy = uny;
                  }
                  const tx = -uny;
                  const ty = unx;
                  const dot = slideX * tx + slideY * ty;
                  const dir = slideSide !== 0 ? slideSide : (dot >= 0 ? 1 : -1);
                  if (!usedSide) usedSide = dir;
                  ent.x += tx * dir * slideStrength;
                  ent.y += ty * dir * slideStrength;
                }
              }
            }
          }
        }
        if (!passHit) break;
      }

      // 3. Bezpiecznik po kolizji z rekwizytami: drzewa/kamienie przy krawędzi nie mogą wypchnąć obiektu z powrotem w przepaść ani mur!
      if (anyPropHit && hasArch) {
        for (let ap = 0; ap < 2; ap++) {
          const arch = vfx.evalBiomeArchitecture(ent.x, ent.y, biome);
          if (arch.walkable) break;
          if (allowWater && arch.isGap) break;
          if (arch.pushX !== 0 || arch.pushY !== 0) {
            ent.x += arch.pushX;
            ent.y += arch.pushY;
            hit = true;
            if (arch.isWater) hitWater = true;
            else hitSolid = true;
          } else {
            break;
          }
        }
      }

      return { hit, hitWater, hitSolid, hitTree, side: usedSide, nx: archNx, ny: archNy };
    }

    _shakeTreeProp(tree, dir) {
      const r = this.run;
      if (!r || !tree) return;
      if (tree._lastShakeAt && this.time - tree._lastShakeAt < 0.55) return;
      tree._lastShakeAt = this.time;
      this._kickPropRustle(tree, (dir || 1) * 1.15);
      this._audio('foliageRustle');
      const biome = r.stage ? r.stage.biomeStyle : 'meadow';
      const leafCol = biome === 'autumn'
        ? (Math.random() < 0.5 ? '#ff9438' : '#e34824')
        : biome === 'frost'
          ? '#dff6ff'
          : '#8ce06c';
      for (let i = 0; i < 5 && r.particles.length < 185; i++) {
        r.particles.push({
          x: tree.x + randRange(-52, 52),
          y: tree.y - randRange(78, 155),
          vx: randRange(-26, 26),
          vy: randRange(18, 48),
          size: biome === 'frost' ? randRange(2.2, 3.6) : randRange(2.8, 4.4),
          color: leafCol,
          life: randRange(0.55, 0.95),
          maxLife: 0.95
        });
      }
    }

    _checkFoliageRustle(x, y, vx) {
      const r = this.run;
      if (!r) return;
      const biome = r.stage.biomeStyle || 'meadow';
      const cx = Math.floor(x / CHUNK_SIZE);
      const cy = Math.floor(y / CHUNK_SIZE);
      const props = this._getChunkProps(cx, cy, biome);
      for (let j = 0; j < props.length; j++) {
        const p = props[j];
        if (p.colRx > 0) continue; // tylko miękkie paprocie i grzybki
        if (p._lastRustleAt && this.time - p._lastRustleAt < 0.36) continue;
        if (distSq(x, y, p.x, p.y) < 36 * 36) {
          p._lastRustleAt = this.time;
          this._kickPropRustle(p, (vx >= 0 ? 1 : -1) * 1.45);
          this._audio('foliageRustle');
          const sporeCol = p.type === 'crystal_mushrooms' || p.type === 'mushrooms'
            ? '#64f6ff'
            : p.type === 'autumn_mushrooms'
              ? '#ffc966'
              : '#b8f584';
          for (let k = 0; k < 3 && r.particles.length < 185; k++) {
            r.particles.push({
              x: p.x + randRange(-14, 14),
              y: p.y - randRange(6, 22),
              vx: randRange(-24, 24),
              vy: -randRange(18, 42),
              size: randRange(1.8, 3.0),
              color: sporeCol,
              life: 0.48,
              maxLife: 0.48
            });
          }
        }
      }
    }

    _isOverWater(x, y, radius) {
      const r = this.run;
      if (!r) return false;
      const biome = r.stage.biomeStyle || 'meadow';
      const vfx = getVFX();
      if (vfx && typeof vfx.evalBiomeArchitecture === 'function') {
        const arch = vfx.evalBiomeArchitecture(x, y, biome);
        if (arch.isWater) return true;
      }
      const pad = radius + 95;
      const cx = Math.floor(x / CHUNK_SIZE);
      const cy = Math.floor(y / CHUNK_SIZE);
      const localX = x - cx * CHUNK_SIZE;
      const localY = y - cy * CHUNK_SIZE;
      const minDx = localX < pad ? -1 : 0;
      const maxDx = localX > CHUNK_SIZE - pad ? 1 : 0;
      const minDy = localY < pad ? -1 : 0;
      const maxDy = localY > CHUNK_SIZE - pad ? 1 : 0;

      for (let dy = minDy; dy <= maxDy; dy++) {
        for (let dx = minDx; dx <= maxDx; dx++) {
          const props = this._getChunkProps(cx + dx, cy + dy, biome);
          for (let j = 0; j < props.length; j++) {
            const prop = props[j];
            if (prop.colKind !== 'water' || !prop.colRx) continue;
            const nx = (x - prop.x) / (prop.colRx + radius);
            const ny = (y - (prop.y + prop.colOy)) / (prop.colRy + radius);
            if (nx * nx + ny * ny < 1) return true;
          }
        }
      }
      return false;
    }

    _findClearGroundPoint(x, y, radius) {
      const r = this.run;
      const rad = radius || 22;
      const pt = { x, y };
      this._resolveTerrainCollisions(pt, rad, { allowWater: false });

      const vfx = getVFX();
      if (!r || !vfx || typeof vfx.evalBiomeArchitecture !== 'function') return pt;
      const biome = (r.stage && r.stage.biomeStyle) || 'meadow';

      const waterCheckR = Math.min(rad * 0.45, 8);
      const isCenterValid = (px, py) =>
        vfx.evalBiomeArchitecture(px, py, biome).walkable && !this._isOverWater(px, py, waterCheckR);

      // 1) Odsunięcie od krawędzi przepaści/rzeki/muru tak, by obiekt o promieniu `rad` nie wisiał nad pustką
      const insetR = Math.min(rad, 58);
      if (insetR >= 10 && isCenterValid(pt.x, pt.y)) {
        const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (let iter = 0; iter < 3; iter++) {
          let sumPx = 0, sumPy = 0, badCnt = 0;
          for (let d = 0; d < 4; d++) {
            const pa = vfx.evalBiomeArchitecture(pt.x + dirs[d][0] * insetR, pt.y + dirs[d][1] * insetR, biome);
            if (!pa.walkable && (pa.pushX !== 0 || pa.pushY !== 0)) {
              sumPx += pa.pushX;
              sumPy += pa.pushY;
              badCnt++;
            }
          }
          if (badCnt === 0) break;
          const cand = { x: pt.x + sumPx / badCnt, y: pt.y + sumPy / badCnt };
          this._resolveTerrainCollisions(cand, rad, { allowWater: false });
          if (isCenterValid(cand.x, cand.y)) {
            pt.x = cand.x;
            pt.y = cand.y;
          } else {
            break;
          }
        }
      }

      // 2) Twarda gwarancja: jeśli punkt nadal jest poza gruntem lub w wodzie (ciasny klin przy rekwizycie), szukaj po spirali
      if (!isCenterValid(pt.x, pt.y)) {
        const rings = [34, 72, 118, 170];
        let found = false;
        for (let ri = 0; ri < rings.length && !found; ri++) {
          const dist = rings[ri];
          for (let k = 0; k < 8; k++) {
            const a = (k / 8) * TAU;
            const cand = { x: pt.x + Math.cos(a) * dist, y: pt.y + Math.sin(a) * dist };
            this._resolveTerrainCollisions(cand, rad, { allowWater: false });
            if (isCenterValid(cand.x, cand.y)) {
              pt.x = cand.x;
              pt.y = cand.y;
              found = true;
              break;
            }
          }
        }
        if (!found && r.player) {
          for (let s = 1; s <= 6; s++) {
            const f = s / 6;
            const cx = lerp(pt.x, r.player.x, f);
            const cy = lerp(pt.y, r.player.y, f);
            if (isCenterValid(cx, cy)) {
              pt.x = cx;
              pt.y = cy;
              break;
            }
          }
        }
      }

      return pt;
    }

    _countBarrierSteps(x1, y1, x2, y2, steps) {
      const r = this.run;
      const vfx = getVFX();
      if (!r || !vfx || typeof vfx.evalBiomeArchitecture !== 'function') return 0;
      const biome = (r.stage && r.stage.biomeStyle) || 'meadow';
      const n = steps || 10;
      let blocked = 0;
      for (let i = 1; i <= n; i++) {
        const f = i / (n + 1);
        if (!vfx.evalBiomeArchitecture(x1 + (x2 - x1) * f, y1 + (y2 - y1) * f, biome).walkable) {
          blocked++;
        }
      }
      return blocked;
    }

    _findReachableGroundPoint(originX, originY, distMin, distMax, radius, preferredAng) {
      const r = this.run;
      const vfx = getVFX();
      const rad = radius || 24;
      const baseAng = Number.isFinite(preferredAng) ? preferredAng : Math.random() * TAU;
      if (!r || !vfx || typeof vfx.evalBiomeArchitecture !== 'function') {
        const d = randRange(distMin, distMax);
        return this._findClearGroundPoint(originX + Math.cos(baseAng) * d, originY + Math.sin(baseAng) * d, rad);
      }
      const biome = (r.stage && r.stage.biomeStyle) || 'meadow';
      const checkR = Math.min(rad, 56);
      const minAcceptD = Math.max(80, distMin * 0.52);

      let bestPt = null;
      let bestScore = Infinity;
      const attempts = 12;
      for (let i = 0; i < attempts; i++) {
        const ang = baseAng + (i / attempts) * TAU + (i > 0 ? randRange(-0.12, 0.12) : 0);
        const dist = randRange(distMin, distMax);
        const pt = this._findClearGroundPoint(originX + Math.cos(ang) * dist, originY + Math.sin(ang) * dist, rad);
        const actualD = Math.hypot(pt.x - originX, pt.y - originY);
        const barriers = this._countBarrierSteps(originX, originY, pt.x, pt.y, 10);
        let overhang = 0;
        if (checkR >= 12) {
          if (!vfx.evalBiomeArchitecture(pt.x + checkR, pt.y, biome).walkable) overhang++;
          if (!vfx.evalBiomeArchitecture(pt.x - checkR, pt.y, biome).walkable) overhang++;
          if (!vfx.evalBiomeArchitecture(pt.x, pt.y + checkR, biome).walkable) overhang++;
          if (!vfx.evalBiomeArchitecture(pt.x, pt.y - checkR, biome).walkable) overhang++;
        }
        const tooClosePen = actualD < minAcceptD ? (minAcceptD - actualD) * 0.25 : 0;
        const score = barriers * 12 + overhang * 3 + tooClosePen;
        if (score < bestScore) {
          bestScore = score;
          bestPt = pt;
        }
        if (barriers === 0 && overhang === 0 && actualD >= minAcceptD) {
          return pt;
        }
      }
      return bestPt || this._findClearGroundPoint(originX + Math.cos(baseAng) * distMin, originY + Math.sin(baseAng) * distMin, rad);
    }

    _snapTowardPlayerGround(x, y, radius) {
      const r = this.run;
      const rad = radius || 24;
      const vfx = getVFX();
      if (!r || !r.player || !vfx || typeof vfx.evalBiomeArchitecture !== 'function') {
        return this._findClearGroundPoint(x, y, rad);
      }
      const biome = (r.stage && r.stage.biomeStyle) || 'meadow';
      const pl = r.player;
      const direct = this._findClearGroundPoint(x, y, rad);
      if (this._countBarrierSteps(pl.x, pl.y, direct.x, direct.y, 8) === 0) {
        return direct;
      }
      // Jeśli obiekt (np. skrzynia po latającym bossie) spadłby za przepaścią/rzeką, przyciągnij go na brzeg po stronie gracza
      for (let s = 1; s <= 10; s++) {
        const f = s / 10;
        const cx = lerp(x, pl.x, f);
        const cy = lerp(y, pl.y, f);
        if (vfx.evalBiomeArchitecture(cx, cy, biome).walkable && !this._isOverWater(cx, cy, 8)) {
          const pt = this._findClearGroundPoint(cx, cy, rad);
          if (this._countBarrierSteps(pl.x, pl.y, pt.x, pt.y, 8) === 0) {
            return pt;
          }
        }
      }
      return direct;
    }

    _resolveSafeOffscreenGroundPoint(x, y, radius, isFlying, allowNear) {
      const r = this.run;
      const rad = radius || 18;
      if (!r || !r.player || allowNear) {
        return isFlying ? { x, y } : this._findClearGroundPoint(x, y, rad);
      }
      const pl = r.player;
      const vw = this.viewW || 1280;
      const vh = this.viewH || 720;
      const isPortrait = vh > vw * 1.12;
      const minSafe = isPortrait
        ? (r.elapsed < 22 ? 235 : 195)
        : (r.elapsed < 35 ? 320 : 245);

      const isSafe = (px, py) => {
        const dd = Math.hypot(px - pl.x, py - pl.y);
        if (dd < minSafe) return false;
        return !this._isInCombatView(px, py, 6);
      };

      // 1) Najpierw szukaj czystego gruntu, dopiero POTEM sprawdzaj minSafe i krawędź ekranu (koniec z pop-inem na mostach!)
      let pt = isFlying ? { x, y } : this._findClearGroundPoint(x, y, rad);
      if (isSafe(pt.x, pt.y)) return pt;

      // 2) Jeśli snap przyciągnął punkt na most/brzeg WEWNĄTRZ ekranu lub za blisko gracza — sprawdź inne kąty wokół ekranu
      const baseAng = Math.atan2(y - pl.y, x - pl.x);
      let bestPt = pt;
      let bestDist = Math.hypot(pt.x - pl.x, pt.y - pl.y);
      const offsets = [0.42, -0.42, 0.85, -0.85, 1.3, -1.3, 1.75, -1.75, 2.2, -2.2, 2.65, -2.65, Math.PI];
      const pMin = isPortrait ? 24 : 42;
      const pMax = isPortrait ? 64 : 104;

      for (let i = 0; i < offsets.length; i++) {
        const sp = this._getViewportSpawnPoint(baseAng + offsets[i], pMin, pMax);
        const cand = isFlying ? sp : this._findClearGroundPoint(sp.x, sp.y, rad);
        if (isSafe(cand.x, cand.y)) return cand;
        const cd = Math.hypot(cand.x - pl.x, cand.y - pl.y);
        if (cd > bestDist) {
          bestDist = cd;
          bestPt = cand;
        }
      }

      // 3) Awaryjnie sprawdź szerszy pierścień (sąsiednia wyspa za końcem mostu)
      for (let i = 0; i < 8; i++) {
        const sp = this._getViewportSpawnPoint(baseAng + (i / 8) * TAU, 135, 230);
        const cand = isFlying ? sp : this._findClearGroundPoint(sp.x, sp.y, rad);
        if (isSafe(cand.x, cand.y)) return cand;
        const cd = Math.hypot(cand.x - pl.x, cand.y - pl.y);
        if (cd > bestDist) {
          bestDist = cd;
          bestPt = cand;
        }
      }

      return bestPt;
    }

    _updateEnemyProjectiles(dt) {
      const r = this.run;
      const pl = r.player;

      // Wielki Czar Liska Mroźnego: Zatrzymanie Czasu zamraża wrogie pociski w powietrzu!
      if (r.ult && r.ult.active && r.fox.id === 'bear') {
        return;
      }

      for (let i = r.enemyProjectiles.length - 1; i >= 0; i--) {
        if (i >= r.enemyProjectiles.length) { i = r.enemyProjectiles.length; continue; }
        const p = r.enemyProjectiles[i];
        if (!p) continue;
        p.life -= dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;

        // Osłony terenowe (Terrain Cover): wysokie solidne rekwizyty blokują pociski wrogów/bossów!
        const coverProp = this._checkTerrainCoverHit(p.x, p.y, p.r);
        if (coverProp) {
          r.enemyProjectiles.splice(i, 1);
          if (!this.headless) {
            coverProp.coverFlash = 1.0;
            if (!r.flashingProps.includes(coverProp)) {
              r.flashingProps.push(coverProp);
            }
            if (TALL_TREE_TYPES.has(coverProp.type)) {
              this._shakeTreeProp(coverProp, p.vx >= 0 ? 1 : -1);
            }
            if (r.coverSparks.length >= 24) r.coverSparks.shift();
            r.coverSparks.push({ x: p.x, y: p.y, t: 0, dur: 0.34 });
          }
          this._audioPan(p.x);
          this._audio('projectileBlock');
          continue;
        }

        const hitR = p.r + pl.radius - 3;
        if (distSq(p.x, p.y, pl.x, pl.y) <= hitR * hitR) {
          r.enemyProjectiles.splice(i, 1);
          this._damagePlayer(p.dmg, p.sourceName);
          if (this.modeState !== 'playing' || r.enemyProjectiles.length === 0) break;
          continue;
        }
        if (p.life <= 0) r.enemyProjectiles.splice(i, 1);
      }
    }

    /* ------------------------------------------------------------------------
       9. ZNAJDŹKI, KRYSZTAŁKI XP, SKRZYNIE I CZĄSTECZKI
    ------------------------------------------------------------------------ */

    _spawnPickup(type, x, y, value, tier) {
      const r = this.run;
      // Inteligentne łączenie bliskich kryształków XP (płynne 60 FPS na telefonie i czystsza plansza!)
      if (type === 'xp' && r.pickups.length >= 42) {
        let best = null;
        let bestD2 = 165 * 165;
        for (let i = r.pickups.length - 1; i >= 0; i--) {
          const pk = r.pickups[i];
          if (pk.type !== 'xp' || pk.magnetized) continue;
          const d2 = distSq(pk.x, pk.y, x, y);
          if (d2 < bestD2) {
            bestD2 = d2;
            best = pk;
            if (d2 < 40 * 40) break;
          }
        }
        if (best) {
          best.value += value;
          best.tier = best.value >= 12 ? 2 : best.value >= 4 ? 1 : 0;
          best.life = Math.max(best.life, 60);
          return;
        }
      }
      if (r.pickups.length >= MAX_PICKUPS) {
        // Połącz najstarszy XP zamiast porzucać wartość
        if (type === 'xp') {
          const firstXp = r.pickups.find((p) => p.type === 'xp');
          if (firstXp) {
            firstXp.value += value;
            firstXp.tier = firstXp.value >= 12 ? 2 : firstXp.value >= 4 ? 1 : 0;
            return;
          }
        }
        return;
      }
      const pt = this._findClearGroundPoint(x, y, 14);
      r.pickups.push({
        type,
        x: pt.x,
        y: pt.y,
        value,
        tier: tier || 0,
        magnetized: false,
        life: 60
      });
    }

    _updatePickupsAndChests(dt) {
      const r = this.run;
      const pl = r.player;
      const pullR2 = r.stats.pickupRadius * r.stats.pickupRadius;
      const pickups = r.pickups;

      for (let i = pickups.length - 1; i >= 0; i--) {
        const pk = pickups[i];
        pk.life -= dt;
        const d2 = distSq(pk.x, pk.y, pl.x, pl.y);

        if (d2 <= pullR2) {
          pk.magnetized = true;
        }
        if (pk.magnetized) {
          const d = Math.sqrt(d2) || 1;
          const spd = 490 + (1 - clamp(d / 320, 0, 1)) * 220;
          pk.x += ((pl.x - pk.x) / d) * spd * dt;
          pk.y += ((pl.y - pk.y) / d) * spd * dt;
        }

        if (d2 <= 26 * 26) {
          if (pk.type === 'xp') {
            this._gainXp(pk.value);
            this._audio('xp');
          } else if (pk.type === 'berry' && pl.hp >= pl.maxHp) {
            r.stardustInRun += 1;
            this._addFloatText(pl.x, pl.y - 30, '+1 ✨', '#ffe066', 1.0);
            this._audio('xp');
          } else if (pk.type === 'berry') {
            const heal = this._healPlayer(pl.maxHp * 0.25);
            this._addFloatText(pl.x, pl.y - 32, `+${heal} HP`, '#78f5ad', 1.1);
            this._audio('heal');
          } else if (pk.type === 'magnet') {
            for (let j = 0; j < pickups.length; j++) {
              const other = pickups[j];
              if (other.type === 'xp' || other.type === 'stardust') other.magnetized = true;
            }
            this._addFloatText(pl.x, pl.y - 34, _tr('MAGNES!', 'MAGNET!'), '#8ce8ff', 1.2);
            this._audio('magnet');
          } else if (pk.type === 'stardust') {
            r.stardustInRun += pk.value;
            this._addFloatText(pl.x, pl.y - 30, `+${pk.value} ✨`, '#ffe066', 1.05);
            this._audio('xp');
          }
          pickups[i] = pickups[pickups.length - 1];
          pickups.pop();
          continue;
        }

        if (pk.life <= 0) {
          pickups[i] = pickups[pickups.length - 1];
          pickups.pop();
        }
      }

      // 120Hz Bezstratne scalanie kryształków XP w większe klejnoty (0 utraty XP, 3-5x mniej obiektów w tłumie!)
      if (pickups.length > 75) {
        r._xpMergeCd = (r._xpMergeCd || 0) - dt;
        if (r._xpMergeCd <= 0) {
          r._xpMergeCd = 0.25;
          const mergeR2 = 64 * 64;
          for (let i = pickups.length - 1; i >= 1 && pickups.length > 65; i--) {
            const a = pickups[i];
            if (a.type !== 'xp' || a.magnetized || a.tier >= 2) continue;
            const scanStart = Math.max(0, i - 28);
            for (let j = i - 1; j >= scanStart; j--) {
              const b = pickups[j];
              if (b.type !== 'xp' || b.magnetized) continue;
              if (distSq(a.x, a.y, b.x, b.y) <= mergeR2) {
                b.value += a.value;
                b.life = Math.max(b.life, a.life);
                if (b.value >= 35) b.tier = 2;
                else if (b.value >= 12) b.tier = Math.max(b.tier, 1);
                pickups[i] = pickups[pickups.length - 1];
                pickups.pop();
                break;
              }
            }
          }
        }
      }

      // Skrzynie Skarbów na polanie
      for (let i = r.chests.length - 1; i >= 0; i--) {
        const ch = r.chests[i];
        if (distSq(ch.x, ch.y, pl.x, pl.y) <= 44 * 44) {
          r.chests.splice(i, 1);
          this._openTreasureChest(ch);
          break;
        }
      }
    }

    _gainXp(rawVal) {
      const r = this.run;
      const pl = r.player;
      pl.xp += rawVal * r.stats.xpMult;
      while (pl.xp >= pl.xpNeed) {
        pl.xp -= pl.xpNeed;
        pl.level++;
        const latePenalty = pl.level > 10 ? Math.pow(pl.level - 10, 1.95) * 6.5 : 0;
        const lbTotal = (r.runBonuses && r.runBonuses.limitBreakTotal) || 0;
        const lbCostMult = 1 + lbTotal * 0.25;
        pl.xpNeed = Math.round((20 + pl.level * 15 + Math.pow(pl.level, 1.72) * 4.2 + latePenalty) * lbCostMult);
        r.pendingLevelUps++;
        r.score += 120 * pl.level;
        this._spawnBurst(pl.x, pl.y, '#ffe878', 22, 200);
      }
    }

    _addShake(dur, mag) {
      if (this.headless || !this.run) return;
      if (isReducedFx()) return;
      const ms = this._getMetaStore();
      if (ms && ms.getState().settings.screenShake === false) return;
      this.run.shakeTime = Math.max(this.run.shakeTime, dur);
      this.run.shakeMag = Math.max(this.run.shakeMag, mag);
    }

    _spawnBurst(x, y, color, count, speed) {
      if (this.headless) return;
      const r = this.run;
      if (!r) return;
      const parts = r.particles;
      for (let i = 0; i < count; i++) {
        const a = Math.random() * TAU;
        const sp = randRange(speed * 0.25, speed);
        if (parts.length >= MAX_PARTICLES) {
          // O(1) recycle instead of O(n) shift!
          const idx = (r._partRing = ((r._partRing || 0) + 1) % MAX_PARTICLES);
          const p = parts[idx];
          p.x = x; p.y = y;
          p.vx = Math.cos(a) * sp; p.vy = Math.sin(a) * sp;
          p.size = randRange(2.2, 5.2); p.color = color;
          p.life = randRange(0.24, 0.55); p.maxLife = 0.55;
        } else {
          parts.push({
            x, y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            size: randRange(2.2, 5.2),
            color,
            life: randRange(0.24, 0.55),
            maxLife: 0.55
          });
        }
      }
    }

    _addFloatText(x, y, text, color, scale) {
      if (this.headless) return;
      const r = this.run;
      if (!r) return;
      const fts = r.floatTexts;
      if (fts.length >= MAX_FLOAT_TEXTS) {
        const idx = (r._ftRing = ((r._ftRing || 0) + 1) % MAX_FLOAT_TEXTS);
        const ft = fts[idx];
        ft.x = x; ft.y = y; ft.vy = -44;
        ft.text = text; ft.color = color || '#ffffff'; ft.scale = scale || 1;
        ft.life = 0.72; ft.maxLife = 0.72;
      } else {
        fts.push({
          x, y, vy: -44, text,
          color: color || '#ffffff',
          scale: scale || 1,
          life: 0.72, maxLife: 0.72
        });
      }
    }

    _updateParticlesAndText(dt) {
      if (this.headless) return;
      const r = this.run;
      const dampP = Math.pow(0.08, dt);
      const dampNote = Math.pow(0.45, dt);
      const dampT = Math.pow(0.25, dt);
      const parts = r.particles;
      for (let i = parts.length - 1; i >= 0; i--) {
        const pt = parts[i];
        pt.life -= dt;
        if (pt.life <= 0) {
          parts[i] = parts[parts.length - 1];
          parts.pop();
          continue;
        }
        if (pt.kind === 'note') {
          pt.x += (pt.vx + Math.sin(this.time * 5.2 + (pt.phase || 0)) * 22) * dt;
          pt.y += pt.vy * dt;
          pt.vx *= dampNote;
          pt.vy = pt.vy * dampNote - 16 * dt;
        } else if (pt.kind === 'dust_puff') {
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.vx *= dampNote;
          pt.vy = pt.vy * dampNote - 8 * dt;
        } else if (pt.kind === 'claw_chip' || pt.kind === 'shell_chip' || pt.kind === 'leaf_chip') {
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.vx *= dampNote;
          pt.vy = pt.vy * dampNote + (pt.kind === 'leaf_chip' ? 45 : 210) * dt;
          if (pt.vrot) pt.rot = (pt.rot || 0) + pt.vrot * dt;
        } else {
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.vx *= dampP;
          pt.vy *= dampP;
        }
      }
      const fts = r.floatTexts;
      for (let i = fts.length - 1; i >= 0; i--) {
        const ft = fts[i];
        ft.life -= dt;
        if (ft.life <= 0) {
          fts[i] = fts[fts.length - 1];
          fts.pop();
          continue;
        }
        ft.y += ft.vy * dt;
        ft.vy *= dampT;
      }
      const sparks = r.coverSparks;
      for (let i = sparks.length - 1; i >= 0; i--) {
        const cs = sparks[i];
        cs.t += dt;
        if (cs.t >= cs.dur) {
          sparks[i] = sparks[sparks.length - 1];
          sparks.pop();
        }
      }
      const fprops = r.flashingProps;
      for (let i = fprops.length - 1; i >= 0; i--) {
        const fp = fprops[i];
        fp.coverFlash = Math.max(0, (fp.coverFlash || 0) - dt * 3.8);
        if (fp.coverFlash <= 0) {
          fprops[i] = fprops[fprops.length - 1];
          fprops.pop();
        }
      }
    }

    /* ------------------------------------------------------------------------
       10. ZAKOŃCZENIE WYPRAWY I META-PROGRESJA
    ------------------------------------------------------------------------ */

    _recordMetaProgress(victory) {
      const data = getData();
      const ms = this._getMetaStore();
      const r = this.run;
      if (!data || !ms || !r) return { stardustEarned: 0, metaResult: null };

      const snap = r.recordedSnapshot;
      const isEndlessContinuation = Boolean(snap);
      const totalDurationSec = Math.round(r.elapsed);
      const prevDurationSec = snap ? Math.round(snap.elapsed || 0) : 0;
      const deltaDurationSec = isEndlessContinuation
        ? Math.max(0, totalDurationSec - prevDurationSec)
        : totalDurationSec;

      const deltaKillsByType = {};
      let deltaKills = 0;
      for (const [k, v] of Object.entries(r.killsByType)) {
        const prev = snap ? (snap.killsByType[k] || 0) : 0;
        const diff = Math.max(0, v - prev);
        if (diff > 0) {
          deltaKillsByType[k] = diff;
          deltaKills += diff;
        }
      }
      const prevKills = snap ? (snap.kills || 0) : 0;
      const deltaBossKills = snap ? Math.max(0, r.bossesDefeated.length - (snap.bossesDefeated || 0)) : r.bossesDefeated.length;
      const deltaDirectDust = Math.max(0, Math.round(r.stardustInRun - (snap ? snap.stardustInRun : 0)));
      const deltaShrines = Math.max(0, r.shrinesCleared - (snap ? snap.shrinesCleared : 0));
      const deltaMerchant = Math.max(0, r.merchantPurchases - (snap ? snap.merchantPurchases : 0));
      const deltaPacts = Math.max(0, r.pactsAccepted - (snap ? snap.pactsAccepted : 0));
      const deltaUlts = Math.max(0, r.ultimatesUsed - (snap ? snap.ultimatesUsed : 0));
      const deltaChests = Math.max(0, (r.chestsOpened || 0) - (snap ? (snap.chestsOpened || 0) : 0));

      const payload = {
        runUid: r.runUid || null,
        isEndlessContinuation,
        stageId: r.stage.id,
        foxId: r.fox.id,
        modeId: r.mode.id,
        victory: !isEndlessContinuation && Boolean(victory),
        durationSec: deltaDurationSec,
        prevDurationSec,
        totalDurationSec,
        deltaDurationSec,
        level: r.player.level,
        score: Math.round(r.score),
        kills: snap ? deltaKills : r.kills,
        prevKills,
        totalKills: r.kills,
        killsByType: deltaKillsByType,
        bossKills: deltaBossKills,
        totalBossKills: r.bossesDefeated.length,
        evolutions: r.evolutionIds.slice(),
        synergies: r.activeSynergyIds ? Array.from(r.activeSynergyIds) : [],
        endlessExtraSec: r.endless ? Math.max(0, Math.round(r.elapsed - r.targetDuration)) : 0,
        stardustCollected: deltaDirectDust,
        bonusStardustMult: r.stats ? r.stats.stardustPassiveMult : 1.0,
        shrinesCleared: deltaShrines,
        darkMoonIds: r.darkMoonIds.slice(),
        darkMoonLevel: r.darkMoon.level,
        darkMoonMult: r.darkMoon.stardustMult,
        dailyDateKey: r.dailyChallenge ? r.dailyChallenge.dateKey : null,
        merchantPurchases: deltaMerchant,
        pactsAccepted: deltaPacts,
        ultimatesUsed: deltaUlts,
        chestsOpened: deltaChests,
        maxCombo: r.maxCombo || 0
      };

      const metaResult = ms.recordRunEnd(payload);
      r.recordedSnapshot = {
        runUid: r.runUid || null,
        elapsed: totalDurationSec,
        kills: r.kills,
        killsByType: { ...r.killsByType },
        stardustInRun: r.stardustInRun,
        shrinesCleared: r.shrinesCleared,
        bossesDefeated: r.bossesDefeated.length,
        merchantPurchases: r.merchantPurchases,
        pactsAccepted: r.pactsAccepted,
        ultimatesUsed: r.ultimatesUsed,
        chestsOpened: r.chestsOpened || 0,
        stardustAwarded: (snap ? (snap.stardustAwarded || 0) : 0) + (metaResult ? (metaResult.stardustEarned || 0) : 0),
        victory: Boolean(victory || (snap && snap.victory))
      };
      if (victory) r.victoryRecorded = true;
      return { stardustEarned: metaResult.stardustEarned, metaResult };
    }

    _buildWeaponStats() {
      const data = getData();
      const r = this.run;
      if (!r) return [];
      const elapsed = Math.max(1, r.elapsed);
      const ids = new Set([
        ...Object.keys(r.weaponDamageMap),
        ...Object.keys(r.weaponKillsMap)
      ]);
      // Uwzględnij też posiadane bronie (jeśli jeszcze nie zdążyły zadać dmg)
      for (const wId of r.weaponOrder) {
        const evoId = r.evolutions[wId];
        ids.add(evoId || wId);
      }

      const list = [];
      for (const id of ids) {
        const damage = Math.round(r.weaponDamageMap[id] || 0);
        const kills = r.weaponKillsMap[id] || 0;
        let name = id;
        let icon = '✨';
        let iconSrc = null;
        let color = '#ffe066';
        let evolved = false;
        let category = 'weapon';

        if (data && data.EVOLUTIONS && data.EVOLUTIONS[id]) {
          const ev = data.EVOLUTIONS[id];
          name = ev.name;
          icon = ev.icon;
          iconSrc = ev.iconSrc || null;
          color = ev.color;
          evolved = true;
          category = 'weapon';
        } else if (data && data.WEAPONS && data.WEAPONS[id]) {
          const w = data.WEAPONS[id];
          name = w.name;
          icon = w.icon;
          iconSrc = w.iconSrc || null;
          color = w.color;
          evolved = false;
          category = 'weapon';
        } else if (data && data.SYNERGIES_BY_ID && data.SYNERGIES_BY_ID[id]) {
          const syn = data.SYNERGIES_BY_ID[id];
          name = _tr('Synergia: {name}', 'Synergy: {name}', { name: syn.name });
          icon = syn.icon || '✨';
          color = syn.color || '#ffe066';
          evolved = false;
          category = 'synergy';
        } else if (id === 'ultimate') {
          const uDef = r.ult && r.ult.def;
          name = uDef ? _tr('Wielki Czar: {name}', 'Grand Spell: {name}', { name: uDef.name }) : _tr('Wielki Czar', 'Grand Spell');
          icon = uDef ? uDef.icon : '🌟';
          iconSrc = r.foxImgSrc || (r.fox && r.fox.imgSrc) || null;
          color = uDef ? uDef.color : '#ffe484';
          evolved = true;
          category = 'special';
        } else if (id === 'moon_clone') {
          name = _tr('Klon Gwiezdny', 'Starlight Clone');
          icon = '🌙';
          iconSrc = r.foxImgSrc || (r.fox && r.fox.imgSrc) || null;
          color = '#b7c9ff';
          category = 'special';
        } else if (id === 'phoenix') {
          name = _tr('Ogień Feniksa', 'Phoenix Fire');
          icon = '🔥';
          color = '#ff8c42';
          category = 'special';
        } else if (id === 'dot') {
          name = _tr('Podpalenie / Krwawienie', 'Burn / Bleed');
          icon = '🔥';
          color = '#ff7b3b';
          category = 'special';
        }

        if (damage > 0 || kills > 0 || r.weaponOrder.includes(id)) {
          list.push({
            id,
            name,
            icon,
            iconSrc,
            color,
            evolved,
            category,
            damage,
            dps: +(damage / elapsed).toFixed(1),
            kills
          });
        }
      }

      list.sort((a, b) => b.damage - a.damage);
      return list;
    }

    _finishRun(victory) {
      const r = this.run;
      if (!r) return;
      r.victory = r.victory || Boolean(victory);
      this.modeState = victory ? 'victory' : 'gameover';
      this.clearSavedSession();
      this._resetPointer();
      this.keys = Object.create(null);

      if (victory) {
        this._audio('victory');
      } else if (!(r.dyingAnim && r.dyingAnim.audioPlayed)) {
        this._audio('gameOver');
      }

      const { stardustEarned, metaResult } = this._recordMetaProgress(victory);

      const summary = {
        victory: Boolean(victory),
        endlessReached: Boolean(r.endless),
        score: Math.round(r.score),
        kills: r.kills,
        elapsed: Math.round(r.elapsed),
        level: r.player.level,
        stageId: r.stage.id,
        stageName: r.stage.name,
        foxId: r.fox.id,
        foxName: r.fox.name,
        modeId: r.mode.id,
        modeName: r.mode.name,
        bossesDefeated: r.bossesDefeated.slice(),
        evolutionsUnlocked: r.evolutionIds.slice(),
        stardustEarned,
        stardustInRun: Math.round(r.stardustInRun),
        bonusStardustMult: r.stats ? r.stats.stardustPassiveMult : 1.0,
        stardustBreakdown: metaResult ? (metaResult.stardustBreakdown || null) : null,
        weaponStats: this._buildWeaponStats(),
        darkMoonLevel: r.darkMoon.level,
        darkMoonIds: r.darkMoonIds.slice(),
        darkMoonBonusPct: r.darkMoon.stardustBonusPct,
        dailyChallenge: r.dailyChallenge ? { ...r.dailyChallenge } : null,
        dailyBonusStardust: metaResult ? (metaResult.dailyBonusStardust || 0) : 0,
        causeOfDeath: r.causeOfDeath,
        ultimatesUsed: r.ultimatesUsed,
        merchantPurchases: r.merchantPurchases,
        pactsAccepted: r.pactsAccepted,
        newlyUnlockedWeapons: Array.from(new Set([
          ...(r.newlyUnlockedWeaponsInRun || []),
          ...((metaResult && metaResult.newlyUnlockedWeapons) || [])
        ])),
        metaResult
      };

      this._pushHudUpdate(true);
      this._emit('onRunEnd', summary);
    }

    /* ------------------------------------------------------------------------
       11. SERIALIZACJA HUD, RADAR I STAN HEADLESS (BOT AI)
    ------------------------------------------------------------------------ */

    _serializeWeapons() {
      const data = getData();
      const r = this.run;
      return r.weaponOrder.map((wId) => {
        const w = data.WEAPONS[wId];
        const evoId = r.evolutions[wId] || null;
        const evo = evoId ? data.EVOLUTIONS[evoId] : null;
        return {
          id: wId,
          name: evo ? evo.name : (w ? w.name : wId),
          icon: evo ? evo.icon : (w ? w.icon : '✨'),
          iconSrc: evo ? (evo.iconSrc || null) : (w ? (w.iconSrc || null) : null),
          level: r.weapons[wId] || 1,
          evolved: Boolean(evo),
          evoId,
          evoName: evo ? evo.name : null,
          color: evo ? evo.color : (w ? w.color : '#ffe066')
        };
      });
    }

    _serializePassives() {
      const data = getData();
      const r = this.run;
      return r.passiveOrder.map((pId) => {
        const p = data.PASSIVES[pId];
        return {
          id: pId,
          name: p ? p.name : pId,
          icon: p ? p.icon : '🔮',
          level: r.passives[pId] || 1,
          color: p ? p.color : '#9ee8ff'
        };
      });
    }

    _buildRadar() {
      const r = this.run;
      const pl = r.player;
      const range = 1200;
      const range2 = range * range;
      const blips = [];

      if (r.activeBoss && r.activeBoss.hp > 0) {
        blips.push({ type: 'boss', x: Math.round(r.activeBoss.x), y: Math.round(r.activeBoss.y), color: '#ff5268' });
      }
      if (r.shrine) {
        blips.push({ type: 'shrine', x: Math.round(r.shrine.x), y: Math.round(r.shrine.y), color: '#64f0ff' });
      }
      if (r.merchant) {
        blips.push({ type: 'merchant', x: Math.round(r.merchant.x), y: Math.round(r.merchant.y), color: '#58f29c', label: 'B' });
      }
      if (r.pactAltar) {
        blips.push({ type: 'pact', x: Math.round(r.pactAltar.x), y: Math.round(r.pactAltar.y), color: '#c084fc' });
      }
      for (let i = 0; i < r.chests.length; i++) {
        const ch = r.chests[i];
        blips.push({ type: 'chest', x: Math.round(ch.x), y: Math.round(ch.y), color: '#ffd95e' });
      }
      for (let i = 0; i < r.enemies.length; i++) {
        const e = r.enemies[i];
        if (e.hp <= 0 || e.isBoss) continue;
        if (e.id === 'scarab' || e.isElite) {
          if (distSq(pl.x, pl.y, e.x, e.y) <= range2 * 1.4) {
            blips.push({
              type: e.isElite ? 'elite' : 'scarab',
              x: Math.round(e.x),
              y: Math.round(e.y),
              color: e.isElite ? '#ff8c42' : '#ffe470'
            });
          }
        }
      }
      let pickupCount = 0;
      for (let i = 0; i < r.pickups.length && pickupCount < 12; i++) {
        const pk = r.pickups[i];
        if (pk.type === 'berry' || pk.type === 'magnet') {
          if (distSq(pl.x, pl.y, pk.x, pk.y) <= range2) {
            blips.push({
              type: pk.type,
              x: Math.round(pk.x),
              y: Math.round(pk.y),
              color: pk.type === 'berry' ? '#6ef59a' : '#7ce8ff'
            });
            pickupCount++;
          }
        }
      }

      return {
        playerX: Math.round(pl.x),
        playerY: Math.round(pl.y),
        range,
        biome: r.stage ? (r.stage.biomeStyle || 'meadow') : 'meadow',
        blips
      };
    }

    _pushHudUpdate() {
      const r = this.run;
      if (!r) return;
      if (this.headless && (!this.callbacks || typeof this.callbacks.onHudUpdate !== 'function')) return;
      const pl = r.player;

      let bossObj = null;
      if (r.activeBoss && r.activeBoss.hp > 0) {
        const b = r.activeBoss;
        bossObj = {
          id: b.id,
          name: b.def.name,
          subtitle: b.def.title,
          asset: b.def.asset,
          imgSrc: b.def.imgSrc,
          hp: Math.max(0, Math.round(b.hp)),
          maxHp: b.maxHp,
          phase: b.phase
        };
      }

      let shrineObj = null;
      if (r.shrine) {
        const dx = r.shrine.x - pl.x;
        const dy = r.shrine.y - pl.y;
        shrineObj = {
          active: r.shrine.playerInside,
          progress: +r.shrine.progress.toFixed(3),
          dist: Math.round(Math.hypot(dx, dy)),
          angle: Math.atan2(dy, dx)
        };
      }

      const u = r.ult;
      const ultObj = {
        id: u.def.id,
        foxId: r.fox.id,
        name: u.def.name,
        icon: u.def.icon,
        imgSrc: r.foxImgSrc || r.fox.imgSrc,
        color: u.def.color,
        charge: Math.round(u.charge),
        maxCharge: u.maxCharge,
        pct: u.active ? Math.round(clamp(u.activeTimeLeft / Math.max(0.1, u.activeDuration), 0, 1) * 100) : Math.round(clamp(u.charge / Math.max(1, u.maxCharge), 0, 1) * 100),
        ready: u.ready,
        active: u.active,
        activeTimeLeft: +u.activeTimeLeft.toFixed(1)
      };

      this._emit('onHudUpdate', {
        hp: Math.max(0, Math.round(pl.hp)),
        maxHp: pl.maxHp,
        xp: Math.floor(pl.xp),
        xpNeed: pl.xpNeed,
        level: pl.level,
        score: Math.round(r.score),
        kills: r.kills,
        combo: r.combo || 0,
        comboTimer: +(r.comboTimer || 0).toFixed(2),
        maxCombo: r.maxCombo || 0,
        bossRush: r.bossRush ? { index: r.bossRush.index, total: r.bossRush.total, defeated: r.bossesDefeated.length } : null,
        elapsed: r.elapsed,
        targetDuration: r.targetDuration,
        endless: r.endless,
        phaseLabel: this._getPhaseLabel(),
        stage: r.stage,
        fox: r.fox,
        foxSkinId: r.foxSkinId || null,
        foxImgSrc: r.foxImgSrc || r.fox.imgSrc,
        mode: r.mode,
        dashCd: +pl.dashCd.toFixed(2),
        dashMaxCd: +pl.dashMaxCd.toFixed(2),
        revivesLeft: pl.revivesLeft,
        stardustInRun: Math.round(r.stardustInRun),
        weapons: this._serializeWeapons(),
        passives: this._serializePassives(),
        activeSynergies: (r.activeSynergies || []).map((s) => ({ id: s.id, name: s.name, icon: s.icon, color: s.color, shortDesc: s.shortDesc })),
        boss: bossObj,
        shrine: shrineObj,
        ult: ultObj,
        radar: this._buildRadar(),
        darkMoonLevel: r.darkMoon.level,
        darkMoonIds: r.darkMoonIds.slice(),
        dailyChallenge: r.dailyChallenge ? {
          dateKey: r.dailyChallenge.dateKey,
          title: r.dailyChallenge.title,
          specialRuleId: r.dailyChallenge.specialRuleId,
          specialRuleName: r.dailyChallenge.specialRuleName,
          specialRuleIcon: r.dailyChallenge.specialRuleIcon
        } : null,
        activeBuffs: r.activeBuffs.map((b) => ({ name: b && b.id ? this._localizeBuffName(b.id, b.name) : b.name, icon: b.icon, timeLeft: +b.timeLeft.toFixed(1) })),
        bannerText: r.bannerText
      });
    }

    getSimState() {
      const r = this.run;
      if (!r) {
        return {
          running: false,
          paused: false,
          gameOver: this.modeState === 'gameover',
          victory: false,
          elapsed: 0,
          targetDuration: 0,
          hp: 0,
          maxHp: 0,
          level: 1,
          kills: 0,
          score: 0,
          stardustInRun: 0,
          player: null,
          enemies: [],
          enemyProjectiles: [],
          pickups: [],
          chests: [],
          shrine: null,
          merchant: null,
          pactAltar: null,
          boss: null,
          pendingLevelUp: null,
          pendingChest: null,
          pendingMerchant: null,
          pendingPact: null,
          weaponStats: [],
          weapons: {},
          passives: {},
          evolutions: [],
          causeOfDeath: null
        };
      }

      const pl = r.player;
      const u = r.ult;
      return {
        running: this.isRunning(),
        modeState: this.modeState,
        paused: this.modeState === 'paused',
        gameOver: this.modeState === 'gameover',
        victory: Boolean(r.victory),
        elapsed: r.elapsed,
        targetDuration: r.targetDuration,
        hp: Math.max(0, Math.round(pl.hp)),
        maxHp: pl.maxHp,
        level: pl.level,
        kills: r.kills,
        score: Math.round(r.score),
        stardustInRun: Math.round(r.stardustInRun),
        player: {
          x: pl.x,
          y: pl.y,
          dashCd: pl.dashCd,
          ultReady: u.ready,
          ultPct: Math.round(clamp(u.charge / Math.max(1, u.maxCharge), 0, 1) * 100),
          ultActive: u.active,
          revivesLeft: pl.revivesLeft
        },
        enemies: r.enemies.map((e) => ({
          id: e.id,
          x: e.x,
          y: e.y,
          hp: e.hp,
          maxHp: e.maxHp,
          radius: e.radius,
          isBoss: e.isBoss,
          isElite: Boolean(e.isElite),
          speed: e.speed
        })),
        enemyProjectiles: r.enemyProjectiles.map((p) => ({
          kind: p.kind,
          x: p.x,
          y: p.y,
          vx: p.vx,
          vy: p.vy,
          r: p.r,
          dmg: p.dmg
        })),
        pickups: r.pickups.map((pk) => ({
          type: pk.type,
          x: pk.x,
          y: pk.y,
          value: pk.value
        })),
        chests: r.chests.map((c) => ({ x: c.x, y: c.y })),
        shrine: r.shrine ? { x: r.shrine.x, y: r.shrine.y, radius: r.shrine.radius, progress: r.shrine.progress } : null,
        merchant: r.merchant ? {
          x: r.merchant.x,
          y: r.merchant.y,
          items: r.merchant.items.map((it) => ({ id: it.id, costType: it.costType, cost: it.cost, hpCostPct: it.hpCostPct || 0, bought: it.bought }))
        } : null,
        pactAltar: r.pactAltar ? {
          x: r.pactAltar.x,
          y: r.pactAltar.y,
          offers: r.pactAltar.offers.map((o) => ({ id: o.id, name: o.name }))
        } : null,
        boss: r.activeBoss && r.activeBoss.hp > 0 ? {
          id: r.activeBoss.id,
          name: r.activeBoss.def.name,
          x: r.activeBoss.x,
          y: r.activeBoss.y,
          hp: r.activeBoss.hp,
          maxHp: r.activeBoss.maxHp,
          phase: r.activeBoss.phase
        } : null,
        pendingLevelUp: this.modeState === 'levelup' && r.currentCards ? { level: pl.level, cards: r.currentCards } : null,
        pendingChest: this.modeState === 'chest' ? r.pendingChest : null,
        pendingMerchant: this.modeState === 'merchant' ? this._buildMerchantPayload() : null,
        pendingPact: this.modeState === 'pact' && r.pactAltar ? { hp: Math.max(0, Math.round(pl.hp)), maxHp: pl.maxHp, offers: r.pactAltar.offers } : null,
        weaponStats: this._buildWeaponStats(),
        weapons: { ...r.weapons },
        passives: { ...r.passives },
        evolutions: r.evolutionIds.slice(),
        causeOfDeath: r.causeOfDeath,
        lastDamageSource: r.lastDamageSource,
        darkMoonLevel: r.darkMoon.level,
        dailyChallenge: r.dailyChallenge ? r.dailyChallenge.dateKey : null,
        ultimatesUsed: r.ultimatesUsed,
        merchantPurchases: r.merchantPurchases,
        pactsAccepted: r.pactsAccepted
      };
    }

    /* ------------------------------------------------------------------------
       12. GENEROWANIE REKWIZYTÓW POLANY W CHUNKACH 440×440 (4 DEDYKOWANE BIOMY)
    ------------------------------------------------------------------------ */

    _getChunkProps(cx, cy, biome) {
      if (this.chunkBiome !== biome) {
        this.chunkCache.clear();
        this.chunkBiome = biome;
      }
      const key = `${cx},${cy}`;
      const cached = this.chunkCache.get(key);
      if (cached) return cached;

      if (this.chunkCache.size > 160) {
        const oldest = this.chunkCache.keys().next().value;
        this.chunkCache.delete(oldest);
      }

      // Dedykowane rekwizyty dla każdego z 5 biomów
      const weights = biome === 'autumn'
        ? [['autumn_tree', 0.28], ['autumn_stump', 0.22], ['autumn_mushrooms', 0.20], ['autumn_shrine', 0.15], ['fern', 0.15]]
        : biome === 'crystal'
          ? [['crystal_cluster', 0.30], ['crystal_stalagmite', 0.26], ['crystal_mushrooms', 0.26], ['crystal_pool', 0.18]]
          : biome === 'frost'
            ? [['frost_pine', 0.30], ['frost_crystal', 0.26], ['frost_lantern', 0.24], ['frost_pond', 0.20]]
            : biome === 'sky'
              ? [['sky_tree', 0.28], ['sky_pillar', 0.26], ['sky_blossoms', 0.28], ['sky_pool', 0.18]]
              : [['fern', 0.24], ['tree', 0.22], ['mushrooms', 0.20], ['lantern_stump', 0.14], ['runestone', 0.11], ['pond', 0.09]];

      const vfx = getVFX();
      const archEval = (vfx && typeof vfx.evalBiomeArchitecture === 'function') ? vfx.evalBiomeArchitecture : null;
      const props = [];
      const hCount = hash2(cx * 13 + 7, cy * 17 - 3);
      const count = 2 + Math.floor(hCount * 3); // 2..4 rekwizyty na chunk 440x440

      for (let i = 0; i < count; i++) {
        const h3 = hash2(cx * 59 + i * 3, cy * 53 + i * 17);
        const h4 = hash2(cx * 71 - i * 13, cy * 67 + i * 5);

        let acc = 0;
        let type = weights[0][0];
        for (const [tName, w] of weights) {
          acc += w;
          if (h3 <= acc) { type = tName; break; }
        }

        const isTallTree = TALL_TREE_TYPES.has(type);
        const scale = isTallTree ? 0.84 + h4 * 0.28 : 0.82 + h4 * 0.30;
        const clearR = (PROP_CLEARANCE[type] || 56) * scale;
        // Margines od krawędzi chunka gwarantuje brak nakładania się dużych stawów/drzew między sąsiednimi chunkami!
        const edgeMargin = Math.min(CHUNK_SIZE * 0.34, Math.max(58, clearR * 0.72));
        const span = Math.max(40, CHUNK_SIZE - edgeMargin * 2);

        // Spróbuj do 8 deterministycznych slotów, aby rekwizyty NIGDY się nie przenikały i nie zasłaniały mostów/dróg/przepaści
        let placed = false;
        let wx = 0;
        let wy = 0;
        let seedVal = 0;
        for (let attempt = 0; attempt < 8; attempt++) {
          const salt = i * 17 + attempt * 37;
          const h1 = hash2(cx * 31 + salt * 19, cy * 29 - salt * 11);
          const h2 = hash2(cx * 47 - salt * 7, cy * 41 + salt * 23);
          const tx = cx * CHUNK_SIZE + edgeMargin + h1 * span;
          const ty = cy * CHUNK_SIZE + edgeMargin + h2 * span;

          // Czysta polanka startowa wokół (0, 0)
          if (Math.abs(cx) <= 1 && Math.abs(cy) <= 1 && distSq(tx, ty, 0, 0) < (175 + clearR) * (175 + clearR)) {
            continue;
          }

          // Rekwizyty mogą stać wyłącznie na solidnym gruncie z dala od rzek, brzegów, mostów, murów, dróg i przepaści!
          if (archEval) {
            const cA = archEval(tx, ty, biome);
            if (cA.kind !== 'ground' || cA.nearBank) continue;
            const cr = Math.max(44, Math.min(86, clearR * 0.78));
            const cd = cr * 0.7071;
            const ok = (ax, ay) => {
              const e = archEval(ax, ay, biome);
              return e.kind === 'ground' && !e.nearBank;
            };
            if (
              !ok(tx + cr, ty) || !ok(tx - cr, ty) ||
              !ok(tx, ty + cr) || !ok(tx, ty - cr) ||
              !ok(tx + cd, ty + cd) || !ok(tx - cd, ty + cd) ||
              !ok(tx + cd, ty - cd) || !ok(tx - cd, ty - cd)
            ) {
              continue;
            }
          }

          let overlaps = false;
          for (let j = 0; j < props.length; j++) {
            const other = props[j];
            const minSep = clearR + other.clearR;
            if (distSq(tx, ty, other.x, other.y) < minSep * minSep) {
              overlaps = true;
              break;
            }
          }
          if (!overlaps) {
            wx = tx;
            wy = ty;
            seedVal = h1 * 100 + h2 * 10;
            placed = true;
            break;
          }
        }
        if (!placed) continue;

        const baseCover = COVER_PROP_RADII[type] || 0;
        const colSpec = PROP_COLLIDERS[type] || null;
        props.push({
          type,
          x: wx,
          y: wy,
          scale,
          clearR,
          seed: seedVal,
          coverRadius: baseCover ? baseCover * scale : 0,
          coverOffsetY: baseCover ? -14 * scale : 0,
          coverFlash: 0,
          colRx: colSpec ? colSpec.rx * scale : 0,
          colRy: colSpec ? colSpec.ry * scale : 0,
          colOy: colSpec ? colSpec.oy * scale : 0,
          colKind: colSpec ? colSpec.kind : null,
          _fadeAlpha: 1
        });
      }

      this.chunkCache.set(key, props);
      return props;
    }

    /* ------------------------------------------------------------------------
       13. RENDEROWANIE 60 FPS Z Y-SORTINGIEM, ŚWIATŁAMI I 29 METODAMI LisekVFX
    ------------------------------------------------------------------------ */

    render() {
      if (this.headless) return;
      const vfx = getVFX();
      const glr = this.glRenderer;
      const ctx = this.ctx;
      if (!vfx || (!glr && !ctx)) return;

      const W = this.viewW;
      const H = this.viewH;
      const r = this.run;

      // Jeśli jesteśmy w Hubie — lekkie tło podglądowe
      if (!r) {
        if (glr) {
          glr.renderHub(this.assets, this.time, W, H);
          return;
        }
        ctx.save();
        ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        vfx.drawMeadow(ctx, this.assets.bg_meadow, this.time * 18, this.time * 8, W, H, this.time, 0.15, 'meadow');
        ctx.restore();
        return;
      }

      const biome = r.stage.biomeStyle || 'meadow';
      const dayProgress = this._getDayProgress();
      const bossActive = Boolean(r.activeBoss && r.activeBoss.hp > 0);
      const bgImg = this.assets[r.stage.bgAsset] || this.assets.bg_meadow;

      // Wstrząs kamery
      let shakeX = 0;
      let shakeY = 0;
      if (r.shakeTime > 0 && !isReducedFx()) {
        const sMag = r.shakeMag * Math.min(1, r.shakeTime * 5);
        shakeX = randRange(-sMag, sMag);
        shakeY = randRange(-sMag, sMag);
      }

      const camX = r.camX + shakeX;
      const camY = r.camY + shakeY;

      // Wspólne zbieranie świateł, rekwizytów i listy Y-sorting (zero zbędnych alokacji tablic!)
      const lights = this._frameLights || (this._frameLights = []);
      const groundProps = this._frameGroundProps || (this._frameGroundProps = []);
      const ySorted = this._frameYSorted || (this._frameYSorted = []);
      lights.length = 0;
      groundProps.length = 0;
      ySorted.length = 0;

      const pl = r.player;
      lights.push({
        x: pl.x,
        y: pl.y - 18,
        r: 185,
        color: (r.foxPalette || r.fox.palette).lightColor || '#ffe08a',
        intensity: 1.05
      });

      const worldLeft = camX - W * 0.5 - 160;
      const worldRight = camX + W * 0.5 + 160;
      const worldTop = camY - H * 0.5 - 180;
      const worldBottom = camY + H * 0.5 + 180;

      const minCx = Math.floor(worldLeft / CHUNK_SIZE);
      const maxCx = Math.floor(worldRight / CHUNK_SIZE);
      const minCy = Math.floor(worldTop / CHUNK_SIZE);
      const maxCy = Math.floor(worldBottom / CHUNK_SIZE);

      for (let cy = minCy; cy <= maxCy; cy++) {
        for (let cx = minCx; cx <= maxCx; cx++) {
          const list = this._getChunkProps(cx, cy, biome);
          for (let i = 0; i < list.length; i++) {
            const prop = list[i];
            if (prop.x < worldLeft || prop.x > worldRight || prop.y < worldTop || prop.y > worldBottom) continue;
            if (GROUND_PROP_TYPES.has(prop.type)) {
              groundProps.push(prop);
            } else {
              ySorted.push({ kind: 'prop', sortY: prop.y, prop });
            }
            const s = prop.scale || 1;
            if (prop.type === 'lantern_stump') {
              lights.push({ x: prop.x, y: prop.y - 26 * s, r: 145, color: '#ffbd59', intensity: 0.92 });
            } else if (prop.type === 'mushrooms') {
              lights.push({ x: prop.x, y: prop.y - 14 * s, r: 95, color: '#58f0ff', intensity: 0.68 });
            } else if (prop.type === 'runestone') {
              lights.push({ x: prop.x, y: prop.y - 32 * s, r: 120, color: '#ffd972', intensity: 0.72 });
            } else if (prop.type === 'autumn_stump') {
              lights.push({ x: prop.x + 118 * s * (0.8211 - 0.5), y: prop.y - 93 * s * (0.84 - 0.3334), r: 155, color: '#ffad48', intensity: 0.96 });
            } else if (prop.type === 'autumn_shrine') {
              lights.push({ x: prop.x - 96 * s * 0.04, y: prop.y - 126 * s * 0.44, r: 135, color: '#ffb84d', intensity: 0.84 });
            } else if (prop.type === 'autumn_mushrooms') {
              lights.push({ x: prop.x, y: prop.y - 20 * s, r: 78, color: '#ffd670', intensity: 0.52 });
            } else if (prop.type === 'crystal_cluster') {
              lights.push({ x: prop.x, y: prop.y - 132 * s * 0.46, r: 155, color: '#42f8f0', intensity: 0.92 });
            } else if (prop.type === 'crystal_stalagmite') {
              lights.push({ x: prop.x, y: prop.y - 134 * s * 0.46, r: 130, color: '#48f2ff', intensity: 0.78 });
            } else if (prop.type === 'crystal_mushrooms') {
              lights.push({ x: prop.x, y: prop.y - 97 * s * 0.42, r: 110, color: '#48f8ff', intensity: 0.76 });
            } else if (prop.type === 'crystal_pool') {
              lights.push({ x: prop.x, y: prop.y - 4 * s, r: 125, color: '#3cf2f0', intensity: 0.58 });
            } else if (prop.type === 'frost_lantern') {
              lights.push({ x: prop.x + 97 * s * (0.7121 - 0.5), y: prop.y - 129 * s * (0.88 - 0.3915), r: 165, color: '#ffb84a', intensity: 0.98 });
            } else if (prop.type === 'frost_crystal') {
              lights.push({ x: prop.x, y: prop.y - 128 * s * 0.48, r: 135, color: '#9cf0ff', intensity: 0.85 });
            } else if (prop.type === 'sky_pillar') {
              lights.push({ x: prop.x, y: prop.y - 120 * s * 0.5, r: 145, color: '#ffe088', intensity: 0.90 });
            } else if (prop.type === 'sky_pool') {
              lights.push({ x: prop.x, y: prop.y - 4 * s, r: 130, color: '#ffd97a', intensity: 0.65 });
            } else if (prop.type === 'sky_blossoms') {
              lights.push({ x: prop.x, y: prop.y - 18 * s, r: 85, color: '#ffe89c', intensity: 0.62 });
            }
          }
        }
      }

      if (r.shrine) {
        ySorted.push({ kind: 'shrine_prop', sortY: r.shrine.y, sh: r.shrine, biome });
      }
      if (r.merchant) {
        ySorted.push({ kind: 'merchant', sortY: r.merchant.y, m: r.merchant });
        lights.push({ x: r.merchant.x, y: r.merchant.y - 48, r: 175, color: '#ffd86b', intensity: 0.96 });
      }
      if (r.pactAltar) {
        ySorted.push({ kind: 'pact', sortY: r.pactAltar.y, pa: r.pactAltar });
        lights.push({ x: r.pactAltar.x + 100 * (0.4764 - 0.5), y: r.pactAltar.y - 161 * (0.88 - 0.1461), r: 195, color: '#b478ff', intensity: 1.08 });
      }
      for (let i = 0; i < r.chests.length; i++) {
        const ch = r.chests[i];
        ySorted.push({ kind: 'chest', sortY: ch.y, ch });
        lights.push({ x: ch.x, y: ch.y - 14, r: 120, color: '#ffd966', intensity: 0.9 });
      }
      for (let i = 0; i < r.moonClones.length; i++) {
        const mc = r.moonClones[i];
        ySorted.push({ kind: 'clone', sortY: mc.y, mc });
        lights.push({ x: mc.x, y: mc.y - 16, r: 130, color: '#b7c9ff', intensity: 0.95 });
      }
      if (r.turrets && r.turrets.length > 0) {
        for (let i = 0; i < r.turrets.length; i++) {
          const tur = r.turrets[i];
          if (tur.x < worldLeft || tur.x > worldRight || tur.y < worldTop || tur.y > worldBottom) continue;
          ySorted.push({ kind: 'turret', sortY: tur.y, tur });
          lights.push({
            x: tur.x,
            y: tur.y - 18,
            r: tur.evolved ? 155 : 115,
            color: tur.evolved ? '#ffe278' : '#7ef5a8',
            intensity: tur.boosted ? 1.0 : 0.78
          });
        }
      }
      if (r.hiveCompanion) {
        lights.push({ x: r.hiveCompanion.x, y: r.hiveCompanion.y, r: 115, color: '#ffd858', intensity: 0.82 });
      }
      if (r.ult && r.ult.active && r.fox.id === 'hare' && r.ult.orbits.length > 0) {
        for (let i = 0; i < r.ult.orbits.length; i++) {
          const cl = r.ult.orbits[i];
          ySorted.push({ kind: 'ult_clone', sortY: cl.y, cl });
          lights.push({ x: cl.x, y: cl.y - 16, r: 110, color: '#c2d8ff', intensity: 0.9 });
        }
      }
      for (let i = 0; i < r.enemies.length; i++) {
        const e = r.enemies[i];
        if (e.x < worldLeft || e.x > worldRight || e.y < worldTop || e.y > worldBottom) continue;
        ySorted.push({ kind: 'enemy', sortY: e.y, e });
        if (e.isBoss || e.isElite || e.id === 'lantern' || e.id === 'scarab') {
          lights.push({ x: e.x, y: e.y - 18, r: e.isBoss ? 195 : e.isElite ? 120 : 85, color: e.isElite ? '#ffaa44' : (e.def.color || '#ffe066'), intensity: e.isBoss ? 1.0 : 0.78 });
        }
      }
      ySorted.push({ kind: 'player', sortY: pl.y });
      if (typeof vfx.collectBiomeYItems === 'function') {
        vfx.collectBiomeYItems(biome, camX, camY, W, H, this.assets, ySorted, lights, this.time);
      }
      ySorted.sort((a, b) => a.sortY - b.sortY);

      // Główna ścieżka: Hybrydowy silnik WebGL2 (batched GPU + shader wody + FBO lighting/bloom!)
      if (glr) {
        glr.renderFrame(this, vfx, {
          W, H, r, biome, dayProgress, bossActive, bgImg, camX, camY, time: this.time,
          lights, groundProps, ySorted, worldLeft, worldRight, worldTop, worldBottom
        });
        return;
      }

      // Automatyczny fallback Canvas 2D (dla urządzeń bez WebGL2)
      ctx.save();
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      // 1. Tło biomu (przestrzeń ekranu)
      vfx.drawMeadow(ctx, bgImg, camX, camY, W, H, this.time, dayProgress, biome);

      // Przejście w przestrzeń świata
      ctx.save();
      ctx.translate(W * 0.5 - camX, H * 0.5 - camY);

      // 1B. Unikalna architektura biomu (rzeka & mostki, ruiny & bramy, sale jaskiń, tarasy lodowca, latające wyspy!)
      if (typeof vfx.drawBiomeArchitecture === 'function') {
        vfx.drawBiomeArchitecture(ctx, biome, camX, camY, W, H, this.time, this.assets);
      }

      // 2. Stawy / oczka wodne (płaskie elementy podłoża) + świetliste kręgi na wodzie!
      for (let i = 0; i < groundProps.length; i++) {
        vfx.drawProp(ctx, this.assets, groundProps[i], this.time);
      }
      if (typeof vfx.drawWaterRipple === 'function') {
        for (let i = 0; i < r.waterRipples.length; i++) {
          const wr = r.waterRipples[i];
          vfx.drawWaterRipple(ctx, wr.x, wr.y, clamp(wr.t / wr.dur, 0, 1), biome);
        }
      }

      // 2B. Ślady łapek Liska dopasowane do biomu
      if (typeof vfx.drawPawprint === 'function') {
        for (let i = 0; i < r.pawprints.length; i++) {
          const pp = r.pawprints[i];
          const pa = clamp(pp.life / pp.maxLife, 0, 1) * 0.85;
          vfx.drawPawprint(ctx, pp.x, pp.y, pp.angle, pa, biome);
        }
      }

      // 3. Kapliczka Runiczna na ziemi
      if (r.shrine) {
        const sh = r.shrine;
        vfx.drawShrineCircle(ctx, sh.x, sh.y, sh.radius, sh.progress, sh.playerInside, this.time);
        lights.push({ x: sh.x, y: sh.y, r: 185, color: sh.playerInside ? '#ffe066' : '#7aeaff', intensity: 1.0 });
      }

      // 4. Kałuże ognia (Lampiony / Feniks / Supernowe)
      for (let i = 0; i < r.firePools.length; i++) {
        const fp = r.firePools[i];
        const a = clamp(fp.life / Math.min(1.0, fp.maxLife), 0, 1);
        vfx.drawSpellFirePool(ctx, fp.x, fp.y, fp.radius, a, this.time, fp.evolved);
        lights.push({ x: fp.x, y: fp.y, r: fp.radius * 1.45, color: fp.evolved ? '#ff6452' : '#ff8c3b', intensity: 0.85 * a });
      }

      // 4B. Żartobliwe obiekty naziemne (Chmury zarodników, Skórki od Banana, Naleśniki Woka)
      if (typeof vfx.drawJokeObject === 'function') {
        if (r.sporeClouds) {
          for (let i = 0; i < r.sporeClouds.length; i++) {
            const cl = r.sporeClouds[i];
            const a = clamp(cl.life / Math.min(0.8, cl.maxLife || 1), 0, 1);
            vfx.drawJokeObject(ctx, 'spore_cloud', cl.x, cl.y, { radius: cl.radius, alpha: a, rot: cl.rot || 0, evolved: cl.evolved, time: this.time });
          }
        }
        if (r.bananaPeels) {
          for (let i = 0; i < r.bananaPeels.length; i++) {
            const bp = r.bananaPeels[i];
            const a = clamp(bp.life / 0.6, 0, 1);
            vfx.drawJokeObject(ctx, 'banana', bp.x, bp.y, { radius: bp.radius, alpha: a, rot: bp.rot || 0, evolved: bp.evolved, time: this.time });
          }
        }
        if (r.pancakes) {
          for (let i = 0; i < r.pancakes.length; i++) {
            const pk = r.pancakes[i];
            const a = clamp(pk.life / 0.8, 0, 1);
            vfx.drawJokeObject(ctx, 'pancake', pk.x, pk.y, { alpha: a, seed: pk.seed || 0, time: this.time });
          }
        }
      }

      // 5. Telegrafy Deszczu Gwiazdek i Bossów
      for (let i = 0; i < r.starfalls.length; i++) {
        const sf = r.starfalls[i];
        if (!sf.impacted) {
          vfx.drawSpellStarfallTelegraph(ctx, sf.x, sf.y, sf.radius, clamp(sf.t / sf.delay, 0, 1), this.time);
        }
      }
      for (let i = 0; i < r.bossTelegraphs.length; i++) {
        const tg = r.bossTelegraphs[i];
        vfx.drawBossTelegraph(ctx, tg.x, tg.y, tg.radius, clamp(tg.t / tg.dur, 0, 1), tg.type, this.time, tg.extra);
      }

      // 6. Aury Legendarnych Ewolucji pod Liskiem
      for (let i = 0; i < r.evolutionIds.length; i++) {
        const evoId = r.evolutionIds[i];
        vfx.drawEvolutionAura(ctx, evoId, pl.x, pl.y, (72 + i * 10) * r.stats.areaMult, this.time);
      }

      // 6B. Aktywny Wielki Czar (Ult) pod/wokół Liska
      if (r.ult && r.ult.active && typeof vfx.drawUltimate === 'function') {
        const u = r.ult;
        const p = clamp(1 - u.activeTimeLeft / Math.max(0.1, u.activeDuration), 0, 1);
        const ux = r.fox.id === 'star' ? u.originX : pl.x;
        const uy = r.fox.id === 'star' ? u.originY : pl.y;
        const badgerRad = ((u.def && u.def.params && u.def.params.slamRadius) || 320) * r.stats.areaMult;
        const urad = r.fox.id === 'star' ? 460 : r.fox.id === 'bear' ? 440 : r.fox.id === 'lynx' ? (215 * r.stats.areaMult) : r.fox.id === 'badger' ? badgerRad : 340;
        vfx.drawUltimate(ctx, r.fox.id, ux, uy, urad, p, this.time);
        lights.push({ x: ux, y: uy, r: Math.min(420, urad), color: u.def.color || '#ffe484', intensity: 1.25 });
      }

      // 7. Fale uderzeniowe (Bańka Rosy, Złota Harfa, Palisada Bobra, Mroźny Puls, Korzenie, Księżycowy Klon)
      for (let i = 0; i < r.shockwaves.length; i++) {
        const sw = r.shockwaves[i];
        if (sw.t < 0) continue;
        const p = clamp(sw.t / sw.dur, 0, 1);
        if (sw.kind === 'dewnova' || sw.kind === 'frost_pulse') {
          vfx.drawSpellDewNova(ctx, sw.x, sw.y, sw.radius, p, this.time);
        } else if (sw.kind === 'harp') {
          vfx.drawSpellHarpWave(ctx, sw.x, sw.y, sw.radius, p, this.time, sw.evolved);
        } else if (sw.kind === 'palisade') {
          // Forteca Bobra: szmaragdowo-drewniana fala wbicia palisady!
          const curR = sw.radius * (0.25 + 0.75 * p);
          const inv = 1 - p;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = `rgba(120, 240, 164, ${(inv * 0.92).toFixed(3)})`;
          ctx.lineWidth = 6 * inv + 2;
          ctx.beginPath();
          ctx.arc(sw.x, sw.y, curR, 0, TAU);
          ctx.stroke();
          ctx.strokeStyle = `rgba(215, 168, 92, ${(inv * 0.72).toFixed(3)})`;
          ctx.lineWidth = 3.5 * inv + 1;
          ctx.beginPath();
          ctx.arc(sw.x, sw.y, curR * 0.88, 0, TAU);
          ctx.stroke();
          // Promieniste słupki palisady na grzbiecie fali
          ctx.globalCompositeOperation = 'source-over';
          ctx.strokeStyle = `rgba(148, 96, 48, ${(inv * 0.88).toFixed(3)})`;
          ctx.lineWidth = 4.5 * inv + 1.5;
          for (let k = 0; k < 10; k++) {
            const a = (k / 10) * TAU + p * 0.25;
            const r1 = curR * 0.84;
            const r2 = curR * 1.04;
            ctx.beginPath();
            ctx.moveTo(sw.x + Math.cos(a) * r1, sw.y + Math.sin(a) * r1);
            ctx.lineTo(sw.x + Math.cos(a) * r2, sw.y + Math.sin(a) * r2);
            ctx.stroke();
          }
          ctx.restore();
          lights.push({ x: sw.x, y: sw.y, r: curR * 1.2, color: '#78f0a4', intensity: 0.85 * inv });
        } else if (sw.kind === 'synergy_nova' && typeof vfx.drawSynergyNova === 'function') {
          vfx.drawSynergyNova(ctx, sw.x, sw.y, sw.radius, p, sw.color || '#ffe28c', this.time);
          lights.push({ x: sw.x, y: sw.y, r: sw.radius * 1.3, color: sw.color || '#ffe28c', intensity: 0.9 * (1 - p) });
        } else {
          // Księżycowy wybuch / Korzenie dębu
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = sw.kind === 'oak_root' ? `rgba(140,255,112,${(1 - p).toFixed(3)})` : `rgba(190,215,255,${(1 - p).toFixed(3)})`;
          ctx.lineWidth = 4 * (1 - p) + 1.5;
          ctx.beginPath();
          ctx.arc(sw.x, sw.y, sw.radius * (0.25 + 0.75 * p), 0, TAU);
          ctx.stroke();
          ctx.restore();
        }
      }

      // 8. Znajdźki (XP, jagody, magnesy, Gwiezdny Pył)
      const sdImg = this.assets && this.assets.pickup_stardust;
      const hasSdSpr = !!(sdImg && sdImg.complete && sdImg.naturalWidth > 0);
      for (let i = 0; i < r.pickups.length; i++) {
        const pk = r.pickups[i];
        if (pk.x < worldLeft || pk.x > worldRight || pk.y < worldTop || pk.y > worldBottom) continue;
        if (pk.type === 'stardust') {
          if (hasSdSpr) {
            const bob = Math.sin(this.time * 4.4 + pk.x * 0.05 + pk.y * 0.03) * 3.0;
            const pulse = 0.92 + 0.08 * Math.sin(this.time * 6.2 + pk.x * 0.08);
            const sz = 40 * pulse;
            ctx.save();
            ctx.translate(pk.x, pk.y + bob);
            ctx.rotate(Math.sin(this.time * 3.2 + pk.x * 0.04) * 0.14);
            ctx.drawImage(sdImg, -sz * 0.5, -sz * 0.5, sz, sz);
            ctx.restore();
          } else {
            vfx.drawPickup(ctx, 'stardust', pk.x, pk.y, 0, this.time * 1.4);
          }
          lights.push({ x: pk.x, y: pk.y, r: 56, color: '#f2d6ff', intensity: 0.70 });
        } else {
          vfx.drawPickup(ctx, pk.type, pk.x, pk.y, pk.tier, this.time);
        }
      }

      // 9. Renderuj posortowaną listę Y-sorting (zbudowaną wyżej dla ścieżek WebGL2 i Canvas 2D)

      for (let i = 0; i < ySorted.length; i++) {
        const item = ySorted[i];
        if (item.kind === 'arch' && typeof vfx.drawBiomeYItem === 'function') {
          vfx.drawBiomeYItem(ctx, item);
        } else if (item.kind === 'prop') {
          const pr = item.prop;
          if (TALL_TREE_TYPES.has(pr.type)) {
            const s = pr.scale || 1;
            const behindCanopy = pl.y < pr.y - 4 && (pr.y - pl.y) < 195 * s && Math.abs(pl.x - pr.x) < 88 * s;
            const targetAlpha = behindCanopy ? 0.52 : 1.0;
            pr._fadeAlpha = (pr._fadeAlpha === undefined ? 1 : pr._fadeAlpha) + (targetAlpha - (pr._fadeAlpha === undefined ? 1 : pr._fadeAlpha)) * 0.18;
            if (pr._fadeAlpha < 0.99) {
              vfx.drawProp(ctx, this.assets, { ...pr, alpha: pr._fadeAlpha }, this.time);
            } else {
              vfx.drawProp(ctx, this.assets, pr, this.time);
            }
          } else {
            vfx.drawProp(ctx, this.assets, pr, this.time);
          }
        } else if (item.kind === 'merchant') {
          vfx.drawProp(ctx, this.assets, { type: 'badger_merchant', x: item.m.x, y: item.m.y, scale: 1.08, seed: item.m.seed }, this.time);
        } else if (item.kind === 'pact') {
          vfx.drawProp(ctx, this.assets, { type: 'pact_altar', x: item.pa.x, y: item.pa.y, scale: 1.08, seed: item.pa.seed }, this.time);
        } else if (item.kind === 'chest') {
          vfx.drawProp(ctx, this.assets, { type: 'chest', x: item.ch.x, y: item.ch.y, scale: 1.05, seed: item.ch.seed }, this.time);
        } else if (item.kind === 'shrine_prop') {
          const shType = item.biome === 'autumn' ? 'autumn_shrine' : 'runestone';
          vfx.drawProp(ctx, this.assets, { type: shType, x: item.sh.x, y: item.sh.y, scale: 0.94, seed: 1.7 }, this.time);
        } else if (item.kind === 'clone') {
          this._renderMoonClone(ctx, vfx, item.mc);
        } else if (item.kind === 'turret' && typeof vfx.drawSummonObject === 'function') {
          const tur = item.tur;
          vfx.drawSummonObject(ctx, 'turret', tur.x, tur.y, {
            aimAngle: tur.aimAngle || 0,
            recoil: tur.recoil || 0,
            evolved: tur.evolved,
            boosted: tur.boosted,
            lifeFrac: clamp(tur.life / Math.max(0.1, tur.maxLife || 16), 0, 1),
            time: this.time
          });
        } else if (item.kind === 'ult_clone') {
          const heroAsset = r.foxAsset || r.fox.asset;
          const atlasImg = this.assets[`${heroAsset}_anim`];
          const useAtlas = !!(atlasImg && atlasImg.complete && atlasImg.naturalWidth >= 512);
          const img = useAtlas ? atlasImg : this.assets[heroAsset];
          const CELL = useAtlas ? (atlasImg.naturalWidth / 4) : 0;
          const srcRect = useAtlas ? { sx: 1 * CELL, sy: 2 * CELL, sw: CELL, sh: CELL } : null;
          const sz = useAtlas ? { w: 96, h: 96 } : fitSpriteSize(img, 76);
          const anchorY = useAtlas ? 0.9375 : 0.78;
          vfx.drawSpriteEntity(ctx, img, item.cl.x, item.cl.y, sz.w, sz.h, {
            srcRect,
            anchorY,
            facing: item.cl.facing !== undefined ? item.cl.facing : pl.facing,
            hopY: 6 + Math.sin(this.time * 12) * 3,
            alpha: 0.82,
            glowColor: '#c2d8ff',
            glowRadius: 46,
            time: this.time
          });
        } else if (item.kind === 'enemy') {
          this._renderEnemy(ctx, vfx, item.e);
        } else if (item.kind === 'player') {
          this._renderPlayer(ctx, vfx);
        }
      }

      // 10. Zaklęcia nad postaciami (Świetliki, Pszczółki, Towarzysz Ul, Emblemat Harfy, Pociski, Błyskawice, Uderzenia Gwiazd)
      if (r._currentFireflyOrbs && r.weapons.fireflies > 0) {
        const lvl = r.evolutions.fireflies ? 6 : r.weapons.fireflies;
        const meteorBoost = (r.fireflyMeteorTimer || 0) > 0;
        for (let i = 0; i < r._currentFireflyOrbs.length; i++) {
          const orb = r._currentFireflyOrbs[i];
          vfx.drawSpellFirefly(ctx, orb.x, orb.y, r.fireflyTrails[i], this.time, meteorBoost ? 6 : lvl);
          lights.push({ x: orb.x, y: orb.y, r: 75, color: meteorBoost ? '#ff8b38' : (lvl >= 6 ? '#ffb84d' : '#ffe066'), intensity: meteorBoost ? 0.92 : 0.75 });
        }
      }

      if (r.hiveCompanion && typeof vfx.drawSummonObject === 'function') {
        vfx.drawSummonObject(ctx, 'hive', r.hiveCompanion.x, r.hiveCompanion.y, {
          time: this.time,
          bob: Math.sin(this.time * 3.6) * 4
        });
      }

      for (let i = 0; i < r.bees.length; i++) {
        const bee = r.bees[i];
        vfx.drawSpellBee(ctx, bee.x, bee.y, bee.angle, bee.trail, this.time, bee.evolved);
      }

      if ((r.harpEmblemTimer || 0) > 0 && typeof vfx.drawSummonObject === 'function') {
        vfx.drawSummonObject(ctx, 'harpEmblem', pl.x, pl.y - 44, {
          evolved: r.harpEmblemEvolved,
          alpha: clamp(r.harpEmblemTimer / 0.25, 0, 1),
          time: this.time
        });
      }

      if (r.brooms && typeof vfx.drawJokeObject === 'function') {
        for (let i = 0; i < r.brooms.length; i++) {
          const br = r.brooms[i];
          vfx.drawJokeObject(ctx, 'broom', br.x, br.y, { angle: br.angle, evolved: br.evolved, time: this.time });
        }
      }

      for (let i = 0; i < r.playerProjectiles.length; i++) {
        const pr = r.playerProjectiles[i];
        if (pr.kind === 'boomerang') {
          vfx.drawSpellBoomerang(ctx, pr.x, pr.y, pr.spin, pr.trail, this.time, pr.level);
        } else if (pr.kind === 'acorn') {
          vfx.drawSpellAcorn(ctx, pr.x, pr.y, pr.angle, pr.trail, this.time, pr.evolved);
        } else if (pr.kind === 'lantern') {
          vfx.drawSpellLantern(ctx, pr.x, pr.y, pr.angle, this.time, pr.evolved);
          lights.push({ x: pr.x, y: pr.y, r: 95, color: '#ff9642', intensity: 0.85 });
        } else if (pr.kind === 'crescent') {
          vfx.drawSpellCrescent(ctx, pr.x, pr.y, pr.angle, pr.radius, clamp(pr.life / pr.maxLife, 0, 1), this.time, pr.evolved);
        } else if (pr.kind === 'comet' && typeof vfx.drawSpellComet === 'function') {
          vfx.drawSpellComet(ctx, pr.x, pr.y, pr.vx, pr.vy, pr.radius, pr.trail, pr.evolved, this.time);
          lights.push({ x: pr.x, y: pr.y, r: pr.evolved ? 130 : 100, color: '#ff9648', intensity: 0.95 });
        } else if (pr.kind === 'harpNote' && typeof vfx.drawSummonObject === 'function') {
          if ((pr.delay || 0) <= 0) {
            vfx.drawSummonObject(ctx, 'harpNote', pr.x, pr.y, {
              evolved: pr.evolved,
              noteType: pr.noteType,
              colorIdx: pr.colorIdx,
              radius: pr.radius,
              trail: pr.trail,
              alpha: clamp(pr.life / Math.min(0.22, pr.maxLife || 0.5), 0, 1),
              time: this.time
            });
          }
        } else if (pr.kind === 'turretBolt' && typeof vfx.drawSummonObject === 'function') {
          vfx.drawSummonObject(ctx, 'turretBolt', pr.x, pr.y, {
            angle: pr.angle || 0,
            radius: pr.radius || 10,
            evolved: pr.evolved,
            time: this.time
          });
        } else if ((pr.kind === 'duck' || pr.kind === 'slipper' || pr.kind === 'puffball' || pr.kind === 'deflected') && typeof vfx.drawJokeObject === 'function') {
          const hopFrac = pr.kind === 'puffball' ? clamp(1 - (pr.hopTimer || 0) / Math.max(0.05, pr.hopDur || 0.42), 0, 1) : 0;
          vfx.drawJokeObject(ctx, pr.kind, pr.x, pr.y, {
            vx: pr.vx,
            vy: pr.vy,
            angle: pr.angle || 0,
            spin: pr.spin || 0,
            radius: pr.radius || 16,
            evolved: pr.evolved,
            panBoosted: pr.panBoosted,
            wobble: pr.wobble || 0,
            hopY: pr.kind === 'puffball' ? Math.sin(hopFrac * Math.PI) * 28 : 0,
            time: this.time
          });
        } else if (pr.kind === 'cyclonePetal') {
          const so = typeof vfx.getSpellOpacity === 'function' ? vfx.getSpellOpacity() : 1;
          const seasonIdx = (Math.abs(Math.round((pr.angle || i) * 7)) + i) & 3;
          const pCols = ['#ff88b8', '#68f080', '#ffa040', '#7ae8ff'];
          ctx.save();
          ctx.translate(pr.x, pr.y);
          ctx.rotate(this.time * 9.5 + i * 1.4);
          ctx.globalAlpha = 0.94 * so;
          const pg = ctx.createRadialGradient(-3, -3, 1, 0, 0, 14);
          pg.addColorStop(0, '#fffdf6');
          pg.addColorStop(0.55, pCols[seasonIdx]);
          pg.addColorStop(1, 'rgba(60, 40, 32, 0.55)');
          ctx.fillStyle = pg;
          ctx.beginPath();
          ctx.moveTo(-13, 2);
          ctx.bezierCurveTo(-9, -10, 5, -12, 13, -4);
          ctx.quadraticCurveTo(9, -1, 12, 4);
          ctx.bezierCurveTo(5, 11, -8, 11, -13, 2);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = 'rgba(42, 26, 20, 0.34)';
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.restore();
        } else {
          // solarFlare / starShard
          const so = typeof vfx.getSpellOpacity === 'function' ? vfx.getSpellOpacity() : 1;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = so;
          ctx.fillStyle = '#ffe878';
          ctx.beginPath();
          ctx.arc(pr.x, pr.y, pr.radius * 0.65, 0, TAU);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(pr.x, pr.y, pr.radius * 0.3, 0, TAU);
          ctx.fill();
          ctx.restore();
        }
      }

      for (let i = 0; i < r.starfalls.length; i++) {
        const sf = r.starfalls[i];
        if (sf.impacted) {
          const p = clamp(sf.t / sf.impactDur, 0, 1);
          vfx.drawSpellStarfallImpact(ctx, sf.x, sf.y, sf.radius, p, this.time);
          lights.push({ x: sf.x, y: sf.y, r: sf.radius * 1.5, color: '#ffe47a', intensity: 1.1 * (1 - p) });
        }
      }

      for (let i = 0; i < r.lightningBolts.length; i++) {
        const b = r.lightningBolts[i];
        vfx.drawSpellLightning(ctx, b.points, b.alpha, this.time);
      }

      if (r.prismBeams && typeof vfx.drawSpellPrism === 'function') {
        for (let i = 0; i < r.prismBeams.length; i++) {
          const pb = r.prismBeams[i];
          vfx.drawSpellPrism(ctx, pb.x1, pb.y1, pb.x2, pb.y2, pb.width, pb.alpha, pb.evolved, this.time);
        }
      }

      if (r.meleeSlashes && typeof vfx.drawMeleeSlash === 'function') {
        const nonFoxTailTint = (r.fox && r.fox.id !== 'star')
          ? ((r.foxPalette && (r.foxPalette.accent || r.foxPalette.fur)) || (r.fox.palette && (r.fox.palette.accent || r.fox.palette.fur)) || '#b8dcff')
          : null;
        for (let i = 0; i < r.meleeSlashes.length; i++) {
          const ms = r.meleeSlashes[i];
          if (ms.t >= 0) {
            if (ms.kind === 'tail' && nonFoxTailTint) {
              vfx.drawMeleeSlash(ctx, { ...ms, tailTint: nonFoxTailTint }, this.time);
            } else {
              vfx.drawMeleeSlash(ctx, ms, this.time);
            }
          }
        }
      }

      // 11. Pociski wrogów i bossów + iskry blokowania osłon terenowych
      for (let i = 0; i < r.enemyProjectiles.length; i++) {
        const ep = r.enemyProjectiles[i];
        if (ep.x < worldLeft || ep.x > worldRight || ep.y < worldTop || ep.y > worldBottom) continue;
        vfx.drawEnemyProjectile(ctx, ep, this.time);
      }

      if (typeof vfx.drawCoverBlockSpark === 'function') {
        for (let i = 0; i < r.coverSparks.length; i++) {
          const cs = r.coverSparks[i];
          vfx.drawCoverBlockSpark(ctx, cs.x, cs.y, clamp(cs.t / cs.dur, 0, 1));
        }
      }

      // 12. Odrodzenie Feniksa (epicki efekt)
      if (r.phoenixAnim) {
        const p = clamp(r.phoenixAnim.t / r.phoenixAnim.dur, 0, 1);
        vfx.drawPhoenixRevive(ctx, r.phoenixAnim.x, r.phoenixAnim.y, p, this.time);
        lights.push({ x: r.phoenixAnim.x, y: r.phoenixAnim.y, r: 340, color: '#ffaa44', intensity: 1.4 * (1 - p) });
      }

      // 13. Cząsteczki i pływające cyfry obrażeń
      for (let i = 0; i < r.particles.length; i++) {
        const pt = r.particles[i];
        const a = clamp(pt.life / pt.maxLife, 0, 1);
        ctx.save();
        const isPhys = pt.kind === 'dust_puff' || pt.kind === 'claw_chip' || pt.kind === 'leaf_chip' || pt.kind === 'shell_chip';
        ctx.globalCompositeOperation = isPhys ? 'source-over' : 'lighter';
        ctx.globalAlpha = isPhys ? a * 0.88 : a;
        ctx.fillStyle = pt.color;
        if (pt.kind === 'note') {
          ctx.translate(pt.x, pt.y);
          ctx.rotate(Math.sin(this.time * 5.2 + (pt.phase || 0)) * 0.24);
          ctx.font = `700 ${Math.round(pt.size * (0.85 + 0.25 * a))}px Georgia, "Times New Roman", serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(pt.noteType ? '♫' : '♪', 0, 0);
        } else if (pt.kind === 'dust_puff') {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.size * (0.65 + (1 - a) * 0.65), 0, TAU);
          ctx.fill();
        } else if (isPhys) {
          ctx.translate(pt.x, pt.y);
          ctx.rotate(pt.rot || 0);
          ctx.strokeStyle = 'rgba(32, 22, 16, 0.72)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.ellipse(0, 0, pt.size * 0.65, pt.size * 0.34, 0, 0, TAU);
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.size * (0.4 + 0.6 * a), 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      }

      for (let i = 0; i < r.floatTexts.length; i++) {
        const ft = r.floatTexts[i];
        const a = clamp(ft.life / ft.maxLife, 0, 1);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.font = `700 ${Math.round(15 * ft.scale)}px Georgia, "Times New Roman", serif`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 3.2;
        ctx.strokeStyle = 'rgba(12, 16, 28, 0.82)';
        ctx.strokeText(ft.text, ft.x, ft.y);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
        ctx.restore();
      }

      ctx.restore(); // Koniec przestrzeni świata

      // 14. Dynamiczne oświetlenie, promienie, zorza i atmosfera biomu
      vfx.drawLightingAndAtmosphere(ctx, camX, camY, W, H, this.time, dayProgress, bossActive, lights, null, biome);

      // 14b. Oświetlenie stref architektury (most / sala / dziedziniec / korytarz) — płynne przejścia barwy
      this._renderZoneTint(ctx, W, H, biome);

      // 15. Wskaźniki kierunkowe na krawędzi ekranu (Kapliczka / Borsuk / Ołtarz / Skrzynia / Boss) + wirtualny joystick
      this._renderEdgeIndicators(ctx, W, H, camX, camY);
      this._renderJoystick(ctx);

      ctx.restore();
    }

    _renderPlayer(ctx, vfx) {
      const r = this.run;
      const pl = r.player;
      const anim = pl.anim;
      const heroAsset = r.foxAsset || r.fox.asset;
      const heroPal = r.foxPalette || r.fox.palette;
      const atlasImg = this.assets[`${heroAsset}_anim`];
      const useAtlas = !!(atlasImg && atlasImg.complete && atlasImg.naturalWidth >= 512 && anim);
      const baseImg = this.assets[heroAsset];
      const turnImg = this.assets[`${heroAsset}_turn`];

      // Naturalna klatka obrotu frontowego (zastępuje kartonowy flip Paper-Mario!)
      const st = anim ? anim.state : 'idle';
      // Obrót 3-fazowy (0.18 s): A) zwężenie starego profilu → B) klatka frontowa → C) rozwinięcie nowego profilu
      const turnDur = anim ? (anim.turnDur || 0.18) : 0.18;
      const turnT = anim && anim.turnTimer > 0 ? 1 - anim.turnTimer / turnDur : 1; // 0..1
      const turnAllowed = !!(anim && anim.turnTimer > 0 && (st === 'idle' || st === 'run' || st === 'cast'));
      const turnImgOk = !!(turnImg && turnImg.complete && turnImg.naturalWidth >= 128);
      const inTurnPivot = turnAllowed && turnImgOk && turnT >= 0.24 && turnT < 0.78;
      const inTurnPre = turnAllowed && turnT < 0.24;
      const inTurnPost = turnAllowed && turnT >= 0.78;

      const CELL = useAtlas ? (atlasImg.naturalWidth / 4) : 0;
      const srcRect = inTurnPivot
        ? null
        : (useAtlas ? { sx: anim.col * CELL, sy: anim.row * CELL, sw: CELL, sh: CELL } : null);
      const img = inTurnPivot ? turnImg : (useAtlas ? atlasImg : baseImg);
      // Stały rozmiar komórki 96×96 i stały punkt stóp anchorY=0.9375 (240/256) = ZERO przeskoku skali głowy!
      const sz = (useAtlas || inTurnPivot) ? { w: 96, h: 96 } : fitSpriteSize(baseImg, 76);
      const anchorY = (useAtlas || inTurnPivot) ? 0.9375 : 0.78;

      // Subtelny złoty wskaźnik kierunku (ukryty gdy bohater poległ!)
      if (!r.dyingAnim) {
        const aimAng = Math.atan2(pl.lastDirY || 0, pl.lastDirX || pl.facing || 1);
        ctx.save();
        ctx.translate(pl.x + Math.cos(aimAng) * 34, pl.y + 4 + Math.sin(aimAng) * 24);
        ctx.rotate(aimAng);
        ctx.fillStyle = 'rgba(255, 232, 148, 0.55)';
        ctx.strokeStyle = 'rgba(20, 14, 6, 0.45)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(6, 0);
        ctx.lineTo(-3, -4.5);
        ctx.lineTo(-1, 0);
        ctx.lineTo(-3, 4.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Kinowa animacja porażki bohatera (3 fazy + unikalny motyw dla każdego z 7 zwierząt!)
      if (r.dyingAnim) {
        const da = r.dyingAnim;
        const p = clamp(da.t / Math.max(0.1, da.dur || 2.05), 0, 1);
        const fDir = da.fallDir || -1;
        let dX = pl.x;
        let dY = pl.y;
        let dHop = 0;
        let dTilt = 0;
        let dSX = 1;
        let dSY = 1;
        if (da.t < 0.44) {
          const u = clamp(da.t / 0.44, 0, 1);
          dHop = Math.sin(u * Math.PI) * 28;
          dX += fDir * (u * 14);
          dTilt = fDir * (u * 1.18);
          dSX = 1.04 - 0.08 * Math.sin(u * Math.PI);
          dSY = 0.96 + 0.12 * Math.sin(u * Math.PI);
        } else {
          const settle = clamp((da.t - 0.44) / 0.22, 0, 1);
          const bounce = Math.sin(settle * Math.PI) * (1 - settle) * 5.5;
          const pant = Math.sin(this.time * 3.8);
          dHop = bounce;
          dX += fDir * 14;
          dY += 8;
          dTilt = fDir * (1.18 + 0.14 * settle);
          dSX = 1.07 + pant * 0.025;
          dSY = 0.88 - pant * 0.025;
        }
        const fadeOut = p > 0.78 ? lerp(1, 0.72, (p - 0.78) / 0.22) : 1;
        const hurtRect = useAtlas ? { sx: 2 * CELL, sy: 3 * CELL, sw: CELL, sh: CELL } : null;
        const foxImg = useAtlas ? atlasImg : baseImg;

        // Miękka aureola pod poległym bohaterem
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = heroPal.accent || '#ff9eb8';
        ctx.globalAlpha = (1 - p * 0.45) * 0.55;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.ellipse(dX, pl.y + 6, 36 + p * 12, 15 + p * 5, 0, 0, TAU);
        ctx.stroke();
        ctx.restore();

        // Sam bohater (przewrotka + spoczynek na boku)
        vfx.drawSpriteEntity(ctx, foxImg, dX, dY, sz.w, sz.h, {
          srcRect: hurtRect,
          anchorY,
          facing: pl.facing,
          facingScale: pl.facing < 0 ? -1 : 1,
          hopY: dHop,
          scaleX: dSX,
          scaleY: dSY,
          tilt: dTilt,
          flash: pl.hitFlash,
          shadowRadius: 30,
          shadowAlpha: 0.36 * fadeOut,
          glowColor: heroPal.lightColor,
          glowRadius: 32 * (1 - p * 0.4),
          alpha: fadeOut,
          time: this.time
        });

        // Unikalny bajkowy motyw pożegnalny konkretnego bohatera!
        if (da.propKind && typeof vfx.drawSummonObject === 'function') {
          vfx.drawSummonObject(ctx, da.propKind, da.crownX, da.crownY, { rot: da.crownRot, time: this.time });
        } else if (da.foxId === 'hare' && da.t > 0.35) {
          const sp = clamp((da.t - 0.35) / 1.5, 0, 1);
          const spiritA = Math.sin(sp * Math.PI) * 0.48;
          vfx.drawSpriteEntity(ctx, foxImg, dX, dY - 10 - sp * 46, sz.w, sz.h, {
            srcRect: useAtlas ? { sx: 0, sy: 0, sw: CELL, sh: CELL } : null,
            anchorY,
            facing: pl.facing,
            facingScale: pl.facing < 0 ? -1 : 1,
            alpha: spiritA,
            shadowAlpha: 0,
            glowColor: '#b8ccff',
            glowRadius: 52,
            time: this.time
          });
        } else if (da.foxId === 'star' && da.t > 0.30) {
          const sp = clamp((da.t - 0.30) / 1.4, 0, 1);
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = (heroPal && (heroPal.accent || heroPal.lightColor)) || '#ffe878';
          ctx.globalAlpha = Math.sin(sp * Math.PI) * 0.92;
          for (let k = 0; k < 5; k++) {
            const a = -Math.PI * 0.85 + (k / 4) * Math.PI * 0.7;
            const sx2 = dX + Math.cos(a) * (30 + sp * 22);
            const sy2 = dY - 22 + Math.sin(a) * (20 + sp * 16) - sp * 26;
            ctx.beginPath();
            ctx.arc(sx2, sy2, 3.2 + (k % 2) * 1.4, 0, TAU);
            ctx.fill();
          }
          ctx.restore();
        } else if (da.foxId === 'bear' && da.t > 0.25) {
          const sp = clamp((da.t - 0.25) / 1.5, 0, 1);
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = '#b4f4ff';
          ctx.globalAlpha = (1 - sp * 0.65) * 0.8;
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.ellipse(dX, pl.y + 4, 24 + sp * 42, 11 + sp * 18, 0, 0, TAU);
          ctx.stroke();
          ctx.restore();
        }

        // Wirujące bajkowe gwiazdki oszołomienia nad głową poległego bohatera
        if (da.t >= 0.32 && typeof vfx.drawJokeObject === 'function') {
          const headX = dX + fDir * 20;
          const headY = dY - 28;
          vfx.drawJokeObject(ctx, 'dizzy_stars', headX, headY, { radius: 18, confused: false, time: this.time });
        }

        // Pęknięte rubinowe serduszko (100% czytelny sygnał: skończyło się HP!)
        if (da.t < 1.38 && typeof vfx.drawSummonObject === 'function') {
          const hpP = clamp(da.t / 1.38, 0, 1);
          const hA = hpP < 0.15 ? hpP / 0.15 : (hpP > 0.72 ? (1 - hpP) / 0.28 : 1);
          const hScale = 1.0 + Math.sin(Math.min(1, da.t * 4) * Math.PI) * 0.28;
          vfx.drawSummonObject(ctx, 'broken_heart', dX, dY - 56 - hpP * 26, { scale: hScale, alpha: hA, time: this.time });
        }
        return;
      }

      // Magiczny krąg lewitacji pod bohaterem podczas Wielkiego Czaru (Ultimate)
      if (r.ult && r.ult.active) {
        const pulse = 1 + 0.08 * Math.sin(this.time * 10);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = heroPal.accent || '#ffe484';
        ctx.globalAlpha = 0.58;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.ellipse(pl.x, pl.y + 2, 30 * pulse, 13 * pulse, 0, 0, TAU);
        ctx.stroke();
        ctx.restore();
      }

      // Powidoki Magicznego Susu (z prawdziwą klatką poziomego skoku!)
      const dashAtlas = useAtlas ? atlasImg : baseImg;
      for (let i = 0; i < pl.afterimages.length; i++) {
        const ai = pl.afterimages[i];
        const aiRect = useAtlas && ai.col !== undefined
          ? { sx: ai.col * CELL, sy: ai.row * CELL, sw: CELL, sh: CELL }
          : (useAtlas ? { sx: 2 * CELL, sy: 2 * CELL, sw: CELL, sh: CELL } : null);
        vfx.drawSpriteEntity(ctx, dashAtlas, ai.x, ai.y, sz.w, sz.h, {
          srcRect: aiRect,
          anchorY,
          facing: ai.facing,
          facingScale: ai.facing,
          alpha: ai.alpha * 0.56,
          shadowAlpha: 0,
          glowColor: heroPal.accent,
          glowRadius: 36,
          time: this.time
        });
      }

      // Podczas klatki frontowej obrotu rysujemy Liska symetrycznie przodem (facingScale=1), bez spłaszczania!
      const faceFrom = anim && anim.turnFromFacing ? (anim.turnFromFacing < 0 ? -1 : 1) : (pl.facing < 0 ? -1 : 1);
      const faceSc = inTurnPivot ? 1 : (inTurnPre ? faceFrom : (pl.facing < 0 ? -1 : 1));

      // Dedykowana, subtelna fizyka 60 FPS dopasowana do aktualnego stanu animacji (nie walczy z klatkami!)
      const spr = anim ? anim.springS : 0;
      let hopY = 0;
      let sx = 1 + spr;
      let sy = 1 - spr * 0.85;
      let tilt = 0;

      if (inTurnPre) {
        // Faza A: stary profil zwęża się (iluzja obrotu w głąb), lekki przysiad
        const k = clamp(turnT / 0.24, 0, 1);
        hopY = 0.5;
        sx *= 1 - 0.30 * k;
        sy *= 1 - 0.035 * k;
        tilt = -faceFrom * 0.06 * k;
      } else if (inTurnPivot) {
        // Faza B: klatka frontowa — wyraźny mini-podskok w połowie obrotu
        const k = clamp((turnT - 0.24) / 0.54, 0, 1);
        hopY = 1.5 + Math.sin(k * Math.PI) * 3.2;
        sx *= 0.90 + 0.13 * Math.sin(k * Math.PI);
        sy *= 0.97 + 0.04 * Math.sin(k * Math.PI);
        tilt = pl.facing * 0.05 * (k - 0.5);
      } else if (inTurnPost) {
        // Faza C: nowy profil rozwija się z wąskiego do pełnego
        const k = clamp((turnT - 0.78) / 0.22, 0, 1);
        hopY = 1.2 * (1 - k);
        sx *= 0.74 + 0.26 * k;
        tilt = pl.facing * 0.05 * (1 - k);
      } else if (st === 'ult') {
        hopY = 10 + Math.sin(this.time * 6.2) * 4.5;
        tilt = Math.sin(this.time * 4.0) * 0.04;
      } else if (st === 'dash') {
        hopY = 5;
        sx *= 1.12;
        sy *= 0.91;
        tilt = clamp(pl.dashDirY * 0.22 * pl.facing, -0.24, 0.24);
      } else if (st === 'dash_land') {
        hopY = 0;
        sx *= 1.08;
        sy *= 0.92;
      } else if (st === 'hurt') {
        hopY = 2;
        tilt = -pl.facing * 0.14;
      } else if (st === 'celebrate') {
        const p = anim ? clamp(anim.celebrateTimer / 0.78, 0, 1) : 0;
        hopY = Math.abs(Math.sin(p * Math.PI * 2)) * 9;
        tilt = Math.sin(p * Math.PI * 4) * 0.06;
      } else if (st === 'cast') {
        hopY = 1.5;
        tilt = pl.facing * (anim && anim.col === 1 ? 0.06 : -0.05);
      } else if (st === 'run') {
        // Delikatny akcent rytmu biegu zsynchronizowany z dystansem — zero nadmiernego podskakiwania!
        const phase = anim ? (anim.runDist / 27) * (Math.PI * 0.5) : pl.walkPhase;
        hopY = Math.abs(Math.sin(phase)) * 2.8;
        sx *= 1 + Math.sin(phase * 2) * 0.025;
        sy *= 1 - Math.sin(phase * 2) * 0.022;
        tilt = pl.facing * (0.04 + Math.sin(phase) * 0.025);
      } else {
        // Spokojny oddech 60 FPS na postoju
        const breath = Math.sin(this.time * 2.8);
        sx *= 1 - breath * 0.014;
        sy *= 1 + breath * 0.018;
      }

      let drawX = pl.x;
      let drawY = pl.y;
      let finalFaceSc = faceSc;
      if (anim && anim.lungeTimer > 0) {
        const lp = clamp(1 - anim.lungeTimer / 0.18, 0, 1);
        const arc = Math.sin(lp * Math.PI);
        drawX += (anim.lungeDirX || pl.facing || 1) * arc * 12;
        drawY += (anim.lungeDirY || 0) * arc * 10;
        sx *= 1 + 0.15 * arc;
        sy *= 1 - 0.10 * arc;
        hopY += 3.5 * arc;
        tilt += (anim.lungeDirX >= 0 ? 1 : -1) * 0.14 * arc;
      }
      if (anim && anim.spinTimer > 0) {
        const sp = clamp(1 - anim.spinTimer / 0.28, 0, 1);
        const spinArc = Math.sin(sp * Math.PI);
        const cosSpin = Math.cos(sp * TAU);
        finalFaceSc = (cosSpin >= 0 ? 1 : -1) * Math.max(0.24, Math.abs(cosSpin));
        hopY += 6.5 * spinArc;
        sx *= 1.04 + 0.08 * spinArc;
        sy *= 0.96;
        tilt += Math.sin(sp * TAU) * 0.11;
      }

      const invulnBlink = pl.invulnTimer > 0 && pl.dashTimer <= 0 && !(r.ult && r.ult.active && r.fox.id === 'hare') && Math.floor(this.time * 16) % 2 === 0;

      vfx.drawSpriteEntity(ctx, img, drawX, drawY, sz.w, sz.h, {
        srcRect,
        anchorY,
        facing: inTurnPivot ? 1 : (finalFaceSc < 0 ? -1 : 1),
        facingScale: finalFaceSc,
        hopY,
        scaleX: sx,
        scaleY: sy,
        tilt,
        flash: isReducedFx() ? pl.hitFlash * 0.28 : pl.hitFlash,
        shadowRadius: st === 'dash' ? 28 : 25,
        shadowAlpha: 0.42,
        glowColor: heroPal.lightColor,
        glowRadius: r.ult && r.ult.active ? 58 : (st === 'cast' ? 44 : 36),
        alpha: invulnBlink ? 0.62 : (r.ult && r.ult.active && r.fox.id === 'hare' ? 0.82 : 1),
        time: this.time
      });
    }

    _renderMoonClone(ctx, vfx, mc) {
      const r = this.run;
      const heroAsset = r.foxAsset || r.fox.asset;
      const atlasImg = this.assets[`${heroAsset}_anim`];
      const useAtlas = !!(atlasImg && atlasImg.complete && atlasImg.naturalWidth >= 512);
      const img = useAtlas ? atlasImg : this.assets[heroAsset];
      const CELL = useAtlas ? (atlasImg.naturalWidth / 4) : 0;
      // Klon używa dynamicznej klatki ładowania zaklęcia (Cast Release) dla ekstra stylu!
      const srcRect = useAtlas ? { sx: 1 * CELL, sy: 2 * CELL, sw: CELL, sh: CELL } : null;
      const sz = useAtlas ? { w: 94, h: 94 } : fitSpriteSize(img, 74);
      const anchorY = useAtlas ? 0.9375 : 0.78;
      const p = clamp(mc.timer / mc.delay, 0, 1);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(190, 214, 255, ${(0.45 + p * 0.5).toFixed(3)})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(mc.x, mc.y, mc.radius * p, 0, TAU);
      ctx.stroke();
      ctx.restore();

      vfx.drawSpriteEntity(ctx, img, mc.x, mc.y, sz.w, sz.h, {
        srcRect,
        anchorY,
        facing: mc.facing,
        hopY: 6 + Math.sin(this.time * 14) * 3,
        scaleX: 1 + p * 0.18,
        scaleY: 1 + p * 0.18,
        flash: p * 0.7,
        alpha: 0.78,
        glowColor: '#c2d8ff',
        glowRadius: 48 + p * 30,
        time: this.time
      });
    }

    _renderEnemy(ctx, vfx, e) {
      const pl = this.run && this.run.player;
      let img = this.assets[e.def.asset];
      let srcRect = null;
      let anchorY = 0.78;
      let sz = null;
      const wingIds = FLYING_ENEMY_IDS.has(e.id);

      const animAtlas = this.assets[`${e.def.asset}_anim`];
      const has4x1Atlas = !!(animAtlas && animAtlas.complete && animAtlas.naturalWidth >= 512 && animAtlas.naturalHeight > 0);
      const hasBossWingFrames = !has4x1Atlas && (e.id === 'moon_owl' || e.id === 'crystal_dragon');

      if (has4x1Atlas) {
        const fw = animAtlas.naturalWidth / 4;
        const fh = animAtlas.naturalHeight;
        const walkCycle = [0, 1, 2, 1];
        const beh = e.def && e.def.behavior;
        const distPl = pl ? Math.hypot(e.x - pl.x, e.y - pl.y) : 999;
        let col = walkCycle[Math.floor(e.animPhase * 1.15) & 3];

        if (e.isBoss) {
          if (e.patternTimer !== undefined) {
            if (e._prevPatT !== undefined && e.patternTimer > e._prevPatT + 0.5) e._atkVisUntil = this.time + 0.48;
            e._prevPatT = e.patternTimer;
          }
          const bossAtk = (e.bossAttackFlash > 0) || Boolean(e.leapState) || Boolean(e.dashState) ||
                          (e._atkVisUntil > this.time) || (e.patternTimer !== undefined && e.patternTimer > 0 && e.patternTimer < 0.36);
          col = bossAtk ? 3 : walkCycle[Math.floor(e.animPhase * (e.phase >= 2 ? 1.5 : 1.05)) & 3];
        } else if (e.id === 'bat' || e.id === 'moth' || e.id === 'wasp' || e.id === 'scarab') {
          col = Math.floor(e.animPhase * 1.35) & 3;
        } else if (beh === 'hop') {
          if (e.id === 'toad' && e.actionTimer !== undefined) {
            if (e._prevActT !== undefined && e.actionTimer > e._prevActT + 0.5) e._atkVisUntil = this.time + 0.44;
            e._prevActT = e.actionTimer;
          }
          if ((e.leapState && e.leapState.airborne) || Math.sin(e.animPhase) > 0.32) {
            col = 1;
          } else if (e.id === 'toad' && ((e._atkVisUntil > this.time) || (e.actionTimer !== undefined && e.actionTimer > 0 && e.actionTimer < 0.16 && distPl < 360))) {
            col = 3;
          } else {
            col = Math.sin(e.animPhase) < -0.25 ? 2 : 0;
          }
        } else if (beh === 'charge') {
          const charging = (e.chargeTimer > 0) || (e.actionTimer !== undefined && e.actionTimer > 0 && e.actionTimer < 0.18 && distPl < 340);
          col = charging ? 3 : walkCycle[Math.floor(e.animPhase * 1.2) & 3];
        } else if (beh === 'ranged_orb' || beh === 'waddle_spore' || beh === 'burst_thorn' || beh === 'tank_slam' || beh === 'skitter_frost') {
          if (e.actionTimer !== undefined) {
            if (e._prevActT !== undefined && e.actionTimer > e._prevActT + 0.5) e._atkVisUntil = this.time + 0.44;
            e._prevActT = e.actionTimer;
          }
          const attacking = (e._atkVisUntil > this.time) || (e.actionTimer !== undefined && e.actionTimer > 0 && e.actionTimer < 0.16 && distPl < 420);
          col = attacking ? 3 : walkCycle[Math.floor(e.animPhase * 1.15) & 3];
        } else if (e.id === 'crow') {
          const swooping = distPl < 155 && Math.sin(e.animPhase * 1.3) > 0.55;
          col = swooping ? 3 : walkCycle[Math.floor(e.animPhase * 1.35) & 3];
        } else if (e.id === 'sky_seraph') {
          if (e.actionTimer !== undefined) {
            if (e._prevActT !== undefined && e.actionTimer > e._prevActT + 0.5) e._atkVisUntil = this.time + 0.44;
            e._prevActT = e.actionTimer;
          }
          const seraphAtk = (e._atkVisUntil > this.time) || (e.actionTimer !== undefined && e.actionTimer > 0 && e.actionTimer < 0.16 && distPl < 420);
          col = seraphAtk ? 3 : walkCycle[Math.floor(e.animPhase * 1.25) & 3];
        }
        img = animAtlas;
        srcRect = { sx: col * fw, sy: 0, sw: fw, sh: fh };
        const box = e.spriteSize * (e.isBoss ? 1.15 : 1.16);
        sz = { w: box, h: box };
        anchorY = 0.90;
      } else if (hasBossWingFrames) {
        const flapWave = Math.sin(e.animPhase * 1.15);
        const frameKey = flapWave > 0.34
          ? `${e.def.asset}_up`
          : flapWave < -0.34
            ? `${e.def.asset}_down`
            : e.def.asset;
        if (this.assets[frameKey] && this.assets[frameKey].complete && this.assets[frameKey].naturalWidth > 0) {
          img = this.assets[frameKey];
          if (frameKey === 'boss_moon_owl_down') {
            anchorY = 0.78 - 24 / (img.naturalHeight || 320);
          }
        }
        sz = fitSpriteSize(img, e.spriteSize);
      } else {
        sz = fitSpriteSize(img, e.spriteSize);
      }

      let hopY = 0;
      if (e.slipTimer > 0) hopY = 8 + Math.abs(Math.sin(this.time * 18)) * 5;
      else if (e.leapState) hopY = e.leapState.hopY;
      else if (e.def.behavior === 'hop') hopY = Math.abs(Math.sin(e.animPhase)) * (has4x1Atlas ? 7 : 12);
      else if (wingIds) hopY = 12 + Math.sin(e.animPhase) * (has4x1Atlas ? 4.5 : 6);
      else hopY = Math.abs(Math.sin(e.animPhase)) * (has4x1Atlas ? 2.0 : 3.5);

      const tilt = e.slipTimer > 0
        ? (e.slipSpin || 0)
        : e.def.behavior === 'roll'
          ? e.facing * Math.sin(e.animPhase * 1.4) * (has4x1Atlas ? 0.14 : 0.25)
          : Math.sin(e.animPhase) * (has4x1Atlas ? 0.03 : 0.05);

      if (e.isElite) {
        const pulse = 1 + 0.07 * Math.sin(this.time * 6.5);
        ctx.save();
        ctx.strokeStyle = 'rgba(26, 8, 12, 0.72)';
        ctx.lineWidth = 5.2;
        ctx.beginPath();
        ctx.ellipse(e.x, e.y + 4, e.radius * 1.24 * pulse, e.radius * 0.60 * pulse, 0, 0, TAU);
        ctx.stroke();
        ctx.strokeStyle = '#ffcf54';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.ellipse(e.x, e.y + 4, e.radius * 1.24 * pulse, e.radius * 0.60 * pulse, 0, 0, TAU);
        ctx.stroke();
        ctx.restore();
      }

      vfx.drawSpriteEntity(ctx, img, e.x, e.y, sz.w, sz.h, {
        srcRect,
        anchorY,
        facing: e.facing,
        hopY,
        tilt,
        flash: isReducedFx() ? e.hitFlash * 0.25 : e.hitFlash,
        shadowRadius: e.isBoss ? 50 : Math.max(17, e.radius * 1.12),
        shadowAlpha: 0.42,
        glowColor: e.freezeTimer > 0
          ? '#8ce8ff'
          : e.burnTimer > 0
            ? '#ff7b3b'
            : e.isElite
              ? '#ffbe42'
              : (e.isBoss || e.id === 'scarab' || e.id === 'lantern') ? e.def.color : null,
        glowRadius: e.isBoss ? 72 : e.isElite ? 48 : (e.freezeTimer > 0 || e.burnTimer > 0 ? 36 : 32),
        wingFlap: (has4x1Atlas || hasBossWingFrames) ? (wingIds ? 0.22 : 0) : (wingIds ? (e.id === 'bat' ? 1.25 : 0.88) : 0),
        time: this.time + e.animPhase * 0.2
      });

      // Gwiazdki oszołomienia (Patelnia / Zarodniki Purchawki) nad głową stwora
      if ((e.stunTimer > 0 || e.confuseTimer > 0) && typeof vfx.drawJokeObject === 'function') {
        vfx.drawJokeObject(ctx, 'dizzy_stars', e.x, e.y - sz.h * 0.78 - hopY, {
          radius: Math.max(14, e.radius * 0.72),
          confused: e.confuseTimer > 0 && !(e.stunTimer > 0),
          time: this.time
        });
      }

      // Mini pasek HP dla Elit oraz rannych twardzieli (golem, scarab, mushroom)
      if (!e.isBoss && (e.isElite || (e.hp < e.maxHp && e.maxHp >= 55))) {
        const bw = Math.max(30, e.radius * 1.8);
        const bx = e.x - bw * 0.5;
        const by = e.y - sz.h * 0.82 - hopY;
        ctx.fillStyle = 'rgba(10, 14, 24, 0.72)';
        ctx.fillRect(bx - 1, by - 1, bw + 2, 6);
        ctx.fillStyle = e.isElite ? '#ffbe42' : (e.id === 'scarab' ? '#ffd859' : '#ff6b7a');
        ctx.fillRect(bx, by, bw * clamp(e.hp / e.maxHp, 0, 1), 4);
      }
    }

    _renderZoneTint(ctx, W, H, biome) {
      const r = this.run;
      const vfx = getVFX();
      if (!r || !vfx || typeof vfx.evalBiomeArchitecture !== 'function') return;
      const pl = r.player;
      const arch = vfx.evalBiomeArchitecture(pl.x, pl.y, biome);
      // Docelowa barwa strefy: [r, g, b, alpha]
      let target = [0, 0, 0, 0];
      const kind = arch.kind;
      if (biome === 'meadow') {
        if (kind === 'bridge') target = [255, 214, 140, 0.10];
        else if (kind === 'road') target = [255, 236, 190, 0.05];
      } else if (biome === 'autumn') {
        // Dziedziniec ruin: im bliżej środka placu, tym cieplej; brama/trakt: bursztynowa poświata
        if (kind === 'road') target = [255, 168, 70, 0.08];
        else {
          const lx = ((pl.x + 430) % 860 + 860) % 860 - 430;
          const ly = ((pl.y + 430) % 860 + 860) % 860 - 430;
          const dC = Math.hypot(lx, ly);
          target = dC < 150 ? [255, 196, 110, 0.07] : [120, 70, 30, 0.05];
        }
      } else if (biome === 'crystal') {
        if (kind === 'bridge') target = [90, 230, 255, 0.12];
        else target = [150, 110, 255, 0.05];
      } else if (biome === 'frost') {
        if (kind === 'bridge') target = [210, 245, 255, 0.12];
      } else if (biome === 'sky') {
        if (kind === 'bridge') target = [255, 222, 140, 0.12];
        else target = [255, 240, 220, 0.03];
      }
      const z = r.zoneTint || (r.zoneTint = [0, 0, 0, 0]);
      const k = 1 - Math.exp(-2.6 * Math.min(0.1, this._lastFrameDt || 0.016));
      for (let i = 0; i < 4; i++) {
        // Kolor dąży szybciej, gdy alfa ~0 (brak „szarych” przejść)
        const kk = i < 3 && z[3] < 0.01 ? 1 : k;
        z[i] += (target[i] - z[i]) * kk;
      }
      if (z[3] < 0.004) return;
      ctx.save();
      // Miękka winieta w kolorze strefy (środek czysty, światło na brzegach) — z cachem gradientu
      const r0 = Math.round(z[0]), g0 = Math.round(z[1]), b0 = Math.round(z[2]);
      const aQ = Math.round(z[3] * 250) / 250;
      const zKey = `${W}x${H}:${r0},${g0},${b0}:${aQ}`;
      if (!this._zoneTintCache || this._zoneTintCache.ctx !== ctx || this._zoneTintCache.key !== zKey) {
        const grad = ctx.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.22, W * 0.5, H * 0.5, Math.max(W, H) * 0.72);
        const col = `${r0}, ${g0}, ${b0}`;
        grad.addColorStop(0, `rgba(${col}, ${(aQ * 0.35).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${col}, ${(aQ * 1.6).toFixed(3)})`);
        this._zoneTintCache = { ctx, key: zKey, grad };
      }
      ctx.fillStyle = this._zoneTintCache.grad;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    _renderEdgeIndicators(ctx, W, H, camX, camY) {
      const r = this.run;
      const targets = [];
      if (r.shrine) targets.push({ x: r.shrine.x, y: r.shrine.y, color: '#7aeaff', icon: '⛩️', asset: 'prop_autumn_shrine' });
      if (r.merchant) targets.push({ x: r.merchant.x, y: r.merchant.y, color: '#58f29c', icon: '🦡', asset: 'npc_badger_merchant' });
      if (r.pactAltar) targets.push({ x: r.pactAltar.x, y: r.pactAltar.y, color: '#c084fc', icon: '🔮', asset: 'prop_pact_altar' });
      for (const ch of r.chests) {
        targets.push({ x: ch.x, y: ch.y, color: '#ffd966', icon: '🎁', asset: 'prop_chest' });
      }
      if (r.activeBoss && r.activeBoss.hp > 0) {
        targets.push({ x: r.activeBoss.x, y: r.activeBoss.y, color: '#ff6b7a', icon: '👑', asset: r.activeBoss.def && r.activeBoss.def.asset });
      }

      const margin = 46;
      for (const tg of targets) {
        const sx = tg.x - camX + W * 0.5;
        const sy = tg.y - camY + H * 0.5;
        if (sx >= 24 && sx <= W - 24 && sy >= 24 && sy <= H - 24) continue;

        const ang = Math.atan2(sy - H * 0.5, sx - W * 0.5);
        const ix = clamp(W * 0.5 + Math.cos(ang) * (W * 0.5 - margin), margin, W - margin);
        const iy = clamp(H * 0.5 + Math.sin(ang) * (H * 0.5 - margin), margin + 36, H - margin);

        ctx.save();
        ctx.translate(ix, iy);
        ctx.fillStyle = 'rgba(16, 20, 36, 0.86)';
        ctx.strokeStyle = tg.color;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, 20, 0, TAU);
        ctx.fill();
        ctx.stroke();

        // Strzałka kierunkowa
        ctx.save();
        ctx.rotate(ang);
        ctx.fillStyle = tg.color;
        ctx.beginPath();
        ctx.moveTo(29, 0);
        ctx.lineTo(20, -6);
        ctx.lineTo(20, 6);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        const img = tg.asset ? this.assets[tg.asset] : null;
        if (img && img.complete && img.naturalWidth > 0) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(0, 0, 17, 0, TAU);
          ctx.clip();
          const sz = fitSpriteSize(img, 28);
          ctx.drawImage(img, -sz.w * 0.5, -sz.h * 0.5, sz.w, sz.h);
          ctx.restore();
        } else {
          ctx.font = '15px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(tg.icon, 0, 1);
        }
        ctx.restore();
      }
    }

    _renderJoystick(ctx) {
      if (!this.pointer.active) return;
      const p = this.pointer;
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 232, 160, 0.36)';
      ctx.fillStyle = 'rgba(255, 232, 160, 0.08)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.originX, p.originY, 52, 0, TAU);
      ctx.fill();
      ctx.stroke();

      const kx = p.originX + p.dx * 46;
      const ky = p.originY + p.dy * 46;
      ctx.fillStyle = 'rgba(255, 224, 130, 0.55)';
      ctx.beginPath();
      ctx.arc(kx, ky, 20, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  /* ==========================================================================
     EKSPORT DO window.LisekGame (+ CommonJS dla testów Node / Monte Carlo)
  ========================================================================== */

  const engine = new LisekGameEngine();

  const LisekGame = {
    init: (canvas, callbacks) => engine.init(canvas, callbacks),
    initHeadless: (customMetaStore, callbacks) => engine.initHeadless(customMetaStore, callbacks),
    setBotInput: (input) => engine.setBotInput(input),
    stepHeadless: (dt) => engine.stepHeadless(dt),
    getSimState: () => engine.getSimState(),
    startRun: (opts) => engine.startRun(opts),
    chooseCard: (cardIndex) => engine.chooseCard(cardIndex),
    rerollCards: () => engine.rerollCards(),
    banishCard: (cardIndex) => engine.banishCard(cardIndex),
    closeChestModal: () => engine.closeChestModal(),
    buyMerchantItem: (idx) => engine.buyMerchantItem(idx),
    closeMerchantModal: () => engine.closeMerchantModal(),
    acceptPact: (idx) => engine.acceptPact(idx),
    declinePact: () => engine.declinePact(),
    togglePause: () => engine.togglePause(),
    setPaused: (paused) => engine.setPaused(paused),
    continueEndless: () => engine.continueEndless(),
    quitToHub: () => engine.quitToHub(),
    saveSessionSnapshot: () => engine.saveSessionSnapshot(),
    getSavedSessionSummary: () => engine.getSavedSessionSummary(),
    clearSavedSession: () => engine.clearSavedSession(),
    resumeSavedSession: () => engine.resumeSavedSession(),
    setSessionStorage: (storage) => engine.setSessionStorage(storage),
    triggerDash: () => engine.triggerDash(),
    triggerUltimate: () => engine.triggerUltimate(),
    setVfxOpacity: (v) => engine.setVfxOpacity(v),
    getVfxOpacity: () => engine.getVfxOpacity(),
    setGraphicsQuality: (q) => engine.setGraphicsQuality(q),
    getGraphicsQuality: () => engine.getGraphicsQuality(),
    getAssets: () => engine.getAssets(),
    getRendererInfo: () => engine.getRendererInfo(),
    isRunning: () => engine.isRunning(),
    refreshLocale: () => engine.refreshLocale(),
    step: (dt) => engine.step(dt),
    render: () => engine.render(),
    createEngine: () => new LisekGameEngine()
  };

  if (typeof window !== 'undefined') {
    const i18nOnInit = getI18n();
    if (i18nOnInit && typeof i18nOnInit.onChange === 'function') {
      i18nOnInit.onChange(() => {
        engine.refreshLocale();
      });
    }
  }

  if (global) {
    global.LisekGame = LisekGame;
  }
  if (typeof window !== 'undefined') {
    window.LisekGame = LisekGame;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = LisekGame;
  }
})(typeof window !== 'undefined' ? window : globalThis);
