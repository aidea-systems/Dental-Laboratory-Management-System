import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { buttonClasses } from "@/components/ui/button";
import { LOGIN_PATH } from "@/lib/auth/routes";
import { t } from "@/lib/i18n";
import { CONTACT_EMAIL, contactHref } from "@/lib/site";
import { cn } from "@/lib/utils/cn";
import { display } from "../font";
import { Ticket } from "./ticket";

// The public website (the owner, 2026-12-31): one page, in Croatian, that says what the
// platform is. "Prijava" leads into the application; "Registracija" opens a message to
// the contact address, because nobody registers by themselves. Every sentence on it is
// about something the application does today.
//
// Layout: a column of 72rem with hairlines between sections; each section has its title
// on the left third and its content on the right two thirds. One accent (the brand's
// teal), one dark block at the end. Headings in Newsreader, everything else in Inter.

const FRAME = "mx-auto w-full max-w-6xl px-5 md:px-8";
const SECTION_TITLE =
  "font-display text-4xl leading-[1.08] font-medium tracking-[-0.01em] text-balance text-slate-950";

// The order is the order in which a job really moves, so the numbers mean something.
const STEPS = ["inquiry", "production", "delivery", "billing"] as const;
const ROLES = ["owner", "employee", "dentist", "accountant"] as const;
const FACTS = ["files", "twoStep", "trace", "lot", "noTiming", "phone"] as const;

const ordinal = (index: number) => String(index + 1).padStart(2, "0");

