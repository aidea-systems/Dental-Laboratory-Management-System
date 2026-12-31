import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LoadingState } from "@/components/ui/spinner";
import { homePathFor, LOGIN_PATH } from "@/lib/auth/routes";
import { getSessionUser } from "@/lib/auth/session";

// This address has no content of its own: it sends each person to the home screen of
// their role, to the waiting page, to the second step, or to the login page. "/" did
// this until it became the public website (2026-12-31); the proxy sends a signed-in
// visitor from "/" to here.
export default function EntryPage() {
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <Suspense fallback={<LoadingState />}>
        <SendToOwnHome />
      </Suspense>
    </main>
  );
}

async function SendToOwnHome(): Promise<never> {
  const user = await getSessionUser();
  redirect(user ? homePathFor(user) : LOGIN_PATH);
}
