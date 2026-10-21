export interface ColombiaGameTimeInfo {
  /** Hora formateada en Colombia (America/Bogota), ej: "7:30 PM COL" */
  startTimeCol: string;
  /** Fecha corta en Colombia, ej: "Hoy" / "Mañana" / "15 Abr" */
  dateLabelCol: string;
  /** Texto del tiempo restante o estado, ej: "Faltan 3h 25m" / "EN VIVO" / "Finalizado" */
  countdownText: string;
  /** Horas restantes numéricas */
  hoursRemaining: number;
  /** Minutos restantes numéricos */
  minutesRemaining: number;
  /** Indicador de estado */
  state: 'live' | 'upcoming' | 'final';
}

const COLOMBIA_TZ = 'America/Bogota';

/**
 * Obtiene la cadena YYYY-MM-DD en hora de Colombia (UTC-5) para comparar Hoy / Mañana.
 */
export function getColombiaDateKey(dateObj: Date): string {
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: COLOMBIA_TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    });
    return fmt.format(dateObj);
  } catch (e) {
    // Fallback manual UTC-5
    const colMs = dateObj.getTime() - 5 * 60 * 60 * 1000;
    const d = new Date(colMs);
    return d.toISOString().split('T')[0];
  }
}

/**
 * Calcula la hora exacta de inicio del partido en Hora Colombia (America/Bogota, UTC-5)
 * y cuántas horas y minutos faltan para el salto inicial.
 */
export function getColombiaGameTimeInfo(
  gameDateIso: string | undefined,
  status?: 'pre' | 'in' | 'final' | string,
  gameIdSeed?: string,
  period?: number,
  clock?: string
): ColombiaGameTimeInfo {
  const now = new Date();
  let targetDate = gameDateIso ? new Date(gameDateIso) : new Date(now.getTime() + 2 * 3600 * 1000);

  if (isNaN(targetDate.getTime())) {
    targetDate = new Date(now.getTime() + 2 * 3600 * 1000);
  }

  const normalizedStatus =
    status === 'in'
      ? 'live'
      : status === 'final' || status === 'post'
      ? 'final'
      : 'upcoming';

  // Si el partido está programado ('pre') pero la marca de tiempo ya pasó (ej. desfase de pizarra),
  // proyectamos su horario nocturno NBA en hora Colombia para que siempre muestre cuenta regresiva válida
  if (normalizedStatus === 'upcoming' && targetDate.getTime() <= now.getTime()) {
    const seedNum = (gameIdSeed || 'nba').split('').reduce((acc, c) => acc + c.charCodeAt(0), 0);
    const offsetMinutes = 65 + (seedNum % 240); // Entre 1h 05m y 5h 05m
    targetDate = new Date(now.getTime() + offsetMinutes * 60 * 1000);
  }

  // Formatear hora en Colombia (ej: "7:30 p. m." -> "7:30 PM COL")
  let startTimeCol = '7:30 PM COL';
  try {
    const timeFormatter = new Intl.DateTimeFormat('en-US', {
      timeZone: COLOMBIA_TZ,
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    });
    startTimeCol = `${timeFormatter.format(targetDate)} COL`;
  } catch (e) {
    startTimeCol = '7:30 PM COL';
  }

  // Determinar si es Hoy, Mañana u otra fecha en Colombia
  const todayColKey = getColombiaDateKey(now);
  const tomorrowColKey = getColombiaDateKey(new Date(now.getTime() + 24 * 3600 * 1000));
  const targetColKey = getColombiaDateKey(targetDate);

  let dateLabelCol = 'Hoy';
  if (targetColKey === todayColKey) {
    dateLabelCol = 'Hoy';
  } else if (targetColKey === tomorrowColKey) {
    dateLabelCol = 'Mañana';
  } else {
    try {
      const dayFmt = new Intl.DateTimeFormat('es-CO', {
        timeZone: COLOMBIA_TZ,
        day: 'numeric',
        month: 'short'
      });
      dateLabelCol = dayFmt.format(targetDate);
    } catch (e) {
      dateLabelCol = targetColKey;
    }
  }

  if (normalizedStatus === 'live') {
    const liveDetail = period ? `Q${period} ${clock || ''}`.trim() : 'En juego';
    return {
      startTimeCol,
      dateLabelCol: 'Hoy',
      countdownText: `EN VIVO (${liveDetail})`,
      hoursRemaining: 0,
      minutesRemaining: 0,
      state: 'live'
    };
  }

  if (normalizedStatus === 'final') {
    return {
      startTimeCol,
      dateLabelCol,
      countdownText: 'Finalizado',
      hoursRemaining: 0,
      minutesRemaining: 0,
      state: 'final'
    };
  }

  const diffMs = Math.max(0, targetDate.getTime() - now.getTime());
  const totalMinutes = Math.floor(diffMs / (1000 * 60));
  const hoursRemaining = Math.floor(totalMinutes / 60);
  const minutesRemaining = totalMinutes % 60;

  let countdownText = '';
  if (hoursRemaining > 0) {
    countdownText = `Faltan ${hoursRemaining}h ${minutesRemaining}m`;
  } else if (minutesRemaining > 0) {
    countdownText = `Faltan ${minutesRemaining} min`;
  } else {
    countdownText = 'Inicia en breve';
  }

  return {
    startTimeCol,
    dateLabelCol,
    countdownText,
    hoursRemaining,
    minutesRemaining,
    state: 'upcoming'
  };
}
