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
  if (!x.brouillon) i.src = `photos/${x.id}.jpg`;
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
const aller = id => {
  if (!relecture && location.hash !== "#" + id) history.pushState(null, "", "#" + id);
  ouvrir(id); // tout de suite : une frappe rapide ne doit pas tomber dans la fiche précédente
};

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

const VUES = ["arbre", "familles", "guide", "taches", "comparer"];
let vueActive = "arbre";
function montrer(vue) {
  vueActive = vue;
  for (const v of VUES) {
    $(v).hidden = v !== vue;
    $("vue-" + v).setAttribute("aria-pressed", v === vue);
  }
}
for (const v of VUES) $("vue-" + v).onclick = () => { if (v !== "arbre" && v !== "familles") clore(); montrer(v); if (v === "taches") chargerTaches(); };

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
const indexer = () => texte = Object.fromEntries(Object.entries(P).map(([id, p]) => [id, p.vivant ? "" : simple([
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
}
const nombre = () => touches().length;
const empreinteDe = () => JSON.stringify([brouillon.a, brouillon.m, brouillon.p]);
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
  const avant = lireChamp(BASE.personnes[id], c), m = brouillon.m[id] ||= {};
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
  brouillon.m[id] = { ...(nom && { nom }), ...(sexe && { sexe }) };
  enregistrer(); actualiser(); editer(id); placerVue(id); $("champ-prenom").focus({ preventScroll: true });
}
// Retire une personne ajoutée (et celles qui en dépendent), ou annule les changements d'une fiche
function annuler(id) {
  const retires = new Set([id]);
  if (brouillon.a.some(x => x.id === id)) for (const x of brouillon.a) if (retires.has(x.de)) retires.add(x.id);
  brouillon.a = brouillon.a.filter(x => !retires.has(x.id));
  for (const x of retires) delete brouillon.m[x];
  brouillon.p = brouillon.p.filter(x => !retires.has(x.de));
  enregistrer(); actualiser();
}

// Tant qu'une fiche est ouverte, seul le brouillon change ; quand on la quitte, un commit est créé
let ouverte = null;
function quitterFiche() {
  if (!ouverte) return;
  const { id, etat } = ouverte;
  ouverte = null;
  if (empreinteDe() !== etat) enregistrerFiche(P[id] ? "Fiche de " + nomComplet(P[id]) : "Personne retirée");
}
function panneau(titre, classe, ...contenu) {
  quitterFiche();
  const fermer = bouton("×", clore); fermer.id = "fermer"; fermer.setAttribute("aria-label", "Fermer");
  $("fiche").replaceChildren(el("div", { className: "bandeau " + classe }, fermer, el("h2", { textContent: titre })), el("div", { className: "corps" }, ...contenu.filter(Boolean)));
  $("fiche").hidden = false; $("fiche").scrollTop = 0; $("fiche").focus({ preventScroll: true });
}

function editer(id) {
  const p = P[id], ajoute = brouillon.a.find(x => x.id === id), couleur = p.branche ? "b-" + p.branche : "neutre";
  const champ = c => {
    const i = c === "ajout" ? el("textarea", { rows: 4 })
      : c === "sexe" ? el("select", {}, el("option", { value: "", textContent: "Non précisé" }), el("option", { value: "F", textContent: "Femme" }), el("option", { value: "M", textContent: "Homme" }))
      : el("input", { type: c === "vivant" ? "checkbox" : "text", autocomplete: "off" });
    i.id = "champ-" + c.replace(".", "-");
    const v = brouillon.m[id]?.[c] ?? lireChamp(BASE.personnes[id], c);
    if (c === "vivant") i.checked = v === "oui"; else i.value = v;
    if (c.endsWith("date")) i.placeholder = "3 mai 1900, vers 1880…";
    if (c.endsWith(".source")) i.placeholder = "Acte de la mairie de…, livret de famille…";
    if (c === "source") i.placeholder = "Souvenir, acte, livret de famille…";
    i.oninput = () => modifierChamp(id, c, c === "vivant" ? (i.checked ? "oui" : "") : i.value);
    return el("label", { className: c === "vivant" ? "case" : "" }, el("span", { textContent: CHAMPS[c] }), i);
  };
  const f = F[familleDe[id]];
  const proches = [["pere", "Son père", !f?.pere], ["mere", "Sa mère", !f?.mere], ["conjoint", "Un conjoint", true], ["enfant", "Un enfant", true], ["fratrie", "Un frère ou une sœur", true]];
  panneau(ajoute ? "Nouvelle personne" : nomComplet(p), couleur,
    ajoute && el("p", { className: "source", textContent: `${LIENS[ajoute.lien]} ${nomComplet(P[ajoute.de])}` }),
    ...Object.keys(CHAMPS).filter(c => ajoute || c !== "sexe" && c !== "vivant").map(champ),
    ...verifierInsee(id),
    ...photosEditables(id),
    p.note && el("h3", { textContent: "Déjà dans l'arbre" }), p.note && el("p", { textContent: p.note }),
    el("h3", { textContent: "Ajouter un proche" }),
    el("div", { className: "ajouts" }, ...proches.filter(x => x[2]).map(([l, t]) => bouton(t, () => ajouter(l, id)))),
    compte && !ajoute && bouton("Proposer une recherche sur cette personne", () => { tacheSur = id; clore(); montrer("taches"); chargerTaches(); }),
    bouton("Enregistrer et fermer", clore, "fort"),
    bouton(ajoute ? "Retirer cette personne" : "Annuler les changements de cette fiche", () => { annuler(id); ajoute ? clore() : editer(id); }, "leger"));
  ouverte = { id, etat: ajoute && !Object.keys(brouillon.m[id] || {}).some(c => c === "prenom") ? "" : empreinteDe() };
}

/* ---------- Fichier INSEE des décès ---------- */
function verifierInsee(id) {
  const resultat = el("div", { className: "insee" }); resultat.setAttribute("role", "status");
  const jj = d => `${d.slice(6)}/${d.slice(4, 6)}/${d.slice(0, 4)}`, MOIS = "janvier février mars avril mai juin juillet août septembre octobre novembre décembre".split(" ");
  // L'INSEE note 00 un jour ou un mois inconnu
  const enClair = d => d && [+d.slice(6) === 1 ? "1er" : +d.slice(6) || "", MOIS[+d.slice(4, 6) - 1] || "", d.slice(0, 4)].filter(Boolean).join(" ");
  const endroit = e => e.lieu ? e.lieu + (e.pays && e.pays !== "France" ? ", " + e.pays : e.departement ? ` (${e.departement})` : "") : "";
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
    } catch (e) { resultat.replaceChildren(el("p", { textContent: e.statut ? e.message : "Connexion impossible pour le moment." })); }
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
  return [el("h3", { textContent: "Albums photo partagés" }),
    ...albums.map(a => el("div", { className: "tache" }, el("div", { className: "ajouts" }, lienAlbum(a), a.creee && confirmer("Retirer", () => agirTaches("POST", "/albums/" + a.id, {}))),
      el("p", { className: "source", textContent: `${BRANCHES[a.famille] || "Toute la famille"}, ajouté par ${a.creee ? "vous" : a.auteur_nom}` }))),
    el("details", {}, el("summary", { textContent: "Ajouter un album Google Photos" }), el("div", { className: "corps" }, el("form", { onsubmit: ev => { ev.preventDefault(); agirTaches("POST", "/albums", { titre: titre.value, famille: famille.value, adresse: adresse.value }); } },
      el("p", { textContent: "Dans Google Photos, ouvrez l'album, touchez Partager, puis copiez le lien." }),
      el("label", {}, el("span", { textContent: "Lien de l'album" }), adresse), el("label", {}, el("span", { textContent: "Titre" }), titre), el("label", {}, el("span", { textContent: "Famille" }), famille),
      el("p", { className: "source", textContent: "Le lien n'est montré qu'à l'équipe, mais toute personne qui le reçoit peut ouvrir l'album." }), el("button", { className: "fort", textContent: "Ajouter l'album" }))))];
}
function dessinerTaches() {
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
  $("taches").replaceChildren(el("div", { className: "guide" }, el("h2", { textContent: "Les recherches à se partager" }),
    ...groupe("En cours", taches.filter(t => t.statut === "en-cours")), ...groupe("À faire", taches.filter(t => t.statut === "a-faire")),
    el("details", { open: !!tacheSur }, el("summary", { textContent: "Ajouter une tâche" }), el("div", { className: "corps" }, f)), ...groupe("Faites", taches.filter(t => t.statut === "faite")), ...sectionAlbums()));
  if (tacheSur) { titre.focus(); $("taches").querySelector("details").scrollIntoView(); }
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
  const deja = (BASE.personnes[id]?.photos || []).map(x => ({ ...x, principale: false }));
  return [el("h3", { textContent: "Photos" }), deja.length ? galerie(deja) : null,
    ...brouillon.p.filter(x => x.de === id).map(x => {
      const champ = (c, titre, exemple) => el("label", {}, el("span", { textContent: titre }), el("input", { type: "text", value: x[c], placeholder: exemple, oninput: ev => { x[c] = ev.target.value; enregistrer(); actualiser(); marquer(id); } }));
      const coche = (c, titre, change) => el("label", { className: "case" }, el("span", { textContent: titre }), el("input", { type: "checkbox", checked: x[c], onchange: ev => change(ev.target.checked) }));
      return el("div", { className: "photo" }, vignette({ ...x, brouillon: true }),
        champ("legende", "Légende", "Édouard au violon, avec son frère"), champ("date", "Date", "vers 1925"),
        coche("principale", "Photo principale de cette personne", v => { for (const y of brouillon.p) if (y.de === id) y.principale = false; x.principale = v; refaire(); }),
        coche("publiable", "Aucune personne vivante n'est visible : la photo peut être publiée", v => { x.publiable = v; enregistrer(); }),
        el("p", { className: "source", textContent: "Sans cette dernière case, la photo reste dans les archives privées de la famille." }),
        bouton("Retirer la photo", () => { brouillon.p = brouillon.p.filter(y => y !== x); refaire(); }, "leger"));
    }),
    el("label", { className: "bouton-fichier" }, "Ajouter des photos", choix), etat];
}

/* ---------- Comparer avec l'arbre officiel ---------- */
function comparer() {
  const n = nombre(), changements = apres ? resume() : [];
  $("vue-comparer").hidden = !apres;
  $("vue-comparer").textContent = n ? `Comparer (${n})` : "Comparer";
  const colonne = (classe, texte) => el("div", { className: classe, textContent: texte });
  $("comparer").replaceChildren(el("div", { className: "meld" },
    changements.length ? el("div", { className: "rang tetes" }, el("strong", { textContent: "Arbre officiel" }), el("strong", { textContent: relecture ? "Proposition" : "Ma version" })) : el("p", { className: "vide", textContent: "Aucune différence avec l'arbre officiel pour l'instant." }),
    ...changements.map(c => el("section", {},
      el("h2", {}, c.nom + " ", c.ajout && el("small", { textContent: c.ajout })),
      ...(c.lignes.length ? c.lignes : c.photos.length ? [] : [{ titre: "Fiche", avant: "", apres: "à compléter" }]).map(l => el("div", { className: "rang" },
        colonne("avant", ""), colonne("apres", ""))).map((rang, i) => {
          const l = c.lignes[i] || { titre: "Fiche", avant: "", apres: "à compléter" };
          rang.children[0].append(el("span", { className: "source", textContent: l.titre }), el("p", { textContent: l.avant || (c.ajout ? "N'existe pas" : "Vide") }));
          rang.children[1].append(el("span", { className: "source", textContent: l.titre }), el("p", { textContent: l.apres }));
          if (!relecture && l.champ && !c.ajout) {
            const b = bouton("Rétablir", () => { modifierChamp(c.id, l.champ, l.avant); enregistrerFiche("Retour à l'arbre officiel : " + c.nom); });
            b.setAttribute("aria-label", `Rétablir : ${l.titre}`);
            rang.children[1].append(b);
          }
          return rang;
        }),
      ...c.photos.map(x => el("div", { className: "rang" },
        el("div", { className: "avant" }, el("span", { className: "source", textContent: "Photo" }), el("p", { textContent: "N'existe pas" })),
        el("div", { className: "apres" }, el("span", { className: "source", textContent: x.principale ? "Photo principale" : "Photo" }), vignette({ ...x, brouillon: true }),
          el("p", { textContent: legendeDe(x) || "Sans légende" }), el("p", { className: "source", textContent: (x.publiable ? "Visible sur le site" : "Reste privée") + (relecture ? ". L'image se trouve dans la pull request." : "") })))),
      el("div", { className: "ajouts" }, bouton("Voir dans l'arbre", () => { montrer("arbre"); aller(c.id); }),
        !relecture && c.ajout ? bouton("Retirer cette personne", () => { annuler(c.id); enregistrerFiche("Personne retirée : " + c.nom); }) : "")))));
}

/* ---------- Demander la validation ---------- */
function validation() {
  if (!nombre()) return panneau("Rien à valider pour l'instant", "neutre", el("p", { textContent: "Touchez une personne de l'arbre pour compléter sa fiche ou lui ajouter un proche." }));
  const champ = (id, titre, props = {}, type = "input") => el("label", {}, el("span", { textContent: titre }), el(type, { id: "moi-" + id, name: id, required: true, value: compte?.[id] || "", ...props }));
  const etat = el("p", { className: "alerte" }); etat.setAttribute("role", "status");
  const envoi = el("button", { className: "fort", textContent: "Demander la validation", disabled: !RELAIS });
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
  panneau("Demander la validation", "neutre", el("p", { textContent: `${n > 1 ? n + " fiches ont" : "Une fiche a"} changé. Dites-nous qui vous êtes : votre contribution sera relue avant d'entrer dans l'arbre.` }), f);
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
  panneau("Mon travail", "neutre", ...monHistorique(), ...autreAppareil(),
    el("h3", { textContent: "Arrêter" }),
    confirmer("Effacer mon travail de cet appareil", () => { deconnecter(); etatCompte = ""; modeContribution(false); }));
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
  if (apres && !relecture && !P[id].vivant) { editer(id); marquer(id); placerVue(id); return; }
  quitterFiche();
  const p = P[id], fiche = $("fiche"), corps = el("div", { className: "corps" });
  const fermer = el("button", { id: "fermer", type: "button", textContent: "×", onclick: clore });
  fermer.setAttribute("aria-label", "Fermer la fiche");
  const bandeau = el("div", { className: "bandeau " + (p.branche ? "b-" + p.branche : "neutre") }, fermer, el("h2", { textContent: nomComplet(p) }));
  const bloc = (titre, ...lignes) => { lignes = lignes.filter(Boolean); if (lignes.length) corps.append(el("h3", { textContent: titre }), ...lignes); };
  const para = (t, classe = "") => t ? el("p", { textContent: t, className: classe }) : null;
  const lieuDate = ev => [ev.date, ev.lieu].filter(Boolean).join(", ");

  if (p.vivant) corps.append(para("Les informations sur les personnes vivantes ne sont pas publiées sur ce site."));
  else {
    const portrait = p.photos?.find(x => x.principale);
    if (portrait) bandeau.append(el("button", { type: "button", className: "visage", ariaLabel: "Agrandir la photo", onclick: () => agrandir(p.photos, portrait) }, vignette(portrait)));
    if (p.usuel) bandeau.append(para(`État civil : ${p.prenom}`));
    if (p.metier) bandeau.append(para(p.metier));
    for (const [titre, ev] of [["Naissance", p.naissance], ["Décès", p.deces]])
      if (ev) bloc(titre, para(lieuDate(ev)), ev.verifie && el("p", { className: "verifie", textContent: "✓ Vérifié" }), para(ev.note), para(ev.source && "Source : " + ev.source, "source"));
    bloc("Résidence", para(p.residence));
  }
  for (const u of unions[id] || []) if (F[u].mariage) bloc("Mariage", para(lieuDate(F[u].mariage)));
  if (!p.vivant) bloc("Notes", para(p.note));
  const autres = (p.photos || []).filter(x => !x.principale);
  if (autres.length) bloc("Photos", galerie(autres));
  bloc("Souvenir ou remarque proposé", para(p.ajout), para(p.ajout && p.source && "Source : " + p.source, "source"));
  if (p.dit_vivant) bloc("Personne vivante", para("Ses informations ne seront pas publiées."));

  const liens = (titre, ids) => ids.length && bloc(titre, el("ul", {}, ...ids.map(x =>
    el("li", {}, P[x].vivant ? "Personne vivante" : el("button", { type: "button", textContent: nomComplet(P[x]), onclick: () => aller(x) })))));
  liens("Parents", parents(id));
  liens(conjoints(id).length > 1 ? "Conjoints" : "Conjoint", conjoints(id));
  liens("Enfants", enfants(id).sort(parNaissance));
  liens("Frères et sœurs", fratrie(id).sort(parNaissance));
  if (!p.vivant && !relecture && id !== centre) corps.append(el("h3", { textContent: "Sa famille" }), el("div", { className: "ajouts" }, bouton("Centrer l'arbre sur cette personne", () => centrerSur(id))));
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
  quitterFiche();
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
connecter().then(change => { if (change) { $("fiche").hidden = true; ouverte = null; actualiser(); if (!apres || vueActive !== "taches") appelRelais("GET", "/taches").then(o => { ({ taches, albums } = o); grouper(); filtrer(); }, () => {}); } });
}
