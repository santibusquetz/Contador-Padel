/* Service worker del Contador de Pádel.
   IMPORTANTE: cada vez que cambies CUALQUIER archivo de la app, subí también este
   archivo con el número de VERSION cambiado (por ejemplo "6.1" -> "6.2").
   Sin ese cambio, los celulares no se enteran de que hay una versión nueva.
   Este archivo NO toca los partidos: ellos viven en IndexedDB / localStorage,
   que el service worker nunca lee ni borra. */

const VERSION = "6.0";
const PREFIJO_CACHE = "padel-";
const NOMBRE_CACHE = PREFIJO_CACHE + VERSION;

const ARCHIVOS = [
  "./",
  "index.html",
  "estilos.css",
  "motor.js",
  "estadisticas.js",
  "exportar.js",
  "exportar-ui.js",
  "pwa.js",
  "manifest.webmanifest",
  "iconos/icono-192.png",
  "iconos/icono-512.png",
  "iconos/icono-maskable-512.png",
  "iconos/icono-apple-180.png"
];

self.addEventListener("install", (evento) => {
  evento.waitUntil(
    caches.open(NOMBRE_CACHE).then((cache) =>
      // cache: "reload" evita que el navegador use una copia vieja guardada por GitHub Pages
      Promise.all(
        ARCHIVOS.map((url) =>
          fetch(new Request(url, { cache: "reload" })).then((resp) => {
            if (!resp.ok) throw new Error("No se pudo descargar " + url + " (" + resp.status + ")");
            return cache.put(url, resp);
          })
        )
      )
    )
    // No hay skipWaiting automático: la versión nueva espera hasta que la persona toque "Actualizar".
  );
});

self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    caches
      .keys()
      .then((nombres) =>
        Promise.all(
          nombres
            .filter((n) => n.startsWith(PREFIJO_CACHE) && n !== NOMBRE_CACHE)
            .map((n) => caches.delete(n))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (evento) => {
  const pedido = evento.request;
  if (pedido.method !== "GET") return;
  const url = new URL(pedido.url);
  if (url.origin !== self.location.origin) return;
  // La página de pruebas y el propio sw.js siempre van a la red.
  if (url.pathname.endsWith("/pruebas.html") || url.pathname.endsWith("/sw.js")) return;

  evento.respondWith(
    caches.open(NOMBRE_CACHE).then(async (cache) => {
      const guardado = await cache.match(pedido, { ignoreSearch: true });
      if (guardado) return guardado;
      try {
        return await fetch(pedido);
      } catch (error) {
        if (pedido.mode === "navigate") {
          const inicio = await cache.match("index.html");
          if (inicio) return inicio;
        }
        return new Response("Sin conexión y este archivo no está guardado.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" }
        });
      }
    })
  );
});

self.addEventListener("message", (evento) => {
  const datos = evento.data || {};
  if (datos.tipo === "SALTAR_ESPERA") {
    self.skipWaiting();
  } else if (datos.tipo === "ESTADO" && evento.ports && evento.ports[0]) {
    const puerto = evento.ports[0];
    caches
      .open(NOMBRE_CACHE)
      .then((cache) =>
        Promise.all(ARCHIVOS.map((u) => cache.match(u).then((r) => Boolean(r))))
      )
      .then((lista) =>
        puerto.postMessage({
          version: VERSION,
          esperados: ARCHIVOS.length,
          guardados: lista.filter(Boolean).length
        })
      )
      .catch(() => puerto.postMessage({ version: VERSION, esperados: ARCHIVOS.length, guardados: 0 }));
  }
});
