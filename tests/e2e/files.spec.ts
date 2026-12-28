import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test, type Locator, type Page } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  apiClient,
  apiSignIn,
  authFile,
  DEMO_ACCOUNTS,
  DEMO_PASSWORD,
  publishableKey,
  supabaseUrl,
} from "./support/env";
import { newClinicWithDentist, newJob, ownerApi } from "./support/jobs";

// Phase 3: files. Every "Done when" item of the phase has a test here:
//   - a large STL uploads and survives a brief interruption;
//   - an employee cannot list, open or download a clinic file, even knowing its id or path;
//   - a dentist from clinic A gets nothing from clinic B;
//   - old versions remain downloadable, and only one version is marked final.
// The permission tests go around the application, straight to the API and to Storage, the
// way a hand-written script would.
//
// Every file here is made of invented bytes. No real scan or photograph is used anywhere.

const BUCKET = "clinic-files";
const NO_SCREEN = "No screen involved: once is enough";
const MB = 1024 * 1024;

/** A real picture, one pixel large. */
const ONE_PIXEL_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

interface InventedFile {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

/** A file of random bytes. An STL file reaches a browser without a useful type, as here. */
const invented = (name: string, size: number, mimeType = "application/octet-stream") =>
  ({ name, mimeType, buffer: randomBytes(size) }) satisfies InventedFile;

const section = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const alertWith = (scope: Page | Locator, text: string) =>
  scope.getByRole("alert").filter({ hasText: text });
const button = (scope: Page | Locator, name: string) =>
  scope.getByRole("button", { name, exact: true });

async function openJob(page: Page, jobId: string) {
  await page.goto(`/vlasnik/poslovi/${jobId}`);
  // Exactly "Datoteke": the card also has "Interne datoteke" (Phase 7).
  await expect(
    page.getByRole("heading", { level: 2, name: "Datoteke", exact: true }),
  ).toBeVisible();
}

/** Presses an "add" button and gives the device's file chooser these files. */
async function choose(page: Page, opener: Locator, files: InventedFile[]) {
  const chooser = page.waitForEvent("filechooser");
  await opener.click();
  await (await chooser).setFiles(files);
}

/** Presses a download button and reads what the browser saved. */
async function download(page: Page, opener: Locator) {
  const started = page.waitForEvent("download");
  await opener.click();
  const saved = await started;
  return { name: saved.suggestedFilename(), bytes: await readFile(await saved.path()) };
}

interface Uploaded {
  fileId: string;
  versionId: string;
  path: string;
}

/** Uploads over the API as the owner, in the three steps the application uses. */
async function apiUpload(
  owner: SupabaseClient,
  jobId: string,
  category: "stl" | "photo" | "attachment",
  name: string,
  bytes: Buffer,
): Promise<Uploaded> {
  const started = await owner
    .rpc("start_file_upload", {
      p_job_id: jobId,
      p_category: category,
      p_original_name: name,
      p_size_bytes: bytes.length,
    })
    .single<{ version_id: string; parent_file_id: string; object_path: string }>();
  expect(started.error, `start ${name}`).toBeNull();
  const upload = started.data as NonNullable<typeof started.data>;

  const stored = await owner.storage.from(BUCKET).upload(upload.object_path, bytes, {
    contentType: "application/octet-stream",
    cacheControl: "0",
  });
  expect(stored.error, `store ${name}`).toBeNull();

  const finished = await owner.rpc("finish_file_upload", { p_version_id: upload.version_id });
  expect(finished.error, `finish ${name}`).toBeNull();
  return { fileId: upload.parent_file_id, versionId: upload.version_id, path: upload.object_path };
}

/**
 * Everything a person could try in order to get at a file, with nothing coming back.
 * `hasOwnFiles`: the person is a dentist, who may rightly see files shared with the own
 * clinic (other tests share some with the demo clinic at the same time); the bucket as a
 * whole is then not looked at.
 */
async function expectNoAccess(
  who: string,
  api: SupabaseClient,
  job: string,
  file: Uploaded,
  { hasOwnFiles = false } = {},
) {
  const folder = file.path.split("/").slice(0, 2).join("/");
  const token = (await api.auth.getSession()).data.session?.access_token ?? publishableKey;

  // The records, by id and by job. An error (no right to the table) is as good as no rows.
  const fileRow = await api.from("job_files").select("id, name").eq("id", file.fileId);
  expect(fileRow.data ?? [], `${who}: the file by its id`).toEqual([]);
  const byJob = await api.from("job_files").select("id").eq("job_id", job);
  expect(byJob.data ?? [], `${who}: the files of the job`).toEqual([]);
  const versionRow = await api.from("job_file_versions").select("id").eq("id", file.versionId);
  expect(versionRow.data ?? [], `${who}: the version by its id`).toEqual([]);
  const byPath = await api.from("job_file_versions").select("id").eq("storage_path", file.path);
  expect(byPath.data ?? [], `${who}: the version by its path`).toEqual([]);

  // Storage: listing, downloading, and links, knowing the exact path.
  const storage = api.storage.from(BUCKET);
  expect((await storage.list(folder)).data ?? [], `${who}: listing the job's folder`).toEqual([]);
  if (!hasOwnFiles) {
    expect((await storage.list("")).data ?? [], `${who}: listing the bucket`).toEqual([]);
  }
  const direct = await storage.download(file.path);
  expect(direct.data, `${who}: download by path`).toBeNull();
  expect(direct.error, `${who}: download by path`).not.toBeNull();
  const link = await storage.createSignedUrl(file.path, 60);
  expect(link.data, `${who}: a download link`).toBeNull();
  const links = await storage.createSignedUrls([file.path], 60);
  for (const entry of links.data ?? []) {
    expect(entry.signedUrl, `${who}: a link among several`).toBeFalsy();
  }

  // The same without the client library, as a script or a pasted address would do it.
  for (const kind of ["authenticated", "public", "sign"]) {
    const response = await fetch(
      `${supabaseUrl}/storage/v1/object/${kind}/${BUCKET}/${file.path}`,
      {
        headers: { apikey: publishableKey, authorization: `Bearer ${token}` },
      },
    );
    expect(response.ok, `${who}: a plain request for object/${kind}`).toBe(false);
  }
}

test.describe("the owner works with the files of a job", () => {
  // Three tests below hold or replace a request to Storage (`page.route`). Once the
  // service worker of the installed application controls the page, the browser no longer
  // shows those requests to the test and the "held" upload goes through.
  test.use({ storageState: authFile("owner"), serviceWorkers: "block" });

  test("several files are uploaded at once and appear on the job card", async ({
    page,
  }, testInfo) => {
    const owner = await ownerApi();
    const job = await newJob(owner, testInfo);
    await openJob(page, job.id);

    const stl = section(page, "STL datoteke");
    const photos = section(page, "Fotografije");
    const attachments = section(page, "Privitci");
    await expect(stl.getByText("Još nema STL datoteka.")).toBeVisible();

    // Two STL files in one go.
    await choose(page, button(stl, "Dodaj STL datoteke"), [
      invented("gornja_celjust.stl", 300_000),
      invented("donja_celjust.STL", 200_000),
    ]);
    await expect(stl.getByText("gornja_celjust.stl", { exact: true })).toBeVisible();
    await expect(stl.getByText("donja_celjust.STL", { exact: true })).toBeVisible();
    // Against a real Supabase the first upload after a start can take longer than the
    // usual five seconds.
    await expect(stl.getByText("Verzija 1", { exact: true })).toHaveCount(2, { timeout: 30_000 });
    await expect(stl.getByText("Vidite samo vi", { exact: true })).toHaveCount(2);
    // The upload list is empty again and the "nothing yet" text is gone.
    await expect(stl.getByRole("list", { name: "Prijenos datoteka" })).toHaveCount(0);
    await expect(stl.getByText("Još nema STL datoteka.")).toHaveCount(0);
    await expect(stl.getByText(/^Vlasnik Demo, \d{1,2}\.\d{1,2}\.\d{4}\./)).toHaveCount(2);

    // Photographs: one the browser can show, one from an iPhone that it cannot.
    await choose(page, button(photos, "Dodaj fotografije"), [
      { name: "osmijeh.png", mimeType: "image/png", buffer: ONE_PIXEL_PNG },
      invented("IMG_0042.HEIC", 50_000, "image/heic"),
    ]);
    const shown = button(photos, "Otvori fotografiju osmijeh.png");
    await expect(shown).toBeVisible({ timeout: 30_000 });
    await expect
      .poll(() => shown.locator("img").evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBe(1);
    const notShown = button(photos, "Otvori fotografiju IMG_0042.HEIC");
    await expect(notShown).toContainText("Bez pregleda");

    // An attachment, and a kind of file that is not accepted.
    await choose(page, button(attachments, "Dodaj privitke"), [
      invented("nalaz.pdf", 40_000, "application/pdf"),
      invented("program.exe", 1_000),
    ]);
    await expect(attachments.getByText("nalaz.pdf", { exact: true }).first()).toBeVisible();
    await expect(alertWith(attachments, "Ova vrsta datoteke ne može se dodati.")).toBeVisible();
    await button(attachments, "Ukloni s popisa").click();
    await expect(attachments.getByText("program.exe")).toHaveCount(0);
    await expect(button(attachments, "Preuzmi nalaz.pdf")).toBeVisible({ timeout: 30_000 });

    // The history names the kind of file, never the file.
    const main = page.getByRole("main");
    await expect(main.getByText("Dodana je STL datoteka.").first()).toBeVisible();
    await expect(main.getByText("Dodana je fotografija.").first()).toBeVisible();
    await expect(main.getByText("Dodan je privitak.")).toBeVisible();

    // Nothing was refused silently, and nothing went in twice.
    const stored = await owner.from("job_files").select("category, name").eq("job_id", job.id);
    expect(stored.data?.map((file) => file.name).sort()).toEqual([
      "IMG_0042.HEIC",
      "donja_celjust.STL",
      "gornja_celjust.stl",
      "nalaz.pdf",
      "osmijeh.png",
    ]);
  });

  test("old versions stay downloadable and only one version is final", async ({
    page,
  }, testInfo) => {
    test.setTimeout(90_000);
    const owner = await ownerApi();
    const job = await newJob(owner, testInfo);
    await openJob(page, job.id);

    const stl = section(page, "STL datoteke");
    const versions = [
      invented("model.stl", 150_000),
      invented("model_v2.stl", 160_000),
      invented("model_v3_final.stl", 170_000),
    ] as const;

    await choose(page, button(stl, "Dodaj STL datoteke"), [versions[0]]);
    await expect(stl.getByText("Verzija 1", { exact: true })).toBeVisible();

    // A new version needs a file, and an STL file at that.
    await button(stl, "Nova verzija model.stl").click();
    const dialog = page.getByRole("dialog", { name: "Nova verzija datoteke model.stl" });
    await button(dialog, "Prenesi novu verziju").click();
    await expect(dialog.getByText("Odaberite datoteku.")).toBeVisible();
    await dialog.getByLabel("STL datoteka").setInputFiles(invented("nalaz.pdf", 1_000));
    await button(dialog, "Prenesi novu verziju").click();
    await expect(dialog.getByText("Ovdje se mogu dodati samo STL datoteke.")).toBeVisible();

    await dialog.getByLabel("STL datoteka").setInputFiles(versions[1]);
    await dialog
      .getByRole("textbox", { name: "Opis promjene (neobavezno)" })
      .fill("ispravljen rub");
    await button(dialog, "Prenesi novu verziju").click();
    await expect(dialog).toHaveCount(0);
    await expect(stl.getByText("Verzija 2", { exact: true })).toBeVisible();
    await expect(stl.getByText("ispravljen rub")).toBeVisible();

    await button(stl, "Nova verzija model.stl").click();
    await dialog.getByLabel("STL datoteka").setInputFiles(versions[2]);
    await button(dialog, "Prenesi novu verziju").click();
    await expect(stl.getByText("Verzija 3", { exact: true })).toBeVisible();

    // Still one file, with three versions.
    await expect(button(stl, "Nova verzija model.stl")).toHaveCount(1);
    const files = await owner.from("job_files").select("id").eq("job_id", job.id);
    expect(files.data).toHaveLength(1);

    // Marking a second version takes the mark from the first.
    const finalMark = stl.getByText("Konačna verzija", { exact: true });
    await expect(finalMark).toHaveCount(0);
    await button(stl, "Označi kao konačnu model.stl, verzija 2").click();
    await expect(page.getByText("Verzija 2 označena je kao konačna.")).toBeVisible();
    await expect(finalMark).toHaveCount(1);
    await button(stl, "Označi kao konačnu model.stl, verzija 3").click();
    await expect(page.getByText("Verzija 3 označena je kao konačna.")).toBeVisible();
    await expect(finalMark).toHaveCount(1);
    await expect(button(stl, "Ukloni oznaku konačne model.stl, verzija 3")).toBeVisible();
    await expect(button(stl, "Označi kao konačnu model.stl, verzija 2")).toBeVisible();

    const marked = await owner
      .from("job_file_versions")
      .select("version")
      .eq("file_id", files.data?.[0]?.id)
      .eq("is_final", true);
    expect(marked.data).toEqual([{ version: 3 }]);

    // Every version downloads, byte for byte, under the name it was uploaded with.
    for (const [index, version] of versions.entries()) {
      const saved = await download(page, button(stl, `Preuzmi model.stl, verzija ${index + 1}`));
      expect(saved.name, `name of version ${index + 1}`).toBe(version.name);
      expect(saved.bytes.equals(version.buffer), `bytes of version ${index + 1}`).toBe(true);
    }

    // The mark can be taken away again.
    await button(stl, "Ukloni oznaku konačne model.stl, verzija 3").click();
    await expect(finalMark).toHaveCount(0);
  });

  test("a large STL survives a break in the connection and continues where it stopped", async ({
    page,
  }, testInfo) => {
    test.setTimeout(120_000);
    const owner = await ownerApi();
    const job = await newJob(owner, testInfo);
    await openJob(page, job.id);

    // Larger than one piece of a resumable upload (6 MB), so it goes in two requests.
    const large = invented("veliki_model.stl", 7 * MB + 321);
    const requests: string[] = [];
    let announced = "";
    let cut = false;
    await page.route("**/storage/v1/upload/resumable**", async (route) => {
      const method = route.request().method();
      requests.push(method);
      if (method === "POST") announced = route.request().headers()["upload-metadata"] ?? "";
      // The connection drops while the second piece is on its way.
      if (method === "PATCH" && !cut) {
        cut = true;
        await route.abort("connectionreset");
        return;
      }
      await route.continue();
    });

    const stl = section(page, "STL datoteke");
    await choose(page, button(stl, "Dodaj STL datoteke"), [large]);
    await expect(stl.getByText("Verzija 1", { exact: true })).toBeVisible({ timeout: 60_000 });

    // It asked the server how far it had got and sent only the rest: the upload was not
    // started again from the beginning.
    expect(cut, "the connection was cut once").toBe(true);
    expect(requests.filter((method) => method === "POST")).toHaveLength(1);
    expect(requests).toContain("HEAD");
    expect(requests.filter((method) => method === "PATCH")).toHaveLength(2);
    // Stored as "do not answer from your own copy": a browser must not keep patient files
    // as fresh cache entries.
    expect(announced).toContain(`cacheControl ${Buffer.from("0").toString("base64")}`);

    const saved = await download(page, button(stl, "Preuzmi veliki_model.stl, verzija 1"));
    expect(saved.bytes.length).toBe(large.buffer.length);
    expect(saved.bytes.equals(large.buffer), "the same bytes came back").toBe(true);
  });

  test("on a slow mobile connection that drops for a moment the upload still finishes", async ({
    page,
    context,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile", "The phone-sized project only");
    test.setTimeout(180_000);
    const owner = await ownerApi();
    const job = await newJob(owner, testInfo);
    await openJob(page, job.id);

    // About 6 Mbit/s up with some delay: a fair mobile connection.
    const network = await context.newCDPSession(page);
    const slow = { latency: 80, downloadThroughput: 2 * MB, uploadThroughput: 750_000 };
    await network.send("Network.enable");
    await network.send("Network.emulateNetworkConditions", { offline: false, ...slow });

    const large = invented("sken_s_mobitela.stl", 7 * MB + 99);
    const stl = section(page, "STL datoteke");
    await choose(page, button(stl, "Dodaj STL datoteke"), [large]);

    // Part of the file is on its way: now the signal is lost for a few seconds.
    await expect(stl.getByText(/^Prijenos: [1-9]\d? %$/)).toBeVisible({ timeout: 30_000 });
    await network.send("Network.emulateNetworkConditions", { offline: true, ...slow });
    await page.waitForTimeout(4_000);
    await network.send("Network.emulateNetworkConditions", { offline: false, ...slow });

    await expect(stl.getByText("Verzija 1", { exact: true })).toBeVisible({ timeout: 120_000 });
    await network.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1,
    });

    const saved = await download(page, button(stl, "Preuzmi sken_s_mobitela.stl, verzija 1"));
    expect(saved.bytes.equals(large.buffer), "the same bytes came back").toBe(true);
  });

  test("an upload can be given up, and leaves nothing behind", async ({ page }, testInfo) => {
    const owner = await ownerApi();
    const job = await newJob(owner, testInfo);
    await openJob(page, job.id);

    // The bytes never leave: the request to Storage is held back.
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/storage/v1/upload/resumable**", async (route) => {
      await held;
      await route.abort();
    });

    const attachments = section(page, "Privitci");
    await choose(page, button(attachments, "Dodaj privitke"), [
      invented("napusteno.pdf", 500_000, "application/pdf"),
    ]);
    const uploads = attachments.getByRole("list", { name: "Prijenos datoteka" });
    await expect(uploads.getByText("napusteno.pdf")).toBeVisible();
    await expect(
      uploads.getByRole("progressbar", { name: "Prijenos datoteke napusteno.pdf" }),
    ).toBeVisible();
    // The record exists while the upload runs, but it is not a file of the job yet.
    await expect
      .poll(async () => (await owner.from("job_files").select("id").eq("job_id", job.id)).data)
      .toHaveLength(1);
    await expect(button(attachments, "Preuzmi napusteno.pdf")).toHaveCount(0);

    await button(uploads, "Odustani").click();
    await expect(uploads).toHaveCount(0);
    release();
    await expect
      .poll(async () => (await owner.from("job_files").select("id").eq("job_id", job.id)).data)
      .toEqual([]);
    await expect(attachments.getByText("Još nema privitaka.")).toBeVisible();
  });

