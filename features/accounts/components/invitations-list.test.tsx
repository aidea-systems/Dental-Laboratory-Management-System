import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";
import type { InvitationItem } from "../queries";
import { InvitationsList } from "./invitations-list";

// The actions run on the server; here only the buttons that would call them matter.
vi.mock("../actions", () => ({
  renewInvitationAction: vi.fn(),
  revokeInvitationAction: vi.fn(),
}));

// Every account of a doctor comes from the system administrator (the owner of the
// platform, 2026-12-31). An invitation of a doctor that an owner made before that stays
// on the owner's list until it is used, expires or is revoked; the owner gets no new link
// for it, because a new link is a new invitation. The database refuses the same
// (`dentist_account_by_admin`, 020_account_functions); no browser test can make such an
// old invitation any more, so the list is looked at here.

const open = (role: InvitationItem["role"], fullName: string): InvitationItem => ({
  id: `00000000-0000-4000-8000-${role.padEnd(12, "0").slice(0, 12)}`,
  fullName,
  email: `${role}@lab.test`,
  role,
  clinicName: role === "dentist" ? "Ordinacija Proba" : null,
  laboratoryId: null,
  state: "open",
  expiresAt: "2027-01-07T10:00:00Z",
});

const invitations = [open("dentist", "Doktor Proba"), open("employee", "Zaposlenik Proba")];
const row = (name: string) => {
  const item = screen.getByText(name).closest("li");
  if (!item) throw new Error(`No row for ${name}`);
  return within(item);
};

describe("the list of invitations", () => {
  it("gives an owner no new link for a dentist's invitation, and still revokes it", () => {
    render(
      <ToastProvider>
        <InvitationsList invitations={invitations} />
      </ToastProvider>,
    );

    expect(row("Doktor Proba").queryByRole("button", { name: "Nova poveznica" })).toBeNull();
    expect(row("Doktor Proba").getByRole("button", { name: "Opozovi" })).toBeVisible();
    // The laboratory's own people are the owner's to invite again.
    expect(row("Zaposlenik Proba").getByRole("button", { name: "Nova poveznica" })).toBeVisible();
    expect(row("Zaposlenik Proba").getByRole("button", { name: "Opozovi" })).toBeVisible();
  });

  it("gives the system administrator a new link for every open invitation", () => {
    render(
      <ToastProvider>
        <InvitationsList invitations={invitations} renewsDentists />
      </ToastProvider>,
    );

    expect(row("Doktor Proba").getByRole("button", { name: "Nova poveznica" })).toBeVisible();
    expect(row("Zaposlenik Proba").getByRole("button", { name: "Nova poveznica" })).toBeVisible();
  });
});
