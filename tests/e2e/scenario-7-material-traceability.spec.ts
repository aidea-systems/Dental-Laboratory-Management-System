import { expect, test } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { apiSignIn, DEMO_ACCOUNTS, DEMO_PASSWORD, uniqueName } from "./support/env";
import {
  dayFromToday,
  lotRemaining,
  newEmployee,
  newMaterial,
  newProductionJob,
  ownerApi,
  type OwnEmployee,
  type ProductionJob,
} from "./support/jobs";
import {
  alertWith,
  button,
  choice,
  choose,
  chooseContaining,
  dialogNamed,
  download,
  field,
  heading,
  invented,
  navLink,
  NO_SCREEN,
  ownerWindow,
  section,
  shown,
  signInEmployee,
  statusWith,
} from "./support/screen";

// Phase 6, SRS 26.7, Scenario 7 ("Material Traceability"), and the phase's "Done when"
// items:
//
//   - Playwright passes scenario 7
//   - two simultaneous uses of the last quantity cannot make stock negative
//   - a failed row leaves stage, stock and history unchanged
//   - for every LOT, the sum of transactions equals the remaining quantity
//   - an employee API request cannot return cost or supplier
//
// Every test makes its own materials, LOTs, employees and jobs. Suppliers, prices and
// documents are invented.

const SUPPLIER = "Dental opskrba probna d.o.o.";

/** The stage of a job, as the database holds it. */
async function stageStatus(api: SupabaseClient, stageId: string) {
  const stage = await api.from("job_stages").select("status").eq("id", stageId).single();
  expect(stage.error).toBeNull();
  return stage.data?.status as string;
}

/** Every change of a LOT's quantity, and their sum. */
async function ledger(owner: SupabaseClient, lotId: string) {
  const rows = await owner
    .from("inventory_transactions")
    .select("type, quantity_change")
    .eq("lot_id", lotId);
  expect(rows.error).toBeNull();
  const entries = rows.data ?? [];
  // Thousandths, so the sum is exact.
  const sum = entries.reduce(
    (total, row) => total + Math.round(Number(row.quantity_change) * 1000),
    0,
  );
  return { types: entries.map((row) => row.type as string).sort(), sum: sum / 1000 };
}

async function takeStage(employee: OwnEmployee, job: ProductionJob) {
  const taken = await employee.api.rpc("take_stage", { p_stage_id: job.stageIds[0] });
  expect(taken.error, "take_stage").toBeNull();
}

const usedRow = (lotId: string, quantity: string) => ({ lot_id: lotId, quantity });

