// Rendu : dessine ce que décrit modele.js. Aucune donnée généalogique ici.
{
const BRANCHES = { vialletelle: "Vialletelle", dupuy: "Dupuy", buntschu: "Buntschu", proner: "Proner" };
const $ = id => document.getElementById(id);
// Toujours du texte, jamais du HTML : les notes viennent du GEDCOM
const el = (tag, props = {}, ...enfants) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...enfants.filter(x => x != null && x !== false));
  return e;
};

const e = p => p.sexe === "F" ? "e" : "";
function dates(p) {
  const n = p.naissance?.annee, d = p.deces?.annee;
  if (n && d) return `${n} – ${d}`;
  if (n) return `né${e(p)} ${/^vers/i.test(p.naissance.date) ? "vers" : "en"} ${n}`;
  if (d) return `mort${e(p)} en ${d}`;
  return p.naissance?.lieu || "Dates inconnues";
}

let albums = []; // connus des membres de l'équipe seulement
// Toutes les dates connues viennent d'un document officiel
const verifiee = p => { const e = [p.naissance, p.deces].filter(x => x?.date); return e.length > 0 && e.every(x => x.verifie); };

// L'image arrive après coup : les photos d'un brouillon viennent du relais
function vignette(x, alt = x.legende || "Photo sans légende") {
  const i = el("img", { alt, loading: "lazy", decoding: "async" });
  if (!x.brouillon && !x.prive) i.src = `photos/${x.id}.jpg`;
  else if (apercus.has(x.id)) i.src = apercus.get(x.id);
  else { i.hidden = true; adressePhoto(x).then(a => { if (a) { i.src = a; i.hidden = false; } }); }
  return i;
}
const legendeDe = x => [x.legende, x.date].filter(Boolean).join(", ");
function galerie(photos) {
  return el("div", { className: "galerie" }, ...photos.map(x => {
    const b = el("button", { type: "button", onclick: () => agrandir(photos, x) }, vignette(x), legendeDe(x) && el("span", { textContent: legendeDe(x) }));
    if (!legendeDe(x)) b.setAttribute("aria-label", "Agrandir la photo");
    return b;
  }));
}
function agrandir(photos, x) {
  const d = $("visionneuse"), i = photos.indexOf(x), aller = k => agrandir(photos, photos[(i + k + photos.length) % photos.length]);
  d.replaceChildren(vignette(x), el("p", { textContent: legendeDe(x) }), el("div", { className: "ajouts" },
    ...(photos.length > 1 ? [bouton("Précédente", () => aller(-1)), bouton("Suivante", () => aller(1))] : []), bouton("Fermer", () => d.close())));
  d.onkeydown = ev => { if (photos.length > 1 && ev.key === "ArrowLeft") aller(-1); if (photos.length > 1 && ev.key === "ArrowRight") aller(1); };
  d.onclick = ev => { if (ev.target === d) d.close(); };
  if (!d.open) d.showModal();
}

// En relecture, l'adresse contient la proposition : ne pas l'écraser
let premier = null; // première personne choisie, quand on cherche un lien
const aller = id => {
  if (premier) { const a = premier; premier = null; montrerLien(a, id); return; }
  if (!relecture && location.hash !== "#" + id) history.pushState(null, "", "#" + id);
  ouvrir(id); // tout de suite : une frappe rapide ne doit pas tomber dans la fiche précédente
};

function carte(id) {
  const p = P[id];
  const b = el("button", { className: "carte", type: "button" });
  b.dataset.id = id;
  if (p.vivant) {
    b.classList.add("vivant");
    if (p.etat) { b.classList.add("change"); b.append(el("em", { textContent: p.etat })); }
    if (p.prenom) b.append(el("span", { textContent: p.prenom }), el("span", { className: "nom", textContent: p.nom }), el("span", { className: "dates", textContent: "Visible de la famille" }));
    else b.append(el("span", { className: "nom", textContent: "Personne vivante" }), el("span", { className: "dates", textContent: "Fiche masquée" }));
  } else {
    if (p.branche) b.classList.add("b-" + p.branche);
    if (!p.sosa) b.classList.add("allie");
    if (p.etat) { b.classList.add("change"); b.append(el("em", { textContent: p.etat })); }
    const portrait = p.photos?.find(x => x.principale);
    if (portrait) { b.classList.add("portrait"); b.append(vignette(portrait, "")); }
    b.append(el("span", { textContent: prenom(p) }), el("span", { className: "nom", textContent: p.nom || "Nom inconnu" }), el("span", { className: "dates", textContent: dates(p) + (verifiee(p) ? " ✓" : ""), title: verifiee(p) ? "Dates vérifiées par un document officiel" : "" }));
  }
  b.onclick = () => aller(id);
  return b;
}

/* ---------- Mise en page : une colonne par génération, les ancêtres à droite ---------- */
const L = 196, H = 70, COL = 262, PAS = H + 12, MARGE = 24;
let pos, bas;
const libre = g => bas[g] ?? 0;
function poser(id, g, y) { pos[id] = { g, y }; bas[g] = Math.max(libre(g), y + PAS); }

// Place la personne et ses ascendants ; renvoie tous les identifiants posés
let enCours; // la lignée directe, que descendre() ne doit pas placer à sa place
const parentsVus = id => parents(id).filter(p => vus.has(p));
const pivot = () => centre || racine;
function placer(id, g) {
  const [a, b] = parentsVus(id);
  const poses = [];
  if (a) poses.push(...placer(a, g + 1));
  if (b) poses.push(...placer(b, g + 1));

  // Le bloc : la fratrie et les conjoints des frères et sœurs. La personne reste du côté de son conjoint.
  const autres = fratrie(id).sort(parNaissance).flatMap(s => [s, ...conjoints(s).filter(c => !parentsVus(c).length)]);
  const bloc = id === pivot() ? [id, ...autres] : P[id].sexe === "M" ? [...autres, id] : [id, ...autres];
  const centre = a ? (pos[a].y + pos[b || a].y) / 2 : libre(g);
  const voulu = centre - (a ? (bloc.length - 1) * PAS / 2 : 0);
  const y = Math.max(voulu, libre(g));
  // Descendre toute la branche avec le bloc, sauf si c'est elle qui occupe déjà cette colonne
  if (y > voulu && !poses.some(x => pos[x].g === g)) for (const x of poses) poser(x, pos[x].g, pos[x].y + y - voulu);
  bloc.forEach((x, i) => poser(x, g, y + i * PAS));

  // Descendants du bloc, génération par génération
  const suite = bloc.filter(s => s === pivot() || !enCours[s]).flatMap(s => descendre(s, g));
  return [...poses, ...bloc, ...suite];
}
function descendre(s, g) {
  const ns = enfants(s).filter(n => !pos[n] && !(n in enCours)).sort(parNaissance).flatMap(n => [n, ...conjoints(n).filter(c => !parentsVus(c).length && !pos[c])]);
  if (!ns.length) return [];
  const y0 = Math.max(pos[s].y - (ns.length - 1) * PAS / 2, libre(g - 1));
  ns.forEach((n, i) => poser(n, g - 1, y0 + i * PAS));
  return [...ns, ...ns.flatMap(n => descendre(n, g - 1))];
}

const NS = "http://www.w3.org/2000/svg";
let minY, minG, large, haut, svg;
const X = id => MARGE + (pos[id].g - minG) * COL, Y = id => MARGE + pos[id].y - minY;
const milieu = id => Y(id) + H / 2;

