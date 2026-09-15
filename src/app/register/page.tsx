import { redirect } from "next/navigation";

export default async function RegisterRedirectPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const input = await searchParams;
  const role = typeof input.role === "string" ? input.role : "";
  const allowed = role === "carrier" || role === "shipper" ? role : "";
  const output = new URLSearchParams({ mode: "register" });
  if (allowed) output.set("role", allowed);
  for (const key of [
    "source",
    "orderId",
    "calculationId",
    "returnUrl",
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_content",
    "utm_term",
  ]) {
    const value = input[key];
    if (typeof value === "string" && value.length <= 500) output.set(key, value);
  }
  redirect(`/login?${output.toString()}`);
}
