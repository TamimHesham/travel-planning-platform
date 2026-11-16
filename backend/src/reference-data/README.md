# GEN-12 reference data integration

The mandatory workbook GEN-12 requires setup data for airports, cities, countries
and supported currencies. Project PDF section 5.1 additionally requires the
provided attractions and unchanged reference identifiers; supported currencies
are the currency codes in Countries.csv. GEN-05 fixes list page size at 10.

## Ownership and authoritative data

Member 8 owns countries, cities, attractions and currency derivation. The existing
`data/reference-seed-data.json` remains unchanged and is the single packaged data
source. Its eight countries, eight cities and eight attractions were compared
with the local official Mock Data workbook and match exactly, including IDs.
Currencies are AED, EGP, EUR, GBP, JPY, SAR and USD (EUR is shared by two countries).

Member 2 exclusively owns Airport schema, mapper, airport dataset/seeder and tests.
Those files were not modified or executed. Existing shared airport read methods
and routes remain unchanged. Task 8's seed module now registers only its three
models and an unused constructor token for Airport: it does not initialize an
Airport model, collection or index. Airport setup remains a separately owned step.

## Public read-only API

ReferenceDataModule already exports ReferenceDataService. New methods/routes:

| Method | GET /api/reference-data/... | Optional filter |
| --- | --- | --- |
| listCountries | countries | page |
| listCities | cities | page, countryCode |
| listAttractions | attractions | page, cityId |
| listSupportedCurrencies | currencies | page |

Responses contain `{ items, total, page, pageSize: 10, totalPages }`. Country items
contain code/name/currency; cities contain city_id/name/country_code; attractions
contain attraction_id/name/city_id. Database IDs, timestamps and other fields are
not exposed. Rows are sorted by their official identifier with an ID tie-breaker.
Country filters normalize to uppercase; city identifiers match exactly after
trimming. Unknown fields, unsafe page values and malformed filters are rejected.
Final/empty pages can contain fewer than 10 rows.

Currencies are distinct sorted codes read from persisted Country records, then
paginated. No currency collection or competing static currency table exists.
Malformed stored currency codes cause an unavailable response rather than silent
conversion. Reads reflect persisted reference records, including any legitimate
additional records; seeding does not delete unrelated records to force a match.
No seed, update or delete endpoint is exposed. Swagger documents the new reads.

These access methods do not rewrite Members 2/3/6 consumers or free-text location
fields. Consumers should coordinate use of country.code, city.city_id,
attraction.attraction_id and currency codes; choosing reference IDs in their
workflows remains those members' integration work.

## Explicit, non-overwriting seeding policy

`validateReferenceData` rejects malformed data, unknown fields/datasets, airports,
noncanonical country/currency formats, duplicate identifiers and broken
country/city/attraction relationships. The CLI loads and validates before importing
Nest/configuration/Mongoose. The service validates again and snapshots approved
values before asynchronous operations.

`seed(data)` now means insert missing only:

1. Read all three sets of existing identifiers with projected reference fields.
2. Reject duplicate stored identifiers or any conflicting canonical field before
   any record writes. Production values are never silently reconciled.
3. Skip exact existing records, including their existing timestamps/extra fields.
4. Upsert only missing records with a full equality predicate and `$setOnInsert`.
   Automatic update timestamps are disabled; timestamps are supplied only for new
   inserts. There is no `$set`, delete, replacement, truncation or airport write.

The result reports mode, dataset counts, inserted and alreadyPresent. Repeated
identical runs are no-ops. Unrelated existing records/fields are preserved. The
existing unique indexes on code/city_id/attraction_id are a runtime prerequisite,
not proven by offline tests. The leader must verify them and use an approved
serialized setup window. A concurrent unique-key collision fails safely, without
an overwrite fallback. Seeding is NOT an all-or-nothing multi-collection
transaction: a later write failure may leave earlier missing records inserted.
Inspect and rerun; existing exact records will be skipped. No rollback is claimed.

No database seed was run during this integration. Before execution, the team
leader must approve the target environment/database, dataset and execution, check
existing records/indexes and coordinate Member 2's airport setup. The existing
`--execute` plus `CONFIRM_REFERENCE_SEED=YES` gates remain; default preview performs
no connection or writes. Execution also initializes only Task 8's schema models
and may initialize their own collections/indexes through Mongoose.

## Compiled JSON packaging without shared build edits

Bare TypeScript/Nest compilation does not currently copy the JSON asset. Shared
nest-cli.json, package scripts, app.module.ts and compiler configuration were not
changed. A Task 8-only release step now packages the original bytes:

```text
# After an approved successful build, from backend (not run in this task):
node -r ts-node/register src/reference-data/package-reference-data.ts dist/reference-data
```

Use the actual directory containing compiled validate-reference-data.js if the
build layout differs. The packager validates the source before writing, requires
a compiled loader at the destination, and copies to data/reference-seed-data.json
relative to that module. It accepts an identical existing asset and refuses to
overwrite a different one. Deploy the compiled reference-data directory together
with its data subdirectory; the runtime loader then needs no source checkout.

This is an explicit packaging step, not an automatic Nest asset hook. If the team
wants it automatic, the leader must approve a shared build/CI asset-copy hook for
this JSON. The helper itself does not require any shared configuration edit.
Production compilation remains blocked by missing installed dependencies; full
repository checking additionally reports owner test errors. No full application
build was attempted; only the isolated reference artifact was compiled and verified.

## Offline verification

```text
node --experimental-vm-modules node_modules/jest/bin/jest.js --config src/reference-data/jest.config.cjs --runInBand --no-cache --runTestsByPath src/reference-data/reference-data.service.spec.ts src/reference-data/reference-data.http.spec.ts src/reference-data/validate-reference-data.spec.ts src/reference-data/seed-reference-data.spec.ts src/reference-data/package-reference-data.spec.ts
node node_modules/typescript/bin/tsc --project src/reference-data/tsconfig.gen12.json
```

79 GEN-12 tests passed, with 453 existing admin/audit regression tests passed.
The focused no-emit TypeScript check passed. Full repository checking still
reports the same 13 unrelated missing-dependency/airline/hotel test typing errors.
Member 2's airport tests were left untouched and excluded from this test command.

Tests use offline model substitutes for Nest service/HTTP behavior. Packaging
verification actually compiles the pure validator into a checked temporary
directory, demonstrates the missing-asset failure, packages exact JSON bytes,
and runs the compiled loader from a separate working directory without source
files. Temporary artifacts are cleaned up only within their verified test root.
No seed CLI was connected to a database, no production AppModule/bootstrap or
environment configuration was loaded, and no shared output/build artifacts were
generated. HTTP tests initialized only their isolated test application.
Live database/index behavior and approved setup execution remain unverified.
