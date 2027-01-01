#include "xmlvisualeditor/jsonrpc/jsonrpc_server.h"
#include "xmlvisualeditor/jsonrpc/method_handlers.h"
#include "xmlvisualeditor/services/schema_graph_service.h"
#include "xmlvisualeditor/services/schema_service.h"
#include "xmlvisualeditor/services/service_container.h"

#include <nlohmann/json.hpp>

#include <stdexcept>
#include <string>

namespace xve {

void RegisterSchemaHandlers(JsonRpcServer& server) {
    server.RegisterMethod("schema.load",
                          [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
                              if (!params.contains("schema_id") || !params["schema_id"].is_string()) {
                                  throw std::invalid_argument("Missing required parameter: schema_id");
                              }
                              if (!params.contains("file_path") || !params["file_path"].is_string()) {
                                  throw std::invalid_argument("Missing required parameter: file_path");
                              }
                              bool success = container.GetSchemaService()->LoadSchemaFromFile(
                                  params["schema_id"].get<std::string>(), params["file_path"].get<std::string>());
                              return {{"success", success}};
                          });

    server.RegisterMethod("schema.loadFromString",
                          [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
                              if (!params.contains("schema_id") || !params["schema_id"].is_string()) {
                                  throw std::invalid_argument("Missing required parameter: schema_id");
                              }
                              if (!params.contains("content") || !params["content"].is_string()) {
                                  throw std::invalid_argument("Missing required parameter: content");
                              }
                              bool success = container.GetSchemaService()->LoadSchemaFromString(
                                  params["schema_id"].get<std::string>(), params["content"].get<std::string>());
                              return {{"success", success}};
                          });

    server.RegisterMethod(
        "schema.unload", [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
            if (!params.contains("schema_id") || !params["schema_id"].is_string()) {
                throw std::invalid_argument("Missing required parameter: schema_id");
            }
            bool success = container.GetSchemaService()->UnloadSchema(params["schema_id"].get<std::string>());
            return {{"success", success}};
        });

    server.RegisterMethod(
        "schema.getRootElements", [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
            if (!params.contains("schema_id") || !params["schema_id"].is_string()) {
                throw std::invalid_argument("Missing required parameter: schema_id");
            }
            auto elements = container.GetSchemaService()->GetRootElements(params["schema_id"].get<std::string>());
            return {{"elements", elements}};
        });

    server.RegisterMethod(
        "schema.getElementInfo", [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
            if (!params.contains("schema_id") || !params["schema_id"].is_string()) {
                throw std::invalid_argument("Missing required parameter: schema_id");
            }
            if (!params.contains("element_name") || !params["element_name"].is_string()) {
                throw std::invalid_argument("Missing required parameter: element_name");
            }
            auto info = container.GetSchemaService()->GetElementInfo(params["schema_id"].get<std::string>(),
                                                                     params["element_name"].get<std::string>());
            if (!info.has_value()) {
                throw std::runtime_error("Element not found: " + params["element_name"].get<std::string>());
            }
            return {{"element_info",
                     {{"name", info->name},
                      {"namespace_uri", info->namespace_uri},
                      {"type_name", info->type_name},
                      {"min_occurs", info->min_occurs},
                      {"max_occurs", info->max_occurs},
                      {"nillable", info->nillable},
                      {"is_abstract", info->is_abstract},
                      {"substitution_group", info->substitution_group},
                      {"default_value", info->default_value},
                      {"fixed_value", info->fixed_value},
                      {"documentation", info->documentation}}}};
        });

    server.RegisterMethod("schema.getAllowedChildren",
                          [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
                              if (!params.contains("schema_id") || !params["schema_id"].is_string()) {
                                  throw std::invalid_argument("Missing required parameter: schema_id");
                              }
                              if (!params.contains("element_name") || !params["element_name"].is_string()) {
                                  throw std::invalid_argument("Missing required parameter: element_name");
                              }
                              auto children = container.GetSchemaService()->GetAllowedChildren(
                                  params["schema_id"].get<std::string>(), params["element_name"].get<std::string>());
                              return {{"children", children}};
                          });

    server.RegisterMethod("schema.getAllowedAttributes",
                          [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
                              if (!params.contains("schema_id") || !params["schema_id"].is_string()) {
                                  throw std::invalid_argument("Missing required parameter: schema_id");
                              }
                              if (!params.contains("element_name") || !params["element_name"].is_string()) {
                                  throw std::invalid_argument("Missing required parameter: element_name");
                              }
                              auto attrs = container.GetSchemaService()->GetAllowedAttributes(
                                  params["schema_id"].get<std::string>(), params["element_name"].get<std::string>());
                              auto result = nlohmann::json::array();
                              for (const auto& [attr_name, attr_info] : attrs) {
                                  result.push_back({{"name", attr_info.name},
                                                    {"type_name", attr_info.type_name},
                                                    {"required", attr_info.required},
                                                    {"default_value", attr_info.default_value},
                                                    {"use", attr_info.use}});
                              }
                              return {{"attributes", result}};
                          });

    server.RegisterMethod("schema.getEnumerationValues",
                          [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
                              if (!params.contains("schema_id") || !params["schema_id"].is_string()) {
                                  throw std::invalid_argument("Missing required parameter: schema_id");
                              }
                              if (!params.contains("type_name") || !params["type_name"].is_string()) {
                                  throw std::invalid_argument("Missing required parameter: type_name");
                              }
                              auto values = container.GetSchemaService()->GetEnumerationValues(
                                  params["schema_id"].get<std::string>(), params["type_name"].get<std::string>());
                              return {{"values", values}};
                          });

    server.RegisterMethod("schema.getGraphOverview",
                          [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
                              if (!params.contains("schema_id") || !params["schema_id"].is_string()) {
                                  throw std::invalid_argument("Missing required parameter: schema_id");
                              }
                              std::string root_symbol = params.value("root_symbol", std::string{});
                              std::string symbol_kind = params.value("symbol_kind", std::string{"element"});
                              std::string target_type = params.value("target_type", std::string{});
                              std::string target_element = params.value("target_element", std::string{});
                              std::vector<std::string> element_path;
                              if (params.contains("element_path") && params["element_path"].is_array()) {
                                  for (const auto& item : params["element_path"]) {
                                      if (item.is_string())
                                          element_path.push_back(item.get<std::string>());
                                  }
                              }
                              return container.GetSchemaGraphService()->GetGraphOverview(
                                  params["schema_id"].get<std::string>(), root_symbol, symbol_kind, element_path,
                                  target_type, target_element);
                          });

    server.RegisterMethod("schema.expandGraphNode",
                          [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
                              if (!params.contains("schema_id") || !params["schema_id"].is_string()) {
                                  throw std::invalid_argument("Missing required parameter: schema_id");
                              }
                              if (!params.contains("node_id") || !params["node_id"].is_string()) {
                                  throw std::invalid_argument("Missing required parameter: node_id");
                              }
                              if (!params.contains("element_name") || !params["element_name"].is_string()) {
                                  throw std::invalid_argument("Missing required parameter: element_name");
                              }
                              std::string type_name = params.value("type_name", std::string{});
                              std::vector<std::string> ancestor_types;
                              if (params.contains("ancestor_types") && params["ancestor_types"].is_array()) {
                                  for (const auto& item : params["ancestor_types"]) {
                                      if (item.is_string())
                                          ancestor_types.push_back(item.get<std::string>());
                                  }
                              }
                              return container.GetSchemaGraphService()->ExpandGraphNode(
                                  params["schema_id"].get<std::string>(), params["node_id"].get<std::string>(),
                                  params["element_name"].get<std::string>(), type_name, ancestor_types);
                          });

    server.RegisterMethod("schema.searchGraphSymbols",
                          [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
                              if (!params.contains("schema_id") || !params["schema_id"].is_string()) {
                                  throw std::invalid_argument("Missing required parameter: schema_id");
                              }
                              std::string query = params.value("query", std::string{});
                              return container.GetSchemaGraphService()->SearchGraphSymbols(
                                  params["schema_id"].get<std::string>(), query);
                          });

    server.RegisterMethod("schema.getSampleXmlInitData",
                          [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
                              if (!params.contains("schema_id") || !params["schema_id"].is_string()) {
                                  throw std::invalid_argument("Missing required parameter: schema_id");
                              }
                              const auto schema_id = params["schema_id"].get<std::string>();
                              auto* svc = container.GetSchemaService();
                              if (!svc || !svc->IsSchemaLoaded(schema_id)) {
                                  return {{"error", "Schema not loaded: " + schema_id}};
                              }
                              return {{"rootElements", svc->GetRootElements(schema_id)},
                                      {"targetNamespace", svc->GetTargetNamespace(schema_id)}};
                          });

    server.RegisterMethod("schema.generateSampleXml",
                          [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
                              if (!params.contains("schema_id") || !params["schema_id"].is_string()) {
                                  throw std::invalid_argument("Missing required parameter: schema_id");
                              }
                              nlohmann::json opts = params.contains("options") && params["options"].is_object()
                                                        ? params["options"]
                                                        : nlohmann::json::object();
                              return container.GetSchemaGraphService()->GenerateSampleXml(
                                  params["schema_id"].get<std::string>(), opts);
                          });

    server.RegisterMethod("schema.getXsd11Metadata",
                          [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
                              if (!params.contains("schema_id") || !params["schema_id"].is_string()) {
                                  throw std::invalid_argument("Missing required parameter: schema_id");
                              }
                              const auto schema_id = params["schema_id"].get<std::string>();
                              auto* svc = container.GetSchemaService();
                              if (!svc || !svc->IsSchemaLoaded(schema_id)) {
                                  return {{"is_xsd11", false},
                                          {"default_open_content_mode", ""},
                                          {"type_assertions", nlohmann::json::array()},
                                          {"element_alternatives", nlohmann::json::array()}};
                              }
                              auto type_asserts = nlohmann::json::array();
                              for (const auto& [type_name, list] : svc->GetAllTypeAssertions(schema_id)) {
                                  auto arr = nlohmann::json::array();
                                  for (const auto& a : list) {
                                      arr.push_back({{"test", a.test},
                                                     {"xpath_default_namespace", a.xpath_default_namespace},
                                                     {"documentation", a.documentation},
                                                     {"source_file", a.source_file},
                                                     {"source_line", a.source_line}});
                                  }
                                  auto targets = nlohmann::json::array();
                                  for (const auto& elem_name : svc->GetElementsUsingType(schema_id, type_name)) {
                                      targets.push_back(elem_name);
                                  }
                                  auto ti = svc->GetTypeInfo(schema_id, type_name);
                                  type_asserts.push_back({{"type_name", type_name},
                                                          {"is_simple", ti ? ti->is_simple : false},
                                                          {"target_elements", std::move(targets)},
                                                          {"assertions", std::move(arr)}});
                              }
                              auto elem_alts = nlohmann::json::array();
                              for (const auto& [elem_name, list] : svc->GetAllElementAlternatives(schema_id)) {
                                  auto arr = nlohmann::json::array();
                                  for (const auto& alt : list) {
                                      arr.push_back({{"test", alt.test},
                                                     {"type_name", alt.type_name},
                                                     {"xpath_default_namespace", alt.xpath_default_namespace}});
                                  }
                                  elem_alts.push_back({{"element_name", elem_name}, {"alternatives", std::move(arr)}});
                              }
                              return {{"is_xsd11", svc->IsXsd11(schema_id)},
                                      {"default_open_content_mode", svc->GetDefaultOpenContentMode(schema_id)},
                                      {"type_assertions", std::move(type_asserts)},
                                      {"element_alternatives", std::move(elem_alts)}};
                          });

    server.RegisterMethod("schema.getConversionHints",
                          [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
                              if (!params.contains("schema_id") || !params["schema_id"].is_string()) {
                                  throw std::invalid_argument("Missing required parameter: schema_id");
                              }
                              const auto schema_id = params["schema_id"].get<std::string>();
                              auto* svc = container.GetSchemaService();
                              if (!svc || !svc->IsSchemaLoaded(schema_id)) {
                                  return {{"repeatable_elements", nlohmann::json::array()},
                                          {"element_types", nlohmann::json::object()},
                                          {"attribute_types", nlohmann::json::object()}};
                              }
                              auto hints = svc->GetConversionHints(schema_id);
                              auto reps = nlohmann::json::array();
                              for (const auto& [p, c] : hints.repeatable_elements) {
                                  reps.push_back({{"parent", p}, {"child", c}});
                              }
                              return {{"repeatable_elements", std::move(reps)},
                                      {"element_types", hints.element_types},
                                      {"attribute_types", hints.attribute_types}};
                          });
}

}  // namespace xve
