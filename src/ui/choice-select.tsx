"use client";

import { Select, useV2Window, type SelectOption, type SelectProps } from "@cobuntu/management-ui-shared";

export type { SelectOption };

/**
 * The one dropdown this package draws: management-ui-shared's custom Select,
 * with its look picked from where it renders.
 *
 * Inside a v2 creation-wizard window it takes the "wizard" look (white, 2px
 * warm edge, brown accent when open, as on the Edit ticket boards); everywhere
 * else it takes the host theme ("plain"). A native <select> opens the OS
 * picker, which ignores the theme and on a phone throws a system wheel over
 * the popup it belongs to, and the Radix select this package used to wrap
 * (src/ui/select.tsx) drew a second, unrelated design. Every dropdown goes
 * through here so the two cannot come back one call site at a time.
 */
export function ChoiceSelect(props: SelectProps) {
  const v2 = useV2Window();
  return <Select variant={v2 ? "wizard" : "plain"} {...props} />;
}
