// Modèle : les données de l'arbre, les liens de parenté et le brouillon. Aucun affichage ici.
const BASE = window.ARBRE, racine = BASE.racine;
let P, F; // l'arbre affiché : BASE, plus le brouillon éventuel

/* ---------- Brouillon : a = personnes ajoutées, m = champs modifiés, p = photos ajoutées, u = mariages, par couple « I2+I3 » ---------- */
const SITE = "https://papapel.github.io/genealogie-public/";
const CLE = "arbre-brouillon", CLE_LIEN = "arbre-lien", CLE_MODE = "arbre-mode";
const RELAIS = "https://relais-genealogie.papapel.workers.dev"; // vide : le brouillon reste dans le navigateur
const CHAMPS = {
  prenom: "Prénom", nom: "Nom de famille", sexe: "Sexe", vivant: "Personne vivante",
  "naissance.date": "Date de naissance", "naissance.lieu": "Lieu de naissance", "naissance.source": "Source de la naissance",
  "deces.date": "Date de décès", "deces.lieu": "Lieu de décès", "deces.source": "Source du décès", metier: "Métier",
  ajout: "Souvenir ou remarque à ajouter", source: "D'où vient cette information ?"
};
const DEPARTEMENTS = {"01":"Ain","02":"Aisne","03":"Allier","04":"Alpes-de-Haute-Provence","05":"Hautes-Alpes","06":"Alpes-Maritimes","07":"Ardèche","08":"Ardennes","09":"Ariège","10":"Aube","11":"Aude","12":"Aveyron","13":"Bouches-du-Rhône","14":"Calvados","15":"Cantal","16":"Charente","17":"Charente-Maritime","18":"Cher","19":"Corrèze","21":"Côte-d'Or","22":"Côtes-d'Armor","23":"Creuse","24":"Dordogne","25":"Doubs","26":"Drôme","27":"Eure","28":"Eure-et-Loir","29":"Finistère","2A":"Corse-du-Sud","2B":"Haute-Corse","30":"Gard","31":"Haute-Garonne","32":"Gers","33":"Gironde","34":"Hérault","35":"Ille-et-Vilaine","36":"Indre","37":"Indre-et-Loire","38":"Isère","39":"Jura","40":"Landes","41":"Loir-et-Cher","42":"Loire","43":"Haute-Loire","44":"Loire-Atlantique","45":"Loiret","46":"Lot","47":"Lot-et-Garonne","48":"Lozère","49":"Maine-et-Loire","50":"Manche","51":"Marne","52":"Haute-Marne","53":"Mayenne","54":"Meurthe-et-Moselle","55":"Meuse","56":"Morbihan","57":"Moselle","58":"Nièvre","59":"Nord","60":"Oise","61":"Orne","62":"Pas-de-Calais","63":"Puy-de-Dôme","64":"Pyrénées-Atlantiques","65":"Hautes-Pyrénées","66":"Pyrénées-Orientales","67":"Bas-Rhin","68":"Haut-Rhin","69":"Rhône","70":"Haute-Saône","71":"Saône-et-Loire","72":"Sarthe","73":"Savoie","74":"Haute-Savoie","75":"Paris","76":"Seine-Maritime","77":"Seine-et-Marne","78":"Yvelines","79":"Deux-Sèvres","80":"Somme","81":"Tarn","82":"Tarn-et-Garonne","83":"Var","84":"Vaucluse","85":"Vendée","86":"Vienne","87":"Haute-Vienne","88":"Vosges","89":"Yonne","90":"Territoire de Belfort","91":"Essonne","92":"Hauts-de-Seine","93":"Seine-Saint-Denis","94":"Val-de-Marne","95":"Val-d'Oise","971":"Guadeloupe","972":"Martinique","973":"Guyane","974":"La Réunion","976":"Mayotte"};
// Un lieu précis nomme son département ou son pays : « Vichy, Allier », « Vichy (03) », « Fribourg, Suisse »
const lieuPrecis = l => !l || /^Paris\b/i.test(l) || /[^,]+,\s*\S+|\(\w+\)/.test(l);
const lieuxAPreciser = () => [...Object.entries(brouillon.u).filter(([, m]) => !lieuPrecis(m.lieu)).map(([k, m]) => ({ id: k.split("+")[0], lieu: m.lieu })), ...Object.entries(brouillon.m).flatMap(([id, m]) => ["naissance.lieu", "deces.lieu"].filter(c => m[c] && !lieuPrecis(m[c])).map(c => ({ id, lieu: m[c] })))];
const connues = new Map(); // recherches déjà faites
async function communes(debut) {
  const nom = debut.split(/[,(]/)[0].trim();
  if (nom.length < 3) return [];
  if (!connues.has(nom)) {
    const r = await fetch("https://geo.api.gouv.fr/communes?" + new URLSearchParams({ nom, fields: "nom,departement", boost: "population", limit: "20" }));
    if (!r.ok) return [];
    connues.set(nom, (await r.json()).filter(c => c.departement).map(c => `${c.nom}, ${c.departement.nom}`));
  }
  return connues.get(nom);
}
// Formats que tous les téléphones récents savent lire, reconnus à leurs premiers octets
const SONS = { m4a: "audio/mp4", mp3: "audio/mpeg", aac: "audio/aac", ogg: "audio/ogg", wav: "audio/wav", webm: "audio/webm" };
const AUDIO_MAX = 24_000_000, PARTIE = 1_200_000; // PARTIE est un multiple de 3 : les morceaux de base64 se recollent
const PHOTOS_MAX = 30; // par contribution
const LIENS = { pere: "père de", mere: "mère de", conjoint: "conjoint de", enfant: "enfant de", fratrie: "frère ou sœur de" };
const neuf = () => ({ a: [], m: {}, p: [], s: [], u: {}, auteur: "" });
const lireChamp = (p, c) => { const [x, y] = c.split("."); return (y ? p?.[x]?.[y] : p?.[x]) || ""; };

// Un brouillon peut venir d'un lien reçu : ne garder que ce qui a la forme attendue
function verifier(o) {
  const b = neuf(), connus = new Set(Object.keys(BASE.personnes));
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
  for (const x of Array.isArray(o?.p) ? o.p.slice(0, PHOTOS_MAX) : [])
    if (/^[0-9a-f]{32}$/.test(x?.id) && connus.has(x.de) && !b.p.some(y => y.id === x.id))
      b.p.push({ id: x.id, de: x.de, legende: String(x.legende ?? "").slice(0, 500), date: String(x.date ?? "").slice(0, 100), principale: x.principale === true, publiable: x.publiable === true });
  for (const x of Array.isArray(o?.s) ? o.s.slice(0, 10) : [])
    if (/^[0-9a-f]{32}$/.test(x?.id) && connus.has(x.de) && Object.hasOwn(SONS, x.ext) && Number.isInteger(x.parties) && x.parties > 0 && x.parties <= 20 && Number.isInteger(x.taille) && !b.s.some(y => y.id === x.id))
      b.s.push({ id: x.id, de: x.de, ext: x.ext, taille: x.taille, parties: x.parties, titre: String(x.titre ?? "").slice(0, 300), qui: String(x.qui ?? "").slice(0, 200), accord: x.accord === true });
  for (const [k, champs] of Object.entries(o?.u || {}).slice(0, 200)) {
    const [x, y, ...reste] = k.split("+");
    if (reste.length || x === y || !connus.has(x) || !connus.has(y) || k !== cleCouple(x, y)) continue;
    const propres = Object.entries(champs || {}).filter(([c, v]) => Object.hasOwn(CHAMPS_MARIAGE, c) && typeof v === "string").map(([c, v]) => [c, v.slice(0, 1000)]);
    if (propres.length) b.u[k] = Object.fromEntries(propres);
  }
  return b;
}
const touches = () => [...new Set([...brouillon.a.map(x => x.id), ...Object.keys(brouillon.m), ...brouillon.p.map(x => x.de), ...brouillon.s.map(x => x.de), ...Object.keys(brouillon.u).map(k => k.split("+")[0])])];
const cleCouple = (a, b) => [a, b].sort().join("+");
const familleDuCouple = (familles, k) => { const [a, b] = k.split("+"); return Object.values(familles).find(f => f.pere === a && f.mere === b || f.pere === b && f.mere === a); };
const CHAMPS_MARIAGE = { date: "Date du mariage", lieu: "Lieu du mariage", source: "Source du mariage" };
const mariageOfficiel = (k, c) => (familleDuCouple(BASE.familles, k)?.mariage || mariagesPrives[k])?.[c] || "";
// La fiche telle qu'elle est dans l'arbre ; pour une personne vivante, telle que la famille approuvée la voit
const officielle = id => nomsPrives[id] && BASE.personnes[id]?.vivant ? { vivant: true, ...nomsPrives[id] } : BASE.personnes[id];
const accessible = id => !P[id].vivant || !!nomsPrives[id];
const encoder = b => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(b)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const decoder = t => verifier(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0)))));

