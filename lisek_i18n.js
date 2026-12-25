/**
 * Fox & the Enchanted Glade — Chronicles (Lisek i Zaczarowana Polana — Kroniki)
 * Internationalization foundation (PL / EN) shared across Game, Engine, Data, and Wiki.
 * Pure ES6 UMD module (window.LisekI18n + module.exports), zero external dependencies.
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'lisek_lang';
  const META_STORAGE_KEY = 'lisek_kroniki_meta_v2';
  const SUPPORTED_LANGS = ['pl', 'en'];

  /* ==========================================================================
     1. COMPLETE ENGLISH DICTIONARY FOR lisek_data.js & MERCHANT DIALOGUE
  ========================================================================== */

  const DATA_EN = {
    EDGE_INDICATOR_ICONS: {
      shrine: { label: 'Shrine' },
      merchant: { label: 'Herbalist' },
      pact: { label: 'Pact Altar' },
      chest: { label: 'Chest' }
    },

    FOX_SKINS: {
      star: {
        name: 'Starlight',
        subtitle: 'Classic cloak of night'
      },
      autumn: {
        name: 'Autumn',
        subtitle: 'Woodland scout wraps'
      },
      frost: {
        name: 'Frost',
        subtitle: 'Coat of morning rime'
      },
      flame: {
        name: 'Ember',
        subtitle: 'Garb of campfire sparks'
      },
      moon: {
        name: 'Lunar',
        subtitle: 'Silver full-moon robe'
      },
      royal: {
        name: 'Royal',
        subtitle: 'Golden monarch crown'
      }
    },

    FOXES: {
      star: {
        species: 'Fox',
        archetype: 'Starlight Mage',
        name: 'Starlight Fox',
        title: 'Starlight Mage of the Glade',
        startWeaponName: 'Starfall',
        statChips: ['❤️ 116 HP', '⚔️ +18% DMG', '⏳ -10% CD', '🎨 6 Skins'],
        perkShort: '116 HP • +18% DMG • -10% CD • +5% SPD • 6 skins',
        perkDesc: 'A balanced glade wizard and the sole starter hero. Begins with 116 HP, +18% damage, -10% cooldown, +14% area, and +5% speed, with 6 unlockable skins to customize their look!',
        lore: 'Raised beneath the glow of summer stars, wearing a hat woven from falling comet dust to guide the entire woodland band.'
      },
      lynx: {
        species: 'Lynx',
        archetype: 'Melee Predator',
        name: 'Autumn Lynx',
        title: 'Fierce Scout of the Woods',
        startWeaponName: 'Feral Claws',
        statChips: ['❤️ 102 HP', '⚡ +18% SPD', '⚔️ +16% DMG', '🎯 +15% Crit'],
        perkShort: '+18% SPD • +16% DMG • -14% CD • +15% Crit • -25% Dash CD',
        perkDesc: 'A nimble, aggressive melee hunter! Runs 18% faster, slashes with +16% damage and -14% shorter cooldown, gains +15% crit chance, and performs rapid Dashes (-25% CD).',
        lore: 'A spotted lynx with tufted ears and an amber scarf. Needs no wand — carves straight through the air with razor-sharp claws.'
      },
      bear: {
        species: 'Polar Bear',
        archetype: 'Frost Fortress / Tank',
        name: 'Polar Bear',
        title: 'Frost Fortress of the Glade',
        startWeaponName: 'Dew Bubble',
        statChips: ['❤️ 155 HP', '🛡️ -15% Dmg', '🌀 +18% AoE', '🐢 -8% SPD'],
        perkShort: '155 HP • -15% dmg taken • +18% AoE • Frost armor',
        perkDesc: 'An unstoppable fluffy tank! Starts with 155 HP, thick fur (-15% damage taken), and +18% aura radius, trading off a slightly slower stride (-8% SPD). Every hit chills enemies!',
        lore: 'Wearing a warm knit pom-pom beanie and a snowflake ice shield, braving the heaviest waves of shadows without flinching.'
      },
      raccoon: {
        species: 'Raccoon',
        archetype: 'Zone Alchemist / DoT',
        name: 'Alchemist Raccoon',
        title: 'Master of Vials & Embers',
        startWeaponName: 'Fire Lanterns',
        statChips: ['❤️ 96 HP', '⏳ -10% CD', '🌀 +16% AoE', '🔥 Crit=Burn'],
        perkShort: '-10% CD • +16% AoE • Crits ignite • +1 Banish',
        perkDesc: 'A clever master of alchemical zones! Shorter cooldowns (-10% CD) and wider reach (+16% AoE) turn the arena into a sea of flames. Critical hits (+8%) set enemies ablaze!',
        lore: 'With a satchel of bubbling vials, an orange beret, and an eternal lantern, turning every forest clearing into a glowing ember lab.'
      },
      hare: {
        species: 'Hare',
        archetype: 'Lunar Assassin',
        name: 'Lunar Hare',
        title: 'Flash of Silver Crescents',
        startWeaponName: 'Lunar Crescents',
        statChips: ['❤️ 95 HP', '⚡ +18% SPD', '⚔️ +16% DMG', '🎯 +16% Crit'],
        perkShort: '95 HP • +18% SPD • +16% DMG • +16% Crit • Dash clone',
        perkDesc: 'A classic high-speed glass cannon! Has only 95 HP, but deals +16% damage, +16% crit chance, runs 18% faster, and every Dash (-25% CD) leaves behind an explosive lunar clone!',
        lore: 'A snowy hare with one floppy ear and a starry midnight cape, vaulting over enemy swarms faster than moonbeams.'
      },
      beaver: {
        species: 'Beaver',
        archetype: 'Summoner / Builder',
        name: 'Engineer Beaver',
        title: 'Grandmaster of Turrets & Swarm',
        startWeaponName: 'Forest Turret',
        statChips: ['❤️ 120 HP', '🏰 +1 Turret', '🐝 +2 Bees', '✨ +20% Dust'],
        perkShort: '120 HP • +1 Turret • +10% summon power • +20% Stardust',
        perkDesc: 'A tireless builder of woodland fortresses! Starts with 120 HP, places 1 extra Turret, summons +2 bees, and boosts summon power by +10%. Gathers +20% Stardust and gains +1 Reroll!',
        lore: 'In an acorn hard hat and brass goggles, capable of raising a crystal-turret bulwark in the blink of an eye.'
      },
      badger: {
        species: 'Badger',
        archetype: 'Kitchen & Bruiser',
        name: 'Chef Badger',
        title: 'Master of Skillet & Feast',
        startWeaponName: 'Cast-Iron Skillet',
        statChips: ['❤️ 120 HP', '🛡️ -7% Dmg', '🥞 +15% Heal', '🍀 +15% Luck'],
        perkShort: '120 HP • -7% Dmg • +15% healing • +15% Luck • +1 Reroll',
        perkDesc: 'A sturdy, warm-hearted woodland chef! Has 120 HP, -7% damage taken, +6% crit chance, and +15% stronger healing from berries and pancakes. +15% Luck favors rare cards and chests!',
        lore: 'In a snow-white chef toque with a heavy cast-iron skillet, able to smash a horde of troublemakers and flip hotcakes at the same time.'
      }
    },

    STAGES: {
      meadow: {
        name: 'Enchanted Glade',
        subtitle: 'Azure river, wooden footbridges, and sunlit meadows',
        description: 'A turquoise stream winds past storybook wooden bridges, while 8 species of woodland critters roam between the sunlit clearings.',
        archName: 'River & Wooden Bridges',
        phaseLabels: [
          '☀️ Morning by the River',
          '🌅 Golden Sunset',
          '🌙 Moonlit Night',
          '🔮 Glow of the Owl'
        ]
      },
      autumn: {
        name: 'Amber Woods',
        subtitle: 'Stone ruin courtyards and cobbled maple lanes',
        description: 'Ancient cobblestone paths link mossy four-gated ruins. Beneath crimson maples prowl boars, dusk crows, and pumpkin sprites.',
        archName: 'Ruin Courtyards & Gates',
        phaseLabels: [
          '🍂 Golden Ruins',
          '🌇 Copper Dusk',
          '🏮 Night of Lanterns',
          '🌳 Awakening of the Ent'
        ]
      },
      crystal: {
        name: 'Crystal Firefly Grotto',
        subtitle: 'Subterranean cavern halls linked by crystal bridges',
        description: 'A network of underground chambers split by amethyst chasms and luminous corridors. Deep within awaits the Crystal Firefly Dragon.',
        archName: 'Cavern Halls & Bridges',
        phaseLabels: [
          '💎 Crystal Chambers',
          '🌊 Turquoise Bridges',
          '✨ Firefly Depths',
          '🐉 Roar of the Dragon'
        ]
      },
      frost: {
        name: 'Starry Moon Peak',
        subtitle: 'Snowy terraces and ice bridges over a starry abyss',
        description: 'Alpine stone ledges span bottomless glacier crevasses linked by arches of rime. At the summit reigns the Aurora Queen.',
        archName: 'Glacial Terraces & Bridges',
        phaseLabels: [
          '❄️ Glacial Terraces',
          '🌌 Glow of the Aurora',
          '🌠 Starlit Blizzard',
          '👑 Throne of the Aurora Queen'
        ]
      },
      sky_citadel: {
        name: 'Sky Citadel of Stars',
        subtitle: 'Floating marble isles and golden bridges above the clouds',
        description: 'Endgame high above the clouds! Ancient temple islands joined by bridges of starlight, guarded at the peak by the Astral Star Phoenix.',
        archName: 'Floating Isles & Star Bridges',
        phaseLabels: [
          '🏛️ Marble Isles',
          '🌠 Golden Cloud Bridges',
          '✨ Twilight of Constellations',
          '🔥 Awakening of the Phoenix'
        ]
      }
    },

    SESSION_MODES: {
      quick: {
        name: 'Quick Run',
        badge: '6 min',
        description: 'A brisk 6-minute adventure with accelerated leveling and a single mini-boss at the halfway mark.'
      },
      classic: {
        name: 'Classic Run',
        badge: '12 min',
        description: 'A balanced 12-minute expedition with room for legendary evolutions and a generous Stardust reward.'
      },
      epic: {
        name: 'Epic Chronicle',
        badge: '18 min',
        description: 'A grand 18-minute trial featuring two mini-bosses, dense waves, and a massive Stardust bonus.'
      },
      boss_rush: {
        name: 'Boss Rush',
        badge: '6 Bosses',
        description: 'An intense 6-minute Boss Rush! Face all 6 Bosses back-to-back (all the way to the Astral Star Phoenix!) with a guaranteed chest after every kill.'
      }
    },

    WEAPONS: {
      fireflies: {
        name: 'Orbiting Fireflies',
        shortDesc: 'Golden fireflies orbit the hero, damaging and knocking back nearby foes.',
        levelDescs: [
          'Summons 2 glowing fireflies that orbit the hero and damage every enemy they touch.',
          '+1 firefly (3), wider orbit radius, and +22% damage.',
          '+1 firefly (4), faster orbit rotation, and +24% damage.',
          '+1 firefly (5), larger luminous aura, and +26% damage.',
          '6 fireflies unleashing a sparkling burst on every hit with +32% damage!'
        ]
      },
      boomerang: {
        name: 'Leaf Boomerang',
        shortDesc: 'Hurls a spinning enchanted leaf that pierces enemies and boomerangs back.',
        levelDescs: [
          'Throws an enchanted leaf that pierces enemies mid-flight and returns to the hero.',
          'Throws 2 leaves at once and boosts damage by +25%.',
          'Larger leaf blades, longer throw range, and +24% damage.',
          'Throws 3 leaves with a shorter cooldown and faster return.',
          '4 golden spinning leaves slicing clean through the horde with +34% damage!'
        ]
      },
      starfall: {
        name: 'Starfall',
        shortDesc: 'Falling stars crash into enemy clusters with a radiant shockwave.',
        levelDescs: [
          'A falling star strikes an enemy cluster with a shockwave blast.',
          '2 falling stars at once and +25% area damage.',
          'Wider blast radius and shorter spell cooldown.',
          '3 stars with heavy impact and +28% damage.',
          '4 blazing supernovas flooding the glade with starlight fire!'
        ]
      },
      dewnova: {
        name: 'Dew Bubble',
        shortDesc: 'A pulsing ring of chilly dew pushes back and slows nearby enemies.',
        levelDescs: [
          'Emits a ring of cold dew that damages, slows, and pushes back nearby foes.',
          '+24% wave radius and +24% frost damage.',
          'More frequent dew pulses and stronger enemy knockback.',
          'Longer chill duration, wider ring, and +28% damage.',
          'A double wave of frosty dew with huge radius and icy knockback!'
        ]
      },
      lightning: {
        name: 'Chain of Sparks',
        shortDesc: 'Gold-violet lightning arcs from enemy to enemy in a crackling chain.',
        levelDescs: [
          'Fires a magical bolt that chains between 3 nearby enemies.',
          '4 chain jumps and +24% lightning damage.',
          '5 chain jumps and greatly extended spark leap range.',
          '6 chain jumps, faster cooldown, and +28% damage.',
          '8 chain jumps of a mighty tempest with double bolts!'
        ]
      },
      acorns: {
        name: 'Acorn Wisps',
        shortDesc: 'Homing woodland spirits burst into clouds of magical petals on impact.',
        levelDescs: [
          'Releases 2 homing wisps that explode in magical petals on contact.',
          '3 wisps per volley and +22% blast damage.',
          'Larger explosion radius and swifter target pursuit.',
          '4 wisps with shorter cooldown and +28% damage.',
          '6 wisps creating an endless storm of blooming petals!'
        ]
      },
      lanterns: {
        name: 'Fire Lanterns',
        shortDesc: 'Tosses blazing lanterns that spill pools of warm fire across the ground.',
        levelDescs: [
          'Tosses a fiery lantern leaving a pulsing flame pool for 3 s.',
          '2 lanterns per toss and +24% fire damage.',
          'Wider flame pools and longer burn duration (4 s).',
          '3 lanterns, shorter cooldown, and +26% damage.',
          '4 grand lanterns turning the ground into a sea of embers with impact blasts!'
        ]
      },
      crescents: {
        name: 'Lunar Crescents',
        shortDesc: 'Slices enemies ahead and behind with gleaming crescents and high crit chance.',
        levelDescs: [
          'Launches a silver crescent piercing foes ahead (+14% crit).',
          'Slices both ahead and behind the hero simultaneously (+25% damage).',
          'Wider moon blades, higher pierce, and faster slashes.',
          'Unleashes 2 crescent waves in each direction (+24% damage).',
          'New Moon flurry: 4 wide, lethal crescents both ways with +26% crit chance!'
        ]
      },
      harp: {
        name: 'Golden Harp',
        shortDesc: 'Plays rhythmic arpeggios of glowing notes in a piercing fan that weakens enemy armor!',
        levelDescs: [
          'Plucks the harp strings, sending a wavy fan of 4 piercing notes ♪ ♫ into enemy crowds!',
          '5 notes per volley, longer melody reach, and +22% damage.',
          '6 faster notes that shatter enemy armor (+12% vulnerability) and hasten the hero!',
          '7 notes in a wide harmonic fan with shorter cooldown.',
          'A royal concert of 9 radiant notes piercing hordes and breaking armor (+20% dmg taken)!'
        ]
      },
      bees: {
        name: 'Bee Swarm',
        shortDesc: 'A lively swarm of battle bees hounds targets and stacks stings (each successive sting deals even more damage!).',
        levelDescs: [
          'Summons 4 golden bees that chase foes and stack stings (+14% dmg per sting, up to 5×)!',
          '+2 bees (6), faster flight speed, and +24% sting damage.',
          '8 bees with sticky honey slow and longer hunting duration.',
          '10 bees with quicker swarming and deadlier sting stacks!',
          'A royal swarm of 12 fierce bees melting bosses and elites with stacked stings!'
        ]
      },
      comet: {
        name: 'Comet of Destiny',
        shortDesc: 'Calls down a fiery star-tailed comet that erupts in a blazing shockwave.',
        levelDescs: [
          'Hurls a fiery comet with a stardust tail into the densest enemy pack.',
          'Larger blast radius, shorter CD, and +26% cosmic damage.',
          'Calls 2 comets at once, leaving behind trails of burning stardust.',
          'Faster flight, heavy knockback wave, and +28% damage.',
          '3 colossal comets of destiny tearing hordes apart in a meteor cascade!'
        ]
      },
      prism: {
        name: 'Light Prism',
        shortDesc: 'Splits starlight into piercing rainbow beams that cut straight through foes.',
        levelDescs: [
          'Fires 2 piercing rainbow beams toward the nearest enemy.',
          'Splits the light into 3 beams and increases damage by +24%.',
          'Wider prism beams with longer range and faster recharge.',
          '4 starlight beams refracting across the glade (+28% damage).',
          '5 mighty prism beams slicing clean across the entire arena!'
        ]
      },
      claws: {
        name: 'Feral Claws',
        shortDesc: 'Heavy physical claw slashes in your movement direction — narrow and aimed at first, growing into a wide storm!',
        levelDescs: [
          'Focused, heavy forward claw slash (narrow ~40° arc, +25% crit chance — aim carefully!).',
          'Wider arc (~60°), longer reach, +17% damage, and bleeding wounds.',
          'Double cross-claw slashes (~80° each) with deeper bleed.',
          'Wide 3-slash flurry (~105°) sweeping front and sides!',
          'A ferocious storm of 3 wide slashes (~135°) tearing through foes almost all around!'
        ]
      },
      tailwhip: {
        name: 'Spirit Fox Tail',
        shortDesc: 'A guardian Fox spirit guards your back with a hefty fluffy tail sweep — starts as a tight 60° snap and sweeps nearly 360° at Lv. 5!',
        levelDescs: [
          'The guardian Fox spirit shields your back with a tight tail snap (60° arc, heavy knockback while kiting!).',
          'Wider rear sweep arc (100°), longer reach, and +18% damage.',
          'Semicircular sweep (155°) kicking up clouds of dust and whirling leaves.',
          'Wide 240° sweep clearing whole groups along your flanks!',
          'Mighty 330° glowing tail pirouette — nearly a full 360° with colossal knockback!'
        ]
      },
      skillet: {
        name: 'Cast-Iron Skillet',
        shortDesc: 'A heavy cookware pan straight from the woodland kitchen! A solid "BONK!" stuns enemies and bats their projectiles right back!',
        levelDescs: [
          'Delivers a hearty cast-iron "BONK!" ahead — stuns foes (0.65s) and deflects enemy projectiles!',
          'Bigger skillet, longer stun (0.8s), and +24% damage.',
          'Faster swing, wider arc (130°), and 3.5× damage on deflected projectiles!',
          'Double two-handed skillet swing (front + side) with heavy knockback!',
          'Masterwork skillet thunder: 1.0s stun, massive damage, and total projectile defense!'
        ]
      },
      duck: {
        name: 'Rubber Duck',
        shortDesc: 'Found bobbing in the creek! Ricochets off screen edges, walls, and trees with a squeaky "QUACK!" — every bounce powers it up!',
        levelDescs: [
          'Launches a rubber duck that bounces 5× across the arena (+18% dmg per bounce!).',
          'More bounces (7×), higher speed, and +24% base damage.',
          '2 squeaking ducks at once ricocheting off obstacles!',
          'Larger ducks with 9 bounces and stronger enemy knockback!',
          '3 turbo ducks (11 bounces each, up to +220% bounce bonus) turning the screen into wild pinball!'
        ]
      },
      banana: {
        name: 'Banana Peel',
        shortDesc: 'Dropped by a wandering peddler! Any foe who steps on it slips and bowls straight into their friends like a bowling ball!',
        levelDescs: [
          'Drops a banana peel behind you — slipping foes skid and bowl into teammates along the way!',
          '2 peels at once, longer slide, and +28% bowling collision damage.',
          'Faster tossing, wider slip zone, and peels linger longer on the ground.',
          '3 peels laying down a slippery trap with forceful chain knockdowns!',
          '4 golden banana peels turning every pursuing horde into a chaotic bowling alley!'
        ]
      },
      slipper: {
        name: "Grandma's Slipper",
        shortDesc: 'Nobody outruns the slipper! Always homes in on the boss or toughest foe (ignoring walls) with a guaranteed "SLAP!" crit.',
        levelDescs: [
          'A spinning slipper unerringly strikes the deadliest foe on screen with 100% crit!',
          'Faster flight, +25% damage, and bounces into a second enemy!',
          'Shorter cooldown and heavier slap against bosses and elites!',
          'Tosses 2 slippers at once (left + right!) bouncing between elites.',
          'Volley of 2 express slippers (3 hits each) — every boss\'s worst nightmare!'
        ]
      },
      puffball: {
        name: 'Bouncing Puffball',
        shortDesc: 'A real woodland puffball mushroom! Hops across enemies with a "POOF!" and leaves spore clouds that slow and confuse them!',
        levelDescs: [
          'Kicks a puffball mushroom (2 hops) that releases spore clouds slowing and dazing enemies.',
          '3 hops, wider spore clouds, and +28% damage over time.',
          '2 puffballs at once blanketing the area in a green spore mist!',
          'Larger clouds (4 hops) that linger longer and disorient foes even more.',
          '3 bouncing puffballs shrouding the glade in a thick, dizzying spore fog!'
        ]
      },
      broom: {
        name: 'Rebellious Broom',
        shortDesc: 'An enchanted broom zips around the hero on its own, herding foes into a tidy pile and sweeping XP gems straight to your paws!',
        levelDescs: [
          'The broom orbits the hero, dealing damage, gathering nearby XP, and sweeping enemies together.',
          'Faster spins, wider sweeping radius (+25%), and +30% damage.',
          '2 rebellious brooms tidying up foes and gems on both sides!',
          'Even tighter enemy grouping plus pulling berries and XP from afar.',
          '3 frantic brooms putting the whole glade in spotless order in seconds!'
        ]
      },
      totem: {
        name: 'Forest Turret',
        shortDesc: 'Summoner style! Plants a runic wood-and-crystal turret on the glade that automatically aims and peppers hordes!',
        levelDescs: [
          'Places a runic turret on the ground (12 s) that auto-aims and fires crystal bolts!',
          'Up to 2 active turrets at once, faster fire rate, and +28% damage!',
          'Wider guard range (400 px), longer duration (15 s), and quicker turret placement.',
          'Up to 3 turrets firing twin bolt bursts (ideal for holding Shrines and bridges!).',
          '3 mighty woodland watchtowers (18 s) unleashing rapid twin fire across 440 px!'
        ]
      }
    },

    WEAPON_UNLOCK_RULES: {
      banana: {
        requirementText: 'Survive 2 minutes in a run or defeat 60 enemies in total',
        shortReq: '2 min or 60 kills'
      },
      slipper: {
        requirementText: 'Reach Lv. 5 in a run or defeat 1 Boss (Grandma\'s Slipper shows no mercy!)',
        shortReq: 'Lv. 5 or 1 Boss'
      },
      puffball: {
        requirementText: 'Open 1 Treasure Chest or cleanse 1 Runic Shrine',
        shortReq: '1 Chest or Shrine'
      },
      broom: {
        requirementText: 'Reach Lv. 6 in a run or buy 1 item from Old Herbalist Badger',
        shortReq: 'Lv. 6 or Herbalist buy'
      },
      lightning: {
        requirementText: 'Reach a ×25 COMBO streak during a run',
        shortReq: 'COMBO ×25'
      },
      lanterns: {
        requirementText: 'Defeat your first Boss (or Mini-Boss)',
        shortReq: 'Defeat 1 Boss'
      },
      crescents: {
        requirementText: 'Survive 5 minutes in a single run or defeat 2 Bosses',
        shortReq: '5 min or 2 Bosses'
      },
      harp: {
        requirementText: 'Open 3 Treasure Chests in total (from bosses or scarabs)',
        shortReq: '3 Treasure Chests'
      },
      bees: {
        requirementText: 'Cleanse 2 Runic Shrines or buy 2 items from Old Herbalist Badger',
        shortReq: '2 Shrines or purchases'
      },
      comet: {
        requirementText: 'Awaken your first Legendary Weapon Evolution',
        shortReq: '1 Legendary Evolution'
      },
      prism: {
        requirementText: 'Defeat 3 Bosses in total or clear Crystal Grotto / Boss Rush',
        shortReq: '3 Bosses or Grotto/Rush'
      }
    },

    PASSIVES: {
      windcloak: {
        name: 'Wind Cloak',
        descPerLevel: '+10% move speed and -12% Magic Dash cooldown.',
        levelDescs: [
          '+10% move speed and -12% Magic Dash cooldown.',
          '+20% move speed and -24% Magic Dash cooldown.',
          '+30% move speed and -36% Magic Dash cooldown.',
          '+40% move speed and -48% Magic Dash cooldown.',
          '+50% move speed and -60% Magic Dash cooldown!'
        ]
      },
      magnet: {
        name: 'Fairy Magnet',
        descPerLevel: '+35% pickup radius for XP gems, Stardust, and drops.',
        levelDescs: [
          '+35% pickup radius for XP gems and treasures.',
          '+70% pickup radius for XP gems and treasures.',
          '+105% pickup radius for XP gems and treasures.',
          '+140% pickup radius for XP gems and treasures.',
          '+175% pickup radius pulling treasures from all around!'
        ]
      },
      clover: {
        name: 'Lucky Clover',
        descPerLevel: '+8% crit chance, +12% crit damage, and luckier drops.',
        levelDescs: [
          '+8% crit chance, +12% crit multiplier, and higher Luck.',
          '+16% crit chance, +24% crit multiplier, and higher Luck.',
          '+24% crit chance, +36% crit multiplier, and higher Luck.',
          '+32% crit chance, +48% crit multiplier, and higher Luck.',
          '+40% crit chance, +60% crit multiplier, and maximum Luck!'
        ]
      },
      tome: {
        name: 'Tome of Whispers',
        descPerLevel: '-10% cooldown for all spells and faster firefly orbit.',
        levelDescs: [
          '-10% spell cooldown and +10% firefly orbit speed.',
          '-20% spell cooldown and +20% firefly orbit speed.',
          '-30% spell cooldown and +30% firefly orbit speed.',
          '-40% spell cooldown and +40% firefly orbit speed.',
          '-50% spell cooldown — an endless hail of magic!'
        ]
      },
      honeyheart: {
        name: 'Honey Heart',
        descPerLevel: '+22 max HP (with heal) and +0.8 HP/s regeneration.',
        levelDescs: [
          '+22 max HP, instant healing, and +0.8 HP/s regeneration.',
          '+44 max HP and +1.6 HP/s regeneration.',
          '+66 max HP and +2.4 HP/s regeneration.',
          '+88 max HP and +3.2 HP/s regeneration.',
          '+110 max HP and +4.0 HP/s soothing regeneration!'
        ]
      },
      powercrystal: {
        name: 'Power Crystal',
        descPerLevel: '+12% damage for all spells and evolutions.',
        levelDescs: [
          '+12% damage for all spells.',
          '+24% damage for all spells.',
          '+36% damage for all spells.',
          '+48% damage for all spells.',
          '+60% damage for all spells!'
        ]
      },
      moonamulet: {
        name: 'Crescent Amulet',
        descPerLevel: '+12% area, radius, and range for all spells.',
        levelDescs: [
          '+12% area and range for all spells.',
          '+24% area and range for all spells.',
          '+36% area and range for all spells.',
          '+48% area and range for all spells.',
          '+60% area and range for all spells!'
        ]
      },
      dustpouch: {
        name: 'Stardust Pouch',
        descPerLevel: '+15% XP gained and +8% Stardust from the run.',
        levelDescs: [
          '+15% XP gained and +8% Stardust.',
          '+30% XP gained and +16% Stardust.',
          '+45% XP gained and +24% Stardust.',
          '+60% XP gained and +32% Stardust.',
          '+75% XP gained and +40% Stardust!'
        ]
      }
    },

    EVOLUTIONS: {
      sun_crown: {
        name: 'Crown of the Sun',
        description: '8 solar fireflies form a blazing crown around the hero, scorching foes and firing 4 piercing rays of ember every 0.9 s!'
      },
      season_cyclone: {
        name: 'Four-Season Cyclone',
        description: 'Unleashes an unbroken wreath of 6 massive boomerangs of every season that spiral outward and crush entire waves.'
      },
      supernova_rain: {
        name: 'Supernova Rain',
        description: 'Guaranteed-crit supernovas rain down from the sky, shattering into secondary starlight shards on impact!'
      },
      eternal_frost: {
        name: 'Palace of Eternal Frost',
        description: 'A mighty triple wave of arctic rime freezes enemies solid and restores the hero\'s health on every pulse!'
      },
      fairy_storm: {
        name: 'Fairy Storm',
        description: 'Summons 2 simultaneous cascades of 9 fairy lightning bolts that draw nearby XP gems straight to the hero!'
      },
      ancient_oak: {
        name: 'Wrath of the Ancient Oak',
        description: '7 mighty oak spirits erupt in root-woven blasts dealing heavy area damage.'
      },
      phoenix_lantern: {
        name: 'Phoenix Lanterns',
        description: 'Golden Phoenix lanterns weave vast rings of sacred fire that spread flames and heal the hero standing inside.'
      },
      astral_symphony: {
        name: 'Astral Symphony',
        description: 'A grand 14-note astral symphony pierces waves (breaking armor for +25% dmg), pulls XP, and marks foes for bonus Stardust!'
      },
      supernova_comet: {
        name: 'Galactic Supernova',
        description: '4 galactic comets plunge from the heavens, leaving blazing craters and splitting into swarms of fiery meteors!'
      },
      celestial_beam: {
        name: 'Celestial Beam',
        description: '7 astral beams carve across the arena, igniting enemies and refracting into a starburst explosion on every hit!'
      },
      feral_claws: {
        name: 'Claw Fury',
        description: 'A lightning flurry of 4 claw slashes around the hero! Inflicts deep bleeding, +42% crit chance, and lifesteal on critical hits.'
      },
      nine_tails: {
        name: 'Dance of Nine Kitsune',
        description: 'The guardian Fox spirit takes the form of nine luminous Kitsune tails — a triple 360° whirl scatters foes in swirling leaves and gale shockwaves!'
      },
      golden_wok: {
        name: 'Golden Wok of Feast',
        description: 'A mighty 360° golden wok spin stuns enemies, deflects all enemy projectiles at 5× damage, and tosses out hot woodland healing pancakes!'
      },
      viking_ducks: {
        name: 'Viking Duck Fleet',
        description: '5 battle ducks in horned Viking helmets ricochet wildly across the arena (16 bounces each, up to 4× damage!), speeding up and smashing everything in sight!'
      },
      royal_slip: {
        name: 'Royal Slipway',
        description: 'A royal volley of 6 slick peels turns the glade into slapstick bowling — slipping enemies rocket forward and scatter entire packs in chains!'
      },
      golden_slippers: {
        name: 'Royal Velvet Slipper',
        description: 'Triple volley of royal slippers with a merciless "SLAP!": 100% crits, 4 bounces between bosses/elites, and shattered armor (+35% dmg from all sources)!'
      },
      mega_puffball: {
        name: 'Giant Megapuffball',
        description: 'Colossal puffball mushrooms barrel through the horde (6 hops!) and blanket the arena in a dense cloud of dizzying spores!'
      },
      tidy_tornado: {
        name: 'Tidy Tornado',
        description: '4 enchanted brooms spin at hurricane speed, vacuuming every XP gem and berry on screen while sweeping the horde into one neat heap!'
      },
      blood_eclipse: {
        name: 'Blood Moon Eclipse',
        description: '6 huge crimson eclipse crescents slice both ways (+36% crit), inflict deep bleeding, and release lunar shockwaves on crits!'
      },
      hive_queen: {
        name: 'Hive Queen',
        description: 'Summons a floating Golden Queen Hive that follows the hero! Continuously sends up to 16 royal bees (stacking stings + honey slow) and heals with golden honey every 3.5 s!'
      },
      grove_citadel: {
        name: 'Grove Citadel',
        description: 'Raises up to 4 marble-and-gold watchtowers (5 for Engineer Beaver!) firing piercing 3-bolt volleys — standing in their aura boosts fire rate by +20%!'
      }
    },

    SYNERGIES: {
      thermal_shock: {
        name: 'Thermal Shock',
        shortDesc: 'Fire + Frost: steam blast (+65% AoE dmg) on chilled or burning enemies!',
        description: 'When Fire Lanterns and Dew Bubble work together, hitting a burning foe with frost (or a chilled foe with fire) triggers a steam explosion for +65% area damage!'
      },
      pollen_storm: {
        name: 'Pollen Storm',
        shortDesc: 'Leaf Boomerang triggers a mini chain of sparks on hit!',
        description: 'Leaf Boomerang charges up with the electricity of Chain of Sparks — striking an enemy with a boomerang arcs 2 lightning bolts into nearby targets!'
      },
      lunar_ballad: {
        name: 'Lunar Ballad',
        shortDesc: 'Golden Harp volleys launch 2 silver crescent echoes + +15% crit chance!',
        description: 'Chords of the Golden Harp resonate with Lunar Crescents — each musical volley sends 2 silver crescent echoes and grants +15% crit chance!'
      },
      star_constellation: {
        name: 'Star Constellation',
        shortDesc: 'Comet impacts split into 4 rainbow Light Prism beams!',
        description: 'Every Comet of Destiny blast refracts Light Prism energy, firing 4 starlight beams in a cross from the impact site!'
      },
      wild_instinct: {
        name: 'Wild Instinct',
        shortDesc: 'Spirit Fox Tail rends hit foes with an extra Feral Claws slash (+30% knockback)!',
        description: 'A fierce melee combo: every Spirit Fox Tail sweep gains +30% knockback and carves an extra Feral Claws slash into every knocked-back enemy!'
      },
      kitchen_chaos: {
        name: 'Quacking Cauldron',
        shortDesc: 'Cast-Iron Skillet bats Rubber Ducks for +60% speed and double damage!',
        description: 'Whenever a Cast-Iron Skillet swing clips a Rubber Duck, it gets a "SKILLET SMACK!" turbo boost — +60% speed and 2× damage!'
      },
      clean_sweep: {
        name: 'Clean Sweep',
        shortDesc: 'Banana Peel slides inside Broom range deal +50% bowling damage and shake out XP!',
        description: 'Rebellious Broom supercharges every Banana Peel slide by +50% collision damage and shakes bonus XP gems loose from tumbling enemies!'
      },
      meteor_swarm: {
        name: 'Meteor Swarm',
        shortDesc: 'Starfall impacts supercharge Fireflies (+55% orbit speed and +30% dmg for 2.5 s)!',
        description: 'Starlight energy from Starfall ignites Orbiting Fireflies into a blazing meteor whirl with +55% faster rotation and +30% damage!'
      },
      forest_hive: {
        name: 'Forest Hive',
        shortDesc: 'Every Acorn Wisp blast releases 2 fierce bees straight at enemies!',
        description: 'Wild bees nest inside the enchanted acorns — every Acorn Wisp explosion unleashes 2 battle bees that immediately sting nearby foes!'
      },
      fungal_discipline: {
        name: 'Fungal Discipline',
        shortDesc: "Grandma's Slipper hitting a foe in a spore cloud detonates the whole cloud for 2.2× AoE dmg!",
        description: "A mighty \"SLAP!\" from Grandma's Slipper inside a Bouncing Puffball cloud triggers an instant emerald detonation across the entire spore cloud (2.2× AoE DPS)!"
      },
      living_fortress: {
        name: 'Living Fortress',
        shortDesc: 'Each Forest Turret spawns a guard bee every 2.8 s and deals +25% dmg to stung foes!',
        description: 'Summoner combo! Your Turrets become living strongholds — periodically releasing guard bees and dealing +25% bonus damage to enemies marked by stings or honey!'
      }
    },

    ENEMIES: {
      slime: {
        name: 'Bouncing Dew Slime',
        description: 'A springy drop of woodland dew awakened by overflowing magic, hopping eagerly toward every glint of light.'
      },
      pinecone: {
        name: 'Rolling Pinecone',
        description: 'A mischievous pinecone that picks up speed downhill and rolls forward in tight clusters.'
      },
      moth: {
        name: 'Lunar Moth',
        description: 'A gossamer moth with shimmering wings that flutters along wavy paths, making it tricky to aim at.'
      },
      mushroom: {
        name: 'Puffcap Toadstool',
        description: 'A hefty, resilient toadstool that releases a cloud of stinging spores once it waddles close.'
      },
      scarab: {
        name: 'Golden Scarab',
        description: 'A rare treasure-keeper of the glade! Flees instead of attacking, but showers the hero in Stardust and gems when caught.'
      },
      acorn: {
        name: 'Acorn Knight',
        description: 'A brave little sentry wearing an oak-cap helm that periodically lunges forward in a sudden charge.'
      },
      hedgehog: {
        name: 'Prickly Hedgehog',
        description: 'Curls into a ball when startled and bursts a ring of sharp woodland thorns all around.'
      },
      golem: {
        name: 'Crystal Golem',
        description: 'A slow giant hewn from living quartz, shrugging off volleys and hurling jagged crystal shards.'
      },
      lantern: {
        name: 'Wandering Lantern',
        description: 'A floating spirit of an old woods lantern that keeps its distance and shoots warm orbs of will-o\'-wisp fire.'
      },
      spider: {
        name: 'Frost Spider',
        description: 'A nimble weaver of icy silk from Starry Moon Peak that skitters in fast and spits shards of frost.'
      },
      bat: {
        name: 'Starlight Bat',
        description: 'A swift nocturnal hunter traveling in flocks, swooping out of the dark at lonely travelers.'
      },
      wasp: {
        name: 'Woodland Honey Wasp',
        description: 'A speedy denizen of sunlit clearings that dives from above the river in tight swarms.'
      },
      toad: {
        name: 'Dewdrop Toad',
        description: 'A plump creekside toad that leaps in huge bounds and spits bubbles of enchanted dew.'
      },
      briar: {
        name: 'Briar Bramble',
        description: 'An animated woodland bramble shoot that scatters sharp thorns all around when threatened.'
      },
      crow: {
        name: 'Dusk Crow',
        description: 'A dark scout circling high over the ruins, soaring over walls to dive-bomb its prey from above.'
      },
      pumpkin: {
        name: 'Pumpkin Sprite',
        description: 'A cackling autumn imp with a blazing grin that lobs fiery sparks over ruin walls.'
      },
      boar: {
        name: 'Acorn Boar',
        description: 'A tough denizen of Amber Woods that builds momentum down cobbled lanes and charges headlong!'
      },
      crystal_wisp: {
        name: 'Prismatic Wisp',
        description: 'A floating shard of pure light that glides across cavern chasms and fires glittering crystals.'
      },
      beetle_tank: {
        name: 'Amethyst Beetle',
        description: 'An armored cavern guardian clad in gleaming amethyst plating — slow-moving, yet remarkably tough.'
      },
      yeti_cub: {
        name: 'Snow Yeti',
        description: 'A fluffy yet burly dweller of glacial terraces that hurls chunks of ice and slams the snow.'
      },
      ice_spirit: {
        name: 'Icicle Sprite',
        description: 'A hovering frost spirit spun from tiny ice crystals, zipping over crevasses with a hail of rime.'
      },
      star_hound: {
        name: 'Starlight Hound',
        description: 'A swift guardian of marble sky-bridges woven from constellations, hunting in lightning charges.'
      },
      sun_construct: {
        name: 'Solar Relic',
        description: 'A levitating golden ring of the Sky Citadel temples that fires focused beams of starlight.'
      },
      sky_seraph: {
        name: 'Celestial Seraph',
        description: 'A winged cloud spirit drifting above golden sky-bridges, nimble and dangerous in flocks.'
      },
      sky_sentinel: {
        name: 'Citadel Sentinel',
        description: 'A marble colossus of the Sky Citadel carved from gilded stone to guard the bridges of stars.'
      }
    },

    BOSSES: {
      mushroom_king: {
        name: 'Mushroom King',
        title: 'Lord of Spores',
        description: 'The crowned patriarch of the mushroom folk. Leaps with a thunderous stomp and blankets the glade in spore rings.'
      },
      moon_owl: {
        name: 'Great Moon Owl',
        title: 'Guardian of Silver Light',
        description: 'The majestic sentinel of the night sky. Casts fans of glowing feathers and dives down with a silver shockwave.'
      },
      autumn_ent: {
        name: 'Ancient Amber Ent',
        title: 'Heart of Amber Woods',
        description: 'A thousand-year-old oak roused from autumn slumber. Rains down blazing acorns and rallies a guard of acorn knights.'
      },
      crystal_dragon: {
        name: 'Crystal Firefly Dragon',
        title: 'Jewel of the Deep Caverns',
        description: 'An agile dragon scaled in pure aquamarine. Sweeps the grotto with prismatic beams and salvos of crystal needles.'
      },
      aurora_queen: {
        name: 'Aurora Queen',
        title: 'Sovereign of Starry Peak',
        description: 'Ethereal ruler of the winter firmament. Weaves ribbons of aurora, calling astral constellations and waves of arctic frost.'
      },
      astral_phoenix: {
        name: 'Astral Star Phoenix',
        title: 'Eternal Guardian of the Citadel',
        description: 'The secret 6th Boss and ruler of the Sky Citadel! Soars above the clouds, casting rings of starfire and diving in a supernova blaze.'
      }
    },

    META_UPGRADES: {
      might: {
        name: 'Spark of Might',
        effectPerLevel: '+8% damage',
        description: 'Permanently increases the damage of all spells and evolutions by +8% per level.'
      },
      vitality: {
        name: 'Heart of the Glade',
        effectPerLevel: '+16 max HP',
        description: 'Permanently increases every hero\'s maximum health by +16 HP per level.'
      },
      agility: {
        name: 'Nimble Paws',
        effectPerLevel: '+5% move speed',
        description: 'Permanently boosts every hero\'s running speed by +5% per level.'
      },
      wisdom: {
        name: 'Firefly Wisdom',
        effectPerLevel: '+10% XP',
        description: 'Increases experience gained from XP gems by +10% per level.'
      },
      haste: {
        name: 'Wind Rhythm',
        effectPerLevel: '-5% cooldown',
        description: 'Reduces the cooldown of all spells by 5% per level.'
      },
      reach: {
        name: 'Blooming Aura',
        effectPerLevel: '+8% area & range',
        description: 'Expands the area of effect and reach of all spells by +8% per level.'
      },
      luck: {
        name: 'Starlight Luck',
        effectPerLevel: '+5% crit chance',
        description: 'Increases critical hit chance by +5% per level.'
      },
      greed: {
        name: 'Golden Gatherer',
        effectPerLevel: '+18% Stardust',
        description: 'Increases the amount of Stardust earned after every run by +18% per level.'
      },
      fate: {
        name: 'Cards of Fate',
        effectPerLevel: '+1 Reroll & +1 Banish',
        description: 'Grants +1 extra Reroll and +1 Banish for unwanted cards on every run.'
      },
      phoenix: {
        name: 'Phoenix Feather',
        effectPerLevel: '+1 Phoenix Revival',
        description: 'Lets the hero cheat defeat once per level — reviving in a burst of flame with 60% HP and a knockback shockwave!'
      }
    },

    ULTIMATES: {
      star: {
        name: 'Starlight Supernova',
        shortDesc: 'Clears enemy projectiles + massive screen-wide starlight blast.',
        description: 'Starlight Fox unleashes the heart of a falling star — sweeping away all enemy projectiles and detonating a mighty screen-wide supernova!'
      },
      lynx: {
        name: 'Claw & Leaf Tempest',
        shortDesc: '5 s of hyper-speed, slicing claw-and-leaf vortex, and XP pull.',
        description: 'Surrounds Autumn Lynx in an autumn cyclone of slashes and leaves for 5 seconds — surging move speed, halving Dash CD, shredding foes in the vortex, and vacuuming XP!'
      },
      bear: {
        name: 'Frost Time Freeze',
        shortDesc: 'Freezes all enemies and projectiles for 5.5 s, +50% crit on frozen foes.',
        description: 'Polar Bear slams the ice shield to stop time inside a frosty dome for 5.5 s — freezing foes and projectiles in place while granting +50% crit chance!'
      },
      raccoon: {
        name: 'Phoenix Flame Alchemy',
        shortDesc: '3 waves of alchemical fire igniting the screen, clears shots, heals 12% HP.',
        description: 'Alchemist Raccoon shatters a Phoenix vial — 3 blazing waves ignite the whole screen, erase enemy projectiles, and heal 12% max HP!'
      },
      hare: {
        name: 'Lunar Clone Dance',
        shortDesc: '4 orbiting explosive lunar clones + 3.5 s of shadow invulnerability.',
        description: 'Lunar Hare becomes an untouchable full-moon shadow for 3.5 s and summons 4 orbiting clones that detonate in silver shockwaves at the finale!'
      },
      beaver: {
        name: 'Beaver Fortress',
        shortDesc: 'Golden engineer waves, 2 instant emerald turrets, XP magnet, and bonus Stardust!',
        description: 'Engineer Beaver strikes with an emerald mallet — deploying 2 instant defense turrets, sending 5 energy waves, and turning defeated foes into bonus Stardust and berries!'
      },
      badger: {
        name: "Badger's Grand Feast",
        shortDesc: 'Mighty 360° BONK clearing projectiles + 3 hot healing pancakes + kitchen frenzy!',
        description: 'Chef Badger slams the cast-iron skillet down — stunning foes and clearing projectiles in 360°, tossing 3 hot healing pancakes, and granting 4 s of kitchen frenzy (+26% SPD, +28% DMG)!'
      }
    },

    DARK_MOON_MODS: {
      fast_foes: {
        name: 'Swift Shadows',
        shortEffect: 'Enemies +26% speed',
        description: 'Woodland foes move 26% faster, leaving less breathing room to dodge.'
      },
      tough_shells: {
        name: 'Hardened Shells',
        shortEffect: 'Enemies +48% HP',
        description: 'All regular enemies grow tough armor that boosts their health by 48%.'
      },
      furious_bosses: {
        name: 'Furious Bosses',
        shortEffect: 'Bosses +55% HP & +24% faster',
        description: 'Mini-bosses and stage guardians gain +55% health and move 24% faster.'
      },
      forest_swarm: {
        name: 'Forest Swarm',
        shortEffect: '+45% wave size',
        description: 'Enemy waves pour in thicker — spawn pace and numbers increase by 45%.'
      },
      scarce_dew: {
        name: 'Scarce Dew',
        shortEffect: '-60% healing from berries & dew',
        description: 'Woodland berries and dew drops restore 60% less health during the run.'
      },
      lunar_curse: {
        name: 'Lunar Curse',
        shortEffect: 'Enemies +40% damage',
        description: 'The cold glare of the Dark Moon empowers all enemy attacks and projectiles by 40%.'
      }
    },

    MERCHANT_ITEMS: {
      full_moon_elixir: {
        name: 'Full Moon Elixir',
        shortEffect: 'Heals 65% HP',
        description: 'A soothing brew of woodland berries and full-moon dew. Instantly restores 65% of max HP.'
      },
      mastery_scroll: {
        name: 'Scroll of Mastery',
        shortEffect: '+1 level to a random owned weapon',
        description: 'An ancient artisan rune — instantly upgrades a random owned weapon by +1 level.'
      },
      pocket_chest: {
        name: 'Pocket Chest',
        shortEffect: 'Instantly opens a Treasure Chest!',
        description: 'Old Herbalist Badger pulls a gleaming keepsake box from his cloak. Instantly opens a full Treasure Chest!'
      },
      badger_gold_magnet: {
        name: "Badger's Golden Magnet",
        shortEffect: 'Pulls all map XP + +25% pickup radius',
        description: 'Instantly vacuums every XP gem on the map and expands pickup radius by +25% for the rest of the run.'
      },
      cursed_fury_vial: {
        name: 'Cursed Fury Vial',
        shortEffect: '+35% damage for the run (cost: 20% current HP!)',
        description: 'A ruby draught of boldness — drinking it costs 20% of current HP, but grants +35% damage for the rest of the run!'
      },
      speed_essence: {
        name: 'Essence of Swiftness',
        shortEffect: '+15% move speed & -12% CD for the run',
        description: 'A sparkling wind essence. Boosts movement speed by +15% and reduces cooldowns by 12% for the rest of the run.'
      }
    },

    PACT_OFFERS: {
      blood_pact: {
        name: 'Blood Pact',
        rewardText: 'Instant Treasure Chest + 22 Stardust',
        costText: 'Sacrifice 25% max HP',
        description: 'Sacrifice 25% of maximum HP to immediately receive a Treasure Chest and 22 Stardust!'
      },
      wrath_pact: {
        name: 'Pact of Wrath',
        rewardText: '+40% damage for the rest of the run',
        costText: 'Enemies are +20% faster',
        description: 'Your spells gain +40% damage for the rest of the run, but all enemies move 20% faster.'
      },
      hunter_pact: {
        name: "Hunter's Pact",
        rewardText: '1st Elite drops a Chest, 2nd +25 Dust & Grand Magnet',
        costText: 'Summons 2 Elites immediately',
        description: 'The altar immediately summons 2 mighty Elites — the first drops a Treasure Chest, and the second drops +25 Stardust and a Grand Magnet!'
      },
      golden_storm_pact: {
        name: 'Golden Storm Pact',
        rewardText: 'Instant 100% Grand Spell + +30% run Stardust',
        costText: 'Enemies deal +20% damage',
        description: 'Fills your Grand Spell to 100% and grants +30% Stardust this run, but enemies deal 20% more damage.'
      },
      rebirth_pact: {
        name: 'Pact of Rebirth',
        rewardText: '+1 extra Phoenix Revival this run',
        costText: '-15% max HP',
        description: 'The altar bestows an extra Phoenix Revival for this expedition in exchange for 15% of your maximum HP.'
      }
    },

    DAILY_SPECIAL_RULES: {
      one_weapon_double_haste: {
        name: 'One-Spell Master',
        description: 'Only 1 weapon allowed, but 2× attack speed!'
      },
      glass_mage: {
        name: 'Glass Mage',
        description: 'Glass Mage: 2× damage, 50% max HP!'
      },
      chest_rain: {
        name: 'Chest Rain',
        description: 'Chest Rain: more Golden Scarabs and +50% Luck!'
      },
      hyper_speed: {
        name: 'Glade Gale',
        description: 'Glade Gale: +35% hero speed and -40% Dash CD!'
      },
      crit_frenzy: {
        name: 'Crit Frenzy',
        description: 'Crit Frenzy: +45% crit chance and 2.5× crit damage!'
      },
      ult_storm: {
        name: 'Surge of Power',
        description: 'Surge of Power: Grand Spell charges 2× faster!'
      }
    },

    DAILY_TITLE_PREFIXES: [
      'Trial of Stars',
      'Chronicle of the Day',
      'Moonlit Trail',
      'Call of the Enchanted Glade',
      'Firefly Ritual',
      'Song of the Aurora'
    ],

    ACHIEVEMENTS: {
      first_run: {
        name: 'First Steps in the Glade',
        description: 'Play your very first expedition in the Chronicles.'
      },
      first_victory: {
        name: 'Dawn of Victory',
        description: 'Complete any stage victoriously.'
      },
      kills_100: {
        name: 'Defender of the Glade',
        description: 'Defeat 100 woodland foes in total.'
      },
      kills_500: {
        name: 'Shadow Vanquisher',
        description: 'Defeat 500 woodland foes in total.'
      },
      kills_2000: {
        name: 'Legend of the Enchanted Woods',
        description: 'Defeat 2,000 woodland foes in total.'
      },
      first_evo: {
        name: 'Awakening a Legend',
        description: 'Forge your very first legendary spell evolution.'
      },
      three_evos: {
        name: 'Evolution Grandmaster',
        description: 'Discover 3 different legendary spell evolutions in total.'
      },
      clear_meadow: {
        name: 'Guardian of the Enchanted Glade',
        description: 'Defeat the final boss of Stage I: Enchanted Glade.'
      },
      clear_autumn: {
        name: 'Lord of Amber Woods',
        description: 'Defeat the final boss of Stage II: Amber Woods.'
      },
      clear_crystal: {
        name: 'Conqueror of Crystal Grotto',
        description: 'Defeat the final boss of Stage III: Crystal Firefly Grotto.'
      },
      clear_frost: {
        name: 'Crown of the Northern Lights',
        description: 'Defeat the Aurora Queen on Stage IV: Starry Moon Peak.'
      },
      survive_15m: {
        name: 'Unbroken Wanderer',
        description: 'Survive at least 15 minutes in a single expedition.'
      },
      dust_1000: {
        name: 'Vault of Stardust',
        description: 'Earn 1,000 Stardust across all expeditions.'
      },
      all_foxes: {
        name: 'Band of the Enchanted Glade',
        description: 'Unlock all 7 woodland animal heroes of the Enchanted Glade.'
      },
      shrine_devotee: {
        name: 'Blessing of the Shrine',
        description: 'Purchase 10 total permanent upgrade levels at the Stardust Shrine.'
      },
      dark_moon_master: {
        name: 'Master of the Dark Moon',
        description: 'Win any stage with at least 3 active Dark Moon modifiers.'
      },
      badger_customer: {
        name: 'Badger Patron',
        description: 'Buy 3 items in total from Old Herbalist Badger\'s traveling stall.'
      },
      daily_glory: {
        name: 'Day of Glory',
        description: 'Complete your first Daily Challenge victoriously.'
      },
      clear_sky_citadel: {
        name: 'Ruler of the Sky Citadel',
        description: 'Defeat the Astral Star Phoenix on Stage V: Sky Citadel of Stars.'
      },
      unlock_all_weapons: {
        name: 'Arsenal of Legend',
        description: 'Unlock all 21 weapons in the Book of Chronicles via challenges.'
      },
      first_synergy: {
        name: 'Elemental Alchemy',
        description: 'Activate your first paired spell Synergy during a run.'
      },
      five_synergies: {
        name: 'Master of Synergies',
        description: 'Discover 5 different spell Synergies in total.'
      },
      ten_evos: {
        name: 'Tome of Evolutions',
        description: 'Discover 10 different legendary spell evolutions in total.'
      },
      boss_rush_first: {
        name: 'Boss Hunter',
        description: 'Win Boss Rush mode by defeating all 6 Bosses.'
      },
      boss_rush_three: {
        name: 'Titan Slayer',
        description: 'Claim 3 victories in Boss Rush mode.'
      },
      pact_taker: {
        name: 'Pact with the Shadows',
        description: 'Seal 3 pacts in total at Pact Altars.'
      },
      shrine_guardian: {
        name: 'Shrine Keeper',
        description: 'Cleanse 5 Runic Shrines across your runs.'
      },
      ult_master: {
        name: 'Master of the Grand Spell',
        description: 'Unleash your Grand Spell 25 times in total.'
      },
      combo_100: {
        name: 'Whirling Combo',
        description: 'Reach a combo streak of at least ×100 in a single run.'
      },
      combo_250: {
        name: 'Unstoppable Fury',
        description: 'Reach a combo streak of at least ×250 in a single run.'
      },
      victory_3_heroes: {
        name: 'Council of Woodland Heroes',
        description: 'Complete a run victoriously with at least 3 different woodland heroes.'
      },
      victory_all_heroes: {
        name: 'Legend of the Seven Heroes',
        description: 'Claim victory with each of the 7 woodland heroes of the Enchanted Glade.'
      },
      endless_voyager: {
        name: 'Beyond the Horizon',
        description: 'Survive at least 5 minutes in Endless Mode after defeating the final boss.'
      },
      dark_moon_max: {
        name: 'Eclipse of the Absolute',
        description: 'Win any stage with all 6 Dark Moon curses active at once.'
      }
    },

    MERCHANT_GREETINGS: [
      '"Welcome, brave traveler! Old Herbalist Badger has fresh herbs gathered at morning dew — browse freely!"',
      '"Take a peek inside my satchel! For a handful of Stardust, I\'ll mend your health and kindle your might!"',
      '"Old Herbalist Badger at your service! I carry rare scrolls, magnets, and even a Cursed Vial..."'
    ],

    MERCHANT_GREETINGS_UI: [
      '"Welcome, brave traveler! Old Herbalist Badger has fresh herbs gathered at morning dew — browse freely!"',
      '"Ah, a fearless guest! Today I brewed elixirs fierce enough to ruffle even the Great Moon Owl\'s feathers!"',
      '"Make yourself cozy by my little lantern! Glade Stardust is best traded for true woodland power."',
      '"Psst... I tucked a few rare treasures beneath my cloak. A special price for a friend of the forest!"'
    ],

    MERCHANT_GREETINGS_BY_HERO: {
      badger: [
        '"Grandson! My, you smell like warm hotcakes! Grandpa saved his very finest herbs and elixirs just for you!"',
        '"Oh, my dear Grandson! Remember Grandma\'s recipe for morning-dew tea? Take whatever catches your eye!"'
      ],
      star: [
        '"Welcome, little Starlight Fox! Fresh morning-dew herbs and starry brews — just the thing before the next wave!"',
        '"Ah, Starlight Fox! That pointed hat is positively gleaming — come browse Old Herbalist Badger\'s stall!"'
      ],
      lynx: [
        '"Hello there, nimble Autumn Lynx! Quiet paws and keen claws — I\'ve got herbal tonics to give you even more spring!"',
        '"That amber scarf suits the autumn woods wonderfully, Lynx! Pick yourself something fine from my satchel."'
      ],
      bear: [
        '"Good day, stout Polar Bear! A warming woodland-berry brew for that frosty coat? Old Herbalist Badger is always glad to help!"',
        '"Welcome, fluffy Polar Bear! With your strength and my elixir, no wave of shadows stands a chance!"'
      ],
      raccoon: [
        '"Oho, a fellow craftsperson! Welcome, Alchemist Raccoon — come see what rare herbs and vials I gathered today!"',
        '"Hey there, Raccoon! Your glowing fire lanterns kept my kettle warm — pick something special from the stall in return!"'
      ],
      hare: [
        '"Well, look who my old eyes spy — swift Lunar Hare! Pause for a heartbeat, I\'ve got treasures fit for your starry cloak!"',
        '"Welcome, sprightly Hare! Those silver crescents are gleaming brightly — pair them with a magic scroll or elixir!"'
      ],
      beaver: [
        '"Welcome, master Engineer Beaver! I heard your mallet tapping all the way down the trail — grab an herbal tonic to keep building!"',
        '"Hello, hardworking Beaver! For a fine engineer like you, Old Herbalist Badger always keeps his best wares aside!"'
      ]
    }
  };

  /* ==========================================================================
     2. STORAGE, DEVICE DETECTION & LOCALE STATE
  ========================================================================== */

  let urlOverride = null;
  let userPref = 'auto';
  let activeLang = 'pl';
  const listeners = new Set();
  const plSnapshots = new WeakMap();

  function normalizeStrictLang(v) {
    if (typeof v !== 'string') return null;
    const s = v.trim().toLowerCase();
    if (s === 'pl' || s === 'en') return s;
    return null;
  }

  function normalizePreference(v) {
    if (typeof v !== 'string') return null;
    const s = v.trim().toLowerCase();
    if (s === 'auto' || s === 'pl' || s === 'en') return s;
    return null;
  }

  function isBrowserEnv() {
    return typeof window !== 'undefined' && typeof window.navigator !== 'undefined';
  }

  function detectDeviceLang(navOverride) {
    let nav = navOverride || null;
    if (!nav) {
      if (!isBrowserEnv()) return 'pl';
      nav = window.navigator;
    }
    if (!nav) return 'pl';

    const candidates = [];
    if (Array.isArray(nav.languages) && nav.languages.length > 0) {
      for (let i = 0; i < nav.languages.length; i++) {
        const tag = nav.languages[i];
        if (typeof tag === 'string' && tag.trim()) {
          candidates.push(tag.trim().toLowerCase());
        }
      }
    }
    if (typeof nav.language === 'string' && nav.language.trim()) {
      candidates.push(nav.language.trim().toLowerCase());
    }
    if (typeof nav.userLanguage === 'string' && nav.userLanguage.trim()) {
      candidates.push(nav.userLanguage.trim().toLowerCase());
    }

    if (candidates.length === 0) return 'pl';
    return candidates[0].startsWith('pl') ? 'pl' : 'en';
  }

  function readUrlLangOverride() {
    try {
      if (typeof window === 'undefined' || !window.location || typeof window.location.search !== 'string') {
        return null;
      }
      const search = window.location.search;
      if (!search) return null;
      if (typeof URLSearchParams === 'function') {
        const params = new URLSearchParams(search);
        return normalizeStrictLang(params.get('lang'));
      }
      const m = /[?&]lang=([^&#]+)/i.exec(search);
      return m ? normalizeStrictLang(decodeURIComponent(m[1])) : null;
    } catch (_) {
      return null;
    }
  }

  function readStorageItem(key) {
    try {
      if (typeof global !== 'undefined' && global.localStorage) {
        return global.localStorage.getItem(key);
      }
    } catch (_) {
      // Blocked storage (private browsing / restricted file:// / Node)
    }
    return null;
  }

  function writeStorageItem(key, value) {
    try {
      if (typeof global !== 'undefined' && global.localStorage) {
        global.localStorage.setItem(key, String(value));
        return true;
      }
    } catch (_) {
      // Ignore storage write errors
    }
    return false;
  }

  function readStoredPreference() {
    const direct = normalizePreference(readStorageItem(STORAGE_KEY));
    if (direct) return direct;

    // Fallback to MetaStore save (.settings.lang) if lisek_lang is absent
    try {
      const rawMeta = readStorageItem(META_STORAGE_KEY);
      if (rawMeta) {
        const parsed = JSON.parse(rawMeta);
        const metaLang = normalizePreference(parsed && parsed.settings && parsed.settings.lang);
        if (metaLang) return metaLang;
      }
    } catch (_) {
      // Corrupted or unreadable MetaStore JSON — fall through to auto
    }
    return 'auto';
  }

  function resolveActiveLang(pref, urlLang) {
    if (urlLang === 'pl' || urlLang === 'en') return urlLang;
    if (pref === 'pl' || pref === 'en') return pref;
    return detectDeviceLang();
  }

  function syncDocumentLang(lang) {
    try {
      if (typeof document !== 'undefined' && document.documentElement) {
        document.documentElement.lang = lang;
        document.documentElement.setAttribute('data-lang', lang);
      }
    } catch (_) {}
  }

  function notifyListeners(nextLang, prevLang, pref) {
    listeners.forEach((fn) => {
      try {
        fn(nextLang, prevLang, pref);
      } catch (_) {}
    });
  }

  /* ==========================================================================
     3. LOSSLESS DATA LOCALE APPLICATION (WeakMap PL SNAPSHOT)
  ========================================================================== */

  const COLLECTION_FIELDS = {
    EDGE_INDICATOR_ICONS: { mode: 'map', fields: ['label'] },
    FOX_SKINS: { mode: 'array', fields: ['name', 'subtitle'] },
    FOXES: {
      mode: 'array',
      fields: ['species', 'archetype', 'name', 'title', 'startWeaponName', 'statChips', 'perkShort', 'perkDesc', 'lore']
    },
    STAGES: { mode: 'array', fields: ['name', 'subtitle', 'description', 'archName', 'phaseLabels'] },
    SESSION_MODES: { mode: 'array', fields: ['name', 'badge', 'description'] },
    WEAPONS: { mode: 'map', fields: ['name', 'shortDesc', 'levelDescs'] },
    WEAPON_UNLOCK_RULES: { mode: 'map', fields: ['requirementText', 'shortReq'] },
    PASSIVES: { mode: 'map', fields: ['name', 'descPerLevel', 'levelDescs'] },
    EVOLUTIONS: { mode: 'map', fields: ['name', 'description'] },
    SYNERGIES: { mode: 'array', fields: ['name', 'shortDesc', 'description'] },
    ENEMIES: { mode: 'map', fields: ['name', 'description'] },
    BOSSES: { mode: 'map', fields: ['name', 'title', 'description'] },
    META_UPGRADES: { mode: 'array', fields: ['name', 'effectPerLevel', 'description'] },
    ULTIMATES: { mode: 'map', fields: ['name', 'shortDesc', 'description'] },
    DARK_MOON_MODS: { mode: 'array', fields: ['name', 'shortEffect', 'description'] },
    MERCHANT_ITEMS: { mode: 'array', fields: ['name', 'shortEffect', 'description'] },
    PACT_OFFERS: { mode: 'array', fields: ['name', 'rewardText', 'costText', 'description'] },
    DAILY_SPECIAL_RULES: { mode: 'array', fields: ['name', 'description'] },
    ACHIEVEMENTS: { mode: 'array', fields: ['name', 'description'] }
  };

  function cloneFieldValue(val) {
    if (Array.isArray(val)) return val.slice();
    return val;
  }

  function snapshotPolishData(D) {
    const snap = {};
    for (const [colName, spec] of Object.entries(COLLECTION_FIELDS)) {
      const col = D[colName];
      if (!col || typeof col !== 'object') continue;
      const colSnap = {};
      if (spec.mode === 'array' && Array.isArray(col)) {
        for (let i = 0; i < col.length; i++) {
          const item = col[i];
          if (!item || typeof item !== 'object' || !item.id) continue;
          const entry = {};
          for (let f = 0; f < spec.fields.length; f++) {
            const field = spec.fields[f];
            if (Object.prototype.hasOwnProperty.call(item, field)) {
              entry[field] = cloneFieldValue(item[field]);
            }
          }
          colSnap[item.id] = entry;
        }
      } else if (spec.mode === 'map') {
        for (const [id, item] of Object.entries(col)) {
          if (!item || typeof item !== 'object') continue;
          const entry = {};
          for (let f = 0; f < spec.fields.length; f++) {
            const field = spec.fields[f];
            if (Object.prototype.hasOwnProperty.call(item, field)) {
              entry[field] = cloneFieldValue(item[field]);
            }
          }
          colSnap[id] = entry;
        }
      }
      snap[colName] = colSnap;
    }
    return snap;
  }

  function applyLocaleToData(D, lang) {
    if (!D || typeof D !== 'object') return false;
    const targetLang = lang === 'en' ? 'en' : 'pl';

    let plSnap = plSnapshots.get(D);
    if (!plSnap) {
      plSnap = snapshotPolishData(D);
      plSnapshots.set(D, plSnap);
    }

    const sourceDict = targetLang === 'en' ? DATA_EN : plSnap;

    for (const [colName, spec] of Object.entries(COLLECTION_FIELDS)) {
      const col = D[colName];
      const colDict = sourceDict[colName];
      const colPl = plSnap[colName];
      if (!col || typeof col !== 'object' || !colDict) continue;

      if (spec.mode === 'array' && Array.isArray(col)) {
        for (let i = 0; i < col.length; i++) {
          const item = col[i];
          if (!item || typeof item !== 'object' || !item.id) continue;
          const tr = colDict[item.id];
          const plFallback = colPl && colPl[item.id];
          if (!tr && !plFallback) continue;
          for (let f = 0; f < spec.fields.length; f++) {
            const field = spec.fields[f];
            if (!Object.prototype.hasOwnProperty.call(item, field)) continue;
            if (tr && Object.prototype.hasOwnProperty.call(tr, field)) {
              item[field] = cloneFieldValue(tr[field]);
            } else if (plFallback && Object.prototype.hasOwnProperty.call(plFallback, field)) {
              item[field] = cloneFieldValue(plFallback[field]);
            }
          }
        }
      } else if (spec.mode === 'map') {
        for (const [id, item] of Object.entries(col)) {
          if (!item || typeof item !== 'object') continue;
          const tr = colDict[id];
          const plFallback = colPl && colPl[id];
          if (!tr && !plFallback) continue;
          for (let f = 0; f < spec.fields.length; f++) {
            const field = spec.fields[f];
            if (!Object.prototype.hasOwnProperty.call(item, field)) continue;
            if (tr && Object.prototype.hasOwnProperty.call(tr, field)) {
              item[field] = cloneFieldValue(tr[field]);
            } else if (plFallback && Object.prototype.hasOwnProperty.call(plFallback, field)) {
              item[field] = cloneFieldValue(plFallback[field]);
            }
          }
        }
      }
    }

    return true;
  }

  /* ==========================================================================
     4. PUBLIC API HELPERS (pick, fmt, formatPlural, setLang, onChange)
  ========================================================================== */

  function getLang() {
    return activeLang;
  }

  function getPreference() {
    return userPref;
  }

  function isEn() {
    return activeLang === 'en';
  }

  function isPl() {
    return activeLang === 'pl';
  }

  function pick(pl, en) {
    if (activeLang === 'en') {
      return en !== undefined && en !== null ? en : pl;
    }
    return pl;
  }

  function interpolate(template, vars) {
    if (typeof template !== 'string' || !vars || typeof vars !== 'object') return template;
    return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key) => {
      if (Object.prototype.hasOwnProperty.call(vars, key) && vars[key] !== undefined && vars[key] !== null) {
        return String(vars[key]);
      }
      return match;
    });
  }

  function fmt(pl, en, vars) {
    return interpolate(pick(pl, en), vars);
  }

  function formatPlural(n, pl1, pl24, pl5, en1, enMany) {
    const num = Number(n) || 0;
    const abs = Math.abs(num);
    const isInt = Math.floor(abs) === abs;
    let form;
    if (activeLang === 'en') {
      form = abs === 1 ? en1 : (enMany !== undefined ? enMany : en1);
    } else if (!isInt) {
      form = pl24;
    } else if (abs === 1) {
      form = pl1;
    } else {
      const mod10 = abs % 10;
      const mod100 = abs % 100;
      form = (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) ? pl24 : pl5;
    }
    if (typeof form === 'string' && form.indexOf('{n}') !== -1) {
      return form.replace(/\{n\}/g, String(num));
    }
    return form;
  }

  function getMerchantGreetings(foxId, forUiFallback) {
    if (activeLang === 'en') {
      if (foxId && DATA_EN.MERCHANT_GREETINGS_BY_HERO[foxId]) {
        return DATA_EN.MERCHANT_GREETINGS_BY_HERO[foxId].slice();
      }
      return (forUiFallback ? DATA_EN.MERCHANT_GREETINGS_UI : DATA_EN.MERCHANT_GREETINGS).slice();
    }
    return null;
  }

  function applyToGlobalData(lang) {
    if (global && global.LisekData) {
      if (typeof global.LisekData.applyLocale === 'function') {
        global.LisekData.applyLocale(lang);
      } else {
        applyLocaleToData(global.LisekData, lang);
      }
    }
  }

  function setLang(langOrAuto, opts) {
    const options = opts && typeof opts === 'object' ? opts : {};
    const pref = normalizePreference(langOrAuto);
    if (!pref) return activeLang;

    const persist = options.persist !== false;
    const notify = options.notify !== false;
    const applyData = options.applyData !== false;
    const syncMeta = options.syncMeta !== false;

    const prevLang = activeLang;
    const prevPref = userPref;

    if (!options.keepUrlOverride) {
      urlOverride = null;
    }

    userPref = pref;
    activeLang = resolveActiveLang(userPref, urlOverride);

    if (persist) {
      writeStorageItem(STORAGE_KEY, userPref);
      if (
        syncMeta &&
        isBrowserEnv() &&
        global &&
        global.LisekData &&
        global.LisekData.MetaStore &&
        typeof global.LisekData.MetaStore.updateSettings === 'function'
      ) {
        try {
          const curSettings = global.LisekData.MetaStore.getState && global.LisekData.MetaStore.getState().settings;
          if (!curSettings || curSettings.lang !== userPref) {
            global.LisekData.MetaStore.updateSettings({ lang: userPref });
          }
        } catch (_) {}
      }
    }

    syncDocumentLang(activeLang);
    if (applyData) {
      applyToGlobalData(activeLang);
    }

    if (notify && (activeLang !== prevLang || userPref !== prevPref || options.forceNotify)) {
      notifyListeners(activeLang, prevLang, userPref);
    }

    return activeLang;
  }

  function onChange(fn) {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }

  function refreshFromEnvironment() {
    urlOverride = readUrlLangOverride();
    userPref = readStoredPreference();
    activeLang = resolveActiveLang(userPref, urlOverride);
    syncDocumentLang(activeLang);
    return activeLang;
  }

  // Initial resolution (in Node without window.navigator: defaults to 'pl')
  refreshFromEnvironment();

  // Live cross-tab sync between Game and Wiki via storage event
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('storage', (e) => {
      if (!e) return;
      const isLangKey = e.key === STORAGE_KEY || e.key === null;
      const isMetaFallback = e.key === META_STORAGE_KEY && !normalizePreference(readStorageItem(STORAGE_KEY));
      if (!isLangKey && !isMetaFallback) return;

      const prevLang = activeLang;
      const prevPref = userPref;
      urlOverride = null;
      userPref = readStoredPreference();
      activeLang = resolveActiveLang(userPref, null);
      syncDocumentLang(activeLang);
      applyToGlobalData(activeLang);
      if (activeLang !== prevLang || userPref !== prevPref) {
        notifyListeners(activeLang, prevLang, userPref);
      }
    });
  }

  const LisekI18n = {
    STORAGE_KEY,
    META_STORAGE_KEY,
    SUPPORTED_LANGS,
    DATA_EN,
    detectDeviceLang,
    getPreference,
    getLang,
    isEn,
    isPl,
    setLang,
    onChange,
    pick,
    fmt,
    interpolate,
    formatPlural,
    applyLocaleToData,
    getMerchantGreetings,
    refreshFromEnvironment
  };

  if (global) {
    global.LisekI18n = LisekI18n;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = LisekI18n;
  }

  // If LisekData was already loaded before LisekI18n, apply active locale immediately
  if (activeLang === 'en') {
    applyToGlobalData(activeLang);
  }
})(typeof window !== 'undefined' ? window : globalThis);
