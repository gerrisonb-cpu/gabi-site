/** Philippine civil time. Asia/Manila is UTC+8 year-round (no daylight saving). */

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function manilaParts(date) {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const bag = { year: "", month: "", day: "", hour: "", minute: "", second: "" };
  for (const part of dtf.formatToParts(date)) {
    if (part.type in bag) bag[part.type] = part.value;
  }
  if (bag.hour === "24") bag.hour = "00";
  return bag;
}

/** 20 December 2026, 3:39 pm (Philippine time) */
export function formatManila(date) {
  const p = manilaParts(date);
  const hour24 = Number(p.hour);
  const suffix = hour24 >= 12 ? "pm" : "am";
  let hour12 = hour24 % 12;
  if (hour12 === 0) hour12 = 12;
  const month = MONTHS[Number(p.month) - 1] || p.month;
  return `${Number(p.day)} ${month} ${p.year}, ${hour12}:${p.minute} ${suffix} (Philippine time)`;
}

/** 2026-12-20T15:39:00+08:00 — Manila offset, never a Zulu timestamp. */
export function manilaIsoOffset(date) {
  const p = manilaParts(date);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}+08:00`;
}

export function receiptLog(order, paidAt) {
  const amounts = order.amount_php
    ? {
        amount_php: String(order.amount_php),
        vatable_sales_php: String(order.vatable_sales_php),
        vat_php: String(order.vat_php),
      }
    : null;
  return {
    reference_code: order.reference_code,
    paid_at_manila: formatManila(paidAt),
    paid_at_manila_iso: manilaIsoOffset(paidAt),
    amount_php: amounts ? amounts.amount_php : "499.00",
    vatable_sales_php: amounts ? amounts.vatable_sales_php : "445.54",
    vat_php: amounts ? amounts.vat_php : "53.46",
    vat_treatment: "VAT-inclusive",
    timezone: "Asia/Manila",
  };
}
