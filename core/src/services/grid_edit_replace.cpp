#include "xmlvisualeditor/services/grid_edit_service_impl.h"

#include "grid_edit_helpers.h"
#include "xmlvisualeditor/core/document.h"
#include "xmlvisualeditor/services/document_service.h"

#include <algorithm>
#include <cctype>
#include <optional>
#include <regex>
#include <string>
#include <string_view>

namespace xve {

namespace {

auto ToLowerAscii(std::string_view s) -> std::string {
    std::string out(s);
    std::transform(out.begin(), out.end(), out.begin(),
                   [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
    return out;
}

auto StripPrefix(std::string_view name) -> std::string_view {
    const auto colon = name.find(':');
    return colon == std::string_view::npos ? name : name.substr(colon + 1);
}

auto MatchesScopeName(std::string_view actual, const std::string& filter) -> bool {
    if (filter.empty()) return true;
    return actual == filter || StripPrefix(actual) == StripPrefix(filter);
}

struct ReplaceMatcher {
    std::string find_text;
    std::string replace_text;
    bool case_sensitive = false;
    bool whole_cell = false;
    bool use_regex = false;
    std::optional<std::regex> compiled_regex;

    auto Apply(const std::string& input, bool& out_changed) const -> std::string {
        out_changed = false;
        if (find_text.empty()) return input;

        if (use_regex && compiled_regex.has_value()) {
            if (whole_cell) {
                if (!std::regex_match(input, *compiled_regex)) return input;
                const std::string next = std::regex_replace(input, *compiled_regex, replace_text);
                out_changed = (next != input);
                return out_changed ? next : input;
            }
            const std::string next = std::regex_replace(input, *compiled_regex, replace_text);
            out_changed = (next != input);
            return out_changed ? next : input;
        }

        if (whole_cell) {
            const bool match = case_sensitive
                                   ? (input == find_text)
                                   : (ToLowerAscii(input) == ToLowerAscii(find_text));
            if (!match) return input;
            out_changed = (input != replace_text);
            return replace_text;
        }

        const std::string hay = case_sensitive ? input : ToLowerAscii(input);
        const std::string needle = case_sensitive ? find_text : ToLowerAscii(find_text);
        std::string result;
        std::size_t pos = 0;
        while (pos < input.size()) {
            const auto found = hay.find(needle, pos);
            if (found == std::string::npos) {
                result.append(input, pos, std::string::npos);
                break;
            }
            result.append(input, pos, found - pos);
            result.append(replace_text);
            out_changed = true;
            pos = found + find_text.size();
        }
        return out_changed ? result : input;
    }
};

void ReplaceRecursive(pugi::xml_node node,
                      const ReplaceMatcher& matcher,
                      const std::string& scope_tag,
                      const std::string& scope_attr,
                      int& replaced_count) {
    const bool only_tag = !scope_tag.empty() && scope_attr.empty();
    const bool only_attr = !scope_attr.empty();

    if (!only_tag) {
        for (auto attr = node.first_attribute(); attr; attr = attr.next_attribute()) {
            std::string_view name(attr.name());
            if (name == "xmlns" || name.starts_with("xmlns:") || name.starts_with("xsi:")) continue;
            if (only_attr && !MatchesScopeName(name, scope_attr)) continue;
            if (!scope_tag.empty() && !MatchesScopeName(node.name(), scope_tag)) continue;
            bool changed = false;
            const std::string next = matcher.Apply(attr.value(), changed);
            if (changed) {
                attr.set_value(next.c_str());
                ++replaced_count;
            }
        }
    }

    bool has_elem_child = false;
    for (auto c = node.first_child(); c; c = c.next_sibling()) {
        if (c.type() == pugi::node_element) {
            has_elem_child = true;
            ReplaceRecursive(c, matcher, scope_tag, scope_attr, replaced_count);
        }
    }

    if (!has_elem_child && !only_attr) {
        if (scope_tag.empty() || MatchesScopeName(node.name(), scope_tag)) {
            const std::string cur = grid_edit::GetElementDirectText(node);
            bool changed = false;
            const std::string next = matcher.Apply(cur, changed);
            if (changed) {
                grid_edit::SetElementDirectText(node, next);
                ++replaced_count;
            }
        }
    }
}

}  // namespace

auto GridEditServiceImpl::ReplaceValues(const std::string& doc_id,
                                        const std::vector<GridReplaceTarget>& targets,
                                        const std::string& find_text,
                                        const std::string& replace_text,
                                        bool case_sensitive,
                                        bool whole_cell,
                                        bool use_regex,
                                        const std::string& scope_tag,
                                        const std::string& scope_attr) -> GridReplaceResult {
    if (find_text.empty()) {
        return {false, 0, {}, "Find text cannot be empty"};
    }
    auto* doc = document_service_->GetDocument(doc_id);
    if (!doc || !doc->Root()) {
        return {false, 0, {}, "Document not found"};
    }

    ReplaceMatcher matcher{find_text, replace_text, case_sensitive, whole_cell, use_regex, std::nullopt};
    if (use_regex) {
        try {
            auto flags = std::regex_constants::ECMAScript;
            if (!case_sensitive) flags |= std::regex_constants::icase;
            matcher.compiled_regex.emplace(find_text, flags);
        } catch (const std::regex_error& ex) {
            return {false, 0, {}, std::string("Invalid regular expression: ") + ex.what()};
        }
    }

    pugi::xml_node root = doc->Root().PugiNode();
    int replaced_count = 0;

    if (targets.empty()) {
        ReplaceRecursive(root, matcher, scope_tag, scope_attr, replaced_count);
    } else {
        for (const auto& t : targets) {
            auto [clean_row, direct_attr] = grid_edit::SplitAttrNodeId(t.row_node_id);
            pugi::xml_node row = grid_edit::ResolveNodeById(root, clean_row);
            if (!row) continue;

            if (row.type() == pugi::node_comment) {
                bool changed = false;
                const std::string next = matcher.Apply(row.value(), changed);
                if (changed) {
                    row.set_value(grid_edit::SanitizeXmlCommentText(next).c_str());
                    ++replaced_count;
                }
                continue;
            }

            if (t.column_id.empty() && !direct_attr.empty()) {
                pugi::xml_attribute attr = row.attribute(direct_attr.c_str());
                if (!attr) continue;
                bool changed = false;
                const std::string next = matcher.Apply(attr.value(), changed);
                if (changed) {
                    attr.set_value(next.c_str());
                    ++replaced_count;
                }
                continue;
            }

            const std::string suffix = grid_edit::ExtractColumnSuffix(t.column_id);
            const std::string cur = grid_edit::GetRowCellValue(row, suffix);
            bool changed = false;
            const std::string next = matcher.Apply(cur, changed);
            if (changed) {
                grid_edit::SetRowCellValue(row, suffix, next);
                ++replaced_count;
            }
        }
    }

    if (replaced_count == 0) {
        auto current = document_service_->GetDocumentContent(doc_id);
        return {true, 0, current.value_or(""), {}};
    }

    auto synced = SerializeAndSync(doc_id);
    return {synced.success, replaced_count, std::move(synced.content), std::move(synced.error)};
}

}  // namespace xve
