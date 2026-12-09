"use strict";

/* =====================================================================
   Évaluation du clavier — outil patient
   Spécification : Bilan_iPad/SPEC.md
   ===================================================================== */

const VERSION_APP = "0.5.0";
const FORMAT = "bilan-clavier";
const VERSION_FORMAT = 1;
const CLE_STOCKAGE = "bilan-clavier-en-cours";
const DUREE_COPIE_S = 300;

// Ordre de passation (SPEC 2.5.2) et contenu des séries (2.5.3 à 2.5.6).
const PARTIES = ["accents", "ponctuation", "chiffres", "signes", "copie"];
const NOMS_PARTIES = {
  accents: "Lettres avec accents",
  ponctuation: "Ponctuation",
  chiffres: "Chiffres",
  signes: "Signes spécifiques",
  copie: "Copie",
};
const SERIES = {
  accents: ["é", "è", "à", "ù", "ê", "ï", "ç"],
  ponctuation: [".", ",", ":", ";", "?", "!"],
  signes: ["-", "_", "(", "\"", "@", "+", "=", "'", ")"],
};
const CHIFFRES_TROUS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"];

// Variantes typographiques produites par la ponctuation intelligente de l'iPad
// (table VARIANTES_TYPO, dans commun/indicateurs.js) : elles comptent comme
// justes (décision du 06/12/2026) mais restent signalées (champ "variante_typo").

// Consigne dite par la mascotte avant chaque partie (écran de transition).
const CONSIGNES = {
  accents: "Une lettre va apparaître. Tape la même dans la barre, puis touche Valider !",
  ponctuation: "Un signe de ponctuation va apparaître. Tape le même dans la barre, puis touche Valider !",
  chiffres: "Des taupes vont sortir de leurs trous. Tape le chiffre du trou pour les attraper !",
  signes: "Un signe va apparaître. Tape le même dans la barre, puis touche Valider !",
  copie: "Choisis un texte, puis recopie-le sur le clavier.",
};

const $ = (id) => document.getElementById(id);
document.querySelectorAll(".num-version").forEach((e) => (e.textContent = VERSION_APP));

// Mascotte : une taupe debout qui fait coucou.
const SVG_MASCOTTE = `
<svg viewBox="0 0 120 145" aria-hidden="true">
  <ellipse cx="42" cy="138" rx="15" ry="6" fill="#e8a27c"/>
  <ellipse cx="78" cy="138" rx="15" ry="6" fill="#e8a27c"/>
  <circle cx="26" cy="44" r="10" fill="#6b4a2b"/><circle cx="94" cy="44" r="10" fill="#6b4a2b"/>
  <circle cx="26" cy="44" r="5" fill="#c89f74"/><circle cx="94" cy="44" r="5" fill="#c89f74"/>
  <ellipse cx="60" cy="88" rx="44" ry="50" fill="#6b4a2b"/>
  <ellipse cx="60" cy="104" rx="27" ry="30" fill="#c89f74"/>
  <ellipse cx="18" cy="100" rx="9" ry="13" fill="#e8a27c" transform="rotate(25 18 100)"/>
  <ellipse cx="104" cy="62" rx="9" ry="13" fill="#e8a27c" transform="rotate(-30 104 62)"/>
  <circle cx="45" cy="62" r="9" fill="#fff"/><circle cx="75" cy="62" r="9" fill="#fff"/>
  <circle cx="46" cy="63" r="4.5" fill="#111"/><circle cx="74" cy="63" r="4.5" fill="#111"/>
  <circle cx="47.5" cy="61" r="1.5" fill="#fff"/><circle cx="75.5" cy="61" r="1.5" fill="#fff"/>
  <circle cx="34" cy="78" r="5" fill="#f9a8d4" opacity=".7"/><circle cx="86" cy="78" r="5" fill="#f9a8d4" opacity=".7"/>
  <ellipse cx="60" cy="76" rx="9" ry="7" fill="#e56b8a"/>
  <path d="M52 85 Q60 92 68 85" stroke="#3f2a14" stroke-width="2.5" fill="none" stroke-linecap="round"/>
  <rect x="56.5" y="86.5" width="7" height="6" rx="1.5" fill="#fff"/>
</svg>`;
document.querySelectorAll(".mascotte").forEach((e) => (e.innerHTML = SVG_MASCOTTE));

/* ---------------------------------------------------------------------
   État et sauvegarde automatique
   --------------------------------------------------------------------- */
let bilan = null;

function maintenant() {
  return new Date().toISOString();
}

function sauver() {
  if (!bilan) return;
  bilan.modifie_le = maintenant();
  try {
    localStorage.setItem(CLE_STOCKAGE, JSON.stringify(bilan));
  } catch (e) {
    console.error("Sauvegarde impossible", e);
  }
}

function charger() {
  try {
    const brut = localStorage.getItem(CLE_STOCKAGE);
    return brut ? JSON.parse(brut) : null;
  } catch {
    return null;
  }
}

function effacer() {
  try {
    localStorage.removeItem(CLE_STOCKAGE);
  } catch {}
  bilan = null;
}

