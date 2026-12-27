"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useMessages } from "@/i18n/locale-provider";
import { getFieldUsage } from "@/services/api";
import { isFieldInUse } from "@/services/field-deletion";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";

type FieldDeleteDialogProps = {
  organizationId: string;
  useCaseId: string;
  // The field to delete; null closes the dialog. A field without an id
  // hasn't been saved and has nothing to lose.
  field: { id?: string | null; name: string } | null;
  // Show that a saved field is deleted only when the form is saved
  deferred?: boolean;
  isPending?: boolean;
  onConfirm: () => void;
  onClose: () => void;
};

// Asks before deleting a field and tells what goes with it
export function FieldDeleteDialog({
  organizationId,
  useCaseId,
  field,
  deferred = false,
  isPending = false,
  onConfirm,
  onClose,
}: FieldDeleteDialogProps) {
  const messages = useMessages().adminFieldsPage;
  const fieldId = field?.id ?? null;

  const usageQuery = useQuery({
    queryKey: ["fieldUsage", organizationId, useCaseId, fieldId],
    queryFn: () => getFieldUsage(organizationId, useCaseId, fieldId!),
    enabled: fieldId !== null,
    // Always count afresh: values change while the dialog is closed
    gcTime: 0,
    staleTime: 0,
  });

  const usage = fieldId === null ? null : usageQuery.data;
  const checking = fieldId !== null && usageQuery.isPending;
  const failed = fieldId !== null && usageQuery.isError;
  const inUse = usage ? isFieldInUse(usage) : false;

  const usageLines = usage
    ? [
        usage.location_count > 0 &&
          messages.deleteUsageLocations.replace("{count}", String(usage.location_count)),
        usage.deleted_location_count > 0 &&
          messages.deleteUsageDeletedLocations.replace(
            "{count}",
            String(usage.deleted_location_count)
          ),
        usage.datasource_count > 0 &&
          messages.deleteUsageDatasources.replace("{count}", String(usage.datasource_count)),
      ].filter((line): line is string => Boolean(line))
    : [];

  return (
    <Dialog
      open={field !== null}
      onOpenChange={(open) => {
        if (!open && !isPending) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {field && messages.deleteDialogTitle.replace("{name}", field.name)}
          </DialogTitle>
          <DialogDescription asChild>
            <div className="space-y-2">
              {checking && (
                <p className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {messages.deleteCheckingUsage}
                </p>
              )}
              {failed && <p className="text-destructive">{messages.deleteUsageFailed}</p>}
              {!checking && !failed && !inUse && <p>{messages.deleteUnused}</p>}
              {inUse && (
                <>
                  <p>{messages.deleteInUseIntro}</p>
                  <ul className="list-disc pl-5 text-foreground">
                    {usageLines.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </>
              )}
              {deferred && fieldId !== null && <p>{messages.deleteOnSaveNote}</p>}
            </div>
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="outline" disabled={isPending}>
              {messages.deleteCancel}
            </Button>
          </DialogClose>
          <Button
            type="button"
            variant="destructive"
            disabled={checking || failed || isPending}
            isLoading={isPending}
            onClick={onConfirm}
          >
            {messages.deleteConfirmButton}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
