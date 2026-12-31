#include "xmlvisualeditor/core/document.h"
#include "xmlvisualeditor/services/document_service.h"
#include "xmlvisualeditor/services/helper_data_service_impl.h"
#include "xmlvisualeditor/services/schema_service.h"

#include "helper_data_navigation.h"
#include "../schema/sequence_slots.h"

#include <pugixml.hpp>

#include <algorithm>
#include <functional>
#include <limits>
#include <sstream>
#include <string>
#include <unordered_map>
#include <vector>

namespace xve {
namespace {

auto StripPrefix(std::string_view name) -> std::string {
    const auto colon = name.find(':');
    return (colon == std::string_view::npos) ? std::string(name) : std::string(name.substr(colon + 1));
}

auto ResolveStrictSequenceOrder(ISchemaService* schema_service,
                                const std::string& schema_id,
                                const std::vector<std::string>& path) -> std::unordered_map<std::string, size_t> {
    std::unordered_map<std::string, size_t> slots;
    if (!schema_service || path.empty()) {
        return slots;
    }

    std::optional<ContentModelInfo> model;
    if (path.size() > 1) {
        const auto resolved_type = schema_service->ResolveElementTypeByPath(schema_id, path);
        if (!resolved_type.empty()) {
            model = schema_service->GetContentModelByType(schema_id, resolved_type);
        }
    }
    if (!model) {
        model = schema_service->GetContentModel(schema_id, path.back());
    }
    if (!model) {
        return slots;
    }
    return ComputeSequenceSlots(*model);
}

struct ChildGroup {
    size_t slot = std::numeric_limits<size_t>::max();
    size_t original_index = 0;
    std::vector<pugi::xml_node> nodes;  // leading whitespace/comments + element node
};

auto ReorderParentNode(pugi::xml_node parent, const std::unordered_map<std::string, size_t>& slots) -> bool {
    if (slots.empty()) {
        return false;
    }

    std::vector<ChildGroup> groups;
    std::vector<pugi::xml_node> pending_trivia;
    size_t elem_idx = 0;

    for (pugi::xml_node child = parent.first_child(); child; child = child.next_sibling()) {
        if (child.type() == pugi::node_element) {
            ChildGroup group;
            const auto local = StripPrefix(child.name());
            auto it = slots.find(local);
            group.slot = (it != slots.end()) ? it->second : std::numeric_limits<size_t>::max();
            group.original_index = elem_idx++;
            group.nodes = std::move(pending_trivia);
            pending_trivia.clear();
            group.nodes.push_back(child);
            groups.push_back(std::move(group));
        } else {
            pending_trivia.push_back(child);
        }
    }

    if (groups.size() < 2) {
        return false;
    }

    bool already_sorted = true;
    for (size_t i = 1; i < groups.size(); ++i) {
        if (groups[i].slot < groups[i - 1].slot) {
            already_sorted = false;
            break;
        }
    }
    if (already_sorted) {
        return false;
    }

    std::stable_sort(groups.begin(), groups.end(),
                     [](const ChildGroup& a, const ChildGroup& b) { return a.slot < b.slot; });

    for (const auto& group : groups) {
        for (pugi::xml_node node : group.nodes) {
            parent.append_move(node);
        }
    }
    for (pugi::xml_node tail : pending_trivia) {
        parent.append_move(tail);
    }

    return true;
}

}  // namespace

auto HelperDataServiceImpl::ReorderSequenceChildren(const std::string& doc_id,
                                                    const std::string& schema_id,
                                                    const std::vector<std::string>& element_path)
    -> ReorderSequenceResult {
    ReorderSequenceResult result;
    if (doc_id.empty() || schema_id.empty() || !document_service_ || !schema_service_) {
        return result;
    }

    auto content_opt = document_service_->GetDocumentContent(doc_id);
    if (!content_opt || content_opt->empty()) {
        return result;
    }

    // Reparse raw XML into a temporary pugixml document preserving comments & whitespace.
    const std::string& current_xml = *content_opt;
    pugi::xml_document pdoc;
    constexpr unsigned int kParseFlags = pugi::parse_default | pugi::parse_comments | pugi::parse_declaration |
                                         pugi::parse_pi | pugi::parse_doctype | pugi::parse_ws_pcdata;
    if (!pdoc.load_buffer(current_xml.data(), current_xml.size(), kParseFlags)) {
        return result;
    }

    pugi::xml_node root = pdoc.document_element();
    if (!root) {
        return result;
    }

    auto strip_path_index = [](const std::string& seg) -> std::pair<std::string, int> {
        const auto lb = seg.find('[');
        if (lb == std::string::npos) {
            return {seg, 1};
        }
        const auto rb = seg.find(']', lb);
        int idx = 1;
        if (rb != std::string::npos) {
            try {
                idx = std::stoi(seg.substr(lb + 1, rb - lb - 1));
            } catch (...) {
                idx = 1;
            }
        }
        return {seg.substr(0, lb), idx < 1 ? 1 : idx};
    };

    if (!element_path.empty()) {
        pugi::xml_node cur = root;
        auto [root_name, root_idx] = strip_path_index(element_path[0]);
        if (StripPrefix(cur.name()) != root_name) {
            return result;
        }
        std::vector<std::string> clean_path = {root_name};
        for (size_t i = 1; i < element_path.size(); ++i) {
            auto [seg_name, seg_idx] = strip_path_index(element_path[i]);
            int seen = 0;
            pugi::xml_node found;
            for (pugi::xml_node ch = cur.first_child(); ch; ch = ch.next_sibling()) {
                if (ch.type() == pugi::node_element && StripPrefix(ch.name()) == seg_name) {
                    if (++seen == seg_idx) {
                        found = ch;
                        break;
                    }
                }
            }
            if (!found) {
                return result;
            }
            cur = found;
            clean_path.push_back(seg_name);
        }

        const auto slots = ResolveStrictSequenceOrder(schema_service_, schema_id, clean_path);
        if (ReorderParentNode(cur, slots)) {
            result.changed = true;
            result.reordered_parents = 1;
        }
    } else {
        std::vector<std::string> cur_path;
        std::function<void(pugi::xml_node)> walk = [&](pugi::xml_node node) {
            cur_path.push_back(StripPrefix(node.name()));
            const auto slots = ResolveStrictSequenceOrder(schema_service_, schema_id, cur_path);
            if (ReorderParentNode(node, slots)) {
                result.changed = true;
                result.reordered_parents++;
            }
            for (pugi::xml_node ch = node.first_child(); ch; ch = ch.next_sibling()) {
                if (ch.type() == pugi::node_element) {
                    walk(ch);
                }
            }
            cur_path.pop_back();
        };
        walk(root);
    }

    result.success = true;
    if (result.changed) {
        std::ostringstream oss;
        pdoc.save(oss, "", pugi::format_raw);
        result.new_content = oss.str();
        document_service_->UpdateDocumentContent(doc_id, result.new_content);
    } else {
        result.new_content = current_xml;
    }
    return result;
}

}  // namespace xve
