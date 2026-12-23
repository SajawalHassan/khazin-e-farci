import Typesense from "typesense";

export function getTypesenseClient() {
  return new Typesense.Client({
    nodes: [
      {
        host: process.env.TYPESENSE_HOST ?? "localhost",
        port: Number(process.env.TYPESENSE_PORT ?? 8108),
        protocol: process.env.TYPESENSE_PROTOCOL ?? "http",
      },
    ],
    apiKey: process.env.TYPESENSE_API_KEY ?? "xyz",
    connectionTimeoutSeconds: 5,
  });
}

export const POEM_COLLECTION = process.env.TYPESENSE_COLLECTION ?? "khazin_poems";

export const poemCollectionSchema = {
  name: POEM_COLLECTION,
  fields: [
    { name: "id", type: "string" },
    { name: "poem_id", type: "int32" },
    { name: "poet_id", type: "int32" },
    { name: "poet_slug", type: "string", facet: true },
    { name: "poet_name", type: "string", facet: true },
    { name: "category_title", type: "string", optional: true },
    { name: "title_fa", type: "string" },
    { name: "full_title_fa", type: "string", optional: true },
    { name: "full_url", type: "string" },
    { name: "text_fa", type: "string" },
    { name: "summary_fa", type: "string", optional: true },
    { name: "metre", type: "string", optional: true, facet: true },
    { name: "century_ah", type: "int32", optional: true, facet: true },
    // translation-ready fields (empty for now)
    { name: "title_en", type: "string", optional: true },
    { name: "text_en", type: "string", optional: true },
    { name: "title_ur", type: "string", optional: true },
    { name: "text_ur", type: "string", optional: true },
    { name: "has_en", type: "bool", optional: true, facet: true },
    { name: "has_ur", type: "bool", optional: true, facet: true },
  ],
  default_sorting_field: "poem_id",
};
