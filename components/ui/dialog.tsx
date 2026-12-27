"use client";

import { t } from "@/lib/i18n";
import { Button } from "./button";
import { Modal, type ModalProps } from "./modal";

export type DialogProps = ModalProps;

/** A small window in the middle of the screen, for a question or a short message. */
export function Dialog(props: DialogProps) {
  return <Modal variant="dialog" {...props} />;
}

export interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  /** The question, for example "Arhivirati posao JOB-0012?" */
  title: string;
  /** What will happen, in one plain sentence. */
  description?: string;
  /** Names the action itself ("Arhiviraj posao"), never a bare "Da" or "U redu". */
  confirmLabel: string;
  cancelLabel?: string;
  /** Use "danger" when the action removes or cancels something. */
  tone?: "primary" | "danger";
  /** While true the dialog cannot be closed and the confirm button shows a spinner. */
  loading?: boolean;
}

/**
 * Asks before an action that is hard to undo (BUILD_PHASES 3.4).
 * Ordinary actions must not ask for confirmation.
 */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel,
  cancelLabel,
  tone = "primary",
  loading = false,
}: ConfirmDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      dismissible={!loading}
      footer={
        <>
          <Button variant={tone} onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            {cancelLabel ?? t("common.cancel")}
          </Button>
        </>
      }
    />
  );
}
