import type { ReactNode } from "react";
import { RoleShell } from "@/components/layout/role-shell";
import { DeadlineCheck } from "@/features/overview/components/deadline-check";

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <RoleShell role="owner">
      {/* SRS 15.4: the deadlines are checked when the owner opens the application. */}
      <DeadlineCheck />
      {children}
    </RoleShell>
  );
}
