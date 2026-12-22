"""Turn the three World Bank WDI extracts into one compact JSON keyed by ISO3, aligned to gdp.json's countries."""
import csv, json, sys, collections
raw = 'scripts/raw/'; gdp = json.load(open('src/data/gdp.json'))
YEARS = gdp['years']; codes = {c['c'] for c in gdp['countries']}
INDICATORS = {}
seen = collections.defaultdict(dict); names = {}
for f in ('wdi_1.csv', 'wdi_2.csv', 'wdi_3.csv'):
    rows = list(csv.reader(open(raw + f, encoding='utf-8-sig', errors='replace')))
    hdr = rows[0]; ys = [int(h[:4]) for h in hdr[4:]]
    for r in rows[1:]:
        if len(r) < 5 or not r[3]: continue          # footer / blank lines
        iso, name, code = r[1], r[2], r[3]
        names[code] = name
        if iso not in codes: continue                 # drop aggregates (World, income groups, regions)
        arr = [None] * len(YEARS)
        for y, v in zip(ys, r[4:]):
            if v not in ('..', '') and y in YEARS: arr[YEARS.index(y)] = round(float(v), 3)
        seen[code][iso] = arr
out = {'years': YEARS, 'names': names, 'series': {}}
for code, d in seen.items():
    out['series'][code] = {iso: arr for iso, arr in d.items() if any(v is not None for v in arr)}
    miss = sorted(codes - set(d))
    print(code, '| countries with data:', len(out['series'][code]), '| of our', len(codes), '| not in file:', miss[:6])
json.dump(out, open('src/data/sdg.json', 'w'), separators=(',', ':'))
