import {
  isSupportedSourceCrsValue,
  normalizeSourceCrsValue,
} from "@/lib/datasource";
import { z } from "zod";

export type CollectionSpot = {
  id: number;
  name: string;
  address: string;
  additional_details?: string;
  description_en?: string;
  description_fi?: string;
  opening_hours_en?: string;
  opening_hours_fi: string;
  postal_code: string;
  post_office: string;
  materials: string;
};

export type Material = {
  code: number;
  name: string;
};

export const LocalizedText = z.object({
  fi: z.string(),
  en: z.string(),
});

export type Modify<T, R> = Omit<T, keyof R> & R;

// A location the chat found for the user (by name/address or as the nearest).
export type ChatLocation = {
  id: string;
  name: string;
  address: string | null;
  typeName: string | null;
  lng: number;
  lat: number;
  distanceMeters?: number;
  // Same properties the map gives a feature (fields, opening hours…), for
  // showing the location's details.
  properties?: Record<string, unknown>;
};

export type ChatResponse = {
  reply: string;
  suggestedCodes: number[];
  suggestedFieldValues: Record<string, number[]>;
  preparationTips: { materialName: string; tip: string }[];
  locations: ChatLocation[];
  // The user asked for the nearest locations but their position is unknown.
  needsUserLocation: boolean;
};

// /api/chat streams these as newline-delimited JSON. "reply" carries the
// whole reply written so far; "done" carries the final, validated response.
export type ChatStreamEvent =
  | { type: "status"; tool: string }
  | { type: "reply"; text: string }
  | { type: "done"; response: ChatResponse }
  | { type: "error"; error: string };

export const FieldType = z.union([
  z.literal("multi_select"),
  z.literal("text_input"),
  z.literal("address"),
  z.literal("opening_hours"),
]);

export const FieldValue = z.array(z.string());

export const FieldOptions = z.object({
  choices: z.array(z.string()).optional(),
  choiceColors: z.record(z.string(), z.string()).optional(),
  choiceInfo: z.record(z.string(), z.string()).optional(),
  choiceIcons: z.record(z.string(), z.string()).optional(),
  placeholder: z.string().optional(),
  helpText: z.string().optional(),
});

export const Field = z.object({
  field_type: FieldType,
  name: z.string(),
  order: z.number().nullable(),
  options: FieldOptions.nullable().optional(),
  required: z.boolean().optional(),
});

export const FieldRecord = Field.extend({
  id: z.string().uuid(),
  use_case_id: z.string().uuid(),
  object_id: z.string().uuid().nullable().optional(),
});

export const LocationType = z.object({
  name: z.string(),
  fields: z.array(Field),
});

export const LocationTypeRecord = LocationType.extend({
  id: z.string().uuid(),
  fields: z.array(z.union([Field, FieldRecord])),
  use_case_id: z.string().uuid(),
  location_count: z.coerce.number().int().optional(),
});

export const Point = z.object({
  type: z.literal("Point"),
  coordinates: z.tuple([z.number(), z.number()]),
});

export const Geometry = z
  .object({
    type: z.string(),
  })
  .passthrough();

export const DbLocation = z.object({
  field_id: z.string().uuid().nullable(),
  field_name: z.string().nullable(),
  field_order: z.number().nullable(),
  field_type: FieldType.nullable(),
  field_values: FieldValue.nullable(),
  location_geom: Point,
  location_source_geom: Geometry.nullable().optional(),
  location_id: z.string().uuid(),
  location_name: z.string(),
  object_id: z.string().uuid().nullable().optional(),
  object_name: z.string().nullable().optional(),
});

export const LocationProperties = z.object({
  datasource_name: z.string().optional(),
  id: z.string().uuid(),
  name: z.string(),
  object_id: z.string().uuid().optional(),
  object_name: z.string().optional(),
  fields: z.array(
    Field.extend({
      id: z.string().uuid(),
      value: FieldValue,
    })
  ),
  source_type: z.enum(["manual", "datasource"]).optional(),
  source_geometry: Geometry.optional(),
});

export const LocationGeoJson = z.object({
  type: z.literal("Feature"),
  geometry: Point,
  properties: LocationProperties,
});

export const LocationGeoJsonCollection = z.object({
  type: z.literal("FeatureCollection"),
  features: z.array(LocationGeoJson),
});

