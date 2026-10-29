#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  runAutomatedTelegramCheck,
  sendTelegramMessage,
  DEFAULT_TELEGRAM_CONFIG,
  TelegramAlertConfig,
  setActiveTelegramConfig,
  fetchNotificationConfigFromUptash
} from '../server/telegramNotificationService.ts';
import { espnClient } from '../server/espnClient.ts';
import { autoLearningEngine } from '../server/autoLearningEngine.ts';
import { getPendingBetsFromUptash, overwritePendingBetsToUptash } from '../server/uptashService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 👇 FUNCIÓN DE AUTO-LIQUIDACIÓN (CORREGIDA)
async function autoSettlePendingBets() {
  console.log('🔄 Revisando apuestas pendientes en la nube para auto-liquidación...');
  try {
    const pendingBets = await getPendingBetsFromUptash();
    if (!pendingBets || pendingBets.length === 0) {
      console.log('✅ No hay apuestas pendientes en Upstash.');
      return;
    }

    console.log(`📦 Encontradas ${pendingBets.length} apuestas en Upstash.`);

    const { data: scoreboard } = await espnClient.getScoreboard(undefined, true);
    const recentEvents = await espnClient.getRecentFinishedEvents();
    const allEvents = [...(scoreboard.events || []), ...(recentEvents || [])];
    
    console.log(`🏀 ESPN devolvió ${allEvents.length} partidos (hoy + recientes) para evaluar.`);

    let settledCount = 0;
    const updatedBets = [];

    for (const bet of pendingBets) {
      // Si ya está liquidada, la mantenemos igual
      if (bet.resultStatus !== 'PENDING') {
        updatedBets.push(bet);
        continue;
      }

      // 👇 FIX: Convertimos ambos a String para evitar fallos de tipo (número vs string)
      const gameEvent = allEvents.find((e: any) => String(e.id) === String(bet.gameId));
      
      if (!gameEvent) {
        console.log(`⏳ Partido no encontrado en ESPN aún: ${bet.match} (ID: ${bet.gameId})`);
        updatedBets.push(bet);
        continue;
      }

      const isFinal = gameEvent.status?.type?.state === 'post' || gameEvent.status?.type?.completed;
      if (!isFinal) {
        updatedBets.push(bet);
        continue;
      }

      const homeComp = gameEvent.competitions?.[0]?.competitors?.find((c: any) => c.homeAway === 'home');
      const awayComp = gameEvent.competitions?.[0]?.competitors?.find((c: any) => c.homeAway === 'away');
      const homeScore = Number(homeComp?.score || 0);
      const awayScore = Number(awayComp?.score || 0);

      if (homeScore === 0 && awayScore === 0) {
        updatedBets.push(bet);
        continue;
      }

      try {
        // Creamos un objeto compatible para el motor matemático
        const mockRec: any = {
          ...bet,
          homeTeam: { abbrev: homeComp?.team?.abbreviation, name: homeComp?.team?.name },
          awayTeam: { abbrev: awayComp?.team?.abbreviation, name: awayComp?.team?.name },
        };

        const evalResult = autoLearningEngine.evaluatePredictionOutcome(mockRec, homeScore, awayScore);
        
        bet.resultStatus = evalResult.status;
        bet.actualScore = evalResult.scoreDetail;
        
        const stake = bet.actualStake || bet.suggestedStake || 0;
        bet.pnl = evalResult.status === 'WIN' ? Number((stake * (bet.bookOdds - 1)).toFixed(2)) : evalResult.status === 'LOSS' ? -stake : 0;
        
        bet.closingOdds = bet.closingOdds || bet.bookOdds;
        bet.clvPct = bet.clvPct || 0;

        updatedBets.push(bet);
        settledCount++;
        console.log(`✅ Liquidada: [${bet.marketType}] ${bet.selection} ➔ ${evalResult.status} (${evalResult.scoreDetail})`);
      } catch (err) {
        console.error(`❌ Error evaluando la apuesta ${bet.selection}:`, err);
        updatedBets.push(bet); // La dejamos pendiente si falla
      }
    }

    if (settledCount > 0) {
      await overwritePendingBetsToUptash(updatedBets);
      console.log(`💾 ${settledCount} apuestas liquidadas y actualizadas en Upstash.`);
    } else {
      console.log('⏳ Ninguna apuesta pendiente ha finalizado todavía (o no se encontraron en ESPN).');
    }
  } catch (error) {
    console.error('❌ Error general en auto-liquidación:', error);
  }
}