function dessiner() {
  pos = {}; bas = {}; enCours = {};
  (function lignee(id) { enCours[id] = true; parentsVus(id).forEach(lignee); })(pivot());
  placer(pivot(), 0);
  // Tout ce qui n'est pas atteint (seconde union, parents d'un conjoint…) se place près d'un proche déjà posé
  for (let bouge = true; bouge;) {
    bouge = false;
    for (const id of vus) if (!pos[id]) {
      const voisin = [[parents(id), -1], [enfants(id), 1], [conjoints(id), 0], [fratrie(id), 0]]
        .map(([ids, d]) => [ids.find(x => pos[x]), d]).find(([x]) => x);
      if (!voisin) continue;
      const g = pos[voisin[0]].g + voisin[1];
      poser(id, g, Math.max(pos[voisin[0]].y, libre(g)));
      bouge = true;
    }
  }
  const ids = Object.keys(pos);
  minY = Math.min(...ids.map(i => pos[i].y)); minG = Math.min(...ids.map(i => pos[i].g));
  large = Math.max(...ids.map(X)) + L + MARGE; haut = Math.max(...ids.map(Y)) + H + MARGE;

  svg = document.createElementNS(NS, "svg");
  svg.setAttribute("width", large); svg.setAttribute("height", haut);
  const couloir = {};
  for (const f of Object.values(F)) {
    const ps = [f.pere, f.mere].filter(p => pos[p]), cs = (f.enfants || []).filter(c => pos[c]);
    const trait = (d, id) => {
      const t = document.createElementNS(NS, "path");
      t.setAttribute("d", d);
      t.setAttribute("class", "lien" + (P[id].branche ? " b-" + P[id].branche : ""));
      t.dataset.b = P[id].branche || "";
      svg.append(t);
    };
    if (!cs.length) { // couple sans enfant affiché
      if (ps.length === 2) trait(`M${X(ps[0]) + 20} ${milieu(ps[0])}V${milieu(ps[1])}`, ps[1]);
      continue;
    }
    if (!ps.length && cs.length < 2) continue; // conjoint dont la famille n'est pas dans la vue
    const autour = ps.length ? ps : cs;
    // Décalage par famille : deux traits verticaux voisins ne se superposent pas
    const rangee = couloir[pos[cs[0]].g] = (couloir[pos[cs[0]].g] ?? -1) + 1;
    const xj = X(cs[0]) + L + (COL - L) / 2 + [0, 12, -12][rangee % 3], yj = autour.reduce((t, p) => t + milieu(p), 0) / autour.length;
    for (const p of ps) trait(`M${X(p)} ${milieu(p)}H${xj}V${yj}`, p);
    for (const c of cs) trait(`M${X(c) + L} ${milieu(c)}H${xj}V${yj}`, c);
  }
  $("toile").replaceChildren(svg, ...ids.map(id => {
    const c = carte(id);
    c.style.left = X(id) + "px"; c.style.top = Y(id) + "px";
    return c;
  }));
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
$("exporter").onclick = () => panneau("Exporter l'arbre", "neutre",
  el("p", { textContent: "Ce fichier GEDCOM s'importe dans Geneanet, MyHeritage, Filae et la plupart des logiciels de généalogie." }),
  el("a", { className: "telecharger", href: "arbre.ged", download: "vialletelle-buntschu.ged", textContent: "Télécharger le fichier" }),
  el("p", { className: "source", textContent: "Il contient l'arbre officiel, sans les personnes vivantes, les photos ni les souvenirs audio. Une contribution en cours n'y figure pas." }),
  el("p", { className: "source", textContent: "Les arbres importés sur ces sites sont souvent visibles de tous : regardez leurs réglages. Une correction faite là-bas ne revient pas ici." }));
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
const rang = nom => { const i = ordre.indexOf(nom.toLowerCase()); return i < 0 ? 9 : i; };
const vide = el("p", { className: "vide", textContent: "Aucune personne ne correspond à cette recherche.", hidden: true });
function grouper() {
  const groupes = {};
  for (const [id, p] of Object.entries(P)) if (!p.vivant && vus.has(id)) (groupes[p.nom || "Nom inconnu"] ||= []).push(id);
  $("familles").replaceChildren(...Object.entries(groupes).sort(([a], [b]) => rang(a) - rang(b) || a.localeCompare(b, "fr")).map(([nom, ids]) =>
    el("section", {}, el("h2", {}, nom + " ", el("small", { textContent: ids.length > 1 ? `${ids.length} personnes` : "1 personne" })),
      albums.some(a => a.famille === nom.toLowerCase()) && el("div", { className: "ajouts" }, ...albums.filter(a => a.famille === nom.toLowerCase()).map(lienAlbum)),
      el("div", { className: "grille" }, ...ids.sort(parNaissance).map(carte)))), vide);
}

const VUES = ["arbre", "familles", "stats", "guide", "taches", "comparer"];
let vueActive = "arbre";
function montrer(vue) {
  vueActive = vue;
  for (const v of VUES) {
    $(v).hidden = v !== vue;
    $("vue-" + v).setAttribute("aria-pressed", v === vue);
  }
}
for (const v of VUES) $("vue-" + v).onclick = () => { if (v !== "arbre" && v !== "familles") clore(); montrer(v); if (v === "taches") chargerTaches(); if (v === "stats") statistiques(); };

/* ---------- Statistiques ---------- */
let carteDe = "naissance", cadre = null; // événement affiché, et partie de la carte agrandie
const FRANCE = [30, 60, 1080, 1040];
const publies = () => [...vus].filter(i => !P[i].vivant && !P[i].dit_vivant);
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;

function statistiques() {
  const ids = publies(), dates = ids.flatMap(i => [P[i].naissance, P[i].deces]).filter(e => e?.date);
  const vies = ids.filter(i => P[i].naissance?.annee && P[i].deces?.annee).map(i => P[i].deces.annee - P[i].naissance.annee);
  const colonnes = Object.values(pos).map(p => p.g), noms = new Set(ids.map(i => P[i].nom).filter(Boolean));
  const chiffre = (n, texte, detail) => el("div", {}, el("strong", { textContent: n }), el("span", { textContent: texte }), detail && el("small", { textContent: detail }));
  const prenoms = {};
  for (const i of ids) { const x = P[i].prenom?.split(/[ (]/)[0]; if (x) prenoms[x] = (prenoms[x] || 0) + 1; }
  const populaires = Object.entries(prenoms).filter(x => x[1] > 1).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "fr")).slice(0, 6);

  $("stats").replaceChildren(el("div", { className: "stats" },
    el("h2", { textContent: "La famille en chiffres" }),
    el("div", { className: "chiffres" }, chiffre(vus.size, "personnes", vus.size > ids.length && `dont ${vus.size - ids.length} masquées`), chiffre(Math.max(...colonnes) - Math.min(...colonnes) + 1, "générations"), chiffre(noms.size, "noms de famille"),
      vies.length > 2 && chiffre(Math.round(vies.reduce((a, b) => a + b, 0) / vies.length) + " ans", "durée de vie moyenne", `sur ${vies.length} personnes seulement`)),
    ...sectionManques(ids, dates),
    el("h3", { textContent: "Où sont-ils nés, où sont-ils morts\u00a0?" }), el("div", { id: "carte" }),
    ...sectionFrise(ids),
    ...(populaires.length > 1 ? [el("h3", { textContent: "Prénoms les plus portés" }), el("div", { className: "barres" }, ...populaires.map(([n, k]) => jauge(n, k, populaires[0][1], String(k)))), el("p", { className: "source", textContent: "Premier prénom seulement." })] : [])));
  dessinerCarte();
}
function jauge(titre, n, sur, texte) {
  const b = el("div", { className: "jauge" }, el("span", { textContent: titre }), el("div", {}, el("i")), el("span", { textContent: texte }));
  b.querySelector("i").style.width = 100 * n / sur + "%";
  return b;
}

function sectionManques(ids, dates) {
  const CE = { "naissance.date": "date de naissance", "naissance.lieu": "lieu de naissance", "deces.date": "date de décès", "deces.lieu": "lieu de décès" };
  const manque = i => Object.keys(CE).filter(c => !lireChamp(P[i], c));
  const liste = ids.map(i => [i, manque(i)]).filter(x => x[1].length)
    .sort((a, b) => (P[a[0]].sosa ? Math.floor(Math.log2(P[a[0]].sosa)) : 2) - (P[b[0]].sosa ? Math.floor(Math.log2(P[b[0]].sosa)) : 2) || b[1].length - a[1].length);
  const ligne = ([i, m]) => el("li", {}, el("div", {}, el("strong", { textContent: nomComplet(P[i]) }), el("span", { className: "source", textContent: "Il manque : " + m.map(c => CE[c]).join(", ") })),
    el("div", { className: "ajouts" }, bouton("Voir la fiche", () => { montrer("arbre"); aller(i); }), compte && taches && !i.startsWith("N") && bouton("En faire une tâche", () => { tacheSur = i; volet = "taches"; montrer("taches"); chargerTaches(); })));
  const couples = Object.values(F).filter(f => f.pere && f.mere && ids.includes(f.pere) && ids.includes(f.mere));
  const douteuses = ids.filter(i => incoherences(i).length);
  const verifiees = dates.filter(e => e.verifie).length;
  return [el("h3", { textContent: "Ce qu'il reste à trouver" }),
    el("div", { className: "barres" }, ...Object.entries({ "Dates de naissance": "naissance.date", "Lieux de naissance": "naissance.lieu", "Dates de décès": "deces.date", "Lieux de décès": "deces.lieu" }).map(([t, c]) => { const n = ids.filter(i => lireChamp(P[i], c)).length; return jauge(t, n, ids.length, `${n} sur ${ids.length}`); }),
      ...(couples.length ? [jauge("Dates de mariage", couples.filter(f => f.mariage?.date).length, couples.length, `${couples.filter(f => f.mariage?.date).length} sur ${couples.length}`)] : []),
      jauge("Dates vérifiées", verifiees, dates.length || 1, `${verifiees} sur ${dates.length}`)),
    ...(douteuses.length ? [el("h4", { textContent: "Dates à vérifier" }), el("ul", { className: "manques" }, ...douteuses.map(i => el("li", {}, el("div", {}, el("strong", { textContent: nomComplet(P[i]) }), ...incoherences(i).map(t => el("span", { className: "source", textContent: t }))),
      el("div", { className: "ajouts" }, bouton("Voir la fiche", () => { montrer("arbre"); aller(i); }))))), el("h4", { textContent: "Fiches à compléter" })] : []),
    liste.length ? el("ul", { className: "manques" }, ...liste.slice(0, 5).map(ligne)) : null,
    liste.length > 5 && el("details", {}, el("summary", { textContent: `Voir les ${liste.length - 5} autres fiches à compléter` }), el("ul", { className: "manques" }, ...liste.slice(5).map(ligne)))];
}

function sectionFrise(ids) {
  const l = ids.filter(i => P[i].naissance?.annee);
  if (l.length < 2) return [];
  const debut = Math.floor(Math.min(...l.map(i => P[i].naissance.annee)) / 20) * 20, fin = 2030, x = a => 100 * (a - debut) / (fin - debut);
  const groupes = {};
  for (const i of l.sort(parNaissance)) (groupes[P[i].branche || ""] ||= []).push(i);
  const place = (e, a, b) => { e.style.left = x(a) + "%"; if (b !== undefined) e.style.width = Math.max(.6, x(b) - x(a)) + "%"; return e; };
  const fond = () => [[1914, 1918], [1939, 1945]].map(([a, b]) => place(el("i", { className: "guerre" }), a, b + 1));
  const reperes = []; for (let a = debut; a <= 2020; a += 20) reperes.push(a);
  return [el("h3", { textContent: "Les vies dans le temps" }),
    el("p", { className: "source", textContent: `${l.length} personnes dont l'année de naissance est connue. Un point seul : le décès est inconnu. En gris : les deux guerres mondiales.` }),
    el("div", { className: "frise" },
      el("div", { className: "vie axe" }, el("span"), el("div", {}, ...reperes.map(a => place(el("b", { textContent: a, className: a % 40 ? "impair" : "" }), a)))),
      ...Object.entries(groupes).sort(([a], [b]) => (a ? ordre.indexOf(a) : 9) - (b ? ordre.indexOf(b) : 9)).flatMap(([b, liste]) => [el("h4", { textContent: b ? "Branche " + BRANCHES[b] : "Autres" }),
        ...liste.map(i => {
          const p = P[i], n = p.naissance.annee, d = p.deces?.annee, r = el("button", { type: "button", className: "vie" + (b ? " b-" + b : ""), onclick: () => { montrer("arbre"); aller(i); } });
          r.append(el("span", {}, el("strong", { textContent: nomComplet(p) }), " ", el("small", { textContent: d ? `${n} – ${d}` : dates(p) })), el("div", {}, ...fond(), place(el("i", { className: d ? "barre" : "point" }), n, d || undefined)));
          return r;
        })]))];
}

