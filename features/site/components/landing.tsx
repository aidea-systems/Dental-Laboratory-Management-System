import Link from "next/link";
import { LOGIN_PATH } from "@/lib/auth/routes";
import { t } from "@/lib/i18n";
import { CONTACT_EMAIL, contactHref } from "@/lib/site";
import { cn } from "@/lib/utils/cn";
import { display } from "../font";
import { ClinicJob } from "./clinic-job";
import { ClosedFigures } from "./closed-figures";
import { JobSheet } from "./job-sheet";
import { PhoneScreen } from "./phone-screen";
import { RoleViews } from "./role-views";

// The public website (the owner, 2026-12-31): one page, in Croatian, that says what the
// platform is. "Prijava" leads into the application; "Registracija" opens a message to
// the contact address, because nobody registers by themselves. Every sentence on it is
// about something the application does today.
//
// The opening is one wall of the brand's teal with one job shown in it like a lit
// window, and beside it the four things a laboratory gets: a visitor is to know those
// within five seconds (the owner, 2026-12-31). Everything below proves one of them with
// a piece of the application, drawn with its own words and invented values; two of the
// pieces work (the four roles, the closed amounts). The wall comes back at the end.
// One typeface (Figtree), one colour, no pictures.

const FRAME = "mx-auto w-full max-w-[82rem] px-5 md:px-10";

const H2 =
  "text-[2rem] leading-[1.1] font-[560] tracking-[-0.015em] text-balance text-site-ink sm:text-[2.5rem]";
const LEAD = "mt-4 max-w-[34rem] text-pretty";

const ON_WALL =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";
const PRESS = "transition-[background-color,transform] duration-150 ease-out active:scale-[0.97]";
const WALL_BUTTON = cn(
  "inline-flex min-h-14 items-center justify-center rounded-md bg-white px-6 text-center text-lg font-semibold text-brand-950 hover:bg-brand-50",
  PRESS,
  ON_WALL,
);
const WALL_LINK = cn(
  "inline-flex min-h-12 items-center rounded-md px-3 font-medium text-white underline-offset-4 hover:underline",
  ON_WALL,
);

const ADVANTAGES = ["where", "dentist", "lot", "money"] as const;
const FACTS = ["files", "twoStep", "trace"] as const;

// The order in which a job really moves, each step with what the job's history says of
// it. The sentences of the history are the application's own.
const PATH = [
  { step: "inquiry", log: ["sent", "accepted"] },
  { step: "production", log: ["preparation", "design", "done"] },
  { step: "delivery", log: ["delivered"] },
  { step: "billing", log: ["statement", "invoice", "payment"] },
] as const;

