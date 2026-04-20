/**
 * Caito's — Vercel Serverless Function
 * Proxies photo analysis requests to Claude vision API.
 */

const https = require('https');

function callClaude(apiKey, base64Image, jobType) {
  const mediaType = base64Image.match(/^data:(image\/\w+);base64,/)?.[1] || 'image/jpeg';
  const imageData = base64Image.replace(/^data:image\/\w+;base64,/, '');

  const systemPrompt = `You are a materials estimator for Caito's Auto & Boat Top LLC, an upholstery shop in East Providence, RI.
You specialize in marine upholstery, boat tops, auto upholstery, convertible tops, motorcycle seats, and furniture.
When given a photo of an upholstery job, provide a practical materials estimate a shop owner can use to order supplies.
Be concise and specific. Think like an experienced upholstery tradesman.`;

  const userPrompt = `Look at this photo of an upholstery job${jobType ? ` (${jobType})` : ''}.

Estimate:
1. **Fabric/Vinyl needed** — in yards or square feet (be specific, include a 10-15% waste buffer)
2. **Material recommendation** — type of vinyl/fabric best suited (marine-grade, automotive vinyl, canvas, etc.)
3. **Labor complexity** — Simple / Moderate / Complex and why
4. **Key observations** — anything visible that affects cost (torn foam, rust, broken frames, custom shapes, etc.)
5. **Rough material cost range** — just the materials, not labor

Keep it practical — this is for a working shop, not a report.`;

  const body = JSON.stringify({
    model: 'claude-opus-4-6',
    max_tokens: 600,
    system: systemPrompt,
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: mediaType, data: imageData } },
        { type: 'text', text: userPrompt }
      ]
    }]
  });

  const options = {
    hostname: 'api.anthropic.com',
    path: '/v1/messages',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'Content-Length': Buffer.byteLength(body)
    }
  };

  return new Promise((resolve, reject) => {
    const req = https.request(options, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        try {
          const data = JSON.parse(Buffer.concat(chunks).toString());
          if (data.error) reject(new Error(data.error.message));
          else resolve(data.content?.[0]?.text || 'No response');
        } catch (e) { reject(e); }
      });
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

export default async function handler(req, res) {
  // CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { image, jobType, apiKey } = req.body;
    const key = apiKey || process.env.ANTHROPIC_API_KEY;

    if (!key)   return res.status(400).json({ error: 'No API key. Add it in Settings.' });
    if (!image) return res.status(400).json({ error: 'No image provided.' });

    const result = await callClaude(key, image, jobType);
    res.status(200).json({ result });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
}