function nouveauBilan(patient) {
  const parties = {};
  for (const p of PARTIES) parties[p] = { statut: "a_faire" };
  return {
    format: FORMAT,
    version_format: VERSION_FORMAT,
    version_app: VERSION_APP,
    cree_le: maintenant(),
    modifie_le: maintenant(),
    statut: "en_cours",
    partie_courante: null,
    patient,
    parties,
    pauses: [],
  };
}

function prochainePartie() {
  return PARTIES.find((p) => bilan.parties[p].statut === "a_faire") || null;
}

/* ---------------------------------------------------------------------
   Navigation
   --------------------------------------------------------------------- */
function afficher(id) {
  document.querySelectorAll(".ecran").forEach((e) => e.classList.add("cache"));
  $(id).classList.remove("cache");
  window.scrollTo(0, 0);
}

/* ---------------------------------------------------------------------
   Accueil
   --------------------------------------------------------------------- */
function ouvrirAccueil() {
  const existant = charger();
  $("existant-message").textContent = "";
  if (!existant) {
    bilan = null;
    $("bilan-existant").classList.add("cache");
    $("bloc-nouvelle").classList.remove("cache");
    afficher("ecran-accueil");
    return;
  }
  bilan = existant;
  // Un bilan resté « en cours » à l'ouverture a été interrompu par un incident
  // (SPEC 2.2) : on propose seulement de l'exporter tel quel ou de le supprimer.
  if (bilan.statut === "en_cours") {
    bilan.statut = "interrompu";
    if (bilan.partie_courante && bilan.parties[bilan.partie_courante].statut === "en_cours") {
      bilan.parties[bilan.partie_courante].statut = "interrompue";
    }
    bilan.interrompu_le = maintenant();
    sauver();
  }
  const nom = `${bilan.patient.prenom} ${bilan.patient.nom}`;
  const titres = {
    pause: "Évaluation en pause",
    interrompu: "Évaluation interrompue",
    termine: "Évaluation terminée",
  };
  $("existant-titre").textContent = titres[bilan.statut] || "Évaluation enregistrée";
  let detail = `${nom} — ${bilan.patient.classe} — ${bilan.patient.date_bilan || ""}.`;
  if (bilan.statut === "pause") {
    detail += copieEnCours()
      ? ` La copie « ${bilan.parties.copie.titre} » est en cours.`
      : ` Prochaine partie : ${NOMS_PARTIES[prochainePartie()]}.`;
  }
  if (bilan.statut === "interrompu") detail += " L'évaluation s'est arrêtée avant la fin. Elle peut être exportée telle quelle ou supprimée.";
  if (bilan.statut === "termine") detail += " Le fichier n'a pas encore été marqué comme reçu.";
  $("existant-detail").textContent = detail;
  $("btn-reprendre").classList.toggle("cache", bilan.statut !== "pause");
  $("bilan-existant").classList.remove("cache");
  // Un seul bilan à la fois sur l'iPad.
  $("bloc-nouvelle").classList.add("cache");
  afficher("ecran-accueil");
}

$("btn-nouvelle").addEventListener("click", () => {
  $("form-identite").reset();
  $("f-date").value = dateDuJour();
  $("erreur-identite").textContent = "";
  afficher("ecran-identite");
});

$("btn-reprendre").addEventListener("click", () => {
  bilan.statut = "en_cours";
  sauver();
  // Pause faite pendant la copie : on revient au texte, pas à l'écran de partie.
  if (copieEnCours()) reprendreCopie();
  else ouvrirTransition();
});

$("btn-partager-existant").addEventListener("click", () => partagerDonnees($("existant-message")));

$("btn-supprimer-existant").addEventListener("click", () => {
  if (confirm("Supprimer définitivement cette évaluation de cet iPad ? Les réponses non partagées seront perdues.")) {
    effacer();
    ouvrirAccueil();
  }
});

/* ---------------------------------------------------------------------
   Identification (SPEC 2.5.1)
   --------------------------------------------------------------------- */
function dateDuJour() {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}

function dateValide(txt) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(txt);
  if (!m) return false;
  const [j, mo, a] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(a, mo - 1, j);
  return d.getFullYear() === a && d.getMonth() === mo - 1 && d.getDate() === j;
}

function moisValide(txt) {
  const m = /^(\d{2})\/(\d{4})$/.exec(txt);
  return !!m && Number(m[1]) >= 1 && Number(m[1]) <= 12;
}

$("btn-annuler-identite").addEventListener("click", ouvrirAccueil);

$("form-identite").addEventListener("submit", (e) => {
  e.preventDefault();
  const nom = $("f-nom").value.trim();
  const prenom = $("f-prenom").value.trim();
  const classe = $("f-classe").value;
  const date = $("f-date").value.trim();
  const suivi = $("f-suivi").value.trim();
  const erreurs = [];
  if (!nom) erreurs.push("le nom");
  if (!prenom) erreurs.push("le prénom");
  if (!classe) erreurs.push("la classe");
  if (!dateValide(date)) erreurs.push("la date du jour (jj/mm/aaaa)");
  if (suivi && !moisValide(suivi)) erreurs.push("la date de début du suivi (mm/aaaa)");
  if (erreurs.length) {
    $("erreur-identite").textContent = "À compléter ou corriger : " + erreurs.join(", ") + ".";
    return;
  }
  bilan = nouveauBilan({ nom, prenom, classe, date_bilan: date, debut_suivi: suivi || null });
  sauver();
  ouvrirTransition();
});

