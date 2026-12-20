import { AMOUNT_CENTAVOS } from "./money.mjs";

/** PayMongo Checkout payment_method_types. GoTyme and SPayLater are accepted through QR Ph. */
export const PAYMENT_METHOD_TYPES = ["qrph", "gcash", "paymaya", "grab_pay"];

export const DISPLAY_METHODS = [
  { code: "qrph", label: "QR Ph" },
  { code: "gcash", label: "GCash" },
  { code: "gotyme", label: "GoTyme" },
  { code: "paymaya", label: "Maya" },
  { code: "grab_pay", label: "GrabPay" },
  { code: "spaylater", label: "SPayLater" },
];

export function buildCheckoutBody({ reference, customer, successUrl, cancelUrl }) {
  return {
    data: {
      attributes: {
        billing: {
          name: customer.customer_name,
          email: customer.email,
        },
        line_items: [
          {
            currency: "PHP",
            amount: AMOUNT_CENTAVOS,
            name: "30-Day Chatbot Pass",
            quantity: 1,
            description: "Valid for 30 days or 50 questions, whichever comes first. VAT-inclusive total PHP 499.00 (vatable sales PHP 445.54, VAT PHP 53.46). No auto-renewal.",
          },
        ],
        payment_method_types: PAYMENT_METHOD_TYPES.slice(),
        description: "GABI 30-Day Chatbot Pass",
        reference_number: reference,
        success_url: successUrl,
        cancel_url: cancelUrl,
        send_email_receipt: false,
        show_description: true,
        show_line_items: true,
        metadata: {
          reference_code: reference,
          company: customer.company,
          product_type: customer.product_type,
        },
      },
    },
  };
}

export function checkoutUrls(base, reference) {
  const root = String(base || "https://gabi.ph").replace(/\/$/, "");
  const ref = encodeURIComponent(reference);
  return {
    successUrl: `${root}/chatbot-staging/confirmed.html?reference=${ref}`,
    cancelUrl: `${root}/chatbot-staging/activate.html?cancelled=1`,
  };
}
