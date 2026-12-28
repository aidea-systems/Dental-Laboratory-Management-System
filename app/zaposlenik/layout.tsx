import type { ReactNode } from "react";
import { RefreshOnReturn } from "@/components/layout/refresh-on-return";
import { RoleShell } from "@/components/layout/role-shell";

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <RoleShell role="employee">
      <RefreshOnReturn />
      {children}
    </RoleShell>
  );
}
