#pragma once

#include "schema_graph_helpers.h"
#include "xmlvisualeditor/services/schema_service.h"

#include <nlohmann/json.hpp>
#include <pugixml.hpp>

#include <fstream>
#include <memory>
#include <optional>
#include <set>
#include <sstream>
#include <string>
#include <string_view>
#include <unordered_map>
#include <unordered_set>
#include <vector>

namespace xve::detail {

struct DomChildItem;

struct DomCompositorNode {
    std::string kind;   // "sequence", "choice", "all", "group"
    std::string label;  // non-empty for kind == "group" (e.g. "fews:GridProjection")
    int min_occurs = 1;
    int max_occurs = 1;
    std::vector<DomChildItem> children;
};

struct DomChildItem {
    bool is_compositor = false;
    ElementInfo element;
    pugi::xml_node inline_xml_node;
    std::size_t inline_file_idx = 0;
    DomCompositorNode compositor;
};

struct XsdFileEntry {
    std::string path;
    std::vector<std::size_t> line_starts;
    std::unique_ptr<pugi::xml_document> doc;
};

struct XsdNodeRef {
    pugi::xml_node node;
    std::size_t file_idx = 0;
};

class XsdDomIndex {
  public:
    explicit XsdDomIndex(const std::vector<std::string>& loaded_files) {
        files_.reserve(loaded_files.size());
        for (const auto& fpath : loaded_files) {
            if (fpath.empty()) continue;
            std::ifstream ifs(fpath, std::ios::binary);
            if (!ifs) continue;
            std::ostringstream oss;
            oss << ifs.rdbuf();
            std::string raw = oss.str();

            auto entry = XsdFileEntry{};
            entry.path = fpath;
            entry.line_starts.push_back(0);
            for (std::size_t i = 0; i < raw.size(); ++i) {
                if (raw[i] == '\n') entry.line_starts.push_back(i + 1);
            }
            entry.doc = std::make_unique<pugi::xml_document>();
            if (!entry.doc->load_buffer(raw.data(), raw.size(), pugi::parse_default)) continue;

            const std::size_t file_idx = files_.size();
            pugi::xml_node root = entry.doc->document_element();
            if (root && LocalName(root.name()) == "schema") {
                for (auto ch = root.first_child(); ch; ch = ch.next_sibling()) {
                    if (ch.type() != pugi::node_element) continue;
                    const auto local = LocalName(ch.name());
                    const std::string name = ch.attribute("name").as_string();
                    if (name.empty()) continue;
                    if (local == "complexType") {
                        complex_types_.try_emplace(name, XsdNodeRef{ch, file_idx});
                    } else if (local == "group") {
                        groups_.try_emplace(name, XsdNodeRef{ch, file_idx});
                    } else if (local == "element") {
                        global_elements_.try_emplace(name, XsdNodeRef{ch, file_idx});
                    }
                }
            }
            files_.push_back(std::move(entry));
        }
    }

