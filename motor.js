(function (global) {
  "use strict";

  const TIPOS_PUNTO = ["winner", "error_no_forzado", "error_forzado", "otro"];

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

    const esUltimoSet =
      typeof reglasPartido.cantidadSets === "number" &&
      reglasPartido.cantidadSets > 0 &&
      numeroSet === reglasPartido.cantidadSets;

    if (esUltimoSet && reglasPartido.usarSuperTieBreakUltimoSet) {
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

    const setPorDefecto = fusionarReglasSet(base.setPorDefecto, src.setPorDefecto);
    const sets = [];
    for (let i = 1; i <= cantidadSets; i++) {
      const custom = Array.isArray(src.sets) ? src.sets[i - 1] : null;
      sets.push(fusionarReglasSet(setPorDefecto, custom));
    }

    return {
      nombrePlantilla: src.nombrePlantilla || "Personalizada",
      cantidadSets,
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
      id: j.id || "jug_" + (idx + 1) + "_" + crearId("p"),
      nombre: j.nombre || "Jugador " + (idx + 1)
    }));

    while (jugadores.length < 4) {
      const n = jugadores.length + 1;
      jugadores.push({ id: "jug_" + n + "_" + crearId("p"), nombre: "Jugador " + n });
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
      cuentaParaEstadisticas:
        typeof cfg.cuentaParaEstadisticas === "boolean"
          ? cfg.cuentaParaEstadisticas
          : true,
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

  function calcularMapaEventosActivos(eventos) {
    const activosPorId = new Map();
    const correccionesPorEventoId = new Map();
    const ultimoControlPorObjetivo = new Map();

    for (let i = 0; i < eventos.length; i++) {
      const ev = eventos[i];
      if (
        ev.tipoEvento === "punto" ||
        ev.tipoEvento === "cierre_set" ||
        ev.tipoEvento === "cierre_partido"
      ) {
        activosPorId.set(ev.id, {
          evento: ev,
          activo: true,
          revertido: false
        });
      } else if (ev.tipoEvento === "deshacer" && ev.objetivoEventoId) {
        ultimoControlPorObjetivo.set(ev.objetivoEventoId, { tipo: "deshacer", idx: i });
      } else if (ev.tipoEvento === "rehacer" && ev.objetivoEventoId) {
        ultimoControlPorObjetivo.set(ev.objetivoEventoId, { tipo: "rehacer", idx: i });
      } else if (ev.tipoEvento === "corregir_punto" && ev.objetivoEventoId) {
        correccionesPorEventoId.set(ev.objetivoEventoId, ev);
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

    return { activosPorId, correccionesPorEventoId };
  }

  function reproducirPartido(partidoEntrada) {
    const p = clonar(partidoEntrada);
    const eventos = Array.isArray(p.eventos) ? p.eventos : [];
    const { activosPorId, correccionesPorEventoId } = calcularMapaEventosActivos(eventos);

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
      sacadorInicialId: p.rotacionSaque[indiceRotacionGlobal % p.rotacionSaque.length],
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

    function iniciarNuevoGame(esTB, esSTB) {
      const sacadorId = p.rotacionSaque[indiceRotacionGlobal % p.rotacionSaque.length];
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
        indiceSacadorInicioTB = indiceRotacionGlobal % p.rotacionSaque.length;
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

      if (!esManual && (setsGanadosA >= mayoriaSets || setsGanadosB >= mayoriaSets)) {
        ganadorPartido = setsGanadosA >= mayoriaSets ? "pareja_A" : "pareja_B";
        estadoPartido = "completado";
        motivoCierrePartido = "normal";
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
    if (reglasSet1.superTieBreak && reglasSet1.superTieBreak.activo) {
      iniciarNuevoGame(true, true);
    }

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

        if (estadoPartido !== "en_curso") {
          avisos.push({
            codigo: "PUNTO_TRAS_CIERRE_PARTIDO",
            mensaje:
              "Se registró un punto con el partido en estado '" + estadoPartido + "'.",
            eventoId: ev.id
          });
        }

        const reglasSet = obtenerReglasDeSet(p.reglasActuales, numeroSetActual);
        const esTB = gameEnCurso.esTieBreak;
        const esSTB = gameEnCurso.esSuperTieBreak;
        const tbCfg = esSTB ? reglasSet.superTieBreak : reglasSet.tieBreak;

        let sacadorId;
        if (esTB || esSTB) {
          puntosEnTB += 1;
          sacadorId = sacadorEnTieBreak(
            p.rotacionSaque,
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

        const marcadorDespues = formatearMarcadorGame(
          ptsGameA,
          ptsGameB,
          reglasSet,
          esTB || esSTB,
          ptsGameA,
          ptsGameB
        );

        const registroPunto = {
          eventoId: ev.id,
          numero: puntosCalculados.length + 1,
          set: numeroSetActual,
          game: numeroGameEnSet,
          esTieBreak: esTB,
          esSuperTieBreak: esSTB,
          ganadorPareja: ganadorPunto,
          jugadorId,
          tipoJugada,
          sacadorId,
          parejaSacadora,
          esSaque,
          marcadorAntes,
          marcadorDespues,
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
                  tipoJugada: ev.tipoJugada || null
                }
              : null
          }
        };

        puntosCalculados.push(registroPunto);
        gameEnCurso.puntos.push(registroPunto);

        const ganadorGame =
          esTB || esSTB
            ? determinarGanadorTieBreak(ptsGameA, ptsGameB, tbCfg)
            : determinarGanadorGameNormal(ptsGameA, ptsGameB, reglasSet);

        if (ganadorGame) {
          cerrarGame(ganadorGame, esTB || esSTB);
        } else if ((esTB || esSTB) && tbCfg.cambioLadoCadaPuntos > 0) {
          const totalPtsTB = ptsGameA + ptsGameB;
          if (totalPtsTB > 0 && totalPtsTB % tbCfg.cambioLadoCadaPuntos === 0) {
            registroPunto.cambioDeLadoDespues = true;
          }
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

        estadoPartido = ev.estadoPartido || "finalizado_anticipadamente";
        motivoCierrePartido = ev.motivo || "otro";
        observacionesCierre = ev.observaciones || "";
        if (ev.ganadorPartido !== undefined) {
          ganadorPartido = ev.ganadorPartido;
        } else {
          const sA = setsHistorial.filter((s) => s.ganador === "pareja_A").length;
          const sB = setsHistorial.filter((s) => s.ganador === "pareja_B").length;
          if (sA > sB) ganadorPartido = "pareja_A";
          else if (sB > sA) ganadorPartido = "pareja_B";
          else ganadorPartido = null;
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
              iniciarNuevoGame(false, false);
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

    const sacadorActualId = p.rotacionSaque[indiceRotacionGlobal % p.rotacionSaque.length];
    const parejaSacadoraActual = parejaDeJugador(p, sacadorActualId);
    const parejaRestadoraActual = parejaSacadoraActual
      ? parejaContraria(parejaSacadoraActual)
      : null;

    const reglasActualesSet = obtenerReglasDeSet(p.reglasActuales, numeroSetActual);
    const tocaCambioLadoEnGames =
      Boolean(reglasActualesSet.cambiosDeLadoEnGamesImpares) &&
      (gamesA + gamesB) % 2 === 1;

    p.estado = estadoPartido;
    p.motivoCierre = motivoCierrePartido;
    p.observacionesCierre = observacionesCierre;
    p.ganador = ganadorPartido;
    p.marcador = {
      setActual: numeroSetActual,
      gameActual: numeroGameEnSet,
      setsA: setsGanadosA,
      setsB: setsGanadosB,
      gamesA: estadoPartido === "en_curso" ? gamesA : 0,
      gamesB: estadoPartido === "en_curso" ? gamesB : 0,
      puntosGameA: estadoPartido === "en_curso" ? ptsGameA : 0,
      puntosGameB: estadoPartido === "en_curso" ? ptsGameB : 0,
      marcadorGameTexto:
        estadoPartido === "en_curso"
          ? formatearMarcadorGame(
              ptsGameA,
              ptsGameB,
              reglasActualesSet,
              gameEnCurso.esTieBreak || gameEnCurso.esSuperTieBreak,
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
    p.eventos.push({
      id: crearId("ev_pt"),
      tipoEvento: "punto",
      timestamp: new Date().toISOString(),
      ganadorPareja: info.ganadorPareja,
      jugadorId: info.jugadorId || null,
      tipoJugada: info.tipoJugada || null
    });
    return reproducirPartido(p);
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

  function corregirPunto(partido, eventoPuntoId, cambios) {
    const p = clonar(partido);
    const original = p.eventos.find(
      (e) => e.id === eventoPuntoId && e.tipoEvento === "punto"
    );
    const c = cambios || {};

    p.eventos.push({
      id: crearId("ev_corr"),
      tipoEvento: "corregir_punto",
      timestamp: new Date().toISOString(),
      objetivoEventoId: eventoPuntoId,
      valorAnterior: original
        ? {
            ganadorPareja: original.ganadorPareja,
            jugadorId: original.jugadorId || null,
            tipoJugada: original.tipoJugada || null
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
      tipoJugada:
        c.tipoJugada !== undefined
          ? c.tipoJugada
          : original
          ? original.tipoJugada || null
          : null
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

  function esEventoReversible(tipoEvento) {
    return (
      tipoEvento === "punto" ||
      tipoEvento === "cierre_set" ||
      tipoEvento === "cierre_partido"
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

  function exportarPartidoJSON(partido) {
    const p = reproducirPartido(partido);
    const payload = {
      esquemaVersion: "1.0.2-fase1",
      exportadoEn: new Date().toISOString(),
      partido: p,
      diccionarioCampos: {
        eventos: "Lista cronológica única de puntos, cierres manuales, correcciones, reanudaciones y deshacer/rehacer.",
        puntosCalculados: "Secuencia de puntos activos con marcadorAntes, marcadorDespues, saque y marcas.",
        marcas: "break (punto de break), oro (punto de oro), decisivo (punto clave/tie-break), corregido (si tuvo corrección)."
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
    ESTADOS_PARTIDO,
    MOTIVOS_CIERRE_PARTIDO,
    reglasPorDefectoSet,
    reglasOficiales,
    normalizarReglasPartido,
    obtenerReglasDeSet,
    formatearMarcadorGame,
    crearPartido,
    reproducirPartido,
    registrarPunto,
    cerrarSetManual,
    revertirCierreSet,
    finalizarPartido,
    reanudarPartido,
    corregirPunto,
    deshacerUltimoEvento,
    rehacerEvento,
    puedeRehacer,
    actualizarReglasEnCurso,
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