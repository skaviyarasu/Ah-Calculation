/**
 * English-only fields (KAN-153): names, company, location and similar short fields are kept in
 * English letters; notes allow Tamil and English. Digits, punctuation, spaces and ₹ are fine.
 */

/** True when the text has letters from a script other than Latin (for example Tamil). */
export function notEnglish(text: string): boolean {
  return /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(text);
}

/** The message when an English-only field has other letters, or null. */
export function englishProblem(text: string | null | undefined, what: string): string | null {
  return text && notEnglish(text) ? `Use English letters for ${what}.` : null;
}
