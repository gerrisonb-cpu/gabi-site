export function readForm(form) {
  const data = {};
  const fields = form.querySelectorAll("input[name], select[name], textarea[name]");
  fields.forEach((field) => {
    if (field.type === "checkbox") data[field.name] = field.checked ? "yes" : "";
    else data[field.name] = field.value;
  });
  return data;
}

export function showFieldErrors(form, errors) {
  const names = form.querySelectorAll("[data-error-for]");
  names.forEach((node) => {
    const key = node.getAttribute("data-error-for");
    const message = errors[key] || "";
    node.textContent = message;
    const field = form.elements.namedItem(key);
    if (field && "setAttribute" in field) {
      if (message) field.setAttribute("aria-invalid", "true");
      else field.removeAttribute("aria-invalid");
    }
  });
  const summary = form.querySelector("[data-error-summary]");
  const messages = Object.values(errors);
  if (summary) summary.textContent = messages.length ? messages[0] : "";
  const first = Object.keys(errors)[0];
  if (first && form.elements.namedItem(first)) {
    const field = form.elements.namedItem(first);
    if (field && field.focus) field.focus();
  }
}
