import { describe, expect, it } from "vitest";
import { OBJECT_CACHE_SECONDS, RESUMABLE_CHUNK_BYTES, resumableUploadEndpoint } from "./storage";

describe("resumableUploadEndpoint", () => {
  it("uses the Storage address of a hosted project", () => {
    expect(resumableUploadEndpoint("https://abcdefghijklmnop.supabase.co")).toBe(
      "https://abcdefghijklmnop.storage.supabase.co/storage/v1/upload/resumable",
    );
    expect(resumableUploadEndpoint("https://abcdefghijklmnop.supabase.co/")).toBe(
      "https://abcdefghijklmnop.storage.supabase.co/storage/v1/upload/resumable",
    );
  });

  it("leaves the local stack and other servers where they are", () => {
    expect(resumableUploadEndpoint("http://127.0.0.1:54421")).toBe(
      "http://127.0.0.1:54421/storage/v1/upload/resumable",
    );
    expect(resumableUploadEndpoint("https://supabase.example.com")).toBe(
      "https://supabase.example.com/storage/v1/upload/resumable",
    );
  });

  it("does not rewrite an address that is already the Storage address", () => {
    expect(resumableUploadEndpoint("https://abcdefghijklmnop.storage.supabase.co")).toBe(
      "https://abcdefghijklmnop.storage.supabase.co/storage/v1/upload/resumable",
    );
  });
});

describe("how long a browser may keep a stored file as fresh", () => {
  it("is not at all: files of jobs can be patient data", () => {
    expect(OBJECT_CACHE_SECONDS).toBe("0");
  });
});

describe("the piece size of a resumable upload", () => {
  it("is the 6 MB that Supabase requires", () => {
    expect(RESUMABLE_CHUNK_BYTES).toBe(6 * 1024 * 1024);
  });
});
