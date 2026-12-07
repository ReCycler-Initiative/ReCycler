"use client";

import { getCategoryIcon } from "@/components/category-icon";
import { MarkdownContent } from "@/components/markdown-block";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

export type ChoiceInfo = { choice: string; text: string; iconId?: string };

export const ChoiceInfoDialog = ({
  info,
  onClose,
}: {
  info: ChoiceInfo | null | undefined;
  onClose: () => void;
}) => {
  const icon = getCategoryIcon(info?.iconId);

  return (
    <Dialog open={!!info} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-3xl px-0">
        <DialogTitle className="px-4 lg:px-6">
          {info?.choice}
        </DialogTitle>
        <div className="max-h-[80vh] overflow-y-auto px-4 lg:px-6">
          {icon && <div className="mb-6">{icon}</div>}
          <MarkdownContent content={info?.text ?? ""} />
        </div>
      </DialogContent>
    </Dialog>
  );
};