test.describe("scenario 7: a material is followed from the purchase to the job that used it", () => {
  test("the owner adds a material and a LOT, an employee uses it, stock falls, and the owner sees which job used it", async ({
    page,
    browser,
  }, testInfo) => {
    test.setTimeout(240_000);
    const owner = await ownerApi();
    const name = uniqueName("Cirkon disk", testInfo);
    const lot = `ZR-${Date.now().toString(36)}`;
    const bill = invented("racun-probni.pdf", 2048, "application/pdf");
    const [ana, job] = await Promise.all([
      newEmployee(owner, testInfo, "Ana"),
      newProductionJob(owner, testInfo),
    ]);
    await takeStage(ana, job);

    // 1. The owner creates a material.
    const ownerPage = await ownerWindow(browser);
    await ownerPage.goto("/vlasnik/materijali");
    await expect(heading(ownerPage, "Materijali")).toBeVisible();
    await button(ownerPage, "Novi materijal").click();
    const create = dialogNamed(ownerPage, "Novi materijal");
    await field(create, "Naziv materijala").fill(name);
    await button(create, "Dodaj materijal").click();
    await expect(shown(ownerPage, "Odaberite jedinicu mjere.")).toBeVisible();
    await choice(create, "Jedinica mjere").selectOption("g");
    await create.getByRole("combobox", { name: "Kategorija" }).fill("Cirkon");
    await create.getByRole("textbox", { name: "Najmanja zaliha (g)" }).fill("20");
    await button(create, "Dodaj materijal").click();
    await expect(statusWith(ownerPage, "Materijal je dodan.")).toBeVisible();

    // It is on the list with its stock and its unit, and no price.
    const listed = ownerPage.getByRole("main").getByRole("link", { name: new RegExp(name) });
    await expect(listed).toContainText("Na stanju: 0 g");
    await expect(listed).toContainText("najmanje 20 g");
    await expect(listed).not.toContainText("€");
    await listed.click();
    await expect(heading(ownerPage, name)).toBeVisible();
    await expect(shown(ownerPage, "Još nema LOT-ova. Zaprimite materijal.")).toBeVisible();

    // 2. The owner registers a LOT, with the purchase and its document.
    await button(ownerPage, "Zaprimi materijal").click();
    const receive = dialogNamed(ownerPage, `Zaprimi: ${name}`);
    await button(receive, "Zaprimi").click();
    await expect(receive.getByText("Ovo polje je obavezno.").first()).toBeVisible();
    await choice(receive, "Dobavljač").fill(SUPPLIER);
    await choice(receive, "LOT broj").fill(lot);
    await field(receive, "Količina (g)").fill("50");
    await field(receive, "Cijena po jedinici (€ za 1 g)").fill("2,50");
    await receive.getByRole("textbox", { name: "Rok trajanja" }).fill("31.12.2031.");
    await choose(ownerPage, button(receive, "Odaberi dokument"), [bill]);
    await expect(receive.getByText(bill.name)).toBeVisible();
    await button(receive, "Zaprimi").click();
    await expect(statusWith(ownerPage, "Materijal je zaprimljen.")).toBeVisible();
    await expect(statusWith(ownerPage, "Dokument je dodan uz nabavu.")).toBeVisible();

    const lots = section(ownerPage, "LOT-ovi");
    await expect(lots).toContainText(`LOT ${lot}`);
    await expect(lots).toContainText("Preostalo 50 g od zaprimljenih 50 g");
    await expect(lots).toContainText(`rok 31.12.2031. · 2,50 € za 1 g · ${SUPPLIER}`);
    const purchases = section(ownerPage, "Nabave");
    await expect(purchases).toContainText(`${SUPPLIER} · 50 g · 2,50 € za 1 g`);
    await expect(purchases).toContainText(bill.name);
    const saved = await download(ownerPage, button(purchases, `Preuzmi ${bill.name}`));
    expect(saved.name).toBe(bill.name);
    expect(saved.bytes.equals(bill.buffer)).toBe(true);

    const stored = await owner
      .from("material_lots")
      .select("id, material_id")
      .eq("lot_number", lot)
      .single();
    expect(stored.error).toBeNull();
    const lotId = stored.data?.id as string;

    // 3. The employee uses the material during production: a material step in "Završi fazu".
    await signInEmployee(page, ana);
    await page.goto(`/zaposlenik/poslovi/${job.id}/zavrsi`);
    await field(page, "Napomena").fill("Krunica izglodana.");
    await button(page, "Završi fazu").click();
    await expect(
      alertWith(page, "Upišite korišteni materijal ili označite „Nije korišten materijal“."),
    ).toBeVisible();

    // 4. The employee selects the LOT: it is offered with what is left, in the material's unit.
    await button(page, "Dodaj materijal").click();
    const row = page.getByRole("group", { name: "Materijal 1" });
    await chooseContaining(choice(row, "Materijal"), name);
    await expect(choice(row, "LOT").locator("option", { hasText: lot })).toHaveText(
      `${lot} · preostalo 50 g · rok 31.12.2031.`,
    );
    await chooseContaining(choice(row, "LOT"), lot);

    // "Done when": a row that fails leaves the stage, the stock and the history unchanged,
    // and the message names the LOT.
    await field(row, "Količina (g)").fill("60");
    await button(page, "Završi fazu").click();
    await expect(
      alertWith(
        page,
        `Na LOT-u ${lot} (${name}) nema dovoljno: preostalo je 50 g. Ništa nije spremljeno.`,
      ),
    ).toBeVisible();
    expect(await lotRemaining(owner, lotId)).toBe(50);
    expect(await stageStatus(owner, job.stageIds[0] as string)).toBe("in_progress");
    expect((await ledger(owner, lotId)).types).toEqual(["receipt"]);

    // 5. The employee records the consumed quantity; the unit stands beside it.
    await field(row, "Količina (g)").fill("2,5");
    await button(page, "Završi fazu").click();
    await expect(statusWith(page, "Faza je završena.")).toBeVisible();
    await expect(page).toHaveURL(/\/zaposlenik$/);

    // 6. Inventory is reduced automatically.
    expect(await lotRemaining(owner, lotId)).toBe(47.5);
    expect(await ledger(owner, lotId)).toEqual({ types: ["consumption", "receipt"], sum: 47.5 });

    // The employee sees what the stage used, on the job and in "Moja aktivnost".
    const entry = `${name} · LOT ${lot} · 2,5 g`;
    await page.goto(`/zaposlenik/poslovi/${job.id}`);
    await expect(shown(page, "Utrošeni materijal:")).toBeVisible();
    await expect(shown(page, entry)).toBeVisible();
    await expect(page.getByRole("main")).not.toContainText("€");
    await page.goto("/zaposlenik/aktivnost");
    await expect(
      page.getByRole("main").getByRole("listitem").filter({ hasText: job.number }).first(),
    ).toContainText(entry);

    // 7. The owner sees the consumption history, linked to the job and its stage.
    await ownerPage.reload();
    await expect(section(ownerPage, "LOT-ovi")).toContainText(
      "Preostalo 47,5 g od zaprimljenih 50 g",
    );
    const history = section(ownerPage, "Povijest zalihe");
    const consumption = history.getByRole("listitem").filter({ hasText: "Utrošak" });
    await expect(consumption).toContainText("-2,5 g");
    await expect(consumption).toContainText(`LOT ${lot}`);
    await expect(consumption).toContainText("faza „Priprema“");
    await expect(consumption).toContainText(ana.name);
    await expect(history.getByRole("listitem").filter({ hasText: "Zaprimanje" })).toContainText(
      "+50 g",
    );
    // The job is called by its patient, with the number beside.
    await consumption.getByRole("link", { name: new RegExp(`^Posao .*${job.number}`) }).click();
    await expect(heading(ownerPage, job.number)).toBeVisible();

    const materials = section(ownerPage, "Materijali");
    await expect(materials).toContainText(entry);
    await expect(materials).toContainText(ana.name);

    // The cost is closed until the owner opens it (BUILD_PHASES 3.4).
    await expect(materials).not.toContainText("€");
    await button(materials, "Prikaži trošak materijala").click();
    await expect(materials).toContainText("2,50 € za 1 g · 6,25 €");
    await expect(materials).toContainText("Ukupno: 6,25 €");
    await expect(materials.getByText("Trošak nepotpun")).toHaveCount(0);
    await button(materials, "Sakrij").click();
    await expect(materials).not.toContainText("€");

    // The next time this employee completes a stage, the material used last is offered
    // first, and of its LOTs the one that expires first (BUILD_PHASES Phase 6).
    const [second, sooner] = await Promise.all([
      newProductionJob(owner, testInfo),
      owner.rpc("receive_material", {
        p_material_id: stored.data?.material_id,
        p_lot_number: `${lot}-B`,
        p_quantity: "5",
        p_expiry_date: "2030-06-30",
        p_supplier: SUPPLIER,
        p_unit_price: "2.50",
        p_purchase_date: dayFromToday(-1),
      }),
    ]);
    expect(sooner.error, "a second LOT").toBeNull();
    await takeStage(ana, second);
    await page.goto(`/zaposlenik/poslovi/${second.id}/zavrsi`);
    await button(page, "Dodaj materijal").click();
    const next = page.getByRole("group", { name: "Materijal 1" });
    // The first option of each list is its "choose one" line.
    await expect(choice(next, "Materijal").locator("option").nth(1)).toHaveText(name);
    await chooseContaining(choice(next, "Materijal"), name);
    await expect(choice(next, "LOT").locator("option").nth(1)).toHaveText(
      `${lot}-B · preostalo 5 g · rok 30.06.2030.`,
    );
    await expect(choice(next, "LOT").locator("option").nth(2)).toHaveText(
      `${lot} · preostalo 47,5 g · rok 31.12.2031.`,
    );

    await ownerPage.context().close();
  });

  test("an employee adds a material and a LOT that are missing; the owner reviews them, and the cost is incomplete until a price is entered", async ({
    page,
    browser,
  }, testInfo) => {
    test.setTimeout(240_000);
    const owner = await ownerApi();
    const name = uniqueName("Akrilat novi", testInfo);
    const lot = `AK-${Date.now().toString(36)}`;
    const [ana, job] = await Promise.all([
      newEmployee(owner, testInfo, "Ana"),
      newProductionJob(owner, testInfo),
    ]);
    await takeStage(ana, job);

    await signInEmployee(page, ana);
    await page.goto(`/zaposlenik/poslovi/${job.id}/zavrsi`);
    await field(page, "Napomena").fill("Baza izlivena.");

    // The material in the employee's hand is not on the list (SRS 12.3, D23).
    await button(page, "Materijal nije na popisu").click();
    const newMaterialDialog = dialogNamed(page, "Novi materijal");
    await button(newMaterialDialog, "Dodaj materijal").click();
    await expect(shown(page, "Odaberite jedinicu mjere.")).toBeVisible();
    await field(newMaterialDialog, "Naziv materijala").fill(name);
    await choice(newMaterialDialog, "Jedinica mjere").selectOption("ml");
    // No price and no supplier is asked of an employee.
    await expect(newMaterialDialog.getByRole("textbox", { name: /Cijena|Dobavljač/ })).toHaveCount(
      0,
    );
    await button(newMaterialDialog, "Dodaj materijal").click();
    await expect(statusWith(page, "Materijal je dodan. Sada dodajte njegov LOT.")).toBeVisible();

    // It is chosen in the row at once, and has no LOT yet.
    const row = page.getByRole("group", { name: "Materijal 1" });
    await expect(choice(row, "Materijal").locator("option:checked")).toHaveText(name);
    await expect(
      shown(
        page,
        "Za ovaj materijal nema LOT-a na stanju. Dodajte LOT koji imate ili se javite vlasniku.",
      ),
    ).toBeVisible();

    await button(page, "LOT nije na popisu Materijal 1").click();
    const newLotDialog = dialogNamed(page, "Novi LOT");
    await expect(newLotDialog).toContainText(`Materijal: ${name}.`);
    await field(newLotDialog, "LOT broj").fill(lot);
    await field(newLotDialog, "Zaprimljena količina (ml)").fill("250");
    await newLotDialog.getByRole("textbox", { name: "Rok trajanja" }).fill("30.06.2032.");
    await expect(newLotDialog.getByRole("textbox", { name: /Cijena|Dobavljač/ })).toHaveCount(0);
    await button(newLotDialog, "Dodaj LOT").click();
    await expect(statusWith(page, "LOT je dodan.")).toBeVisible();

    // The new LOT is chosen, and can be used at once.
    await expect(choice(row, "LOT").locator("option:checked")).toHaveText(
      `${lot} · preostalo 250 ml · rok 30.06.2032.`,
    );
    await field(row, "Količina (ml)").fill("1,5");
    await button(page, "Završi fazu").click();
    await expect(statusWith(page, "Faza je završena.")).toBeVisible();

    const stored = await owner
      .from("material_lots")
      .select("id, material_id, remaining_qty, needs_review")
      .eq("lot_number", lot)
      .single();
    expect(stored.error).toBeNull();
    expect(Number(stored.data?.remaining_qty)).toBe(248.5);
    expect(stored.data?.needs_review).toBe(true);
    const materialId = stored.data?.material_id as string;

    // The owner is told about both entries.
    const told = await owner
      .from("notifications")
      .select("type, payload")
      .eq("payload->>material_id", materialId)
      .order("type");
    expect(told.data).toEqual([
      { type: "lot_needs_review", payload: { material: name, lot, material_id: materialId } },
      { type: "material_needs_review", payload: { material: name, material_id: materialId } },
    ]);

    // The cost of the job is incomplete, not lower (D24).
    const ownerPage = await ownerWindow(browser);
    await ownerPage.goto(`/vlasnik/poslovi/${job.id}`);
    const materials = section(ownerPage, "Materijali");
    await expect(materials).toContainText(`${name} · LOT ${lot} · 1,5 ml`);
    await button(materials, "Prikaži trošak materijala").click();
    await expect(materials.getByText("Trošak nepotpun")).toBeVisible();
    await expect(materials).toContainText("cijena nije upisana · –");
    await expect(materials).toContainText("Poznati dio: 0,00 €");
    await expect(materials).toContainText(`Cijena nije upisana za: LOT ${lot} (${name}).`);
    await expect(materials.getByText(/^Ukupno:/)).toHaveCount(0);

    // The review list holds the material and the LOT, with who entered them.
    await ownerPage.goto("/vlasnik/materijali");
    await ownerPage.getByRole("link", { name: /zaposlenika ček(a|aju) vaš pregled/ }).click();
    await expect(heading(ownerPage, "Unosi za pregled")).toBeVisible();
    const waiting = ownerPage.getByRole("main").getByRole("listitem");
    const materialItem = waiting.filter({ hasText: "Novi materijal" }).filter({ hasText: name });
    const lotItem = waiting.filter({ hasText: "Novi LOT" }).filter({ hasText: name });
    await expect(materialItem).toContainText("Jedinica: ml");
    await expect(materialItem).toContainText(`Upisao/la: ${ana.name}`);
    await expect(lotItem).toContainText(`LOT ${lot}, ${name}`);
    await expect(lotItem).toContainText("Zaprimljeno: 250 ml · rok 30.06.2032.");

    // The owner looks at the material and marks it.
    await button(materialItem, `Pregledano ${name}`).click();
    await expect(statusWith(ownerPage, "Označeno kao pregledano.")).toBeVisible();
    await expect(materialItem).toHaveCount(0);

    // The LOT gets its price on the material's page; that is its review.
    await lotItem.getByRole("link", { name: /^Otvori materijal/ }).click();
    await expect(heading(ownerPage, name)).toBeVisible();
    const lots = section(ownerPage, "LOT-ovi");
    await expect(lots).toContainText("cijena nije upisana");
    await expect(lots.getByText("Za pregled")).toBeVisible();
    await button(lots, `Upiši cijenu LOT ${lot}`).click();
    const price = dialogNamed(ownerPage, `Cijena: LOT ${lot}`);
    await field(price, "Cijena po jedinici (€ za 1 ml)").fill("4");
    await button(price, "Spremi").click();
    await expect(statusWith(ownerPage, "Cijena je spremljena.")).toBeVisible();
    await expect(lots).toContainText("4,00 € za 1 ml");
    await expect(lots.getByText("Za pregled")).toHaveCount(0);

    // The cost of the job is complete now: 1,5 ml at 4,00 €.
    await ownerPage.goto(`/vlasnik/poslovi/${job.id}`);
    await button(section(ownerPage, "Materijali"), "Prikaži trošak materijala").click();
    await expect(section(ownerPage, "Materijali")).toContainText("Ukupno: 6,00 €");
    await expect(section(ownerPage, "Materijali").getByText("Trošak nepotpun")).toHaveCount(0);

    await ownerPage.context().close();
  });

  test("the owner corrects a wrong entry with a reversal, adds the right one, and corrects the stock with a reason", async ({
    browser,
  }, testInfo) => {
    test.setTimeout(240_000);
    const owner = await ownerApi();
    const [ana, job, material] = await Promise.all([
      newEmployee(owner, testInfo, "Ana"),
      newProductionJob(owner, testInfo),
      newMaterial(owner, testInfo, { quantity: "10", unitPrice: "3.00", minStock: "8" }),
    ]);
    await takeStage(ana, job);
    const completed = await ana.api.rpc("complete_stage", {
      p_stage_id: job.stageIds[0],
      p_note: "Upisano previše.",
      p_request_id: crypto.randomUUID(),
      p_materials: [usedRow(material.lotId, "3")],
    });
    expect(completed.error, "complete_stage").toBeNull();
    expect(await lotRemaining(owner, material.lotId)).toBe(7);

    // SRS 12.4: the use that took the material below its minimum told the owner, once.
    const low = await owner
      .from("notifications")
      .select("type, payload")
      .eq("type", "material_low_stock")
      .eq("payload->>material_id", material.id);
    expect(low.data).toEqual([
      {
        type: "material_low_stock",
        payload: { material: material.name, material_id: material.id },
      },
    ]);

    const page = await ownerWindow(browser);
    await page.goto("/vlasnik/materijali");
    const listed = page.getByRole("main").getByRole("link", { name: new RegExp(material.name) });
    await expect(listed).toContainText("Ispod najmanje zalihe");
    await expect(listed).toContainText("Na stanju: 7 g");

    // The wrong entry is taken back, not edited: it stays listed, marked.
    await page.goto(`/vlasnik/poslovi/${job.id}`);
    const materials = section(page, "Materijali");
    const wrong = `${material.name} · LOT ${material.lotNumber} · 3 g`;
    await button(materials, `Storniraj ${wrong}`).click();
    const reverse = dialogNamed(page, "Storniraj unos");
    await expect(reverse).toContainText("Unos ostaje u povijesti");
    await button(reverse, "Storniraj").click();
    await expect(shown(page, "Upišite razlog.")).toBeVisible();
    await field(reverse, "Razlog").fill("Upisana je kriva količina.");
    await button(reverse, "Storniraj").click();
    await expect(statusWith(page, "Unos je storniran.")).toBeVisible();
    const reversed = materials.getByRole("listitem").filter({ hasText: wrong });
    await expect(reversed).toContainText("Stornirano");
    await expect(button(materials, `Storniraj ${wrong}`)).toHaveCount(0);
    expect(await lotRemaining(owner, material.lotId)).toBe(10);

    // The right entry is added to the completed stage.
    await button(materials, "Dodaj utrošak").click();
    const add = dialogNamed(page, "Dodaj utrošak");
    await expect(choice(add, "Faza").locator("option:checked")).toHaveText("Priprema");
    await chooseContaining(choice(add, "Materijal"), material.name);
    await chooseContaining(choice(add, "LOT"), material.lotNumber);
    await field(add, "Količina (g)").fill("2");
    await button(add, "Dodaj utrošak").click();
    await expect(statusWith(page, "Utrošak je dodan.")).toBeVisible();
    await expect(materials).toContainText(`${material.name} · LOT ${material.lotNumber} · 2 g`);
    expect(await lotRemaining(owner, material.lotId)).toBe(8);

    // The job's history says what happened, without material or quantity.
    await expect(shown(page, "Storniran je unos materijala na fazi „Priprema“.")).toBeVisible();
    await expect(shown(page, "Dodan je utrošak materijala na fazi „Priprema“.")).toBeVisible();
    // The cost counts only what was not taken back: 2 g at 3,00 €.
    await button(materials, "Prikaži trošak materijala").click();
    await expect(materials).toContainText("Ukupno: 6,00 €");

    // BUILD_PHASES 3.4: the section is closed again after the owner was elsewhere, although
    // the page itself was kept.
    await navLink(page, "Poslovi").click();
    await expect(heading(page, "Poslovi")).toBeVisible();
    await page.goBack();
    await expect(heading(page, job.number)).toBeVisible();
    await expect(button(section(page, "Materijali"), "Prikaži trošak materijala")).toBeVisible();
    await expect(section(page, "Materijali")).not.toContainText("€");

    // The owner completes the next stage and records material in the same dialog.
    await button(page, "Završi fazu Izrada").click();
    const complete = dialogNamed(page, "Završi fazu „Izrada“");
    await field(complete, "Napomena").fill("Završio vlasnik.");
    await button(complete, "Završi fazu").click();
    await expect(
      alertWith(page, "Upišite korišteni materijal ili označite „Nije korišten materijal“."),
    ).toBeVisible();
    // Adding what is missing from the list belongs to the stock screens, not here.
    await expect(button(complete, "Materijal nije na popisu")).toHaveCount(0);
    await button(complete, "Dodaj materijal").click();
    const ownerRow = complete.getByRole("group", { name: "Materijal 1" });
    await chooseContaining(choice(ownerRow, "Materijal"), material.name);
    await chooseContaining(choice(ownerRow, "LOT"), material.lotNumber);
    await field(ownerRow, "Količina (g)").fill("0,5");
    await button(complete, "Završi fazu").click();
    await expect(statusWith(page, "Faza je završena.")).toBeVisible();
    expect(await lotRemaining(owner, material.lotId)).toBe(7.5);

    // "Ispravi stanje": the real quantity and a reason.
    await page.goto(`/vlasnik/materijali/${material.id}`);
    await expect(heading(page, material.name)).toBeVisible();
    const lots = section(page, "LOT-ovi");
    await button(lots, `Ispravi stanje LOT ${material.lotNumber}`).click();
    const adjust = dialogNamed(page, `Ispravi stanje: LOT ${material.lotNumber}`);
    await expect(adjust).toContainText("Sada je upisano 7,5 g.");
    await field(adjust, "Stvarno stanje (g)").fill("7");
    await button(adjust, "Ispravi stanje").click();
    await expect(shown(page, "Upišite razlog.")).toBeVisible();
    await field(adjust, "Razlog").fill("Inventura: dio je rasut.");
    await button(adjust, "Ispravi stanje").click();
    await expect(statusWith(page, "Stanje je ispravljeno.")).toBeVisible();
    await expect(lots).toContainText("Preostalo 7 g od zaprimljenih 10 g");

    const history = section(page, "Povijest zalihe");
    const adjustment = history.getByRole("listitem").filter({ hasText: "Ispravak stanja" });
    await expect(adjustment).toContainText("-0,5 g");
    await expect(adjustment).toContainText("Razlog: Inventura: dio je rasut.");
    await expect(adjustment).toContainText(DEMO_ACCOUNTS.owner.fullName);
    await expect(history.getByRole("listitem").filter({ hasText: "Storno" })).toContainText(
      "Razlog: Upisana je kriva količina.",
    );

    // "Done when": the sum of the LOT's transactions equals what is left.
    expect(await ledger(owner, material.lotId)).toEqual({
      types: ["adjustment", "consumption", "consumption", "consumption", "receipt", "reversal"],
      sum: 7,
    });
    expect(await lotRemaining(owner, material.lotId)).toBe(7);

    // Nothing of the history can be rewritten or removed, not even by the owner.
    const edited = await owner
      .from("inventory_transactions")
      .update({ quantity_change: 1 })
      .eq("lot_id", material.lotId)
      .select("id");
    expect(edited.error?.code).toBe("42501");
    const removed = await owner
      .from("inventory_transactions")
      .delete()
      .eq("lot_id", material.lotId)
      .select("id");
    expect(removed.error?.code).toBe("42501");
    const typedOver = await owner
      .from("material_lots")
      .update({ remaining_qty: 100 })
      .eq("id", material.lotId)
      .select("id");
    expect(typedOver.error?.code).toBe("42501");

    await page.context().close();
  });
});

