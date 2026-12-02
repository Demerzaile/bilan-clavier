"use strict";

/* =====================================================================
   Indicateurs de l'évaluation du clavier (SPEC 2.7 et 2.8).
   Fichier commun à l'outil patient (retour au jeune) et à l'outil
   ergothérapeute.
   ===================================================================== */

// Repères de vitesse (mots/min) par classe, SPEC 2.7. Pas de valeur au-delà
// du CM2 : on attend le BHK Ado, sans valeurs provisoires.
const REPERES_VITESSE = { CP: 2.0, CE1: 4.8, CE2: 6.8, CM1: 9.0, CM2: 9.2 };

function repereVitesse(classe) {
  return Object.prototype.hasOwnProperty.call(REPERES_VITESSE, classe) ? REPERES_VITESSE[classe] : null;
}

// Indicateurs d'une série (accents, ponctuation, signes) ou de la chasse-taupe.
function indicateursSerie(partie) {
  const items = (partie && partie.items) || [];
  const total = items.length;
  const justes = items.filter((i) => i.juste).length;
  const passes = items.filter((i) => i.passe).length;
  const rates = items.filter((i) => !i.juste && !i.passe).length;
  const repondus = items.filter((i) => !i.passe);
  const tempsMoyen = repondus.length
    ? repondus.reduce((s, i) => s + i.temps_ms, 0) / repondus.length / 1000
    : null;
  return {
    total,
    justes,
    passes,
    rates,
    reussite_pct: total ? (justes / total) * 100 : null,
    temps_moyen_s: tempsMoyen,
  };
}

// Distance d'édition (insertions, suppressions, substitutions) entre deux textes.
function distanceEdition(a, b) {
  const A = Array.from(a), B = Array.from(b);
  let prec = Array.from({ length: B.length + 1 }, (_, j) => j);
  for (let i = 1; i <= A.length; i++) {
    const cour = [i];
    for (let j = 1; j <= B.length; j++) {
      cour[j] = Math.min(prec[j] + 1, cour[j - 1] + 1, prec[j - 1] + (A[i - 1] === B[j - 1] ? 0 : 1));
    }
    prec = cour;
  }
  return prec[B.length];
}

function compterHorsEspaces(texte) {
  return Array.from((texte || "").replace(/\s/g, "")).length;
}

// Indicateurs de la copie.
function indicateursCopie(partie) {
  if (!partie || partie.texte_final === undefined) return null;
  const tape = (partie.texte_final || "").trimEnd();
  const modele = partie.texte_modele || "";
  const nTape = Array.from(tape).length;
  const nModele = Array.from(modele).length;
  // Précision : texte tapé comparé au début du modèle de même longueur.
  const debutModele = Array.from(modele).slice(0, nTape).join("");
  const precision = nTape ? Math.max(0, 1 - distanceEdition(tape, debutModele) / nTape) * 100 : null;
  const effacements = (partie.frappes || []).filter((f) => f.suppr > 0 && f.ajout === "").length;
  let vitesse = partie.vitesse_mots_min;
  if (vitesse === undefined && partie.duree_s > 0) {
    vitesse = compterHorsEspaces(partie.texte_final) / 5 / (partie.duree_s / 60);
  }
  return {
    vitesse_mots_min: vitesse === undefined ? null : vitesse,
    duree_s: partie.duree_s ?? null,
    arret: partie.arret || null,
    avancement_pct: nModele ? Math.min(100, (nTape / nModele) * 100) : null,
    precision_pct: precision,
    effacements,
  };
}

// Affichage avec une décimale, virgule française.
function uneDecimale(n) {
  return n === null || n === undefined || Number.isNaN(n) ? "—" : n.toFixed(1).replace(".", ",");
}
