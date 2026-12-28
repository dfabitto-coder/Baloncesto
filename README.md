# CourtEdge — NBA Value Bets (+EV) & Predictive Edge Dashboard

Dashboard cuantitativo para detección de valor esperado (+EV) en la NBA. Compara probabilidades de un modelo estadístico propio (ritmo de posesiones, ratings ofensivos/defensivos, localía, descanso/B2B, L10 real y bajas reportadas por ESPN) contra cuotas reales de casas de apuestas. **No usa IA generativa en el flujo de predicción ni de alertas.**

---

## Arquitectura Real

1. **Datos en tiempo real (solo reales para recomendar)**
   - **ESPN** (`site.api.espn.com` y `sports.core.api.espn.com`): calendario, boxscores L10, lesiones y cuotas cuando están disponibles.
   - **The Odds API** (opcional con `ODDS_API_KEY`): cuotas en vivo de casas de apuestas, comparadas solo sobre la misma línea y validando que `commence_time` difiera menos de 18 horas respecto a la fecha del partido.
   - **Reglas duras:**
     - Sin cuota real (`hasRealOddsFlag !== true`), no se emite recomendación.
     - Sin estadísticas reales recientes suficientes (`l10SampleCount < 3` en cualquiera de los dos equipos), no se genera pronóstico.

2. **Modelo estadístico y dimensionamiento**
   - Distribución normal sobre puntos y márgenes L10 reales combinados con la proyección de ritmo/ratings/fatiga/lesiones.
   - Kelly fraccionado al 25% con tope estricto del 3% del bankroll por apuesta.
   - `evPct = edge` usando la fórmula `(p * (cuota - 1)) - (1 - p)`.
   - Los picks se ordenan en web según modo activo (+EV o probabilidad) y en Telegram mediante `quantScore` (combina `modelProb`, `edge`, `evPct`, `confidenceScore` y peso por segmento).

3. **Auto-liquidación y calibración por validación Brier**
   - El runner horario de GitHub Actions (`scripts/nbaAlertsRunner.ts`, cron `0 * * * *`) liquida **solo con ESPN** (hoy + últimos 7 días), sin consumir The Odds API.
   - Liquida automáticamente `MONEYLINE`, `SPREAD`, `TOTAL` y `TEAM_TOTAL` usando la línea guardada. `QUARTERS_HALVES`, `PLAYER_PROPS` y `TEAM_PROPS` quedan en `PENDING` para no inventar resultados.
   - **Calibración (`server/calibrationEngine.ts`):** `MIN_CALIBRATION_SAMPLES = 200`. Antes de 200 muestras reales liquidadas (un lado por partido y mercado), reporta métricas sin alterar la probabilidad cruda. Al llegar a 200, compara **modelo vs mercado** (Brier Score) usando split cronológico 75% train / 25% validación y solo activa la mezcla logística (`w * logit(p_model) + (1 - w) * logit(p_market) + intercept`) si mejora fuera de muestra (`plattSlope` permanece en `1.0`).

4. **Persistencia en Upstash Redis y alertas Telegram**
   - Apuestas e historial de Telegram se almacenan por mes (`nba:pending_bets:YYYY-MM`, `telegram_history:YYYY-MM`) con índices de meses.
   - Telegram selecciona Top 2 de partidos distintos, evita duplicados por `id` y por slot horario en Upstash, y ajusta un peso suave por segmento (`[0.85, 1.15]`) solo tras `>= 25` picks liquidados de Telegram.
   - Registra el error y reintenta una vez si falla el envío en Telegram.
   - Imprime resumen de motivos de descarte de partidos y picks en cada ejecución.

---

## Scripts

```bash
npm install
npm run dev           # Express + Vite en puerto 3000
npm run build         # Build de producción con Vite
npm run lint          # Verificación TypeScript (tsc --noEmit)
npm test              # Tests de reglas duras (hasRealOddsFlag y l10SampleCount >= 3)
npm run alerts:check  # Ejecuta liquidación + verificación horaria de Telegram
npm run alerts:force  # Fuerza análisis y envío de Telegram
npm run alerts:test   # Envía mensaje de prueba a Telegram
```

## Variables de entorno

Definir en `.env` (o en GitHub Secrets para Actions):

- `PORT` (por defecto `3000`)
- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`
- `TELEGRAM_BOT_TOKEN`
- `TELEGRAM_CHAT_ID`
- `ODDS_API_KEY` (opcional; solo se usa en la hora programada de envío)
- `NOTIFICATION_TIMEZONE` (por defecto `America/Bogota`)
- `NOTIFICATION_MIN_EDGE` (opcional)

## Límites

- Herramienta de análisis y paper trading por defecto; no garantiza ganancias.
- Si ESPN o The Odds API no devuelven datos/cuotas reales para un partido, se omite sin inventar líneas.
