"use strict";

/* =====================================================================
   Analyse des bilans clavier — outil ergothérapeute (SPEC 2.3)
   Lit un ou plusieurs fichiers JSON de l'outil patient, affiche analyses,
   tableaux et graphes, exporte chaque bloc en PNG. Aucune donnée n'est
   conservée : tout est relu depuis les fichiers à chaque ouverture.
   ===================================================================== */

const VERSION_APP = "0.2.1";
const $ = (id) => document.getElementById(id);
$("version").textContent = VERSION_APP;

const EXERCICES = ["accents", "ponctuation", "chiffres", "signes"];
const NOMS = {
  accents: "Accents",
  ponctuation: "Ponctuation",
  chiffres: "Chiffres",
  signes: "Signes spécifiques",
};
const COULEURS = ["#0f766e", "#2563eb", "#d97706", "#db2777", "#7c3aed", "#059669", "#dc2626", "#4b5563"];

let bilans = []; // { id, fichier, data, ind }
const graphes = {};

/* ---------------------------------------------------------------------
   Outils
   --------------------------------------------------------------------- */
function el(balise, attrs = {}, enfants = []) {
  const e = document.createElement(balise);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "texte") e.textContent = v;
    else if (k === "classe") e.className = v;
    else e.setAttribute(k, v);
  }
  for (const c of [].concat(enfants)) if (c) e.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
  return e;
}

const pct = (n) => (n === null || n === undefined ? "—" : `${Math.round(n)} %`);
const dec = uneDecimale;
const nomPatient = (d) => `${d.patient.prenom} ${d.patient.nom}`;

function cleDate(d) {
  const [j, m, a] = (d.patient.date_bilan || "").split("/");
  return a ? `${a}-${m}-${j}` : d.cree_le || "";
}

function libelleStatut(s) {
  return { termine: "Terminé", interrompu: "Interrompu", pause: "En pause", en_cours: "En cours" }[s] || s || "—";
}

function message(txt, erreur = false) {
  $("message").textContent = txt;
  $("message").className = "message" + (erreur ? " erreur" : "");
}

function remplirTable(table, entetes, lignes, numeriques = []) {
  table.innerHTML = "";
  const thead = el("thead");
  const tr = el("tr");
  entetes.forEach((h, k) => tr.appendChild(el("th", { texte: h, classe: numeriques.includes(k) ? "num" : "" })));
  thead.appendChild(tr);
  table.appendChild(thead);
  const tbody = el("tbody");
  for (const ligne of lignes) {
    const r = el("tr");
    ligne.forEach((c, k) => {
      const td = el("td", { classe: numeriques.includes(k) ? "num" : "" });
      if (c instanceof Node) td.appendChild(c);
      else td.textContent = c ?? "—";
      r.appendChild(td);
    });
    tbody.appendChild(r);
  }
  table.appendChild(tbody);
}

/* ---------------------------------------------------------------------
   Chargement des fichiers
   --------------------------------------------------------------------- */
$("fichiers").addEventListener("change", async (e) => {
  const fichiers = Array.from(e.target.files || []);
  e.target.value = "";
  let ajoutes = 0;
  const refus = [];
  for (const f of fichiers) {
    try {
      const data = JSON.parse(await f.text());
      if (data.format !== "bilan-clavier" || !data.patient || !data.parties) throw new Error("format inconnu");
      const id = `${data.cree_le}|${data.patient.nom}|${data.patient.prenom}`;
      bilans = bilans.filter((b) => b.id !== id); // un fichier rechargé remplace l'ancien
      bilans.push({ id, fichier: f.name, data, ind: calculer(data) });
      ajoutes++;
    } catch (err) {
      refus.push(`${f.name} (${err.message})`);
    }
  }
  bilans.sort((a, b) => cleDate(a.data).localeCompare(cleDate(b.data)));
  let txt = ajoutes ? `${ajoutes} fichier(s) chargé(s).` : "";
  if (refus.length) txt += ` Fichier(s) non lu(s) : ${refus.join(", ")}.`;
  message(txt.trim(), refus.length > 0);
  toutAfficher();
});

