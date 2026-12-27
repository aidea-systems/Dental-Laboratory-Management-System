import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LoadingState } from "@/components/ui/spinner";
import { homePathFor, LOGIN_PATH } from "@/lib/auth/routes";
import { getSessionUser } from "@/lib/auth/session";

// "/" has no content of its own: it sends each person to the home screen of their role,
// to the waiting page, or to the login page.
export default function RootPage() {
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
