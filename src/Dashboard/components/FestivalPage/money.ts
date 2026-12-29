/** "$113.38 USD", as a bare $ could be anyone's. */
export function money(amount: number, currency: string): string {
  try {
    const cents = Number.isInteger(amount) ? 0 : 2;
    const text = new Intl.NumberFormat('en-US', { style: 'currency', currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: cents, maximumFractionDigits: 2 }).format(amount);
    return `${text} ${currency}`;
  } catch {
    return `${amount} ${currency}`;
  }
}
