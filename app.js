{
const { racine, personnes: P, familles: F } = window.ARBRE;
const BRANCHES = { vialletelle: "Vialletelle", dupuy: "Dupuy", buntschu: "Buntschu", proner: "Proner" };
const $ = id => document.getElementById(id);
// Toujours du texte, jamais du HTML : les notes viennent du GEDCOM
const el = (tag, props = {}, ...enfants) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...enfants.filter(x => x != null));
  return e;
};

/* ---------- Relations ---------- */
const familleDe = {}, unions = {};
for (const [id, f] of Object.entries(F)) {
  for (const c of f.enfants || []) familleDe[c] = id;
  for (const p of [f.pere, f.mere]) if (p) (unions[p] ||= []).push(id);
}
const parents = id => { const f = F[familleDe[id]]; return f ? [f.pere, f.mere].filter(Boolean) : []; };
const fratrie = id => (F[familleDe[id]]?.enfants || []).filter(c => c !== id);
const conjoints = id => (unions[id] || []).flatMap(u => [F[u].pere, F[u].mere]).filter(p => p && p !== id);
const enfants = id => (unions[id] || []).flatMap(u => F[u].enfants || []);
const parNaissance = (a, b) => (P[a].naissance?.annee || 9999) - (P[b].naissance?.annee || 9999);

const prenom = p => p.usuel || p.prenom || "Prénom inconnu";
const nomComplet = p => p.vivant ? "Personne vivante" : `${prenom(p)} ${p.nom}`;
const e = p => p.sexe === "F" ? "e" : "";
function dates(p) {
  const n = p.naissance?.annee, d = p.deces?.annee;
  if (n && d) return `${n} – ${d}`;
  if (n) return `né${e(p)} ${/^vers/.test(p.naissance.date) ? "vers" : "en"} ${n}`;
  if (d) return `mort${e(p)} en ${d}`;
  return p.naissance?.lieu || "Dates inconnues";
}

function carte(id) {
  const p = P[id];
  const b = el("button", { className: "carte", type: "button" });
  b.dataset.id = id;
  if (p.vivant) {
    b.classList.add("vivant");
    b.append(el("span", { className: "nom", textContent: "Personne vivante" }), el("span", { className: "dates", textContent: "Fiche masquée" }));
  } else {
    if (p.branche) b.classList.add("b-" + p.branche);
    if (!p.sosa) b.classList.add("allie");
    b.append(el("span", { textContent: prenom(p) }), el("span", { className: "nom", textContent: p.nom }), el("span", { className: "dates", textContent: dates(p) }));
  }
  b.onclick = () => { location.hash === "#" + id ? ouvrir(id) : location.hash = id; };
  return b;
}

/* ---------- Mise en page : une colonne par génération, les ancêtres à droite ---------- */
const L = 196, H = 70, COL = 262, PAS = H + 12, MARGE = 24;
const pos = {}, bas = {};
const libre = g => bas[g] ?? 0;
function poser(id, g, y) { pos[id] = { g, y }; bas[g] = Math.max(libre(g), y + PAS); }

// Place la personne et ses ascendants ; renvoie tous les identifiants posés
function placer(id, g) {
  const [a, b] = parents(id);
  const poses = [];
  if (a) poses.push(...placer(a, g + 1));
  if (b) poses.push(...placer(b, g + 1));

  // Le bloc : la fratrie et les conjoints des frères et sœurs. La personne reste du côté de son conjoint.
  const autres = fratrie(id).sort(parNaissance).flatMap(s => [s, ...conjoints(s).filter(c => !familleDe[c])]);
  const bloc = id === racine ? [id, ...autres] : P[id].sexe === "M" ? [...autres, id] : [id, ...autres];
  const centre = a ? (pos[a].y + pos[b || a].y) / 2 : libre(g);
  const voulu = centre - (a ? (bloc.length - 1) * PAS / 2 : 0);
  const y = Math.max(voulu, libre(g));
  if (y > voulu) for (const x of poses) poser(x, pos[x].g, pos[x].y + y - voulu);
  bloc.forEach((x, i) => poser(x, g, y + i * PAS));

  // Descendants des frères et sœurs (une génération)
  const neveux = [];
  for (const s of bloc) if (s !== id) {
    const ns = enfants(s).filter(n => !pos[n]).sort(parNaissance);
    const y0 = Math.max(pos[s].y - (ns.length - 1) * PAS / 2, libre(g - 1));
    ns.forEach((n, i) => poser(n, g - 1, y0 + i * PAS));
    neveux.push(...ns);
  }
  return [...poses, ...bloc, ...neveux];
}
placer(racine, 0);

