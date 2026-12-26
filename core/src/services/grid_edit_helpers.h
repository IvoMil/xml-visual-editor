#pragma once

#include <pugixml.hpp>

#include <string>
#include <string_view>
#include <utility>
#include <vector>

namespace xve::grid_edit {

auto IsGroupNodeId(std::string_view raw_id) -> bool;

/** Collect a contiguous same-tag sibling run starting at `first` (stopping at any
 *  different element tag or comment — matches Grid View's `groupChildSegments`). */
auto CollectContiguousGroupRun(pugi::xml_node first) -> std::vector<pugi::xml_node>;

auto ResolveTableRows(pugi::xml_node table_parent, const std::string& target_col_suffix)
    -> std::vector<pugi::xml_node>;

auto IsAncestorOf(pugi::xml_node maybe_anc, pugi::xml_node node) -> bool;
auto StripSuffix(std::string_view id, std::string_view suffix) -> std::string_view;
auto SplitAttrNodeId(std::string_view raw_id) -> std::pair<std::string, std::string>;
auto ExtractColumnSuffix(std::string_view column_id) -> std::string;
auto ExtractColumnParentId(std::string_view column_id) -> std::string;
auto IsValidXmlName(std::string_view name) -> bool;
auto SanitizeXmlCommentText(std::string_view raw) -> std::string;
auto ResolveNodeById(pugi::xml_node root, std::string_view raw_id) -> pugi::xml_node;

void SetElementDirectText(pugi::xml_node elem, const std::string& value);
auto GetElementDirectText(pugi::xml_node elem) -> std::string;

auto ParseCommentColSuffix(std::string_view col_suffix, std::string& out_anchor, int& out_slot) -> bool;
auto FindRowCommentForSuffix(pugi::xml_node row, std::string_view col_suffix) -> pugi::xml_node;
void SetRowCellValue(pugi::xml_node row, const std::string& col_suffix, const std::string& value);
auto GetRowCellValue(pugi::xml_node row, const std::string& col_suffix) -> std::string;

auto CloneRowSkeleton(pugi::xml_node template_row, pugi::xml_node parent, pugi::xml_node ref,
                      bool before) -> pugi::xml_node;
auto DetectIndent(std::string_view xml_text) -> std::string;
auto ParseCsvLine(std::string_view line, char delim) -> std::vector<std::string>;
auto ParseTsvMatrix(std::string_view raw) -> std::vector<std::vector<std::string>>;

}  // namespace xve::grid_edit
