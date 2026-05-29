# animus-subject-datagov-datasets

Data.gov catalog datasets subject backend plugin for Animus.

This plugin uses the public Data.gov Catalog API to expose federal, state, local, and tribal government dataset metadata as Animus subjects.

## Usage

```sh
animus plugin install launchapp-dev/animus-subject-datagov-datasets
```

Optional environment:

- `DATAGOV_QUERY`: catalog search query, default `climate`
- `DATAGOV_ORG_SLUG`: organization slug filter, default `nasa`
- `DATAGOV_API_URL`: API base URL, default `https://catalog.data.gov`
- `DATAGOV_LOCAL_QUERY`: local post-fetch text filter
- `DATAGOV_LIMIT`: max datasets from 1 to 100, default `25`

## Development

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run manifest
```
