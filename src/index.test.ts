import { describe, expect, it } from "vitest";
import {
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
} from "./index";

const config = {
  apiUrl: "https://catalog.data.gov",
  query: "climate",
  orgSlug: "nasa",
  limit: 25,
};

const dataset = {
  identifier: "OCIO-Fitara-107",
  slug: "amazon-web-services-downscaled-climate-projections-nex-dcp30",
  title: "Amazon Web Services: Downscaled Climate Projections (NEX-DCP30)",
  description: "The NASA Earth Exchange downscaled climate projections dataset.",
  publisher: "AWS NEX",
  keyword: ["amazon-web-services", "aws", "climate", "earth-science"],
  theme: ["Earth Science"],
  last_harvested_date: "2025-08-04T13:35:12.398986",
  organization: {
    id: "f4ca4614-8901-409b-8553-2e994ad10023",
    name: "National Aeronautics and Space Administration",
    organization_type: "Federal Government",
    slug: "nasa",
  },
  distribution_titles: ["AWS NEX"],
  has_spatial: false,
  dcat: {
    accessLevel: "public",
    description: "The NASA Earth Exchange downscaled climate projections dataset.",
    distribution: [
      {
        title: "AWS NEX",
        downloadURL: "https://aws.amazon.com/nasa/nex/",
        format: "HTML",
        mediaType: "text/html",
      },
    ],
    identifier: "OCIO-Fitara-107",
    issued: "2015-06-01",
    landingPage: "https://aws.amazon.com/nasa/nex/",
    modified: "2025-03-31",
    publisher: { name: "AWS NEX" },
    title: "Amazon Web Services: Downscaled Climate Projections (NEX-DCP30)",
  },
};

describe("Data.gov dataset helpers", () => {
  it("builds ids", () => {
    expect(datasetSubjectId("OCIO-Fitara-107")).toBe("datagov.dataset:OCIO-Fitara-107");
    expect(parseDatasetSubjectId("datagov.dataset:OCIO-Fitara-107")).toBe("OCIO-Fitara-107");
    expect(() => parseDatasetSubjectId("datagov.dataset:bad#id")).toThrow(/expected id/);
  });

  it("maps records to subjects", () => {
    const subject = subjectFromRecord(config, dataset, "2026-05-29T20:10:00Z");
    expect(subject.id).toBe("datagov.dataset:OCIO-Fitara-107");
    expect(subject.kind).toBe("datagov.dataset");
    expect(subject.title).toBe("Amazon Web Services: Downscaled Climate Projections (NEX-DCP30)");
    expect(subject.status).toBe("done");
    expect(subject.native_status).toBe("public");
    expect(subject.assignee).toBe("National Aeronautics and Space Administration");
    expect(subject.priority).toBe(2);
    expect(subject.url).toBe("https://aws.amazon.com/nasa/nex/");
    expect(subject.custom?.identifier).toBe("OCIO-Fitara-107");
  });

  it("extracts dataset fields", () => {
    expect(datasetIdentifier(dataset)).toBe("OCIO-Fitara-107");
    expect(titleFromRecord(dataset)).toBe(dataset.title);
    expect(descriptionFromRecord(dataset)).toBe(dataset.description);
    expect(publisherFromRecord(dataset)).toBe("AWS NEX");
    expect(distributionsFromRecord(dataset)).toHaveLength(1);
    expect(landingPageFromRecord(config, { ...dataset, dcat: { ...dataset.dcat, landingPage: undefined } })).toBe("https://catalog.data.gov/dataset/amazon-web-services-downscaled-climate-projections-nex-dcp30");
    expect(nativeStatus(dataset)).toBe("public");
    expect(statusFromRecord({})).toBe("ready");
    expect(priorityFromRecord({ ...dataset, dcat: { ...dataset.dcat, distribution: [] } })).toBe(3);
  });

  it("labels and filters records", () => {
    expect(labelsFromRecord(dataset)).toEqual(["datagov", "data-gov", "dataset", "public", "org:nasa", "org-type:federal-government", "publisher:aws-nex", "theme:earth-science", "distribution", "harvested"]);
    expect(matchesConfiguredFilters({ ...config, localQuery: "climate projections" }, dataset)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, localQuery: "does-not-match" }, dataset)).toBe(false);
    expect(matchesFilters(config, dataset, { labels_all: ["datagov", "distribution"] })).toBe(true);
  });

  it("normalizes API responses", () => {
    expect(recordsFromSearchResponse({ results: [dataset] })).toEqual([dataset]);
    expect(recordsFromSearchResponse({})).toEqual([]);
  });
});
