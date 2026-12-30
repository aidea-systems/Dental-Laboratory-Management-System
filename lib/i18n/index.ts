import messages from "@/messages/hr.json";

/**
 * Interface text (BUILD_PHASES D29).
 *
 * Every string a user can read lives in `messages/hr.json` and is read through `t()` or
 * `tPlural()`. Keys are type-checked against the file, so a typo fails the build.
 * Works in Server and Client Components alike: it is a plain import, no provider needed.
 */

/** Croatian needs three forms: 1 posao, 2 posla, 5 poslova. */
export type PluralForms = { one: string; few: string; other: string };

type Params = Record<string, string | number>;

type Join<Prefix extends string, Key extends string> = Prefix extends "" ? Key : `${Prefix}.${Key}`;

type KeysOf<Tree, Leaf, Prefix extends string = ""> = {
  [Key in keyof Tree & string]: Tree[Key] extends Leaf
    ? Join<Prefix, Key>
    : Tree[Key] extends string | PluralForms
      ? never
      : KeysOf<Tree[Key], Leaf, Join<Prefix, Key>>;
}[keyof Tree & string];

/** Dotted path to a plain message, for example `"common.save"`. */
export type MessageKey = KeysOf<typeof messages, string>;

/** Dotted path to a message with one/few/other forms. */
export type PluralMessageKey = KeysOf<typeof messages, PluralForms>;

function lookup(key: string): unknown {
  let node: unknown = messages;
  for (const part of key.split(".")) {
    if (typeof node !== "object" || node === null) return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return node;
}

function isPluralForms(value: unknown): value is PluralForms {
  if (typeof value !== "object" || value === null) return false;
  const forms = value as Record<string, unknown>;
  return (
    typeof forms.one === "string" &&
    typeof forms.few === "string" &&
    typeof forms.other === "string"
  );
}

function interpolate(template: string, params?: Params): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (placeholder, name: string) => {
    const value = params[name];
    return value === undefined ? placeholder : String(value);
  });
}

/** Returns the message for `key`, replacing `{name}` placeholders with `params`. */
export function t(key: MessageKey, params?: Params): string {
  const message = lookup(key);
  return typeof message === "string" ? interpolate(message, params) : key;
}

/**
 * The message for `key` as a clinic of this kind reads it. A partner laboratory is a
 * clinic of another kind (the owner, 2026-12-30), and what a clinic calls "Ordinacija" and
 * "Doktor" it calls "Laboratorij" and "Kontakt osoba": such a text has a second version
 * under `partner.<key>` in the messages. A text without one is the same for both.
 * A unit test fails when a version under `partner` has no text to stand in for.
 */
export function tk(
  kind: "clinic" | "laboratory" | null | undefined,
  key: MessageKey,
  params?: Params,
): string {
  if (kind === "laboratory") {
    const own = lookup(`partner.${key}`);
    if (typeof own === "string") return interpolate(own, params);
  }
  return t(key, params);
}

/**
 * Croatian plural category for a whole number.
 * one: 1, 21, 31…  few: 2-4, 22-24…  other: 0, 5-20, 25-30…
 */
export function pluralCategory(count: number): keyof PluralForms {
  if (!Number.isInteger(count)) return "other";
  const absolute = Math.abs(count);
  const lastDigit = absolute % 10;
  const lastTwoDigits = absolute % 100;
  if (lastDigit === 1 && lastTwoDigits !== 11) return "one";
  if (lastDigit >= 2 && lastDigit <= 4 && (lastTwoDigits < 12 || lastTwoDigits > 14)) return "few";
  return "other";
}

/** Returns the right plural form for `count`. `{count}` is available as a placeholder. */
export function tPlural(key: PluralMessageKey, count: number, params?: Params): string {
  const forms = lookup(key);
  if (!isPluralForms(forms)) return key;
  return interpolate(forms[pluralCategory(count)], { count, ...params });
}
