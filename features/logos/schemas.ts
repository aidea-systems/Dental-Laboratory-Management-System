/** Where the bytes of a logo that was just recorded go. */
export interface StartedLogo {
  logoId: string;
  bucket: string;
  path: string;
}

/** A link to the caller's logo that works for a minute, or null when there is none. */
export interface LogoLink {
  url: string | null;
}
