export const UNATTRIBUTED = "__unattributed__";

export const DIM_LABELS: Record<string, string> = {
  channel: "Channel",
  source: "Source",
  referrer: "Website",
  utm_source: "UTM source",
  utm_medium: "UTM medium",
  utm_campaign: "Campaign",
  utm_term: "UTM term",
  utm_content: "UTM content",
  ref: "Ref",
  page: "Page",
  entry_page: "First page",
  exit_page: "Last page",
  hostname: "Hostname",
  outbound: "Link out",
  country: "Country",
  region: "Region",
  city: "City",
  device: "Device",
  browser: "Browser",
  os: "OS",
  goal: "Goal",
};

export const OP_LABELS: Record<string, string> = {
  is: "is",
  is_not: "is not",
  contains: "contains",
  not_contains: "does not contain",
};

export function displayValue(dim: string, value: string): string {
  if (value === UNATTRIBUTED) return "Unknown";
  if (value === "") {
    if (dim === "source" || dim === "referrer" || dim === "channel") return "Direct";
    return "(none)";
  }
  if (dim === "channel" && CHANNEL_NAMES[value]) return CHANNEL_NAMES[value];
  if (dim === "device") return value.charAt(0).toUpperCase() + value.slice(1);
  return value;
}

/** Grays for every channel, and green for AI: the one that Essy is about. */
export const CHANNEL_COLORS: Record<string, string> = {
  AI: "var(--color-action)",
  "Organic Search": "var(--chart-1)",
  Direct: "var(--chart-2)",
  Referral: "var(--chart-3)",
  Email: "var(--chart-4)",
  "Organic Social": "var(--chart-3)",
  "Paid Search": "var(--chart-2)",
  "Paid Social": "var(--chart-4)",
  Affiliate: "var(--chart-4)",
  Display: "var(--chart-5)",
  "Paid Other": "var(--chart-5)",
};

const CHANNEL_NAMES: Record<string, string> = { AI: "AI apps", "Organic Search": "Search", "Organic Social": "Social", Referral: "Other websites", Email: "Newsletter", "Paid Search": "Search ads", "Paid Social": "Social ads", "Paid Other": "Other ads", Display: "Display ads" };
export const channelName = (v: string) => CHANNEL_NAMES[v] ?? displayValue("channel", v);