/* ---------------------------------------------------------------------
   Transition entre deux parties, et pause (SPEC 2.2)
   --------------------------------------------------------------------- */
function ouvrirTransition() {
  const suite = prochainePartie();
  if (!suite) return terminer();
  bilan.partie_courante = null;
  sauver();
  const rang = PARTIES.indexOf(suite) + 1;
  $("transition-etape").textContent = `Partie ${rang} sur ${PARTIES.length}`;
  $("transition-titre").textContent = NOMS_PARTIES[suite];
  $("transition-consigne").textContent = CONSIGNES[suite];
  // Chemin des parties : faites (soleil), en cours (vert), à venir (blanc).
  const chemin = $("transition-chemin");
  chemin.innerHTML = "";
  PARTIES.forEach((p, i) => {
    const etat = p === suite ? "actuel" : bilan.parties[p].statut === "a_faire" ? "" : "fait";
    if (i > 0) chemin.appendChild(el("span", `trait ${etat === "fait" || etat === "actuel" ? "fait" : ""}`));
    chemin.appendChild(el("span", `pas ${etat}`, etat === "fait" ? "★" : String(i + 1)));
  });
  // La pause est proposée entre deux parties, pas avant la première.
  const dejaCommence = PARTIES.some((p) => bilan.parties[p].statut !== "a_faire");
  $("btn-pause").classList.toggle("cache", !dejaCommence);
  afficher("ecran-transition");
}

$("btn-commencer").addEventListener("click", () => {
  const suite = prochainePartie();
  bilan.partie_courante = suite;
  const partie = bilan.parties[suite];
  partie.statut = "en_cours";
  partie.debut = maintenant();
  sauver();
  if (SERIES[suite]) demarrerSerie(suite);
  else if (suite === "chiffres") demarrerTaupe();
  else if (suite === "copie") ouvrirChoixTexte();
});

$("btn-pause").addEventListener("click", () => {
  bilan.statut = "pause";
  bilan.pauses.push({ le: maintenant(), partie_suivante: prochainePartie() });
  sauver();
  $("pause-suite").textContent = NOMS_PARTIES[prochainePartie()];
  afficherPause(false);
});

// Écran de pause : entre deux parties, ou pendant la copie (avec « Reprendre la copie »).
function afficherPause(pendantCopie) {
  $("pause-entre").classList.toggle("cache", pendantCopie);
  $("pause-copie").classList.toggle("cache", !pendantCopie);
  $("btn-reprendre-copie").classList.toggle("cache", !pendantCopie);
  afficher("ecran-pause");
}

$("btn-retour-accueil-pause").addEventListener("click", ouvrirAccueil);

function finirPartie(nom) {
  const partie = bilan.parties[nom];
  partie.statut = "terminee";
  partie.fin = maintenant();
  bilan.partie_courante = null;
  sauver();
  ouvrirTransition();
}

/* ---------------------------------------------------------------------
   Capture d'un caractère (séries et chasse-taupe)
   Sur iPad, le clavier virtuel ne s'affiche que si un champ de saisie a le
   focus. On lit donc ce qui arrive dans le champ, puis on le vide.
   --------------------------------------------------------------------- */
function brancherCapture(champ, surCaractere) {
  let enComposition = false;
  champ.addEventListener("compositionstart", () => (enComposition = true));
  champ.addEventListener("compositionend", () => {
    enComposition = false;
    lire();
  });
  champ.addEventListener("input", (e) => {
    if (enComposition || e.isComposing) return;
    lire();
  });
  function lire() {
    const valeur = champ.value;
    champ.value = "";
    if (valeur === "") return;
    surCaractere(valeur);
  }
}

function focaliser(champ) {
  champ.value = "";
  champ.focus({ preventScroll: true });
}

// Un appui n'importe où sur l'écran (sauf un bouton) remet le curseur dans la
// zone de frappe : sinon, après un clic sur une taupe ou sur le terrain, le
// clavier n'est plus écouté.
function garderFocus(idEcran, champ) {
  $(idEcran).addEventListener("pointerdown", (e) => {
    if (e.target.closest("button") || e.target === champ) return;
    e.preventDefault();
    champ.focus({ preventScroll: true });
  });
}
garderFocus("ecran-serie", $("serie-saisie"));
garderFocus("ecran-taupe", $("taupe-saisie"));

function reponseItem(attendu, tape, debutMs) {
  const variante = tape !== attendu && VARIANTES_TYPO[tape] === attendu;
  return {
    attendu,
    tape,
    juste: tape === attendu || variante,
    variante_typo: variante,
    passe: false,
    temps_ms: Math.round(performance.now() - debutMs),
  };
}

function reponsePassee(attendu, debutMs) {
  return { attendu, tape: null, juste: false, variante_typo: false, passe: true, temps_ms: Math.round(performance.now() - debutMs) };
}

/* ---------------------------------------------------------------------
   Séries : accents, ponctuation, signes (SPEC 2.5.3, 2.5.4, 2.5.6, 2.5.7)
   Le jeune tape sa réponse dans une barre de saisie, puis la valide (bouton
   « Valider » ou touche Entrée du clavier). Quelle que soit la réponse,
   l'item suivant s'affiche ensuite.
   --------------------------------------------------------------------- */
const serie = { nom: null, index: 0, debut: 0, corrections: 0, longueurBarre: 0 };

