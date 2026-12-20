import { checkoutEndpoint } from "./config.mjs";

if (checkoutEndpoint()) {
  document.querySelectorAll("[data-preview-banner]").forEach((node) => node.remove());
}