// Fiches des personnes vivantes, pour la famille approuvée : en mémoire seulement, jamais enregistrées sur l'appareil
let nomsPrives = {}, souvenirs = {}, mariagesPrives = {};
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
  const binaire = corps instanceof Blob;
  const r = await fetch(RELAIS + chemin, { method: methode, body: binaire ? corps : corps && JSON.stringify(corps),
    headers: { ...(corps && { "Content-Type": binaire ? corps.type : "application/json" }), ...(lien && { Authorization: "Bearer " + lien }) } });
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
    const enAttente = o.statut !== "acceptee" && lireStock(CLE + "-attente") === "oui", local = touches().length;
    if (o.statut === "acceptee") ecrireStock(CLE + "-attente", "");
    // Travail local non envoyé, alors que la version en ligne a avancé : la personne choisit
    if (o.brouillon && enAttente && local && lireStock(CLE + "-version") !== String(o.version) && !estNotreEnvoi(o.brouillon)) { signaler("conflit", o); return true; }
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
  for (const c of [CLE_LIEN, CLE_MODE, CLE, CLE + "-attente", CLE + "-version", CLE + "-envoye"]) ecrireStock(c, "");
  lien = ""; compte = null; version = 0; brouillon = neuf(); nomsPrives = {}; souvenirs = {}; mariagesPrives = {};
}
function planifier(delai = 1500) {
  if (!RELAIS) return;
  ecrireStock(CLE + "-attente", "oui");
  signaler("attente");
  clearTimeout(minuterie); minuterie = setTimeout(synchroniser, delai);
}
// Première modification : ouvrir un espace, sans rien demander
let ouverture = null;
const ouvrirEspace = () => ouverture ||= (async () => {
  if (lien) return;
  const { lien: l } = await appelRelais("POST", "/commencer");
  lien = l; ecrireStock(CLE_LIEN, l); compte = { prenom: "", nom: "", courriel: "", parente: "" };
})().finally(() => ouverture = null);