function demarrerSerie(nom) {
  serie.nom = nom;
  bilan.parties[nom].items = [];
  serie.index = 0;
  sauver();
  $("serie-titre").textContent = NOMS_PARTIES[nom];
  afficher("ecran-serie");
  afficherItem();
  focaliser($("serie-saisie"));
}

function afficherItem() {
  const liste = SERIES[serie.nom];
  const cible = $("serie-cible");
  cible.textContent = liste[serie.index];
  cible.classList.remove("nouveau");
  void cible.offsetWidth; // relance la petite animation d'apparition
  cible.classList.add("nouveau");
  $("serie-consigne").textContent =
    (serie.nom === "accents" ? "Tape cette lettre" : "Tape ce signe") + ", puis touche Valider !";
  // Nouvel item : barre vide, compteur d'effacements remis à zéro.
  $("serie-saisie").value = "";
  $("serie-valider").disabled = true;
  serie.corrections = 0;
  serie.longueurBarre = 0;
  const points = $("serie-points");
  points.innerHTML = "";
  liste.forEach((_, i) => points.appendChild(el("i", i < serie.index ? "fait" : i === serie.index ? "actuel" : "")));
  serie.debut = performance.now();
}

function enregistrerItem(reponse) {
  bilan.parties[serie.nom].items.push(reponse);
  sauver();
  serie.index += 1;
  if (serie.index >= SERIES[serie.nom].length) {
    $("serie-saisie").blur();
    finirPartie(serie.nom);
  } else {
    afficherItem();
  }
}

const barre = $("serie-saisie");

// Suivi de la barre : le bouton Valider n'est actif que s'il y a une réponse, et
// chaque effacement avant validation est compté (champ "corrections").
barre.addEventListener("input", () => {
  if (barre.value.length < serie.longueurBarre) serie.corrections += 1;
  serie.longueurBarre = barre.value.length;
  $("serie-valider").disabled = barre.value.trim() === "";
});

function validerSerie() {
  if (!serie.nom || $("ecran-serie").classList.contains("cache")) return;
  const tape = barre.value.trim(); // espaces autour ignorés
  if (tape === "") return;
  const reponse = reponseItem(SERIES[serie.nom][serie.index], tape, serie.debut);
  reponse.corrections = serie.corrections;
  enregistrerItem(reponse);
  if (!$("ecran-serie").classList.contains("cache")) barre.focus({ preventScroll: true });
}

$("serie-valider").addEventListener("click", validerSerie);
barre.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    validerSerie();
  }
});

$("serie-passer").addEventListener("click", () => {
  const reponse = reponsePassee(SERIES[serie.nom][serie.index], serie.debut);
  reponse.corrections = serie.corrections;
  enregistrerItem(reponse);
  if (!$("ecran-serie").classList.contains("cache")) barre.focus({ preventScroll: true });
});

// Les boutons ne volent pas le focus à la barre : sur iPad, le clavier reste ouvert.
for (const id of ["serie-valider", "serie-passer"]) {
  $(id).addEventListener("pointerdown", (e) => e.preventDefault());
}

/* ---------------------------------------------------------------------
   Chiffres : chasse-taupe (SPEC 2.5.5, 2.5.7)
   10 taupes, chaque chiffre une fois, ordre aléatoire, sans limite de temps.
   --------------------------------------------------------------------- */
const SVG_TAUPE = `
<svg viewBox="0 0 100 90" aria-hidden="true">
  <ellipse cx="50" cy="60" rx="40" ry="34" fill="#6b4a2b"/>
  <ellipse cx="50" cy="70" rx="24" ry="18" fill="#c89f74"/>
  <circle cx="36" cy="46" r="6" fill="#fff"/><circle cx="64" cy="46" r="6" fill="#fff"/>
  <circle cx="37" cy="47" r="3.2" fill="#111"/><circle cx="63" cy="47" r="3.2" fill="#111"/>
  <ellipse cx="50" cy="60" rx="8" ry="6" fill="#e56b8a"/>
  <circle cx="18" cy="30" r="8" fill="#6b4a2b"/><circle cx="82" cy="30" r="8" fill="#6b4a2b"/>
</svg>`;

// Marteau vu de profil, en position de frappe : la tête (à gauche) frappe par
// sa face du bas ; il pivote autour du bout du manche (à droite).
const SVG_MARTEAU = `
<svg viewBox="0 0 100 100" aria-hidden="true">
  <rect x="24" y="45" width="74" height="10" rx="5" fill="#b7793a" stroke="#6b4218" stroke-width="2"/>
  <rect x="80" y="44" width="18" height="12" rx="4" fill="#6b4218"/>
  <rect x="2" y="22" width="30" height="54" rx="8" fill="#ef4444" stroke="#991b1b" stroke-width="2.5"/>
  <rect x="7" y="27" width="8" height="40" rx="4" fill="#fca5a5"/>
</svg>`;

// Position, dans le carré du marteau, du milieu de la face qui frappe.
const MARTEAU_IMPACT_X = 0.17;
const MARTEAU_IMPACT_Y = 0.76;
const MARTEAU_DELAI_IMPACT = 230; // ms, à accorder avec l'animation « coup » du CSS

const taupe = { ordre: [], index: 0, debut: 0, active: false };