  test("a file over the limit of the Supabase project itself is refused in plain words", async ({
    page,
  }, testInfo) => {
    const owner = await ownerApi();
    const job = await newJob(owner, testInfo);
    await openJob(page, job.id);

    // The project's own limit can be lower than the laboratory's setting (50 MB on the free
    // plan). This is the answer the hosted project gave to a 60 MB upload, headers included.
    await page.route("**/storage/v1/upload/resumable**", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      await route.fulfill({
        status: 413,
        contentType: "text/plain",
        headers: { "access-control-allow-origin": "*", "tus-resumable": "1.0.0" },
        body: "Maximum size exceeded\n",
      });
    });

    const stl = section(page, "STL datoteke");
    await choose(page, button(stl, "Dodaj STL datoteke"), [invented("golemi_sken.stl", 400_000)]);
    await expect(alertWith(stl, "Datoteka je veća od dopuštene veličine.")).toBeVisible();
    // Trying again cannot help, so it is not offered; and nothing is left behind.
    const uploads = stl.getByRole("list", { name: "Prijenos datoteka" });
    await expect(button(uploads, "Pokušaj ponovno")).toHaveCount(0);
    await expect
      .poll(async () => (await owner.from("job_files").select("id").eq("job_id", job.id)).data)
      .toEqual([]);
    await button(uploads, "Ukloni s popisa").click();
    await expect(uploads).toHaveCount(0);
    await expect(stl.getByText("Još nema STL datoteka.")).toBeVisible();
  });

  test("a file is shown to the clinic only while it is shared", async ({ page }, testInfo) => {
    const owner = await ownerApi();
    const dentist = await apiSignIn(DEMO_ACCOUNTS.dentist.email, DEMO_PASSWORD);
    const job = await newJob(owner, testInfo);
    const bytes = randomBytes(30_000);
    const file = await apiUpload(owner, job.id, "attachment", "nalaz_za_doktora.pdf", bytes);
    const photo = await apiUpload(owner, job.id, "photo", "boja_zuba.png", ONE_PIXEL_PNG);

    await openJob(page, job.id);
    const attachments = section(page, "Privitci");
    await expect(attachments.getByText("Vidite samo vi", { exact: true })).toBeVisible();
    const demo = { hasOwnFiles: true };
    await expectNoAccess("dentist, before sharing", dentist, job.id, file, demo);

    // Shared: the dentist of the clinic sees the record and gets the bytes.
    await button(attachments, "Podijeli s ordinacijom nalaz_za_doktora.pdf").click();
    await expect(page.getByText("Datoteka je podijeljena s ordinacijom.")).toBeVisible();
    await expect(attachments.getByText("Podijeljeno s ordinacijom", { exact: true })).toBeVisible();

    const seen = await dentist.from("job_files").select("name").eq("id", file.fileId);
    expect(seen.data).toEqual([{ name: "nalaz_za_doktora.pdf" }]);
    const fetched = await dentist.storage.from(BUCKET).download(file.path);
    expect(fetched.error).toBeNull();
    expect(Buffer.from(await (fetched.data as Blob).arrayBuffer()).equals(bytes)).toBe(true);
    // The other file of the same job was not shared, and stays out of reach.
    const photoRow = await dentist.from("job_files").select("id").eq("id", photo.fileId);
    expect(photoRow.data).toEqual([]);
    expect((await dentist.storage.from(BUCKET).download(photo.path)).error).not.toBeNull();

    // Not shared any more: the permission is gone at once. Asked with a new session, because
    // Supabase's CDN can go on answering the session that already downloaded the file from
    // its own copy for a while (PROGRESS.md, "Known issues and risks").
    await button(attachments, "Prestani dijeliti nalaz_za_doktora.pdf").click();
    await expect(page.getByText("Ordinacija više ne vidi datoteku.")).toBeVisible();
    await expect(attachments.getByText("Vidite samo vi", { exact: true })).toBeVisible();
    const signedInAgain = await apiSignIn(DEMO_ACCOUNTS.dentist.email, DEMO_PASSWORD);
    await expectNoAccess("dentist, after sharing ended", signedInAgain, job.id, file, demo);

    // A photograph is shared from the large view.
    const photos = section(page, "Fotografije");
    await button(photos, "Otvori fotografiju boja_zuba.png").click();
    const large = page.getByRole("dialog", { name: "boja_zuba.png" });
    await expect(large.getByRole("img", { name: "boja_zuba.png" })).toBeVisible();
    await button(large, "Podijeli s ordinacijom").click();
    await expect(large).toHaveCount(0);
    await expect(photos.getByText("Podijeljeno s ordinacijom", { exact: true })).toBeVisible();
    expect((await dentist.storage.from(BUCKET).download(photo.path)).error).toBeNull();

    const main = page.getByRole("main");
    await expect(main.getByText("Privitak je podijeljen s ordinacijom.")).toBeVisible();
    await expect(main.getByText("Privitak više nije podijeljen s ordinacijom.")).toBeVisible();
    await expect(main.getByText("Fotografija je podijeljena s ordinacijom.")).toBeVisible();
  });

  test("a photograph the browser cannot show can still be downloaded", async ({
    page,
  }, testInfo) => {
    const owner = await ownerApi();
    const job = await newJob(owner, testInfo);
    const bytes = randomBytes(20_000);
    await apiUpload(owner, job.id, "photo", "IMG_0007.HEIC", bytes);

    await openJob(page, job.id);
    await button(section(page, "Fotografije"), "Otvori fotografiju IMG_0007.HEIC").click();
    const large = page.getByRole("dialog", { name: "IMG_0007.HEIC" });
    await expect(large.getByText("Ovu fotografiju preglednik ne može prikazati.")).toBeVisible();
    const saved = await download(page, button(large, "Preuzmi"));
    expect(saved.name).toBe("IMG_0007.HEIC");
    expect(saved.bytes.equals(bytes)).toBe(true);
  });
});

