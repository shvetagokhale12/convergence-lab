"""Turn the OWID/World Bank GDP-per-capita CSV into one compact JSON the app bundles."""
import csv, json, collections, sys
src = sys.argv[1]; out = sys.argv[2]
rows = list(csv.DictReader(open(src)))
years = list(range(1990, max(int(r['Year']) for r in rows) + 1))
by = collections.OrderedDict()
for r in rows:
    code = r['Code']
    if not code or (code.startswith('OWID_') and code != 'OWID_KOS') or r['Entity'].endswith('(WB)'):
        continue  # drop World / income-group / EU / World Bank regional aggregates, keep Kosovo
    d = by.setdefault(code, {'c': 'XKX' if code == 'OWID_KOS' else code, 'n': r['Entity'],
                             'r': r['World region according to OWID'] or 'Other', 'v': [None] * len(years)})
    v = r['GDP per capita']
    if v != '':
        d['v'][int(r['Year']) - years[0]] = round(float(v), 1)
countries = sorted(by.values(), key=lambda d: d['n'])
cov = {y: sum(1 for c in countries if c['v'][i] is not None) for i, y in enumerate(years)}
json.dump({'years': years, 'countries': countries, 'coverage': cov,
           'source': 'World Bank WDI NY.GDP.PCAP.PP.KD via Our World in Data (Eurostat, OECD, IMF, World Bank 2026)',
           'unit': 'international-$ at 2021 prices'}, open(out, 'w'), separators=(',', ':'))
print(len(countries), 'countries;', years[0], '-', years[-1]); print(cov)
print(collections.Counter(c['r'] for c in countries))
