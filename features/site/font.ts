import { Figtree } from "next/font/google";

// The website's typeface. latin-ext carries č, ć, đ, š and ž; the files are downloaded
// at build time and served from this app, so no visitor's browser contacts Google (the
// Content Security Policy would refuse it). Only the website loads it: the application
// itself stays with Inter. It is a variable font, so the weights between the usual
// steps (560 for a title) are real.
export const display = Figtree({
  variable: "--font-figtree",
  subsets: ["latin", "latin-ext"],
  display: "swap",
});
