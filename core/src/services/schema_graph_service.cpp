#include "xmlvisualeditor/services/schema_graph_service_impl.h"

#include "schema_graph_helpers.h"

#include <unordered_set>

namespace xve {

namespace {

using detail::Basename;
using detail::BuildAttributesJson;
using detail::BuildFacetsJson;
using detail::FindPathToXsdTarget;
using detail::IsBuiltinXsdType;
using detail::MakeSourceJson;
using detail::StripIndex;
using detail::ToLower;

struct GraphBuildContext {
    ISchemaService* schema_service;
    std::string schema_id;
    std::string default_prefix;
    std::vector<std::string> target_path;
    std::vector<std::string> initial_expanded_ids;
    std::string selected_node_id;

    auto ResolveContentModel(const std::string& elem_name, const std::string& type_name) const
        -> std::optional<ContentModelInfo> {
        if (!type_name.empty()) {
            if (auto cm = schema_service->GetContentModelByType(schema_id, type_name)) {
                return cm;
            }
        }
        return schema_service->GetContentModel(schema_id, elem_name);
    }

    auto ResolveAttributes(const std::string& elem_name, const std::string& type_name) const
        -> std::unordered_map<std::string, AttributeInfo> {
        if (!type_name.empty()) {
            auto attrs = schema_service->GetAllowedAttributesByType(schema_id, type_name);
            if (!attrs.empty())
                return attrs;
        }
        return schema_service->GetAllowedAttributes(schema_id, elem_name);
    }

    bool HasComplexStructure(const std::string& elem_name, const std::string& type_name) const {
        auto cm = ResolveContentModel(elem_name, type_name);
        if (cm.has_value() && !cm->elements.empty())
            return true;
        auto attrs = ResolveAttributes(elem_name, type_name);
        return !attrs.empty();
    }

    auto BuildCompositorJson(const std::string& owner_id,
                             const ContentModelInfo& cm,
                             int depth,
                             int max_auto_depth,
                             bool on_target_path,
                             std::unordered_set<std::string>& ancestor_types) -> nlohmann::json {
        std::string comp_kind = "sequence";
        if (cm.model_type == "choice")
            comp_kind = "choice";
        else if (cm.model_type == "all")
            comp_kind = "all";

        std::string comp_id = owner_id + "::" + comp_kind;
        nlohmann::json children = nlohmann::json::array();

        // Track names belonging to embedded choice groups inside a sequence
        std::unordered_map<std::string, size_t> elem_to_choice_idx;
        if (comp_kind == "sequence" && !cm.choice_groups.empty()) {
            for (size_t gi = 0; gi < cm.choice_groups.size(); ++gi) {
                for (const auto& name : cm.choice_groups[gi]) {
                    elem_to_choice_idx[name] = gi;
                }
            }
        }
        std::unordered_set<size_t> emitted_choice_groups;
        std::unordered_map<std::string, int> sibling_counts;

        for (const auto& child : cm.elements) {
            if (child.is_wildcard || child.name.empty())
                continue;

            auto choice_it = elem_to_choice_idx.find(child.choice_path.empty() ? child.name : child.choice_path);
            if (choice_it != elem_to_choice_idx.end() && cm.model_type != "choice") {
                size_t gi = choice_it->second;
                if (emitted_choice_groups.contains(gi))
                    continue;
                emitted_choice_groups.insert(gi);

                std::string sub_comp_id = comp_id + "::choice" + std::to_string(gi);
                nlohmann::json choice_children = nlohmann::json::array();
                int cmin = gi < cm.choice_groups_occurrences.size() ? cm.choice_groups_occurrences[gi].first : 1;
                int cmax = gi < cm.choice_groups_occurrences.size() ? cm.choice_groups_occurrences[gi].second : 1;

                bool choice_has_target = false;
                for (const auto& ce : cm.elements) {
                    auto key = ce.choice_path.empty() ? ce.name : ce.choice_path;
                    auto it2 = elem_to_choice_idx.find(key);
                    if (it2 == elem_to_choice_idx.end() || it2->second != gi)
                        continue;
                    int idx = ++sibling_counts[ce.name];
                    std::string child_id = owner_id + "/" + ce.name + (idx > 1 ? ("#" + std::to_string(idx)) : "");
                    bool child_on_path = on_target_path && static_cast<size_t>(depth + 1) < target_path.size() &&
                                         target_path[depth + 1] == ce.name;
                    if (child_on_path)
                        choice_has_target = true;
                    choice_children.push_back(
                        {{"itemKind", "element"},
                         {"element", BuildElementJson(ce, child_id, depth + 1, max_auto_depth, child_on_path,
                                                      ancestor_types)}});
                }
                if (choice_has_target || depth < max_auto_depth) {
                    initial_expanded_ids.push_back(sub_comp_id);
                }
                children.push_back({{"itemKind", "compositor"},
                                    {"compositor",
                                     {{"id", sub_comp_id},
                                      {"kind", "choice"},
                                      {"minOccurs", cmin},
                                      {"maxOccurs", cmax == kUnbounded ? nlohmann::json(nullptr) : nlohmann::json(cmax)},
                                      {"children", std::move(choice_children)}}}});
                continue;
            }

            int idx = ++sibling_counts[child.name];
            std::string child_id = owner_id + "/" + child.name + (idx > 1 ? ("#" + std::to_string(idx)) : "");
            bool child_on_path = on_target_path && static_cast<size_t>(depth + 1) < target_path.size() &&
                                 target_path[depth + 1] == child.name;
            children.push_back({{"itemKind", "element"},
                                {"element", BuildElementJson(child, child_id, depth + 1, max_auto_depth, child_on_path,
                                                             ancestor_types)}});
        }

        return {{"id", comp_id},
                {"kind", comp_kind},
                {"minOccurs", cm.min_occurs},
                {"maxOccurs", cm.max_occurs == kUnbounded ? nlohmann::json(nullptr) : nlohmann::json(cm.max_occurs)},
                {"children", std::move(children)}};
    }

