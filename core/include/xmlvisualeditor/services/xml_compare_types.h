#pragma once

#include <string>
#include <vector>

namespace xve {

struct XmlCompareOptions {
    std::string whitespace_mode = "normalize";  // "as-is" | "normalize" | "strip"
    bool ignore_case = false;
    bool preserve_node_name_case = true;
    bool ignore_namespace = false;
    bool ignore_prefixes = true;
    bool ignore_child_order = false;
    bool ignore_attribute_order = true;
    bool resolve_entities = true;
    bool ignore_text = false;
    bool ignore_depth = false;
    bool ignore_attributes = false;
    bool ignore_cdata = false;
    bool ignore_comments = true;
    bool ignore_pi = true;
    bool ignore_doctype = false;
    bool ignore_xml_declaration = false;
};

struct XmlCompareRow {
    int row_index = 0;
    int depth = 0;
    std::string kind;          // "element" | "attribute" | "comment" | "pi" | "text"
    std::string status;        // "equal" | "modified" | "added" | "removed"
    int diff_index = -1;       // 0-based index into diffs (-1 if equal)
    std::string left_name;
    std::string left_value;
    std::string left_node_id;
    int left_line = 0;
    std::string right_name;
    std::string right_value;
    std::string right_node_id;
    int right_line = 0;
};

struct XmlCompareDiff {
    int diff_index = 0;
    std::string kind;           // "modified" | "added" | "removed"
    std::string node_kind;      // "element" | "attribute" | "comment" | "pi"
    std::string path;           // Human-readable XPath
    std::string left_node_id;
    std::string right_node_id;
    std::string left_parent_id;
    std::string right_parent_id;
    std::string attr_name;
    int left_insert_pos = -1;
    int right_insert_pos = -1;
    std::string left_value;
    std::string right_value;
    std::string left_xml;
    std::string right_xml;
    int left_line = 0;
    int right_line = 0;
    int grid_row_index = 0;
};

struct XmlCompareResult {
    bool success = false;
    std::string error;
    std::vector<XmlCompareRow> grid_rows;
    std::vector<XmlCompareDiff> diffs;
    std::string left_text;
    std::string right_text;
};

struct XmlMergeResult {
    bool success = false;
    std::string content;
    std::string error;
};

}  // namespace xve
