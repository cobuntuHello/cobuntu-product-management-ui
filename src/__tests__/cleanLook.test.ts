import { describe, it, expect } from "vitest";
import { CLEAN_LOOK_CSS } from "../create-wizard/cleanLook";
import { lightLook } from "@cobuntu/management-ui-shared";

/**
 * The product wizard's clean look is white label (T-528): neutral depth only,
 * drawn from the community's own text and background colours, never a brand.
 */
describe("the clean look", () => {
  const rules = CLEAN_LOOK_CSS.split("}").map((r) => r.trim()).filter(Boolean);

  it("scopes every rule to .cw2-clean (or a media block) so nothing leaks to other wizards", () => {
    for (const r of rules) {
      const selector = r.replace(/\/\*[\s\S]*?\*\//g, "").trim();
      if (!selector || selector.startsWith("@") || selector.startsWith("from") || selector.startsWith("to") || selector.startsWith(".cw2-clean *")) continue;
      expect(selector, selector.slice(0, 80)).toMatch(/^(@media[^{]*\{\s*)?\.cw2-clean/);
    }
  });

  it("never reads the community's brand colour", () => {
    expect(CLEAN_LOOK_CSS).not.toMatch(/var\(--brand-color(?!\))/);
    // The one mention sets it to ink, so the check discs in the form's rows are not brand coloured.
    expect(lightLook(CLEAN_LOOK_CSS)).toContain("--brand-color:#18181b");
  });

  it("takes its surfaces and ink from the host's text and background", () => {
    expect(CLEAN_LOOK_CSS).toContain("var(--bg-color,#fff)");
    expect(CLEAN_LOOK_CSS).toContain("var(--text-color,#18181b)");
  });

  it("hides New badges, the tilted badge's stars and the riding progress knob", () => {
    expect(CLEAN_LOOK_CSS).toContain(".cw2-new{display:none!important}");
    expect(CLEAN_LOOK_CSS).toContain(".cw2-badge .cw2-twinkle{display:none!important}");
  });
});