export const LocationDetailField = z.object({
  id: z.string().uuid(),
  name: z.string(),
  field_type: FieldType,
  options: FieldOptions.nullable().optional(),
  required: z.boolean().optional(),
  order: z.number().nullable(),
  value: FieldValue,
});

export const LocationDetail = z.object({
  type: z.literal("Feature"),
  geometry: Point,
  properties: z.object({
    datasource_name: z.string().optional(),
    id: z.string().uuid(),
    name: z.string(),
    object_id: z.string().uuid().optional(),
    object_name: z.string().optional(),
    fields: z.array(LocationDetailField),
    source_type: z.enum(["manual", "datasource"]).optional(),
    source_geometry: Geometry.optional(),
  }),
});

export const NewOrganization = z.object({
  name: z.string(),
});

export const NewUseCase = z.object({
  description: z.string().max(2000),
  logo_url: z.string().max(1400000).nullable().optional(),
  map_settings: z
    .object({
      marker_icon_url: z.string().max(1400000).optional(),
      initial_center: z.tuple([
        z.coerce.number().min(-180).max(180),
        z.coerce.number().min(-90).max(90),
      ]),
      initial_zoom: z.coerce.number().min(0).max(22),
      max_bounds: z
        .tuple([
          z.tuple([
            z.coerce.number().min(-180).max(180),
            z.coerce.number().min(-90).max(90),
          ]),
          z.tuple([
            z.coerce.number().min(-180).max(180),
            z.coerce.number().min(-90).max(90),
          ]),
        ])
        .refine(
          ([[swLng, swLat], [neLng, neLat]]) => swLng <= neLng && swLat <= neLat,
          "Invalid max bounds. Southwest must be less than or equal to northeast."
        ),
      geocoder_bbox: z
        .tuple([
          z.coerce.number().min(-180).max(180),
          z.coerce.number().min(-90).max(90),
          z.coerce.number().min(-180).max(180),
          z.coerce.number().min(-90).max(90),
        ])
        .refine(
          ([minLng, minLat, maxLng, maxLat]) =>
            minLng <= maxLng && minLat <= maxLat,
          "Invalid geocoder bbox. Minimum values must be less than or equal to maximum values."
        ),
      enable_geolocation: z.coerce.boolean().default(true),
      enable_satellite_toggle: z.coerce.boolean().default(true),
      enable_navigation_controls: z.coerce.boolean().default(true),
      enable_fullscreen_control: z.coerce.boolean().default(true),
      enable_search: z.coerce.boolean().default(true),
      onboarding: z
        .object({
          enabled: z.coerce.boolean().default(true),
          steps: z
            .object({
              search: z.coerce.boolean().default(true),
              location: z.coerce.boolean().default(true),
              map_style: z.coerce.boolean().default(true),
              filter: z.coerce.boolean().default(true),
              complete: z.coerce.boolean().default(true),
            })
            .default({
              search: true,
              location: true,
              map_style: true,
              filter: true,
              complete: true,
            }),
          content: z
            .object({
              search: z
                .object({
                  title: z.string().optional(),
                  body: z.string().optional(),
                  tip: z.string().optional(),
                })
                .default({}),
              location: z
                .object({
                  title: z.string().optional(),
                  body: z.string().optional(),
                  tip: z.string().optional(),
                })
                .default({}),
              map_style: z
                .object({
                  title: z.string().optional(),
                  body: z.string().optional(),
                  tip: z.string().optional(),
                })
                .default({}),
              filter: z
                .object({
                  title: z.string().optional(),
                  body: z.string().optional(),
                  tip: z.string().optional(),
                })
                .default({}),
              complete: z
                .object({
                  title: z.string().optional(),
                  ctaLabel: z.string().optional(),
                })
                .default({}),
            })
            .default({
              search: {},
              location: {},
              map_style: {},
              filter: {},
              complete: {},
            }),
        })
        .default({
          enabled: true,
          steps: {
            search: true,
            location: true,
            map_style: true,
            filter: true,
            complete: true,
          },
          content: {
            search: {},
            location: {},
            map_style: {},
            filter: {},
            complete: {},
          },
        }),
    })
    .nullable()
    .optional(),
  name: z.string().max(255),
});

export type UseCaseMapSettings = NonNullable<z.infer<typeof NewUseCase>["map_settings"]>;

