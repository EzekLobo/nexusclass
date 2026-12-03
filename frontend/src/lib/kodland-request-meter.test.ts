import { beforeEach, describe, expect, it } from "vitest";
import { kodlandRequestStats, meterKodlandAvoided, meterKodlandRequest, resetKodlandRequestMeter } from "./kodland-request-meter";

describe("kodland request meter", () => {
  beforeEach(() => resetKodlandRequestMeter());
  it("conta requisições enviadas e evitadas", () => {
    meterKodlandRequest("corrections:activities"); meterKodlandRequest("corrections:activities"); meterKodlandRequest("manual");
    meterKodlandAvoided("skipped", 5); meterKodlandAvoided("shared");
    expect(kodlandRequestStats()).toMatchObject({ total: 3, skipped: 5, shared: 1, byKind: { "corrections:activities": 2, manual: 1 } });
  });
});