    auto BuildCompositorFor(const std::string& elem_name,
                            const std::string& type_name,
                            pugi::xml_node inline_elem_node,
                            std::size_t inline_file_idx,
                            const std::string& default_prefix,
                            ISchemaService* schema_service,
                            const std::string& schema_id) const -> std::optional<DomCompositorNode> {
        if (files_.empty()) return std::nullopt;

        // 1. Anonymous inline <complexType> directly inside the element declaration
        if (inline_elem_node) {
            for (auto ch = inline_elem_node.first_child(); ch; ch = ch.next_sibling()) {
                if (ch.type() == pugi::node_element && LocalName(ch.name()) == "complexType") {
                    std::unordered_set<std::string> visited_types;
                    std::unordered_set<std::string> visited_groups;
                    return BuildFromComplexType(ch, inline_file_idx, default_prefix, schema_service, schema_id,
                                                visited_types, visited_groups);
                }
            }
        }

        // 2. Named complexType
        if (!type_name.empty()) {
            if (auto it = complex_types_.find(type_name); it != complex_types_.end()) {
                std::unordered_set<std::string> visited_types;
                std::unordered_set<std::string> visited_groups;
                return BuildFromComplexType(it->second.node, it->second.file_idx, default_prefix, schema_service,
                                            schema_id, visited_types, visited_groups);
            }
            // 3. Named group rooted directly in Diagram View (e.g. opened from List View)
            if (auto git = groups_.find(type_name); git != groups_.end()) {
                std::unordered_set<std::string> visited_groups{type_name};
                return BuildGroupBody(git->second.node, git->second.file_idx, default_prefix, schema_service, schema_id,
                                      visited_groups);
            }
        }

        // 4. Global element with inline <complexType> or referenced type
        if (!elem_name.empty()) {
            if (auto eit = global_elements_.find(elem_name); eit != global_elements_.end()) {
                for (auto ch = eit->second.node.first_child(); ch; ch = ch.next_sibling()) {
                    if (ch.type() == pugi::node_element && LocalName(ch.name()) == "complexType") {
                        std::unordered_set<std::string> visited_types;
                        std::unordered_set<std::string> visited_groups;
                        return BuildFromComplexType(ch, eit->second.file_idx, default_prefix, schema_service, schema_id,
                                                    visited_types, visited_groups);
                    }
                }
                const std::string ref_type = std::string(LocalName(eit->second.node.attribute("type").as_string()));
                if (!ref_type.empty() && ref_type != type_name) {
                    if (auto it = complex_types_.find(ref_type); it != complex_types_.end()) {
                        std::unordered_set<std::string> visited_types;
                        std::unordered_set<std::string> visited_groups;
                        return BuildFromComplexType(it->second.node, it->second.file_idx, default_prefix,
                                                    schema_service, schema_id, visited_types, visited_groups);
                    }
                }
            }
        }

        return std::nullopt;
    }

    auto HasComplexStructure(const std::string& elem_name,
                             const std::string& type_name,
                             pugi::xml_node inline_elem_node) const -> bool {
        if (inline_elem_node) {
            for (auto ch = inline_elem_node.first_child(); ch; ch = ch.next_sibling()) {
                if (ch.type() == pugi::node_element && LocalName(ch.name()) == "complexType") {
                    return true;
                }
            }
        }
        if (!type_name.empty()) {
            if (complex_types_.contains(type_name) || groups_.contains(type_name)) return true;
        }
        if (!elem_name.empty()) {
            if (auto eit = global_elements_.find(elem_name); eit != global_elements_.end()) {
                for (auto ch = eit->second.node.first_child(); ch; ch = ch.next_sibling()) {
                    if (ch.type() == pugi::node_element && LocalName(ch.name()) == "complexType") {
                        return true;
                    }
                }
            }
        }
        return false;
    }

    auto IsAbstractType(const std::string& type_name) const -> bool {
        auto it = complex_types_.find(type_name);
        if (it == complex_types_.end()) return false;
        return std::string_view(it->second.node.attribute("abstract").as_string()) == "true";
    }

    auto FindNonAbstractSubtype(const std::string& base_type_name) const -> std::string {
        for (const auto& [name, ref] : complex_types_) {
            if (std::string_view(ref.node.attribute("abstract").as_string()) == "true") continue;
            for (auto ch = ref.node.first_child(); ch; ch = ch.next_sibling()) {
                if (ch.type() != pugi::node_element || LocalName(ch.name()) != "complexContent") continue;
                for (auto sub = ch.first_child(); sub; sub = sub.next_sibling()) {
                    if (sub.type() != pugi::node_element) continue;
                    const auto sl = LocalName(sub.name());
                    if ((sl == "extension" || sl == "restriction") &&
                        LocalName(sub.attribute("base").as_string()) == base_type_name) {
                        return name;
                    }
                }
            }
        }
        return {};
    }

  private:
    std::vector<XsdFileEntry> files_;
    std::unordered_map<std::string, XsdNodeRef> complex_types_;
    std::unordered_map<std::string, XsdNodeRef> groups_;
    std::unordered_map<std::string, XsdNodeRef> global_elements_;

