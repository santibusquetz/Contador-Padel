(function (global) {
  "use strict";

  // Estadísticas de pádel. Todo se calcula a partir de los partidos ya reproducidos
  // por motor.js (puntosCalculados, sets, parejas). Nunca se guarda un número "final".

  const FORMULAS = [
    {
      nombre: "Qué partidos se incluyen",
      texto:
        "Todos los partidos que pasan los filtros y no están en la papelera, estén completos o no. " +
        "Los puntos, games, sets, winners y errores de un partido incompleto SIEMPRE se cuentan."
    },
    {
      nombre: "Victorias y derrotas",
      texto:
        "Solo se cuentan los partidos con la casilla “Cuenta para victorias y derrotas” activa (por defecto: solo los completados) " +
        "y que tengan un ganador. Un partido que cuenta pero quedó sin ganador no suma victoria ni derrota. " +
        "% de victorias = victorias ÷ (victorias + derrotas)."
    },
    {
      nombre: "Puntos, games y sets",
      texto:
        "Son los de la pareja del jugador. Puntos = los registrados en cada partido. Games = suma de los games de cada set " +
        "(los sets cerrados a mano cuentan con su resultado exacto). Sets ganados = sets con ganador a favor de su pareja."
    },
    {
      nombre: "Winners, errores no forzados y errores forzados",
      texto:
        "Son los puntos que se clasificaron en modo detallado y se le asignaron al jugador. Los puntos cargados en modo rápido no tienen clasificación, " +
        "por eso se muestra la cobertura: puntos clasificados ÷ puntos totales de los partidos del jugador."
    },
    {
      nombre: "Relación winners/errores",
      texto: "winners ÷ (errores no forzados + errores forzados). Sin errores clasificados no se calcula."
    },
    {
      nombre: "Efectividad",
      texto:
        "winners ÷ (winners + errores no forzados + errores forzados): qué parte de las jugadas clasificadas del jugador terminó en winner. " +
        "No mide nivel de juego."
    },
    {
      nombre: "Puntos ganados al saque (jugador)",
      texto: "Puntos ganados por su pareja ÷ puntos en los que él era el sacador."
    },
    {
      nombre: "Puntos ganados al resto",
      texto:
        "Puntos ganados por su pareja ÷ puntos en los que su pareja restaba. Se calcula por pareja: la app no registra cuál de los dos jugadores resta."
    },
    {
      nombre: "% de puntos ganados",
      texto: "Puntos ganados ÷ (puntos ganados + puntos perdidos)."
    },
    {
      nombre: "Efectividad al saque (pareja)",
      texto: "Puntos ganados por la pareja ÷ puntos en los que sacaba cualquiera de sus dos jugadores."
    },
    {
      nombre: "Puntos de break",
      texto:
        "Punto de break = punto en el que la pareja que resta puede ganar el game. A favor: los de su pareja restando (convertidos = los que ganó). " +
        "En contra: los de su pareja sacando (salvados = los que ganó). Con punto de oro, el punto de oro es de break."
    },
    {
      nombre: "Puntos de oro",
      texto: "Puntos jugados al 40-40 con regla de punto de oro. Ganados = los que ganó su pareja."
    },
    {
      nombre: "Puntos decisivos",
      texto:
        "Puntos de oro más los puntos de tie-break o súper tie-break en que alguna pareja estaba a un punto de la meta. Ganados = los que ganó su pareja."
    },
    {
      nombre: "Rachas",
      texto: "Máxima cantidad de puntos consecutivos ganados (o perdidos) por su pareja dentro de un mismo partido."
    },
    {
      nombre: "Pocos datos",
      texto: "Cuando una cifra se calcula sobre menos de 10 casos se marca como “pocos datos”. Sin casos se muestra “sin datos”."
    }
  ];

  const ESTADOS = [
    "en_curso",
    "interrumpido",
    "completado",
    "finalizado_anticipadamente",
    "abandonado",
    "sin_ganador_determinado"
  ];

  function claveDePareja(ids) {
    return (ids || []).slice().sort().join("|");
  }

  function nuevoAcumuladorJuego() {
    return {
      partidos: 0,
      cuentanVictorias: 0,
      noCuentan: 0,
      victorias: 0,
      derrotas: 0,
      sinGanador: 0,
      setsGanados: 0,
      setsPerdidos: 0,
      gamesGanados: 0,
      gamesPerdidos: 0,
      puntosGanados: 0,
      puntosPerdidos: 0,
      saquePareja: { jugados: 0, ganados: 0 },
      restoPareja: { jugados: 0, ganados: 0 },
      breakFavor: { jugados: 0, ganados: 0 },
      breakContra: { jugados: 0, ganados: 0 },
      oro: { jugados: 0, ganados: 0 },
      decisivos: { jugados: 0, ganados: 0 },
      rachaMaxGanada: 0,
      rachaMaxPerdida: 0
    };
  }

  function nuevoAcumuladorJugador(id, nombre) {
    const a = nuevoAcumuladorJuego();
    a.id = id;
    a.nombre = nombre;
    a.saquePropio = { jugados: 0, ganados: 0 };
    a.winners = 0;
    a.porTres = 0;
    a.porCuatro = 0;
    a.erroresNoForzados = 0;
    a.erroresForzados = 0;
    a.otros = 0;
    a.clasificadosPartido = 0;
    a.puntosPartido = 0;
    return a;
  }

  function setsDelPartido(p) {
    const lista = Array.isArray(p.sets) ? p.sets.slice() : [];
    if (p.setEnCurso && (p.setEnCurso.gamesA || p.setEnCurso.gamesB)) {
      lista.push(p.setEnCurso);
    }
    return lista;
  }

  function parejaPorId(p, parejaId) {
    return (p.parejas || []).find((x) => x.id === parejaId) || null;
  }

  function otraPareja(parejaId) {
    return parejaId === "pareja_A" ? "pareja_B" : "pareja_A";
  }

  // Calcula lo que le pasó a UNA pareja dentro de UN partido.
  function resumenDePareja(p, parejaId) {
    const r = nuevoAcumuladorJuego();
    r.partidos = 1;

    const efectiva = p.cuentaParaVictoriasEfectiva === true;
    if (efectiva) {
      r.cuentanVictorias = 1;
      if (p.ganador === parejaId) r.victorias = 1;
      else if (p.ganador === otraPareja(parejaId)) r.derrotas = 1;
      else r.sinGanador = 1;
    } else {
      r.noCuentan = 1;
    }

    const otra = otraPareja(parejaId);
    for (const s of setsDelPartido(p)) {
      const gF = parejaId === "pareja_A" ? s.gamesA : s.gamesB;
      const gC = parejaId === "pareja_A" ? s.gamesB : s.gamesA;
      r.gamesGanados += gF || 0;
      r.gamesPerdidos += gC || 0;
      if (s.ganador === parejaId) r.setsGanados += 1;
      else if (s.ganador === otra) r.setsPerdidos += 1;
    }

    let rachaG = 0;
    let rachaP = 0;
    for (const pt of p.puntosCalculados || []) {
      const gano = pt.ganadorPareja === parejaId;
      if (gano) {
        r.puntosGanados += 1;
        rachaG += 1;
        rachaP = 0;
      } else {
        r.puntosPerdidos += 1;
        rachaP += 1;
        rachaG = 0;
      }
      if (rachaG > r.rachaMaxGanada) r.rachaMaxGanada = rachaG;
      if (rachaP > r.rachaMaxPerdida) r.rachaMaxPerdida = rachaP;

      const saca = pt.parejaSacadora;
      const marcas = pt.marcas || {};
      if (saca === parejaId) {
        r.saquePareja.jugados += 1;
        if (gano) r.saquePareja.ganados += 1;
        if (marcas.break) {
          r.breakContra.jugados += 1;
          if (gano) r.breakContra.ganados += 1;
        }
      } else if (saca) {
        r.restoPareja.jugados += 1;
        if (gano) r.restoPareja.ganados += 1;
        if (marcas.break) {
          r.breakFavor.jugados += 1;
          if (gano) r.breakFavor.ganados += 1;
        }
      }
      if (marcas.oro) {
        r.oro.jugados += 1;
        if (gano) r.oro.ganados += 1;
      }
      if (marcas.decisivo) {
        r.decisivos.jugados += 1;
        if (gano) r.decisivos.ganados += 1;
      }
    }
    return r;
  }

  function sumarJuego(destino, origen) {
    const simples = [
      "partidos",
      "cuentanVictorias",
      "noCuentan",
      "victorias",
      "derrotas",
      "sinGanador",
      "setsGanados",
      "setsPerdidos",
      "gamesGanados",
      "gamesPerdidos",
      "puntosGanados",
      "puntosPerdidos"
    ];
    simples.forEach((k) => {
      destino[k] += origen[k];
    });
    ["saquePareja", "restoPareja", "breakFavor", "breakContra", "oro", "decisivos"].forEach((k) => {
      destino[k].jugados += origen[k].jugados;
      destino[k].ganados += origen[k].ganados;
    });
    destino.rachaMaxGanada = Math.max(destino.rachaMaxGanada, origen.rachaMaxGanada);
    destino.rachaMaxPerdida = Math.max(destino.rachaMaxPerdida, origen.rachaMaxPerdida);
  }

  // Fecha (AAAA-MM-DD) en el huso del dispositivo, no en UTC.
  function fechaLocal(valor) {
    const texto = String(valor || "");
    if (!/(Z|[+-]\d{2}:?\d{2})$/.test(texto)) return texto.slice(0, 10);
    const d = new Date(texto);
    if (isNaN(d.getTime())) return texto.slice(0, 10);
    const dos = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + dos(d.getMonth() + 1) + "-" + dos(d.getDate());
  }

  function filtrarPartidos(partidos, filtros) {
    const f = filtros || {};
    return (partidos || []).filter((p) => {
      if (p.enPapelera) return false;
      if (f.estado && f.estado !== "todos" && p.estado !== f.estado) return false;
      if (f.jugadorId && !(p.jugadores || []).some((j) => j.id === f.jugadorId)) return false;
      if (f.parejaKey) {
        const hay = (p.parejas || []).some((par) => claveDePareja(par.jugadoresIds) === f.parejaKey);
        if (!hay) return false;
      }
      if (f.fechaDesde || f.fechaHasta) {
        const fecha = fechaLocal(p.fechaHora);
        if (f.fechaDesde && fecha < f.fechaDesde) return false;
        if (f.fechaHasta && fecha > f.fechaHasta) return false;
      }
      return true;
    });
  }

  function calcular(partidos, filtros) {
    const f = filtros || {};
    const filtrados = filtrarPartidos(partidos, f);

    const jugadores = new Map();
    const parejas = new Map();
    const acumulados = {
      partidos: filtrados.length,
      porEstado: {},
      cuentanVictorias: 0,
      noCuentan: 0,
      conGanadorQueCuentan: 0,
      sinGanadorQueCuentan: 0,
      puntosTotales: 0,
      puntosClasificados: 0
    };
    ESTADOS.forEach((e) => {
      acumulados.porEstado[e] = 0;
    });

    for (const p of filtrados) {
      acumulados.porEstado[p.estado] = (acumulados.porEstado[p.estado] || 0) + 1;
      const efectiva = p.cuentaParaVictoriasEfectiva === true;
      if (efectiva) {
        acumulados.cuentanVictorias += 1;
        if (p.ganador === "pareja_A" || p.ganador === "pareja_B") acumulados.conGanadorQueCuentan += 1;
        else acumulados.sinGanadorQueCuentan += 1;
      } else {
        acumulados.noCuentan += 1;
      }

      const puntos = p.puntosCalculados || [];
      const clasificadosPartido = puntos.filter((pt) => pt.tipoJugada && pt.jugadorId).length;
      acumulados.puntosTotales += puntos.length;
      acumulados.puntosClasificados += clasificadosPartido;

      const nombresPorId = {};
      (p.jugadores || []).forEach((j) => {
        nombresPorId[j.id] = j.nombre;
      });

      for (const par of p.parejas || []) {
        const resumen = resumenDePareja(p, par.id);
        const ids = par.jugadoresIds || [];
        const key = claveDePareja(ids);

        // Acumulado de pareja
        if (!parejas.has(key)) {
          const acum = nuevoAcumuladorJuego();
          acum.key = key;
          acum.ids = ids.slice().sort();
          acum.nombre = "";
          parejas.set(key, acum);
        }
        const aPar = parejas.get(key);
        aPar.nombre = ids
          .map((id) => nombresPorId[id] || id)
          .sort()
          .join(" / ");
        sumarJuego(aPar, resumen);

        // Acumulado de cada jugador de la pareja
        for (const id of ids) {
          if (!jugadores.has(id)) jugadores.set(id, nuevoAcumuladorJugador(id, nombresPorId[id] || id));
          const aJ = jugadores.get(id);
          aJ.nombre = nombresPorId[id] || aJ.nombre;
          sumarJuego(aJ, resumen);
          aJ.clasificadosPartido += clasificadosPartido;
          aJ.puntosPartido += puntos.length;
          for (const pt of puntos) {
            if (pt.sacadorId === id) {
              aJ.saquePropio.jugados += 1;
              if (pt.ganadorPareja === par.id) aJ.saquePropio.ganados += 1;
            }
            if (pt.jugadorId === id && pt.tipoJugada) {
              if (pt.tipoJugada === "winner") {
                aJ.winners += 1;
                if (pt.variante === "por_tres") aJ.porTres += 1;
                if (pt.variante === "por_cuatro") aJ.porCuatro += 1;
              } else if (pt.tipoJugada === "error_no_forzado") aJ.erroresNoForzados += 1;
              else if (pt.tipoJugada === "error_forzado") aJ.erroresForzados += 1;
              else aJ.otros += 1;
            }
          }
        }
      }
    }

    let listaJug = Array.from(jugadores.values());
    let listaPar = Array.from(parejas.values());
    if (f.jugadorId) listaJug = listaJug.filter((j) => j.id === f.jugadorId);
    if (f.parejaKey) {
      listaPar = listaPar.filter((x) => x.key === f.parejaKey);
      const idsPar = f.parejaKey.split("|");
      listaJug = listaJug.filter((j) => idsPar.includes(j.id));
    }
    const orden = (a, b) => b.partidos - a.partidos || a.nombre.localeCompare(b.nombre, "es");
    listaJug.sort(orden);
    listaPar.sort(orden);

    return { partidosConsiderados: filtrados, jugadores: listaJug, parejas: listaPar, acumulados };
  }

  function opcionesFiltro(partidos) {
    const jug = new Map();
    const par = new Map();
    (partidos || [])
      .filter((p) => !p.enPapelera)
      .forEach((p) => {
        const nombres = {};
        (p.jugadores || []).forEach((j) => {
          nombres[j.id] = j.nombre;
          jug.set(j.id, j.nombre);
        });
        (p.parejas || []).forEach((x) => {
          const key = claveDePareja(x.jugadoresIds);
          par.set(
            key,
            (x.jugadoresIds || [])
              .map((id) => nombres[id] || id)
              .sort()
              .join(" / ")
          );
        });
      });
    const ordenar = (m) =>
      Array.from(m.entries())
        .map(([id, nombre]) => ({ id, nombre }))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
    return { jugadores: ordenar(jug), parejas: ordenar(par) };
  }

  // ---- Formatos para mostrar (siempre con el denominador) ----
  function porcentaje(num, den) {
    return { num, den, valor: den > 0 ? Math.round((1000 * num) / den) / 10 : null };
  }

  function textoPorcentaje(m) {
    if (!m || m.den === 0) return "sin datos (0 de 0)";
    const v = String(m.valor.toFixed(1)).replace(".", ",") + " % (" + m.num + " de " + m.den + ")";
    return m.den < 10 ? v + " · pocos datos" : v;
  }

  function relacion(num, den) {
    return { num, den, valor: den > 0 ? Math.round((100 * num) / den) / 100 : null };
  }

  function textoRelacion(m, etiquetaNum, etiquetaDen) {
    if (!m || m.den === 0) return "sin datos";
    const v = String(m.valor.toFixed(2)).replace(".", ",") + " (" + m.num + " " + etiquetaNum + " / " + m.den + " " + etiquetaDen + ")";
    return m.den < 10 ? v + " · pocos datos" : v;
  }

  // Cifras derivadas listas para mostrar de un jugador
  function derivadosJugador(j) {
    const errores = j.erroresNoForzados + j.erroresForzados;
    return {
      pctVictorias: porcentaje(j.victorias, j.victorias + j.derrotas),
      pctPuntos: porcentaje(j.puntosGanados, j.puntosGanados + j.puntosPerdidos),
      relacionWinnersErrores: relacion(j.winners, errores),
      efectividad: porcentaje(j.winners, j.winners + errores),
      saquePropio: porcentaje(j.saquePropio.ganados, j.saquePropio.jugados),
      resto: porcentaje(j.restoPareja.ganados, j.restoPareja.jugados),
      breakFavor: porcentaje(j.breakFavor.ganados, j.breakFavor.jugados),
      breakContra: porcentaje(j.breakContra.ganados, j.breakContra.jugados),
      oro: porcentaje(j.oro.ganados, j.oro.jugados),
      decisivos: porcentaje(j.decisivos.ganados, j.decisivos.jugados),
      cobertura: porcentaje(j.clasificadosPartido, j.puntosPartido)
    };
  }

  function derivadosPareja(x) {
    return {
      pctVictorias: porcentaje(x.victorias, x.victorias + x.derrotas),
      pctPuntos: porcentaje(x.puntosGanados, x.puntosGanados + x.puntosPerdidos),
      saque: porcentaje(x.saquePareja.ganados, x.saquePareja.jugados),
      resto: porcentaje(x.restoPareja.ganados, x.restoPareja.jugados)
    };
  }

  const EstadisticasPadel = {
    FORMULAS,
    ESTADOS,
    claveDePareja,
    filtrarPartidos,
    calcular,
    opcionesFiltro,
    porcentaje,
    textoPorcentaje,
    relacion,
    textoRelacion,
    derivadosJugador,
    derivadosPareja
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = EstadisticasPadel;
  } else {
    global.EstadisticasPadel = EstadisticasPadel;
  }
})(typeof window !== "undefined" ? window : globalThis);
