"use client";

import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { GripVertical, X } from "lucide-react";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useProductManagementConfig, useJsonHeaders } from "../../../config";
import type { DraftTier } from "../types";
import {
  fieldTypeMeta,
  isSeparator,
  itemsToPayload,
  makeBlankField,
  makeBlankSeparator,
  payloadToItems,
  type FieldType,
  type FormField,
  type Item,
  type Separator,
} from "../_form-types";
import { FieldTypePickerFlow, FIELD_ICONS } from "../sub-flows/FieldTypePickerFlow";
import { EditFieldFlow } from "../sub-flows/EditFieldFlow";
import { EditPageBreakFlow } from "../sub-flows/EditPageBreakFlow";
import { FooterSlotContext } from "../footer-slot";

import { useProductT } from "../../../i18n/productCopy";
export interface FormStepProps {
  t: DraftTier;
  communityTag: string;
  showToast: (msg: string) => void;
  /**
   * Draft mode: the tier does not exist server-side yet, so there is nothing
   * to GET or PUT against. The builder reads t.draftForm and reports every
   * change up through onDraftFormChange; the form ships inline with the tier
   * in the create payload.
   */
  draftMode?: boolean;
  onDraftFormChange?: (form: { fields: any[]; stepLabels?: string[] } | null) => void;
  /** Where this form loads from and saves to, when it is not the variant's own
   *  (/tiers/:id/form). The product's form (T-421) passes its shared-form endpoint. */
  formUrl?: string | null;
  /** Called after each successful save, with what was saved. */
  onSaved?: (form: { fields: any[]; stepLabels?: string[] }) => void;
}

type SubView =
  | { kind: "list" }
  | { kind: "add-field" }
  | { kind: "edit-field"; field: FormField; isNew: boolean }
  | { kind: "edit-page-break"; sep?: Separator };

/**
 * Inline form-builder step. Replaces the standalone /form page and
 * the FileText footer the legacy modal used to ship.
 *
 * Behaviors preserved from the standalone page:
 * - Per-tier form: loads GET /tiers/:tierId/form, PUTs the same path.
 * - Auto-save on every change (add, edit, delete, reorder, page break,
 *   page label). No outer Save button is needed for the form fields;
 *   the outer modal's Save still owns the tier writes + member-pricing
 *   commits independently.
 * - 11 field types with type-specific options editors for the choice
 *   types (DROPDOWN, SINGLE_CHOICE, MULTIPLE_CHOICE).
 * - Drag-to-reorder via dnd-kit.
 * - Page break separators that split the form into multiple submission
 *   pages.
 * - Email-required warning when no EMAIL field exists.
 *
 * Sub-flows (Add question / Edit question / Edit page break) push as
 * step views inside the FormStep rather than overlay modals — per the
 * user's redesign feedback ("Add a question should open its own step").
 */
