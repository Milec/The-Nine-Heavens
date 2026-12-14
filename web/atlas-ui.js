import * as D from "./data.js";
import * as E from "./engine.js";
import * as W from "./world.js";
import { icon } from "./icons.js";

const terrain = {
  plains:   ["#385646", "M-8 3q4-5 9-2t8-2M-6 6q4-3 10-1"],
  forest:   ["#1f4840", "M-9 5l4-9 4 9zM-2 5l5-13 6 13zM3 5v3M-5 5v2"],
  wetlands: ["#285454", "M-9 6q4-2 9 0t9 0M-3 5V-7m-1 0v4h2v-4zM3 6V-4m-1 0v4h2v-4zM-3 5l-5-6M3 5l5-6"],
  peaks:    ["#465062", "M-10 6l7-13 7 13zM0-2l3-4 7 12H4M-6-2l3 1 2-2"],
  badlands: ["#653e39", "M-10 5l4-9 5-1 3 10zM2 5l3-7h2l3 7z"],
};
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
export function locationOrigin(c,l) {
  const holder = l.controlSect === "own" ? c.ownSect?.name || "Your sect" : c.world.atlas.factions[l.controlSect]?.name;
  const control = holder && l.controlSect !== l.domain ? "Held by " + holder : "";
  return [jurisdiction(c,l), control, l.independent ? "Independent" : "Imperial lands", l.terrain, l.river ? "river" : ""].filter(Boolean).join(" · ");
}

// A single SVG with a scrollable viewport keeps the tile targets aligned at
// every zoom level. The list below the map is also keyboard searchable.
export function drawAtlas(c, body, nodes, marks, openPlace, openHistory) {
  const { locations, atlas } = c.world;
  const radius = atlas.radius;
  const toolbar = element("div","atlas-tools"), viewport = element("div","atlas-viewport");
  const select = element("select","cr-select");
  select.setAttribute("aria-label","Map layer");
  for (const name of ["Terrain","Dominions","Spirit veins"]) select.add(new Option(name,name));
  const svg = document.createElementNS(svgNS,"svg");
  const w = 90*radius+62, h = 78*radius+66;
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
  toolbar.append(select,button("−",()=>resize(zoom/1.4)),button("+",()=>resize(zoom*1.4)),button("Fit",()=>resize(0)),home);
  viewport.append(svg);
  body.append(toolbar,viewport,preview,legend,button("Dynasties & factions  ›",()=>openHistory()));
  const tiles = [], rivers = [];
  for (const l of locations) {
    const [x,y] = center(l);
    const mark = marks.get(l.id);
    const symbol = l.id === c.location ? "★" : l.isCapital ? "帝" : l.relic && !l.relic.foundBy ? "封" : null;
    const faction = atlas.factions[l.seatOf];
    const glyph = faction?.surname ? "crown" : faction?.kind === "Lesser sect" ? "sect" :
      faction?.kind === "Independent" ? "people" : W.typeOf(l).icon;
    const drawing = symbol ? '<text class="atlas-symbol" y="6">'+symbol+'</text>' :
      l.backcountry ? '<path d="'+terrain[l.terrain][1]+'" stroke="currentColor" fill="none"/>' :
      '<g transform="translate(-9,-9)">'+icon(glyph,{size:18})+'</g>';
    tiles.push(`<g class="atlas-tile" data-site="${l.id}" transform="translate(${x} ${y})" role="button" tabindex="0">
      <polygon points="${corners}"/>${drawing}
      <text class="vein-grade" y="6">${l.vein}</text>
      ${mark ? '<text class="atlas-mark" x="12" y="-8">'+mark+'</text>' : ""}</g>`);
    if (l.river) for (const i of l.links) {
      const n = locations[i];
      if (i > l.id && n.river && W.hexDistance(l,n) === 1)
        rivers.push(`<path d="M${x} ${y+9}L${center(n)[0]} ${center(n)[1]+9}"/>`);
    }
  }
  svg.innerHTML = tiles.join("")+'<g class="atlas-rivers">'+rivers.join("")+'</g><polyline class="atlas-route"/>';
  const path = svg.lastElementChild;
  for (const g of svg.querySelectorAll(".atlas-tile")) {
    const id = Number(g.dataset.site), loc = locations[id];
    nodes.set(id,g);
    g.setAttribute("aria-label",loc.name+" · "+W.typeOf(loc).label);
    g.onclick = () => { if (selected.id === id) openPlace(id); else inspect(loc); };
    g.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); g.onclick(); } };
  }
  function inspect(site) {
    nodes.get(selected.id)?.classList.remove("chosen");
    selected = site;
    nodes.get(site.id).classList.add("chosen");
    const route = W.path(c,c.location,site.id);
    path.setAttribute("points", route.map(id => center(locations[id]).join(",")).join(" "));
    const info = element("div","atlas-info");
    const hops = route.length-1, cost = Math.ceil(hops/E.hopsPerDeed(c));
    info.append(element("strong","",site.name),element("span","",locationOrigin(c,site)),
      element("span","", (hops ? hops+" steps · "+cost+" deed"+(cost===1?"":"s") : "You are here") + " · Vein "+site.vein+"/5"));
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
      tile.firstElementChild.setAttribute("fill", [terrain[loc.terrain][0],color,veins[loc.vein-1]][mode]);
    }
    legend.textContent = ["★ You   ·   帝 Capital   ·   封 Sealed ruin   ·   ! Danger   ·   ✦ Event   ·   Crowns mark noble seats. Reeds mark wetlands. Blue lines trace rivers.",
      "Gold marks the crown lands. Red marks independent territory. Other colors show sects and local domains.",
      "Veins run from 1 to 5. Gold marks the richest cultivation sites."][mode];
  };
  select.onchange();
  inspect(selected);
  requestAnimationFrame(() => resize(1));
}
