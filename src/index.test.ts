import { describe, expect, it } from "vitest";
import plugin from "./index.js";

describe("server plugin", () => {
  it("declares the ocview id and a setup function", () => {
    expect(plugin.id).toBe("ocview");
    expect(typeof plugin.setup).toBe("function");
  });
});
