"use strict";

/* =====================================================================
   Indicateurs de l'évaluation du clavier (SPEC 2.7, 2.8 et 3.1).
   Fichier commun à l'outil patient (retour au jeune) et à l'outil
   ergothérapeute.
   ===================================================================== */

// Repères de vitesse (mots/min) par classe, SPEC 2.7.
// - CP à CM2 : vitesses d'écriture manuscrite du BHK enfant (10, 24, 34, 45, 46
//   signes/min, source secondaire : blog) ÷ 5.
// - 6e à 3e : moyennes du BHK Ado (fichier Echelles/BHK Ado.xls, caractères en
//   5 min : 330, 371, 407, 430) ÷ 25. Valeurs gardées exactes, arrondies à
//   l'affichage seulement.
// - 2nde et Supérieur : pas de valeur BHK. Repli sur le visuel Facil'Ordys
//   (lecture graphique) : milieu de la case de la 2nde (22 à 23) et début de la
//   zone « Supérieur » (26).
const REPERES_VITESSE = {
  CP: 2.0, CE1: 4.8, CE2: 6.8, CM1: 9.0, CM2: 9.2,
  "6e": 330 / 25, "5e": 371 / 25, "4e": 407 / 25, "3e": 430 / 25,
  "2nde": 22.5, "Supérieur": 26,
};

// Seuil d'arrêt pendant la copie (proposé, à valider : SPEC 3.1).
const SEUIL_PAUSE_S = 2;

function repereVitesse(classe) {
  return Object.prototype.hasOwnProperty.call(REPERES_VITESSE, classe) ? REPERES_VITESSE[classe] : null;
}

/* ---------------------------------------------------------------------
   Séries (accents, ponctuation, signes) et chasse-taupe
   --------------------------------------------------------------------- */
// Signes « courbes » produits par la ponctuation intelligente de l'iPad : ils
// comptent comme le signe droit correspondant (décision du 06/12/2026).
const VARIANTES_TYPO = { "’": "'", "‘": "'", "“": "\"", "”": "\"", "«": "\"", "»": "\"" };
const memeCaractere = (a, b) => a === b || (VARIANTES_TYPO[a] || a) === (VARIANTES_TYPO[b] || b);

function indicateursSerie(partie) {
  const items = (partie && partie.items) || [];
  const total = items.length;
  // Un item est juste s'il est marqué juste ou s'il n'est qu'une variante
  // typographique du bon signe (fichiers enregistrés avant cette règle compris).
  const estJuste = (i) => i.juste || i.variante_typo;
  const justes = items.filter(estJuste).length;
  const passes = items.filter((i) => i.passe).length;
  const rates = items.filter((i) => !estJuste(i) && !i.passe).length;
  const variantes = items.filter((i) => i.variante_typo).length;
  const repondus = items.filter((i) => !i.passe);
  const tempsMoyen = repondus.length
    ? repondus.reduce((s, i) => s + i.temps_ms, 0) / repondus.length / 1000
    : null;
  return {
    total,
    justes,
    passes,
    rates,
    variantes,
    reussite_pct: total ? (justes / total) * 100 : null,
    temps_moyen_s: tempsMoyen,
  };
}

/* ---------------------------------------------------------------------
   Alignement du texte tapé sur le texte modèle
   Le début du texte tapé est aligné sur le début du modèle ; la fin du
   modèle non atteinte n'est pas comptée comme oubli.
   Opérations : "eq" (juste), "sub" (substitution), "ins" (caractère en
   trop), "del" (caractère du modèle oublié).
   --------------------------------------------------------------------- */
function aligner(tape, modele) {
  const T = Array.from(tape), M = Array.from(modele);
  const n = T.length, m = M.length;
  const L = m + 1;
  const D = new Int32Array((n + 1) * L);
  for (let j = 0; j <= m; j++) D[j] = j;
  for (let i = 1; i <= n; i++) {
    D[i * L] = i;
    for (let j = 1; j <= m; j++) {
      const sub = D[(i - 1) * L + j - 1] + (memeCaractere(T[i - 1], M[j - 1]) ? 0 : 1);
      const ins = D[(i - 1) * L + j] + 1;
      const del = D[i * L + j - 1] + 1;
      D[i * L + j] = Math.min(sub, ins, del);
    }
  }
  // Fin libre côté modèle : on garde la meilleure position atteinte.
  let jFin = 0;
  for (let j = 1; j <= m; j++) if (D[n * L + j] < D[n * L + jFin]) jFin = j;
  const ops = [];
  let i = n, j = jFin;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && D[i * L + j] === D[(i - 1) * L + j - 1] + (memeCaractere(T[i - 1], M[j - 1]) ? 0 : 1)) {
      ops.push({ op: memeCaractere(T[i - 1], M[j - 1]) ? "eq" : "sub", t: T[i - 1], m: M[j - 1] });
      i--; j--;
    } else if (i > 0 && D[i * L + j] === D[(i - 1) * L + j] + 1) {
      ops.push({ op: "ins", t: T[i - 1] });
      i--;
    } else {
      ops.push({ op: "del", m: M[j - 1] });
      j--;
    }
  }
  ops.reverse();
  return { ops, position_modele: jFin, longueur_modele: m };
}