test.describe("what is offered in the material step", () => {
  test("an expired LOT is not offered until the owner allows it; a material taken out of use is not offered at all", async ({
    page,
    browser,
  }, testInfo) => {
    test.setTimeout(240_000);
    const owner = await ownerApi();
    const [ana, job, material] = await Promise.all([
      newEmployee(owner, testInfo, "Ana"),
      newProductionJob(owner, testInfo),
      newMaterial(owner, testInfo, { expiryDate: "2020-01-31" }),
    ]);
    await takeStage(ana, job);
    const noLot =
      "Za ovaj materijal nema LOT-a na stanju. Dodajte LOT koji imate ili se javite vlasniku.";

    // D25: the employee finds the material, and no LOT of it.
    await signInEmployee(page, ana);
    await page.goto(`/zaposlenik/poslovi/${job.id}/zavrsi`);
    await button(page, "Dodaj materijal").click();
    const row = page.getByRole("group", { name: "Materijal 1" });
    await chooseContaining(choice(row, "Materijal"), material.name);
    await expect(shown(page, noLot)).toBeVisible();

    // The owner sees the LOT marked, on the list and on the material's page.
    const ownerPage = await ownerWindow(browser);
    await ownerPage.goto("/vlasnik/materijali");
    await expect(
      ownerPage.getByRole("main").getByRole("link", { name: new RegExp(material.name) }),
    ).toContainText("Istekao rok");
    await ownerPage.goto(`/vlasnik/materijali/${material.id}`);
    const lots = section(ownerPage, "LOT-ovi");
    await expect(lots.getByText("Istekao rok", { exact: true })).toBeVisible();
    await expect(lots).toContainText("rok 31.01.2020.");

    // The owner allows the exception for this LOT.
    await button(lots, `Rok trajanja LOT ${material.lotNumber}`).click();
    const edit = dialogNamed(ownerPage, `LOT ${material.lotNumber}`);
    await expect(edit.getByRole("textbox", { name: "Rok trajanja" })).toHaveValue("31.01.2020.");
    await edit.getByRole("checkbox", { name: "Dopusti upotrebu nakon isteka roka" }).check();
    await button(edit, "Spremi").click();
    await expect(statusWith(ownerPage, "LOT je spremljen.")).toBeVisible();
    await expect(lots.getByText("Istekao rok, upotreba dopuštena")).toBeVisible();
    const logged = await owner
      .from("audit_log")
      .select("action")
      .eq("entity_id", material.lotId)
      .eq("action", "lot.expired_use_allowed");
    expect(logged.data).toHaveLength(1);

    // Now the employee is offered the LOT, and uses it.
    await page.reload();
    const again = page.getByRole("group", { name: "Materijal 1" });
    await expect(choice(again, "Materijal")).toHaveValue(material.id);
    await chooseContaining(choice(again, "LOT"), material.lotNumber);
    await field(again, "Količina (g)").fill("1");
    await field(page, "Napomena").fill("Stari LOT, uz dopuštenje.");
    await button(page, "Završi fazu").click();
    await expect(statusWith(page, "Faza je završena.")).toBeVisible();
    expect(await lotRemaining(owner, material.lotId)).toBe(49);

    // The owner corrects the material: the unit is fixed once a quantity was recorded.
    await ownerPage.reload();
    await button(ownerPage, "Uredi podatke").click();
    const editMaterial = dialogNamed(ownerPage, "Uredi materijal");
    await expect(choice(editMaterial, "Jedinica mjere")).toBeDisabled();
    await expect(editMaterial).toContainText(
      "Jedinica se više ne može mijenjati jer su u njoj već upisane količine.",
    );
    const renamed = `${material.name} novi`;
    await field(editMaterial, "Naziv materijala").fill(renamed);
    await button(editMaterial, "Spremi").click();
    await expect(statusWith(ownerPage, "Promjene su spremljene.")).toBeVisible();
    await expect(heading(ownerPage, renamed)).toBeVisible();
    const kept = await owner.from("materials").select("name, unit").eq("id", material.id).single();
    expect(kept.data).toEqual({ name: renamed, unit: "g" });

    // Taken out of use: it cannot be received, and employees are not offered it.
    await button(ownerPage, "Makni iz upotrebe").click();
    await expect(statusWith(ownerPage, "Materijal više nije u upotrebi.")).toBeVisible();
    await expect(ownerPage.getByRole("main").getByText("Nije u upotrebi")).toBeVisible();
    await expect(button(ownerPage, "Zaprimi materijal")).toHaveCount(0);

    const other = await newProductionJob(owner, testInfo);
    await takeStage(ana, other);
    await page.goto(`/zaposlenik/poslovi/${other.id}/zavrsi`);
    await button(page, "Dodaj materijal").click();
    await expect(
      choice(page.getByRole("group", { name: "Materijal 1" }), "Materijal").locator("option", {
        hasText: material.name,
      }),
    ).toHaveCount(0);

    await button(ownerPage, "Vrati u upotrebu").click();
    await expect(statusWith(ownerPage, "Materijal je ponovno u upotrebi.")).toBeVisible();
    await expect(button(ownerPage, "Zaprimi materijal")).toBeVisible();
    await ownerPage.context().close();
  });
});

