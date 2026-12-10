"use client";

import { useState } from "react";
import { ActionDialog, DialogButtons, DialogButton } from "./ActionDialog";

import { useProductT } from "../i18n/productCopy";
interface Props {
  productName: string;
  onDelete: () => Promise<void>;
  onClose: () => void;
  /** A course's window asks "Delete course?", not "Delete product?". */
  isCourse?: boolean;
}

export function DeleteModal({ productName, onDelete, onClose, isCourse = false }: Props) {
  const tp = useProductT("marketplaceUi.productUi");
  const [deleting, setDeleting] = useState(false);

  async function handleDelete() {
    setDeleting(true);
    try {
      await onDelete();
      onClose();
    } catch { /* parent owns the toast; modal stays open on error */ }
    finally {
      setDeleting(false);
    }
  }

  /* The event manage page's window (ActionDialog), in Delete's colour; same words as before. */
  return (
    <ActionDialog
      tone="delete"
      title={tp(isCourse ? "deleteModal.deleteCourse" : "deleteModal.deleteProduct")}
      subtitle={tp("deleteModal.permanentlyDelete", { name: productName })}
      onClose={onClose}
      footer={
        <DialogButtons>
          <DialogButton onClick={onClose} disabled={deleting}>{tp("common.cancel")}</DialogButton>
          <DialogButton variant="danger" onClick={handleDelete} disabled={deleting}>
            {deleting ? tp("common.deleting") : tp("common.delete")}
          </DialogButton>
        </DialogButtons>
      }
    />
  );
}
