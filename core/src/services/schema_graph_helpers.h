#pragma once

#include "xmlvisualeditor/services/schema_service.h"

#include <nlohmann/json.hpp>

#include <algorithm>
#include <cctype>
#include <filesystem>
#include <queue>
#include <string>
#include <string_view>
#include <unordered_map>
#include <unordered_set>
#include <vector>

namespace xve::detail {

inline auto ToLower(std::string_view s) -> std::string {
    std::string out(s);
    std::transform(out.begin(), out.end(), out.begin(),
                   [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
    return out;
}

inline auto StripIndex(std::string_view seg) -> std::string {
    auto pos = seg.find('[');
    if (pos != std::string_view::npos) {
        seg = seg.substr(0, pos);
    }
    auto colon = seg.find(':');
    if (colon != std::string_view::npos) {
        seg = seg.substr(colon + 1);
    }
    return std::string(seg);
}

inline auto Basename(const std::string& file_path) -> std::string {
    if (file_path.empty())
        return {};
    return std::filesystem::path(file_path).filename().string();
}

inline auto MakeSourceJson(const std::string& file_path, int line) -> nlohmann::json {
    if (file_path.empty() && line <= 0) {
        return nullptr;
    }
    nlohmann::json src = {{"file", Basename(file_path)}, {"line", line > 0 ? line : 1}};
    if (!file_path.empty()) {
        src["fullPath"] = file_path;
    }
    return src;
}

inline bool IsBuiltinXsdType(std::string_view name) {
    static const std::unordered_set<std::string_view> kBuiltins = {
        "string",      "boolean",    "decimal",    "float",       "double",       "duration",
        "dateTime",    "time",       "date",       "gYearMonth",  "gYear",        "gMonthDay",
        "gDay",        "gMonth",     "hexBinary",  "base64Binary","anyURI",       "QName",
        "NOTATION",    "normalizedString", "token","language",    "NMTOKEN",      "NMTOKENS",
        "Name",        "NCName",     "ID",         "IDREF",       "IDREFS",       "ENTITY",
        "ENTITIES",    "integer",    "nonPositiveInteger", "negativeInteger", "long", "int",
        "short",       "byte",       "nonNegativeInteger", "unsignedLong", "unsignedInt",
        "unsignedShort","unsignedByte","positiveInteger", "anySimpleType", "anyType",
    };
    return kBuiltins.contains(name);
}

inline auto BuildFacetsJson(const TypeInfo& ti) -> nlohmann::json {
    nlohmann::json facets = nlohmann::json::object();
    if (!ti.base_type.empty()) {
        facets["baseType"] = IsBuiltinXsdType(ti.base_type) ? ("xs:" + ti.base_type) : ti.base_type;
    }
    if (!ti.enumerations.empty()) {
        facets["enumerations"] = ti.enumerations;
    }
    if (ti.restrictions.pattern.has_value()) {
        facets["pattern"] = *ti.restrictions.pattern;
    }
    if (ti.restrictions.min_inclusive.has_value()) {
        facets["minInclusive"] = *ti.restrictions.min_inclusive;
    }
    if (ti.restrictions.max_inclusive.has_value()) {
        facets["maxInclusive"] = *ti.restrictions.max_inclusive;
    }
    if (ti.restrictions.min_length.has_value()) {
        facets["minLength"] = *ti.restrictions.min_length;
    }
    if (ti.restrictions.max_length.has_value()) {
        facets["maxLength"] = *ti.restrictions.max_length;
    }
    return facets;
}

inline auto BuildAttributesJson(const std::unordered_map<std::string, AttributeInfo>& attrs,
                                const std::string& default_prefix) -> nlohmann::json {
    std::vector<AttributeInfo> sorted;
    sorted.reserve(attrs.size());
    for (const auto& [_, a] : attrs) {
        if (!a.is_wildcard)
            sorted.push_back(a);
    }
    std::sort(sorted.begin(), sorted.end(), [](const AttributeInfo& a, const AttributeInfo& b) {
        if (a.required != b.required)
            return a.required > b.required;
        return a.name < b.name;
    });

    nlohmann::json arr = nlohmann::json::array();
    for (const auto& a : sorted) {
        std::string display_type = a.type_name.empty() ? "xs:string" : a.type_name;
        if (!a.type_name.empty() && !IsBuiltinXsdType(a.type_name) && !default_prefix.empty()) {
            display_type = default_prefix + ":" + a.type_name;
        }
        nlohmann::json item = {
            {"name", a.name},
            {"type", display_type},
            {"use", a.use.empty() ? (a.required ? "required" : "optional") : a.use},
        };
        if (!a.default_value.empty())
            item["defaultValue"] = a.default_value;
        if (!a.fixed_value.empty())
            item["fixedValue"] = a.fixed_value;
        if (!a.documentation.empty())
            item["documentation"] = a.documentation;
        if (auto src = MakeSourceJson(a.source_file, a.source_line); !src.is_null())
            item["source"] = src;
        arr.push_back(std::move(item));
    }
    return arr;
}

inline auto FindPathToXsdTarget(ISchemaService* schema_service,
                                const std::string& schema_id,
                                const std::string& root_name,
                                const std::string& target_type,
                                const std::string& target_element) -> std::vector<std::string> {
    if (target_type.empty() && target_element.empty())
        return {};
    auto root_info = schema_service->GetElementInfo(schema_id, root_name);
    if (!root_info.has_value())
        return {};

    struct QueueEntry {
        std::string elem_name;
        std::string type_name;
        std::vector<std::string> path;
    };

    std::queue<QueueEntry> q;
    std::unordered_set<std::string> visited_types;
    q.push({root_info->name, root_info->type_name, {root_info->name}});
    if (!root_info->type_name.empty())
        visited_types.insert(root_info->type_name);

    while (!q.empty()) {
        auto cur = std::move(q.front());
        q.pop();

        bool type_match = !target_type.empty() && cur.type_name == target_type;
        if (type_match && target_element.empty()) {
            return cur.path;
        }
        if (target_type.empty() && !target_element.empty() && cur.elem_name == target_element) {
            return cur.path;
        }

        std::optional<ContentModelInfo> cm;
        if (!cur.type_name.empty()) {
            cm = schema_service->GetContentModelByType(schema_id, cur.type_name);
        }
        if (!cm.has_value()) {
            cm = schema_service->GetContentModel(schema_id, cur.elem_name);
        }
        if (!cm.has_value())
            continue;

        for (const auto& ch : cm->elements) {
            if (ch.is_wildcard || ch.name.empty())
                continue;
            auto next_path = cur.path;
            next_path.push_back(ch.name);

            if (type_match && ch.name == target_element) {
                return next_path;
            }
            if (target_type.empty() && !target_element.empty() && ch.name == target_element) {
                return next_path;
            }
            if (!ch.type_name.empty() && ch.type_name == target_type && target_element.empty()) {
                return next_path;
            }
            if (!ch.type_name.empty() && !visited_types.contains(ch.type_name)) {
                visited_types.insert(ch.type_name);
                q.push({ch.name, ch.type_name, std::move(next_path)});
            } else if (ch.type_name.empty()) {
                q.push({ch.name, {}, std::move(next_path)});
            }
        }
    }
    return {};
}

}  // namespace xve::detail