function calculer(data) {
  const ind = {};
  for (const x of EXERCICES) ind[x] = data.parties[x] && data.parties[x].items ? indicateursSerie(data.parties[x]) : null;
  ind.copie = data.parties.copie && data.parties.copie.statut === "terminee" ? indicateursCopie(data.parties.copie) : null;
  ind.repere = repereVitesse(data.patient.classe);
  return ind;
}

/* ---------------------------------------------------------------------
   Affichage général
   --------------------------------------------------------------------- */
function toutAfficher() {
  const n = bilans.length;
  $("vide").classList.toggle("cache", n > 0);
  $("liste").classList.toggle("cache", n === 0);
  $("evolution").classList.toggle("cache", n < 2);
  $("detail").classList.toggle("cache", n === 0);
  afficherListe();
  if (n >= 2) afficherEvolution();
  if (n > 0) {
    const select = $("choix-bilan");
    const courant = select.value;
    select.innerHTML = "";
    for (const b of bilans) {
      select.appendChild(el("option", { value: b.id, texte: `${b.data.patient.date_bilan} — ${nomPatient(b.data)} (${b.data.patient.classe})` }));
    }
    select.value = bilans.some((b) => b.id === courant) ? courant : bilans[bilans.length - 1].id;
    afficherDetail(select.value);
  }
}

function afficherListe() {
  const noms = new Set(bilans.map((b) => `${b.data.patient.nom.toLowerCase()}|${b.data.patient.prenom.toLowerCase()}`));
  const alerte = $("alerte-patients");
  alerte.classList.toggle("cache", noms.size <= 1);
  alerte.textContent = "Attention : les fichiers chargés concernent plusieurs patients. L'évolution les mélange.";
  const lignes = bilans.map((b) => {
    const btn = el("button", { classe: "supprimer", texte: "Retirer", type: "button" });
    btn.addEventListener("click", () => {
      bilans = bilans.filter((x) => x.id !== b.id);
      toutAfficher();
    });
    return [b.data.patient.date_bilan, nomPatient(b.data), b.data.patient.classe, libelleStatut(b.data.statut), b.fichier, btn];
  });
  remplirTable($("table-liste"), ["Date", "Patient", "Classe", "Statut", "Fichier", ""], lignes);
}

/* ---------------------------------------------------------------------
   Graphes (Chart.js)
   --------------------------------------------------------------------- */
const fondBlanc = {
  id: "fondBlanc",
  beforeDraw(chart) {
    const ctx = chart.ctx;
    ctx.save();
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, chart.width, chart.height);
    ctx.restore();
  },
};
Chart.register(fondBlanc);

// Repère de la classe : trait plein sur toute la largeur du graphique, tracé par-dessus
// les barres, avec une étiquette. (Une série « ligne » passait sous les barres et ne
// couvrait que l'espace entre les centres des barres.) Valeur absente : rien n'est tracé.
const ligneRepere = {
  id: "ligneRepere",
  afterDatasetsDraw(chart, args, opts) {
    if (opts.valeur === null || opts.valeur === undefined) return;
    const { ctx, chartArea, scales } = chart;
    const y = scales.y.getPixelForValue(opts.valeur);
    if (y < chartArea.top || y > chartArea.bottom) return;
    ctx.save();
    ctx.strokeStyle = "#1f2937";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(chartArea.left, y);
    ctx.lineTo(chartArea.right, y);
    ctx.stroke();
    // Étiquette à droite, au-dessus du trait (en dessous s'il n'y a pas la place).
    ctx.font = "bold 12px sans-serif";
    const l = ctx.measureText(opts.etiquette).width + 16, h = 22;
    const x = chartArea.right - l - 4;
    const haut = y - h - 4 >= chartArea.top ? y - h - 4 : y + 4;
    ctx.fillStyle = "#1f2937";
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, haut, l, h, 6); // absent des iPadOS anciens
    else ctx.rect(x, haut, l, h);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.textBaseline = "middle";
    ctx.fillText(opts.etiquette, x + 8, haut + h / 2 + 0.5);
    ctx.restore();
  },
};
Chart.defaults.animation = false;
Chart.defaults.maintainAspectRatio = false;
Chart.defaults.font.family = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";

