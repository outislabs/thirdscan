import { describe, expect, it } from "vitest";
import { checkCronAuth } from "./cron-auth";

describe("checkCronAuth", () => {
  it("accepts the right bearer token", () => {
    expect(checkCronAuth("Bearer s3cret", "s3cret")).toBeNull();
  });
  it("rejects a wrong, missing or differently sized token", async () => {
    for (const h of ["Bearer nope!!", null, "Bearer s3cretX", "s3cret"]) {
      const res = checkCronAuth(h, "s3cret");
      expect(res?.status).toBe(401);
    }
  });
  it("fails closed when the secret isn't configured", () => {
    expect(checkCronAuth("Bearer ", "")?.status).toBe(500);
    expect(checkCronAuth("Bearer undefined", undefined)?.status).toBe(500);
  });
});
