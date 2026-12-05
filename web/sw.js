/* The Nine Heavens -- service worker for offline, installable play. */
const CACHE = "nineheavens-v73";
const ASSETS = [
  "./",
  "./index.html",
  "./style.css",
  "./ui.js",
  "./assets.js",
  "./icons.js",
  "./world.js",
  "./engine.js",
  "./data.js",
  "./events.js",
  "./life.js",
  "./combat.js",
  "./gridcombat.js",
  "./meta.js",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-512-maskable.png",
  "./icons/icon-180.png",
  "./assets/scenes/birth.jpg",
  "./assets/scenes/tribulation.jpg",
  "./assets/scenes/ascend.jpg",
  "./assets/scenes/death.jpg",
  "./assets/fonts/cinzel-600.woff2",
  "./assets/fonts/cormorant-500.woff2",
  "./assets/fonts/cormorant-600.woff2",
  "./assets/fonts/mashanzheng-brush.woff2",
  "./assets/fonts/cinzel-decorative-700.woff2",
  "./assets/items/boots_cloud.webp",
  "./assets/items/headpiece_crown.webp",
  "./assets/items/herb_spirit.webp",
  "./assets/items/manual_scroll.webp",
  "./assets/items/pill_breakthrough.webp",
  "./assets/items/pill_heal.webp",
  "./assets/items/pill_qi.webp",
  "./assets/items/ring_jade.webp",
  "./assets/items/robe_armor.webp",
  "./assets/items/robe_silk.webp",
  "./assets/items/stone_spirit.webp",
  "./assets/items/talisman_charm.webp",
  "./assets/items/treasure_gourd.webp",
  "./assets/items/treasure_mirror.webp",
  "./assets/items/treasure_pagoda.webp",
  "./assets/items/weapon_demonic.webp",
  "./assets/items/weapon_heavy.webp",
  "./assets/items/weapon_sword.webp",
  "./assets/portraits/child_f.webp",
  "./assets/portraits/child_m.webp",
  "./assets/portraits/companion_f.webp",
  "./assets/portraits/companion_m.webp",
  "./assets/portraits/cultivator_f.webp",
  "./assets/portraits/cultivator_m.webp",
  "./assets/portraits/demon_f.webp",
  "./assets/portraits/demon_m.webp",
  "./assets/portraits/elder_f.webp",
  "./assets/portraits/elder_m.webp",
  "./assets/portraits/sectmaster_f.webp",
  "./assets/portraits/sectmaster_m.webp",
  "./assets/portraits/sword_f.webp",
  "./assets/portraits/sword_m.webp",
  "./assets/portraits/youth_f.webp",
  "./assets/portraits/youth_m.webp",
  "./assets/techniques/tech_beast.webp",
  "./assets/techniques/tech_dark.webp",
  "./assets/techniques/tech_earth.webp",
  "./assets/techniques/tech_fire.webp",
  "./assets/techniques/tech_guard.webp",
  "./assets/techniques/tech_ice.webp",
  "./assets/techniques/tech_light.webp",
  "./assets/techniques/tech_lightning.webp",
  "./assets/techniques/tech_moon.webp",
  "./assets/techniques/tech_movement.webp",
  "./assets/techniques/tech_sabre.webp",
  "./assets/techniques/tech_strike.webp",
  "./assets/techniques/tech_sword.webp",
  "./assets/techniques/tech_void.webp",
  "./assets/techniques/tech_water.webp",
  "./assets/techniques/tech_wood.webp",
  "./assets/events/ev_ambush.webp",
  "./assets/events/ev_auction.webp",
  "./assets/events/ev_awakening.webp",
  "./assets/events/ev_bottleneck.webp",
  "./assets/events/ev_calamity.webp",
  "./assets/events/ev_childhood.webp",
  "./assets/events/ev_duel.webp",
  "./assets/events/ev_epiphany.webp",
  "./assets/events/ev_festival.webp",
  "./assets/events/ev_heart_demon.webp",
  "./assets/events/ev_illness.webp",
  "./assets/events/ev_marriage.webp",
  "./assets/events/ev_romance.webp",
  "./assets/events/ev_ruin.webp",
  "./assets/events/ev_sect_hall.webp",
  "./assets/events/ev_sect_war.webp",
  "./assets/events/ev_spirit_spring.webp",
  "./assets/events/ev_twilight.webp",
  "./assets/events/ev_wandering_sage.webp",
  "./assets/events/ev_wild_beast.webp",
  "./assets/events/saga_alchemy.webp",
  "./assets/events/saga_ancientclan.webp",
  "./assets/events/saga_auctionhouse.webp",
  "./assets/events/saga_beastking.webp",
  "./assets/events/saga_bloodline.webp",
  "./assets/events/saga_convergence.webp",
  "./assets/events/saga_demonpath.webp",
  "./assets/events/saga_foundling.webp",
  "./assets/events/saga_heavenlytrial.webp",
  "./assets/events/saga_plague.webp",
  "./assets/events/saga_rebornbond.webp",
  "./assets/events/saga_schism.webp",
  "./assets/events/saga_sealedwill.webp",
  "./assets/events/saga_severing.webp",
  "./assets/events/saga_soulpoison.webp",
  "./assets/events/saga_swordtomb.webp",
  "./assets/events/saga_tragedy.webp",
  "./assets/events/saga_tutelage.webp",
  "./assets/deeds/deed_alchemy.webp",
  "./assets/deeds/deed_arena.webp",
  "./assets/deeds/deed_boss_fight.webp",
  "./assets/deeds/deed_call_to_arms.webp",
  "./assets/deeds/deed_comprehend_dao.webp",
  "./assets/deeds/deed_courtship.webp",
  "./assets/deeds/deed_cultivate.webp",
  "./assets/deeds/deed_defend_sect.webp",
  "./assets/deeds/deed_drill_art.webp",
  "./assets/deeds/deed_dual_cultivate.webp",
  "./assets/deeds/deed_feud_duel.webp",
  "./assets/deeds/deed_footwork.webp",
  "./assets/deeds/deed_forge_art.webp",
  "./assets/deeds/deed_hunt_beast.webp",
  "./assets/deeds/deed_mingle.webp",
  "./assets/deeds/deed_nemesis.webp",
  "./assets/deeds/deed_odd_jobs.webp",
  "./assets/deeds/deed_qi_pill.webp",
  "./assets/deeds/deed_rankboard.webp",
  "./assets/deeds/deed_refine_presence.webp",
  "./assets/deeds/deed_rest.webp",
  "./assets/deeds/deed_seclusion.webp",
  "./assets/deeds/deed_secret_realm.webp",
  "./assets/deeds/deed_sect_mission.webp",
  "./assets/deeds/deed_sect_recruit.webp",
  "./assets/deeds/deed_sect_war.webp",
  "./assets/deeds/deed_skirmish.webp",
  "./assets/deeds/deed_slay_demon.webp",
  "./assets/deeds/deed_social_bond.webp",
  "./assets/deeds/deed_still_heart.webp",
  "./assets/deeds/deed_study_scriptures.webp",
  "./assets/deeds/deed_take_disciple.webp",
  "./assets/deeds/deed_talisman.webp",
  "./assets/deeds/deed_teach_art.webp",
  "./assets/deeds/deed_temper_body.webp",
  "./assets/deeds/deed_temper_soul.webp",
  "./assets/deeds/deed_tournament.webp",
  "./assets/deeds/deed_train_body.webp",
  "./assets/deeds/deed_travel.webp",
  "./assets/deeds/deed_wander.webp",
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Keep the application shell current and serve illustrated assets from cache.
self.addEventListener("fetch", e => {
  const request = e.request, url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  const fresh = request.mode === "navigate" || /\.(js|html|css)$/.test(url.pathname);
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (!fresh) {
      const cached = await cache.match(request);
      if (cached) return cached;
    }
    try {
      const response = await fetch(request);
      if (response.ok && response.type === "basic") {
        await cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    } catch {
      return (await cache.match(request)) || Response.error();
    }
  })());
});
