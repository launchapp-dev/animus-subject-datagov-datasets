import { definePlugin, PluginKind, type Subject, type SubjectBackend, type SubjectListParams, type SubjectStatus } from "@launchapp-dev/animus-plugin-sdk";

const NAME = "animus-subject-datagov-datasets";
const VERSION = "0.1.0";
const SUBJECT_KIND = "datagov.dataset";
const DEFAULT_API_URL = "https://catalog.data.gov";
const DEFAULT_QUERY = "climate";
const DEFAULT_ORG_SLUG = "nasa";

interface Config {
  apiUrl: string;
  query: string;
  orgSlug?: string;
  localQuery?: string;
  limit: number;
}

interface DcatDistribution {
  title?: string;
  description?: string;
  downloadURL?: string;
  accessURL?: string;
  format?: string;
  mediaType?: string;
}

interface DcatDataset {
  "@type"?: string;
  accessLevel?: string;
  accrualPeriodicity?: string;
  bureauCode?: string[];
  contactPoint?: { fn?: string; hasEmail?: string };
  description?: string;
  distribution?: DcatDistribution[];
  identifier?: string;
  issued?: string;
  keyword?: string[];
  landingPage?: string;
  modified?: string;
  programCode?: string[];
  publisher?: { name?: string };
  theme?: string[];
  title?: string;
}

interface DataGovDataset {
  identifier?: string;
  slug?: string;
  title?: string;
  description?: string;
  publisher?: string;
  keyword?: string[];
  theme?: string[];
  last_harvested_date?: string;
  harvest_record?: string;
  harvest_record_raw?: string;
  organization?: {
    id?: string;
    name?: string;
    organization_type?: string;
    slug?: string;
    logo?: string;
  };
  distribution_titles?: string[];
  popularity?: number;
  has_spatial?: boolean;
  spatial_centroid?: unknown;
  dcat?: DcatDataset;
}

interface DataGovSearchResponse {
  after?: string;
  results?: DataGovDataset[];
  sort?: string;
}

function optionalEnv(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  return raw === "" ? undefined : raw;
}

function normalizeBaseUrl(raw: string | undefined, fallback: string): string {
  return (raw ?? fallback).replace(/\/+$/, "");
}

function readPositiveInt(raw: string | undefined, fallback: number, max: number): number {
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 1) return fallback;
  return Math.min(value, max);
}

function readConfig(): Config {
  return {
    apiUrl: normalizeBaseUrl(optionalEnv("DATAGOV_API_URL"), DEFAULT_API_URL),
    query: optionalEnv("DATAGOV_QUERY") ?? DEFAULT_QUERY,
    orgSlug: optionalEnv("DATAGOV_ORG_SLUG") ?? DEFAULT_ORG_SLUG,
    localQuery: optionalEnv("DATAGOV_LOCAL_QUERY"),
    limit: readPositiveInt(optionalEnv("DATAGOV_LIMIT"), 25, 100),
  };
}

function encodePart(value: string): string {
  return encodeURIComponent(value);
}

function decodePart(value: string): string {
  return decodeURIComponent(value);
}

function normalizeLabelValue(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "unknown";
}

function datasetIdentifier(record: DataGovDataset): string {
  return record.identifier ?? record.dcat?.identifier ?? "";
}

function datasetSubjectId(identifier: string): string {
  return `${SUBJECT_KIND}:${encodePart(identifier)}`;
}

function parseDatasetSubjectId(id: string): string {
  const raw = id.startsWith(`${SUBJECT_KIND}:`) ? id.slice(`${SUBJECT_KIND}:`.length) : id;
  const value = decodePart(raw).trim();
  if (!value || value.includes("#")) throw new Error(`expected id '${SUBJECT_KIND}:<dataset-identifier>', got '${id}'`);
  return value;
}

function titleFromRecord(record: DataGovDataset): string {
  return record.title ?? record.dcat?.title ?? datasetIdentifier(record);
}

function descriptionFromRecord(record: DataGovDataset): string | undefined {
  return record.description ?? record.dcat?.description;
}

function publisherFromRecord(record: DataGovDataset): string | undefined {
  return record.publisher ?? record.dcat?.publisher?.name ?? record.organization?.name;
}

function accessLevelFromRecord(record: DataGovDataset): string {
  return normalizeLabelValue(record.dcat?.accessLevel ?? "dataset");
}

function distributionsFromRecord(record: DataGovDataset): DcatDistribution[] {
  return record.dcat?.distribution ?? [];
}

function landingPageFromRecord(config: Config, record: DataGovDataset): string | undefined {
  return record.dcat?.landingPage ?? (record.slug ? `${config.apiUrl}/dataset/${encodePart(record.slug)}` : undefined);
}

