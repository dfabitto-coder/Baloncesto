# Plan de Mejoras Cuantitativas y de Interfaz — NBA Quant Edge

## 1. Resumen del Alcance y Decisiones Confirmadas

Este plan aborda las 4 mejoras solicitadas de forma quirúrgica, preservando intacto el funcionamiento en tiempo real, la sincronización con Firebase y las pestañas actuales (`Principal`, `Top 5 Semáforo`, `Top Mercados`, `Historial`):

1. **Bankroll Mínimo desde $50.000 COP y Propagación Global**:
   - Permitir configurar el bankroll inicial desde un mínimo de **$50.000 COP** (equivalente a `$12.50 USD` a tasa base `4,000 COP/USD`) en el panel de Ajustes, eliminando el bloqueo anterior de `$400.000 COP`.
   - Recalcular dinámicamente en tiempo real todos los **stakes sugeridos (Criterio de Kelly fraccional)** y métricas dependientes del bankroll en todas las vistas (`TopStatsSummary`, tarjetas de partidos, tabla de mercados, `Top 5 Semáforo`, `Top Mercados`, modal de desglose estadístico y boleto de combinadas).
2. **Cero Referencias a Inteligencia Artificial (100% Estadística Cuantitativa)**:
   - Auditoría exhaustiva de toda la interfaz y textos para garantizar que no exista ninguna mención a "IA", "AI" o "Inteligencia Artificial", manteniendo exclusivamente terminología de modelado estadístico (Monte Carlo, Elo, Regresión de Poisson, Valor Esperado `+EV` y Criterio de Kelly).
3. **Reinicio Exacto al 0% al Borrar el Historial**:
   - Al ejecutar **"Borrar Historial"**, las tarjetas superiores de **Acierto Histórico**, **CLV Promedio**, **ROI**, **Brier Score** y **conteo de muestra (`0/0`)** quedarán inmediatamente en **`0%` (`0.0%`)** en lugar de mostrar valores base de respaldo, manteniéndose en `0%` hasta que se registren y liquiden nuevas apuestas.
4. **Tarjetas de Partidos con Mercados Filtrados Dinámicamente en la Pestaña `Principal`**:
   - La pestaña `Principal` presentará la cartelera de partidos del día en tarjetas individuales (con estado en vivo o cuenta regresiva en hora de Colombia).
   - Dentro de cada tarjeta de partido se mostrarán dinámicamente todos los mercados evaluados (`Moneyline`, `Spread`, `Total Over/Under`, `1H`, `1Q`, `Props`) que cumplan con los filtros activos (**Puro Valor `+EV`** o **Mayor Probabilidad**, sliders de Edge/Probabilidad, rango de cuotas y tipo de mercado), permitiendo apostar, agregar a combinada o abrir el desglose estadístico directamente desde cada partido.

---

## 2. Arquitectura de Datos y Flujo Reactivo

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    ESTADO GLOBAL & PERSISTENCIA                         │
│  • Bankroll Inicial (mín. 50.000 COP / $12.50 USD) ──► Firebase + Local │
│  • Historial de Apuestas (predictionLogs)          ──► Firebase + Local │
└───────────────────┬─────────────────────────────────────┬───────────────┘
                    │                                     │
                    ▼                                     ▼
┌───────────────────────────────────────┐ ┌───────────────────────────────┐
│   MOTOR DE RECÁLCULO DE STAKES        │ │   MOTOR DE AUDITORÍA & CLV    │
│ • Escala Kelly (1/4) sobre Bankroll   │ │ • Si logs == 0:               │
│   Actual en tiempo real               │ │   - Acierto Histórico = 0.0%  │
│ • Propaga Stake en COP/USD a:         │ │   - CLV Promedio      = 0.0%  │
│   - Tarjetas de Partidos (Principal)  │ │   - Brier Score       = 0.000 │
│   - Top 5 Semáforo & Top Mercados     │ │   - ROI & Muestra     = 0/0   │
│   - Modal Desglose & Boleto Parlay    │ └───────────────────────────────┘
└───────────────────┬───────────────────┘
                    │
                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│             PESTAÑA PRINCIPAL: TARJETAS DE PARTIDOS                     │
