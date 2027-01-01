#include "xmlvisualeditor/services/grid_edit_service_impl.h"

#include "grid_edit_helpers.h"
#include "xmlvisualeditor/core/document.h"
#include "xmlvisualeditor/services/document_service.h"
#include "xmlvisualeditor/services/schema_service.h"

#include <algorithm>
#include <unordered_map>

namespace xve {

namespace {

auto StripPrefix(std::string_view name) -> std::string {
    const auto colon = name.rfind(':');
    return colon == std::string_view::npos ? std::string(name) : std::string(name.substr(colon + 1));
}

auto IsBooleanTypeName(std::string_view type_name) -> bool {
    const std::string local = StripPrefix(type_name);
    return local == "boolean";
}

}  // namespace

GridEditServiceImpl::GridEditServiceImpl(IDocumentService* document_service,
                                         ISchemaService* schema_service)
    : document_service_(document_service), schema_service_(schema_service) {}

auto GridEditServiceImpl::SerializeAndSync(const std::string& doc_id) -> GridEditResult {
    auto* doc = document_service_->GetDocument(doc_id);
    if (!doc) {
        return {false, {}, "Document not found"};
    }
    auto original = document_service_->GetDocumentContent(doc_id);
    const std::string indent = original ? grid_edit::DetectIndent(*original) : "    ";
    std::string serialized = doc->ToString(true, indent, false);
    if (!document_service_->UpdateDocumentContent(doc_id, serialized)) {
        return {false, {}, "Failed to synchronize edited XML document"};
    }
    return {true, std::move(serialized), {}};
}

auto GridEditServiceImpl::SetCellValue(const std::string& doc_id,
                                       const std::string& row_node_id,
                                       const std::string& column_id,
                                       const std::string& value) -> GridEditResult {
    auto* doc = document_service_->GetDocument(doc_id);
    if (!doc || !doc->Root()) return {false, {}, "Document not found"};

    pugi::xml_node root = doc->Root().PugiNode();
    auto [clean_row, direct_attr] = grid_edit::SplitAttrNodeId(row_node_id);
    pugi::xml_node row = grid_edit::ResolveNodeById(root, clean_row);
    if (!row) return {false, {}, "Target node not found: " + row_node_id};

    if (row.type() == pugi::node_comment) {
        const std::string safe = grid_edit::SanitizeXmlCommentText(value);
        row.set_value(safe.c_str());
        return SerializeAndSync(doc_id);
    }

    if (column_id.empty() && !direct_attr.empty()) {
        pugi::xml_attribute attr = row.attribute(direct_attr.c_str());
        if (!attr) attr = row.append_attribute(direct_attr.c_str());
        attr.set_value(value.c_str());
        return SerializeAndSync(doc_id);
    }

    const std::string suffix = grid_edit::ExtractColumnSuffix(column_id);
    grid_edit::SetRowCellValue(row, suffix, value);
    return SerializeAndSync(doc_id);
}

auto GridEditServiceImpl::RenameNode(const std::string& doc_id,
                                     const std::string& row_node_id,
                                     const std::string& column_id,
                                     const std::string& old_name,
                                     const std::string& new_name) -> GridEditResult {
    if (!grid_edit::IsValidXmlName(new_name)) {
        return {false, {}, "Invalid XML name: " + new_name};
    }
    auto* doc = document_service_->GetDocument(doc_id);
    if (!doc || !doc->Root()) return {false, {}, "Document not found"};
    pugi::xml_node root = doc->Root().PugiNode();

    if (!column_id.empty()) {
        const std::string parent_id = grid_edit::ExtractColumnParentId(column_id);
        const std::string suffix = grid_edit::ExtractColumnSuffix(column_id);
        pugi::xml_node parent = grid_edit::ResolveNodeById(root, parent_id);
        if (!parent) return {false, {}, "Table parent not found: " + parent_id};

        const bool is_attr = !suffix.empty() && suffix[0] == '@';
        const std::string target_old = is_attr ? suffix.substr(1) : suffix;
        auto rename_on_row = [&](pugi::xml_node r) {
            if (is_attr) {
                pugi::xml_attribute attr = r.attribute(target_old.c_str());
                if (attr) attr.set_name(new_name.c_str());
            } else {
                for (pugi::xml_node ch = r.first_child(); ch; ch = ch.next_sibling()) {
                    if (ch.type() == pugi::node_element && target_old == ch.name()) {
                        ch.set_name(new_name.c_str());
                    }
                }
            }
        };

        // Handle both multi-row table containers and single-row toggled containers
        bool matched_child_rows = false;
        for (pugi::xml_node child = parent.first_child(); child; child = child.next_sibling()) {
            if (child.type() != pugi::node_element) continue;
            if ((is_attr && child.attribute(target_old.c_str())) ||
                (!is_attr && child.child(target_old.c_str()))) {
                matched_child_rows = true;
                rename_on_row(child);
            }
        }
        if (!matched_child_rows) {
            rename_on_row(parent);
        }
        return SerializeAndSync(doc_id);
    }

    const bool is_group = grid_edit::IsGroupNodeId(row_node_id);
    auto [clean_row, direct_attr] = grid_edit::SplitAttrNodeId(row_node_id);
    pugi::xml_node node = grid_edit::ResolveNodeById(root, clean_row);
    if (!node) return {false, {}, "Target node not found: " + row_node_id};

    if (!direct_attr.empty()) {
        pugi::xml_attribute attr = node.attribute(direct_attr.c_str());
        if (!attr) return {false, {}, "Attribute not found: " + direct_attr};
        attr.set_name(new_name.c_str());
        return SerializeAndSync(doc_id);
    }

    (void)old_name;
    if (is_group) {
        const auto run = grid_edit::CollectContiguousGroupRun(node);
        for (pugi::xml_node member : run) {
            member.set_name(new_name.c_str());
        }
    } else {
        node.set_name(new_name.c_str());
    }
    return SerializeAndSync(doc_id);
}

namespace {

void PopulateRequiredSubtree(ISchemaService* schema_service,
                             const std::string& schema_id,
                             pugi::xml_node elem,
                             int depth) {
    if (!elem || !schema_service || schema_id.empty() || depth > 5 ||
        !schema_service->IsSchemaLoaded(schema_id)) {
        return;
    }
    const std::string elem_name = elem.name();
    const auto attrs = schema_service->GetAllowedAttributes(schema_id, elem_name);
    for (const auto& [attr_name, info] : attrs) {
        if ((info.required || info.use == "required") && !elem.attribute(attr_name.c_str())) {
            elem.append_attribute(attr_name.c_str()).set_value(info.default_value.c_str());
        }
    }
    const auto children = schema_service->GetOrderedChildren(schema_id, elem_name);
    for (const auto& child_info : children) {
        if (child_info.min_occurs <= 0) continue;
        int existing_count = 0;
        for (pugi::xml_node ch = elem.first_child(); ch; ch = ch.next_sibling()) {
            if (ch.type() == pugi::node_element && child_info.name == ch.name()) ++existing_count;
        }
        for (int k = existing_count; k < child_info.min_occurs; ++k) {
            pugi::xml_node child = elem.append_child(child_info.name.c_str());
            PopulateRequiredSubtree(schema_service, schema_id, child, depth + 1);
        }
    }
}

}  // namespace

auto GridEditServiceImpl::InsertElement(const std::string& doc_id,
                                        const std::string& schema_id,
                                        const std::string& parent_node_id,
                                        const std::string& element_name,
                                        const std::string& position,
                                        bool insert_required) -> GridEditResult {
    if (!grid_edit::IsValidXmlName(element_name)) {
        return {false, {}, "Invalid element name: " + element_name};
    }
    auto* doc = document_service_->GetDocument(doc_id);
    if (!doc || !doc->Root()) return {false, {}, "Document not found"};

    pugi::xml_node root = doc->Root().PugiNode();
    const bool is_group = grid_edit::IsGroupNodeId(parent_node_id);
    auto [clean_id, ignored_attr] = grid_edit::SplitAttrNodeId(parent_node_id);
    (void)ignored_attr;
    pugi::xml_node anchor = grid_edit::ResolveNodeById(root, clean_id);
    if (!anchor) return {false, {}, "Anchor element not found: " + parent_node_id};

    pugi::xml_node created;
    if (position == "before" || position == "after") {
        pugi::xml_node owner = anchor.parent();
        if (!owner || owner.type() != pugi::node_element) {
            return {false, {}, "Cannot insert sibling around document root"};
        }
        if (position == "after" && is_group) {
            const auto run = grid_edit::CollectContiguousGroupRun(anchor);
            if (!run.empty()) anchor = run.back();
        }
        created = position == "before" ? owner.insert_child_before(element_name.c_str(), anchor)
                                       : owner.insert_child_after(element_name.c_str(), anchor);
    } else if (is_group && anchor.parent() && anchor.parent().type() == pugi::node_element) {
        // Adding a child to a `#group` table section (e.g. `irregular (2)`) creates a NEW
        // row element appended to the group run, populated with `<element_name>` + required items!
        const auto run = grid_edit::CollectContiguousGroupRun(anchor);
        pugi::xml_node last_in_run = run.empty() ? anchor : run.back();
        pugi::xml_node new_row = anchor.parent().insert_child_after(anchor.name(), last_in_run);
        if (insert_required && schema_service_ && !schema_id.empty() &&
            schema_service_->IsSchemaLoaded(schema_id)) {
            const auto row_attrs = schema_service_->GetAllowedAttributes(schema_id, new_row.name());
            for (const auto& [attr_name, info] : row_attrs) {
                if (info.required || info.use == "required") {
                    new_row.append_attribute(attr_name.c_str()).set_value(info.default_value.c_str());
                }
            }
        }
        created = new_row.append_child(element_name.c_str());
        if (insert_required) {
            PopulateRequiredSubtree(schema_service_, schema_id, created, 0);
            PopulateRequiredSubtree(schema_service_, schema_id, new_row, 0);
        }
        return SerializeAndSync(doc_id);
    } else {
        // Insert as child of anchor; respect schema element order when schema is loaded
        pugi::xml_node insert_before_node;
        if (schema_service_ && !schema_id.empty() && schema_service_->IsSchemaLoaded(schema_id)) {
            const auto ordered = schema_service_->GetOrderedChildren(schema_id, anchor.name());
            std::unordered_map<std::string, std::size_t> order_idx;
            for (std::size_t i = 0; i < ordered.size(); ++i) {
                order_idx[ordered[i].name] = i;
            }
            const auto target_it = order_idx.find(element_name);
            if (target_it != order_idx.end()) {
                for (pugi::xml_node ch = anchor.first_child(); ch; ch = ch.next_sibling()) {
                    if (ch.type() != pugi::node_element) continue;
                    const auto ch_it = order_idx.find(ch.name());
                    if (ch_it != order_idx.end() && ch_it->second > target_it->second) {
                        insert_before_node = ch;
                        break;
                    }
                }
            }
        }
        created = insert_before_node ? anchor.insert_child_before(element_name.c_str(), insert_before_node)
                                     : anchor.append_child(element_name.c_str());
    }

    if (created && insert_required) {
        PopulateRequiredSubtree(schema_service_, schema_id, created, 0);
    }

    return SerializeAndSync(doc_id);
}

auto GridEditServiceImpl::SetAttribute(const std::string& doc_id,
                                       const std::string& node_id,
                                       const std::string& attr_name,
                                       const std::string& value,
                                       bool remove) -> GridEditResult {
    if (!grid_edit::IsValidXmlName(attr_name)) {
        return {false, {}, "Invalid attribute name: " + attr_name};
    }
    auto* doc = document_service_->GetDocument(doc_id);
    if (!doc || !doc->Root()) return {false, {}, "Document not found"};

    auto [clean_id, ignored_attr] = grid_edit::SplitAttrNodeId(node_id);
    (void)ignored_attr;
    pugi::xml_node node = grid_edit::ResolveNodeById(doc->Root().PugiNode(), clean_id);
    if (!node) return {false, {}, "Element not found: " + node_id};

    if (remove) {
        node.remove_attribute(attr_name.c_str());
    } else {
        pugi::xml_attribute attr = node.attribute(attr_name.c_str());
        if (!attr) attr = node.append_attribute(attr_name.c_str());
        attr.set_value(value.c_str());
    }
    return SerializeAndSync(doc_id);
}

auto GridEditServiceImpl::InsertRow(const std::string& doc_id,
                                    const std::string& reference_row_node_id,
                                    const std::string& position) -> GridEditResult {
    auto* doc = document_service_->GetDocument(doc_id);
    if (!doc || !doc->Root()) return {false, {}, "Document not found"};

    auto [clean_id, ignored_attr] = grid_edit::SplitAttrNodeId(reference_row_node_id);
    (void)ignored_attr;
    pugi::xml_node ref = grid_edit::ResolveNodeById(doc->Root().PugiNode(), clean_id);
    if (!ref) return {false, {}, "Reference row not found: " + reference_row_node_id};

    pugi::xml_node parent = ref.parent();
    if (!parent || parent.type() != pugi::node_element) {
        return {false, {}, "Cannot insert sibling row for document root"};
    }
    pugi::xml_node anchor = ref;
    if (position == "append" || (position == "after" && grid_edit::IsGroupNodeId(reference_row_node_id))) {
        const auto run = grid_edit::CollectContiguousGroupRun(ref);
        if (!run.empty()) anchor = run.back();
    }
    grid_edit::CloneRowSkeleton(ref, parent, anchor, position == "before");
    return SerializeAndSync(doc_id);
}

auto GridEditServiceImpl::DeleteNodes(const std::string& doc_id,
                                      const GridDeleteTarget& target) -> GridEditResult {
    auto* doc = document_service_->GetDocument(doc_id);
    if (!doc || !doc->Root()) return {false, {}, "Document not found"};
    pugi::xml_node root = doc->Root().PugiNode();

    // 1. 2D rectangular cell block -> clear cell contents (or remove comment child for #comment column)
    if (!target.cell_range_rows.empty() && !target.cell_range_cols.empty()) {
        for (const auto& r_id : target.cell_range_rows) {
            pugi::xml_node row = grid_edit::ResolveNodeById(root, r_id);
            if (!row) continue;
            for (const auto& c_id : target.cell_range_cols) {
                const std::string suf = grid_edit::ExtractColumnSuffix(c_id);
                std::string anchor;
                int slot = 1;
                if (grid_edit::ParseCommentColSuffix(suf, anchor, slot)) {
                    if (pugi::xml_node cm = grid_edit::FindRowCommentForSuffix(row, suf)) {
                        row.remove_child(cm);
                    }
                } else {
                    grid_edit::SetRowCellValue(row, suf, "");
                }
            }
        }
        return SerializeAndSync(doc_id);
    }

    // 2. Full column selection -> remove attribute/child element/comment across all rows in table
    if (!target.column_ids.empty()) {
        for (const auto& col_id : target.column_ids) {
            const std::string parent_id = grid_edit::ExtractColumnParentId(col_id);
            const std::string suffix = grid_edit::ExtractColumnSuffix(col_id);
            pugi::xml_node parent = grid_edit::ResolveNodeById(root, parent_id);
            if (!parent || suffix.empty()) continue;

            const bool is_attr = suffix[0] == '@';
            std::string cm_anchor;
            int cm_slot = 1;
            const bool is_comment = grid_edit::ParseCommentColSuffix(suffix, cm_anchor, cm_slot);
            const std::string name = is_attr ? suffix.substr(1) : suffix;
            auto remove_on = [&](pugi::xml_node r) {
                if (is_attr) {
                    r.remove_attribute(name.c_str());
                } else if (is_comment) {
                    if (pugi::xml_node cm = grid_edit::FindRowCommentForSuffix(r, suffix)) {
                        r.remove_child(cm);
                    }
                } else {
                    std::vector<pugi::xml_node> to_rm;
                    for (pugi::xml_node ch = r.first_child(); ch; ch = ch.next_sibling()) {
                        if (ch.type() == pugi::node_element && name == ch.name()) to_rm.push_back(ch);
                    }
                    for (auto n : to_rm) r.remove_child(n);
                }
            };
            bool removed_in_children = false;
            for (pugi::xml_node child = parent.first_child(); child; child = child.next_sibling()) {
                if (child.type() != pugi::node_element) continue;
                bool has_target = false;
                if (is_attr) {
                    has_target = static_cast<bool>(child.attribute(name.c_str()));
                } else if (is_comment) {
                    has_target = static_cast<bool>(grid_edit::FindRowCommentForSuffix(child, suffix));
                } else {
                    has_target = static_cast<bool>(child.child(name.c_str()));
                }
                if (has_target) {
                    removed_in_children = true;
                    remove_on(child);
                }
            }
            if (!removed_in_children) remove_on(parent);
        }
        return SerializeAndSync(doc_id);
    }

    // 3. Selected rows or #group sections -> remove elements/attributes (resolve all handles BEFORE mutating!)
    std::vector<std::pair<pugi::xml_node, std::string>> resolved;
    auto push_unique = [&](pugi::xml_node n, const std::string& attr_name) {
        if (!n) return;
        if (attr_name.empty() && n == root) return;  // Never delete root element
        for (const auto& [existing, existing_attr] : resolved) {
            if (existing == n && existing_attr == attr_name) return;
        }
        resolved.emplace_back(n, attr_name);
    };
    for (const auto& raw_id : target.row_node_ids) {
        const bool is_group = grid_edit::IsGroupNodeId(raw_id);
        auto [clean_id, attr_name] = grid_edit::SplitAttrNodeId(raw_id);
        pugi::xml_node node = grid_edit::ResolveNodeById(root, clean_id);
        if (!node) continue;
        if (is_group && attr_name.empty()) {
            for (pugi::xml_node member : grid_edit::CollectContiguousGroupRun(node)) {
                push_unique(member, "");
            }
        } else {
            push_unique(node, attr_name);
        }
    }
    for (auto& [node, attr_name] : resolved) {
        if (!attr_name.empty()) {
            node.remove_attribute(attr_name.c_str());
        } else if (node.parent()) {
            node.parent().remove_child(node);
        }
    }
    return SerializeAndSync(doc_id);
}

auto GridEditServiceImpl::GetCellSchemaHints(const std::string& schema_id,
                                             const std::vector<std::string>& element_path,
                                             const std::string& attr_name) -> GridCellSchemaHints {
    GridCellSchemaHints hints;
    if (!schema_service_ || schema_id.empty() || !schema_service_->IsSchemaLoaded(schema_id) ||
        element_path.empty()) {
        return hints;
    }

    if (!attr_name.empty()) {
        const std::string elem_type = schema_service_->ResolveElementTypeByPath(schema_id, element_path);
        const auto attrs = !elem_type.empty()
                               ? schema_service_->GetAllowedAttributesByType(schema_id, elem_type)
                               : schema_service_->GetAllowedAttributes(schema_id, element_path.back());
        const auto it = attrs.find(attr_name);
        if (it != attrs.end()) {
            hints.type_name = it->second.type_name;
            hints.default_value = it->second.default_value;
            if (!hints.type_name.empty()) {
                hints.enum_values = schema_service_->GetEnumerationValues(schema_id, hints.type_name);
            }
            hints.is_boolean = IsBooleanTypeName(hints.type_name);
            if (hints.enum_values.empty() && hints.is_boolean) {
                hints.enum_values = {"true", "false"};
            }
        }
        return hints;
    }

    const auto elem_info = schema_service_->GetElementInfoByPath(schema_id, element_path);
    if (elem_info) {
        hints.type_name = elem_info->type_name;
        hints.default_value = elem_info->default_value;
    } else {
        hints.type_name = schema_service_->ResolveElementTypeByPath(schema_id, element_path);
    }

    if (!hints.type_name.empty()) {
        hints.enum_values = schema_service_->GetEnumerationValues(schema_id, hints.type_name);
    }
    hints.is_boolean = IsBooleanTypeName(hints.type_name);
    if (hints.enum_values.empty() && hints.is_boolean) {
        hints.enum_values = {"true", "false"};
    }
    return hints;
}

}  // namespace xve
