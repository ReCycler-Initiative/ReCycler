"use client";

import { EditorTemplate, useEditor } from "@/components/editor-template";
import { useMessages } from "@/i18n/locale-provider";
import { LocationTypeRecord } from "@/types";
import { useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { useParams } from "next/navigation";
import z from "zod";
import { LocationTypeFormValues, toApiData } from "./location-type-form";

type LocationTypeEditorProps = {
  children?: React.ReactNode;
  defaultValues: LocationTypeFormValues;
  mutation: (
    organizationId: string,
    useCaseId: string,
    data: LocationTypeFormValues,
    deletedFieldIds: string[]
  ) => Promise<z.infer<typeof LocationTypeRecord>>;
  onSuccess?: (organizationId: string, useCaseId: string) => void;
};

export default function LocationTypeEditor({
  children,
  defaultValues,
  mutation,
  onSuccess,
}: LocationTypeEditorProps) {
  const { id: organizationId, useCaseId } = useParams<{
    id: string;
    useCaseId: string;
  }>();
  const queryClient = useQueryClient();
  const messages = useMessages();

  const editor = useEditor<LocationTypeFormValues, LocationTypeFormValues>({
    defaultValues,
    queryKey: [],
    mutationFn: async (formValues) => {
      // Saved fields that were in the form when it was loaded or last saved
      // and are gone now: the user confirmed each one in the delete dialog
      const fieldIds = (fields: unknown[] | undefined) =>
        (fields ?? []).flatMap((field) =>
          field && typeof field === "object" && "id" in field && typeof field.id === "string"
            ? [field.id]
            : []
        );
      const keptFieldIds = new Set(fieldIds(formValues.fields));
      const deletedFieldIds = fieldIds(editor.form.formState.defaultValues?.fields).filter(
        (id) => !keptFieldIds.has(id)
      );
      const data = await mutation(
        organizationId,
        useCaseId,
        toApiData(formValues),
        deletedFieldIds
      );
      editor.form.reset(data);
      return formValues;
    },
    toApiData: (v) => v,
    // A removed field still has values: the server keeps it
    errorMessage: (error) =>
      isAxiosError(error) && error.response?.data?.code === "FIELD_IN_USE"
        ? messages.adminFieldsPage.saveFieldsInUse
        : undefined,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["locationTypes", organizationId, useCaseId],
      });
      // Field order and definitions are cached for the location editor
      queryClient.invalidateQueries({
        queryKey: ["fields", organizationId, useCaseId],
      });
      onSuccess?.(organizationId, useCaseId);
    },
  });

  return <EditorTemplate {...editor}>{children}</EditorTemplate>;
}
