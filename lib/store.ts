import "server-only";
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { BlobPreconditionFailedError, get, put } from "@vercel/blob";
import { applyOps, normaliseData } from "./ops";
import { emptyData, type Data, type Op } from "./types";

/**
 * Each person's goals live in their own private JSON document, keyed by a hash of their
 * lower-case email (the identity the ZINGUL pass gives us), so no one can read another's.
 */
export const storageMode = (): "blob" | "file" =>
  process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID ? "blob" : "file";

const key = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex").slice(0, 40);
const blobPath = (email: string) => `goals/users/${key(email)}.json`;
const filePath = (email: string) =>
  process.env.VERCEL ? `/tmp/goals-${key(email)}.json` : path.join(process.cwd(), ".data", `${key(email)}.json`);

const strongEtag = (etag: string | null | undefined) => (etag ? etag.replace(/^W\//, "") : null);

async function readBlob(email: string): Promise<{ data: Data; etag: string | null }> {
  const res = await get(blobPath(email), { access: "private", useCache: false });
  if (!res || res.statusCode !== 200) return { data: emptyData(), etag: null };
  const text = await new Response(res.stream).text();
  return { data: normaliseData(JSON.parse(text)), etag: strongEtag(res.blob.etag) };
}

async function writeBlob(email: string, data: Data, etag: string | null) {
  await put(blobPath(email), JSON.stringify({ ...data, email: email.toLowerCase() }), {
    access: "private",
    contentType: "application/json",
    addRandomSuffix: false,
    cacheControlMaxAge: 60,
    // Create it if it is new, otherwise overwrite exactly the version we read.
    ...(etag ? { allowOverwrite: true, ifMatch: etag } : { allowOverwrite: false }),
  });
}

async function readFile(email: string): Promise<Data> {
  try {
    return normaliseData(JSON.parse(await fs.readFile(filePath(email), "utf8")));
  } catch {
    return emptyData();
  }
}

export async function readData(email: string): Promise<Data> {
  return storageMode() === "blob" ? (await readBlob(email)).data : readFile(email);
}

/** Applies changes to the latest stored copy, retrying if another device saved in between. */
export async function mutate(email: string, ops: Op[]): Promise<Data> {
  if (storageMode() === "file") {
    const next = applyOps(await readFile(email), ops);
    await fs.mkdir(path.dirname(filePath(email)), { recursive: true });
    await fs.writeFile(filePath(email), JSON.stringify(next, null, 2));
    return next;
  }
  for (let attempt = 0; attempt < 6; attempt++) {
    const { data, etag } = await readBlob(email);
    const next = applyOps(data, ops);
    if (next === data) return data;
    try {
      await writeBlob(email, next, etag);
      return next;
    } catch (err) {
      if (err instanceof BlobPreconditionFailedError || (!etag && /already exists/i.test(String(err)))) {
        await new Promise((r) => setTimeout(r, 40 + Math.random() * 120 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
  throw new Error("Could not save because of many changes at once. Please try again.");
}