function graphe(id, config) {
  if (graphes[id]) graphes[id].destroy();
  graphes[id] = new Chart($(id), config);
}

/* ---------------------------------------------------------------------
   Évolution (plusieurs bilans)
   --------------------------------------------------------------------- */
function afficherEvolution() {
  const dates = bilans.map((b) => b.data.patient.date_bilan);
  graphe("g-evol-vitesse", {
    type: "line",
    data: {
      labels: dates,
      datasets: [
        { label: "Vitesse", data: bilans.map((b) => b.ind.copie?.vitesse_mots_min ?? null), borderColor: COULEURS[0], backgroundColor: COULEURS[0], tension: 0.2, spanGaps: true },
        { label: "Vitesse nette", data: bilans.map((b) => b.ind.copie?.vitesse_nette_mots_min ?? null), borderColor: COULEURS[1], backgroundColor: COULEURS[1], tension: 0.2, spanGaps: true },
        { label: "Repère de la classe", data: bilans.map((b) => b.ind.repere), borderColor: "#d97706", backgroundColor: "#d97706", borderDash: [6, 4], pointStyle: "star", pointRadius: 7, spanGaps: false },
      ],
    },
    options: { scales: { y: { beginAtZero: true, title: { display: true, text: "mots/min" } } } },
  });
  graphe("g-evol-reussite", {
    type: "bar",
    data: {
      labels: EXERCICES.map((x) => NOMS[x]),
      datasets: bilans.map((b, k) => ({
        label: b.data.patient.date_bilan,
        data: EXERCICES.map((x) => b.ind[x]?.reussite_pct ?? null),
        backgroundColor: COULEURS[k % COULEURS.length],
      })),
    },
    options: { scales: { y: { beginAtZero: true, max: 100 } } },
  });
  remplirTable(
    $("t-evolution"),
    ["Date", "Classe", ...EXERCICES.map((x) => NOMS[x]), "Vitesse", "Vitesse nette", "Repère", "Précision", "Statut"],
    bilans.map((b) => [
      b.data.patient.date_bilan,
      b.data.patient.classe,
      ...EXERCICES.map((x) => pct(b.ind[x]?.reussite_pct)),
      dec(b.ind.copie?.vitesse_mots_min),
      dec(b.ind.copie?.vitesse_nette_mots_min),
      dec(b.ind.repere),
      pct(b.ind.copie?.precision_pct),
      libelleStatut(b.data.statut),
    ]),
    [2, 3, 4, 5, 6, 7, 8, 9]
  );
}

/* ---------------------------------------------------------------------
   Détail d'un bilan
   --------------------------------------------------------------------- */
$("choix-bilan").addEventListener("change", (e) => afficherDetail(e.target.value));

