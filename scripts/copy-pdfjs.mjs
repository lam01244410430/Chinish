import { access, cp, mkdir } from "node:fs/promises";
import path from "node:path";

const source = path.resolve("node_modules/pdfjs-dist");
const destination = path.resolve("public/pdfjs");

await mkdir(destination, { recursive: true });
await cp(
  path.join(source, "legacy/build/pdf.worker.min.mjs"),
  path.join(destination, "pdf.worker.min.mjs"),
  { force: true },
);
await cp(
  path.join(source, "legacy/build/pdf.min.mjs"),
  path.join(destination, "pdf.min.mjs"),
  { force: true },
);
await cp(
  path.join(source, "legacy/web/pdf_viewer.mjs"),
  path.join(destination, "pdf_viewer.mjs"),
  { force: true },
);

for (const directory of ["cmaps", "standard_fonts", "wasm"]) {
  const from = path.join(source, directory);
  try {
    await access(from);
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") continue;
    throw error;
  }
  await cp(from, path.join(destination, directory), { recursive: true, force: true });
}
