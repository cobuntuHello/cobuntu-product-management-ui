import { createContext, useContext } from "react";

/**
 * Set where the item's currency is chosen once for every variant (T-519): the
 * manage page's Variants header, beside "Add variant". The value says what the
 * item is, for the words. The variant editor then shows the currency instead
 * of a control of its own, so one item cannot be split across currencies. The
 * create wizard says the same through draftMode + the v2 window; this carries
 * it to /manage, where neither is set.
 *
 * A context rather than a prop: the price field sits several components down
 * (PriceEditModal -> VariantEditView / StepView -> BasicsStep).
 */
export type ItemCurrencyKind = "course" | "product";

export const ItemCurrencyContext = createContext<ItemCurrencyKind | null>(null);

export function useItemCurrency(): ItemCurrencyKind | null {
  return useContext(ItemCurrencyContext);
}