function afficherDetail(id) {
  const b = bilans.find((x) => x.id === id);
  if (!b) return;
  const d = b.data, ind = b.ind;

  remplirTable($("t-identite"), ["", ""], [
    ["Patient", nomPatient(d)],
    ["Classe", d.patient.classe],
    ["Date du bilan", d.patient.date_bilan],
    ["Début du suivi", d.patient.debut_suivi || "—"],
    ["Statut", libelleStatut(d.statut)],
    ["Pauses", String((d.pauses || []).length)],
    ["Version de l'outil patient", d.version_app || "—"],
    ["Fichier", b.fichier],
  ]);

  // Effacements avant validation : séries à barre de saisie seulement. La
  // chasse-taupe et les fichiers antérieurs à l'outil patient 0.4.0 n'en ont pas.
  const effacements = (x) => {
    const avec = ((d.parties[x] && d.parties[x].items) || []).filter((i) => i.corrections !== undefined);
    return avec.length ? String(avec.reduce((s, i) => s + i.corrections, 0)) : "—";
  };

  remplirTable(
    $("t-series"),
    ["Exercice", "Réussite", "Justes", "Ratés", "Passés", "Temps moyen (s)", "Variantes", "Effacements"],
    EXERCICES.map((x) => {
      const s = ind[x];
      return s
        ? [NOMS[x], pct(s.reussite_pct), `${s.justes} / ${s.total}`, String(s.rates), String(s.passes), dec(s.temps_moyen_s), String(s.variantes), effacements(x)]
        : [NOMS[x], "non réalisé", "—", "—", "—", "—", "—", "—"];
    }),
    [1, 2, 3, 4, 5, 6, 7]
  );

  graphe("g-series", {
    type: "bar",
    data: {
      labels: EXERCICES.map((x) => NOMS[x]),
      datasets: [
        { label: "Justes", data: EXERCICES.map((x) => (ind[x] ? (ind[x].justes / ind[x].total) * 100 : null)), backgroundColor: "#16a34a" },
        { label: "Ratés", data: EXERCICES.map((x) => (ind[x] ? (ind[x].rates / ind[x].total) * 100 : null)), backgroundColor: "#dc2626" },
        { label: "Passés", data: EXERCICES.map((x) => (ind[x] ? (ind[x].passes / ind[x].total) * 100 : null)), backgroundColor: "#9ca3af" },
      ],
    },
    options: { scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true, max: 100 } } },
  });

  const lignesItems = [];
  for (const x of EXERCICES) {
    for (const it of (d.parties[x] && d.parties[x].items) || []) {
      let res;
      if (it.passe) res = el("span", { classe: "passe", texte: "passé" });
      else if (it.juste || it.variante_typo) res = el("span", { classe: "ok", texte: it.variante_typo ? "juste (variante)" : "juste" });
      else res = el("span", { classe: "ko", texte: "raté" });
      lignesItems.push([NOMS[x], it.attendu, it.tape ?? "—", res, dec(it.temps_ms / 1000), String(it.corrections ?? "—")]);
    }
  }
  remplirTable($("t-items"), ["Exercice", "Attendu", "Tapé", "Résultat", "Temps (s)", "Effacements"], lignesItems, [4, 5]);

  afficherCopie(d, ind);
}