function dessinerCarte() {
  const zone = $("carte"); if (!zone) return;
  const parLieu = {}, sans = [], autre = carteDe === "naissance" ? "deces" : "naissance";
  const lieux = Object.fromEntries(Object.entries(BASE.lieux).map(([n, c]) => [simple(n), [n, c]]));
  let sansLieu = 0;
  for (const i of publies()) {
    const l = P[i][carteDe]?.lieu;
    if (!l) { sansLieu++; continue; }
    const t = lieux[simple(l)];
    if (!t) { sans.push(`${nomComplet(P[i])} (${l})`); continue; }
    (parLieu[t[0]] ||= { nom: t[0], x: (t[1][1] + 6) * 68.8, y: (52 - t[1][0]) * 100, approx: t[1][2], ids: [] }).ids.push(i);
  }
  const points = Object.values(parLieu), [cx, cy, cw, ch] = cadre || FRANCE;
  const large = zone.clientWidth || 700, haut = Math.min(560, Math.max(340, large * .8)), k = Math.min(large / cw, haut / ch);
  const px = p => (p.x - cx - cw / 2) * k + large / 2, py = p => (p.y - cy - ch / 2) * k + haut / 2;
  // Regrouper les lieux trop proches à cette échelle
  const amas = [];
  for (const p of points.sort((a, b) => b.ids.length - a.ids.length)) {
    const a = amas.find(q => Math.hypot(px(q) - px(p), py(q) - py(p)) < 44);
    if (a) a.lieux.push(p); else amas.push({ x: p.x, y: p.y, lieux: [p] });
  }
  const svg = document.createElementNS(NS, "svg"), noeud = (t, a, parent = svg) => { const e = document.createElementNS(NS, t); for (const [c, v] of Object.entries(a)) e.setAttribute(c, v); parent.append(e); return e; };
  for (const [c, v] of Object.entries({ width: large, height: haut, viewBox: `0 0 ${large} ${haut}`, role: "group", "aria-label": "Carte des lieux de " + (carteDe === "naissance" ? "naissance" : "décès") })) svg.setAttribute(c, v);
  const terre = noeud("g", { transform: `translate(${large / 2 - (cx + cw / 2) * k} ${haut / 2 - (cy + ch / 2) * k}) scale(${k})`, class: "terre" });
  noeud("path", { d: window.CARTE.france }, terre); noeud("path", { d: window.CARTE.suisse, class: "suisse" }, terre);
  const boites = [], detail = el("div", { className: "lieu" }); detail.setAttribute("role", "status");
  const total = a => a.lieux.reduce((s, l) => s + l.ids.length, 0);
  const nomAmas = a => {
    if (a.lieux.length === 1) return a.lieux[0].nom.split(",")[0];
    if (cadre) return `${a.lieux[0].nom.split(",")[0]} et ${pluriel(a.lieux.length - 1, "autre")}`;
    const d = new Set(a.lieux.map(l => /^Paris/.test(l.nom) ? "Paris" : l.nom.split(", ")[1] || l.nom)), t = a.lieux[0].nom;
    return d.size === 1 ? [...d][0] : `${/^Paris/.test(t) ? "Paris" : t.split(", ")[1] || t} et alentours`;
  };
  for (const a of amas.sort((p, q) => total(q) - total(p))) {
    const n = total(a), r = 9 + Math.sqrt(n) * 4, X = px(a), Y = py(a);
    if (X < -r || X > large + r || Y < -r || Y > haut + r) continue;
    const nom = nomAmas(a), lg = nom.length * 7.6 + 8, aGauche = X + r + lg > large;
    const g = noeud("g", { class: "bulle", tabindex: 0, role: "button", "aria-label": `${nom} : ${pluriel(n, "personne")}${a.lieux.length > 1 ? `, ${a.lieux.length} lieux, agrandir` : ""}` });
    noeud("circle", { cx: X, cy: Y, r: Math.max(24, r), class: "cible" }, g); noeud("circle", { cx: X, cy: Y, r }, g);
    noeud("text", { x: X, y: Y + 5, "text-anchor": "middle", class: "nombre" }, g).textContent = n;
    const b = { x: aGauche ? X - r - lg : X + r + 4, y: Y - 9, l: lg, h: 18 };
    if (!boites.some(c => b.x < c.x + c.l && c.x < b.x + b.l && b.y < c.y + c.h && c.y < b.y + b.h)) {
      boites.push(b);
      noeud("text", { x: aGauche ? X - r - 5 : X + r + 5, y: Y + 5, "text-anchor": aGauche ? "end" : "start", class: "nom-lieu" }, g).textContent = nom;
    }
    boites.push({ x: X - r, y: Y - r, l: 2 * r, h: 2 * r });
    const choisir = () => {
      if (a.lieux.length > 1) {
        const xs = a.lieux.map(l => l.x), ys = a.lieux.map(l => l.y), t = Math.max(6, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * 1.7;
        const serre = t >= Math.min(cw, ch) * .98 || t < 7 && cadre;
        if (!serre) { cadre = [(Math.min(...xs) + Math.max(...xs) - t) / 2, (Math.min(...ys) + Math.max(...ys) - t) / 2, t, t]; return dessinerCarte(); }
      }
      detail.replaceChildren(...a.lieux.map(l => el("div", {}, el("strong", { textContent: l.nom + (l.approx ? " (position approximative)" : "") }),
        el("div", { className: "ajouts" }, ...l.ids.sort(parNaissance).map(i => bouton(nomComplet(P[i]), () => { montrer("arbre"); aller(i); }))))));
      for (const o of svg.querySelectorAll(".bulle")) o.classList.toggle("choisie", o === g);
    };
    g.onclick = choisir; g.onkeydown = ev => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); choisir(); } };
  }
  const choix = (v, t) => { const b = bouton(t, () => { carteDe = v; cadre = null; dessinerCarte(); }); b.setAttribute("aria-pressed", carteDe === v); return b; };
  const mot = carteDe === "naissance" ? "naissance" : "décès";
  zone.replaceChildren(el("div", { className: "ligne-carte" }, el("div", { className: "vues", role: "group" }, choix("naissance", "Naissances"), choix("deces", "Décès")), cadre && bouton("Revoir toute la carte", () => { cadre = null; dessinerCarte(); }, "retour")),
    svg, detail,
    el("p", { className: "source", textContent: [`Le nombre indique combien de personnes. Touchez un point pour voir qui, ou pour agrandir.`, sansLieu && `Lieu de ${mot} inconnu : ${pluriel(sansLieu, "personne")}.`, sans.length && `Non placé : ${sans.join(", ")}.`].filter(Boolean).join(" ") }),
    el("details", {}, el("summary", { textContent: "Voir la liste des lieux" }), el("ul", {}, ...points.map(p => el("li", { textContent: `${p.nom} : ${p.ids.map(i => nomComplet(P[i])).join(", ")}` })))));
}
let largeurCarte = 0;
new ResizeObserver(([e]) => { if (vueActive === "stats" && Math.abs(e.contentRect.width - largeurCarte) > 20) { largeurCarte = e.contentRect.width; dessinerCarte(); } }).observe($("stats"));

