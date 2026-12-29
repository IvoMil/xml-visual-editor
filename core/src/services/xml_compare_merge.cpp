#include "xmlvisualeditor/services/document_service_impl.h"

#include "grid_edit_helpers.h"

#include <pugixml.hpp>

#include <sstream>
#include <string>
#include <string_view>

namespace xve {

namespace {

auto FindElementChildAt(pugi::xml_node parent, int index) -> pugi::xml_node {
    if (index < 0) return {};
    int cur = 0;
    for (auto c = parent.first_child(); c; c = c.next_sibling()) {
        if (c.type() == pugi::node_element) {
            if (cur == index) return c;
            ++cur;
        }
    }
    return {};
}

}  // namespace

auto DocumentServiceImpl::MergeXmlDiff(std::string_view target_xml,
                                       const XmlCompareDiff& diff,
                                       bool left_to_right) -> XmlMergeResult {
    XmlMergeResult res;
    pugi::xml_document doc;
    const unsigned int flags =
        pugi::parse_default | pugi::parse_comments | pugi::parse_pi | pugi::parse_declaration | pugi::parse_doctype;
    const auto parse_res = doc.load_buffer(target_xml.data(), target_xml.size(), flags);
    if (!parse_res) {
        res.error = std::string("Target XML parse error: ") + parse_res.description();
        return res;
    }

    pugi::xml_node root = doc.document_element();
    if (!root) {
        res.error = "Target XML has no root element.";
        return res;
    }

    const std::string& target_node_id = left_to_right ? diff.right_node_id : diff.left_node_id;
    const std::string& target_parent_id = left_to_right ? diff.right_parent_id : diff.left_parent_id;
    const int target_insert_pos = left_to_right ? diff.right_insert_pos : diff.left_insert_pos;
    const std::string& source_val = left_to_right ? diff.left_value : diff.right_value;
    const std::string& source_xml = left_to_right ? diff.left_xml : diff.right_xml;

    // Direction semantics:
    //   diff.kind == "removed" -> exists on LEFT only
    //     left_to_right  => INSERT into right
    //     right_to_left  => DELETE from left
    //   diff.kind == "added"   -> exists on RIGHT only
    //     left_to_right  => DELETE from right
    //     right_to_left  => INSERT into left
    //   diff.kind == "modified" -> exists on BOTH => UPDATE target
    const bool is_insert =
        (diff.kind == "removed" && left_to_right) || (diff.kind == "added" && !left_to_right);
    const bool is_delete =
        (diff.kind == "added" && left_to_right) || (diff.kind == "removed" && !left_to_right);

    if (diff.node_kind == "attribute") {
        pugi::xml_node elem = grid_edit::ResolveNodeById(root, target_node_id);
        if (!elem) {
            res.error = "Target element not found for attribute merge: " + target_node_id;
            return res;
        }
        if (is_delete) {
            elem.remove_attribute(diff.attr_name.c_str());
        } else {
            pugi::xml_attribute attr = elem.attribute(diff.attr_name.c_str());
            if (!attr) attr = elem.append_attribute(diff.attr_name.c_str());
            attr.set_value(source_val.c_str());
        }
    } else if (diff.node_kind == "comment") {
        if (is_delete) {
            pugi::xml_node target = grid_edit::ResolveNodeById(root, target_node_id);
            if (!target) {
                res.error = "Target comment not found: " + target_node_id;
                return res;
            }
            target.parent().remove_child(target);
        } else if (is_insert) {
            pugi::xml_node parent = grid_edit::ResolveNodeById(root, target_parent_id);
            if (!parent) {
                res.error = "Target parent not found: " + target_parent_id;
                return res;
            }
            pugi::xml_node ref = FindElementChildAt(parent, target_insert_pos);
            pugi::xml_node c = ref ? parent.insert_child_before(pugi::node_comment, ref)
                                   : parent.append_child(pugi::node_comment);
            c.set_value(grid_edit::SanitizeXmlCommentText(source_val).c_str());
        } else {
            pugi::xml_node target = grid_edit::ResolveNodeById(root, target_node_id);
            if (!target) {
                res.error = "Target comment not found: " + target_node_id;
                return res;
            }
            target.set_value(grid_edit::SanitizeXmlCommentText(source_val).c_str());
        }
    } else {
        // Element diff
        if (is_delete) {
            pugi::xml_node target = grid_edit::ResolveNodeById(root, target_node_id);
            if (!target || !target.parent()) {
                res.error = "Target element not found for delete: " + target_node_id;
                return res;
            }
            target.parent().remove_child(target);
        } else if (is_insert) {
            pugi::xml_node parent = grid_edit::ResolveNodeById(root, target_parent_id);
            if (!parent) {
                res.error = "Target parent not found for insert: " + target_parent_id;
                return res;
            }
            pugi::xml_document frag;
            if (!frag.load_buffer(source_xml.data(), source_xml.size(), flags) || !frag.document_element()) {
                res.error = "Failed to parse source XML fragment for merge.";
                return res;
            }
            pugi::xml_node ref = FindElementChildAt(parent, target_insert_pos);
            if (ref) {
                parent.insert_copy_before(frag.document_element(), ref);
            } else {
                parent.append_copy(frag.document_element());
            }
        } else {
            pugi::xml_node target = grid_edit::ResolveNodeById(root, target_node_id);
            if (!target) {
                res.error = "Target element not found for update: " + target_node_id;
                return res;
            }
            grid_edit::SetElementDirectText(target, source_val);
        }
    }

    const std::string indent = grid_edit::DetectIndent(target_xml);
    std::ostringstream oss;
    doc.save(oss, indent.c_str(), pugi::format_indent);
    res.success = true;
    res.content = oss.str();
    return res;
}

}  // namespace xve
