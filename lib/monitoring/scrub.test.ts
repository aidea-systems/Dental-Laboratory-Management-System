import { describe, expect, it } from "vitest";
import { describeError, scrubPath, scrubStack, scrubText } from "./scrub";

describe("an error report", () => {
  it("keeps what failed and drops every value", () => {
    expect(scrubText("Cannot read properties of undefined (reading 'patient_name')")).toBe(
      "Cannot read properties of undefined (reading '[…]')",
    );
    expect(
      scrubText(
        'duplicate key value violates unique constraint "clinics_name_key" Key (name)=(Ordinacija Horvat)',
      ),
    ).toBe('duplicate key value violates unique constraint "[…]" Key (name)=([…])');
    expect(scrubText("Could not find ana.horvat@example.test in the list")).toBe(
      "Could not find [email] in the list",
    );
    expect(scrubText("No job 3f2b8c1e-1111-4222-8333-444455556666 for JOB-0042")).toBe(
      "No job [id] for JOB-[n]",
    );
    expect(scrubText("Pacijent „Ivana Probna“ nije pronađen")).toBe("Pacijent „[…]“ nije pronađen");
  });

  it("keeps an apostrophe inside a word", () => {
    expect(scrubText("The page couldn't load and isn't cached")).toBe(
      "The page couldn't load and isn't cached",
    );
  });

  it("limits the length and survives a value that is not text", () => {
    expect(scrubText("a".repeat(1000))).toHaveLength(300);
    expect(scrubText(undefined)).toBe("");
    expect(scrubText({ patient: "x" })).toBe("");
  });

  it("keeps the frames of a stack, not its first line (which repeats the message)", () => {
    const stack = [
      "Error: Patient Ivana Probna not found",
      "    at load (/var/task/.next/server/app/vlasnik/page.js:12:34)",
      "    at async render (https://lab.example/_next/static/chunks/app.js?dpl=abc123:5:6)",
    ].join("\n");
    expect(scrubStack(stack)).toEqual([
      "at load (/var/task/.next/server/app/vlasnik/page.js:12:34)",
      "at async render (https://lab.example/_next/static/chunks/app.js:5:6)",
    ]);
    expect(scrubStack(null)).toEqual([]);
  });

  it("names the page, never the record or what was searched", () => {
    expect(scrubPath("/vlasnik/poslovi/3f2b8c1e-1111-4222-8333-444455556666?tab=datoteke")).toBe(
      "/vlasnik/poslovi/[id]",
    );
    expect(scrubPath("/vlasnik/poslovi?trazi=Ivana+Probna")).toBe("/vlasnik/poslovi");
    expect(scrubPath("/pozivnica?token=abcdef")).toBe("/pozivnica");
    expect(
      scrubPath("/a/3f2b8c1e-1111-4222-8333-444455556666/b/3f2b8c1e-1111-4222-8333-444455556667"),
    ).toBe("/a/[id]/b/[id]");
  });

  it("describes any thrown value", () => {
    const error = Object.assign(new TypeError('Bad value "Ivana"'), { digest: "1234567890" });
    const described = describeError(error);
    expect(described.name).toBe("TypeError");
    expect(described.message).toBe('Bad value "[…]"');
    expect(described.digest).toBe("1234567890");
    expect(JSON.stringify(described)).not.toContain("Ivana");
    expect(describeError("plain text 12345").message).toBe("plain text [n]");
    expect(describeError(null).name).toBe("Error");
  });
});
