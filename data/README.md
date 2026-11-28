# Bundled data

## hdb-resale-bedok.csv

A frozen slice of **Resale flat prices based on registration date from Jan-2017 onwards**
(HDB, data.gov.sg): the 100 most recent registered resale transactions in **BEDOK** at the
time of access — all of them `2026-11`. Ten columns projected from the API payload; numeric
columns (`floor_area_sqm`, `lease_commence_date`, `resale_price`) written as bare numbers so
the engine's CSV reader types them as numbers (property P23). Prices are SGD.

Contains information from Resale flat prices based on registration date from Jan-2017 onwards
accessed on 2026-11-28 from data.gov.sg which is made available under the terms of the
Singapore Open Data Licence version 1.0 https://data.gov.sg/open-data-licence

The licence permits personal and commercial reuse; this notice is the required attribution and
does not imply endorsement by HDB or data.gov.sg.

Provenance query (resource `d_8b84c4ee58e3cfc0ece0d773c8ca6abc`):

```
https://data.gov.sg/api/action/datastore_search?resource_id=d_8b84c4ee58e3cfc0ece0d773c8ca6abc&filters={"town":"BEDOK"}&limit=100&sort=month desc
```

Regenerate and verify with `node tools/fetch-hdb-slice.cjs` (writes the same projection from the
live datastore; the committed file stays frozen so the demo and its tests are deterministic).
The slice is consumed by `examples/resale-scan.stack.json`; the attribution is also printed on
the rendered page itself.

## greenhouse.csv

Synthetic sensor readings for the `greenhouse-ward` example. No personal data, no external source.