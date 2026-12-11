(function (global) {
  "use strict";

  // Fase 5: pantalla "Copias y exportar". La lógica está en exportar.js.
  const X = global.ExportarPadel;
  const M = global.MotorPadel;
  const E = global.EstadisticasPadel;
  const LS_COPIA = "contador_padel_copia_v1";

  let app = null; // funciones que aporta index.html
  let pendientes = []; // textos a importar: { nombre, texto }
  let importando = false;

  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function leerInfo() {
    try {
      return JSON.parse(localStorage.getItem(LS_COPIA)) || {};
    } catch (_) {
      return {};
    }
  }

  function guardarInfo(info) {
    try {
      localStorage.setItem(LS_COPIA, JSON.stringify(info));
    } catch (_) {}
  }

  // ---------- Recordatorio ----------
  function actualizarRecordatorio() {
    const info = leerInfo();
    const r = X.estadoRecordatorio(info, app.partidos());
    $("avisoCopia").style.display = r.mostrar ? "block" : "none";
    $("textoAvisoCopia").textContent =
      r.dias === null
        ? "Todavía no hiciste ninguna copia de seguridad. Si se borran los datos del navegador, perdés los partidos."
        : "Tu última copia es de hace " + r.dias + " día(s) y hay cambios desde entonces.";
    $("copiaCadaSelect").value = String(info.cadaDias === undefined ? 7 : info.cadaDias);
    $("textoUltimaCopia").textContent = info.ultimaCopia
      ? "Última copia confirmada: " + new Date(info.ultimaCopia).toLocaleString("es-AR")
      : "Todavía no confirmaste ninguna copia.";
  }

  // ---------- Elegir qué exportar ----------
  function alcanceElegido() {
    const tipo = $("expAlcanceSelect").value;
    if (tipo === "partido") return { tipo, partidoId: $("expPartidoSelect").value };
    if (tipo === "jugador") return { tipo, jugadorId: $("expJugadorSelect").value };
    if (tipo === "fechas") return { tipo, desde: $("expDesde").value, hasta: $("expHasta").value };
    return { tipo: "todo" };
  }

  function limpiarResultados() {
    $("expResultados").innerHTML = "";
    $("expManual").style.display = "none";
    $("informeVista").innerHTML = "";
    $("informeBox").style.display = "none";
    $("areaImpresion").innerHTML = "";
  }

  function actualizarCamposAlcance() {
    const tipo = $("expAlcanceSelect").value;
    $("expCampoPartido").style.display = tipo === "partido" ? "" : "none";
    $("expCampoJugador").style.display = tipo === "jugador" ? "" : "none";
    $("expCampoDesde").style.display = tipo === "fechas" ? "" : "none";
    $("expCampoHasta").style.display = tipo === "fechas" ? "" : "none";
    const a = alcanceElegido();
    const n = X.seleccionar(app.partidos(), a).length;
    const enPapelera = X.seleccionar(app.partidos(), a).filter((p) => p.enPapelera).length;
    $("expConteo").textContent =
      n + " partido(s) seleccionados" +
      (enPapelera ? " (el JSON incluye " + enPapelera + " de la papelera; el CSV y el informe no)" : "") + ".";
    limpiarResultados();
  }

  function rellenarOpciones() {
    const partidos = app.partidos().slice().sort((a, b) => String(b.fechaHora).localeCompare(String(a.fechaHora)));
    const selP = $("expPartidoSelect");
    const selJ = $("expJugadorSelect");
    const vP = selP.value;
    const vJ = selJ.value;
    selP.innerHTML = partidos
      .map((p) =>
        '<option value="' + esc(p.id) + '">' +
        esc(M.fechaHoraLocal(p.fechaHora).replace("T", " ") + " · " + p.parejas[0].nombre + " vs " + p.parejas[1].nombre + (p.enPapelera ? " (papelera)" : "")) +
        "</option>")
      .join("");
    selJ.innerHTML = E.opcionesFiltro(app.partidos()).jugadores
      .map((j) => '<option value="' + esc(j.id) + '">' + esc(j.nombre) + "</option>")
      .join("");
    if (partidos.some((p) => p.id === vP)) selP.value = vP;
    if (Array.from(selJ.options).some((o) => o.value === vJ)) selJ.value = vJ;
  }

  // ---------- Descargar y copiar ----------
  function descargar(nombre, texto, tipo) {
    const blob = new Blob([texto], { type: tipo + ";charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = nombre;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  async function copiar(texto) {
    try {
      await navigator.clipboard.writeText(texto);
      return true;
    } catch (_) {}
    const ta = $("expManualTexto");
    $("expManual").style.display = "block";
    ta.value = texto;
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, texto.length);
    try {
      if (document.execCommand("copy")) {
        $("expManual").style.display = "none";
        return true;
      }
    } catch (_) {}
    return false; // queda el cuadro visible para copiar a mano
  }

  function mostrarArchivos(archivos, alTerminarTodos) {
    const cont = $("expResultados");
    const hechos = new Set();
    cont.innerHTML = archivos
      .map((f, i) =>
        '<div class="partido-item-card"><strong>' + esc(f.nombre) + "</strong>" +
        '<div class="muted">' + esc(f.detalle) + " · " + Math.max(1, Math.round(new Blob([f.texto]).size / 1024)) + " KB</div>" +
        '<div class="controles-secundarios" style="margin:8px 0 0;">' +
        '<button type="button" class="btn btn-primario" data-exp-descargar="' + i + '">Descargar</button>' +
        '<button type="button" class="btn" data-exp-copiar="' + i + '">Copiar</button>' +
        '<span class="muted" data-exp-estado="' + i + '" role="status"></span></div></div>')
      .join("") + '<div id="expConfirmarCopia"></div>';

    function marcar(i, mensaje, ok) {
      cont.querySelector('[data-exp-estado="' + i + '"]').textContent = mensaje;
      if (ok) hechos.add(i);
      if (alTerminarTodos && hechos.size === archivos.length) alTerminarTodos($("expConfirmarCopia"));
    }
    cont.querySelectorAll("[data-exp-descargar]").forEach((b) => {
      b.addEventListener("click", () => {
        const i = Number(b.getAttribute("data-exp-descargar"));
        const f = archivos[i];
        descargar(f.nombre, (f.tipo === "text/csv" ? "﻿" : "") + f.texto, f.tipo);
        marcar(i, "Descarga pedida: revisá que el archivo exista.", true);
      });
    });
    cont.querySelectorAll("[data-exp-copiar]").forEach((b) => {
      b.addEventListener("click", async () => {
        const i = Number(b.getAttribute("data-exp-copiar"));
        const ok = await copiar(archivos[i].texto);
        marcar(i, ok ? "Copiado ✓ Pegalo en una nota o mensaje antes de copiar otro." : "No se pudo copiar solo: usá el cuadro de abajo.", ok);
      });
    });
  }

  const hoy = () => M.fechaHoraLocal(new Date().toISOString()).slice(0, 10);
  const porLote = () => ($("expLotesCheck").checked ? X.PARTIDOS_POR_LOTE : 0);

  function generarJSON() {
    limpiarResultados();
    const alcance = alcanceElegido();
    const partidos = app.partidos().slice();
    const textos = X.construirLotesJSON(partidos, { alcance, porLote: porLote(), catalogo: app.catalogo() });
    if (!textos.length) return avisarVacio();
    const firma = X.firmaDatos(partidos);
    const archivos = textos.map((texto, i) => ({
      nombre: "padel-" + alcance.tipo + "-" + hoy() + (textos.length > 1 ? "-lote" + (i + 1) + "de" + textos.length : "") + ".json",
      texto,
      tipo: "application/json",
      detalle: textos.length > 1 ? "Lote " + (i + 1) + " de " + textos.length : "Archivo único"
    }));
    // Solo una exportación de TODO cuenta como copia, y solo si la persona la confirma.
    mostrarArchivos(archivos, alcance.tipo !== "todo" ? null : (cont) => {
      if (cont.innerHTML) return;
      cont.innerHTML =
        '<div class="banner-aviso">Comprobá que guardaste ' + (archivos.length > 1 ? "los " + archivos.length + " lotes" : "el archivo") +
        ' fuera de esta app (Drive, mail, WhatsApp a vos mismo).<br><button type="button" class="btn btn-primario" id="btnYaGuarde" style="margin-top:8px;">Ya guardé la copia</button></div>';
      $("btnYaGuarde").addEventListener("click", () => {
        guardarInfo(Object.assign(leerInfo(), { ultimaCopia: new Date().toISOString(), firma, pospuestoHasta: null }));
        cont.innerHTML = '<div class="banner-aviso">Copia registrada ✓</div>';
        actualizarRecordatorio();
      });
    });
  }

  function avisarVacio() {
    $("expResultados").innerHTML = '<p class="muted">No hay partidos para esa selección.</p>';
  }

  function generarCSV() {
    limpiarResultados();
    const alcance = alcanceElegido();
    const sel = X.seleccionar(app.partidos(), Object.assign({ incluirPapelera: false }, alcance));
    if (!sel.length) return avisarVacio();
    const contenido = $("expCsvSelect").value;
    const base = "padel-" + contenido + "-" + alcance.tipo + "-" + hoy();
    if (contenido === "estadisticas" || contenido === "parejas") {
      // Las estadísticas se calculan sobre toda la selección: no se dividen.
      const porPareja = contenido === "parejas";
      const texto = (porPareja ? X.csvParejas : X.csvEstadisticas)(sel, alcance);
      mostrarArchivos([{ nombre: base + ".csv", texto, tipo: "text/csv", detalle: "Una fila por " + (porPareja ? "pareja" : "jugador") }]);
      return;
    }
    const fn = contenido === "partidos" ? X.csvPartidos : X.csvPuntos;
    const lotes = X.dividirEnLotes(sel, porLote());
    mostrarArchivos(lotes.map((lote, i) => ({
      nombre: base + (lotes.length > 1 ? "-lote" + (i + 1) + "de" + lotes.length : "") + ".csv",
      texto: fn(lote),
      tipo: "text/csv",
      detalle: lote.length + " partido(s)"
    })));
  }

  function verInforme() {
    limpiarResultados();
    const alcance = alcanceElegido();
    let titulo = "Informe de pádel";
    if (alcance.tipo === "jugador") {
      const sel = $("expJugadorSelect");
      if (sel.selectedIndex >= 0) titulo += " — " + sel.options[sel.selectedIndex].textContent;
    }
    const html = X.informeHTML(app.partidos(), alcance, titulo, { puntoAPunto: $("infPuntosCheck").checked });
    if (!html) return avisarVacio();
    $("informeVista").innerHTML = html;
    $("areaImpresion").innerHTML = html;
    $("informeBox").style.display = "block";
    $("informeBox").scrollIntoView({ behavior: "smooth" });
  }

  let relojBotonIA = null;

  async function copiarParaIA() {
    limpiarResultados();
    const texto = X.textoParaIA(app.partidos(), alcanceElegido());
    if (!texto) return avisarVacio();
    const boton = $("btnCopiarIA");
    const ok = await copiar(texto);
    clearTimeout(relojBotonIA);
    boton.textContent = ok ? "¡Copiado!" : "Copiar para IA";
    if (ok) {
      relojBotonIA = setTimeout(() => {
        boton.textContent = "Copiar para IA";
      }, 2000);
    } else {
      $("expResultados").innerHTML = '<p class="muted">No se pudo copiar solo: usá el cuadro de abajo.</p>';
    }
  }

  // ---------- Importar ----------
  function planActual() {
    return X.planificarImportacion(pendientes, app.partidos());
  }

  function renderizarImportacion(mensaje) {
    const cont = $("impVista");
    const boton = $("btnImpConfirmar");
    $("btnImpVaciar").style.display = pendientes.length ? "" : "none";
    if (!pendientes.length) {
      cont.innerHTML = mensaje ? '<div class="banner-aviso">' + esc(mensaje) + "</div>" : "";
      boton.style.display = "none";
      $("impCampoConflictos").style.display = "none";
      return;
    }
    const plan = planActual();
    const linea = (n, texto) => (n ? "<li><strong>" + n + "</strong> " + texto + "</li>" : "");
    let h = '<div class="banner-aviso"><strong>Vista previa (' + pendientes.length + " archivo/s o texto/s). Todavía no se cambió nada.</strong><ul>" +
      linea(plan.nuevos.length, "partido(s) nuevos") +
      linea(plan.actualizar.length, "partido(s) que se actualizan (la copia tiene más puntos o cambios)") +
      linea(plan.iguales.length, "ya están idénticos: no se duplican") +
      linea(plan.localMasCompleto.length, "tienen más datos en este dispositivo: se conservan") +
      linea(plan.conflictos.length, "distintos entre la copia y este dispositivo: se conserva el del dispositivo salvo que marques la casilla") +
      "</ul></div>";
    const problemas = plan.errores.concat(plan.avisos);
    if (problemas.length) h += '<div class="banner-error">' + problemas.map(esc).join("<br>") + "</div>";
    cont.innerHTML = h;
    $("impCampoConflictos").style.display = plan.conflictos.length ? "" : "none";
    const cambios = plan.nuevos.length + plan.actualizar.length + ($("impReemplazarCheck").checked ? plan.conflictos.length : 0);
    boton.style.display = cambios ? "" : "none";
    boton.textContent = "Importar " + cambios + " partido(s)";
  }

  async function confirmarImportacion() {
    if (importando || !pendientes.length) return;
    importando = true;
    $("btnImpConfirmar").disabled = true;
    try {
      const plan = planActual();
      const res = X.resolverImportacion(plan, app.partidos(), app.catalogo(), { reemplazarConflictos: $("impReemplazarCheck").checked });
      app.guardarCatalogo(res.catalogo);
      for (const p of res.guardar) await app.guardarPartido(p);
      pendientes = [];
      $("impReemplazarCheck").checked = false;
      renderizarImportacion("Importados " + res.guardar.length + " partido(s). Revisalos en Historial.");
      rellenarOpciones();
      actualizarCamposAlcance();
      actualizarRecordatorio();
      app.refrescar();
    } finally {
      importando = false;
      $("btnImpConfirmar").disabled = false;
    }
  }

  function vaciarImportacion() {
    pendientes = [];
    $("impArchivo").value = "";
    $("impTexto").value = "";
    renderizarImportacion();
  }

  // ---------- API ----------
  function mostrar() {
    rellenarOpciones();
    actualizarCamposAlcance();
    renderizarImportacion();
    actualizarRecordatorio();
  }

  function abrir(alcance) {
    app.mostrarPantalla("exportar");
    $("expAlcanceSelect").value = alcance.tipo;
    if (alcance.partidoId) $("expPartidoSelect").value = alcance.partidoId;
    if (alcance.jugadorId) $("expJugadorSelect").value = alcance.jugadorId;
    actualizarCamposAlcance();
    window.scrollTo(0, 0);
  }

  function iniciar(funciones) {
    app = funciones;
    ["expAlcanceSelect", "expPartidoSelect", "expJugadorSelect", "expDesde", "expHasta", "expLotesCheck", "expCsvSelect", "infPuntosCheck"]
      .forEach((id) => $(id).addEventListener("change", actualizarCamposAlcance));
    $("btnExpJSON").addEventListener("click", generarJSON);
    $("btnCopiarIA").addEventListener("click", copiarParaIA);
    $("btnExpCSV").addEventListener("click", generarCSV);
    $("btnExpInforme").addEventListener("click", verInforme);
    $("btnImprimir").addEventListener("click", () => window.print());

    $("impArchivo").addEventListener("change", async (e) => {
      for (const f of Array.from(e.target.files || [])) {
        try {
          pendientes.push({ nombre: f.name, texto: await f.text() });
        } catch (_) {
          pendientes.push({ nombre: f.name, texto: "" });
        }
      }
      e.target.value = "";
      renderizarImportacion();
    });
    $("btnImpAgregarTexto").addEventListener("click", () => {
      const texto = $("impTexto").value.trim();
      if (!texto) return;
      pendientes.push({ nombre: "Texto pegado " + (pendientes.length + 1), texto });
      $("impTexto").value = "";
      renderizarImportacion();
    });
    $("impReemplazarCheck").addEventListener("change", () => renderizarImportacion());
    $("btnImpConfirmar").addEventListener("click", confirmarImportacion);
    $("btnImpVaciar").addEventListener("click", vaciarImportacion);

    $("copiaCadaSelect").addEventListener("change", (e) => {
      guardarInfo(Object.assign(leerInfo(), { cadaDias: Number(e.target.value), pospuestoHasta: null }));
      actualizarRecordatorio();
    });
    $("btnCopiaAhora").addEventListener("click", () => abrir({ tipo: "todo" }));
    $("btnCopiaDespues").addEventListener("click", () => {
      guardarInfo(Object.assign(leerInfo(), { pospuestoHasta: new Date(Date.now() + 86400000).toISOString() }));
      actualizarRecordatorio();
    });
  }

  function olvidarCopia() {
    try {
      localStorage.removeItem(LS_COPIA);
    } catch (_) {}
  }

  global.ExportarUI = { iniciar, mostrar, abrir, actualizarRecordatorio, olvidarCopia };
})(window);
