import type { ReactNode } from "react";

// Signed-out pages: one centred column, nothing else on screen.
export default function AuthLayout({ children }: { children: ReactNode }) {
  return <main className="flex flex-1 items-center justify-center px-4 py-8">{children}</main>;
}
