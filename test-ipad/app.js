"use strict";

const VERSION_APP = "test-ipad-v1";
const $ = (id) => document.getElementById(id);
$("version").textContent = VERSION_APP;

// ---------- 0. Environnement ----------
function afficherEnvironnement() {
  const autonome =
    window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  const lignes = [
    ["Lancée depuis l'écran d'accueil", autonome ? "oui" : "non (onglet du navigateur)"],
    ["Navigateur", navigator.userAgent],
    ["Partage de fichiers disponible", "share" in navigator && "canShare" in navigator ? "oui" : "non"],
    ["Adresse sécurisée (https ou localhost)", window.isSecureContext ? "oui" : "non"],
  ];
  $("env").innerHTML = "";
  for (const [k, v] of lignes) {
    const li = document.createElement("li");
    li.textContent = `${k} : ${v}`;
    $("env").appendChild(li);
  }
}
afficherEnvironnement();

// ---------- 1. Caractères reçus ----------
const NOMS = {
  "’": "apostrophe typographique ’ (ponctuation intelligente)",
  "‘": "apostrophe ouvrante ‘ (ponctuation intelligente)",
  "“": "guillemet ouvrant “ (ponctuation intelligente)",
  "”": "guillemet fermant ” (ponctuation intelligente)",
  "«": "guillemet français «",
  "»": "guillemet français »",
  "—": "tiret long —",
  "–": "tiret moyen –",
  " ": "espace insécable",
};
const ALERTES = new Set(["’", "‘", "“", "”", "—", "–"]);

function code(c) {
  return "U+" + c.codePointAt(0).toString(16).toUpperCase().padStart(4, "0");
}

let precedent = "";
$("saisie").addEventListener("input", (e) => {
  const valeur = e.target.value;
  // On affiche ce qui a été ajouté depuis la dernière saisie.
  let ajout = "";
  if (valeur.startsWith(precedent)) ajout = valeur.slice(precedent.length);
  else if (e.data) ajout = e.data;
  precedent = valeur;
  for (const c of Array.from(ajout)) {
    const li = document.createElement("li");
    const nom = NOMS[c] ? ` — ${NOMS[c]}` : "";
    li.textContent = `« ${c} » ${code(c)}${nom}`;
    if (ALERTES.has(c)) li.className = "alerte";
    $("caracteres").prepend(li);
  }
});
$("vider").addEventListener("click", () => {
  $("caracteres").innerHTML = "";
  $("saisie").value = "";
  precedent = "";
});

// ---------- Partage commun ----------
async function partagerFichier(fichier, zone) {
  zone.className = "resultat";
  if (navigator.canShare && navigator.canShare({ files: [fichier] })) {
    try {
      await navigator.share({ files: [fichier], title: fichier.name });
      zone.textContent = "Menu de partage ouvert, envoi confirmé par l'iPad.";
      zone.classList.add("ok");
    } catch (err) {
      if (err.name === "AbortError") {
        zone.textContent = "Menu de partage fermé sans envoi.";
      } else {
        zone.textContent = "Échec du partage : " + err.message;
        zone.classList.add("ko");
      }
    }
    return;
  }
  // Secours : téléchargement classique.
  const url = URL.createObjectURL(fichier);
  const a = document.createElement("a");
  a.href = url;
  a.download = fichier.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  zone.textContent = "Partage de fichier indisponible ici : téléchargement lancé à la place.";
}

// ---------- 2. JSON ----------
$("partager-json").addEventListener("click", () => {
  const donnees = {
    version_app: VERSION_APP,
    type: "fichier de test",
    date: new Date().toISOString(),
    exemple: { accents: ["é", "è", "à"], vitesse_mots_min: 12.3 },
  };
  const fichier = new File([JSON.stringify(donnees, null, 2)], "test-bilan.json", {
    type: "application/json",
  });
  partagerFichier(fichier, $("res-json"));
});

// ---------- 3. PNG ----------
function dessiner() {
  const cv = $("dessin");
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = "#1f2937";
  ctx.font = "bold 22px sans-serif";
  ctx.fillText("Graphe de test", 20, 36);
  const valeurs = [4.8, 6.8, 9.0, 9.2];
  const noms = ["CE1", "CE2", "CM1", "CM2"];
  valeurs.forEach((v, i) => {
    const h = v * 14;
    ctx.fillStyle = "#2563eb";
    ctx.fillRect(60 + i * 130, 190 - h, 70, h);
    ctx.fillStyle = "#1f2937";
    ctx.font = "16px sans-serif";
    ctx.fillText(noms[i], 75 + i * 130, 210);
    ctx.fillText(String(v).replace(".", ","), 78 + i * 130, 182 - h);
  });
}
dessiner();
$("partager-png").addEventListener("click", () => {
  $("dessin").toBlob((blob) => {
    const fichier = new File([blob], "graphe-test.png", { type: "image/png" });
    partagerFichier(fichier, $("res-png"));
  }, "image/png");
});

// ---------- 4. Mémoire interne ----------
const CLE = "test-ipad-compteur";
function lireCompteur() {
  try {
    return Number(localStorage.getItem(CLE) || 0);
  } catch {
    $("res-stockage").textContent = "Mémoire interne inaccessible.";
    $("res-stockage").className = "resultat ko";
    return 0;
  }
}
function ecrireCompteur(n) {
  try {
    localStorage.setItem(CLE, String(n));
  } catch {
    $("res-stockage").textContent = "Écriture impossible dans la mémoire interne.";
    $("res-stockage").className = "resultat ko";
  }
  $("compteur").textContent = n;
}
$("compteur").textContent = lireCompteur();
$("plus").addEventListener("click", () => ecrireCompteur(lireCompteur() + 1));
$("raz").addEventListener("click", () => ecrireCompteur(0));
if (navigator.storage && navigator.storage.persisted) {
  navigator.storage.persisted().then((p) => {
    if (!$("res-stockage").textContent) {
      $("res-stockage").textContent = p
        ? "Stockage marqué comme persistant par le navigateur."
        : "Stockage non marqué comme persistant (normal sur iPad, à vérifier par le test de fermeture).";
    }
  });
}

// ---------- 5. Hors ligne ----------
function majConnexion() {
  $("connexion").textContent = navigator.onLine ? "en ligne" : "hors ligne";
}
window.addEventListener("online", majConnexion);
window.addEventListener("offline", majConnexion);
majConnexion();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker
    .register("sw.js")
    .then(() => navigator.serviceWorker.ready)
    .then(() => ($("sw").textContent = "prêt"))
    .catch((err) => ($("sw").textContent = "échec (" + err.message + ")"));
} else {
  $("sw").textContent = "non pris en charge";
}