test.describe("stock cannot be used twice, and a failed row changes nothing", () => {
  test("two employees use the last quantity of a LOT at the same moment: one succeeds, and stock is never below zero", async ({}, testInfo) => {
    test.skip(testInfo.project.name === "mobile", NO_SCREEN);
    test.setTimeout(180_000);
    const owner = await ownerApi();
    const [ana, boris] = await Promise.all([
      newEmployee(owner, testInfo, "Ana"),
      newEmployee(owner, testInfo, "Boris"),
    ]);

    for (const round of [1, 2, 3, 4, 5]) {
      // One gram is left; each of the two needs 0,6.
      const [material, anaJob, borisJob] = await Promise.all([
        newMaterial(owner, testInfo, { quantity: "1" }),
        newProductionJob(owner, testInfo),
        newProductionJob(owner, testInfo),
      ]);
      await Promise.all([takeStage(ana, anaJob), takeStage(boris, borisJob)]);

      const request = (job: ProductionJob) => ({
        p_stage_id: job.stageIds[0],
        p_note: "Zadnja količina.",
        p_request_id: crypto.randomUUID(),
        p_materials: [usedRow(material.lotId, "0.6")],
      });
      const results = await Promise.all([
        ana.api.rpc("complete_stage", request(anaJob)),
        boris.api.rpc("complete_stage", request(borisJob)),
      ]);
      const outcomes = [
        { job: anaJob, error: results[0].error },
        { job: borisJob, error: results[1].error },
      ];
      const winners = outcomes.filter((outcome) => outcome.error === null);
      const losers = outcomes.filter((outcome) => outcome.error !== null);
      expect(winners, `round ${round}`).toHaveLength(1);
      expect(losers, `round ${round}`).toHaveLength(1);

      // The one who was second is told which LOT is short, and what is left of it.
      const refused = losers[0]?.error;
      expect(refused?.message).toBe("lot_stock_too_low");
      expect(JSON.parse(refused?.details ?? "{}")).toEqual({
        material: material.name,
        lot: material.lotNumber,
        remaining: 0.4,
        unit: "g",
      });

      expect(await lotRemaining(owner, material.lotId), `round ${round}`).toBe(0.4);
      expect(await ledger(owner, material.lotId)).toEqual({
        types: ["consumption", "receipt"],
        sum: 0.4,
      });
      // The loser's stage and history are as they were.
      const lost = losers[0]?.job as ProductionJob;
      expect(await stageStatus(owner, lost.stageIds[0] as string)).toBe("in_progress");
      const events = await owner
        .from("job_events")
        .select("id")
        .eq("job_id", lost.id)
        .eq("type", "stage.completed");
      expect(events.data).toEqual([]);
      expect(await stageStatus(owner, winners[0]?.job.stageIds[0] as string)).toBe("completed");
    }
  });

  test("one row with too little stock: nothing of the request is saved, and the same request works once it is corrected", async ({}, testInfo) => {
    test.skip(testInfo.project.name === "mobile", NO_SCREEN);
    test.setTimeout(120_000);
    const owner = await ownerApi();
    const [ana, job, plenty, short] = await Promise.all([
      newEmployee(owner, testInfo, "Ana"),
      newProductionJob(owner, testInfo),
      newMaterial(owner, testInfo, { quantity: "100" }),
      newMaterial(owner, testInfo, { quantity: "2", unit: "ml" }),
    ]);
    await takeStage(ana, job);
    const requestId = crypto.randomUUID();
    const request = (shortQuantity: string) => ({
      p_stage_id: job.stageIds[0],
      p_note: "Dva materijala.",
      p_request_id: requestId,
      p_materials: [usedRow(plenty.lotId, "10"), usedRow(short.lotId, shortQuantity)],
    });

    const failed = await ana.api.rpc("complete_stage", request("2.001"));
    expect(failed.error?.message).toBe("lot_stock_too_low");
    expect(JSON.parse(failed.error?.details ?? "{}")).toEqual({
      material: short.name,
      lot: short.lotNumber,
      remaining: 2,
      unit: "ml",
    });
    expect(await lotRemaining(owner, plenty.lotId)).toBe(100);
    expect(await lotRemaining(owner, short.lotId)).toBe(2);
    expect((await ledger(owner, plenty.lotId)).types).toEqual(["receipt"]);
    expect((await ledger(owner, short.lotId)).types).toEqual(["receipt"]);
    expect(await stageStatus(owner, job.stageIds[0] as string)).toBe("in_progress");
    expect(await stageStatus(owner, job.stageIds[1] as string)).toBe("pending");
    const events = await owner
      .from("job_events")
      .select("id")
      .eq("job_id", job.id)
      .eq("type", "stage.completed");
    expect(events.data).toEqual([]);

    // No list at all is refused: "no material" has to be said.
    const silent = await ana.api.rpc("complete_stage", {
      p_stage_id: job.stageIds[0],
      p_note: "Bez popisa.",
      p_request_id: requestId,
    });
    expect(silent.error?.message).toBe("materials_required");

    // The corrected request goes through, and sending it again takes nothing twice.
    const [first, second] = await Promise.all([
      ana.api.rpc("complete_stage", request("2")),
      ana.api.rpc("complete_stage", request("2")),
    ]);
    expect(first.error).toBeNull();
    expect(second.error).toBeNull();
    expect(await ledger(owner, plenty.lotId)).toEqual({
      types: ["consumption", "receipt"],
      sum: 90,
    });
    expect(await ledger(owner, short.lotId)).toEqual({ types: ["consumption", "receipt"], sum: 0 });
    expect(await lotRemaining(owner, plenty.lotId)).toBe(90);
    expect(await lotRemaining(owner, short.lotId)).toBe(0);

    // An expired LOT is refused (D25) until the owner allows it.
    const [expired, other] = await Promise.all([
      newMaterial(owner, testInfo, { expiryDate: "2020-01-31" }),
      newProductionJob(owner, testInfo),
    ]);
    await takeStage(ana, other);
    const withExpired = {
      p_stage_id: other.stageIds[0],
      p_note: "Stari LOT.",
      p_request_id: crypto.randomUUID(),
      p_materials: [usedRow(expired.lotId, "1")],
    };
    const tooOld = await ana.api.rpc("complete_stage", withExpired);
    expect(tooOld.error?.message).toBe("lot_expired");
    expect(await lotRemaining(owner, expired.lotId)).toBe(50);
    const allowed = await owner.rpc("update_lot", {
      p_lot_id: expired.lotId,
      p_expiry_date: "2020-01-31",
      p_expired_use_allowed: true,
    });
    expect(allowed.error).toBeNull();
    expect((await ana.api.rpc("complete_stage", withExpired)).error).toBeNull();
    expect(await lotRemaining(owner, expired.lotId)).toBe(49);
  });
});

