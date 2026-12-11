(function (global) {
  "use strict";

  const TIPOS_PUNTO = ["winner", "error_no_forzado", "error_forzado", "otro"];
  const VARIANTES_WINNER = ["por_tres", "por_cuatro"];

  const ESTADOS_PARTIDO = [
    "en_curso",
    "interrumpido",
    "completado",
    "finalizado_anticipadamente",
    "abandonado",
    "sin_ganador_determinado"
  ];

  const MOTIVOS_CIERRE_PARTIDO = [
    "normal",
    "falta_de_tiempo",
    "abandono",
    "lesion",
    "otro",
    "sin_determinar_ganador"
  ];

  function clonar(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function crearId(prefijo) {
    return (
      (prefijo || "id") +
      "_" +
      Date.now().toString(36) +
      "_" +
      Math.random().toString(36).slice(2, 8)
    );
  }

  function normalizarClaveJugador(nombre) {
    return String(nombre || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ");
  }

  function idPermanenteParaNombre(nombre, idPreferido) {
    const clave = normalizarClaveJugador(nombre);
    if (idPreferido && String(idPreferido).trim()) {
      return String(idPreferido).trim();
    }
    if (!clave) {
      return crearId("jug");
    }
    return "jug_" + clave.replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  }

  function resolverJugadorUnico(catalogo, entrada) {
    const lista = Array.isArray(catalogo) ? catalogo : [];
    const info = typeof entrada === "string" ? { nombre: entrada } : entrada || {};
    const nombreLimpio = String(info.nombre || "").trim();
    const clave = normalizarClaveJugador(nombreLimpio);

    if (info.id) {
      const porId = lista.find((j) => j && j.id === info.id);
      if (porId) {
        return {
          id: porId.id,
          nombre: nombreLimpio || porId.nombre
        };
      }
    }

    if (clave) {
      const porNombre = lista.find((j) => j && normalizarClaveJugador(j.nombre) === clave);
      if (porNombre) {
        return {
          id: porNombre.id,
          nombre: nombreLimpio || porNombre.nombre
        };
      }
    }

    return {
      id: idPermanenteParaNombre(nombreLimpio, info.id),
      nombre: nombreLimpio || "Jugador"
    };
  }

  function cuentaPorDefectoParaEstado(estado) {
    return estado === "completado";
  }

  function reglasPorDefectoSet() {
    return {
      gamesParaGanar: 6,
      diferenciaMinimaGames: 2,
      usarDiferenciaMinimaGames: true,
      puntosParaGanarGame: 4,
      tieBreak: {
        activo: true,
        empateEn: 6,
        puntosMeta: 7,
        diferenciaDosPuntos: true,
        cambioLadoCadaPuntos: 6,
        primerPuntoUnoLuegoDos: true
      },
      superTieBreak: {
        activo: false,
        puntosMeta: 10,
        diferenciaDosPuntos: true,
        cambioLadoCadaPuntos: 6,
        primerPuntoUnoLuegoDos: true
      },
      puntoDeOro: false,
      cambiosDeLadoEnGamesImpares: true,
      puntajeGame: ["0", "15", "30", "40"]
    };
  }

  function reglasOficiales() {
    return {
      nombrePlantilla: "Oficial",
      cantidadSets: 3,
      alLlegarAMayoriaDeSets: "preguntar",
      usarSuperTieBreakUltimoSet: false,
      limiteMinutos: null,
      setPorDefecto: reglasPorDefectoSet(),
      sets: []
    };
  }

  function fusionarReglasSet(base, override) {
    const res = clonar(base || reglasPorDefectoSet());
    if (!override) return res;
    for (const k of Object.keys(override)) {
      if (k === "tieBreak" || k === "superTieBreak") {
        res[k] = Object.assign({}, res[k], clonar(override[k] || {}));
      } else if (k === "puntajeGame" && Array.isArray(override[k])) {
        res[k] = override[k].slice();
      } else {
        res[k] = clonar(override[k]);
      }
    }
    return res;
  }

  function obtenerReglasDeSet(reglasPartido, numeroSet) {
    const base = fusionarReglasSet(reglasPorDefectoSet(), reglasPartido.setPorDefecto);
    const especificas =
      Array.isArray(reglasPartido.sets) && reglasPartido.sets[numeroSet - 1]
        ? reglasPartido.sets[numeroSet - 1]
        : null;
    const merged = fusionarReglasSet(base, especificas);

    const cantidadPrevista =
      typeof reglasPartido.cantidadSets === "number" && reglasPartido.cantidadSets > 0
        ? reglasPartido.cantidadSets
        : 3;

    if (numeroSet > cantidadPrevista) {
      merged.superTieBreak.activo = Boolean(base.superTieBreak && base.superTieBreak.activo);
      return merged;
    }

    const esUltimoSetPrevisto = numeroSet === cantidadPrevista;
    if (esUltimoSetPrevisto && reglasPartido.usarSuperTieBreakUltimoSet) {
      merged.superTieBreak.activo = true;
    }
    return merged;
  }

  function normalizarReglasPartido(input) {
    const base = reglasOficiales();
    const src = input || {};
    const cantidadSets =
      typeof src.cantidadSets === "number" && src.cantidadSets >= 1
        ? Math.floor(src.cantidadSets)
        : base.cantidadSets;

    const opcionesMayoria = ["preguntar", "terminar", "seguir"];
    const alLlegarAMayoriaDeSets = opcionesMayoria.includes(src.alLlegarAMayoriaDeSets)
      ? src.alLlegarAMayoriaDeSets
      : "preguntar";

    const setPorDefecto = fusionarReglasSet(base.setPorDefecto, src.setPorDefecto);
    const sets = [];
    for (let i = 1; i <= cantidadSets; i++) {
      const custom = Array.isArray(src.sets) ? src.sets[i - 1] : null;
      sets.push(fusionarReglasSet(setPorDefecto, custom));
    }

    return {
      nombrePlantilla: src.nombrePlantilla || "Personalizada",
      cantidadSets,
      alLlegarAMayoriaDeSets,
      usarSuperTieBreakUltimoSet: Boolean(src.usarSuperTieBreakUltimoSet),
      limiteMinutos:
        typeof src.limiteMinutos === "number" && src.limiteMinutos > 0
          ? src.limiteMinutos
          : null,
      setPorDefecto,
      sets
    };
  }

  function crearPartido(config) {
    const cfg = config || {};
    const jugadores = (cfg.jugadores || []).map((j, idx) => ({
      id: j.id || idPermanenteParaNombre(j.nombre || "Jugador " + (idx + 1)),
      nombre: j.nombre || "Jugador " + (idx + 1)
    }));

    while (jugadores.length < 4) {
      const n = jugadores.length + 1;
      const nom = "Jugador " + n;
      jugadores.push({ id: idPermanenteParaNombre(nom), nombre: nom });
    }

    const parejas = [
      {
        id: (cfg.parejas && cfg.parejas[0] && cfg.parejas[0].id) || "pareja_A",
        nombre: (cfg.parejas && cfg.parejas[0] && cfg.parejas[0].nombre) || "Pareja A",
        color: (cfg.parejas && cfg.parejas[0] && cfg.parejas[0].color) || "#1d4ed8",
        jugadoresIds:
          (cfg.parejas && cfg.parejas[0] && cfg.parejas[0].jugadoresIds) || [
            jugadores[0].id,
            jugadores[1].id
          ]
      },
      {
        id: (cfg.parejas && cfg.parejas[1] && cfg.parejas[1].id) || "pareja_B",
        nombre: (cfg.parejas && cfg.parejas[1] && cfg.parejas[1].nombre) || "Pareja B",
        color: (cfg.parejas && cfg.parejas[1] && cfg.parejas[1].color) || "#dc2626",
        jugadoresIds:
          (cfg.parejas && cfg.parejas[1] && cfg.parejas[1].jugadoresIds) || [
            jugadores[2].id,
            jugadores[3].id
          ]
      }
    ];

    const ordenSaque =
      Array.isArray(cfg.ordenSaque) && cfg.ordenSaque.length === 4
        ? cfg.ordenSaque.slice()
        : [jugadores[0].id, jugadores[2].id, jugadores[1].id, jugadores[3].id];

    const primerSacadorId = cfg.primerSacadorId || ordenSaque[0];
    const idxInicio = ordenSaque.indexOf(primerSacadorId);
    const rotacion =
      idxInicio >= 0
        ? ordenSaque.slice(idxInicio).concat(ordenSaque.slice(0, idxInicio))
        : ordenSaque;

    const reglasOriginales = normalizarReglasPartido(cfg.reglas);
    const fechaHora = cfg.fechaHora || new Date().toISOString();

    const estado = {
      id: cfg.id || crearId("partido"),
      creadoEn: fechaHora,
      fechaHora,
      torneoONota: cfg.torneoONota || "",
      enPapelera: Boolean(cfg.enPapelera),
      eliminadoEn: cfg.eliminadoEn || null,
      cuentaParaEstadisticas:
        typeof cfg.cuentaParaEstadisticas === "boolean"
          ? cfg.cuentaParaEstadisticas
          : false,
      cuentaParaVictoriasManual:
        typeof cfg.cuentaParaVictoriasManual === "boolean"
          ? cfg.cuentaParaVictoriasManual
          : null,
      jugadores,
      parejas,
      rotacionSaque: rotacion,
      reglasOriginales: clonar(reglasOriginales),
      reglasActuales: clonar(reglasOriginales),
      cambiosReglas: [],
      eventos: []
    };

    return reproducirPartido(estado);
  }

  function parejaDeJugador(partido, jugadorId) {
    if (!jugadorId) return null;
    for (const par of partido.parejas) {
      if (par.jugadoresIds.includes(jugadorId)) return par.id;
    }
    return null;
  }

  function parejaContraria(parejaId) {
    return parejaId === "pareja_A" ? "pareja_B" : "pareja_A";
  }

  function etiquetaDePuntosGame(pts, reglasSet, ptsParaGanar) {
    const escala = reglasSet.puntajeGame || ["0", "15", "30", "40"];
    const umbralDeuce = Math.max(1, ptsParaGanar - 1);
    if (pts < umbralDeuce) {
      return escala[pts] !== undefined ? String(escala[pts]) : String(pts);
    }
    return escala[umbralDeuce] !== undefined
      ? String(escala[umbralDeuce])
      : String(escala[escala.length - 1] || pts);
  }

  function puntosIndividualesPareja(ptsPropios, ptsRival, reglasSet, esTB, parejaId) {
    if (esTB) {
      return String(ptsPropios);
    }
    const ptsParaGanar =
      typeof reglasSet.puntosParaGanarGame === "number" && reglasSet.puntosParaGanarGame >= 1
        ? Math.floor(reglasSet.puntosParaGanarGame)
        : 4;
    const umbralDeuce = Math.max(1, ptsParaGanar - 1);
    if (ptsPropios >= umbralDeuce && ptsRival >= umbralDeuce && !reglasSet.puntoDeOro) {
      if (ptsPropios > ptsRival) return "Ventaja";
      if (ptsRival > ptsPropios) return etiquetaDePuntosGame(umbralDeuce, reglasSet, ptsParaGanar);
    }
    return etiquetaDePuntosGame(ptsPropios, reglasSet, ptsParaGanar);
  }

  function formatearMarcadorGame(ptsA, ptsB, reglasSet, esTieBreak, puntosTB_A, puntosTB_B) {
    if (esTieBreak) {
      return puntosTB_A + "-" + puntosTB_B + " (TB)";
    }
    const ptsParaGanar =
      typeof reglasSet.puntosParaGanarGame === "number" && reglasSet.puntosParaGanarGame >= 1
        ? Math.floor(reglasSet.puntosParaGanarGame)
        : 4;
    const umbralDeuce = Math.max(1, ptsParaGanar - 1);

    if (ptsA >= umbralDeuce && ptsB >= umbralDeuce) {
      if (ptsA === ptsB) {
        return (
          etiquetaDePuntosGame(ptsA, reglasSet, ptsParaGanar) +
          "-" +
          etiquetaDePuntosGame(ptsB, reglasSet, ptsParaGanar) +
          " (Iguales)"
        );
      }
      if (!reglasSet.puntoDeOro) {
        if (ptsA > ptsB) return "Ventaja A";
        if (ptsB > ptsA) return "Ventaja B";
      }
    }

    return (
      etiquetaDePuntosGame(ptsA, reglasSet, ptsParaGanar) +
      "-" +
      etiquetaDePuntosGame(ptsB, reglasSet, ptsParaGanar)
    );
  }

  function determinarGanadorGameNormal(ptsA, ptsB, reglasSet) {
    const ptsParaGanar =
      typeof reglasSet.puntosParaGanarGame === "number" && reglasSet.puntosParaGanarGame >= 1
        ? Math.floor(reglasSet.puntosParaGanarGame)
        : 4;
    const umbralDeuce = Math.max(1, ptsParaGanar - 1);

    if (reglasSet.puntoDeOro) {
      if (ptsA >= ptsParaGanar && ptsA > ptsB) return "pareja_A";
      if (ptsB >= ptsParaGanar && ptsB > ptsA) return "pareja_B";
      if (ptsA >= umbralDeuce && ptsB >= umbralDeuce) {
        if (ptsA > ptsB) return "pareja_A";
        if (ptsB > ptsA) return "pareja_B";
      }
      return null;
    }

    if (ptsA >= ptsParaGanar && ptsA - ptsB >= 2) return "pareja_A";
    if (ptsB >= ptsParaGanar && ptsB - ptsA >= 2) return "pareja_B";
    return null;
  }

  function determinarGanadorTieBreak(ptsA, ptsB, configTB) {
    const meta = configTB.puntosMeta || 7;
    const reqDif = configTB.diferenciaDosPuntos !== false ? 2 : 1;
    if (ptsA >= meta && ptsA - ptsB >= reqDif) return "pareja_A";
    if (ptsB >= meta && ptsB - ptsA >= reqDif) return "pareja_B";
    return null;
  }

  function determinarGanadorSet(gamesA, gamesB, reglasSet) {
    const meta = reglasSet.gamesParaGanar || 6;
    const usarDif =
      reglasSet.diferenciaMinimaGames !== false &&
      reglasSet.usarDiferenciaMinimaGames !== false;
    const difMin = usarDif ? reglasSet.diferenciaMinimaGames || 2 : 1;

    if (gamesA >= meta && gamesA - gamesB >= difMin) return "pareja_A";
    if (gamesB >= meta && gamesB - gamesA >= difMin) return "pareja_B";
    return null;
  }

  function sacadorEnTieBreak(rotacion, indiceSacadorInicial, puntoNumeroEnTB, configTB) {
    const n = rotacion.length;
    if (configTB.primerPuntoUnoLuegoDos === false) {
      const idx = (indiceSacadorInicial + Math.floor((puntoNumeroEnTB - 1) / 2)) % n;
      return rotacion[idx];
    }
    if (puntoNumeroEnTB === 1) {
      return rotacion[indiceSacadorInicial % n];
    }
    const bloqueDos = Math.floor((puntoNumeroEnTB - 2) / 2);
    const idx = (indiceSacadorInicial + 1 + bloqueDos) % n;
    return rotacion[idx];
  }

  function normalizarVariante(tipoJugada, variante) {
    if (tipoJugada !== "winner") return null;
    if (VARIANTES_WINNER.includes(variante)) return variante;
    return null;
  }

  function esEventoReversible(tipoEvento) {
    return (
      tipoEvento === "punto" ||
      tipoEvento === "cierre_set" ||
      tipoEvento === "cierre_partido" ||
      tipoEvento === "decision_mayoria_sets" ||
      tipoEvento === "cambiar_sacador" ||
      tipoEvento === "corregir_punto"
    );
  }

  function ultimoEstadoControlObjetivo(eventos, objetivoId) {
    for (let i = eventos.length - 1; i >= 0; i--) {
      const ev = eventos[i];
      if (ev.objetivoEventoId === objetivoId) {
        if (ev.tipoEvento === "deshacer" || ev.tipoEvento === "rehacer") {
          return ev.tipoEvento;
        }
      }
    }
    return null;
  }

  function calcularMapaEventosActivos(eventos) {
    const activosPorId = new Map();
    const correccionesPorEventoId = new Map();
    const ultimoControlPorObjetivo = new Map();

    for (let i = 0; i < eventos.length; i++) {
      const ev = eventos[i];
      if (esEventoReversible(ev.tipoEvento)) {
        activosPorId.set(ev.id, {
          evento: ev,
          activo: true,
          revertido: false
        });
      } else if (ev.tipoEvento === "deshacer" && ev.objetivoEventoId) {
        ultimoControlPorObjetivo.set(ev.objetivoEventoId, { tipo: "deshacer", idx: i });
      } else if (ev.tipoEvento === "rehacer" && ev.objetivoEventoId) {
        ultimoControlPorObjetivo.set(ev.objetivoEventoId, { tipo: "rehacer", idx: i });
      } else if (ev.tipoEvento === "revertir_cierre_set" && ev.objetivoEventoId) {
        ultimoControlPorObjetivo.set(ev.objetivoEventoId, {
          tipo: "revertir_cierre_set",
          idx: i
        });
      }
    }

    for (const [objId, control] of ultimoControlPorObjetivo.entries()) {
      if (!activosPorId.has(objId)) continue;
      const item = activosPorId.get(objId);
      if (control.tipo === "deshacer") {
        item.activo = false;
      } else if (control.tipo === "rehacer") {
        item.activo = true;
        item.revertido = false;
      } else if (control.tipo === "revertir_cierre_set") {
        item.activo = false;
        item.revertido = true;
      }
    }

    for (const ev of eventos) {
      if (ev.tipoEvento === "corregir_punto" && ev.objetivoEventoId) {
        const estCorr = activosPorId.get(ev.id);
        if (estCorr && estCorr.activo) {
          correccionesPorEventoId.set(ev.objetivoEventoId, ev);
        }
      }
    }

    return { activosPorId, correccionesPorEventoId };
  }

  function construirMapaCambiosSacador(eventos, activosPorId) {
    const mapa = new Map();
    for (const ev of eventos) {
      if (ev.tipoEvento === "cambiar_sacador") {
        const est = activosPorId.get(ev.id);
        if (!est || !est.activo) continue;
        const clave = ev.setNumero + ":" + ev.gameNumero;
        mapa.set(clave, ev);
      }
    }
    return mapa;
  }

  function sugerirGanadorPorSetsYGames(setsHistorial, gamesCursoA, gamesCursoB) {
    const sA = setsHistorial.filter((s) => s.ganador === "pareja_A").length;
    const sB = setsHistorial.filter((s) => s.ganador === "pareja_B").length;
    if (sA > sB) return "pareja_A";
    if (sB > sA) return "pareja_B";

    const gA =
      setsHistorial.reduce((acc, s) => acc + (s.gamesA || 0), 0) + (gamesCursoA || 0);
    const gB =
      setsHistorial.reduce((acc, s) => acc + (s.gamesB || 0), 0) + (gamesCursoB || 0);
    if (gA > gB) return "pareja_A";
    if (gB > gA) return "pareja_B";
    return null;
  }

  function reproducirPartido(partidoEntrada) {
    const p = clonar(partidoEntrada);
    const eventos = Array.isArray(p.eventos) ? p.eventos : [];
    const { activosPorId, correccionesPorEventoId } = calcularMapaEventosActivos(eventos);
    const mapaCambiosSacador = construirMapaCambiosSacador(eventos, activosPorId);

    let rotacionActual = p.rotacionSaque.slice();
    let indiceRotacionGlobal = 0;
    let numeroSetActual = 1;
    let numeroGameEnSet = 1;
    let gamesA = 0;
    let gamesB = 0;
    let ptsGameA = 0;
    let ptsGameB = 0;
    let puntosEnTB = 0;
    let indiceSacadorInicioTB = 0;

    const setsHistorial = [];
    let setEnCurso = {
      numero: 1,
      gamesA: 0,
      gamesB: 0,
      ganador: null,
      cierreManual: false,
      cerroPorTieBreak: false,
      motivoCierre: null,
      eventoCierreId: null,
      games: []
    };

    let gameEnCurso = {
      setNumero: 1,
      gameNumero: 1,
      esTieBreak: false,
      esSuperTieBreak: false,
      sacadorInicialId: rotacionActual[0],
      puntos: [],
      ganador: null,
      incompleto: false
    };

    const puntosCalculados = [];
    const avisos = [];
    let estadoPartido = "en_curso";
    let motivoCierrePartido = null;
    let ganadorPartido = null;
    let observacionesCierre = "";
    let setEmpujadoPorCierrePartido = null;
    let pendienteDecisionMayoriaSets = null;
    let yaEligioSeguirMayoria = false;

    function aplicarCambioSacadorSiCorresponde(setNum, gameNum) {
      const clave = setNum + ":" + gameNum;
      if (mapaCambiosSacador.has(clave)) {
        const evCambio = mapaCambiosSacador.get(clave);
        if (Array.isArray(evCambio.ordenSaque) && evCambio.ordenSaque.length === 4) {
          rotacionActual = evCambio.ordenSaque.slice();
          indiceRotacionGlobal = 0;
        }
      }
    }

    function iniciarNuevoGame(esTB, esSTB) {
      aplicarCambioSacadorSiCorresponde(numeroSetActual, numeroGameEnSet);
      const sacadorId = rotacionActual[indiceRotacionGlobal % rotacionActual.length];
      gameEnCurso = {
        setNumero: numeroSetActual,
        gameNumero: numeroGameEnSet,
        esTieBreak: Boolean(esTB),
        esSuperTieBreak: Boolean(esSTB),
        sacadorInicialId: sacadorId,
        puntos: [],
        ganador: null,
        incompleto: false
      };
      ptsGameA = 0;
      ptsGameB = 0;
      puntosEnTB = 0;
      if (esTB || esSTB) {
        indiceSacadorInicioTB = indiceRotacionGlobal % rotacionActual.length;
      }
    }

    function cerrarGame(ganadorPareja, fueTieBreakOSuperTB) {
      const gameCerrado = clonar(gameEnCurso);
      gameCerrado.ganador = ganadorPareja;
      gameCerrado.incompleto = false;
      setEnCurso.games.push(gameCerrado);

      if (ganadorPareja === "pareja_A") {
        gamesA += 1;
        setEnCurso.gamesA = gamesA;
      } else if (ganadorPareja === "pareja_B") {
        gamesB += 1;
        setEnCurso.gamesB = gamesB;
      }

      indiceRotacionGlobal += 1;
      numeroGameEnSet += 1;

      if (fueTieBreakOSuperTB) {
        cerrarSetInterno(ganadorPareja, false, "tie_break", null, true);
        return;
      }

      const reglasSet = obtenerReglasDeSet(p.reglasActuales, numeroSetActual);
      const ganadorSet = determinarGanadorSet(gamesA, gamesB, reglasSet);
      if (ganadorSet) {
        cerrarSetInterno(ganadorSet, false, null, null, false);
      } else {
        const tbCfg = reglasSet.tieBreak || {};
        if (tbCfg.activo && gamesA === tbCfg.empateEn && gamesB === tbCfg.empateEn) {
          iniciarNuevoGame(true, false);
        } else {
          iniciarNuevoGame(false, false);
        }
      }
    }

    function cerrarSetInterno(
      ganadorPareja,
      esManual,
      motivo,
      eventoCierreId,
      cerroPorTieBreak
    ) {
      if (esManual && gameEnCurso.puntos.length > 0 && gameEnCurso.ganador === null) {
        const gameIncompleto = clonar(gameEnCurso);
        gameIncompleto.ganador = null;
        gameIncompleto.incompleto = true;
        setEnCurso.games.push(gameIncompleto);
      }

      setEnCurso.ganador = ganadorPareja;
      setEnCurso.cierreManual = Boolean(esManual);
      setEnCurso.cerroPorTieBreak = Boolean(cerroPorTieBreak);
      setEnCurso.motivoCierre = motivo || (esManual ? "cierre_manual" : "normal");
      setEnCurso.eventoCierreId = eventoCierreId || null;
      setsHistorial.push(clonar(setEnCurso));

      const setsGanadosA = setsHistorial.filter((s) => s.ganador === "pareja_A").length;
      const setsGanadosB = setsHistorial.filter((s) => s.ganador === "pareja_B").length;
      const mayoriaSets = Math.floor(p.reglasActuales.cantidadSets / 2) + 1;
      const politicaMayoria = p.reglasActuales.alLlegarAMayoriaDeSets || "preguntar";

      if (!esManual && (setsGanadosA >= mayoriaSets || setsGanadosB >= mayoriaSets)) {
        const posibleGanador = setsGanadosA >= mayoriaSets ? "pareja_A" : "pareja_B";
        if (politicaMayoria === "terminar") {
          ganadorPartido = posibleGanador;
          estadoPartido = "completado";
          motivoCierrePartido = "normal";
        } else if (politicaMayoria === "preguntar" && !yaEligioSeguirMayoria) {
          pendienteDecisionMayoriaSets = {
            ganadorSugerido: posibleGanador,
            setsGanadosA,
            setsGanadosB,
            mayoriaSets
          };
        }
      }

      if (estadoPartido === "en_curso") {
        numeroSetActual += 1;
        numeroGameEnSet = 1;
        gamesA = 0;
        gamesB = 0;
        setEnCurso = {
          numero: numeroSetActual,
          gamesA: 0,
          gamesB: 0,
          ganador: null,
          cierreManual: false,
          cerroPorTieBreak: false,
          motivoCierre: null,
          eventoCierreId: null,
          games: []
        };
        const proxReglas = obtenerReglasDeSet(p.reglasActuales, numeroSetActual);
        const usarSTB = Boolean(proxReglas.superTieBreak && proxReglas.superTieBreak.activo);
        iniciarNuevoGame(usarSTB, usarSTB);
      }
    }

    const reglasSet1 = obtenerReglasDeSet(p.reglasActuales, 1);
    iniciarNuevoGame(
      Boolean(reglasSet1.superTieBreak && reglasSet1.superTieBreak.activo),
      Boolean(reglasSet1.superTieBreak && reglasSet1.superTieBreak.activo)
    );

    for (const ev of eventos) {
      if (ev.tipoEvento === "punto") {
        const estadoEv = activosPorId.get(ev.id);
        if (!estadoEv || !estadoEv.activo) continue;

        const corr = correccionesPorEventoId.get(ev.id);
        const ganadorPunto =
          corr && corr.ganadorPareja ? corr.ganadorPareja : ev.ganadorPareja;
        const jugadorId =
          corr && "jugadorId" in corr ? corr.jugadorId : ev.jugadorId || null;
        const tipoJugada =
          corr && "tipoJugada" in corr ? corr.tipoJugada : ev.tipoJugada || null;
        const varianteCruda =
          corr && "variante" in corr ? corr.variante : ev.variante || null;
        const variante = normalizarVariante(tipoJugada, varianteCruda);

        if (estadoPartido !== "en_curso") {
          avisos.push({
            codigo: "PUNTO_TRAS_CIERRE_PARTIDO",
            mensaje:
              "Se registró un punto con el partido en estado '" + estadoPartido + "'.",
            eventoId: ev.id
          });
        }

        const setAntes = numeroSetActual;
        const gameAntes = numeroGameEnSet;
        const setsCerradosAntes = setsHistorial.length;
        const estadoPartidoAntes = estadoPartido;

        const reglasSet = obtenerReglasDeSet(p.reglasActuales, numeroSetActual);
        const esTB = gameEnCurso.esTieBreak;
        const esSTB = gameEnCurso.esSuperTieBreak;
        const tbCfg = esSTB ? reglasSet.superTieBreak : reglasSet.tieBreak;

        let sacadorId;
        if (esTB || esSTB) {
          puntosEnTB += 1;
          sacadorId = sacadorEnTieBreak(
            rotacionActual,
            indiceSacadorInicioTB,
            puntosEnTB,
            tbCfg
          );
        } else {
          sacadorId = gameEnCurso.sacadorInicialId;
        }

        const parejaSacadora = parejaDeJugador(p, sacadorId);
        const parejaRestadora = parejaSacadora ? parejaContraria(parejaSacadora) : null;
        const esSaque = parejaSacadora === ganadorPunto;

        const marcadorAntes = formatearMarcadorGame(
          ptsGameA,
          ptsGameB,
          reglasSet,
          esTB || esSTB,
          ptsGameA,
          ptsGameB
        );

        const ptsParaGanar =
          typeof reglasSet.puntosParaGanarGame === "number" &&
          reglasSet.puntosParaGanarGame >= 1
            ? Math.floor(reglasSet.puntosParaGanarGame)
            : 4;
        const umbralDeuce = Math.max(1, ptsParaGanar - 1);

        const puntoDeOro =
          !esTB &&
          !esSTB &&
          Boolean(reglasSet.puntoDeOro) &&
          ptsGameA >= umbralDeuce &&
          ptsGameB >= umbralDeuce &&
          ptsGameA === ptsGameB;

        const restadorEnGamePoint =
          !esTB &&
          !esSTB &&
          ((parejaRestadora === "pareja_A" &&
            ((ptsGameA >= ptsParaGanar - 1 && ptsGameA > ptsGameB) ||
              (reglasSet.puntoDeOro && ptsGameA >= umbralDeuce && ptsGameA === ptsGameB) ||
              (ptsGameA === ptsParaGanar - 1 && ptsGameB < ptsParaGanar - 1))) ||
            (parejaRestadora === "pareja_B" &&
              ((ptsGameB >= ptsParaGanar - 1 && ptsGameB > ptsGameA) ||
                (reglasSet.puntoDeOro && ptsGameB >= umbralDeuce && ptsGameB === ptsGameA) ||
                (ptsGameB === ptsParaGanar - 1 && ptsGameA < ptsParaGanar - 1))));

        const puntoDeBreak = Boolean(restadorEnGamePoint);

        const puntoDecisivo =
          Boolean(puntoDeOro) ||
          ((esTB || esSTB) &&
            Math.max(ptsGameA, ptsGameB) >= (tbCfg.puntosMeta || 7) - 1);

        const ptsAntesObj = { A: ptsGameA, B: ptsGameB };

        if (ganadorPunto === "pareja_A") {
          ptsGameA += 1;
        } else if (ganadorPunto === "pareja_B") {
          ptsGameB += 1;
        }

        const ganadorGame =
          esTB || esSTB
            ? determinarGanadorTieBreak(ptsGameA, ptsGameB, tbCfg)
            : determinarGanadorGameNormal(ptsGameA, ptsGameB, reglasSet);

        if (ganadorGame) {
          cerrarGame(ganadorGame, esTB || esSTB);
        }

        let marcadorDespues = formatearMarcadorGame(
          ptsGameA,
          ptsGameB,
          reglasSet,
          esTB || esSTB,
          ptsGameA,
          ptsGameB
        );

        let hitoCierre = null;
        if (ganadorGame) {
          if (estadoPartidoAntes === "en_curso" && estadoPartido !== "en_curso") {
            hitoCierre = "partido";
            marcadorDespues = "Partido";
          } else if (setsHistorial.length > setsCerradosAntes) {
            hitoCierre = "set";
            marcadorDespues = "Set";
          } else {
            hitoCierre = "game";
            marcadorDespues = "Game";
          }
        }

        const registroPunto = {
          eventoId: ev.id,
          numero: puntosCalculados.length + 1,
          set: setAntes,
          game: gameAntes,
          esTieBreak: esTB,
          esSuperTieBreak: esSTB,
          ganadorPareja: ganadorPunto,
          jugadorId,
          tipoJugada,
          variante,
          sacadorId,
          parejaSacadora,
          esSaque,
          marcadorAntes,
          marcadorDespues,
          hitoCierre,
          puntosGameAntes: ptsAntesObj,
          puntosGameDespues: { A: ptsGameA, B: ptsGameB },
          marcas: {
            break: puntoDeBreak,
            oro: puntoDeOro,
            decisivo: puntoDecisivo,
            corregido: Boolean(corr),
            detalleOriginal: corr
              ? {
                  ganadorPareja: ev.ganadorPareja,
                  jugadorId: ev.jugadorId || null,
                  tipoJugada: ev.tipoJugada || null,
                  variante: ev.variante || null
                }
              : null
          }
        };

        if (!ganadorGame && (esTB || esSTB) && tbCfg.cambioLadoCadaPuntos > 0) {
          const totalPtsTB = ptsGameA + ptsGameB;
          if (totalPtsTB > 0 && totalPtsTB % tbCfg.cambioLadoCadaPuntos === 0) {
            registroPunto.cambioDeLadoDespues = true;
          }
        }

        puntosCalculados.push(registroPunto);
        const setDestino = setsHistorial.find((s) => s.numero === setAntes);
        if (setDestino) {
          const gameDestino = (setDestino.games || []).find((g) => g.gameNumero === gameAntes);
          if (gameDestino) {
            gameDestino.puntos.push(registroPunto);
          }
        } else if (setEnCurso && setEnCurso.numero === setAntes) {
          if (gameEnCurso && gameEnCurso.setNumero === setAntes && gameEnCurso.gameNumero === gameAntes) {
            gameEnCurso.puntos.push(registroPunto);
          } else {
            const gPrev = (setEnCurso.games || []).find((g) => g.gameNumero === gameAntes);
            if (gPrev) gPrev.puntos.push(registroPunto);
          }
        }
      } else if (ev.tipoEvento === "decision_mayoria_sets") {
        const estadoEv = activosPorId.get(ev.id);
        if (!estadoEv || !estadoEv.activo) continue;
        pendienteDecisionMayoriaSets = null;
        if (ev.decision === "terminar") {
          const sA = setsHistorial.filter((s) => s.ganador === "pareja_A").length;
          const sB = setsHistorial.filter((s) => s.ganador === "pareja_B").length;
          ganadorPartido =
            ev.ganadorPartido !== undefined
              ? ev.ganadorPartido
              : sA > sB
              ? "pareja_A"
              : sB > sA
              ? "pareja_B"
              : null;
          estadoPartido = "completado";
          motivoCierrePartido = "normal";
        } else if (ev.decision === "seguir") {
          yaEligioSeguirMayoria = true;
        }
      } else if (ev.tipoEvento === "cierre_set") {
        const estadoEv = activosPorId.get(ev.id);
        if (!estadoEv || !estadoEv.activo) continue;

        let ganadorSet = ev.ganadorPareja;
        if (ganadorSet === undefined) {
          if (gamesA > gamesB) ganadorSet = "pareja_A";
          else if (gamesB > gamesA) ganadorSet = "pareja_B";
          else ganadorSet = null;
        }
        cerrarSetInterno(ganadorSet, true, ev.motivo || "cierre_manual", ev.id, false);
      } else if (ev.tipoEvento === "cierre_partido") {
        const estadoEv = activosPorId.get(ev.id);
        if (!estadoEv || !estadoEv.activo) continue;

        pendienteDecisionMayoriaSets = null;
        estadoPartido = ev.estadoPartido || "finalizado_anticipadamente";
        motivoCierrePartido = ev.motivo || "otro";
        observacionesCierre = ev.observaciones || "";
        if (ev.ganadorPartido !== undefined) {
          ganadorPartido = ev.ganadorPartido;
        } else {
          ganadorPartido = sugerirGanadorPorSetsYGames(
            setsHistorial,
            estadoPartido === "en_curso" ? gamesA : 0,
            estadoPartido === "en_curso" ? gamesB : 0
          );
        }

        const copiaSetCurso = clonar(setEnCurso);
        if (
          gameEnCurso.puntos.length > 0 &&
          !copiaSetCurso.games.some(
            (g) => g.gameNumero === gameEnCurso.gameNumero && g.setNumero === gameEnCurso.setNumero
          )
        ) {
          const gParcial = clonar(gameEnCurso);
          gParcial.incompleto = true;
          copiaSetCurso.games.push(gParcial);
        }

        if (
          (copiaSetCurso.games.length > 0 || gamesA > 0 || gamesB > 0) &&
          !setsHistorial.some((s) => s.numero === copiaSetCurso.numero)
        ) {
          setsHistorial.push(copiaSetCurso);
          setEmpujadoPorCierrePartido = copiaSetCurso.numero;
        }
      } else if (ev.tipoEvento === "reanudar_partido") {
        estadoPartido = "en_curso";
        motivoCierrePartido = null;
        ganadorPartido = null;

        if (setEmpujadoPorCierrePartido !== null) {
          const idx = setsHistorial.findIndex(
            (s) => s.numero === setEmpujadoPorCierrePartido && s.ganador === null
          );
          if (idx >= 0) {
            const recuperado = setsHistorial.splice(idx, 1)[0];
            numeroSetActual = recuperado.numero;
            gamesA = recuperado.gamesA || 0;
            gamesB = recuperado.gamesB || 0;
            const gamesCompletos = (recuperado.games || []).filter((g) => !g.incompleto);
            const gameParcial = (recuperado.games || []).find((g) => g.incompleto);
            numeroGameEnSet = gamesCompletos.length + 1;
            setEnCurso = {
              numero: recuperado.numero,
              gamesA,
              gamesB,
              ganador: null,
              cierreManual: false,
              cerroPorTieBreak: false,
              motivoCierre: null,
              eventoCierreId: null,
              games: gamesCompletos
            };
            if (gameParcial) {
              gameEnCurso = clonar(gameParcial);
              gameEnCurso.incompleto = false;
              const ult = gameEnCurso.puntos[gameEnCurso.puntos.length - 1];
              ptsGameA = ult ? ult.puntosGameDespues.A : 0;
              ptsGameB = ult ? ult.puntosGameDespues.B : 0;
            } else {
              // Conserva el tipo de game que tocaba (p. ej. tie-break sin puntos todavía).
              iniciarNuevoGame(gameEnCurso.esTieBreak, gameEnCurso.esSuperTieBreak);
            }
          }
          setEmpujadoPorCierrePartido = null;
        }
      }
    }

    const totalGamesA =
      setsHistorial.reduce((acc, s) => acc + s.gamesA, 0) +
      (estadoPartido === "en_curso" ? gamesA : 0);
    const totalGamesB =
      setsHistorial.reduce((acc, s) => acc + s.gamesB, 0) +
      (estadoPartido === "en_curso" ? gamesB : 0);
    const setsGanadosA = setsHistorial.filter((s) => s.ganador === "pareja_A").length;
    const setsGanadosB = setsHistorial.filter((s) => s.ganador === "pareja_B").length;

    const esTBActual = Boolean(
      estadoPartido === "en_curso" &&
        (gameEnCurso.esTieBreak || gameEnCurso.esSuperTieBreak)
    );
    const reglasActualesSet = obtenerReglasDeSet(p.reglasActuales, numeroSetActual);
    const configTBActual =
      gameEnCurso && gameEnCurso.esSuperTieBreak
        ? reglasActualesSet.superTieBreak
        : reglasActualesSet.tieBreak;

    const sacadorActualId = esTBActual
      ? sacadorEnTieBreak(
          rotacionActual,
          indiceSacadorInicioTB,
          puntosEnTB + 1,
          configTBActual
        )
      : rotacionActual[indiceRotacionGlobal % rotacionActual.length];
    const parejaSacadoraActual = parejaDeJugador(p, sacadorActualId);
    const parejaRestadoraActual = parejaSacadoraActual
      ? parejaContraria(parejaSacadoraActual)
      : null;

    const tocaCambioLadoEnGames =
      Boolean(reglasActualesSet.cambiosDeLadoEnGamesImpares) &&
      (gamesA + gamesB) % 2 === 1;

    const yaSeEligioGame2 = mapaCambiosSacador.has("1:2");
    const pendienteElegirSacadorGame2 =
      estadoPartido === "en_curso" &&
      numeroSetActual === 1 &&
      numeroGameEnSet === 2 &&
      gameEnCurso.puntos.length === 0 &&
      !yaSeEligioGame2;

    const yaSeEligioInicioSet = mapaCambiosSacador.has(numeroSetActual + ":1");
    const pendienteCambioSaqueNuevoSet =
      estadoPartido === "en_curso" &&
      numeroSetActual >= 2 &&
      numeroGameEnSet === 1 &&
      gameEnCurso.puntos.length === 0 &&
      !yaSeEligioInicioSet;

    const ptsIndivA =
      estadoPartido === "en_curso"
        ? puntosIndividualesPareja(
            ptsGameA,
            ptsGameB,
            reglasActualesSet,
            esTBActual,
            "pareja_A"
          )
        : "-";
    const ptsIndivB =
      estadoPartido === "en_curso"
        ? puntosIndividualesPareja(
            ptsGameB,
            ptsGameA,
            reglasActualesSet,
            esTBActual,
            "pareja_B"
          )
        : "-";

    p.estado = estadoPartido;
    p.motivoCierre = motivoCierrePartido;
    p.observacionesCierre = observacionesCierre;
    p.ganador = ganadorPartido;
    p.rotacionSaqueActual = rotacionActual.slice();
    p.pendienteDecisionMayoriaSets = pendienteDecisionMayoriaSets;
    p.pendienteElegirSacadorGame2 = pendienteElegirSacadorGame2;
    p.pendienteCambioSaqueNuevoSet = pendienteCambioSaqueNuevoSet;
    p.ganadorSugeridoActual = sugerirGanadorPorSetsYGames(
      setsHistorial,
      estadoPartido === "en_curso" ? gamesA : 0,
      estadoPartido === "en_curso" ? gamesB : 0
    );

    const cuentaPorDefecto = cuentaPorDefectoParaEstado(estadoPartido);
    p.cuentaParaVictoriasEfectiva =
      typeof p.cuentaParaVictoriasManual === "boolean"
        ? p.cuentaParaVictoriasManual
        : cuentaPorDefecto;

    p.marcador = {
      setActual: numeroSetActual,
      gameActual: numeroGameEnSet,
      setsA: setsGanadosA,
      setsB: setsGanadosB,
      gamesA: estadoPartido === "en_curso" ? gamesA : 0,
      gamesB: estadoPartido === "en_curso" ? gamesB : 0,
      puntosGameA: estadoPartido === "en_curso" ? ptsGameA : 0,
      puntosGameB: estadoPartido === "en_curso" ? ptsGameB : 0,
      puntosIndividualesA: ptsIndivA,
      puntosIndividualesB: ptsIndivB,
      esTieBreakActual: esTBActual,
      marcadorGameTexto:
        estadoPartido === "en_curso"
          ? formatearMarcadorGame(
              ptsGameA,
              ptsGameB,
              reglasActualesSet,
              esTBActual,
              ptsGameA,
              ptsGameB
            )
          : "",
      sacadorId: sacadorActualId,
      parejaSacadora: parejaSacadoraActual,
      parejaRestadora: parejaRestadoraActual,
      cambioDeLadoSugerido: tocaCambioLadoEnGames,
      totalGamesA,
      totalGamesB
    };
    p.sets = setsHistorial;
    p.setEnCurso = estadoPartido === "en_curso" ? setEnCurso : null;
    p.gameEnCurso = estadoPartido === "en_curso" ? gameEnCurso : null;
    p.puntosCalculados = puntosCalculados;
    p.avisos = avisos;

    return p;
  }

  function registrarPunto(partido, datosPunto) {
    const p = clonar(partido);
    const info = datosPunto || {};
    if (info.tipoJugada && !TIPOS_PUNTO.includes(info.tipoJugada)) {
      p.avisos = p.avisos || [];
      p.avisos.push({
        codigo: "TIPO_JUGADA_NO_ESTANDAR",
        mensaje: "Tipo de jugada fuera de lista estándar: " + info.tipoJugada
      });
    }
    const tipo = info.tipoJugada || null;
    const variante = normalizarVariante(tipo, info.variante || null);

    p.eventos.push({
      id: crearId("ev_pt"),
      tipoEvento: "punto",
      timestamp: new Date().toISOString(),
      ganadorPareja: info.ganadorPareja,
      jugadorId: info.jugadorId || null,
      tipoJugada: tipo,
      variante
    });
    return reproducirPartido(p);
  }

  function registrarDecisionMayoriaSets(partido, opciones) {
    const p = clonar(partido);
    const opt = opciones || {};
    const decision = opt.decision === "seguir" ? "seguir" : "terminar";
    p.eventos.push({
      id: crearId("ev_may"),
      tipoEvento: "decision_mayoria_sets",
      timestamp: new Date().toISOString(),
      decision,
      ganadorPartido: opt.ganadorPartido
    });
    return reproducirPartido(p);
  }

  function cambiarSacador(partido, opciones) {
    const p = reproducirPartido(partido);
    const opt = opciones || {};
    const setNumero =
      typeof opt.setNumero === "number" && opt.setNumero >= 1
        ? opt.setNumero
        : p.marcador.setActual;
    const gameNumero =
      typeof opt.gameNumero === "number" && opt.gameNumero >= 1
        ? opt.gameNumero
        : p.marcador.gameActual;

    let orden =
      Array.isArray(opt.ordenSaque) && opt.ordenSaque.length === 4
        ? opt.ordenSaque.slice()
        : null;

    if (!orden && opt.sacadorId) {
      const base = p.rotacionSaqueActual || p.rotacionSaque;
      const idx = base.indexOf(opt.sacadorId);
      if (idx >= 0) {
        orden = base.slice(idx).concat(base.slice(0, idx));
      }
    }

    if (!orden || orden.length !== 4) {
      return p;
    }

    p.eventos.push({
      id: crearId("ev_saq"),
      tipoEvento: "cambiar_sacador",
      timestamp: new Date().toISOString(),
      setNumero,
      gameNumero,
      ordenSaque: orden
    });
    return reproducirPartido(p);
  }

  function actualizarPuntosTieBreakEnVivo(partido, opciones) {
    const p = reproducirPartido(partido);
    const opt = opciones || {};
    const setActualNum = p.marcador.setActual;
    const gameActual = p.gameEnCurso;

    const nuevoTB =
      typeof opt.puntosMetaTB === "number" && opt.puntosMetaTB >= 1
        ? Math.floor(opt.puntosMetaTB)
        : null;
    const nuevoSTB =
      typeof opt.puntosMetaSTB === "number" && opt.puntosMetaSTB >= 1
        ? Math.floor(opt.puntosMetaSTB)
        : null;

    if (gameActual && (gameActual.esTieBreak || gameActual.esSuperTieBreak)) {
      const maxPtsActual = Math.max(p.marcador.puntosGameA, p.marcador.puntosGameB);
      const metaObjetivo = gameActual.esSuperTieBreak ? nuevoSTB : nuevoTB;
      if (metaObjetivo !== null && maxPtsActual >= metaObjetivo) {
        return {
          ok: false,
          motivo:
            "El tie-break ya está en juego y el marcador actual (" +
            p.marcador.puntosGameA +
            "-" +
            p.marcador.puntosGameB +
            ") ya alcanzó o superó " +
            metaObjetivo +
            " puntos. Para no desordenar los puntos ya jugados, usá 'Cerrar set' manual.",
          partido: p
        };
      }
    }

    const anterior = clonar(p.reglasActuales);
    const actualizadas = clonar(p.reglasActuales);
    const totalSetsConfig = Math.max(actualizadas.cantidadSets, setActualNum);

    while (actualizadas.sets.length < totalSetsConfig) {
      actualizadas.sets.push(clonar(actualizadas.setPorDefecto));
    }

    const hastaSet = opt.aplicarProximosSets ? totalSetsConfig : setActualNum;

    for (let s = setActualNum; s <= hastaSet; s++) {
      const idx = s - 1;
      if (nuevoTB !== null) {
        actualizadas.sets[idx].tieBreak.puntosMeta = nuevoTB;
      }
      if (nuevoSTB !== null) {
        actualizadas.sets[idx].superTieBreak.puntosMeta = nuevoSTB;
      }
    }

    if (opt.aplicarProximosSets) {
      if (nuevoTB !== null) actualizadas.setPorDefecto.tieBreak.puntosMeta = nuevoTB;
      if (nuevoSTB !== null) actualizadas.setPorDefecto.superTieBreak.puntosMeta = nuevoSTB;
    }

    p.cambiosReglas.push({
      id: crearId("ev_reg"),
      timestamp: new Date().toISOString(),
      numeroSet: setActualNum,
      aplicarProximosSets: Boolean(opt.aplicarProximosSets),
      reglasAnteriores: anterior,
      reglasNuevas: clonar(actualizadas)
    });
    p.reglasActuales = actualizadas;

    return {
      ok: true,
      motivo: null,
      partido: reproducirPartido(p)
    };
  }

  function cerrarSetManual(partido, opciones) {
    const p = clonar(partido);
    const opt = opciones || {};
    p.eventos.push({
      id: crearId("ev_cset"),
      tipoEvento: "cierre_set",
      timestamp: new Date().toISOString(),
      ganadorPareja: opt.ganadorPareja,
      motivo: opt.motivo || "cierre_manual"
    });
    return reproducirPartido(p);
  }

  function revertirCierreSet(partido, eventoCierreId) {
    const p = clonar(partido);
    p.eventos.push({
      id: crearId("ev_revset"),
      tipoEvento: "revertir_cierre_set",
      timestamp: new Date().toISOString(),
      objetivoEventoId: eventoCierreId
    });
    return reproducirPartido(p);
  }

  function finalizarPartido(partido, opciones) {
    const p = clonar(partido);
    const opt = opciones || {};
    const estadoFinal =
      opt.estadoPartido && ESTADOS_PARTIDO.includes(opt.estadoPartido)
        ? opt.estadoPartido
        : "finalizado_anticipadamente";
    const motivoFinal =
      opt.motivo && MOTIVOS_CIERRE_PARTIDO.includes(opt.motivo)
        ? opt.motivo
        : "otro";

    p.eventos.push({
      id: crearId("ev_cpar"),
      tipoEvento: "cierre_partido",
      timestamp: new Date().toISOString(),
      estadoPartido: estadoFinal,
      motivo: motivoFinal,
      ganadorPartido: opt.ganadorPartido,
      observaciones: opt.observaciones || ""
    });
    return reproducirPartido(p);
  }

  function reanudarPartido(partido) {
    const p = clonar(partido);
    p.eventos.push({
      id: crearId("ev_rean"),
      tipoEvento: "reanudar_partido",
      timestamp: new Date().toISOString()
    });
    return reproducirPartido(p);
  }

  function simularCorreccionPunto(partido, eventoPuntoId, cambios) {
    const actual = reproducirPartido(partido);
    const candidato = corregirPunto(actual, eventoPuntoId, cambios);

    const ptsActuales = actual.puntosCalculados;
    const ptsCandidatos = candidato.puntosCalculados;

    const ptPrevActual = ptsActuales.find((x) => x.eventoId === eventoPuntoId);
    const ptPrevNuevo = ptsCandidatos.find((x) => x.eventoId === eventoPuntoId);

    const cambiosMarcador = [];
    const setsPrev = actual.sets
      .map((s) => `${s.numero}:${s.gamesA}-${s.gamesB}:${s.ganador || "-"}`)
      .join("|");
    const setsNuevos = candidato.sets
      .map((s) => `${s.numero}:${s.gamesA}-${s.gamesB}:${s.ganador || "-"}`)
      .join("|");
    if (setsPrev !== setsNuevos) {
      cambiosMarcador.push("Cambia el resultado o ganador de algún set.");
    }

    const ganaSetAntes = actual.sets.find((s) => ptPrevActual && s.numero === ptPrevActual.set);
    const ganaSetDespues = candidato.sets.find(
      (s) => ptPrevNuevo && s.numero === ptPrevNuevo.set
    );
    if (
      (ganaSetAntes && ganaSetAntes.ganador) !==
      (ganaSetDespues && ganaSetDespues.ganador)
    ) {
      cambiosMarcador.push(
        "Cambia quién gana el set " + (ptPrevActual ? ptPrevActual.set : "") + "."
      );
    }

    const posActual = ptsActuales.findIndex((x) => x.eventoId === eventoPuntoId);
    const posterioresActuales = posActual >= 0 ? ptsActuales.slice(posActual + 1) : [];
    const posterioresNuevos = posActual >= 0 ? ptsCandidatos.slice(posActual + 1) : [];

    const gameTerminoAntes =
      Boolean(ptPrevActual) &&
      Boolean(ptPrevNuevo) &&
      (ptPrevNuevo.set !== ptPrevActual.set ||
        ptPrevNuevo.game !== ptPrevActual.game ||
        ptPrevNuevo.hitoCierre !== ptPrevActual.hitoCierre);

    if (gameTerminoAntes) {
      cambiosMarcador.push("Cambia en qué punto se cierra el game/set.");
    }

    let puntosPosterioresAfectados = 0;
    const maxLen = Math.max(posterioresActuales.length, posterioresNuevos.length);
    for (let i = 0; i < maxLen; i++) {
      const a = posterioresActuales[i];
      const b = posterioresNuevos[i];
      if (
        !a ||
        !b ||
        a.set !== b.set ||
        a.game !== b.game ||
        a.marcadorDespues !== b.marcadorDespues
      ) {
        puntosPosterioresAfectados += 1;
      }
    }

    if (puntosPosterioresAfectados > 0) {
      cambiosMarcador.push(
        "Hay " +
          puntosPosterioresAfectados +
          " punto(s) posterior(es) cuyo contexto de game/set o marcador cambia."
      );
    }

    return {
      cambiosMarcador,
      puntosPosterioresAfectados,
      hayImpactoPosterior: puntosPosterioresAfectados > 0,
      candidato
    };
  }

  function corregirPunto(partido, eventoPuntoId, cambios) {
    const p = clonar(partido);
    const original = p.eventos.find(
      (e) => e.id === eventoPuntoId && e.tipoEvento === "punto"
    );
    const c = cambios || {};

    const nuevoTipo =
      c.tipoJugada !== undefined
        ? c.tipoJugada
        : original
        ? original.tipoJugada || null
        : null;

    const varianteCruda =
      c.variante !== undefined
        ? c.variante
        : original
        ? original.variante || null
        : null;

    const nuevaVariante = normalizarVariante(nuevoTipo, varianteCruda);

    p.eventos.push({
      id: crearId("ev_corr"),
      tipoEvento: "corregir_punto",
      timestamp: new Date().toISOString(),
      objetivoEventoId: eventoPuntoId,
      valorAnterior: original
        ? {
            ganadorPareja: original.ganadorPareja,
            jugadorId: original.jugadorId || null,
            tipoJugada: original.tipoJugada || null,
            variante: original.variante || null
          }
        : null,
      ganadorPareja:
        c.ganadorPareja !== undefined
          ? c.ganadorPareja
          : original
          ? original.ganadorPareja
          : null,
      jugadorId:
        c.jugadorId !== undefined
          ? c.jugadorId
          : original
          ? original.jugadorId || null
          : null,
      tipoJugada: nuevoTipo,
      variante: nuevaVariante
    });

    const recalculado = reproducirPartido(p);
    recalculado.avisos.push({
      codigo: "PUNTO_CORREGIDO_RECALCULADO",
      mensaje:
        "Se registró la corrección del punto y se recalcularon los marcadores posteriores sin borrar el dato original.",
      objetivoEventoId: eventoPuntoId
    });
    return recalculado;
  }

  function actualizarCuentaVictorias(partido, cuentaParaVictorias) {
    const p = clonar(partido);
    p.cuentaParaVictoriasManual =
      typeof cuentaParaVictorias === "boolean" ? cuentaParaVictorias : null;
    return reproducirPartido(p);
  }

  function renombrarJugadorEnPartido(partido, jugadorId, nuevoNombre) {
    const p = clonar(partido);
    const nombreLimpio = String(nuevoNombre || "").trim();
    if (!nombreLimpio) return reproducirPartido(p);

    const jug = p.jugadores.find((j) => j.id === jugadorId);
    if (jug) {
      jug.nombre = nombreLimpio;
    }

    for (const par of p.parejas) {
      if (Array.isArray(par.jugadoresIds) && par.jugadoresIds.includes(jugadorId)) {
        const nom1 =
          (p.jugadores.find((x) => x.id === par.jugadoresIds[0]) || {}).nombre ||
          "Jugador 1";
        const nom2 =
          (p.jugadores.find((x) => x.id === par.jugadoresIds[1]) || {}).nombre ||
          "Jugador 2";
        par.nombre = nom1 + " / " + nom2;
      }
    }

    return reproducirPartido(p);
  }

  function deshacerUltimoEvento(partido) {
    const p = clonar(partido);
    for (let i = p.eventos.length - 1; i >= 0; i--) {
      const ev = p.eventos[i];
      if (esEventoReversible(ev.tipoEvento)) {
        const ultimoControl = ultimoEstadoControlObjetivo(p.eventos, ev.id);
        if (ultimoControl !== "deshacer") {
          p.eventos.push({
            id: crearId("ev_undo"),
            tipoEvento: "deshacer",
            timestamp: new Date().toISOString(),
            objetivoEventoId: ev.id,
            tipoOriginal: ev.tipoEvento
          });
          return reproducirPartido(p);
        }
      }
    }
    return reproducirPartido(p);
  }

  function puedeRehacer(partido) {
    const eventos = Array.isArray(partido && partido.eventos) ? partido.eventos : [];
    for (let i = eventos.length - 1; i >= 0; i--) {
      const ev = eventos[i];
      if (ev.tipoEvento === "deshacer" && ev.objetivoEventoId) {
        const ultimoControl = ultimoEstadoControlObjetivo(eventos, ev.objetivoEventoId);
        if (ultimoControl === "deshacer") {
          return true;
        }
      } else if (esEventoReversible(ev.tipoEvento)) {
        return false;
      }
    }
    return false;
  }

  function rehacerEvento(partido) {
    const p = clonar(partido);
    if (!puedeRehacer(p)) {
      return reproducirPartido(p);
    }
    for (let i = p.eventos.length - 1; i >= 0; i--) {
      const ev = p.eventos[i];
      if (ev.tipoEvento === "deshacer" && ev.objetivoEventoId) {
        const ultimoControl = ultimoEstadoControlObjetivo(p.eventos, ev.objetivoEventoId);
        if (ultimoControl === "deshacer") {
          p.eventos.push({
            id: crearId("ev_redo"),
            tipoEvento: "rehacer",
            timestamp: new Date().toISOString(),
            objetivoEventoId: ev.objetivoEventoId
          });
          return reproducirPartido(p);
        }
      }
    }
    return reproducirPartido(p);
  }

  function actualizarReglasEnCurso(partido, nuevasReglas) {
    const p = clonar(partido);
    const anterior = clonar(p.reglasActuales);
    const normalizadas = normalizarReglasPartido(nuevasReglas);
    p.cambiosReglas.push({
      id: crearId("ev_reg"),
      timestamp: new Date().toISOString(),
      reglasAnteriores: anterior,
      reglasNuevas: clonar(normalizadas)
    });
    p.reglasActuales = normalizadas;
    return reproducirPartido(p);
  }

  function calcularResumenWinnersPorJugador(partido) {
    const p = reproducirPartido(partido);
    const res = {};
    for (const j of p.jugadores) {
      res[j.id] = {
        jugadorId: j.id,
        nombre: j.nombre,
        winnersTotales: 0,
        porTres: 0,
        porCuatro: 0,
        erroresNoForzados: 0,
        erroresForzados: 0,
        puntosClasificados: 0
      };
    }
    for (const pt of p.puntosCalculados) {
      if (pt.jugadorId && res[pt.jugadorId]) {
        if (pt.tipoJugada) res[pt.jugadorId].puntosClasificados += 1;
        if (pt.tipoJugada === "winner") {
          res[pt.jugadorId].winnersTotales += 1;
          if (pt.variante === "por_tres") res[pt.jugadorId].porTres += 1;
          if (pt.variante === "por_cuatro") res[pt.jugadorId].porCuatro += 1;
        } else if (pt.tipoJugada === "error_no_forzado") {
          res[pt.jugadorId].erroresNoForzados += 1;
        } else if (pt.tipoJugada === "error_forzado") {
          res[pt.jugadorId].erroresForzados += 1;
        }
      }
    }
    return res;
  }

  // Fecha y hora en el huso del dispositivo ("AAAA-MM-DDTHH:MM").
  // Los partidos se guardan en UTC: cortar el texto corre de día los partidos nocturnos.
  function fechaHoraLocal(valor) {
    const texto = String(valor || "");
    if (!/(Z|[+-]\d{2}:?\d{2})$/.test(texto)) return texto.slice(0, 16);
    const d = new Date(texto);
    if (isNaN(d.getTime())) return texto.slice(0, 16);
    const dos = (n) => String(n).padStart(2, "0");
    return (
      d.getFullYear() + "-" + dos(d.getMonth() + 1) + "-" + dos(d.getDate()) +
      "T" + dos(d.getHours()) + ":" + dos(d.getMinutes())
    );
  }

  function filtrarPartidosHistorial(partidos, filtros) {
    const f = filtros || {};
    const texto = (f.jugador || "").trim().toLowerCase();
    const estado = f.estado || "todos";
    const fechaDesde = f.fechaDesde || "";
    const fechaHasta = f.fechaHasta || "";

    return (partidos || [])
      .filter((p) => !p.enPapelera)
      .filter((p) => {
        if (estado && estado !== "todos" && p.estado !== estado) return false;
        if (texto) {
          const coincideJugador = (p.jugadores || []).some((j) =>
            String(j.nombre || "").toLowerCase().includes(texto)
          );
          const coincidePareja = (p.parejas || []).some((par) =>
            String(par.nombre || "").toLowerCase().includes(texto)
          );
          if (!coincideJugador && !coincidePareja) return false;
        }
        if (fechaDesde || fechaHasta) {
          const fechaStr = fechaHoraLocal(p.fechaHora).slice(0, 10);
          if (fechaDesde && fechaStr < fechaDesde) return false;
          if (fechaHasta && fechaStr > fechaHasta) return false;
        }
        return true;
      });
  }

  function exportarPartidoJSON(partido) {
    const p = reproducirPartido(partido);
    const payload = {
      esquemaVersion: "1.2.1-fase3",
      exportadoEn: new Date().toISOString(),
      partido: p,
      diccionarioCampos: {
        eventos:
          "Lista cronológica única de puntos, cierres manuales, correcciones, cambios de sacador, decisiones de sets, reanudaciones y deshacer/rehacer.",
        puntosCalculados:
          "Secuencia de puntos activos con marcadorAntes, marcadorDespues (o Game/Set/Partido al cerrar), tipoJugada, variante (por_tres, por_cuatro o null), saque y marcas.",
        marcas:
          "break (punto de break), oro (punto de oro), decisivo (punto clave/tie-break), corregido (si tuvo corrección)."
      }
    };
    return JSON.stringify(payload, null, 2);
  }

  function importarPartidoJSON(jsonTexto) {
    const parsed = JSON.parse(jsonTexto);
    const rawPartido = parsed && parsed.partido ? parsed.partido : parsed;
    return reproducirPartido(rawPartido);
  }

  function exportarPuntosCSV(partido) {
    const p = reproducirPartido(partido);
    const filas = [
      [
        "partido_id",
        "numero_punto",
        "set",
        "game",
        "es_tie_break",
        "marcador_antes",
        "marcador_despues",
        "ganador_pareja",
        "jugador_id",
        "tipo_jugada",
        "variante",
        "sacador_id",
        "es_saque",
        "break",
        "oro",
        "decisivo",
        "corregido"
      ].join(";")
    ];

    for (const pt of p.puntosCalculados) {
      filas.push(
        [
          p.id,
          pt.numero,
          pt.set,
          pt.game,
          pt.esTieBreak ? "si" : "no",
          pt.marcadorAntes,
          pt.marcadorDespues,
          pt.ganadorPareja,
          pt.jugadorId || "",
          pt.tipoJugada || "",
          pt.variante || "",
          pt.sacadorId || "",
          pt.esSaque ? "si" : "no",
          pt.marcas.break ? "si" : "no",
          pt.marcas.oro ? "si" : "no",
          pt.marcas.decisivo ? "si" : "no",
          pt.marcas.corregido ? "si" : "no"
        ].join(";")
      );
    }

    return filas.join("\n");
  }

  const MotorPadel = {
    TIPOS_PUNTO,
    VARIANTES_WINNER,
    ESTADOS_PARTIDO,
    MOTIVOS_CIERRE_PARTIDO,
    normalizarClaveJugador,
    idPermanenteParaNombre,
    resolverJugadorUnico,
    cuentaPorDefectoParaEstado,
    reglasPorDefectoSet,
    reglasOficiales,
    normalizarReglasPartido,
    obtenerReglasDeSet,
    formatearMarcadorGame,
    puntosIndividualesPareja,
    crearPartido,
    reproducirPartido,
    registrarPunto,
    registrarDecisionMayoriaSets,
    cambiarSacador,
    actualizarPuntosTieBreakEnVivo,
    cerrarSetManual,
    revertirCierreSet,
    finalizarPartido,
    reanudarPartido,
    simularCorreccionPunto,
    corregirPunto,
    actualizarCuentaVictorias,
    renombrarJugadorEnPartido,
    deshacerUltimoEvento,
    rehacerEvento,
    puedeRehacer,
    actualizarReglasEnCurso,
    calcularResumenWinnersPorJugador,
    filtrarPartidosHistorial,
    fechaHoraLocal,
    exportarPartidoJSON,
    importarPartidoJSON,
    exportarPuntosCSV
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = MotorPadel;
  } else {
    global.MotorPadel = MotorPadel;
  }
})(typeof window !== "undefined" ? window : globalThis);