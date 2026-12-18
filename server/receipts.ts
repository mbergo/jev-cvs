import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

/** Where finished receipts are kept, for everyone who can open the studio. Mount a volume here. */
export const RECEIPTS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  process.env.RECEIPTS_DIR?.trim() || "logs/receipts"
);

const NAME = /^[A-Za-z0-9_-]+\.(json|txt)$/;

export async function saveReceipt(format: "json" | "txt", source: string, content: string, at = new Date()): Promise<string> {
  const stem = source.replace(/\.[^.]*$/, "").replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "prompts";
  const stamp = at.toISOString().slice(0, 19).replace(/:/g, "-");
  const name = `${stamp}_${stem}_${crypto.randomBytes(2).toString("hex")}.${format}`;
  await fs.promises.mkdir(RECEIPTS_DIR, { recursive: true });
  await fs.promises.writeFile(path.join(RECEIPTS_DIR, name), content, "utf8");
  return name;
}

/** Newest first: names start with the time. */
export async function listReceipts(): Promise<{ name: string; bytes: number }[]> {
  const names = await fs.promises.readdir(RECEIPTS_DIR).catch((err: NodeJS.ErrnoException) => {
    if (err.code === "ENOENT") return [] as string[];
    throw err;
  });
  return Promise.all(
    names.filter((n) => NAME.test(n)).sort().reverse()
      .map(async (name) => ({ name, bytes: (await fs.promises.stat(path.join(RECEIPTS_DIR, name))).size }))
  );
}

/** The file of a receipt, or null when the name is not one of ours. */
export const receiptPath = (name: string): string | null => (NAME.test(name) ? path.join(RECEIPTS_DIR, name) : null);
