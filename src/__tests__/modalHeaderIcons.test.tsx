import * as React from "react";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { ModalHeading } from "../ui/modal-heading";

/*
 * Every window leads with an icon (refined look): a grey well beside the title
 * says at a glance what the window is about, without badges or tints.
 */
const SRC = resolve(process.cwd(), "src");
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === "__tests__" ? [] : files(p);
    return /\.tsx$/.test(name) ? [p] : [];
  });
}

/** Each shell opening tag, read to the `>` at brace depth 0 (an arrow's `=>`
 *  inside a prop does not end it). */
function openingTags(src: string): Array<{ text: string; line: number }> {
  const out: Array<{ text: string; line: number }> = [];
  const re = /<(SharedModalShell|AttendeesActionModalShell|ActionModalShell)\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    let depth = 0;
    let i = m.index + m[0].length;
    for (; i < src.length; i++) {
      const c = src[i];
      if (c === "{") depth++;
      else if (c === "}") depth--;
      else if (c === ">" && depth === 0) break;
    }
    out.push({ text: src.slice(m.index, i), line: src.slice(0, m.index).split("\n").length });
  }
  return out;
}

describe("modal headers carry an icon", () => {
  it("every titled shared-shell window passes icon", () => {
    const missing: string[] = [];
    for (const f of files(SRC)) {
      const src = readFileSync(f, "utf8");
      for (const tag of openingTags(src)) {
        if (/\btitle=/.test(tag.text) && !/\bicon=/.test(tag.text)) missing.push(`${relative(SRC, f)}:${tag.line}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("the edit windows head with ModalHeading, not a bare title", () => {
    const bare: string[] = [];
    for (const f of files(join(SRC, "components"))) {
      if (!/Modal\.tsx$/.test(f)) continue;
      const src = readFileSync(f, "utf8");
      if (/^\s*<h3 className="text-\[1[56]px\] font-semibold text-zinc-900[^"]*">/m.test(src)) bare.push(relative(SRC, f));
    }
    expect(bare).toEqual([]);
  });

  it("ModalHeading puts a round grey well beside the title and its line", () => {
    const { getByTestId, getByText } = render(
      <ModalHeading icon={<svg data-testid="ico" />} title="Ebook bundle" subtitle="Buyers pick one variant at checkout." />,
    );
    const well = getByTestId("ico").parentElement!;
    expect(well.className).toContain("h-10 w-10");
    expect(well.className).toContain("rounded-full");
    expect(well.getAttribute("aria-hidden")).toBe("true");
    expect(well.nextElementSibling).toContainElement(getByText("Ebook bundle"));
    expect(getByText("Buyers pick one variant at checkout.")).toBeInTheDocument();
  });
});
