#include "xmlvisualeditor/services/grid_edit_service_impl.h"

#include "grid_edit_helpers.h"
#include "xmlvisualeditor/core/document.h"
#include "xmlvisualeditor/services/document_service.h"

#include <algorithm>
#include <cctype>
#include <string>
#include <string_view>
#include <unordered_map>
#include <vector>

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

struct LookupEngine {
    bool case_sensitive = false;
    bool whole_cell = true;
    std::unordered_map<std::string, std::string> exact_map;
    std::vector<std::pair<std::string, std::string>> sorted_pairs;  // longest key first

    LookupEngine(const std::vector<GridLookupMapping>& mappings, bool cs, bool wc)
        : case_sensitive(cs), whole_cell(wc) {
        for (const auto& m : mappings) {
            if (m.key.empty()) continue;
            const std::string norm = cs ? m.key : ToLowerAscii(m.key);
            exact_map[norm] = m.value;
        }
        sorted_pairs.reserve(exact_map.size());
        for (const auto& [k, v] : exact_map) {
            sorted_pairs.emplace_back(k, v);
        }
        std::sort(sorted_pairs.begin(), sorted_pairs.end(),
                  [](const auto& a, const auto& b) { return a.first.size() > b.first.size(); });
    }

    // Single-pass replacement so A->B and B->C never chain!
    auto Apply(const std::string& input, bool& out_changed) const -> std::string {
        out_changed = false;
        if (exact_map.empty()) return input;

        if (whole_cell) {
            const std::string norm = case_sensitive ? input : ToLowerAscii(input);
            auto it = exact_map.find(norm);
            if (it == exact_map.end()) return input;
            out_changed = (input != it->second);
            return out_changed ? it->second : input;
        }

        const std::string hay = case_sensitive ? input : ToLowerAscii(input);
        std::string out;
        out.reserve(input.size());
        std::size_t pos = 0;
        while (pos < input.size()) {
            bool matched = false;
            for (const auto& [k, v] : sorted_pairs) {
                if (pos + k.size() <= hay.size() && hay.compare(pos, k.size(), k) == 0) {
                    out.append(v);
                    if (input.compare(pos, k.size(), v) != 0) out_changed = true;
                    pos += k.size();
                    matched = true;
                    break;
                }
            }
            if (!matched) {
                out.push_back(input[pos]);
                ++pos;
            }
        }
        return out_changed ? out : input;
    }
};

void LookupRecursive(pugi::xml_node node,
                     const LookupEngine& engine,
                     const std::string& scope_tag,
                     const std::string& scope_attr,
                     bool dry_run,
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
            const std::string next = engine.Apply(attr.value(), changed);
            if (changed) {
                if (!dry_run) attr.set_value(next.c_str());
                ++replaced_count;
            }
        }
    }

    bool has_elem_child = false;
    for (auto c = node.first_child(); c; c = c.next_sibling()) {
        if (c.type() == pugi::node_element) {
            has_elem_child = true;
            LookupRecursive(c, engine, scope_tag, scope_attr, dry_run, replaced_count);
        }
    }

    if (!has_elem_child && !only_attr) {
        if (scope_tag.empty() || MatchesScopeName(node.name(), scope_tag)) {
            const std::string cur = grid_edit::GetElementDirectText(node);
            bool changed = false;
            const std::string next = engine.Apply(cur, changed);
            if (changed) {
                if (!dry_run) grid_edit::SetElementDirectText(node, next);
                ++replaced_count;
            }
        }
    }
}

}  // namespace

auto GridEditServiceImpl::LookupReplace(const std::string& doc_id,
                                        const std::vector<GridReplaceTarget>& targets,
                                        const std::vector<GridLookupMapping>& mappings,
                                        bool case_sensitive,
                                        bool whole_cell,
                                        const std::string& scope_tag,
                                        const std::string& scope_attr,
                                        bool dry_run) -> GridReplaceResult {
    if (mappings.empty()) {
        return {false, 0, {}, "Lookup mapping table cannot be empty"};
    }
    auto* doc = document_service_->GetDocument(doc_id);
    if (!doc || !doc->Root()) {
        return {false, 0, {}, "Document not found"};
    }

    LookupEngine engine(mappings, case_sensitive, whole_cell);
    pugi::xml_node root = doc->Root().PugiNode();
    int replaced_count = 0;

    if (targets.empty()) {
        LookupRecursive(root, engine, scope_tag, scope_attr, dry_run, replaced_count);
    } else {
        for (const auto& t : targets) {
            auto [clean_row, direct_attr] = grid_edit::SplitAttrNodeId(t.row_node_id);
            pugi::xml_node row = grid_edit::ResolveNodeById(root, clean_row);
            if (!row) continue;

            if (t.column_id.empty() && !direct_attr.empty()) {
                pugi::xml_attribute attr = row.attribute(direct_attr.c_str());
                if (!attr) continue;
                bool changed = false;
                const std::string next = engine.Apply(attr.value(), changed);
                if (changed) {
                    if (!dry_run) attr.set_value(next.c_str());
                    ++replaced_count;
                }
                continue;
            }

            const std::string suffix = grid_edit::ExtractColumnSuffix(t.column_id);
            const std::string cur = grid_edit::GetRowCellValue(row, suffix);
            bool changed = false;
            const std::string next = engine.Apply(cur, changed);
            if (changed) {
                if (!dry_run) grid_edit::SetRowCellValue(row, suffix, next);
                ++replaced_count;
            }
        }
    }

    if (dry_run || replaced_count == 0) {
        auto current = document_service_->GetDocumentContent(doc_id);
        return {true, replaced_count, current.value_or(""), {}};
    }

    auto synced = SerializeAndSync(doc_id);
    return {synced.success, replaced_count, std::move(synced.content), std::move(synced.error)};
}

}  // namespace xve