export const UseCase = NewUseCase.merge(
  z.object({
    id: z.string().uuid(),
    logo_url: z.string().max(1400000).nullable().optional(),
    deleted_at: z.coerce.date().nullable().optional(),
    created_at: z.coerce.date().optional(),
    content: z.object({
      intro: z.object({
        title: LocalizedText,
        cta: LocalizedText,
        skip: LocalizedText,
        text: LocalizedText,
      }),
      filters: z.object({
        title: LocalizedText,
        cta: LocalizedText,
        text: LocalizedText,
        tab_ai: LocalizedText,
        tab_manual: LocalizedText,
      }),
    }),
    updated_at: z.coerce.date().optional(),
  })
);

export const CreateOrganizationRequest = z.object({
  organization: NewOrganization,
  useCase: NewUseCase,
});

export const Organization = NewOrganization.merge(
  z.object({
    auth0_id: z.string(),
    id: z.string().uuid(),
  })
);

export const CreateOrganizationResponse = z.object({
  organization: Organization,
  useCase: UseCase,
});

export const DatasourceStatus = z.enum(["draft", "active", "disabled"]);
export const DatasourceSourceFormat = z.enum(["json", "geojson", "wfs"]);
export const DatasourceAuthType = z.enum([
  "none",
  "api_key",
  "basic",
  "query_param",
]);
export const DatasourceCoordinateType = z.enum(["latlon", "geojson"]);
export const DatasourceSourceCrs = z
  .string()
  .trim()
  .refine(
    (value) => isSupportedSourceCrsValue(value),
    "Invalid source CRS. Use an EPSG code such as 4326 or EPSG:3067."
  )
  .transform((value) => normalizeSourceCrsValue(value));

export const Datasource = z.object({
  id: z.string().uuid(),
  name: z.string(),
  url: z.string(),
  use_case_id: z.string().uuid(),
  status: DatasourceStatus.default("draft"),
  source_format: DatasourceSourceFormat.default("json"),
  auth_type: DatasourceAuthType.default("none"),
  auth_header: z.string().nullable().optional(),
  /** Never returned from the API — only auth_credentials_configured + auth_credentials_last4 */
  auth_credentials_configured: z.boolean().optional(),
  auth_credentials_last4: z.string().nullable().optional(),
  data_path: z.string().nullable().optional(),
  name_source_field: z.string().nullable().optional(),
  external_id_source_field: z.string().nullable().optional(),
  coordinate_type: DatasourceCoordinateType.default("latlon"),
  source_crs: DatasourceSourceCrs.default("4326"),
  import_point_geometries: z.boolean().default(true),
  import_non_point_geometries: z.boolean().default(true),
  generate_point_from_non_point_geometries: z.boolean().default(true),
  lat_source_field: z.string().nullable().optional(),
  lon_source_field: z.string().nullable().optional(),
  geometry_source_field: z.string().nullable().optional(),
  schedule: z.string().nullable().optional(),
  object_id: z.string().uuid().nullable().optional(),
  created_at: z.coerce.date().optional(),
  updated_at: z.coerce.date().optional(),
});

export type Datasource = z.infer<typeof Datasource>;

export const DatasourceFieldMapping = z.object({
  id: z.string().uuid(),
  datasource_id: z.string().uuid(),
  source_field: z.string(),
  field_id: z.string().uuid(),
  created_at: z.coerce.date().optional(),
});

export type DatasourceFieldMapping = z.infer<typeof DatasourceFieldMapping>;

export const DatasourceRunStatus = z.enum(["running", "completed", "failed"]);

export const DatasourceRun = z.object({
  id: z.string().uuid(),
  datasource_id: z.string().uuid(),
  status: DatasourceRunStatus,
  started_at: z.coerce.date(),
  finished_at: z.coerce.date().nullable().optional(),
  rows_synced: z.number().nullable().optional(),
  rows_deleted: z.number().nullable().optional(),
  rows_skipped: z.number().nullable().optional(),
  rows_failed: z.number().nullable().optional(),
  error_message: z.string().nullable().optional(),
  created_at: z.coerce.date().optional(),
  /** Joined from datasources table */
  datasource_name: z.string().optional(),
});

export type DatasourceRun = z.infer<typeof DatasourceRun>;

export const SampleField = z.object({
  path: z.string(),
  sampleValue: z.string(),
});

export const DatasourceTestResult = z.object({
  sample_fields: z.array(SampleField),
  detected_source_crs: z.string().nullable().optional(),
  resolved_url: z.string().url().nullable().optional(),
});

export type DatasourceTestResult = z.infer<typeof DatasourceTestResult>;
