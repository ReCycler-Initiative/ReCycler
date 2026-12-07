import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CATEGORY_ICONS } from "../src/components/category-icon";
import { FieldMaterials } from "../src/components/field-materials";
import { LocaleProvider } from "../src/i18n/locale-provider";
import { FieldOptions, NewUseCase } from "../src/types";
import { DEFAULT_USE_CASE_MAP_SETTINGS, resolveUseCaseMapSettings } from "../src/lib/map-settings";
import {
  fieldFormDefaultValues as fieldDefaults,
  toApiData as fieldToApiData,
} from "../src/app/admin/organizations/[id]/use_cases/[useCaseId]/fields/_components/field-form";
import {
  fieldFormDefaultValues as typeFieldDefaults,
  toApiData as typeFieldToApiData,
} from "../src/app/admin/organizations/[id]/use_cases/[useCaseId]/location-types/_components/field-form";

test("category icons survive field option parsing and both editor serializers", () => {
  const options = {
    choices: ["Cafe"],
    choiceIcons: { Cafe: "coffee" },
    choiceColors: { Cafe: "#123456" },
    choiceInfo: { Cafe: "Coffee and snacks" },
  };
  assert.deepEqual(FieldOptions.parse(options), options);
  const values = {
    ...fieldDefaults,
    name: "Services",
    field_type: "multi_select" as const,
    choices: [{ value: "Cafe" }],
    choiceIcons: options.choiceIcons,
    choiceColors: options.choiceColors,
    choiceInfo: options.choiceInfo,
  };
  assert.deepEqual(fieldToApiData(values).options, options);
  assert.deepEqual(typeFieldToApiData({ ...typeFieldDefaults, ...values }).options, options);
});

test("default category icons do not add overrides to saved options", () => {
  const values = { ...fieldDefaults, field_type: "multi_select" as const, choices: [{ value: "Cafe" }] };
  assert.deepEqual(fieldToApiData(values).options, { choices: ["Cafe"] });
  assert.deepEqual(typeFieldToApiData({ ...typeFieldDefaults, ...values }).options, { choices: ["Cafe"] });
});

test("custom map marker survives parsing and resolution without changing other settings", () => {
  const marker_icon_url = "data:image/png;base64,aWNvbg==";
  const map_settings = { ...DEFAULT_USE_CASE_MAP_SETTINGS, marker_icon_url };
  const parsed = NewUseCase.parse({ name: "Services", description: "", map_settings });
  assert.deepEqual(resolveUseCaseMapSettings(parsed.map_settings), map_settings);
  assert.equal(resolveUseCaseMapSettings(null).marker_icon_url, undefined);
  assert.equal(resolveUseCaseMapSettings({ marker_icon_url: "" }).marker_icon_url, "");
});

test("icon catalog uses unique identifiers and valid localized names", () => {
  assert.equal(new Set(CATEGORY_ICONS.map((entry) => entry.id)).size, CATEGORY_ICONS.length);
  assert.ok(CATEGORY_ICONS.some((entry) => entry.id === "coffee"));
  assert.ok(CATEGORY_ICONS.some((entry) => entry.id === "recycle"));
  for (const entry of CATEGORY_ICONS) {
    assert.ok(entry.fi.length > 0 && entry.en.length > 0);
    assert.ok(!entry.fi.includes("\0"));
  }
});

const renderFilters = (options: {
  choiceIcons?: Record<string, string>;
  choiceColors?: Record<string, string>;
} = {}) => {
  const client = new QueryClient();
  client.setQueryData(["fields", "organization", "use-case"], [{
    id: "services",
    name: "Services",
    field_type: "multi_select",
    options: { choices: ["Paper", "Repairs"], ...options },
  }]);
  client.setQueryData(["locationTypes", "organization", "use-case"], []);
  return renderToStaticMarkup(createElement(
    LocaleProvider,
    null,
    createElement(
        QueryClientProvider,
        { client },
        createElement(FieldMaterials, {
          organizationId: "organization",
          useCaseId: "use-case",
          selectedValues: { services: [1] },
          onSelectionChange: () => {},
        })
    )
  ));
};

test("generic filters retain configured names and render plain checked selections without recycling icons", () => {
  const html = renderFilters();
  assert.match(html, />Services<\/h3>/);
  assert.match(html, />Paper<\/span>/);
  assert.doesNotMatch(html, /Paperi|recycle|<svg|aspect-square/);
  assert.equal((html.match(/type="checkbox"/g) ?? []).length, 2);
  assert.equal((html.match(/checked=""/g) ?? []).length, 1);
  assert.doesNotMatch(html, /class="hidden"/);
});

test("only explicitly configured filter icons and colors are rendered", () => {
  const html = renderFilters({
    choiceIcons: { Paper: "recycle" },
    choiceColors: { Paper: "#123456", Repairs: "#654321" },
  });
  assert.match(html, /lucide-recycle/);
  assert.match(html, /background-color:rgba\(18,52,86,0.85\)/);
  assert.match(html, /accent-color:#654321/);
  assert.equal((html.match(/<svg/g) ?? []).length, 1);
});