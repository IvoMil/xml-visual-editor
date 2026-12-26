#include "xmlvisualeditor/services/schema_graph_service_impl.h"

#include "sample_xml_generator.h"
#include "schema_graph_compositor.h"
#include "schema_graph_helpers.h"

#include <unordered_set>

namespace xve {

namespace {

using detail::Basename;
using detail::BuildAttributesJson;
using detail::BuildFacetsJson;
using detail::DomCompositorContainsElement;
using detail::DomCompositorNode;
using detail::FindPathToXsdTarget;
using detail::IsBuiltinXsdType;
using detail::MakeSourceJson;
using detail::StripIndex;
using detail::ToLower;

struct GraphBuildContext {
    ISchemaService* schema_service;
    std::string schema_id;
    std::string default_prefix;
    std::vector<std::string> loaded_files;
    detail::XsdDomIndex dom_index;
    std::vector<std::string> target_path;
    std::vector<std::string> initial_expanded_ids;
    std::string selected_node_id;

    GraphBuildContext(ISchemaService* svc,
                      std::string sid,
                      std::string prefix,
                      std::vector<std::string> files)
        : schema_service(svc),
          schema_id(std::move(sid)),
          default_prefix(std::move(prefix)),
          loaded_files(std::move(files)),
          dom_index(loaded_files) {}

