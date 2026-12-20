const PRODUCT_TYPES = new Set(["pesticide", "fertilizer", "both", "other"]);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TIN = /^\d{3}-?\d{3}-?\d{3}-?\d{3,5}$/;

function text(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function validateActivation(input) {
  const source = input && typeof input === "object" ? input : {};
  const errors = {};
  const customer_name = text(source.customer_name);
  const email = text(source.email);
  const company = text(source.company);
  const product_type = text(source.product_type);
  const tin = text(source.tin_optional);
  const consent = source.consent === true || source.consent === "yes";

  if (!customer_name) errors.customer_name = "Enter your name.";
  if (!email) errors.email = "Enter your email.";
  else if (!EMAIL.test(email)) errors.email = "Enter a valid email address.";
  if (!company) errors.company = "Enter your company.";
  if (!PRODUCT_TYPES.has(product_type)) errors.product_type = "Choose a product category.";
  if (tin && !TIN.test(tin)) errors.tin_optional = "Enter a TIN as 12 to 14 digits, with or without hyphens.";
  if (!consent) errors.consent = "Consent is required before payment.";

  return {
    ok: Object.keys(errors).length === 0,
    errors,
    value: {
      customer_name,
      email,
      company,
      product_type,
      tin_optional: tin,
      consent,
    },
  };
}

export function validateQuote(input) {
  const source = input && typeof input === "object" ? input : {};
  const errors = {};
  const customer_name = text(source.customer_name);
  const email = text(source.email);
  const company = text(source.company);
  const product_details = text(source.product_details);

  if (!customer_name) errors.customer_name = "Enter your name.";
  if (!email) errors.email = "Enter your email.";
  else if (!EMAIL.test(email)) errors.email = "Enter a valid email address.";
  if (!company) errors.company = "Enter your company.";
  if (!product_details) errors.product_details = "Describe the product and what you need filed.";

  return {
    ok: Object.keys(errors).length === 0,
    errors,
    value: { customer_name, email, company, product_details },
  };
}

export function validateChatMessage(content) {
  const message = text(content);
  if (!message) return { ok: false, error: "Enter a question." };
  if (message.length > 2000) return { ok: false, error: "Keep the question under 2,000 characters." };
  return { ok: true, message };
}
