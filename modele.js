// Modèle : les données de l'arbre, les liens de parenté et le brouillon. Aucun affichage ici.
const BASE = window.ARBRE, racine = BASE.racine;
let P, F; // l'arbre affiché : BASE, plus le brouillon éventuel

/* ---------- Brouillon : a = personnes ajoutées, m = champs modifiés ---------- */
const SITE = "https://papapel.github.io/genealogie-public/";
const CLE = "arbre-brouillon", CLE_LIEN = "arbre-lien", CLE_MODE = "arbre-mode";
const RELAIS = "https://relais-genealogie.papapel.workers.dev"; // vide : le brouillon reste dans le navigateur
const CHAMPS = {
  prenom: "Prénom", nom: "Nom de famille", sexe: "Sexe", vivant: "Personne vivante",
  "naissance.date": "Date de naissance", "naissance.lieu": "Lieu de naissance",
  "deces.date": "Date de décès", "deces.lieu": "Lieu de décès", metier: "Métier",
  ajout: "Souvenir ou remarque à ajouter", source: "D'où vient cette information ?"
};
const LIENS = { pere: "père de", mere: "mère de", conjoint: "conjoint de", enfant: "enfant de", fratrie: "frère ou sœur de" };
const neuf = () => ({ a: [], m: {}, auteur: "" });
const lireChamp = (p, c) => { const [x, y] = c.split("."); return (y ? p?.[x]?.[y] : p?.[x]) || ""; };

// Un brouillon peut venir d'un lien reçu : ne garder que ce qui a la forme attendue
function verifier(o) {
  const b = neuf(), connus = new Set(Object.keys(BASE.personnes).filter(i => !BASE.personnes[i].vivant));
  if (typeof o?.auteur === "string") b.auteur = o.auteur.slice(0, 200);
  for (const x of Array.isArray(o?.a) ? o.a.slice(0, 200) : [])
    if (/^N\d{1,4}$/.test(x?.id) && !connus.has(x.id) && Object.hasOwn(LIENS, x.lien) && connus.has(x.de)) {
      connus.add(x.id); b.a.push({ id: x.id, lien: x.lien, de: x.de });
    }
  for (const [id, champs] of Object.entries(o?.m || {})) {
    if (!connus.has(id)) continue;
    const propres = Object.entries(champs || {}).filter(([c, v]) => Object.hasOwn(CHAMPS, c) && typeof v === "string").map(([c, v]) => [c, v.slice(0, 3000)]);
    if (propres.length) b.m[id] = Object.fromEntries(propres);
  }
  return b;
}
const encoder = b => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(b)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const decoder = t => verifier(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0)))));

// apres : l'arbre affiché contient le brouillon (mode contribution ou relecture)
let brouillon = neuf(), relecture = false, apres = false;
function charger() {
  relecture = false; brouillon = neuf(); apres = lireStock(CLE_MODE) === "oui";
  const h = location.hash;
  if (h.startsWith("#brouillon-")) {
    try { brouillon = decoder(h.slice(11)); relecture = apres = true; return; } catch { /* lien abîmé : arbre normal */ }
  }
  try { brouillon = verifier(JSON.parse(localStorage.getItem(CLE)) || {}); } catch { /* stockage indisponible */ }
}
function enregistrer() {
  if (relecture) return;
  ecrireStock(CLE, JSON.stringify(brouillon));
  planifier();
}

/* ---------- Compte : un lien personnel, et le brouillon enregistré en ligne ---------- */
let compte = null;   // { prenom, nom, courriel, parente, statut, messages }, une fois le travail enregistré en ligne
let signaler = () => {}; // le rendu s'y abonne : (état, détail)
let lien = "", version = 0, minuterie, enCoursDenvoi = false, aRenvoyer = false;
const lireStock = c => { try { return localStorage.getItem(c) || ""; } catch { return ""; } };
const ecrireStock = (c, v) => { try { v ? localStorage.setItem(c, v) : localStorage.removeItem(c); } catch { /* stockage indisponible */ } };