function afficherCopie(d, ind) {
  const c = ind.copie;
  const p = d.parties.copie || {};
  if (!c) {
    remplirTable($("t-copie"), ["", ""], [["Copie", "non réalisée"]]);
    for (const id of ["g-copie-vitesse", "g-progression", "g-minutes"]) if (graphes[id]) graphes[id].destroy();
    $("texte-aligne").textContent = "";
    return;
  }
  const e = c.erreurs;
  remplirTable($("t-copie"), ["Indicateur", "Valeur"], [
    ["Texte", p.titre || "—"],
    ["Fin de l'exercice", p.arret === "temps_ecoule" ? "temps écoulé (5 min)" : "bouton « Terminé »"],
    ["Durée retenue", `${dec(c.duree_s)} s`],
    ["Vitesse", `${dec(c.vitesse_mots_min)} mots/min`],
    ["Repère de la classe", ind.repere !== null ? `${dec(ind.repere)} mots/min` : "pas de repère"],
    ["Vitesse nette (caractères justes)", `${dec(c.vitesse_nette_mots_min)} mots/min`],
    ["Avancement dans le texte", pct(c.avancement_pct)],
    ["Précision", pct(c.precision_pct)],
    ["Erreurs restantes", String(c.erreurs_total)],
    ["· dont lettres", String(e.lettre)],
    ["· dont accents", String(e.accent)],
    ["· dont majuscules", String(e.majuscule)],
    ["· dont ponctuation", String(e.ponctuation)],
    ["· dont espaces", String(e.espace)],
    ["Oublis / ajouts / substitutions", `${c.oublis} / ${c.ajouts} / ${c.substitutions}`],
    ["Effacements (touches de retour arrière)", `${c.effacements} (${c.caracteres_effaces} caractères)`],
    ["Retours en arrière (séries d'effacements)",
      c.retours ? `${c.retours} (longueur moyenne ${dec(c.retour_longueur_moyenne)}, maximale ${c.retour_longueur_max} caractères)` : "0"],
    ["· dont retours qui corrigent une faute", String(c.retours_avec_faute)],
    ["· · faute corrigée juste après l'avoir tapée", String(c.retours_aussitot)],
    ["· · faute corrigée plus loin dans le texte",
      c.retours_plus_loin ? `${c.retours_plus_loin} (en moyenne ${dec(c.retour_plus_loin_delai_moyen)} caractères tapés après la faute)` : "0"],
    ["· dont retours qui n'effacent que des caractères justes", String(c.retours_sans_faute)],
    ["Fautes tapées puis effacées (caractères)", String(c.fautes_effacees)],
    ["· dont lettres", String(c.fautes_effacees_par_type.lettre)],
    ["· dont accents", String(c.fautes_effacees_par_type.accent)],
    ["· dont majuscules", String(c.fautes_effacees_par_type.majuscule)],
    ["· dont ponctuation", String(c.fautes_effacees_par_type.ponctuation)],
    ["· dont espaces", String(c.fautes_effacees_par_type.espace)],
    [`Pauses de plus de ${c.seuil_pause_s} s`, `${c.pauses} (${dec(c.temps_pauses_s)} s au total)`],
    ["Suggestions du clavier (plusieurs lettres d'un coup)", String(c.suggestions)],
  ]);

  graphe("g-copie-vitesse", {
    type: "bar",
    data: {
      labels: ["Vitesse", "Vitesse nette", "Repère de la classe"],
      datasets: [{
        label: "mots/min",
        data: [c.vitesse_mots_min, c.vitesse_nette_mots_min, ind.repere],
        backgroundColor: ["#db2777", "#2563eb", "#f59e0b"],
      }],
    },
    options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, title: { display: true, text: "mots/min" } } } },
  });

  graphe("g-progression", {
    type: "line",
    data: {
      datasets: [{
        label: "Caractères hors espaces",
        data: c.progression.map((pt) => ({ x: pt.t_s, y: pt.caracteres })),
        borderColor: COULEURS[0],
        backgroundColor: COULEURS[0],
        pointRadius: 0,
        stepped: true,
      }],
    },
    options: {
      plugins: { legend: { display: false } },
      scales: { x: { type: "linear", min: 0, title: { display: true, text: "secondes" } }, y: { beginAtZero: true } },
    },
  });

  const vitessesMinutes = c.par_minute.map((m) => m.vitesse);
  graphe("g-minutes", {
    type: "bar",
    data: {
      labels: c.par_minute.map((m) => (m.duree_s < 60 ? `${m.minute} (${Math.round(m.duree_s)} s)` : String(m.minute))),
      datasets: [{ label: "Vitesse", data: vitessesMinutes, backgroundColor: "#db2777" }],
    },
    plugins: [ligneRepere],
    options: {
      plugins: {
        legend: { display: false },
        ligneRepere: { valeur: ind.repere, etiquette: dec(ind.repere) },
      },
      scales: {
        x: { title: { display: true, text: "minute" } },
        // L'échelle doit contenir le repère, qui n'est plus une série du graphique.
        y: { beginAtZero: true, suggestedMax: Math.max(ind.repere ?? 0, ...vitessesMinutes) * 1.15 },
      },
    },
  });

  afficherTexteAligne(c.alignement);
}

function afficherTexteAligne(ops) {
  const zone = $("texte-aligne");
  zone.innerHTML = "";
  for (const o of ops) {
    if (o.op === "eq") {
      zone.appendChild(document.createTextNode(o.t));
    } else if (o.op === "sub") {
      zone.appendChild(el("span", { classe: "err-sub", title: `attendu : « ${o.m} »` , texte: o.t }));
    } else if (o.op === "ins") {
      zone.appendChild(el("span", { classe: "err-ins", title: "caractère en trop", texte: o.t }));
    } else {
      zone.appendChild(el("span", { classe: "err-del", title: "caractère oublié", texte: o.m === " " ? "␣" : o.m }));
    }
  }
}
// Sur iPad, le survol n'existe pas : un appui affiche l'information dans le message.
$("texte-aligne").addEventListener("click", (e) => {
  if (e.target.title) message(e.target.title);
});

/* ---------------------------------------------------------------------
   Export PNG de chaque bloc (graphe ou tableau)
   --------------------------------------------------------------------- */
