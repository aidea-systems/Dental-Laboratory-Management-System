"use client";

import { Modal, type ModalProps } from "./modal";

export type BottomSheetProps = ModalProps;

/**
 * A panel that slides up from the bottom of a phone screen, within reach of the thumb.
 * Use it for short forms and choices on employee screens. On a wide screen it becomes a
 * centred dialog.
 */
export function BottomSheet(props: BottomSheetProps) {
  return <Modal variant="sheet" {...props} />;
}