export function FormStep({ t, communityTag, showToast, draftMode, onDraftFormChange, formUrl: formUrlProp, onSaved }: FormStepProps) {
  const tp = useProductT("marketplaceUi.productUi");
  const { apiBaseUrl, authHeaders } = useProductManagementConfig();
  const jsonHeaders = useJsonHeaders();
  const formUrl = formUrlProp !== undefined
    ? formUrlProp
    : t.id ? `${apiBaseUrl}/api/communities/${communityTag}/tiers/${t.id}/form` : null;
  // The form builder's primary actions live in the modal footer, not in
  // the body — portaled into this slot. See ../footer-slot.tsx.
  const footerSlot = useContext(FooterSlotContext);

  const [items, setItems] = useState<Item[]>([]);
  const [step0Label, setStep0Label] = useState("");
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [view, setView] = useState<SubView>({ kind: "list" });

  // Concurrent-save guard. The form auto-saves on every mutation
  // (add / edit / delete / reorder / page-break / page-label) which
  // means two rapid actions can fire two PUTs in flight at once. If
  // the second action's request body is built from state that the
  // first request hasn't yet returned for, the responses race and the
  // second PUT can clobber the first. We coalesce instead: when a
  // save is already in flight, queue the latest snapshot and replay
  // it once the in-flight call resolves. The queue only keeps the
  // *most recent* pending snapshot — earlier queued snapshots are
  // strictly stale.
  const inFlightRef = useRef(false);
  const pendingRef = useRef<{ items: Item[]; step0Label: string } | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const fieldsFlat = useMemo(
    () => items.filter((i) => !isSeparator(i)) as FormField[],
    [items],
  );
  const hasEmail = useMemo(
    () => fieldsFlat.some((f) => f.type === "EMAIL"),
    [fieldsFlat],
  );

  const stepAssignment = useMemo(() => {
    let cur = 0;
    return items.map((it) => {
      if (isSeparator(it)) {
        cur += 1;
        return cur;
      }
      return cur;
    });
  }, [items]);

  useEffect(() => {
    // Draft mode: seed from the parent-owned draft. Runs once per tier —
    // re-seeding on every draftForm change would clobber what the user is
    // typing, since we are also the thing producing those changes.
    if (draftMode) {
      const { items: rebuilt, step0Label: s0 } = payloadToItems(
        t.draftForm?.fields ?? [],
        t.draftForm?.stepLabels ?? [],
      );
      setItems(rebuilt);
      setStep0Label(s0);
      return;
    }
    if (!formUrl) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(formUrl, { headers: authHeaders() });
        if (cancelled) return;
        if (res.ok) {
          const formData = await res.json().catch(() => null);
          const fields: FormField[] = formData?.formData?.fields || formData?.fields || [];
          const stepLabels: string[] = formData?.formData?.stepLabels || formData?.stepLabels || [];
          const { items: rebuilt, step0Label: s0 } = payloadToItems(fields, stepLabels);
          setItems(rebuilt);
          setStep0Label(s0);
        } else if (res.status === 404) {
          setItems([]);
          setStep0Label("");
        } else {
          setLoadError(tp("common.failedToLoadForm"));
        }
      } catch {
        if (!cancelled) setLoadError(tp("common.failedToLoadForm"));
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formUrl]);

  async function persist(nextItems: Item[], nextStep0Label: string) {
    // Draft mode FIRST. An unsaved variant has no id by design, and this used
    // to return on `!t.id` before reaching the draft branch, so in the create
    // wizard every question added to a variant's form was dropped silently.
    if (draftMode) {
      const { fields, stepLabels } = itemsToPayload(nextItems, nextStep0Label);
      onDraftFormChange?.(fields.length > 0 ? { fields, stepLabels } : null);
      return;
    }
    if (!formUrl) return;
    // If a save is already in flight, stash the latest snapshot and
    // bail. The in-flight call will replay the stashed snapshot in
    // its finally block, so the most recent user intent always wins.
    if (inFlightRef.current) {
      pendingRef.current = { items: nextItems, step0Label: nextStep0Label };
      return;
    }
    const { fields, stepLabels } = itemsToPayload(nextItems, nextStep0Label);

    inFlightRef.current = true;
    setSaving(true);
    try {
      const res = await fetch(formUrl, {
        method: "PUT",
        headers: jsonHeaders(),
        body: JSON.stringify({ fields, stepLabels }),
      });
      if (!res.ok) showToast(tp("common.failedToSaveForm"));
      else onSaved?.({ fields, stepLabels });
    } catch {
      showToast(tp("common.failedToSaveForm"));
    } finally {
      inFlightRef.current = false;
      setSaving(false);
      // Drain the most recent stashed snapshot, if any. Coalescing
      // means only one replay regardless of how many calls landed
      // while we were in flight.
      const queued = pendingRef.current;
      pendingRef.current = null;
      if (queued) {
        // Fire-and-forget — recursion goes at most one level deep
        // because the guard above will requeue any further calls.
        void persist(queued.items, queued.step0Label);
      }
    }
  }

  function commitFieldAdd(type: FieldType) {
    const blank = makeBlankField(type);
    setView({ kind: "edit-field", field: blank, isNew: true });
  }

  function commitFieldSave(next: FormField, isNew: boolean) {
    const updated = isNew
      ? [...items, next as Item]
      : items.map((i) => (i.id === next.id ? (next as Item) : i));
    setItems(updated);
    setView({ kind: "list" });
    persist(updated, step0Label);
  }

  function commitFieldDelete(fieldId: string) {
    const updated = items.filter((i) => i.id !== fieldId);
    setItems(updated);
    setView({ kind: "list" });
    persist(updated, step0Label);
  }

  function commitSeparatorSave(label: string, existing?: Separator) {
    const updated = existing
      ? items.map((i) =>
          i.id === existing.id && isSeparator(i) ? { ...i, label } : i,
        )
      : [...items, makeBlankSeparator(label)];
    setItems(updated);
    setView({ kind: "list" });
    persist(updated, step0Label);
  }

  function commitSeparatorDelete(sepId: string) {
    const updated = items.filter((i) => i.id !== sepId);
    setItems(updated);
    setView({ kind: "list" });
    persist(updated, step0Label);
  }

  function handleDragEnd(e: DragEndEvent) {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const oldIdx = items.findIndex((i) => i.id === active.id);
    const newIdx = items.findIndex((i) => i.id === over.id);
    if (oldIdx < 0 || newIdx < 0) return;
    const updated = arrayMove(items, oldIdx, newIdx);
    setItems(updated);
    persist(updated, step0Label);
  }

  function handleStep0LabelChange(value: string) {
    setStep0Label(value);
    persist(items, value);
  }

  function seedDefault() {
    const defaults: FormField[] = [
      { id: `field-${Date.now()}-1`, type: "SHORT_TEXT", label: tp("common.name"), required: true },
      { id: `field-${Date.now()}-2`, type: "EMAIL", label: tp("common.email"), required: true },
    ];
    setItems(defaults as Item[]);
    persist(defaults as Item[], step0Label);
  }

  // ─── Gates ────────────────────────────────────────────────────────

  // draftMode is the create flow: the tier has no id BY DESIGN and the form is
  // carried inline on the create payload, so there is nothing to save first.
  //
  // This gate was missed when draft support was added — the load and save paths
  // both learned about draftMode but this render-level early return did not, so
  // the builder still refused to draw and the row above it led to a dead end.
  // Reported 2026-08-09: "I am still unable to create a form on the standard
  // tier."
  if (!formUrl && !draftMode) {
    return (
      <div className="px-4 py-6 rounded-lg border border-dashed border-zinc-300 text-center">
        <p className="text-[12px] font-medium text-zinc-700">{tp("common.saveTierFirst")}</p>
        <p className="text-[11px] text-zinc-500 mt-1">
          {t.sourceTierId
            ? tp("formStep.theFormWillCopyFrom", { value: t.sourceTierName || "the source tier" })
            : tp("formStep.formsAreAttachedToSaved")}
        </p>
      </div>
    );
  }

  if (loadError) {
    return <p className="text-[12px] text-red-600">{loadError}</p>;
  }

  // ─── Sub-views ────────────────────────────────────────────────────

  if (view.kind === "add-field") {
    return (
      <FieldTypePickerFlow
        onPick={commitFieldAdd}
        onBack={() => setView({ kind: "list" })}
      />
    );
  }

  if (view.kind === "edit-field") {
    return (
      <EditFieldFlow
        field={view.field}
        isNew={view.isNew}
        onSave={(next) => commitFieldSave(next, view.isNew)}
        onDelete={() => commitFieldDelete(view.field.id)}
        onBack={() => setView({ kind: "list" })}
      />
    );
  }

  if (view.kind === "edit-page-break") {
    return (
      <EditPageBreakFlow
        initialLabel={view.sep?.label ?? ""}
        isEdit={!!view.sep}
        onSave={(label) => commitSeparatorSave(label, view.sep)}
        onDelete={() => view.sep && commitSeparatorDelete(view.sep.id)}
        onBack={() => setView({ kind: "list" })}
      />
    );
  }

  // ─── Default list view ────────────────────────────────────────────

  return (
    <div>
      {/* Primary actions (Add question / Page break / Use default) live
          in the modal footer — portaled into the shared footer slot so
          the body stays button-free. Only rendered for the list view
          (the sub-flow early-returns above never reach here). */}
      {footerSlot && createPortal(
        items.length === 0 ? (
          <>
            <button
              type="button"
              onClick={seedDefault}
              className="px-3 py-2 text-[13px] font-medium text-zinc-700 bg-white border border-zinc-200 rounded-lg hover:bg-zinc-50 cursor-pointer"
            >
              {tp("formStep.useDefault")}
            </button>
            <button
              type="button"
              onClick={() => setView({ kind: "add-field" })}
              className="px-3 py-2 text-[13px] font-medium text-zinc-700 bg-white border border-zinc-200 rounded-lg hover:bg-zinc-50 cursor-pointer"
            >
              {tp("common.addQuestion")}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setView({ kind: "edit-page-break" })}
              className="px-3 py-2 text-[13px] font-medium text-zinc-700 bg-white border border-zinc-200 rounded-lg hover:bg-zinc-50 cursor-pointer"
            >
              {tp("formStep.pageBreak")}
            </button>
            <button
              type="button"
              onClick={() => setView({ kind: "add-field" })}
              className="px-3 py-2 text-[13px] font-medium text-zinc-700 bg-white border border-zinc-200 rounded-lg hover:bg-zinc-50 cursor-pointer"
            >
              {tp("formStep.question")}
            </button>
          </>
        ),
        footerSlot,
      )}

      <div className="flex items-center mb-3">
        <p className="text-[12px] text-zinc-500">
          {fieldsFlat.length === 0
            ? tp("formStep.noQuestionsYet")
            : `${fieldsFlat.length} question${fieldsFlat.length === 1 ? "" : "s"}.`}
          {saving && <span className="ml-2 text-zinc-400">{tp("common.saving")}</span>}
        </p>
      </div>

      {fieldsFlat.length > 0 && !hasEmail && (
        <div className="mb-3 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-800">
          {tp("formStep.noEmailFieldApplicantsCan")}
        </div>
      )}

      {items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-zinc-300 bg-white px-4 py-8 text-center">
          <p className="text-[13px] font-medium text-zinc-700 mb-1">{tp("formStep.noQuestionsYet2")}</p>
          <p className="text-[11px] text-zinc-400">
            {tp("formStep.useTheFooterToStart")}
          </p>
        </div>
      ) : (
        <div className="rounded-lg border border-zinc-200 bg-white overflow-hidden">
          {/* Page 1 label header */}
          <div className="flex items-center gap-3 px-3 py-2 bg-zinc-50 border-b border-zinc-100">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 shrink-0">{tp("formStep.page1")}</span>
            <input
              type="text"
              value={step0Label}
              onChange={(e) => handleStep0LabelChange(e.target.value)}
              placeholder={tp("common.pageTitleOptional")}
              className="flex-1 bg-transparent border-none outline-none text-[12px] font-medium text-zinc-700 placeholder:text-zinc-300"
            />
          </div>

          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
              {items.map((item, i) => {
                if (isSeparator(item)) {
                  return (
                    <SortableSeparatorRow
                      key={item.id}
                      sep={item}
                      stepNumber={(stepAssignment[i] ?? 0) + 1}
                      onEdit={() => setView({ kind: "edit-page-break", sep: item })}
                    />
                  );
                }
                let fieldIndex = 0;
                for (let k = 0; k <= i; k++) {
                  if (!isSeparator(items[k]) && stepAssignment[k] === stepAssignment[i]) {
                    fieldIndex += 1;
                  }
                }
                return (
                  <SortableFieldRow
                    key={item.id}
                    field={item as FormField}
                    index={fieldIndex - 1}
                    onEdit={() =>
                      setView({ kind: "edit-field", field: item as FormField, isNew: false })
                    }
                    onRemove={() => commitFieldDelete(item.id)}
                  />
                );
              })}
            </SortableContext>
          </DndContext>
        </div>
      )}
    </div>
  );
}