function construireTerrain() {
  const rangee = $("rangee");
  rangee.innerHTML = "";
  for (const c of CHIFFRES_TROUS) {
    const trou = document.createElement("div");
    trou.className = "trou";
    trou.dataset.chiffre = c;
    trou.innerHTML =
      `<div class="fosse"><div class="taupe">${SVG_TAUPE}</div></div>` +
      `<div class="choc"><span>★</span><span>★</span><span>★</span></div>` +
      `<div class="nuage"><i></i><i></i><i></i></div>` +
      `<div class="chiffre">${c}</div>`;
    rangee.appendChild(trou);
  }
  $("marteau").querySelector(".bras").innerHTML = SVG_MARTEAU;
}

function trouDe(chiffre) {
  return document.querySelector(`#rangee .trou[data-chiffre="${chiffre}"]`);
}

// Fait apparaître le marteau au-dessus du trou du chiffre tapé et l'abat ;
// surImpact est appelé au moment où il touche.
function frapper(chiffre, surImpact) {
  const terrain = $("terrain");
  const marteau = $("marteau");
  const trou = trouDe(chiffre);
  const rT = terrain.getBoundingClientRect();
  const fosse = trou.querySelector(".fosse").getBoundingClientRect();
  const largeur = fosse.width * 1.5;
  const cx = fosse.left - rT.left + fosse.width / 2;
  // Point d'impact : la tête de la taupe si elle est sortie, sinon l'entrée du trou.
  const corps = trou.classList.contains("sortie") ? trou.querySelector(".taupe").getBoundingClientRect() : null;
  const impactY = corps ? corps.top - rT.top + corps.height * 0.12 : fosse.bottom - rT.top - fosse.height * 0.22;
  // Sur la moitié droite, le marteau est retourné pour ne pas sortir de l'écran.
  const miroir = CHIFFRES_TROUS.indexOf(chiffre) >= CHIFFRES_TROUS.length / 2;
  marteau.classList.toggle("miroir", miroir);
  marteau.style.width = marteau.style.height = `${largeur}px`;
  marteau.style.left = `${cx - (miroir ? 1 - MARTEAU_IMPACT_X : MARTEAU_IMPACT_X) * largeur}px`;
  marteau.style.top = `${impactY - MARTEAU_IMPACT_Y * largeur}px`;
  marteau.classList.remove("frappe");
  void marteau.offsetWidth; // relance l'animation si on frappe deux fois de suite
  marteau.classList.add("frappe");
  setTimeout(surImpact, MARTEAU_DELAI_IMPACT);
}

function rentrerTaupes() {
  document.querySelectorAll("#rangee .trou").forEach((t) => t.classList.remove("sortie"));
}

function melanger(liste) {
  const t = liste.slice();
  for (let i = t.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [t[i], t[j]] = [t[j], t[i]];
  }
  return t;
}

function demarrerTaupe() {
  construireTerrain();
  taupe.ordre = melanger(CHIFFRES_TROUS);
  taupe.index = 0;
  bilan.parties.chiffres.ordre = taupe.ordre.slice();
  bilan.parties.chiffres.items = [];
  sauver();
  afficher("ecran-taupe");
  focaliser($("taupe-saisie"));
  setTimeout(sortirTaupe, 400);
}

function sortirTaupe() {
  const c = taupe.ordre[taupe.index];
  document.querySelectorAll("#rangee .trou").forEach((t) => {
    t.classList.remove("touchee", "poussiere", "rate");
    t.classList.toggle("sortie", t.dataset.chiffre === c);
  });
  $("taupe-progression").textContent = `Taupe ${taupe.index + 1} sur ${taupe.ordre.length}`;
  taupe.debut = performance.now();
  taupe.active = true;
}

// La réponse est enregistrée tout de suite (le temps de réponse ne compte pas
// l'animation) ; la taupe suivante sort une fois l'animation finie.
function enregistrerTaupe(reponse, delaiSuite) {
  taupe.active = false;
  bilan.parties.chiffres.items.push(reponse);
  sauver();
  taupe.index += 1;
  setTimeout(() => {
    if (taupe.index >= taupe.ordre.length) {
      rentrerTaupes();
      $("taupe-saisie").blur();
      setTimeout(() => finirPartie("chiffres"), 400);
    } else {
      sortirTaupe();
    }
  }, delaiSuite);
}

brancherCapture($("taupe-saisie"), (tape) => {
  if (!taupe.active || $("ecran-taupe").classList.contains("cache")) return;
  const attendu = taupe.ordre[taupe.index];
  enregistrerTaupe(reponseItem(attendu, tape, taupe.debut), 900);
  const premier = tape.charAt(0);
  // Taupe non touchée (mauvaise touche) : signal discret. La taupe reste sortie et
  // secoue la tête (« non »), puis redescend. Aucune couleur d'alerte.
  const manque = () => {
    const sortie = trouDe(attendu);
    sortie.classList.add("rate");
    setTimeout(() => sortie.classList.remove("sortie"), 480);
  };
  if (!CHIFFRES_TROUS.includes(premier)) {
    // Touche qui n'est pas un chiffre : pas de marteau, la taupe secoue la tête.
    manque();
    return;
  }
  frapper(premier, () => {
    const vise = trouDe(premier);
    if (premier === attendu && tape === attendu) {
      vise.classList.remove("sortie");
      vise.classList.add("touchee");
    } else {
      // Mauvais trou : le marteau tape dans le vide (petit nuage de terre).
      vise.classList.add("poussiere");
      manque();
    }
  });
});