function nativeStatus(record: DataGovDataset): string {
  return accessLevelFromRecord(record);
}

function statusFromRecord(record: DataGovDataset): SubjectStatus {
  return datasetIdentifier(record) ? "done" : "ready";
}

function priorityFromRecord(record: DataGovDataset): number {
  if (record.dcat?.accessLevel === "public" && distributionsFromRecord(record).length > 0) return 2;
  return 3;
}

function labelsFromRecord(record: DataGovDataset): string[] {
  const labels = new Set<string>(["datagov", "data-gov", "dataset", nativeStatus(record)]);
  const orgSlug = record.organization?.slug;
  if (orgSlug) labels.add(`org:${normalizeLabelValue(orgSlug)}`);
  const orgType = record.organization?.organization_type;
  if (orgType) labels.add(`org-type:${normalizeLabelValue(orgType)}`);
  const publisher = publisherFromRecord(record);
  if (publisher) labels.add(`publisher:${normalizeLabelValue(publisher)}`);
  const theme = record.theme?.[0] ?? record.dcat?.theme?.[0];
  if (theme) labels.add(`theme:${normalizeLabelValue(theme)}`);
  if (distributionsFromRecord(record).length > 0) labels.add("distribution");
  if (record.last_harvested_date) labels.add("harvested");
  return [...labels];
}

function subjectFromRecord(config: Config, record: DataGovDataset, fetchedAt = new Date().toISOString()): Subject {
  const identifier = datasetIdentifier(record);
  return {
    id: datasetSubjectId(identifier),
    kind: SUBJECT_KIND,
    title: titleFromRecord(record),
    description: descriptionFromRecord(record),
    status: statusFromRecord(record),
    created_at: record.dcat?.issued ?? fetchedAt,
    updated_at: record.dcat?.modified ?? record.last_harvested_date ?? fetchedAt,
    labels: labelsFromRecord(record),
    assignee: record.organization?.name ?? publisherFromRecord(record),
    url: landingPageFromRecord(config, record),
    native_status: nativeStatus(record),
    priority: priorityFromRecord(record),
    custom: {
      identifier,
      slug: record.slug,
      publisher: publisherFromRecord(record),
      organization: record.organization,
      access_level: record.dcat?.accessLevel,
      keywords: record.keyword ?? record.dcat?.keyword,
      theme: record.theme ?? record.dcat?.theme,
      issued: record.dcat?.issued,
      modified: record.dcat?.modified,
      last_harvested_date: record.last_harvested_date,
      distribution_titles: record.distribution_titles,
      distributions: distributionsFromRecord(record),
      harvest_record: record.harvest_record,
      harvest_record_raw: record.harvest_record_raw,
      has_spatial: record.has_spatial,
      dcat: record.dcat,
      raw: record,
    },
  };
}

function recordsFromSearchResponse(response: DataGovSearchResponse): DataGovDataset[] {
  return response.results ?? [];
}

function matchesConfiguredFilters(config: Config, record: DataGovDataset): boolean {
  if (!config.localQuery) return true;
  const needle = config.localQuery.toLowerCase();
  const haystack = [
    datasetIdentifier(record),
    titleFromRecord(record),
    descriptionFromRecord(record),
    publisherFromRecord(record),
    record.organization?.name,
    record.organization?.slug,
    record.organization?.organization_type,
    record.keyword?.join(" "),
    record.theme?.join(" "),
    distributionsFromRecord(record).map((distribution) => [distribution.title, distribution.description, distribution.format, distribution.mediaType].filter(Boolean).join(" ")).join(" "),
  ].join(" ").toLowerCase();
  return haystack.includes(needle);
}

function matchesFilters(config: Config, record: DataGovDataset, params: SubjectListParams): boolean {
  if (!datasetIdentifier(record) || !matchesConfiguredFilters(config, record)) return false;
  const subject = subjectFromRecord(config, record);
  if (params.status && params.status.length > 0 && !params.status.includes(subject.status)) return false;
  if (params.assignee && params.assignee.length > 0 && (!subject.assignee || !params.assignee.includes(subject.assignee))) return false;
  const labels = new Set(subject.labels ?? []);
  if (params.labels_all && !params.labels_all.every((label) => labels.has(label))) return false;
  if (params.labels_any && params.labels_any.length > 0 && !params.labels_any.some((label) => labels.has(label))) return false;
  if (params.updated_since && new Date(subject.updated_at) < new Date(params.updated_since)) return false;
  return true;
}

class DataGovDatasetsClient {
  constructor(private readonly config: Config) {}

