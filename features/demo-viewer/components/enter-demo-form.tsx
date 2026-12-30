"use client";

import { MonitorPlay } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form-message";
import { clearAllDrafts } from "@/features/inquiries/draft";
import { clearAllStageDrafts } from "@/features/production/draft";
import { t } from "@/lib/i18n";
import { idleState, type FormState } from "@/lib/validation/form-state";
import { enterDemoAction } from "../actions";

/**
 * The one button of the page /demo. A press, not a visit, signs the browser in: a page that
 * did so by being opened would also do so when a browser loads it ahead of a click.
 */
export function EnterDemoForm() {
  const [state, setState] = useState<FormState>(idleState);
  const [entering, setEntering] = useState(false);

  async function enter() {
    setEntering(true);
    setState(idleState);
    let result: FormState;
    try {
      result = await enterDemoAction();
    } catch {
      result = { status: "error", message: t("demoViewer.failed") };
    }
    if (result.status === "success") {
      // As logging out does: nothing of the account that was signed in stays in the
      // browser's storage or in memory.
      clearAllDrafts(window.localStorage);
      clearAllStageDrafts(window.localStorage);
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/");
      return;
    }
    setEntering(false);
    setState(result);
  }

  return (
    <div className="flex flex-col gap-4">
      <FormMessage state={state} />
      <Button
        fullWidth
        loading={entering}
        icon={<MonitorPlay aria-hidden="true" className="size-5" />}
        onClick={() => void enter()}
      >
        {entering ? t("demoViewer.entering") : t("demoViewer.enter")}
      </Button>
    </div>
  );
}
