/* Lisek i Zaczarowana Polana — Kroniki | PWA Service Worker */
/* Aby wysłać aktualizację graczom, podbij APP_VERSION poniżej (np. '1.2.1') i wgraj pliki na serwer! */
const APP_VERSION = '5.4.10';
const CACHE_NAME = 'lisek-kroniki-v' + APP_VERSION;

const PRECACHE_URLS = [
  "./",
  "./index.html",
  "./wiki/index.html",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png",
  "./lisek_i18n.js",
  "./lisek_data.js",
  "./lisek_audio.js",
  "./lisek_vfx.js",
  "./lisek_webgl.js",
  "./lisek_game.js",
  "./assets/arch_abyss_frost.jpg",
  "./assets/arch_bank_frost.webp",
  "./assets/arch_bank_meadow.webp",
  "./assets/arch_bridge_crystal.webp",
  "./assets/arch_bridge_frost.webp",
  "./assets/arch_bridge_meadow.webp",
  "./assets/arch_bridge_sky.webp",
  "./assets/arch_cloud_sky.webp",
  "./assets/arch_pillar_autumn.webp",
  "./assets/arch_plaza_autumn.webp",
  "./assets/arch_stepping_autumn.webp",
  "./assets/arch_wall_autumn_h.webp",
  "./assets/arch_wall_autumn_v.webp",
  "./assets/arch_water_meadow.jpg",
  "./assets/bg_autumn.jpg",
  "./assets/bg_crystal.jpg",
  "./assets/bg_frost.jpg",
  "./assets/bg_meadow.jpg",
  "./assets/bg_sky.jpg",
  "./assets/boss_astral_phoenix.webp",
  "./assets/boss_astral_phoenix_anim.webp",
  "./assets/boss_aurora_queen.webp",
  "./assets/boss_aurora_queen_anim.webp",
  "./assets/boss_autumn_ent.webp",
  "./assets/boss_autumn_ent_anim.webp",
  "./assets/boss_crystal_dragon.webp",
  "./assets/boss_crystal_dragon_anim.webp",
  "./assets/boss_crystal_dragon_down.webp",
  "./assets/boss_crystal_dragon_up.webp",
  "./assets/boss_moon_owl.webp",
  "./assets/boss_moon_owl_anim.webp",
  "./assets/boss_moon_owl_down.webp",
  "./assets/boss_moon_owl_up.webp",
  "./assets/boss_mushroom_king.webp",
  "./assets/boss_mushroom_king_anim.webp",
  "./assets/enemy_acorn.webp",
  "./assets/enemy_acorn_anim.webp",
  "./assets/enemy_bat.webp",
  "./assets/enemy_bat_anim.webp",
  "./assets/enemy_beetle_tank.webp",
  "./assets/enemy_beetle_tank_anim.webp",
  "./assets/enemy_boar.webp",
  "./assets/enemy_boar_anim.webp",
  "./assets/enemy_briar.webp",
  "./assets/enemy_briar_anim.webp",
  "./assets/enemy_crow.webp",
  "./assets/enemy_crow_anim.webp",
  "./assets/enemy_crystal_wisp.webp",
  "./assets/enemy_crystal_wisp_anim.webp",
  "./assets/enemy_golem.webp",
  "./assets/enemy_golem_anim.webp",
  "./assets/enemy_hedgehog.webp",
  "./assets/enemy_hedgehog_anim.webp",
  "./assets/enemy_ice_spirit.webp",
  "./assets/enemy_ice_spirit_anim.webp",
  "./assets/enemy_lantern.webp",
  "./assets/enemy_lantern_anim.webp",
  "./assets/enemy_moth.webp",
  "./assets/enemy_moth_anim.webp",
  "./assets/enemy_mushroom.webp",
  "./assets/enemy_mushroom_anim.webp",
  "./assets/enemy_pinecone.webp",
  "./assets/enemy_pinecone_anim.webp",
  "./assets/enemy_pumpkin.webp",
  "./assets/enemy_pumpkin_anim.webp",
  "./assets/enemy_scarab.webp",
  "./assets/enemy_scarab_anim.webp",
  "./assets/enemy_sky_sentinel.webp",
  "./assets/enemy_sky_sentinel_anim.webp",
  "./assets/enemy_sky_seraph.webp",
  "./assets/enemy_sky_seraph_anim.webp",
  "./assets/enemy_slime.webp",
  "./assets/enemy_slime_anim.webp",
  "./assets/enemy_spider.webp",
  "./assets/enemy_spider_anim.webp",
  "./assets/enemy_star_hound.webp",
  "./assets/enemy_star_hound_anim.webp",
  "./assets/enemy_sun_construct.webp",
  "./assets/enemy_sun_construct_anim.webp",
  "./assets/enemy_toad.webp",
  "./assets/enemy_toad_anim.webp",
  "./assets/enemy_wasp.webp",
  "./assets/enemy_wasp_anim.webp",
  "./assets/enemy_yeti_cub.webp",
  "./assets/enemy_yeti_cub_anim.webp",
  "./assets/hero_autumn.webp",
  "./assets/hero_autumn_anim.webp",
  "./assets/hero_autumn_turn.webp",
  "./assets/hero_badger.webp",
  "./assets/hero_badger_anim.webp",
  "./assets/hero_badger_turn.webp",
  "./assets/hero_bear.webp",
  "./assets/hero_bear_anim.webp",
  "./assets/hero_bear_turn.webp",
  "./assets/hero_beaver.webp",
  "./assets/hero_beaver_anim.webp",
  "./assets/hero_beaver_turn.webp",
  "./assets/hero_flame.webp",
  "./assets/hero_flame_anim.webp",
  "./assets/hero_flame_turn.webp",
  "./assets/hero_frost.webp",
  "./assets/hero_frost_anim.webp",
  "./assets/hero_frost_turn.webp",
  "./assets/hero_hare.webp",
  "./assets/hero_hare_anim.webp",
  "./assets/hero_hare_turn.webp",
  "./assets/hero_lynx.webp",
  "./assets/hero_lynx_anim.webp",
  "./assets/hero_lynx_turn.webp",
  "./assets/hero_moon.webp",
  "./assets/hero_moon_anim.webp",
  "./assets/hero_moon_turn.webp",
  "./assets/hero_raccoon.webp",
  "./assets/hero_raccoon_anim.webp",
  "./assets/hero_raccoon_turn.webp",
  "./assets/hero_royal.webp",
  "./assets/hero_royal_anim.webp",
  "./assets/hero_royal_turn.webp",
  "./assets/hero_star.webp",
  "./assets/hero_star_anim.webp",
  "./assets/hero_star_turn.webp",
  "./assets/keyart.jpg",
  "./assets/npc_badger_merchant.webp",
  "./assets/pickup_stardust.webp",
  "./assets/prop_autumn_mushrooms.webp",
  "./assets/prop_autumn_shrine.webp",
  "./assets/prop_autumn_stump.webp",
  "./assets/prop_autumn_tree.webp",
  "./assets/prop_chest.webp",
  "./assets/prop_crystal_cluster.webp",
  "./assets/prop_crystal_mushrooms.webp",
  "./assets/prop_crystal_pool.webp",
  "./assets/prop_crystal_stalagmite.webp",
  "./assets/prop_fallen_crown.webp",
  "./assets/prop_fallen_mallet.webp",
  "./assets/prop_fallen_toque.webp",
  "./assets/prop_fern.webp",
  "./assets/prop_frost_crystal.webp",
  "./assets/prop_frost_lantern.webp",
  "./assets/prop_frost_pine.webp",
  "./assets/prop_frost_pond.webp",
  "./assets/prop_lantern_stump.webp",
  "./assets/prop_mushrooms.webp",
  "./assets/prop_pact_altar.webp",
  "./assets/prop_pond.webp",
  "./assets/prop_runestone.webp",
  "./assets/prop_sky_blossoms.webp",
  "./assets/prop_sky_pillar.webp",
  "./assets/prop_sky_pool.webp",
  "./assets/prop_sky_tree.webp",
  "./assets/prop_tree.webp",
  "./assets/wpn_acorn.webp",
  "./assets/wpn_acorn_evo.webp",
  "./assets/wpn_banana.webp",
  "./assets/wpn_banana_evo.webp",
  "./assets/wpn_bee.webp",
  "./assets/wpn_bee_evo.webp",
  "./assets/wpn_boomerang.webp",
  "./assets/wpn_boomerang_evo.webp",
  "./assets/wpn_broom.webp",
  "./assets/wpn_broom_evo.webp",
  "./assets/wpn_claw_slash.webp",
  "./assets/wpn_claw_slash_evo.webp",
  "./assets/wpn_duck.webp",
  "./assets/wpn_duck_evo.webp",
  "./assets/wpn_hive_queen.webp",
  "./assets/wpn_lantern.webp",
  "./assets/wpn_lantern_evo.webp",
  "./assets/wpn_pancake.webp",
  "./assets/wpn_puffball.webp",
  "./assets/wpn_puffball_evo.webp",
  "./assets/wpn_skillet.webp",
  "./assets/wpn_slipper.webp",
  "./assets/wpn_slipper_evo.webp",
  "./assets/wpn_spore_cloud.webp",
  "./assets/wpn_spore_cloud_evo.webp",
  "./assets/wpn_tail_sweep.webp",
  "./assets/wpn_tail_sweep_evo.webp",
  "./assets/wpn_turret_base.webp",
  "./assets/wpn_turret_base_evo.webp",
  "./assets/wpn_turret_bolt.webp",
  "./assets/wpn_turret_bolt_evo.webp",
  "./assets/wpn_turret_head.webp",
  "./assets/wpn_turret_head_evo.webp",
  "./assets/wpn_wok.webp"
];