const minY = Math.min(...Object.values(pos).map(p => p.y));
const X = id => MARGE + pos[id].g * COL, Y = id => MARGE + pos[id].y - minY;
const large = Math.max(...Object.keys(pos).map(X)) + L + MARGE;
const haut = Math.max(...Object.keys(pos).map(Y)) + H + MARGE;

const NS = "http://www.w3.org/2000/svg";
const svg = document.createElementNS(NS, "svg");
svg.setAttribute("width", large); svg.setAttribute("height", haut);
const milieu = id => Y(id) + H / 2;
for (const f of Object.values(F)) {
  const ps = [f.pere, f.mere].filter(p => pos[p]), cs = (f.enfants || []).filter(c => pos[c]);
  const trait = (d, id) => {
    const t = document.createElementNS(NS, "path");
    t.setAttribute("d", d);
    t.setAttribute("class", "lien" + (P[id].branche ? " b-" + P[id].branche : ""));
    t.dataset.b = P[id].branche || "";
    svg.append(t);
  };
  if (!ps.length) continue;
  if (!cs.length) { // couple sans enfant affiché
    if (ps.length === 2) trait(`M${X(ps[0]) + 20} ${milieu(ps[0])}V${milieu(ps[1])}`, ps[1]);
    continue;
  }
  const xj = X(cs[0]) + L + (COL - L) / 2, yj = ps.reduce((s, p) => s + milieu(p), 0) / ps.length;
  for (const p of ps) trait(`M${X(p)} ${milieu(p)}H${xj}V${yj}`, p);
  for (const c of cs) trait(`M${X(c) + L} ${milieu(c)}H${xj}V${yj}`, c);
}
$("toile").append(svg);
for (const id of Object.keys(pos)) {
  const c = carte(id);
  c.style.left = X(id) + "px"; c.style.top = Y(id) + "px";
  $("toile").append(c);
}

/* ---------- Zoom et déplacement ---------- */
const defile = $("defile");
let z = 1;
function zoomer(nouveau, cx = defile.clientWidth / 2, cy = defile.clientHeight / 2) {
  const x = (defile.scrollLeft + cx) / z, y = (defile.scrollTop + cy) / z;
  z = Math.min(1.6, Math.max(.25, nouveau));
  $("toile").style.cssText = `width:${large}px;height:${haut}px;transform:scale(${z})`;
  $("taille").style.cssText = `width:${large * z}px;height:${haut * z}px`;
  defile.scrollTo(x * z - cx, y * z - cy);
}
function centrer(id) {
  defile.scrollTo((X(id) + L / 2) * z - defile.clientWidth / 2, milieu(id) * z - defile.clientHeight / 2);
}
$("plus").onclick = () => zoomer(z * 1.25);
$("moins").onclick = () => zoomer(z / 1.25);
$("ajuster").onclick = () => zoomer(Math.min(1, defile.clientWidth / large, defile.clientHeight / haut));
defile.addEventListener("wheel", ev => {
  if (!ev.ctrlKey && !ev.metaKey) return;
  ev.preventDefault();
  const r = defile.getBoundingClientRect();
  zoomer(z * Math.exp(-ev.deltaY / 300), ev.clientX - r.left, ev.clientY - r.top);
}, { passive: false });
let prise = null, glisse = false;
defile.addEventListener("pointerdown", ev => {
  glisse = false;
  if (ev.pointerType === "mouse" && ev.button === 0) prise = { x: ev.clientX, y: ev.clientY, l: defile.scrollLeft, t: defile.scrollTop };
});
addEventListener("pointermove", ev => {
  if (!prise) return;
  const dx = ev.clientX - prise.x, dy = ev.clientY - prise.y;
  if (!glisse && Math.hypot(dx, dy) < 5) return;
  glisse = true; defile.classList.add("tire");
  defile.scrollTo(prise.l - dx, prise.t - dy);
});
addEventListener("pointerup", () => { prise = null; defile.classList.remove("tire"); });
defile.addEventListener("click", ev => { if (glisse) { ev.stopPropagation(); ev.preventDefault(); glisse = false; } }, true);

