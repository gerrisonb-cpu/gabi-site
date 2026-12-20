import { readForm, showFieldErrors } from "./forms.mjs";
import { validateQuote } from "../lib/validate.mjs";
import { formatManila } from "../lib/time.mjs";

const form = document.querySelector("#quote-form");
const thanks = document.querySelector("#quote-thanks");
const when = document.querySelector("#quote-when");

if (form) {
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const checked = validateQuote(readForm(form));
    showFieldErrors(form, checked.errors);
    if (!checked.ok) return;
    const saved = { ...checked.value, saved_at: new Date().toISOString() };
    sessionStorage.setItem("gabi-quote-request", JSON.stringify(saved));
    form.hidden = true;
    if (thanks) {
      thanks.hidden = false;
      const name = thanks.querySelector("#quote-name");
      if (name) name.textContent = saved.customer_name;
    }
    if (when) when.textContent = formatManila(new Date(saved.saved_at));
  });
}