export function Landing() {
  const register = contactHref(t("site.registerSubject"));

  return (
    <div className={cn(display.variable, "flex min-h-dvh flex-1 flex-col bg-white text-slate-900")}>
      <header className="border-b border-slate-200">
        <div className={cn(FRAME, "flex h-16 items-center justify-between gap-3")}>
          <p className="w-24 text-[0.95rem] leading-[1.1] font-semibold tracking-tight text-slate-950 sm:w-auto sm:text-base">
            {t("app.name")}
          </p>
          <nav
            aria-label={t("site.nav.label")}
            className="flex shrink-0 items-center gap-1 sm:gap-2"
          >
            <Link href={LOGIN_PATH} className={buttonClasses({ variant: "ghost" })}>
              {t("site.nav.login")}
            </Link>
            <a href={register} className={buttonClasses()}>
              {t("site.nav.register")}
            </a>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <section className="border-b border-slate-200">
          <div
            className={cn(FRAME, "grid gap-12 py-14 md:py-20 lg:grid-cols-12 lg:gap-10 lg:py-24")}
          >
            <div className="lg:col-span-7">
              <p className="text-sm font-medium text-brand-800">{t("site.hero.eyebrow")}</p>
              <h1 className="mt-5 font-display text-[2.6rem] leading-[1.04] font-medium tracking-[-0.015em] text-balance text-slate-950 sm:text-6xl lg:text-[4.25rem]">
                {t("site.hero.title")}
              </h1>
              <p className="mt-6 max-w-xl text-lg leading-relaxed text-slate-700">
                {t("site.hero.text")}
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <a href={register} className={buttonClasses({ size: "lg" })}>
                  {t("site.hero.primary")}
                  <ArrowRight aria-hidden="true" className="size-5" />
                </a>
                <Link
                  href={LOGIN_PATH}
                  className={buttonClasses({ variant: "secondary", size: "lg" })}
                >
                  {t("site.hero.secondary")}
                </Link>
              </div>
              <p className="mt-4 text-sm text-slate-600">
                {t("site.hero.note", { email: CONTACT_EMAIL })}
              </p>
            </div>
            <div className="lg:col-span-5">
              <Ticket />
            </div>
          </div>
        </section>

        <section className="border-b border-slate-200">
          <div className={cn(FRAME, "grid gap-10 py-16 lg:grid-cols-12 lg:py-24")}>
            <div className="lg:col-span-4">
              <h2 className={SECTION_TITLE}>{t("site.path.title")}</h2>
              <p className="mt-4 max-w-sm leading-relaxed text-slate-700">{t("site.path.intro")}</p>
            </div>
            <ol className="grid gap-x-10 sm:grid-cols-2 lg:col-span-8">
              {STEPS.map((step, index) => (
                <li key={step} className="border-t border-slate-300 py-6">
                  <p className="text-sm font-medium text-brand-800 tabular-nums">
                    {ordinal(index)}
                  </p>
                  <h3 className="mt-3 font-display text-2xl font-medium text-slate-950">
                    {t(`site.path.steps.${step}.name`)}
                  </h3>
                  <p className="mt-2 leading-relaxed text-slate-700">
                    {t(`site.path.steps.${step}.text`)}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="border-b border-slate-200">
          <div className={cn(FRAME, "grid gap-10 py-16 lg:grid-cols-12 lg:py-24")}>
            <div className="lg:col-span-4">
              <h2 className={SECTION_TITLE}>{t("site.roles.title")}</h2>
              <p className="mt-4 max-w-sm leading-relaxed text-slate-700">
                {t("site.roles.intro")}
              </p>
            </div>
            <ul className="lg:col-span-8">
              {ROLES.map((role) => (
                <li
                  key={role}
                  className="grid gap-4 border-t border-slate-300 py-6 md:grid-cols-[11rem_1fr_1fr] md:gap-8"
                >
                  <h3 className="font-semibold text-slate-950">{t(`site.roles.${role}.name`)}</h3>
                  <dl className="contents">
                    <div>
                      <dt className="text-sm text-slate-500">{t("site.roles.sees")}</dt>
                      <dd className="mt-1 leading-relaxed text-slate-800">
                        {t(`site.roles.${role}.sees`)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-sm text-slate-500">{t("site.roles.hidden")}</dt>
                      <dd className="mt-1 leading-relaxed text-slate-600">
                        {t(`site.roles.${role}.hidden`)}
                      </dd>
                    </div>
                  </dl>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section>
          <div className={cn(FRAME, "grid gap-10 py-16 lg:grid-cols-12 lg:py-24")}>
            <div className="lg:col-span-4">
              <h2 className={SECTION_TITLE}>{t("site.facts.title")}</h2>
              <p className="mt-4 max-w-sm leading-relaxed text-slate-700">
                {t("site.facts.intro")}
              </p>
            </div>
            <ul className="grid gap-x-10 sm:grid-cols-2 lg:col-span-8">
              {FACTS.map((fact) => (
                <li key={fact} className="border-t border-slate-300 py-5">
                  <h3 className="font-semibold text-slate-950">
                    {t(`site.facts.items.${fact}.name`)}
                  </h3>
                  <p className="mt-1 leading-relaxed text-slate-700">
                    {t(`site.facts.items.${fact}.text`)}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="bg-brand-950 text-white">
          <div className={cn(FRAME, "grid gap-10 py-16 lg:grid-cols-12 lg:items-end lg:py-24")}>
            <div className="lg:col-span-7">
              <h2 className="font-display text-4xl leading-[1.06] font-medium tracking-[-0.01em] text-balance sm:text-5xl">
                {t("site.access.title")}
              </h2>
              <p className="mt-5 max-w-xl text-lg leading-relaxed text-brand-100">
                {t("site.access.text")}
              </p>
            </div>
            <div className="flex flex-col items-start gap-2 lg:col-span-5 lg:items-end">
              <a
                href={register}
                className="inline-flex min-h-14 items-center justify-center gap-2 rounded-xl bg-white px-5 text-center text-base font-semibold text-brand-950 transition-colors hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:text-lg"
              >
                {t("site.access.button", { email: CONTACT_EMAIL })}
              </a>
              <Link
                href={LOGIN_PATH}
                className="inline-flex min-h-12 items-center rounded-lg text-brand-100 underline underline-offset-4 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                {t("site.access.login")}
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer aria-label={t("site.footer.label")} className="border-t border-slate-200">
        <div
          className={cn(
            FRAME,
            "flex flex-col gap-1 py-6 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between",
          )}
        >
          <p className="font-semibold text-slate-900">{t("app.name")}</p>
          <div className="flex flex-wrap items-center gap-x-6">
            <a
              href={contactHref()}
              aria-label={t("site.footer.contact")}
              className="inline-flex min-h-12 items-center underline-offset-4 hover:text-slate-950 hover:underline"
            >
              {CONTACT_EMAIL}
            </a>
            <Link
              href={LOGIN_PATH}
              className="inline-flex min-h-12 items-center underline-offset-4 hover:text-slate-950 hover:underline"
            >
              {t("site.footer.login")}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
