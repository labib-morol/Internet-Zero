/* global process */
// Regenerates docs/world-format/schema/*.json from the Zod schemas (Zod is the
// single source of truth). Run after `pnpm build`: `pnpm schema:export`.
import { writeFileSync } from "node:fs";
import { worldFormatJsonSchema } from "../packages/schema/dist/index.js";

for (const [name, schema] of Object.entries(worldFormatJsonSchema())) {
  writeFileSync(`docs/world-format/schema/${name}.json`, JSON.stringify(schema, null, 2) + "\n");
}
process.stdout.write("world-format JSON schemas exported\n");
