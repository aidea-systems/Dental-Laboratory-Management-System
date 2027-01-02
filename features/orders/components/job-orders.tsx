"use client";

import { Download, FilePlus2, X } from "lucide-react";
import { useLayoutEffect, useState } from "react";
import { ActionButton } from "@/components/ui/action-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { FormDialog } from "@/components/ui/form-dialog";
import { useToast } from "@/components/ui/toast";
import type { ClinicKind } from "@/features/clinics/kind";
import { kindLabel } from "@/features/work-types/job-kinds";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { cancelJobOrderAction, createJobOrderAction, getJobOrderAction } from "../actions";
import { saveJobOrderPdf } from "../order-pdf";
import { ORDER_KIND_FIELD, type JobOrder, type JobOrderDocument } from "../schemas";

interface OrderableKind {
  workTypeId: string;
  name: string;
  quantity: number;
}

/**
 * "Kreiraj narudžbenicu": the kinds of work of the job that are on no order yet, each with
 * a tick. With one kind there is nothing to choose, so it starts ticked.
 */
function CreateOrderButton({
  jobId,
  jobName,
  free,
  kind,
}: {
  jobId: string;
  jobName: string;
  free: OrderableKind[];
  kind?: ClinicKind | null;
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());

  // The page is hidden, not removed, when the doctor goes elsewhere: no open form on return.
  useLayoutEffect(() => () => setOpen(false), []);

  function start() {
    setChosen(new Set(free.length === 1 && free[0] ? [free[0].workTypeId] : []));
    setOpen(true);
  }

  function toggle(id: string, on: boolean) {
    setChosen((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  return (
    <>
      <Button icon={<FilePlus2 aria-hidden="true" className="size-5" />} onClick={start}>
        {t("orders.create")}
      </Button>
      {open ? (
        <FormDialog<JobOrderDocument>
          title={t("orders.createTitle", { number: jobName })}
          description={t("orders.createHint")}
          submitLabel={t("orders.submit")}
          action={createJobOrderAction.bind(null, jobId)}
          onClose={() => setOpen(false)}
          onSuccess={(state) => {
            setOpen(false);
            if (!state.data) return;
            toast.success(t("orders.created", { number: state.data.number }));
            void saveJobOrderPdf(state.data, { ownLogo: true, kind }).then((saved) => {
              if (!saved) toast.error(t("invoices.order.notDrawn"));
            });
          }}
        >
          {() => (
            <fieldset>
              <legend className="font-semibold text-slate-900">{t("orders.items")}</legend>
              <ul className="mt-2 flex flex-col gap-2">
                {free.map((item) => (
                  <li key={item.workTypeId}>
                    <Checkbox
                      label={kindLabel(item)}
                      name={ORDER_KIND_FIELD}
                      value={item.workTypeId}
                      checked={chosen.has(item.workTypeId)}
                      onChange={(event) => toggle(item.workTypeId, event.target.checked)}
                    />
                  </li>
                ))}
              </ul>
            </fieldset>
          )}
        </FormDialog>
      ) : null}
    </>
  );
}

/** "Preuzmi": the order is drawn again, in this browser, from what was kept of it. */
function DownloadOrderButton({
  order,
  viewer,
  kind,
}: {
  order: JobOrder;
  viewer: "owner" | "dentist";
  kind?: ClinicKind | null;
}) {
  const toast = useToast();
  return (
    <ActionButton<JobOrderDocument>
      action={getJobOrderAction.bind(null, order.id)}
      onSuccess={(state) => {
        if (!state.data) return;
        void saveJobOrderPdf(state.data, { ownLogo: viewer === "dentist", kind }).then((saved) => {
          if (!saved) toast.error(t("invoices.order.notDrawn"));
        });
      }}
      icon={<Download aria-hidden="true" className="size-5" />}
    >
      {t("orders.download")}
      <span className="sr-only">{` ${t("orders.ofOrder", { number: order.number })}`}</span>
    </ActionButton>
  );
}

/**
 * "Narudžbenice" on the page of a job (the owner, 2027-01-02). A doctor of the clinic
 * makes an order for kinds of work of the job, downloads it and can take it back; the
 * owner of the laboratory sees the same list beside the job's files and downloads. An
 * order says what is ordered: no price, no material, nothing of a patient.
 */
export function JobOrders({
  jobId,
  jobName,
  orders,
  kinds,
  viewer,
  canCreate = false,
  kind,
}: {
  jobId: string;
  /** What the job is called on screen, for the dialog's title. */
  jobName: string;
  orders: JobOrder[];
  /** The kinds of work of the job, in their order. */
  kinds: OrderableKind[];
  viewer: "owner" | "dentist";
  /** The laboratory accepted the work and the job is neither closed nor archived. */
  canCreate?: boolean;
  /** Whose order it is: a clinic's, or a partner laboratory's (other words on the PDF). */
  kind?: ClinicKind | null;
}) {
  const taken = new Set(
    orders.filter((order) => !order.cancelled).flatMap((order) => order.workTypeIds),
  );
  const free = kinds.filter((item) => !taken.has(item.workTypeId));
  const creating = viewer === "dentist" && canCreate;

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle>{t("orders.title")}</CardTitle>
        {creating && free.length > 0 ? (
          <CreateOrderButton jobId={jobId} jobName={jobName} free={free} kind={kind} />
        ) : null}
      </div>
      <CardDescription className="mt-1">
        {t(viewer === "dentist" ? "orders.description" : "orders.ownerDescription")}
      </CardDescription>
      {creating && free.length === 0 && kinds.length > 0 ? (
        <p className="mt-2 text-slate-700">{t("orders.allOrdered")}</p>
      ) : null}
      {orders.length === 0 ? (
        <p className="mt-4 text-slate-700">
          {t(viewer === "dentist" ? "orders.empty" : "orders.ownerEmpty")}
        </p>
      ) : (
        <ul className="mt-4 flex flex-col gap-3">
          {orders.map((order) => (
            <li
              key={order.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3"
            >
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold break-words text-slate-900">
                    {t("orders.heading", { number: order.number })}
                  </span>
                  {order.cancelled ? (
                    <Badge tone="neutral">{t("orders.cancelledBadge")}</Badge>
                  ) : null}
                </p>
                <p className="break-words text-slate-800">{order.items}</p>
                <p className="text-sm text-slate-600">
                  {t("orders.date", { date: formatDate(order.orderDate) })}
                </p>
              </div>
              {order.cancelled ? null : (
                <div className="flex flex-wrap gap-2">
                  <DownloadOrderButton order={order} viewer={viewer} kind={kind} />
                  {viewer === "dentist" ? (
                    <ActionButton
                      action={cancelJobOrderAction.bind(null, order.id)}
                      successMessage={t("orders.cancelled")}
                      confirm={{
                        title: t("orders.cancelTitle", { number: order.number }),
                        description: t("orders.cancelDescription"),
                        confirmLabel: t("orders.cancelConfirm"),
                        tone: "danger",
                      }}
                      icon={<X aria-hidden="true" className="size-5" />}
                    >
                      {t("orders.cancel")}
                      <span className="sr-only">
                        {` ${t("orders.ofOrder", { number: order.number })}`}
                      </span>
                    </ActionButton>
                  ) : null}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
