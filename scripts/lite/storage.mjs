// A stand-in for the Supabase Storage API, for the Docker-free local stack only.
//
// It answers the requests this application and its tests make, with the same paths and
// bodies: resumable uploads (the TUS protocol), plain uploads, download links, downloads,
// listing and deleting. One row per object is kept in `storage.objects`, as on Supabase.
//
// What matters for the tests: every question "may this person write / read / delete this
// object?" is put to Postgres as that person, so the real policies of the migrations give
// the answer. As on Supabase, a write is first tried as the caller and rolled back; the
// object is recorded by the service itself once all its bytes have arrived.
//
// It is NOT a security component and must never be deployed. Differences that matter:
//   * the bytes are kept in memory and vanish when the stack stops;
//   * an unfinished resumable upload is kept until the stack stops (Supabase: 24 hours);
//   * no public buckets, no image resizing, no move or copy, no multipart form uploads;
//   * error texts are close to those of Supabase, not identical. Do not test for them.

import { randomUUID } from "node:crypto";
import { signJwt, verifyJwt } from "./auth.mjs";

const TUS_VERSION = "1.0.0";
const OFFSET_STREAM = "application/offset+octet-stream";
const API_ROLES = new Set(["anon", "authenticated", "service_role"]);
/** Nothing larger than this is taken, whatever a bucket allows: it all sits in memory. */
const HARD_LIMIT_BYTES = 256 * 1024 * 1024;

class StorageFailure extends Error {
  /**
   * @param {number} status  HTTP status
   * @param {string} error   short name, as Supabase gives it
   * @param {string} message
   * @param {string} [code]  the status named in the body, where Supabase's differs
   */
  constructor(status, error, message, code) {
    super(message);
    this.status = status;
    this.error = error;
    this.code = code ?? String(status);
  }
}

const notFound = () => new StorageFailure(400, "not_found", "Object not found", "404");

function translate(error) {
  if (error instanceof StorageFailure) return error;
  if (error?.code === "42501") {
    return new StorageFailure(
      403,
      "Unauthorized",
      "new row violates row-level security policy",
      "403",
    );
  }
  if (error?.code === "23505") {
    return new StorageFailure(409, "Duplicate", "The resource already exists", "409");
  }
  return error;
}

function readBody(request, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(
          new StorageFailure(
            413,
            "Payload too large",
            "The object exceeded the maximum allowed size",
          ),
        );
        request.resume();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => resolve(Buffer.concat(chunks)));
    request.on("error", reject);
  });
}

async function readJson(request) {
  const body = await readBody(request, 1_000_000);
  if (body.length === 0) return {};
  try {
    return JSON.parse(body.toString("utf8"));
  } catch {
    throw new StorageFailure(400, "invalid_request", "The body is not valid JSON");
  }
}

/** `Upload-Metadata: bucketName <base64>,objectName <base64>,...` */
function parseUploadMetadata(header) {
  const values = {};
  for (const pair of String(header ?? "").split(",")) {
    const [key, encoded] = pair.trim().split(/\s+/);
    if (key) values[key] = encoded ? Buffer.from(encoded, "base64").toString("utf8") : "";
  }
  return values;
}

/**
 * @param {object} options
 * @param {import("pg").Pool} options.pool   connected as a database superuser
 * @param {string} options.jwtSecret         shared with the stand-in for Auth
 * @param {string} options.publishableKey
 * @param {string} options.secretKey
 * @param {string} options.publicUrl         `${apiUrl}/storage/v1`
 */
