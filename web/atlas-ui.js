import * as D from "./data.js";
import * as E from "./engine.js";
import * as W from "./world.js";
import { icon } from "./icons.js";
import * as Hx from "./hexcrawl.js";

const terrain = {
  plains:   ["#385646", "M-8 3q4-5 9-2t8-2M-6 6q4-3 10-1"],
  forest:   ["#1f4840", "M-9 5l4-9 4 9zM-2 5l5-13 6 13zM3 5v3M-5 5v2"],
  wetlands: ["#285454", "M-9 6q4-2 9 0t9 0M-3 5V-7m-1 0v4h2v-4zM3 6V-4m-1 0v4h2v-4zM-3 5l-5-6M3 5l5-6"],
  peaks:    ["#465062", "M-10 6l7-13 7 13zM0-2l3-4 7 12H4M-6-2l3 1 2-2"],
  badlands: ["#653e39", "M-10 5l4-9 5-1 3 10zM2 5l3-7h2l3 7z"],
  island:   ["#2b5a6b", "M-10 5q10-12 20 0zM-12 7q6-2 12 0t12 0"],
};
const climates = { temperate: "#4d6a45", monsoon: "#2f6b5c", arid: "#7a5a33", alpine: "#5d6f86", coastal: "#2f5a78" };
const LAYERS = ["Terrain", "Dominions", "Spirit veins", "Provinces", "Climate"];
const veins = ["#303842","#2c5058","#326a61","#488769","#a78349"];
const corners = "0,-26 22.5,-13 22.5,13 0,26 -22.5,13 -22.5,-13 0,-26";
const center = l => [45*(l.q + l.r/2), 39*l.r];
const svgNS = "http://www.w3.org/2000/svg";
const element = (tag, cls, text) => {
  const node = document.createElement(tag);
  node.className = cls;
  if (text != null) node.textContent = text;
  return node;
};
const button = (text, action) => {
  const b = element("button","atlas-btn",text);
  b.type = "button"; b.onclick = action;
  return b;
};
function jurisdiction(c,l) {
  const f = c.world.atlas.factions[l.domain];
  return l.independent ? f.name : f.key === "throne" ? E.imperialDynastyName(c) : f.name;
}
// Phase 2 geography for one tile, as short readable lines.
export function geographyLines(c, l) {
  const a = c.world?.atlas || {};
  const province = l.provinceId != null ? a.provinces?.[l.provinceId] : null;
  const isle = l.island ? a.islands?.find(i => i.id === l.island) : null;
  const civ = l.overseasCiv ? a.factions?.[l.overseasCiv] : null;
  const find = (list, id) => (list || []).find(x => x.id === id);
  const lines = [];
  const where = [l.regionName, province?.name, isle ? "Isle of " + isle.name : ""].filter(Boolean);
  if (where.length) lines.push(where.join(" · "));
  if (l.climate) lines.push(l.climate[0].toUpperCase() + l.climate.slice(1) + " climate · rainfall " + (l.rainfall ?? "?") + "/100");
  const line = find(a.veinNetwork, l.veinLineId);
  if (l.veinElement) lines.push("Vein " + W.veinGradeOf(l) + "/5 · " + l.veinElement + (line ? " (" + line.element + " vein line)" : "") +
    (l.veinDepletion ? " · drawn down " + Math.round(l.veinDepletion) + "%" : ""));
  const range = find(a.mountainRanges, l.rangeId), valley = find(a.valleys, l.valleyId);
  if (range || valley) lines.push([range?.name, valley?.name].filter(Boolean).join(" · "));
  const zone = find(a.forbiddenZones, l.forbiddenZone), blessed = find(a.blessedLands, l.blessedLand), realm = find(a.secretRealms, l.secretRealm);
  if (zone) lines.push("Forbidden: " + zone.name + " — " + zone.blurb);
  if (blessed) lines.push("Blessed land: " + blessed.name + " " + blessed.cn);
  if (realm) lines.push("Secret realm: " + realm.name + " " + realm.cn);
  if (civ) lines.push(civ.name + " — " + civ.ethos);
  const roads = l.roadLinks?.length || 0, water = l.waterwayLinks?.length || 0;
  if (roads || water) lines.push([roads ? roads + " road" + (roads === 1 ? "" : "s") : "", water ? water + " waterway" + (water === 1 ? "" : "s") : ""].filter(Boolean).join(" · ") +
    (l.tradeRoutes?.length ? " · trade corridor" : ""));
  if (l.population) lines.push("Population " + l.population.mortal.toLocaleString("en-US") + " mortals · " + l.population.cultivator.toLocaleString("en-US") +
    " cultivators · development " + (l.development ?? "?") + " · prosperity " + (l.prosperity ?? "?"));
  if (l.districts?.length) lines.push("Districts: " + l.districts.map(d => d.name).join(", "));
  return lines;
}

