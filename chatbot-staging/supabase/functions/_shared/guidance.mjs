/**
 * General orientation only. Wording stays inside what gabi.ph already says publicly.
 * This is not an agency ruling and does not file anything.
 */
export function guidanceReply(question) {
  const q = question.toLowerCase();
  let focus = "The usual FPA path runs from a gap check through filing and review, then renewals. The documents depend on the product.";
  if (/\beup\b|experimental use|field trial/.test(q)) {
    focus = "An Experimental Use Permit comes before field trials. Trials are done by an FPA-accredited researcher. The registration dossier follows those results.";
  } else if (/renew|amendment|deficiency/.test(q)) {
    focus = "Renewals and amendments keep an existing registration current, including replies to FPA deficiency letters. Deadlines are part of that work.";
  } else if (/label/.test(q)) {
    focus = "Labels are drafted and revised so they answer FPA comments. The wording has to match the registered product.";
  } else if (/fertili/.test(q)) {
    focus = "Fertilizer products are registered with the Fertilizer and Pesticide Authority. The file depends on whether the product is new or already known.";
  } else if (/pesticide|insecticide|herbicide|fungicide/.test(q)) {
    focus = "Pesticide registration with the FPA usually starts with an Experimental Use Permit and trials, then the dossier and a Certificate of Product Registration.";
  } else if (/\bfda\b/.test(q)) {
    focus = "Some products fall under the Philippine FDA rather than the FPA. That split is confirmed from the product type before any filing.";
  } else if (/import|foreign|principal|local registrant/.test(q)) {
    focus = "Foreign manufacturers can be supported with a local registrant and a letter of authorization, where that is the agreed arrangement.";
  }
  return `${focus} This is general information, not an FPA or FDA ruling, and it does not create a client engagement. Approvals and timelines belong to the agency. For a product-specific file, request a full-service FPA quotation.`;
}
