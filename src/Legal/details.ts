/**
 * The facts the Terms and Privacy Policy depend on. A value left as null shows up on the page as a
 * highlighted gap, so nothing goes live with a made-up answer: fill these in before deploying.
 */
export const LEGAL = {
  /** Shown as the date the documents last changed. Bump it whenever either one changes. */
  updated: 'December 18, 2026',
  /** Who runs CrowdNote: a person's name or a company. "We" in both documents means them. */
  operator: null as string | null,
  /** Where people write to about their data, deleting their account or the terms. */
  contactEmail: null as string | null,
  /** Whose laws govern the terms, e.g. "the Province of Ontario and the federal laws of Canada". */
  governingLaw: null as string | null,
  /** The youngest someone can be to have an account. */
  minimumAge: 13,
};