/* ---------- Guide ---------- */
$("guide").append(el("div", { className: "guide" },
  el("h2", { textContent: "Où chercher, et comment" }),
  el("nav", {}, ...window.GUIDE.map((s, i) => el("button", { type: "button", textContent: s.titre.replace(/ \(.*/, ""), onclick: () => $("guide-" + i).scrollIntoView({ behavior: "smooth" }) }))),
  ...window.GUIDE.map((s, i) => {
    const ligne = l => l.texte.map(t => typeof t === "string" ? t : el("a", { href: t[1], textContent: t[0], target: "_blank", rel: "noopener" }));
    return el("article", { id: "guide-" + i }, el("h3", { textContent: s.titre }), ...s.lignes.filter(l => !l.puce).map(l => el("p", {}, ...ligne(l))), el("ul", {}, ...s.lignes.filter(l => l.puce).map(l => el("li", {}, ...ligne(l)))));
  }),
  el("p", { className: "source", textContent: "Informations vérifiées en décembre 2026. Les archives ajoutent régulièrement de nouveaux registres." })));

/* ---------- Filtres ---------- */
let brancheActive = null;
const simple = s => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
let texte;
const indexer = () => texte = Object.fromEntries(Object.entries(P).map(([id, p]) => [id, p.vivant && !p.prenom ? "" : simple([
  p.prenom, p.usuel, p.nom, p.metier, p.residence, p.naissance?.lieu, p.naissance?.date, p.deces?.lieu, p.deces?.date].filter(Boolean).join(" "))]));
function filtrer() {
  const mots = simple($("recherche").value).split(/\s+/).filter(Boolean);
  const garde = id => chemin.length ? chemin.includes(id) : (!brancheActive || P[id].branche === brancheActive) && mots.every(m => texte[id].includes(m));
  for (const c of document.querySelectorAll("#toile .carte")) c.classList.toggle("efface", !garde(c.dataset.id));
  for (const t of svg.children) t.classList.toggle("efface", !!chemin.length || !!mots.length || !!brancheActive && t.dataset.b !== brancheActive);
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
$("recherche").onkeydown = ev => { if (ev.key === "Enter") { const r = filtrer(); if (r.length) aller(r[0]); } };
for (const [b, nom] of Object.entries(BRANCHES)) {
  const filtre = el("button", { type: "button", className: "b-" + b, textContent: "Branche " + nom });
  filtre.dataset.branche = b;
  filtre.setAttribute("aria-pressed", false);
  filtre.onclick = () => {
    brancheActive = brancheActive === b ? null : b;
    for (const x of $("branches").children) x.setAttribute("aria-pressed", x === filtre && !!brancheActive);
    const r = filtrer();
    if (brancheActive && r.length && !$("arbre").hidden) centrer(r[0]);
  };
  $("branches").append(filtre);
}

/* ---------- Contribuer ---------- */
function actualiser() {
  appliquer(); relier(); delimiter(); titrer(); dessiner(); grouper(); indexer(); filtrer(); zoomer(z); comparer(); barre();
  cadre = null; if (vueActive === "stats") statistiques();
}
const nombre = () => touches().length;
const empreinteDe = () => JSON.stringify([brouillon.a, brouillon.m, brouillon.p, brouillon.s, brouillon.u]);
const bouton = (t, onclick, className = "") => el("button", { type: "button", textContent: t, onclick, className });

function titrer() {
  const nom = centre && "Famille de " + nomComplet(P[centre]);
  $("titre").textContent = document.title = nom || "Familles Vialletelle et Buntschu";
  $("vue-centree").hidden = !centre;
  $("vue-centree").replaceChildren(...(centre ? [el("span", { textContent: "Une partie de l'arbre des familles Vialletelle et Buntschu" }), bouton("Voir tout l'arbre", () => centrerSur(null)), boutonLien()] : []));
  // Masquer les branches absentes de la vue
  const presentes = new Set([...vus].map(i => P[i].branche));
  for (const b of $("branches").children) b.hidden = !presentes.has(b.dataset.branche);
}
function boutonLien() {
  const b = bouton("Copier le lien de cette vue", () => navigator.clipboard.writeText(adresseVue()).then(() => b.textContent = "Lien copié", () => b.textContent = adresseVue()));
  return b;
}
function centrerSur(id) {
  clore();
  centre = id;
  if (brancheActive) $("branches").querySelector("[aria-pressed=true]").click();
  history.pushState(null, "", location.pathname + (id ? "?centre=" + id : ""));
  montrer("arbre"); actualiser(); cadrer();
}
function cadrer() {
  zoomer(innerWidth > 800 ? Math.max(.6, Math.min(1, defile.clientWidth / large)) : .85);
  centrer(pivot());
}
addEventListener("popstate", () => { if (lireCentre() !== centre && !relecture) { centre = lireCentre(); actualiser(); cadrer(); } });

function modeContribution(oui) {
  clore();
  apres = oui; ecrireStock(CLE_MODE, oui ? "oui" : "");
  if (!oui && vueActive === "comparer") montrer("arbre");
  actualiser();
}
$("contribuer").onclick = () => modeContribution(true);

function modifierChamp(id, c, v) {
  if (c.startsWith("u:")) { // mariage : « u:I2+I3:date »
    const [, k, x] = c.split(":"), m = brouillon.u[k] ||= {};
    if (v.trim() === mariageOfficiel(k, x)) delete m[x]; else m[x] = v.trim();
    if (!Object.keys(m).length) delete brouillon.u[k];
    enregistrer(); actualiser(); marquer(id);
    return;
  }
  const avant = lireChamp(officielle(id), c), m = brouillon.m[id] ||= {};
  if (v.trim() === avant) delete m[c]; else m[c] = v.trim();
  if (!Object.keys(m).length) delete brouillon.m[id];
  enregistrer(); actualiser(); marquer(id);
}
function ajouter(lien, de) {
  const id = "N" + (Math.max(0, ...brouillon.a.map(x => +x.id.slice(1))) + 1);
  brouillon.a.push({ id, lien, de });
  // Nom proposé par défaut, modifiable
  const nom = lien === "fratrie" || lien === "pere" || lien === "enfant" && P[de].sexe === "M" ? P[de].nom : "";
  const sexe = { mere: "F", pere: "M" }[lien];
  // Les proches d'une personne vivante le sont sans doute aussi : masqués par défaut
  const vivant = (P[de].vivant || P[de].dit_vivant) && lien !== "pere" && lien !== "mere";
  brouillon.m[id] = { ...(nom && { nom }), ...(sexe && { sexe }), ...(vivant && { vivant: "oui" }) };
  enregistrer(); actualiser(); editer(id); placerVue(id); $("champ-prenom").focus({ preventScroll: true });
}
// Retire une personne ajoutée (et celles qui en dépendent), ou annule les changements d'une fiche
function annuler(id) {
  const retires = new Set([id]);
  if (brouillon.a.some(x => x.id === id)) for (const x of brouillon.a) if (retires.has(x.de)) retires.add(x.id);
  brouillon.a = brouillon.a.filter(x => !retires.has(x.id));
  for (const x of retires) delete brouillon.m[x];
  brouillon.p = brouillon.p.filter(x => !retires.has(x.de)); brouillon.s = brouillon.s.filter(x => !retires.has(x.de));
  for (const k of Object.keys(brouillon.u)) if (k.split("+").some(x => retires.has(x))) delete brouillon.u[k];
  enregistrer(); actualiser();
}

// Tant qu'une fiche est ouverte, seul le brouillon change ; quand on la quitte, un commit est créé
let ouverte = null;
function oublierChemin() { if (chemin.length) { chemin = []; filtrer(); } }
function quitterFiche() {
  if (!ouverte) return;
  const { id, etat } = ouverte;
  ouverte = null;
  if (empreinteDe() !== etat) enregistrerFiche(P[id] ? "Fiche de " + nomComplet(P[id]) : "Personne retirée");
}
function panneau(titre, classe, ...contenu) {
  quitterFiche(); oublierChemin();
  const fermer = bouton("×", clore); fermer.id = "fermer"; fermer.setAttribute("aria-label", "Fermer");
  $("fiche").replaceChildren(el("div", { className: "bandeau " + classe }, fermer, el("h2", { textContent: titre })), el("div", { className: "corps" }, ...contenu.filter(Boolean)));
  $("fiche").hidden = false; $("fiche").scrollTop = 0; $("fiche").focus({ preventScroll: true });
}

// Un lieu se choisit dans la liste des communes, pour que le département soit toujours là
function champLieu(c, i, titre = CHAMPS[c]) {
  const liste = el("datalist", { id: i.id + "-liste" }), aide = el("p", { className: "source aide" }), modifier = i.oninput;
  i.setAttribute("list", liste.id); i.placeholder = "Commune, département ou pays";
  const conseiller = () => { aide.textContent = lieuPrecis(i.value.trim()) ? "" : "Précisez le département ou le pays : plusieurs communes portent parfois le même nom."; };
  let attente;
  i.oninput = () => {
    modifier(); conseiller(); clearTimeout(attente);
    attente = setTimeout(async () => {
      const debut = i.value;
      const trouvees = await communes(debut).catch(() => []); // sans réseau, la saisie libre reste possible
      if (i.value === debut) liste.replaceChildren(...trouvees.map(value => el("option", { value })));
    }, 300);
  };
  conseiller();
  return el("div", {}, el("label", {}, el("span", { textContent: titre }), i), liste, aide);
}
// Un bloc par couple ; rien sur un conjoint dont la fiche est masquée
function mariages(id, controler) {
  return conjoints(id).filter((x, i, l) => accessible(x) && l.indexOf(x) === i).flatMap((x, n) => {
    const k = cleCouple(id, x);
    return [el("h3", { textContent: "Mariage avec " + nomComplet(P[x]) }), ...Object.entries(CHAMPS_MARIAGE).map(([c, titre]) => {
      const i = el("input", { type: "text", autocomplete: "off", id: `champ-mariage${n || ""}-${c}`, value: brouillon.u[k]?.[c] ?? mariageOfficiel(k, c) });
      i.placeholder = { date: "16 mai 1929, vers 1920…", source: "Acte de mariage, livret de famille…" }[c] || "";
      i.oninput = () => { modifierChamp(id, `u:${k}:${c}`, i.value); controler(); };
      return c === "lieu" ? champLieu(c, i, titre) : el("label", {}, el("span", { textContent: titre }), i);
    })];
  });
}

function ajouterProche(id) {
  const f = F[familleDe[id]];
  const proches = [["pere", "Son père", !f?.pere], ["mere", "Sa mère", !f?.mere], ["conjoint", "Un conjoint", true], ["enfant", "Un enfant", true], ["fratrie", "Un frère ou une sœur", true]];
  return [el("h3", { textContent: "Ajouter un proche" }), el("div", { className: "ajouts" }, ...proches.filter(x => x[2]).map(([l, t]) => bouton(t, () => ajouter(l, id))))];
}
function editer(id) {
  const alertes = el("div", {}); alertes.setAttribute("role", "status");
  const controler = () => alertes.replaceChildren(...encadreAlertes(id));
  const p = P[id], ajoute = brouillon.a.find(x => x.id === id), couleur = p.branche ? "b-" + p.branche : "neutre";
  const champ = c => {
    const i = c === "ajout" ? el("textarea", { rows: 4 })
      : c === "sexe" ? el("select", {}, el("option", { value: "", textContent: "Non précisé" }), el("option", { value: "F", textContent: "Femme" }), el("option", { value: "M", textContent: "Homme" }))
      : el("input", { type: c === "vivant" ? "checkbox" : "text", autocomplete: "off" });
    i.id = "champ-" + c.replace(".", "-");
    const v = brouillon.m[id]?.[c] ?? lireChamp(officielle(id), c);
    if (c === "vivant") i.checked = v === "oui"; else i.value = v;
    if (c.endsWith("date")) i.placeholder = "3 mai 1900, vers 1880…";
    if (c.endsWith(".source")) i.placeholder = "Acte de la mairie de…, livret de famille…";
    if (c === "source") i.placeholder = "Souvenir, acte, livret de famille…";
    i.oninput = () => {
      if (c !== "vivant") { modifierChamp(id, c, i.value); return controler(); }
      modifierChamp(id, c, i.checked ? "oui" : "");
      const o = ouverte, y = $("fiche").scrollTop; ouverte = null; editer(id); ouverte = o; $("fiche").scrollTop = y; $("champ-vivant").focus({ preventScroll: true });
    };
    if (c.endsWith(".lieu")) return champLieu(c, i);
    return el("label", { className: c === "vivant" ? "case" : "" }, el("span", { textContent: CHAMPS[c] }), i);
  };
  const vivante = !!p.vivant || brouillon.m[id]?.vivant === "oui";
  panneau(ajoute ? "Nouvelle personne" : nomComplet(p), couleur,
    ajoute && el("p", { className: "source", textContent: `${LIENS[ajoute.lien]} ${nomComplet(P[ajoute.de])}.` + (vivante ? " Seule la famille approuvée verra cette fiche ; les autres verront « Personne vivante ». Demandez son accord avant de l'ajouter." : ` Si cette personne est vivante, cochez la case. Sinon, indiquez au moins une date, même « vers 1900 » : sans date, la personne est masquée sur le site, car elle pourrait être vivante.`) }),
    vivante && !ajoute && el("p", { className: "source", textContent: "Personne vivante : seule la famille approuvée voit cette fiche. Demandez son accord avant de la compléter." }),
    ...Object.keys(CHAMPS).filter(c => ajoute ? !(vivante && c.startsWith("deces.")) : c !== "sexe" && c !== "vivant").map(champ),
    vivante && !ajoute && el("p", { className: "source", textContent: "N'indiquez un décès que s'il a eu lieu : après validation, la fiche deviendra publique." }),
    ...mariages(id, controler),
    ...(vivante ? [] : verifierInsee(id)), // le nom d'une personne vivante n'est pas envoyé à un service extérieur
    ...photosEditables(id),
    ...souvenirsEditables(id),
    p.note && el("h3", { textContent: "Déjà dans l'arbre" }), p.note && el("p", { textContent: p.note }),
    ...ajouterProche(id),
    compte && !ajoute && bouton("Proposer une recherche sur cette personne", () => { tacheSur = id; volet = "taches"; clore(); montrer("taches"); chargerTaches(); }),
    alertes,
    bouton("Enregistrer et fermer", clore, "fort"),
    bouton(ajoute ? "Retirer cette personne" : "Annuler les changements de cette fiche", () => { annuler(id); ajoute ? clore() : editer(id); }, "leger"));
  controler();
  ouverte = { id, etat: ajoute && !Object.keys(brouillon.m[id] || {}).some(c => c === "prenom") ? "" : empreinteDe() };
}

/* ---------- Fichier INSEE des décès ---------- */
function verifierInsee(id) {
  const resultat = el("div", { className: "insee" }); resultat.setAttribute("role", "status");
  const jj = d => `${d.slice(6)}/${d.slice(4, 6)}/${d.slice(0, 4)}`, MOIS = "janvier février mars avril mai juin juillet août septembre octobre novembre décembre".split(" ");
  // L'INSEE note 00 un jour ou un mois inconnu
  const enClair = d => d && [+d.slice(6) === 1 ? "1er" : +d.slice(6) || "", MOIS[+d.slice(4, 6) - 1] || "", d.slice(0, 4)].filter(Boolean).join(" ");
  const ROMAINS = "I II III IV V VI VII VIII IX X XI XII XIII XIV XV XVI XVII XVIII XIX XX".split(" ");
  const endroit = e => {
    const a = e.lieu.match(/^Paris (\d+)/);
    if (a || e.lieu === "Paris") return a ? `Paris ${ROMAINS[a[1] - 1]}${a[1] === "1" ? "er" : "e"}` : "Paris";
    return e.lieu && [e.lieu, e.pays && e.pays !== "France" ? e.pays : DEPARTEMENTS[e.departement]].filter(Boolean).join(", ");
  };
  const enNombres = t => { const m = t.match(/^(\d{1,2})(?:er)? (\S+) (\d{4})$/), k = m && MOIS.indexOf(m[2].toLowerCase()); return m && k >= 0 ? `${m[1].padStart(2, "0")}/${String(k + 1).padStart(2, "0")}/${m[3]}` : t.match(/^\d{4}$/)?.[0] || t.match(/^\d{2}\/\d{2}\/\d{4}$/)?.[0] || ""; };
  const lancer = async () => {
    const p = P[id];
    if (!RELAIS) return resultat.replaceChildren(el("p", { textContent: "Aperçu : la recherche sera active sur le site." }));
    if (!p.nom) return resultat.replaceChildren(el("p", { textContent: "Indiquez d'abord le nom de famille." }));
    b.disabled = true; resultat.replaceChildren(el("p", { textContent: "Recherche…" }));
    try {
      await ouvrirEspace();
      const { personnes } = await appelRelais("POST", "/insee", { nom: p.nom, prenom: (p.prenom || "").split(/[ ,(]/)[0], naissance: enNombres(p.naissance?.date || "") });
      if (!personnes.length) return resultat.replaceChildren(el("p", { textContent: "Personne ne correspond. Le décès est peut-être antérieur à 1970 ou à l'étranger, ou le nom est écrit autrement." }));
      resultat.replaceChildren(el("p", { textContent: personnes.length > 1 ? `${personnes.length} personnes possibles. Comparez la date et le lieu de naissance.` : "Une personne trouvée. Comparez la date et le lieu de naissance." }),
        ...personnes.map(x => {
          const connu = p.deces?.date && p.deces.date === enClair(x.deces.date);
          return el("div", { className: "photo" }, el("strong", { textContent: `${x.prenom} ${x.nom}` }),
            el("p", { textContent: `Naissance : ${[enClair(x.naissance.date), endroit(x.naissance)].filter(Boolean).join(", ")}` }), el("p", { textContent: `Décès : ${[enClair(x.deces.date), endroit(x.deces)].filter(Boolean).join(", ")}` }),
            connu ? el("p", { className: "source", textContent: "Déjà dans l'arbre, avec la même date de décès." })
              : bouton("C'est cette personne", () => {
                  const poser = (c, v) => { if (v) modifierChamp(id, c, v); };
                  poser("deces.date", enClair(x.deces.date)); poser("deces.lieu", endroit(x.deces));
                  if (!P[id].naissance?.date) poser("naissance.date", enClair(x.naissance.date));
                  if (!P[id].naissance?.lieu) poser("naissance.lieu", endroit(x.naissance));
                  const insee = "Fichier INSEE des personnes décédées (matchID)";
                  poser("deces.source", insee);
                  // La naissance n'est confirmée que si les deux dates sont les mêmes
                  if (P[id].naissance?.date === enClair(x.naissance.date)) poser("naissance.source", insee);
                  const o = ouverte; ouverte = null; editer(id); ouverte = o;
                }));
        }));
    } catch (e) {
      resultat.replaceChildren(el("p", { textContent: e.statut ? e.message : "Connexion impossible pour le moment." }),
        el("p", {}, "Vous pouvez aussi chercher vous-même sur ", el("a", { href: "https://deces.matchid.io", target: "_blank", rel: "noopener", textContent: "matchID" }), ", puis recopier la date et le lieu ici."));
    }
    finally { b.disabled = false; }
  };
  const b = bouton("Vérifier dans le fichier INSEE", lancer);
  return [el("h3", { textContent: "Décès depuis 1970" }), el("div", { className: "ajouts" }, b), el("p", { className: "source", textContent: "Le nom et la date de naissance sont envoyés au service matchID." }), resultat];
}

/* ---------- Tâches partagées ---------- */
let taches = null, tacheSur = "";
function chargerTaches() {
  if (!taches) $("taches").replaceChildren(el("div", { className: "guide" }, el("p", { textContent: "Chargement…" })));
  agirTaches("GET", "/taches");
}
async function agirTaches(methode, chemin, corps) {
  try { ({ taches, albums } = await appelRelais(methode, chemin, corps)); dessinerTaches(); grouper(); filtrer(); }
  catch (e) {
    const m = el("p", { className: "alerte", textContent: e.statut ? e.message : "Connexion impossible pour le moment." });
    if (e.statut === 409) { await agirTaches("GET", "/taches"); $("taches").firstChild.prepend(m); }
    else if (taches) $("taches").firstChild.prepend(m); else $("taches").replaceChildren(el("div", { className: "guide" }, m));
  }
}
const lienAlbum = a => el("a", { className: "bouton", href: a.adresse, target: "_blank", rel: "noopener noreferrer", textContent: a.titre });
function sectionAlbums() {
  const titre = el("input", { type: "text", id: "album-titre", maxLength: 120, placeholder: "Vacances à Albepierre" }), adresse = el("input", { type: "text", id: "album-adresse", required: true, placeholder: "https://photos.app.goo.gl/…", inputMode: "url" });
  const famille = el("select", { id: "album-famille" }, ...Object.entries(BRANCHES).map(([v, t]) => el("option", { value: v, textContent: t })), el("option", { value: "", textContent: "Toute la famille" }));
  return [el("h2", { textContent: "Albums photo partagés" }),
    ...albums.map(a => el("div", { className: "tache" }, el("div", { className: "ajouts" }, lienAlbum(a), a.creee && confirmer("Retirer", () => agirTaches("POST", "/albums/" + a.id, {}))),
      el("p", { className: "source", textContent: `${BRANCHES[a.famille] || "Toute la famille"}, ajouté par ${a.creee ? "vous" : a.auteur_nom}` }))),
    el("details", {}, el("summary", { textContent: "Ajouter un album Google Photos" }), el("div", { className: "corps" }, el("form", { onsubmit: ev => { ev.preventDefault(); agirTaches("POST", "/albums", { titre: titre.value, famille: famille.value, adresse: adresse.value }); } },
      el("p", { textContent: "Dans Google Photos, ouvrez l'album, touchez Partager, puis copiez le lien." }),
      el("label", {}, el("span", { textContent: "Lien de l'album" }), adresse), el("label", {}, el("span", { textContent: "Titre" }), titre), el("label", {}, el("span", { textContent: "Famille" }), famille),
      el("p", { className: "source", textContent: "Le lien n'est montré qu'à l'équipe, mais toute personne qui le reçoit peut ouvrir l'album." }), el("button", { className: "fort", textContent: "Ajouter l'album" }))))];
}
/* ---------- Journal : chaque contribution racontée en phrases ---------- */
let volet = "taches", entrees = null;
const volets = () => el("div", { className: "vues volets", role: "group" }, ...[["taches", "Tâches"], ["journal", "Journal"], ["albums", "Albums"]].map(([v, t]) => { const b = bouton(t, () => { volet = v; dessinerTaches(); if (v === "journal") chargerJournal(); }); b.setAttribute("aria-pressed", volet === v); return b; }));
async function chargerJournal() {
  try { entrees = (await appelRelais("GET", "/journal")).entrees; } catch (e) { entrees = e.statut ? e.message : "Connexion impossible pour le moment."; }
  if (volet === "journal") dessinerTaches();
}
// Une phrase par personne : « Jean VIALLETELLE : date de décès (1943), métier (agriculteur) »
function enPhrases(changements) {
  const personnes = []; let p = null;
  for (const { detail, texte: t } of changements) {
    if (!detail) {
      const nom = t.replace(/ \([A-Z]{1,2}\d+\)$/, ""), ajout = /^Ajout : /.test(nom);
      p = { nom: ajout ? nom.slice(8) : nom, ajout, trouve: [], corrige: [], autres: [] }; personnes.push(p); continue;
    }
    const m = t.match(/^([^:]+?) : (.*)$/s); if (!m || !p) continue;
    if (/^Photo/.test(m[1])) { p.autres.push("une photo ajoutée"); continue; }
    if (m[1] === "Souvenir audio") { p.autres.push(`un souvenir audio : ${m[2].replace(" (réservé à la famille)", "")}`); continue; }
    if (m[1] === "Souvenir ou remarque") { p.autres.push(`un souvenir : « ${m[2]} »`); continue; }
    if (p.ajout || /^(Source|Sexe|Personne vivante)/.test(m[1])) continue;
    const quoi = m[1].toLowerCase(), [avant, apres] = m[2].includes(" → ") ? m[2].split(" → ") : ["", m[2]];
    if (avant) p.corrige.push(apres === "(effacé)" ? `${quoi} retiré` : `${quoi} : ${apres}, au lieu de ${avant}`); else p.trouve.push(`${quoi} : ${apres}`);
  }
  return personnes.map(p => ({ nom: p.nom, lignes: [p.ajout && "nouvelle personne dans l'arbre", p.trouve.length && "Trouvé — " + p.trouve.join(" ; "), p.corrige.length && "Corrigé — " + p.corrige.join(" ; "), ...p.autres].filter(Boolean) }));
}
function dessinerJournal() {
  if (!Array.isArray(entrees)) return [el("p", { textContent: entrees || "Chargement…" })];
  const jour = d => new Date(d).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const maj = t => t.replace(/(^|[\s-])(\p{Ll})/gu, (_, a, l) => a + l.toUpperCase());
  let dernier = "";
  return entrees.flatMap(e => {
    const [nom, ...reste] = (e.auteur || "").split(", "), phrases = enPhrases(e.changements), j = jour(e.date), titre = j !== dernier ? [el("h3", { textContent: j[0].toUpperCase() + j.slice(1) })] : [];
    dernier = j;
    return [...titre, el("article", { className: "tache" }, e.titre ? el("p", { textContent: "Mise à jour : " + e.titre }) : el("h4", { textContent: phrases.length ? `${maj(nom)} a complété ${phrases.length > 1 ? phrases.length + " fiches" : "une fiche"}` : `${maj(nom)} a contribué` }),
      !e.titre && reste.length > 0 && el("p", { className: "source", textContent: reste.join(", ") }), phrases.length > 0 && el("ul", {}, ...phrases.map(p => el("li", {}, el("strong", { textContent: p.nom }), ...p.lignes.map(l => el("p", { textContent: l[0].toUpperCase() + l.slice(1) }))))))];
  });
}
function dessinerTaches() {
  if (volet !== "taches") return $("taches").replaceChildren(el("div", { className: "guide" }, volets(), ...(volet === "journal" ? [el("h2", { textContent: "Ce qui a changé dans l'arbre" }), ...dessinerJournal()] : sectionAlbums())));
  const sur = el("select", { id: "tache-personne" }, el("option", { value: "", textContent: "Personne en particulier" }),
    ...Object.keys(BASE.personnes).filter(i => !BASE.personnes[i].vivant).sort((a, b) => nomComplet(BASE.personnes[a]).localeCompare(nomComplet(BASE.personnes[b]), "fr")).map(i => el("option", { value: i, textContent: nomComplet(BASE.personnes[i]) })));
  sur.value = tacheSur;
  const titre = el("input", { type: "text", id: "tache-titre", required: true, maxLength: 200, placeholder: "Trouver l'acte de naissance de…" }), detail = el("textarea", { id: "tache-detail", rows: 3, maxLength: 2000 });
  const f = el("form", { onsubmit: ev => { ev.preventDefault(); tacheSur = ""; agirTaches("POST", "/taches", { titre: titre.value, detail: detail.value, personne: sur.value }); } },
    el("label", {}, el("span", { textContent: "Que faut-il trouver ?" }), titre), el("label", {}, el("span", { textContent: "Sur qui ?" }), sur), el("label", {}, el("span", { textContent: "Précisions (facultatif)" }), detail),
    el("p", { className: "source", textContent: "Visible par toute l'équipe. N'écrivez rien sur une personne vivante." }), el("button", { className: "fort", textContent: "Ajouter la tâche" }));
  const agir = (t, action, plus) => agirTaches("POST", "/taches/" + t.id, { action, ...plus });
  const fiche = t => {
    const resultat = el("textarea", { rows: 3, maxLength: 2000 }), fin = el("div", { hidden: true }, el("label", {}, el("span", { textContent: "Qu'avez-vous trouvé ? (même si c'est rien)" }), resultat), bouton("Terminer la tâche", () => agir(t, "terminer", { resultat: resultat.value }), "fort"));
    return el("article", { className: "tache" }, el("h4", { textContent: t.titre }), t.detail && el("p", { textContent: t.detail }), t.resultat && el("p", { textContent: "Résultat : " + t.resultat }),
      el("p", { className: "source", textContent: [t.responsable_nom && (t.statut === "faite" ? "Faite par " : "Suivie par ") + (t.miennes ? "vous" : t.responsable_nom), t.auteur_nom && "ajoutée par " + (t.creee ? "vous" : t.auteur_nom)].filter(Boolean).join(", ") }),
      el("div", { className: "ajouts" }, t.statut === "a-faire" && bouton("Je m'en occupe", () => agir(t, "prendre")), t.statut !== "faite" && (t.miennes || t.statut === "a-faire") && bouton("C'est fait", () => { fin.hidden = false; resultat.focus(); }),
        t.statut === "en-cours" && t.miennes && bouton("Laisser à quelqu'un d'autre", () => agir(t, "laisser")), t.statut === "faite" && bouton("Rouvrir", () => agir(t, "rouvrir")),
        BASE.personnes[t.personne] && !BASE.personnes[t.personne].vivant && bouton("Voir " + nomComplet(BASE.personnes[t.personne]), () => { montrer("arbre"); aller(t.personne); }), t.creee && confirmer("Supprimer", () => agir(t, "supprimer"))), fin);
  };
  const groupe = (nom, l) => l.length ? [el("h3", { textContent: `${nom} (${l.length})` }), ...l.map(fiche)] : [];
  $("taches").replaceChildren(el("div", { className: "guide" }, volets(), el("h2", { textContent: "Les recherches à se partager" }),
    ...groupe("En cours", taches.filter(t => t.statut === "en-cours")), ...groupe("À faire", taches.filter(t => t.statut === "a-faire")),
    el("details", { open: !!tacheSur }, el("summary", { textContent: "Ajouter une tâche" }), el("div", { className: "corps" }, f)), ...groupe("Faites", taches.filter(t => t.statut === "faite"))));
  if (tacheSur) { titre.focus(); $("taches").querySelector("details").scrollIntoView(); }
}

/* ---------- Souvenirs audio ---------- */
// Le fichier n'est chargé que si on veut l'écouter
function lecteur(x) {
  const boite = el("div", { className: "lecteur" }), poser = a => { const l = el("audio", { controls: true, src: a }); boite.replaceChildren(l); return l; };
  if (apercus.has(x.id || x.fichier)) poser(apercus.get(x.id || x.fichier));
  else {
    const b = bouton("Écouter", async () => {
      b.disabled = true; b.textContent = "Chargement…";
      try { poser(await adresseAudio(x)).play().catch(() => {}); } catch { b.disabled = false; b.textContent = "Réessayer"; }
    });
    boite.append(b);
  }
  return boite;
}
function souvenirsEditables(id) {
  const etat = el("p", { className: "alerte", id: "etat-audio" }); etat.setAttribute("role", "status");
  const refaire = () => { const y = $("fiche").scrollTop; actualiser(); const o = ouverte; ouverte = null; editer(id); ouverte = o; $("fiche").scrollTop = y; };
  const choix = el("input", { type: "file", accept: "audio/*,.m4a,.mp3,.aac,.ogg,.opus,.wav,.webm", id: "champ-audio", className: "invisible" });
  choix.onchange = async () => {
    const f = choix.files[0]; if (!f) return;
    choix.disabled = true; etat.textContent = "Envoi de l'enregistrement…";
    let erreur = "";
    try { await ajouterAudio(f, id, n => etat.textContent = `Envoi de l'enregistrement : ${n} %. Gardez cette page ouverte.`); } catch (e) { erreur = e.message; }
    if (ouverte?.id !== id) { actualiser(); return; }
    refaire(); $("etat-audio").textContent = erreur;
  };
  return [el("h3", { textContent: "Souvenirs audio" }), el("p", { className: "source", textContent: "Une note vocale, un entretien, une chanson. Seule la famille approuvée pourra l'écouter." }),
    ...brouillon.s.filter(x => x.de === id).map(x => {
      const champ = (c, titre, exemple) => el("label", {}, el("span", { textContent: titre }), el("input", { type: "text", value: x[c], placeholder: exemple, oninput: ev => { x[c] = ev.target.value; enregistrer(); actualiser(); marquer(id); } }));
      return el("div", { className: "photo" }, lecteur(x), champ("titre", "De quoi parle-t-il ?", "Les étés à Angles-sur-l'Anglin"), champ("qui", "Qui parle ?", "Tante Paulette, en 1985"),
        el("label", { className: "case" }, el("span", { textContent: "La personne enregistrée est d'accord, ou elle est décédée (obligatoire)" }), el("input", { type: "checkbox", checked: x.accord, onchange: ev => { x.accord = ev.target.checked; enregistrer(); actualiser(); marquer(id); } })),
        bouton("Retirer l'enregistrement", () => { brouillon.s = brouillon.s.filter(y => y !== x); enregistrer(); refaire(); }, "leger"));
    }),
    el("label", { className: "bouton-fichier" }, "Ajouter un fichier audio", choix), etat];
}

function photosEditables(id) {
  const etat = el("p", { className: "alerte" }); etat.setAttribute("role", "status");
  const refaire = () => { const y = $("fiche").scrollTop; enregistrer(); actualiser(); const o = ouverte; ouverte = null; editer(id); ouverte = o; $("fiche").scrollTop = y; };
  const choix = el("input", { type: "file", accept: "image/*", multiple: true, id: "champ-photo", className: "invisible" });
  choix.onchange = async () => {
    const fichiers = [...choix.files], echecs = [];
    choix.disabled = true;
    for (const [i, f] of fichiers.entries()) {
      etat.textContent = fichiers.length > 1 ? `Ajout de la photo ${i + 1} sur ${fichiers.length}…` : "Ajout de la photo…";
      try { await ajouterPhoto(f, id); } catch (e) { echecs.push(e.message); }
    }
    actualiser();
    if (ouverte?.id !== id) return; // la fiche a été quittée pendant l'envoi
    refaire();
    if (echecs.length) $("etat-photos").textContent = [...new Set(echecs)].join(" ");
  };
  etat.id = "etat-photos";
  const deja = (officielle(id)?.photos || []).map(x => ({ ...x, principale: false }));
  return [el("h3", { textContent: "Photos" }), deja.length ? galerie(deja) : null,
    ...brouillon.p.filter(x => x.de === id).map(x => {
      const champ = (c, titre, exemple) => el("label", {}, el("span", { textContent: titre }), el("input", { type: "text", value: x[c], placeholder: exemple, oninput: ev => { x[c] = ev.target.value; enregistrer(); actualiser(); marquer(id); } }));
      const coche = (c, titre, change) => el("label", { className: "case" }, el("span", { textContent: titre }), el("input", { type: "checkbox", checked: x[c], onchange: ev => change(ev.target.checked) }));
      return el("div", { className: "photo" }, vignette({ ...x, brouillon: true }),
        champ("legende", "Légende", "Édouard au violon, avec son frère"), champ("date", "Date", "vers 1925"),
        coche("principale", "Photo principale de cette personne", v => { for (const y of brouillon.p) if (y.de === id) y.principale = false; x.principale = v; refaire(); }),
        !P[id].vivant && !P[id].dit_vivant && coche("publiable", "Aucune personne vivante n'est visible : la photo peut être publiée", v => { x.publiable = v; enregistrer(); }),
        el("p", { className: "source", textContent: P[id].vivant || P[id].dit_vivant ? "Seule la famille approuvée verra cette photo." : "Sans cette dernière case, la photo reste dans les archives privées de la famille." }),
        bouton("Retirer la photo", () => { brouillon.p = brouillon.p.filter(y => y !== x); refaire(); }, "leger"));
    }),
    el("label", { className: "bouton-fichier" }, "Ajouter des photos", choix), etat];
}

/* ---------- Le lien entre deux personnes ---------- */
let chemin = []; // personnes mises en avant dans l'arbre
function choisirSecond(id) {
  clore(); premier = id;
  barreLien();
}
function barreLien() {
  const b = $("choix-lien");
  b.hidden = !premier;
  if (premier) b.replaceChildren(el("strong", { textContent: `Touchez une autre personne pour voir son lien avec ${nomComplet(P[premier])}` }), bouton("Annuler", () => { premier = null; barreLien(); }));
}
function montrerLien(a, b) {
  barreLien();
  if (a === b) { ouvrir(a); return; }
  const r = lienEntre(a, b), masque = [a, b].some(i => P[i].vivant && !P[i].prenom);
  const choix = (quel, v) => {
    const s = el("select", { id: "lien-" + quel }, ...Object.keys(P).filter(i => !P[i].vivant || P[i].prenom).sort((x, y) => nomComplet(P[x]).localeCompare(nomComplet(P[y]), "fr")).map(i => el("option", { value: i, textContent: nomComplet(P[i]) + (P[i].naissance?.annee ? ` (${P[i].naissance.annee})` : "") })));
    s.value = v; s.onchange = () => montrerLien(quel === "a" ? s.value : a, quel === "b" ? s.value : b);
    return s;
  };
  panneau("Leur lien", "neutre",
    masque ? null : el("label", {}, el("span", { textContent: "Entre" }), choix("a", a)), masque ? null : el("label", {}, el("span", { textContent: "et" }), choix("b", b)),
    el("p", { className: "reponse", textContent: r.phrase }),
    r.communs.length > 0 && el("p", { textContent: (r.communs.length > 1 ? "Ancêtres communs : " : "Ancêtre commun : ") + r.communs.map(i => nomComplet(P[i])).join(" et ") }),
    r.chemin.length > 2 && el("h3", { textContent: "Le chemin" }),
    r.chemin.length > 2 && el("ol", { className: "chemin" }, ...r.chemin.map((x, i) => el("li", {}, P[x].vivant && !P[x].prenom ? "Personne vivante" : bouton(nomComplet(P[x]), () => aller(x), "leger"), i < r.chemin.length - 1 ? el("span", { className: "source", textContent: etape(x, r.chemin[i + 1]) }) : null))));
  chemin = r.chemin; montrer("arbre"); filtrer();
  const vusIci = chemin.filter(x => pos[x]);
  if (vusIci.length) centrer(vusIci[Math.floor(vusIci.length / 2)]);
}

/* ---------- Comparer avec l'arbre officiel ---------- */
const aRevoir = new Map(); // en relecture : lignes sur lesquelles poser une question
function questionARevoir(cle, sujet) {
  const b = bouton(aRevoir.has(cle) ? "Ne plus demander" : "À revoir", () => { aRevoir.has(cle) ? aRevoir.delete(cle) : aRevoir.set(cle, sujet); comparer(); });
  b.setAttribute("aria-label", `${b.textContent} : ${sujet}`);
  return b;
}
function demandeDeCorrection() {
  const texte = el("textarea", { rows: 5, id: "demande-correction", value: "Pouvez-vous vérifier ces points ?\n" + [...aRevoir.values()].map(t => "- " + t).join("\n") });
  const copie = bouton("Copier la demande", () => navigator.clipboard.writeText(texte.value).then(() => copie.textContent = "Demande copiée", () => texte.select()), "fort");
  return el("div", { className: "photo corps" }, el("h3", { textContent: "Demander une correction" }), texte, copie,
    el("p", { className: "source" }, "Collez-la en commentaire de la ", el("a", { href: "https://github.com/papapel/genealogie/pulls", target: "_blank", rel: "noopener", textContent: "pull request" }), ", sans fusionner. La personne verra votre message sur le site."));
}
function comparer() {
  const n = nombre(), changements = apres ? resume() : [];
  $("vue-comparer").hidden = !apres;
  $("vue-comparer").textContent = n ? `Comparer (${n})` : "Comparer";
  const colonne = (classe, texte) => el("div", { className: classe, textContent: texte });
  $("comparer").replaceChildren(el("div", { className: "meld" },
    changements.length ? el("div", { className: "rang tetes" }, el("strong", { textContent: "Arbre officiel" }), el("strong", { textContent: relecture ? "Proposition" : "Ma version" })) : el("p", { className: "vide", textContent: "Aucune différence avec l'arbre officiel pour l'instant." }),
    relecture && aRevoir.size > 0 && demandeDeCorrection(),
    ...changements.map(c => el("section", {},
      el("h2", {}, c.nom + " ", c.ajout && el("small", { textContent: c.ajout })),
      ...(P[c.id] ? encadreAlertes(c.id) : []),
      ...(c.lignes.length ? c.lignes : c.photos.length || c.audios.length ? [] : [{ titre: "Fiche", avant: "", apres: "à compléter" }]).map(l => el("div", { className: "rang" },
        colonne("avant", ""), colonne("apres", ""))).map((rang, i) => {
          const l = c.lignes[i] || { titre: "Fiche", avant: "", apres: "à compléter" };
          rang.children[0].append(el("span", { className: "source", textContent: l.titre }), el("p", { textContent: l.avant || (c.ajout ? "N'existe pas" : "Vide") }));
          rang.children[1].append(el("span", { className: "source", textContent: l.titre }), el("p", { textContent: l.apres }));
          if (!relecture && l.champ && !c.ajout) {
            const b = bouton("Rétablir", () => { modifierChamp(c.id, l.champ, l.avant); enregistrerFiche("Retour à l'arbre officiel : " + c.nom); });
            b.setAttribute("aria-label", `Rétablir : ${l.titre}`);
            rang.children[1].append(b);
          }
          if (relecture && l.champ) rang.children[1].append(questionARevoir(c.id + l.champ, `${c.nom}, ${l.titre.toLowerCase()} : ${l.apres}`));
          return rang;
        }),
      ...c.photos.map(x => el("div", { className: "rang" },
        el("div", { className: "avant" }, el("span", { className: "source", textContent: "Photo" }), el("p", { textContent: "N'existe pas" })),
        el("div", { className: "apres" }, el("span", { className: "source", textContent: x.principale ? "Photo principale" : "Photo" }), vignette({ ...x, brouillon: true }),
          el("p", { textContent: legendeDe(x) || "Sans légende" }), el("p", { className: "source", textContent: (x.publiable ? "Visible sur le site" : "Reste privée") + (relecture ? ". L'image se trouve dans la pull request." : "") })))),
      ...c.audios.map(x => el("div", { className: "rang" },
        el("div", { className: "avant" }, el("span", { className: "source", textContent: "Souvenir audio" }), el("p", { textContent: "N'existe pas" })),
        el("div", { className: "apres" }, el("span", { className: "source", textContent: "Souvenir audio, réservé à la famille" }), el("p", { textContent: [x.titre || "Sans titre", x.qui].filter(Boolean).join(", ") }), relecture ? el("p", { className: "source", textContent: "À écouter depuis la pull request." }) : lecteur(x)))),
      el("div", { className: "ajouts" }, bouton("Voir dans l'arbre", () => { montrer("arbre"); aller(c.id); }),
        !relecture && c.ajout ? bouton("Retirer cette personne", () => { annuler(c.id); enregistrerFiche("Personne retirée : " + c.nom); }) : "")))));
}

/* ---------- Demander la validation ---------- */
function validation() {
  if (!nombre()) return panneau("Rien à valider pour l'instant", "neutre", el("p", { textContent: "Touchez une personne de l'arbre pour compléter sa fiche ou lui ajouter un proche." }));
  const champ = (id, titre, props = {}, type = "input") => el("label", {}, el("span", { textContent: titre }), el(type, { id: "moi-" + id, name: id, required: true, value: compte?.[id] || "", ...props }));
  const etat = el("p", { className: "alerte" }); etat.setAttribute("role", "status");
  const envoi = el("button", { className: "fort", textContent: "Demander la validation", disabled: !RELAIS || sansAccord().length > 0 });
  if (!RELAIS) etat.textContent = "Aperçu : l'envoi sera actif après la mise en service.";
  const f = el("form", {},
    champ("prenom", "Prénom", { type: "text", autocomplete: "given-name", maxLength: 80 }),
    champ("nom", "Nom", { type: "text", autocomplete: "family-name", maxLength: 80 }),
    champ("courriel", "Adresse mail", { type: "email", autocomplete: "email", maxLength: 200 }),
    champ("parente", "Lien avec la famille", { type: "text", placeholder: "Petite-fille de Charles Buntschu", maxLength: 300 }),
    champ("message", "Message (facultatif)", { required: false, rows: 3, value: "", maxLength: 2000 }, "textarea"),
    el("label", { className: "case" }, el("span", { textContent: "J'accepte que ces informations soient conservées pour suivre ma contribution. Elles ne seront pas publiées." }), el("input", { type: "checkbox", required: true })),
    envoi, etat);
  f.onsubmit = async ev => {
    ev.preventDefault();
    const d = Object.fromEntries(new FormData(f));
    envoi.disabled = true; etat.textContent = "Envoi…";
    try {
      await demanderValidation({ ...d, accord: true });
      barre();
      panneau("Merci " + d.prenom, "neutre", el("p", { textContent: "Votre contribution est envoyée. Elle apparaîtra dans l'arbre de la famille après validation." }),
        el("p", { textContent: "Vous pouvez continuer à la compléter en attendant." }), ...autreAppareil());
    } catch (e) { etat.textContent = e.statut === undefined ? "Connexion impossible. Réessayez dans un instant." : e.message; envoi.disabled = false; }
  };
  const n = nombre();
  panneau("Demander la validation", "neutre", el("p", { textContent: `${n > 1 ? n + " fiches ont" : "Une fiche a"} changé. Dites-nous qui vous êtes : votre contribution sera relue avant d'entrer dans l'arbre.` }), aPreciser(), datesDouteuses(), ...sansAccord(), f);
}
function encadreAlertes(id) {
  const l = incoherences(id);
  return l.length ? [el("div", { className: "photo attention" }, el("strong", { textContent: "Date à vérifier" }), ...l.map(t => el("p", { textContent: t })))] : [];
}
function datesDouteuses() {
  const l = touches().filter(i => P[i] && incoherences(i).length);
  return l.length > 0 && el("div", { className: "photo attention" }, el("strong", { textContent: "Des dates à vérifier" }), el("p", { textContent: "Elles semblent impossibles. Une faute de frappe, peut-être ?" }), el("div", { className: "ajouts" }, ...l.map(i => bouton(nomComplet(P[i]), () => { montrer("arbre"); aller(i); }))));
}
function sansAccord() {
  const l = [...new Set(brouillon.s.filter(x => !x.accord).map(x => x.de))];
  return l.length ? [el("div", { className: "photo attention" }, el("strong", { textContent: "Il manque un accord" }), el("p", { textContent: "Avant l'envoi, cochez que la personne enregistrée est d'accord, ou retirez l'enregistrement." }), el("div", { className: "ajouts" }, ...l.map(i => bouton(nomComplet(P[i]), () => { montrer("arbre"); aller(i); }))))] : [];
}
function aPreciser() {
  const l = lieuxAPreciser();
  return l.length > 0 && el("div", { className: "photo" }, el("strong", { textContent: "Des lieux à préciser" }), el("p", { textContent: "Il manque le département ou le pays. Si vous ne le connaissez pas, vous pouvez envoyer quand même." }),
    el("div", { className: "ajouts" }, ...l.map(x => bouton(`${x.lieu} (${nomComplet(P[x.id])})`, () => { montrer("arbre"); aller(x.id); }))));
}
function autreAppareil() {
  if (!lien) return [el("p", { textContent: "Votre travail est gardé sur cet appareil." })];
  const adresse = adresseVue() + "#lien-" + lien, copie = bouton("Copier mon lien", () => navigator.clipboard.writeText(adresse).then(() => copie.textContent = "Lien copié", () => copie.textContent = "Copiez-le ci-dessous"));
  return [el("h3", { textContent: "Continuer plus tard ou ailleurs" }),
    el("p", { textContent: "Votre travail vous attend sur cet appareil. Pour le retrouver sur un autre, gardez votre lien personnel et ne le transmettez à personne." }),
    el("div", { className: "ajouts" }, copie, el("a", { className: "bouton", textContent: "Me l'envoyer par mail", href: `mailto:${encodeURIComponent(compte?.courriel || "")}?subject=${encodeURIComponent("Mon lien pour l'arbre de la famille")}&body=${encodeURIComponent(adresse)}` })),
    el("p", { className: "source", textContent: adresse })];
}
const STATUTS = { "en-attente": "En attente de validation", acceptee: "Acceptée", "non-retenue": "Non retenue" };
function monHistorique() {
  const liste = el("div", {}, el("p", { textContent: "Chargement…" }));
  const afficher = async () => {
    if (!lien) return liste.replaceChildren(el("p", { textContent: "Vous n'avez pas encore envoyé de contribution." }));
    try {
      const { contributions } = await appelRelais("GET", "/historique");
      const jour = d => new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
      liste.replaceChildren(...(contributions.length ? contributions.map((c, i) => el("details", { open: i === 0, className: "envoi " + c.statut },
        el("summary", {}, el("strong", { textContent: STATUTS[c.statut] }), ` · ${jour(c.envoyee)}`),
        ...(c.changements.length ? c.changements.map(l => el("p", { className: l.detail ? "detail" : "", textContent: l.texte })) : [el("p", { textContent: "Le détail arrive dans une minute." })]),
        ...c.messages.map(m => el("p", { className: "source", textContent: "Réponse : " + m })))) : [el("p", { textContent: "Vous n'avez pas encore envoyé de contribution." })]));
    } catch (e) { liste.replaceChildren(el("p", { textContent: e.statut ? e.message : "Connexion impossible pour le moment." })); }
  };
  afficher();
  return [el("h3", { textContent: "Mes contributions" }), liste];
}
function monTravail() {
  panneau("Mon travail", "neutre", ...autreAppareil(),
    el("h3", { textContent: "Arrêter" }),
    confirmer("Effacer mon travail de cet appareil", () => { deconnecter(); etatCompte = ""; modeContribution(false); }),
    ...monHistorique());
}
function confirmer(texte, action) {
  const b = bouton(texte, () => { if (b.dataset.sur) return action(); b.dataset.sur = "oui"; b.textContent = "Confirmer : " + texte.toLowerCase(); }, "leger");
  return b;
}

let etatCompte = "", conflit = null;
signaler = (etat, detail) => {
  etatCompte = { enregistre: "Enregistré", attente: "Enregistrement…", "hors-ligne": "Hors ligne : gardé sur cet appareil", refus: "Gardé sur cet appareil", conflit: "Modifié sur un autre appareil" }[etat];
  conflit = etat === "conflit" ? detail : null;
  if (etat === "refus") { compte = null; panneau("Lien personnel refusé", "neutre", el("p", { textContent: `${detail} Ce que vous avez fait sur cet appareil est conservé.` })); }
  barre();
};

function barre() {
  const n = nombre(), b = $("barre"), reprise = !apres && !relecture && n;
  $("contribuer").hidden = apres;
  $("vue-taches").hidden = !compte;
  if (!compte && vueActive === "taches") montrer("arbre");
  $("contribuer").textContent = reprise ? "Reprendre ma contribution" : "Contribuer";
  b.hidden = !apres;
  if (!apres) return;
  if (conflit) {
    const choisir = ici => { const c = conflit; ouverte = null; clore(); resoudre(c, ici); conflit = null; actualiser(); };
    return b.replaceChildren(el("div", {}, el("strong", { textContent: "Votre travail a aussi été modifié sur un autre appareil." })),
      bouton("Garder cette version", () => choisir(true)), bouton("Prendre l'autre version", () => choisir(false), "fort"));
  }
  if (relecture) return b.replaceChildren(
    el("div", {}, el("strong", { textContent: brouillon.auteur ? "Proposition de " + brouillon.auteur : "Proposition" }), el("span", { textContent: n > 1 ? `${n} fiches changées` : "1 fiche changée" })),
    bouton("Quitter la relecture", () => { history.replaceState(null, "", location.pathname + location.search); $("fiche").hidden = true; charger(); montrer("arbre"); actualiser(); }));
  const suite = { "en-attente": "Validation demandée. Vous pouvez encore compléter.", acceptee: "Votre contribution a été acceptée, merci !", "non-retenue": "Votre demande n'a pas été retenue. Vous pouvez la reprendre." }[compte?.statut];
  b.replaceChildren(
    el("div", {}, el("strong", { textContent: suite || "Vous modifiez votre copie de l'arbre" }),
      el("span", { textContent: [n ? (n > 1 ? `${n} fiches changées` : "1 fiche changée") : "Touchez une personne pour commencer", n ? etatCompte || "Gardé sur cet appareil" : ""].filter(Boolean).join(" · ") }),
      ...(compte?.messages || []).map(m => el("p", { textContent: "Réponse : " + m }))),
    bouton("Quitter", () => modeContribution(false)), bouton("Mon travail", monTravail),
    bouton(compte?.statut === "en-attente" ? "Envoyer un complément" : "Demander la validation", validation, "fort"));
}

/* ---------- Fiche ---------- */
const marquer = id => { for (const c of document.querySelectorAll(".carte")) c.setAttribute("aria-current", c.dataset.id === id); };
function ouvrir(id) {
  if (apres && !relecture && accessible(id)) { editer(id); marquer(id); placerVue(id); return; }
  quitterFiche(); oublierChemin();
  const p = P[id], fiche = $("fiche"), corps = el("div", { className: "corps" });
  const fermer = el("button", { id: "fermer", type: "button", textContent: "×", onclick: clore });
  fermer.setAttribute("aria-label", "Fermer la fiche");
  const bandeau = el("div", { className: "bandeau " + (p.branche ? "b-" + p.branche : "neutre") }, fermer, el("h2", { textContent: nomComplet(p) }));
  const bloc = (titre, ...lignes) => { lignes = lignes.filter(Boolean); if (lignes.length) corps.append(el("h3", { textContent: titre }), ...lignes); };
  const para = (t, classe = "") => t ? el("p", { textContent: t, className: classe }) : null;
  const lieuDate = ev => [ev.date, ev.lieu].filter(Boolean).join(", ");

  if (p.vivant) corps.append(para(p.prenom ? "Personne vivante : seule la famille approuvée voit cette fiche." : "Les informations sur les personnes vivantes ne sont pas publiées sur ce site.", "source"));
  if (!p.vivant || p.prenom) {
    const portrait = p.photos?.find(x => x.principale);
    if (portrait) bandeau.append(el("button", { type: "button", className: "visage", ariaLabel: "Agrandir la photo", onclick: () => agrandir(p.photos, portrait) }, vignette(portrait)));
    if (p.usuel) bandeau.append(para(`État civil : ${p.prenom}`));
    if (p.metier) bandeau.append(para(p.metier));
    for (const [titre, ev] of [["Naissance", p.naissance], ["Décès", p.deces]])
      if (ev) bloc(titre, para(lieuDate(ev)), ev.verifie && el("p", { className: "verifie", textContent: "✓ Vérifié" }), para(ev.note), para(ev.source && "Source : " + ev.source, "source"));
    bloc("Résidence", para(p.residence));
  }
  for (const u of unions[id] || []) if (F[u].mariage) {
    const m = F[u].mariage;
    bloc("Mariage", para(lieuDate(m)), m.verifie && el("p", { className: "verifie", textContent: "✓ Vérifié" }), para(m.source && "Source : " + m.source, "source"));
  }
  if (!p.vivant) bloc("Notes", para(p.note));
  const autres = (p.photos || []).filter(x => !x.principale);
  if (autres.length) bloc("Photos", galerie(autres));
  bloc("Souvenirs audio", ...(souvenirs[id] || []).map(x => el("div", { className: "photo" }, el("strong", { textContent: x.titre || "Souvenir" }), x.qui && el("p", { className: "source", textContent: x.qui }), lecteur(x))));
  bloc("Souvenir ou remarque proposé", para(p.ajout), para(p.ajout && p.source && "Source : " + p.source, "source"));
  if (p.dit_vivant) bloc("Personne vivante", para("Ses informations ne seront pas publiées."));

  const liens = (titre, ids) => ids.length && bloc(titre, el("ul", {}, ...ids.map(x =>
    el("li", {}, P[x].vivant && !P[x].prenom ? "Personne vivante" : el("button", { type: "button", textContent: nomComplet(P[x]), onclick: () => aller(x) })))));
  liens("Parents", parents(id));
  liens(conjoints(id).length > 1 ? "Conjoints" : "Conjoint", conjoints(id));
  liens("Enfants", enfants(id).sort(parNaissance));
  liens("Frères et sœurs", fratrie(id).sort(parNaissance));
  if (!p.vivant && !relecture && id !== centre) corps.append(el("h3", { textContent: "Sa famille" }), el("div", { className: "ajouts" }, bouton("Quel est son lien avec…", () => choisirSecond(id)), bouton("Centrer l'arbre sur cette personne", () => centrerSur(id))));
  if (p.vivant || id === centre) corps.append(el("div", { className: "ajouts" }, (!p.vivant || p.prenom) && bouton("Quel est son lien avec…", () => choisirSecond(id))));
  if (p.vivant && apres && !relecture) corps.append(el("p", { className: "source", textContent: "Pour compléter cette fiche ou lui ajouter un proche, demandez l'accès famille à la personne qui gère l'arbre." }));
  if (p.sosa) corps.append(el("h3", { textContent: "Numéro Sosa" }), para(String(p.sosa)));

  fiche.replaceChildren(bandeau, corps);
  fiche.hidden = false; fiche.scrollTop = 0; fiche.focus({ preventScroll: true });
  marquer(id);
  placerVue(id);
}
function placerVue(id) {
  if (!$("arbre").hidden && pos[id]) {
    centrer(id);
    // Sur téléphone, la fiche couvre le bas : remonter la carte dans la partie visible
    if (matchMedia("(max-width:800px)").matches) defile.scrollTop = Y(id) * z - 24;
  }
}
function clore() {
  quitterFiche(); oublierChemin();
  const actif = document.querySelector("section:not([hidden]) .carte[aria-current=true]");
  $("fiche").hidden = true;
  for (const c of document.querySelectorAll(".carte")) c.removeAttribute("aria-current");
  if (!relecture) history.replaceState(null, "", location.pathname + location.search);
  actif?.focus({ preventScroll: true });
}
addEventListener("keydown", ev => { if (ev.key === "Escape" && !$("visionneuse").open && !$("fiche").hidden) clore(); });
const suivreLien = () => {
  if (location.hash.startsWith("#brouillon-")) { charger(); $("fiche").hidden = true; actualiser(); montrer("comparer"); return; }
  const id = location.hash.slice(1); if (Object.hasOwn(P, id)) ouvrir(id);
};
addEventListener("hashchange", suivreLien);

charger();
if (!relecture) centre = lireCentre();
actualiser();
cadrer();
if (innerWidth <= 800 && !centre) defile.scrollLeft = 0;
if (relecture) montrer("comparer"); else suivreLien();
connecter().then(change => { if (change) { $("fiche").hidden = true; ouverte = null; actualiser(); if (!apres || vueActive !== "taches") appelRelais("GET", "/taches").then(o => { ({ taches, albums } = o); grouper(); filtrer(); }, () => {}); } }).then(async () => { if (compte && await chargerFamille()) actualiser(); });
}
