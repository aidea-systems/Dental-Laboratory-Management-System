import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { UiShowcase } from "./ui-showcase";

// Developer reference: every base component in one place.
// Available with `npm run dev`. In a production build it answers 404 unless the build was
// made with SHOW_UI_KIT=1, which only the Playwright test server does.
const enabled = process.env.NODE_ENV !== "production" || process.env.SHOW_UI_KIT === "1";

export const metadata: Metadata = {
  title: "UI komponente",
};

export default function UiKitPage() {
  if (!enabled) notFound();
  return <UiShowcase />;
}
