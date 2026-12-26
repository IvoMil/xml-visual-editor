#pragma once

#include "xmlvisualeditor/schema/schema_doc_view.h"
#include "xmlvisualeditor/services/schema_service.h"

#include <nlohmann/json.hpp>
#include <pugixml.hpp>

#include <cstddef>
#include <optional>
#include <string>
#include <string_view>
#include <unordered_map>
#include <utility>
#include <vector>

namespace xve::detail {

auto ToLower(std::string_view s) -> std::string;
auto StripIndex(std::string_view seg) -> std::string;
auto Basename(const std::string& file_path) -> std::string;
auto MakeSourceJson(const std::string& file_path, int line) -> nlohmann::json;
bool IsBuiltinXsdType(std::string_view name);
auto BuildFacetsJson(const TypeInfo& ti) -> nlohmann::json;
auto BuildAttributesJson(const std::unordered_map<std::string, AttributeInfo>& attrs,
                         const std::string& default_prefix) -> nlohmann::json;

auto FindPathToXsdTarget(ISchemaService* schema_service,
                         const std::string& schema_id,
                         const std::string& root_name,
                         const std::string& target_type,
                         const std::string& target_element) -> std::vector<std::string>;

auto LocalName(std::string_view qname) -> std::string_view;
auto TrimWhitespace(std::string_view s) -> std::string;
auto ExtractDirectDocumentation(pugi::xml_node node) -> std::string;
auto ComputeLineForOffset(const std::vector<std::size_t>* line_starts, std::ptrdiff_t off) -> int;
auto ParseOccurs(const char* raw, int fallback) -> int;

auto BuildFileListEntries(const SchemaDocView& doc_view) -> nlohmann::json;

auto BuildOverviewPayload(ISchemaService* schema_service,
                          const std::string& schema_id,
                          const std::string& default_prefix,
                          const std::string& target_ns,
                          const std::vector<std::string>& files,
                          const std::vector<SchemaDocView>& doc_views,
                          const std::vector<std::string>& root_elements,
                          const std::vector<std::string>& complex_types,
                          const std::vector<std::string>& simple_types) -> nlohmann::json;

auto ResolveNamedGroupContentModel(const std::vector<SchemaDocView>& doc_views,
                                   const std::string& group_name) -> std::optional<ContentModelInfo>;

}  // namespace xve::detail