$("taupe-passer").addEventListener("click", () => {
  if (!taupe.active) return;
  enregistrerTaupe(reponsePassee(taupe.ordre[taupe.index], taupe.debut), 450);
  rentrerTaupes();
  focaliser($("taupe-saisie"));
});

/* ---------------------------------------------------------------------
   Copie (SPEC 2.6, 2.7)
   Chronomètre lancé à la première frappe ; arrêt par « Terminé » (durée de la
   première à la dernière frappe) ou automatiquement à 5 minutes.
   Chaque modification du texte est enregistrée avec son moment.
   --------------------------------------------------------------------- */
const copie = { texte: null, t0: null, precedent: "", minuteur: null, fini: false };

function ouvrirChoixTexte() {
  const zone = $("cartes-textes");
  zone.innerHTML = "";
  for (const t of TEXTES_COPIE) {
    const b = document.createElement("button");
    b.className = "carte-texte";
    b.innerHTML = `<img src="${t.image}" alt=""><span></span>`;
    b.querySelector("span").textContent = t.titre;
    b.addEventListener("click", () => choisirTexte(t));
    zone.appendChild(b);
  }
  afficher("ecran-choix");
}

// La copie a-t-elle un texte choisi et commencé (au moins une frappe) ?
function copieCommencee() {
  const p = bilan.parties.copie;
  return !!p.texte_id && (p.frappes || []).length > 0;
}

// Copie en cours : un texte est choisi et la partie n'est pas terminée.
function copieEnCours() {
  const p = bilan.parties.copie;
  return p.statut === "en_cours" && !!p.texte_id;
}

// Fenêtre de question : renvoie la valeur du bouton touché.
function demander(message, boutons) {
  return new Promise((resolve) => {
    $("modale-texte").textContent = message;
    const zone = $("modale-boutons");
    zone.innerHTML = "";
    for (const b of boutons) {
      const bouton = el("button", b.classe, b.texte);
      bouton.type = "button";
      bouton.addEventListener("click", () => {
        $("modale").classList.add("cache");
        resolve(b.valeur);
      });
      zone.appendChild(bouton);
    }
    $("modale").classList.remove("cache");
  });
}

// Choix d'un texte, y compris quand on revient à la sélection en cours de copie :
// - rien d'écrit : le texte démarre ;
// - même texte déjà commencé : reprendre ou recommencer ;
// - autre texte alors que le précédent est commencé : confirmation, puis les
//   données de l'ancien texte sont effacées.
async function choisirTexte(t) {
  const p = bilan.parties.copie;
  if (!copieCommencee()) return demarrerCopie(t);
  if (p.texte_id === t.id) {
    const choix = await demander(`Tu as déjà commencé « ${t.titre} ».`, [
      { texte: "Reprendre", valeur: "reprendre" },
      { texte: "Recommencer", valeur: "recommencer", classe: "danger" },
    ]);
    if (choix === "reprendre") reprendreCopie();
    else demarrerCopie(t);
    return;
  }
  const choix = await demander(
    `Si tu changes de texte, ce que tu as écrit sur « ${p.titre} » sera effacé. Tu veux changer de texte ?`,
    [
      { texte: "Non, garder", valeur: "non", classe: "secondaire" },
      { texte: "Oui, changer", valeur: "oui", classe: "danger" },
    ]
  );
  if (choix === "oui") demarrerCopie(t);
}

function demarrerCopie(texte) {
  clearInterval(copie.minuteur);
  copie.texte = texte;
  copie.t0 = null;
  copie.precedent = "";
  copie.fini = false;
  const p = bilan.parties.copie;
  // Remplace entièrement les données de l'éventuel texte précédent.
  Object.assign(p, {
    texte_id: texte.id,
    titre: texte.titre,
    texte_modele: texte.texte,
    duree_max_s: DUREE_COPIE_S,
    debut_frappe: null,
    texte_final: "",
    frappes: [],
    ecoule_ms: 0,
  });
  sauver();
  $("copie-titre").textContent = texte.titre;
  $("copie-modele").textContent = texte.texte;
  const zone = $("copie-saisie");
  zone.value = "";
  zone.readOnly = false;
  $("chrono").textContent = `${DUREE_COPIE_S} s`;
  $("btn-termine").disabled = true;
  afficher("ecran-copie");
  zone.focus({ preventScroll: true });
}

// Reprise de la copie là où elle s'est arrêtée (retour au choix, pause) : le texte
// et les frappes viennent du bilan enregistré, et le chronomètre repart du temps
// déjà écoulé, sans compter le temps passé à l'arrêt.
function reprendreCopie() {
  const p = bilan.parties.copie;
  const texte = TEXTES_COPIE.find((t) => t.id === p.texte_id);
  if (!texte) return ouvrirChoixTexte();
  clearInterval(copie.minuteur);
  copie.texte = texte;
  copie.fini = false;
  copie.precedent = p.texte_final || "";
  const commencee = (p.frappes || []).length > 0;
  const ecoule = p.ecoule_ms || 0;
  copie.t0 = commencee ? performance.now() - ecoule : null;
  $("copie-titre").textContent = p.titre;
  $("copie-modele").textContent = p.texte_modele;
  const zone = $("copie-saisie");
  zone.value = copie.precedent;
  zone.readOnly = false;
  $("btn-termine").disabled = !commencee;
  $("chrono").textContent = `${Math.max(0, Math.ceil(DUREE_COPIE_S - ecoule / 1000))} s`;
  if (commencee) copie.minuteur = setInterval(majChrono, 250);
  afficher("ecran-copie");
  zone.focus({ preventScroll: true });
  zone.setSelectionRange(zone.value.length, zone.value.length);
}

