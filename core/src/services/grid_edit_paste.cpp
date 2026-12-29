#include "xmlvisualeditor/services/grid_edit_service_impl.h"

#include "grid_edit_helpers.h"
#include "xmlvisualeditor/core/document.h"
#include "xmlvisualeditor/services/document_service.h"

#include <algorithm>
#include <cctype>
#include <cstdlib>
#include <string>
#include <vector>

namespace xve {

namespace {

auto TryParseDouble(const std::string& s, double& out) -> bool {
    if (s.empty()) return false;
    char* end = nullptr;
    out = std::strtod(s.c_str(), &end);
    if (end == s.c_str()) return false;
    while (*end != '\0' && std::isspace(static_cast<unsigned char>(*end))) ++end;
    return *end == '\0';
}

auto ToLowerAscii(const std::string& s) -> std::string {
    std::string out = s;
    for (char& ch : out) {
        ch = static_cast<char>(std::tolower(static_cast<unsigned char>(ch)));
    }
    return out;
}

}  // namespace

auto GridEditServiceImpl::PasteXml(const std::string& doc_id,
                                   const std::string& xml_text,
                                   const std::string& target_row_node_id,
                                   const std::string& target_column_id,
                                   const std::string& position) -> GridEditResult {
    auto* doc = document_service_->GetDocument(doc_id);
    if (!doc || !doc->Root()) return {false, {}, "Document not found"};

    // Strip optional leading XML declaration (<?xml ...?>) so copied full documents paste cleanly.
    std::string_view cleaned = xml_text;
    while (!cleaned.empty() && std::isspace(static_cast<unsigned char>(cleaned.front()))) {
        cleaned.remove_prefix(1);
    }
    if (cleaned.starts_with("<?xml")) {
        const auto decl_end = cleaned.find("?>");
        if (decl_end != std::string_view::npos) {
            cleaned.remove_prefix(decl_end + 2);
        }
    }

    const std::string wrapped = "<__xve_paste_root__>" + std::string(cleaned) + "</__xve_paste_root__>";
    pugi::xml_document frag_doc;
    const pugi::xml_parse_result parsed = frag_doc.load_string(wrapped.c_str());
    if (!parsed) {
        return {false, {}, std::string("Invalid XML clipboard fragment: ") + parsed.description()};
    }

    pugi::xml_node frag_root = frag_doc.first_child();
    std::vector<pugi::xml_node> frag_elems;
    for (pugi::xml_node ch = frag_root.first_child(); ch; ch = ch.next_sibling()) {
        if (ch.type() == pugi::node_element) frag_elems.push_back(ch);
    }
    if (frag_elems.empty()) {
        return {false, {}, "No XML elements found in clipboard fragment"};
    }

    pugi::xml_node root = doc->Root().PugiNode();
    const bool target_is_group = grid_edit::IsGroupNodeId(target_row_node_id);
    auto [clean_target, ignored_attr] = grid_edit::SplitAttrNodeId(target_row_node_id);
    (void)ignored_attr;
    pugi::xml_node target = clean_target.empty() ? root : grid_edit::ResolveNodeById(root, clean_target);
    if (!target) return {false, {}, "Paste target node not found: " + target_row_node_id};

    // Case 1: Pasting into a table cell column (`target_column_id` set)
    const std::string col_suffix = grid_edit::ExtractColumnSuffix(target_column_id);
    if (!col_suffix.empty()) {
        // 1a. Single matching complex element -> replace that child element
        if (col_suffix[0] != '@' && col_suffix != "Abc" && col_suffix != "(value)" &&
            frag_elems.size() == 1 && col_suffix == frag_elems[0].name() &&
            frag_elems[0].first_child().type() == pugi::node_element) {
            pugi::xml_node existing = target.child(col_suffix.c_str());
            if (existing) {
                target.insert_copy_after(frag_elems[0], existing);
                target.remove_child(existing);
            } else {
                target.append_copy(frag_elems[0]);
            }
            return SerializeAndSync(doc_id);
        }

        // 1b. One or more scalar XML elements (e.g. copied from another column like <xCellSize>)
        //     -> paste their text values downward into consecutive rows of the target column!
        bool all_scalar = true;
        for (pugi::xml_node el : frag_elems) {
            for (pugi::xml_node ch = el.first_child(); ch; ch = ch.next_sibling()) {
                if (ch.type() == pugi::node_element) {
                    all_scalar = false;
                    break;
                }
            }
            if (!all_scalar) break;
        }
        if (all_scalar) {
            pugi::xml_node parent = target.parent();
            std::vector<pugi::xml_node> rows;
            std::size_t start_idx = 0;
            if (parent && parent.type() == pugi::node_element) {
                const std::string tag = target.name();
                for (pugi::xml_node ch = parent.first_child(); ch; ch = ch.next_sibling()) {
                    if (ch.type() == pugi::node_element && tag == ch.name()) {
                        if (ch == target) start_idx = rows.size();
                        rows.push_back(ch);
                    }
                }
            }
            if (rows.empty()) rows.push_back(target);

            for (std::size_t i = 0; i < frag_elems.size(); ++i) {
                const std::size_t r = start_idx + i;
                while (rows.size() <= r) {
                    pugi::xml_node last = rows.back();
                    if (!last.parent() || last.parent().type() != pugi::node_element) break;
                    pugi::xml_node added = grid_edit::CloneRowSkeleton(last, last.parent(), last, false);
                    if (!added) break;
                    rows.push_back(added);
                }
                if (r >= rows.size()) break;
                grid_edit::SetRowCellValue(rows[r], col_suffix, grid_edit::GetElementDirectText(frag_elems[i]));
            }
            return SerializeAndSync(doc_id);
        }
    }

    // Case 2: Pasting before or after a selected row or #group section (default: before!)
    const bool can_sibling = target != root && target.parent() && target.parent().type() == pugi::node_element;
    if (can_sibling && (position == "before" || position == "after")) {
        if (position == "after") {
            pugi::xml_node anchor = target;
            if (target_is_group) {
                const auto run = grid_edit::CollectContiguousGroupRun(target);
                if (!run.empty()) anchor = run.back();
            }
            pugi::xml_node cursor = anchor;
            for (pugi::xml_node elem : frag_elems) {
                cursor = target.parent().insert_copy_after(elem, cursor);
            }
            return SerializeAndSync(doc_id);
        }
        // position == "before"
        for (pugi::xml_node elem : frag_elems) {
            target.parent().insert_copy_before(elem, target);
        }
        return SerializeAndSync(doc_id);
    }

    // Case 3: Pasting inside target (e.g. root element or explicit "into")
    for (pugi::xml_node elem : frag_elems) {
        target.append_copy(elem);
    }
    return SerializeAndSync(doc_id);
}

auto GridEditServiceImpl::PasteTsv(const std::string& doc_id,
                                   const std::string& tsv_text,
                                   const std::string& table_parent_id,
                                   const std::string& anchor_row_node_id,
                                   const std::string& anchor_column_id,
                                   const std::vector<std::string>& column_order) -> GridEditResult {
    auto* doc = document_service_->GetDocument(doc_id);
    if (!doc || !doc->Root()) return {false, {}, "Document not found"};

    const auto matrix = grid_edit::ParseTsvMatrix(tsv_text);
    if (matrix.empty()) return {false, {}, "Empty clipboard text"};

    pugi::xml_node root = doc->Root().PugiNode();
    auto [clean_anchor, direct_attr] = grid_edit::SplitAttrNodeId(anchor_row_node_id);
    pugi::xml_node anchor_row = grid_edit::ResolveNodeById(root, clean_anchor);
    if (!anchor_row) return {false, {}, "Paste anchor row not found: " + anchor_row_node_id};

    // Single-cell scalar paste on non-table tree attribute/element
    if (matrix.size() == 1 && matrix[0].size() == 1 && !direct_attr.empty()) {
        pugi::xml_attribute attr = anchor_row.attribute(direct_attr.c_str());
        if (!attr) attr = anchor_row.append_attribute(direct_attr.c_str());
        attr.set_value(matrix[0][0].c_str());
        return SerializeAndSync(doc_id);
    }

    pugi::xml_node table_parent =
        !table_parent_id.empty() ? grid_edit::ResolveNodeById(root, table_parent_id) : anchor_row.parent();
    if (!table_parent) table_parent = anchor_row.parent();

    // Collect sibling rows with the same tag as anchor_row
    std::vector<pugi::xml_node> rows;
    std::size_t anchor_row_idx = 0;
    const std::string row_tag = anchor_row.name();
    if (table_parent && table_parent != anchor_row) {
        for (pugi::xml_node ch = table_parent.first_child(); ch; ch = ch.next_sibling()) {
            if (ch.type() == pugi::node_element && row_tag == ch.name()) {
                if (ch == anchor_row) anchor_row_idx = rows.size();
                rows.push_back(ch);
            }
        }
    }
    if (rows.empty()) {
        rows.push_back(anchor_row);
        anchor_row_idx = 0;
    }

    // Build ordered column suffixes (e.g., "@code", "label", or "Abc")
    std::vector<std::string> col_suffixes;
    for (const auto& cid : column_order) {
        const std::string suf = grid_edit::ExtractColumnSuffix(cid);
        col_suffixes.push_back(suf.empty() ? cid : suf);
    }
    const std::string anchor_col_suf = grid_edit::ExtractColumnSuffix(anchor_column_id);
    if (col_suffixes.empty()) {
        col_suffixes.push_back(anchor_col_suf.empty() ? "(value)" : anchor_col_suf);
    }
    std::size_t anchor_col_idx = 0;
    for (std::size_t i = 0; i < col_suffixes.size(); ++i) {
        if (col_suffixes[i] == anchor_col_suf) {
            anchor_col_idx = i;
            break;
        }
    }

    // Altova XMLSpy paste rule:
    // 1. Overwrite existing cells starting at (anchor_row_idx, anchor_col_idx).
    // 2. Auto-create additional rows when pasted data extends past existing rows.
    // 3. Auto-create additional columns when pasted data extends past existing columns.
    for (std::size_t r = 0; r < matrix.size(); ++r) {
        const std::size_t target_r = anchor_row_idx + r;
        while (rows.size() <= target_r) {
            pugi::xml_node last_row = rows.back();
            pugi::xml_node owner = last_row.parent();
            if (!owner || owner.type() != pugi::node_element) break;
            pugi::xml_node added = grid_edit::CloneRowSkeleton(last_row, owner, last_row, false);
            if (!added) break;
            rows.push_back(added);
        }
        if (target_r >= rows.size()) break;

        pugi::xml_node row_node = rows[target_r];
        for (std::size_t c = 0; c < matrix[r].size(); ++c) {
            const std::size_t target_c = anchor_col_idx + c;
            while (col_suffixes.size() <= target_c) {
                col_suffixes.push_back("col" + std::to_string(col_suffixes.size() + 1));
            }
            grid_edit::SetRowCellValue(row_node, col_suffixes[target_c], matrix[r][c]);
        }
    }

    return SerializeAndSync(doc_id);
}

auto GridEditServiceImpl::SortTableColumn(const std::string& doc_id,
                                          const std::string& table_parent_id,
                                          const std::string& column_id,
                                          bool ascending,
                                          const std::string& row_tag_name) -> GridEditResult {
    return SortTableColumns(doc_id, table_parent_id, {{column_id, ascending}}, row_tag_name);
}

auto GridEditServiceImpl::SortTableColumns(const std::string& doc_id,
                                           const std::string& table_parent_id,
                                           const std::vector<GridSortSpec>& sort_specs,
                                           const std::string& row_tag_name) -> GridEditResult {
    auto* doc = document_service_->GetDocument(doc_id);
    if (!doc || !doc->Root()) return {false, {}, "Document not found"};

    pugi::xml_node parent = grid_edit::ResolveNodeById(doc->Root().PugiNode(), table_parent_id);
    if (!parent) return {false, {}, "Table parent not found: " + table_parent_id};

    if (sort_specs.empty()) {
        return SerializeAndSync(doc_id);
    }

    // Collect the target repeated-element run under `parent` (scoped to `row_tag_name` if provided)
    std::vector<pugi::xml_node> run;
    for (pugi::xml_node ch = parent.first_child(); ch; ch = ch.next_sibling()) {
        if (ch.type() != pugi::node_element) continue;
        if (!row_tag_name.empty()) {
            if (std::string_view(ch.name()) == row_tag_name) {
                run.push_back(ch);
            } else if (!run.empty()) {
                break;
            }
            continue;
        }
        if (run.empty()) {
            run.push_back(ch);
        } else if (std::string_view(ch.name()) == run[0].name()) {
            run.push_back(ch);
        } else if (run.size() >= 2) {
            break;
        } else {
            run.clear();
            run.push_back(ch);
        }
    }
    if (run.size() < 2) {
        return SerializeAndSync(doc_id);  // Nothing to reorder
    }

    const std::size_t key_count = sort_specs.size();
    std::vector<std::string> suffixes;
    suffixes.reserve(key_count);
    for (const auto& spec : sort_specs) {
        suffixes.push_back(grid_edit::ExtractColumnSuffix(spec.column_id));
    }

    struct SortItem {
        pugi::xml_node node;
        std::vector<std::string> keys;
        std::vector<std::string> lower_keys;
        std::vector<double> num_keys;
        std::size_t orig_idx = 0;
    };

    std::vector<SortItem> items;
    items.reserve(run.size());
    std::vector<bool> all_numeric(key_count, true);

    for (std::size_t i = 0; i < run.size(); ++i) {
        SortItem item;
        item.node = run[i];
        item.orig_idx = i;
        item.keys.resize(key_count);
        item.lower_keys.resize(key_count);
        item.num_keys.assign(key_count, 0.0);
        for (std::size_t k = 0; k < key_count; ++k) {
            const std::string& suffix = suffixes[k];
            std::string val = (suffix == "Abc" && !run[i].child("Abc"))
                                  ? std::string(run[i].text().get())
                                  : grid_edit::GetRowCellValue(run[i], suffix);
            item.lower_keys[k] = ToLowerAscii(val);
            if (!val.empty()) {
                double parsed = 0.0;
                if (TryParseDouble(val, parsed)) {
                    item.num_keys[k] = parsed;
                } else {
                    all_numeric[k] = false;
                }
            }
            item.keys[k] = std::move(val);
        }
        items.push_back(std::move(item));
    }

    std::stable_sort(items.begin(), items.end(), [&](const SortItem& a, const SortItem& b) {
        for (std::size_t k = 0; k < key_count; ++k) {
            const bool asc = sort_specs[k].ascending;
            if (all_numeric[k]) {
                const bool a_empty = a.keys[k].empty();
                const bool b_empty = b.keys[k].empty();
                if (a_empty != b_empty) return !a_empty;
                if (a.num_keys[k] != b.num_keys[k]) {
                    return asc ? (a.num_keys[k] < b.num_keys[k]) : (a.num_keys[k] > b.num_keys[k]);
                }
            } else {
                if (a.lower_keys[k] != b.lower_keys[k]) {
                    return asc ? (a.lower_keys[k] < b.lower_keys[k]) : (a.lower_keys[k] > b.lower_keys[k]);
                }
            }
        }
        return a.orig_idx < b.orig_idx;
    });

    // Reorder nodes in-place before the sentinel right after the original run
    pugi::xml_node sentinel = run.back().next_sibling();
    for (const auto& item : items) {
        if (sentinel) {
            parent.insert_move_before(item.node, sentinel);
        } else {
            parent.append_move(item.node);
        }
    }

    return SerializeAndSync(doc_id);
}

}  // namespace xve
