// Makes the files the installed application needs and that are not written by hand:
// the icons (from the drawing below) and the page shown without a connection (its text
// comes from messages/hr.json, like every other text a person reads).
//
//   npm run assets
//
// The results are committed. Run it again after changing the drawing or the texts;
// `components/pwa/assets.test.ts` fails when the offline page is out of date.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BRAND = "#0f766e";
const TOOTH =
  "M20 14c-7 0-10 5-10 11 0 6 3 10 4 15 1 6 2 12 6 12s4-8 6-12c1-3 3-4 6-4s5 1 6 4c2 4 2 12 6 12s5-6 6-12c1-5 4-9 4-15 0-6-3-11-10-11-5 0-7 3-12 3s-7-3-12-3z";

/** `rounded`: the corners of an ordinary icon. `scale`: how much of the square the tooth takes. */
function drawing({ rounded, scale }) {
  const offset = (64 * (1 - scale)) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="${rounded ? 14 : 0}" fill="${BRAND}"/>
  <path transform="translate(${offset} ${offset}) scale(${scale})" fill="#ffffff" d="${TOOTH}"/>
</svg>`;
}

async function png(file, size, options) {
  const target = path.join(root, file);
  mkdirSync(path.dirname(target), { recursive: true });
  await sharp(Buffer.from(drawing(options)), { density: 72 * (size / 64) * 4 })
    .resize(size, size)
    .png({ compressionLevel: 9 })
    .toFile(target);
  console.log(`  ${file}`);
}

const escapeHtml = (text) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The page the service worker shows when a page cannot be fetched. It needs nothing else. */
export function offlinePage(messages) {
  const text = Object.fromEntries(
    Object.entries(messages.pwa.offline).map(([key, value]) => [key, escapeHtml(value)]),
  );
  return `<!doctype html>
<html lang="hr">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="${BRAND}" />
    <meta name="robots" content="noindex" />
    <title>${text.title} · ${escapeHtml(messages.app.name)}</title>
    <style>
      html, body { height: 100%; margin: 0; }
      body {
        display: flex; align-items: center; justify-content: center;
        background: #f8fafc; color: #0f172a;
        font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
        font-size: 1rem; line-height: 1.5;
      }
      main { max-width: 28rem; padding: 1.5rem; text-align: center; }
      img { width: 4.5rem; height: 4.5rem; }
      h1 { font-size: 1.5rem; margin: 1rem 0 0.5rem; }
      p { margin: 0 0 0.75rem; color: #334155; }
      button {
        min-height: 3rem; margin-top: 0.75rem; padding: 0 1.5rem; border: 0; border-radius: 0.75rem;
        background: ${BRAND}; color: #ffffff; font: inherit; font-weight: 600; cursor: pointer;
      }
      button:focus-visible { outline: 2px solid #115e59; outline-offset: 2px; }
    </style>
  </head>
  <body>
    <main>
      <img src="/icons/icon-192.png" alt="" />
      <h1>${text.title}</h1>
      <p>${text.text}</p>
      <p>${text.todo}</p>
      <button type="button" onclick="location.reload()">${text.retry}</button>
    </main>
  </body>
</html>
`;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  console.log("Icons:");
  await png("public/icons/icon-192.png", 192, { rounded: true, scale: 1 });
  await png("public/icons/icon-512.png", 512, { rounded: true, scale: 1 });
  // A "maskable" icon is cut to a circle or a rounded square by the phone: the drawing
  // keeps to the middle and the colour fills the whole square.
  await png("public/icons/maskable-512.png", 512, { rounded: false, scale: 0.7 });
  // iOS rounds the corners itself and shows transparency as black.
  await png("app/apple-icon.png", 180, { rounded: false, scale: 0.82 });

  const messages = JSON.parse(readFileSync(path.join(root, "messages/hr.json"), "utf8"));
  writeFileSync(path.join(root, "public/offline.html"), offlinePage(messages));
  console.log("Offline page:\n  public/offline.html");
}
