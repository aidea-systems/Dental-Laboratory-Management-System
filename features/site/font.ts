import { Newsreader } from "next/font/google";

// The website's headings. latin-ext carries č, ć, đ, š and ž; the files are downloaded
// at build time and served from this app, so no visitor's browser contacts Google (the
// Content Security Policy would refuse it). Only the website loads it: the application
// itself stays with Inter.
export const display = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin", "latin-ext"],
  axes: ["opsz"],
  display: "swap",
});
