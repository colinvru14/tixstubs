/**
 * The facts the Terms and Privacy Policy depend on. A value left as null shows up on the page as a
 * highlighted gap, so nothing goes live with a made-up answer: fill these in before deploying.
 */
export const LEGAL = {
  /** Shown as the date the documents last changed. Bump it whenever either one changes. */
  updated: 'December 20, 2026',
  /** Who runs CrowdNote: a person's name or a company. "We" in both documents means them. */
  operator: 'Colin Matti Vrugteman' as string | null,
  /** Where people write to about the terms, the service or their account. */
  contactEmail: 'support@colinmatti.com' as string | null,
  /** Where people write to about their information, including deleting their account. */
  privacyEmail: 'privacy@colinmatti.com' as string | null,
  /**
   * The person in charge of protecting personal information, whom Quebec's privacy law says the
   * policy must name (by default, whoever runs CrowdNote).
   */
  privacyOfficer: 'Colin Matti Vrugteman' as string | null,
  /** Whose laws govern the terms, e.g. "the Province of Ontario and the federal laws of Canada". */
  governingLaw: 'the Province of Quebec and the federal laws of Canada that apply there' as string | null,
  /** The youngest someone can be to have an account. */
  minimumAge: 13,
};
