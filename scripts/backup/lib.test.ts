import { describe, expect, it } from "vitest";
import {
  BackupProblem,
  decrypt,
  deriveKey,
  encrypt,
  header,
  hostOf,
  keyFromHeader,
  MIN_PASSPHRASE_LENGTH,
  newSalt,
  sha256,
} from "./lib.mjs";

// The encryption of a backup. That a whole backup can be restored and is identical to its
// source is checked by `npm run backup:rehearse`, which needs a database.

const PASSPHRASE = "izmisljena-lozinka-za-probu-1";

describe("the encryption of a backup", () => {
  const salt = newSalt();
  const key = deriveKey(PASSPHRASE, salt);

  it("gives back exactly what went in", () => {
    const plain = Buffer.from('{"patient_name":"Iva Probna","šđčćž":true}\n'.repeat(50));
    const sealed = encrypt(plain, key);
    expect(sealed.includes(Buffer.from("Iva Probna"))).toBe(false);
    expect(decrypt(sealed, key).equals(plain)).toBe(true);
    // An empty table is a file too.
    expect(decrypt(encrypt(Buffer.alloc(0), key), key).length).toBe(0);
  });

  it("never writes the same bytes twice for the same content", () => {
    const plain = Buffer.from("isti sadržaj");
    expect(encrypt(plain, key).equals(encrypt(plain, key))).toBe(false);
  });

  it("refuses a file that was changed, cut short, or sealed with another key", () => {
    const sealed = encrypt(Buffer.from("sadržaj"), key);
    const changed = Buffer.from(sealed);
    changed[14] = (changed[14] ?? 0) ^ 1;
    expect(() => decrypt(changed, key)).toThrow(BackupProblem);
    expect(() => decrypt(sealed.subarray(0, 20), key)).toThrow(BackupProblem);
    const other = deriveKey("neka-sasvim-druga-lozinka-2", salt);
    expect(() => decrypt(sealed, other)).toThrow(BackupProblem);
  });

  it("asks for a passphrase long enough to be worth the name", () => {
    expect(() => deriveKey("x".repeat(MIN_PASSPHRASE_LENGTH - 1), salt)).toThrow(BackupProblem);
    expect(() => deriveKey(undefined as unknown as string, salt)).toThrow(BackupProblem);
  });

  it("notices a wrong passphrase from the header alone, before any file is read", () => {
    const head = header(key, salt, "2026-12-28T10:00:00.000Z");
    expect(keyFromHeader(head, PASSPHRASE).equals(key)).toBe(true);
    expect(() => keyFromHeader(head, "neka-sasvim-druga-lozinka-2")).toThrow(
      /not the one of this backup/,
    );
    expect(() => keyFromHeader({ ...head, format: 99 }, PASSPHRASE)).toThrow(BackupProblem);
    // The header itself tells nothing about the passphrase or the content.
    expect(JSON.stringify(head)).not.toContain(PASSPHRASE);
  });
});

describe("what a backup says about where it came from", () => {
  it("names the host only: no password of a database address", () => {
    expect(hostOf("postgres://postgres:tajna@db.example.test:5432/postgres")).toBe(
      "db.example.test:5432",
    );
    expect(hostOf("nije adresa")).toBe("unknown");
  });

  it("identifies a file by its SHA-256", () => {
    expect(sha256(Buffer.from("abc"))).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});