/* ---------- Vue par famille ---------- */
const ordre = Object.keys(BRANCHES);
const groupes = {};
for (const [id, p] of Object.entries(P)) if (!p.vivant) (groupes[p.nom] ||= []).push(id);
const rang = nom => { const i = ordre.indexOf(nom.toLowerCase()); return i < 0 ? 9 : i; };
for (const [nom, ids] of Object.entries(groupes).sort(([a], [b]) => rang(a) - rang(b) || a.localeCompare(b, "fr"))) {
  const grille = el("div", { className: "grille" }, ...ids.sort((a, b) => parNaissance(a, b)).map(carte));
  $("familles").append(el("section", {}, el("h2", {}, nom + " ", el("small", { textContent: ids.length > 1 ? `${ids.length} personnes` : "1 personne" })), grille));
}
const vide = el("p", { className: "vide", textContent: "Aucune personne ne correspond à cette recherche.", hidden: true });
$("familles").append(vide);

function montrer(vue) {
  $("arbre").hidden = vue !== "arbre"; $("familles").hidden = vue !== "familles";
  $("vue-arbre").setAttribute("aria-pressed", vue === "arbre");
  $("vue-familles").setAttribute("aria-pressed", vue === "familles");
}
$("vue-arbre").onclick = () => montrer("arbre");
$("vue-familles").onclick = () => montrer("familles");

/* ---------- Filtres ---------- */
let brancheActive = null;
const simple = s => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const texte = Object.fromEntries(Object.entries(P).map(([id, p]) => [id, p.vivant ? "" : simple([
  p.prenom, p.usuel, p.nom, p.metier, p.residence, p.naissance?.lieu, p.naissance?.date, p.deces?.lieu, p.deces?.date].filter(Boolean).join(" "))]));
function filtrer() {
  const mots = simple($("recherche").value).split(/\s+/).filter(Boolean);
  const garde = id => (!brancheActive || P[id].branche === brancheActive) && mots.every(m => texte[id].includes(m));
  for (const c of document.querySelectorAll("#toile .carte")) c.classList.toggle("efface", !garde(c.dataset.id));
  for (const t of svg.children) t.classList.toggle("efface", !!mots.length || !!brancheActive && t.dataset.b !== brancheActive);
  let reste = 0;
  for (const s of document.querySelectorAll("#familles section")) {
    let n = 0;
    for (const c of s.querySelectorAll(".carte")) { c.hidden = !garde(c.dataset.id); n += !c.hidden; }
    s.hidden = !n; reste += n;
  }
  vide.hidden = reste > 0;
  return Object.keys(pos).filter(garde);
}
$("recherche").oninput = () => { const r = filtrer(); if ($("recherche").value.trim() && r.length && !$("arbre").hidden) centrer(r[0]); };
$("recherche").onkeydown = ev => { if (ev.key === "Enter") { const r = filtrer(); if (r.length) location.hash = r[0]; } };
for (const [b, nom] of Object.entries(BRANCHES)) {
  const bouton = el("button", { type: "button", className: "b-" + b, textContent: "Branche " + nom });
  bouton.setAttribute("aria-pressed", false);
  bouton.onclick = () => {
    brancheActive = brancheActive === b ? null : b;
    for (const x of $("branches").children) x.setAttribute("aria-pressed", x === bouton && !!brancheActive);
    const r = filtrer();
    if (brancheActive && r.length && !$("arbre").hidden) centrer(r[0]);
  };
  $("branches").append(bouton);
}

