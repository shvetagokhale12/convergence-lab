# Convergence Lab

Interactive test of **conditional convergence** (Solow / Barro) across ~199 economies.

- Data: World Bank WDI `NY.GDP.PCAP.PP.KD` via Our World in Data, bundled as `src/data/gdp.json` (rebuild with `scripts/build_data.py`).
- Model: growth on log starting income plus region effects (OLS, verified against statsmodels). Raw slope shown as a baseline.
- Views: scatter, bars, histogram, donut, lines, with region and G20 slicers; Solow simulator; per-country 2030 target check.
- News: `api/news.js` (Vercel Function) returns economy headlines per country, cached at the CDN for 24 h.

```
npm install
npm run dev      # app
npm test         # stats and Solow checks
```