function canvasTableau(titre, table) {
  const lignes = Array.from(table.rows).map((r) => Array.from(r.cells).map((c) => c.textContent));
  const echelle = 2, pad = 10, hLigne = 26, hTitre = 40;
  const mesure = document.createElement("canvas").getContext("2d");
  mesure.font = "14px sans-serif";
  const nbCol = Math.max(...lignes.map((l) => l.length));
  const largeurs = Array.from({ length: nbCol }, (_, k) =>
    Math.max(...lignes.map((l) => mesure.measureText(l[k] || "").width)) + 2 * pad
  );
  const L = Math.max(320, largeurs.reduce((a, b) => a + b, 0) + 2 * pad);
  const H = hTitre + lignes.length * hLigne + pad;
  const cv = document.createElement("canvas");
  cv.width = L * echelle;
  cv.height = H * echelle;
  const ctx = cv.getContext("2d");
  ctx.scale(echelle, echelle);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, L, H);
  ctx.fillStyle = "#1f2937";
  ctx.font = "bold 16px sans-serif";
  ctx.fillText(titre, pad, 26);
  lignes.forEach((l, i) => {
    const y = hTitre + i * hLigne;
    ctx.font = i === 0 ? "bold 14px sans-serif" : "14px sans-serif";
    ctx.fillStyle = i === 0 ? "#6b7280" : "#1f2937";
    let x = pad;
    l.forEach((txt, k) => {
      ctx.fillText(txt, x + pad, y + 17);
      x += largeurs[k];
    });
    ctx.strokeStyle = "#e5e7eb";
    ctx.beginPath();
    ctx.moveTo(pad, y + hLigne);
    ctx.lineTo(L - pad, y + hLigne);
    ctx.stroke();
  });
  return cv;
}

function canvasGraphe(titre, source) {
  const marge = 40 * (source.width / source.clientWidth || 1);
  const cv = document.createElement("canvas");
  cv.width = source.width;
  cv.height = source.height + marge;
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = "#1f2937";
  ctx.font = `bold ${Math.round(marge * 0.42)}px sans-serif`;
  ctx.fillText(titre, marge * 0.25, marge * 0.65);
  ctx.drawImage(source, 0, marge);
  return cv;
}

function nomPng(cle) {
  const sel = bilans.find((b) => b.id === $("choix-bilan").value) || bilans[0];
  const propre = (s) => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9-]+/g, "-");
  if (!sel) return `${cle}.png`;
  const date = cle.startsWith("evolution") ? "evolution" : cleDate(sel.data);
  return `${cle}_${propre(sel.data.patient.nom)}_${propre(sel.data.patient.prenom)}_${date}.png`;
}

async function partagerPng(canvas, nom) {
  const blob = await new Promise((r) => canvas.toBlob(r, "image/png"));
  const fichier = new File([blob], nom, { type: "image/png" });
  if (navigator.canShare && navigator.canShare({ files: [fichier] })) {
    try {
      await navigator.share({ files: [fichier], title: nom });
      message(`Image « ${nom} » envoyée au menu de partage.`);
    } catch (err) {
      // Menu de partage fermé sans choix : aucun message. Seul un vrai échec est signalé.
      message(err.name === "AbortError" ? "" : "Échec de l'export : " + err.message, err.name !== "AbortError");
    }
    return;
  }
  const url = URL.createObjectURL(fichier);
  const a = el("a", { href: url, download: nom });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  message(`Image « ${nom} » téléchargée.`);
}

document.querySelectorAll(".bloc[data-export]").forEach((bloc) => {
  const btn = el("button", { classe: "petit btn-png", type: "button", texte: "PNG" });
  btn.addEventListener("click", () => {
    const titre = bloc.querySelector("h3").textContent;
    const canvas = bloc.querySelector("canvas");
    const table = bloc.querySelector("table");
    const sortie = canvas ? canvasGraphe(titre, canvas) : canvasTableau(titre, table);
    partagerPng(sortie, nomPng(bloc.dataset.export));
  });
  bloc.appendChild(btn);
});

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch((e) => console.error("Mode hors ligne indisponible", e));
}
