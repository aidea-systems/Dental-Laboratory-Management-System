import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  acceptAttribute,
  ALLOWED_EXTENSIONS,
  baseName,
  DEFAULT_MAX_FILE_SIZE_MB,
  extensionOf,
  FILE_CATEGORIES,
  fileProblem,
  hasVersions,
  isPreviewable,
} from "./rules";

const MB = 1024 * 1024;

describe("file names", () => {
  it("keeps only the last part of a path", () => {
    expect(baseName("C:\\fakepath\\model.stl")).toBe("model.stl");
    expect(baseName("mapa/podmapa/slika.jpg")).toBe("slika.jpg");
    expect(baseName("  nalaz.pdf ")).toBe("nalaz.pdf");
  });

  it("reads the extension in small letters, and only the last one", () => {
    expect(extensionOf("Model.STL")).toBe("stl");
    expect(extensionOf("slika.jpg.exe")).toBe("exe");
    expect(extensionOf("arhiva.tar.zip")).toBe("zip");
    expect(extensionOf("bez_nastavka")).toBeNull();
    expect(extensionOf("tocka.")).toBeNull();
  });
});

describe("what may be uploaded", () => {
  it("takes only STL among the STL files", () => {
    expect(fileProblem({ name: "model.stl", size: 10 }, "stl", MB)).toBeNull();
    expect(fileProblem({ name: "MODEL.STL", size: 10 }, "stl", MB)).toBeNull();
    expect(fileProblem({ name: "nalaz.pdf", size: 10 }, "stl", MB)).toBe("type");
  });

  it("takes pictures among the photographs, an iPhone's HEIC included", () => {
    for (const name of ["a.jpg", "a.JPEG", "a.png", "a.webp", "IMG_0001.HEIC", "a.heif"]) {
      expect(fileProblem({ name, size: 10 }, "photo", MB), name).toBeNull();
    }
    expect(fileProblem({ name: "model.stl", size: 10 }, "photo", MB)).toBe("type");
  });

  it("refuses anything a computer or a browser could run", () => {
    for (const name of ["a.exe", "a.js", "a.html", "a.svg", "a.bat", "a.php", "a.jpg.exe", "a"]) {
      expect(fileProblem({ name, size: 10 }, "attachment", MB), name).toBe("type");
    }
  });

  it("refuses an empty file, a file over the limit and a bad name", () => {
    expect(fileProblem({ name: "a.pdf", size: 0 }, "attachment", MB)).toBe("empty");
    expect(fileProblem({ name: "a.pdf", size: MB }, "attachment", MB)).toBeNull();
    expect(fileProblem({ name: "a.pdf", size: MB + 1 }, "attachment", MB)).toBe("tooLarge");
    expect(fileProblem({ name: `${"a".repeat(200)}.pdf`, size: 10 }, "attachment", MB)).toBe(
      "name",
    );
    expect(fileProblem({ name: "a\nb.pdf", size: 10 }, "attachment", MB)).toBe("name");
    expect(fileProblem({ name: "   ", size: 10 }, "attachment", MB)).toBe("name");
  });

  it("offers the right kinds in the file chooser", () => {
    expect(acceptAttribute("stl")).toBe(".stl");
    expect(acceptAttribute("photo")).toBe(
      "image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif",
    );
    expect(acceptAttribute("attachment")).toContain(".pdf");
  });

  it("shows only pictures every browser can show", () => {
    expect(isPreviewable("jpg")).toBe(true);
    expect(isPreviewable("PNG")).toBe(true);
    expect(isPreviewable("heic")).toBe(false);
    expect(isPreviewable("pdf")).toBe(false);
  });

  it("gives versions to STL files only", () => {
    expect(FILE_CATEGORIES.filter(hasVersions)).toEqual(["stl"]);
  });
});

describe("the same rules as the database", () => {
  const migrations = path.resolve(__dirname, "..", "..", "supabase", "migrations");
  const sql = readdirSync(migrations)
    .sort()
    .map((name) => readFileSync(path.join(migrations, name), "utf8"))
    .join("\n");

  it("allows exactly the extensions that private.file_extension_allowed allows", () => {
    const body = /create function private\.file_extension_allowed[\s\S]*?\$\$([\s\S]*?)\$\$/.exec(
      sql,
    )?.[1];
    expect(body, "the function in the migrations").toBeTruthy();
    for (const category of FILE_CATEGORIES) {
      const list = new RegExp(`when '${category}' then p_extension in \\(([^)]*)\\)`).exec(
        body as string,
      )?.[1];
      expect(list, category).toBeTruthy();
      const inDatabase = [...(list as string).matchAll(/'([a-z0-9]+)'/g)].map((match) => match[1]);
      expect([...ALLOWED_EXTENSIONS[category]].sort(), category).toEqual(inDatabase.sort());
    }
  });

  it("starts from the same size limit", () => {
    expect(sql).toContain(
      `insert into public.settings (key, value) values ('max_file_size_mb', '${DEFAULT_MAX_FILE_SIZE_MB}'::jsonb)`,
    );
    expect(sql).toContain(`private.setting_int('max_file_size_mb', ${DEFAULT_MAX_FILE_SIZE_MB})`);
  });
});
