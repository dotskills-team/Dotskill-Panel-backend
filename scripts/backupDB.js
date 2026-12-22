/**
 * Full database backup — dumps every collection of the DB in .env DB_URL
 * to NDJSON files (Mongo Extended JSON) under <repo-root>/backup/<timestamp>/.
 *
 * Usage:  node scripts/backupDB.js
 *
 * Also prints per-role user counts (RBAC migration inventory) and writes
 * manifest.json with collection counts for integrity verification.
 */
const fs = require("fs");
const path = require("path");
const dotenv = require("dotenv");
const { MongoClient, ObjectId, Long, Binary, Decimal128, Int32 } = require("mongodb");

dotenv.config({ path: path.join(__dirname, "..", ".env") });

const uri = process.env.DB_URL;
if (!uri) {
  console.error("DB_URL not found in .env");
  process.exit(1);
}

const repoRoot = path.join(__dirname, "..", "..");
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const outDir = path.join(repoRoot, "backup", stamp);

/** Convert a BSON value to Mongo Extended JSON so the dump can be restored as-is. */
function toEJSON(value) {
  if (value === null || value === undefined) return value;
  if (value instanceof ObjectId) return { $oid: value.toHexString() };
  if (value instanceof Date) return { $date: value.toISOString() };
  if (value instanceof Long) return { $numberLong: value.toString() };
  if (value instanceof Int32) return { $numberInt: value.toString() };
  if (value instanceof Decimal128) return { $numberDecimal: value.toString() };
  if (value instanceof Binary) {
    return { $binary: { base64: value.buffer.toString("base64"), subType: value.subType.toString(16).padStart(2, "0") } };
  }
  if (value && value._bsontype === "RegExp") {
    return { $regularExpression: { pattern: value.source, options: value.options } };
  }
  if (Array.isArray(value)) return value.map(toEJSON);
  if (typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = toEJSON(v);
    return out;
  }
  return value;
}

function countLines(file) {
  const content = fs.readFileSync(file, "utf8");
  if (!content) return 0;
  return content.split("\n").filter((l) => l.trim().length > 0).length;
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 20000 });
  await client.connect();
  const db = client.db();
  const dbName = db.databaseName;
  console.log(`Connected to: ${dbName}`);
  console.log(`Backup dir:   ${outDir}\n`);

  const collections = (await db.listCollections().toArray())
    .map((c) => c.name)
    .filter((n) => !n.startsWith("system."))
    .sort();

  const manifest = { database: dbName, startedAt: new Date().toISOString(), collections: {} };

  for (const name of collections) {
    const coll = db.collection(name);
    const expected = await coll.countDocuments();
    const file = path.join(outDir, `${name.replace(/[\/\\]/g, "__")}.ndjson`);
    const stream = fs.createWriteStream(file, { encoding: "utf8" });
    let written = 0;

    const cursor = coll.find({}, { batchSize: 500 });
    for await (const doc of cursor) {
      if (written > 0) stream.write("\n");
      stream.write(JSON.stringify(toEJSON(doc)));
      written++;
    }
    await new Promise((resolve, reject) => {
      stream.end((err) => (err ? reject(err) : resolve()));
    });

    const verified = countLines(file);
    const ok = verified === expected;
    manifest.collections[name] = { count: expected, written, verified, ok, file: path.basename(file) };
    console.log(`${ok ? "OK " : "FAIL"} ${name.padEnd(40)} docs=${expected} lines=${verified}`);
    if (!ok) throw new Error(`Integrity check failed for collection "${name}"`);
  }

  // RBAC inventory: distinct role values currently present on users
  const users = db.collection("users");
  const roles = await users
    .aggregate([{ $group: { _id: "$role", count: { $sum: 1 } } }, { $sort: { count: -1 } }])
    .toArray();
  manifest.userRoles = roles.map((r) => ({ role: r._id ?? null, count: r.count }));
  console.log("\n--- users.role distinct values ---");
  for (const r of manifest.userRoles) console.log(`  ${String(r.role).padEnd(30)} ${r.count}`);

  manifest.finishedAt = new Date().toISOString();
  fs.writeFileSync(path.join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2));
  console.log(`\nBackup complete: ${collections.length} collections -> ${outDir}`);
  await client.close();
}

main().catch((err) => {
  console.error("BACKUP FAILED:", err);
  process.exit(1);
});