    auto BuildFromComplexType(pugi::xml_node ct_node,
                              std::size_t file_idx,
                              const std::string& default_prefix,
                              ISchemaService* schema_service,
                              const std::string& schema_id,
                              std::unordered_set<std::string>& visited_types,
                              std::unordered_set<std::string>& visited_groups) const
        -> std::optional<DomCompositorNode> {
        const std::string ct_name = ct_node.attribute("name").as_string();
        if (!ct_name.empty()) {
            if (!visited_types.insert(ct_name).second) return std::nullopt;
        }

        // Direct compositor or group child
        for (auto ch = ct_node.first_child(); ch; ch = ch.next_sibling()) {
            if (ch.type() != pugi::node_element) continue;
            const auto local = LocalName(ch.name());
            if (local == "sequence" || local == "choice" || local == "all") {
                return ParseCompositorNode(ch, file_idx, default_prefix, schema_service, schema_id, visited_groups);
            }
            if (local == "group") {
                return ParseGroupRefNode(ch, file_idx, default_prefix, schema_service, schema_id, visited_groups);
            }
            if (local == "complexContent") {
                for (auto sub = ch.first_child(); sub; sub = sub.next_sibling()) {
                    if (sub.type() != pugi::node_element) continue;
                    const auto sl = LocalName(sub.name());
                    if (sl != "extension" && sl != "restriction") continue;

                    std::optional<DomCompositorNode> base_comp;
                    if (sl == "extension") {
                        const std::string base_name = std::string(LocalName(sub.attribute("base").as_string()));
                        if (auto bit = complex_types_.find(base_name); bit != complex_types_.end()) {
                            base_comp = BuildFromComplexType(bit->second.node, bit->second.file_idx, default_prefix,
                                                             schema_service, schema_id, visited_types, visited_groups);
                        }
                    }

                    std::optional<DomCompositorNode> derived_comp;
                    for (auto dc = sub.first_child(); dc; dc = dc.next_sibling()) {
                        if (dc.type() != pugi::node_element) continue;
                        const auto dl = LocalName(dc.name());
                        if (dl == "sequence" || dl == "choice" || dl == "all") {
                            derived_comp = ParseCompositorNode(dc, file_idx, default_prefix, schema_service, schema_id,
                                                               visited_groups);
                            break;
                        }
                        if (dl == "group") {
                            derived_comp = ParseGroupRefNode(dc, file_idx, default_prefix, schema_service, schema_id,
                                                             visited_groups);
                            break;
                        }
                    }

                    if (base_comp && derived_comp) {
                        if (base_comp->kind == "sequence" && derived_comp->kind == "sequence" &&
                            base_comp->min_occurs == 1 && base_comp->max_occurs == 1 &&
                            derived_comp->min_occurs == 1 && derived_comp->max_occurs == 1) {
                            for (auto& item : derived_comp->children) {
                                base_comp->children.push_back(std::move(item));
                            }
                            return base_comp;
                        }
                        DomCompositorNode merged;
                        merged.kind = "sequence";
                        DomChildItem b_item;
                        b_item.is_compositor = true;
                        b_item.compositor = std::move(*base_comp);
                        DomChildItem d_item;
                        d_item.is_compositor = true;
                        d_item.compositor = std::move(*derived_comp);
                        merged.children.push_back(std::move(b_item));
                        merged.children.push_back(std::move(d_item));
                        return merged;
                    }
                    return derived_comp ? derived_comp : base_comp;
                }
            }
        }
        return std::nullopt;
    }

    auto BuildGroupBody(pugi::xml_node group_node,
                        std::size_t file_idx,
                        const std::string& default_prefix,
                        ISchemaService* schema_service,
                        const std::string& schema_id,
                        std::unordered_set<std::string>& visited_groups) const -> std::optional<DomCompositorNode> {
        for (auto ch = group_node.first_child(); ch; ch = ch.next_sibling()) {
            if (ch.type() != pugi::node_element) continue;
            const auto local = LocalName(ch.name());
            if (local == "sequence" || local == "choice" || local == "all") {
                return ParseCompositorNode(ch, file_idx, default_prefix, schema_service, schema_id, visited_groups);
            }
        }
        return std::nullopt;
    }

