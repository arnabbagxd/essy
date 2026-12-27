import { Onboarding } from "../setup/Onboarding";

export const CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD", "NZD", "CHF", "SEK", "NOK", "DKK", "PLN", "CZK", "JPY", "CNY", "HKD", "SGD", "INR", "IDR", "BRL", "MXN", "ARS", "ZAR", "NGN", "KES", "AED", "SAR", "TRY", "ILS", "KRW", "THB", "MYR", "PHP", "VND", "UAH"];

export function timezones(): string[] {
  try {
    return (Intl as unknown as { supportedValuesOf(k: string): string[] }).supportedValuesOf("timeZone");
  } catch {
    return ["UTC"];
  }
}

export const NewSitePage = () => <Onboarding />;