// Arrête le chronomètre sans terminer la copie : le temps écoulé est gardé.
function figerCopie() {
  if (copie.fini) return;
  clearInterval(copie.minuteur);
  const p = bilan.parties.copie;
  p.ecoule_ms = copie.t0 === null ? 0 : Math.round(performance.now() - copie.t0);
  $("copie-saisie").blur();
  sauver();
}

$("btn-copie-choix").addEventListener("click", () => {
  figerCopie();
  ouvrirChoixTexte();
});

$("btn-copie-pause").addEventListener("click", () => {
  figerCopie();
  bilan.statut = "pause";
  bilan.pauses.push({ le: maintenant(), pendant_copie: true, ecoule_ms: bilan.parties.copie.ecoule_ms });
  sauver();
  afficherPause(true);
});

$("btn-reprendre-copie").addEventListener("click", () => {
  bilan.statut = "en_cours";
  sauver();
  reprendreCopie();
});

// Différence entre l'ancien et le nouveau texte : position, nombre de
// caractères supprimés et texte ajouté (couvre frappe, effacement, suggestion,
// correction automatique).
function difference(avant, apres) {
  let debut = 0;
  while (debut < avant.length && debut < apres.length && avant[debut] === apres[debut]) debut++;
  let finA = avant.length, finB = apres.length;
  while (finA > debut && finB > debut && avant[finA - 1] === apres[finB - 1]) { finA--; finB--; }
  return { pos: debut, suppr: finA - debut, ajout: apres.slice(debut, finB) };
}

$("copie-saisie").addEventListener("input", (e) => {
  if (copie.fini) return;
  const p = bilan.parties.copie;
  const valeur = e.target.value;
  const now = performance.now();
  if (copie.t0 === null) {
    copie.t0 = now;
    p.debut_frappe = maintenant();
    copie.minuteur = setInterval(majChrono, 250);
    $("btn-termine").disabled = false;
  }
  const t = Math.round(now - copie.t0);
  const d = difference(copie.precedent, valeur);
  if (d.suppr || d.ajout) p.frappes.push({ t_ms: t, pos: d.pos, suppr: d.suppr, ajout: d.ajout });
  copie.precedent = valeur;
  p.texte_final = valeur;
  sauver();
  if (t >= DUREE_COPIE_S * 1000) arreterCopie("temps_ecoule");
});

function majChrono() {
  if (copie.t0 === null || copie.fini) return;
  const ecoule = performance.now() - copie.t0;
  const reste = Math.max(0, Math.ceil(DUREE_COPIE_S - ecoule / 1000));
  $("chrono").textContent = `${reste} s`;
  if (ecoule >= DUREE_COPIE_S * 1000) arreterCopie("temps_ecoule");
}

$("btn-termine").addEventListener("click", () => arreterCopie("termine"));

function compterCaracteres(texte) {
  return Array.from(texte.replace(/\s/g, "")).length;
}

function arreterCopie(mode) {
  if (copie.fini) return;
  copie.fini = true;
  clearInterval(copie.minuteur);
  const zone = $("copie-saisie");
  zone.readOnly = true;
  zone.blur();
  const p = bilan.parties.copie;
  p.texte_final = zone.value;
  p.arret = mode;
  let duree_s;
  if (mode === "temps_ecoule") {
    duree_s = DUREE_COPIE_S;
  } else {
    const derniere = p.frappes.length ? p.frappes[p.frappes.length - 1].t_ms : 0;
    duree_s = derniere / 1000;
  }
  p.duree_s = duree_s;
  p.caracteres_hors_espaces = compterCaracteres(p.texte_final);
  // Vitesse (SPEC 2.7) : (caractères hors espaces ÷ 5) ÷ minutes réelles.
  p.vitesse_mots_min = duree_s > 0 ? (p.caracteres_hors_espaces / 5) / (duree_s / 60) : null;
  sauver();
  finirPartie("copie");
}

/* ---------------------------------------------------------------------
   Fin et partage des données (SPEC 2.2)
   --------------------------------------------------------------------- */
function terminer() {
  bilan.statut = "termine";
  bilan.termine_le = maintenant();
  sauver();
  $("fin-message").textContent = "";
  afficherRetour();
  afficher("ecran-fin");
}

/* ---------------------------------------------------------------------
   Retour au jeune (SPEC 2.8) : indicateurs par exercice, pas de score total.
   --------------------------------------------------------------------- */
function el(balise, classe, texte) {
  const e = document.createElement(balise);
  if (classe) e.className = classe;
  if (texte !== undefined) e.textContent = texte;
  return e;
}

function pourcent(n) {
  return n === null ? "—" : `${Math.round(n)} %`;
}