test.describe("what an employee can read about materials", () => {
  test("no API request of an employee returns a cost, a price, a supplier or a purchase document", async ({}, testInfo) => {
    test.skip(testInfo.project.name === "mobile", NO_SCREEN);
    test.setTimeout(120_000);
    const owner = await ownerApi();
    const [ana, job, material] = await Promise.all([
      newEmployee(owner, testInfo, "Ana"),
      newProductionJob(owner, testInfo),
      newMaterial(owner, testInfo, { unitPrice: "7.77" }),
    ]);
    await takeStage(ana, job);
    const used = await ana.api.rpc("complete_stage", {
      p_stage_id: job.stageIds[0],
      p_note: "Potrošeno.",
      p_request_id: crypto.randomUUID(),
      p_materials: [usedRow(material.lotId, "4")],
    });
    expect(used.error).toBeNull();

    // A document of the purchase, stored the way the owner's screen stores it.
    const bytes = invented("racun.pdf", 1024, "application/pdf");
    const started = await owner.rpc("start_purchase_document", {
      p_purchase_id: material.purchaseId,
      p_original_name: bytes.name,
      p_size_bytes: bytes.buffer.length,
      p_mime_type: bytes.mimeType,
    });
    expect(started.error, "start_purchase_document").toBeNull();
    const document = (
      started.data as { document_id: string; bucket_name: string; object_path: string }[]
    )[0];
    const path = document?.object_path as string;
    const sent = await owner.storage
      .from("documents")
      .upload(path, bytes.buffer, { contentType: bytes.mimeType });
    expect(sent.error, "upload").toBeNull();
    const finished = await owner.rpc("finish_purchase_document", {
      p_document_id: document?.document_id,
    });
    expect(finished.error).toBeNull();

    // The owner reads all of it: the test would prove nothing if these were empty for all.
    const ownerCost = await owner
      .from("lot_costs")
      .select("unit_cost")
      .eq("lot_id", material.lotId);
    expect(ownerCost.data).toEqual([{ unit_cost: 7.77 }]);
    expect((await owner.storage.from("documents").download(path)).error).toBeNull();
    const ownerJobCost = await owner.rpc("job_material_costs", { p_job_id: job.id });
    expect(ownerJobCost.data).toHaveLength(1);

    const accounts: { who: string; api: SupabaseClient; staff: boolean }[] = [
      { who: "employee", api: ana.api, staff: true },
      {
        who: "dentist",
        api: await apiSignIn(DEMO_ACCOUNTS.dentist.email, DEMO_PASSWORD),
        staff: false,
      },
      {
        who: "accountant",
        api: await apiSignIn(DEMO_ACCOUNTS.accountant.email, DEMO_PASSWORD),
        staff: false,
      },
    ];

    for (const { who, api, staff } of accounts) {
      // The tables that hold money and suppliers give nothing.
      for (const table of ["lot_costs", "material_purchases", "purchase_documents"]) {
        const rows = await api.from(table).select("*");
        expect(rows.data ?? [], `${who}: ${table}`).toEqual([]);
      }
      const jobCost = await api.rpc("job_material_costs", { p_job_id: job.id });
      expect(jobCost.data ?? [], `${who}: job_material_costs`).toEqual([]);

      // What an employee does read holds no such column, and joining the money in gives
      // nothing either. A dentist and the accountant read no material at all.
      const lotsRead = await api.from("material_lots").select("*").eq("id", material.lotId);
      const materialsRead = await api.from("materials").select("*").eq("id", material.id);
      expect(lotsRead.data ?? [], `${who}: material_lots`).toHaveLength(staff ? 1 : 0);
      expect(materialsRead.data ?? [], `${who}: materials`).toHaveLength(staff ? 1 : 0);
      for (const row of [...(lotsRead.data ?? []), ...(materialsRead.data ?? [])]) {
        expect(Object.keys(row).join(" "), who).not.toMatch(/cost|price|supplier/);
      }
      const joined = await api
        .from("material_lots")
        .select("id, lot_costs(unit_cost, supplier), material_purchases(supplier, unit_price)")
        .eq("id", material.lotId);
      for (const row of joined.data ?? []) {
        expect(row.lot_costs ?? [], `${who}: joined cost`).toEqual([]);
        expect(row.material_purchases ?? [], `${who}: joined purchases`).toEqual([]);
      }
      const receipts = await api
        .from("inventory_transactions")
        .select("id")
        .eq("lot_id", material.lotId)
        .eq("type", "receipt");
      expect(receipts.data ?? [], `${who}: receipts`).toEqual([]);

      // Nothing answers with the figure itself, wherever it is asked for.
      const everything = JSON.stringify([
        lotsRead.data,
        materialsRead.data,
        joined.data,
        jobCost.data,
      ]);
      expect(everything, who).not.toContain("7.77");
      expect(everything, who).not.toContain("Dental opskrba");

      // The document of the purchase cannot be fetched, linked to or listed.
      const storage = api.storage.from("documents");
      expect((await storage.download(path)).error, `${who}: download`).not.toBeNull();
      expect((await storage.createSignedUrl(path, 60)).data, `${who}: link`).toBeNull();
      expect(
        (await storage.list(`purchases/${material.purchaseId}`)).data ?? [],
        `${who}: listing`,
      ).toEqual([]);

      // And none of the owner's functions can be called.
      const calls = await Promise.all([
        api.rpc("set_lot_cost", { p_lot_id: material.lotId, p_unit_cost: "1" }),
        api.rpc("adjust_stock", { p_lot_id: material.lotId, p_new_quantity: "500", p_reason: "x" }),
        api.rpc("receive_material", {
          p_material_id: material.id,
          p_lot_number: "X",
          p_quantity: "1",
          p_supplier: "Netko",
          p_unit_price: "1",
          p_purchase_date: "2026-01-01",
        }),
        api.rpc("start_purchase_document", {
          p_purchase_id: material.purchaseId,
          p_original_name: "x.pdf",
          p_size_bytes: 10,
        }),
      ]);
      expect(
        calls.map((call) => call.error?.code),
        `${who}: owner's functions`,
      ).toEqual(["42501", "42501", "42501", "42501"]);
    }

    // Nothing above changed the LOT.
    expect(await lotRemaining(owner, material.lotId)).toBe(46);
    expect(
      (await owner.from("lot_costs").select("unit_cost").eq("lot_id", material.lotId)).data,
    ).toEqual([{ unit_cost: 7.77 }]);
  });
});