// Phase 6: fog of war for one tile, as a short label ("" when charted).
export function fogLabel(c, l) {
  return Hx.isExplored(c, l.id) ? "" : "Uncharted — buy a map, follow a rumor or travel nearby to chart it";
}

export function locationOrigin(c,l) {
  const holder = l.controlSect === "own" ? c.ownSect?.name || "Your sect" : c.world.atlas.factions[l.controlSect]?.name;
  const control = holder && l.controlSect !== l.domain ? "Held by " + holder : "";
  return [jurisdiction(c,l), control, l.independent ? "Independent" : "Imperial lands", l.terrain, l.river ? "river" : ""].filter(Boolean).join(" · ");
}

// A single SVG with a scrollable viewport keeps the tile targets aligned at
// every zoom level. The list below the map is also keyboard searchable.
export function drawAtlas(c, body, nodes, marks, openPlace, openHistory) {
  const { locations, atlas } = c.world;
  Hx.ensureExploration(c);
  const radius = atlas.radius;
  const toolbar = element("div","atlas-tools"), viewport = element("div","atlas-viewport");
  const select = element("select","cr-select");
  select.setAttribute("aria-label","Map layer");
  for (const name of LAYERS) select.add(new Option(name,name));
  const svg = document.createElementNS(svgNS,"svg");
  // Overseas isles lie beyond the mainland rim, so frame every tile.
  const reach = Math.max(radius, ...locations.map(l => Math.max(Math.abs(l.q), Math.abs(l.r), Math.abs(l.q + l.r))));
  const w = 90*reach+62, h = 78*reach+66;
  svg.setAttribute("viewBox",[-w/2,-h/2,w,h].join(" "));
  svg.setAttribute("aria-label","Hex map of the continent");
  const preview = element("div","atlas-preview"), legend = element("div","atlas-legend");
  let selected = W.locById(c,c.journeyTo) || W.currentLoc(c), zoom = 1;
  function resize(factor) {
    if (!viewport.isConnected) return;
    zoom = Math.max(Math.min(viewport.clientWidth/w,viewport.clientHeight/h), Math.min(1.7,factor));
    svg.style.width = w*zoom + "px"; svg.style.height = h*zoom + "px";
    const [x,y] = center(selected);
    viewport.scrollLeft = (w/2+x)*zoom - viewport.clientWidth/2;
    viewport.scrollTop = (h/2+y)*zoom - viewport.clientHeight/2;
  }
  const home = button("Here", () => { inspect(W.currentLoc(c)); resize(1); });
  // Phase 6: route mode for the preview (and the journey that follows) and a fog toggle.
  const modeSelect = element("select","cr-select");
  modeSelect.setAttribute("aria-label","Travel mode");
  for (const mode of ["auto", ...Hx.TRAVEL_MODES]) modeSelect.add(new Option(Hx.MODE_LABELS[mode], mode));
  modeSelect.value = Hx.travelMode(c);
  modeSelect.onchange = () => { Hx.setTravelMode(c, modeSelect.value); inspect(selected); };
  let fogOn = true;
  const fog = button("Fog", () => {
    fogOn = !fogOn;
    for (const veil of svg.querySelectorAll(".atlas-fog-veil")) veil.style.display = fogOn ? "" : "none";
    fog.setAttribute("aria-pressed", String(fogOn));
  });
  fog.setAttribute("aria-pressed","true");
  toolbar.append(select,modeSelect,button("−",()=>resize(zoom/1.4)),button("+",()=>resize(zoom*1.4)),button("Fit",()=>resize(0)),home,fog);
  viewport.append(svg);
  body.append(toolbar,viewport,preview,legend,button("Dynasties & factions  ›",()=>openHistory()));
  const tiles = [], rivers = [];
  for (const l of locations) {
    const [x,y] = center(l);
    const mark = marks.get(l.id);
    const symbol = l.id === c.location ? "★" : l.isCapital ? "帝" : l.relic && !l.relic.foundBy ? "封" :
      l.secretRealm ? "秘" : l.blessedLand ? "福" : null;
    const faction = atlas.factions[l.seatOf];
    const glyph = faction?.surname ? "crown" : faction?.kind === "Lesser sect" ? "sect" :
      faction?.kind === "Independent" ? "people" : W.typeOf(l).icon;
    const drawing = symbol ? '<text class="atlas-symbol" y="6">'+symbol+'</text>' :
      l.backcountry ? '<path d="'+(terrain[l.terrain] || terrain.plains)[1]+'" stroke="currentColor" fill="none"/>' :
      '<g transform="translate(-9,-9)">'+icon(glyph,{size:18})+'</g>';
    const fogged = !Hx.isExplored(c, l.id);
    tiles.push(`<g class="atlas-tile${fogged ? " atlas-fog" : ""}" data-site="${l.id}" transform="translate(${x} ${y})" role="button" tabindex="0">
      <polygon points="${corners}"/>${drawing}${l.forbiddenZone ? '<polygon points="'+corners+'" fill="none" stroke="#a33" stroke-dasharray="4 3"/>' : ""}
      <text class="vein-grade" y="6">${l.vein}</text>
      ${fogged ? '<polygon class="atlas-fog-veil" points="'+corners+'" fill="#0b0d12" opacity="0.6" pointer-events="none"/><text class="atlas-fog-mark" y="-10" fill="#8a8f9c" pointer-events="none">?</text>' : ""}
      ${mark ? '<text class="atlas-mark" x="12" y="-8">'+mark+'</text>' : ""}</g>`);
    if (l.river) for (const i of l.links) {
      const n = locations[i];
      if (i > l.id && n.river && W.hexDistance(l,n) === 1)
        rivers.push(`<path d="M${x} ${y+9}L${center(n)[0]} ${center(n)[1]+9}"/>`);
    }
  }
  const roads = [], seaLanes = [];
  const segment = (x, y) => { const [ax,ay] = center(locations[x]), [bx,by] = center(locations[y]); return `<path d="M${ax} ${ay}L${bx} ${by}"/>`; };
  for (const [x,y] of atlas.routes?.roads || []) roads.push(segment(x,y));
  for (const lane of atlas.routes?.seaRoutes || []) seaLanes.push(segment(lane.from,lane.to));
  svg.innerHTML = tiles.join("")+'<g class="atlas-rivers">'+rivers.join("")+'</g>'+
    '<g class="atlas-roads" stroke="#c8a96a" stroke-width="2" stroke-dasharray="5 4" opacity="0.55" fill="none">'+roads.join("")+'</g>'+
    '<g class="atlas-sea-lanes" stroke="#7fb4d6" stroke-width="2.5" stroke-dasharray="2 5" opacity="0.8" fill="none">'+seaLanes.join("")+'</g>'+
    '<polyline class="atlas-route"/>';
  const path = svg.lastElementChild;
  for (const g of svg.querySelectorAll(".atlas-tile")) {
    const id = Number(g.dataset.site), loc = locations[id];
    nodes.set(id,g);
    g.setAttribute("aria-label",loc.name+" · "+W.typeOf(loc).label+(Hx.isExplored(c,id) ? "" : " · uncharted"));
    g.onclick = () => { if (selected.id === id) openPlace(id); else inspect(loc); };
    g.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); g.onclick(); } };
  }
  function inspect(site) {
    nodes.get(selected.id)?.classList.remove("chosen");
    selected = site;
    nodes.get(site.id).classList.add("chosen");
    const plan = Hx.planRoute(c,c.location,site.id,{ mode: Hx.travelMode(c) });
    const route = plan?.path || W.path(c,c.location,site.id) || [site.id];
    path.setAttribute("points", route.map(id => center(locations[id]).join(",")).join(" "));
    path.style.stroke = (!plan || plan.danger < 25 ? "#9fd29a" : plan.danger < 45 ? "#e2c46b" : plan.danger < 70 ? "#e0894f" : "#d85050");
    const info = element("div","atlas-info");
    const hops = route.length-1, cost = plan ? plan.deeds : Math.ceil(hops/E.hopsPerDeed(c));
    info.append(element("strong","",site.name),element("span","",locationOrigin(c,site)),
      element("span","", (hops ? hops+" steps · "+cost+" deed"+(cost===1?"":"s") : "You are here") + " · Vein "+site.vein+"/5"));
    const fogText = fogLabel(c,site);
    if (fogText) info.append(element("span","atlas-geo atlas-fog-note",fogText));
    if (hops) for (const line of Hx.routeSummaryLines(c,plan)) info.append(element("span","atlas-geo atlas-route-note",line));
    // Uncharted hexes keep their geography to themselves.
    if (!fogText) for (const line of geographyLines(c,site)) info.append(element("span","atlas-geo",line));
    preview.replaceChildren(info,button("Inspect ›",()=>openPlace(site.id)));
  }
  select.onchange = () => {
    const mode = select.selectedIndex;
    svg.classList.toggle("atlas-veins",mode === 2);
    for (const loc of locations) {
      const tile = nodes.get(loc.id);
      const key = loc.controlSect || loc.domain;
      const color = loc.independent ? "#5f4548" : key === "throne" ? "#907037" :
        "hsl("+E.hashStr(key)%360+" 33% 32%)";
      const province = loc.isIsland ? "#2b5a6b" : loc.provinceId === 0 ? "#907037" : "hsl("+((loc.provinceId||0)*41)%360+" 30% 34%)";
      const base = terrain[loc.terrain] || terrain.plains;
      tile.firstElementChild.setAttribute("fill", [base[0],color,veins[W.veinGradeOf(loc)-1],province,climates[loc.climate] || base[0]][mode]);
    }
    legend.textContent = ["★ You   ·   帝 Capital   ·   封 Sealed ruin   ·   秘 Secret realm   ·   福 Blessed land   ·   ! Danger   ·   ✦ Event   ·   Crowns mark noble seats. Reeds mark wetlands. Blue lines trace rivers, dashed gold lines roads, dotted blue lines sea lanes to the isles. Red dashes ring forbidden wilderness. Dark veils marked ? are uncharted hexes (" + Hx.explorationStats(c).known + "/" + locations.length + " charted). The route line turns from green to red as danger rises.",
      "Gold marks the crown lands. Red marks independent territory. Other colors show sects and local domains.",
      "Veins run from 1 to 5. Gold marks the richest cultivation sites. Inspect a tile for its element and how far it has been drawn down.",
      (atlas.provinces || []).filter(p => p.tiles).map(p => p.name).join(" · ") + (atlas.islands?.length ? " · Teal: overseas isles" : ""),
      "Green: temperate · Deep green: monsoon · Ochre: arid · Slate: alpine · Blue: coastal."][mode];
  };
  select.onchange();
  inspect(selected);
  requestAnimationFrame(() => resize(1));
}
