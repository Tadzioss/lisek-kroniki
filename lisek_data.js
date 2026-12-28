/**
 * Lisek na Zaczarowanej Polanie — Kroniki Gwiazd
 * Moduł danych gry, balansu roguelike oraz trwałej meta-progresji (window.LisekData).
 * Czysty ES6 JS, zero zewnętrznych zależności, pełny język polski.
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'lisek_kroniki_meta_v2';

  let I18n = (typeof global !== 'undefined' && global.LisekI18n) || null;
  if (!I18n && typeof require === 'function') {
    try {
      I18n = require('./lisek_i18n.js');
    } catch (_) {
      I18n = null;
    }
  }
  function getI18n() {
    if (!I18n && typeof global !== 'undefined' && global.LisekI18n) {
      I18n = global.LisekI18n;
    }
    return I18n;
  }
  let currentLocale = (I18n && typeof I18n.getLang === 'function') ? I18n.getLang() : 'pl';
  function dataPick(pl, en) {
    return currentLocale === 'en' ? (en !== undefined && en !== null ? en : pl) : pl;
  }
  function dataFmt(pl, en, vars) {
    const tpl = dataPick(pl, en);
    const mod = getI18n();
    if (mod && typeof mod.interpolate === 'function') return mod.interpolate(tpl, vars);
    if (typeof tpl !== 'string' || !vars || typeof vars !== 'object') return tpl;
    return tpl.replace(/\{([a-zA-Z0-9_]+)\}/g, (m, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : m));
  }

  /* ==========================================================================
     1. MAPA WSZYSTKICH ZASOBÓW GRAFICZNYCH (assets/)
  ========================================================================== */

  const ASSET_PATHS = {
    // Tła biomów i ilustracja tytułowa (6)
    bg_meadow: 'assets/bg_meadow.jpg',
    bg_autumn: 'assets/bg_autumn.jpg',
    bg_crystal: 'assets/bg_crystal.jpg',
    bg_frost: 'assets/bg_frost.jpg',
    bg_sky: 'assets/bg_sky.jpg',
    keyart: 'assets/keyart.jpg',

    // 6 Skórek Liska + 6 Nowych Zwierzęcych Bohaterów (portrety + klatki obrotu frontowego = 24)
    hero_star: 'assets/hero_star.webp',
    hero_autumn: 'assets/hero_autumn.webp',
    hero_frost: 'assets/hero_frost.webp',
    hero_flame: 'assets/hero_flame.webp',
    hero_moon: 'assets/hero_moon.webp',
    hero_royal: 'assets/hero_royal.webp',
    hero_lynx: 'assets/hero_lynx.webp',
    hero_bear: 'assets/hero_bear.webp',
    hero_raccoon: 'assets/hero_raccoon.webp',
    hero_hare: 'assets/hero_hare.webp',
    hero_beaver: 'assets/hero_beaver.webp',
    hero_badger: 'assets/hero_badger.webp',
    hero_star_turn: 'assets/hero_star_turn.webp',
    hero_autumn_turn: 'assets/hero_autumn_turn.webp',
    hero_frost_turn: 'assets/hero_frost_turn.webp',
    hero_flame_turn: 'assets/hero_flame_turn.webp',
    hero_moon_turn: 'assets/hero_moon_turn.webp',
    hero_royal_turn: 'assets/hero_royal_turn.webp',
    hero_lynx_turn: 'assets/hero_lynx_turn.webp',
    hero_bear_turn: 'assets/hero_bear_turn.webp',
    hero_raccoon_turn: 'assets/hero_raccoon_turn.webp',
    hero_hare_turn: 'assets/hero_hare_turn.webp',
    hero_beaver_turn: 'assets/hero_beaver_turn.webp',
    hero_badger_turn: 'assets/hero_badger_turn.webp',

    // 25 wrogów + skrzynia skarbów (26)
    enemy_slime: 'assets/enemy_slime.webp',
    enemy_pinecone: 'assets/enemy_pinecone.webp',
    enemy_moth: 'assets/enemy_moth.webp',
    enemy_mushroom: 'assets/enemy_mushroom.webp',
    enemy_scarab: 'assets/enemy_scarab.webp',
    enemy_acorn: 'assets/enemy_acorn.webp',
    enemy_hedgehog: 'assets/enemy_hedgehog.webp',
    enemy_golem: 'assets/enemy_golem.webp',
    enemy_lantern: 'assets/enemy_lantern.webp',
    enemy_spider: 'assets/enemy_spider.webp',
    enemy_bat: 'assets/enemy_bat.webp',
    enemy_wasp: 'assets/enemy_wasp.webp',
    enemy_toad: 'assets/enemy_toad.webp',
    enemy_briar: 'assets/enemy_briar.webp',
    enemy_crow: 'assets/enemy_crow.webp',
    enemy_pumpkin: 'assets/enemy_pumpkin.webp',
    enemy_boar: 'assets/enemy_boar.webp',
    enemy_crystal_wisp: 'assets/enemy_crystal_wisp.webp',
    enemy_beetle_tank: 'assets/enemy_beetle_tank.webp',
    enemy_yeti_cub: 'assets/enemy_yeti_cub.webp',
    enemy_ice_spirit: 'assets/enemy_ice_spirit.webp',
    enemy_star_hound: 'assets/enemy_star_hound.webp',
    enemy_sun_construct: 'assets/enemy_sun_construct.webp',
    enemy_sky_seraph: 'assets/enemy_sky_seraph.webp',
    enemy_sky_sentinel: 'assets/enemy_sky_sentinel.webp',
    prop_chest: 'assets/prop_chest.webp',

    // 6 bossów (6)
    boss_mushroom_king: 'assets/boss_mushroom_king.webp',
    boss_moon_owl: 'assets/boss_moon_owl.webp',
    boss_autumn_ent: 'assets/boss_autumn_ent.webp',
    boss_crystal_dragon: 'assets/boss_crystal_dragon.webp',
    boss_aurora_queen: 'assets/boss_aurora_queen.webp',
    boss_astral_phoenix: 'assets/boss_astral_phoenix.webp',

    // 6 rekwizytów środowiska — Zaczarowana Polana (6)
    prop_mushrooms: 'assets/prop_mushrooms.webp',
    prop_runestone: 'assets/prop_runestone.webp',
    prop_lantern_stump: 'assets/prop_lantern_stump.webp',
    prop_fern: 'assets/prop_fern.webp',
    prop_pond: 'assets/prop_pond.webp',
    prop_tree: 'assets/prop_tree.webp',

    // 4 rekwizyty — Bursztynowa Knieja (4)
    prop_autumn_tree: 'assets/prop_autumn_tree.webp',
    prop_autumn_stump: 'assets/prop_autumn_stump.webp',
    prop_autumn_mushrooms: 'assets/prop_autumn_mushrooms.webp',
    prop_autumn_shrine: 'assets/prop_autumn_shrine.webp',

    // 4 rekwizyty — Kryształowa Grota Świetlików (4)
    prop_crystal_cluster: 'assets/prop_crystal_cluster.webp',
    prop_crystal_stalagmite: 'assets/prop_crystal_stalagmite.webp',
    prop_crystal_pool: 'assets/prop_crystal_pool.webp',
    prop_crystal_mushrooms: 'assets/prop_crystal_mushrooms.webp',

    // 4 rekwizyty — Gwiezdny Szczyt Księżyca (4)
    prop_frost_pine: 'assets/prop_frost_pine.webp',
    prop_frost_crystal: 'assets/prop_frost_crystal.webp',
    prop_frost_lantern: 'assets/prop_frost_lantern.webp',
    prop_frost_pond: 'assets/prop_frost_pond.webp',

    // 4 rekwizyty — Podniebna Cytadela Gwiazd (4)
    prop_sky_tree: 'assets/prop_sky_tree.webp',
    prop_sky_pillar: 'assets/prop_sky_pillar.webp',
    prop_sky_pool: 'assets/prop_sky_pool.webp',
    prop_sky_blossoms: 'assets/prop_sky_blossoms.webp',

    // 2 specjalne obiekty spotkań: Borsuk-Alchemik i Ołtarz Paktu (2)
    npc_badger_merchant: 'assets/npc_badger_merchant.webp',
    prop_pact_altar: 'assets/prop_pact_altar.webp',

    // 12 pełnych 16-klatkowych arkuszy animacji (6 Skórek Liska + 6 Nowych Zwierząt = 192 klatki) + 4 klatki skrzydeł Bossów
    hero_star_anim: 'assets/hero_star_anim.webp',
    hero_autumn_anim: 'assets/hero_autumn_anim.webp',
    hero_frost_anim: 'assets/hero_frost_anim.webp',
    hero_flame_anim: 'assets/hero_flame_anim.webp',
    hero_moon_anim: 'assets/hero_moon_anim.webp',
    hero_royal_anim: 'assets/hero_royal_anim.webp',
    hero_lynx_anim: 'assets/hero_lynx_anim.webp',
    hero_bear_anim: 'assets/hero_bear_anim.webp',
    hero_raccoon_anim: 'assets/hero_raccoon_anim.webp',
    hero_hare_anim: 'assets/hero_hare_anim.webp',
    hero_beaver_anim: 'assets/hero_beaver_anim.webp',
    hero_badger_anim: 'assets/hero_badger_anim.webp',
    boss_moon_owl_up: 'assets/boss_moon_owl_up.webp',
    boss_moon_owl_down: 'assets/boss_moon_owl_down.webp',
    boss_crystal_dragon_up: 'assets/boss_crystal_dragon_up.webp',
    boss_crystal_dragon_down: 'assets/boss_crystal_dragon_down.webp',

    // 29 pełnych 4-klatkowych arkuszy animacji 25 wrogów i 4 bossów
    enemy_slime_anim: 'assets/enemy_slime_anim.webp',
    enemy_pinecone_anim: 'assets/enemy_pinecone_anim.webp',
    enemy_moth_anim: 'assets/enemy_moth_anim.webp',
    enemy_mushroom_anim: 'assets/enemy_mushroom_anim.webp',
    enemy_scarab_anim: 'assets/enemy_scarab_anim.webp',
    enemy_acorn_anim: 'assets/enemy_acorn_anim.webp',
    enemy_hedgehog_anim: 'assets/enemy_hedgehog_anim.webp',
    enemy_golem_anim: 'assets/enemy_golem_anim.webp',
    enemy_lantern_anim: 'assets/enemy_lantern_anim.webp',
    enemy_spider_anim: 'assets/enemy_spider_anim.webp',
    enemy_bat_anim: 'assets/enemy_bat_anim.webp',
    enemy_wasp_anim: 'assets/enemy_wasp_anim.webp',
    enemy_toad_anim: 'assets/enemy_toad_anim.webp',
    enemy_briar_anim: 'assets/enemy_briar_anim.webp',
    enemy_crow_anim: 'assets/enemy_crow_anim.webp',
    enemy_pumpkin_anim: 'assets/enemy_pumpkin_anim.webp',
    enemy_boar_anim: 'assets/enemy_boar_anim.webp',
    enemy_crystal_wisp_anim: 'assets/enemy_crystal_wisp_anim.webp',
    enemy_beetle_tank_anim: 'assets/enemy_beetle_tank_anim.webp',
    enemy_yeti_cub_anim: 'assets/enemy_yeti_cub_anim.webp',
    enemy_ice_spirit_anim: 'assets/enemy_ice_spirit_anim.webp',
    enemy_star_hound_anim: 'assets/enemy_star_hound_anim.webp',
    enemy_sun_construct_anim: 'assets/enemy_sun_construct_anim.webp',
    enemy_sky_seraph_anim: 'assets/enemy_sky_seraph_anim.webp',
    enemy_sky_sentinel_anim: 'assets/enemy_sky_sentinel_anim.webp',
    boss_mushroom_king_anim: 'assets/boss_mushroom_king_anim.webp',
    boss_moon_owl_anim: 'assets/boss_moon_owl_anim.webp',
    boss_autumn_ent_anim: 'assets/boss_autumn_ent_anim.webp',
    boss_crystal_dragon_anim: 'assets/boss_crystal_dragon_anim.webp',
    boss_aurora_queen_anim: 'assets/boss_aurora_queen_anim.webp',
    boss_astral_phoenix_anim: 'assets/boss_astral_phoenix_anim.webp',

    // 12 ręcznie malowanych elementów architektury biomów (mosty, omszałe ruiny, brzegi, chmury)
    arch_bridge_meadow: 'assets/arch_bridge_meadow.webp',
    arch_bridge_frost: 'assets/arch_bridge_frost.webp',
    arch_bridge_crystal: 'assets/arch_bridge_crystal.webp',
    arch_bridge_sky: 'assets/arch_bridge_sky.webp',
    arch_wall_autumn_h: 'assets/arch_wall_autumn_h.webp',
    arch_wall_autumn_v: 'assets/arch_wall_autumn_v.webp',
    arch_pillar_autumn: 'assets/arch_pillar_autumn.webp',
    arch_plaza_autumn: 'assets/arch_plaza_autumn.webp',
    arch_bank_meadow: 'assets/arch_bank_meadow.webp',
    arch_stepping_autumn: 'assets/arch_stepping_autumn.webp',
    arch_bank_frost: 'assets/arch_bank_frost.webp',
    arch_cloud_sky: 'assets/arch_cloud_sky.webp',
    arch_water_meadow: 'assets/arch_water_meadow.jpg',
    arch_abyss_frost: 'assets/arch_abyss_frost.jpg',

    // 37 ręcznie malowanych sprite'ów Studio Ghibli broni fizycznych, przywołańców i rekwizytów porażki
    wpn_turret_base: 'assets/wpn_turret_base.webp',
    wpn_turret_base_evo: 'assets/wpn_turret_base_evo.webp',
    wpn_turret_head: 'assets/wpn_turret_head.webp',
    wpn_turret_head_evo: 'assets/wpn_turret_head_evo.webp',
    wpn_turret_bolt: 'assets/wpn_turret_bolt.webp',
    wpn_turret_bolt_evo: 'assets/wpn_turret_bolt_evo.webp',
    wpn_hive_queen: 'assets/wpn_hive_queen.webp',
    wpn_bee: 'assets/wpn_bee.webp',
    wpn_bee_evo: 'assets/wpn_bee_evo.webp',
    wpn_slipper: 'assets/wpn_slipper.webp',
    wpn_slipper_evo: 'assets/wpn_slipper_evo.webp',
    wpn_skillet: 'assets/wpn_skillet.webp',
    wpn_wok: 'assets/wpn_wok.webp',
    wpn_pancake: 'assets/wpn_pancake.webp',
    wpn_duck: 'assets/wpn_duck.webp',
    wpn_duck_evo: 'assets/wpn_duck_evo.webp',
    wpn_banana: 'assets/wpn_banana.webp',
    wpn_banana_evo: 'assets/wpn_banana_evo.webp',
    wpn_puffball: 'assets/wpn_puffball.webp',
    wpn_puffball_evo: 'assets/wpn_puffball_evo.webp',
    wpn_spore_cloud: 'assets/wpn_spore_cloud.webp',
    wpn_spore_cloud_evo: 'assets/wpn_spore_cloud_evo.webp',
    wpn_broom: 'assets/wpn_broom.webp',
    wpn_broom_evo: 'assets/wpn_broom_evo.webp',
    wpn_boomerang: 'assets/wpn_boomerang.webp',
    wpn_boomerang_evo: 'assets/wpn_boomerang_evo.webp',
    wpn_acorn: 'assets/wpn_acorn.webp',
    wpn_acorn_evo: 'assets/wpn_acorn_evo.webp',
    wpn_claw_slash: 'assets/wpn_claw_slash.webp',
    wpn_claw_slash_evo: 'assets/wpn_claw_slash_evo.webp',
    wpn_tail_sweep: 'assets/wpn_tail_sweep.webp',
    wpn_tail_sweep_evo: 'assets/wpn_tail_sweep_evo.webp',
    wpn_lantern: 'assets/wpn_lantern.webp',
    wpn_lantern_evo: 'assets/wpn_lantern_evo.webp',
    prop_fallen_crown: 'assets/prop_fallen_crown.webp',
    prop_fallen_mallet: 'assets/prop_fallen_mallet.webp',
    prop_fallen_toque: 'assets/prop_fallen_toque.webp',
    pickup_stardust: 'assets/pickup_stardust.webp'
  };

  const EDGE_INDICATOR_ICONS = {
    shrine: { asset: 'prop_autumn_shrine', iconSrc: ASSET_PATHS.prop_autumn_shrine, icon: '⛩️', color: '#7aeaff' },
    merchant: { asset: 'npc_badger_merchant', iconSrc: ASSET_PATHS.npc_badger_merchant, icon: '🦡', color: '#58f29c' },
    pact: { asset: 'prop_pact_altar', iconSrc: ASSET_PATHS.prop_pact_altar, icon: '🔮', color: '#c084fc' },
    chest: { asset: 'prop_chest', iconSrc: ASSET_PATHS.prop_chest, icon: '🎁', color: '#ffd966' }
  };

  /* ==========================================================================
     2A. 6 SKÓREK KOSMETYCZNYCH LISKA GWIAZDKOWEGO (1 STARTOWA + 5 DO ODBLOKOWANIA)
  ========================================================================== */

  const FOX_SKINS = [
    {
      id: 'star',
      name: 'Gwiazdkowy',
      subtitle: 'Klasyczny płaszcz nocy',
      icon: '🌟',
      asset: 'hero_star',
      imgSrc: ASSET_PATHS.hero_star,
      unlockedByDefault: true,
      cost: 0,
      palette: {
        fur: '#f07b2d',
        furDark: '#c45418',
        belly: '#fff2d9',
        hat: '#2d3b7a',
        hatTrim: '#ffd875',
        accent: '#ffe484',
        wandTip: '#fff3a8',
        lightColor: '#ffd982',
        aura: 'rgba(255, 224, 130, 0.26)'
      }
    },
    {
      id: 'autumn',
      name: 'Jesienny',
      subtitle: 'Opaski zwiadowcy kniei',
      icon: '🍁',
      asset: 'hero_autumn',
      imgSrc: ASSET_PATHS.hero_autumn,
      unlockedByDefault: false,
      cost: 80,
      palette: {
        fur: '#c94a2b',
        furDark: '#8f2c17',
        belly: '#ffe8c2',
        hat: '#2f5d42',
        hatTrim: '#f5b942',
        accent: '#ffad4d',
        wandTip: '#ff9642',
        lightColor: '#ffba6b',
        aura: 'rgba(255, 174, 92, 0.26)'
      }
    },
    {
      id: 'frost',
      name: 'Mroźny',
      subtitle: 'Futro porannego szronu',
      icon: '❄️',
      asset: 'hero_frost',
      imgSrc: ASSET_PATHS.hero_frost,
      unlockedByDefault: false,
      cost: 110,
      palette: {
        fur: '#dceeff',
        furDark: '#8cbce6',
        belly: '#ffffff',
        hat: '#3b5b9e',
        hatTrim: '#9ef0ff',
        accent: '#8ce8ff',
        wandTip: '#b5f6ff',
        lightColor: '#9beeff',
        aura: 'rgba(140, 232, 255, 0.26)'
      }
    },
    {
      id: 'flame',
      name: 'Płomienny',
      subtitle: 'Strój iskier ogniska',
      icon: '🔥',
      asset: 'hero_flame',
      imgSrc: ASSET_PATHS.hero_flame,
      unlockedByDefault: false,
      cost: 140,
      palette: {
        fur: '#eb5a28',
        furDark: '#9e2612',
        belly: '#ffe3b3',
        hat: '#5c1f24',
        hatTrim: '#ffae3b',
        accent: '#ff7b3b',
        wandTip: '#ffd26a',
        lightColor: '#ff964f',
        aura: 'rgba(255, 118, 56, 0.28)'
      }
    },
    {
      id: 'moon',
      name: 'Księżycowy',
      subtitle: 'Srebrna szata pełni',
      icon: '🌙',
      asset: 'hero_moon',
      imgSrc: ASSET_PATHS.hero_moon,
      unlockedByDefault: false,
      cost: 180,
      palette: {
        fur: '#8c94db',
        furDark: '#4f5494',
        belly: '#eef2ff',
        hat: '#232859',
        hatTrim: '#c7d6ff',
        accent: '#b7c9ff',
        wandTip: '#e5f0ff',
        lightColor: '#b9ccff',
        aura: 'rgba(176, 198, 255, 0.28)'
      }
    },
    {
      id: 'royal',
      name: 'Królewski',
      subtitle: 'Złota korona monarchy',
      icon: '👑',
      asset: 'hero_royal',
      imgSrc: ASSET_PATHS.hero_royal,
      unlockedByDefault: false,
      cost: 240,
      palette: {
        fur: '#f5b841',
        furDark: '#b87616',
        belly: '#fff9e6',
        hat: '#592363',
        hatTrim: '#ffe27a',
        accent: '#ffd95e',
        wandTip: '#fff5b8',
        lightColor: '#ffe07a',
        aura: 'rgba(255, 217, 94, 0.30)'
      }
    }
  ];

  const FOX_SKINS_BY_ID = Object.fromEntries(FOX_SKINS.map((s) => [s.id, s]));

  /* ==========================================================================
     2B. DRUŻYNA ZACZAROWANEJ POLANY — 7 ZWIERZĘCYCH BOHATERÓW
         (Startujemy z Liskiem + 6 unikalnych zwierząt pod różne archetypy!)
  ========================================================================== */

  const FOXES = [
    {
      id: 'star',
      icon: '🦊',
      species: 'Lis',
      archetype: 'Gwiezdny Mag',
      name: 'Lisek Gwiazdkowy',
      title: 'Gwiezdny Mag Polany',
      asset: 'hero_star',
      imgSrc: ASSET_PATHS.hero_star,
      startWeapon: 'starfall',
      startWeaponName: 'Deszcz Gwiazdek',
      unlockedByDefault: true,
      cost: 0,
      statChips: ['❤️ 116 HP', '⚔️ +18% DMG', '⏳ -10% CD', '🎨 6 Skórek'],
      perkShort: '116 HP • +18% DMG • -10% CD • +5% SPD • 6 skórek',
      perkDesc: 'Zbalansowany czarodziej polany i jedyny startowy bohater. Zaczyna ze 116 HP, +18% obrażeń, -10% czasu odnowienia, +14% obszaru i +5% szybkości, a jego wygląd można zmieniać aż 6 skórkami!',
      lore: 'Wychowany pod światłem letnich gwiazd, nosi kapelusz tkany z pyłu spadających komet i prowadzi całą leśną drużynę.',
      bonuses: {
        maxHpBonus: 16,
        speedMult: 1.05,
        dmgMult: 1.18,
        dmgTakenMult: 1.0,
        areaMult: 1.14,
        cdMult: 0.90,
        dashCdMult: 0.95,
        critBonus: 0.08,
        luckBonus: 0.0,
        healBonusMult: 1.0,
        stardustMult: 1.0,
        extraRerolls: 0,
        extraBanishes: 0,
        slowOnHit: false,
        critBurn: false,
        dashStarClone: false
      },
      palette: {
        fur: '#f07b2d',
        furDark: '#c45418',
        belly: '#fff2d9',
        hat: '#2d3b7a',
        hatTrim: '#ffd875',
        accent: '#ffe484',
        wandTip: '#fff3a8',
        lightColor: '#ffd982',
        aura: 'rgba(255, 224, 130, 0.26)'
      }
    },
    {
      id: 'lynx',
      icon: '🐈',
      species: 'Ryś',
      archetype: 'Drapieżnik Wręcz',
      name: 'Ryś Jesienny',
      title: 'Drapieżny Zwiadowca Kniei',
      asset: 'hero_lynx',
      imgSrc: ASSET_PATHS.hero_lynx,
      startWeapon: 'claws',
      startWeaponName: 'Dzikie Pazurki',
      unlockedByDefault: false,
      cost: 90,
      statChips: ['❤️ 102 HP', '⚡ +18% SPD', '⚔️ +16% DMG', '🎯 +15% Kryt'],
      perkShort: '+18% SPD • +16% DMG • -14% CD • +15% Kryt • -25% Sus',
      perkDesc: 'Zwinny, agresywny łowca walki wręcz! Biega o 18% szybciej, tnie z +16% obrażeń i -14% krótszym odnowieniem, ma +15% szansy na kryty i błyskawiczny Sus (-25% CD).',
      lore: 'Cętkowany ryś z pędzelkami na uszach i bursztynowym szalikiem. Nie potrzebuje różdżki — tnie powietrze ostrymi pazurkami.',
      bonuses: {
        maxHpBonus: 2,
        speedMult: 1.18,
        dmgMult: 1.16,
        dmgTakenMult: 1.0,
        areaMult: 1.10,
        cdMult: 0.86,
        dashCdMult: 0.75,
        critBonus: 0.15,
        luckBonus: 0.0,
        healBonusMult: 1.0,
        stardustMult: 1.0,
        extraRerolls: 0,
        extraBanishes: 0,
        slowOnHit: false,
        critBurn: false,
        dashStarClone: false
      },
      palette: {
        fur: '#d88c48',
        furDark: '#995520',
        belly: '#fff0d6',
        hat: '#c86228',
        hatTrim: '#f5b942',
        accent: '#ffad4d',
        wandTip: '#ff9642',
        lightColor: '#ffba6b',
        aura: 'rgba(255, 174, 92, 0.26)'
      }
    },
    {
      id: 'bear',
      icon: '🐻‍❄️',
      species: 'Niedźwiedź Polarny',
      archetype: 'Lodowa Forteca / Tank',
      name: 'Miś Polarny',
      title: 'Lodowa Forteca Polany',
      asset: 'hero_bear',
      imgSrc: ASSET_PATHS.hero_bear,
      startWeapon: 'dewnova',
      startWeaponName: 'Bańka Rosy',
      unlockedByDefault: false,
      cost: 150,
      statChips: ['❤️ 155 HP', '🛡️ -15% Obr.', '🌀 +18% AoE', '🐢 -8% SPD'],
      perkShort: '155 HP • -15% otrzym. obrażeń • +18% AoE • Mroźny pancerz',
      perkDesc: 'Niepowstrzymany puchaty tank! Zaczyna ze 155 HP i grubym futrem (-15% otrzymywanych obrażeń) oraz +18% zasięgu aur, kosztem nieco wolniejszego chodu (-8% SPD). Każde trafienie schładza wrogów!',
      lore: 'W ciepłej wełnianej czapce z pomponem i z lodową tarczą śnieżynki przyjmuje na siebie najcięższe fale cieni.',
      bonuses: {
        maxHpBonus: 55,
        speedMult: 0.92,
        dmgMult: 1.0,
        dmgTakenMult: 0.85,
        areaMult: 1.18,
        cdMult: 1.0,
        dashCdMult: 1.05,
        critBonus: 0.0,
        luckBonus: 0.0,
        healBonusMult: 1.0,
        stardustMult: 1.0,
        extraRerolls: 0,
        extraBanishes: 0,
        slowOnHit: true,
        slowFactor: 0.72,
        slowDuration: 2.0,
        critBurn: false,
        dashStarClone: false
      },
      palette: {
        fur: '#eef6ff',
        furDark: '#9bc4e6',
        belly: '#ffffff',
        hat: '#5c95cc',
        hatTrim: '#b8f4ff',
        accent: '#8ce8ff',
        wandTip: '#b5f6ff',
        lightColor: '#9beeff',
        aura: 'rgba(140, 232, 255, 0.28)'
      }
    },
    {
      id: 'raccoon',
      icon: '🦝',
      species: 'Szop Pracz',
      archetype: 'Alchemik Stref / DoT',
      name: 'Szop Alchemik',
      title: 'Mistrz Fiolek i Żaru',
      asset: 'hero_raccoon',
      imgSrc: ASSET_PATHS.hero_raccoon,
      startWeapon: 'lanterns',
      startWeaponName: 'Lampiony Ognia',
      unlockedByDefault: false,
      cost: 220,
      statChips: ['❤️ 96 HP', '⏳ -10% CD', '🌀 +16% AoE', '🔥 Kryt=Ogień'],
      perkShort: '-10% CD • +16% AoE • Kryty podpalają • +1 Wygnanie',
      perkDesc: 'Sprytny mistrz stref alchemicznych! Krótsze czasy odnowienia (-10% CD) i większy zasięg (+16% AoE) zmieniają arenę w morze płomieni. Trafienia krytyczne (+8%) podpalają wrogów!',
      lore: 'Z torbą pełną bulgoczących fiolek, pomarańczowym beretem i wiecznym lampionem zamienia każdą polanę w laboratorium żaru.',
      bonuses: {
        maxHpBonus: -4,
        speedMult: 1.04,
        dmgMult: 1.0,
        dmgTakenMult: 1.0,
        areaMult: 1.16,
        cdMult: 0.90,
        dashCdMult: 0.96,
        critBonus: 0.08,
        luckBonus: 0.0,
        healBonusMult: 1.0,
        stardustMult: 1.0,
        extraRerolls: 0,
        extraBanishes: 1,
        slowOnHit: false,
        critBurn: true,
        burnDpsPct: 0.24,
        burnDuration: 2.8,
        dashStarClone: false
      },
      palette: {
        fur: '#8b837d',
        furDark: '#47423e',
        belly: '#e6dfd5',
        hat: '#d97634',
        hatTrim: '#7ec850',
        accent: '#ff8a3b',
        wandTip: '#ffd26a',
        lightColor: '#ffa04f',
        aura: 'rgba(255, 138, 59, 0.28)'
      }
    },
    {
      id: 'hare',
      icon: '🐇',
      species: 'Zając',
      archetype: 'Księżycowy Zabójca',
      name: 'Zając Księżycowy',
      title: 'Błysk Srebrnych Sierpów',
      asset: 'hero_hare',
      imgSrc: ASSET_PATHS.hero_hare,
      startWeapon: 'crescents',
      startWeaponName: 'Księżycowe Sierpy',
      unlockedByDefault: false,
      cost: 300,
      statChips: ['❤️ 95 HP', '⚡ +18% SPD', '⚔️ +16% DMG', '🎯 +16% Kryt'],
      perkShort: '95 HP • +18% SPD • +16% DMG • +16% Kryt • Klon przy Susie',
      perkDesc: 'Klasyczny glass cannon o zawrotnej prędkości! Ma tylko 95 HP, ale zadaje +16% obrażeń, +16% kryta, biega o 18% szybciej, a każdy Sus (-25% CD) zostawia wybuchowego klona księżycowego!',
      lore: 'Biały zając z jednym klapniętym uszkiem i granatową peleryną konstelacji. Przeskakuje nad falami wrogów szybciej niż blask księżyca.',
      bonuses: {
        maxHpBonus: -5,
        speedMult: 1.18,
        dmgMult: 1.16,
        dmgTakenMult: 1.0,
        areaMult: 1.0,
        cdMult: 1.0,
        dashCdMult: 0.75,
        critBonus: 0.16,
        luckBonus: 0.0,
        healBonusMult: 1.0,
        stardustMult: 1.0,
        extraRerolls: 0,
        extraBanishes: 0,
        slowOnHit: false,
        critBurn: false,
        dashStarClone: true,
        cloneDamage: 108,
        cloneRadius: 155,
        cloneDelay: 0.58
      },
      palette: {
        fur: '#f0f0fa',
        furDark: '#a6aedb',
        belly: '#ffffff',
        hat: '#2b336b',
        hatTrim: '#ffe082',
        accent: '#b7c9ff',
        wandTip: '#e5f0ff',
        lightColor: '#b9ccff',
        aura: 'rgba(176, 198, 255, 0.28)'
      }
    },
    {
      id: 'beaver',
      icon: '🦫',
      species: 'Bóbr',
      archetype: 'Przywoływacz / Budowniczy',
      name: 'Bóbr Inżynier',
      title: 'Arcymistrz Wieżyczek i Roju',
      asset: 'hero_beaver',
      imgSrc: ASSET_PATHS.hero_beaver,
      startWeapon: 'totem',
      startWeaponName: 'Leśna Wieżyczka',
      unlockedByDefault: false,
      cost: 380,
      statChips: ['❤️ 120 HP', '🏰 +1 Wieża', '🐝 +2 Pszczółki', '✨ +20% Pyłu'],
      perkShort: '120 HP • +1 Wieżyczka • +10% mocy przywołańców • +20% Pyłu',
      perkDesc: 'Niezmordowany budowniczy leśnej fortecy! Zaczyna ze 120 HP, stawia o 1 dodatkową Wieżyczkę, wzywa +2 pszczółki i przyspiesza przywołańce o +10%. Zbiera +20% Pyłu i ma +1 Przelosowanie!',
      lore: 'W hełmie z żołędziowej czapeczki i mosiężnych goglach potrafi w sekundę wznieść obronną tamę z kryształowych wieżyczek.',
      bonuses: {
        maxHpBonus: 20,
        speedMult: 0.98,
        dmgMult: 1.0,
        dmgTakenMult: 1.0,
        areaMult: 1.05,
        cdMult: 1.0,
        dashCdMult: 0.98,
        critBonus: 0.04,
        luckBonus: 0.06,
        healBonusMult: 1.0,
        stardustMult: 1.20,
        extraRerolls: 1,
        extraBanishes: 0,
        extraTurrets: 1,
        extraBees: 2,
        summonPowerMult: 1.10,
        slowOnHit: false,
        critBurn: false,
        dashStarClone: false
      },
      palette: {
        fur: '#a86b3e',
        furDark: '#6b3f1f',
        belly: '#f5dec2',
        hat: '#8c5a2b',
        hatTrim: '#78e08f',
        accent: '#78f0a4',
        wandTip: '#9ef7be',
        lightColor: '#a6f5b8',
        aura: 'rgba(120, 240, 164, 0.28)'
      }
    },
    {
      id: 'badger',
      icon: '🦡',
      species: 'Borsuk',
      archetype: 'Kuchnia & Bruiser',
      name: 'Borsuk Kucharz',
      title: 'Mistrz Patelni i Uczty',
      asset: 'hero_badger',
      imgSrc: ASSET_PATHS.hero_badger,
      startWeapon: 'skillet',
      startWeaponName: 'Żeliwna Patelnia',
      unlockedByDefault: false,
      cost: 460,
      statChips: ['❤️ 120 HP', '🛡️ -7% Obr.', '🥞 +15% Leczenia', '🍀 +15% Szczęścia'],
      perkShort: '120 HP • -7% Obr. • +15% leczenia • +15% Szczęścia • +1 Przelos.',
      perkDesc: 'Twardy, serdeczny kucharz polany! Ma 120 HP, -7% otrzymywanych obrażeń, +6% kryta i +15% silniejsze leczenie z jagód i placków. Jego +15% Szczęścia sprzyja rzadkim kartom i skrzyniom!',
      lore: 'W śnieżnobiałej czapce kucharskiej i z ciężką żeliwną patelnią potrafi jednocześnie rozbić zastęp goblinów i usmażyć naleśniki.',
      bonuses: {
        maxHpBonus: 20,
        speedMult: 0.95,
        dmgMult: 1.0,
        dmgTakenMult: 0.93,
        areaMult: 1.04,
        cdMult: 1.0,
        dashCdMult: 1.0,
        critBonus: 0.06,
        luckBonus: 0.15,
        healBonusMult: 1.15,
        stardustMult: 1.05,
        extraRerolls: 1,
        extraBanishes: 0,
        slowOnHit: false,
        critBurn: false,
        dashStarClone: false
      },
      palette: {
        fur: '#646268',
        furDark: '#36343a',
        belly: '#f5f2eb',
        hat: '#ffffff',
        hatTrim: '#d94436',
        accent: '#ffd066',
        wandTip: '#ffe694',
        lightColor: '#ffd97a',
        aura: 'rgba(255, 208, 102, 0.28)'
      }
    }
  ];

  const FOXES_BY_ID = Object.fromEntries(FOXES.map((f) => [f.id, f]));

  /* ==========================================================================
     3. 5 ETAPÓW / BIOMÓW (KRAINY KRONIK — PO 8 PRZECIWNIKÓW + UNIKALNA ARCHITEKTURA!)
  ========================================================================== */

  const STAGES = [
    {
      id: 'meadow',
      index: 0,
      roman: 'I',
      name: 'Zaczarowana Polana',
      subtitle: 'Błękitna rzeka, drewniane mostki i słoneczne polanki',
      description: 'Wije się tędy turkusowy strumień z bajkowymi mostkami, a między polanami kryje się aż 8 gatunków leśnych stworków.',
      biomeStyle: 'meadow',
      archName: 'Rzeka & Drewniane Mostki',
      bgAsset: 'bg_meadow',
      bgSrc: ASSET_PATHS.bg_meadow,
      unlockedByDefault: true,
      unlockCost: 0,
      unlockByClearingStageId: null,
      nextStageId: 'autumn',
      miniBossId: 'mushroom_king',
      secondMiniBossId: 'mushroom_king',
      finalBossId: 'moon_owl',
      difficultyMult: 0.98,
      stardustMult: 1.0,
      xpMult: 1.0,
      enemyPool: ['slime', 'mushroom', 'moth', 'pinecone', 'toad', 'wasp', 'briar', 'acorn'],
      rareEnemyId: 'scarab',
      accentColor: '#7be08a',
      phaseLabels: [
        '☀️ Poranek nad Rzeką',
        '🌅 Złoty Zachód',
        '🌙 Księżycowa Noc',
        '🔮 Poświata Sowy'
      ]
    },
    {
      id: 'autumn',
      index: 1,
      roman: 'II',
      name: 'Bursztynowa Knieja',
      subtitle: 'Kamienne dziedzińce ruin i brukowane trakty klonów',
      description: 'Starożytne brukowane drogi łączą omszałe ruiny z czterema bramami. Pośród klonów polują dziki, kruki i dyniowe duszki.',
      biomeStyle: 'autumn',
      archName: 'Dziedzińce Ruin & Bramy',
      bgAsset: 'bg_autumn',
      bgSrc: ASSET_PATHS.bg_autumn,
      unlockedByDefault: false,
      unlockCost: 150,
      unlockByClearingStageId: 'meadow',
      nextStageId: 'crystal',
      miniBossId: 'mushroom_king',
      secondMiniBossId: 'moon_owl',
      finalBossId: 'autumn_ent',
      difficultyMult: 1.42,
      // Jesień: wolniejsze stwory i mniej pocisków, żeby dało się walczyć, a nie tylko uciekać
      enemySpeedMult: 0.86,
      enemyChargeMult: 0.82,
      enemyFireGapMult: 1.6,
      enemyShotSpeedMult: 0.85,
      enemyShotCap: 36,
      enemyShooterCap: 7,      // tylu strzelców naraz może być na mapie
      bossShooterCap: 3,       // ...a w czasie walki z bossem tylu
      bossShotCap: 18,
      bossWaveMult: 0.6,       // mniejsze fale w czasie walki z bossem
      stardustMult: 1.45,
      xpMult: 1.06,
      enemyPool: ['acorn', 'hedgehog', 'pinecone', 'crow', 'pumpkin', 'boar', 'lantern', 'mushroom'],
      rareEnemyId: 'scarab',
      accentColor: '#f5a142',
      phaseLabels: [
        '🍂 Złote Ruiny',
        '🌇 Miedziany Zmierzch',
        '🏮 Noc Lampionów',
        '🌳 Przebudzenie Enta'
      ]
    },
    {
      id: 'crystal',
      index: 2,
      roman: 'III',
      name: 'Kryształowa Grota Świetlików',
      subtitle: 'Podziemne sale jaskiń połączone mostami kryształów',
      description: 'Sieć podziemnych komnat oddzielonych ametystowymi rozpadlinami i świetlistymi korytarzami. W głębi czeka Kryształowy Smok.',
      biomeStyle: 'crystal',
      archName: 'Sale Jaskiń & Korytarze',
      bgAsset: 'bg_crystal',
      bgSrc: ASSET_PATHS.bg_crystal,
      unlockedByDefault: false,
      unlockCost: 300,
      unlockByClearingStageId: 'autumn',
      nextStageId: 'frost',
      miniBossId: 'moon_owl',
      secondMiniBossId: 'autumn_ent',
      finalBossId: 'crystal_dragon',
      difficultyMult: 2.60,
      stardustMult: 1.85,
      xpMult: 1.12,
      enemyPool: ['moth', 'crystal_wisp', 'lantern', 'bat', 'spider', 'toad', 'golem', 'beetle_tank'],
      rareEnemyId: 'scarab',
      accentColor: '#5be6ff',
      phaseLabels: [
        '💎 Sale Kryształów',
        '🌊 Turkusowe Mosty',
        '✨ Głębia Świetlików',
        '🐉 Ryk Smoka'
      ]
    },
    {
      id: 'frost',
      index: 3,
      roman: 'IV',
      name: 'Gwiezdny Szczyt Księżyca',
      subtitle: 'Śnieżne tarasy i lodowe mosty nad gwiezdną przepaścią',
      description: 'Wysokogórskie półki skalne rozdzielają bezdenne szczeliny lodowca spięte łukami szronu. Na szczycie włada Królowa Zorzy.',
      biomeStyle: 'frost',
      archName: 'Lodowcowe Tarasy & Mosty',
      bgAsset: 'bg_frost',
      bgSrc: ASSET_PATHS.bg_frost,
      unlockedByDefault: false,
      unlockCost: 480,
      unlockByClearingStageId: 'crystal',
      nextStageId: 'sky_citadel',
      miniBossId: 'crystal_dragon',
      secondMiniBossId: 'autumn_ent',
      finalBossId: 'aurora_queen',
      difficultyMult: 2.45,
      stardustMult: 2.25,
      xpMult: 1.18,
      enemyPool: ['spider', 'bat', 'yeti_cub', 'ice_spirit', 'golem', 'crystal_wisp', 'crow', 'beetle_tank'],
      rareEnemyId: 'scarab',
      accentColor: '#8dffdc',
      phaseLabels: [
        '❄️ Lodowe Tarasy',
        '🌌 Blask Zorzy',
        '🌠 Gwiezdna Zamieć',
        '👑 Tron Królowej Zorzy'
      ]
    },
    {
      id: 'sky_citadel',
      index: 4,
      roman: 'V',
      name: 'Podniebna Cytadela Gwiazd',
      subtitle: 'Latające marmurowe wyspy i złote mosty nad chmurami',
      description: 'Endgame ponad obłokami! Starożytne świątynne wyspy połączone mostami ze światła gwiazd. Na końcu strzeże ich sam Astralny Feniks.',
      biomeStyle: 'sky',
      archName: 'Latające Wyspy & Mosty Gwiazd',
      bgAsset: 'bg_sky',
      bgSrc: ASSET_PATHS.bg_sky,
      unlockedByDefault: false,
      unlockCost: 680,
      unlockByClearingStageId: 'frost',
      nextStageId: null,
      miniBossId: 'crystal_dragon',
      secondMiniBossId: 'aurora_queen',
      finalBossId: 'astral_phoenix',
      difficultyMult: 3.10,
      stardustMult: 2.75,
      xpMult: 1.25,
      // Kolejność = tempo odblokowania w trakcie wyprawy: lekkie stwory na start, ciężkie konstrukty pod koniec
      enemyPool: ['crystal_wisp', 'sky_seraph', 'bat', 'star_hound', 'sun_construct', 'ice_spirit', 'sky_sentinel', 'golem'],
      rareEnemyId: 'scarab',
      accentColor: '#ffd978',
      phaseLabels: [
        '🏛️ Marmurowe Wyspy',
        '🌠 Złote Mosty Chmur',
        '✨ Zmierzch Konstelacji',
        '🔥 Przebudzenie Feniksa'
      ]
    }
  ];

  const STAGES_BY_ID = Object.fromEntries(STAGES.map((s) => [s.id, s]));

  /* ==========================================================================
     4. TRYBY DŁUGOŚCI WYPRAWY (6 / 12 / 18 MINUT + BOSS RUSH)
  ========================================================================== */

  const SESSION_MODES = [
    {
      id: 'classic',
      name: 'Wyprawa',
      badge: '12 min',
      icon: '🌙',
      durationSec: 720,
      xpRateMult: 1.0,
      spawnRateMult: 1.0,
      stardustMult: 1.25,
      miniBossFrac: 0.45,
      secondMiniBossFrac: null,
      description: 'Zbalansowana 12-minutowa wyprawa z czasem na legendarne ewolucje i solidną nagrodę Gwiezdnego Pyłu.'
    },
    {
      id: 'boss_rush',
      name: 'Polowanie na Bossów',
      badge: '6 Bossów',
      icon: '⚔️',
      durationSec: 360,
      xpRateMult: 2.35,
      spawnRateMult: 1.10,
      stardustMult: 0.88,
      bossHpMult: 0.80,
      isBossRush: true,
      miniBossFrac: null,
      secondMiniBossFrac: null,
      description: 'Intensywny 6-minutowy Boss Rush! Wszyscy 6 Bossów jeden po drugim (aż po Astralnego Feniksa!) z gwarantowaną skrzynią po każdym pokonaniu.'
    }
  ];

  const SESSION_MODES_BY_ID = Object.fromEntries(SESSION_MODES.map((m) => [m.id, m]));

  /* ==========================================================================
     5. 10 BRONI / ZAKLĘĆ (POZ. 1–5 + PAROWANIE DO EWOLUCJI)
  ========================================================================== */

  const WEAPONS = {
    fireflies: {
      id: 'fireflies',
      name: 'Krążące Świetliki',
      icon: '✨',
      color: '#ffe066',
      glowColor: 'rgba(255, 224, 102, 0.55)',
      maxLevel: 5,
      kind: 'weapon',
      pairPassiveId: 'tome',
      evolutionId: 'sun_crown',
      shortDesc: 'Złote świetliki orbitują wokół bohatera, raniąc i odpychając wrogów.',
      levelDescs: [
        'Przyzywa 2 świetliki krążące wokół bohatera i raniące każdego napotkanego wroga.',
        '+1 świetlik (3), szerszy promień orbity i +22% obrażeń.',
        '+1 świetlik (4), szybszy obrót i +24% obrażeń.',
        '+1 świetlik (5), większa świetlista aura i +26% obrażeń.',
        '6 świetlików z iskrowym rozbłyskiem przy każdym trafieniu i +32% obrażeń!'
      ],
      stats: [
        { count: 2, damage: 36, orbitRadius: 78, orbitSpeed: 3.80, hitRadius: 27, hitCd: 0.30 },
        { count: 3, damage: 48, orbitRadius: 88, orbitSpeed: 4.15, hitRadius: 30, hitCd: 0.28 },
        { count: 4, damage: 62, orbitRadius: 98, orbitSpeed: 4.50, hitRadius: 33, hitCd: 0.26 },
        { count: 5, damage: 78, orbitRadius: 108, orbitSpeed: 4.85, hitRadius: 36, hitCd: 0.24 },
        { count: 6, damage: 98, orbitRadius: 118, orbitSpeed: 5.25, hitRadius: 40, hitCd: 0.22, sparkBurst: true }
      ]
    },

    boomerang: {
      id: 'boomerang',
      name: 'Liściasty Bumerang',
      icon: '🍃',
      iconSrc: ASSET_PATHS.wpn_boomerang,
      color: '#ff9d47',
      glowColor: 'rgba(255, 157, 71, 0.52)',
      maxLevel: 5,
      kind: 'weapon',
      pairPassiveId: 'windcloak',
      evolutionId: 'season_cyclone',
      shortDesc: 'Rzuca wirujący liść, który przeszywa wrogów i wraca jak bumerang.',
      levelDescs: [
        'Rzuca zaczarowany liść, który przeszywa przeciwników w locie i wraca do bohatera.',
        'Rzuca 2 liście jednocześnie oraz zwiększa obrażenia o +25%.',
        'Większe ostrza liści, dalszy zasięg rzutu i +24% obrażeń.',
        'Rzuca 3 liście z krótszym czasem odnowienia i szybszym powrotem.',
        '4 złote wirujące liście przecinające hordę na wylot z +34% obrażeń!'
      ],
      stats: [
        { count: 1, damage: 22, cooldown: 1.55, speed: 460, range: 290, radius: 19 },
        { count: 2, damage: 28, cooldown: 1.45, speed: 490, range: 320, radius: 21 },
        { count: 2, damage: 35, cooldown: 1.35, speed: 520, range: 365, radius: 24 },
        { count: 3, damage: 41, cooldown: 1.22, speed: 555, range: 390, radius: 26 },
        { count: 4, damage: 55, cooldown: 1.08, speed: 600, range: 430, radius: 29 }
      ]
    },

    starfall: {
      id: 'starfall',
      name: 'Deszcz Gwiazdek',
      icon: '🌠',
      color: '#ffd670',
      glowColor: 'rgba(255, 214, 112, 0.58)',
      maxLevel: 5,
      kind: 'weapon',
      pairPassiveId: 'clover',
      evolutionId: 'supernova_rain',
      shortDesc: 'Spadające gwiazdy uderzają w skupiska wrogów falą wybuchu.',
      levelDescs: [
        'Spadająca gwiazda uderza w skupisko wrogów z falą uderzeniową.',
        '2 spadające gwiazdki naraz oraz +25% obrażeń obszarowych.',
        'Szerszy krąg eksplozji i krótszy czas odnowienia zaklęcia.',
        '3 gwiazdki z potężnym uderzeniem i +28% obrażeń.',
        '4 rozbłyskujące supernowe zalewające polanę gwiezdnym ogniem!'
      ],
      stats: [
        { count: 1, damage: 40, cooldown: 1.78, radius: 78 },
        { count: 2, damage: 47, cooldown: 1.72, radius: 85 },
        { count: 2, damage: 56, cooldown: 1.58, radius: 96 },
        { count: 3, damage: 70, cooldown: 1.48, radius: 108 },
        { count: 4, damage: 90, cooldown: 1.38, radius: 122 }
      ]
    },

    dewnova: {
      id: 'dewnova',
      name: 'Bańka Rosy',
      icon: '🫧',
      color: '#7ce8ff',
      glowColor: 'rgba(124, 232, 255, 0.52)',
      maxLevel: 5,
      kind: 'weapon',
      pairPassiveId: 'honeyheart',
      evolutionId: 'eternal_frost',
      shortDesc: 'Pulsujący pierścień mroźnej rosy odpycha i spowalnia pobliskich wrogów.',
      levelDescs: [
        'Wysyła pierścień zimnej rosy, który rani, spowalnia i odpycha pobliskich wrogów.',
        '+24% zasięgu fali oraz +24% obrażeń od szronu.',
        'Częstszy puls rosy oraz silniejsze odrzucenie przeciwników.',
        'Dłuższe spowolnienie, szerszy krąg i +28% obrażeń.',
        'Podwójna fala mroźnej rosy o ogromnym promieniu i lodowym odrzucie!'
      ],
      stats: [
        { pulses: 1, damage: 27, cooldown: 2.4, radius: 135, slowDuration: 2.0, knockback: 145 },
        { pulses: 1, damage: 34, cooldown: 2.25, radius: 162, slowDuration: 2.2, knockback: 165 },
        { pulses: 1, damage: 42, cooldown: 2.0, radius: 185, slowDuration: 2.5, knockback: 200 },
        { pulses: 1, damage: 54, cooldown: 1.85, radius: 210, slowDuration: 3.0, knockback: 225 },
        { pulses: 2, damage: 68, cooldown: 1.68, radius: 240, slowDuration: 3.4, knockback: 260 }
      ]
    },

    lightning: {
      id: 'lightning',
      name: 'Łańcuch Iskier',
      icon: '⚡',
      color: '#b89cff',
      glowColor: 'rgba(184, 156, 255, 0.58)',
      maxLevel: 5,
      kind: 'weapon',
      pairPassiveId: 'magnet',
      evolutionId: 'fairy_storm',
      shortDesc: 'Złoto-fioletowa błyskawica przeskakuje łańcuchowo między wrogami.',
      levelDescs: [
        'Strzela magiczną błyskawicą przeskakującą między 3 pobliskimi wrogami.',
        '4 przeskoki łańcucha oraz +24% obrażeń od wyładowania.',
        '5 przeskoków i znacznie większy zasięg przeskoku iskier.',
        '6 przeskoków, szybsze odnowienie i +28% obrażeń.',
        '8 przeskoków potężnej burzy z podwójnym wyładowaniem!'
      ],
      stats: [
        { chains: 3, bolts: 1, damage: 30, cooldown: 1.78, jumpRange: 180 },
        { chains: 4, bolts: 1, damage: 38, cooldown: 1.68, jumpRange: 205 },
        { chains: 5, bolts: 1, damage: 47, cooldown: 1.55, jumpRange: 240 },
        { chains: 6, bolts: 1, damage: 58, cooldown: 1.40, jumpRange: 265 },
        { chains: 8, bolts: 2, damage: 72, cooldown: 1.26, jumpRange: 295 }
      ]
    },

    acorns: {
      id: 'acorns',
      name: 'Żołędziowe Duchy',
      icon: '🌰',
      iconSrc: ASSET_PATHS.wpn_acorn,
      color: '#a3e672',
      glowColor: 'rgba(163, 230, 114, 0.52)',
      maxLevel: 5,
      kind: 'weapon',
      pairPassiveId: 'powercrystal',
      evolutionId: 'ancient_oak',
      shortDesc: 'Samonaprowadzające leśne duszki wybuchają chmurą magicznych płatków.',
      levelDescs: [
        'Wypuszcza 2 samonaprowadzające duchy eksplodujące płatkami przy trafieniu.',
        '3 duchy w salwie oraz +22% obrażeń wybuchu.',
        'Większy promień eksplozji i szybszy pościg za celem.',
        '4 duchy z krótszym czasem odnowienia i +28% obrażeń.',
        '6 duchów tworzących nieustanną kwiecistą nawałnicę!'
      ],
      stats: [
        { count: 2, damage: 20, cooldown: 1.85, speed: 340, explosionRadius: 56 },
        { count: 3, damage: 25, cooldown: 1.75, speed: 365, explosionRadius: 64 },
        { count: 3, damage: 32, cooldown: 1.62, speed: 410, explosionRadius: 78 },
        { count: 4, damage: 41, cooldown: 1.45, speed: 435, explosionRadius: 86 },
        { count: 6, damage: 52, cooldown: 1.3, speed: 470, explosionRadius: 98 }
      ]
    },

    lanterns: {
      id: 'lanterns',
      name: 'Lampiony Ognia',
      icon: '🏮',
      iconSrc: ASSET_PATHS.wpn_lantern,
      color: '#ff7d3b',
      glowColor: 'rgba(255, 125, 59, 0.58)',
      maxLevel: 5,
      kind: 'weapon',
      pairPassiveId: 'moonamulet',
      evolutionId: 'phoenix_lantern',
      shortDesc: 'Rzuca płonące lampiony, które rozlewają na ziemi kręgi ciepłego ognia.',
      levelDescs: [
        'Rzuca ognisty lampion zostawiający na 3 s pulsującą kałużę płomieni.',
        '2 lampiony na rzut oraz +24% obrażeń od ognia.',
        'Większe ogniste kręgi i dłuższy czas płonięcia (4 s).',
        '3 lampiony, szybsze odnowienie i +26% obrażeń.',
        '4 wielkie lampiony tworzące płonące morze żaru z wybuchem przy uderzeniu!'
      ],
      stats: [
        { count: 1, impactDamage: 19, tickDamage: 9, cooldown: 2.45, poolRadius: 64, poolDuration: 2.8 },
        { count: 2, impactDamage: 24, tickDamage: 12, cooldown: 2.28, poolRadius: 72, poolDuration: 3.1 },
        { count: 2, impactDamage: 31, tickDamage: 16, cooldown: 2.12, poolRadius: 86, poolDuration: 3.8 },
        { count: 3, impactDamage: 39, tickDamage: 21, cooldown: 1.92, poolRadius: 96, poolDuration: 4.1 },
        { count: 4, impactDamage: 52, tickDamage: 27, cooldown: 1.74, poolRadius: 108, poolDuration: 4.6 }
      ]
    },

    crescents: {
      id: 'crescents',
      name: 'Księżycowe Sierpy',
      icon: '🌙',
      color: '#b4d2ff',
      glowColor: 'rgba(180, 210, 255, 0.58)',
      maxLevel: 5,
      kind: 'weapon',
      pairPassiveId: 'moonamulet',
      evolutionId: 'blood_eclipse',
      shortDesc: 'Tnie wrogów przed i za bohaterem lśniącymi półksiężycami o wysokiej szansie kryta.',
      levelDescs: [
        'Wystrzeliwuje srebrny półksiężyc przeszywający wrogów przed sobą (+14% kryt).',
        'Tnie jednocześnie przed i za bohaterem (+25% obrażeń).',
        'Szersze ostrza księżyca, większa przebijalność i szybsze cięcia.',
        'Wypuszcza po 2 sierpne fale w każdą stronę (+24% obrażeń).',
        'Księżycowy nów: 4 potężne, szerokie sierpy w obie strony o +26% szansie na kryt!'
      ],
      stats: [
        { count: 1, bidirectional: false, damage: 28, cooldown: 1.36, speed: 560, radius: 44, critBonus: 0.14 },
        { count: 2, bidirectional: true, damage: 35, cooldown: 1.30, speed: 585, radius: 47, critBonus: 0.17 },
        { count: 2, bidirectional: true, damage: 42, cooldown: 1.24, speed: 610, radius: 50, critBonus: 0.20 },
        { count: 4, bidirectional: true, damage: 50, cooldown: 1.18, speed: 630, radius: 54, critBonus: 0.23 },
        { count: 4, bidirectional: true, damage: 58, cooldown: 1.10, speed: 660, radius: 58, critBonus: 0.26 }
      ]
    },

    harp: {
      id: 'harp',
      name: 'Złota Harfa',
      icon: '🎵',
      color: '#f7d168',
      glowColor: 'rgba(247, 209, 104, 0.56)',
      maxLevel: 5,
      kind: 'weapon',
      pairPassiveId: 'dustpouch',
      evolutionId: 'astral_symphony',
      shortDesc: 'Gra rytmiczne arpeggio świecących nut lecących wachlarzem w stronę wrogów — przebija i osłabia ich pancerz!',
      levelDescs: [
        'Szarpie struny harfy, posyłając falującą salwę 4 przebijających nut ♪ ♫ w grupę wrogów!',
        '5 nut w salwie, dalszy zasięg melodii oraz +22% obrażeń.',
        '6 szybszych nut, które osłabiają pancerz trafionych wrogów (+12% podatności) i przyspieszają bohatera!',
        '7 nut w szerokim wachlarzu harmonicznym z krótszym odnowieniem.',
        'Królewski koncert 9 lśniących nut przeszywających hordy i łamiących pancerz (+20% dmg)!'
      ],
      stats: [
        { notes: 4, damage: 28, cooldown: 1.65, speed: 460, range: 380, radius: 17, vulnerabilityPct: 0 },
        { notes: 5, damage: 34, cooldown: 1.54, speed: 485, range: 410, radius: 18, vulnerabilityPct: 0 },
        { notes: 6, damage: 41, cooldown: 1.42, speed: 510, range: 440, radius: 19, vulnerabilityPct: 0.12 },
        { notes: 7, damage: 49, cooldown: 1.30, speed: 535, range: 470, radius: 20, vulnerabilityPct: 0.16 },
        { notes: 9, damage: 58, cooldown: 1.18, speed: 560, range: 500, radius: 22, vulnerabilityPct: 0.20 }
      ]
    },

    bees: {
      id: 'bees',
      name: 'Rój Pszczółek',
      icon: '🐝',
      iconSrc: ASSET_PATHS.wpn_bee,
      color: '#ffd94a',
      glowColor: 'rgba(255, 217, 74, 0.55)',
      maxLevel: 5,
      kind: 'weapon',
      pairPassiveId: 'honeyheart',
      evolutionId: 'hive_queen',
      shortDesc: 'Zwinny rój bojowych pszczółek oblepia cele i kumuluje żądła (każde kolejne użądlenie zadaje coraz większe obrażenia!).',
      levelDescs: [
        'Przyzywa 4 złote pszczółki, które ścigają cele i kumulują żądła (+14% dmg za każde kolejne użądlenie, do 5×)!',
        '+2 pszczółki (6), szybszy lot oraz +24% obrażeń od użądleń.',
        '8 pszczółek z lepkim miodowym spowolnieniem i dłuższym czasem polowania.',
        '10 pszczółek z szybszym rojeniem i jeszcze groźniejszą furią żądeł!',
        'Królewski rój 12 zaciekłych pszczółek topiących bossy i elity kumulacją żądeł!'
      ],
      stats: [
        { count: 4, damage: 18, cooldown: 0.85, speed: 410, duration: 5.2, stingStackPct: 0.14 },
        { count: 6, damage: 23, cooldown: 0.78, speed: 445, duration: 5.6, stingStackPct: 0.14 },
        { count: 8, damage: 29, cooldown: 0.72, speed: 485, duration: 6.2, honeySlow: true, stingStackPct: 0.15 },
        { count: 10, damage: 36, cooldown: 0.65, speed: 520, duration: 6.6, honeySlow: true, stingStackPct: 0.16 },
        { count: 12, damage: 46, cooldown: 0.58, speed: 560, duration: 7.2, honeySlow: true, stingStackPct: 0.16 }
      ]
    },

    comet: {
      id: 'comet',
      name: 'Kometa Przeznaczenia',
      icon: '☄️',
      color: '#ff9666',
      glowColor: 'rgba(255, 150, 102, 0.62)',
      maxLevel: 5,
      kind: 'weapon',
      pairPassiveId: 'powercrystal',
      evolutionId: 'supernova_comet',
      shortDesc: 'Przyzywa potężną ognistą kometę z warkoczem gwiazd, która wybucha z falą uderzeniową.',
      levelDescs: [
        'Ciska ognistą kometę z gwiezdnym warkoczem w najgęstsze skupisko wrogów.',
        'Większy promień wybuchu, krótszy CD i +26% obrażeń kosmicznych.',
        'Wzywa 2 komety naraz, pozostawiające za sobą pas płonącego pyłu.',
        'Szybszy lot, potężna fala odrzutu i +28% obrażeń.',
        '3 gigantyczne komety przeznaczenia rozrywające hordy w kaskadzie meteorów!'
      ],
      stats: [
        { count: 1, damage: 46, cooldown: 2.35, speed: 470, radius: 74, trailDamage: 14 },
        { count: 1, damage: 58, cooldown: 2.15, speed: 500, radius: 86, trailDamage: 18 },
        { count: 2, damage: 68, cooldown: 1.98, speed: 530, radius: 96, trailDamage: 22 },
        { count: 2, damage: 86, cooldown: 1.78, speed: 565, radius: 108, trailDamage: 28 },
        { count: 3, damage: 108, cooldown: 1.56, speed: 610, radius: 124, trailDamage: 36 }
      ]
    },

    prism: {
      id: 'prism',
      name: 'Pryzmat Światła',
      icon: '🌈',
      color: '#8af5ff',
      glowColor: 'rgba(138, 245, 255, 0.64)',
      maxLevel: 5,
      kind: 'weapon',
      pairPassiveId: 'tome',
      evolutionId: 'celestial_beam',
      shortDesc: 'Rozszczepia światło na przebijające tęczowe promienie przecinające wrogów na wylot.',
      levelDescs: [
        'Wystrzeliwuje 2 przebijające tęczowe promienie w stronę najbliższego wroga.',
        'Rozszczepia wiązkę na 3 promienie i zwiększa obrażenia o +24%.',
        'Szersze wiązki pryzmatu o większym zasięgu i szybszym ładowaniu.',
        '4 promienie odbijające się światłem gwiazd (+28% obrażeń).',
        '5 potężnych wiązek pryzmatu przeszywających całą arenę na wskroś!'
      ],
      stats: [
        { beams: 2, damage: 26, cooldown: 1.85, range: 340, width: 22 },
        { beams: 3, damage: 32, cooldown: 1.72, range: 375, width: 25 },
        { beams: 3, damage: 40, cooldown: 1.58, range: 420, width: 29 },
        { beams: 4, damage: 51, cooldown: 1.44, range: 460, width: 32 },
        { beams: 5, damage: 64, cooldown: 1.28, range: 510, width: 36 }
      ]
    },

    claws: {
      id: 'claws',
      name: 'Dzikie Pazurki',
      icon: '🐾',
      iconSrc: ASSET_PATHS.wpn_claw_slash,
      color: '#ff9468',
      glowColor: 'rgba(255, 148, 104, 0.56)',
      maxLevel: 5,
      kind: 'weapon',
      pairPassiveId: 'clover',
      evolutionId: 'feral_claws',
      shortDesc: 'Bardzo silne fizyczne cięcia pazurkami w kierunku ruchu — na początku wąskie i celowane, a z awansem rosną w szeroki wir!',
      levelDescs: [
        'Celne, bardzo mocne cięcie pazurkami w przód (wąski kąt ~40°, +25% szansy kryta — wymaga trafienia!).',
        'Szerszy łuk (~60°), dłuższy zasięg, +17% obrażeń i krwawienie ran.',
        'Podwójne krzyżowe cięcie pazurkami (~80° każde) z głębszym krwawieniem.',
        'Szeroka seria 3 cięć (~105°) obejmująca front i boki bohatera!',
        'Potężna nawałnica 3 szerokich cięć (~135°) tnąca wrogów niemal dookoła!'
      ],
      stats: [
        { slashes: 1, damage: 58, cooldown: 0.74, range: 102, arcWidth: 0.68, critBonus: 0.25, bleedDps: 0 },
        { slashes: 1, damage: 68, cooldown: 0.70, range: 118, arcWidth: 1.05, critBonus: 0.27, bleedDps: 12 },
        { slashes: 2, damage: 80, cooldown: 0.66, range: 134, arcWidth: 1.40, critBonus: 0.29, bleedDps: 18 },
        { slashes: 3, damage: 92, cooldown: 0.62, range: 152, arcWidth: 1.85, critBonus: 0.31, bleedDps: 25 },
        { slashes: 3, damage: 106, cooldown: 0.58, range: 172, arcWidth: 2.35, critBonus: 0.34, bleedDps: 34 }
      ]
    },

    tailwhip: {
      id: 'tailwhip',
      name: 'Kita Ducha Lisicy',
      icon: '🦊',
      iconSrc: ASSET_PATHS.wpn_tail_sweep,
      color: '#f28b3c',
      glowColor: 'rgba(242, 139, 60, 0.54)',
      maxLevel: 5,
      kind: 'weapon',
      pairPassiveId: 'windcloak',
      evolutionId: 'nine_tails',
      shortDesc: 'Opiekuńczy duch Liska wspiera bohatera mocnym zamachem puszystej kity za plecami — zaczyna od zwartego smagnięcia (60°), a na Poz. 5 wymiata prawie 360°!',
      levelDescs: [
        'Opiekuńczy duch Liska osłania plecy bohatera zwartym smagnięciem kity (kąt 60°, silny odrzut przy ucieczce!).',
        'Szerszy łuk zamachu za plecami bohatera (100°), większy zasięg i +18% obrażeń.',
        'Zamach półkolisty (155°) wzbijający tuman kurzu i wirujące liście.',
        'Szeroki zamach 240° wymiatający całe grupy wrogów po bokach!',
        'Potężny piruet 330° świetlistej kity — niemal pełne 360° z ogromnym odrzutem!'
      ],
      stats: [
        { sweeps: 1, damage: 66, cooldown: 1.08, radius: 98, arcRad: 1.05, knockback: 265 },
        { sweeps: 1, damage: 78, cooldown: 1.02, radius: 116, arcRad: 1.75, knockback: 295 },
        { sweeps: 1, damage: 92, cooldown: 0.96, radius: 134, arcRad: 2.70, knockback: 325 },
        { sweeps: 1, damage: 106, cooldown: 0.90, radius: 154, arcRad: 4.15, knockback: 360 },
        { sweeps: 1, damage: 122, cooldown: 0.84, radius: 174, arcRad: 5.75, knockback: 400 }
      ]
    },

    skillet: {
      id: 'skillet',
      name: 'Żeliwna Patelnia',
      icon: '🍳',
      iconSrc: ASSET_PATHS.wpn_skillet,
      color: '#cfd6e2',
      glowColor: 'rgba(207, 214, 226, 0.50)',
      maxLevel: 5,
      kind: 'weapon',
      pairPassiveId: 'honeyheart',
      evolutionId: 'golden_wok',
      shortDesc: 'Ciężka kucharska patelnia prosto z leśnej kuchni! Twardy cios „BONK!” ogłusza wrogów i odbija ich pociski jak paletka!',
      levelDescs: [
        'Twarde „BONK!” żeliwną patelnią przed sobą — ogłusza wrogów (0.65s) i odbija wrogie pociski!',
        'Większa patelnia, dłuższe ogłuszenie (0.8s) i +24% obrażeń.',
        'Szybszy zamach, szerszy łuk (130°) i 3.5× obrażenia odbitych pocisków!',
        'Podwójny oburęczny zamach patelnią (przód + bok) z mocnym odrzutem!',
        'Mistrzowski grzmot patelnią: 1.0s ogłuszenia, ogromne obrażenia i pełna obrona przed pociskami!'
      ],
      stats: [
        { swings: 1, damage: 48, cooldown: 1.38, range: 102, arcWidth: 1.45, stunDur: 0.65, knockback: 250, deflectMult: 3.0 },
        { swings: 1, damage: 60, cooldown: 1.28, range: 118, arcWidth: 1.75, stunDur: 0.80, knockback: 285, deflectMult: 3.2 },
        { swings: 1, damage: 74, cooldown: 1.18, range: 132, arcWidth: 2.25, stunDur: 0.88, knockback: 320, deflectMult: 3.5 },
        { swings: 2, damage: 84, cooldown: 1.10, range: 146, arcWidth: 2.55, stunDur: 0.95, knockback: 350, deflectMult: 3.8 },
        { swings: 2, damage: 102, cooldown: 1.00, range: 162, arcWidth: 2.95, stunDur: 1.05, knockback: 390, deflectMult: 4.2 }
      ]
    },

    duck: {
      id: 'duck',
      name: 'Gumowa Kaczuszka',
      icon: '🦆',
      iconSrc: ASSET_PATHS.wpn_duck,
      color: '#ffe042',
      glowColor: 'rgba(255, 224, 66, 0.56)',
      maxLevel: 5,
      kind: 'weapon',
      pairPassiveId: 'windcloak',
      evolutionId: 'viking_ducks',
      shortDesc: 'Znaleziona w strumyku! Odbija się rykoszetem od krawędzi ekranu, ścian i drzew z piskiem „KWAK!” — każde odbicie ją wzmacnia!',
      levelDescs: [
        'Wypuszcza gumową kaczuszkę odbijającą się 5× po planszy (+18% dmg za każde odbicie!).',
        'Więcej odbić (7×), wyższa prędkość i +24% obrażeń bazowych.',
        '2 piszczące kaczuszki naraz rozbijające się między przeszkodami!',
        'Kaczuszki są większe, odbijają się 9× i mocniej odrzucają wrogów!',
        '3 turbo-kaczuszki (11 odbić każda, maks. +220% bonusu odbić) zamieniające ekran w szalony pinball!'
      ],
      stats: [
        { count: 1, damage: 28, cooldown: 1.95, speed: 375, bounces: 5, radius: 17, bounceDmgPct: 0.18, maxBounceMult: 3.2 },
        { count: 1, damage: 35, cooldown: 1.80, speed: 410, bounces: 7, radius: 19, bounceDmgPct: 0.20, maxBounceMult: 3.2 },
        { count: 2, damage: 40, cooldown: 1.68, speed: 435, bounces: 7, radius: 20, bounceDmgPct: 0.21, maxBounceMult: 3.2 },
        { count: 2, damage: 48, cooldown: 1.54, speed: 465, bounces: 9, radius: 22, bounceDmgPct: 0.22, maxBounceMult: 3.2 },
        { count: 3, damage: 56, cooldown: 1.40, speed: 495, bounces: 11, radius: 24, bounceDmgPct: 0.24, maxBounceMult: 3.2 }
      ]
    },

    banana: {
      id: 'banana',
      name: 'Skórka od Banana',
      icon: '🍌',
      iconSrc: ASSET_PATHS.wpn_banana,
      color: '#ffe458',
      glowColor: 'rgba(255, 228, 88, 0.54)',
      maxLevel: 5,
      kind: 'weapon',
      pairPassiveId: 'dustpouch',
      evolutionId: 'royal_slip',
      shortDesc: 'Wypadła wędrownemu kupcowi! Wróg, który na nią wejdzie, wywraca się i ślizga jak kula do kręgli, taranując innych!',
      levelDescs: [
        'Rzuca za siebie skórkę banana — poślizgnięty wróg sunie i taranuje kolegów na swojej drodze!',
        '2 skórki naraz, dłuższy poślizg i +28% obrażeń zderzeniowych w kręgle.',
        'Szybsze rzucanie, większa strefa poślizgu i dłuższy czas leżenia na ziemi.',
        '3 skórki tworzące śliską pułapkę z potężnym impetem zderzeń!',
        '4 złote skórki banana zamieniające pogoń hordy w totalną kręgielnię!'
      ],
      stats: [
        { count: 1, damage: 40, slipDmg: 56, cooldown: 1.70, radius: 27, life: 9.5, slipDur: 0.85, slipSpeed: 435 },
        { count: 2, damage: 50, slipDmg: 70, cooldown: 1.56, radius: 30, life: 10.5, slipDur: 0.94, slipSpeed: 470 },
        { count: 2, damage: 60, slipDmg: 88, cooldown: 1.44, radius: 33, life: 11.5, slipDur: 1.04, slipSpeed: 505 },
        { count: 3, damage: 70, slipDmg: 104, cooldown: 1.32, radius: 36, life: 12.5, slipDur: 1.12, slipSpeed: 540 },
        { count: 4, damage: 84, slipDmg: 126, cooldown: 1.20, radius: 39, life: 14.0, slipDur: 1.22, slipSpeed: 575 }
      ]
    },

    slipper: {
      id: 'slipper',
      name: 'Kapeć Babci',
      icon: '🥿',
      iconSrc: ASSET_PATHS.wpn_slipper,
      color: '#f27988',
      glowColor: 'rgba(242, 121, 136, 0.56)',
      maxLevel: 5,
      kind: 'weapon',
      pairPassiveId: 'powercrystal',
      evolutionId: 'golden_slippers',
      shortDesc: 'Przed kapciem nie uciekniesz! Zawsze namierza bossa lub najsilniejszego wroga (ignoruje ściany) z gwarantowanym krytem „KLAP!”',
      levelDescs: [
        'Obracający się kapeć bezbłędnie trafia najgroźniejszego wroga na ekranie ze 100% krytem!',
        'Szybszy lot, +25% obrażeń i odbija się jeszcze w drugiego wroga!',
        'Krótszy czas odnowienia i potężniejsze klapnięcie przeciwko bossom i elitom!',
        'Rzut 2 kapciami naraz (lewy + prawy!) przeskakującymi między elitami.',
        'Salwa 2 ekspresowych kapci (3 trafienia każdy) — koszmar każdego bossa!'
      ],
      stats: [
        { count: 1, damage: 40, cooldown: 1.98, speed: 590, chains: 1, radius: 18, vulnDur: 0, vulnPct: 0 },
        { count: 1, damage: 50, cooldown: 1.84, speed: 635, chains: 2, radius: 19, vulnDur: 0, vulnPct: 0 },
        { count: 1, damage: 62, cooldown: 1.66, speed: 680, chains: 2, radius: 21, vulnDur: 2.0, vulnPct: 0.12 },
        { count: 2, damage: 70, cooldown: 1.56, speed: 710, chains: 2, radius: 22, vulnDur: 2.5, vulnPct: 0.16 },
        { count: 2, damage: 84, cooldown: 1.42, speed: 750, chains: 3, radius: 24, vulnDur: 3.0, vulnPct: 0.20 }
      ]
    },

    puffball: {
      id: 'puffball',
      name: 'Skacząca Purchawka',
      icon: '🍄',
      iconSrc: ASSET_PATHS.wpn_puffball,
      color: '#a8de68',
      glowColor: 'rgba(168, 222, 104, 0.54)',
      maxLevel: 5,
      kind: 'weapon',
      pairPassiveId: 'moonamulet',
      evolutionId: 'mega_puffball',
      shortDesc: 'Prawdziwa leśna purchawka! Podskakuje po wrogach z dźwiękiem „PUF!” i zostawia chmury zarodników, które spowalniają i dezorientują!',
      levelDescs: [
        'Kopie grzyba-purchawkę (2 podskoki), który zostawia chmury zarodników spowalniające i mącące w głowach.',
        '3 podskoki, szersze chmury i +28% obrażeń w czasie.',
        '2 purchawki naraz zasnuwające okolicę zieloną mgiełką zarodników!',
        'Większe chmury (4 podskoki) utrzymujące się dłużej i mocniej dezorientujące wrogów.',
        '3 skaczące purchawki zamieniające polanę w gęsty, obezwładniający obłok zarodników!'
      ],
      stats: [
        { count: 1, damage: 22, cloudDps: 14, cooldown: 2.10, hops: 2, cloudRadius: 68, cloudDur: 3.2, speed: 340 },
        { count: 1, damage: 27, cloudDps: 19, cooldown: 1.95, hops: 3, cloudRadius: 80, cloudDur: 3.6, speed: 360 },
        { count: 2, damage: 32, cloudDps: 24, cooldown: 1.82, hops: 3, cloudRadius: 88, cloudDur: 4.0, speed: 380 },
        { count: 2, damage: 38, cloudDps: 29, cooldown: 1.68, hops: 4, cloudRadius: 98, cloudDur: 4.4, speed: 400 },
        { count: 3, damage: 46, cloudDps: 34, cooldown: 1.55, hops: 4, cloudRadius: 110, cloudDur: 4.8, speed: 420 }
      ]
    },

    broom: {
      id: 'broom',
      name: 'Zbuntowana Miotła',
      icon: '🧹',
      iconSrc: ASSET_PATHS.wpn_broom,
      color: '#e6b873',
      glowColor: 'rgba(230, 184, 115, 0.52)',
      maxLevel: 5,
      kind: 'weapon',
      pairPassiveId: 'magnet',
      evolutionId: 'tidy_tornado',
      shortDesc: 'Ożywiona miotła sama lata wokół bohatera, zamiata wrogów na jedną ciasną kupkę i podmiata kryształki XP prosto pod łapki!',
      levelDescs: [
        'Miotła krąży wokół bohatera, zadaje obrażenia, zgarnia pobliskie XP i zamiata wrogów do kupy.',
        'Szybsze obroty, szerszy zasięg zamiatania (+25%) i +30% obrażeń.',
        '2 zbuntowane miotły sprzątające wrogów i kryształki po obu stronach!',
        'Jeszcze mocniejsze grupowanie wrogów + wciąganie jagód i XP z daleka.',
        '3 wściekłe miotły robiące błyskawiczny porządek na całej polanie!'
      ],
      stats: [
        { count: 1, damage: 39, orbitRadius: 98, orbitSpeed: 3.05, hitRadius: 36, pullRadius: 145, hitCd: 0.30 },
        { count: 1, damage: 51, orbitRadius: 110, orbitSpeed: 3.40, hitRadius: 40, pullRadius: 175, hitCd: 0.27 },
        { count: 2, damage: 64, orbitRadius: 120, orbitSpeed: 3.75, hitRadius: 42, pullRadius: 205, hitCd: 0.25 },
        { count: 2, damage: 78, orbitRadius: 130, orbitSpeed: 4.15, hitRadius: 46, pullRadius: 240, hitCd: 0.23 },
        { count: 3, damage: 95, orbitRadius: 140, orbitSpeed: 4.55, hitRadius: 50, pullRadius: 280, hitCd: 0.21 }
      ]
    },

    totem: {
      id: 'totem',
      name: 'Leśna Wieżyczka',
      icon: '🏰',
      iconSrc: ASSET_PATHS.wpn_turret_base,
      color: '#5be8a8',
      glowColor: 'rgba(91, 232, 168, 0.56)',
      maxLevel: 5,
      kind: 'weapon',
      pairPassiveId: 'tome',
      evolutionId: 'grove_citadel',
      shortDesc: 'Przywoływacz (Summoner)! Stawia na polanie runiczną drewniano-kryształową wieżyczkę, która sama namierza i ostrzeliwuje hordy!',
      levelDescs: [
        'Stawia na ziemi runiczną wieżyczkę (12 s), która sama celuje i strzela kryształowymi pociskami!',
        'Do 2 aktywnych wieżyczek naraz, szybszy ostrzał i +28% obrażeń!',
        'Szerszy zasięg straży (400 px), dłuższe trwanie (15 s) i szybsze stawianie kolejnych totemów.',
        'Do 3 wieżyczek strzelających podwójną serią pocisków (idealne pod obronę Kapliczek i mostów!).',
        '3 potężne leśne strażnice (18 s) z błyskawicznym podwójnym ostrzałem z 440 px!'
      ],
      stats: [
        { maxTurrets: 1, damage: 20, cooldown: 4.4, turretLife: 12.0, fireRate: 0.84, range: 340, burst: 1, pierce: 0 },
        { maxTurrets: 2, damage: 26, cooldown: 4.1, turretLife: 13.5, fireRate: 0.74, range: 370, burst: 1, pierce: 0 },
        { maxTurrets: 2, damage: 32, cooldown: 3.8, turretLife: 15.0, fireRate: 0.64, range: 400, burst: 1, pierce: 1 },
        { maxTurrets: 3, damage: 39, cooldown: 3.5, turretLife: 16.5, fireRate: 0.56, range: 420, burst: 2, pierce: 1 },
        { maxTurrets: 3, damage: 48, cooldown: 3.2, turretLife: 18.0, fireRate: 0.50, range: 440, burst: 2, pierce: 1 }
      ]
    }
  };

  const WEAPONS_LIST = Object.values(WEAPONS);

  /* ==========================================================================
     5B. SYSTEM ODBLOKOWYWANIA BRONI ZA OSIĄGNIĘCIA (10 STARTOWYCH + 11 DO ODKRYCIA)
  ========================================================================== */

  const DEFAULT_UNLOCKED_WEAPONS = ['starfall', 'fireflies', 'boomerang', 'dewnova', 'acorns', 'claws', 'tailwhip', 'skillet', 'duck', 'totem'];

  const WEAPON_UNLOCK_RULES = {
    banana: {
      weaponId: 'banana',
      requirementText: 'Przetrwaj 2 minuty w wyprawie lub pokonaj łącznie 60 wrogów',
      shortReq: '2 min lub 60 zabójstw',
      progress: (s, live) => {
        const bestSec = Math.max(Number(s?.stats?.bestSurvivalSec) || 0, Number(live?.timeSec) || 0);
        const kills = (Number(s?.stats?.totalKills) || 0) + (Number(live?.kills) || 0);
        if (bestSec >= 120 || kills >= 60) return { current: 60, target: 60, label: dataPick('Odblokowano!', 'Unlocked!') };
        return (bestSec / 120) >= (kills / 60)
          ? { current: Math.floor(bestSec), target: 120, label: `${Math.floor(bestSec / 60)}m ${Math.floor(bestSec % 60)}s / 2m` }
          : { current: kills, target: 60, label: dataFmt('{n}/60 wrogów', '{n}/60 foes', { n: kills }) };
      },
      check: (s, live) =>
        Math.max(Number(s?.stats?.bestSurvivalSec) || 0, Number(live?.timeSec) || 0) >= 120 ||
        (Number(s?.stats?.totalKills) || 0) + (Number(live?.kills) || 0) >= 60
    },
    slipper: {
      weaponId: 'slipper',
      requirementText: 'Osiągnij Poz. 5 w wyprawie lub pokonaj 1 Bossa (Kapeć Babci nie wybacza!)',
      shortReq: 'Poz. 5 lub 1 Boss',
      progress: (s, live) => {
        const lvl = Math.max(Number(s?.stats?.bestLevel) || 0, Number(live?.level) || 0);
        const bosses = (Number(s?.stats?.totalBossKills) || 0) + (Number(live?.bossKills) || 0);
        if (lvl >= 5 || bosses >= 1) return { current: 5, target: 5, label: dataPick('Odblokowano!', 'Unlocked!') };
        return { current: Math.min(5, lvl), target: 5, label: dataFmt('Poz. {lvl}/5', 'Lv. {lvl}/5', { lvl }) };
      },
      check: (s, live) =>
        Math.max(Number(s?.stats?.bestLevel) || 0, Number(live?.level) || 0) >= 5 ||
        (Number(s?.stats?.totalBossKills) || 0) + (Number(live?.bossKills) || 0) >= 1
    },
    puffball: {
      weaponId: 'puffball',
      requirementText: 'Otwórz 1 Skrzynię Skarbów lub oczyść 1 Kapliczkę Runiczną',
      shortReq: '1 Skrzynia lub Kapliczka',
      progress: (s, live) => {
        const n =
          (Number(s?.stats?.chestsOpened) || 0) + (Number(live?.chestsOpened) || 0) +
          (Number(s?.stats?.shrinesCleared) || 0) + (Number(live?.shrinesCleared) || 0);
        return { current: Math.min(1, n), target: 1, label: dataFmt('{n}/1 odkrycie', '{n}/1 discovery', { n: Math.min(1, n) }) };
      },
      check: (s, live) =>
        (Number(s?.stats?.chestsOpened) || 0) + (Number(live?.chestsOpened) || 0) +
        (Number(s?.stats?.shrinesCleared) || 0) + (Number(live?.shrinesCleared) || 0) >= 1
    },
    broom: {
      weaponId: 'broom',
      requirementText: 'Osiągnij Poz. 6 w wyprawie lub kup 1 towar u Starego Borsuka Zielarza',
      shortReq: 'Poz. 6 lub zakup u Zielarza',
      progress: (s, live) => {
        const lvl = Math.max(Number(s?.stats?.bestLevel) || 0, Number(live?.level) || 0);
        const buy = (Number(s?.stats?.merchantPurchases) || 0) + (Number(live?.merchantPurchases) || 0);
        if (lvl >= 6 || buy >= 1) return { current: 6, target: 6, label: dataPick('Odblokowano!', 'Unlocked!') };
        return { current: Math.min(6, lvl), target: 6, label: dataFmt('Poz. {lvl}/6', 'Lv. {lvl}/6', { lvl }) };
      },
      check: (s, live) =>
        Math.max(Number(s?.stats?.bestLevel) || 0, Number(live?.level) || 0) >= 6 ||
        (Number(s?.stats?.merchantPurchases) || 0) + (Number(live?.merchantPurchases) || 0) >= 1
    },
    lightning: {
      weaponId: 'lightning',
      requirementText: 'Osiągnij serię COMBO ×25 podczas wyprawy',
      shortReq: 'COMBO ×25',
      progress: (s, live) => {
        const best = Math.max(Number(s?.stats?.bestMaxCombo) || 0, Number(live?.maxCombo) || 0);
        return { current: Math.min(25, best), target: 25, label: `COMBO ×${Math.min(25, best)}/25` };
      },
      check: (s, live) => Math.max(Number(s?.stats?.bestMaxCombo) || 0, Number(live?.maxCombo) || 0) >= 25
    },
    lanterns: {
      weaponId: 'lanterns',
      requirementText: 'Pokonaj swojego pierwszego Bossa (lub Mini-Bossa)',
      shortReq: 'Pokonaj 1 Bossa',
      progress: (s, live) => {
        const n = (Number(s?.stats?.totalBossKills) || 0) + (Number(live?.bossKills) || 0);
        return { current: Math.min(1, n), target: 1, label: `${Math.min(1, n)}/1 Boss` };
      },
      check: (s, live) => (Number(s?.stats?.totalBossKills) || 0) + (Number(live?.bossKills) || 0) >= 1
    },
    crescents: {
      weaponId: 'crescents',
      requirementText: 'Przetrwaj 5 minut w jednej wyprawie lub pokonaj 2 Bossów',
      shortReq: '5 min lub 2 Bossów',
      progress: (s, live) => {
        const bestSec = Math.max(Number(s?.stats?.bestSurvivalSec) || 0, Number(live?.timeSec) || 0);
        const bosses = (Number(s?.stats?.totalBossKills) || 0) + (Number(live?.bossKills) || 0);
        if (bestSec >= 300 || bosses >= 2) return { current: 300, target: 300, label: dataPick('Odblokowano!', 'Unlocked!') };
        return (bestSec / 300) >= (bosses / 2)
          ? { current: Math.floor(bestSec), target: 300, label: `${Math.floor(bestSec / 60)}m ${Math.floor(bestSec % 60)}s / 5m` }
          : { current: bosses, target: 2, label: dataFmt('{n}/2 Bossów', '{n}/2 Bosses', { n: bosses }) };
      },
      check: (s, live) =>
        Math.max(Number(s?.stats?.bestSurvivalSec) || 0, Number(live?.timeSec) || 0) >= 300 ||
        (Number(s?.stats?.totalBossKills) || 0) + (Number(live?.bossKills) || 0) >= 2
    },
    harp: {
      weaponId: 'harp',
      requirementText: 'Otwórz łącznie 3 Skrzynie Skarbów (z bossów lub żuczków)',
      shortReq: '3 Skrzynie Skarbów',
      progress: (s, live) => {
        const n = (Number(s?.stats?.chestsOpened) || 0) + (Number(live?.chestsOpened) || 0);
        return { current: Math.min(3, n), target: 3, label: dataFmt('{n}/3 skrzynie', '{n}/3 chests', { n: Math.min(3, n) }) };
      },
      check: (s, live) => (Number(s?.stats?.chestsOpened) || 0) + (Number(live?.chestsOpened) || 0) >= 3
    },
    bees: {
      weaponId: 'bees',
      requirementText: 'Oczyść 2 Kapliczki Runiczne lub kup 2 towary u Starego Borsuka Zielarza',
      shortReq: '2 Kapliczki lub zakupy',
      progress: (s, live) => {
        const n =
          (Number(s?.stats?.shrinesCleared) || 0) + (Number(live?.shrinesCleared) || 0) +
          (Number(s?.stats?.merchantPurchases) || 0) + (Number(live?.merchantPurchases) || 0);
        return { current: Math.min(2, n), target: 2, label: dataFmt('{n}/2 spotkania', '{n}/2 encounters', { n: Math.min(2, n) }) };
      },
      check: (s, live) =>
        (Number(s?.stats?.shrinesCleared) || 0) + (Number(live?.shrinesCleared) || 0) +
        (Number(s?.stats?.merchantPurchases) || 0) + (Number(live?.merchantPurchases) || 0) >= 2
    },
    comet: {
      weaponId: 'comet',
      requirementText: 'Przebudź swoją pierwszą Legendarną Ewolucję broni',
      shortReq: '1 Legendarna Ewolucja',
      progress: (s, live) => {
        const n = Math.max(
          Array.isArray(s?.discoveredEvolutions) ? s.discoveredEvolutions.length : 0,
          Number(live?.evolutionsCount) || 0
        );
        return { current: Math.min(1, n), target: 1, label: dataFmt('{n}/1 Ewolucja', '{n}/1 Evolution', { n: Math.min(1, n) }) };
      },
      check: (s, live) =>
        (Array.isArray(s?.discoveredEvolutions) && s.discoveredEvolutions.length >= 1) ||
        (Number(live?.evolutionsCount) || 0) >= 1
    },
    prism: {
      weaponId: 'prism',
      requirementText: 'Pokonaj łącznie 3 Bossów lub ukończ Kryształową Grotę / Boss Rush',
      shortReq: '3 Bossów lub Grota/Rush',
      progress: (s, live) => {
        const bosses = (Number(s?.stats?.totalBossKills) || 0) + (Number(live?.bossKills) || 0);
        const cleared = (Array.isArray(s?.clearedStages) && s.clearedStages.includes('crystal')) || (Number(s?.stats?.bossRushVictories) || 0) >= 1;
        if (cleared || bosses >= 3) return { current: 3, target: 3, label: dataPick('Odblokowano!', 'Unlocked!') };
        return { current: bosses, target: 3, label: dataFmt('{n}/3 Bossów', '{n}/3 Bosses', { n: bosses }) };
      },
      check: (s, live) =>
        (Number(s?.stats?.totalBossKills) || 0) + (Number(live?.bossKills) || 0) >= 3 ||
        (Array.isArray(s?.clearedStages) && s.clearedStages.includes('crystal')) ||
        (Number(s?.stats?.bossRushVictories) || 0) >= 1
    }
  };

  /* ==========================================================================
     6. 8 PASYWNYCH RELIKTÓW (POZ. 1–5)
  ========================================================================== */

  const PASSIVES = {
    windcloak: {
      id: 'windcloak',
      name: 'Płaszcz Wiatru',
      icon: '🧣',
      color: '#7de8b7',
      maxLevel: 5,
      kind: 'passive',
      evolutionWeaponId: 'boomerang',
      evolutionId: 'season_cyclone',
      descPerLevel: '+10% prędkości ruchu i -12% czasu odnowienia Magicznego Susu.',
      levelDescs: [
        '+10% prędkości ruchu oraz -12% CD Magicznego Susu.',
        '+20% prędkości ruchu oraz -24% CD Magicznego Susu.',
        '+30% prędkości ruchu oraz -36% CD Magicznego Susu.',
        '+40% prędkości ruchu oraz -48% CD Magicznego Susu.',
        '+50% prędkości ruchu oraz -60% CD Magicznego Susu!'
      ],
      perLevel: { speedPct: 0.10, dashCdReductionPct: 0.12 }
    },

    magnet: {
      id: 'magnet',
      name: 'Magnes Wróżek',
      icon: '🧲',
      color: '#91c9ff',
      maxLevel: 5,
      kind: 'passive',
      evolutionWeaponId: 'lightning',
      evolutionId: 'fairy_storm',
      descPerLevel: '+35% zasięgu przyciągania kryształków XP, Pyłu i znajdziek.',
      levelDescs: [
        '+35% zasięgu przyciągania kryształków XP i skarbów.',
        '+70% zasięgu przyciągania kryształków XP i skarbów.',
        '+105% zasięgu przyciągania kryształków XP i skarbów.',
        '+140% zasięgu przyciągania kryształków XP i skarbów.',
        '+175% zasięgu przyciągania z całej okolicy!'
      ],
      perLevel: { pickupRadiusPct: 0.35 }
    },

    clover: {
      id: 'clover',
      name: 'Koniczynka Szczęścia',
      icon: '🍀',
      color: '#74e87c',
      maxLevel: 5,
      kind: 'passive',
      evolutionWeaponId: 'starfall',
      evolutionId: 'supernova_rain',
      descPerLevel: '+8% szansy na kryt, +12% obrażeń kryt. i częstsze skarby.',
      levelDescs: [
        '+8% szansy na kryt, +12% mnożnika kryt. i większe Szczęście.',
        '+16% szansy na kryt, +24% mnożnika kryt. i większe Szczęście.',
        '+24% szansy na kryt, +36% mnożnika kryt. i większe Szczęście.',
        '+32% szansy na kryt, +48% mnożnika kryt. i większe Szczęście.',
        '+40% szansy na kryt, +60% mnożnika kryt. i maksimum Szczęścia!'
      ],
      perLevel: { critChance: 0.08, critMult: 0.12, luck: 0.10 }
    },

    tome: {
      id: 'tome',
      name: 'Księga Szeptów',
      icon: '📖',
      color: '#c9a3ff',
      maxLevel: 5,
      kind: 'passive',
      evolutionWeaponId: 'fireflies',
      evolutionId: 'sun_crown',
      descPerLevel: '-10% czasu odnowienia wszystkich zaklęć i szybszy ruch świetlików.',
      levelDescs: [
        '-10% czasu odnowienia zaklęć i +10% szybkości świetlików.',
        '-20% czasu odnowienia zaklęć i +20% szybkości świetlików.',
        '-30% czasu odnowienia zaklęć i +30% szybkości świetlików.',
        '-40% czasu odnowienia zaklęć i +40% szybkości świetlików.',
        '-50% czasu odnowienia zaklęć — nieprzerwany grad magii!'
      ],
      perLevel: { cooldownReductionPct: 0.10 }
    },

    honeyheart: {
      id: 'honeyheart',
      name: 'Miodowe Serce',
      icon: '🍯',
      color: '#ffc65c',
      maxLevel: 5,
      kind: 'passive',
      evolutionWeaponId: 'dewnova',
      evolutionId: 'eternal_frost',
      descPerLevel: '+22 maks. HP (z leczeniem) oraz +0.8 HP/s regeneracji.',
      levelDescs: [
        '+22 maks. HP, natychmiastowe leczenie oraz +0.8 HP/s regeneracji.',
        '+44 maks. HP oraz +1.6 HP/s regeneracji.',
        '+66 maks. HP oraz +2.4 HP/s regeneracji.',
        '+88 maks. HP oraz +3.2 HP/s regeneracji.',
        '+110 maks. HP oraz +4.0 HP/s kojącej regeneracji!'
      ],
      perLevel: { maxHpBonus: 22, regenPerSec: 0.8 }
    },

    powercrystal: {
      id: 'powercrystal',
      name: 'Kryształ Mocy',
      icon: '💎',
      color: '#ff70a6',
      maxLevel: 5,
      kind: 'passive',
      evolutionWeaponId: 'acorns',
      evolutionId: 'ancient_oak',
      descPerLevel: '+12% obrażeń wszystkich zaklęć i ewolucji.',
      levelDescs: [
        '+12% obrażeń wszystkich zaklęć.',
        '+24% obrażeń wszystkich zaklęć.',
        '+36% obrażeń wszystkich zaklęć.',
        '+48% obrażeń wszystkich zaklęć.',
        '+60% obrażeń wszystkich zaklęć!'
      ],
      perLevel: { dmgPct: 0.12 }
    },

    moonamulet: {
      id: 'moonamulet',
      name: 'Amulet Półksiężyca',
      icon: '🔮',
      color: '#7cd4ff',
      maxLevel: 5,
      kind: 'passive',
      evolutionWeaponId: 'lanterns',
      evolutionId: 'phoenix_lantern',
      descPerLevel: '+12% obszaru, promienia i zasięgu wszystkich zaklęć.',
      levelDescs: [
        '+12% obszaru i zasięgu wszystkich zaklęć.',
        '+24% obszaru i zasięgu wszystkich zaklęć.',
        '+36% obszaru i zasięgu wszystkich zaklęć.',
        '+48% obszaru i zasięgu wszystkich zaklęć.',
        '+60% obszaru i zasięgu wszystkich zaklęć!'
      ],
      perLevel: { areaPct: 0.12 }
    },

    dustpouch: {
      id: 'dustpouch',
      name: 'Sakiewka Pyłu',
      icon: '✨',
      color: '#ffe680',
      maxLevel: 5,
      kind: 'passive',
      evolutionWeaponId: 'harp',
      evolutionId: 'astral_symphony',
      descPerLevel: '+15% zdobywanego XP oraz +8% Gwiezdnego Pyłu z wyprawy.',
      levelDescs: [
        '+15% zdobywanego XP oraz +8% Gwiezdnego Pyłu.',
        '+30% zdobywanego XP oraz +16% Gwiezdnego Pyłu.',
        '+45% zdobywanego XP oraz +24% Gwiezdnego Pyłu.',
        '+60% zdobywanego XP oraz +32% Gwiezdnego Pyłu.',
        '+75% zdobywanego XP oraz +40% Gwiezdnego Pyłu!'
      ],
      perLevel: { xpPct: 0.15, stardustPct: 0.08 }
    }
  };

  const PASSIVES_LIST = Object.values(PASSIVES);

  /* ==========================================================================
     7. 8 LEGENDARNYCH EWOLUCJI (1:1 DLA WSZYSTKICH 8 RELIKTÓW)
  ========================================================================== */

  const EVOLUTIONS = {
    sun_crown: {
      id: 'sun_crown',
      name: 'Korona Słońca',
      icon: '☀️',
      color: '#ffd954',
      glowColor: 'rgba(255, 217, 84, 0.72)',
      weaponId: 'fireflies',
      passiveId: 'tome',
      kind: 'evolution',
      description: '8 słonecznych świetlików tworzy wielką płonącą koronę wokół bohatera, wypalając wrogów i co 0,9 s strzelając 4 przebijającymi promieniami żaru!',
      stats: { count: 8, damage: 115, orbitRadius: 190, orbitSpeed: 5.6, hitRadius: 42, solarFlareInterval: 0.9, solarFlareCount: 4 }
    },

    season_cyclone: {
      id: 'season_cyclone',
      name: 'Cyklon Czterech Pór',
      icon: '🌪️',
      iconSrc: ASSET_PATHS.wpn_boomerang_evo,
      color: '#ff9b42',
      glowColor: 'rgba(255, 155, 66, 0.72)',
      weaponId: 'boomerang',
      passiveId: 'windcloak',
      kind: 'evolution',
      description: 'Wypuszcza nieprzerwany wieniec 6 ogromnych bumerangów wszystkich pór roku, które krążą spiralą i miażdżą całe fale.',
      stats: { count: 6, damage: 120, cooldown: 0.78, speed: 700, range: 620, radius: 44 }
    },

    supernova_rain: {
      id: 'supernova_rain',
      name: 'Deszcz Supernowych',
      icon: '🌟',
      color: '#ffe878',
      glowColor: 'rgba(255, 232, 120, 0.78)',
      weaponId: 'starfall',
      passiveId: 'clover',
      kind: 'evolution',
      description: 'Z nieba spadają gwarantowanie krytyczne supernowe, rozpadające się na wtórne gwiezdne odłamki!',
      stats: { count: 6, damage: 130, cooldown: 1.25, radius: 152, guaranteedCrit: true, shards: 4 }
    },

    eternal_frost: {
      id: 'eternal_frost',
      name: 'Pałac Wiecznego Szronu',
      icon: '❄️',
      color: '#7ef0ff',
      glowColor: 'rgba(126, 240, 255, 0.75)',
      weaponId: 'dewnova',
      passiveId: 'honeyheart',
      kind: 'evolution',
      description: 'Potężna potrójna fala arktycznego szronu zamraża wrogów w miejscu i odnawia zdrowie bohatera przy każdym pulsie!',
      stats: { pulses: 3, damage: 118, cooldown: 1.32, radius: 340, slowDuration: 4.5, freezeDuration: 1.1, healOnPulse: 2 }
    },

    fairy_storm: {
      id: 'fairy_storm',
      name: 'Burza Wróżek',
      icon: '🌩️',
      color: '#b794ff',
      glowColor: 'rgba(183, 148, 255, 0.78)',
      weaponId: 'lightning',
      passiveId: 'magnet',
      kind: 'evolution',
      description: 'Wzywa 2 jednoczesne kaskady 9 błyskawic wróżek, które przyciągają okoliczne kryształki XP prosto do bohatera!',
      stats: { chains: 9, bolts: 2, damage: 98, cooldown: 1.10, jumpRange: 340, magnetPulse: true }
    },

    ancient_oak: {
      id: 'ancient_oak',
      name: 'Gniew Pradawnego Dębu',
      icon: '🌳',
      iconSrc: ASSET_PATHS.wpn_acorn_evo,
      color: '#8ee667',
      glowColor: 'rgba(142, 230, 103, 0.74)',
      weaponId: 'acorns',
      passiveId: 'powercrystal',
      kind: 'evolution',
      description: '7 potężnych duchów dębu wybucha korzennymi rozbłyskami zadającymi silne obrażenia obszarowe.',
      stats: { count: 7, damage: 74, cooldown: 1.15, speed: 530, explosionRadius: 126 }
    },

    phoenix_lantern: {
      id: 'phoenix_lantern',
      name: 'Lampiony Feniksa',
      icon: '🔥',
      iconSrc: ASSET_PATHS.wpn_lantern_evo,
      color: '#ff6433',
      glowColor: 'rgba(255, 100, 51, 0.78)',
      weaponId: 'lanterns',
      passiveId: 'moonamulet',
      kind: 'evolution',
      description: 'Złote lampiony Feniksa tworzą ogromne kręgi świętego ognia, które rozprzestrzeniają płomień i leczą bohatera w ich wnętrzu.',
      stats: { count: 5, impactDamage: 86, tickDamage: 42, cooldown: 1.40, poolRadius: 142, poolDuration: 5.2, healInPool: 1.2 }
    },

    astral_symphony: {
      id: 'astral_symphony',
      name: 'Astralna Symfonia',
      icon: '🎼',
      color: '#f2b8ff',
      glowColor: 'rgba(242, 184, 255, 0.78)',
      weaponId: 'harp',
      passiveId: 'dustpouch',
      kind: 'evolution',
      description: 'Wielka 14-nutowa symfonia astralna przeszywa fale wrogów (łamie pancerz +25% dmg), przyciąga XP i naznacza wrogów na dodatkowy Pył!',
      stats: { notes: 14, damage: 84, cooldown: 0.98, speed: 620, range: 580, radius: 26, vulnerabilityPct: 0.25, bonusDustChance: 0.06, magnetWave: true }
    },

    supernova_comet: {
      id: 'supernova_comet',
      name: 'Supernowa Galaktyki',
      icon: '🌌',
      color: '#ff9654',
      glowColor: 'rgba(255, 150, 84, 0.84)',
      weaponId: 'comet',
      passiveId: 'powercrystal',
      kind: 'evolution',
      description: '4 galaktyczne komety spadają z niebios, tworząc płonące kratery i rozbijając się na rój ognistych meteorów!',
      stats: { count: 4, damage: 170, cooldown: 1.25, speed: 660, radius: 162, trailDamage: 52, meteorShards: 6 }
    },

    celestial_beam: {
      id: 'celestial_beam',
      name: 'Promień Niebios',
      icon: '🌠',
      color: '#9bfaff',
      glowColor: 'rgba(155, 250, 255, 0.86)',
      weaponId: 'prism',
      passiveId: 'tome',
      kind: 'evolution',
      description: '7 astralnych promieni przecina całą arenę, podpalając i rozszczepiając światło w gwiazdę wybuchów przy każdym trafieniu!',
      stats: { beams: 7, damage: 102, cooldown: 0.98, range: 640, width: 46, starBurst: true }
    },

    feral_claws: {
      id: 'feral_claws',
      name: 'Furia Pazurów',
      icon: '🐾',
      iconSrc: ASSET_PATHS.wpn_claw_slash_evo,
      color: '#ff5268',
      glowColor: 'rgba(255, 82, 104, 0.72)',
      weaponId: 'claws',
      passiveId: 'clover',
      kind: 'evolution',
      description: 'Błyskawiczna nawałnica 4 cięć szponami wokół bohatera! Głębokie krwawienie, +42% szansy na kryty i kradzież życia przy trafieniach krytycznych.',
      stats: { slashes: 4, damage: 142, cooldown: 0.50, range: 215, arcWidth: 2.65, critBonus: 0.42, bleedDps: 56, critHeal: 1.5 }
    },

    nine_tails: {
      id: 'nine_tails',
      name: 'Taniec Dziewięciu Kitsune',
      icon: '🦊',
      iconSrc: ASSET_PATHS.wpn_tail_sweep_evo,
      color: '#ff9642',
      glowColor: 'rgba(255, 150, 66, 0.74)',
      weaponId: 'tailwhip',
      passiveId: 'windcloak',
      kind: 'evolution',
      description: 'Opiekuńczy duch Liska przybiera postać dziewięciu świetlistych kit Kitsune — potrójny 360° wir rozrzuca wrogów w tumanie liści i wyzwala wtórne uderzenia wichru!',
      stats: { sweeps: 3, damage: 138, cooldown: 0.80, radius: 161, arcRad: 6.28, knockback: 450 }
    },

    golden_wok: {
      id: 'golden_wok',
      name: 'Złoty Wok Mistrza',
      icon: '🥘',
      iconSrc: ASSET_PATHS.wpn_wok,
      color: '#ffd966',
      glowColor: 'rgba(255, 217, 102, 0.78)',
      weaponId: 'skillet',
      passiveId: 'honeyheart',
      kind: 'evolution',
      description: 'Potężny obrót złotym wokiem 360° ogłusza wrogów, odbija wszystkie wrogie pociski z 5× obrażeniami i rozrzuca gorące leśne placki leczące HP!',
      stats: { swings: 2, damage: 138, cooldown: 0.88, range: 195, arcWidth: 6.28, stunDur: 1.25, knockback: 430, deflectMult: 5.0, pancakeHeal: 5 }
    },

    viking_ducks: {
      id: 'viking_ducks',
      name: 'Flota Kaczek Wikingów',
      icon: '🦆',
      iconSrc: ASSET_PATHS.wpn_duck_evo,
      color: '#ffeb5c',
      glowColor: 'rgba(255, 235, 92, 0.78)',
      weaponId: 'duck',
      passiveId: 'windcloak',
      kind: 'evolution',
      description: '5 bojowych kaczek w rogatych hełmach wikingów rykoszetuje bez opamiętania po całej arenie (16 odbić każda, do ×4 obrażeń!), przyspieszając i miażdżąc wszystko po drodze!',
      stats: { count: 5, damage: 76, cooldown: 1.24, speed: 560, bounces: 16, radius: 27, bounceDmgPct: 0.28, maxBounceMult: 4.0 }
    },

    royal_slip: {
      id: 'royal_slip',
      name: 'Królewski Tor Poślizgu',
      icon: '🍌',
      iconSrc: ASSET_PATHS.wpn_banana_evo,
      color: '#fff06b',
      glowColor: 'rgba(255, 240, 107, 0.78)',
      weaponId: 'banana',
      passiveId: 'dustpouch',
      kind: 'evolution',
      description: 'Królewska salwa 6 śliskich skórek zmienia polanę w komiczną kręgielnię — poślizgnięci wrogowie lecą jak rakiety i rozbijają całe zastępy łańcuchowo!',
      stats: { count: 6, damage: 92, slipDmg: 150, cooldown: 1.05, radius: 42, life: 16.0, slipDur: 1.45, slipSpeed: 640 }
    },

    golden_slippers: {
      id: 'golden_slippers',
      name: 'Złote Klapki Dyscypliny',
      icon: '🥿',
      iconSrc: ASSET_PATHS.wpn_slipper_evo,
      color: '#ffbe66',
      glowColor: 'rgba(255, 190, 102, 0.80)',
      weaponId: 'slipper',
      passiveId: 'powercrystal',
      kind: 'evolution',
      description: 'Potrójna salwa złotych klapków z bezlitosnym „KLAP!”: 100% kryty, 4 przeskoki między bossami/elitami i rozbicie pancerza (+35% dmg ze wszystkich źródeł)!',
      stats: { count: 3, damage: 112, cooldown: 1.18, speed: 840, chains: 4, radius: 26, vulnDur: 4.5, vulnPct: 0.35 }
    },

    mega_puffball: {
      id: 'mega_puffball',
      name: 'Megapurchawka Gigant',
      icon: '🍄',
      iconSrc: ASSET_PATHS.wpn_puffball_evo,
      color: '#9cf268',
      glowColor: 'rgba(156, 242, 104, 0.76)',
      weaponId: 'puffball',
      passiveId: 'moonamulet',
      kind: 'evolution',
      description: 'Gigantyczne grzyby-purchawki taranują hordę (6 podskoków!) i zalewają arenę gęstą chmurą oszałamiających zarodników!',
      stats: { count: 3, damage: 72, cloudDps: 56, cooldown: 1.30, hops: 6, cloudRadius: 145, cloudDur: 6.0, speed: 450 }
    },

    tidy_tornado: {
      id: 'tidy_tornado',
      name: 'Trąba Porządkowa',
      icon: '🌀',
      iconSrc: ASSET_PATHS.wpn_broom_evo,
      color: '#ffd98c',
      glowColor: 'rgba(255, 217, 140, 0.76)',
      weaponId: 'broom',
      passiveId: 'magnet',
      kind: 'evolution',
      description: '4 zaczarowane miotły wirują z huraganową prędkością, wsysają cały XP i jagody z ekranu i zamiatają hordę w jedną kupkę!',
      stats: { count: 4, damage: 116, orbitRadius: 162, orbitSpeed: 5.5, hitRadius: 54, pullRadius: 360, hitCd: 0.18 }
    },

    blood_eclipse: {
      id: 'blood_eclipse',
      name: 'Zaćmienie Krwawego Księżyca',
      icon: '🩸',
      color: '#ff4f7b',
      glowColor: 'rgba(255, 79, 123, 0.80)',
      weaponId: 'crescents',
      passiveId: 'moonamulet',
      kind: 'evolution',
      description: '6 ogromnych szkarłatnych sierpów zaćmienia tnie w obie strony (+36% kryt), nakłada głębokie krwawienie i wyzwala księżycowe fale przy krytach!',
      stats: { count: 6, bidirectional: true, damage: 86, cooldown: 0.96, speed: 700, radius: 64, critBonus: 0.36, bleedDps: 36 }
    },

    hive_queen: {
      id: 'hive_queen',
      name: 'Królowa Ula',
      icon: '👑',
      iconSrc: ASSET_PATHS.wpn_hive_queen,
      color: '#ffd23f',
      glowColor: 'rgba(255, 210, 63, 0.80)',
      weaponId: 'bees',
      passiveId: 'honeyheart',
      kind: 'evolution',
      description: 'Przyzywa latający Złoty Ul Królowej towarzyszący bohaterowi! Ciągle wypuszcza do 16 królewskich pszczół (kumulacja żądeł + miodowe spowolnienie) i co 3.5 s leczy złotym miodem!',
      stats: { count: 16, damage: 64, cooldown: 0.45, speed: 610, duration: 8.5, honeySlow: true, stingStackPct: 0.18, hiveHeal: 2 }
    },

    grove_citadel: {
      id: 'grove_citadel',
      name: 'Cytadela Gaju',
      icon: '🏰',
      iconSrc: ASSET_PATHS.wpn_turret_base_evo,
      color: '#5effc6',
      glowColor: 'rgba(94, 255, 198, 0.82)',
      weaponId: 'totem',
      passiveId: 'tome',
      kind: 'evolution',
      description: 'Stawia do 4 marmurowo-złotych wież strażniczych (5 dla Bobra Inżyniera!) strzelających 3-pociskową przebijającą salwą — stojąc w ich aurze przyspieszasz ich ostrzał o +20%!',
      stats: { maxTurrets: 4, damage: 66, cooldown: 2.8, turretLife: 22.0, fireRate: 0.40, range: 520, burst: 3, pierce: 2, auraFireBoost: 0.20 }
    }
  };

  // --- ROZMIAR EWOLUCJI (stroić tutaj; 1 = jak dawniej) ---
  // Zmniejsza i obrazek, i realny obszar trafienia.
  const EVO_SIZE = 0.65;   // promienie, zasięg cięć, szerokość wiązek
  const EVO_REACH = 0.8;   // jak daleko lecą pociski
  for (const evo of Object.values(EVOLUTIONS)) {
    const st = evo.stats;
    for (const k of ['radius', 'orbitRadius', 'hitRadius', 'explosionRadius', 'poolRadius', 'cloudRadius', 'pullRadius', 'width']) {
      if (typeof st[k] === 'number') st[k] = Math.round(st[k] * EVO_SIZE);
    }
    if (typeof st.range === 'number') st.range = Math.round(st.range * (evo.id === 'feral_claws' || evo.id === 'golden_wok' ? EVO_SIZE : EVO_REACH));
  }

  const EVOLUTIONS_LIST = Object.values(EVOLUTIONS);

  /* ==========================================================================
     7B. 11 SYNERGII ŻYWIOŁÓW I STYLÓW (100% POKRYCIA WSZYSTKICH 21 BRONI!)
  ========================================================================== */

  const SYNERGIES = [
    {
      id: 'thermal_shock',
      name: 'Szok Termiczny',
      icon: '🔥❄️',
      weapons: ['lanterns', 'dewnova'],
      color: '#ff9b70',
      shortDesc: 'Ogień + Mróz: wybuch pary (+65% dmg AoE) na zmrożonych lub podpalonych wrogach!',
      description: 'Gdy Lampiony Ognia i Bańka Rosy działają razem, każde trafienie mrozu w płonącego wroga (lub ognia w spowolnionego) wyzwala eksplozję pary zadającą +65% obrażeń obszarowych!'
    },
    {
      id: 'pollen_storm',
      name: 'Burza Pyłków',
      icon: '⚡🍃',
      weapons: ['lightning', 'boomerang'],
      color: '#b6ff8a',
      shortDesc: 'Bumerang przy trafieniu wyzwala miniaturowy łańcuch iskier!',
      description: 'Liściasty Bumerang ładuje się elektrycznością Łańcucha Iskier — trafienie wroga bumerangiem wyzwala przeskok 2 błyskawic w sąsiednie cele!'
    },
    {
      id: 'lunar_ballad',
      name: 'Księżycowa Ballada',
      icon: '🌙🎵',
      weapons: ['crescents', 'harp'],
      color: '#d4c2ff',
      shortDesc: 'Salwy Harfy wypuszczają 2 echa srebrnych sierpów + +15% szansy kryta!',
      description: 'Akordy Złotej Harfy rezonują z Księżycowymi Sierpami — każda salwa muzycznych nut posyła 2 srebrne echa sierpów i daje bohaterowi +15% szansy na kryty!'
    },
    {
      id: 'star_constellation',
      name: 'Konstelacja Gwiazd',
      icon: '☄️🌈',
      weapons: ['comet', 'prism'],
      color: '#ffe38c',
      shortDesc: 'Uderzenie Komety rozszczepia się w 4 tęczowe promienie Pryzmatu!',
      description: 'Każda eksplozja Komety Przeznaczenia załamuje światło Pryzmatu, wystrzeliwując 4 krzyżowe promienie gwiazd z miejsca uderzenia!'
    },
    {
      id: 'wild_instinct',
      name: 'Dziki Instynkt',
      icon: '🐾🦊',
      weapons: ['claws', 'tailwhip'],
      color: '#ff9c66',
      shortDesc: 'Kita Ducha Lisicy rozrywa trafionych dodatkowym cięciem Dzikich Pazurków (+30% odrzutu)!',
      description: 'Drapieżna kombinacja walki wręcz: każdy zamach Kity Ducha Lisicy wzmacnia odrzut o +30% i nakłada głębokie rozcięcie Dzikich Pazurków na wszystkich odepchniętych wrogów!'
    },
    {
      id: 'kitchen_chaos',
      name: 'Kaczy Kocioł',
      icon: '🍳🦆',
      weapons: ['skillet', 'duck'],
      color: '#ffe470',
      shortDesc: 'Żeliwna Patelnia podbija Kaczuszki z +60% prędkością i podwójnymi obrażeniami!',
      description: 'Gdy zamach Żeliwnej Patelni minie Gumową Kaczuszkę, dostaje ona turbodoładowanie „KLAPS PATELNIĄ!” — +60% prędkości i ×2 obrażenia!'
    },
    {
      id: 'clean_sweep',
      name: 'Wielkie Sprzątanie',
      icon: '🍌🧹',
      weapons: ['banana', 'broom'],
      color: '#e8eb78',
      shortDesc: 'Poślizg na Bananach w zasięgu Miotły zadaje +50% obrażeń kręgielnianych i sypie XP!',
      description: 'Zbuntowana Miotła podkręca każdy poślizg na Skórce Banana o +50% obrażeń zderzeniowych i wytrząsa z wrogów dodatkowe kryształki XP!'
    },
    {
      id: 'meteor_swarm',
      name: 'Rój Meteorów',
      icon: '✨🌠',
      weapons: ['fireflies', 'starfall'],
      color: '#ffe078',
      shortDesc: 'Uderzenie Deszczu Gwiazdek ładuje Świetliki (+55% prędkości orbity i +30% obrażeń na 2.5 s)!',
      description: 'Gwiezdna energia z Deszczu Gwiazdek rozpala Krążące Świetliki w płonący wir meteorów o +55% szybszym obrocie i +30% obrażeń!'
    },
    {
      id: 'forest_hive',
      name: 'Leśny Ul',
      icon: '🌰🐝',
      weapons: ['acorns', 'bees'],
      color: '#b8f068',
      shortDesc: 'Każda eksplozja Żołędziowego Ducha uwalnia 2 wściekłe pszczółki prosto na wrogów!',
      description: 'Wewnątrz zaczarowanych żołędzi gnieżdżą się pszczoły — każdy wybuch Żołędziowych Duchów wypuszcza 2 bojowe pszczółki natychmiast żądlące okolicę!'
    },
    {
      id: 'fungal_discipline',
      name: 'Grzybowa Dyscyplina',
      icon: '🥿🍄',
      weapons: ['slipper', 'puffball'],
      color: '#c8f560',
      shortDesc: 'Kapeć Babci trafiający wroga w chmurze zarodników detonuje całą chmurę za 2.2× obrażeń AoE!',
      description: 'Mocarne „KLAP!” Kapcia Babci w chmurze Skaczącej Purchawki wywołuje natychmiastową szmaragdową detonację całej chmury zarodników (2.2× DPS AoE)!'
    },
    {
      id: 'living_fortress',
      name: 'Żywa Forteca',
      icon: '🏰🐝',
      weapons: ['totem', 'bees'],
      color: '#6effbe',
      shortDesc: 'Każda Leśna Wieżyczka przyzywa strażniczą pszczółkę co 2.8 s i zadaje +25% dmg użądlonym wrogom!',
      description: 'Kombo Przywoływacza! Twoje Wieżyczki zamieniają się w żywe warownie — regularnie wypuszczają pszczółki i strzelają z +25% bonusem w cele naznaczone żądłem lub miodem!'
    }
  ];

  const SYNERGIES_BY_ID = Object.fromEntries(SYNERGIES.map((s) => [s.id, s]));

  function getActiveSynergies(weaponLevels) {
    const wMap = weaponLevels || {};
    const active = [];
    for (const syn of SYNERGIES) {
      if (syn.weapons.every((wid) => (Number(wMap[wid]) || 0) >= 1)) {
        active.push(syn);
      }
    }
    return active;
  }

  /* ==========================================================================
     8. 11 TYPÓW WROGÓW + 5 BOSSÓW (BESTIARIUSZ I PARAMETRY WALKI)
  ========================================================================== */

  const ENEMIES = {
    slime: {
      id: 'slime',
      name: 'Skaczący Żelek',
      asset: 'enemy_slime',
      imgSrc: ASSET_PATHS.enemy_slime,
      hp: 24,
      speed: 88,
      dmg: 10,
      xp: 2,
      score: 15,
      size: 17,
      spriteSize: 52,
      color: '#65e399',
      behavior: 'hop',
      projectileType: null,
      stages: ['meadow'],
      description: 'Sprężysta kropla leśnej rosy ożywiona nadmiarem magii. Podskakuje w stronę każdego błysku światła.'
    },
    pinecone: {
      id: 'pinecone',
      name: 'Turlająca Szyszka',
      asset: 'enemy_pinecone',
      imgSrc: ASSET_PATHS.enemy_pinecone,
      hp: 36,
      speed: 84,
      dmg: 11,
      xp: 2,
      score: 25,
      size: 17,
      spriteSize: 52,
      color: '#b87344',
      behavior: 'roll',
      projectileType: null,
      stages: ['meadow', 'autumn'],
      description: 'Psotna szyszka, która rozpędza się z górki i turla w zwartych grupach.'
    },
    moth: {
      id: 'moth',
      name: 'Księżycowa Ćma',
      asset: 'enemy_moth',
      imgSrc: ASSET_PATHS.enemy_moth,
      hp: 32,
      speed: 112,
      dmg: 13,
      xp: 3,
      score: 30,
      size: 16,
      spriteSize: 54,
      color: '#c29eff',
      behavior: 'flutter',
      projectileType: null,
      stages: ['meadow', 'crystal'],
      description: 'Zwiewna ćma o lśniących skrzydłach. Lata falistym torem, utrudniając celowanie.'
    },
    mushroom: {
      id: 'mushroom',
      name: 'Grzybek Puchatek',
      asset: 'enemy_mushroom',
      imgSrc: ASSET_PATHS.enemy_mushroom,
      hp: 76,
      speed: 66,
      dmg: 18,
      xp: 4,
      score: 45,
      size: 22,
      spriteSize: 64,
      color: '#f06b6b',
      behavior: 'waddle_spore',
      projectileType: 'spore',
      stages: ['meadow', 'autumn'],
      description: 'Ciężki, wytrzymały muchomorek. Gdy zbliży się do ofiary, rozpyla obłok drażniących zarodników.'
    },
    scarab: {
      id: 'scarab',
      name: 'Złoty Żuczek',
      asset: 'enemy_scarab',
      imgSrc: ASSET_PATHS.enemy_scarab,
      hp: 105,
      speed: 148,
      dmg: 4,
      xp: 16,
      stardustDrop: 7,
      score: 250,
      size: 18,
      spriteSize: 54,
      color: '#ffd859',
      behavior: 'flee_treasure',
      projectileType: null,
      isRare: true,
      stages: ['meadow', 'autumn', 'crystal', 'frost', 'sky_citadel'],
      description: 'Rzadki skarbnik polany! Zamiast atakować — ucieka, lecz po schwytaniu obsypuje bohatera Gwiezdnym Pyłem i kryształami.'
    },
    acorn: {
      id: 'acorn',
      name: 'Żołędziowy Rycerzyk',
      asset: 'enemy_acorn',
      imgSrc: ASSET_PATHS.enemy_acorn,
      hp: 68,
      speed: 94,
      dmg: 16,
      xp: 4,
      score: 50,
      size: 19,
      spriteSize: 58,
      color: '#c98a4b',
      behavior: 'charge',
      projectileType: null,
      stages: ['meadow', 'autumn'],
      description: 'Dzielny strażnik w czapeczce z dębowej łuski. Co pewien czas wykonuje nagłą szarżę naprzód.'
    },
    hedgehog: {
      id: 'hedgehog',
      name: 'Kolczasty Jeżyk',
      asset: 'enemy_hedgehog',
      imgSrc: ASSET_PATHS.enemy_hedgehog,
      hp: 58,
      speed: 86,
      dmg: 16,
      xp: 4,
      score: 45,
      size: 19,
      spriteSize: 56,
      color: '#8d6e63',
      behavior: 'burst_thorn',
      projectileType: 'thorn',
      stages: ['autumn'],
      description: 'Zaskoczony zwija się w kulkę i wystrzeliwuje wokół siebie wieniec ostrych leśnych cierni.'
    },
    golem: {
      id: 'golem',
      name: 'Kryształowy Golem',
      asset: 'enemy_golem',
      imgSrc: ASSET_PATHS.enemy_golem,
      hp: 170,
      speed: 52,
      dmg: 22,
      xp: 7,
      score: 90,
      size: 26,
      spriteSize: 74,
      color: '#66e3ff',
      behavior: 'tank_slam',
      projectileType: 'crystal',
      stages: ['crystal', 'frost', 'sky_citadel'],
      description: 'Powolny olbrzym wykuty z żywego kwarcu. Wytrzymuje grad ciosów i ciska ostrymi odłamkami kryształu.'
    },
    lantern: {
      id: 'lantern',
      name: 'Błędny Lampion',
      asset: 'enemy_lantern',
      imgSrc: ASSET_PATHS.enemy_lantern,
      hp: 54,
      speed: 94,
      dmg: 17,
      xp: 5,
      score: 60,
      size: 18,
      spriteSize: 58,
      color: '#ffb347',
      behavior: 'ranged_orb',
      projectileType: 'orb',
      stages: ['autumn', 'crystal'],
      description: 'Unoszący się duch starej latarni. Trzyma dystans i strzela ciepłymi kulami błędnego ognia.'
    },
    spider: {
      id: 'spider',
      name: 'Szronowy Pajączek',
      asset: 'enemy_spider',
      imgSrc: ASSET_PATHS.enemy_spider,
      hp: 68,
      speed: 130,
      dmg: 20,
      xp: 5,
      score: 65,
      size: 18,
      spriteSize: 58,
      color: '#9ae6ff',
      behavior: 'skitter_frost',
      projectileType: 'frost',
      stages: ['crystal', 'frost'],
      description: 'Zwinny tkacz lodowych nitek ze Szczytu Księżyca. Błyskawicznie doskakuje i pluje sopelkami szronu.'
    },
    bat: {
      id: 'bat',
      name: 'Gwiezdny Nietoperz',
      asset: 'enemy_bat',
      imgSrc: ASSET_PATHS.enemy_bat,
      hp: 48,
      speed: 142,
      dmg: 16,
      xp: 4,
      score: 55,
      size: 17,
      spriteSize: 58,
      color: '#9d8cff',
      behavior: 'swoop',
      projectileType: null,
      stages: ['crystal', 'frost', 'sky_citadel'],
      description: 'Szybki nocny łowca polujący w stadach. Pikuje z ciemności na każdego samotnego wędrowca.'
    },
    wasp: {
      id: 'wasp',
      name: 'Leśna Osa Miodowa',
      asset: 'enemy_wasp',
      imgSrc: ASSET_PATHS.enemy_wasp,
      hp: 30,
      speed: 146,
      dmg: 14,
      xp: 3,
      score: 35,
      size: 16,
      spriteSize: 54,
      color: '#ffd94d',
      behavior: 'swoop',
      projectileType: null,
      stages: ['meadow'],
      description: 'Błyskawiczna mieszkanka słonecznych polan. Pikuje z powietrza znad rzeki w zwartych rojach.'
    },
    toad: {
      id: 'toad',
      name: 'Ropucha Rosy',
      asset: 'enemy_toad',
      imgSrc: ASSET_PATHS.enemy_toad,
      hp: 62,
      speed: 78,
      dmg: 16,
      xp: 4,
      score: 45,
      size: 20,
      spriteSize: 60,
      color: '#5ce0a8',
      behavior: 'hop',
      projectileType: 'spore',
      stages: ['meadow', 'crystal'],
      description: 'Pękata ropucha znad leśnych strumieni. Skacze wielkimi susami i pluje bąbelkami magicznej rosy.'
    },
    briar: {
      id: 'briar',
      name: 'Ciernisty Chojrak',
      asset: 'enemy_briar',
      imgSrc: ASSET_PATHS.enemy_briar,
      hp: 52,
      speed: 84,
      dmg: 15,
      xp: 3,
      score: 40,
      size: 18,
      spriteSize: 58,
      color: '#79c964',
      behavior: 'burst_thorn',
      projectileType: 'thorn',
      stages: ['meadow'],
      description: 'Ożywiony pęd leśnej jeżyny. Gdy poczuje zagrożenie, rozsiewa wokół siebie ostre kolce.'
    },
    crow: {
      id: 'crow',
      name: 'Kruk Zmierzchu',
      asset: 'enemy_crow',
      imgSrc: ASSET_PATHS.enemy_crow,
      hp: 46,
      speed: 138,
      dmg: 17,
      xp: 4,
      score: 52,
      size: 17,
      spriteSize: 58,
      color: '#7c82b8',
      behavior: 'swoop',
      projectileType: null,
      stages: ['autumn', 'frost'],
      description: 'Czarny zwiadowca krążący nad ruinami. Przelatuje nad murami i nurkuje na cel z góry.'
    },
    pumpkin: {
      id: 'pumpkin',
      name: 'Dyniowy Duszek',
      asset: 'enemy_pumpkin',
      imgSrc: ASSET_PATHS.enemy_pumpkin,
      hp: 58,
      speed: 98,
      dmg: 18,
      xp: 5,
      score: 60,
      size: 19,
      spriteSize: 58,
      color: '#ff9636',
      behavior: 'ranged_orb',
      projectileType: 'orb',
      stages: ['autumn'],
      description: 'Śmiejący się jesienny chochlik z płonącym uśmiechem. Rzuca iskrami ognia znad murów ruin.'
    },
    boar: {
      id: 'boar',
      name: 'Żołędziowy Dzik',
      asset: 'enemy_boar',
      imgSrc: ASSET_PATHS.enemy_boar,
      hp: 112,
      speed: 112,
      dmg: 22,
      xp: 6,
      score: 75,
      size: 22,
      spriteSize: 66,
      color: '#b86c3b',
      behavior: 'charge',
      projectileType: null,
      stages: ['autumn'],
      description: 'Twardy mieszkaniec Bursztynowej Kniei. Bierze rozbieg na brukowanym trakcie i szarżuje z impetem!'
    },
    crystal_wisp: {
      id: 'crystal_wisp',
      name: 'Pryzmatyczny Ogienek',
      asset: 'enemy_crystal_wisp',
      imgSrc: ASSET_PATHS.enemy_crystal_wisp,
      hp: 56,
      speed: 118,
      dmg: 18,
      xp: 5,
      score: 64,
      size: 17,
      spriteSize: 56,
      color: '#7ff6ff',
      behavior: 'ranged_orb',
      projectileType: 'crystal',
      stages: ['crystal', 'frost', 'sky_citadel'],
      description: 'Latający kryształ czystego światła. Przelatuje nad rozpadlinami i ciska błyszczącymi odłamkami.'
    },
    beetle_tank: {
      id: 'beetle_tank',
      name: 'Ametystowy Chrząszcz',
      asset: 'enemy_beetle_tank',
      imgSrc: ASSET_PATHS.enemy_beetle_tank,
      hp: 145,
      speed: 74,
      dmg: 24,
      xp: 7,
      score: 85,
      size: 23,
      spriteSize: 66,
      color: '#b77dff',
      behavior: 'charge',
      projectileType: null,
      stages: ['crystal', 'frost'],
      description: 'Opancerzony strażnik jaskiń o lśniącym pancerzu z ametystu. Wolny, ale niezwykle odporny.'
    },
    yeti_cub: {
      id: 'yeti_cub',
      name: 'Śnieżny Yeti',
      asset: 'enemy_yeti_cub',
      imgSrc: ASSET_PATHS.enemy_yeti_cub,
      hp: 155,
      speed: 82,
      dmg: 25,
      xp: 7,
      score: 90,
      size: 24,
      spriteSize: 70,
      color: '#d9f4ff',
      behavior: 'tank_slam',
      projectileType: 'frost',
      stages: ['frost'],
      description: 'Puszysty, lecz silny mieszkaniec lodowcowych tarasów. Ciska lodowymi bryłami i wali łapami w śnieg.'
    },
    ice_spirit: {
      id: 'ice_spirit',
      name: 'Duszek Sopelków',
      asset: 'enemy_ice_spirit',
      imgSrc: ASSET_PATHS.enemy_ice_spirit,
      hp: 62,
      speed: 124,
      dmg: 20,
      xp: 6,
      score: 70,
      size: 18,
      spriteSize: 58,
      color: '#9ceeff',
      behavior: 'skitter_frost',
      projectileType: 'frost',
      stages: ['frost', 'sky_citadel'],
      description: 'Unoszący się duch mrozu utkany z kryształków lodu. Śmiga nad szczelinami i zasypuje gradem szronu.'
    },
    star_hound: {
      id: 'star_hound',
      name: 'Gwiezdny Ogar',
      asset: 'enemy_star_hound',
      imgSrc: ASSET_PATHS.enemy_star_hound,
      hp: 106,
      speed: 136,
      dmg: 22,
      xp: 7,
      score: 92,
      size: 20,
      spriteSize: 64,
      color: '#9ec4ff',
      behavior: 'charge',
      projectileType: null,
      stages: ['sky_citadel'],
      description: 'Szybki strażnik marmurowych mostów utkanym z konstelacji. Poluje w błyskawicznych szarżach.'
    },
    sun_construct: {
      id: 'sun_construct',
      name: 'Słoneczny Relikt',
      asset: 'enemy_sun_construct',
      imgSrc: ASSET_PATHS.enemy_sun_construct,
      hp: 136,
      speed: 96,
      dmg: 25,
      xp: 8,
      score: 98,
      size: 22,
      spriteSize: 66,
      color: '#ffd966',
      behavior: 'ranged_orb',
      projectileType: 'star',
      stages: ['sky_citadel'],
      description: 'Lewitujący pierścień złotej świątyni Podniebnej Cytadeli. Strzela promieniami gwiezdnego światła.'
    },
    sky_seraph: {
      id: 'sky_seraph',
      name: 'Niebiański Serafin',
      asset: 'enemy_sky_seraph',
      imgSrc: ASSET_PATHS.enemy_sky_seraph,
      hp: 96,
      speed: 132,
      dmg: 23,
      xp: 7,
      score: 90,
      size: 19,
      spriteSize: 62,
      color: '#ffe89c',
      behavior: 'flutter',
      projectileType: 'star',
      stages: ['sky_citadel'],
      description: 'Skrzydlaty duch chmur unoszący się ponad złotymi mostami. Zwinny i niebezpieczny w stadach.'
    },
    sky_sentinel: {
      id: 'sky_sentinel',
      name: 'Strażnik Cytadeli',
      asset: 'enemy_sky_sentinel',
      imgSrc: ASSET_PATHS.enemy_sky_sentinel,
      hp: 210,
      speed: 68,
      dmg: 29,
      xp: 9,
      score: 115,
      size: 26,
      spriteSize: 74,
      color: '#f2c97d',
      behavior: 'tank_slam',
      projectileType: 'star',
      stages: ['sky_citadel'],
      description: 'Marmurowy kolos Podniebnej Cytadeli wykuty ze złotego kamienia. Strzeże mostów gwiazd.'
    }
  };

  const ENEMIES_LIST = Object.values(ENEMIES);

  const BOSSES = {
    mushroom_king: {
      id: 'mushroom_king',
      name: 'Król Muchomor',
      title: 'Władca Zarodników',
      asset: 'boss_mushroom_king',
      imgSrc: ASSET_PATHS.boss_mushroom_king,
      isBoss: true,
      hp: 9000,
      speed: 86,
      dmg: 26,
      xp: 45,
      stardustDrop: 12,
      score: 1500,
      size: 46,
      spriteSize: 164,
      color: '#e84c5c',
      behavior: 'boss_mushroom_king',
      projectileType: 'spore',
      patterns: ['spore_ring', 'stomp_leap', 'summon_mushrooms'],
      phase2Pattern: 'spore_eruption',
      stageHome: 'meadow',
      description: 'Koronowany patriarcha grzybowego ludu. Skacze z ogłuszającym tupnięciem i zasypuje polanę pierścieniami zarodników.'
    },
    moon_owl: {
      id: 'moon_owl',
      name: 'Wielka Sowa Księżycowa',
      title: 'Strażniczka Srebrnego Blasku',
      asset: 'boss_moon_owl',
      imgSrc: ASSET_PATHS.boss_moon_owl,
      isBoss: true,
      hp: 14000,
      speed: 114,
      dmg: 32,
      xp: 70,
      stardustDrop: 18,
      score: 3000,
      size: 50,
      spriteSize: 188,
      color: '#cde3ff',
      behavior: 'boss_moon_owl',
      projectileType: 'feather',
      patterns: ['feather_fan', 'lunar_dive', 'star_spiral'],
      phase2Pattern: 'crescent_barrage',
      stageHome: 'meadow',
      description: 'Majestatyczna strażniczka nocnego nieba. Ciska wachlarzami świetlistych piór i nurkuje ze srebrną falą uderzeniową.'
    },
    autumn_ent: {
      id: 'autumn_ent',
      name: 'Pradawny Ent Bursztynowy',
      title: 'Serce Jesiennej Kniei',
      asset: 'boss_autumn_ent',
      imgSrc: ASSET_PATHS.boss_autumn_ent,
      isBoss: true,
      hp: 21500,
      speed: 108,
      dmg: 50,
      xp: 90,
      stardustDrop: 24,
      score: 4500,
      size: 54,
      spriteSize: 196,
      color: '#e89438',
      behavior: 'boss_autumn_ent',
      projectileType: 'acorn',
      patterns: ['root_rings', 'burning_acorns', 'summon_acorns'],
      phase2Pattern: 'amber_tempest',
      stageHome: 'autumn',
      description: 'Tysiącletni dąb obudzony z jesiennego snu. Zrzuca deszcz płonących żołędzi i przyzywa gwardię dębowych rycerzyków.'
    },
    crystal_dragon: {
      id: 'crystal_dragon',
      name: 'Kryształowy Smok Świetlików',
      title: 'Klejnot Podziemnych Grot',
      asset: 'boss_crystal_dragon',
      imgSrc: ASSET_PATHS.boss_crystal_dragon,
      isBoss: true,
      hp: 25000,
      speed: 124,
      dmg: 46,
      xp: 120,
      stardustDrop: 30,
      score: 6500,
      size: 56,
      spriteSize: 204,
      color: '#5ce6ff',
      behavior: 'boss_crystal_dragon',
      projectileType: 'crystal',
      patterns: ['prism_beam', 'crystal_barrage', 'dash_sweep'],
      phase2Pattern: 'prismatic_crossfire',
      stageHome: 'crystal',
      description: 'Zwinny smok o łuskach z czystego akwamarynu. Omiata grotę pryzmatycznymi promieniami i salwami krystalicznych igieł.'
    },
    aurora_queen: {
      id: 'aurora_queen',
      name: 'Królowa Zorzy Polarnej',
      title: 'Władczyni Gwiezdnego Szczytu',
      asset: 'boss_aurora_queen',
      imgSrc: ASSET_PATHS.boss_aurora_queen,
      isBoss: true,
      hp: 34000,
      speed: 128,
      dmg: 56,
      xp: 160,
      stardustDrop: 38,
      score: 10000,
      size: 56,
      spriteSize: 208,
      color: '#7dffcf',
      behavior: 'boss_aurora_queen',
      projectileType: 'star',
      patterns: ['aurora_wave', 'astral_constellation', 'frost_nova', 'star_rain'],
      phase2Pattern: 'polar_vortex',
      stageHome: 'frost',
      description: 'Eteryczna władczyni zimowego firmamentu. Tkając wstęgi zorzy, wzywa konstelacje astralnych gwiazd i fale arktycznego mrozu.'
    },
    astral_phoenix: {
      id: 'astral_phoenix',
      name: 'Astralny Feniks Gwiazd',
      title: 'Wieczny Strażnik Cytadeli',
      asset: 'boss_astral_phoenix',
      imgSrc: ASSET_PATHS.boss_astral_phoenix,
      isBoss: true,
      hp: 42000,
      speed: 134,
      dmg: 58,
      xp: 220,
      stardustDrop: 55,
      score: 16000,
      size: 58,
      spriteSize: 218,
      color: '#ffd966',
      behavior: 'boss_astral_phoenix',
      projectileType: 'star',
      patterns: ['solar_ring', 'phoenix_dive', 'constellation_burst', 'summon_seraphs'],
      phase2Pattern: 'supernova_eclipse',
      stageHome: 'sky_citadel',
      description: 'Sekretny 6. Boss i władca Podniebnej Cytadeli! Szybuje ponad chmurami, ciskając pierścieniami gwiezdnego ognia i pikując w błysku supernowej.'
    }
  };

  const BOSSES_LIST = Object.values(BOSSES);

  /* ==========================================================================
     9. 10 STAŁYCH ULEPSZEŃ W KAPLICZCE GWIEZDNEGO PYŁU
  ========================================================================== */

  const META_UPGRADES = [
    {
      id: 'might',
      name: 'Iskra Mocy',
      icon: '⚔️',
      maxLevel: 5,
      costs: [30, 65, 115, 185, 280],
      effectPerLevel: '+8% obrażeń',
      description: 'Trwale zwiększa obrażenia wszystkich zaklęć i ewolucji o +8% na poziom.'
    },
    {
      id: 'vitality',
      name: 'Serce Polany',
      icon: '❤️',
      maxLevel: 5,
      costs: [25, 55, 100, 160, 240],
      effectPerLevel: '+16 maks. HP',
      description: 'Trwale zwiększa maksymalne zdrowie każdego bohatera o +16 HP na poziom.'
    },
    {
      id: 'agility',
      name: 'Zwinne Łapki',
      icon: '🐾',
      maxLevel: 5,
      costs: [25, 55, 95, 150, 225],
      effectPerLevel: '+5% prędkości',
      description: 'Trwale przyspiesza bieg bohatera o +5% na poziom.'
    },
    {
      id: 'wisdom',
      name: 'Mądrość Świetlików',
      icon: '📘',
      maxLevel: 5,
      costs: [30, 65, 110, 175, 260],
      effectPerLevel: '+10% XP',
      description: 'Zwiększa doświadczenie zdobywane z kryształków o +10% na poziom.'
    },
    {
      id: 'haste',
      name: 'Rytm Wiatru',
      icon: '⏳',
      maxLevel: 5,
      costs: [35, 75, 130, 210, 315],
      effectPerLevel: '-5% czasu odnowienia',
      description: 'Skraca czas odnowienia wszystkich zaklęć o 5% na poziom.'
    },
    {
      id: 'reach',
      name: 'Rozkwit Aury',
      icon: '🌀',
      maxLevel: 5,
      costs: [30, 65, 115, 180, 270],
      effectPerLevel: '+8% zasięgu i obszaru',
      description: 'Powiększa obszar działania oraz zasięg zaklęć o +8% na poziom.'
    },
    {
      id: 'luck',
      name: 'Gwiezdny Fart',
      icon: '🍀',
      maxLevel: 5,
      costs: [30, 65, 115, 180, 270],
      effectPerLevel: '+5% szansy na kryt',
      description: 'Zwiększa szansę na trafienia krytyczne o +5% na poziom.'
    },
    {
      id: 'greed',
      name: 'Złoty Zbieracz',
      icon: '✨',
      maxLevel: 5,
      costs: [40, 85, 145, 230, 340],
      effectPerLevel: '+18% Gwiezdnego Pyłu',
      description: 'Zwiększa ilość Gwiezdnego Pyłu zdobywanego po każdej wyprawie o +18% na poziom.'
    },
    {
      id: 'fate',
      name: 'Karty Losu',
      icon: '🃏',
      maxLevel: 3,
      costs: [60, 140, 260],
      effectPerLevel: '+1 Przelosowanie i +1 Wygnanie',
      description: 'Daje +1 dodatkowe Przelosowanie oraz +1 Wygnanie niechcianej karty na każdą wyprawę.'
    },
    {
      id: 'phoenix',
      name: 'Pióro Feniksa',
      icon: '🔥',
      maxLevel: 2,
      costs: [140, 340],
      effectPerLevel: '+1 Odrodzenie Feniksa',
      description: 'Pozwala raz na poziom uniknąć porażki — bohater odradza się w rozbłysku ognia z 60% HP i falą odpychającą wrogów!'
    }
  ];

  const META_UPGRADES_BY_ID = Object.fromEntries(META_UPGRADES.map((u) => [u.id, u]));

  /* ==========================================================================
     9B. WIELKIE CZARY / ULTIMATES (7 UNIKALNYCH MOCY — PO 1 DLA KAŻDEGO BOHATERA)
  ========================================================================== */

  const ULTIMATES = {
    star: {
      id: 'star_supernova',
      foxId: 'star',
      name: 'Supernowa Gwiazd',
      icon: '🌟',
      color: '#ffe484',
      glowColor: 'rgba(255, 228, 132, 0.80)',
      chargeKills: 38,
      duration: 1.8,
      shortDesc: 'Usuwa pociski wrogów + ogromny wybuch gwiezdny na całym ekranie.',
      description: 'Lisek uwalnia serce spadającej gwiazdy — zmiata wszystkie pociski wrogów i wywołuje potężną supernową na całym ekranie!',
      params: {
        clearEnemyProjectiles: true,
        screenWideDamage: 320,
        bossDamageMult: 1.25,
        knockback: 360,
        stunDuration: 1.2,
        shockwaveRadius: 960
      }
    },
    lynx: {
      id: 'lynx_tornado',
      foxId: 'lynx',
      name: 'Burza Pazurów i Liści',
      icon: '🌪️',
      color: '#ff9d47',
      glowColor: 'rgba(255, 157, 71, 0.78)',
      chargeKills: 36,
      duration: 5.0,
      shortDesc: '5 s hiper-prędkości, tnący wir pazurów i liści oraz przyciąganie XP.',
      description: 'Otacza Rysia jesiennym cyklonem cięć i liści na 5 sekund — drastycznie przyspiesza bieg, skraca CD Susu o połowę, tnie wrogów w wirze i wciąga XP!',
      params: {
        speedMult: 1.55,
        dashCdMult: 0.50,
        vortexRadius: 215,
        tickDamage: 52,
        tickInterval: 0.22,
        pullXpRadius: 720,
        invulnStartSec: 0.65
      }
    },
    bear: {
      id: 'bear_timestop',
      foxId: 'bear',
      name: 'Zatrzymanie Czasu Mrozu',
      icon: '❄️',
      color: '#8ce8ff',
      glowColor: 'rgba(140, 232, 255, 0.80)',
      chargeKills: 40,
      duration: 5.5,
      shortDesc: 'Zamraża wszystkich wrogów i pociski na 5,5 s, +50% kryta na zamrożonych.',
      description: 'Miś Polarny uderza lodową tarczą i zatrzymuje czas mroźną kopułą na 5,5 s — zamraża wrogów i pociski w miejscu, dając +50% szansy na kryty!',
      params: {
        freezeEnemies: true,
        freezeProjectiles: true,
        bossSlowFactor: 0.20,
        bonusCritOnFrozen: 0.50,
        initialDamage: 105,
        shatterBonusMult: 1.25
      }
    },
    raccoon: {
      id: 'raccoon_phoenix',
      foxId: 'raccoon',
      name: 'Alchemia Płomienia Feniksa',
      icon: '🔥',
      color: '#ff6e3b',
      glowColor: 'rgba(255, 110, 59, 0.82)',
      chargeKills: 42,
      duration: 3.0,
      shortDesc: '3 fale ognia alchemicznego podpalające ekran, usuwa pociski i leczy 12% HP.',
      description: 'Szop Alchemik rozbija fiolkę Feniksa — 3 potężne fale żaru podpalają cały ekran, niszczą wrogie pociski i leczą 12% maks. HP!',
      params: {
        waves: 3,
        waveDamage: 112,
        burnDps: 32,
        burnDuration: 4.2,
        healPct: 0.12,
        clearProjectilesInWave: true
      }
    },
    hare: {
      id: 'hare_eclipse',
      foxId: 'hare',
      name: 'Taniec Klonów Księżyca',
      icon: '🌑',
      color: '#b7c9ff',
      glowColor: 'rgba(183, 201, 255, 0.82)',
      chargeKills: 36,
      duration: 3.5,
      shortDesc: '4 orbitujące wybuchowe klony księżycowe + 3,5 s nietykalności cienia.',
      description: 'Zając Księżycowy staje się nietykalnym cieniem pełni na 3,5 s i przyzywa 4 orbitujące klony, które na końcu eksplodują srebrną falą!',
      params: {
        invulnerable: true,
        cloneCount: 4,
        orbitRadius: 118,
        orbitSpeed: 4.4,
        cloneExplosionDamage: 175,
        cloneExplosionRadius: 150,
        speedMult: 1.28
      }
    },
    beaver: {
      id: 'beaver_fortress',
      foxId: 'beaver',
      name: 'Forteca Bobra',
      icon: '🦫',
      color: '#78f0a4',
      glowColor: 'rgba(120, 240, 164, 0.84)',
      chargeKills: 35,
      duration: 4.5,
      shortDesc: 'Złote fale inżyniera, natychmiast 2 szmaragdowe wieżyczki, magnes XP i bonusowy Pył!',
      description: 'Bóbr uderza szmaragdowym młotkiem — stawia 2 natychmiastowe wieżyczki obronne, wysyła 5 fal energii i zamienia pokonanych w bonusowy Gwiezdny Pył i jagody!',
      params: {
        waves: 5,
        waveDamage: 118,
        waveRadius: 340,
        bonusTurrets: 2,
        killsPerStardust: 4,
        maxStardustPerCast: 25,
        berryDropChance: 0.16,
        xpMagnet: true
      }
    },
    badger: {
      id: 'badger_feast',
      foxId: 'badger',
      name: 'Wielka Uczta Borsuka',
      icon: '🍳',
      color: '#ffd066',
      glowColor: 'rgba(255, 208, 102, 0.85)',
      chargeKills: 42,
      duration: 4.0,
      shortDesc: 'Potężny 360° BONK zmiatający pociski + 3 gorące placki leczące + szał kuchni!',
      description: 'Borsuk uderza żeliwną patelnią w ziemię — ogłusza wrogów i zmiata pociski w 360°, rozrzuca 3 gorące placki leczące i daje 4 s szału kuchni (+26% SPD, +28% DMG)!',
      params: {
        clearEnemyProjectiles: true,
        slamDamage: 205,
        slamRadius: 320,
        stunDuration: 1.4,
        knockback: 420,
        pancakes: 3,
        pancakeHeal: 9,
        speedMult: 1.26,
        dmgMult: 1.28
      }
    }
  };

  const ULTIMATES_LIST = Object.values(ULTIMATES);

  /* ==========================================================================
     9C. MROCZNY KSIĘŻYC (6 STACKOWALNYCH MODYFIKATORÓW TRUDNOŚCI)
  ========================================================================== */

  const DARK_MOON_PER_LEVEL = {
    enemyHpPct: 14,
    enemyDmgPct: 12,
    enemySpeedPct: 4,
    bossHpPct: 18,
    bossSpeedPct: 4,
    ultChargePct: 12
  };

  const DARK_MOON_MODS = [
    {
      id: 'fast_foes',
      name: 'Szybkie Cienie',
      icon: '💨',
      color: '#9ec5ff',
      stardustBonusPct: 30,
      shortEffect: 'Wrogowie +26% prędkości',
      description: 'Leśne stworki poruszają się o 26% szybciej, zostawiając mniej czasu na uniki.',
      effects: { enemySpeedMult: 1.26 }
    },
    {
      id: 'tough_shells',
      name: 'Twarda Skorupa',
      icon: '🛡️',
      color: '#a8b8d8',
      stardustBonusPct: 35,
      shortEffect: 'Wrogowie +48% HP',
      description: 'Wszyscy zwykli przeciwnicy zyskują twardy pancerz zwiększający ich HP o 48%.',
      effects: { enemyHpMult: 1.48 }
    },
    {
      id: 'furious_bosses',
      name: 'Wściekli Bossowie',
      icon: '👹',
      color: '#ff7a7a',
      stardustBonusPct: 40,
      shortEffect: 'Bossowie +55% HP i +24% szybsi',
      description: 'Mini-bossowie i finałowi strażnicy zyskują +55% zdrowia i poruszają się o 24% szybciej.',
      effects: { bossHpMult: 1.55, bossSpeedMult: 1.24 }
    },
    {
      id: 'forest_swarm',
      name: 'Chmara Lasu',
      icon: '🪲',
      color: '#8ee67a',
      stardustBonusPct: 35,
      shortEffect: '+45% liczebności fal',
      description: 'Fale przeciwników nadciągają gęściej — tempo i liczebność spawnów wzrasta o 45%.',
      effects: { spawnRateMult: 1.45 }
    },
    {
      id: 'scarce_dew',
      name: 'Skąpa Rosa',
      icon: '🥀',
      color: '#e08cff',
      stardustBonusPct: 30,
      shortEffect: '-60% leczenia z jagód i rosy',
      description: 'Leśne jagody i krople rosy odnawiają o 60% mniej zdrowia podczas wyprawy.',
      effects: { healMult: 0.40 }
    },
    {
      id: 'lunar_curse',
      name: 'Księżycowe Przekleństwo',
      icon: '🌑',
      color: '#c084fc',
      stardustBonusPct: 35,
      shortEffect: 'Wrogowie +40% obrażeń',
      description: 'Zimny blask mrocznego księżyca wzmacnia ataki wszystkich wrogów i ich pocisków o 40%.',
      effects: { enemyDmgMult: 1.40 }
    }
  ];

  const DARK_MOON_MODS_BY_ID = Object.fromEntries(DARK_MOON_MODS.map((m) => [m.id, m]));

  function computeDarkMoonTotals(activeIds) {
    const rawList = Array.isArray(activeIds)
      ? activeIds
      : activeIds instanceof Set
        ? Array.from(activeIds)
        : [];
    const seen = new Set();
    const validIds = [];
    for (const id of rawList) {
      if (typeof id === 'string' && DARK_MOON_MODS_BY_ID[id] && !seen.has(id)) {
        seen.add(id);
        validIds.push(id);
      }
    }

    const lvl = validIds.length;
    const p = DARK_MOON_PER_LEVEL;
    const totals = {
      level: lvl,
      stardustBonusPct: 0,
      stardustMult: 1.0,
      enemySpeedMult: 1.0,
      enemyHpMult: 1.0,
      bossHpMult: 1.0,
      bossSpeedMult: 1.0,
      spawnRateMult: 1.0,
      healMult: 1.0,
      enemyDmgMult: 1.0,
      hpPressureMult: +(1 + (lvl * p.enemyHpPct) / 100).toFixed(4),
      dmgPressureMult: +(1 + (lvl * p.enemyDmgPct) / 100).toFixed(4),
      spdPressureMult: +(1 + (lvl * p.enemySpeedPct) / 100).toFixed(4),
      bossHpPressureMult: +(1 + (lvl * p.bossHpPct) / 100).toFixed(4),
      bossSpdPressureMult: +(1 + (lvl * p.bossSpeedPct) / 100).toFixed(4),
      ultChargeMult: +(1 + (lvl * p.ultChargePct) / 100).toFixed(4),
      perLevel: p,
      pressureSummary: lvl > 0
        ? dataFmt(
            'Presja Poz. {lvl}: +{hp}% HP • +{dmg}% obr. • +{spd}% prędk. • +{bhp}% HP bossów • +{ult}% kosztu Ulta',
            'Lv. {lvl} Pressure: +{hp}% HP • +{dmg}% dmg • +{spd}% spd • +{bhp}% boss HP • +{ult}% Ult cost',
            {
              lvl,
              hp: lvl * p.enemyHpPct,
              dmg: lvl * p.enemyDmgPct,
              spd: lvl * p.enemySpeedPct,
              bhp: lvl * p.bossHpPct,
              ult: lvl * p.ultChargePct
            }
          )
        : dataFmt(
            'Każdy aktywny poziom dodaje: +{hp}% HP, +{dmg}% obr., +{spd}% prędk., +{bhp}% HP bossów i +{ult}% kosztu Ulta.',
            'Each active level adds: +{hp}% HP, +{dmg}% dmg, +{spd}% spd, +{bhp}% boss HP, and +{ult}% Ult cost.',
            {
              hp: p.enemyHpPct,
              dmg: p.enemyDmgPct,
              spd: p.enemySpeedPct,
              bhp: p.bossHpPct,
              ult: p.ultChargePct
            }
          )
    };

    for (const id of validIds) {
      const mod = DARK_MOON_MODS_BY_ID[id];
      totals.stardustBonusPct += mod.stardustBonusPct;
      const eff = mod.effects || {};
      if (typeof eff.enemySpeedMult === 'number') totals.enemySpeedMult = +(totals.enemySpeedMult * eff.enemySpeedMult).toFixed(4);
      if (typeof eff.enemyHpMult === 'number') totals.enemyHpMult = +(totals.enemyHpMult * eff.enemyHpMult).toFixed(4);
      if (typeof eff.bossHpMult === 'number') totals.bossHpMult = +(totals.bossHpMult * eff.bossHpMult).toFixed(4);
      if (typeof eff.bossSpeedMult === 'number') totals.bossSpeedMult = +(totals.bossSpeedMult * eff.bossSpeedMult).toFixed(4);
      if (typeof eff.spawnRateMult === 'number') totals.spawnRateMult = +(totals.spawnRateMult * eff.spawnRateMult).toFixed(4);
      if (typeof eff.healMult === 'number') totals.healMult = +(totals.healMult * eff.healMult).toFixed(4);
      if (typeof eff.enemyDmgMult === 'number') totals.enemyDmgMult = +(totals.enemyDmgMult * eff.enemyDmgMult).toFixed(4);
    }

    totals.stardustMult = +(1 + totals.stardustBonusPct / 100).toFixed(4);
    return totals;
  }

  /* ==========================================================================
     9D. WĘDROWNY KRAM STAREGO BORSUKA ZIELARZA (6 TOWARÓW NA CZAS RUNDY)
  ========================================================================== */

  const MERCHANT_ITEMS = [
    {
      id: 'full_moon_elixir',
      name: 'Eliksir Pełni',
      icon: '🧪',
      color: '#7ef2a6',
      costType: 'stardust',
      cost: 12,
      shortEffect: 'Leczy 65% HP',
      description: 'Kojący napar z leśnych jagód i rosy pełni. Natychmiast przywraca 65% maksymalnego HP.',
      effect: { type: 'heal_pct', value: 0.65 }
    },
    {
      id: 'mastery_scroll',
      name: 'Zwój Mistrzostwa',
      icon: '📜',
      color: '#ffd670',
      costType: 'stardust',
      cost: 22,
      shortEffect: '+1 poziom losowej posiadanej broni',
      description: 'Starożytna runa rzemieślnika — natychmiast podnosi o +1 poziom losową posiadaną broń.',
      effect: { type: 'upgrade_random_weapon', levels: 1 }
    },
    {
      id: 'pocket_chest',
      name: 'Kieszonkowa Skrzynia',
      icon: '🎁',
      iconSrc: ASSET_PATHS.prop_chest,
      color: '#ffbe4f',
      costType: 'stardust',
      cost: 32,
      shortEffect: 'Natychmiast otwiera Skrzynię Skarbów!',
      description: 'Stary Borsuk Zielarz wyciąga spod płaszcza lśniącą szkatułkę. Natychmiast otwiera pełną Skrzynię Skarbów!',
      effect: { type: 'open_chest', count: 1 }
    },
    {
      id: 'badger_gold_magnet',
      name: 'Złoty Magnes Borsuka',
      icon: '🧲',
      color: '#7cc8ff',
      costType: 'stardust',
      cost: 15,
      shortEffect: 'Ściąga całe XP z mapy + +25% zasięgu zbierania',
      description: 'Natychmiast przyciąga całe XP z mapy i zwiększa zasięg zbierania o +25% do końca rundy.',
      effect: { type: 'magnet_all_and_buff', pickupRadiusPct: 0.25 }
    },
    {
      id: 'cursed_fury_vial',
      name: 'Przeklęta Fiolka Furii',
      icon: '⚗️',
      color: '#ff5e7e',
      costType: 'hp_pct',
      cost: 20,
      hpCostPct: 0.20,
      shortEffect: '+35% obrażeń do końca rundy (koszt: 20% aktualnego HP!)',
      description: 'Rubinowy wywar odwagi — wypicie kosztuje 20% aktualnego HP, lecz daje +35% obrażeń do końca rundy!',
      effect: { type: 'buff_damage', dmgPct: 0.35 }
    },
    {
      id: 'speed_essence',
      name: 'Esencja Szybkości',
      icon: '⚡',
      color: '#7ef0ff',
      costType: 'stardust',
      cost: 20,
      shortEffect: '+15% prędkości ruchu i -12% CD do końca rundy',
      description: 'Skrząca się esencja wiatru. Do końca rundy zwiększa prędkość ruchu o +15% i skraca CD o 12%.',
      effect: { type: 'buff_speed_haste', speedPct: 0.15, cooldownReductionPct: 0.12 }
    }
  ];

  const MERCHANT_ITEMS_BY_ID = Object.fromEntries(MERCHANT_ITEMS.map((item) => [item.id, item]));

  function rollMerchantItems(count = 4, rng = Math.random) {
    const pool = MERCHANT_ITEMS.slice();
    const target = Math.max(1, Math.min(pool.length, Math.floor(Number(count) || 4)));
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
    return pool.slice(0, target);
  }

  /* ==========================================================================
     9E. OŁTARZ PAKTU (5 OFERT RYZYKA-NAGRODY)
  ========================================================================== */

  const PACT_OFFERS = [
    {
      id: 'blood_pact',
      name: 'Pakt Krwi',
      icon: '🩸',
      color: '#ff5268',
      rewardText: 'Natychmiastowa Skrzynia Skarbów + 22 Pyłu',
      costText: 'Poświęć 25% maks. HP',
      description: 'Poświęć 25% maksymalnego HP, aby natychmiast otrzymać Skrzynię Skarbów oraz 22 Gwiezdnego Pyłu!',
      risk: { maxHpPctLoss: 0.25 },
      reward: { openChest: true, stardust: 22 }
    },
    {
      id: 'wrath_pact',
      name: 'Pakt Gniewu',
      icon: '🔥',
      color: '#ff8a3d',
      rewardText: '+40% obrażeń do końca rundy',
      costText: 'Wrogowie są +20% szybsi',
      description: 'Twoje zaklęcia zyskują +40% obrażeń do końca rundy, lecz wszyscy wrogowie poruszają się o 20% szybciej.',
      risk: { enemySpeedMult: 1.20 },
      reward: { dmgPct: 0.40 }
    },
    {
      id: 'hunter_pact',
      name: 'Pakt Łowcy',
      icon: '🎯',
      color: '#ffd159',
      rewardText: '1. Elita upuszcza Skrzynię, 2. +25 Pyłu i Wielki Magnes',
      costText: 'Przyzywa 2 Elity natychmiast',
      description: 'Ołtarz natychmiast przyzywa 2 potężne Elity — pierwsza upuszcza Skrzynię Skarbów, a druga +25 Pyłu i Wielki Magnes!',
      risk: { spawnElites: 2 },
      reward: { eliteChestDrop: true, eliteStardustDrop: 25 }
    },
    {
      id: 'golden_storm_pact',
      name: 'Pakt Złotej Burzy',
      icon: '⚡',
      color: '#ffe066',
      rewardText: 'Natychmiast 100% Wielkiego Czaru + +30% Pyłu w rundzie',
      costText: 'Wrogowie +20% obrażeń',
      description: 'Napełnia Wielki Czar do 100% i daje +30% Pyłu w rundzie, lecz wrogowie zadają o 20% więcej obrażeń.',
      risk: { enemyDmgMult: 1.20 },
      reward: { fillUltimate: true, stardustPct: 0.30 }
    },
    {
      id: 'rebirth_pact',
      name: 'Pakt Odrodzenia',
      icon: '🪶',
      color: '#b794ff',
      rewardText: '+1 dodatkowe Odrodzenie Feniksa w tej rundzie',
      costText: '-15% maks. HP',
      description: 'Ołtarz obdarza bohatera dodatkowym Odrodzeniem Feniksa na tę wyprawę w zamian za 15% maksymalnego HP.',
      risk: { maxHpPctLoss: 0.15 },
      reward: { extraRevives: 1 }
    }
  ];

  const PACT_OFFERS_BY_ID = Object.fromEntries(PACT_OFFERS.map((p) => [p.id, p]));

  function rollPactOffers(count = 2, rng = Math.random) {
    const pool = PACT_OFFERS.slice();
    const target = Math.max(1, Math.min(pool.length, Math.floor(Number(count) || 2)));
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
    return pool.slice(0, target);
  }

  /* ==========================================================================
     9F. WYZWANIE DNIA (DETERMINISTYCZNE PO DACIE YYYY-MM-DD)
  ========================================================================== */

  const DAILY_REWARD_STARDUST = 180;

  const DAILY_SPECIAL_RULES = [
    {
      id: 'one_weapon_double_haste',
      name: 'Mistrz Jednego Zaklęcia',
      icon: '🎯',
      description: 'Tylko 1 broń, ale ×2 szybkość ataku!',
      modifiers: { maxWeapons: 1, cooldownMult: 0.50, orbitSpeedMult: 1.75 }
    },
    {
      id: 'glass_mage',
      name: 'Szklany Mag',
      icon: '🔮',
      description: 'Szklany Mag: ×2 obrażenia, 50% HP!',
      modifiers: { dmgMult: 2.0, maxHpMult: 0.50 }
    },
    {
      id: 'chest_rain',
      name: 'Deszcz Skrzyń',
      icon: '🎁',
      description: 'Deszcz Skrzyń: częstsze Złote Żuczki i +50% Szczęścia!',
      modifiers: { scarabRateMult: 2.5, luckBonus: 0.50, chestBonusChance: 0.35 }
    },
    {
      id: 'hyper_speed',
      name: 'Wicher Polany',
      icon: '💨',
      description: 'Wicher Polany: +35% prędkości bohatera i -40% CD Susu!',
      modifiers: { speedMult: 1.35, dashCdMult: 0.60 }
    },
    {
      id: 'crit_frenzy',
      name: 'Burza Krytyków',
      icon: '⚡',
      description: 'Burza Krytyków: +45% szansy na kryty i ×2.5 dmg kryta!',
      modifiers: { critBonus: 0.45, critMultOverride: 2.5 }
    },
    {
      id: 'ult_storm',
      name: 'Fala Mocy',
      icon: '🌟',
      description: 'Fala Mocy: Wielki Czar ładuje się 2× szybciej!',
      modifiers: { ultChargeRateMult: 2.0 }
    }
  ];

  const DAILY_SPECIAL_RULES_BY_ID = Object.fromEntries(DAILY_SPECIAL_RULES.map((r) => [r.id, r]));

  const DAILY_TITLE_PREFIXES = [
    'Próba Gwiazd',
    'Kronika Dnia',
    'Księżycowy Szlak',
    'Zew Zaczarowanej Polany',
    'Rytuał Świetlików',
    'Pieśń Zorzy'
  ];

  const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

  function formatDateKey(dateObj = new Date()) {
    if (typeof dateObj === 'string' && DATE_KEY_RE.test(dateObj.trim())) {
      return dateObj.trim();
    }
    const d = dateObj instanceof Date && !Number.isNaN(dateObj.getTime())
      ? dateObj
      : new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function hashStringFNV1a(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  }

  function createSeededRng(seed) {
    let a = seed >>> 0;
    return function next() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function getDailyChallenge(dateObj = new Date()) {
    const dateKey = formatDateKey(dateObj);
    const seed = hashStringFNV1a(`lisek_daily_v1::${dateKey}`);
    const rng = createSeededRng(seed);

    const stage = STAGES[Math.floor(rng() * STAGES.length)];
    const fox = FOXES[Math.floor(rng() * FOXES.length)];
    const rule = DAILY_SPECIAL_RULES[Math.floor(rng() * DAILY_SPECIAL_RULES.length)];
    const prefixIdx = Math.floor(rng() * DAILY_TITLE_PREFIXES.length);
    const i18nMod = getI18n();
    const enPrefixes = i18nMod && i18nMod.DATA_EN && Array.isArray(i18nMod.DATA_EN.DAILY_TITLE_PREFIXES)
      ? i18nMod.DATA_EN.DAILY_TITLE_PREFIXES
      : DAILY_TITLE_PREFIXES;
    const prefix = currentLocale === 'en'
      ? (enPrefixes[prefixIdx] || DAILY_TITLE_PREFIXES[prefixIdx])
      : DAILY_TITLE_PREFIXES[prefixIdx];

    // Deterministycznie 1 lub 2 modyfikatory Mrocznego Księżyca
    const modCount = rng() < 0.35 ? 1 : 2;
    const modPool = DARK_MOON_MODS.slice();
    const darkMoonIds = [];
    for (let i = 0; i < modCount && modPool.length > 0; i++) {
      const idx = Math.floor(rng() * modPool.length);
      darkMoonIds.push(modPool.splice(idx, 1)[0].id);
    }

    const title = `${prefix}: ${rule.name}`;
    const subtitle = dataFmt(
      '{fox} • {stage} • Mroczny Księżyc {n}',
      '{fox} • {stage} • Dark Moon {n}',
      { fox: fox.name, stage: stage.name, n: darkMoonIds.length }
    );

    return {
      dateKey,
      title,
      subtitle,
      stageId: stage.id,
      foxId: fox.id,
      modeId: 'classic',
      darkMoonIds,
      specialRuleId: rule.id,
      specialRuleName: rule.name,
      specialRuleDesc: rule.description,
      specialRuleIcon: rule.icon,
      specialRuleModifiers: { ...rule.modifiers },
      rewardStardust: DAILY_REWARD_STARDUST
    };
  }

  /* ==========================================================================
     10. 18 BAJKOWYCH OSIĄGNIĘĆ (NAGRODY 40–250 GWIEZDNEGO PYŁU)
  ========================================================================== */

  function getTotalMetaLevels(state) {
    const up = (state && state.metaUpgrades) || {};
    let sum = 0;
    for (const u of META_UPGRADES) {
      sum += Math.max(0, Math.floor(Number(up[u.id]) || 0));
    }
    return sum;
  }

  function getBestDarkMoonLevel(state) {
    let best = Math.max(0, Math.floor(Number(state && state.stats && state.stats.bestDarkMoonLevel) || 0));
    const map = (state && state.bestDarkMoonByStage) || {};
    for (const v of Object.values(map)) {
      const n = Math.max(0, Math.floor(Number(v) || 0));
      if (n > best) best = n;
    }
    return best;
  }

  function getVictoriousHeroCount(state) {
    const map = (state && state.victoriesByFox) || {};
    let cnt = 0;
    for (const f of FOXES) {
      if ((Number(map[f.id]) || 0) > 0) cnt++;
    }
    return cnt;
  }

  const ACHIEVEMENTS = [
    {
      id: 'first_run',
      name: 'Pierwsze Kroki na Polanie',
      icon: '🌱',
      reward: 40,
      description: 'Rozegraj swoją pierwszą wyprawę w Kronikach Gwiazd.',
      progress: (s) => ({ current: Math.min(1, s.stats.totalRuns), target: 1 }),
      check: (s) => s.stats.totalRuns >= 1
    },
    {
      id: 'first_victory',
      name: 'Świt Zwycięstwa',
      icon: '🏆',
      reward: 80,
      description: 'Ukończ zwycięsko dowolny etap wyprawy.',
      progress: (s) => ({ current: Math.min(1, s.stats.totalVictories), target: 1 }),
      check: (s) => s.stats.totalVictories >= 1
    },
    {
      id: 'kills_100',
      name: 'Obrońca Polany',
      icon: '🗡️',
      reward: 45,
      description: 'Pokonaj łącznie 100 leśnych stworków.',
      progress: (s) => ({ current: Math.min(100, s.stats.totalKills), target: 100 }),
      check: (s) => s.stats.totalKills >= 100
    },
    {
      id: 'kills_500',
      name: 'Pogromca Cieni',
      icon: '⚔️',
      reward: 90,
      description: 'Pokonaj łącznie 500 leśnych stworków.',
      progress: (s) => ({ current: Math.min(500, s.stats.totalKills), target: 500 }),
      check: (s) => s.stats.totalKills >= 500
    },
    {
      id: 'kills_2000',
      name: 'Legenda Zaklętego Lasu',
      icon: '👑',
      reward: 160,
      description: 'Pokonaj łącznie 2000 leśnych stworków.',
      progress: (s) => ({ current: Math.min(2000, s.stats.totalKills), target: 2000 }),
      check: (s) => s.stats.totalKills >= 2000
    },
    {
      id: 'first_evo',
      name: 'Przebudzenie Legendy',
      icon: '✨',
      reward: 75,
      description: 'Stwórz swoją pierwszą legendarną ewolucję zaklęcia.',
      progress: (s) => ({ current: Math.min(1, s.discoveredEvolutions.length), target: 1 }),
      check: (s) => s.discoveredEvolutions.length >= 1
    },
    {
      id: 'three_evos',
      name: 'Arcymistrz Ewolucji',
      icon: '🌟',
      reward: 140,
      description: 'Odkryj łącznie 3 różne legendarne ewolucje zaklęć.',
      progress: (s) => ({ current: Math.min(3, s.discoveredEvolutions.length), target: 3 }),
      check: (s) => s.discoveredEvolutions.length >= 3
    },
    {
      id: 'clear_meadow',
      name: 'Strażnik Zaczarowanej Polany',
      icon: '🌿',
      reward: 85,
      description: 'Pokonaj finałowego bossa na Etapie I: Zaczarowana Polana.',
      progress: (s) => ({ current: s.clearedStages.includes('meadow') ? 1 : 0, target: 1 }),
      check: (s) => s.clearedStages.includes('meadow')
    },
    {
      id: 'clear_autumn',
      name: 'Władca Bursztynowej Kniei',
      icon: '🍁',
      reward: 120,
      description: 'Pokonaj finałowego bossa na Etapie II: Bursztynowa Knieja.',
      progress: (s) => ({ current: s.clearedStages.includes('autumn') ? 1 : 0, target: 1 }),
      check: (s) => s.clearedStages.includes('autumn')
    },
    {
      id: 'clear_crystal',
      name: 'Zdobywca Kryształowej Groty',
      icon: '💎',
      reward: 160,
      description: 'Pokonaj finałowego bossa na Etapie III: Kryształowa Grota Świetlików.',
      progress: (s) => ({ current: s.clearedStages.includes('crystal') ? 1 : 0, target: 1 }),
      check: (s) => s.clearedStages.includes('crystal')
    },
    {
      id: 'clear_frost',
      name: 'Korona Zorzy Polarnej',
      icon: '❄️',
      reward: 250,
      description: 'Pokonaj Królową Zorzy na Etapie IV: Gwiezdny Szczyt Księżyca.',
      progress: (s) => ({ current: s.clearedStages.includes('frost') ? 1 : 0, target: 1 }),
      check: (s) => s.clearedStages.includes('frost')
    },
    {
      id: 'survive_15m',
      name: 'Niezłomny Wędrowiec',
      icon: '⏳',
      format: 'time',
      reward: 130,
      description: 'Przetrwaj co najmniej 15 minut w jednej wyprawie.',
      progress: (s) => ({ current: Math.min(900, Math.floor(s.stats.bestSurvivalSec)), target: 900 }),
      check: (s) => s.stats.bestSurvivalSec >= 900
    },
    {
      id: 'dust_1000',
      name: 'Skarbiec Gwiezdnego Pyłu',
      icon: '💫',
      reward: 110,
      description: 'Zdobądź łącznie 1000 Gwiezdnego Pyłu we wszystkich wyprawach.',
      progress: (s) => ({ current: Math.min(1000, Math.floor(s.stats.totalStardustEarned)), target: 1000 }),
      check: (s) => s.stats.totalStardustEarned >= 1000
    },
    {
      id: 'all_foxes',
      name: 'Drużyna Zaczarowanej Polany',
      icon: '🐾',
      reward: 220,
      description: 'Odblokuj wszystkich 7 zwierzęcych bohaterów Zaczarowanej Polany.',
      progress: (s) => ({ current: Math.min(FOXES.length, s.unlockedFoxes.length), target: FOXES.length }),
      check: (s) => s.unlockedFoxes.length >= FOXES.length
    },
    {
      id: 'shrine_devotee',
      name: 'Błogosławieństwo Kapliczki',
      icon: '⛩️',
      reward: 100,
      description: 'Wykup łącznie 10 poziomów stałych ulepszeń w Kapliczce Pyłu.',
      progress: (s) => ({ current: Math.min(10, getTotalMetaLevels(s)), target: 10 }),
      check: (s) => getTotalMetaLevels(s) >= 10
    },
    {
      id: 'dark_moon_master',
      name: 'Mistrz Mrocznego Księżyca',
      icon: '🌑',
      reward: 180,
      description: 'Ukończ zwycięsko dowolny etap z co najmniej 3 aktywnymi modyfikatorami Mrocznego Księżyca.',
      progress: (s) => ({ current: Math.min(3, getBestDarkMoonLevel(s)), target: 3 }),
      check: (s) => getBestDarkMoonLevel(s) >= 3
    },
    {
      id: 'badger_customer',
      name: 'Klient Borsuka',
      icon: '🦡',
      reward: 95,
      description: 'Kup łącznie 3 towary w wędrownym kramie Starego Borsuka Zielarza.',
      progress: (s) => ({ current: Math.min(3, (s.stats && s.stats.merchantPurchases) || 0), target: 3 }),
      check: (s) => ((s.stats && s.stats.merchantPurchases) || 0) >= 3
    },
    {
      id: 'daily_glory',
      name: 'Dzień Chwały',
      icon: '🗓️',
      reward: 120,
      description: 'Ukończ zwycięsko swoje pierwsze Wyzwanie Dnia.',
      progress: (s) => ({ current: Math.min(1, Object.keys((s && s.completedDailies) || {}).length), target: 1 }),
      check: (s) => Object.keys((s && s.completedDailies) || {}).length >= 1
    },
    {
      id: 'clear_sky_citadel',
      name: 'Władca Podniebnej Cytadeli',
      icon: '🏛️',
      reward: 350,
      description: 'Pokonaj Astralnego Feniksa na Etapie V: Podniebna Cytadela Gwiazd.',
      progress: (s) => ({ current: s.clearedStages.includes('sky_citadel') ? 1 : 0, target: 1 }),
      check: (s) => s.clearedStages.includes('sky_citadel')
    },
    {
      id: 'unlock_all_weapons',
      name: 'Arsenał Legendy',
      icon: '✨',
      reward: 240,
      description: 'Odblokuj wszystkie 21 broni w Księdze Kronik poprzez wyzwania.',
      progress: (s) => ({ current: Math.min(WEAPONS_LIST.length, (s.unlockedWeapons || DEFAULT_UNLOCKED_WEAPONS).length), target: WEAPONS_LIST.length }),
      check: (s) => (s.unlockedWeapons || DEFAULT_UNLOCKED_WEAPONS).length >= WEAPONS_LIST.length
    },
    {
      id: 'first_synergy',
      name: 'Alchemia Żywiołów',
      icon: '⚡',
      reward: 75,
      description: 'Aktywuj swoją pierwszą Synergię pary zaklęć podczas wyprawy.',
      progress: (s) => ({ current: Math.min(1, ((s && s.discoveredSynergies) || []).length), target: 1 }),
      check: (s) => ((s && s.discoveredSynergies) || []).length >= 1
    },
    {
      id: 'five_synergies',
      name: 'Mistrz Synergii',
      icon: '🔮',
      reward: 160,
      description: 'Odkryj łącznie 5 różnych Synergii zaklęć.',
      progress: (s) => ({ current: Math.min(5, ((s && s.discoveredSynergies) || []).length), target: 5 }),
      check: (s) => ((s && s.discoveredSynergies) || []).length >= 5
    },
    {
      id: 'ten_evos',
      name: 'Księga Ewolucji',
      icon: '📖',
      reward: 220,
      description: 'Odkryj łącznie 10 różnych legendarnych ewolucji zaklęć.',
      progress: (s) => ({ current: Math.min(10, (s.discoveredEvolutions || []).length), target: 10 }),
      check: (s) => (s.discoveredEvolutions || []).length >= 10
    },
    {
      id: 'boss_rush_first',
      name: 'Łowca Bossów',
      icon: '⚔️',
      reward: 140,
      description: 'Ukończ zwycięsko tryb Polowanie na Bossów (wszystkich 6 Bossów).',
      progress: (s) => ({ current: Math.min(1, (s.stats && s.stats.bossRushVictories) || 0), target: 1 }),
      check: (s) => ((s.stats && s.stats.bossRushVictories) || 0) >= 1
    },
    {
      id: 'boss_rush_three',
      name: 'Pogromca Tytanów',
      icon: '🐉',
      reward: 220,
      description: 'Odnieś łącznie 3 zwycięstwa w trybie Polowanie na Bossów.',
      progress: (s) => ({ current: Math.min(3, (s.stats && s.stats.bossRushVictories) || 0), target: 3 }),
      check: (s) => ((s.stats && s.stats.bossRushVictories) || 0) >= 3
    },
    {
      id: 'pact_taker',
      name: 'Pakt z Cieniem',
      icon: '🕯️',
      reward: 95,
      description: 'Zawrzyj łącznie 3 pakty przy Ołtarzach Paktu.',
      progress: (s) => ({ current: Math.min(3, (s.stats && s.stats.pactsAccepted) || 0), target: 3 }),
      check: (s) => ((s.stats && s.stats.pactsAccepted) || 0) >= 3
    },
    {
      id: 'shrine_guardian',
      name: 'Opiekun Kapliczek',
      icon: '🗿',
      reward: 95,
      description: 'Oczyść łącznie 5 Kapliczek Runicznych podczas wypraw.',
      progress: (s) => ({ current: Math.min(5, (s.stats && s.stats.shrinesCleared) || 0), target: 5 }),
      check: (s) => ((s.stats && s.stats.shrinesCleared) || 0) >= 5
    },
    {
      id: 'ult_master',
      name: 'Władca Wielkiego Czaru',
      icon: '🌠',
      reward: 110,
      description: 'Użyj Wielkiego Czaru łącznie 25 razy.',
      progress: (s) => ({ current: Math.min(25, (s.stats && s.stats.ultimatesUsed) || 0), target: 25 }),
      check: (s) => ((s.stats && s.stats.ultimatesUsed) || 0) >= 25
    },
    {
      id: 'combo_100',
      name: 'Wirujące Combo',
      icon: '🔥',
      reward: 120,
      description: 'Osiągnij serię combo co najmniej ×100 w jednej wyprawie.',
      progress: (s) => ({ current: Math.min(100, (s.stats && s.stats.bestMaxCombo) || 0), target: 100 }),
      check: (s) => ((s.stats && s.stats.bestMaxCombo) || 0) >= 100
    },
    {
      id: 'combo_250',
      name: 'Furia Niepowstrzymanych',
      icon: '💥',
      reward: 180,
      description: 'Osiągnij serię combo co najmniej ×250 w jednej wyprawie.',
      progress: (s) => ({ current: Math.min(250, (s.stats && s.stats.bestMaxCombo) || 0), target: 250 }),
      check: (s) => ((s.stats && s.stats.bestMaxCombo) || 0) >= 250
    },
    {
      id: 'victory_3_heroes',
      name: 'Rada Leśnych Bohaterów',
      icon: '🦊',
      reward: 150,
      description: 'Ukończ zwycięsko wyprawę co najmniej 3 różnymi zwierzęcymi bohaterami.',
      progress: (s) => ({ current: Math.min(3, getVictoriousHeroCount(s)), target: 3 }),
      check: (s) => getVictoriousHeroCount(s) >= 3
    },
    {
      id: 'victory_all_heroes',
      name: 'Legenda Siedmiu Bohaterów',
      icon: '🏅',
      reward: 320,
      description: 'Odnieś zwycięstwo każdym z 7 zwierzęcych bohaterów Zaczarowanej Polany.',
      progress: (s) => ({ current: Math.min(FOXES.length, getVictoriousHeroCount(s)), target: FOXES.length }),
      check: (s) => getVictoriousHeroCount(s) >= FOXES.length
    },
    {
      id: 'endless_voyager',
      name: 'Poza Horyzontem',
      icon: '♾️',
      format: 'time',
      reward: 170,
      description: 'Przetrwaj co najmniej 5 minut w Trybie Nieskończonym po pokonaniu finałowego bossa.',
      progress: (s) => ({ current: Math.min(300, Math.floor((s.stats && s.stats.bestEndlessExtraSec) || 0)), target: 300 }),
      check: (s) => ((s.stats && s.stats.bestEndlessExtraSec) || 0) >= 300
    },
    {
      id: 'dark_moon_max',
      name: 'Zaćmienie Absolutu',
      icon: '🌚',
      reward: 380,
      description: 'Ukończ zwycięsko dowolny etap z wszystkimi 6 aktywnymi klątwami Mrocznego Księżyca.',
      progress: (s) => ({ current: Math.min(DARK_MOON_MODS.length, getBestDarkMoonLevel(s)), target: DARK_MOON_MODS.length }),
      check: (s) => getBestDarkMoonLevel(s) >= DARK_MOON_MODS.length
    }
  ];

  const ACHIEVEMENTS_BY_ID = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a]));

  /* ==========================================================================
     11. FUNKCJE POMOCNICZE (EWOLUCJE, BILANS PYŁU, BESTIARIUSZ, ULTIMATES)
  ========================================================================== */

  const LEGACY_FOX_TO_HERO = {
    autumn: 'lynx',
    frost: 'bear',
    flame: 'raccoon',
    moon: 'hare',
    royal: 'beaver'
  };

  function getFox(id) {
    if (FOXES_BY_ID[id]) return FOXES_BY_ID[id];
    if (LEGACY_FOX_TO_HERO[id] && FOXES_BY_ID[LEGACY_FOX_TO_HERO[id]]) return FOXES_BY_ID[LEGACY_FOX_TO_HERO[id]];
    return FOXES[0];
  }

  function getFoxSkin(id) {
    return FOX_SKINS_BY_ID[id] || FOX_SKINS[0];
  }

  function getStage(id) {
    return STAGES_BY_ID[id] || STAGES[0];
  }

  function getSessionMode(id) {
    return SESSION_MODES_BY_ID[id] || SESSION_MODES_BY_ID.classic;
  }

  function getWeapon(id) {
    return WEAPONS[id] || null;
  }

  function getPassive(id) {
    return PASSIVES[id] || null;
  }

  function getEvolution(id) {
    return EVOLUTIONS[id] || null;
  }

  function getEvolutionForWeapon(weaponId) {
    const w = WEAPONS[weaponId];
    return w && w.evolutionId ? EVOLUTIONS[w.evolutionId] || null : null;
  }

  function getEnemyOrBoss(id) {
    return ENEMIES[id] || BOSSES[id] || null;
  }

  function getUltimate(foxId) {
    if (ULTIMATES[foxId]) return ULTIMATES[foxId];
    if (LEGACY_FOX_TO_HERO[foxId] && ULTIMATES[LEGACY_FOX_TO_HERO[foxId]]) return ULTIMATES[LEGACY_FOX_TO_HERO[foxId]];
    return ULTIMATES.star;
  }

  /**
   * Zwraca listę obiektów ewolucji gotowych do zdobycia w bieżącej rundzie:
   * broń na poziomie >= maxLevel (5) ORAZ sparowany relikt na poziomie >= 1,
   * których jeszcze nie posiadamy.
   */
  function getAvailableEvolutions(weaponLevels, passiveLevels, ownedEvolutions) {
    const owned = new Set(
      Array.isArray(ownedEvolutions)
        ? ownedEvolutions
        : ownedEvolutions instanceof Set
          ? Array.from(ownedEvolutions)
          : Object.keys(ownedEvolutions || {}).filter((k) => ownedEvolutions[k])
    );
    const wMap = weaponLevels || {};
    const pMap = passiveLevels || {};
    const ready = [];
    for (const evo of EVOLUTIONS_LIST) {
      if (owned.has(evo.id)) continue;
      const wDef = WEAPONS[evo.weaponId];
      const reqLvl = wDef ? wDef.maxLevel : 5;
      if ((Number(wMap[evo.weaponId]) || 0) >= reqLvl && (Number(pMap[evo.passiveId]) || 0) >= 1) {
        ready.push(evo);
      }
    }
    return ready;
  }

  /**
   * Wylicza szczegółowy rozkład nagrody Gwiezdnego Pyłu za wyprawę (używany zarówno
   * przy przyznawaniu Pyłu, jak i w ekranie Podsumowania, żeby liczby zawsze się zgadzały).
   */
  function calculateRunStardustBreakdown(runSummary, metaBonuses) {
    const s = runSummary || {};
    const stage = getStage(s.stageId);
    const mode = getSessionMode(s.modeId);
    const fox = getFox(s.foxId);
    const isEndlessDelta = Boolean(s.isEndlessContinuation);
    const durationSec = Math.max(0, Number(s.durationSec ?? s.timeSec ?? 0) || 0);
    const kills = Math.max(0, Math.floor(Number(s.kills) || 0));
    const victory = !isEndlessDelta && Boolean(s.victory);
    const directCollected = Math.max(0, Math.floor(Number(s.stardustCollected) || 0));

    let bossKills = Math.max(0, Math.floor(Number(s.bossKills) || 0));
    if (!bossKills && s.killsByType && typeof s.killsByType === 'object') {
      for (const [k, v] of Object.entries(s.killsByType)) {
        if (BOSSES[k]) bossKills += Math.max(0, Math.floor(Number(v) || 0));
      }
    }

    let timePart;
    let killPart;
    if (isEndlessDelta) {
      const prevDur = Math.max(0, Number(s.prevDurationSec) || 0);
      const totalDur = Math.max(prevDur, Number(s.totalDurationSec ?? (prevDur + durationSec)) || 0);
      timePart = Math.max(0, Math.floor(totalDur / 60) * 2 - Math.floor(prevDur / 60) * 2);

      const prevKills = Math.max(0, Math.floor(Number(s.prevKills) || 0));
      const totalKills = Math.max(prevKills, Math.floor(Number(s.totalKills ?? (prevKills + kills)) || 0));
      killPart = Math.max(0, Math.min(20, Math.floor(totalKills / 75)) - Math.min(20, Math.floor(prevKills / 75)));
    } else {
      timePart = Math.floor(durationSec / 60) * 2;
      killPart = Math.min(20, Math.floor(kills / 75));
    }
    const bossPart = bossKills * 6;
    const victoryPart = victory ? 20 : 0;
    const base = timePart + killPart + bossPart + victoryPart;

    const metaMult = metaBonuses && typeof metaBonuses.stardustMult === 'number'
      ? metaBonuses.stardustMult
      : 1.0;
    const foxMult = fox && fox.bonuses ? fox.bonuses.stardustMult : 1.0;
    const extraMult = Math.max(0.1, Number(s.bonusStardustMult) || 1.0);
    const darkMoonMult = typeof s.darkMoonMult === 'number' && Number.isFinite(s.darkMoonMult) && s.darkMoonMult > 0
      ? s.darkMoonMult
      : (Array.isArray(s.darkMoonIds) && s.darkMoonIds.length > 0
        ? computeDarkMoonTotals(s.darkMoonIds).stardustMult
        : 1.0);

    // Addytywne składanie bonusów ekonomicznych (Sakiewka Pyłu i Pakt Złotej Burzy działają w 100% zgodnie z opisem!)
    const metaBonus = Math.max(0, metaMult - 1) * 0.40;
    const foxBonus = Math.max(0, foxMult - 1);
    const extraBonus = Math.max(0, extraMult - 1);
    const perkBonus = metaBonus + foxBonus + extraBonus;
    const rewardMult = stage.stardustMult * mode.stardustMult * (1 + perkBonus) * darkMoonMult;
    const directRate = 0.45 + Math.max(0, darkMoonMult - 1) * 0.30;
    const baseReward = Math.round(base * rewardMult);
    const directPart = Math.round(directCollected * directRate);
    const rawTotal = baseReward + directPart;

    const qualifiesForMin = !isEndlessDelta && !s.skipMinFloor && (durationSec >= 20 || kills >= 5 || directCollected > 0);
    const total = qualifiesForMin ? Math.max(10, rawTotal) : Math.max(0, rawTotal);
    const minFloorApplied = qualifiesForMin && total > rawTotal;

    const dmLevel = Math.max(
      Array.isArray(s.darkMoonIds) ? s.darkMoonIds.length : 0,
      Math.floor(Number(s.darkMoonLevel) || 0)
    );
    const chips = [];
    if (isEndlessDelta) {
      chips.push({ key: 'endless', label: dataPick('∞ Premia Nieskończonego', '∞ Endless Bonus'), value: '' });
    }
    if (timePart > 0 || !isEndlessDelta) {
      chips.push({ key: 'time', label: dataPick('Czas', 'Time'), value: `+${timePart}` });
    }
    if (killPart > 0 || !isEndlessDelta) {
      chips.push({ key: 'kills', label: dataPick('Wrogowie', 'Enemies'), value: `+${killPart}` });
    }
    if (bossPart > 0) {
      chips.push({ key: 'bosses', label: dataPick('Bossowie', 'Bosses'), value: `+${bossPart}` });
    }
    if (victoryPart > 0) {
      chips.push({ key: 'victory', label: dataPick('Zwycięstwo', 'Victory'), value: `+${victoryPart}` });
    }
    if (stage.stardustMult !== 1) {
      chips.push({ key: 'stage', label: dataPick('Etap', 'Stage'), value: `×${stage.stardustMult}` });
    }
    if (mode.stardustMult !== 1) {
      chips.push({ key: 'mode', label: dataPick('Tryb', 'Mode'), value: `×${mode.stardustMult}` });
    }
    if (foxBonus > 0) {
      chips.push({ key: 'fox', label: fox.name, value: `+${Math.round(foxBonus * 100)}%` });
    }
    if (metaBonus > 0) {
      chips.push({ key: 'shrine', label: dataPick('Kapliczka', 'Shrine'), value: `+${Math.round(metaBonus * 100)}%` });
    }
    if (extraBonus > 0) {
      chips.push({ key: 'extra', label: dataPick('Sakiewka / Pakt', 'Pouch / Pact'), value: `+${Math.round(extraBonus * 100)}%` });
    }
    if (dmLevel > 0) {
      const dmMultStr = darkMoonMult > 1 ? `×${darkMoonMult.toFixed(2)}` : dataFmt('Poz. {n}', 'Lv. {n}', { n: dmLevel });
      chips.push({
        key: 'dark_moon',
        label: dataFmt('🌙 Mroczny Księżyc ({n})', '🌙 Dark Moon ({n})', { n: dmLevel }),
        value: dmMultStr
      });
    }
    if (base > 0 && Math.abs(rewardMult - 1) > 0.005) {
      chips.push({
        key: 'base',
        label: dataFmt('Baza ×{m}', 'Base ×{m}', { m: rewardMult.toFixed(2) }),
        value: `+${baseReward}`
      });
    }
    if (directCollected > 0) {
      const ratePct = Math.round(directRate * 100);
      chips.push({
        key: 'direct',
        label: dataFmt('Pył z rundy ({pct}% z {n})', 'Run Dust ({pct}% of {n})', { pct: ratePct, n: directCollected }),
        value: `+${directPart}`
      });
    }
    if (minFloorApplied) {
      chips.push({
        key: 'min_floor',
        label: dataPick('Min. nagroda', 'Min. reward'),
        value: `${total} ✨`
      });
    }

    return {
      timePart,
      killPart,
      bossPart,
      victoryPart,
      base,
      stageMult: stage.stardustMult,
      modeMult: mode.stardustMult,
      metaBonus,
      foxBonus,
      extraBonus,
      perkBonus,
      darkMoonMult,
      rewardMult,
      baseReward,
      directCollected,
      directRate,
      directPart,
      minFloorApplied,
      isEndlessDelta,
      chips,
      total
    };
  }

  /**
   * Wylicza nagrodę Gwiezdnego Pyłu za ukończoną lub przegraną wyprawę.
   */
  function calculateRunStardust(runSummary, metaBonuses) {
    return calculateRunStardustBreakdown(runSummary, metaBonuses).total;
  }

  /* ==========================================================================
     12. META-PROGRESJA I TRWAŁY ZAPIS (MetaStore)
  ========================================================================== */

  function clampVfxOpacity(v, fallback = 1.0) {
    const num = Number(v);
    if (!Number.isFinite(num)) return fallback;
    return Math.round(Math.max(0.3, Math.min(1.0, num)) * 100) / 100;
  }

  function normalizeGraphicsQuality(v, fallback = 'ultra') {
    if (v === 'low' || v === 'medium' || v === 'ultra') return v;
    if (v === 'high') return 'ultra';
    return fallback;
  }

  // Domyślna jakość: telefony i tablety (dotyk) najniższa, komputery najwyższa
  function defaultGraphicsQuality() {
    if (typeof window === 'undefined') return 'ultra';
    const ua = (window.navigator && window.navigator.userAgent) || '';
    const touchFirst = Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    return touchFirst || /Android|iPhone|iPad|iPod|Mobi/i.test(ua) ? 'low' : 'ultra';
  }

  function normalizeLangSetting(v, fallback = 'auto') {
    if (typeof v !== 'string') return fallback;
    const s = v.trim().toLowerCase();
    if (s === 'auto' || s === 'pl' || s === 'en') return s;
    return fallback;
  }

  function createDefaultState() {
    const metaUpgrades = {};
    for (const u of META_UPGRADES) {
      metaUpgrades[u.id] = 0;
    }
    return {
      version: 5,
      stardust: 0,
      unlockedFoxes: FOXES.filter((f) => f.unlockedByDefault).map((f) => f.id),
      unlockedFoxSkins: FOX_SKINS.filter((s) => s.unlockedByDefault).map((s) => s.id),
      selectedFoxSkin: 'star',
      unlockedStages: STAGES.filter((s) => s.unlockedByDefault).map((s) => s.id),
      unlockedWeapons: DEFAULT_UNLOCKED_WEAPONS.slice(),
      clearedStages: [],
      metaUpgrades,
      unlockedAchievements: [],
      claimedAchievements: [],
      discoveredEvolutions: [],
      discoveredSynergies: [],
      victoriesByFox: {},
      bestiaryKills: {},
      activeDarkMoonIds: [],
      bestDarkMoonByStage: {},
      completedDailies: {},
      leaderboard: [],
      stats: {
        totalRuns: 0,
        totalVictories: 0,
        totalKills: 0,
        totalBossKills: 0,
        totalTimeSec: 0,
        bestSurvivalSec: 0,
        bestEndlessExtraSec: 0,
        bestLevel: 0,
        bestScore: 0,
        bestKillsInRun: 0,
        bestMaxCombo: 0,
        bossRushVictories: 0,
        chestsOpened: 0,
        totalStardustEarned: 0,
        totalStardustSpent: 0,
        shrinesCleared: 0,
        merchantPurchases: 0,
        pactsAccepted: 0,
        ultimatesUsed: 0,
        bestDarkMoonLevel: 0,
        dailiesCompleted: 0
      },
      lastSelection: {
        foxId: 'star',
        stageId: 'meadow',
        modeId: 'classic'
      },
      settings: {
        sfxMuted: false,
        musicMuted: false,
        screenShake: true,
        damageNumbers: true,
        autoAim: true,
        vfxOpacity: 1.0,
        graphicsQuality: defaultGraphicsQuality(),
        gfxUserSet: false,
        reducedFx: null,
        lang: 'auto'
      }
    };
  }

  function uniqueValidIds(list, validMap, defaults) {
    const set = new Set(defaults || []);
    if (Array.isArray(list)) {
      for (const id of list) {
        if (typeof id === 'string' && validMap[id]) {
          set.add(id);
        }
      }
    }
    return Array.from(set);
  }

  function syncWeaponUnlocksInState(state, liveStats) {
    if (!Array.isArray(state.unlockedWeapons)) {
      state.unlockedWeapons = DEFAULT_UNLOCKED_WEAPONS.slice();
    } else {
      for (const defW of DEFAULT_UNLOCKED_WEAPONS) {
        if (!state.unlockedWeapons.includes(defW)) state.unlockedWeapons.push(defW);
      }
    }
    const newlyUnlocked = [];
    // Odblokowanie bohatera (np. Szopa -> Lampiony, Zająca -> Księżycowe Sierpy) automatycznie odblokowuje jego broń startową w Kronice!
    if (Array.isArray(state.unlockedFoxes)) {
      for (const fId of state.unlockedFoxes) {
        const fx = FOXES_BY_ID[fId];
        if (fx && fx.startWeapon && WEAPONS[fx.startWeapon] && !state.unlockedWeapons.includes(fx.startWeapon)) {
          state.unlockedWeapons.push(fx.startWeapon);
          newlyUnlocked.push(fx.startWeapon);
        }
      }
    }
    for (const [wid, rule] of Object.entries(WEAPON_UNLOCK_RULES)) {
      if (state.unlockedWeapons.includes(wid)) continue;
      if (rule.check(state, liveStats)) {
        state.unlockedWeapons.push(wid);
        newlyUnlocked.push(wid);
      }
    }
    return newlyUnlocked;
  }

  function normalizeState(raw) {
    const def = createDefaultState();
    if (!raw || typeof raw !== 'object') return def;

    const state = createDefaultState();
    state.stardust = Math.max(0, Math.floor(Number(raw.stardust) || 0));
    state.unlockedFoxes = uniqueValidIds(raw.unlockedFoxes, FOXES_BY_ID, def.unlockedFoxes);
    state.unlockedFoxSkins = uniqueValidIds(raw.unlockedFoxSkins, FOX_SKINS_BY_ID, def.unlockedFoxSkins);

    // Płynna migracja zapisów sprzed v5.0 (stare Liski → Skórki Liska + wykupione klasy → nowe zwierzęta!)
    const isLegacySave = (Number(raw.version) || 0) < 5;
    if (Array.isArray(raw.unlockedFoxes)) {
      for (const oldId of raw.unlockedFoxes) {
        if (FOX_SKINS_BY_ID[oldId] && !state.unlockedFoxSkins.includes(oldId)) {
          state.unlockedFoxSkins.push(oldId);
        }
        // Płatne stare Liski (flame/moon/royal) przenoszą też odblokowanie swojego nowego archetypu!
        if (isLegacySave && (oldId === 'flame' || oldId === 'moon' || oldId === 'royal')) {
          const mappedHero = LEGACY_FOX_TO_HERO[oldId];
          if (mappedHero && FOXES_BY_ID[mappedHero] && !state.unlockedFoxes.includes(mappedHero)) {
            state.unlockedFoxes.push(mappedHero);
          }
        }
      }
    }
    if (typeof raw.selectedFoxSkin === 'string' && state.unlockedFoxSkins.includes(raw.selectedFoxSkin)) {
      state.selectedFoxSkin = raw.selectedFoxSkin;
    } else if (isLegacySave && raw.lastSelection && FOX_SKINS_BY_ID[raw.lastSelection.foxId] && state.unlockedFoxSkins.includes(raw.lastSelection.foxId)) {
      state.selectedFoxSkin = raw.lastSelection.foxId;
    }

    state.unlockedStages = uniqueValidIds(raw.unlockedStages, STAGES_BY_ID, def.unlockedStages);
    state.unlockedWeapons = uniqueValidIds(raw.unlockedWeapons, WEAPONS, DEFAULT_UNLOCKED_WEAPONS);
    state.clearedStages = uniqueValidIds(raw.clearedStages, STAGES_BY_ID, []);

    if (raw.metaUpgrades && typeof raw.metaUpgrades === 'object') {
      for (const u of META_UPGRADES) {
        const lvl = Math.floor(Number(raw.metaUpgrades[u.id]) || 0);
        state.metaUpgrades[u.id] = Math.max(0, Math.min(u.maxLevel, lvl));
      }
    }

    state.unlockedAchievements = uniqueValidIds(raw.unlockedAchievements, ACHIEVEMENTS_BY_ID, []);
    state.claimedAchievements = uniqueValidIds(raw.claimedAchievements, ACHIEVEMENTS_BY_ID, [])
      .filter((id) => state.unlockedAchievements.includes(id));
    state.discoveredEvolutions = uniqueValidIds(raw.discoveredEvolutions, EVOLUTIONS, []);
    state.discoveredSynergies = uniqueValidIds(raw.discoveredSynergies, SYNERGIES_BY_ID, []);

    if (raw.victoriesByFox && typeof raw.victoriesByFox === 'object') {
      for (const [id, count] of Object.entries(raw.victoriesByFox)) {
        const mappedId = FOXES_BY_ID[id] ? id : (LEGACY_FOX_TO_HERO[id] || null);
        if (mappedId && FOXES_BY_ID[mappedId]) {
          const n = Math.max(0, Math.floor(Number(count) || 0));
          if (n > 0) state.victoriesByFox[mappedId] = (state.victoriesByFox[mappedId] || 0) + n;
        }
      }
    }

    if (raw.bestiaryKills && typeof raw.bestiaryKills === 'object') {
      for (const [id, count] of Object.entries(raw.bestiaryKills)) {
        if (ENEMIES[id] || BOSSES[id]) {
          const n = Math.max(0, Math.floor(Number(count) || 0));
          if (n > 0) state.bestiaryKills[id] = n;
        }
      }
    }

    // Mroczny Księżyc i Wyzwania Dnia (bezpieczna migracja z zapisu v2/v3/v4)
    state.activeDarkMoonIds = uniqueValidIds(raw.activeDarkMoonIds, DARK_MOON_MODS_BY_ID, []);

    let maxStageDarkMoon = 0;
    if (raw.bestDarkMoonByStage && typeof raw.bestDarkMoonByStage === 'object') {
      for (const [stageId, rawLvl] of Object.entries(raw.bestDarkMoonByStage)) {
        if (STAGES_BY_ID[stageId]) {
          const lvl = Math.max(0, Math.min(DARK_MOON_MODS.length, Math.floor(Number(rawLvl) || 0)));
          if (lvl > 0) {
            state.bestDarkMoonByStage[stageId] = lvl;
            if (lvl > maxStageDarkMoon) maxStageDarkMoon = lvl;
          }
        }
      }
    }

    if (raw.completedDailies && typeof raw.completedDailies === 'object') {
      for (const [dateKey, done] of Object.entries(raw.completedDailies)) {
        if (DATE_KEY_RE.test(dateKey) && Boolean(done)) {
          state.completedDailies[dateKey] = true;
        }
      }
    }

    if (Array.isArray(raw.leaderboard)) {
      state.leaderboard = raw.leaderboard
        .filter((e) => e && typeof e === 'object' && Number.isFinite(Number(e.score)))
        .slice(0, 20)
        .map((e) => {
          const item = {
            score: Math.max(0, Math.floor(Number(e.score) || 0)),
            victory: Boolean(e.victory),
            foxId: FOXES_BY_ID[e.foxId] ? e.foxId : (LEGACY_FOX_TO_HERO[e.foxId] || 'star'),
            stageId: STAGES_BY_ID[e.stageId] ? e.stageId : 'meadow',
            modeId: SESSION_MODES_BY_ID[e.modeId] ? e.modeId : 'classic',
            durationSec: Math.max(0, Math.floor(Number(e.durationSec) || 0)),
            level: Math.max(1, Math.floor(Number(e.level) || 1)),
            kills: Math.max(0, Math.floor(Number(e.kills) || 0)),
            bossKills: Math.max(0, Math.floor(Number(e.bossKills) || 0)),
            maxCombo: Math.max(0, Math.floor(Number(e.maxCombo) || 0)),
            evolutions: Array.isArray(e.evolutions) ? e.evolutions.filter((id) => Boolean(EVOLUTIONS[id])).slice(0, 6) : [],
            darkMoonLevel: Math.max(0, Math.floor(Number(e.darkMoonLevel) || 0)),
            date: typeof e.date === 'string' ? e.date.slice(0, 20) : ''
          };
          if (typeof e.runUid === 'string' && e.runUid) item.runUid = e.runUid.slice(0, 48);
          return item;
        })
        .sort((a, b) => b.score - a.score);
    }

    if (raw.stats && typeof raw.stats === 'object') {
      for (const key of Object.keys(def.stats)) {
        const val = Number(raw.stats[key]);
        state.stats[key] = Number.isFinite(val) && val >= 0 ? val : 0;
      }
    }
    state.stats.bestDarkMoonLevel = Math.max(state.stats.bestDarkMoonLevel, maxStageDarkMoon);
    state.stats.dailiesCompleted = Math.max(state.stats.dailiesCompleted, Object.keys(state.completedDailies).length);
    // Retroaktywnie odblokuj bronie, których kamienie milowe już osiągnięto w zapisie!
    syncWeaponUnlocksInState(state);

    if (raw.lastSelection && typeof raw.lastSelection === 'object') {
      const selFox = raw.lastSelection.foxId;
      if (state.unlockedFoxes.includes(selFox)) {
        state.lastSelection.foxId = selFox;
      } else if (LEGACY_FOX_TO_HERO[selFox] && state.unlockedFoxes.includes(LEGACY_FOX_TO_HERO[selFox])) {
        state.lastSelection.foxId = LEGACY_FOX_TO_HERO[selFox];
      }
      if (state.unlockedStages.includes(raw.lastSelection.stageId)) {
        state.lastSelection.stageId = raw.lastSelection.stageId;
      }
      if (SESSION_MODES_BY_ID[raw.lastSelection.modeId]) {
        state.lastSelection.modeId = raw.lastSelection.modeId;
      }
    }

    if (raw.settings && typeof raw.settings === 'object') {
      for (const key of Object.keys(def.settings)) {
        if (key === 'vfxOpacity') {
          if (raw.settings.vfxOpacity !== undefined) {
            state.settings.vfxOpacity = clampVfxOpacity(raw.settings.vfxOpacity, 1.0);
          }
        } else if (key === 'graphicsQuality') {
          if (raw.settings.graphicsQuality !== undefined) {
            state.settings.graphicsQuality = normalizeGraphicsQuality(raw.settings.graphicsQuality, 'ultra');
          }
        } else if (key === 'reducedFx') {
          if (typeof raw.settings.reducedFx === 'boolean' || raw.settings.reducedFx === null) {
            state.settings.reducedFx = raw.settings.reducedFx;
          }
        } else if (key === 'lang') {
          if (raw.settings.lang !== undefined) {
            state.settings.lang = normalizeLangSetting(raw.settings.lang, 'auto');
          }
        } else if (typeof raw.settings[key] === 'boolean') {
          state.settings[key] = raw.settings[key];
        }
      }
    }

    // Starsze zapisy nie mają gfxUserSet: niski/średni uznajemy za świadomy wybór,
    // a „ultra” było dawnym domyślnym, więc dopasowujemy je do urządzenia.
    if (!state.settings.gfxUserSet) {
      const saved = (raw.settings) || {};
      if (saved.gfxUserSet === undefined && (saved.graphicsQuality === 'low' || saved.graphicsQuality === 'medium')) {
        state.settings.gfxUserSet = true;
      } else {
        state.settings.graphicsQuality = defaultGraphicsQuality();
      }
    }

    return state;
  }

  function getSafeLocalStorage(customStorage) {
    if (customStorage) return customStorage;
    try {
      if (typeof global !== 'undefined' && global.localStorage) {
        const probe = '__lisek_probe__';
        global.localStorage.setItem(probe, '1');
        global.localStorage.removeItem(probe);
        return global.localStorage;
      }
    } catch (_) {
      // Brak dostępu do localStorage (np. tryb prywatny, file:// z restrykcjami lub Node)
    }
    return null;
  }

  function createMetaStore(customStorage) {
    const storage = getSafeLocalStorage(customStorage);
    let memoryBackup = null;
    let lastImportBackup = null;
    let state = loadInitial();

    function hasMeaningfulProgress(st) {
      if (!st || typeof st !== 'object') return false;
      if ((st.stardust || 0) > 0) return true;
      if (st.stats && ((st.stats.totalRuns || 0) > 0 || (st.stats.totalKills || 0) > 0 || (st.stats.totalStardustSpent || 0) > 0)) return true;
      if (Array.isArray(st.unlockedFoxes) && st.unlockedFoxes.length > 1) return true;
      if (Array.isArray(st.unlockedStages) && st.unlockedStages.length > 1) return true;
      if (Array.isArray(st.clearedStages) && st.clearedStages.length > 0) return true;
      if (st.metaUpgrades && Object.values(st.metaUpgrades).some((v) => v > 0)) return true;
      return false;
    }

    function loadInitial() {
      const backupKey = STORAGE_KEY + '_auto_backup';
      if (storage) {
        for (const key of [STORAGE_KEY, backupKey]) {
          try {
            const rawStr = storage.getItem(key);
            if (rawStr) {
              const normalized = normalizeState(JSON.parse(rawStr));
              if (key === backupKey && hasMeaningfulProgress(normalized)) {
                try { storage.setItem(STORAGE_KEY, JSON.stringify(normalized)); } catch (_) {}
              }
              return normalized;
            }
          } catch (_) {
            // Spróbuj kolejnego klucza (auto-backup) zanim wrócisz do stanu domyślnego
          }
        }
      }
      return createDefaultState();
    }

    function save() {
      const serialized = JSON.stringify(state);
      memoryBackup = serialized;
      if (!storage) return false;
      try {
        storage.setItem(STORAGE_KEY, serialized);
        if (hasMeaningfulProgress(state)) {
          try { storage.setItem(STORAGE_KEY + '_auto_backup', serialized); } catch (_) {}
        }
        return true;
      } catch (_) {
        return false;
      }
    }

    function getState() {
      return state;
    }

    function getMetaBonuses() {
      const u = state.metaUpgrades;
      return {
        dmgMult: +(1 + (u.might || 0) * 0.08).toFixed(4),
        maxHpBonus: (u.vitality || 0) * 16,
        speedMult: +(1 + (u.agility || 0) * 0.05).toFixed(4),
        xpMult: +(1 + (u.wisdom || 0) * 0.10).toFixed(4),
        cooldownMult: +(1 - (u.haste || 0) * 0.05).toFixed(4),
        areaMult: +(1 + (u.reach || 0) * 0.08).toFixed(4),
        critChanceBonus: +((u.luck || 0) * 0.05).toFixed(4),
        stardustMult: +(1 + (u.greed || 0) * 0.18).toFixed(4),
        rerolls: u.fate || 0,
        banishes: u.fate || 0,
        revives: u.phoenix || 0
      };
    }

    function getUpgradeCost(id) {
      const def = META_UPGRADES_BY_ID[id];
      if (!def) return null;
      const lvl = state.metaUpgrades[id] || 0;
      if (lvl >= def.maxLevel) return null;
      return def.costs[lvl];
    }

    function checkAchievements() {
      const newlyUnlocked = [];
      for (const ach of ACHIEVEMENTS) {
        if (state.unlockedAchievements.includes(ach.id)) continue;
        if (ach.check(state)) {
          state.unlockedAchievements.push(ach.id);
          newlyUnlocked.push(ach.id);
        }
      }
      if (newlyUnlocked.length > 0) {
        save();
      }
      return newlyUnlocked;
    }

    function buyMetaUpgrade(id) {
      const def = META_UPGRADES_BY_ID[id];
      if (!def) return { ok: false, reason: 'unknown_upgrade', message: dataPick('Nieznane ulepszenie.', 'Unknown upgrade.') };
      const lvl = state.metaUpgrades[id] || 0;
      if (lvl >= def.maxLevel) return { ok: false, reason: 'max_level', message: dataPick('Osiągnięto maksymalny poziom ulepszenia.', 'Maximum upgrade level reached.') };
      const cost = def.costs[lvl];
      if (state.stardust < cost) {
        return {
          ok: false,
          reason: 'insufficient_stardust',
          required: cost,
          have: state.stardust,
          message: dataFmt('Za mało Gwiezdnego Pyłu (potrzeba {req}, masz {have}).', 'Not enough Stardust (need {req}, have {have}).', { req: cost, have: state.stardust })
        };
      }
      state.stardust -= cost;
      state.metaUpgrades[id] = lvl + 1;
      state.stats.totalStardustSpent += cost;
      const newlyUnlockedAchievements = checkAchievements();
      save();
      return {
        ok: true,
        id,
        level: state.metaUpgrades[id],
        cost,
        stardust: state.stardust,
        newlyUnlockedAchievements
      };
    }

    function refundAllMetaUpgrades() {
      let refunded = 0;
      for (const def of META_UPGRADES) {
        const lvl = state.metaUpgrades[def.id] || 0;
        for (let i = 0; i < lvl; i++) {
          refunded += def.costs[i] || 0;
        }
        state.metaUpgrades[def.id] = 0;
      }
      if (refunded === 0) {
        return { ok: true, refunded: 0, stardust: state.stardust };
      }
      state.stardust += refunded;
      state.stats.totalStardustSpent = Math.max(0, state.stats.totalStardustSpent - refunded);
      save();
      return { ok: true, refunded, stardust: state.stardust };
    }

    function unlockFox(foxId) {
      const fox = FOXES_BY_ID[foxId];
      if (!fox) return { ok: false, reason: 'unknown_fox', message: dataPick('Nieznany bohater.', 'Unknown hero.') };
      if (state.unlockedFoxes.includes(foxId)) {
        return { ok: false, reason: 'already_unlocked', message: dataPick('Ten bohater jest już odblokowany.', 'This hero is already unlocked.') };
      }
      if (state.stardust < fox.cost) {
        return {
          ok: false,
          reason: 'insufficient_stardust',
          required: fox.cost,
          have: state.stardust,
          message: dataFmt('Za mało Gwiezdnego Pyłu (potrzeba {req}, masz {have}).', 'Not enough Stardust (need {req}, have {have}).', { req: fox.cost, have: state.stardust })
        };
      }
      state.stardust -= fox.cost;
      state.unlockedFoxes.push(foxId);
      state.stats.totalStardustSpent += fox.cost;
      const newlyUnlockedWeapons = syncWeaponUnlocksInState(state);
      const newlyUnlockedAchievements = checkAchievements();
      save();
      return {
        ok: true,
        foxId,
        cost: fox.cost,
        stardust: state.stardust,
        newlyUnlockedWeapons,
        newlyUnlockedAchievements
      };
    }

    function unlockFoxSkin(skinId) {
      const skin = FOX_SKINS_BY_ID[skinId];
      if (!skin) return { ok: false, reason: 'unknown_skin', message: dataPick('Nieznana skórka.', 'Unknown skin.') };
      if (state.unlockedFoxSkins.includes(skinId)) {
        return { ok: false, reason: 'already_unlocked', message: dataPick('Ta skórka jest już odblokowana.', 'This skin is already unlocked.') };
      }
      if (state.stardust < skin.cost) {
        return {
          ok: false,
          reason: 'insufficient_stardust',
          required: skin.cost,
          have: state.stardust,
          message: dataFmt('Za mało Gwiezdnego Pyłu (potrzeba {req}, masz {have}).', 'Not enough Stardust (need {req}, have {have}).', { req: skin.cost, have: state.stardust })
        };
      }
      state.stardust -= skin.cost;
      state.unlockedFoxSkins.push(skinId);
      state.selectedFoxSkin = skinId;
      state.stats.totalStardustSpent += skin.cost;
      save();
      return {
        ok: true,
        skinId,
        cost: skin.cost,
        stardust: state.stardust,
        selectedFoxSkin: state.selectedFoxSkin
      };
    }

    function selectFoxSkin(skinId) {
      const skin = FOX_SKINS_BY_ID[skinId];
      if (!skin) return { ok: false, reason: 'unknown_skin', message: dataPick('Nieznana skórka.', 'Unknown skin.') };
      if (!state.unlockedFoxSkins.includes(skinId)) {
        return { ok: false, reason: 'locked', message: dataPick('Ta skórka jest jeszcze zablokowana.', 'This skin is still locked.') };
      }
      state.selectedFoxSkin = skinId;
      save();
      return {
        ok: true,
        skinId: state.selectedFoxSkin
      };
    }

    function unlockStage(stageId) {
      const stage = STAGES_BY_ID[stageId];
      if (!stage) return { ok: false, reason: 'unknown_stage', message: dataPick('Nieznany etap.', 'Unknown stage.') };
      if (state.unlockedStages.includes(stageId)) {
        return { ok: false, reason: 'already_unlocked', message: dataPick('Ten etap jest już odblokowany.', 'This stage is already unlocked.') };
      }
      if (state.stardust < stage.unlockCost) {
        return {
          ok: false,
          reason: 'insufficient_stardust',
          required: stage.unlockCost,
          have: state.stardust,
          message: dataFmt('Za mało Gwiezdnego Pyłu (potrzeba {req}, masz {have}).', 'Not enough Stardust (need {req}, have {have}).', { req: stage.unlockCost, have: state.stardust })
        };
      }
      state.stardust -= stage.unlockCost;
      state.unlockedStages.push(stageId);
      state.stats.totalStardustSpent += stage.unlockCost;
      save();
      return {
        ok: true,
        stageId,
        cost: stage.unlockCost,
        stardust: state.stardust
      };
    }

    function claimAchievement(achId) {
      const ach = ACHIEVEMENTS_BY_ID[achId];
      if (!ach) return { ok: false, reason: 'unknown_achievement', message: dataPick('Nieznane osiągnięcie.', 'Unknown achievement.') };
      if (!state.unlockedAchievements.includes(achId)) {
        return { ok: false, reason: 'not_unlocked', message: dataPick('To osiągnięcie nie zostało jeszcze odblokowane.', 'This achievement has not been unlocked yet.') };
      }
      if (state.claimedAchievements.includes(achId)) {
        return { ok: false, reason: 'already_claimed', message: dataPick('Nagroda za to osiągnięcie została już odebrana.', 'Reward for this achievement has already been claimed.') };
      }
      state.claimedAchievements.push(achId);
      state.stardust += ach.reward;
      state.stats.totalStardustEarned += ach.reward;
      const newlyUnlockedAchievements = checkAchievements();
      save();
      return {
        ok: true,
        achId,
        reward: ach.reward,
        stardust: state.stardust,
        newlyUnlockedAchievements
      };
    }

    function getUnclaimedAchievements() {
      return state.unlockedAchievements
        .filter((id) => !state.claimedAchievements.includes(id))
        .map((id) => ACHIEVEMENTS_BY_ID[id])
        .filter(Boolean);
    }

    function claimAllAchievements() {
      const claimedIds = [];
      let totalReward = 0;
      let guard = 0;
      while (guard < ACHIEVEMENTS.length + 2) {
        guard++;
        const pending = state.unlockedAchievements.filter((id) => !state.claimedAchievements.includes(id));
        if (pending.length === 0) break;
        for (const id of pending) {
          const ach = ACHIEVEMENTS_BY_ID[id];
          if (!ach) continue;
          state.claimedAchievements.push(id);
          state.stardust += ach.reward;
          state.stats.totalStardustEarned += ach.reward;
          claimedIds.push(id);
          totalReward += ach.reward;
        }
        checkAchievements();
      }
      if (claimedIds.length > 0) save();
      return {
        ok: true,
        claimedIds,
        totalReward,
        stardust: state.stardust
      };
    }

    function recordRunEnd(runSummary) {
      const s = runSummary || {};
      const stageId = STAGES_BY_ID[s.stageId] ? s.stageId : state.lastSelection.stageId;
      const foxId = FOXES_BY_ID[s.foxId] ? s.foxId : state.lastSelection.foxId;
      const modeId = SESSION_MODES_BY_ID[s.modeId] ? s.modeId : state.lastSelection.modeId;
      const isEndlessContinuation = Boolean(s.isEndlessContinuation);
      const runUid = typeof s.runUid === 'string' && s.runUid ? s.runUid.slice(0, 48) : null;
      const victory = !isEndlessContinuation && Boolean(s.victory);
      const durationSec = Math.max(0, Number(s.durationSec ?? s.timeSec ?? 0) || 0);
      const totalDurationSec = Math.max(durationSec, Number(s.totalDurationSec ?? durationSec) || 0);
      const deltaDurationSec = isEndlessContinuation
        ? Math.max(0, Number(s.deltaDurationSec ?? (totalDurationSec - (Number(s.prevDurationSec) || 0))) || 0)
        : durationSec;
      const level = Math.max(1, Math.floor(Number(s.level) || 1));
      const score = Math.max(0, Math.floor(Number(s.score) || 0));
      const shrinesCleared = Math.max(0, Math.floor(Number(s.shrinesCleared) || 0));
      const merchantPurchases = Math.max(0, Math.floor(Number(s.merchantPurchases) || 0));
      const pactsAccepted = Math.max(0, Math.floor(Number(s.pactsAccepted) || 0));
      const ultimatesUsed = Math.max(0, Math.floor(Number(s.ultimatesUsed) || 0));
      const chestsOpened = Math.max(0, Math.floor(Number(s.chestsOpened) || 0));

      const runDarkMoonIds = Array.isArray(s.darkMoonIds)
        ? uniqueValidIds(s.darkMoonIds, DARK_MOON_MODS_BY_ID, [])
        : [];
      const darkMoonLevel = Math.max(
        runDarkMoonIds.length,
        Math.min(DARK_MOON_MODS.length, Math.max(0, Math.floor(Number(s.darkMoonLevel) || 0)))
      );
      const dailyDateKey = typeof s.dailyDateKey === 'string' && DATE_KEY_RE.test(s.dailyDateKey.trim())
        ? s.dailyDateKey.trim()
        : null;

      // Bestiariusz + zliczanie pokonanych wrogów i bossów
      let killsFromMap = 0;
      let bossKillsInRun = 0;
      if (s.killsByType && typeof s.killsByType === 'object') {
        for (const [id, rawCount] of Object.entries(s.killsByType)) {
          const count = Math.max(0, Math.floor(Number(rawCount) || 0));
          if (count <= 0) continue;
          if (ENEMIES[id] || BOSSES[id]) {
            state.bestiaryKills[id] = (state.bestiaryKills[id] || 0) + count;
            killsFromMap += count;
            if (BOSSES[id]) bossKillsInRun += count;
          }
        }
      }
      const kills = Math.max(killsFromMap, Math.floor(Number(s.kills) || 0));
      if (typeof s.bossKills === 'number' && s.bossKills > bossKillsInRun) {
        bossKillsInRun = Math.floor(s.bossKills);
      }
      const totalKillsForRecords = Math.max(kills, Math.floor(Number(s.totalKills) || 0));
      const totalBossKillsForRecords = Math.max(bossKillsInRun, Math.floor(Number(s.totalBossKills) || 0));

      // Nowo odkryte ewolucje i synergie
      const newlyDiscoveredEvolutions = [];
      if (Array.isArray(s.evolutions)) {
        for (const evoId of s.evolutions) {
          if (EVOLUTIONS[evoId] && !state.discoveredEvolutions.includes(evoId)) {
            state.discoveredEvolutions.push(evoId);
            newlyDiscoveredEvolutions.push(evoId);
          }
        }
      }
      if (!Array.isArray(state.discoveredSynergies)) state.discoveredSynergies = [];
      if (Array.isArray(s.synergies)) {
        for (const synId of s.synergies) {
          if (SYNERGIES_BY_ID[synId] && !state.discoveredSynergies.includes(synId)) {
            state.discoveredSynergies.push(synId);
          }
        }
      }

      // Gwiezdny Pył (z pełnym rozbiciem spójnym z ekranem Podsumowania)
      const bonuses = getMetaBonuses();
      const stardustBreakdown = calculateRunStardustBreakdown({
        ...s,
        stageId,
        foxId,
        modeId,
        victory,
        isEndlessContinuation,
        durationSec: deltaDurationSec,
        totalDurationSec,
        kills,
        totalKills: totalKillsForRecords,
        bossKills: bossKillsInRun,
        darkMoonIds: runDarkMoonIds
      }, bonuses);
      const stardustEarned = typeof s.stardustEarned === 'number' && Number.isFinite(s.stardustEarned)
        ? Math.max(0, Math.floor(s.stardustEarned))
        : stardustBreakdown.total;

      state.stardust += stardustEarned;

      // Statystyki ogólne (kontynuacja Endless nie podbija podwójnie totalRuns ani totalTimeSec!)
      if (!isEndlessContinuation) {
        state.stats.totalRuns += 1;
        if (victory) {
          state.stats.totalVictories += 1;
          if (!state.victoriesByFox || typeof state.victoriesByFox !== 'object') state.victoriesByFox = {};
          if (FOXES_BY_ID[foxId]) {
            state.victoriesByFox[foxId] = (state.victoriesByFox[foxId] || 0) + 1;
          }
        }
      }
      state.stats.totalKills += kills;
      state.stats.totalBossKills += bossKillsInRun;
      state.stats.totalTimeSec += deltaDurationSec;
      state.stats.bestSurvivalSec = Math.max(state.stats.bestSurvivalSec, totalDurationSec);
      const endlessExtraSec = Math.max(
        0,
        Math.floor(Number(s.endlessExtraSec) || (isEndlessContinuation ? deltaDurationSec : 0))
      );
      if (endlessExtraSec > 0) {
        state.stats.bestEndlessExtraSec = Math.max(state.stats.bestEndlessExtraSec || 0, endlessExtraSec);
      }
      state.stats.bestLevel = Math.max(state.stats.bestLevel, level);
      const maxCombo = Math.max(0, Math.floor(Number(s.maxCombo) || 0));
      state.stats.bestScore = Math.max(state.stats.bestScore, score);
      state.stats.bestKillsInRun = Math.max(state.stats.bestKillsInRun, totalKillsForRecords);
      state.stats.bestMaxCombo = Math.max(state.stats.bestMaxCombo || 0, maxCombo);
      if (!isEndlessContinuation && victory && modeId === 'boss_rush') {
        state.stats.bossRushVictories = (state.stats.bossRushVictories || 0) + 1;
      }
      state.stats.chestsOpened = (state.stats.chestsOpened || 0) + chestsOpened;
      state.stats.totalStardustEarned += stardustEarned;
      state.stats.shrinesCleared += shrinesCleared;
      state.stats.merchantPurchases += merchantPurchases;
      state.stats.pactsAccepted += pactsAccepted;
      state.stats.ultimatesUsed += ultimatesUsed;

      // Tablica Rekordów (TOP 10 ogólne + TOP 10 Boss Rush; w Endless aktualizuje istniejący wpis runu!)
      if (score > 0 || totalKillsForRecords > 0) {
        const cleanEvos = Array.isArray(s.evolutions) ? s.evolutions.filter((id) => Boolean(EVOLUTIONS[id])).slice(0, 6) : [];
        if (!Array.isArray(state.leaderboard)) state.leaderboard = [];
        const existing = (isEndlessContinuation && runUid)
          ? state.leaderboard.find((item) => item && item.runUid === runUid)
          : null;
        if (existing) {
          existing.score = Math.max(existing.score || 0, score);
          existing.victory = Boolean(existing.victory || victory || isEndlessContinuation);
          existing.durationSec = Math.max(existing.durationSec || 0, Math.round(totalDurationSec));
          existing.level = Math.max(existing.level || 1, level);
          existing.kills = Math.max(existing.kills || 0, totalKillsForRecords);
          existing.bossKills = Math.max(existing.bossKills || 0, totalBossKillsForRecords);
          existing.maxCombo = Math.max(existing.maxCombo || 0, maxCombo);
          if (cleanEvos.length >= (existing.evolutions || []).length) existing.evolutions = cleanEvos;
          existing.darkMoonLevel = Math.max(existing.darkMoonLevel || 0, darkMoonLevel);
        } else {
          const entry = {
            score,
            victory: Boolean(victory || isEndlessContinuation),
            foxId,
            stageId,
            modeId,
            durationSec: Math.round(totalDurationSec),
            level,
            kills: totalKillsForRecords,
            bossKills: totalBossKillsForRecords,
            maxCombo,
            evolutions: cleanEvos,
            darkMoonLevel,
            date: new Date().toISOString().slice(0, 10)
          };
          if (runUid) entry.runUid = runUid;
          state.leaderboard.push(entry);
        }
        state.leaderboard.sort((a, b) => (b.score - a.score) || (b.bossKills - a.bossKills));
        // Zachowaj TOP 10 ogólnych + TOP 10 z Boss Rush (bez duplikatów)
        const kept = [];
        let brCount = 0;
        let genCount = 0;
        for (const item of state.leaderboard) {
          if (item.modeId === 'boss_rush') {
            if (brCount < 10) { kept.push(item); brCount++; }
          } else if (genCount < 10) {
            kept.push(item); genCount++;
          }
        }
        state.leaderboard = kept;
      }

      // Zapamiętaj ostatni wybór (jeśli nie była to wymuszona próba Wyzwania Dnia z nieodblokowanym Liskiem/etapem)
      if (!dailyDateKey) {
        if (state.unlockedFoxes.includes(foxId)) state.lastSelection.foxId = foxId;
        if (state.unlockedStages.includes(stageId)) state.lastSelection.stageId = stageId;
        state.lastSelection.modeId = modeId;
      }

      // Zwycięstwo: odblokowanie etapu, rekord Mrocznego Księżyca, bonus Wyzwania Dnia
      let newlyUnlockedStageId = null;
      let dailyBonusStardust = 0;
      let dailyFirstCompletion = false;

      if (victory && STAGES_BY_ID[stageId]) {
        if (modeId !== 'boss_rush') {
          if (!state.clearedStages.includes(stageId)) {
            state.clearedStages.push(stageId);
          }
          const nextId = STAGES_BY_ID[stageId].nextStageId;
          if (nextId && STAGES_BY_ID[nextId] && !state.unlockedStages.includes(nextId)) {
            state.unlockedStages.push(nextId);
            newlyUnlockedStageId = nextId;
          }
        }
        if (darkMoonLevel > 0) {
          if (modeId !== 'boss_rush') {
            const prevBest = state.bestDarkMoonByStage[stageId] || 0;
            if (darkMoonLevel > prevBest) {
              state.bestDarkMoonByStage[stageId] = darkMoonLevel;
            }
          }
          state.stats.bestDarkMoonLevel = Math.max(state.stats.bestDarkMoonLevel || 0, darkMoonLevel);
        }
      }

      if (victory && dailyDateKey && !state.completedDailies[dailyDateKey]) {
        state.completedDailies[dailyDateKey] = true;
        dailyFirstCompletion = true;
        dailyBonusStardust = DAILY_REWARD_STARDUST;
        state.stardust += dailyBonusStardust;
        state.stats.totalStardustEarned += dailyBonusStardust;
        state.stats.dailiesCompleted = Object.keys(state.completedDailies).length;
      }

      const newlyUnlockedWeapons = syncWeaponUnlocksInState(state);
      const newlyUnlockedAchievements = checkAchievements();
      save();

      return {
        stardustEarned,
        stardustBreakdown,
        dailyBonusStardust,
        dailyFirstCompletion,
        totalStardust: state.stardust,
        darkMoonLevel,
        bestDarkMoonForStage: state.bestDarkMoonByStage[stageId] || 0,
        newlyUnlockedStageId,
        newlyUnlockedWeapons,
        newlyUnlockedWeaponDefs: newlyUnlockedWeapons.map((id) => WEAPONS[id]).filter(Boolean),
        newlyUnlockedAchievements,
        newlyUnlockedAchievementDefs: newlyUnlockedAchievements.map((id) => ACHIEVEMENTS_BY_ID[id]),
        newlyDiscoveredEvolutions,
        unclaimedCount: getUnclaimedAchievements().length
      };
    }

    function isWeaponUnlocked(weaponId) {
      if (!WEAPONS[weaponId]) return false;
      if (DEFAULT_UNLOCKED_WEAPONS.includes(weaponId)) return true;
      return Array.isArray(state.unlockedWeapons) && state.unlockedWeapons.includes(weaponId);
    }

    function checkWeaponUnlocks(liveStats) {
      const newlyUnlocked = syncWeaponUnlocksInState(state, liveStats);
      if (newlyUnlocked.length > 0) {
        checkAchievements();
        save();
      }
      return newlyUnlocked;
    }

    function getWeaponUnlockInfo(weaponId, liveStats) {
      const unlocked = isWeaponUnlocked(weaponId);
      const rule = WEAPON_UNLOCK_RULES[weaponId];
      if (!rule) {
        return {
          weaponId,
          unlocked: true,
          isStarter: true,
          requirementText: dataPick('Dostępna od początku', 'Available from the start'),
          shortReq: dataPick('Startowa', 'Starter'),
          current: 1,
          target: 1,
          label: dataPick('Startowa', 'Starter')
        };
      }
      const prog = rule.progress(state, liveStats);
      return {
        weaponId,
        unlocked,
        isStarter: false,
        requirementText: rule.requirementText,
        shortReq: rule.shortReq,
        current: prog.current,
        target: prog.target,
        label: unlocked ? dataPick('Odblokowano!', 'Unlocked!') : prog.label
      };
    }

    function updateSettings(patch) {
      if (patch && typeof patch === 'object') {
        for (const [k, v] of Object.entries(patch)) {
          if (k === 'vfxOpacity') {
            if (Number.isFinite(Number(v))) {
              state.settings.vfxOpacity = clampVfxOpacity(v, state.settings.vfxOpacity);
            }
          } else if (k === 'graphicsQuality') {
            state.settings.graphicsQuality = normalizeGraphicsQuality(v, state.settings.graphicsQuality);
          } else if (k === 'reducedFx') {
            if (typeof v === 'boolean' || v === null) {
              state.settings.reducedFx = v;
            }
          } else if (k === 'lang') {
            state.settings.lang = normalizeLangSetting(v, state.settings.lang);
          } else if (k in state.settings && typeof v === 'boolean') {
            state.settings[k] = v;
          }
        }
        save();
      }
      return { ...state.settings };
    }

    function setVfxOpacity(v) {
      state.settings.vfxOpacity = clampVfxOpacity(v, state.settings.vfxOpacity);
      save();
      return state.settings.vfxOpacity;
    }

    function setGraphicsQuality(q) {
      state.settings.graphicsQuality = normalizeGraphicsQuality(q, state.settings.graphicsQuality || 'ultra');
      save();
      return state.settings.graphicsQuality;
    }

    function setLang(lang) {
      state.settings.lang = normalizeLangSetting(lang, state.settings.lang || 'auto');
      save();
      return state.settings.lang;
    }

    function toggleDarkMoonMod(modId) {
      if (!DARK_MOON_MODS_BY_ID[modId]) {
        return {
          ok: false,
          reason: 'unknown_mod',
          message: dataPick('Nieznany modyfikator Mrocznego Księżyca.', 'Unknown Dark Moon modifier.'),
          activeDarkMoonIds: state.activeDarkMoonIds.slice(),
          totals: computeDarkMoonTotals(state.activeDarkMoonIds)
        };
      }
      const idx = state.activeDarkMoonIds.indexOf(modId);
      let active = false;
      if (idx >= 0) {
        state.activeDarkMoonIds.splice(idx, 1);
        active = false;
      } else {
        state.activeDarkMoonIds.push(modId);
        active = true;
      }
      save();
      return {
        ok: true,
        modId,
        active,
        activeDarkMoonIds: state.activeDarkMoonIds.slice(),
        totals: computeDarkMoonTotals(state.activeDarkMoonIds)
      };
    }

    function setDarkMoonMods(ids) {
      const arr = ids instanceof Set ? Array.from(ids) : ids;
      state.activeDarkMoonIds = uniqueValidIds(arr, DARK_MOON_MODS_BY_ID, []);
      save();
      return {
        ok: true,
        activeDarkMoonIds: state.activeDarkMoonIds.slice(),
        totals: computeDarkMoonTotals(state.activeDarkMoonIds)
      };
    }

    function isDailyCompleted(dateKey) {
      const key = dateKey ? formatDateKey(dateKey) : formatDateKey(new Date());
      return Boolean(state.completedDailies && state.completedDailies[key]);
    }

    function exportSaveJson() {
      return JSON.stringify(
        {
          app: 'lisek_kroniki_gwiazd',
          formatVersion: 5,
          exportedAt: new Date().toISOString(),
          state: normalizeState(state)
        },
        null,
        2
      );
    }

    function importSaveJson(jsonStr) {
      if (typeof jsonStr !== 'string' || !jsonStr.trim()) {
        return { ok: false, error: dataPick('Puste dane zapisu.', 'Empty save data.') };
      }
      if (jsonStr.length > 512000) {
        return { ok: false, error: dataPick('Plik zapisu jest zbyt duży.', 'Save file is too large.') };
      }
      let parsed;
      try {
        parsed = JSON.parse(jsonStr);
      } catch (_) {
        return { ok: false, error: dataPick('Nieprawidłowy format JSON.', 'Invalid JSON format.') };
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { ok: false, error: dataPick('Zapis musi być poprawnym obiektem JSON.', 'Save data must be a valid JSON object.') };
      }
      if (parsed.app !== undefined && parsed.app !== 'lisek_kroniki_gwiazd') {
        return { ok: false, error: dataPick('Ten plik zapisu nie należy do gry Lisek na Zaczarowanej Polanie.', 'This save file does not belong to Fox & the Enchanted Glade.') };
      }

      const hasWrapper = parsed.state !== undefined;
      const candidate = hasWrapper ? parsed.state : parsed;
      if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
        return { ok: false, error: dataPick('Brak poprawnego obiektu stanu zapisu.', 'Missing a valid save state object.') };
      }

      const knownKeys = [
        'stardust',
        'unlockedFoxes',
        'unlockedFoxSkins',
        'selectedFoxSkin',
        'unlockedStages',
        'unlockedWeapons',
        'clearedStages',
        'metaUpgrades',
        'unlockedAchievements',
        'claimedAchievements',
        'discoveredEvolutions',
        'bestiaryKills',
        'stats',
        'settings',
        'activeDarkMoonIds',
        'bestDarkMoonByStage',
        'completedDailies',
        'leaderboard',
        'lastSelection',
        'version'
      ];
      const hasAnyKnownKey = knownKeys.some((k) => Object.prototype.hasOwnProperty.call(candidate, k));
      if (!hasAnyKnownKey) {
        return { ok: false, error: dataPick('Brak rozpoznawalnych pól zapisu gry.', 'No recognizable game save fields found.') };
      }

      if (candidate.stardust !== undefined && (!Number.isFinite(Number(candidate.stardust)) || Number(candidate.stardust) < 0)) {
        return { ok: false, error: dataPick('Nieprawidłowa wartość Gwiezdnego Pyłu w zapisie.', 'Invalid Stardust value in save data.') };
      }
      if (candidate.stats !== undefined && (typeof candidate.stats !== 'object' || candidate.stats === null || Array.isArray(candidate.stats))) {
        return { ok: false, error: dataPick('Nieprawidłowa struktura statystyk w zapisie.', 'Invalid stats structure in save data.') };
      }
      if (candidate.metaUpgrades !== undefined && (typeof candidate.metaUpgrades !== 'object' || candidate.metaUpgrades === null || Array.isArray(candidate.metaUpgrades))) {
        return { ok: false, error: dataPick('Nieprawidłowa struktura ulepszeń Kapliczki w zapisie.', 'Invalid Shrine upgrades structure in save data.') };
      }
      if (candidate.settings !== undefined && (typeof candidate.settings !== 'object' || candidate.settings === null || Array.isArray(candidate.settings))) {
        return { ok: false, error: dataPick('Nieprawidłowa struktura ustawień w zapisie.', 'Invalid settings structure in save data.') };
      }
      if (candidate.unlockedFoxes !== undefined && !Array.isArray(candidate.unlockedFoxes)) {
        return { ok: false, error: dataPick('Nieprawidłowa lista odblokowanych bohaterów.', 'Invalid unlocked heroes list.') };
      }
      if (candidate.unlockedFoxSkins !== undefined && !Array.isArray(candidate.unlockedFoxSkins)) {
        return { ok: false, error: dataPick('Nieprawidłowa lista odblokowanych skórek Liska.', 'Invalid unlocked Fox skins list.') };
      }
      if (candidate.unlockedStages !== undefined && !Array.isArray(candidate.unlockedStages)) {
        return { ok: false, error: dataPick('Nieprawidłowa lista odblokowanych etapów.', 'Invalid unlocked stages list.') };
      }
      if (candidate.unlockedWeapons !== undefined && !Array.isArray(candidate.unlockedWeapons)) {
        return { ok: false, error: dataPick('Nieprawidłowa lista odblokowanych broni.', 'Invalid unlocked weapons list.') };
      }

      // Automatyczna kopia zapasowa poprzedniego zapisu (1 slot na cofnięcie pomyłki)
      const prevSnapshot = exportSaveJson();
      if (storage) {
        try {
          storage.setItem(STORAGE_KEY + '_prev_backup', prevSnapshot);
        } catch (_) {}
      }
      lastImportBackup = prevSnapshot;

      state = normalizeState(candidate);
      checkAchievements();
      save();
      return { ok: true, error: null, state, hasBackup: true };
    }

    function hasImportBackup() {
      if (lastImportBackup) return true;
      if (storage) {
        try {
          return Boolean(storage.getItem(STORAGE_KEY + '_prev_backup'));
        } catch (_) {}
      }
      return false;
    }

    function undoLastImport() {
      let backup = lastImportBackup;
      if (!backup && storage) {
        try {
          backup = storage.getItem(STORAGE_KEY + '_prev_backup');
        } catch (_) {}
      }
      if (!backup) {
        return { ok: false, error: dataPick('Brak kopii zapasowej do przywrócenia.', 'No backup available to restore.') };
      }
      let parsed;
      try {
        parsed = JSON.parse(backup);
      } catch (_) {
        return { ok: false, error: dataPick('Kopia zapasowa jest uszkodzona.', 'Backup data is corrupted.') };
      }
      const candidate = parsed && parsed.state ? parsed.state : parsed;
      state = normalizeState(candidate);
      lastImportBackup = null;
      if (storage) {
        try {
          storage.removeItem(STORAGE_KEY + '_prev_backup');
        } catch (_) {}
      }
      save();
      return { ok: true, error: null, state };
    }

    function updateSelection(patch) {
      if (patch && typeof patch === 'object') {
        if (patch.foxId && state.unlockedFoxes.includes(patch.foxId)) {
          state.lastSelection.foxId = patch.foxId;
        }
        if (patch.stageId && state.unlockedStages.includes(patch.stageId)) {
          state.lastSelection.stageId = patch.stageId;
        }
        if (patch.modeId && SESSION_MODES_BY_ID[patch.modeId]) {
          state.lastSelection.modeId = patch.modeId;
        }
        save();
      }
      return { ...state.lastSelection };
    }

    function resetAll() {
      state = createDefaultState();
      if (storage) {
        try {
          storage.removeItem(STORAGE_KEY);
          storage.removeItem(STORAGE_KEY + '_auto_backup');
        } catch (_) {}
      }
      save();
      return state;
    }

    function getAchievementProgress(achId) {
      const ach = ACHIEVEMENTS_BY_ID[achId];
      if (!ach) return null;
      const p = ach.progress(state);
      return {
        id: ach.id,
        current: p.current,
        target: p.target,
        unlocked: state.unlockedAchievements.includes(ach.id),
        claimed: state.claimedAchievements.includes(ach.id)
      };
    }

    function getLeaderboard(filterMode) {
      const list = Array.isArray(state.leaderboard) ? state.leaderboard : [];
      const filtered = filterMode && filterMode !== 'all'
        ? list.filter((e) => e.modeId === filterMode)
        : list;
      return filtered.slice(0, 10);
    }

    function getMemorySnapshot() {
      return memoryBackup;
    }

    return {
      STORAGE_KEY,
      getState,
      save,
      getMetaBonuses,
      getUpgradeCost,
      buyMetaUpgrade,
      refundAllMetaUpgrades,
      unlockFox,
      unlockFoxSkin,
      selectFoxSkin,
      unlockStage,
      isWeaponUnlocked,
      checkWeaponUnlocks,
      getWeaponUnlockInfo,
      claimAchievement,
      claimAllAchievements,
      getUnclaimedAchievements,
      checkAchievements,
      getAchievementProgress,
      getLeaderboard,
      recordRunEnd,
      updateSettings,
      setVfxOpacity,
      setGraphicsQuality,
      setLang,
      toggleDarkMoonMod,
      setDarkMoonMods,
      isDailyCompleted,
      exportSaveJson,
      importSaveJson,
      hasImportBackup,
      undoLastImport,
      updateSelection,
      resetAll,
      getMemorySnapshot
    };
  }

  const MetaStore = createMetaStore();

  let appliedDataLocale = 'pl';

  function applyLocale(lang) {
    const target = lang === 'en' ? 'en' : 'pl';
    currentLocale = target;
    const mod = getI18n();
    if (mod && typeof mod.applyLocaleToData === 'function' && appliedDataLocale !== target) {
      mod.applyLocaleToData(LisekData, target);
      appliedDataLocale = target;
    }
    return currentLocale;
  }

  function getLocale() {
    return currentLocale;
  }

  /* ==========================================================================
     EKSPORT DO window.LisekData (+ CommonJS dla testów Node)
  ========================================================================== */

  const LisekData = {
    STORAGE_KEY,
    ASSET_PATHS,
    EDGE_INDICATOR_ICONS,
    FOX_SKINS,
    FOX_SKINS_BY_ID,
    FOXES,
    FOXES_BY_ID,
    LEGACY_FOX_TO_HERO,
    STAGES,
    STAGES_BY_ID,
    SESSION_MODES,
    SESSION_MODES_BY_ID,
    WEAPONS,
    WEAPONS_LIST,
    DEFAULT_UNLOCKED_WEAPONS,
    WEAPON_UNLOCK_RULES,
    PASSIVES,
    PASSIVES_LIST,
    EVOLUTIONS,
    EVOLUTIONS_LIST,
    SYNERGIES,
    SYNERGIES_BY_ID,
    getActiveSynergies,
    ENEMIES,
    ENEMIES_LIST,
    BOSSES,
    BOSSES_LIST,
    META_UPGRADES,
    META_UPGRADES_BY_ID,
    ULTIMATES,
    ULTIMATES_LIST,
    DARK_MOON_PER_LEVEL,
    DARK_MOON_MODS,
    DARK_MOON_MODS_BY_ID,
    computeDarkMoonTotals,
    MERCHANT_ITEMS,
    MERCHANT_ITEMS_BY_ID,
    rollMerchantItems,
    PACT_OFFERS,
    PACT_OFFERS_BY_ID,
    rollPactOffers,
    DAILY_REWARD_STARDUST,
    DAILY_SPECIAL_RULES,
    DAILY_SPECIAL_RULES_BY_ID,
    formatDateKey,
    getDailyChallenge,
    ACHIEVEMENTS,
    ACHIEVEMENTS_BY_ID,
    MetaStore,
    createMetaStore,
    getFox,
    getFoxSkin,
    getStage,
    getSessionMode,
    getWeapon,
    getPassive,
    getEvolution,
    getEvolutionForWeapon,
    getAvailableEvolutions,
    getEnemyOrBoss,
    getUltimate,
    calculateRunStardust,
    calculateRunStardustBreakdown,
    applyLocale,
    getLocale
  };

  const bootI18n = getI18n();
  if (bootI18n) {
    if (typeof bootI18n.getLang === 'function') {
      applyLocale(bootI18n.getLang());
    }
    if (typeof bootI18n.onChange === 'function') {
      bootI18n.onChange((nextLang) => {
        applyLocale(nextLang);
      });
    }
  }

  if (global) {
    global.LisekData = LisekData;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = LisekData;
  }
})(typeof window !== 'undefined' ? window : globalThis);
