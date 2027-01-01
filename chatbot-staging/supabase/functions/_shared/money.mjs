/** Single Chatbot Activation price. Amounts are integer centavos (PHP 499.00 = 49900). */

export const AMOUNT_CENTAVOS = 49900;
export const QUESTIONS_LIMIT = 50;

/**
 * BIR VAT-inclusive split.
 * VAT = round(gross × 12 / 112) to the nearest centavo.
 * Vatable sales = gross − VAT.
 * 49900 × 12 / 112 → VAT 5346 (PHP 53.46), vatable sales 44554 (PHP 445.54).
 */
export function vatFromInclusiveCentavos(amountCentavos) {
  const gross = Math.round(amountCentavos);
  const vat = Math.round((gross * 12) / 112);
  const vatable = gross - vat;
  return { amount: gross, vatable, vat };
}

/** Exact two-decimal peso text. Avoids binary float artifacts. */
export function phpDecimal(centavos) {
  const neg = centavos < 0;
  const abs = Math.abs(Math.round(centavos));
  const text = `${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
  return neg ? `-${text}` : text;
}

export function offerAmounts() {
  const split = vatFromInclusiveCentavos(AMOUNT_CENTAVOS);
  return {
    amount_php: phpDecimal(split.amount),
    vatable_sales_php: phpDecimal(split.vatable),
    vat_php: phpDecimal(split.vat),
    amount_centavos: split.amount,
    questions_limit: QUESTIONS_LIMIT,
  };
}
