#include "xmlvisualeditor/jsonrpc/jsonrpc_server.h"
#include "xmlvisualeditor/jsonrpc/method_handlers.h"
#include "xmlvisualeditor/services/document_service.h"
#include "xmlvisualeditor/services/service_container.h"

#include <nlohmann/json.hpp>

#include <stdexcept>
#include <string>

namespace xve {

namespace {

auto OptBool(const nlohmann::json& j, const char* key, bool def) -> bool {
    return (j.contains(key) && j[key].is_boolean()) ? j[key].get<bool>() : def;
}

auto OptString(const nlohmann::json& j, const char* key, const std::string& def = {}) -> std::string {
    return (j.contains(key) && j[key].is_string()) ? j[key].get<std::string>() : def;
}

auto OptInt(const nlohmann::json& j, const char* key, int def = 0) -> int {
    return (j.contains(key) && j[key].is_number_integer()) ? j[key].get<int>() : def;
}

auto ParseCompareOptions(const nlohmann::json& params) -> XmlCompareOptions {
    XmlCompareOptions o;
    if (!params.contains("options") || !params["options"].is_object()) return o;
    const auto& j = params["options"];
    o.whitespace_mode = OptString(j, "whitespaceMode", o.whitespace_mode);
    o.ignore_case = OptBool(j, "ignoreCase", o.ignore_case);
    o.preserve_node_name_case = OptBool(j, "preserveNodeNameCase", o.preserve_node_name_case);
    o.ignore_namespace = OptBool(j, "ignoreNamespace", o.ignore_namespace);
    o.ignore_prefixes = OptBool(j, "ignorePrefixes", o.ignore_prefixes);
    o.ignore_child_order = OptBool(j, "ignoreChildOrder", o.ignore_child_order);
    o.ignore_attribute_order = OptBool(j, "ignoreAttributeOrder", o.ignore_attribute_order);
    o.resolve_entities = OptBool(j, "resolveEntities", o.resolve_entities);
    o.ignore_text = OptBool(j, "ignoreText", o.ignore_text);
    o.ignore_depth = OptBool(j, "ignoreDepth", o.ignore_depth);
    o.ignore_attributes = OptBool(j, "ignoreAttributes", o.ignore_attributes);
    o.ignore_cdata = OptBool(j, "ignoreCData", o.ignore_cdata);
    o.ignore_comments = OptBool(j, "ignoreComments", o.ignore_comments);
    o.ignore_pi = OptBool(j, "ignorePI", o.ignore_pi);
    o.ignore_doctype = OptBool(j, "ignoreDoctype", o.ignore_doctype);
    o.ignore_xml_declaration = OptBool(j, "ignoreXmlDeclaration", o.ignore_xml_declaration);
    return o;
}

auto ParseDiffPayload(const nlohmann::json& j) -> XmlCompareDiff {
    XmlCompareDiff d;
    d.diff_index = OptInt(j, "diffIndex", 0);
    d.kind = OptString(j, "kind");
    d.node_kind = OptString(j, "nodeKind");
    d.path = OptString(j, "path");
    d.left_node_id = OptString(j, "leftNodeId");
    d.right_node_id = OptString(j, "rightNodeId");
    d.left_parent_id = OptString(j, "leftParentId");
    d.right_parent_id = OptString(j, "rightParentId");
    d.attr_name = OptString(j, "attrName");
    d.left_insert_pos = OptInt(j, "leftInsertPos", -1);
    d.right_insert_pos = OptInt(j, "rightInsertPos", -1);
    d.left_value = OptString(j, "leftValue");
    d.right_value = OptString(j, "rightValue");
    d.left_xml = OptString(j, "leftXml");
    d.right_xml = OptString(j, "rightXml");
    d.left_line = OptInt(j, "leftLine", 0);
    d.right_line = OptInt(j, "rightLine", 0);
    d.grid_row_index = OptInt(j, "gridRowIndex", 0);
    return d;
}

}  // namespace

void RegisterCompareHandlers(JsonRpcServer& server) {
    server.RegisterMethod(
        "xml.compare", [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
            if (!params.contains("leftXml") || !params["leftXml"].is_string() ||
                !params.contains("rightXml") || !params["rightXml"].is_string()) {
                throw std::invalid_argument("Missing required parameters: leftXml, rightXml");
            }
            const auto opts = ParseCompareOptions(params);
            const auto res = container.GetDocumentService()->CompareXml(
                params["leftXml"].get<std::string>(), params["rightXml"].get<std::string>(), opts);

            auto rows = nlohmann::json::array();
            for (const auto& r : res.grid_rows) {
                rows.push_back({{"rowIndex", r.row_index},
                                {"depth", r.depth},
                                {"kind", r.kind},
                                {"status", r.status},
                                {"diffIndex", r.diff_index},
                                {"leftName", r.left_name},
                                {"leftValue", r.left_value},
                                {"leftNodeId", r.left_node_id},
                                {"leftLine", r.left_line},
                                {"rightName", r.right_name},
                                {"rightValue", r.right_value},
                                {"rightNodeId", r.right_node_id},
                                {"rightLine", r.right_line}});
            }
            auto diffs = nlohmann::json::array();
            for (const auto& d : res.diffs) {
                diffs.push_back({{"diffIndex", d.diff_index},
                                 {"kind", d.kind},
                                 {"nodeKind", d.node_kind},
                                 {"path", d.path},
                                 {"leftNodeId", d.left_node_id},
                                 {"rightNodeId", d.right_node_id},
                                 {"leftParentId", d.left_parent_id},
                                 {"rightParentId", d.right_parent_id},
                                 {"attrName", d.attr_name},
                                 {"leftInsertPos", d.left_insert_pos},
                                 {"rightInsertPos", d.right_insert_pos},
                                 {"leftValue", d.left_value},
                                 {"rightValue", d.right_value},
                                 {"leftXml", d.left_xml},
                                 {"rightXml", d.right_xml},
                                 {"leftLine", d.left_line},
                                 {"rightLine", d.right_line},
                                 {"gridRowIndex", d.grid_row_index}});
            }
            return {{"success", res.success},
                    {"error", res.error},
                    {"gridRows", std::move(rows)},
                    {"diffs", std::move(diffs)},
                    {"leftText", res.left_text},
                    {"rightText", res.right_text}};
        });

    server.RegisterMethod(
        "xml.mergeDiff", [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
            if (!params.contains("targetXml") || !params["targetXml"].is_string() ||
                !params.contains("diff") || !params["diff"].is_object()) {
                throw std::invalid_argument("Missing required parameters: targetXml, diff");
            }
            const bool left_to_right = OptBool(params, "leftToRight", true);
            const auto diff = ParseDiffPayload(params["diff"]);
            const auto res = container.GetDocumentService()->MergeXmlDiff(
                params["targetXml"].get<std::string>(), diff, left_to_right);
            return {{"success", res.success}, {"content", res.content}, {"error", res.error}};
        });
}

}  // namespace xve