// ─── Sortable rows ──────────────────────────────────────────────────

function SortableFieldRow({
  field,
  index,
  onEdit,
  onRemove,
}: {
  field: FormField;
  index: number;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const tp = useProductT("marketplaceUi.productUi");
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: field.id,
  });
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };
  const Icon = FIELD_ICONS[field.type as keyof typeof FIELD_ICONS];
  const meta = fieldTypeMeta(field.type);

  return (
    <div
      ref={setNodeRef}
      style={style}
      onClick={onEdit}
      className="flex items-center gap-3 px-3 py-2.5 border-b border-zinc-100 last:border-none hover:bg-zinc-50 transition-colors cursor-pointer"
    >
      <button
        {...attributes}
        {...listeners}
        onClick={(e) => e.stopPropagation()}
        className="cursor-grab active:cursor-grabbing text-zinc-300 hover:text-zinc-500 shrink-0 touch-none"
        aria-label={tp("common.dragToReorder")}
      >
        <GripVertical className="w-3.5 h-3.5" />
      </button>
      <span className="text-[10px] font-bold text-zinc-300 w-4 text-right">{index + 1}</span>
      <div className="w-7 h-7 rounded-md bg-zinc-100 flex items-center justify-center text-zinc-500 shrink-0">
        {Icon ? <Icon className="w-3.5 h-3.5" /> : <span className="text-[10px]">?</span>}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <p className="text-[12px] font-medium text-zinc-900 truncate">{field.label}</p>
          {field.required && (
            <span className="text-[9px] font-medium text-red-400 bg-red-50 px-1.5 py-0.5 rounded">{tp("common.required")}</span>
          )}
        </div>
        <p className="text-[10px] text-zinc-400 truncate">
          {meta ? tp(`formFieldTypes.${meta.type}.label`) : field.type}
          {field.description ? ` · ${field.description}` : ""}
        </p>
      </div>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onRemove();
        }}
        className="p-1 text-zinc-300 hover:text-red-500 cursor-pointer shrink-0"
        aria-label={tp("formStep.remove", { label: field.label })}
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