export function Landing() {
  const register = contactHref(t("site.registerSubject"));
  // The address is never broken over two lines: it is kept whole inside its sentence.
  const [beforeAddress, afterAddress] = t("site.hero.note", { email: "{email}" }).split("{email}");

  return (
    <div
      className={cn(
        display.variable,
        "flex min-h-dvh flex-1 flex-col bg-white font-display text-[1.0625rem] leading-[1.55] text-site-body selection:bg-brand-200 selection:text-brand-950",
      )}
    >
      <header className="bg-brand-900 text-white">
        <div className={cn(FRAME, "flex min-h-20 items-center justify-between gap-3")}>
          <p className="w-28 text-lg leading-[1.05] font-[680] sm:w-auto sm:text-xl">
            {t("app.name")}
          </p>
          <nav aria-label={t("site.nav.label")} className="flex shrink-0 items-center gap-1">
            <Link href={LOGIN_PATH} className={WALL_LINK}>
              {t("site.nav.login")}
            </Link>
            <a
              href={register}
              className={cn(
                "inline-flex min-h-12 items-center rounded-md px-4 font-semibold text-white ring-1 ring-white/45 ring-inset hover:bg-white/10",
                PRESS,
                ON_WALL,
              )}
            >
              {t("site.nav.register")}
            </a>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        {/* On a phone the words come first and the job hangs over the wall's lower edge;
            from 768 px it stands beside them, from 1280 px between them. */}
        <section className="bg-brand-900 text-white">
          <div
            className={cn(
              FRAME,
              "grid gap-x-12 pt-4 md:grid-cols-2 md:content-center md:pt-8 md:pb-20 xl:min-h-[min(calc(100svh-5rem),50rem)] xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1.15fr)_minmax(0,1fr)] xl:gap-x-14 xl:pb-24",
            )}
          >
            <div className="md:col-start-1 md:row-start-1 md:self-end">
              <h1 className="max-w-[12ch] text-[2.375rem] leading-[1.04] font-[560] tracking-[-0.02em] text-balance sm:text-5xl xl:text-[clamp(3rem,4.2vw,4rem)]">
                {t("site.hero.title")}
              </h1>
              <p className="mt-4 max-w-[32ch] text-lg leading-normal text-brand-50 md:mt-5">
                {t("site.hero.text")}
              </p>
            </div>

            <ul
              aria-label={t("site.hero.advantages.label")}
              className="mt-7 grid gap-3.5 md:col-start-1 md:row-start-3 md:mt-10 md:gap-5 xl:col-start-3 xl:row-span-2 xl:row-start-1 xl:mt-0 xl:gap-7 xl:self-center"
            >
              {ADVANTAGES.map((item) => (
                <li key={item}>
                  <p className="leading-snug font-semibold text-white xl:text-xl">
                    {t(`site.hero.advantages.${item}.claim`)}
                  </p>
                  <p className="mt-0.5 text-[0.9375rem] leading-snug text-brand-100 xl:mt-1 xl:text-base">
                    {t(`site.hero.advantages.${item}.fact`)}
                  </p>
                </li>
              ))}
            </ul>

            <div className="mt-8 md:col-start-1 md:row-start-2 md:mt-7 md:self-start">
              <a href={register} className={WALL_BUTTON}>
                {t("site.hero.primary")}
              </a>
              <p className="mt-4 text-[0.9375rem] text-brand-100">
                {beforeAddress}
                <span className="whitespace-nowrap">{CONTACT_EMAIL}</span>
                {afterAddress}
              </p>
            </div>

            <JobSheet className="relative z-10 mt-10 -mb-24 motion-safe:animate-window-open motion-reduce:animate-fade-in md:col-start-2 md:row-span-3 md:row-start-1 md:mt-0 md:mb-0 md:self-center xl:row-span-2" />
          </div>
        </section>

        <section className={cn(FRAME, "pt-44 pb-20 md:py-28")}>
          <div className="grid gap-x-12 gap-y-10 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <h2 className={H2}>{t("site.roles.title")}</h2>
              <p className={LEAD}>{t("site.roles.intro")}</p>
            </div>
            <div className="lg:col-span-8">
              <RoleViews />
            </div>
          </div>
        </section>

        <section className={cn(FRAME, "pb-20 md:pb-28")}>
          <h2 className={H2}>{t("site.path.title")}</h2>
          <p className={LEAD}>{t("site.path.intro")}</p>
          <ol className="mt-10">
            {PATH.map(({ step, log }) => (
              <li
                key={step}
                className="grid gap-x-12 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-x-16"
              >
                <div className="pb-4 md:py-6">
                  <h3 className="text-2xl font-semibold text-site-ink">
                    {t(`site.path.steps.${step}.name`)}
                  </h3>
                  <p className="mt-2 max-w-[34rem]">{t(`site.path.steps.${step}.text`)}</p>
                </div>
                {/* The line down the left is the job's history running on from step to
                    step: the rows of the list touch, so it is one line. */}
                <ul className="grid content-start gap-2.5 border-l border-site-line pb-10 pl-5 md:py-6 md:pl-8">
                  {log.map((entry) => (
                    <li key={entry} className="flex gap-4">
                      <span className="w-12 shrink-0 text-site-muted tabular-nums">
                        {t(`site.path.log.${entry}.day`)}
                      </span>
                      <span className="min-w-0 text-site-ink">
                        {t(`site.path.log.${entry}.text`)}
                      </span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-sm text-site-muted">{t("site.path.caption")}</p>
        </section>

        <section className="bg-site-plaster">
          <div
            className={cn(
              FRAME,
              "grid items-center gap-x-12 gap-y-12 py-20 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:py-28",
            )}
          >
            <div className="md:col-start-2 md:row-start-1">
              <h2 className={H2}>{t("site.phone.title")}</h2>
              <p className={LEAD}>{t("site.phone.text")}</p>
              <p className={LEAD}>{t("site.phone.install")}</p>
            </div>
            <PhoneScreen className="md:col-start-1 md:row-start-1" />
          </div>
        </section>

        <section className={cn(FRAME, "py-20 md:py-28")}>
          <div className="grid items-center gap-x-12 gap-y-10 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <h2 className={H2}>{t("site.clinic.title")}</h2>
              <p className={LEAD}>{t("site.clinic.text")}</p>
              <p className={LEAD}>{t("site.clinic.debt")}</p>
            </div>
            <ClinicJob className="lg:col-span-6 lg:col-start-7" />
          </div>
        </section>

        <section className={cn(FRAME, "pb-20 md:pb-28")}>
          <div className="grid items-center gap-x-12 gap-y-10 lg:grid-cols-12">
            <div className="lg:col-span-5 lg:col-start-8 lg:row-start-1">
              <h2 className={H2}>{t("site.money.title")}</h2>
              <p className={LEAD}>{t("site.money.text")}</p>
              <p className={LEAD}>{t("site.money.closed")}</p>
            </div>
            <div className="lg:col-span-6 lg:col-start-1 lg:row-start-1">
              <ClosedFigures />
            </div>
          </div>
        </section>

        <section className="bg-site-plaster">
          <div className={cn(FRAME, "grid gap-x-12 gap-y-8 py-20 md:py-28 lg:grid-cols-12")}>
            <div className="lg:col-span-4">
              <h2 className={H2}>{t("site.facts.title")}</h2>
              <p className={LEAD}>{t("site.facts.intro")}</p>
            </div>
            <dl className="lg:col-span-8">
              {FACTS.map((fact) => (
                <div
                  key={fact}
                  className="grid gap-x-8 gap-y-1 border-t border-site-line py-5 last:border-b sm:grid-cols-[14rem_minmax(0,1fr)]"
                >
                  <dt className="font-semibold text-site-ink">
                    {t(`site.facts.items.${fact}.name`)}
                  </dt>
                  <dd>{t(`site.facts.items.${fact}.text`)}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="bg-brand-900 text-white">
          <div
            className={cn(
              FRAME,
              "grid gap-x-12 gap-y-10 py-20 md:py-28 lg:grid-cols-12 lg:items-end",
            )}
          >
            <div className="lg:col-span-7">
              <h2 className="text-[2.25rem] leading-[1.06] font-[560] tracking-[-0.02em] text-balance sm:text-5xl">
                {t("site.access.title")}
              </h2>
              <p className="mt-5 max-w-[34rem] text-lg text-brand-50">{t("site.access.text")}</p>
            </div>
            <div className="flex flex-col items-start gap-2 lg:col-span-5 lg:items-end">
              <a href={register} className={WALL_BUTTON}>
                {t("site.access.button", { email: CONTACT_EMAIL })}
              </a>
              <Link href={LOGIN_PATH} className={cn(WALL_LINK, "px-0 underline")}>
                {t("site.access.login")}
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer aria-label={t("site.footer.label")} className="bg-brand-900 text-brand-100">
        <div
          className={cn(
            FRAME,
            "flex flex-col gap-1 border-t border-white/15 py-6 text-[0.9375rem] sm:flex-row sm:items-center sm:justify-between",
          )}
        >
          <p className="font-semibold text-white">{t("app.name")}</p>
          <div className="flex flex-wrap items-center gap-x-6">
            <a
              href={contactHref()}
              aria-label={t("site.footer.contact")}
              className={cn(WALL_LINK, "px-0 font-normal text-brand-100")}
            >
              {CONTACT_EMAIL}
            </a>
            <Link href={LOGIN_PATH} className={cn(WALL_LINK, "px-0 font-normal text-brand-100")}>
              {t("site.footer.login")}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
