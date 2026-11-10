"use client";

import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CLIENT_STATUS_LABELS, type SerializedClient } from "./types";

interface DeleteClientDialogProps {
  clientToDelete: SerializedClient | null;
  isDeleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function DeleteClientDialog({
  clientToDelete,
  isDeleting,
  onCancel,
  onConfirm,
}: DeleteClientDialogProps) {
  return (
    <Dialog
      open={clientToDelete !== null}
      onOpenChange={(open) => {
        if (!open && !isDeleting) {
          onCancel();
        }
      }}
    >
      <DialogContent className="sm:max-w-md bg-white">
        <DialogHeader>
          <DialogTitle className="text-base font-bold text-zinc-950 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-red-600" />
            Delete Client Confirmation
          </DialogTitle>
          <DialogDescription className="text-xs text-zinc-500 pt-1">
            Are you sure you want to delete this client? This action is permanent and cannot be
            undone.
          </DialogDescription>
        </DialogHeader>

        {clientToDelete && (
          <div className="my-2 rounded-lg border border-red-100 bg-red-50/60 p-3.5 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-zinc-950">
                {clientToDelete.customer.name || "Anonymous Prospect"}
              </span>
              <span className="font-mono text-zinc-700 font-medium">
                {clientToDelete.customer.phoneE164}
              </span>
            </div>
            <div className="text-[11px] text-zinc-500 flex items-center gap-2">
              <span>
                Status: <strong>{CLIENT_STATUS_LABELS[clientToDelete.status]}</strong>
              </span>
              <span>•</span>
              <span>
                Priority: <strong>{clientToDelete.effectivePriority}</strong>
              </span>
              {clientToDelete.answers.length > 0 && (
                <>
                  <span>•</span>
                  <span>{clientToDelete.answers.length} answer(s)</span>
                </>
              )}
            </div>
          </div>
        )}

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isDeleting}
            onClick={onCancel}
            className="text-xs border-zinc-200 cursor-pointer"
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            disabled={isDeleting}
            onClick={onConfirm}
            className="bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
          >
            {isDeleting ? "Deleting..." : "Permanently Delete"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