/* ---------- Photos : réduites ici, sans leurs métadonnées, puis gardées par le relais ---------- */
const apercus = new Map(); // id -> adresse locale de l'image
async function reduirePhoto(fichier) {
  let image;
  try { image = await createImageBitmap(fichier, { imageOrientation: "from-image" }); } catch { throw new Error("Ce fichier ne peut pas être lu. Essayez une photo JPEG ou PNG."); }
  for (let cote = 1600; cote >= 800; cote -= 400) {
    const k = Math.min(1, cote / Math.max(image.width, image.height)), c = document.createElement("canvas");
    c.width = Math.round(image.width * k); c.height = Math.round(image.height * k);
    const x = c.getContext("2d");
    x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(image, 0, 0, c.width, c.height);
    const b = await new Promise(f => c.toBlob(f, "image/jpeg", .84));
    if (b && b.size <= 1_400_000) return b;
  }
  throw new Error("Cette photo est trop lourde.");
}
async function ajouterPhoto(fichier, de) {
  if (brouillon.p.length >= PHOTOS_MAX) throw new Error(`Une contribution contient au plus ${PHOTOS_MAX} photos. Demandez la validation, puis continuez.`);
  const b = await reduirePhoto(fichier);
  let id;
  if (RELAIS) {
    try { await ouvrirEspace(); ({ id } = await appelRelais("POST", "/photo", b)); }
    catch (e) { throw e.statut ? e : new Error("Il faut être connecté à internet pour ajouter une photo. Réessayez dans un instant."); }
  } else id = [...new Uint8Array(await crypto.subtle.digest("SHA-256", await b.arrayBuffer()))].slice(0, 16).map(o => o.toString(16).padStart(2, "0")).join("");
  if (brouillon.p.some(x => x.id === id)) throw new Error("Cette photo est déjà dans votre contribution.");
  apercus.set(id, URL.createObjectURL(b));
  brouillon.p.push({ id, de, legende: "", date: "", principale: !P[de].photos?.some(x => x.principale) && !brouillon.p.some(x => x.de === de && x.principale), publiable: false });
  enregistrer();
}
/* ---------- Souvenirs audio : envoyés en parties, gardés par le relais ---------- */
function formatSon(o) {
  const t = (i, n) => String.fromCharCode(...o.slice(i, i + n));
  if (t(4, 4) === "ftyp") return "m4a";
  if (t(0, 3) === "ID3") return "mp3";
  if (t(0, 4) === "OggS") return "ogg";
  if (t(0, 4) === "RIFF" && t(8, 4) === "WAVE") return "wav";
  if (o[0] === 0x1a && o[1] === 0x45 && o[2] === 0xdf && o[3] === 0xa3) return "webm";
  if (o[0] === 0xff && (o[1] & 0xf6) === 0xf0) return "aac";
  if (o[0] === 0xff && (o[1] & 0xe6) === 0xe2) return "mp3";
  return "";
}
const enBase64 = b => new Promise((f, r) => { const l = new FileReader(); l.onload = () => f(l.result.slice(l.result.indexOf(",") + 1)); l.onerror = r; l.readAsDataURL(b); });
async function ajouterAudio(fichier, de, avancement) {
  if (brouillon.s.length >= 10) throw new Error("Une contribution contient au plus 10 enregistrements. Demandez la validation, puis continuez.");
  if (fichier.size > AUDIO_MAX) throw new Error(`Ce fichier est trop lourd (${Math.round(fichier.size / 1e6)} Mo, 24 au maximum). Coupez-le en plusieurs parties, ou enregistrez-le en m4a ou en mp3.`);
  const ext = formatSon(new Uint8Array(await fichier.slice(0, 16).arrayBuffer()));
  if (!ext) throw new Error("Ce format n'est pas reconnu. Utilisez un fichier m4a, mp3, aac, ogg, wav ou webm.");
  const id = [...crypto.getRandomValues(new Uint8Array(16))].map(o => o.toString(16).padStart(2, "0")).join(""), parties = Math.ceil(fichier.size / PARTIE);
  if (RELAIS) try {
    await ouvrirEspace();
    for (let n = 0; n < parties; n++) {
      avancement(Math.round(100 * n / parties));
      await appelRelais("POST", `/audio/${id}/${n}`, new Blob([await enBase64(fichier.slice(n * PARTIE, (n + 1) * PARTIE))], { type: "text/plain" }));
    }
  } catch (e) { throw e.statut ? e : new Error("L'envoi s'est interrompu. Vérifiez la connexion, puis recommencez."); }
  apercus.set(id, URL.createObjectURL(fichier.slice(0, fichier.size, SONS[ext])));
  brouillon.s.push({ id, de, ext, taille: fichier.size, parties, titre: "", qui: "", accord: false });
  enregistrer();
}
async function adresseAudio(x) {
  if (apercus.has(x.id || x.fichier)) return apercus.get(x.id || x.fichier);
  const entete = { headers: { Authorization: "Bearer " + lien } }, garder = b => { const a = URL.createObjectURL(b); apercus.set(x.id || x.fichier, a); return a; };
  if (x.fichier) { // souvenir déjà dans l'arbre
    const r = await fetch(`${RELAIS}/souvenir/${x.fichier}`, entete);
    if (!r.ok) throw new Error();
    return garder((await r.blob()).slice(0, undefined, SONS[x.fichier.split(".")[1]]));
  }
  const morceaux = [];
  for (let n = 0; n < x.parties; n++) {
    const r = await fetch(`${RELAIS}/audio/${x.id}/${n}`, entete);
    if (!r.ok) throw new Error();
    morceaux.push(Uint8Array.from(atob(await r.text()), c => c.charCodeAt(0)));
  }
  return garder(new Blob(morceaux, { type: SONS[x.ext] }));
}