    auto BuildElementJson(const ElementInfo& elem,
                          const std::string& node_id,
                          int depth,
                          int max_auto_depth,
                          bool on_target_path,
                          std::unordered_set<std::string>& ancestor_types) -> nlohmann::json {
        bool is_recursive = !elem.type_name.empty() && ancestor_types.contains(elem.type_name);
        bool has_children = !is_recursive && HasComplexStructure(elem.name, elem.type_name);
        auto type_info = !elem.type_name.empty() ? schema_service->GetTypeInfo(schema_id, elem.type_name) : std::nullopt;
        bool is_simple = !has_children && (!type_info.has_value() || type_info->is_simple || IsBuiltinXsdType(elem.type_name));

        nlohmann::json node = {
            {"id", node_id},
            {"name", elem.name},
            {"isSimpleContent", is_simple},
            {"minOccurs", elem.min_occurs},
            {"maxOccurs", elem.max_occurs == kUnbounded ? nlohmann::json(nullptr) : nlohmann::json(elem.max_occurs)},
            {"hasChildren", has_children},
        };

        if (depth > 0 && !default_prefix.empty()) {
            node["prefix"] = default_prefix;
        }
        if (!elem.type_name.empty()) {
            node["typeName"] = elem.type_name;
            if (!IsBuiltinXsdType(elem.type_name) && !default_prefix.empty()) {
                node["typePrefix"] = default_prefix;
            }
        }
        if (!elem.default_value.empty())
            node["defaultValue"] = elem.default_value;
        if (!elem.fixed_value.empty())
            node["fixedValue"] = elem.fixed_value;
        if (!elem.documentation.empty()) {
            node["documentation"] = elem.documentation;
        } else if (type_info.has_value() && !type_info->documentation.empty()) {
            node["documentation"] = type_info->documentation;
        }
        if (!elem.appinfo.empty())
            node["appinfo"] = elem.appinfo;
        if (is_recursive)
            node["isRecursive"] = true;

        if (auto src = MakeSourceJson(elem.source_file, elem.source_line); !src.is_null()) {
            node["source"] = src;
        } else if (type_info.has_value()) {
            if (auto tsrc = MakeSourceJson(type_info->source_file, type_info->source_line); !tsrc.is_null()) {
                node["source"] = tsrc;
            }
        }

        if (type_info.has_value() && type_info->is_simple) {
            auto facets = BuildFacetsJson(*type_info);
            if (!facets.empty()) {
                node["facets"] = std::move(facets);
            }
        }

        if (on_target_path && static_cast<size_t>(depth + 1) == target_path.size()) {
            selected_node_id = node_id;
        }

        auto attrs = ResolveAttributes(elem.name, elem.type_name);
        if (!attrs.empty()) {
            node["attributes"] = BuildAttributesJson(attrs, default_prefix);
        }

        bool should_expand =
            has_children && !is_recursive &&
            (depth < max_auto_depth || (on_target_path && static_cast<size_t>(depth + 1) < target_path.size()));

        if (has_children && !elem.type_name.empty() && elem.type_name != elem.name) {
            node["enclosureTypeName"] =
                (!default_prefix.empty() ? (default_prefix + ":") : std::string()) + elem.type_name;
        }

        if (should_expand) {
            bool inserted_guard = false;
            if (!elem.type_name.empty()) {
                inserted_guard = ancestor_types.insert(elem.type_name).second;
            }

            bool auto_open_in_ui = (depth == 0) || (on_target_path && static_cast<size_t>(depth + 1) < target_path.size());
            if (auto_open_in_ui) {
                initial_expanded_ids.push_back(node_id);
            }

            if (auto cm = ResolveContentModel(elem.name, elem.type_name); cm.has_value() && !cm->elements.empty()) {
                auto comp = BuildCompositorJson(node_id, *cm, depth, max_auto_depth, on_target_path, ancestor_types);
                if (auto_open_in_ui) {
                    initial_expanded_ids.push_back(comp["id"].get<std::string>());
                }
                node["compositor"] = std::move(comp);
            }

            if (inserted_guard) {
                ancestor_types.erase(elem.type_name);
            }
        }

        return node;
    }
};

}  // namespace

SchemaGraphServiceImpl::SchemaGraphServiceImpl(ISchemaService* schema_service) : schema_service_(schema_service) {}

auto SchemaGraphServiceImpl::GetGraphOverview(const std::string& schema_id,
                                              const std::string& root_symbol,
                                              const std::string& symbol_kind,
                                              const std::vector<std::string>& element_path,
                                              const std::string& target_type,
                                              const std::string& target_element) -> nlohmann::json {
    if (!schema_service_ || !schema_service_->IsSchemaLoaded(schema_id)) {
        return {{"error", "Schema not loaded: " + schema_id}};
    }

    std::string default_prefix = schema_service_->GetDefaultPrefix(schema_id);
    std::string target_ns = schema_service_->GetTargetNamespace(schema_id);
    auto files = schema_service_->GetLoadedFiles(schema_id);
    auto root_elements = schema_service_->GetRootElements(schema_id);
    auto complex_types = schema_service_->GetGlobalComplexTypes(schema_id);
    auto simple_types = schema_service_->GetGlobalSimpleTypes(schema_id);

    nlohmann::json files_json = nlohmann::json::array();
    for (const auto& f : files) {
        files_json.push_back(Basename(f));
    }

    nlohmann::json root_els_json = nlohmann::json::array();
    for (const auto& name : root_elements) {
        nlohmann::json sym = {{"id", "el:/" + name}, {"name", name}, {"kind", "element"}};
        if (auto info = schema_service_->GetElementInfo(schema_id, name)) {
            if (!info->documentation.empty())
                sym["documentation"] = info->documentation;
            if (auto src = MakeSourceJson(info->source_file, info->source_line); !src.is_null())
                sym["source"] = src;
        }
        root_els_json.push_back(std::move(sym));
    }

    nlohmann::json ct_json = nlohmann::json::array();
    for (const auto& name : complex_types) {
        nlohmann::json sym = {{"id", "ct:" + name}, {"name", name}, {"kind", "complexType"}};
        if (!default_prefix.empty())
            sym["prefix"] = default_prefix;
        if (auto ti = schema_service_->GetTypeInfo(schema_id, name)) {
            if (!ti->documentation.empty())
                sym["documentation"] = ti->documentation;
            if (auto src = MakeSourceJson(ti->source_file, ti->source_line); !src.is_null())
                sym["source"] = src;
        }
        ct_json.push_back(std::move(sym));
    }

    nlohmann::json st_json = nlohmann::json::array();
    for (const auto& name : simple_types) {
        nlohmann::json sym = {{"id", "st:" + name}, {"name", name}, {"kind", "simpleType"}};
        if (!default_prefix.empty())
            sym["prefix"] = default_prefix;
        st_json.push_back(std::move(sym));
    }

    std::string title = !files.empty() ? Basename(files[0]) : schema_id;
    nlohmann::json overview = {
        {"schemaId", schema_id},
        {"title", title},
        {"targetNamespace", target_ns},
        {"defaultPrefix", default_prefix},
        {"files", std::move(files_json)},
        {"rootElements", std::move(root_els_json)},
        {"complexTypes", std::move(ct_json)},
        {"simpleTypes", std::move(st_json)},
    };

    GraphBuildContext ctx{schema_service_, schema_id, default_prefix, {}, {}, {}};
    for (const auto& seg : element_path) {
        std::string clean = StripIndex(seg);
        if (!clean.empty())
            ctx.target_path.push_back(std::move(clean));
    }

    // If an XSD Text View cursor targeted a complexType / element declaration,
    // find its shortest path from a root element (or fall back to rooting at that complexType).
    std::string effective_root = root_symbol;
    std::string effective_kind = symbol_kind;
    if (ctx.target_path.empty() && (!target_type.empty() || !target_element.empty())) {
        bool found_from_root = false;
        for (const auto& rname : root_elements) {
            auto found = FindPathToXsdTarget(schema_service_, schema_id, rname, target_type, target_element);
            if (!found.empty()) {
                effective_root = rname;
                effective_kind = "element";
                ctx.target_path = std::move(found);
                found_from_root = true;
                break;
            }
        }
        if (!found_from_root && !target_type.empty()) {
            effective_root = target_type;
            effective_kind = "complexType";
            ctx.target_path.push_back(target_type);
            if (!target_element.empty()) {
                ctx.target_path.push_back(target_element);
            }
        }
    }

    ElementInfo root_info;
    std::string root_id;

    if (effective_kind == "complexType" && !effective_root.empty()) {
        std::string clean_type = effective_root.starts_with("ct:") ? effective_root.substr(3) : effective_root;
        root_info.name = clean_type;
        root_info.type_name = clean_type;
        if (auto ti = schema_service_->GetTypeInfo(schema_id, clean_type)) {
            root_info.documentation = ti->documentation;
            root_info.source_file = ti->source_file;
            root_info.source_line = ti->source_line;
        }
        root_id = "ct:" + clean_type;
    } else {
        std::string chosen = effective_root;
        if (chosen.starts_with("el:/"))
            chosen = chosen.substr(4);
        if (chosen.empty() && !ctx.target_path.empty()) {
            if (schema_service_->GetElementInfo(schema_id, ctx.target_path[0]).has_value()) {
                chosen = ctx.target_path[0];
            }
        }
        if (chosen.empty() && !root_elements.empty()) {
            chosen = root_elements[0];
        }
        if (auto info = schema_service_->GetElementInfo(schema_id, chosen)) {
            root_info = *info;
            root_id = "el:/" + root_info.name;
        } else if (!complex_types.empty()) {
            root_info.name = complex_types[0];
            root_info.type_name = complex_types[0];
            root_id = "ct:" + complex_types[0];
        } else {
            return {{"error", "Schema contains no elements or complex types"}};
        }
    }

    bool root_on_path = !ctx.target_path.empty() && ctx.target_path[0] == root_info.name;
    std::unordered_set<std::string> ancestors;
    nlohmann::json root_node = ctx.BuildElementJson(root_info, root_id, 0, 2, root_on_path, ancestors);

    nlohmann::json result = {
        {"overview", std::move(overview)},
        {"rootNode", std::move(root_node)},
        {"initialExpandedIds", ctx.initial_expanded_ids},
    };
    if (!ctx.selected_node_id.empty()) {
        result["selectedNodeId"] = ctx.selected_node_id;
    }
    return result;
}

auto SchemaGraphServiceImpl::ExpandGraphNode(const std::string& schema_id,
                                             const std::string& node_id,
                                             const std::string& element_name,
                                             const std::string& type_name,
                                             const std::vector<std::string>& ancestor_types) -> nlohmann::json {
    if (!schema_service_ || !schema_service_->IsSchemaLoaded(schema_id)) {
        return {{"error", "Schema not loaded: " + schema_id}};
    }

    std::string default_prefix = schema_service_->GetDefaultPrefix(schema_id);
    GraphBuildContext ctx{schema_service_, schema_id, default_prefix, {}, {}, {}};
    std::unordered_set<std::string> ancestors(ancestor_types.begin(), ancestor_types.end());
    if (!type_name.empty()) {
        ancestors.insert(type_name);
    }

    nlohmann::json out = {{"nodeId", node_id}};
    auto attrs = ctx.ResolveAttributes(element_name, type_name);
    if (!attrs.empty()) {
        out["attributes"] = BuildAttributesJson(attrs, default_prefix);
    }
    if (!type_name.empty() && type_name != element_name) {
        out["enclosureTypeName"] =
            (!default_prefix.empty() ? (default_prefix + ":") : std::string()) + type_name;
    }
    if (auto cm = ctx.ResolveContentModel(element_name, type_name); cm.has_value() && !cm->elements.empty()) {
        // Expand 1 level below the requested node so its children are immediately ready.
        out["compositor"] = ctx.BuildCompositorJson(node_id, *cm, 0, 1, false, ancestors);
    }
    return out;
}

auto SchemaGraphServiceImpl::SearchGraphSymbols(const std::string& schema_id, const std::string& query)
    -> nlohmann::json {
    nlohmann::json hits = nlohmann::json::array();
    if (!schema_service_ || !schema_service_->IsSchemaLoaded(schema_id) || query.empty()) {
        return {{"hits", hits}};
    }

    std::string q = ToLower(query);
    auto push_if_match = [&](const std::string& id, const std::string& name, const std::string& kind,
                             const std::string& doc) {
        if (hits.size() >= 25)
            return;
        if (ToLower(name).find(q) != std::string::npos || ToLower(doc).find(q) != std::string::npos) {
            hits.push_back({{"id", id}, {"name", name}, {"kind", kind}, {"documentation", doc}});
        }
    };

    for (const auto& name : schema_service_->GetRootElements(schema_id)) {
        auto info = schema_service_->GetElementInfo(schema_id, name);
        push_if_match("el:/" + name, name, "element", info ? info->documentation : "");
    }
    for (const auto& name : schema_service_->GetGlobalComplexTypes(schema_id)) {
        auto ti = schema_service_->GetTypeInfo(schema_id, name);
        push_if_match("ct:" + name, name, "complexType", ti ? ti->documentation : "");
    }
    for (const auto& name : schema_service_->GetGlobalSimpleTypes(schema_id)) {
        auto ti = schema_service_->GetTypeInfo(schema_id, name);
        push_if_match("st:" + name, name, "simpleType", ti ? ti->documentation : "");
    }
    return {{"hits", std::move(hits)}};
}

}  // namespace xve
