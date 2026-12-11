(function (global) {
  "use strict";

  // Fase 5: exportar, importar, informe y recordatorio de copia.
  // Solo lógica (sin tocar la pantalla). Depende de motor.js y estadisticas.js.

  const M = typeof module !== "undefined" && module.exports ? require("./motor.js") : global.MotorPadel;
  const E = typeof module !== "undefined" && module.exports ? require("./estadisticas.js") : global.EstadisticasPadel;

  const FORMATO = "contador-padel";
  const VERSION_ESQUEMA = "2.0";
  const PARTIDOS_POR_LOTE = 3;

  // Datos originales de un partido. Todo lo demás se recalcula con el motor.
  const CAMPOS_FUENTE = [
    "id", "creadoEn", "fechaHora", "torneoONota", "enPapelera", "eliminadoEn",
    "cuentaParaEstadisticas", "cuentaParaVictoriasManual", "jugadores", "parejas",
    "rotacionSaque", "reglasOriginales", "reglasActuales", "cambiosReglas", "eventos"
  ];

  const NOMBRES_ESTADO = {
    en_curso: "En curso",
    interrumpido: "Interrumpido",
    completado: "Completado",
    finalizado_anticipadamente: "Finalizado anticipadamente",
    abandonado: "Abandonado",
    sin_ganador_determinado: "Sin ganador determinado"
  };

  const DICCIONARIO = {
    formato: "Identifica que el archivo es una copia de Contador de Pádel.",
    esquemaVersion: "Versión de la estructura del archivo.",
    exportadoEn: "Fecha y hora de la exportación (UTC).",
    alcance: "Qué se pidió exportar: todo, un partido, un jugador o un rango de fechas.",
    lote: "numero y total de lotes; exportacionId es igual en todos los lotes de una misma exportación.",
    jugadores: "Jugadores con su ID permanente.",
    "partidos[].id": "Identificador único del partido. Al importar sirve para no duplicar.",
    "partidos[].fechaHora": "Inicio del partido en UTC.",
    "partidos[].torneoONota": "Torneo o nota libre.",
    "partidos[].enPapelera / eliminadoEn": "Si está en la papelera y desde cuándo.",
    "partidos[].cuentaParaVictoriasManual": "true/false si se marcó a mano; null = regla por defecto (solo completados).",
    "partidos[].cuentaParaEstadisticas": "Campo reservado; hoy no se usa en ningún cálculo.",
    "partidos[].parejas": "pareja_A y pareja_B, con nombre, color e IDs de sus jugadores.",
    "partidos[].rotacionSaque": "Orden de saque inicial.",
    "partidos[].reglasOriginales / reglasActuales / cambiosReglas": "Reglas al crear el partido, reglas vigentes y cambios hechos en vivo.",
    "partidos[].eventos": "Fuente de verdad: puntos, cierres, correcciones, cambios de saque, decisiones, reanudaciones, deshacer y rehacer.",
    "partidos[].resumen": "Calculado a partir de los eventos: estado, ganador, sets y cantidad de puntos. No se lee al importar.",
    "partidos[].puntos": "Calculado: puntos vigentes en orden. marcadorDespues dice Game/Set/Partido cuando el punto cierra. No se lee al importar.",
    "partidos[].puntos[].break / oro / decisivo / corregido": "Marcas del punto.",
    "partidos[].correcciones": "Cada corrección: valor original, valor nuevo y si sigue vigente (false si se deshizo o la reemplazó otra). No se lee al importar.",
    estadisticas: "Calculadas sobre TODA la selección. En exportaciones por lotes van solo en el lote 1. No se leen al importar.",
    "estadisticas.*.cifras": "valor = porcentaje (0-100) o relación; num y den = casos; pocosDatos = menos de 10 casos; formula = clave de estadisticas.formulas.",
    "estadisticas.*.cobertura": "Puntos clasificados (con jugador y tipo de jugada) sobre puntos totales."
  };

  const clonar = (x) => JSON.parse(JSON.stringify(x));
  const dos = (n) => String(n).padStart(2, "0");

  function datosFuente(partido) {
    const salida = {};
    CAMPOS_FUENTE.forEach((k) => {
      if (partido[k] !== undefined) salida[k] = partido[k];
    });
    return clonar(salida);
  }

  function nombreEstado(e) {
    return NOMBRES_ESTADO[e] || e;
  }

  function nombrePareja(p, id) {
    const par = p.parejas.find((x) => x.id === id);
    return par ? par.nombre : "";
  }

  function nombreJugador(p, id) {
    if (!id) return "";
    const j = p.jugadores.find((x) => x.id === id);
    return j ? j.nombre : id;
  }

  function setsConEnCurso(p) {
    const lista = (p.sets || []).slice();
    if (p.setEnCurso && (p.setEnCurso.gamesA || p.setEnCurso.gamesB)) lista.push(p.setEnCurso);
    return lista;
  }

  // ---------- Selección y lotes ----------
  function seleccionar(partidos, alcance) {
    const a = alcance || { tipo: "todo" };
    let lista = (partidos || []).slice();
    if (a.tipo === "todo") {
      if (a.incluirPapelera === false) lista = lista.filter((p) => !p.enPapelera);
    } else if (a.tipo === "partido") {
      lista = lista.filter((p) => p.id === a.partidoId);
    } else if (a.tipo === "jugador") {
      lista = lista.filter((p) => !p.enPapelera && p.jugadores.some((j) => j.id === a.jugadorId));
    } else if (a.tipo === "fechas") {
      lista = lista.filter((p) => {
        const f = M.fechaHoraLocal(p.fechaHora).slice(0, 10);
        return !p.enPapelera && (!a.desde || f >= a.desde) && (!a.hasta || f <= a.hasta);
      });
    } else {
      lista = [];
    }
    return lista.sort((x, y) => String(x.fechaHora).localeCompare(String(y.fechaHora)));
  }

  function dividirEnLotes(lista, tam) {
    const n = tam > 0 ? tam : lista.length || 1;
    const lotes = [];
    for (let i = 0; i < lista.length; i += n) lotes.push(lista.slice(i, i + n));
    return lotes;
  }

  // ---------- Estadísticas para exportar ----------
  function cifra(m, formula) {
    return { valor: m.valor, num: m.num, den: m.den, pocosDatos: m.den > 0 && m.den < 10, formula };
  }

  function calcularEstadisticas(seleccion, alcance) {
    const filtros = {};
    if (alcance && alcance.tipo === "jugador") filtros.jugadorId = alcance.jugadorId;
    // Un partido elegido a propósito desde la papelera igual muestra sus cifras.
    const base = alcance && alcance.tipo === "partido"
      ? seleccion.map((p) => Object.assign({}, p, { enPapelera: false }))
      : seleccion;
    const r = E.calcular(base, filtros);
    if (filtros.jugadorId) r.parejas = r.parejas.filter((x) => x.ids.includes(filtros.jugadorId));
    return r;
  }

  function bloqueEstadisticas(seleccion, alcance) {
    const r = calcularEstadisticas(seleccion, alcance);
    const formulas = {};
    E.FORMULAS.forEach((f) => {
      formulas[f.nombre] = f.texto;
    });
    const a = r.acumulados;
    return {
      partidosConsiderados: a.partidos,
      acumulados: a,
      cobertura: E.porcentaje(a.puntosClasificados, a.puntosTotales),
      jugadores: r.jugadores.map((j) => {
        const d = E.derivadosJugador(j);
        const conteos = Object.assign({}, j);
        delete conteos.id;
        delete conteos.nombre;
        return {
          id: j.id,
          nombre: j.nombre,
          cobertura: d.cobertura,
          conteos,
          cifras: {
            pctVictorias: cifra(d.pctVictorias, "Victorias y derrotas"),
            pctPuntos: cifra(d.pctPuntos, "Puntos, games y sets"),
            relacionWinnersErrores: cifra(d.relacionWinnersErrores, "Relación winners/errores"),
            efectividad: cifra(d.efectividad, "Efectividad"),
            alSaque: cifra(d.saquePropio, "Puntos ganados al saque (jugador)"),
            alResto: cifra(d.resto, "Puntos ganados al resto"),
            breakAFavor: cifra(d.breakFavor, "Puntos de break"),
            breakEnContra: cifra(d.breakContra, "Puntos de break"),
            puntosDeOro: cifra(d.oro, "Puntos de oro"),
            puntosDecisivos: cifra(d.decisivos, "Puntos decisivos")
          }
        };
      }),
      parejas: r.parejas.map((x) => {
        const d = E.derivadosPareja(x);
        const conteos = Object.assign({}, x);
        delete conteos.key;
        delete conteos.ids;
        delete conteos.nombre;
        return {
          ids: x.ids,
          nombre: x.nombre,
          conteos,
          cifras: {
            pctVictorias: cifra(d.pctVictorias, "Victorias y derrotas"),
            pctPuntos: cifra(d.pctPuntos, "Puntos, games y sets"),
            alSaque: cifra(d.saque, "Puntos ganados al saque (jugador)"),
            alResto: cifra(d.resto, "Puntos ganados al resto")
          }
        };
      }),
      formulas
    };
  }

  // ---------- JSON ----------
  function correccionesDe(p) {
    const ultimoControl = {};
    p.eventos.forEach((ev) => {
      if (ev.tipoEvento === "deshacer" || ev.tipoEvento === "rehacer") ultimoControl[ev.objetivoEventoId] = ev.tipoEvento;
    });
    const todas = p.eventos.filter((ev) => ev.tipoEvento === "corregir_punto");
    const vigente = {};
    todas.forEach((ev) => {
      if (ultimoControl[ev.id] !== "deshacer") vigente[ev.objetivoEventoId] = ev.id;
    });
    return todas.map((ev) => {
      const pt = p.puntosCalculados.find((x) => x.eventoId === ev.objetivoEventoId);
      return {
        eventoId: ev.id,
        puntoEventoId: ev.objetivoEventoId,
        puntoNumero: pt ? pt.numero : null,
        fecha: ev.timestamp,
        original: ev.valorAnterior,
        nuevo: {
          ganadorPareja: ev.ganadorPareja,
          jugadorId: ev.jugadorId,
          tipoJugada: ev.tipoJugada,
          variante: ev.variante
        },
        vigente: vigente[ev.objetivoEventoId] === ev.id
      };
    });
  }

  function partidoParaJSON(partido) {
    const p = M.reproducirPartido(partido);
    const salida = datosFuente(p);
    salida.resumen = {
      estado: p.estado,
      motivoCierre: p.motivoCierre,
      observaciones: p.observacionesCierre,
      ganador: p.ganador,
      cuentaParaVictorias: p.cuentaParaVictoriasEfectiva,
      sets: setsConEnCurso(p).map((s) => ({
        numero: s.numero,
        gamesA: s.gamesA,
        gamesB: s.gamesB,
        ganador: s.ganador,
        cierreManual: s.cierreManual
      })),
      puntosRegistrados: p.puntosCalculados.length,
      puntosClasificados: p.puntosCalculados.filter((x) => x.tipoJugada && x.jugadorId).length
    };
    salida.puntos = p.puntosCalculados.map((x) => ({
      numero: x.numero,
      set: x.set,
      game: x.game,
      tieBreak: x.esTieBreak,
      superTieBreak: x.esSuperTieBreak,
      marcadorAntes: x.marcadorAntes,
      marcadorDespues: x.marcadorDespues,
      ganadorPareja: x.ganadorPareja,
      jugadorId: x.jugadorId,
      tipoJugada: x.tipoJugada,
      variante: x.variante,
      sacadorId: x.sacadorId,
      break: x.marcas.break,
      oro: x.marcas.oro,
      decisivo: x.marcas.decisivo,
      corregido: x.marcas.corregido
    }));
    salida.correcciones = correccionesDe(p);
    return salida;
  }

  // Devuelve un texto JSON por lote.
  function construirLotesJSON(partidos, opciones) {
    const o = opciones || {};
    const alcance = o.alcance || { tipo: "todo" };
    const seleccion = seleccionar(partidos, alcance).map((p) => M.reproducirPartido(p));
    const lotes = dividirEnLotes(seleccion, o.porLote);
    const exportacionId = "exp_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7);
    const exportadoEn = new Date().toISOString();
    return lotes.map((lote, i) => {
      const idsEnLote = new Set();
      lote.forEach((p) => p.jugadores.forEach((j) => idsEnLote.add(j.id)));
      const jugadores = new Map();
      lote.forEach((p) => p.jugadores.forEach((j) => jugadores.set(j.id, j.nombre)));
      (o.catalogo || []).forEach((j) => {
        if (alcance.tipo === "todo" || idsEnLote.has(j.id)) jugadores.set(j.id, j.nombre);
      });
      return JSON.stringify({
        formato: FORMATO,
        esquemaVersion: VERSION_ESQUEMA,
        exportadoEn,
        alcance,
        lote: { exportacionId, numero: i + 1, total: lotes.length, partidos: lote.length, partidosEnTotal: seleccion.length },
        jugadores: Array.from(jugadores, ([id, nombre]) => ({ id, nombre })),
        partidos: lote.map(partidoParaJSON),
        estadisticas: i === 0 ? bloqueEstadisticas(seleccion, alcance) : null,
        diccionarioCampos: DICCIONARIO
      });
    });
  }

  // ---------- CSV (separador ";" para Excel en español) ----------
  function celda(valor) {
    let t = valor === null || valor === undefined ? "" : String(valor);
    // Evita que una planilla interprete un nombre o nota como fórmula.
    if (typeof valor === "string" && /^[=+\-@\t\r]/.test(t)) t = "'" + t;
    return /[;"\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
  }

  const aCSV = (filas) => filas.map((f) => f.map(celda).join(";")).join("\n");
  const siNo = (v) => (v ? "si" : "no");

  function datosComunes(p) {
    const f = M.fechaHoraLocal(p.fechaHora);
    return [p.id, f.slice(0, 10), f.slice(11, 16), p.torneoONota, nombrePareja(p, "pareja_A"), nombrePareja(p, "pareja_B")];
  }

  const COLUMNAS_COMUNES = ["partido_id", "fecha", "hora", "torneo_o_nota", "pareja_a", "pareja_b"];

  function csvPuntos(partidos) {
    const filas = [
      COLUMNAS_COMUNES.concat([
        "numero_punto", "set", "game", "tie_break", "super_tie_break", "marcador_antes", "marcador_despues",
        "ganador_punto", "jugador", "tipo_jugada", "variante", "sacador", "break", "oro", "decisivo", "corregido"
      ])
    ];
    partidos.forEach((partido) => {
      const p = M.reproducirPartido(partido);
      p.puntosCalculados.forEach((x) => {
        filas.push(
          datosComunes(p).concat([
            x.numero, x.set, x.game, siNo(x.esTieBreak), siNo(x.esSuperTieBreak), x.marcadorAntes, x.marcadorDespues,
            nombrePareja(p, x.ganadorPareja), nombreJugador(p, x.jugadorId), x.tipoJugada, x.variante,
            nombreJugador(p, x.sacadorId), siNo(x.marcas.break), siNo(x.marcas.oro), siNo(x.marcas.decisivo),
            siNo(x.marcas.corregido)
          ])
        );
      });
    });
    return aCSV(filas);
  }

  // "(6-4) (3-6)": con paréntesis para que la planilla no lo convierta en fecha.
  const textoSets = (p) => setsConEnCurso(p).map((s) => "(" + s.gamesA + "-" + s.gamesB + ")").join(" ");

  function csvPartidos(partidos) {
    const filas = [
      COLUMNAS_COMUNES.concat([
        "estado", "ganador", "resultado_por_set", "sets_a", "sets_b", "puntos_a", "puntos_b",
        "puntos_clasificados", "cuenta_para_victorias"
      ])
    ];
    partidos.forEach((partido) => {
      const p = M.reproducirPartido(partido);
      const pts = p.puntosCalculados;
      filas.push(
        datosComunes(p).concat([
          nombreEstado(p.estado), nombrePareja(p, p.ganador), textoSets(p), p.marcador.setsA, p.marcador.setsB,
          pts.filter((x) => x.ganadorPareja === "pareja_A").length,
          pts.filter((x) => x.ganadorPareja === "pareja_B").length,
          pts.filter((x) => x.tipoJugada && x.jugadorId).length,
          siNo(p.cuentaParaVictoriasEfectiva)
        ])
      );
    });
    return aCSV(filas);
  }

  function csvEstadisticas(partidos, alcance) {
    const r = calcularEstadisticas(partidos.map((p) => M.reproducirPartido(p)), alcance);
    const filas = [[
      "jugador", "partidos", "victorias", "derrotas", "sets_ganados", "sets_perdidos", "games_ganados",
      "games_perdidos", "puntos_ganados", "puntos_perdidos", "winners", "por_tres", "por_cuatro",
      "errores_no_forzados", "errores_forzados", "puntos_clasificados", "puntos_totales",
      "saque_ganados", "saque_jugados", "resto_ganados", "resto_jugados"
    ]];
    r.jugadores.forEach((j) => {
      filas.push([
        j.nombre, j.partidos, j.victorias, j.derrotas, j.setsGanados, j.setsPerdidos, j.gamesGanados,
        j.gamesPerdidos, j.puntosGanados, j.puntosPerdidos, j.winners, j.porTres, j.porCuatro,
        j.erroresNoForzados, j.erroresForzados, j.clasificadosPartido, j.puntosPartido,
        j.saquePropio.ganados, j.saquePropio.jugados, j.restoPareja.ganados, j.restoPareja.jugados
      ]);
    });
    return aCSV(filas);
  }

  // ---------- Importar ----------
  const ID_VALIDO = /^[A-Za-z0-9_.:\-]{1,200}$/;

  // El archivo viene de afuera: se neutraliza cualquier texto que pueda convertirse en HTML.
  function limpiarTextos(v) {
    if (typeof v === "string") return v.replace(/</g, "‹").replace(/>/g, "›").replace(/["`]/g, "'");
    if (Array.isArray(v)) return v.map(limpiarTextos);
    if (v && typeof v === "object") {
      const o = {};
      Object.keys(v).forEach((k) => {
        if (k !== "__proto__" && k !== "constructor" && k !== "prototype") o[k] = limpiarTextos(v[k]);
      });
      return o;
    }
    return v;
  }

  function exigir(condicion, mensaje) {
    if (!condicion) throw new Error(mensaje);
  }

  const idOk = (x) => typeof x === "string" && ID_VALIDO.test(x);
  const idOpcional = (x) => x === undefined || x === null || x === "" || idOk(x);

  function validarPartido(crudo) {
    exigir(crudo && typeof crudo === "object", "no es un partido");
    const p = limpiarTextos(datosFuente(crudo));
    exigir(idOk(p.id), "falta el ID del partido o es inválido");
    exigir(Array.isArray(p.jugadores) && p.jugadores.length > 0 && p.jugadores.every((j) => j && idOk(j.id) && typeof j.nombre === "string"), "jugadores inválidos");
    exigir(
      Array.isArray(p.parejas) && p.parejas.length === 2 &&
        p.parejas[0] && p.parejas[0].id === "pareja_A" && p.parejas[1] && p.parejas[1].id === "pareja_B" &&
        p.parejas.every((x) => Array.isArray(x.jugadoresIds) && x.jugadoresIds.every(idOk)),
      "parejas inválidas"
    );
    p.parejas.forEach((x, i) => {
      if (!/^#[0-9a-fA-F]{6}$/.test(x.color || "")) x.color = i === 0 ? "#1d4ed8" : "#dc2626";
      x.nombre = String(x.nombre || (i === 0 ? "Pareja A" : "Pareja B"));
    });
    exigir(Array.isArray(p.rotacionSaque) && p.rotacionSaque.length === 4 && p.rotacionSaque.every(idOk), "orden de saque inválido");
    exigir(p.reglasActuales && typeof p.reglasActuales === "object", "faltan las reglas");
    exigir(Array.isArray(p.eventos), "faltan los eventos");
    exigir(
      p.eventos.every((ev) =>
        ev && idOk(ev.id) && typeof ev.tipoEvento === "string" &&
        idOpcional(ev.objetivoEventoId) && idOpcional(ev.jugadorId) &&
        (ev.ordenSaque === undefined || (Array.isArray(ev.ordenSaque) && ev.ordenSaque.every(idOk)))),
      "hay eventos dañados"
    );
    if (!Array.isArray(p.cambiosReglas)) p.cambiosReglas = [];
    const reproducido = M.reproducirPartido(p);
    exigir(M.ESTADOS_PARTIDO.includes(reproducido.estado), "estado de partido desconocido");
    return reproducido;
  }

  function estable(v) {
    if (Array.isArray(v)) return "[" + v.map(estable).join(",") + "]";
    if (v && typeof v === "object") {
      return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + estable(v[k])).join(",") + "}";
    }
    return JSON.stringify(v);
  }

  // Los nombres no cuentan: renombrar un jugador no crea una versión distinta.
  function huellaPartido(partido) {
    const p = limpiarTextos(datosFuente(partido));
    (p.jugadores || []).forEach((j) => delete j.nombre);
    (p.parejas || []).forEach((x) => delete x.nombre);
    return estable(p);
  }

  function compararVersiones(local, archivo) {
    if (huellaPartido(local) === huellaPartido(archivo)) return "igual";
    const a = local.eventos.map((e) => e.id);
    const b = archivo.eventos.map((e) => e.id);
    const esPrefijo = (corto, largo) => corto.length < largo.length && corto.every((id, i) => largo[i] === id);
    if (esPrefijo(a, b)) return "actualizar";
    if (esPrefijo(b, a)) return "localMasCompleto";
    return "conflicto";
  }

  // Analiza uno o varios textos JSON sin modificar nada.
  function planificarImportacion(textos, locales) {
    const plan = { nuevos: [], actualizar: [], iguales: [], localMasCompleto: [], conflictos: [], errores: [], avisos: [], jugadores: [] };
    const entrantes = new Map();
    const jugadores = new Map();
    const exportaciones = new Map();

    (textos || []).forEach((item, i) => {
      const nombre = (item && item.nombre) || "Texto " + (i + 1);
      const texto = typeof item === "string" ? item : item && item.texto;
      let datos;
      try {
        datos = JSON.parse(String(texto || "").replace(/^﻿/, "").trim());
      } catch (_) {
        plan.errores.push(nombre + ": no es un JSON válido (¿se copió incompleto?).");
        return;
      }
      let crudos = null;
      if (Array.isArray(datos)) crudos = datos;
      else if (datos && Array.isArray(datos.partidos)) crudos = datos.partidos;
      else if (datos && datos.partido) crudos = [datos.partido];
      else if (datos && datos.eventos) crudos = [datos];
      if (!crudos) {
        plan.errores.push(nombre + ": no contiene partidos de esta app.");
        return;
      }
      if (datos.lote && datos.lote.exportacionId && datos.lote.total > 1) {
        const k = String(datos.lote.exportacionId);
        if (!exportaciones.has(k)) exportaciones.set(k, { total: Number(datos.lote.total), vistos: new Set() });
        exportaciones.get(k).vistos.add(Number(datos.lote.numero));
      }
      (Array.isArray(datos.jugadores) ? datos.jugadores : []).forEach((j) => {
        const limpio = limpiarTextos(j);
        if (limpio && idOk(limpio.id) && String(limpio.nombre || "").trim()) jugadores.set(limpio.id, String(limpio.nombre).trim());
      });
      crudos.forEach((crudo, n) => {
        try {
          const p = validarPartido(crudo);
          const previo = entrantes.get(p.id);
          if (!previo || p.eventos.length > previo.eventos.length) entrantes.set(p.id, p);
        } catch (e) {
          plan.errores.push(nombre + ", partido " + (n + 1) + ": " + e.message + ".");
        }
      });
    });

    exportaciones.forEach((info) => {
      const faltan = [];
      for (let n = 1; n <= Math.min(info.total, 1000); n++) if (!info.vistos.has(n)) faltan.push(n);
      if (faltan.length) plan.avisos.push("Faltan los lotes " + faltan.join(", ") + " (de " + info.total + ") de una exportación. Importalos también.");
    });

    const porId = new Map((locales || []).map((p) => [p.id, p]));
    entrantes.forEach((p) => {
      const local = porId.get(p.id);
      if (!local) {
        plan.nuevos.push(p);
        return;
      }
      const r = compararVersiones(local, p);
      if (r === "igual") plan.iguales.push(p);
      else if (r === "localMasCompleto") plan.localMasCompleto.push(p);
      else if (r === "actualizar") {
        // Se respeta si en este dispositivo estaba o no en la papelera.
        p.enPapelera = local.enPapelera;
        p.eliminadoEn = local.eliminadoEn;
        plan.actualizar.push(p);
      } else plan.conflictos.push(p);
    });
    plan.jugadores = Array.from(jugadores, ([id, nombre]) => ({ id, nombre }));
    return plan;
  }

  // Nombres: si un jugador ya tiene partidos en este dispositivo, manda el nombre local.
  // Si no (p. ej. teléfono nuevo), manda el de la copia.
  function resolverImportacion(plan, locales, catalogo, opciones) {
    const reemplazar = Boolean(opciones && opciones.reemplazarConflictos);
    let guardar = plan.nuevos.concat(plan.actualizar, reemplazar ? plan.conflictos : []);
    const conPartidos = new Set();
    (locales || []).forEach((p) => p.jugadores.forEach((j) => conPartidos.add(j.id)));
    const nuevoCatalogo = clonar(catalogo || []);
    const delArchivo = new Map();
    guardar.forEach((p) => p.jugadores.forEach((j) => delArchivo.set(j.id, j.nombre)));
    plan.jugadores.forEach((j) => delArchivo.set(j.id, j.nombre));
    delArchivo.forEach((nombre, id) => {
      const existente = nuevoCatalogo.find((x) => x.id === id);
      if (!existente) nuevoCatalogo.push({ id, nombre });
      else if (!conPartidos.has(id)) existente.nombre = nombre;
    });
    guardar = guardar.map((p) => {
      let out = p;
      p.jugadores.forEach((j) => {
        const cat = nuevoCatalogo.find((x) => x.id === j.id);
        if (cat && cat.nombre !== j.nombre) out = M.renombrarJugadorEnPartido(out, j.id, cat.nombre);
      });
      return out;
    });
    return { guardar, catalogo: nuevoCatalogo };
  }

  // ---------- Informe imprimible ----------
  const esc = (t) => String(t === null || t === undefined ? "" : t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const tabla = (cabecera, filas) =>
    '<div class="inf-tabla"><table><thead><tr>' + cabecera.map((c) => "<th>" + esc(c) + "</th>").join("") +
    "</tr></thead><tbody>" + filas.map((f) => "<tr>" + f.map((c) => "<td>" + esc(c) + "</td>").join("") + "</tr>").join("") +
    "</tbody></table></div>";
  const fechaLegible = (iso) => {
    const f = M.fechaHoraLocal(iso);
    return f.slice(8, 10) + "/" + f.slice(5, 7) + "/" + f.slice(0, 4) + " " + f.slice(11, 16);
  };

  function informeHTML(partidos, alcance, titulo) {
    const sel = seleccionar(partidos, Object.assign({ incluirPapelera: false }, alcance)).map((p) => M.reproducirPartido(p));
    if (!sel.length) return "";
    const r = calcularEstadisticas(sel, alcance);
    const a = r.acumulados;
    const ahora = new Date();
    let h = "<h1>" + esc(titulo || "Informe de pádel") + "</h1>";
    h += "<p>Generado el " + dos(ahora.getDate()) + "/" + dos(ahora.getMonth() + 1) + "/" + ahora.getFullYear() +
      " · " + sel.length + " partido(s) · " + a.puntosTotales + " puntos · Cobertura de clasificación: " +
      esc(E.textoPorcentaje(E.porcentaje(a.puntosClasificados, a.puntosTotales))) + "</p>";

    h += "<h2>Partidos</h2>" + tabla(
      ["Fecha", "Pareja A", "Pareja B", "Games por set (A-B)", "Estado", "Ganador", "Puntos"],
      sel.map((p) => [
        fechaLegible(p.fechaHora), nombrePareja(p, "pareja_A"), nombrePareja(p, "pareja_B"), textoSets(p) || "—",
        nombreEstado(p.estado), nombrePareja(p, p.ganador) || "—", p.puntosCalculados.length
      ])
    );

    h += "<h2>Jugadores</h2>" + tabla(
      ["Jugador", "PJ", "V-D", "Sets", "Games", "Puntos", "Winners", "ENF", "EF"],
      r.jugadores.map((j) => [
        j.nombre, j.partidos, j.victorias + "-" + j.derrotas, j.setsGanados + "-" + j.setsPerdidos,
        j.gamesGanados + "-" + j.gamesPerdidos, j.puntosGanados + "-" + j.puntosPerdidos,
        j.winners, j.erroresNoForzados, j.erroresForzados
      ])
    );
    h += tabla(
      ["Jugador", "Efectividad", "Al saque", "Al resto (pareja)", "Cobertura"],
      r.jugadores.map((j) => {
        const d = E.derivadosJugador(j);
        return [j.nombre, E.textoPorcentaje(d.efectividad), E.textoPorcentaje(d.saquePropio), E.textoPorcentaje(d.resto), E.textoPorcentaje(d.cobertura)];
      })
    );

    h += "<h2>Parejas</h2>" + tabla(
      ["Pareja", "PJ", "V-D", "Sets", "Games", "% puntos ganados"],
      r.parejas.map((x) => [
        x.nombre, x.partidos, x.victorias + "-" + x.derrotas, x.setsGanados + "-" + x.setsPerdidos,
        x.gamesGanados + "-" + x.gamesPerdidos, E.textoPorcentaje(E.derivadosPareja(x).pctPuntos)
      ])
    );

    const usadas = ["Victorias y derrotas", "Winners, errores no forzados y errores forzados", "Efectividad",
      "Puntos ganados al saque (jugador)", "Puntos ganados al resto", "Pocos datos"];
    h += "<h2>Cómo se calcula</h2><p>PJ: partidos jugados. V-D: victorias y derrotas. ENF: errores no forzados. EF: errores forzados.</p><ul>" +
      E.FORMULAS.filter((f) => usadas.includes(f.nombre))
        .map((f) => "<li><strong>" + esc(f.nombre) + ":</strong> " + esc(f.texto) + "</li>").join("") + "</ul>";
    return h;
  }

  // ---------- Recordatorio de copia ----------
  function firmaDatos(partidos) {
    const texto = (partidos || []).map(huellaPartido).sort().join("");
    let h = 5381;
    for (let i = 0; i < texto.length; i++) h = ((h * 33) ^ texto.charCodeAt(i)) >>> 0;
    return texto.length + ":" + h.toString(36);
  }

  // info: { ultimaCopia, firma, pospuestoHasta, cadaDias }
  function estadoRecordatorio(info, partidos, ahora) {
    const i = info || {};
    const t = ahora === undefined ? Date.now() : ahora;
    const cada = i.cadaDias === undefined ? 7 : Number(i.cadaDias);
    const dias = i.ultimaCopia ? Math.floor((t - Date.parse(i.ultimaCopia)) / 86400000) : null;
    let mostrar = cada > 0 && (partidos || []).length > 0 && !(i.pospuestoHasta && t < Date.parse(i.pospuestoHasta));
    if (mostrar && dias !== null) mostrar = dias >= cada && firmaDatos(partidos) !== i.firma;
    return { mostrar, dias };
  }

  const ExportarPadel = {
    PARTIDOS_POR_LOTE,
    DICCIONARIO,
    datosFuente,
    seleccionar,
    dividirEnLotes,
    construirLotesJSON,
    csvPuntos,
    csvPartidos,
    csvEstadisticas,
    planificarImportacion,
    resolverImportacion,
    informeHTML,
    firmaDatos,
    estadoRecordatorio
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = ExportarPadel;
  } else {
    global.ExportarPadel = ExportarPadel;
  }
})(typeof window !== "undefined" ? window : globalThis);
