#pragma once

#include "xmlvisualeditor/services/xml_compare_types.h"

#include <pugixml.hpp>

#include <algorithm>
#include <cctype>
#include <sstream>
#include <string>
#include <string_view>
#include <unordered_map>
#include <utility>
#include <vector>

namespace xve::compare_detail {

inline auto BuildLineStarts(std::string_view text) -> std::vector<std::size_t> {
    std::vector<std::size_t> starts;
    starts.push_back(0);
    for (std::size_t i = 0; i < text.size(); ++i) {
        if (text[i] == '\n') starts.push_back(i + 1);
    }
    return starts;
}

inline auto OffsetToLine(const std::vector<std::size_t>& starts, std::ptrdiff_t offset) -> int {
    if (offset < 0 || starts.empty()) return 1;
    auto it = std::upper_bound(starts.begin(), starts.end(), static_cast<std::size_t>(offset));
    if (it != starts.begin()) --it;
    return static_cast<int>(it - starts.begin()) + 1;
}

inline auto ToLowerAscii(std::string_view s) -> std::string {
    std::string out(s);
    std::transform(out.begin(), out.end(), out.begin(),
                   [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
    return out;
}

inline auto StripPrefix(std::string_view name) -> std::string {
    const auto pos = name.find(':');
    return pos == std::string_view::npos ? std::string(name) : std::string(name.substr(pos + 1));
}

inline auto NormalizeWs(std::string_view raw, const std::string& mode) -> std::string {
    if (mode == "as-is") return std::string(raw);
    if (mode == "strip") {
        std::string out;
        out.reserve(raw.size());
        for (unsigned char ch : raw) {
            if (!std::isspace(ch)) out.push_back(static_cast<char>(ch));
        }
        return out;
    }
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

inline auto NormalizeName(std::string_view name, const XmlCompareOptions& opts) -> std::string {
    std::string s = (opts.ignore_prefixes || opts.ignore_namespace) ? StripPrefix(name) : std::string(name);
    if (opts.ignore_case && !opts.preserve_node_name_case) s = ToLowerAscii(s);
    return s;
}

inline auto NormalizeVal(std::string_view val, const XmlCompareOptions& opts) -> std::string {
    std::string s = NormalizeWs(val, opts.whitespace_mode);
    if (opts.ignore_case) s = ToLowerAscii(s);
    return s;
}

inline auto SerializeNodeXml(pugi::xml_node node) -> std::string {
    if (!node) return {};
    std::ostringstream oss;
    node.print(oss, "  ", pugi::format_indent);
    std::string s = oss.str();
    while (!s.empty() && (s.back() == '\n' || s.back() == '\r')) s.pop_back();
    return s;
}

inline auto ExtractDirectText(pugi::xml_node node, const XmlCompareOptions& opts) -> std::string {
    std::string out;
    for (auto c = node.first_child(); c; c = c.next_sibling()) {
        if (c.type() == pugi::node_pcdata) {
            out.append(c.value());
        } else if (c.type() == pugi::node_cdata && !opts.ignore_cdata) {
            out.append(c.value());
        }
    }
    return NormalizeWs(out, opts.whitespace_mode == "as-is" ? "as-is" : "normalize");
}

inline auto ComputeKeyAttr(pugi::xml_node elem) -> std::string {
    static constexpr const char* kKeyAttrs[] = {"locationId", "id", "name", "key", "code"};
    for (const char* attr_name : kKeyAttrs) {
        if (auto a = elem.attribute(attr_name); a && a.value()[0] != '\0') {
            return std::string(attr_name) + "=" + a.value();
        }
    }
    return {};
}

struct ChildEntry {
    pugi::xml_node node;
    std::string node_id;
    std::string norm_name;
    std::string key_attr;
    int elem_index = -1;
};

inline auto CollectChildren(pugi::xml_node parent, const std::string& parent_id, const XmlCompareOptions& opts)
    -> std::vector<ChildEntry> {
    std::unordered_map<std::string_view, int> total_by_name;
    for (auto c = parent.first_child(); c; c = c.next_sibling()) {
        if (c.type() == pugi::node_element) ++total_by_name[c.name()];
    }
    std::unordered_map<std::string_view, int> run_by_name;
    int comment_idx = 0;
    int elem_idx = 0;
    std::vector<ChildEntry> out;
    for (auto c = parent.first_child(); c; c = c.next_sibling()) {
        if (c.type() == pugi::node_element) {
            std::string_view nm(c.name());
            const int idx = ++run_by_name[nm];
            std::string nid = parent_id + "/" + std::string(nm);
            if (total_by_name[nm] > 1) nid += "[" + std::to_string(idx) + "]";
            out.push_back({c, std::move(nid), NormalizeName(nm, opts), ComputeKeyAttr(c), elem_idx++});
        } else if (c.type() == pugi::node_comment && !opts.ignore_comments) {
            ++comment_idx;
            out.push_back({c, parent_id + "/#comment[" + std::to_string(comment_idx) + "]", "#comment", {}, -1});
        } else if (c.type() == pugi::node_pi && !opts.ignore_pi) {
            out.push_back({c, parent_id + "/?pi", std::string("?") + c.name(), {}, -1});
        }
    }
    return out;
}

inline auto CollectFilteredAttrs(pugi::xml_node elem, const XmlCompareOptions& opts)
    -> std::vector<std::pair<std::string, std::string>> {
    std::vector<std::pair<std::string, std::string>> out;
    if (opts.ignore_attributes) return out;
    for (auto a = elem.first_attribute(); a; a = a.next_attribute()) {
        std::string_view nm(a.name());
        if (opts.ignore_namespace && (nm == "xmlns" || nm.starts_with("xmlns:") || nm.starts_with("xsi:"))) {
            continue;
        }
        out.emplace_back(a.name(), a.value());
    }
    return out;
}

}  // namespace xve::compare_detail