    auto ParseGroupRefNode(pugi::xml_node ref_node,
                           std::size_t /*file_idx*/,
                           const std::string& default_prefix,
                           ISchemaService* schema_service,
                           const std::string& schema_id,
                           std::unordered_set<std::string>& visited_groups) const -> std::optional<DomCompositorNode> {
        const std::string raw_ref = ref_node.attribute("ref").as_string();
        const std::string group_name = std::string(LocalName(raw_ref));
        if (group_name.empty()) return std::nullopt;
        auto git = groups_.find(group_name);
        if (git == groups_.end() || visited_groups.contains(group_name)) return std::nullopt;

        visited_groups.insert(group_name);
        auto body = BuildGroupBody(git->second.node, git->second.file_idx, default_prefix, schema_service, schema_id,
                                   visited_groups);
        visited_groups.erase(group_name);
        if (!body || body->children.empty()) return std::nullopt;

        DomCompositorNode pill;
        pill.kind = "group";
        pill.label = (!default_prefix.empty() && raw_ref.find(':') == std::string::npos)
                         ? (default_prefix + ":" + group_name)
                         : (!raw_ref.empty() ? raw_ref : group_name);
        pill.min_occurs = ParseOccurs(ref_node.attribute("minOccurs").as_string(), 1);
        pill.max_occurs = ParseOccurs(ref_node.attribute("maxOccurs").as_string(), 1);
        DomChildItem body_item;
        body_item.is_compositor = true;
        body_item.compositor = std::move(*body);
        pill.children.push_back(std::move(body_item));
        return pill;
    }

    auto ParseElementNode(pugi::xml_node el_node,
                          std::size_t file_idx,
                          ISchemaService* schema_service,
                          const std::string& schema_id) const -> DomChildItem {
        DomChildItem item;
        item.is_compositor = false;
        item.inline_xml_node = el_node;
        item.inline_file_idx = file_idx;

        ElementInfo ei;
        ei.min_occurs = ParseOccurs(el_node.attribute("minOccurs").as_string(), 1);
        ei.max_occurs = ParseOccurs(el_node.attribute("maxOccurs").as_string(), 1);
        ei.nillable = std::string_view(el_node.attribute("nillable").as_string()) == "true";
        ei.default_value = el_node.attribute("default").as_string();
        ei.fixed_value = el_node.attribute("fixed").as_string();
        ei.documentation = ExtractDirectDocumentation(el_node);
        ei.source_file = files_[file_idx].path;
        ei.source_line = ComputeLineForOffset(files_[file_idx].line_starts, el_node.offset_debug());

        const std::string raw_name = el_node.attribute("name").as_string();
        const std::string raw_ref = el_node.attribute("ref").as_string();
        if (!raw_name.empty()) {
            ei.name = raw_name;
            ei.type_name = std::string(LocalName(el_node.attribute("type").as_string()));
        } else if (!raw_ref.empty()) {
            ei.name = std::string(LocalName(raw_ref));
            if (auto git = global_elements_.find(ei.name); git != global_elements_.end()) {
                ei.type_name = std::string(LocalName(git->second.node.attribute("type").as_string()));
                if (ei.documentation.empty()) {
                    ei.documentation = ExtractDirectDocumentation(git->second.node);
                }
                item.inline_xml_node = git->second.node;
                item.inline_file_idx = git->second.file_idx;
            } else if (schema_service) {
                if (auto info = schema_service->GetElementInfo(schema_id, ei.name)) {
                    ei.type_name = info->type_name;
                    if (ei.documentation.empty()) ei.documentation = info->documentation;
                }
            }
        }
        item.element = std::move(ei);
        return item;
    }

