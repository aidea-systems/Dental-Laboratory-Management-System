// What the backup and the restore share: the encryption, and how a table is read, written
// and compared.
//
// A backup is a folder:
//
//   backup.json     not secret: the format, the salt of the key, and a short text
//                   encrypted with the key, so that a wrong passphrase is noticed at once
//   manifest.enc    what the backup holds: every table with its columns, its number of
//                   rows and a checksum; every file with its size and SHA-256
//   db/NNN.enc      one table each, a row per line as JSON
//   files/NNN.enc   one stored file each
//
// Everything but backup.json is encrypted with AES-256-GCM under a key made from the
// passphrase (scrypt). Whoever holds the folder without the passphrase learns how many
// tables and files there are and roughly how big they are, and nothing else.

import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from "node:crypto";

export const FORMAT = 1;
const KDF = { N: 2 ** 15, r: 8, p: 1 };
const CHECK_TEXT = "dental-lab-backup";
export const MIN_PASSPHRASE_LENGTH = 20;

/** A reason to stop that is the operator's to fix; its sentence is safe to log. */
export class BackupProblem extends Error {}

export function newSalt() {
  return randomBytes(16).toString("base64");
}

export function deriveKey(passphrase, salt) {
  if (typeof passphrase !== "string" || passphrase.length < MIN_PASSPHRASE_LENGTH) {
    throw new BackupProblem(
      `The passphrase needs at least ${MIN_PASSPHRASE_LENGTH} characters (BACKUP_PASSPHRASE).`,
    );
  }
  return scryptSync(passphrase, Buffer.from(salt, "base64"), 32, {
    ...KDF,
    maxmem: 128 * KDF.N * KDF.r * 2,
  });
}

/** iv (12 bytes), ciphertext, tag (16 bytes). */
export function encrypt(plain, key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  return Buffer.concat([iv, cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
}

/** Refuses anything that was changed after it was encrypted, or a wrong key. */
export function decrypt(sealed, key) {
  if (sealed.length < 28) throw new BackupProblem("A file of the backup is cut short.");
  const decipher = createDecipheriv("aes-256-gcm", key, sealed.subarray(0, 12));
  decipher.setAuthTag(sealed.subarray(sealed.length - 16));
  try {
    return Buffer.concat([
      decipher.update(sealed.subarray(12, sealed.length - 16)),
      decipher.final(),
    ]);
  } catch {
    throw new BackupProblem(
      "A file of the backup cannot be opened: the passphrase is wrong, or the file was changed.",
    );
  }
}

export function header(key, salt, createdAt) {
  return {
    format: FORMAT,
    createdAt,
    salt,
    kdf: { name: "scrypt", ...KDF },
    check: encrypt(Buffer.from(CHECK_TEXT), key).toString("base64"),
  };
}

/** The key of a backup, from its header and the passphrase; says so when it is wrong. */
export function keyFromHeader(head, passphrase) {
  if (head?.format !== FORMAT) {
    throw new BackupProblem(
      "This folder is not a backup of this application, or of a newer version.",
    );
  }
  const key = deriveKey(passphrase, head.salt);
  let opened;
  try {
    opened = decrypt(Buffer.from(head.check, "base64"), key).toString();
  } catch {
    opened = "";
  }
  if (opened !== CHECK_TEXT)
    throw new BackupProblem("The passphrase is not the one of this backup.");
  return key;
}

export const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

const quote = (name) => `"${String(name).replaceAll('"', '""')}"`;
export const tableName = (table) => `${quote(table.schema)}.${quote(table.name)}`;

/**
 * The same session settings on both sides, so that a date, a number or a byte string is
 * written as the same text when the source is read and when the copy is checked.
 */
export async function prepareSession(client) {
  await client.query(
    `set timezone = 'UTC'; set datestyle = 'ISO, YMD'; set intervalstyle = 'iso_8601';
     set extra_float_digits = 3; set bytea_output = 'hex'; set statement_timeout = 0`,
  );
}

/** Of Supabase Auth, what a restored laboratory needs to sign in: logins and devices. */
const AUTH_TABLES = ["users", "identities", "mfa_factors"];

/** Every table of the application, and the logins. Not Storage: files are copied apart. */
export async function listTables(client) {
  const { rows } = await client.query(
    `select n.nspname as schema, c.relname as name
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where c.relkind = 'r'
       and (n.nspname in ('public', 'private') or (n.nspname = 'auth' and c.relname = any($1)))
     order by case n.nspname when 'auth' then 0 else 1 end, n.nspname, c.relname`,
    [AUTH_TABLES],
  );
  return rows;
}

/** The columns that are stored (a generated column is worked out again by the database). */
export async function columnsOf(client, table) {
  const { rows } = await client.query(
    `select a.attname as name, format_type(a.atttypid, a.atttypmod) as type
     from pg_attribute a
     where a.attrelid = $1::regclass and a.attnum > 0 and not a.attisdropped
       and a.attgenerated = ''
     order by a.attnum`,
    [tableName(table)],
  );
  return rows;
}

const columnList = (columns) => columns.map((column) => quote(column.name)).join(", ");

/**
 * How many rows, and a sum over a hash of every row. The sum does not depend on the
 * order of the rows, so the source and a restored copy give the same pair exactly when
 * they hold the same rows.
 */
export async function tableChecksum(client, table, columns) {
  const { rows } = await client.query(
    `select count(*)::text as rows,
            coalesce(sum(('x' || substr(md5(row_to_json(d)::text), 1, 15))::bit(60)::bigint), 0)::text as sum
     from (select ${columnList(columns)} from ${tableName(table)}) d`,
  );
  return rows[0];
}

/** Every row of a table as a line of JSON, read a few thousand at a time. */
export async function readTable(client, table, columns) {
  const lines = [];
  await client.query(
    `declare backup_rows no scroll cursor for
     select row_to_json(d)::text as line from (select ${columnList(columns)} from ${tableName(table)}) d`,
  );
  for (;;) {
    const { rows } = await client.query("fetch 2000 from backup_rows");
    for (const row of rows) lines.push(row.line);
    if (rows.length < 2000) break;
  }
  await client.query("close backup_rows");
  return lines;
}

/** Puts rows back, a few hundred per statement. Triggers must be off (the caller's job). */
export async function writeTable(client, table, columns, lines) {
  const list = columnList(columns);
  for (let start = 0; start < lines.length; start += 500) {
    const batch = `[${lines.slice(start, start + 500).join(",")}]`;
    await client.query(
      `insert into ${tableName(table)} (${list}) overriding system value
       select ${list} from json_populate_recordset(null::${tableName(table)}, $1::json)`,
      [batch],
    );
  }
}

export async function listSequences(client) {
  const { rows } = await client.query(
    `select schemaname as schema, sequencename as name, last_value::text as last_value
     from pg_sequences where schemaname in ('public', 'private') order by 1, 2`,
  );
  return rows;
}

/** The files Storage holds, read from its own table: bucket, path, size, type. */
export async function listStoredFiles(client) {
  const { rows } = await client.query(
    `select o.bucket_id as bucket, o.name,
            coalesce(o.metadata ->> 'mimetype', 'application/octet-stream') as content_type
     from storage.objects o
     where o.name is not null
     order by o.bucket_id, o.name`,
  );
  return rows;
}

/** Only the host of an address: enough to say where, with no password in it. */
export function hostOf(url) {
  try {
    return new URL(url).host;
  } catch {
    return "unknown";
  }
}

export function number(index) {
  return String(index).padStart(6, "0");
}
