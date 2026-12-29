#include "xmlvisualeditor/services/document_service_impl.h"

#include <pugixml.hpp>

#include <algorithm>
#include <cctype>
#include <sstream>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

namespace xve {

namespace {

auto AttributeSortRank(std::string_view name) -> int {
    if (name == "xmlns") return 0;
    if (name.starts_with("xmlns:")) return 1;
    if (name.starts_with("xsi:")) return 2;
    return 3;
}

auto NormalizeTextWhitespace(std::string_view raw) -> std::string {
    std::string out;
    out.reserve(raw.size());
    bool in_ws = false;
    for (unsigned char ch : raw) {
        if (std::isspace(ch)) {
            if (!out.empty()) in_ws = true;
        } else {
            if (in_ws) {
                out.push_back(' ');
                in_ws = false;
            }
            out.push_back(static_cast<char>(ch));
        }
    }
    return out;
}

void CanonicalizeNode(pugi::xml_node node, const CanonicalizeOptions& options) {
    if (node.type() == pugi::node_element && options.sort_attributes) {
        std::vector<std::pair<std::string, std::string>> attrs;
        for (auto a = node.first_attribute(); a; a = a.next_attribute()) {
            attrs.emplace_back(a.name(), a.value());
        }
        if (attrs.size() > 1) {
            std::sort(attrs.begin(), attrs.end(), [](const auto& lhs, const auto& rhs) {
                const int r1 = AttributeSortRank(lhs.first);
                const int r2 = AttributeSortRank(rhs.first);
                if (r1 != r2) return r1 < r2;
                return lhs.first < rhs.first;
            });
            while (node.first_attribute()) {
                node.remove_attribute(node.first_attribute());
            }
            for (const auto& [k, v] : attrs) {
                node.append_attribute(k.c_str()).set_value(v.c_str());
            }
        }
    }

    std::vector<pugi::xml_node> to_remove;
    bool has_elem_child = false;
    for (auto child = node.first_child(); child; child = child.next_sibling()) {
        if (child.type() == pugi::node_comment && options.ignore_comments) {
            to_remove.push_back(child);
            continue;
        }
        if (child.type() == pugi::node_element) {
            has_elem_child = true;
        }
    }
    for (auto rem : to_remove) {
        node.remove_child(rem);
    }

    std::vector<pugi::xml_node> empty_text_nodes;
    for (auto child = node.first_child(); child; child = child.next_sibling()) {
        if (child.type() == pugi::node_element) {
            CanonicalizeNode(child, options);
        } else if (child.type() == pugi::node_pcdata && options.normalize_whitespace) {
            const std::string norm = NormalizeTextWhitespace(child.value());
            if (norm.empty() && has_elem_child) {
                empty_text_nodes.push_back(child);
            } else {
                child.set_value(norm.c_str());
            }
        }
    }
    for (auto rem : empty_text_nodes) {
        node.remove_child(rem);
    }
}

}  // namespace

auto DocumentServiceImpl::CanonicalizeXml(std::string_view xml_content,
                                          const CanonicalizeOptions& options) -> CanonicalizeResult {
    CanonicalizeResult res;
    pugi::xml_document doc;
    const unsigned int flags =
        pugi::parse_default | pugi::parse_comments | pugi::parse_pi | pugi::parse_declaration;
    const pugi::xml_parse_result parse_res = doc.load_buffer(xml_content.data(), xml_content.size(), flags);
    if (!parse_res) {
        res.error = std::string("XML parse error: ") + parse_res.description();
        return res;
    }

    // Remove top-level comments if requested, and canonicalize all children.
    std::vector<pugi::xml_node> top_remove;
    for (auto child = doc.first_child(); child; child = child.next_sibling()) {
        if (child.type() == pugi::node_comment && options.ignore_comments) {
            top_remove.push_back(child);
        } else if (child.type() == pugi::node_element) {
            CanonicalizeNode(child, options);
        }
    }
    for (auto rem : top_remove) {
        doc.remove_child(rem);
    }

    std::ostringstream oss;
    const std::string indent = options.indent.empty() ? "  " : options.indent;
    doc.save(oss, indent.c_str(), pugi::format_indent);
    res.success = true;
    res.content = oss.str();
    return res;
}

}  // namespace xve