function isCoreUrl(u) {
  return u === './' || u.endsWith('.html') || u.endsWith('.js') || u.endsWith('.webmanifest');
}

async function precacheBatched(cache, urls, batchSize) {
  for (let i = 0; i < urls.length; i += batchSize) {
    const slice = urls.slice(i, i + batchSize);
    await Promise.all(slice.map(async (u) => {
      const mode = isCoreUrl(u) ? 'reload' : 'no-cache';
      let resp = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          resp = await fetch(new Request(u, { cache: attempt === 0 ? mode : 'reload' }));
          if (resp && resp.ok) break;
        } catch (_err) {
          if (attempt === 1) throw _err;
        }
      }
      if (!resp || !resp.ok) {
        throw new Error('Precache failed: ' + u + ' (' + (resp ? resp.status : 'net') + ')');
      }
      await cache.put(u, resp);
    }));
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => precacheBatched(cache, PRECACHE_URLS, 8))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith('lisek-kroniki-v') && k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Navigation requests: serve cached game index.html or wiki/index.html strictly from current CACHE_NAME
  if (req.mode === 'navigate') {
    const isWikiNav = /\/wiki(\/index\.html|\/)?$/.test(url.pathname);
    const navTarget = isWikiNav ? './wiki/index.html' : './index.html';
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(navTarget).then((cached) =>
          cached || fetch(req).catch(() => cache.match('./'))
        )
      )
    );
    return;
  }

  // Cache-first strictly against current CACHE_NAME for all versioned game code & assets
  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(req, { ignoreSearch: true }).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((resp) => {
          if (resp && resp.status === 200 && resp.type === 'basic') {
            const copy = resp.clone();
            cache.put(req, copy);
          }
          return resp;
        });
      })
    )
  );
});
