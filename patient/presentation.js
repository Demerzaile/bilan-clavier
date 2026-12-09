"use strict";

/* =====================================================================
   Version de présentation de l'outil patient (presentation.html).
   C'est le même code que l'outil patient (app.js) : tous les écrans et tous les
   parcours y sont, tels quels (accueil et ses états, identification, consignes,
   exercices, pause, reprise, choix du texte, résultats, partage, suppression).
   Ajouts propres à la présentation :
   - une barre fixe pour aller directement à un écran ou à un exercice, et revenir
     en arrière ;
   - le bilan n'existe qu'en mémoire : rien n'est lu ni écrit dans le stockage de
     l'iPad (aucun risque de toucher un bilan réel), et rien n'est envoyé.
   Chargé après app.js, dont il utilise les fonctions et variables globales.
   ===================================================================== */

/* ---------------------------------------------------------------------
   Stockage en mémoire à la place du stockage de l'iPad
   --------------------------------------------------------------------- */
let memoire = null;
sauver = function () {
  if (!bilan) return;
  bilan.modifie_le = maintenant();
  memoire = JSON.stringify(bilan);
};
charger = function () { return memoire ? JSON.parse(memoire) : null; };
effacer = function () { memoire = null; bilan = null; };

// Aucun fichier n'est partagé ni téléchargé.
partagerDonnees = async function (zoneMessage) {
  zoneMessage.className = "message";
  zoneMessage.textContent = "Présentation : sur l'outil réel, le menu de partage de l'iPad s'ouvre ici. Rien n'est envoyé dans cette version.";
};

/* ---------------------------------------------------------------------
   Garde-fous : ne pas laisser agir ce qui a été lancé avant qu'on change d'écran
   --------------------------------------------------------------------- */
const sortirTaupeReel = sortirTaupe;
sortirTaupe = function () {
  if ($("ecran-taupe").classList.contains("cache")) return;
  sortirTaupeReel();
};

const finirPartieReel = finirPartie;
finirPartie = function (nom) {
  if (!bilan || bilan.parties[nom].statut !== "en_cours") return;
  finirPartieReel(nom);
};

// Écran de consigne ouvert par la barre (et non par le déroulé normal) : « Commencer »
// lance alors cet exercice-là, quelle que soit sa place dans la séquence.
let introNom = null;
const ouvrirTransitionReel = ouvrirTransition;
ouvrirTransition = function () {
  introNom = null;
  ouvrirTransitionReel();
};

function toutArreter() {
  clearInterval(copie.minuteur);
  taupe.active = false;
  $("modale").classList.add("cache");
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
}

const ecranVisible = () => {
  const e = Array.from(document.querySelectorAll(".ecran")).find((x) => !x.classList.contains("cache"));
  return e ? e.id : null;
};

function assurerBilan() {
  if (!bilan) bilan = charger();
  if (!bilan) {
    bilan = nouveauBilan({
      nom: "Démonstration", prenom: "Élève", classe: $("demo-classe").value || "CM1",
      date_bilan: dateDuJour(), debut_suivi: null,
    });
    sauver();
  }
}

/* ---------------------------------------------------------------------
   Aller à un écran
   --------------------------------------------------------------------- */
// Accueil : une évaluation en cours est mise en pause (comme avec « Mettre en pause »),
// pour que l'accueil propose « Reprendre ». Un exercice entamé repartira de zéro.
function allerAccueil() {
  const ecran = ecranVisible();
  if (bilan && bilan.statut === "en_cours") {
    if (ecran === "ecran-copie") figerCopie();
    for (const nom of PARTIES) {
      const p = bilan.parties[nom];
      if (p.statut === "en_cours" && !(nom === "copie" && p.texte_id)) bilan.parties[nom] = { statut: "a_faire" };
    }
    bilan.statut = "pause";
    bilan.partie_courante = null;
    if (copieEnCours()) bilan.pauses.push({ le: maintenant(), pendant_copie: true, ecoule_ms: bilan.parties.copie.ecoule_ms || 0 });
    else bilan.pauses.push({ le: maintenant(), partie_suivante: prochainePartie() });
    sauver();
  }
  toutArreter();
  ouvrirAccueil();
}

function allerIdentification() {
  toutArreter();
  $("btn-nouvelle").click(); // même écran, même remise à zéro du formulaire
}