async function main() {
  const args = process.argv.slice(2);
  const isForce = args.includes('--force');
  const isTest = args.includes('--test');

  console.log('----------------------------------------------------');
  console.log('🤖 NBA Runner');
  console.log(`⏰ Ejecución: ${new Date().toISOString()}`);
  console.log('----------------------------------------------------');

  let fileConfig: Partial<TelegramAlertConfig> = {};
  const configPath = path.resolve(__dirname, '../notifications-config.json');
  try {
    if (fs.existsSync(configPath)) {
      const raw = fs.readFileSync(configPath, 'utf-8');
      fileConfig = JSON.parse(raw);
    }
  } catch (e) {}

  let cloudConfig: Partial<TelegramAlertConfig> | null = null;
  try {
    cloudConfig = await fetchNotificationConfigFromUptash();
    if (cloudConfig && cloudConfig.times) {
      console.log(`☁️ Horarios sincronizados desde Upstash: ${cloudConfig.times.join(', ')} (${cloudConfig.timezone || 'America/Bogota'})`);
    } else {
      console.log('⚠️ ADVERTENCIA: No se pudo leer la configuración de Upstash o está vacía. Usando configuración por defecto.');
    }
  } catch (e) {
    console.log('⚠️ ERROR: Fallo al conectar con Upstash. Usando configuración por defecto.');
  }

  const envTimes = process.env.NOTIFICATION_TIMES
    ? process.env.NOTIFICATION_TIMES.split(',').map((t) => t.trim())
    : undefined;

  const mergedConfig: TelegramAlertConfig = {
    ...DEFAULT_TELEGRAM_CONFIG,
    ...fileConfig,
    ...(cloudConfig || {}),
    telegramBotToken:
      cloudConfig?.telegramBotToken ||
      process.env.TELEGRAM_BOT_TOKEN ||
      fileConfig.telegramBotToken ||
      DEFAULT_TELEGRAM_CONFIG.telegramBotToken,
    telegramChatId:
      cloudConfig?.telegramChatId ||
      process.env.TELEGRAM_CHAT_ID ||
      fileConfig.telegramChatId ||
      DEFAULT_TELEGRAM_CONFIG.telegramChatId,
    times:
      cloudConfig?.times ||
      envTimes ||
      fileConfig.times ||
      DEFAULT_TELEGRAM_CONFIG.times,
    timezone:
      cloudConfig?.timezone ||
      process.env.NOTIFICATION_TIMEZONE ||
      fileConfig.timezone ||
      DEFAULT_TELEGRAM_CONFIG.timezone,
    minEdge:
      cloudConfig?.minEdge ||
      Number(process.env.NOTIFICATION_MIN_EDGE) ||
      fileConfig.minEdge ||
      DEFAULT_TELEGRAM_CONFIG.minEdge,
    filters: cloudConfig?.filters || fileConfig.filters || DEFAULT_TELEGRAM_CONFIG.filters,
    bankroll: cloudConfig?.bankroll || fileConfig.bankroll || DEFAULT_TELEGRAM_CONFIG.bankroll,
    
    enabled:
      cloudConfig?.enabled !== undefined
        ? cloudConfig.enabled
        : fileConfig.enabled !== undefined
        ? fileConfig.enabled
        : true
  };

  if (process.env.ODDS_API_KEY) {
    espnClient.setOddsApiKey(process.env.ODDS_API_KEY);
  }

  setActiveTelegramConfig(mergedConfig);

  if (isTest) {
    console.log('🧪 Modo prueba: Enviando mensaje de prueba a Telegram...');
    const res = await sendTelegramMessage(
      mergedConfig.telegramBotToken,
      mergedConfig.telegramChatId,
      `🧪 <b>Prueba de Conexión NBA Quant Analytics</b>\n\nEl despertador en la nube y la integración con Telegram funcionan a la perfección.\n\n⏰ Horarios activos: ${mergedConfig.times.join(', ')} (${mergedConfig.timezone})`
    );
    if (res.ok) {
      console.log('✅ Mensaje de prueba enviado con éxito a Telegram (Message ID:', res.messageId, ')');
      process.exit(0);
    } else {
      console.error('❌ Error al enviar mensaje de prueba:', res.error);
      process.exit(1);
    }
  }

  if (!mergedConfig.enabled && !isForce) {
    console.log('⏸️ Las notificaciones automáticas están desactivadas en la configuración.');
    process.exit(0);
  }

  // 👇 EJECUTAMOS LA AUTO-LIQUIDACIÓN
  await autoSettlePendingBets();

  // 👇 LUEGO BUSCAMOS NUEVOS PARTIDOS
  const result = await runAutomatedTelegramCheck({
    force: isForce,
    config: mergedConfig
  });

  if (!result.executed) {
    console.log(`⏱️ [Filtro Inteligente de Cuota] ${result.reason}`);
    console.log('🛑 Apagando en < 1 segundo sin consumir peticiones.');
    process.exit(0);
  }

  console.log(`✅ [Despertador] Verificación completada para hora ${result.currentLocalTime}.`);
  console.log(`📊 Partidos analizados: ${result.gamesEvaluated}`);
  console.log(`🟢 Picks en APOSTAR encontrados: ${result.picksCount}`);
  console.log(`📨 Picks enviados individualmente a Telegram: ${result.sentCount}`);

  if (result.picksSent.length > 0) {
    result.picksSent.forEach((p, idx) => {
      console.log(`   ${idx + 1}. ${p}`);
    });
  }

  process.exit(0);
}

main().catch((err) => {
  console.error('❌ Error inesperado en el runner de alertas:', err);
  process.exit(1);
});
