/* Service worker: păstrează aplicația pe telefon, ca să meargă și fără internet.
   VERSIUNE și FISIERE sunt completate automat de build_site.py la fiecare publicare.
   O versiune nouă înseamnă un cache nou; cel vechi se șterge, deci actualizările ajung la utilizatori. */
const VERSIUNE = "122b50528b6c";
const FISIERE = ["./", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-192.png", "icons/icon-maskable-512.png", "icons/apple-touch-icon.png", "icons/favicon-32.png"];

// Un prefix legat de adresa aplicației, ca să nu atingem cache-ul altor site-uri de pe același domeniu.
const PREFIX = "app:" + self.registration.scope + ":";
const CACHE = PREFIX + VERSIUNE;
const ASTEPTARE_RETEA_MS = 4000;

// Un răspuns venit după o redirecționare nu poate fi servit unei navigări; îl copiem curat.
async function curat(raspuns) {
  if (!raspuns.redirected) return raspuns;
  const corp = await raspuns.blob();
  return new Response(corp, { status: raspuns.status, statusText: raspuns.statusText, headers: raspuns.headers });
}

self.addEventListener("install", (ev) => {
  ev.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(FISIERE.map(async (f) => {
      const r = await fetch(new Request(f, { cache: "reload" }));
      if (!r.ok) throw new Error("Nu s-a putut salva " + f + " (" + r.status + ")");
      await cache.put(f, await curat(r));
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (ev) => {
  ev.waitUntil((async () => {
    const nume = await caches.keys();
    await Promise.all(nume.filter((n) => n.startsWith(PREFIX) && n !== CACHE).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

function pauza(ms) {
  return new Promise((rezolva) => setTimeout(rezolva, ms));
}

// Pagina: întâi de pe internet (ca să vină varianta nouă), iar dacă nu merge sau durează prea mult, din cache.
async function navigare(ev) {
  const cache = await caches.open(CACHE);
  const dinCache = async () => (await cache.match(ev.request, { ignoreSearch: true })) || (await cache.match("./"));
  const dinRetea = fetch(ev.request, { cache: "no-cache" }).then(async (r) => {
    if (r.ok && r.type === "basic") await cache.put(ev.request, await curat(r.clone()));
    return r;
  });
  ev.waitUntil(dinRetea.catch(() => {}));
  try {
    return await Promise.race([
      dinRetea,
      pauza(ASTEPTARE_RETEA_MS).then(async () => (await dinCache()) || dinRetea),
    ]);
  } catch (eroare) {
    const salvat = await dinCache();
    if (salvat) return salvat;
    throw eroare;
  }
}

// Celelalte fișiere (iconițe, manifest): din cache, iar dacă lipsesc, de pe internet.
async function fisier(ev) {
  const cache = await caches.open(CACHE);
  const salvat = await cache.match(ev.request, { ignoreSearch: true });
  if (salvat) return salvat;
  const r = await fetch(ev.request);
  if (r.ok && r.type === "basic") await cache.put(ev.request, await curat(r.clone()));
  return r;
}

self.addEventListener("fetch", (ev) => {
  if (ev.request.method !== "GET") return;
  if (new URL(ev.request.url).origin !== self.location.origin) return;
  ev.respondWith(ev.request.mode === "navigate" ? navigare(ev) : fisier(ev));
});