// Consigne d'un exercice choisi dans la barre.
function allerExercice(nom) {
  toutArreter();
  assurerBilan();
  introNom = nom;
  bilan.partie_courante = null;
  sauver();
  $("transition-etape").textContent = `Partie ${PARTIES.indexOf(nom) + 1} sur ${PARTIES.length}`;
  $("transition-titre").textContent = NOMS_PARTIES[nom];
  $("transition-consigne").textContent = CONSIGNES[nom];
  const chemin = $("transition-chemin");
  chemin.innerHTML = "";
  PARTIES.forEach((p, i) => {
    const etat = p === nom ? "actuel" : bilan.parties[p].statut === "terminee" ? "fait" : "";
    if (i > 0) chemin.appendChild(el("span", `trait ${etat ? "fait" : ""}`));
    chemin.appendChild(el("span", `pas ${etat}`, etat === "fait" ? "★" : String(i + 1)));
  });
  // Comme dans l'outil patient : pas de pause avant la première partie.
  $("btn-pause").classList.toggle("cache", !PARTIES.some((p) => bilan.parties[p].statut !== "a_faire"));
  afficher("ecran-transition");
}

function lancerExercice(nom) {
  introNom = null;
  if (bilan.statut !== "en_cours") {
    bilan.statut = "en_cours";
    delete bilan.termine_le;
  }
  bilan.partie_courante = nom;
  // Une copie déjà commencée est conservée : le choix du texte propose alors
  // reprendre ou recommencer, comme dans l'outil patient.
  if (!(nom === "copie" && copieCommencee())) bilan.parties[nom] = { statut: "en_cours", debut: maintenant() };
  else bilan.parties.copie.statut = "en_cours";
  sauver();
  if (SERIES[nom]) demarrerSerie(nom);
  else if (nom === "chiffres") demarrerTaupe();
  else ouvrirChoixTexte();
}

$("ecran-transition").addEventListener("click", (e) => {
  if (!introNom || !e.target.closest("#btn-commencer")) return;
  e.stopPropagation(); // à la place du déroulé normal (partie suivante de la séquence)
  lancerExercice(introNom);
}, true);

function allerResultats() {
  toutArreter();
  assurerBilan();
  $("fin-message").textContent = "";
  afficherRetour();
  afficher("ecran-fin");
}

// Interruption : l'application se ferme sans avoir été mise en pause. À la réouverture,
// l'évaluation est déclarée interrompue (c'est la règle de l'outil patient).
function simulerIncident() {
  toutArreter();
  sauver();
  ouvrirAccueil();
}

/* ---------------------------------------------------------------------
   Retour en arrière
   --------------------------------------------------------------------- */
function retour() {
  const ecran = ecranVisible();
  if (ecran === "ecran-accueil" || ecran === null) return;
  if (ecran === "ecran-identite") return ouvrirAccueil();
  if (ecran === "ecran-fin") return allerAccueil();
  if (ecran === "ecran-pause") {
    if (copieEnCours()) { $("btn-reprendre-copie").click(); return; }
    bilan.statut = "en_cours";
    return ouvrirTransition();
  }
  if (ecran === "ecran-transition") {
    const commence = bilan && PARTIES.some((p) => bilan.parties[p].statut !== "a_faire");
    if (!commence) { afficher("ecran-identite"); return; }
    return allerAccueil();
  }
  if (ecran === "ecran-serie") {
    if (serie.index > 0) {
      serie.index -= 1;
      bilan.parties[serie.nom].items.pop(); // la réponse à l'item précédent est reprise
      afficherItem();
      focaliser($("serie-saisie"));
      return;
    }
    return allerExercice(serie.nom);
  }
  if (ecran === "ecran-taupe") return allerExercice("chiffres");
  if (ecran === "ecran-choix") return allerExercice("copie");
  if (ecran === "ecran-copie") { $("btn-copie-choix").click(); return; }
}

/* ---------------------------------------------------------------------
   Données d'exemple : complète les parties non faites avec des réponses
   fictives, pour montrer l'écran de résultats sans tout faire passer.
   --------------------------------------------------------------------- */
