// A stand-in for Supabase Auth (GoTrue), for the Docker-free local stack only.
//
// It answers the handful of requests this application makes, with the same paths, bodies
// and error codes, and keeps users in the same `auth.users` table, so the real database
// trigger, Row Level Security and PostgREST are exercised for real.
//
// It is NOT a security component and must never be deployed. Differences that matter:
//   * e-mails are not sent; they are kept in memory and listed at /__lite/outbox;
//   * sessions and one-time links live in memory and vanish on restart;
//   * no rate limits, no e-mail confirmation, no MFA, no bans.

import {
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";

const ACCESS_TOKEN_SECONDS = 3600;
const OTP_MINUTES = 60;

const base64url = (value) => Buffer.from(value).toString("base64url");

export function signJwt(payload, secret) {
  const head = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = base64url(JSON.stringify(payload));
  const signature = createHmac("sha256", secret).update(`${head}.${body}`).digest("base64url");
  return `${head}.${body}.${signature}`;
}

export function verifyJwt(token, secret) {
  const [head, body, signature] = String(token ?? "").split(".");
  if (!head || !body || !signature) return null;
  const expected = createHmac("sha256", secret).update(`${head}.${body}`).digest();
  const given = Buffer.from(signature, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (typeof payload.exp === "number" && payload.exp < Date.now() / 1000) return null;
    return payload;
  } catch {
    return null;
  }
}

function hashPassword(password) {
  const salt = randomBytes(16);
  return `scrypt:${salt.toString("hex")}:${scryptSync(password, salt, 32).toString("hex")}`;
}

function passwordMatches(password, stored) {
  const [scheme, salt, hash] = String(stored ?? "").split(":");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "hex");
  const given = scryptSync(password, Buffer.from(salt, "hex"), 32);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

const sha256 = (value) => createHash("sha256").update(value).digest("hex");

class AuthFailure extends Error {
  constructor(status, code, message, extra) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

/**
 * @param {object} options
 * @param {import("pg").Pool} options.pool      connected as a database superuser
 * @param {string} options.jwtSecret            shared with PostgREST
 * @param {string} options.secretKey            the stand-in for SUPABASE_SECRET_KEY
 * @param {string} options.issuer               `${apiUrl}/auth/v1`
 * @param {string} options.siteUrl              where the application runs (for e-mail links)
 * @param {number} [options.minPasswordLength]
 */
export function createAuth({ pool, jwtSecret, secretKey, issuer, siteUrl, minPasswordLength = 8 }) {
  /** sessionId -> { userId, refreshToken } */
  const sessions = new Map();
  /** refreshToken -> sessionId */
  const refreshTokens = new Map();
  /** sha256(token) -> { userId, type, expiresAt } */
  const oneTimeLinks = new Map();
  /** E-mails that would have been sent. */
  const outbox = [];

  async function findUser(column, value) {
    const allowed = { id: "id", email: "email" };
    const { rows } = await pool.query(
      `select * from auth.users where ${allowed[column]} = $1 limit 1`,
      [value],
    );
    return rows[0] ?? null;
  }

  function toUser(row) {
    return {
      id: row.id,
      aud: "authenticated",
      role: "authenticated",
      email: row.email,
      phone: "",
      email_confirmed_at: row.email_confirmed_at,
      confirmed_at: row.email_confirmed_at,
      last_sign_in_at: row.updated_at,
      app_metadata: row.raw_app_meta_data ?? {},
      user_metadata: row.raw_user_meta_data ?? {},
      identities: [],
      created_at: row.created_at,
      updated_at: row.updated_at,
      is_anonymous: false,
    };
  }

  function issue(row, sessionId, refreshToken) {
    const now = Math.floor(Date.now() / 1000);
    const accessToken = signJwt(
      {
        iss: issuer,
        sub: row.id,
        aud: "authenticated",
        exp: now + ACCESS_TOKEN_SECONDS,
        iat: now,
        email: row.email,
        phone: "",
        app_metadata: row.raw_app_meta_data ?? {},
        user_metadata: row.raw_user_meta_data ?? {},
        role: "authenticated",
        aal: "aal1",
        amr: [{ method: "password", timestamp: now }],
        session_id: sessionId,
        is_anonymous: false,
      },
      jwtSecret,
    );
    return {
      access_token: accessToken,
      token_type: "bearer",
      expires_in: ACCESS_TOKEN_SECONDS,
      expires_at: now + ACCESS_TOKEN_SECONDS,
      refresh_token: refreshToken,
      user: toUser(row),
    };
  }

  function startSession(row) {
    const sessionId = randomUUID();
    const refreshToken = randomBytes(9).toString("base64url");
    sessions.set(sessionId, { userId: row.id, refreshToken });
    refreshTokens.set(refreshToken, sessionId);
    return issue(row, sessionId, refreshToken);
  }

  function endSession(sessionId) {
    const session = sessions.get(sessionId);
    if (!session) return;
    refreshTokens.delete(session.refreshToken);
    sessions.delete(sessionId);
  }

  function endSessionsOf(userId) {
    for (const [sessionId, session] of sessions) {
      if (session.userId === userId) endSession(sessionId);
    }
  }

  function bearer(request) {
    const header = String(request.headers.authorization ?? "");
    return header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  }

  async function signedInUser(request) {
    const claims = verifyJwt(bearer(request), jwtSecret);
    if (!claims?.sub)
      throw new AuthFailure(403, "bad_jwt", "invalid JWT: unable to parse or verify signature");
    if (!sessions.has(claims.session_id)) {
      throw new AuthFailure(
        403,
        "session_not_found",
        "Session from session_id claim in JWT does not exist",
      );
    }
    const row = await findUser("id", claims.sub);
    if (!row)
      throw new AuthFailure(403, "user_not_found", "User from sub claim in JWT does not exist");
    return { row, claims };
  }

  function requireAdmin(request) {
    if (bearer(request) !== secretKey) throw new AuthFailure(403, "not_admin", "User not allowed");
  }

  function checkEmail(value) {
    const email = String(value ?? "")
      .trim()
      .toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254) {
      throw new AuthFailure(
        400,
        "validation_failed",
        "Unable to validate email address: invalid format",
      );
    }
    return email;
  }

  function checkPassword(value) {
    const password = String(value ?? "");
    if (password.length < minPasswordLength) {
      throw new AuthFailure(
        422,
        "weak_password",
        `Password should be at least ${minPasswordLength} characters.`,
        { weak_password: { reasons: ["length"] } },
      );
    }
    return password;
  }

  async function insertUser({ email, password, userMetadata, appMetadata }) {
    try {
      const { rows } = await pool.query(
        `insert into auth.users
           (aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data)
         values ('authenticated', 'authenticated', $1, $2, now(), $3, $4)
         returning *`,
        [
          email,
          hashPassword(password),
          JSON.stringify({ provider: "email", providers: ["email"], ...(appMetadata ?? {}) }),
          JSON.stringify(userMetadata ?? {}),
        ],
      );
      return rows[0];
    } catch (error) {
      if (error.code === "23505") return null; // e-mail already registered
      throw new AuthFailure(500, "unexpected_failure", "Database error saving new user");
    }
  }

  const routes = {
    "GET /health": async () => ({ name: "lite-auth", description: "Stand-in for Supabase Auth" }),

    "POST /signup": async ({ body }) => {
      const email = checkEmail(body.email);
      const password = checkPassword(body.password);
      const row = await insertUser({ email, password, userMetadata: body.data });
      if (!row) throw new AuthFailure(422, "user_already_exists", "User already registered");
      return startSession(row);
    },

    "POST /token": async ({ body, query }) => {
      const grant = query.get("grant_type");
      if (grant === "password") {
        const row = await findUser(
          "email",
          String(body.email ?? "")
            .trim()
            .toLowerCase(),
        );
        if (!row || !passwordMatches(String(body.password ?? ""), row.encrypted_password)) {
          throw new AuthFailure(400, "invalid_credentials", "Invalid login credentials");
        }
        return startSession(row);
      }
      if (grant === "refresh_token") {
        const sessionId = refreshTokens.get(String(body.refresh_token ?? ""));
        const session = sessionId ? sessions.get(sessionId) : undefined;
        const row = session ? await findUser("id", session.userId) : null;
        if (!sessionId || !session || !row) {
          throw new AuthFailure(
            400,
            "refresh_token_not_found",
            "Invalid Refresh Token: Refresh Token Not Found",
          );
        }
        refreshTokens.delete(session.refreshToken);
        session.refreshToken = randomBytes(9).toString("base64url");
        refreshTokens.set(session.refreshToken, sessionId);
        return issue(row, sessionId, session.refreshToken);
      }
      throw new AuthFailure(400, "invalid_request", "unsupported_grant_type");
    },

    "GET /user": async ({ request }) => toUser((await signedInUser(request)).row),

    "PUT /user": async ({ request, body }) => {
      const { row } = await signedInUser(request);
      if (body.password !== undefined) {
        const password = checkPassword(body.password);
        if (passwordMatches(password, row.encrypted_password)) {
          throw new AuthFailure(
            422,
            "same_password",
            "New password should be different from the old password.",
          );
        }
        await pool.query(
          "update auth.users set encrypted_password = $2, updated_at = now() where id = $1",
          [row.id, hashPassword(password)],
        );
      }
      if (body.data && typeof body.data === "object") {
        await pool.query(
          `update auth.users
           set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || $2::jsonb, updated_at = now()
           where id = $1`,
          [row.id, JSON.stringify(body.data)],
        );
      }
      return toUser(await findUser("id", row.id));
    },

    "POST /logout": async ({ request, query }) => {
      const { row, claims } = await signedInUser(request);
      if (query.get("scope") === "local") endSession(claims.session_id);
      else endSessionsOf(row.id);
      return null;
    },

    "POST /recover": async ({ body }) => {
      const email = checkEmail(body.email);
      const row = await findUser("email", email);
      // The answer is the same whether or not the address has an account.
      if (row) {
        const token = randomBytes(24).toString("base64url");
        const tokenHash = sha256(token);
        oneTimeLinks.set(tokenHash, {
          userId: row.id,
          type: "recovery",
          expiresAt: Date.now() + OTP_MINUTES * 60_000,
        });
        outbox.push({
          to: email,
          type: "recovery",
          sent_at: new Date().toISOString(),
          // Same shape as supabase/templates/recovery.html.
          link: `${siteUrl}/auth/confirm?token_hash=${tokenHash}&type=recovery`,
        });
      }
      return {};
    },

    "POST /verify": async ({ body }) => {
      const link = oneTimeLinks.get(String(body.token_hash ?? ""));
      if (!link || link.type !== body.type || link.expiresAt < Date.now()) {
        throw new AuthFailure(403, "otp_expired", "Email link is invalid or has expired");
      }
      oneTimeLinks.delete(String(body.token_hash));
      const row = await findUser("id", link.userId);
      if (!row) throw new AuthFailure(403, "otp_expired", "Email link is invalid or has expired");
      return startSession(row);
    },

    "POST /admin/users": async ({ request, body }) => {
      requireAdmin(request);
      const email = checkEmail(body.email);
      const password = checkPassword(body.password);
      const row = await insertUser({
        email,
        password,
        userMetadata: body.user_metadata,
        appMetadata: body.app_metadata,
      });
      if (!row) {
        throw new AuthFailure(
          422,
          "email_exists",
          "A user with this email address has already been registered",
        );
      }
      return toUser(row);
    },

    // supabase-js reads the user before it deletes one, so this is needed for clean-up.
    "GET /admin/users/:id": async ({ request, id }) => {
      requireAdmin(request);
      const row = await findUser("id", id);
      if (!row) throw new AuthFailure(404, "user_not_found", "User not found");
      return toUser(row);
    },

    "DELETE /admin/users/:id": async ({ request, id }) => {
      requireAdmin(request);
      try {
        const { rowCount } = await pool.query("delete from auth.users where id = $1", [id]);
        if (rowCount === 0) throw new AuthFailure(404, "user_not_found", "User not found");
      } catch (error) {
        if (error instanceof AuthFailure) throw error;
        throw new AuthFailure(500, "unexpected_failure", "Database error deleting user");
      }
      endSessionsOf(id);
      return {};
    },
  };

  /** Handles one request under /auth/v1. `path` has that prefix removed. */
  async function handle(request, response, path, query, rawBody) {
    let key = `${request.method} ${path}`;
    let id;
    const adminUser = /^\/admin\/users\/([0-9a-f-]{36})$/.exec(path);
    if (adminUser) {
      key = `${request.method} /admin/users/:id`;
      id = adminUser[1];
    }

    const send = (status, payload) => {
      if (payload === null) {
        response.writeHead(204);
        response.end();
        return;
      }
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(payload));
    };

    const route = routes[key];
    if (!route) {
      send(404, {
        code: 404,
        error_code: "not_found",
        msg: `The stand-in auth server has no ${key}`,
      });
      return;
    }

    try {
      let body = {};
      if (rawBody.length > 0) {
        try {
          body = JSON.parse(rawBody.toString("utf8"));
        } catch {
          throw new AuthFailure(400, "bad_json", "Could not parse request body as JSON");
        }
      }
      send(200, await route({ request, body: body ?? {}, query, id }));
    } catch (error) {
      if (error instanceof AuthFailure) {
        send(error.status, {
          code: error.status,
          error_code: error.code,
          msg: error.message,
          ...error.extra,
        });
      } else {
        send(500, {
          code: 500,
          error_code: "unexpected_failure",
          msg: String(error?.message ?? error),
        });
      }
    }
  }

  return { handle, outbox };
}