async function appelRelais(methode, chemin, corps) {
  const r = await fetch(RELAIS + chemin, { method: methode, body: corps && JSON.stringify(corps),
    headers: { ...(corps && { "Content-Type": "application/json" }), ...(lien && { Authorization: "Bearer " + lien }) } });
  const o = await r.json();
  if (!r.ok) throw Object.assign(new Error(o.erreur), { statut: r.status, reponse: o });
  return o;
}
// Renvoie true si le brouillon affiché a changé
async function connecter() {
  if (!RELAIS || relecture) return false;
  const h = location.hash.match(/^#lien-([\w-]{20,})$/);
  if (h) { ecrireStock(CLE_LIEN, h[1]); history.replaceState(null, "", location.pathname + location.search); }
  lien = h?.[1] || lireStock(CLE_LIEN);
  if (!lien) return false;
  try {
    const o = await appelRelais("GET", "/brouillon");
    compte = o;
    if (h) { apres = true; ecrireStock(CLE_MODE, "oui"); }
    version = o.version;
    const enAttente = o.statut !== "acceptee" && lireStock(CLE + "-attente") === "oui", local = brouillon.a.length || Object.keys(brouillon.m).length;
    if (o.statut === "acceptee") ecrireStock(CLE + "-attente", "");
    // Travail local non envoyé, alors que la version en ligne a avancé : la personne choisit
    if (o.brouillon && enAttente && local && lireStock(CLE + "-version") !== String(o.version)) { signaler("conflit", o); return true; }
    if (o.brouillon && !(enAttente && local)) { brouillon = verifier(o.brouillon); ecrireStock(CLE, JSON.stringify(brouillon)); }
    if (local && (enAttente || !o.brouillon)) planifier(0); // travail commencé avant la connexion ou hors ligne
    else { ecrireStock(CLE + "-attente", ""); ecrireStock(CLE + "-version", String(version)); signaler("enregistre", o.maj); }
    return true;
  } catch (e) {
    if (e.statut === 401) { lien = ""; ecrireStock(CLE_LIEN, ""); signaler("refus", e.message); } else signaler("hors-ligne");
    return false;
  }
}
function deconnecter() {
  clearTimeout(minuterie);
  for (const c of [CLE_LIEN, CLE_MODE, CLE, CLE + "-attente", CLE + "-version"]) ecrireStock(c, "");
  lien = ""; compte = null; version = 0; brouillon = neuf();
}
function planifier(delai = 1500) {
  if (!RELAIS) return;
  ecrireStock(CLE + "-attente", "oui");
  signaler("attente");
  clearTimeout(minuterie); minuterie = setTimeout(synchroniser, delai);
}
async function synchroniser() {
  if (enCoursDenvoi) { aRenvoyer = true; return; }
  enCoursDenvoi = true;
  try {
    if (!lien) { // première modification : ouvrir un espace, sans rien demander
      const { lien: l } = await appelRelais("POST", "/commencer");
      lien = l; ecrireStock(CLE_LIEN, l); compte = { prenom: "", nom: "", courriel: "", parente: "" };
    }
    const o = await appelRelais("PUT", "/brouillon", { brouillon, version });
    version = o.version; ecrireStock(CLE + "-version", String(version));
    if (!aRenvoyer) { ecrireStock(CLE + "-attente", ""); signaler("enregistre", o.maj); }
  } catch (e) {
    aRenvoyer = false;
    if (e.statut === 409) signaler("conflit", e.reponse); else if (e.statut === 401) signaler("refus", e.message);
    else { signaler("hors-ligne"); minuterie = setTimeout(synchroniser, 15000); }
  } finally { enCoursDenvoi = false; }
  if (aRenvoyer) { aRenvoyer = false; return synchroniser(); }
}
// Tout ce qui est en attente est en ligne quand la promesse se termine
async function vider() {
  clearTimeout(minuterie);
  while (enCoursDenvoi) await new Promise(f => setTimeout(f, 100));
  if (lireStock(CLE + "-attente") === "oui") await synchroniser();
  return lireStock(CLE + "-attente") !== "oui";
}
// À la fermeture d'une fiche : un commit sur la branche du contributeur
async function enregistrerFiche(titre) {
  if (!RELAIS || !await vider() || !lien) return;
  try { await appelRelais("POST", "/enregistrer", { titre }); } catch { /* repris au prochain commit, au plus tard à la validation */ }
}
async function demanderValidation(d) {
  if (!await vider()) throw Object.assign(new Error("Connexion impossible. Votre travail est gardé sur cet appareil : réessayez dans un instant."), { statut: 0 });
  Object.assign(compte, d, await appelRelais("POST", "/valider", d));
}
// Deux appareils ont divergé : garder l'un ou l'autre, au choix de la personne
function resoudre(reponse, garderIci) {
  version = reponse.version;
  if (garderIci) return planifier(0);
  brouillon = verifier(reponse.brouillon);
  ecrireStock(CLE, JSON.stringify(brouillon)); ecrireStock(CLE + "-attente", ""); ecrireStock(CLE + "-version", String(version)); signaler("enregistre", reponse.maj);
}

function appliquer() {
  P = structuredClone(BASE.personnes); F = structuredClone(BASE.familles);
  if (!apres) return;
  const famille = test => Object.values(F).find(test);
  for (const { id, lien, de } of brouillon.a) {
    P[id] = { prenom: "", nom: "", branche: P[de].branche, etat: "ajouté" };
    const origine = famille(f => f.enfants?.includes(de)), union = famille(f => f.pere === de || f.mere === de);
    const place = P[de].sexe === "F" ? "mere" : "pere", autre = place === "pere" ? "mere" : "pere";
    if (lien === "pere" || lien === "mere") {
      if (origine) origine[lien] ||= id; else F["F" + id] = { [lien]: id, enfants: [de] };
    } else if (lien === "fratrie") {
      if (origine) origine.enfants.push(id); else F["F" + id] = { enfants: [de, id] };
    } else if (lien === "enfant") {
      if (union) (union.enfants ||= []).push(id); else F["F" + id] = { [place]: de, enfants: [id] };
    } else {
      const libre = famille(f => f[place] === de && !f[autre]);
      if (libre) libre[autre] = id; else F["F" + id] = { [place]: de, [autre]: id };
    }
    // Le sexe sert à placer les liens suivants
    P[id].sexe = brouillon.m[id]?.sexe || (lien === "mere" ? "F" : lien === "pere" ? "M" : "");
  }
  for (const [id, champs] of Object.entries(brouillon.m)) {
    const p = P[id];
    p.etat ||= "modifié";
    for (const [c, v] of Object.entries(champs)) {
      const [x, y] = c.split(".");
      if (c === "vivant") p.dit_vivant = v === "oui";
      else if (y) {
        p[x] = { ...p[x], [y]: v };
        if (y === "date") p[x].annee = +(v.match(/\b(1[4-9]|20)\d\d\b/)?.[0] || 0) || undefined;
      } else p[x] = v;
      if (c === "prenom") delete p.usuel;
    }
    for (const x of ["naissance", "deces"]) if (p[x] && !p[x].date && !p[x].lieu) delete p[x];
  }
}

/* ---------- Relations ---------- */
let familleDe, unions;
function relier() {
  familleDe = {}; unions = {};
  for (const [id, f] of Object.entries(F)) {
    for (const c of f.enfants || []) familleDe[c] = id;
    for (const p of [f.pere, f.mere]) if (p) (unions[p] ||= []).push(id);
  }
}
const parents = id => { const f = F[familleDe[id]]; return f ? [f.pere, f.mere].filter(Boolean) : []; };
const fratrie = id => (F[familleDe[id]]?.enfants || []).filter(c => c !== id);
const conjoints = id => (unions[id] || []).flatMap(u => [F[u].pere, F[u].mere]).filter(p => p && p !== id);
const enfants = id => (unions[id] || []).flatMap(u => F[u].enfants || []);
const parNaissance = (a, b) => (P[a].naissance?.annee || 9999) - (P[b].naissance?.annee || 9999);

const prenom = p => p.usuel || p.prenom || "Prénom inconnu";
const nomComplet = p => p.vivant ? "Personne vivante" : `${prenom(p)} ${p.nom || ""}`.trim();

// Liste des changements, personne par personne : sert à la comparaison
function resume() {
  const nomDe = id => {
    const m = brouillon.m[id] || {}, b = BASE.personnes[id];
    return b ? nomComplet(b) : `${m.prenom || "Prénom inconnu"} ${m.nom || ""}`.trim();
  };
  return [...new Set([...brouillon.a.map(x => x.id), ...Object.keys(brouillon.m)])].map(id => {
    const x = brouillon.a.find(y => y.id === id);
    return { id, nom: nomDe(id), ajout: x && `${LIENS[x.lien]} ${nomDe(x.de)}`,
      lignes: Object.entries(brouillon.m[id] || {}).map(([c, v]) => {
        const avant = lireChamp(BASE.personnes[id], c), lisible = c === "sexe" ? (v === "F" ? "femme" : "homme") : v || "(effacé)";
        return { champ: c, titre: CHAMPS[c].replace(" ?", ""), avant, apres: lisible };
      }) };
  });
}
