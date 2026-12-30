// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { emailReady, sendEmail } from "./send";

const message = {
  to: "racuni@knjigovodstvo.test",
  subject: "Račun 12/2027",
  text: "Poštovani,\n\nu privitku je račun.",
  attachments: [{ filename: "Racun-12-2027.pdf", content: Buffer.from("%PDF-1.7 izmišljeno") }],
  idempotencyKey: "invoice-email/0001",
};

function answer(status: number, body: unknown = {}) {
  return vi.fn(async () => new Response(JSON.stringify(body), { status }));
}

beforeEach(() => {
  vi.stubEnv("RESEND_API_KEY", "re_test_key");
  vi.stubEnv("EMAIL_FROM", "Dentalni laboratorij <racuni@lab.test>");
  vi.stubEnv("RESEND_API_URL", "");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("whether e-mail can be sent", () => {
  it("needs the key and the sender, both", () => {
    expect(emailReady()).toBe(true);
    vi.stubEnv("EMAIL_FROM", "");
    expect(emailReady()).toBe(false);
    vi.stubEnv("EMAIL_FROM", "racuni@lab.test");
    vi.stubEnv("RESEND_API_KEY", "  ");
    expect(emailReady()).toBe(false);
  });

  it("sends nothing without them", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    const fetched = answer(200);
    vi.stubGlobal("fetch", fetched);
    expect(await sendEmail(message)).toEqual({ ok: false, reason: "not_configured" });
    expect(fetched).not.toHaveBeenCalled();
  });
});

describe("sending", () => {
  it("posts the message to Resend with the key, the sender and the files in Base64", async () => {
    const fetched = answer(200, { id: "re_message_1" });
    vi.stubGlobal("fetch", fetched);

    expect(await sendEmail(message)).toEqual({ ok: true, id: "re_message_1" });

    const [url, request] = fetched.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect(request.method).toBe("POST");
    expect(request.headers).toMatchObject({
      authorization: "Bearer re_test_key",
      "content-type": "application/json",
      "idempotency-key": "invoice-email/0001",
    });
    expect(JSON.parse(request.body as string)).toEqual({
      from: "Dentalni laboratorij <racuni@lab.test>",
      to: ["racuni@knjigovodstvo.test"],
      subject: "Račun 12/2027",
      text: "Poštovani,\n\nu privitku je račun.",
      attachments: [
        {
          filename: "Racun-12-2027.pdf",
          content: Buffer.from("%PDF-1.7 izmišljeno").toString("base64"),
        },
      ],
    });
  });

  it("goes to another address when one is set (the local stack stands in)", async () => {
    vi.stubEnv("RESEND_API_URL", "http://127.0.0.1:54421/__lite/resend/");
    const fetched = answer(200, { id: "lite-1" });
    vi.stubGlobal("fetch", fetched);
    await sendEmail(message);
    const [url] = fetched.mock.calls[0] as unknown as [string];
    expect(url).toBe("http://127.0.0.1:54421/__lite/resend/emails");
  });

  it("an answer without an id is still a message that left", async () => {
    vi.stubGlobal("fetch", answer(200, {}));
    expect(await sendEmail(message)).toEqual({ ok: true, id: null });
  });

  it("tells a refusal from a service that is down", async () => {
    for (const [status, reason] of [
      [401, "refused"],
      [403, "refused"],
      [422, "refused"],
      [413, "too_large"],
      [429, "unavailable"],
      [500, "unavailable"],
      [503, "unavailable"],
    ] as const) {
      vi.stubGlobal("fetch", answer(status, { message: "to racuni@knjigovodstvo.test" }));
      expect(await sendEmail(message), String(status)).toEqual({ ok: false, reason });
    }
  });

  it("a service that cannot be reached is down, not an error on screen", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("fetch failed");
      }),
    );
    expect(await sendEmail(message)).toEqual({ ok: false, reason: "unavailable" });
  });

  it("refuses files that would be over the service's limit, without asking it", async () => {
    const fetched = answer(200);
    vi.stubGlobal("fetch", fetched);
    const big = { filename: "velik.pdf", content: Buffer.alloc(30 * 1024 * 1024) };
    expect(await sendEmail({ ...message, attachments: [big] })).toEqual({
      ok: false,
      reason: "too_large",
    });
    expect(fetched).not.toHaveBeenCalled();
  });

  it("never writes the address or the text to the log", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", answer(422, { message: "Invalid `to`: racuni@knjigovodstvo.test" }));
    await sendEmail(message);
    const all = JSON.stringify(logged.mock.calls);
    expect(all).not.toContain("knjigovodstvo");
    expect(all).not.toContain("Poštovani");
    expect(all).toContain("422");
  });
});
