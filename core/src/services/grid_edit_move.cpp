#include "xmlvisualeditor/services/grid_edit_service_impl.h"

#include "grid_edit_helpers.h"
#include "xmlvisualeditor/core/document.h"
#include "xmlvisualeditor/services/document_service.h"
#include "xmlvisualeditor/services/schema_service.h"

#include <algorithm>
#include <string>
#include <unordered_set>
#include <vector>

namespace xve {

namespace {

auto MakeUniqueColumnName(const std::vector<pugi::xml_node>& rows, const std::string& base_name,
                          bool is_attr) -> std::string {
    auto exists_in_rows = [&](const std::string& candidate) -> bool {
        for (auto r : rows) {
            if (is_attr && r.attribute(candidate.c_str())) return true;
            if (!is_attr && r.child(candidate.c_str())) return true;
        }
        return false;
    };
    if (!exists_in_rows(base_name)) return base_name;
    std::string candidate = base_name + "_copy";
    int idx = 2;
    while (exists_in_rows(candidate)) {
        candidate = base_name + "_copy" + std::to_string(idx++);
    }
    return candidate;
}

void InsertColumnValueOnRow(pugi::xml_node row, const std::string& col_name, bool is_attr,
                            const std::string& value, const std::string& target_suffix,
                            bool before) {
    const bool target_is_attr = !target_suffix.empty() && target_suffix[0] == '@';
    const std::string target_name = target_is_attr ? target_suffix.substr(1) : target_suffix;

    if (is_attr) {
        pugi::xml_attribute ref = target_is_attr ? row.attribute(target_name.c_str()) : pugi::xml_attribute{};
        pugi::xml_attribute created;
        if (ref) {
            created = before ? row.insert_attribute_before(col_name.c_str(), ref)
                             : row.insert_attribute_after(col_name.c_str(), ref);
        } else {
            created = row.append_attribute(col_name.c_str());
        }
        created.set_value(value.c_str());
        return;
    }

    pugi::xml_node ref = (!target_is_attr && !target_name.empty()) ? row.child(target_name.c_str()) : pugi::xml_node{};
    pugi::xml_node created;
    if (ref) {
        created = before ? row.insert_child_before(col_name.c_str(), ref)
                         : row.insert_child_after(col_name.c_str(), ref);
    } else {
        created = row.append_child(col_name.c_str());
    }
    grid_edit::SetElementDirectText(created, value);
}

}  // namespace

auto GridEditServiceImpl::PasteColumns(const std::string& doc_id,
                                       const std::string& table_parent_id,
                                       const std::string& target_column_id,
                                       const std::string& position,
                                       const std::vector<GridColumnPayload>& columns) -> GridEditResult {
    auto* doc = document_service_->GetDocument(doc_id);
    if (!doc || !doc->Root()) return {false, {}, "Document not found"};
    if (columns.empty()) return {false, {}, "No columns to paste"};

    pugi::xml_node parent = grid_edit::ResolveNodeById(doc->Root().PugiNode(), table_parent_id);
    if (!parent) return {false, {}, "Table parent not found: " + table_parent_id};

    const std::string target_suffix = grid_edit::ExtractColumnSuffix(target_column_id);
    auto rows = grid_edit::ResolveTableRows(parent, target_suffix);
    if (rows.empty()) return {false, {}, "No rows in target table"};

    // Auto-create additional rows if copied column has more rows than the target table
    std::size_t max_rows = 0;
    for (const auto& col : columns) max_rows = std::max(max_rows, col.values.size());
    while (rows.size() < max_rows && rows.back().parent() && rows.back().parent().type() == pugi::node_element &&
           rows.back() != parent) {
        pugi::xml_node added = grid_edit::CloneRowSkeleton(rows.back(), rows.back().parent(), rows.back(), false);
        if (!added) break;
        rows.push_back(added);
    }

    const bool before = position != "after";
    for (std::size_t ci = 0; ci < columns.size(); ++ci) {
        const auto& col = columns[before ? ci : (columns.size() - 1 - ci)];
        if (!grid_edit::IsValidXmlName(col.name)) continue;
        const std::string final_name = MakeUniqueColumnName(rows, col.name, col.is_attr);
        for (std::size_t r = 0; r < rows.size(); ++r) {
            const std::string val = r < col.values.size() ? col.values[r] : std::string{};
            InsertColumnValueOnRow(rows[r], final_name, col.is_attr, val, target_suffix, before);
        }
    }

    return SerializeAndSync(doc_id);
}

auto GridEditServiceImpl::MoveNodes(const std::string& doc_id,
                                    const std::vector<std::string>& source_node_ids,
                                    const std::string& target_node_id,
                                    const std::string& position,
                                    bool copy_mode) -> GridEditResult {
    auto* doc = document_service_->GetDocument(doc_id);
    if (!doc || !doc->Root()) return {false, {}, "Document not found"};

    pugi::xml_node root = doc->Root().PugiNode();
    const bool target_is_group = grid_edit::IsGroupNodeId(target_node_id);
    auto [clean_target, ignored_attr] = grid_edit::SplitAttrNodeId(target_node_id);
    (void)ignored_attr;
    pugi::xml_node target = grid_edit::ResolveNodeById(root, clean_target);
    if (!target || target == root || !target.parent() ||
        (target.parent().type() != pugi::node_element && target.parent().type() != pugi::node_document)) {
        return {false, {}, "Invalid drop target node"};
    }

    // Expand source IDs (including #group runs) while preserving document order & deduping
    std::vector<pugi::xml_node> sources;
    auto push_unique = [&](pugi::xml_node n) {
        if (!n || n == root) return;
        for (auto existing : sources) {
            if (existing == n) return;
        }
        sources.push_back(n);
    };
    for (const auto& raw_id : source_node_ids) {
        const bool is_group = grid_edit::IsGroupNodeId(raw_id);
        auto [clean_src, src_attr] = grid_edit::SplitAttrNodeId(raw_id);
        if (!src_attr.empty()) continue;
        pugi::xml_node node = grid_edit::ResolveNodeById(root, clean_src);
        if (!node) continue;
        if (is_group) {
            for (auto m : grid_edit::CollectContiguousGroupRun(node)) push_unique(m);
        } else {
            push_unique(node);
        }
    }
    if (sources.empty()) return {false, {}, "No movable source nodes"};

    pugi::xml_node anchor = target;
    if (position == "after" && target_is_group) {
        const auto run = grid_edit::CollectContiguousGroupRun(target);
        if (!run.empty()) anchor = run.back();
    }

    // Guard against dropping onto self or descendant when moving
    if (!copy_mode) {
        for (auto s : sources) {
            if (s == anchor || grid_edit::IsAncestorOf(s, anchor)) {
                return {false, {}, "Cannot move an element into or onto itself"};
            }
        }
    }

    pugi::xml_node dest_parent = anchor.parent();
    if (position == "after") {
        pugi::xml_node cursor = anchor;
        for (auto s : sources) {
            cursor = copy_mode ? dest_parent.insert_copy_after(s, cursor)
                               : dest_parent.insert_move_after(s, cursor);
        }
    } else {
        for (auto s : sources) {
            if (copy_mode) {
                dest_parent.insert_copy_before(s, anchor);
            } else {
                dest_parent.insert_move_before(s, anchor);
            }
        }
    }

    return SerializeAndSync(doc_id);
}

auto GridEditServiceImpl::MoveColumns(const std::string& doc_id,
                                      const std::string& table_parent_id,
                                      const std::vector<std::string>& source_column_ids,
                                      const std::string& target_column_id,
                                      const std::string& position,
                                      bool copy_mode) -> GridEditResult {
    auto* doc = document_service_->GetDocument(doc_id);
    if (!doc || !doc->Root()) return {false, {}, "Document not found"};

    pugi::xml_node parent = grid_edit::ResolveNodeById(doc->Root().PugiNode(), table_parent_id);
    if (!parent) return {false, {}, "Table parent not found: " + table_parent_id};

    const std::string target_suffix = grid_edit::ExtractColumnSuffix(target_column_id);
    auto rows = grid_edit::ResolveTableRows(parent, target_suffix);
    if (rows.empty()) return {false, {}, "No rows in table"};

    if (copy_mode) {
        std::vector<GridColumnPayload> payloads;
        for (const auto& cid : source_column_ids) {
            const std::string suf = grid_edit::ExtractColumnSuffix(cid);
            if (suf.empty() || suf == "Abc" || suf == "(value)") continue;
            GridColumnPayload p;
            p.is_attr = suf[0] == '@';
            p.name = p.is_attr ? suf.substr(1) : suf;
            for (auto r : rows) p.values.push_back(grid_edit::GetRowCellValue(r, suf));
            payloads.push_back(std::move(p));
        }
        return PasteColumns(doc_id, table_parent_id, target_column_id, position, payloads);
    }

    const bool target_is_attr = !target_suffix.empty() && target_suffix[0] == '@';
    const std::string target_name = target_is_attr ? target_suffix.substr(1) : target_suffix;
    const bool before = position != "after";

    for (auto row : rows) {
        pugi::xml_node elem_cursor = !target_is_attr ? row.child(target_name.c_str()) : pugi::xml_node{};
        pugi::xml_attribute attr_cursor = target_is_attr ? row.attribute(target_name.c_str()) : pugi::xml_attribute{};

        for (const auto& cid : source_column_ids) {
            const std::string suf = grid_edit::ExtractColumnSuffix(cid);
            if (suf.empty() || suf == target_suffix) continue;
            const bool src_is_attr = suf[0] == '@';
            const std::string src_name = src_is_attr ? suf.substr(1) : suf;

            if (src_is_attr && target_is_attr && attr_cursor) {
                pugi::xml_attribute src_attr = row.attribute(src_name.c_str());
                if (!src_attr || src_attr == attr_cursor) continue;
                const std::string val = src_attr.value();
                row.remove_attribute(src_attr);
                pugi::xml_attribute moved = before ? row.insert_attribute_before(src_name.c_str(), attr_cursor)
                                                   : row.insert_attribute_after(src_name.c_str(), attr_cursor);
                moved.set_value(val.c_str());
                if (!before) attr_cursor = moved;
            } else if (!src_is_attr && !target_is_attr && elem_cursor) {
                pugi::xml_node src_el = row.child(src_name.c_str());
                if (!src_el || src_el == elem_cursor) continue;
                pugi::xml_node moved = before ? row.insert_move_before(src_el, elem_cursor)
                                              : row.insert_move_after(src_el, elem_cursor);
                if (!before) elem_cursor = moved;
            }
        }
    }

    return SerializeAndSync(doc_id);
}

auto GridEditServiceImpl::MoveCellBlock(const std::string& doc_id,
                                        const std::string& table_parent_id,
                                        const std::vector<std::string>& src_row_ids,
                                        const std::vector<std::string>& src_col_ids,
                                        const std::string& dst_row_id,
                                        const std::string& dst_col_id,
                                        const std::vector<std::string>& column_order,
                                        bool copy_mode) -> GridEditResult {
    auto* doc = document_service_->GetDocument(doc_id);
    if (!doc || !doc->Root()) return {false, {}, "Document not found"};
    if (src_row_ids.empty() || src_col_ids.empty()) return {false, {}, "Empty source cell block"};

    pugi::xml_node root = doc->Root().PugiNode();
    // 1. Read source matrix BEFORE mutating anything (handles overlapping source/dest cleanly!)
    std::vector<std::vector<std::string>> values;
    std::vector<pugi::xml_node> src_rows;
    std::vector<std::string> src_suffixes;
    for (const auto& cid : src_col_ids) src_suffixes.push_back(grid_edit::ExtractColumnSuffix(cid));
    for (const auto& rid : src_row_ids) {
        pugi::xml_node r = grid_edit::ResolveNodeById(root, rid);
        src_rows.push_back(r);
        std::vector<std::string> row_vals;
        for (const auto& suf : src_suffixes) {
            row_vals.push_back(r ? grid_edit::GetRowCellValue(r, suf) : std::string{});
        }
        values.push_back(std::move(row_vals));
    }

    // 2. If move (not copy), clear source cells first
    if (!copy_mode) {
        for (auto r : src_rows) {
            if (!r) continue;
            for (const auto& suf : src_suffixes) grid_edit::SetRowCellValue(r, suf, "");
        }
    }

    // 3. Serialize matrix as TSV and delegate to PasteTsv starting at (dst_row_id, dst_col_id)
    std::string tsv;
    for (std::size_t r = 0; r < values.size(); ++r) {
        if (r > 0) tsv.push_back('\n');
        for (std::size_t c = 0; c < values[r].size(); ++c) {
            if (c > 0) tsv.push_back('\t');
            tsv.append(values[r][c]);
        }
    }
    return PasteTsv(doc_id, tsv, table_parent_id, dst_row_id, dst_col_id, column_order);
}

auto GridEditServiceImpl::InsertComment(const std::string& doc_id,
                                        const std::string& target_row_node_id,
                                        const std::string& target_column_id,
                                        const std::string& text) -> GridEditResult {
    auto* doc = document_service_->GetDocument(doc_id);
    if (!doc || !doc->Root()) return {false, {}, "Document not found"};

    pugi::xml_node root = doc->Root().PugiNode();
    auto [clean_row, ignored_attr] = grid_edit::SplitAttrNodeId(target_row_node_id);
    (void)ignored_attr;
    pugi::xml_node target = grid_edit::ResolveNodeById(root, clean_row);
    if (!target) return {false, {}, "Target node not found: " + target_row_node_id};

    const std::string comment_body = text.empty() ? "comment" : text;
    if (!target_column_id.empty()) {
        const std::string suffix = grid_edit::ExtractColumnSuffix(target_column_id);
        std::string cm_anchor;
        int cm_slot = 1;
        if (grid_edit::ParseCommentColSuffix(suffix, cm_anchor, cm_slot)) {
            pugi::xml_node existing = grid_edit::FindRowCommentForSuffix(target, suffix);
            pugi::xml_node created = existing
                                         ? target.insert_child_before(pugi::node_comment, existing)
                                         : (!cm_anchor.empty() && cm_anchor != "*" && target.child(cm_anchor.c_str())
                                                ? target.insert_child_before(pugi::node_comment,
                                                                             target.child(cm_anchor.c_str()))
                                                : target.prepend_child(pugi::node_comment));
            created.set_value(comment_body.c_str());
            return SerializeAndSync(doc_id);
        }
        if (!suffix.empty() && suffix[0] != '@' && suffix != "Abc" && suffix != "(value)") {
            pugi::xml_node cell_el = target.child(suffix.c_str());
            pugi::xml_node created = cell_el ? target.insert_child_before(pugi::node_comment, cell_el)
                                             : target.prepend_child(pugi::node_comment);
            created.set_value(comment_body.c_str());
            return SerializeAndSync(doc_id);
        }
        pugi::xml_node created = target.prepend_child(pugi::node_comment);
        created.set_value(comment_body.c_str());
        return SerializeAndSync(doc_id);
    }

    pugi::xml_node parent = target.parent();
    if (!parent) return {false, {}, "Cannot insert comment around detached node"};
    pugi::xml_node created = parent.insert_child_before(pugi::node_comment, target);
    created.set_value(comment_body.c_str());
    return SerializeAndSync(doc_id);
}

namespace {

void CollectModelElementNames(const ContentModelInfo& cm, std::vector<std::string>& out) {
    auto push = [&](const std::string& name) {
        if (!name.empty() && std::find(out.begin(), out.end(), name) == out.end()) {
            out.push_back(name);
        }
    };
    for (const auto& el : cm.elements) push(el.name);
    for (const auto& sg : cm.sequence_groups) {
        for (const auto& el : sg.elements) push(el.name);
    }
    for (const auto& cg : cm.choice_groups) {
        for (const auto& name : cg) push(name);
    }
}

}  // namespace

auto GridEditServiceImpl::GetRenameSchemaHints(const std::string& schema_id,
                                               const std::vector<std::string>& parent_path,
                                               bool is_attr) -> std::vector<std::string> {
    std::vector<std::string> out;
    if (!schema_service_ || schema_id.empty() || !schema_service_->IsSchemaLoaded(schema_id)) {
        return out;
    }
    if (parent_path.empty()) {
        return is_attr ? out : schema_service_->GetRootElements(schema_id);
    }

    const std::string parent_type = schema_service_->ResolveElementTypeByPath(schema_id, parent_path);
    if (is_attr) {
        const auto attrs = !parent_type.empty()
                               ? schema_service_->GetAllowedAttributesByType(schema_id, parent_type)
                               : schema_service_->GetAllowedAttributes(schema_id, parent_path.back());
        for (const auto& [name, info] : attrs) {
            (void)info;
            if (!name.empty()) out.push_back(name);
        }
        std::sort(out.begin(), out.end());
        return out;
    }

    if (!parent_type.empty()) {
        const auto cm = schema_service_->GetContentModelByType(schema_id, parent_type);
        if (cm) CollectModelElementNames(*cm, out);
    }
    if (out.empty()) {
        for (const auto& ch : schema_service_->GetOrderedChildren(schema_id, parent_path.back())) {
            if (!ch.name.empty() && std::find(out.begin(), out.end(), ch.name) == out.end()) {
                out.push_back(ch.name);
            }
        }
    }
    return out;
}

}  // namespace xve
