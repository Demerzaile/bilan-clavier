// Mode hors ligne : copie tous les fichiers de l'app à la première ouverture,
// puis les sert depuis l'iPad. Changer VERSION à chaque mise à jour publiée.
const VERSION = "patient-0.5.0";
const FICHIERS = [
  "../commun/indicateurs.js",
  "./",
  "index.html",
  "style.css",
  "app.js",
  "textes.js",
  "manifest.webmanifest",
  "icones/icone-180.png",
  "icones/icone-192.png",
  "icones/icone-512.png",
  "presentation.html",
  "presentation.js",
  "presentation.css",
  "presentation.webmanifest",
  "icones/demo-180.png",
  "icones/demo-192.png",
  "icones/demo-512.png",
  "img/seguin.jpg",
  "img/vingt-mille-lieues.jpg",
  "img/terre-lune.jpg",
  "img/alice.jpg",
  "img/petit-poucet.jpg",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FICHIERS)));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((cles) =>
      Promise.all(cles.filter((k) => k.startsWith("patient-") && k !== VERSION).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Réseau d'abord (pour recevoir les mises à jour), copie locale si hors ligne.
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  e.respondWith(
    fetch(e.request)
      .then((r) => {
        if (r.ok && new URL(e.request.url).origin === self.location.origin) {
          const copie = r.clone();
          caches.open(VERSION).then((c) => c.put(e.request, copie));
        }
        return r;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
