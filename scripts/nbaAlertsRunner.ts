#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  runAutomatedTelegramCheck,
  sendTelegramMessage,
  DEFAULT_TELEGRAM_CONFIG,
  TelegramAlertConfig,
  setActiveTelegramConfig
} from '../server/telegramNotificationService.ts';
import { espnClient } from '../server/espnClient.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function main() {
  const args = process.argv.slice(2);
  const isForce = args.includes('--force');
  const isTest = args.includes('--test');

  console.log('----------------------------------------------------');
  console.log('🤖 NBA Quant Analytics — Despertador en la Nube');
  console.log(`⏰ Ejecución: ${new Date().toISOString()}`);
  console.log('----------------------------------------------------');

  // Load config from file if present
  let fileConfig: Partial<TelegramAlertConfig> = {};
  const configPath = path.resolve(__dirname, '../notifications-config.json');
  try {
    if (fs.existsSync(configPath)) {
      const raw = fs.readFileSync(configPath, 'utf-8');
      fileConfig = JSON.parse(raw);
    }
  } catch (e) {
    // ignore
  }

  // Parse environment variables
  const envTimes = process.env.NOTIFICATION_TIMES
    ? process.env.NOTIFICATION_TIMES.split(',').map((t) => t.trim())
    : undefined;

  const mergedConfig: TelegramAlertConfig = {
    ...DEFAULT_TELEGRAM_CONFIG,
    ...fileConfig,
    telegramBotToken: process.env.TELEGRAM_BOT_TOKEN || fileConfig.telegramBotToken || DEFAULT_TELEGRAM_CONFIG.telegramBotToken,
    telegramChatId: process.env.TELEGRAM_CHAT_ID || fileConfig.telegramChatId || DEFAULT_TELEGRAM_CONFIG.telegramChatId,
    times: envTimes || fileConfig.times || DEFAULT_TELEGRAM_CONFIG.times,
    timezone: process.env.NOTIFICATION_TIMEZONE || fileConfig.timezone || DEFAULT_TELEGRAM_CONFIG.timezone,
    minEdge: Number(process.env.NOTIFICATION_MIN_EDGE) || fileConfig.minEdge || DEFAULT_TELEGRAM_CONFIG.minEdge,
    enabled: fileConfig.enabled !== undefined ? fileConfig.enabled : true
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

  const result = await runAutomatedTelegramCheck({
    force: isForce,
    config: mergedConfig
  });

  if (!result.executed) {
    console.log(`⏱️ [Filtro Inteligente de Cuota] ${result.reason}`);
    console.log('🛑 Apagando en < 1 segundo sin consumir peticiones de The Odds API.');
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
