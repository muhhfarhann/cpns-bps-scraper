import { scrapeAll } from '../scraper.js';

export default async function handler(req, res) {
  if (req.method !== 'POST' && req.method !== 'GET') {
    res.status(405).json({ error: 'Metode tidak diizinkan' });
    return;
  }
  try {
    const data = await scrapeAll();
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json(data);
  } catch (err) {
    res.status(500).json({ error: err.message || 'Kesalahan server' });
  }
}
