import { createClient } from "@/lib/supabase/server";

// The logo as a page shows it. The owner's is the laboratory's, a dentist's is the logo of
// the dentist's own clinic: the database decides from the account.

/** How long the picture's link works: as for the pictures of a job's files. */
const PREVIEW_SECONDS = { owner: 60 * 60, dentist: 10 * 60 } as const;

/**
 * A link to the caller's logo for an `<img>`, or null when there is none. Whoever has no
 * logo to manage (no clinic, another role) gets null as well: the page shows nothing of
 * it then, and the role check of the page decides the rest.
 */
export async function getLogoPreview(viewer: "owner" | "dentist"): Promise<string | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("current_logo");
  if (error) return null;
  const logo = data[0];
  if (!logo) return null;
  const link = await supabase.storage
    .from(logo.bucket_name)
    .createSignedUrl(logo.object_path, PREVIEW_SECONDS[viewer]);
  return link.error ? null : link.data.signedUrl;
}
