import type { MetadataRoute } from "next";

// The website at "/" is the one page a search engine may list. Everything else is a
// private business tool: it needs a session, and its pages say "noindex" besides.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/$",
      disallow: "/",
    },
  };
}
