/**
 * The text of a quote request. The visitor's answers never leave the page: the
 * text is copied to the clipboard, and the visitor sends it with Q-Mail.
 */

export const PROJECT_TYPES = [
  'Website',
  'Qortal app',
  'WordPress to Qortal',
  'Something else',
] as const;

export interface Enquiry {
  readonly type: string;
  readonly goal: string;
  readonly features: string;
  readonly existing: string;
  readonly look: string;
  readonly timing: string;
  readonly name: string;
}

export function buildEnquiry(enquiry: Enquiry): string {
  const answers: readonly (readonly [string, string])[] = [
    ['Project', enquiry.type],
    ['What it is for', enquiry.goal],
    ['What it must do', enquiry.features],
    ['Existing website', enquiry.existing],
    ['Look and examples', enquiry.look],
    ['Timing', enquiry.timing],
    ['My Qortal name', enquiry.name],
  ];
  const parts = answers
    .map(([label, value]) => [label, value.trim()] as const)
    .filter(([, value]) => value !== '')
    .map(([label, value]) => (value.includes('\n') ? `${label}:\n${value}` : `${label}: ${value}`));
  return ['Hello! I would like a free quote.', ...parts].join('\n\n');
}
