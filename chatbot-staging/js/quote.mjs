import { readForm, showFieldErrors } from "./forms.mjs";
import { validateQuote } from "../lib/validate.mjs";
import { formatManila } from "../lib/time.mjs";
import { loadSession } from "./session.mjs";

const form = document.querySelector("#quote-form");
const thanks = document.querySelector("#quote-thanks");
const when = document.querySelector("#quote-when");
const passBox = document.querySelector("#pass-ref");
const passCode = document.querySelector("#pass_reference");

function passReference() {
  const fromUrl = new URLSearchParams(location.search).get("reference") || "";
  if (fromUrl.trim()) return fromUrl.trim();
  const session = loadSession();
  return session && session.order && session.order.reference_code ? session.order.reference_code : "";
}

const reference = passReference();
if (reference && passBox && passCode) {
  passCode.value = reference;
  passBox.hidden = false;
}

if (form) {
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const checked = validateQuote(readForm(form));
    showFieldErrors(form, checked.errors);
    if (!checked.ok) return;
    const saved = {
      ...checked.value,
      pass_reference: reference,
      saved_at: new Date().toISOString(),
    };
    sessionStorage.setItem("gabi-quote-request", JSON.stringify(saved));
    form.hidden = true;
    if (thanks) {
      thanks.hidden = false;
      const name = thanks.querySelector("#quote-name");
      if (name) name.textContent = saved.customer_name;
    }
    if (when) when.textContent = formatManila(new Date(saved.saved_at));
    const savedRef = thanks && thanks.querySelector("#quote-ref");
    if (savedRef) {
      savedRef.hidden = !saved.pass_reference;
      savedRef.textContent = saved.pass_reference ? `Pass reference ${saved.pass_reference}` : "";
    }
  });
}