function remplirExemple() {
  toutArreter();
  assurerBilan();
  const avant = performance.now();
  const reponse = (attendu, rang, ms) => {
    const r = rang % 7 === 5 ? reponsePassee(attendu, avant) : reponseItem(attendu, rang % 7 === 3 ? "x" : attendu, avant);
    r.temps_ms = ms + rang * 130;
    r.corrections = rang % 5 === 2 ? 1 : 0;
    return r;
  };
  for (const nom of PARTIES) {
    if (bilan.parties[nom].statut === "terminee") continue;
    const p = { statut: "terminee", debut: maintenant(), fin: maintenant() };
    if (SERIES[nom]) p.items = SERIES[nom].map((a, i) => reponse(a, i, 1400));
    else if (nom === "chiffres") {
      p.items = CHIFFRES_TROUS.map((a, i) => {
        const r = reponse(a, i, 1100);
        delete r.corrections;
        return r;
      });
    } else {
      const t = TEXTES_COPIE[0];
      const frappes = [];
      let texte = "";
      const n = Math.floor(t.texte.length * 0.6);
      let ms = 600;
      for (let i = 0; i < n; i++) {
        if (i === 20) {
          frappes.push({ t_ms: ms, pos: texte.length, suppr: 0, ajout: "x" }); ms += 380; texte += "x";
          frappes.push({ t_ms: ms, pos: texte.length - 1, suppr: 1, ajout: "" }); ms += 420; texte = texte.slice(0, -1);
        }
        frappes.push({ t_ms: ms, pos: texte.length, suppr: 0, ajout: t.texte[i] }); texte += t.texte[i];
        ms += 330 + ((i * 37) % 5) * 60;
      }
      const duree = frappes[frappes.length - 1].t_ms / 1000;
      const sans = Array.from(texte.replace(/\s/g, "")).length;
      Object.assign(p, {
        texte_id: t.id, titre: t.titre, texte_modele: t.texte, duree_max_s: DUREE_COPIE_S, debut_frappe: maintenant(),
        texte_final: texte, frappes, ecoule_ms: Math.round(duree * 1000), arret: "termine", duree_s: duree,
        caracteres_hors_espaces: sans, vitesse_mots_min: (sans / 5) / (duree / 60),
      });
    }
    bilan.parties[nom] = p;
  }
  bilan.partie_courante = null;
  terminer();
}

/* ---------------------------------------------------------------------
   Barre de navigation
   --------------------------------------------------------------------- */
const COURT = { accents: "Accents", ponctuation: "Ponctuation", chiffres: "Chiffres", signes: "Signes", copie: "Copie" };

const onglets = $("demo-onglets");
for (const nom of PARTIES) {
  const b = el("button", "demo-btn onglet", COURT[nom]);
  b.type = "button";
  b.dataset.nom = nom;
  b.addEventListener("click", () => allerExercice(nom));
  onglets.appendChild(b);
}

$("demo-accueil").addEventListener("click", allerAccueil);
$("demo-retour").addEventListener("click", retour);
$("demo-identification").addEventListener("click", allerIdentification);
$("demo-resultats").addEventListener("click", allerResultats);
$("demo-exemple").addEventListener("click", remplirExemple);
$("demo-incident").addEventListener("click", simulerIncident);
$("demo-classe").addEventListener("change", () => {
  assurerBilan();
  bilan.patient.classe = $("demo-classe").value;
  sauver();
  if (ecranVisible() === "ecran-fin") afficherRetour();
});

// La barre suit l'écran affiché : bouton actif, ✓ sur les exercices faits, classe.
function majBarre() {
  const ecran = ecranVisible();
  let actif = null;
  if (ecran === "ecran-serie") actif = serie.nom;
  else if (ecran === "ecran-taupe") actif = "chiffres";
  else if (ecran === "ecran-choix" || ecran === "ecran-copie") actif = "copie";
  else if (ecran === "ecran-transition") actif = introNom || (bilan ? prochainePartie() : null);
  onglets.querySelectorAll("button").forEach((b) => {
    const fait = bilan && bilan.parties[b.dataset.nom].statut === "terminee";
    b.classList.toggle("actif", b.dataset.nom === actif);
    b.textContent = COURT[b.dataset.nom] + (fait ? " ✓" : "");
  });
  $("demo-accueil").classList.toggle("actif", ecran === "ecran-accueil");
  $("demo-identification").classList.toggle("actif", ecran === "ecran-identite");
  $("demo-resultats").classList.toggle("actif", ecran === "ecran-fin");
  if (bilan && bilan.patient && bilan.patient.classe) $("demo-classe").value = bilan.patient.classe;
}
new MutationObserver(majBarre).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["class"] });

// Le contenu de la page commence sous la barre, quelle que soit sa hauteur.
const barreDemo = $("barre-demo");
const ajusterHauteur = () => document.body.style.setProperty("--haut-barre", `${barreDemo.offsetHeight}px`);
new ResizeObserver(ajusterHauteur).observe(barreDemo);
ajusterHauteur();

ouvrirAccueil();
majBarre();