    auto ResolveDomCompositor(const std::string& elem_name,
                              const std::string& type_name,
                              pugi::xml_node inline_node = {},
                              std::size_t inline_file_idx = 0) const -> std::optional<DomCompositorNode> {
        if (auto dom = dom_index.BuildCompositorFor(elem_name, type_name, inline_node, inline_file_idx, default_prefix,
                                                    schema_service, schema_id);
            dom && !dom->children.empty()) {
            return dom;
        }
        std::optional<ContentModelInfo> cm;
        if (!type_name.empty()) {
            cm = schema_service->GetContentModelByType(schema_id, type_name);
            if (!cm) cm = detail::ResolveNamedGroupContentModel(loaded_files, type_name);
        }
        if (!cm) cm = schema_service->GetContentModel(schema_id, elem_name);
        if (cm && !cm->elements.empty()) {
            return detail::BuildFallbackCompositor(*cm);
        }
        return std::nullopt;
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

    bool HasComplexStructure(const std::string& elem_name,
                             const std::string& type_name,
                             pugi::xml_node inline_node = {},
                             std::size_t inline_file_idx = 0) const {
        if (ResolveDomCompositor(elem_name, type_name, inline_node, inline_file_idx).has_value())
            return true;
        return !ResolveAttributes(elem_name, type_name).empty();
    }

    auto BuildDomCompositorJson(const std::string& owner_id,
                                const std::string& comp_id,
                                const DomCompositorNode& comp,
                                int depth,
                                int max_auto_depth,
                                bool on_target_path,
                                bool auto_open_compositors,
                                std::unordered_map<std::string, int>& sibling_counts,
                                std::unordered_set<std::string>& ancestor_types) -> nlohmann::json {
        nlohmann::json children = nlohmann::json::array();
        const std::string next_target =
            (on_target_path && static_cast<size_t>(depth + 1) < target_path.size()) ? target_path[depth + 1] : "";

        for (size_t i = 0; i < comp.children.size(); ++i) {
            const auto& ch = comp.children[i];
            if (ch.is_compositor) {
                std::string sub_id = comp_id + "::" + ch.compositor.kind + std::to_string(i);
                bool sub_has_target = !next_target.empty() && DomCompositorContainsElement(ch.compositor, next_target);
                bool open_sub = auto_open_compositors || sub_has_target || depth < max_auto_depth;
                if (open_sub) {
                    initial_expanded_ids.push_back(sub_id);
                }
                children.push_back(
                    {{"itemKind", "compositor"},
                     {"compositor",
                      BuildDomCompositorJson(owner_id, sub_id, ch.compositor, depth, max_auto_depth, on_target_path,
                                             open_sub, sibling_counts, ancestor_types)}});
                continue;
            }

            if (ch.element.is_wildcard || ch.element.name.empty())
                continue;

            int idx = ++sibling_counts[ch.element.name];
            std::string child_id = owner_id + "/" + ch.element.name + (idx > 1 ? ("#" + std::to_string(idx)) : "");
            bool child_on_path = !next_target.empty() && next_target == ch.element.name;
            children.push_back(
                {{"itemKind", "element"},
                 {"element", BuildElementJson(ch.element, child_id, depth + 1, max_auto_depth, child_on_path,
                                              ancestor_types, ch.inline_xml_node, ch.inline_file_idx)}});
        }

        nlohmann::json out = {
            {"id", comp_id},
            {"kind", comp.kind},
            {"minOccurs", comp.min_occurs},
            {"maxOccurs", comp.max_occurs == kUnbounded ? nlohmann::json(nullptr) : nlohmann::json(comp.max_occurs)},
            {"children", std::move(children)},
        };
        if (!comp.label.empty()) {
            out["label"] = comp.label;
        }
        return out;
    }

    auto BuildElementJson(const ElementInfo& elem,
                          const std::string& node_id,
                          int depth,
                          int max_auto_depth,
                          bool on_target_path,
                          std::unordered_set<std::string>& ancestor_types,
                          pugi::xml_node inline_node = {},
                          std::size_t inline_file_idx = 0) -> nlohmann::json {
        bool is_recursive = !elem.type_name.empty() && ancestor_types.contains(elem.type_name);
        bool has_children = !is_recursive && HasComplexStructure(elem.name, elem.type_name, inline_node, inline_file_idx);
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
            (depth < max_auto_depth || (on_target_path && static_cast<size_t>(depth + 1) <= target_path.size()));

        if (has_children && !elem.type_name.empty() && elem.type_name != elem.name) {
            node["enclosureTypeName"] =
                (!default_prefix.empty() ? (default_prefix + ":") : std::string()) + elem.type_name;
        }

        if (should_expand) {
            bool inserted_guard = false;
            if (!elem.type_name.empty()) {
                inserted_guard = ancestor_types.insert(elem.type_name).second;
            }

            bool auto_open_in_ui =
                (depth == 0) || (on_target_path && static_cast<size_t>(depth + 1) <= target_path.size());
            if (auto_open_in_ui) {
                initial_expanded_ids.push_back(node_id);
            }

            if (auto dom_comp = ResolveDomCompositor(elem.name, elem.type_name, inline_node, inline_file_idx);
                dom_comp.has_value() && !dom_comp->children.empty()) {
                std::string comp_id = node_id + "::" + dom_comp->kind;
                if (auto_open_in_ui) {
                    initial_expanded_ids.push_back(comp_id);
                }
                std::unordered_map<std::string, int> sibling_counts;
                node["compositor"] = BuildDomCompositorJson(node_id, comp_id, *dom_comp, depth, max_auto_depth,
                                                            on_target_path, auto_open_in_ui, sibling_counts,
                                                            ancestor_types);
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
    auto [list_entries, groups_json] =
        detail::BuildOverviewListAndGroups(files, root_els_json, ct_json, st_json, default_prefix);

    nlohmann::json overview = {
        {"schemaId", schema_id},
        {"title", title},
        {"targetNamespace", target_ns},
        {"defaultPrefix", default_prefix},
        {"files", std::move(files_json)},
        {"rootElements", std::move(root_els_json)},
        {"complexTypes", std::move(ct_json)},
        {"simpleTypes", std::move(st_json)},
        {"groups", std::move(groups_json)},
        {"listEntries", std::move(list_entries)},
    };

    GraphBuildContext ctx{schema_service_, schema_id, default_prefix, files};
    for (const auto& seg : element_path) {
        std::string clean = StripIndex(seg);
        if (!clean.empty())
            ctx.target_path.push_back(std::move(clean));
    }

    // If an XSD Text View cursor targeted a complexType / element declaration,
    // find its shortest path from a root element (or fall back to rooting at that complexType).
    std::string effective_root = root_symbol;
    std::string effective_kind = symbol_kind;
    std::string resolved_target_element = target_element;
    if (resolved_target_element.starts_with("group:")) {
        auto gcm = detail::ResolveNamedGroupContentModel(files, resolved_target_element.substr(6));
        resolved_target_element = (gcm && !gcm->elements.empty()) ? gcm->elements[0].name : std::string{};
    }
    if (ctx.target_path.empty() && (!target_type.empty() || !resolved_target_element.empty())) {
        bool found_from_root = false;
        for (const auto& rname : root_elements) {
            auto found = FindPathToXsdTarget(schema_service_, schema_id, rname, target_type, resolved_target_element);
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
            if (!resolved_target_element.empty()) {
                ctx.target_path.push_back(resolved_target_element);
            }
        }
    }

    ElementInfo root_info;
    std::string root_id;

    if ((effective_kind == "complexType" || effective_kind == "simpleType" || effective_kind == "group") &&
        !effective_root.empty()) {
        std::string clean_type = effective_root;
        std::string id_prefix = "ct:";
        if (effective_kind == "simpleType") {
            id_prefix = "st:";
            if (clean_type.starts_with("st:")) clean_type = clean_type.substr(3);
        } else if (effective_kind == "group") {
            id_prefix = "grp:";
            if (clean_type.starts_with("grp:")) clean_type = clean_type.substr(4);
        } else if (clean_type.starts_with("ct:")) {
            clean_type = clean_type.substr(3);
        }
        root_info.name = clean_type;
        root_info.type_name = clean_type;
        if (auto ti = schema_service_->GetTypeInfo(schema_id, clean_type)) {
            root_info.documentation = ti->documentation;
            root_info.source_file = ti->source_file;
            root_info.source_line = ti->source_line;
        }
        root_id = id_prefix + clean_type;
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
    auto files = schema_service_->GetLoadedFiles(schema_id);
    GraphBuildContext ctx{schema_service_, schema_id, default_prefix, files};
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
    if (auto dom_comp = ctx.ResolveDomCompositor(element_name, type_name); dom_comp.has_value() && !dom_comp->children.empty()) {
        // Expand 1 level below the requested node so its children are immediately ready.
        std::string comp_id = node_id + "::" + dom_comp->kind;
        std::unordered_map<std::string, int> sibling_counts;
        out["compositor"] =
            ctx.BuildDomCompositorJson(node_id, comp_id, *dom_comp, 0, 1, false, true, sibling_counts, ancestors);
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

auto SchemaGraphServiceImpl::GenerateSampleXml(const std::string& schema_id, const nlohmann::json& options)
    -> nlohmann::json {
    if (!schema_service_ || !schema_service_->IsSchemaLoaded(schema_id)) {
        return {{"error", "Schema not loaded: " + schema_id}};
    }
    auto opts = detail::SampleXmlOptions::FromJson(options);
    detail::SampleXmlBuilder builder(schema_service_, schema_id, schema_service_->GetTargetNamespace(schema_id),
                                     schema_service_->GetDefaultPrefix(schema_id),
                                     schema_service_->GetLoadedFiles(schema_id), std::move(opts));
    return builder.Generate();
}

}  // namespace xve