/* ---------- Fiche ---------- */
function ouvrir(id) {
  const p = P[id], fiche = $("fiche"), corps = el("div", { className: "corps" });
  const fermer = el("button", { id: "fermer", type: "button", textContent: "×", onclick: clore });
  fermer.setAttribute("aria-label", "Fermer la fiche");
  const bandeau = el("div", { className: "bandeau " + (p.branche ? "b-" + p.branche : "neutre") }, fermer, el("h2", { textContent: nomComplet(p) }));
  const bloc = (titre, ...lignes) => { lignes = lignes.filter(Boolean); if (lignes.length) corps.append(el("h3", { textContent: titre }), ...lignes); };
  const para = (t, classe = "") => t ? el("p", { textContent: t, className: classe }) : null;
  const lieuDate = ev => [ev.date, ev.lieu].filter(Boolean).join(", ");

  if (p.vivant) corps.append(para("Les informations sur les personnes vivantes ne sont pas publiées sur ce site."));
  else {
    if (p.usuel) bandeau.append(para(`État civil : ${p.prenom}`));
    if (p.metier) bandeau.append(para(p.metier));
    for (const [titre, ev] of [["Naissance", p.naissance], ["Décès", p.deces]])
      if (ev) bloc(titre, para(lieuDate(ev)), para(ev.note), para(ev.source && "Source : " + ev.source, "source"));
    bloc("Résidence", para(p.residence));
  }
  for (const u of unions[id] || []) if (F[u].mariage) bloc("Mariage", para(lieuDate(F[u].mariage)));
  if (!p.vivant) bloc("Notes", para(p.note));

  const liens = (titre, ids) => ids.length && bloc(titre, el("ul", {}, ...ids.map(x =>
    el("li", {}, P[x].vivant ? "Personne vivante" : el("button", { type: "button", textContent: nomComplet(P[x]), onclick: () => { location.hash = x; } })))));
  liens("Parents", parents(id));
  liens(conjoints(id).length > 1 ? "Conjoints" : "Conjoint", conjoints(id));
  liens("Enfants", enfants(id).sort(parNaissance));
  liens("Frères et sœurs", fratrie(id).sort(parNaissance));
  if (p.sosa) corps.append(el("h3", { textContent: "Numéro Sosa" }), para(String(p.sosa)));

  fiche.replaceChildren(bandeau, corps);
  fiche.hidden = false; fiche.scrollTop = 0; fiche.focus({ preventScroll: true });
  for (const c of document.querySelectorAll(".carte")) c.setAttribute("aria-current", c.dataset.id === id);
  if (!$("arbre").hidden && pos[id]) {
    centrer(id);
    // Sur téléphone, la fiche couvre le bas : remonter la carte dans la partie visible
    if (matchMedia("(max-width:800px)").matches) defile.scrollTop = Y(id) * z - 24;
  }
}
function clore() {
  const actif = document.querySelector("section:not([hidden]) .carte[aria-current=true]");
  $("fiche").hidden = true;
  for (const c of document.querySelectorAll(".carte")) c.removeAttribute("aria-current");
  history.replaceState(null, "", location.pathname + location.search);
  actif?.focus({ preventScroll: true });
}
addEventListener("keydown", ev => { if (ev.key === "Escape" && !$("fiche").hidden) clore(); });
const suivreLien = () => { const id = location.hash.slice(1); if (Object.hasOwn(P, id)) ouvrir(id); };
addEventListener("hashchange", suivreLien);

zoomer(innerWidth > 800 ? Math.max(.6, Math.min(1, defile.clientWidth / large)) : .85);
centrer(racine);
if (innerWidth <= 800) defile.scrollLeft = 0;
suivreLien();
}
