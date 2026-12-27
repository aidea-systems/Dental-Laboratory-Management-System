import { describe, expect, it } from "vitest";
import { startUploadSchema } from "./schemas";

const JOB = "0b9c2f5e-8f43-4f0b-9d65-0d0a5a3d7c11";
const FILE = "7e1d3a44-1c2b-4a6f-8f0e-2b5c9d8e7f60";

describe("what the browser may ask to upload", () => {
  it("needs only the job, the section, the name and the size", () => {
    const parsed = startUploadSchema.safeParse({
      jobId: JOB,
      category: "stl",
      name: "model.stl",
      size: 1024,
    });
    expect(parsed.success).toBe(true);
  });

  it("takes a description and the file a new version belongs to", () => {
    const parsed = startUploadSchema.safeParse({
      jobId: JOB,
      category: "stl",
      name: "model_v2.stl",
      size: 2048,
      mimeType: "",
      description: "  ispravljen rub  ",
      fileId: FILE,
    });
    expect(parsed.success).toBe(true);
    expect(parsed.data?.description).toBe("ispravljen rub");
  });

  it.each([
    ["a job that is not an id", { jobId: "12" }],
    ["a section that does not exist", { category: "video" }],
    ["an empty name", { name: "" }],
    ["a size of zero", { size: 0 }],
    ["a size that is not a whole number", { size: 10.5 }],
    ["a size sent as text", { size: "1024" }],
    ["a description over the limit", { description: "a".repeat(501) }],
    ["a file that is not an id", { fileId: "model" }],
  ])("refuses %s", (_what, change) => {
    const parsed = startUploadSchema.safeParse({
      jobId: JOB,
      category: "attachment",
      name: "nalaz.pdf",
      size: 10,
      ...change,
    });
    expect(parsed.success).toBe(false);
  });
});
