#pragma once

#include "xmlvisualeditor/services/grid_edit_service.h"

namespace xve {

class IDocumentService;
class ISchemaService;

class GridEditServiceImpl : public IGridEditService {
public:
    GridEditServiceImpl(IDocumentService* document_service, ISchemaService* schema_service);

    auto SetCellValue(const std::string& doc_id,
                      const std::string& row_node_id,
                      const std::string& column_id,
                      const std::string& value) -> GridEditResult override;

    auto RenameNode(const std::string& doc_id,
                    const std::string& row_node_id,
                    const std::string& column_id,
                    const std::string& old_name,
                    const std::string& new_name) -> GridEditResult override;

    auto InsertElement(const std::string& doc_id,
                       const std::string& schema_id,
                       const std::string& parent_node_id,
                       const std::string& element_name,
                       const std::string& position,
                       bool insert_required) -> GridEditResult override;

    auto SetAttribute(const std::string& doc_id,
                      const std::string& node_id,
                      const std::string& attr_name,
                      const std::string& value,
                      bool remove) -> GridEditResult override;

    auto InsertRow(const std::string& doc_id,
                   const std::string& reference_row_node_id,
                   const std::string& position) -> GridEditResult override;

    auto InsertComment(const std::string& doc_id,
                       const std::string& target_row_node_id,
                       const std::string& target_column_id,
                       const std::string& text) -> GridEditResult override;

    auto DeleteNodes(const std::string& doc_id,
                     const GridDeleteTarget& target) -> GridEditResult override;

    auto PasteXml(const std::string& doc_id,
                  const std::string& xml_text,
                  const std::string& target_row_node_id,
                  const std::string& target_column_id,
                  const std::string& position = "before") -> GridEditResult override;

    auto PasteTsv(const std::string& doc_id,
                  const std::string& tsv_text,
                  const std::string& table_parent_id,
                  const std::string& anchor_row_node_id,
                  const std::string& anchor_column_id,
                  const std::vector<std::string>& column_order) -> GridEditResult override;

    auto PasteColumns(const std::string& doc_id,
                      const std::string& table_parent_id,
                      const std::string& target_column_id,
                      const std::string& position,
                      const std::vector<GridColumnPayload>& columns) -> GridEditResult override;

    auto MoveNodes(const std::string& doc_id,
                   const std::vector<std::string>& source_node_ids,
                   const std::string& target_node_id,
                   const std::string& position,
                   bool copy_mode) -> GridEditResult override;

    auto MoveColumns(const std::string& doc_id,
                     const std::string& table_parent_id,
                     const std::vector<std::string>& source_column_ids,
                     const std::string& target_column_id,
                     const std::string& position,
                     bool copy_mode) -> GridEditResult override;

    auto MoveCellBlock(const std::string& doc_id,
                       const std::string& table_parent_id,
                       const std::vector<std::string>& src_row_ids,
                       const std::vector<std::string>& src_col_ids,
                       const std::string& dst_row_id,
                       const std::string& dst_col_id,
                       const std::vector<std::string>& column_order,
                       bool copy_mode) -> GridEditResult override;

    auto SortTableColumn(const std::string& doc_id,
                         const std::string& table_parent_id,
                         const std::string& column_id,
                         bool ascending,
                         const std::string& row_tag_name = "") -> GridEditResult override;

    auto SortTableColumns(const std::string& doc_id,
                          const std::string& table_parent_id,
                          const std::vector<GridSortSpec>& sort_specs,
                          const std::string& row_tag_name = "") -> GridEditResult override;

    auto GetCellSchemaHints(const std::string& schema_id,
                            const std::vector<std::string>& element_path,
                            const std::string& attr_name) -> GridCellSchemaHints override;

    auto GetRenameSchemaHints(const std::string& schema_id,
                              const std::vector<std::string>& parent_path,
                              bool is_attr) -> std::vector<std::string> override;

    auto ReplaceValues(const std::string& doc_id,
                       const std::vector<GridReplaceTarget>& targets,
                       const std::string& find_text,
                       const std::string& replace_text,
                       bool case_sensitive,
                       bool whole_cell,
                       bool use_regex = false,
                       const std::string& scope_tag = "",
                       const std::string& scope_attr = "") -> GridReplaceResult override;

    auto LookupReplace(const std::string& doc_id,
                       const std::vector<GridReplaceTarget>& targets,
                       const std::vector<GridLookupMapping>& mappings,
                       bool case_sensitive,
                       bool whole_cell,
                       const std::string& scope_tag = "",
                       const std::string& scope_attr = "",
                       bool dry_run = false) -> GridReplaceResult override;

    auto PopulateByXPath(const std::string& doc_id,
                         const std::string& table_parent_id,
                         const std::string& row_tag_name,
                         const std::string& target_column_suffix,
                         const std::string& xpath_expr,
                         bool dry_run = true,
                         const std::string& insert_after_col = "") -> GridXPathPopulateResult override;

private:
    auto SerializeAndSync(const std::string& doc_id) -> GridEditResult;

    IDocumentService* document_service_;
    ISchemaService* schema_service_;
};

}  // namespace xve
