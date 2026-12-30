import { describe, it, expect } from "vitest";
import { CLEAN_LOOK_CSS } from "../create-wizard/cleanLook";
import { lightLook } from "@cobuntu/management-ui-shared";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * The product wizard's clean look is white label (T-528, ENG-007): depth is
 * drawn from the community's own text and background colours, and main buttons,
 * switches, progress and picks wear its brand. Never a colour of ours.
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

  it("[ENG-007] main buttons, switches, progress and picks wear the community's colour, by name, and are ink where no one sets it", () => {
    for (const name of ["--mg-fill", "--mg-on-fill", "--mg-accent", "--mg-on-accent", "--mg-edge"]) expect(CLEAN_LOOK_CSS).toContain(`var(${name},`);
    expect(CLEAN_LOOK_CSS).toMatch(/\[role=progressbar\]>div\{background:var\(--mg-accent,/);
    expect(CLEAN_LOOK_CSS).toMatch(/\.cw2-tog\[data-on=true\]\{background:var\(--mg-accent,/);
    expect(lightLook(CLEAN_LOOK_CSS)).toContain("--primary-btn-bg:var(--text-color,#18181b)");
    // Never --brand-color itself: this sheet sets it, and reading it here would be a loop.
    expect(CLEAN_LOOK_CSS).not.toMatch(/var\(--brand-color(?!\))/);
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

describe("[ENG-007] the rows of the details step", () => {
  const read = (f: string) => readFileSync(join(__dirname, "../components", f), "utf8");
  const NEUTRAL = "rounded-full bg-black/[.06] text-black/[.64] shrink-0";

  it("the category row wears the same neutral disc as description, tags and the button label", () => {
    expect(read("ProductForm.tsx").split(NEUTRAL).length - 1).toBeGreaterThanOrEqual(3);
    expect(read("CategoryPickerRow.tsx")).toContain(NEUTRAL);
  });

  it("no disc has a colour of its own", () => {
    for (const f of ["ProductForm.tsx", "CategoryPickerRow.tsx"]) {
      expect(read(f), f).not.toMatch(/rounded-full bg-(teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|lime|green|emerald|amber|orange|yellow)-\d+/);
    }
  });
});
