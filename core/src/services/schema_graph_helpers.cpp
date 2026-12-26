#include "schema_graph_helpers.h"

#include <algorithm>
#include <cctype>
#include <filesystem>
#include <queue>
#include <unordered_set>

namespace xve::detail {

auto ToLower(std::string_view s) -> std::string {
    std::string out(s);
    std::transform(out.begin(), out.end(), out.begin(),
                   [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
    return out;
}

auto StripIndex(std::string_view seg) -> std::string {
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

auto Basename(const std::string& file_path) -> std::string {
    if (file_path.empty()) return {};
    return std::filesystem::path(file_path).filename().string();
}

auto MakeSourceJson(const std::string& file_path, int line) -> nlohmann::json {
    if (file_path.empty() && line <= 0) {
        return nullptr;
    }
    nlohmann::json src = {{"file", Basename(file_path)}, {"line", line > 0 ? line : 1}};
    if (!file_path.empty()) {
        src["fullPath"] = file_path;
    }
    return src;
}

bool IsBuiltinXsdType(std::string_view name) {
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

auto BuildFacetsJson(const TypeInfo& ti) -> nlohmann::json {
    nlohmann::json facets = nlohmann::json::object();
    if (!ti.base_type.empty()) {
        facets["baseType"] = IsBuiltinXsdType(ti.base_type) ? ("xs:" + ti.base_type) : ti.base_type;
    }
    if (!ti.enumerations.empty()) {
        facets["enumerations"] = ti.enumerations;
    }
    if (ti.restrictions.pattern.has_value()) facets["pattern"] = *ti.restrictions.pattern;
    if (ti.restrictions.min_inclusive.has_value()) facets["minInclusive"] = *ti.restrictions.min_inclusive;
    if (ti.restrictions.max_inclusive.has_value()) facets["maxInclusive"] = *ti.restrictions.max_inclusive;
    if (ti.restrictions.min_length.has_value()) facets["minLength"] = *ti.restrictions.min_length;
    if (ti.restrictions.max_length.has_value()) facets["maxLength"] = *ti.restrictions.max_length;
    return facets;
}

auto BuildAttributesJson(const std::unordered_map<std::string, AttributeInfo>& attrs,
                         const std::string& default_prefix) -> nlohmann::json {
    std::vector<AttributeInfo> sorted;
    sorted.reserve(attrs.size());
    for (const auto& [_, a] : attrs) {
        if (!a.is_wildcard) sorted.push_back(a);
    }
    std::sort(sorted.begin(), sorted.end(), [](const AttributeInfo& a, const AttributeInfo& b) {
        if (a.required != b.required) return a.required > b.required;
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
        if (!a.default_value.empty()) item["defaultValue"] = a.default_value;
        if (!a.fixed_value.empty()) item["fixedValue"] = a.fixed_value;
        if (!a.documentation.empty()) item["documentation"] = a.documentation;
        if (auto src = MakeSourceJson(a.source_file, a.source_line); !src.is_null()) item["source"] = src;
        arr.push_back(std::move(item));
    }
    return arr;
}

auto FindPathToXsdTarget(ISchemaService* schema_service,
                         const std::string& schema_id,
                         const std::string& root_name,
                         const std::string& target_type,
                         const std::string& target_element) -> std::vector<std::string> {
    if (target_type.empty() && target_element.empty()) return {};
    auto root_info = schema_service->GetElementInfo(schema_id, root_name);
    if (!root_info.has_value()) return {};

    struct QueueEntry {
        std::string elem_name;
        std::string type_name;
        std::vector<std::string> path;
    };

    std::queue<QueueEntry> q;
    std::unordered_set<std::string> visited_types;
    q.push({root_info->name, root_info->type_name, {root_info->name}});
    if (!root_info->type_name.empty()) visited_types.insert(root_info->type_name);

    while (!q.empty()) {
        auto cur = std::move(q.front());
        q.pop();

        const bool type_match = !target_type.empty() && cur.type_name == target_type;
        if (type_match && target_element.empty()) return cur.path;
        if (target_type.empty() && !target_element.empty() && cur.elem_name == target_element) return cur.path;

        std::optional<ContentModelInfo> cm;
        if (!cur.type_name.empty()) cm = schema_service->GetContentModelByType(schema_id, cur.type_name);
        if (!cm.has_value()) cm = schema_service->GetContentModel(schema_id, cur.elem_name);
        if (!cm.has_value()) continue;

        for (const auto& ch : cm->elements) {
            if (ch.is_wildcard || ch.name.empty()) continue;
            auto next_path = cur.path;
            next_path.push_back(ch.name);

            if (type_match && ch.name == target_element) return next_path;
            if (target_type.empty() && !target_element.empty() && ch.name == target_element) return next_path;
            if (!ch.type_name.empty() && ch.type_name == target_type && target_element.empty()) return next_path;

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

auto LocalName(std::string_view qname) -> std::string_view {
    const auto colon = qname.rfind(':');
    return colon == std::string_view::npos ? qname : qname.substr(colon + 1);
}

auto TrimWhitespace(std::string_view s) -> std::string {
    std::string out;
    out.reserve(s.size());
    bool in_ws = false;
    for (unsigned char c : s) {
        if (std::isspace(c)) {
            if (!out.empty()) in_ws = true;
        } else {
            if (in_ws) {
                out.push_back(' ');
                in_ws = false;
            }
            out.push_back(static_cast<char>(c));
        }
    }
    return out;
}

auto ExtractDirectDocumentation(pugi::xml_node node) -> std::string {
    for (auto ch = node.first_child(); ch; ch = ch.next_sibling()) {
        if (ch.type() != pugi::node_element || LocalName(ch.name()) != "annotation") continue;
        for (auto sub = ch.first_child(); sub; sub = sub.next_sibling()) {
            if (sub.type() == pugi::node_element && LocalName(sub.name()) == "documentation") {
                std::string doc = TrimWhitespace(sub.text().as_string());
                if (!doc.empty()) return doc;
            }
        }
    }
    return {};
}

auto ComputeLineForOffset(const std::vector<std::size_t>* line_starts, std::ptrdiff_t off) -> int {
    if (off < 0 || !line_starts || line_starts->empty()) return 1;
    const auto target = static_cast<std::size_t>(off);
    auto it = std::upper_bound(line_starts->begin(), line_starts->end(), target);
    return static_cast<int>(it - line_starts->begin());
}

auto ParseOccurs(const char* raw, int fallback) -> int {
    if (!raw || !*raw) return fallback;
    if (std::string_view(raw) == "unbounded") return kUnbounded;
    try {
        return std::stoi(raw);
    } catch (...) {
        return fallback;
    }
}

auto BuildFileListEntries(const SchemaDocView& doc_view) -> nlohmann::json {
    nlohmann::json entries = nlohmann::json::array();
    if (!doc_view.root || LocalName(doc_view.root.name()) != "schema") return entries;

    const std::string file_path(doc_view.file_path);
    int comment_idx = 0;
    int include_idx = 0;
    for (auto ch = doc_view.root.first_child(); ch; ch = ch.next_sibling()) {
        const int line = ComputeLineForOffset(doc_view.line_starts, ch.offset_debug());
        const auto src = MakeSourceJson(file_path, line);

        if (ch.type() == pugi::node_comment) {
            const std::string text = TrimWhitespace(ch.value());
            if (text.empty()) continue;
            ++comment_idx;
            entries.push_back({{"id", "cm:" + std::to_string(comment_idx)},
                               {"kind", "comment"},
                               {"name", text},
                               {"source", src}});
            continue;
        }
        if (ch.type() != pugi::node_element) continue;

        const std::string_view local = LocalName(ch.name());
        const std::string doc_text = ExtractDirectDocumentation(ch);

        if (local == "include" || local == "import") {
            ++include_idx;
            const std::string loc = ch.attribute("schemaLocation").as_string();
            const std::string ns = ch.attribute("namespace").as_string();
            nlohmann::json item = {{"id", std::string(local == "include" ? "inc:" : "imp:") +
                                              std::to_string(include_idx) + ":" + loc},
                                   {"kind", std::string(local)},
                                   {"name", !loc.empty() ? loc : ns},
                                   {"source", src}};
            if (!loc.empty()) item["location"] = loc;
            if (!ns.empty()) item["namespaceUri"] = ns;
            if (!doc_text.empty()) item["documentation"] = doc_text;
            entries.push_back(std::move(item));
            continue;
        }

        const std::string name = ch.attribute("name").as_string();
        if (name.empty()) continue;

        if (local == "element" || local == "complexType" || local == "simpleType" ||
            local == "group" || local == "attributeGroup" || local == "attribute") {
            std::string prefix_id = "el:/";
            bool can_diagram = true;
            if (local == "complexType") prefix_id = "ct:";
            else if (local == "simpleType") prefix_id = "st:";
            else if (local == "group") prefix_id = "grp:";
            else if (local == "attributeGroup") { prefix_id = "ag:"; can_diagram = false; }
            else if (local == "attribute") { prefix_id = "attr:"; can_diagram = false; }

            nlohmann::json item = {{"id", prefix_id + name},
                                   {"kind", std::string(local)},
                                   {"name", name},
                                   {"canOpenDiagram", can_diagram},
                                   {"source", src}};
            std::string type_name = ch.attribute("type").as_string();
            if (type_name.empty() && local == "simpleType") {
                for (auto sub = ch.first_child(); sub; sub = sub.next_sibling()) {
                    if (sub.type() == pugi::node_element && LocalName(sub.name()) == "restriction") {
                        type_name = sub.attribute("base").as_string();
                        break;
                    }
                }
            }
            if (!type_name.empty()) item["typeName"] = type_name;
            if (!doc_text.empty()) item["documentation"] = doc_text;
            entries.push_back(std::move(item));
        }
    }
    return entries;
}

auto BuildOverviewPayload(ISchemaService* schema_service,
                          const std::string& schema_id,
                          const std::string& default_prefix,
                          const std::string& target_ns,
                          const std::vector<std::string>& files,
                          const std::vector<SchemaDocView>& doc_views,
                          const std::vector<std::string>& root_elements,
                          const std::vector<std::string>& complex_types,
                          const std::vector<std::string>& simple_types) -> nlohmann::json {
    nlohmann::json files_json = nlohmann::json::array();
    for (const auto& f : files) files_json.push_back(Basename(f));

    nlohmann::json root_els_json = nlohmann::json::array();
    for (const auto& name : root_elements) {
        nlohmann::json sym = {{"id", "el:/" + name}, {"name", name}, {"kind", "element"}};
        if (auto info = schema_service->GetElementInfo(schema_id, name)) {
            if (!info->documentation.empty()) sym["documentation"] = info->documentation;
            if (auto src = MakeSourceJson(info->source_file, info->source_line); !src.is_null()) sym["source"] = src;
        }
        root_els_json.push_back(std::move(sym));
    }

    nlohmann::json ct_json = nlohmann::json::array();
    for (const auto& name : complex_types) {
        nlohmann::json sym = {{"id", "ct:" + name}, {"name", name}, {"kind", "complexType"}};
        if (!default_prefix.empty()) sym["prefix"] = default_prefix;
        if (auto ti = schema_service->GetTypeInfo(schema_id, name)) {
            if (!ti->documentation.empty()) sym["documentation"] = ti->documentation;
            if (auto src = MakeSourceJson(ti->source_file, ti->source_line); !src.is_null()) sym["source"] = src;
        }
        ct_json.push_back(std::move(sym));
    }

    nlohmann::json st_json = nlohmann::json::array();
    for (const auto& name : simple_types) {
        nlohmann::json sym = {{"id", "st:" + name}, {"name", name}, {"kind", "simpleType"}};
        if (!default_prefix.empty()) sym["prefix"] = default_prefix;
        st_json.push_back(std::move(sym));
    }

    nlohmann::json list_entries =
        !doc_views.empty() ? BuildFileListEntries(doc_views[0]) : nlohmann::json::array();
    if (list_entries.empty()) {
        for (const auto& arr : {&root_els_json, &ct_json, &st_json}) {
            for (const auto& sym : *arr) {
                nlohmann::json item = sym;
                item["canOpenDiagram"] = true;
                list_entries.push_back(std::move(item));
            }
        }
    }

    nlohmann::json groups_json = nlohmann::json::array();
    for (const auto& entry : list_entries) {
        if (entry.value("kind", std::string{}) == "group") {
            nlohmann::json g = {{"id", entry["id"]}, {"name", entry["name"]}, {"kind", "group"}};
            if (!default_prefix.empty()) g["prefix"] = default_prefix;
            if (entry.contains("documentation")) g["documentation"] = entry["documentation"];
            if (entry.contains("source")) g["source"] = entry["source"];
            groups_json.push_back(std::move(g));
        }
    }

    return {
        {"schemaId", schema_id},
        {"title", !files.empty() ? Basename(files[0]) : schema_id},
        {"targetNamespace", target_ns},
        {"defaultPrefix", default_prefix},
        {"files", std::move(files_json)},
        {"rootElements", std::move(root_els_json)},
        {"complexTypes", std::move(ct_json)},
        {"simpleTypes", std::move(st_json)},
        {"groups", std::move(groups_json)},
        {"listEntries", std::move(list_entries)},
    };
}

auto ResolveNamedGroupContentModel(const std::vector<SchemaDocView>& doc_views,
                                   const std::string& group_name) -> std::optional<ContentModelInfo> {
    if (group_name.empty()) return std::nullopt;
    for (const auto& view : doc_views) {
        if (!view.root) continue;
        for (auto ch = view.root.first_child(); ch; ch = ch.next_sibling()) {
            if (ch.type() != pugi::node_element || LocalName(ch.name()) != "group") continue;
            if (group_name != ch.attribute("name").as_string()) continue;
            for (auto comp = ch.first_child(); comp; comp = comp.next_sibling()) {
                if (comp.type() != pugi::node_element) continue;
                const auto kind = LocalName(comp.name());
                if (kind != "sequence" && kind != "choice" && kind != "all") continue;
                ContentModelInfo cm;
                cm.model_type = std::string(kind);
                cm.min_occurs = ParseOccurs(comp.attribute("minOccurs").as_string(), 1);
                cm.max_occurs = ParseOccurs(comp.attribute("maxOccurs").as_string(), 1);
                for (auto item = comp.first_child(); item; item = item.next_sibling()) {
                    if (item.type() != pugi::node_element || LocalName(item.name()) != "element") continue;
                    ElementInfo ei;
                    ei.name = item.attribute("name").as_string();
                    if (ei.name.empty()) ei.name = std::string(LocalName(item.attribute("ref").as_string()));
                    if (ei.name.empty()) continue;
                    ei.type_name = std::string(LocalName(item.attribute("type").as_string()));
                    ei.min_occurs = ParseOccurs(item.attribute("minOccurs").as_string(), 1);
                    ei.max_occurs = ParseOccurs(item.attribute("maxOccurs").as_string(), 1);
                    ei.documentation = ExtractDirectDocumentation(item);
                    ei.source_file = std::string(view.file_path);
                    cm.elements.push_back(std::move(ei));
                }
                if (!cm.elements.empty()) return cm;
            }
        }
    }
    return std::nullopt;
}

}  // namespace xve::detail