function SortableSeparatorRow({
  sep,
  stepNumber,
  onEdit,
}: {
  sep: Separator;
  stepNumber: number;
  onEdit: () => void;
}) {
  const tp = useProductT("marketplaceUi.productUi");
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: sep.id,
  });
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };
  return (
    <div
      ref={setNodeRef}
      style={style}
      onClick={onEdit}
      className="flex items-center gap-3 px-3 py-2 bg-zinc-50 border-b border-zinc-100 last:border-none hover:bg-zinc-100 transition-colors cursor-pointer"
    >
      <button
        {...attributes}
        {...listeners}
        onClick={(e) => e.stopPropagation()}
        className="cursor-grab active:cursor-grabbing text-zinc-300 hover:text-zinc-500 shrink-0 touch-none"
        aria-label={tp("common.dragToReorder")}
      >
        <GripVertical className="w-3.5 h-3.5" />
      </button>
      <span className="text-[9px] font-semibold uppercase tracking-wider text-zinc-400 shrink-0">
        {tp("formStep.pageNumber", { n: stepNumber })}
      </span>
      <span className="flex-1 text-[12px] font-medium text-zinc-700 truncate">
        {sep.label || <span className="text-zinc-300 font-normal">{tp("formStep.untitledPage")}</span>}
      </span>
      <span className="text-[10px] text-zinc-400 shrink-0">{tp("formStep.edit")}</span>
    </div>
  );
}
