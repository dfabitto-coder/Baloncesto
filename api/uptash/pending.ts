import { Redis } from '@upstash/redis';

// Inicializamos Redis con las variables de entorno de Vercel
const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL || process.env.UPSTASH_URL || '',
  token: process.env.UPSTASH_REDIS_REST_TOKEN || process.env.UPSTASH_TOKEN || '',
});

export default async function handler(req: any, res: any) {
  // Configuración de CORS para evitar bloqueos desde el navegador
  res.setHeader('Access-Control-Allow-Credentials', true);
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader('Access-Control-Allow-Headers', 'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version');

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  try {
    // GET: La App pide las apuestas que guardó el Bot
    if (req.method === 'GET') {
      const data = await redis.get('nba:pending_bets');
      return res.status(200).json(data || []);
    } 
    
    // DELETE: La App avisa que ya las guardó en el celular y limpia la nube
    if (req.method === 'DELETE') {
      await redis.del('nba:pending_bets');
      return res.status(200).json({ success: true, message: 'Pendientes eliminados de la nube' });
    }

    return res.status(405).json({ error: 'Método no permitido' });
  } catch (error: any) {
    console.error('Error en API Uptash Pending:', error);
    return res.status(500).json({ error: error.message || 'Error interno del servidor' });
  }
}
