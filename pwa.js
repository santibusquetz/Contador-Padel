/* Uso sin internet, instalación y aviso de versión nueva.
   No toca los partidos: solo registra el service worker y muestra avisos. */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  let registro = null;
  let promptInstalacion = null;
  let recargaPedida = false;

  const esStandalone = () =>
    window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  const esIos = () => /iPhone|iPad|iPod/i.test(navigator.userAgent);
  const soportaSW = () => "serviceWorker" in navigator && /^https?:$/.test(location.protocol);

  /* ---------- Indicador de conexión ---------- */
  function pintarConexion() {
    const pastilla = $("estadoConexion");
    if (pastilla) pastilla.hidden = navigator.onLine;
    const linea = $("pwaConexion");
    if (linea) linea.textContent = navigator.onLine ? "Con internet" : "Sin internet (la app sigue funcionando)";
  }

  /* ---------- Aviso de versión nueva ---------- */
  function mostrarAvisoVersionNueva() {
    if ($("avisoVersionNueva")) return;
    const caja = document.createElement("div");
    caja.id = "avisoVersionNueva";
    caja.className = "aviso-version";
    caja.setAttribute("role", "alert");
    caja.innerHTML =
      "<strong>Hay una versión nueva de la app.</strong>" +
      "<span>Tus partidos están guardados y no se pierden. Si hay uno en curso, al recargar te pregunta si querés continuar.</span>" +
      '<div class="aviso-version-botones">' +
      '<button type="button" class="btn btn-primario" id="btnVersionActualizar">Actualizar ahora</button>' +
      '<button type="button" class="btn" id="btnVersionDespues">Después</button>' +
      "</div>";
    document.body.appendChild(caja);
    $("btnVersionActualizar").addEventListener("click", aplicarActualizacion);
    $("btnVersionDespues").addEventListener("click", () => caja.remove());
  }

  function aplicarActualizacion() {
    if (!registro || !registro.waiting) return;
    recargaPedida = true;
    registro.waiting.postMessage({ tipo: "SALTAR_ESPERA" });
  }

  function vigilarInstalacion(sw) {
    if (!sw) return;
    sw.addEventListener("statechange", () => {
      if (sw.state === "installed" && navigator.serviceWorker.controller) {
        mostrarAvisoVersionNueva();
      }
      if (sw.state === "installed" || sw.state === "activated") actualizarEstadoSinConexion();
    });
  }

  /* ---------- Estado "lista para usar sin internet" ---------- */
  function preguntarEstado() {
    return new Promise((resolver) => {
      const sw = navigator.serviceWorker.controller;
      if (!sw) return resolver(null);
      const canal = new MessageChannel();
      const timer = setTimeout(() => resolver(null), 3000);
      canal.port1.onmessage = (e) => {
        clearTimeout(timer);
        resolver(e.data);
      };
      sw.postMessage({ tipo: "ESTADO" }, [canal.port2]);
    });
  }

  async function actualizarEstadoSinConexion() {
    const lineaOffline = $("pwaEstadoOffline");
    const lineaVersion = $("pwaVersion");
    if (!lineaOffline) return;
    if (!soportaSW()) {
      lineaOffline.textContent = location.protocol === "file:"
        ? "No disponible: la app está abierta desde un archivo. Abrila desde su link de GitHub Pages."
        : "No disponible: este navegador no permite el modo sin internet.";
      if (lineaVersion) lineaVersion.textContent = "—";
      return;
    }
    const estado = await preguntarEstado();
    if (!estado) {
      lineaOffline.textContent = "Todavía no está lista. Dejá la app abierta unos segundos con internet y volvé a mirar acá.";
      if (lineaVersion) lineaVersion.textContent = "—";
      return;
    }
    const completo = estado.guardados === estado.esperados;
    lineaOffline.textContent = completo
      ? "Sí: la app completa está guardada en este dispositivo (" + estado.guardados + " de " + estado.esperados + " archivos)."
      : "Incompleta: hay " + estado.guardados + " de " + estado.esperados + " archivos guardados. Conectate a internet y recargá.";
    if (lineaVersion) lineaVersion.textContent = estado.version;
  }

  async function buscarVersionNueva() {
    const salida = $("pwaResultadoBusqueda");
    const escribir = (t) => { if (salida) salida.textContent = t; };
    if (!soportaSW() || !registro) return escribir("No disponible en este navegador o abriendo desde un archivo.");
    if (!navigator.onLine) return escribir("Estás sin internet: no se puede buscar ahora.");
    escribir("Buscando…");
    try {
      await registro.update();
      await new Promise((r) => setTimeout(r, 1500));
      if (registro.waiting) {
        mostrarAvisoVersionNueva();
        escribir("Hay una versión nueva. Tocá «Actualizar ahora» en el aviso de abajo.");
      } else if (registro.installing) {
        escribir("Se está descargando una versión nueva. En unos segundos aparece el aviso.");
      } else {
        escribir("Ya tenés la última versión.");
      }
    } catch (e) {
      escribir("No se pudo buscar (¿sin conexión?). Probá de nuevo más tarde.");
    }
  }

  /* ---------- Instalación en pantalla de inicio ---------- */
  function pintarInstalacion() {
    const info = $("pwaInstalacionInfo");
    const btn = $("btnPwaInstalar");
    if (!info || !btn) return;
    btn.hidden = true;
    if (esStandalone()) {
      info.textContent = "Ya estás usando la app instalada en la pantalla de inicio. 👍";
    } else if (promptInstalacion) {
      info.textContent = "Podés instalarla para abrirla como una app más, sin barra del navegador.";
      btn.hidden = false;
    } else if (esIos()) {
      info.textContent =
        "En iPhone: abrí esta página en Safari, tocá el botón Compartir (el cuadrado con la flecha hacia arriba), elegí «Agregar a pantalla de inicio» y confirmá con «Agregar».";
    } else {
      info.textContent =
        "Si usás Chrome en Android: tocá los tres puntitos (⋮) de arriba a la derecha y elegí «Instalar aplicación» o «Agregar a la pantalla principal». Si no aparece, esperá unos segundos con la app abierta y probá de nuevo.";
    }
  }

  async function instalar() {
    if (!promptInstalacion) return;
    promptInstalacion.prompt();
    try { await promptInstalacion.userChoice; } catch (_) {}
    promptInstalacion = null;
    pintarInstalacion();
  }

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    promptInstalacion = e;
    pintarInstalacion();
  });
  window.addEventListener("appinstalled", () => {
    promptInstalacion = null;
    pintarInstalacion();
  });

  /* ---------- Arranque ---------- */
  function iniciar() {
    pintarConexion();
    window.addEventListener("online", pintarConexion);
    window.addEventListener("offline", pintarConexion);
    pintarInstalacion();

    const btnInst = $("btnPwaInstalar");
    if (btnInst) btnInst.addEventListener("click", instalar);
    const btnBus = $("btnPwaBuscar");
    if (btnBus) btnBus.addEventListener("click", buscarVersionNueva);

    if (!soportaSW()) { actualizarEstadoSinConexion(); return; }

    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (recargaPedida) location.reload();
    });

    navigator.serviceWorker
      .register("sw.js", { scope: "./" })
      .then((reg) => {
        registro = reg;
        if (reg.waiting && navigator.serviceWorker.controller) mostrarAvisoVersionNueva();
        reg.addEventListener("updatefound", () => vigilarInstalacion(reg.installing));
        if (reg.installing) vigilarInstalacion(reg.installing);
        actualizarEstadoSinConexion();
        if (navigator.onLine) reg.update().catch(() => {});
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible" && navigator.onLine) reg.update().catch(() => {});
        });
        setInterval(() => { if (navigator.onLine) reg.update().catch(() => {}); }, 60 * 60 * 1000);
      })
      .catch(() => {
        const l = $("pwaEstadoOffline");
        if (l) l.textContent = "No se pudo activar el modo sin internet en este navegador.";
      });

    // Cuando el service worker toma el control por primera vez, refrescar el estado.
    navigator.serviceWorker.ready.then(() => setTimeout(actualizarEstadoSinConexion, 800));
  }

  // Al abrir la pantalla Configuración se vuelve a consultar el estado.
  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest('[data-pantalla="configuracion"]');
    if (b) setTimeout(() => { actualizarEstadoSinConexion(); pintarInstalacion(); }, 50);
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();
})();
