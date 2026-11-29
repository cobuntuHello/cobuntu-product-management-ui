"use client";

import { ChevronRight, ClipboardList } from "lucide-react";
import { FormStep } from "./steps/FormStep";
import { blankTier, formSummary, type SignupForm } from "./helpers";
import type { DraftTier } from "./types";
import { useProductT } from "../../i18n/productCopy";

/**
 * The product's (or course's) own sign-up form (T-421, approved on the
 * creation wizard v2 canvas): one form asked by every variant that has none
 * of its own, variants added later too. The twin of the events package's
 * EventFormSection; the rule and storage are the backend's SharedFormService.
 */

function joinNames(names: string[], and: string): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} ${and} ${names[names.length - 1]}`;
}

/** Who asks the product's form and who has their own. */
export function productFormCoverage(tiers: DraftTier[], mode: (t: DraftTier) => "shared" | "own") {
  const live = tiers.filter((t) => !t.deleted);
  const name = (t: DraftTier) => t.name.trim();
  return {
    following: live.filter((t) => mode(t) === "shared").map(name).filter(Boolean),
    own: live.filter((t) => mode(t) === "own").map(name).filter(Boolean),
  };
}

export function ProductFormRow({ form, ownNames, onOpen }: { form: SignupForm | null; ownNames: string[]; onOpen: () => void }) {
  const tp = useProductT("marketplaceUi.productUi");
  const summary = formSummary(form);
  return (
    <button type="button" onClick={onOpen}
      className="group w-full flex items-center gap-3 rounded-2xl border border-zinc-200 bg-white px-4 py-3.5 text-left cursor-pointer hover:bg-zinc-50/60 transition-colors">
      <span className="text-zinc-400 shrink-0"><ClipboardList className="h-[17px] w-[17px]" /></span>
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-medium text-zinc-800">{tp("sharedForm.row")}</span>
        <span className="block text-[12px] text-zinc-500 mt-0.5">
          {summary || tp("sharedForm.rowEmpty")}
          {ownNames.length > 0 && <> · {tp("sharedForm.rowOwn", { tickets: joinNames(ownNames, tp("sharedForm.and")), count: ownNames.length })}</>}
        </span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-zinc-300 transition-transform group-hover:translate-x-0.5" />
    </button>
  );
}

export function ProductFormView({
  form, following, own, communityTag, showToast, draftMode, formUrl, onChange,
}: {
  form: SignupForm | null;
  following: string[];
  own: string[];
  communityTag: string;
  showToast: (msg: string) => void;
  draftMode: boolean;
  /** The product's endpoint on a saved product; null while creating. */
  formUrl: string | null;
  onChange: (form: SignupForm | null) => void;
}) {
  const tp = useProductT("marketplaceUi.productUi");
  const and = tp("sharedForm.and");
  const stand: DraftTier = { ...blankTier(), localId: "product-form", name: "", draftForm: form };
  return (
    <div className="space-y-4">
      <p className="text-[12.5px] leading-relaxed text-zinc-600" data-testid="product-form-coverage">
        {following.length > 0 ? tp("sharedForm.askedBy", { tickets: joinNames(following, and) }) : tp("sharedForm.askedByLater")}
        {own.length > 0 && <span className="block text-zinc-500">{tp("sharedForm.hasOwn", { tickets: joinNames(own, and), count: own.length })}</span>}
      </p>
      <FormStep
        key="product-form"
        t={stand}
        communityTag={communityTag}
        showToast={showToast}
        draftMode={draftMode}
        onDraftFormChange={(next) => onChange(next)}
        formUrl={formUrl}
        onSaved={(saved) => onChange(saved.fields.length > 0 ? saved : null)}
      />
    </div>
  );
}
