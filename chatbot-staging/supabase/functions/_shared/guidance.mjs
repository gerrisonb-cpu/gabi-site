/**
 * Staging responder. SYSTEM_PROMPT is the rule the reply follows:
 * one complete answer, with steps, documents, timelines, and caveats,
 * so a buyer does not spend another message chasing the missing pieces.
 * Facts stay inside what gabi.ph already publishes. No invented agency day-count.
 */

export const SYSTEM_PROMPT = `You answer for GABI's 30-Day Chatbot Pass.
Give one complete reply. Do not hold back a step, a document, or a caveat for a later message.
Use these four headings, in this order: Steps, Documents, Timelines, Caveats.
Steps are numbered and follow the usual order of the work.
Documents are the papers usually needed, named plainly.
Timelines describe that order and state that the FPA or the FDA sets the review time. Do not promise a number of days or an approval.
Caveats state that this is general information, not an agency ruling and not a client engagement.
Stay inside the services described on gabi.ph. For a product-specific file, point to a formal quotation.
One non-blank user message counts as one message. Cover every point already in that message.`;

const TIMELINE = "The steps above are the usual order of work. The Fertilizer and Pesticide Authority, or the FDA when that agency applies, sets the review time. GABI does not promise a number of days, an approval, or an outcome.";

const CAVEATS = [
  "This is general information, not an FPA or FDA ruling, and it does not create a client engagement.",
  "Permits and registrations are issued at the agency's discretion.",
  "A formal quotation separates GABI's professional fee from government fees and from trial or laboratory costs.",
];

function renderReply(steps, documents) {
  return [
    "Steps",
    ...steps.map((step, index) => `${index + 1}. ${step}`),
    "",
    "Documents",
    ...documents.map((item) => `- ${item}`),
    "",
    "Timelines",
    TIMELINE,
    "",
    "Caveats",
    ...CAVEATS.map((item) => `- ${item}`),
  ].join("\n");
}

const TOPICS = [
  {
    test: /\beup\b|experimental use|field trial/,
    steps: [
      "Confirm whether the FPA requires local data for this product.",
      "Prepare and file the Experimental Use Permit dossier.",
      "Agree the trial protocol with an FPA-accredited researcher.",
      "Schedule and track bioefficacy trials and, where needed, residue trials.",
      "Take the trial reports into the registration dossier.",
    ],
    documents: [
      "Experimental Use Permit dossier",
      "Trial protocol agreed with an FPA-accredited researcher",
      "Bioefficacy and, where required, residue trial reports",
      "Product details used to design the trials",
    ],
  },
  {
    test: /renew|amendment|deficiency/,
    steps: [
      "Check the registration expiry and what the FPA asked for.",
      "Prepare the renewal, amendment, or reclassification filing.",
      "File it and track the deadline.",
      "Reply to any FPA deficiency or compliance letter.",
      "Follow an FPA licence application when one is required.",
    ],
    documents: [
      "Current certificate or registration details",
      "The change being requested, for an amendment",
      "The FPA deficiency or compliance letter, if one was issued",
      "Supporting pages the letter asks for",
    ],
  },
  {
    test: /label/,
    steps: [
      "Draft the label in the FPA format for the product being filed.",
      "Submit it with the registration or the reply it belongs to.",
      "Revise it against FPA comments and keep a change record.",
      "Check the label again before printing and any re-submission.",
    ],
    documents: [
      "Draft label",
      "FPA comments, once issued",
      "Change record of the revisions",
      "The registered product details the wording must match",
    ],
  },
  {
    test: /\bfda\b/,
    steps: [
      "Confirm from the product type whether the file sits with the FPA or the FDA.",
      "If it is an FDA product, list the FDA registration requirements for that type.",
      "Prepare the dossier and review supporting reports against the FDA format.",
      "File and answer FDA queries. The decision stays with the FDA.",
    ],
    documents: [
      "Product type, claims, and intended use",
      "Supporting reports in the format the FDA expects",
      "Label or artwork",
      "Any authorisation the filing needs",
    ],
  },
  {
    test: /import|foreign|principal|local registrant/,
    steps: [
      "Agree in writing whether GABI holds the Philippine registration for the foreign principal.",
      "Put the letter of authorization, or other third-party authorisation, in place.",
      "Use one local contact for FPA correspondence.",
      "File and follow the registration under those written terms.",
    ],
    documents: [
      "Letter of authorization",
      "The source data or registration the letter covers",
      "Product details for the Philippine file",
      "The written terms for holding the registration",
    ],
  },
  {
    test: /fertili/,
    steps: [
      "Confirm the product is an FPA fertilizer file.",
      "Gap-check the dossier against current FPA requirements, including whether the product is new or already known.",
      "Package the registration documents, specifications, and supporting studies.",
      "Coordinate a product sample if the FPA asks for confirmatory analysis.",
      "Follow FPA queries through to an FPA decision, then keep the registration current.",
    ],
    documents: [
      "Product composition or grade, and specifications",
      "Supporting studies and the study index",
      "Draft label",
      "Sample details if confirmatory analysis is required",
    ],
  },
  {
    test: /pesticide|insecticide|herbicide|fungicide/,
    steps: [
      "Gap-check the dossier against current FPA pesticide requirements.",
      "Where local data is required, file an Experimental Use Permit and coordinate trials with an FPA-accredited researcher.",
      "Package the registration documents, specifications, and studies, and file them.",
      "Coordinate a product sample for FPA confirmatory analysis when that is required.",
      "Answer FPA queries until a decision, then handle label changes and renewals.",
    ],
    documents: [
      "Active ingredient, formulation, and intended crops",
      "Study index and supporting studies",
      "Draft label",
      "Experimental Use Permit and trial reports, when local data is required",
      "Product sample for confirmatory analysis, when the FPA requires it",
    ],
  },
];

const GENERAL = {
  steps: [
    "Share the product details and the study index. An NDA is available if you want one. GABI lists what is missing against current FPA requirements.",
    "Agree a written scope for one product or a portfolio.",
    "Where the FPA needs local data, file the Experimental Use Permit and coordinate trials with an accredited researcher.",
    "Package and file the dossier, coordinate confirmatory samples, and answer FPA queries.",
    "After registration, handle label changes and renewals.",
  ],
  documents: [
    "Product name, composition or active ingredient, formulation, and intended crops",
    "Study index and the studies you already hold",
    "Draft label",
    "Letters of authorization, where a foreign source is used",
  ],
};

export function guidanceReply(question) {
  const q = String(question || "").toLowerCase();
  const topic = TOPICS.find((item) => item.test.test(q)) || GENERAL;
  return renderReply(topic.steps, topic.documents);
}
