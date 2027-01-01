import { checkoutEndpoint } from "./config.mjs";
import { readForm, showFieldErrors } from "./forms.mjs";
import { beginSession, saveSession } from "./session.mjs";
import { validateActivation } from "../lib/validate.mjs";

const form = document.querySelector("#activate-form");
const note = document.querySelector("#activate-status");

if (form) {
  const cancelled = new URLSearchParams(location.search).get("cancelled");
  if (cancelled && note) {
    note.hidden = false;
    note.textContent = "Payment was not completed. Your details are still here if you want to try again.";
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const input = readForm(form);
    const checked = validateActivation(input);
    showFieldErrors(form, checked.errors);
    if (!checked.ok) return;

    const button = form.querySelector("button[type=submit]");
    if (button) button.disabled = true;
    const endpoint = checkoutEndpoint();

    if (!endpoint) {
      const session = beginSession(checked.value, "device");
      location.href = `confirmed.html?reference=${encodeURIComponent(session.order.reference_code)}`;
      return;
    }

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ ...checked.value, consent: true }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.checkout_url || !body.reference_code) {
        showFieldErrors(form, { consent: body.error || "Payment could not be started. Try again, or request a full-service quotation." });
        if (button) button.disabled = false;
        return;
      }
      const session = beginSession(checked.value, "checkout");
      session.order.reference_code = body.reference_code;
      saveSession(session);
      location.href = body.checkout_url;
    } catch {
      showFieldErrors(form, { consent: "Payment could not be started. Try again, or request a full-service quotation." });
      if (button) button.disabled = false;
    }
  });
}
