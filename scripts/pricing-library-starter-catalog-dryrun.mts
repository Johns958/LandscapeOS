import { runCatalogImport } from "./pricing-library-starter-catalog-import.mts";

runCatalogImport({ apply: false }).catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Starter catalog dry-run failed: ${message}`);
  process.exitCode = 1;
});
