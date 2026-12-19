// Seed the UAP volume on the first release and restore the static files on later releases.
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

const root = process.env.DATA_DIR;
if (!root) throw new Error("Missing DATA_DIR for persistent artwork");
const volume = join(root, "feed-art");
const target = "dist/feed/generated";
const manifest = JSON.parse(
  await readFile("src/features/feed/generated-images.json", "utf8"),
);
const hashes = JSON.parse(
  await readFile("server/feed-art-hashes.json", "utf8"),
);
await Promise.all(
  [volume, target].map((dir) => mkdir(dir, { recursive: true })),
);

async function checked(path, expected) {
  const bytes = await readFile(path).catch((error) => {
    if (error.code !== "ENOENT") throw error;
  });
  if (bytes && createHash("sha256").update(bytes).digest("hex") === expected)
    return bytes;
}

async function install(file, bytes, expected) {
  const temp = file + "." + randomUUID();
  await writeFile(temp, bytes, { flag: "wx" });
  await rename(temp, file);
  if (!(await checked(file, expected)))
    throw new Error("Invalid artwork: " + file);
}

const pending = [...new Set(Object.values(manifest))];
async function sync() {
  while (pending.length) {
    const url = pending.pop();
    if (!/^\/feed\/generated\/[a-f0-9]{20}\.(webp|png)$/.test(url))
      throw new Error("Unverified artwork: " + url);
    const hash =
      hashes[url] ??
      createHash("sha256")
        .update(await readFile("dist" + url))
        .digest("hex");
    const stored = join(volume, hash + url.slice(url.lastIndexOf(".")));
    const file = "dist" + url;
    const [source, backup] = await Promise.all([
      checked(file, hash),
      checked(stored, hash),
    ]);
    if (!source && !backup) throw new Error("Missing artwork: " + url);
    if (!backup) await install(stored, source, hash);
    if (!source) await install(file, backup, hash);
  }
}
await Promise.all(Array.from({ length: 6 }, sync));
