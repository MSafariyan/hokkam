import { createHmac } from "node:crypto";

export const testToken = "synthetic-fixture-only";
export const epoch = 1800000000;
export const user = { id: 4500000000123456, first_name: "مهدی" };
export function launch(overrides: Record<string, string> = {}) {
  const fields = new URLSearchParams({
    user: JSON.stringify(user),
    query_id: "launch+1",
    signature: "signed-extra-field",
    auth_date: String(epoch),
    ...overrides,
  });
  const payload = Array.from(fields, ([k, v]) => k + "=" + v)
    .sort()
    .join("\n");
  const key = createHmac("sha256", "WebAppData").update(testToken).digest();
  fields.set("hash", createHmac("sha256", key).update(payload).digest("hex"));
  return fields.toString();
}
