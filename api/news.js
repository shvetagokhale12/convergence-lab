// Vercel serverless function: latest economy headlines for one country.
// The CDN caches each country for 24 hours, so every country refreshes about once a day.
const MAX_ITEMS = 6;

const decode = s => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
const tag = (xml, name) => { const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`)); return m ? decode(m[1]) : ''; };

export function parseRss(xml) {
  const items = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const block = m[1], link = tag(block, 'link'); let title = tag(block, 'title'); const source = tag(block, 'source');
    if (!/^https?:\/\//i.test(link) || !title) continue;
    if (source && title.endsWith(' - ' + source)) title = title.slice(0, -(source.length + 3));
    const d = new Date(tag(block, 'pubDate'));
    items.push({ title, link, source, date: isNaN(d) ? null : d.toISOString() });
    if (items.length >= MAX_ITEMS) break;
  }
  return items;
}

export default async function handler(req, res) {
  const raw = String((req.query && req.query.c) || '');
  const country = raw.replace(/[^\p{L}\p{M}\s.'’()-]/gu, '').trim().slice(0, 60);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (!country) { res.statusCode = 400; return res.end(JSON.stringify({ error: 'missing country' })); }
  try {
    const q = encodeURIComponent(`"${country}" economy OR GDP OR growth when:14d`);
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 7000);
    const r = await fetch(`https://news.google.com/rss/search?q=${q}&hl=en&gl=US&ceid=US:en`, { signal: ctl.signal, headers: { 'User-Agent': 'convergence-lab/1.0' } });
    clearTimeout(timer);
    if (!r.ok) throw new Error('upstream ' + r.status);
    const items = parseRss(await r.text());
    res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=172800');
    res.statusCode = 200;
    return res.end(JSON.stringify({ country, generatedAt: new Date().toISOString(), items }));
  } catch (e) {
    res.setHeader('Cache-Control', 'public, s-maxage=300');
    res.statusCode = 200;
    return res.end(JSON.stringify({ country, generatedAt: new Date().toISOString(), items: [], error: 'unavailable' }));
  }
}
