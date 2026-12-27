import { Locale } from "@/i18n/messages";
import {
  ChatResponse,
  ChatStreamEvent,
  CreateOrganizationRequest,
  CreateOrganizationResponse,
  Datasource,
  DatasourceFieldMapping,
  DatasourceRun,
  DatasourceTestResult,
  FieldRecord,
  LocationDetail,
  LocationGeoJsonCollection,
  LocationType,
  LocationTypeRecord,
  Material,
  NewUseCase,
  Organization,
  UseCase,
} from "@/types";
import axios from "axios";
import { DeletedLocation, DeletedLocationDetails } from "@/services/location-deletion";
import { FieldUsage, type FieldUsageCounts } from "@/services/field-deletion";
import { z } from "zod";

export const getCollectionSpots = async (): Promise<
  GeoJSON.FeatureCollection<GeoJSON.Geometry>
> => axios.get("/api/collection_spots").then((response) => response.data);

export const getMaterials = (locale?: Locale): Promise<Array<Material>> =>
  axios
    .get("/api/materials", {
      params: locale ? { locale } : undefined,
    })
    .then((response) => response.data);

// Streams a chat answer: onStatus fires when the assistant starts a lookup
// (tool name), onReply with the reply written so far. Resolves with the final
// response; rejects on HTTP errors or an error event, like a failed request.
// Uses fetch because axios cannot read a streamed body in the browser.
export const streamChat = async (
  params: {
    message: string;
    history: { role: "user" | "assistant"; content: string }[];
    imageBase64?: string;
    imageMimeType?: string;
    organizationId?: string;
    useCaseId?: string;
    locale?: Locale;
    currentSelectedCodes?: number[];
    currentSelectedFieldValues?: Record<string, number[]>;
    usageSessionId?: string;
    userLocation?: { lat: number; lng: number };
  },
  {
    onStatus,
    onReply,
  }: { onStatus?: (tool: string) => void; onReply?: (text: string) => void } = {}
): Promise<ChatResponse> => {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(params),
  });
  if (!response.ok || !response.body) {
    throw new Error(`Chat request failed with status ${response.status}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result: ChatResponse | null = null;

  const handleLine = (line: string) => {
    if (!line.trim()) return;
    const event = JSON.parse(line) as ChatStreamEvent;
    if (event.type === "status") onStatus?.(event.tool);
    else if (event.type === "reply") onReply?.(event.text);
    else if (event.type === "done") result = event.response;
    else if (event.type === "error") throw new Error(event.error);
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    lines.forEach(handleLine);
  }
  handleLine(buffer + decoder.decode());

  if (!result) throw new Error("Chat stream ended without a response");
  return result;
};

export const getLocations = (
  organizationId: string,
  useCaseId: string
): Promise<z.infer<typeof LocationGeoJsonCollection>> =>
  axios
    .get(
      `/api/organizations/${organizationId}/use_cases/${useCaseId}/locations`
    )
    .then((response) => response.data);

export const createLocation = (
  organizationId: string,
  useCaseId: string,
  body: {
    name: string;
    longitude: number;
    latitude: number;
    object_id?: string;
    source_geometry?: GeoJSON.Polygon | GeoJSON.MultiPolygon;
    fieldValues?: { fieldId: string; values: string[] }[];
  }
): Promise<any> =>
  axios
    .post(
      `/api/organizations/${organizationId}/use_cases/${useCaseId}/locations`,
      body
    )
    .then((response) => response.data);

export const getLocation = (
  organizationId: string,
  useCaseId: string,
  locationId: string
): Promise<z.infer<typeof LocationDetail>> =>
  axios
    .get(
      `/api/organizations/${organizationId}/use_cases/${useCaseId}/locations/${locationId}`
    )
    .then((response) => response.data);

export const updateLocation = (
  organizationId: string,
  useCaseId: string,
  locationId: string,
  body: {
    name: string;
    longitude: number;
    latitude: number;
    object_id?: string;
    source_geometry?: GeoJSON.Polygon | GeoJSON.MultiPolygon | null;
    fieldValues?: { fieldId: string; values: string[] }[];
  }
): Promise<void> =>
  axios
    .put(
      `/api/organizations/${organizationId}/use_cases/${useCaseId}/locations/${locationId}`,
      body
    )
    .then(() => undefined);

export const deleteLocation = (
  organizationId: string,
  useCaseId: string,
  locationId: string
): Promise<void> =>
  axios
    .delete(
      `/api/organizations/${organizationId}/use_cases/${useCaseId}/locations/${locationId}`
    )
    .then(() => undefined);

export const getDeletedLocations = (
  organizationId: string,
  useCaseId: string
): Promise<z.infer<typeof DeletedLocation>[]> =>
  axios
    .get(`/api/organizations/${organizationId}/use_cases/${useCaseId}/locations/deleted`)
    .then((response) => z.array(DeletedLocation).parse(response.data));

export const getDeletedLocationDetails = (
  organizationId: string,
  useCaseId: string,
  locationId: string
): Promise<z.infer<typeof DeletedLocationDetails>> =>
  axios
    .get(`/api/organizations/${organizationId}/use_cases/${useCaseId}/locations/deleted/${locationId}`)
    .then((response) => DeletedLocationDetails.parse(response.data));

// Return how many locations changed
export const deleteLocations = (
  organizationId: string,
  useCaseId: string,
  ids: string[]
): Promise<number> =>
  axios
    .post(
      `/api/organizations/${organizationId}/use_cases/${useCaseId}/locations/bulk-delete`,
      { ids }
    )
    .then((response) => z.object({ deleted: z.number() }).parse(response.data).deleted);

export const purgeLocations = (
  organizationId: string,
  useCaseId: string,
  ids: string[]
): Promise<number> =>
  axios
    .post(
      `/api/organizations/${organizationId}/use_cases/${useCaseId}/locations/purge`,
      { ids }
    )
    .then((response) => z.object({ purged: z.number() }).parse(response.data).purged);

export const restoreLocations = (
  organizationId: string,
  useCaseId: string,
  ids: string[]
): Promise<number> =>
  axios
    .post(
      `/api/organizations/${organizationId}/use_cases/${useCaseId}/locations/restore`,
      { ids }
    )
    .then((response) => z.object({ restored: z.number() }).parse(response.data).restored);

export const createOrganization = async (
  request: z.infer<typeof CreateOrganizationRequest>
) =>
  axios
    .post("/api/organizations", request)
    .then((response) => CreateOrganizationResponse.parse(response.data));

export const getUseCases = (
  organizationId: string
): Promise<Array<z.infer<typeof UseCase>>> =>
  axios
    .get(`/api/organizations/${organizationId}/use_cases`)
    .then((response) => response.data);

export const getDeletedUseCases = (
  organizationId: string
): Promise<Array<z.infer<typeof UseCase>>> =>
  axios
    .get(`/api/organizations/${organizationId}/use_cases/trash`)
    .then((response) => z.array(UseCase).parse(response.data));

export const getUseCaseById = (
  organizationId: string,
  useCaseId: string
): Promise<z.infer<typeof UseCase>> =>
  axios
    .get(`/api/organizations/${organizationId}/use_cases/${useCaseId}`)
    .then((response) => UseCase.parse(response.data));

export const updateUseCase = (
  organizationId: string,
  useCase: z.infer<typeof UseCase>
): Promise<z.infer<typeof UseCase>> =>
  axios
    .put(
      `/api/organizations/${organizationId}/use_cases/${useCase.id}`,
      useCase
    )
    .then((response) => UseCase.parse(response.data));

export const deleteUseCase = async (
  organizationId: string,
  useCaseId: string
): Promise<void> => {
  await axios.delete(
    `/api/organizations/${organizationId}/use_cases/${useCaseId}`
  );
};

export const restoreUseCase = (
  organizationId: string,
  useCaseId: string
): Promise<z.infer<typeof UseCase>> =>
  axios
    .post(`/api/organizations/${organizationId}/use_cases/${useCaseId}/restore`)
    .then((response) => UseCase.parse(response.data));

export const createUseCase = (
  organizationId: string,
  data: z.infer<typeof NewUseCase>
): Promise<z.infer<typeof UseCase>> =>
  axios
    .post(`/api/organizations/${organizationId}/use_cases`, data)
    .then((response) => UseCase.parse(response.data));

export const getOrganizationById = (
  id: string
): Promise<z.infer<typeof Organization>> =>
  axios
    .get(`/api/organizations/${id}`)
    .then((response) => Organization.parse(response.data));

export const updateOrganization = (
  organization: z.infer<typeof Organization>
): Promise<z.infer<typeof Organization>> =>
  axios
    .put(`/api/organizations/${organization.id}`, organization)
    .then((response) => Organization.parse(response.data));

export const checkOrganizationAccess = (
  organizationId: string
): Promise<{ hasAccess: boolean }> =>
  axios
    .get(`/api/organizations/${organizationId}/access`)
    .then((response) => response.data);

export const getUserOrganizations = (): Promise<
  Array<z.infer<typeof Organization>>
> =>
  axios
    .get("/api/users/me/organizations")
    .then((response) =>
      response.data.map((org: any) => Organization.parse(org))
    );

export type UseCaseTrainingMaterialListItem = {
  id: string;
  filename: string;
  mimeType: string;
  createdAt: string;
};

export const listUseCaseTrainingMaterials = (
  organizationId: string,
  useCaseId: string
): Promise<UseCaseTrainingMaterialListItem[]> =>
  axios
    .get(
      `/api/organizations/${organizationId}/use_cases/${useCaseId}/ai/training-materials`
    )
    .then((response) => response.data);

export const uploadUseCaseTrainingMaterial = async (
  organizationId: string,
  useCaseId: string,
  file: File
): Promise<UseCaseTrainingMaterialListItem> => {
  const formData = new FormData();
  formData.append("file", file);

  return axios
    .post(
      `/api/organizations/${organizationId}/use_cases/${useCaseId}/ai/training-materials`,
      formData
    )
    .then((response) => response.data);
};

export const deleteUseCaseTrainingMaterial = (
  organizationId: string,
  useCaseId: string,
  materialId: string
): Promise<void> =>
  axios
    .delete(
      `/api/organizations/${organizationId}/use_cases/${useCaseId}/ai/training-materials/${materialId}`
    )
    .then(() => undefined);

type FieldBody = {
  name: string;
  field_type: string;
  required: boolean;
  options?: {
    choices?: string[];
    placeholder?: string;
    helpText?: string;
  } | null;
};

export const getLocationTypes = (
  organizationId: string,
  useCaseId: string
): Promise<z.infer<typeof LocationTypeRecord>[]> =>
  axios
    .get(`/api/organizations/${organizationId}/use_cases/${useCaseId}/location-types`)
    .then((response) => z.array(LocationTypeRecord).parse(response.data));

export const getFields = (
  organizationId: string,
  useCaseId: string
): Promise<z.infer<typeof FieldRecord>[]> =>
  axios
    .get(`/api/organizations/${organizationId}/use_cases/${useCaseId}/fields`)
    .then((response) => z.array(FieldRecord).parse(response.data));

export const getField = (
  organizationId: string,
  useCaseId: string,
  fieldId: string
): Promise<z.infer<typeof FieldRecord>> =>
  axios
    .get(
      `/api/organizations/${organizationId}/use_cases/${useCaseId}/fields/${fieldId}`
    )
    .then((response) => FieldRecord.parse(response.data));

export const createField = (
  organizationId: string,
  useCaseId: string,
  data: FieldBody
): Promise<z.infer<typeof FieldRecord>> =>
  axios
    .post(
      `/api/organizations/${organizationId}/use_cases/${useCaseId}/fields`,
      data
    )
    .then((response) => FieldRecord.parse(response.data));

export const getLocationType = (
  organizationId: string,
  useCaseId: string,
  locationTypeId: string
): Promise<z.infer<typeof LocationTypeRecord>> =>
  axios
    .get(
      `/api/organizations/${organizationId}/use_cases/${useCaseId}/location-types/${locationTypeId}`
    )
    .then((response) => LocationTypeRecord.parse(response.data));

export const createLocationType = (
  organizationId: string,
  useCaseId: string,
  data: z.infer<typeof LocationType>
): Promise<z.infer<typeof LocationTypeRecord>> =>
  axios
    .post(
      `/api/organizations/${organizationId}/use_cases/${useCaseId}/location-types`,
      data
    )
    .then((response) => LocationTypeRecord.parse(response.data));

export const updateLocationType = (
  organizationId: string,
  useCaseId: string,
  locationTypeId: string,
  data: z.infer<typeof LocationType>,
  // Saved fields removed in the form: the server deletes them with their
  // values and mappings, and refuses to drop a field in use that isn't named
  deletedFieldIds: string[] = []
): Promise<z.infer<typeof LocationTypeRecord>> =>
  axios
    .put(
      `/api/organizations/${organizationId}/use_cases/${useCaseId}/location-types/${locationTypeId}`,
      { ...data, deleted_field_ids: deletedFieldIds }
    )
    .then((response) => LocationTypeRecord.parse(response.data));

export const deleteLocationType = (
  organizationId: string,
  useCaseId: string,
  locationTypeId: string
): Promise<void> =>
  axios
    .delete(`/api/organizations/${organizationId}/use_cases/${useCaseId}/location-types/${locationTypeId}`)
    .then(() => undefined);

export const updateField = (
  organizationId: string,
  useCaseId: string,
  fieldId: string,
  data: FieldBody
): Promise<z.infer<typeof FieldRecord>> =>
  axios
    .put(
      `/api/organizations/${organizationId}/use_cases/${useCaseId}/fields/${fieldId}`,
      data
    )
    .then((response) => FieldRecord.parse(response.data));

// What deleting the field would remove
export const getFieldUsage = (
  organizationId: string,
  useCaseId: string,
  fieldId: string
): Promise<FieldUsageCounts> =>
  axios
    .get(`/api/organizations/${organizationId}/use_cases/${useCaseId}/fields/${fieldId}/usage`)
    .then((response) => FieldUsage.parse(response.data));

// Without force a field in use is refused with 409 FIELD_IN_USE
export const deleteField = (
  organizationId: string,
  useCaseId: string,
  fieldId: string,
  { force = false }: { force?: boolean } = {}
): Promise<void> =>
  axios
    .delete(
      `/api/organizations/${organizationId}/use_cases/${useCaseId}/fields/${fieldId}`,
      { params: force ? { force: "true" } : undefined }
    )
    .then(() => undefined);

export const reorderFields = (
  organizationId: string,
  useCaseId: string,
  order: { id: string; order: number }[]
): Promise<void> =>
  axios
    .patch(
      `/api/organizations/${organizationId}/use_cases/${useCaseId}/fields/reorder`,
      order
    )
    .then(() => undefined);

// ---------- Datasources ----------

type DatasourceBody = {
  name: string;
  url: string;
  status: "draft" | "active" | "disabled";
  source_format: "json" | "geojson" | "wfs";
  auth_type: "none" | "api_key" | "basic" | "query_param";
  auth_header?: string | null;
  auth_credential?: string | null;
  data_path?: string | null;
  name_source_field?: string | null;
  external_id_source_field?: string | null;
  coordinate_type: "latlon" | "geojson";
  source_crs?: string | null;
  import_point_geometries: boolean;
  import_non_point_geometries: boolean;
  generate_point_from_non_point_geometries: boolean;
  lat_source_field?: string | null;
  lon_source_field?: string | null;
  geometry_source_field?: string | null;
  schedule?: string | null;
  object_id?: string | null;
};

const base = (orgId: string, ucId: string) =>
  `/api/organizations/${orgId}/use_cases/${ucId}/datasources`;

export const getDatasources = (
  organizationId: string,
  useCaseId: string
): Promise<Datasource[]> =>
  axios
    .get(base(organizationId, useCaseId))
    .then((r) => z.array(Datasource).parse(r.data));

export const getDatasource = (
  organizationId: string,
  useCaseId: string,
  datasourceId: string
): Promise<Datasource> =>
  axios
    .get(`${base(organizationId, useCaseId)}/${datasourceId}`)
    .then((r) => Datasource.parse(r.data));

export const createDatasource = (
  organizationId: string,
  useCaseId: string,
  data: DatasourceBody
): Promise<Datasource> =>
  axios
    .post(base(organizationId, useCaseId), data)
    .then((r) => Datasource.parse(r.data));

export const updateDatasource = (
  organizationId: string,
  useCaseId: string,
  datasourceId: string,
  data: DatasourceBody
): Promise<Datasource> =>
  axios
    .put(`${base(organizationId, useCaseId)}/${datasourceId}`, data)
    .then((r) => Datasource.parse(r.data));

export const deleteDatasource = (
  organizationId: string,
  useCaseId: string,
  datasourceId: string
): Promise<void> =>
  axios
    .delete(`${base(organizationId, useCaseId)}/${datasourceId}`)
    .then(() => undefined);

export const testDatasource = (
  organizationId: string,
  useCaseId: string,
  datasourceId: string,
  config: {
    url: string;
    source_format: "json" | "geojson" | "wfs";
    auth_type: "none" | "api_key" | "basic" | "query_param";
    auth_header?: string | null;
    auth_credential?: string | null;
    data_path?: string | null;
  }
): Promise<DatasourceTestResult> =>
  axios
    .post(`${base(organizationId, useCaseId)}/${datasourceId}/test`, config)
    .then((r) => DatasourceTestResult.parse(r.data));

export const getDatasourceMappings = (
  organizationId: string,
  useCaseId: string,
  datasourceId: string
): Promise<DatasourceFieldMapping[]> =>
  axios
    .get(`${base(organizationId, useCaseId)}/${datasourceId}/mappings`)
    .then((r) => z.array(DatasourceFieldMapping).parse(r.data));

export const saveDatasourceMappings = (
  organizationId: string,
  useCaseId: string,
  datasourceId: string,
  mappings: { source_field: string; field_id: string }[]
): Promise<DatasourceFieldMapping[]> =>
  axios
    .post(`${base(organizationId, useCaseId)}/${datasourceId}/mappings`, {
      mappings,
    })
    .then((r) => z.array(DatasourceFieldMapping).parse(r.data));

export const runDatasource = (
  organizationId: string,
  useCaseId: string,
  datasourceId: string
): Promise<DatasourceRun> =>
  axios
    .post(`${base(organizationId, useCaseId)}/${datasourceId}/run`)
    .then((r) => DatasourceRun.parse(r.data));

export const getDatasourceRuns = (
  organizationId: string,
  useCaseId: string,
  datasourceId: string
): Promise<DatasourceRun[]> =>
  axios
    .get(`${base(organizationId, useCaseId)}/${datasourceId}/runs`)
    .then((r) => z.array(DatasourceRun).parse(r.data));