// Adresse affichable, ou "" si l'image n'est pas accessible ici
async function adressePhoto(x) {
  if (x.prive) {
    if (!apercus.has(x.id) && RELAIS && lien) try {
      const r = await fetch(`${RELAIS}/souvenir/${x.id}.jpg`, { headers: { Authorization: "Bearer " + lien } });
      if (r.ok) apercus.set(x.id, URL.createObjectURL((await r.blob()).slice(0, undefined, "image/jpeg")));
    } catch { /* hors ligne */ }
    return apercus.get(x.id) || "";
  }
  if (!x.brouillon) return `photos/${x.id}.jpg`;
  if (!apercus.has(x.id) && RELAIS && lien && !relecture) {
    try {
      const r = await fetch(`${RELAIS}/photo/${x.id}`, { headers: { Authorization: "Bearer " + lien } });
      if (r.ok) apercus.set(x.id, URL.createObjectURL(await r.blob()));
    } catch { /* hors ligne */ }
  }
  return apercus.get(x.id) || "";
}

// Page fermée pendant un envoi : le relais l'a reçu sans que nous le sachions. Ce n'est pas un autre appareil.
const estNotreEnvoi = distant => !!distant && JSON.stringify(distant) === lireStock(CLE + "-envoye");
async function synchroniser() {
  if (enCoursDenvoi) { aRenvoyer = true; return; }
  enCoursDenvoi = true;
  const avant = lireStock(CLE + "-envoye");
  try {
    if (!lien) await ouvrirEspace();
    ecrireStock(CLE + "-envoye", JSON.stringify(brouillon));
    const o = await appelRelais("PUT", "/brouillon", { brouillon, version });
    version = o.version; ecrireStock(CLE + "-version", String(version));
    if (!aRenvoyer) { ecrireStock(CLE + "-attente", ""); signaler("enregistre", o.maj); }
  } catch (e) {
    aRenvoyer = false;
    if (e.statut === 409 && e.reponse.version !== version && [avant, lireStock(CLE + "-envoye")].includes(JSON.stringify(e.reponse.brouillon))) { version = e.reponse.version; aRenvoyer = true; }
    else if (e.statut === 409) signaler("conflit", e.reponse); else if (e.statut === 401) signaler("refus", e.message);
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
let fileCommits = Promise.resolve(); // un seul commit à la fois
const enregistrerFiche = titre => fileCommits = fileCommits.then(async () => {
  if (!RELAIS || !await vider() || !lien) return;
  try { while ((await appelRelais("POST", "/enregistrer", { titre })).reste) { /* un long enregistrement part en plusieurs fois */ } } catch { /* repris au prochain commit, au plus tard à la validation */ }
});
async function demanderValidation(d) {
  if (!await vider()) throw Object.assign(new Error("Connexion impossible. Votre travail est gardé sur cet appareil : réessayez dans un instant."), { statut: 0 });
  await enregistrerFiche("Demande de validation");
  Object.assign(compte, d, await appelRelais("POST", "/valider", d));
}
// Deux appareils ont divergé : garder l'un ou l'autre, au choix de la personne
function resoudre(reponse, garderIci) {
  version = reponse.version;
  if (garderIci) return planifier(0);
  brouillon = verifier(reponse.brouillon);
  ecrireStock(CLE, JSON.stringify(brouillon)); ecrireStock(CLE + "-attente", ""); ecrireStock(CLE + "-version", String(version)); signaler("enregistre", reponse.maj);
}

async function chargerFamille() {
  try { ({ personnes: nomsPrives, souvenirs, mariages: mariagesPrives = {} } = await appelRelais("GET", "/famille")); return true; } catch { nomsPrives = {}; souvenirs = {}; mariagesPrives = {}; return false; }
}
function appliquer() {
  P = structuredClone(BASE.personnes); F = structuredClone(BASE.familles);
  if (!relecture) {
    for (const [id, n] of Object.entries(nomsPrives)) if (P[id]?.vivant) Object.assign(P[id], structuredClone(n));
    for (const [k, m] of Object.entries(mariagesPrives)) { const f = familleDuCouple(F, k); if (f) f.mariage = { ...m }; }
  }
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
    for (const x of ["naissance", "deces"]) if (p[x]) {
      if (champs[x + ".date"] !== undefined && champs[x + ".source"] === undefined) delete p[x].source;
      p[x].verifie = !!p[x].date && /insee|\bactes?\b|état civil|livret de famille|registre/i.test(p[x].source || "");
    }
    for (const x of ["naissance", "deces"]) if (p[x] && !p[x].date && !p[x].lieu) delete p[x];
  }
  for (const { de } of brouillon.s) P[de].etat ||= "modifié";
  for (const [k, champs] of Object.entries(brouillon.u)) {
    const f = familleDuCouple(F, k);
    if (!f) continue;
    const m = f.mariage = { ...f.mariage, ...champs };
    if (champs.date !== undefined) { m.annee = +(m.date.match(/\b(1[4-9]|20)\d\d\b/)?.[0] || 0) || undefined; if (champs.source === undefined) delete m.source; }
    m.verifie = !!m.date && /\bactes?\b|état civil|livret de famille|registre/i.test(m.source || "");
    if (!m.date && !m.lieu) delete f.mariage;
    for (const id of k.split("+")) P[id].etat ||= "modifié";
  }
  for (const { de, ...x } of brouillon.p) {
    const p = P[de];
    p.etat ||= "modifié"; p.photos ||= [];
    if (x.principale) for (const y of p.photos) y.principale = false;
    p.photos.push({ ...x, brouillon: true });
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
/* ---------- Vue centrée : une personne, ses ancêtres, et tous leurs descendants avec leurs conjoints ---------- */
let centre = null;   // identifiant, ou null pour l'arbre entier
let vus = new Set(); // personnes de la vue en cours
const lireCentre = () => new URLSearchParams(location.search).get("centre");
function delimiter() {
  if (!centre || !P[centre] || P[centre].vivant) { centre = null; vus = new Set(Object.keys(P)); return; }
  vus = new Set();
  const ascendre = id => { if (!vus.has(id)) { vus.add(id); parents(id).forEach(ascendre); } };
  ascendre(centre);
  const descendants = [...vus];
  for (let i = 0; i < descendants.length; i++) for (const e of enfants(descendants[i])) if (!descendants.includes(e)) descendants.push(e);
  for (const d of descendants) { vus.add(d); conjoints(d).forEach(c => vus.add(c)); } // le conjoint, sans sa propre famille
}
// La vue est gardée dans l'adresse : ?centre=C6
const adresseVue = () => SITE + (centre ? "?centre=" + centre : "");

const parents = id => { const f = F[familleDe[id]]; return f ? [f.pere, f.mere].filter(Boolean) : []; };
const fratrie = id => (F[familleDe[id]]?.enfants || []).filter(c => c !== id);
const conjoints = id => (unions[id] || []).flatMap(u => [F[u].pere, F[u].mere]).filter(p => p && p !== id);
const enfants = id => (unions[id] || []).flatMap(u => F[u].enfants || []);
const parNaissance = (a, b) => (P[a].naissance?.annee || 9999) - (P[b].naissance?.annee || 9999);

/* ---------- Dates impossibles ou très improbables ---------- */
function incoherences(id) {
  const p = P[id], n = p.naissance?.annee, d = p.deces?.annee, r = [], ne = P[id].sexe === "F" ? "née" : "né";
  if (n && d && d < n) r.push(`Le décès (${d}) est avant la naissance (${n}).`);
  else if (n && d && d - n > 110) r.push(`Cela ferait une vie de ${d - n} ans.`);
  for (const u of unions[id] || []) {
    const m = F[u].mariage?.annee;
    if (m && n && m - n < 13) r.push(m < n ? `Le mariage (${m}) est avant la naissance (${n}).` : `Se serait marié${accorde(p, "", "e")} à ${m - n} ans.`);
    if (m && d && m > d) r.push(`Le mariage (${m}) est après le décès (${d}).`);
  }
  for (const e of enfants(id)) {
    const x = P[e].naissance?.annee, age = x - n;
    if (!x) continue;
    if (n && (age < 13 || age > (p.sexe === "F" ? 55 : 80))) r.push(age < 0 ? `${ne} en ${n}, après son enfant ${nomComplet(P[e])} (${x}).`.replace(/^n/, "N") : `Aurait eu ${nomComplet(P[e])} à ${age} ans.`);
    if (d && x > d + (p.sexe === "F" ? 0 : 1)) r.push(`${nomComplet(P[e])} serait né(e) en ${x}, après ce décès (${d}).`);
  }
  for (const a of parents(id)) {
    const x = P[a].naissance?.annee;
    if (n && x && n - x < 13) r.push(n < x ? `${nomComplet(P[a])}, son parent, est né(e) plus tard, en ${x}.` : `${nomComplet(P[a])}, son parent, n'aurait eu que ${n - x} ans.`);
  }
  return r;
}

/* ---------- Le lien entre deux personnes ---------- */
// Ancêtres (et la personne elle-même) avec leur distance et le chemin qui y mène
function lignee(id) {
  const m = new Map([[id, [id]]]);
  for (const [x, chemin] of m) for (const p of parents(x)) if (!m.has(p)) m.set(p, [...chemin, p]);
  return m;
}
const accorde = (p, h, f) => p.sexe === "F" ? f : h;
const arriere = (n, mot) => "arrière-".repeat(Math.max(0, n)) + mot;
// Comment appeler b par rapport à a : da et db sont les distances à l'ancêtre commun
function nommer(b, da, db, demi) {
  const g = (h, f) => accorde(b, h, f);
  if (da === 0) return db === 1 ? g("le fils", "la fille") : (db > 2 ? "l'" : g("le ", "la ")) + arriere(db - 2, g("petit-fils", "petite-fille"));
  if (db === 0) return da === 1 ? g("le père", "la mère") : (da > 2 ? "l'" : g("le ", "la ")) + arriere(da - 2, g("grand-père", "grand-mère"));
  if (da === 1 && db === 1) return demi ? g("le demi-frère", "la demi-sœur") : g("le frère", "la sœur");
  if (da === 1) return db === 2 ? g("le neveu", "la nièce") : (db > 3 ? "l'" : g("le ", "la ")) + arriere(db - 3, g("petit-neveu", "petite-nièce"));
  if (db === 1) return da === 2 ? g("l'oncle", "la tante") : (da > 3 ? "l'" : g("le ", "la ")) + arriere(da - 3, g("grand-oncle", "grand-tante"));
  if (da === db) return da === 2 ? g("le cousin germain", "la cousine germaine") : da === 3 ? g("le cousin issu de germain", "la cousine issue de germain") : `${g("un cousin", "une cousine")} éloigné${g("", "e")} (ancêtre commun à ${da} générations)`;
  return "";
}
function lienEntre(a, b) {
  const la = lignee(a), lb = lignee(b);
  let mieux = Infinity, communs = [];
  for (const [x, c] of la) if (lb.has(x)) {
    const d = c.length + lb.get(x).length;
    if (d < mieux) { mieux = d; communs = [x]; } else if (d === mieux) communs.push(x);
  }
  const de = p => /^[AEIOUYÉÈÊH]/i.test(nomComplet(P[p])) ? "d'" + nomComplet(P[p]) : "de " + nomComplet(P[p]);
  if (communs.length) {
    const ca = la.get(communs[0]), cb = lb.get(communs[0]), da = ca.length - 1, db = cb.length - 1;
    const demi = da === 1 && db === 1 && communs.length === 1 && parents(a).length === 2 && parents(b).length === 2;
    let phrase;
    if (da > 1 && db > 1 && da !== db) { // cousins de générations différentes : passer par le parent qui est au même rang
      const k = Math.min(da, db);
      phrase = da > db ? `${nomComplet(P[b])} est ${nommer(P[b], k, k)} ${de(ca[da - k])}, qui est ${nommer(P[ca[da - k]], da - k, 0)} ${de(a)}.`
        : `${nomComplet(P[a])} est ${nommer(P[a], k, k)} ${de(cb[db - k])}, qui est ${nommer(P[cb[db - k]], db - k, 0)} ${de(b)}.`;
    } else phrase = `${nomComplet(P[b])} est ${nommer(P[b], da, db, demi)} ${de(a)}.`;
    return { phrase, communs: da && db ? communs : [], chemin: [...ca, ...cb.slice(0, -1).reverse()] };
  }
  // Sinon, le chemin le plus court en passant par les mariages
  const vient = new Map([[a, null]]), file = [a];
  for (const x of file) {
    if (x === b) break;
    for (const y of [...parents(x), ...enfants(x), ...conjoints(x)]) if (!vient.has(y)) { vient.set(y, x); file.push(y); }
  }
  if (!vient.has(b)) return { phrase: "Aucun lien connu dans l'arbre entre ces deux personnes.", communs: [], chemin: [] };
  const chemin = []; for (let x = b; x; x = vient.get(x)) chemin.unshift(x);
  return { phrase: chemin.length === 2 ? `${nomComplet(P[b])} est ${accorde(P[b], "le conjoint", "la conjointe")} ${de(a)}.` : `${nomComplet(P[a])} et ${nomComplet(P[b])} n'ont pas d'ancêtre commun connu. Leurs familles sont liées par mariage.`, communs: [], chemin };
}
// « fils de », « mère de »… : ce qu'est x par rapport à y, voisins dans l'arbre
const etape = (x, y) => parents(x).includes(y) ? accorde(P[x], "fils de", "fille de") : parents(y).includes(x) ? accorde(P[x], "père de", "mère de") : accorde(P[x], "conjoint de", "conjointe de");

const prenom = p => p.usuel || p.prenom || "Prénom inconnu";
const nomComplet = p => p.vivant && !p.prenom ? "Personne vivante" : `${prenom(p)} ${p.nom || ""}`.trim();

// Liste des changements, personne par personne : sert à la comparaison
function resume() {
  const nomDe = id => {
    const m = brouillon.m[id] || {}, b = officielle(id);
    return b ? nomComplet(b) : `${m.prenom || "Prénom inconnu"} ${m.nom || ""}`.trim();
  };
  return touches().map(id => {
    const x = brouillon.a.find(y => y.id === id);
    return { id, nom: nomDe(id), ajout: x && `${LIENS[x.lien]} ${nomDe(x.de)}`,
      photos: brouillon.p.filter(y => y.de === id), audios: brouillon.s.filter(y => y.de === id),
      lignes: [...Object.entries(brouillon.m[id] || {}).map(([c, v]) => {
        const avant = lireChamp(officielle(id), c), lisible = c === "sexe" ? (v === "F" ? "femme" : "homme") : v || "(effacé)";
        return { champ: c, titre: CHAMPS[c].replace(" ?", ""), avant, apres: lisible };
      }), ...Object.entries(brouillon.u).filter(([k]) => k.split("+")[0] === id).flatMap(([k, champs]) => Object.entries(champs).map(([c, v]) =>
        ({ champ: `u:${k}:${c}`, titre: `${CHAMPS_MARIAGE[c]} avec ${nomDe(k.split("+")[1])}`, avant: mariageOfficiel(k, c), apres: v || "(effacé)" })))] };
  });
}
