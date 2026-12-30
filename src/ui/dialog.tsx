"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "./utils";

import { getProductT } from "../i18n/productCopy";
import { useV2Window, useScrollLock } from "@cobuntu/management-ui-shared";
const Dialog = DialogPrimitive.Root;
const DialogTrigger = DialogPrimitive.Trigger;
const DialogPortal = DialogPrimitive.Portal;
const DialogClose = DialogPrimitive.Close;

const DialogOverlay = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay data-window-dim=""
    ref={ref}
    className={cn("fixed inset-0 z-[130] bg-black/50 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0", className)}
    {...props}
  />
));
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

/**
 * T-450: holds the shared page lock while it is mounted. It sits INSIDE
 * Radix's Content, which mounts only while the dialog is open; DialogContent
 * itself renders even when closed, so a lock there would pin the page under
 * every closed dialog. Radix's own lock does not hold on iOS; the shared one
 * pins the body.
 */
function PageScrollLock() {
  useScrollLock(true);
  return null;
}

const DialogContent = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & { hideClose?: boolean }
>(({ className, children, hideClose, style, ...props }, ref) => {
  // Inside a v2 create wizard every window takes the playful look.
  const v2 = useV2Window();
  return (
  <DialogPortal>
    <DialogOverlay />
    <DialogPrimitive.Content
      data-window=""
      ref={ref}
      className={cn(
        "fixed left-[50%] top-[50%] z-[130] grid w-full max-w-lg translate-x-[-50%] translate-y-[-50%] gap-4 border p-6 shadow-lg rounded-xl",
        v2 && "cw2-window",
        className
      )}
      // Theme-aware: community-app sets --bg-color/--text-color per community; the
      // admin (which doesn't) falls back to the original white/zinc light look.
      style={{
        background: "var(--bg-color, #ffffff)",
        color: "var(--text-color, #18181b)",
        borderColor: "color-mix(in srgb, var(--text-color, #18181b) 12%, transparent)",
        ...style,
      }}
      {...props}
    >
      <PageScrollLock />
      {children}
      {/* Top-right close X — omitted when hideClose, for modals that carry
          their own bottom actions (house style: no top-right X). */}
      {!hideClose && (
        <DialogPrimitive.Close className="absolute right-4 top-4 rounded-sm opacity-70 transition-opacity hover:opacity-100 cursor-pointer">
          <X className="h-4 w-4" />
          <span className="sr-only">{getProductT("marketplaceUi.productUi")("common.close")}</span>
        </DialogPrimitive.Close>
      )}
    </DialogPrimitive.Content>
  </DialogPortal>
  );
});
DialogContent.displayName = DialogPrimitive.Content.displayName;

const DialogHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex flex-col space-y-1.5 text-center sm:text-left", className)} {...props} />
);
DialogHeader.displayName = "DialogHeader";

const DialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2", className)} {...props} />
);
DialogFooter.displayName = "DialogFooter";

const DialogTitle = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title ref={ref} className={cn("text-lg font-semibold text-zinc-900", className)} {...props} />
));
DialogTitle.displayName = DialogPrimitive.Title.displayName;

const DialogDescription = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description ref={ref} className={cn("text-sm text-zinc-500", className)} {...props} />
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;

export { Dialog, DialogPortal, DialogOverlay, DialogClose, DialogTrigger, DialogContent, DialogHeader, DialogFooter, DialogTitle, DialogDescription };
