"use client";

import { Check, Clock, Flame, Inbox, Plus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { DateInput } from "@/components/ui/date-input";
import { ConfirmDialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { LoadingState } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import {
  formatDate,
  formatDateTime,
  formatMoney,
  formatQuantity,
  parseDecimal,
} from "@/lib/format";
import { t, tPlural } from "@/lib/i18n";

// All sample text here is invented. Never paste real patient or clinic data into this page.

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h2 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">{title}</h2>
      {children}
    </section>
  );
}

function describeDecimal(input: string): string {
  const result = parseDecimal(input, { maxDecimals: 3 });
  if (result.ok) return `Vrijednost: ${formatQuantity(result.value, "g")}`;
  switch (result.error) {
    case "empty":
      return t("validation.number.empty");
    case "invalid":
      return t("validation.number.invalid");
    case "ambiguous":
      return t("validation.number.ambiguous");
    case "too_many_decimals":
      return tPlural("validation.number.tooManyDecimals", 3);
    case "negative":
      return t("validation.number.negative");
  }
}

export function UiShowcase() {
  const toast = useToast();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [quantity, setQuantity] = useState("2,5");

  const quantityResult = parseDecimal(quantity, { maxDecimals: 3 });

  function simulateSave() {
    setSaving(true);
    window.setTimeout(() => {
      setSaving(false);
      toast.success("Spremljeno.");
    }, 1200);
  }

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-8 p-4 pb-16">
      <header>
        <h1 className="text-2xl font-semibold">UI komponente</h1>
        <p className="mt-1 text-slate-600">
          Pregled osnovnih komponenti za razvoj. Ova stranica nije dio aplikacije za korisnike.
        </p>
      </header>

      <Section title="Gumbi">
        <div className="flex flex-wrap gap-3">
          <Button>Glavna radnja</Button>
          <Button variant="secondary">Sporedna radnja</Button>
          <Button variant="ghost">Tiha radnja</Button>
          <Button variant="danger">Opasna radnja</Button>
          <Button disabled>Onemogućeno</Button>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button size="lg" icon={<Check className="size-5" aria-hidden="true" />}>
            Veliki gumb
          </Button>
          <Button size="sm" variant="secondary">
            Mali gumb
          </Button>
          <Button loading={saving} onClick={simulateSave}>
            Spremi s čekanjem
          </Button>
        </div>
        <Button size="lg" fullWidth icon={<Plus className="size-5" aria-hidden="true" />}>
          Gumb pune širine
        </Button>
      </Section>

      <Section title="Polja za unos">
        <Card className="flex flex-col gap-4">
          <Input label="Naziv ordinacije" placeholder="npr. Ordinacija Primjer" />
          <Input label="Telefon" optional type="tel" inputMode="tel" />
          <Input
            label="Količina"
            hint="Decimale pišite sa zarezom."
            inputMode="decimal"
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
            error={quantityResult.ok ? undefined : describeDecimal(quantity)}
          />
          <p className="text-sm text-slate-600" data-testid="decimal-result">
            {quantityResult.ok ? describeDecimal(quantity) : "Vrijednost: –"}
          </p>
          <Select label="Prioritet" defaultValue="" placeholder="Odaberite prioritet">
            <option value="normal">Normalno</option>
            <option value="high">Visoki prioritet</option>
            <option value="urgent">Hitno</option>
          </Select>
          <DateInput label="Rok" name="rok" optional defaultValue="2026-12-27" />
          <Textarea label="Napomena" optional placeholder="Što je napravljeno?" />
          <Input label="Polje s greškom" defaultValue="abc" error="Upišite broj, na primjer 2,5." />
          <Input label="Onemogućeno polje" defaultValue="Ne može se mijenjati" disabled />
        </Card>
      </Section>

      <Section title="Kartica">
        <Card>
          <CardTitle>JOB-0001</CardTitle>
          <CardDescription>Izmišljeni primjer kartice posla.</CardDescription>
        </Card>
      </Section>

      <Section title="Oznake">
        <div className="flex flex-wrap gap-2">
          <Badge>Neutralno</Badge>
          <Badge tone="brand">Započeto</Badge>
          <Badge tone="info">Upit</Badge>
          <Badge tone="success" icon={<Check aria-hidden="true" />}>
            Gotovo
          </Badge>
          <Badge tone="warning" icon={<Clock aria-hidden="true" />}>
            Rok se približava
          </Badge>
          <Badge tone="danger" icon={<Flame aria-hidden="true" />}>
            Hitno
          </Badge>
        </div>
      </Section>

      <Section title="Dijalog, donji panel i obavijesti">
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" onClick={() => setConfirmOpen(true)}>
            Otvori dijalog
          </Button>
          <Button variant="secondary" onClick={() => setSheetOpen(true)}>
            Otvori donji panel
          </Button>
          <Button variant="secondary" onClick={() => toast.success("Spremljeno.")}>
            Pokaži obavijest
          </Button>
          <Button
            variant="secondary"
            onClick={() =>
              toast.error("Spremanje nije uspjelo.", "Provjerite vezu i pokušajte ponovno.")
            }
          >
            Pokaži grešku
          </Button>
        </div>
      </Section>

      <Section title="Stanja popisa">
        <Card className="p-0 sm:p-0">
          <LoadingState />
        </Card>
        <Card className="p-0 sm:p-0">
          <EmptyState
            icon={<Inbox />}
            title="Nemate dodijeljenih poslova"
            description="Posao možete preuzeti na kartici Dostupni poslovi."
            action={<Button variant="secondary">Dostupni poslovi</Button>}
          />
        </Card>
        <Card className="p-0 sm:p-0">
          <ErrorState onRetry={() => toast.info("Ponovno učitavanje…")} />
        </Card>
      </Section>

      <Section title="Datumi i brojevi">
        <Card>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
            <dt className="text-slate-600">Datum</dt>
            <dd data-testid="sample-date">{formatDate("2026-12-27")}</dd>
            <dt className="text-slate-600">Datum i vrijeme</dt>
            <dd>{formatDateTime("2026-12-27T13:05:00Z")}</dd>
            <dt className="text-slate-600">Iznos</dt>
            <dd>{formatMoney(1234.5)}</dd>
            <dt className="text-slate-600">Količina</dt>
            <dd>{formatQuantity(2.5, "g")}</dd>
          </dl>
        </Card>
      </Section>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => {
          setConfirmOpen(false);
          toast.success("Posao je arhiviran.");
        }}
        title="Arhivirati posao JOB-0001?"
        description="Posao više neće biti na popisu aktivnih. Vlasnik ga kasnije može vratiti."
        confirmLabel="Arhiviraj posao"
      />

      <BottomSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Završi fazu"
        description="Izmišljeni primjer obrasca u donjem panelu."
        footer={
          <>
            <Button
              size="lg"
              onClick={() => {
                setSheetOpen(false);
                toast.success("Faza je završena.");
              }}
            >
              Završi fazu
            </Button>
            <Button variant="secondary" onClick={() => setSheetOpen(false)}>
              {t("common.cancel")}
            </Button>
          </>
        }
      >
        <Textarea label="Napomena o radu" placeholder="Što je napravljeno?" />
      </BottomSheet>
    </main>
  );
}
