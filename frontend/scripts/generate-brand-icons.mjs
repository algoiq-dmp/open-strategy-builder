/**
 * Rasterise the vector brand icon (frontend/public/icon.svg) into the PNG
 * sizes referenced by the web manifest and app metadata.
 *
 * Run from frontend/:  node scripts/generate-brand-icons.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = fs.readFileSync(path.join(root, "public", "icon.svg"));

const outputs = [
  { file: "icon-192.png", size: 192 },
  { file: "icon-512.png", size: 512 },
  { file: "apple-icon.png", size: 180 },
  { file: "favicon-32x32.png", size: 32 },
];

for (const { file, size } of outputs) {
  const target = path.join(root, "public", file);
  await sharp(source, { density: 384 })
    .resize(size, size, { fit: "cover" })
    .png()
    .toFile(target);
  console.log(`generated public/${file} (${size}x${size})`);
}
