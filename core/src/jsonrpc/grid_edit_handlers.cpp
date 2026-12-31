#include "xmlvisualeditor/jsonrpc/jsonrpc_server.h"
#include "xmlvisualeditor/jsonrpc/method_handlers.h"
#include "xmlvisualeditor/services/grid_edit_service.h"
#include "xmlvisualeditor/services/service_container.h"

#include <nlohmann/json.hpp>

#include <stdexcept>
#include <string>
#include <vector>

namespace xve {

namespace {

auto RequireString(const nlohmann::json& params, const char* key) -> std::string {
    if (!params.contains(key) || !params[key].is_string()) {
        throw std::invalid_argument(std::string("Missing required string parameter: ") + key);
    }
    return params[key].get<std::string>();
}

auto OptionalString(const nlohmann::json& params, const char* key, const std::string& def = {}) -> std::string {
    if (params.contains(key) && params[key].is_string()) {
        return params[key].get<std::string>();
    }
    return def;
}

auto OptionalStringList(const nlohmann::json& params, const char* key) -> std::vector<std::string> {
    std::vector<std::string> out;
    if (params.contains(key) && params[key].is_array()) {
        for (const auto& item : params[key]) {
            if (item.is_string()) out.push_back(item.get<std::string>());
        }
    }
    return out;
}

auto ResultToJson(const GridEditResult& r) -> nlohmann::json {
    nlohmann::json out = {{"success", r.success}, {"content", r.content}};
    if (!r.error.empty()) out["error"] = r.error;
    return out;
}

}  // namespace

void RegisterGridEditHandlers(JsonRpcServer& server) {
    server.RegisterMethod(
        "gridEdit.setCellValue", [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
            return ResultToJson(container.GetGridEditService()->SetCellValue(
                RequireString(params, "documentId"),
                RequireString(params, "rowNodeId"),
                OptionalString(params, "columnId"),
                RequireString(params, "value")));
        });

    server.RegisterMethod(
        "gridEdit.renameNode", [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
            return ResultToJson(container.GetGridEditService()->RenameNode(
                RequireString(params, "documentId"),
                RequireString(params, "rowNodeId"),
                OptionalString(params, "columnId"),
                OptionalString(params, "oldName"),
                RequireString(params, "newName")));
        });

    server.RegisterMethod(
        "gridEdit.insertElement", [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
            const bool insert_required = params.contains("insertRequired") && params["insertRequired"].is_boolean()
                                             ? params["insertRequired"].get<bool>()
                                             : true;
            return ResultToJson(container.GetGridEditService()->InsertElement(
                RequireString(params, "documentId"),
                OptionalString(params, "schemaId"),
                RequireString(params, "parentNodeId"),
                RequireString(params, "elementName"),
                OptionalString(params, "position", "child"),
                insert_required));
        });

    server.RegisterMethod(
        "gridEdit.setAttribute", [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
            const bool remove = params.contains("remove") && params["remove"].is_boolean()
                                    ? params["remove"].get<bool>()
                                    : false;
            return ResultToJson(container.GetGridEditService()->SetAttribute(
                RequireString(params, "documentId"),
                RequireString(params, "nodeId"),
                RequireString(params, "attrName"),
                OptionalString(params, "value"),
                remove));
        });

    server.RegisterMethod(
        "gridEdit.insertRow", [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
            return ResultToJson(container.GetGridEditService()->InsertRow(
                RequireString(params, "documentId"),
                RequireString(params, "referenceRowNodeId"),
                OptionalString(params, "position", "after")));
        });

    server.RegisterMethod(
        "gridEdit.insertComment", [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
            return ResultToJson(container.GetGridEditService()->InsertComment(
                RequireString(params, "documentId"),
                RequireString(params, "targetRowNodeId"),
                OptionalString(params, "targetColumnId"),
                OptionalString(params, "text", "comment")));
        });

    server.RegisterMethod(
        "gridEdit.deleteNodes", [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
            GridDeleteTarget target;
            target.row_node_ids = OptionalStringList(params, "rowNodeIds");
            target.column_ids = OptionalStringList(params, "columnIds");
            if (params.contains("cellRange") && params["cellRange"].is_object()) {
                target.cell_range_rows = OptionalStringList(params["cellRange"], "rowNodeIds");
                target.cell_range_cols = OptionalStringList(params["cellRange"], "columnIds");
            }
            return ResultToJson(container.GetGridEditService()->DeleteNodes(
                RequireString(params, "documentId"), target));
        });

    server.RegisterMethod(
        "gridEdit.pasteXml", [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
            return ResultToJson(container.GetGridEditService()->PasteXml(
                RequireString(params, "documentId"),
                RequireString(params, "xmlText"),
                OptionalString(params, "targetRowNodeId"),
                OptionalString(params, "targetColumnId"),
                OptionalString(params, "position", "before")));
        });

    server.RegisterMethod(
        "gridEdit.pasteTsv", [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
            return ResultToJson(container.GetGridEditService()->PasteTsv(
                RequireString(params, "documentId"),
                RequireString(params, "tsvText"),
                OptionalString(params, "tableParentId"),
                RequireString(params, "anchorRowNodeId"),
                OptionalString(params, "anchorColumnId"),
                OptionalStringList(params, "columnOrder")));
        });

    server.RegisterMethod(
        "gridEdit.pasteColumns", [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
            std::vector<GridColumnPayload> cols;
            if (params.contains("columns") && params["columns"].is_array()) {
                for (const auto& item : params["columns"]) {
                    if (!item.is_object()) continue;
                    GridColumnPayload p;
                    p.name = OptionalString(item, "name");
                    p.is_attr = item.contains("isAttr") && item["isAttr"].is_boolean() && item["isAttr"].get<bool>();
                    p.values = OptionalStringList(item, "values");
                    cols.push_back(std::move(p));
                }
            }
            return ResultToJson(container.GetGridEditService()->PasteColumns(
                RequireString(params, "documentId"),
                RequireString(params, "tableParentId"),
                RequireString(params, "targetColumnId"),
                OptionalString(params, "position", "before"),
                cols));
        });

    server.RegisterMethod(
        "gridEdit.moveNodes", [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
            const bool copy_mode = params.contains("copyMode") && params["copyMode"].is_boolean() &&
                                   params["copyMode"].get<bool>();
            return ResultToJson(container.GetGridEditService()->MoveNodes(
                RequireString(params, "documentId"),
                OptionalStringList(params, "sourceNodeIds"),
                RequireString(params, "targetNodeId"),
                OptionalString(params, "position", "before"),
                copy_mode));
        });

    server.RegisterMethod(
        "gridEdit.moveColumns", [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
            const bool copy_mode = params.contains("copyMode") && params["copyMode"].is_boolean() &&
                                   params["copyMode"].get<bool>();
            return ResultToJson(container.GetGridEditService()->MoveColumns(
                RequireString(params, "documentId"),
                RequireString(params, "tableParentId"),
                OptionalStringList(params, "sourceColumnIds"),
                RequireString(params, "targetColumnId"),
                OptionalString(params, "position", "before"),
                copy_mode));
        });

    server.RegisterMethod(
        "gridEdit.moveCellBlock", [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
            const bool copy_mode = params.contains("copyMode") && params["copyMode"].is_boolean() &&
                                   params["copyMode"].get<bool>();
            return ResultToJson(container.GetGridEditService()->MoveCellBlock(
                RequireString(params, "documentId"),
                OptionalString(params, "tableParentId"),
                OptionalStringList(params, "srcRowIds"),
                OptionalStringList(params, "srcColIds"),
                RequireString(params, "dstRowId"),
                RequireString(params, "dstColId"),
                OptionalStringList(params, "columnOrder"),
                copy_mode));
        });

    server.RegisterMethod(
        "gridEdit.sortTableColumn", [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
            const std::string doc_id = RequireString(params, "documentId");
            const std::string parent_id = RequireString(params, "tableParentId");
            const std::string row_tag = OptionalString(params, "rowTagName");
            if (params.contains("sortSpecs") && params["sortSpecs"].is_array() && !params["sortSpecs"].empty()) {
                std::vector<GridSortSpec> specs;
                for (const auto& item : params["sortSpecs"]) {
                    if (!item.is_object()) continue;
                    GridSortSpec s;
                    s.column_id = OptionalString(item, "columnId");
                    s.ascending = OptionalString(item, "direction", "asc") != "desc";
                    if (!s.column_id.empty()) specs.push_back(std::move(s));
                }
                return ResultToJson(
                    container.GetGridEditService()->SortTableColumns(doc_id, parent_id, specs, row_tag));
            }
            const std::string dir = OptionalString(params, "direction", "asc");
            return ResultToJson(container.GetGridEditService()->SortTableColumn(
                doc_id, parent_id, RequireString(params, "columnId"), dir != "desc", row_tag));
        });

    server.RegisterMethod(
        "gridEdit.getCellSchemaHints", [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
            const auto hints = container.GetGridEditService()->GetCellSchemaHints(
                RequireString(params, "schemaId"),
                OptionalStringList(params, "elementPath"),
                OptionalString(params, "attrName"));
            return {{"typeName", hints.type_name},
                    {"enumValues", hints.enum_values},
                    {"isBoolean", hints.is_boolean},
                    {"defaultValue", hints.default_value}};
        });

    server.RegisterMethod(
        "gridEdit.getRenameSchemaHints", [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
            const bool is_attr = params.contains("isAttr") && params["isAttr"].is_boolean() &&
                                 params["isAttr"].get<bool>();
            const auto suggestions = container.GetGridEditService()->GetRenameSchemaHints(
                RequireString(params, "schemaId"),
                OptionalStringList(params, "parentPath"),
                is_attr);
            return {{"suggestions", suggestions}};
        });

    server.RegisterMethod(
        "gridEdit.replaceValues", [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
            std::vector<GridReplaceTarget> targets;
            if (params.contains("targets") && params["targets"].is_array()) {
                for (const auto& item : params["targets"]) {
                    if (!item.is_object()) continue;
                    GridReplaceTarget t;
                    t.row_node_id = OptionalString(item, "rowNodeId");
                    t.column_id = OptionalString(item, "columnId");
                    if (!t.row_node_id.empty()) targets.push_back(std::move(t));
                }
            }
            const bool case_sensitive = params.contains("caseSensitive") && params["caseSensitive"].is_boolean() &&
                                        params["caseSensitive"].get<bool>();
            const bool whole_cell = params.contains("wholeCell") && params["wholeCell"].is_boolean() &&
                                    params["wholeCell"].get<bool>();
            const bool use_regex = params.contains("useRegex") && params["useRegex"].is_boolean() &&
                                   params["useRegex"].get<bool>();
            const std::string scope_tag = OptionalString(params, "scopeTag");
            const std::string scope_attr = OptionalString(params, "scopeAttr");
            const auto res = container.GetGridEditService()->ReplaceValues(
                RequireString(params, "documentId"),
                targets,
                RequireString(params, "findText"),
                OptionalString(params, "replaceText"),
                case_sensitive,
                whole_cell,
                use_regex,
                scope_tag,
                scope_attr);
            nlohmann::json out = {
                {"success", res.success},
                {"replacedCount", res.replaced_count},
                {"content", res.content},
            };
            if (!res.error.empty()) out["error"] = res.error;
            return out;
        });

    server.RegisterMethod(
        "gridEdit.lookupReplace", [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
            std::vector<GridReplaceTarget> targets;
            if (params.contains("targets") && params["targets"].is_array()) {
                for (const auto& item : params["targets"]) {
                    if (!item.is_object()) continue;
                    GridReplaceTarget t;
                    t.row_node_id = OptionalString(item, "rowNodeId");
                    t.column_id = OptionalString(item, "columnId");
                    if (!t.row_node_id.empty()) targets.push_back(std::move(t));
                }
            }
            std::vector<GridLookupMapping> mappings;
            if (params.contains("mappings") && params["mappings"].is_array()) {
                for (const auto& item : params["mappings"]) {
                    if (!item.is_object()) continue;
                    GridLookupMapping m{OptionalString(item, "key"), OptionalString(item, "value")};
                    if (!m.key.empty()) mappings.push_back(std::move(m));
                }
            }
            const bool case_sensitive = params.contains("caseSensitive") && params["caseSensitive"].is_boolean() &&
                                        params["caseSensitive"].get<bool>();
            const bool whole_cell = !params.contains("wholeCell") || !params["wholeCell"].is_boolean() ||
                                    params["wholeCell"].get<bool>();
            const bool dry_run = params.contains("dryRun") && params["dryRun"].is_boolean() &&
                                 params["dryRun"].get<bool>();
            const auto res = container.GetGridEditService()->LookupReplace(
                RequireString(params, "documentId"),
                targets,
                mappings,
                case_sensitive,
                whole_cell,
                OptionalString(params, "scopeTag"),
                OptionalString(params, "scopeAttr"),
                dry_run);
            nlohmann::json out = {
                {"success", res.success},
                {"replacedCount", res.replaced_count},
                {"content", res.content},
            };
            if (!res.error.empty()) out["error"] = res.error;
            return out;
        });

    server.RegisterMethod(
        "gridEdit.populateByXPath", [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
            const bool dry_run = !params.contains("dryRun") || !params["dryRun"].is_boolean() ||
                                 params["dryRun"].get<bool>();
            const auto res = container.GetGridEditService()->PopulateByXPath(
                RequireString(params, "documentId"),
                RequireString(params, "tableParentId"),
                RequireString(params, "rowTagName"),
                OptionalString(params, "targetColumnSuffix"),
                RequireString(params, "xpathExpr"),
                dry_run,
                OptionalString(params, "insertAfterCol"));
            nlohmann::json rows_json = nlohmann::json::array();
            for (const auto& row : res.rows) {
                rows_json.push_back({
                    {"rowNodeId", row.row_node_id},
                    {"currentValue", row.current_value},
                    {"nextValue", row.next_value},
                });
            }
            nlohmann::json out = {
                {"success", res.success},
                {"affectedCount", res.affected_count},
                {"rows", rows_json},
                {"numericCount", res.numeric_count},
                {"sum", res.sum},
                {"avg", res.avg},
                {"min", res.min_val},
                {"max", res.max_val},
                {"content", res.content},
            };
            if (!res.error.empty()) out["error"] = res.error;
            return out;
        });
}

}  // namespace xve