    auto ParseCompositorNode(pugi::xml_node comp_node,
                             std::size_t file_idx,
                             const std::string& default_prefix,
                             ISchemaService* schema_service,
                             const std::string& schema_id,
                             std::unordered_set<std::string>& visited_groups) const -> DomCompositorNode {
        DomCompositorNode node;
        node.kind = std::string(LocalName(comp_node.name()));
        node.min_occurs = ParseOccurs(comp_node.attribute("minOccurs").as_string(), 1);
        node.max_occurs = ParseOccurs(comp_node.attribute("maxOccurs").as_string(), 1);

        for (auto ch = comp_node.first_child(); ch; ch = ch.next_sibling()) {
            if (ch.type() != pugi::node_element) continue;
            const auto local = LocalName(ch.name());
            if (local == "element") {
                auto item = ParseElementNode(ch, file_idx, schema_service, schema_id);
                if (!item.element.name.empty()) {
                    node.children.push_back(std::move(item));
                }
            } else if (local == "sequence" || local == "choice" || local == "all") {
                auto sub = ParseCompositorNode(ch, file_idx, default_prefix, schema_service, schema_id, visited_groups);
                if (!sub.children.empty()) {
                    DomChildItem item;
                    item.is_compositor = true;
                    item.compositor = std::move(sub);
                    node.children.push_back(std::move(item));
                }
            } else if (local == "group") {
                if (auto grp = ParseGroupRefNode(ch, file_idx, default_prefix, schema_service, schema_id,
                                                 visited_groups)) {
                    DomChildItem item;
                    item.is_compositor = true;
                    item.compositor = std::move(*grp);
                    node.children.push_back(std::move(item));
                }
            }
        }
        return node;
    }
};

inline bool DomCompositorContainsElement(const DomCompositorNode& comp, std::string_view target_name) {
    if (target_name.empty()) return false;
    for (const auto& ch : comp.children) {
        if (ch.is_compositor) {
            if (DomCompositorContainsElement(ch.compositor, target_name)) return true;
        } else if (ch.element.name == target_name) {
            return true;
        }
    }
    return false;
}

/// Fallback compositor tree built from `ContentModelInfo` when schemas are loaded from in-memory strings.
inline auto BuildFallbackCompositor(const ContentModelInfo& cm) -> DomCompositorNode {
    DomCompositorNode root;
    root.kind = (cm.model_type == "choice" || cm.model_type == "all") ? cm.model_type : "sequence";
    root.min_occurs = cm.min_occurs;
    root.max_occurs = cm.max_occurs;

    std::unordered_map<std::string, const SequenceGroupInfo*> seq_by_rep;
    for (const auto& sg : cm.sequence_groups) {
        if (!sg.elements.empty()) seq_by_rep[sg.elements[0].name] = &sg;
    }

    auto make_elem_item = [](const ElementInfo& e) {
        DomChildItem item;
        item.is_compositor = false;
        item.element = e;
        return item;
    };

    if (root.kind == "choice" && !cm.choice_groups.empty()) {
        for (const auto& name : cm.choice_groups.back()) {
            if (auto sit = seq_by_rep.find(name); sit != seq_by_rep.end()) {
                DomChildItem seq_item;
                seq_item.is_compositor = true;
                seq_item.compositor.kind = "sequence";
                for (const auto& se : sit->second->elements) {
                    if (!se.is_wildcard && !se.name.empty()) seq_item.compositor.children.push_back(make_elem_item(se));
                }
                root.children.push_back(std::move(seq_item));
            } else {
                for (const auto& e : cm.elements) {
                    if (e.name == name) {
                        root.children.push_back(make_elem_item(e));
                        break;
                    }
                }
            }
        }
        return root;
    }

    std::unordered_map<std::string, size_t> elem_to_cg;
    for (size_t gi = 0; gi < cm.choice_groups.size(); ++gi) {
        for (const auto& name : cm.choice_groups[gi]) {
            elem_to_cg[name] = gi;
            if (auto sit = seq_by_rep.find(name); sit != seq_by_rep.end()) {
                for (const auto& se : sit->second->elements) elem_to_cg[se.name] = gi;
            }
        }
    }

    std::unordered_set<size_t> emitted;
    for (const auto& e : cm.elements) {
        if (e.is_wildcard || e.name.empty()) continue;
        auto it = elem_to_cg.find(e.name);
        if (it != elem_to_cg.end() && root.kind != "choice") {
            size_t gi = it->second;
            if (!emitted.insert(gi).second) continue;
            DomChildItem c_item;
            c_item.is_compositor = true;
            c_item.compositor.kind = "choice";
            if (gi < cm.choice_groups_occurrences.size()) {
                c_item.compositor.min_occurs = cm.choice_groups_occurrences[gi].first;
                c_item.compositor.max_occurs = cm.choice_groups_occurrences[gi].second;
            }
            for (const auto& alt : cm.choice_groups[gi]) {
                if (auto sit = seq_by_rep.find(alt); sit != seq_by_rep.end()) {
                    DomChildItem seq_item;
                    seq_item.is_compositor = true;
                    seq_item.compositor.kind = "sequence";
                    for (const auto& se : sit->second->elements) {
                        if (!se.is_wildcard && !se.name.empty()) {
                            seq_item.compositor.children.push_back(make_elem_item(se));
                        }
                    }
                    c_item.compositor.children.push_back(std::move(seq_item));
                } else {
                    for (const auto& ce : cm.elements) {
                        if (ce.name == alt) {
                            c_item.compositor.children.push_back(make_elem_item(ce));
                            break;
                        }
                    }
                }
            }
            root.children.push_back(std::move(c_item));
            continue;
        }
        root.children.push_back(make_elem_item(e));
    }
    return root;
}

}  // namespace xve::detail
