import handler, { parseRss } from '../api/news.js';
const xml = `<rss><channel><item><title>India growth beats forecast - Reuters</title><link>https://example.com/a?x=1&amp;y=2</link><pubDate>Mon, 21 Dec 2026 08:00:00 GMT</pubDate><source url="https://reuters.com">Reuters</source></item>
<item><title><![CDATA[Bad "link" item]]></title><link>javascript:alert(1)</link></item><item><title>Second &amp; third</title><link>https://example.org/b</link><source>Mint</source></item></channel></rss>`;
console.log(parseRss(xml));
globalThis.fetch = async () => ({ ok: true, text: async () => xml });
const out = {}; const res = { setHeader: (k, v) => (out[k] = v), end: b => (out.body = JSON.parse(b)) };
await handler({ query: { c: 'Côte d’Ivoire<script>' } }, res); console.log(out['Cache-Control'], out.body.country, out.body.items.length);
globalThis.fetch = async () => { throw new Error('down'); };
await handler({ query: { c: 'India' } }, res); console.log(out['Cache-Control'], out.body.error);