const sansAccent = (c) => c.normalize("NFD").replace(/[̀-ͯ]/g, "");
const estPonctuation = (c) => /[.,;:!?'"’“”«»()\-–—…]/.test(c);
const estEspace = (c) => /\s/.test(c);

// Classe une erreur : accent, majuscule, ponctuation, espace ou lettre.
function typeErreur(o) {
  if (o.op === "sub") {
    if (sansAccent(o.t) === sansAccent(o.m) && o.t.toLowerCase() === o.m.toLowerCase()) return "accent";
    if (sansAccent(o.t).toLowerCase() === sansAccent(o.m).toLowerCase()) {
      return o.t.toLowerCase() === o.m.toLowerCase() ? "majuscule" : "accent";
    }
    if (estPonctuation(o.t) || estPonctuation(o.m)) return "ponctuation";
    if (estEspace(o.t) || estEspace(o.m)) return "espace";
    return "lettre";
  }
  const c = o.op === "ins" ? o.t : o.m;
  if (estEspace(c)) return "espace";
  if (estPonctuation(c)) return "ponctuation";
  return "lettre";
}

/* ---------------------------------------------------------------------
   Rejouer les frappes pour suivre le texte dans le temps
   --------------------------------------------------------------------- */
function compterHorsEspaces(texte) {
  return Array.from((texte || "").replace(/\s/g, "")).length;
}

function rejouerFrappes(frappes) {
  let texte = "";
  const points = [{ t_s: 0, caracteres: 0 }];
  for (const f of frappes || []) {
    texte = texte.slice(0, f.pos) + f.ajout + texte.slice(f.pos + f.suppr);
    points.push({ t_s: f.t_ms / 1000, caracteres: compterHorsEspaces(texte) });
  }
  return points;
}

// Vitesse (mots/min) minute par minute ; la dernière minute peut être partielle.
function vitesseParMinute(points, duree_s) {
  if (!duree_s) return [];
  const caracteresA = (t) => {
    let c = 0;
    for (const p of points) {
      if (p.t_s <= t) c = p.caracteres;
      else break;
    }
    return c;
  };
  const res = [];
  for (let debut = 0; debut < duree_s - 1e-9; debut += 60) {
    const fin = Math.min(debut + 60, duree_s);
    const nb = caracteresA(fin) - caracteresA(debut);
    res.push({ minute: res.length + 1, duree_s: fin - debut, vitesse: nb / 5 / ((fin - debut) / 60) });
  }
  return res;
}

/* ---------------------------------------------------------------------
   Retours en arrière de la copie (SPEC 3.1)
   Un « retour » est une série d'effacements consécutifs, sans rien taper
   entre deux. Pour chaque retour, on regarde le texte tel qu'il était juste
   avant : parmi les caractères effacés, lesquels étaient des fautes (par
   rapport au modèle, même alignement que pour les erreurs restantes) ?
   - fautes effacées : caractères fautifs tapés puis effacés, par type ;
   - retour « juste après la faute » : la faute était le dernier caractère
     tapé ; sinon « plus loin », avec le nombre de caractères tapés depuis.
   --------------------------------------------------------------------- */
function analyserRetours(frappes, modele) {
  const fautesParType = { lettre: 0, accent: 0, majuscule: 0, ponctuation: 0, espace: 0 };
  const retours = [];
  let texte = "";
  let courant = null;

  const clore = () => {
    if (!courant) return;
    retours.push({ longueur: courant.longueur, fautes: courant.fautes, delai: courant.delai });
    courant = null;
  };

  for (const f of frappes || []) {
    const effacementPur = f.suppr > 0 && f.ajout === "";
    if (!effacementPur) {
      clore();
    } else {
      if (!courant) {
        // Début d'un retour : on marque les caractères fautifs du texte actuel.
        const chars = Array.from(texte);
        const fautif = new Array(chars.length).fill(null);
        let k = 0;
        for (const o of aligner(texte, modele).ops) {
          if (o.op === "del") continue;
          if (o.op !== "eq") fautif[k] = typeErreur(o);
          k++;
        }
        courant = {
          longueur: 0, fautes: 0, delai: null,
          fautif, nTape: chars.length,
          restant: chars.map((_, i) => i), // indices des caractères encore présents
        };
      }
      const effaces = courant.restant.splice(f.pos, f.suppr);
      courant.longueur += effaces.length;
      for (const idx of effaces) {
        const type = courant.fautif[idx];
        if (type) {
          courant.fautes++;
          fautesParType[type]++;
          // Caractères tapés après la première faute effacée du retour.
          const apres = courant.nTape - 1 - idx;
          courant.delai = courant.delai === null ? apres : Math.max(courant.delai, apres);
        }
      }
    }
    texte = texte.slice(0, f.pos) + f.ajout + texte.slice(f.pos + f.suppr);
  }
  clore();

  const avecFaute = retours.filter((r) => r.fautes > 0);
  const aussitot = avecFaute.filter((r) => r.delai === 0);
  const plusLoin = avecFaute.filter((r) => r.delai > 0);
  const somme = (liste, cle) => liste.reduce((s, r) => s + r[cle], 0);
  return {
    retours: retours.length,
    retour_longueur_moyenne: retours.length ? somme(retours, "longueur") / retours.length : null,
    retour_longueur_max: retours.length ? Math.max(...retours.map((r) => r.longueur)) : null,
    retours_avec_faute: avecFaute.length,
    retours_sans_faute: retours.length - avecFaute.length,
    retours_aussitot: aussitot.length,
    retours_plus_loin: plusLoin.length,
    retour_plus_loin_delai_moyen: plusLoin.length ? somme(plusLoin, "delai") / plusLoin.length : null,
    fautes_effacees: avecFaute.reduce((s, r) => s + r.fautes, 0),
    fautes_effacees_par_type: fautesParType,
  };
}

/* ---------------------------------------------------------------------
   Copie
   --------------------------------------------------------------------- */
function indicateursCopie(partie) {
  if (!partie || partie.texte_final === undefined) return null;
  const tape = (partie.texte_final || "").replace(/\s+$/, "");
  const modele = partie.texte_modele || "";
  const al = aligner(tape, modele);
  const erreurs = { lettre: 0, accent: 0, majuscule: 0, ponctuation: 0, espace: 0 };
  let justes = 0, justesHorsEspaces = 0, oublis = 0, ajouts = 0, substitutions = 0;
  for (const o of al.ops) {
    if (o.op === "eq") {
      justes++;
      if (!estEspace(o.t)) justesHorsEspaces++;
      continue;
    }
    erreurs[typeErreur(o)]++;
    if (o.op === "del") oublis++;
    else if (o.op === "ins") ajouts++;
    else substitutions++;
  }
  const nTape = Array.from(tape).length;
  const duree = partie.duree_s;
  let vitesse = partie.vitesse_mots_min;
  if ((vitesse === undefined || vitesse === null) && duree > 0) {
    vitesse = compterHorsEspaces(partie.texte_final) / 5 / (duree / 60);
  }
  const frappes = partie.frappes || [];
  // Pauses : intervalles entre deux frappes supérieurs au seuil.
  let pauses = 0, tempsPauses = 0;
  for (let k = 1; k < frappes.length; k++) {
    const ecart = (frappes[k].t_ms - frappes[k - 1].t_ms) / 1000;
    if (ecart > SEUIL_PAUSE_S) {
      pauses++;
      tempsPauses += ecart;
    }
  }
  const points = rejouerFrappes(frappes);
  return {
    vitesse_mots_min: vitesse ?? null,
    vitesse_nette_mots_min: duree > 0 ? justesHorsEspaces / 5 / (duree / 60) : null,
    duree_s: duree ?? null,
    arret: partie.arret || null,
    caracteres_tapes: nTape,
    caracteres_hors_espaces: compterHorsEspaces(partie.texte_final),
    avancement_pct: al.longueur_modele ? (al.position_modele / al.longueur_modele) * 100 : null,
    precision_pct: nTape ? (justes / nTape) * 100 : null,
    erreurs,
    erreurs_total: oublis + ajouts + substitutions,
    oublis,
    ajouts,
    substitutions,
    ...analyserRetours(frappes, modele),
    effacements: frappes.filter((f) => f.suppr > 0 && f.ajout === "").length,
    caracteres_effaces: frappes.filter((f) => f.ajout === "").reduce((s, f) => s + f.suppr, 0),
    suggestions: frappes.filter((f) => Array.from(f.ajout).length > 1).length,
    pauses,
    temps_pauses_s: tempsPauses,
    seuil_pause_s: SEUIL_PAUSE_S,
    progression: points,
    par_minute: vitesseParMinute(points, duree),
    alignement: al.ops,
  };
}

// Affichage avec une décimale, virgule française.
function uneDecimale(n) {
  return n === null || n === undefined || Number.isNaN(n) ? "—" : n.toFixed(1).replace(".", ",");
}
