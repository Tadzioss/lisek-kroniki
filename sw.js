/* Lisek i Zaczarowana Polana — Kroniki | PWA Service Worker */
/* Aby wysłać aktualizację graczom, podbij APP_VERSION poniżej (np. '1.2.1') i wgraj pliki na serwer! */
const APP_VERSION = '3.0.0';
const CACHE_NAME = 'lisek-kroniki-v' + APP_VERSION;

const PRECACHE_URLS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png",
  "./lisek_data.js",
  "./lisek_audio.js",
  "./lisek_vfx.js",
  "./lisek_game.js",
  "./assets/bg_autumn.jpg",
  "./assets/bg_crystal.jpg",
  "./assets/bg_frost.jpg",
  "./assets/bg_meadow.jpg",
  "./assets/bg_sky.jpg",
  "./assets/boss_astral_phoenix.png",
  "./assets/boss_astral_phoenix_anim.png",
  "./assets/boss_aurora_queen.png",
  "./assets/boss_aurora_queen_anim.png",
  "./assets/boss_autumn_ent.png",
  "./assets/boss_autumn_ent_anim.png",
  "./assets/boss_crystal_dragon.png",
  "./assets/boss_crystal_dragon_down.png",
  "./assets/boss_crystal_dragon_up.png",
  "./assets/boss_moon_owl.png",
  "./assets/boss_moon_owl_down.png",
  "./assets/boss_moon_owl_up.png",
  "./assets/boss_mushroom_king.png",
  "./assets/boss_mushroom_king_anim.png",
  "./assets/enemy_acorn.png",
  "./assets/enemy_acorn_anim.png",
  "./assets/enemy_bat.png",
  "./assets/enemy_bat_anim.png",
  "./assets/enemy_beetle_tank.png",
  "./assets/enemy_beetle_tank_anim.png",
  "./assets/enemy_boar.png",
  "./assets/enemy_boar_anim.png",
  "./assets/enemy_briar.png",
  "./assets/enemy_briar_anim.png",
  "./assets/enemy_crow.png",
  "./assets/enemy_crow_anim.png",
  "./assets/enemy_crystal_wisp.png",
  "./assets/enemy_crystal_wisp_anim.png",
  "./assets/enemy_golem.png",
  "./assets/enemy_golem_anim.png",
  "./assets/enemy_hedgehog.png",
  "./assets/enemy_hedgehog_anim.png",
  "./assets/enemy_ice_spirit.png",
  "./assets/enemy_ice_spirit_anim.png",
  "./assets/enemy_lantern.png",
  "./assets/enemy_lantern_anim.png",
  "./assets/enemy_moth.png",
  "./assets/enemy_moth_anim.png",
  "./assets/enemy_mushroom.png",
  "./assets/enemy_mushroom_anim.png",
  "./assets/enemy_pinecone.png",
  "./assets/enemy_pinecone_anim.png",
  "./assets/enemy_pumpkin.png",
  "./assets/enemy_pumpkin_anim.png",
  "./assets/enemy_scarab.png",
  "./assets/enemy_scarab_anim.png",
  "./assets/enemy_sky_sentinel.png",
  "./assets/enemy_sky_sentinel_anim.png",
  "./assets/enemy_sky_seraph.png",
  "./assets/enemy_sky_seraph_anim.png",
  "./assets/enemy_slime.png",
  "./assets/enemy_slime_anim.png",
  "./assets/enemy_spider.png",
  "./assets/enemy_spider_anim.png",
  "./assets/enemy_star_hound.png",
  "./assets/enemy_star_hound_anim.png",
  "./assets/enemy_sun_construct.png",
  "./assets/enemy_sun_construct_anim.png",
  "./assets/enemy_toad.png",
  "./assets/enemy_toad_anim.png",
  "./assets/enemy_wasp.png",
  "./assets/enemy_wasp_anim.png",
  "./assets/enemy_yeti_cub.png",
  "./assets/enemy_yeti_cub_anim.png",
  "./assets/hero_autumn.png",
  "./assets/hero_autumn_anim.png",
  "./assets/hero_autumn_turn.png",
  "./assets/hero_flame.png",
  "./assets/hero_flame_anim.png",
  "./assets/hero_flame_turn.png",
  "./assets/hero_frost.png",
  "./assets/hero_frost_anim.png",
  "./assets/hero_frost_turn.png",
  "./assets/hero_moon.png",
  "./assets/hero_moon_anim.png",
  "./assets/hero_moon_turn.png",
  "./assets/hero_royal.png",
  "./assets/hero_royal_anim.png",
  "./assets/hero_royal_turn.png",
  "./assets/hero_star.png",
  "./assets/hero_star_anim.png",
  "./assets/hero_star_turn.png",
  "./assets/keyart.jpg",
  "./assets/npc_badger_merchant.png",
  "./assets/prop_autumn_mushrooms.png",
  "./assets/prop_autumn_shrine.png",
  "./assets/prop_autumn_stump.png",
  "./assets/prop_autumn_tree.png",
  "./assets/prop_chest.png",
  "./assets/prop_crystal_cluster.png",
  "./assets/prop_crystal_mushrooms.png",
  "./assets/prop_crystal_pool.png",
  "./assets/prop_crystal_stalagmite.png",
  "./assets/prop_fern.png",
  "./assets/prop_frost_crystal.png",
  "./assets/prop_frost_lantern.png",
  "./assets/prop_frost_pine.png",
  "./assets/prop_frost_pond.png",
  "./assets/prop_lantern_stump.png",
  "./assets/prop_mushrooms.png",
  "./assets/prop_pact_altar.png",
  "./assets/prop_pond.png",
  "./assets/prop_runestone.png",
  "./assets/prop_sky_blossoms.png",
  "./assets/prop_sky_pillar.png",
  "./assets/prop_sky_pool.png",
  "./assets/prop_sky_tree.png",
  "./assets/prop_tree.png"
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS))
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

  // Navigation requests: serve cached index.html offline reliably
  if (req.mode === 'navigate') {
    event.respondWith(
      caches.match('./index.html').then((cached) =>
        cached || fetch(req).catch(() => caches.match('./'))
      )
    );
    return;
  }

  // Cache-first for all versioned game code & assets
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((resp) => {
        if (resp && resp.status === 200 && resp.type === 'basic') {
          const copy = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return resp;
      });
    })
  );
});