test.describe("who can reach a file", () => {
  test("an employee cannot list, open or download a clinic file, even knowing its id and path", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name === "mobile", NO_SCREEN);
    const owner = await ownerApi();
    const employee = await apiSignIn(DEMO_ACCOUNTS.employee.email, DEMO_PASSWORD);
    const job = await newJob(owner, testInfo);
    const stl = await apiUpload(owner, job.id, "stl", "tajni_model.stl", randomBytes(20_000));
    const photo = await apiUpload(owner, job.id, "photo", "lice_pacijenta.png", ONE_PIXEL_PNG);

    // The employee does see the job itself (it is in production), which is the point: the
    // job is visible, its files are not.
    const visibleJob = await employee.from("jobs").select("id").eq("id", job.id);
    expect(visibleJob.data).toEqual([{ id: job.id }]);

    await expectNoAccess("employee", employee, job.id, stl);
    await expectNoAccess("employee", employee, job.id, photo);

    // Sharing with the clinic is not sharing with the laboratory's staff.
    await owner.rpc("set_file_shared", { p_file_id: stl.fileId, p_shared: true });
    await expectNoAccess("employee, file shared with the clinic", employee, job.id, stl);

    // The functions refuse too.
    for (const [name, args] of [
      [
        "start_file_upload",
        { p_job_id: job.id, p_category: "attachment", p_original_name: "a.pdf", p_size_bytes: 10 },
      ],
      ["finish_file_upload", { p_version_id: stl.versionId }],
      ["cancel_file_upload", { p_version_id: stl.versionId }],
      ["set_file_shared", { p_file_id: stl.fileId, p_shared: false }],
      ["set_final_version", { p_version_id: stl.versionId, p_final: true }],
    ] as const) {
      const refused = await employee.rpc(name, args);
      expect(refused.error?.code, `employee: ${name}`).toBe("42501");
    }
    // Nothing changed.
    const still = await owner.from("job_files").select("visibility").eq("id", stl.fileId);
    expect(still.data).toEqual([{ visibility: "clinic" }]);

    // The owner's job card, where the files are listed, does not open for an employee.
    const context = await browser.newContext({ storageState: authFile("employee") });
    const page = await context.newPage();
    await page.goto(`/vlasnik/poslovi/${job.id}`);
    await expect(page).toHaveURL(/\/zaposlenik$/);
    await expect(page.getByText("tajni_model.stl")).toHaveCount(0);
    await context.close();
  });

  test("a dentist gets the shared files of the own clinic and nothing from another clinic", async ({}, testInfo) => {
    test.skip(testInfo.project.name === "mobile", NO_SCREEN);
    const owner = await ownerApi();
    const dentistA = await apiSignIn(DEMO_ACCOUNTS.dentist.email, DEMO_PASSWORD);
    const clinicB = await newClinicWithDentist(owner, testInfo);
    const dentistB = clinicB.api;

    const jobA = await newJob(owner, testInfo);
    const jobB = await newJob(owner, testInfo, clinicB);
    const bytesA = randomBytes(25_000);
    const bytesB = randomBytes(26_000);
    const sharedA = await apiUpload(owner, jobA.id, "stl", "model_a.stl", bytesA);
    const privateA = await apiUpload(
      owner,
      jobA.id,
      "stl",
      "samo_za_vlasnika.stl",
      randomBytes(9_000),
    );
    const sharedB = await apiUpload(owner, jobB.id, "stl", "model_b.stl", bytesB);
    await owner.rpc("set_file_shared", { p_file_id: sharedA.fileId, p_shared: true });
    await owner.rpc("set_file_shared", { p_file_id: sharedB.fileId, p_shared: true });

    // Each dentist: the shared file of the own clinic, bytes included.
    for (const [who, api, file, bytes] of [
      ["dentist A", dentistA, sharedA, bytesA],
      ["dentist B", dentistB, sharedB, bytesB],
    ] as const) {
      const rows = await api.from("job_files").select("id").eq("id", file.fileId);
      expect(rows.data, `${who}: own shared file`).toEqual([{ id: file.fileId }]);
      const fetched = await api.storage.from(BUCKET).download(file.path);
      expect(fetched.error, `${who}: download`).toBeNull();
      expect(Buffer.from(await (fetched.data as Blob).arrayBuffer()).equals(bytes)).toBe(true);
      const link = await api.storage.from(BUCKET).createSignedUrl(file.path, 60);
      expect(link.error, `${who}: link`).toBeNull();
    }

    // Nothing from the other clinic, although those files are shared (with their clinic).
    await expectNoAccess("dentist A, clinic B", dentistA, jobB.id, sharedB, {
      hasOwnFiles: true,
    });
    await expectNoAccess("dentist B, clinic A", dentistB, jobA.id, sharedA, { hasOwnFiles: true });
    await expectNoAccess("dentist B, clinic A", dentistB, jobA.id, privateA, { hasOwnFiles: true });

    // Not the file of the own clinic that the owner keeps private either.
    const hidden = await dentistA.from("job_files").select("id").eq("id", privateA.fileId);
    expect(hidden.data).toEqual([]);
    expect((await dentistA.storage.from(BUCKET).download(privateA.path)).error).not.toBeNull();
    expect(
      (await dentistA.storage.from(BUCKET).createSignedUrl(privateA.path, 60)).data,
    ).toBeNull();

    // What a dentist can list is exactly what is shared with the own clinic.
    const listedA = await dentistA.storage.from(BUCKET).list(`${jobA.clinicId}/${jobA.id}`);
    expect(listedA.data?.map((entry) => entry.name)).toEqual([sharedA.path.split("/")[2]]);
    const listedB = await dentistA.storage.from(BUCKET).list(`${jobB.clinicId}/${jobB.id}`);
    expect(listedB.data ?? []).toEqual([]);

    // A dentist cannot change sharing or mark versions.
    for (const [name, args] of [
      ["set_file_shared", { p_file_id: privateA.fileId, p_shared: true }],
      ["set_final_version", { p_version_id: sharedA.versionId, p_final: true }],
    ] as const) {
      expect((await dentistA.rpc(name, args)).error?.code, `dentist: ${name}`).toBe("42501");
    }
    // A dentist uploads only to an inquiry that is still open (Phase 4). This job is in
    // production, and the other one belongs to another clinic.
    const upload = { p_category: "photo", p_original_name: "a.jpg", p_size_bytes: 10 } as const;
    const toOwnJob = await dentistA.rpc("start_file_upload", { p_job_id: jobA.id, ...upload });
    expect(toOwnJob.error?.message, "dentist: upload to a job in production").toBe(
      "inquiry_not_open",
    );
    const toOtherClinic = await dentistA.rpc("start_file_upload", { p_job_id: jobB.id, ...upload });
    expect(toOtherClinic.error, "dentist: upload to another clinic's job").not.toBeNull();
    expect(toOtherClinic.error?.message).not.toBe("inquiry_not_open");
    const pending = await owner
      .from("job_file_versions")
      .select("id, job_files!inner(job_id)")
      .in("job_files.job_id", [jobA.id, jobB.id])
      .eq("status", "pending");
    expect(pending.data ?? [], "no upload was started").toEqual([]);
  });

  test("the accountant, an account waiting for approval and a visitor get nothing", async ({}, testInfo) => {
    test.skip(testInfo.project.name === "mobile", NO_SCREEN);
    const owner = await ownerApi();
    const job = await newJob(owner, testInfo);
    const file = await apiUpload(owner, job.id, "attachment", "nalaz.pdf", randomBytes(5_000));
    await owner.rpc("set_file_shared", { p_file_id: file.fileId, p_shared: true });

    const accountant = await apiSignIn(DEMO_ACCOUNTS.accountant.email, DEMO_PASSWORD);
    const pending = await apiSignIn(DEMO_ACCOUNTS.pending.email, DEMO_PASSWORD);
    await expectNoAccess("accountant", accountant, job.id, file);
    await expectNoAccess("pending account", pending, job.id, file);
    await expectNoAccess("visitor", apiClient(), job.id, file);

    // A request with no key at all.
    const bare = await fetch(`${supabaseUrl}/storage/v1/object/${BUCKET}/${file.path}`);
    expect(bare.ok).toBe(false);
  });

  test("a stored file cannot be written, replaced or deleted around the application", async ({}, testInfo) => {
    test.skip(testInfo.project.name === "mobile", NO_SCREEN);
    const owner = await ownerApi();
    const employee = await apiSignIn(DEMO_ACCOUNTS.employee.email, DEMO_PASSWORD);
    const dentist = await apiSignIn(DEMO_ACCOUNTS.dentist.email, DEMO_PASSWORD);
    const job = await newJob(owner, testInfo);
    const bytes = randomBytes(12_000);
    const file = await apiUpload(owner, job.id, "stl", "model.stl", bytes);
    await owner.rpc("set_file_shared", { p_file_id: file.fileId, p_shared: true });
    const folder = `${job.clinicId}/${job.id}`;
    const other = Buffer.from("drugi sadrzaj");
    const type = { contentType: "application/octet-stream" };

    // Even the owner writes only where an upload was started through the application.
    const stray = await owner.storage
      .from(BUCKET)
      .upload(`${folder}/${crypto.randomUUID()}`, other, type);
    expect(stray.error, "owner: an object nobody announced").not.toBeNull();
    const named = await owner.storage.from(BUCKET).upload(`${folder}/model.stl`, other, type);
    expect(named.error, "owner: an object under a file name").not.toBeNull();

    // A finished version cannot be replaced or removed by anyone.
    for (const [who, api] of [
      ["owner", owner],
      ["dentist", dentist],
      ["employee", employee],
    ] as const) {
      const storage = api.storage.from(BUCKET);
      expect(
        (await storage.upload(file.path, other, { ...type, upsert: true })).error,
        `${who}: overwrite`,
      ).not.toBeNull();
      expect(
        (await storage.upload(file.path, other, type)).error,
        `${who}: upload again`,
      ).not.toBeNull();
      expect(
        (await storage.update(file.path, other, type)).error,
        `${who}: replace`,
      ).not.toBeNull();
      expect((await storage.remove([file.path])).data ?? [], `${who}: delete`).toEqual([]);
      expect(
        (await storage.move(file.path, `${folder}/${crypto.randomUUID()}`)).error,
        `${who}: move`,
      ).not.toBeNull();
    }
    const after = await owner.storage.from(BUCKET).download(file.path);
    expect(after.error).toBeNull();
    expect(Buffer.from(await (after.data as Blob).arrayBuffer()).equals(bytes), "unchanged").toBe(
      true,
    );

    // An upload the owner has started can be completed by the owner alone.
    const started = await owner
      .rpc("start_file_upload", {
        p_job_id: job.id,
        p_category: "stl",
        p_original_name: "novi.stl",
        p_size_bytes: other.length,
      })
      .single<{ version_id: string; object_path: string }>();
    expect(started.error).toBeNull();
    const pendingPath = started.data?.object_path as string;
    for (const [who, api] of [
      ["employee", employee],
      ["dentist", dentist],
      ["visitor", apiClient()],
    ] as const) {
      const hijack = await api.storage.from(BUCKET).upload(pendingPath, other, type);
      expect(hijack.error, `${who}: into the owner's upload`).not.toBeNull();
    }
    // A dentist cannot write into the folder of the own clinic either.
    const own = await dentist.storage
      .from(BUCKET)
      .upload(`${folder}/${crypto.randomUUID()}`, other, type);
    expect(own.error, "dentist: own clinic folder").not.toBeNull();

    expect((await owner.storage.from(BUCKET).upload(pendingPath, other, type)).error).toBeNull();
    expect(
      (await owner.rpc("finish_file_upload", { p_version_id: started.data?.version_id })).error,
    ).toBeNull();
    // Once finished, the path is closed for the owner as well.
    expect(
      (await owner.storage.from(BUCKET).upload(pendingPath, bytes, { ...type, upsert: true }))
        .error,
    ).not.toBeNull();
  });
});