function carteSerie(nom) {
  const ind = indicateursSerie(bilan.parties[nom]);
  const carte = el("div", "carte carte-retour");
  carte.appendChild(el("h2", null, NOMS_PARTIES[nom]));
  const jauge = el("div", "jauge");
  const rempli = el("div", "jauge-rempli");
  rempli.style.width = `${ind.reussite_pct || 0}%`;
  jauge.appendChild(rempli);
  carte.appendChild(jauge);
  carte.appendChild(el("p", "jauge-valeur", `Réussite : ${pourcent(ind.reussite_pct)}`));
  const details = el("p", "details");
  details.textContent =
    `Ratés : ${ind.rates} · Passés : ${ind.passes}` +
    (ind.temps_moyen_s !== null ? ` · Temps moyen : ${uneDecimale(ind.temps_moyen_s)} s` : "");
  carte.appendChild(details);
  return carte;
}

function carteCopie() {
  const ind = indicateursCopie(bilan.parties.copie);
  const carte = el("div", "carte carte-retour");
  carte.appendChild(el("h2", null, "Vitesse de frappe"));
  if (!ind) return carte;
  const vitesse = ind.vitesse_mots_min;
  const cible = repereVitesse(bilan.patient.classe);
  const regle = el("div", "regle");
  const piste = el("div", "regle-piste");
  const rempli = el("div", "regle-rempli");
  // Échelle : la cible au bout de la règle ; sans cible, la règle est pleine.
  const part = cible ? Math.min(1, (vitesse || 0) / cible) : 1;
  rempli.style.width = `${part * 100}%`;
  piste.appendChild(rempli);
  const bulle = el("div", "regle-bulle", `${uneDecimale(vitesse)}`);
  bulle.style.left = `${part * 100}%`;
  regle.appendChild(bulle);
  regle.appendChild(piste);
  if (cible) {
    const etoile = el("div", "regle-etoile");
    etoile.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.8l3.1 6.4 7 1-5.1 4.9 1.2 7-6.2-3.3-6.2 3.3 1.2-7L1.9 9.2l7-1z"/></svg><span>${uneDecimale(cible)}</span>`;
    regle.appendChild(etoile);
  }
  carte.appendChild(regle);
  carte.appendChild(el("p", "jauge-valeur", `${uneDecimale(vitesse)} mots par minute`));
  carte.appendChild(
    el("p", "details", cible
      ? `Vitesse à atteindre ${bilan.patient.classe === "Supérieur" ? "dans le supérieur" : "en " + bilan.patient.classe} : ${uneDecimale(cible)} mots par minute`
      : "")
  );
  carte.appendChild(
    el("p", "details",
      `Texte recopié : ${pourcent(ind.avancement_pct)} · Précision : ${pourcent(ind.precision_pct)} · Effacements : ${ind.effacements}`)
  );
  return carte;
}

function afficherRetour() {
  const zone = $("retour");
  zone.innerHTML = "";
  for (const nom of ["accents", "ponctuation", "chiffres", "signes"]) zone.appendChild(carteSerie(nom));
  zone.appendChild(carteCopie());
}

function nomFichier() {
  const propre = (s) =>
    (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
  const [j, m, a] = (bilan.patient.date_bilan || "").split("/");
  const date = a ? `${a}-${m}-${j}` : "sans-date";
  return `bilan-clavier_${propre(bilan.patient.nom)}_${propre(bilan.patient.prenom)}_${date}.json`;
}

async function partagerDonnees(zoneMessage) {
  zoneMessage.className = "message";
  bilan.exporte_le = maintenant();
  sauver();
  const fichier = new File([JSON.stringify(bilan, null, 2)], nomFichier(), { type: "application/json" });
  if (navigator.canShare && navigator.canShare({ files: [fichier] })) {
    try {
      await navigator.share({ files: [fichier], title: fichier.name });
      zoneMessage.textContent = "Fichier envoyé au menu de partage. Vérifie qu'il est bien arrivé.";
    } catch (err) {
      // Menu de partage fermé sans choix : aucun message. Seul un vrai échec est signalé.
      zoneMessage.textContent = err.name === "AbortError" ? "" : "Le partage a échoué : " + err.message;
      if (err.name !== "AbortError") zoneMessage.classList.add("erreur");
    }
    return;
  }
  // Secours : téléchargement du fichier.
  const url = URL.createObjectURL(fichier);
  const a = document.createElement("a");
  a.href = url;
  a.download = fichier.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  zoneMessage.textContent = "Partage indisponible sur cet appareil : le fichier a été téléchargé.";
}

$("btn-partager-fin").addEventListener("click", () => partagerDonnees($("fin-message")));

$("btn-effacer-fin").addEventListener("click", () => {
  if (confirm("Le fichier a-t-il bien été reçu ? L'évaluation sera effacée de cet iPad.")) {
    effacer();
    ouvrirAccueil();
  }
});

/* ---------------------------------------------------------------------
   Démarrage
   La page de présentation (presentation.html) définit MODE_PRESENTATION et
   démarre elle-même : elle ne lit jamais le bilan enregistré de l'outil patient.
   --------------------------------------------------------------------- */
if (!window.MODE_PRESENTATION) ouvrirAccueil();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch((e) => console.error("Mode hors ligne indisponible", e));
}
