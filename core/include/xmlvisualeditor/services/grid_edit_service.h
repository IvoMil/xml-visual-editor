#pragma once

#include <string>
#include <vector>

namespace xve {

struct GridEditResult {
    bool success = false;
    std::string content;
    std::string error;
};

struct GridCellSchemaHints {
    std::string type_name;
    std::vector<std::string> enum_values;
    bool is_boolean = false;
    std::string default_value;
};

struct GridDeleteTarget {
    std::vector<std::string> row_node_ids;
    std::vector<std::string> column_ids;
    std::vector<std::string> cell_range_rows;
    std::vector<std::string> cell_range_cols;
};

struct GridColumnPayload {
    std::string name;
    bool is_attr = false;
    std::vector<std::string> values;
};

struct GridSortSpec {
    std::string column_id;
    bool ascending = true;
};

struct GridReplaceTarget {
    std::string row_node_id;
    std::string column_id;
};

struct GridReplaceResult {
    bool success = false;
    int replaced_count = 0;
    std::string content;
    std::string error;
};

struct GridLookupMapping {
    std::string key;
    std::string value;
};

struct GridXPathPreviewRow {
    std::string row_node_id;
    std::string current_value;
    std::string next_value;
};

struct GridXPathPopulateResult {
    bool success = false;
    int affected_count = 0;
    std::vector<GridXPathPreviewRow> rows;
    int numeric_count = 0;
    double sum = 0.0;
    double avg = 0.0;
    double min_val = 0.0;
    double max_val = 0.0;
    std::string content;
    std::string error;
};

class IGridEditService {
public:
    virtual ~IGridEditService() = default;

    virtual auto SetCellValue(const std::string& doc_id,
                              const std::string& row_node_id,
                              const std::string& column_id,
                              const std::string& value) -> GridEditResult = 0;

    virtual auto RenameNode(const std::string& doc_id,
                            const std::string& row_node_id,
                            const std::string& column_id,
                            const std::string& old_name,
                            const std::string& new_name) -> GridEditResult = 0;

    virtual auto InsertElement(const std::string& doc_id,
                               const std::string& schema_id,
                               const std::string& parent_node_id,
                               const std::string& element_name,
                               const std::string& position,
                               bool insert_required) -> GridEditResult = 0;

    virtual auto SetAttribute(const std::string& doc_id,
                              const std::string& node_id,
                              const std::string& attr_name,
                              const std::string& value,
                              bool remove) -> GridEditResult = 0;

    virtual auto InsertRow(const std::string& doc_id,
                           const std::string& reference_row_node_id,
                           const std::string& position) -> GridEditResult = 0;

    virtual auto InsertComment(const std::string& doc_id,
                               const std::string& target_row_node_id,
                               const std::string& target_column_id,
                               const std::string& text) -> GridEditResult = 0;

    virtual auto DeleteNodes(const std::string& doc_id,
                             const GridDeleteTarget& target) -> GridEditResult = 0;

    virtual auto PasteXml(const std::string& doc_id,
                          const std::string& xml_text,
                          const std::string& target_row_node_id,
                          const std::string& target_column_id,
                          const std::string& position = "before") -> GridEditResult = 0;

    virtual auto PasteTsv(const std::string& doc_id,
                          const std::string& tsv_text,
                          const std::string& table_parent_id,
                          const std::string& anchor_row_node_id,
                          const std::string& anchor_column_id,
                          const std::vector<std::string>& column_order) -> GridEditResult = 0;

    virtual auto PasteColumns(const std::string& doc_id,
                              const std::string& table_parent_id,
                              const std::string& target_column_id,
                              const std::string& position,
                              const std::vector<GridColumnPayload>& columns) -> GridEditResult = 0;

    virtual auto MoveNodes(const std::string& doc_id,
                           const std::vector<std::string>& source_node_ids,
                           const std::string& target_node_id,
                           const std::string& position,
                           bool copy_mode) -> GridEditResult = 0;

    virtual auto MoveColumns(const std::string& doc_id,
                             const std::string& table_parent_id,
                             const std::vector<std::string>& source_column_ids,
                             const std::string& target_column_id,
                             const std::string& position,
                             bool copy_mode) -> GridEditResult = 0;

    virtual auto MoveCellBlock(const std::string& doc_id,
                               const std::string& table_parent_id,
                               const std::vector<std::string>& src_row_ids,
                               const std::vector<std::string>& src_col_ids,
                               const std::string& dst_row_id,
                               const std::string& dst_col_id,
                               const std::vector<std::string>& column_order,
                               bool copy_mode) -> GridEditResult = 0;

    virtual auto SortTableColumn(const std::string& doc_id,
                                 const std::string& table_parent_id,
                                 const std::string& column_id,
                                 bool ascending,
                                 const std::string& row_tag_name = "") -> GridEditResult = 0;

    virtual auto SortTableColumns(const std::string& doc_id,
                                  const std::string& table_parent_id,
                                  const std::vector<GridSortSpec>& sort_specs,
                                  const std::string& row_tag_name = "") -> GridEditResult = 0;

    virtual auto GetCellSchemaHints(const std::string& schema_id,
                                    const std::vector<std::string>& element_path,
                                    const std::string& attr_name) -> GridCellSchemaHints = 0;

    virtual auto GetRenameSchemaHints(const std::string& schema_id,
                                      const std::vector<std::string>& parent_path,
                                      bool is_attr) -> std::vector<std::string> = 0;

    virtual auto ReplaceValues(const std::string& doc_id,
                               const std::vector<GridReplaceTarget>& targets,
                               const std::string& find_text,
                               const std::string& replace_text,
                               bool case_sensitive,
                               bool whole_cell,
                               bool use_regex = false,
                               const std::string& scope_tag = "",
                               const std::string& scope_attr = "") -> GridReplaceResult = 0;

    virtual auto LookupReplace(const std::string& doc_id,
                               const std::vector<GridReplaceTarget>& targets,
                               const std::vector<GridLookupMapping>& mappings,
                               bool case_sensitive,
                               bool whole_cell,
                               const std::string& scope_tag = "",
                               const std::string& scope_attr = "",
                               bool dry_run = false) -> GridReplaceResult = 0;

    virtual auto PopulateByXPath(const std::string& doc_id,
                                 const std::string& table_parent_id,
                                 const std::string& row_tag_name,
                                 const std::string& target_column_suffix,
                                 const std::string& xpath_expr,
                                 bool dry_run = true,
                                 const std::string& insert_after_col = "") -> GridXPathPopulateResult = 0;
};

}  // namespace xve