export function createStorage({ pool, jwtSecret, publishableKey, secretKey, publicUrl }) {
  /** The bytes of finished objects, by `bucket/name`. */
  const stored = new Map();
  /** Resumable uploads that are not finished yet, by id. */
  const uploads = new Map();

  // On Supabase the gateway turns the key and the session token into a database role.
  function callerOf(request) {
    const apiKey = String(request.headers.apikey ?? "");
    const given = String(request.headers.authorization ?? "").replace(/^bearer\s+/i, "");
    if (apiKey !== publishableKey && apiKey !== secretKey) {
      throw new StorageFailure(401, "Unauthorized", "Invalid API key");
    }
    if (given === secretKey || (!given && apiKey === secretKey)) return { role: "service_role" };
    if (!given || given === publishableKey) return { role: "anon" };
    const claims = verifyJwt(given, jwtSecret);
    if (!claims || !API_ROLES.has(claims.role)) {
      throw new StorageFailure(403, "Unauthorized", "Invalid or expired session token");
    }
    return claims;
  }

  /** Runs queries as the caller: their role and their claims, so Row Level Security applies. */
  async function asCaller(caller, run, { keep = true } = {}) {
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query(
        `select set_config('request.jwt.claims', $1, true),
                set_config('request.jwt.claim.sub', $2, true),
                set_config('role', $3, true)`,
        [JSON.stringify(caller), String(caller.sub ?? ""), caller.role],
      );
      const result = await run(client);
      await client.query(keep ? "commit" : "rollback");
      return result;
    } catch (error) {
      await client.query("rollback").catch(() => {});
      throw translate(error);
    } finally {
      client.release();
    }
  }

  async function bucketOf(id) {
    const found = await pool.query(
      "select id, public, file_size_limit from storage.buckets where id = $1",
      [id],
    );
    if (found.rowCount === 0)
      throw new StorageFailure(400, "Bucket not found", "Bucket not found", "404");
    return found.rows[0];
  }

  function sizeLimitOf(bucket) {
    const limit =
      bucket.file_size_limit === null ? HARD_LIMIT_BYTES : Number(bucket.file_size_limit);
    return Math.min(limit, HARD_LIMIT_BYTES);
  }

  const INSERT = `insert into storage.objects (bucket_id, name, owner, owner_id, metadata, version)
                  values ($1, $2, $3, $4, $5, $6)`;
  const OR_REPLACE = ` on conflict (bucket_id, name) do update
                       set metadata = excluded.metadata, version = excluded.version,
                           updated_at = now()`;

  /** "May the caller write this object?", asked the way Supabase asks: try it, then undo it. */
  async function assertMayWrite(caller, bucket, name, upsert) {
    await asCaller(
      caller,
      (db) =>
        db.query(INSERT + (upsert ? OR_REPLACE : ""), [
          bucket,
          name,
          caller.sub ?? null,
          caller.sub ?? null,
          {},
          "check",
        ]),
      { keep: false },
    );
  }

  /** All the bytes are here: record the object (as the service) and keep the bytes. */
  async function record({ caller, bucket, name, upsert, bytes, contentType, cacheControl }) {
    const version = randomUUID();
    const metadata = {
      eTag: `"${version}"`,
      size: bytes.length,
      mimetype: contentType || "application/octet-stream",
      cacheControl: cacheControl || "no-cache",
      lastModified: new Date().toISOString(),
      contentLength: bytes.length,
      httpStatusCode: 200,
    };
    try {
      const saved = await pool.query(`${INSERT}${upsert ? OR_REPLACE : ""} returning id`, [
        bucket,
        name,
        caller.sub ?? null,
        caller.sub ?? null,
        metadata,
        version,
      ]);
      stored.set(`${bucket}/${name}`, bytes);
      return saved.rows[0].id;
    } catch (error) {
      throw translate(error);
    }
  }

  /** The object's row, if the caller may read it. */
  async function visibleObject(caller, bucket, name) {
    const found = await asCaller(caller, (db) =>
      db.query(
        "select id, name, metadata from storage.objects where bucket_id = $1 and name = $2",
        [bucket, name],
      ),
    );
    return found.rows[0] ?? null;
  }

  function sendJson(response, status, payload) {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(payload));
  }

  async function sendObject(response, bucket, name, download) {
    const bytes = stored.get(`${bucket}/${name}`);
    const row = await pool.query(
      "select metadata from storage.objects where bucket_id = $1 and name = $2",
      [bucket, name],
    );
    if (!bytes || row.rowCount === 0) throw notFound();
    const headers = {
      "content-type": row.rows[0].metadata?.mimetype ?? "application/octet-stream",
      "content-length": String(bytes.length),
      "cache-control": row.rows[0].metadata?.cacheControl ?? "no-cache",
      etag: row.rows[0].metadata?.eTag ?? "",
    };
    if (download !== null) {
      const fileName = download || name.split("/").at(-1) || "download";
      const plain = fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
      headers["content-disposition"] =
        `attachment; filename="${plain}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
    }
    response.writeHead(200, headers);
    response.end(bytes);
  }

  // -------------------------------------------------------------------------------------
  // Download links
  // -------------------------------------------------------------------------------------

  function signedPath(bucket, name, expiresIn) {
    const seconds = Number(expiresIn);
    if (!Number.isFinite(seconds) || seconds < 1) {
      throw new StorageFailure(400, "invalid_request", "expiresIn must be a positive number");
    }
    const now = Math.floor(Date.now() / 1000);
    const token = signJwt({ url: `${bucket}/${name}`, iat: now, exp: now + seconds }, jwtSecret);
    const encoded = name.split("/").map(encodeURIComponent).join("/");
    return `/object/sign/${encodeURIComponent(bucket)}/${encoded}?token=${token}`;
  }

  async function signOne(request, response, bucket, name) {
    const caller = callerOf(request);
    const { expiresIn } = await readJson(request);
    await bucketOf(bucket);
    if (!(await visibleObject(caller, bucket, name))) throw notFound();
    sendJson(response, 200, { signedURL: signedPath(bucket, name, expiresIn) });
  }

  async function signMany(request, response, bucket) {
    const caller = callerOf(request);
    const { expiresIn, paths } = await readJson(request);
    await bucketOf(bucket);
    if (!Array.isArray(paths)) {
      throw new StorageFailure(400, "invalid_request", "paths must be a list");
    }
    const visible = await asCaller(caller, (db) =>
      db.query("select name from storage.objects where bucket_id = $1 and name = any($2)", [
        bucket,
        paths,
      ]),
    );
    const names = new Set(visible.rows.map((row) => row.name));
    sendJson(
      response,
      200,
      paths.map((path) =>
        names.has(path)
          ? { error: null, path, signedURL: signedPath(bucket, path, expiresIn) }
          : {
              error: "Either the object does not exist or you do not have access to it",
              path,
              signedURL: null,
            },
      ),
    );
  }

  // A link is its own permission: no key and no session, only the signature and the time.
  async function serveSigned(response, bucket, name, query) {
    const claims = verifyJwt(query.get("token"), jwtSecret);
    if (!claims || claims.url !== `${bucket}/${name}`) {
      throw new StorageFailure(400, "InvalidJWT", "The link is not valid or has expired", "400");
    }
    await sendObject(response, bucket, name, query.has("download") ? query.get("download") : null);
  }

  // -------------------------------------------------------------------------------------
  // Plain requests: download, upload, list, delete
  // -------------------------------------------------------------------------------------

  async function download(request, response, bucket, name, query) {
    const caller = callerOf(request);
    await bucketOf(bucket);
    if (!(await visibleObject(caller, bucket, name))) throw notFound();
    await sendObject(response, bucket, name, query.has("download") ? query.get("download") : null);
  }

  async function upload(request, response, bucket, name) {
    const caller = callerOf(request);
    const limit = sizeLimitOf(await bucketOf(bucket));
    const contentType = String(request.headers["content-type"] ?? "");
    if (contentType.startsWith("multipart/")) {
      throw new StorageFailure(
        415,
        "unsupported",
        "The local stand-in for Storage takes the file as the body, not as a form.",
      );
    }
    const options = {
      caller,
      bucket,
      name,
      contentType,
      cacheControl: String(request.headers["cache-control"] ?? ""),
    };

    if (request.method === "PUT") {
      // Replacing an object needs the right to change it.
      const bytes = await readBody(request, limit);
      const changed = await asCaller(caller, (db) =>
        db.query(
          "update storage.objects set updated_at = now() where bucket_id = $1 and name = $2 returning id",
          [bucket, name],
        ),
      );
      if (changed.rowCount === 0) throw notFound();
      const id = await record({ ...options, upsert: true, bytes });
      sendJson(response, 200, { Key: `${bucket}/${name}`, Id: id });
      return;
    }

    const upsert = request.headers["x-upsert"] === "true";
    try {
      await assertMayWrite(caller, bucket, name, upsert);
    } catch (error) {
      request.resume();
      throw error;
    }
    const bytes = await readBody(request, limit);
    const id = await record({ ...options, upsert, bytes });
    sendJson(response, 200, { Key: `${bucket}/${name}`, Id: id });
  }

  async function list(request, response, bucket) {
    const caller = callerOf(request);
    const { prefix = "", limit = 100, offset = 0 } = await readJson(request);
    await bucketOf(bucket);
    const folder = prefix ? `${String(prefix).replace(/\/+$/, "")}/` : "";
    const found = await asCaller(caller, (db) =>
      db.query(
        `select name, id, updated_at, created_at, last_accessed_at, metadata
         from storage.objects
         where bucket_id = $1 and starts_with(name, $2)
         order by name`,
        [bucket, folder],
      ),
    );
    const entries = new Map();
    for (const row of found.rows) {
      const [first, ...deeper] = row.name.slice(folder.length).split("/");
      if (!first || entries.has(first)) continue;
      entries.set(
        first,
        deeper.length > 0
          ? {
              name: first,
              id: null,
              updated_at: null,
              created_at: null,
              last_accessed_at: null,
              metadata: null,
            }
          : { ...row, name: first },
      );
    }
    sendJson(
      response,
      200,
      [...entries.values()].slice(Number(offset), Number(offset) + Number(limit)),
    );
  }

  async function remove(request, response, bucket, names) {
    const caller = callerOf(request);
    await bucketOf(bucket);
    const gone = await asCaller(caller, (db) =>
      db.query(
        `delete from storage.objects where bucket_id = $1 and name = any($2)
         returning name, id, bucket_id, created_at, updated_at, metadata`,
        [bucket, names],
      ),
    );
    for (const row of gone.rows) stored.delete(`${bucket}/${row.name}`);
    return gone.rows;
  }

  // -------------------------------------------------------------------------------------
  // Resumable uploads (TUS 1.0.0: creation, creation-with-upload, termination)
  // -------------------------------------------------------------------------------------

  /** Takes what arrives. If the connection breaks, what did arrive is kept. */
  function receive(request, pending) {
    return new Promise((resolve) => {
      request.on("data", (chunk) => {
        const room = pending.length - pending.offset;
        const piece = chunk.length > room ? chunk.subarray(0, room) : chunk;
        if (piece.length > 0) {
          pending.chunks.push(piece);
          pending.offset += piece.length;
        }
      });
      request.on("end", resolve);
      request.on("close", resolve);
      request.on("error", resolve);
    });
  }

  async function finishIfComplete(id, pending) {
    if (pending.offset < pending.length) return;
    uploads.delete(id);
    await record({ ...pending, bytes: Buffer.concat(pending.chunks) });
  }

  function tusHeaders(pending) {
    return {
      "tus-resumable": TUS_VERSION,
      "upload-offset": String(pending.offset),
      "upload-length": String(pending.length),
      "cache-control": "no-store",
    };
  }

  async function resumable(request, response, id) {
    const method = request.method ?? "GET";
    if (request.headers["tus-resumable"] !== TUS_VERSION) {
      throw new StorageFailure(412, "tus", "Unsupported version of the upload protocol");
    }
    const caller = callerOf(request);

    if (!id) {
      if (method !== "POST") throw new StorageFailure(405, "tus", "Method not allowed");
      const length = Number(request.headers["upload-length"]);
      const metadata = parseUploadMetadata(request.headers["upload-metadata"]);
      if (
        !Number.isSafeInteger(length) ||
        length < 0 ||
        !metadata.bucketName ||
        !metadata.objectName
      ) {
        throw new StorageFailure(400, "tus", "Upload-Length and Upload-Metadata are required");
      }
      const bucket = await bucketOf(metadata.bucketName);
      if (length > sizeLimitOf(bucket)) {
        throw new StorageFailure(413, "tus", "Maximum size exceeded");
      }
      const pending = {
        caller,
        bucket: metadata.bucketName,
        name: metadata.objectName,
        upsert: request.headers["x-upsert"] === "true",
        contentType: metadata.contentType,
        cacheControl: metadata.cacheControl ? `max-age=${metadata.cacheControl}` : "",
        length,
        offset: 0,
        chunks: [],
        busy: false,
      };
      await assertMayWrite(caller, pending.bucket, pending.name, pending.upsert);

      const newId = randomUUID();
      uploads.set(newId, pending);
      if (request.headers["content-type"] === OFFSET_STREAM) {
        pending.busy = true;
        try {
          await receive(request, pending);
        } finally {
          pending.busy = false;
        }
        if (!request.complete) return;
      }
      await finishIfComplete(newId, pending);
      response.writeHead(201, {
        ...tusHeaders(pending),
        location: `${publicUrl}/upload/resumable/${newId}`,
      });
      response.end();
      return;
    }

    const pending = uploads.get(id);
    if (!pending) throw new StorageFailure(404, "tus", "Upload not found");
    // Every request for an upload is checked again, as on Supabase.
    await assertMayWrite(caller, pending.bucket, pending.name, pending.upsert);

    if (method === "HEAD") {
      response.writeHead(200, tusHeaders(pending));
      response.end();
      return;
    }
    if (method === "DELETE") {
      uploads.delete(id);
      response.writeHead(204, { "tus-resumable": TUS_VERSION });
      response.end();
      return;
    }
    if (method !== "PATCH") throw new StorageFailure(405, "tus", "Method not allowed");
    if (request.headers["content-type"] !== OFFSET_STREAM) {
      throw new StorageFailure(415, "tus", `Content-Type must be ${OFFSET_STREAM}`);
    }
    if (pending.busy) throw new StorageFailure(423, "tus", "Upload is locked by another request");
    if (Number(request.headers["upload-offset"]) !== pending.offset) {
      throw new StorageFailure(409, "tus", "Upload-Offset does not match");
    }
    pending.busy = true;
    try {
      await receive(request, pending);
    } finally {
      pending.busy = false;
    }
    if (!request.complete) return;
    await finishIfComplete(id, pending);
    response.writeHead(204, tusHeaders(pending));
    response.end();
  }

  // -------------------------------------------------------------------------------------

  /**
   * @param {import("node:http").IncomingMessage} request
   * @param {import("node:http").ServerResponse} response
   * @param {string} route                 the path after /storage/v1
   * @param {URLSearchParams} query
   */
  async function handle(request, response, route, query) {
    const method = request.method ?? "GET";
    const parts = route.split("/").filter(Boolean);
    const isTus = parts[0] === "upload" && parts[1] === "resumable";
    try {
      const decoded = parts.map((part) => decodeURIComponent(part));
      if (isTus) {
        await resumable(request, response, decoded[2]);
        return;
      }
      if (decoded[0] === "object") {
        let [, second, ...rest] = decoded;
        if (second === "sign") {
          const [bucket, ...name] = rest;
          if (method === "GET" && name.length > 0) {
            await serveSigned(response, bucket, name.join("/"), query);
            return;
          }
          if (method === "POST" && bucket) {
            if (name.length > 0) await signOne(request, response, bucket, name.join("/"));
            else await signMany(request, response, bucket);
            return;
          }
        } else if (second === "list" && method === "POST" && rest[0]) {
          await list(request, response, rest[0]);
          return;
        } else if (
          second &&
          !["info", "public", "upload", "move", "copy", "list-v2"].includes(second)
        ) {
          if (second === "authenticated") [second, ...rest] = rest;
          const bucket = second;
          const name = rest.join("/");
          if (method === "GET" && name) {
            await download(request, response, bucket, name, query);
            return;
          }
          if ((method === "POST" || method === "PUT") && name) {
            await upload(request, response, bucket, name);
            return;
          }
          if (method === "DELETE") {
            if (name) {
              const gone = await remove(request, response, bucket, [name]);
              if (gone.length === 0) throw notFound();
              sendJson(response, 200, { message: "Successfully deleted" });
            } else {
              const { prefixes } = await readJson(request);
              if (!Array.isArray(prefixes)) {
                throw new StorageFailure(400, "invalid_request", "prefixes must be a list");
              }
              sendJson(response, 200, await remove(request, response, bucket, prefixes));
            }
            return;
          }
        }
      }
      throw new StorageFailure(
        404,
        "not_found",
        "The local stand-in for Storage does not serve this address.",
      );
    } catch (thrown) {
      const error = translate(thrown);
      const status = error instanceof StorageFailure ? error.status : 500;
      const message = String(error?.message ?? error);
      if (response.headersSent) {
        response.end();
        return;
      }
      if (!request.complete) request.resume();
      if (isTus) {
        response.writeHead(status, { "tus-resumable": TUS_VERSION, "content-type": "text/plain" });
        response.end(method === "HEAD" ? undefined : message);
        return;
      }
      sendJson(response, status, {
        statusCode: error instanceof StorageFailure ? error.code : "500",
        error: error instanceof StorageFailure ? error.error : "Internal",
        message,
      });
    }
  }

  return { handle };
}