│  ┌───────────────────────────────────────────────────────────────────┐  │
│  │ [Controles de Filtro: Puro Valor (+EV) | Mayor Probabilidad | ...]│  │
│  └─────────────────────────────────┬─────────────────────────────────┘  │
│                                    ▼                                    │
│  ┌───────────────────────────────────────────────────────────────────┐  │
│  │ TARJETA DE PARTIDO (ej. BOS vs NYK • Hora Colombia / En Vivo)     │  │
│  │  ├─ Marcador / Proyección Monte Carlo / Ritmo & Eficiencia        │  │
│  │  └─ Mercados Filtrados del Partido (ordenados por EV o Prob):     │  │
│  │      • [Mercado 1] Cuota | Prob. Real | Edge/EV | Stake | Acciones│  │
│  │      • [Mercado 2] Cuota | Prob. Real | Edge/EV | Stake | Acciones│  │
│  └───────────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Plan de Ejecución Paso a Paso

### Punto 1: Bankroll desde $50.000 COP y Actualización Global
- **Validación en Ajustes**: Actualizar el campo numérico del Bankroll Inicial para permitir valores desde **`50.000 COP`** (`$12.50 USD`) con incrementos cómodos (`10.000 COP` / `$2.50 USD`), mostrando un mensaje claro si el usuario introduce un monto menor a `$50.000 COP`.
- **Recálculo Reactivo de Stakes**: Vincular todas las recomendaciones activas (`recommendations`) al `currentBankroll` mediante cálculo reactivo en memoria. Cuando el usuario cambie su bankroll a `$50.000 COP` (o cualquier otro monto), el stake sugerido de cada predicción se recalculará proporcionalmente según su fracción de Kelly (o porcentaje base conservador en selecciones de alta probabilidad) sin quedar anclado a mínimos fijos antiguos.
- **Sincronización Inmediata**: Persistir el nuevo bankroll inicial y actual en `localStorage` y Firebase Firestore, reflejando el cambio al instante en la barra superior, tarjetas de resumen, modales y botones de registro de apuesta.

### Punto 2: Verificación de Cero Referencias a IA
- Revisar todos los componentes visuales, etiquetas, tooltips y textos descriptivos para asegurar que el lenguaje sea 100% cuantitativo y estadístico (`Simulación Monte Carlo 10k`, `Ajuste Bayesiano`, `Criterio de Kelly`, `Valor Esperado`).

### Punto 3: Reinicio de Acierto Histórico, CLV y ROI al Borrar Historial
- **Cálculo Dinámico Sin Falsos Respaldos**: Ajustar la función `computeDynamicMetrics` para que, cuando el historial de apuestas liquidadas esté vacío (`settledLogs.length === 0`), devuelva explícitamente `overallAccuracyPct: 0`, `brierScore: 0`, `sampleSize: 0`, y `clvSummary: { avgClvPct: 0, positiveClvCount: 0, totalTracked: 0 }`.
- **Renderizado Exacto en Tarjetas Superiores**: Sustituir operadores lógicos `||` por coalescencia nula (`??`) en las tarjetas de `Acierto Histórico` y `CLV Promedio` para que el valor `0` se muestre fielmente como **`0.0%`**, **`0/0 baten cierre`** y **`Brier: 0.000`** tras borrar el historial, manteniéndose así al recargar la página.

### Punto 4: Lista de Partidos con Mercados Filtrados Dentro (`Principal`)
- **Tarjetas de Partidos Interactivas**: En la pestaña `Principal`, mostrar todas las tarjetas de los partidos programados y en vivo (con su hora exacta en Colombia, tiempo restante o reloj en directo).
- **Mercados Filtrados Integrados en Cada Partido**: Dentro de cada tarjeta de partido, listar dinámicamente los mercados que cumplen con el modo activo (**Puro Valor (+EV)** o **Mayor Probabilidad**) y los controles del panel de filtros.
- **Acciones Completas por Mercado**: Cada mercado dentro de la tarjeta del partido mostrará su etiqueta de valor/probabilidad, cuota, probabilidad real, ventaja matemática (`+EV`), stake sugerido actualizado al bankroll activo, y botones directos para **Ver Desglose**, **Registrar Apuesta** y **+ Combinada**.
