/** Whole rupiah, formatted the same in every browser. */
export const rupiah = (amount: number, locale: string) =>
  new Intl.NumberFormat(locale, { style: "currency", currency: "IDR", minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(amount);