  async requestJson<T>(path: string, configure?: (url: URL) => void): Promise<T> {
    const url = new URL(`${this.config.apiUrl}${path}`);
    configure?.(url);
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": `${NAME}/${VERSION} (https://github.com/launchapp-dev/${NAME}; mailto:opensource@launchapp.dev)`,
      },
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`Data.gov Catalog API ${response.status} ${response.statusText}: ${text.slice(0, 500)}`);
    return JSON.parse(text) as T;
  }

  async search(query = this.config.query, limit = this.config.limit): Promise<DataGovDataset[]> {
    const response = await this.requestJson<DataGovSearchResponse>("/search", (url) => {
      url.searchParams.set("q", query);
      url.searchParams.set("per_page", String(limit));
      if (this.config.orgSlug) url.searchParams.set("org_slug", this.config.orgSlug);
    });
    return recordsFromSearchResponse(response);
  }

  async list(): Promise<DataGovDataset[]> {
    return this.search();
  }

  async get(identifier: string): Promise<DataGovDataset> {
    const records = await this.search(identifier, 10);
    const exact = records.find((record) => datasetIdentifier(record) === identifier || record.slug === identifier);
    if (!exact) throw new Error(`Data.gov dataset not found: ${identifier}`);
    return exact;
  }
}

function buildBackend(): SubjectBackend {
  let cached: { client: DataGovDatasetsClient; config: Config } | null = null;
  const runtime = (): { client: DataGovDatasetsClient; config: Config } => {
    if (!cached) {
      const config = readConfig();
      cached = { client: new DataGovDatasetsClient(config), config };
    }
    return cached;
  };
  return {
    async list(params) {
      const { client, config } = runtime();
      const records = await client.list();
      return {
        subjects: records.filter((record) => matchesFilters(config, record, params)).map((record) => subjectFromRecord(config, record)),
        next_cursor: null,
        fetched_at: new Date().toISOString(),
      };
    },
    async get(params) {
      const { client, config } = runtime();
      return subjectFromRecord(config, await client.get(parseDatasetSubjectId(params.id)));
    },
    schema() {
      return {
        kinds: [SUBJECT_KIND],
        status_values: ["ready", "in-progress", "blocked", "done", "cancelled"],
        supports_watch: false,
        supports_create: false,
        supports_pagination: false,
        native_status_values: ["dataset", "public", "restricted-public", "non-public"],
        status_dispatch_hints: [{ native_status: "public", status: "done" }],
        custom_fields: ["identifier", "slug", "publisher", "organization", "access_level", "keywords", "theme", "issued", "modified", "last_harvested_date", "distribution_titles", "distributions", "harvest_record", "harvest_record_raw", "has_spatial", "dcat", "raw"],
      };
    },
    async health() {
      try {
        const { client } = runtime();
        await client.list();
        return { status: "healthy", uptime_ms: null, memory_usage_bytes: null, last_error: null };
      } catch (err) {
        return { status: "unhealthy", uptime_ms: null, memory_usage_bytes: null, last_error: String(err) };
      }
    },
  };
}

export {
  DataGovDatasetsClient,
  accessLevelFromRecord,
  datasetIdentifier,
  datasetSubjectId,
  descriptionFromRecord,
  distributionsFromRecord,
  labelsFromRecord,
  landingPageFromRecord,
  matchesConfiguredFilters,
  matchesFilters,
  nativeStatus,
  parseDatasetSubjectId,
  priorityFromRecord,
  publisherFromRecord,
  recordsFromSearchResponse,
  statusFromRecord,
  subjectFromRecord,
  titleFromRecord,
};

const plugin = definePlugin({
  kind: PluginKind.SubjectBackend,
  name: NAME,
  version: VERSION,
  description: "Data.gov catalog datasets subject backend plugin for Animus",
  subject_kinds: [SUBJECT_KIND],
  env_required: [
    { name: "DATAGOV_QUERY", description: `Optional Data.gov catalog search query. Defaults to ${DEFAULT_QUERY}.`, required: false },
    { name: "DATAGOV_ORG_SLUG", description: `Optional Data.gov organization slug filter. Defaults to ${DEFAULT_ORG_SLUG}.`, required: false },
    { name: "DATAGOV_API_URL", description: `Optional Data.gov Catalog API base URL. Defaults to ${DEFAULT_API_URL}.`, required: false },
    { name: "DATAGOV_LOCAL_QUERY", description: "Optional local text query applied to datasets after fetch.", required: false },
    { name: "DATAGOV_LIMIT", description: "Optional maximum dataset count from 1 to 100. Defaults to 25.", required: false },
  ],
  impl: buildBackend(),
});

function isDirectRun(): boolean {
  const entry = process.argv[1] ?? "";
  return entry.endsWith("index.cjs") || entry.endsWith("index.js") || entry.endsWith(NAME);
}

if (isDirectRun()) {
  plugin.run().catch((err) => {
    process.stderr.write(`[${NAME}] fatal: ${String(err)}\n`);
    process.exit(1);
  });
}
