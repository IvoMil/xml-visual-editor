#include "xmlvisualeditor/jsonrpc/method_handlers.h"

#include "xmlvisualeditor/core/document.h"
#include "xmlvisualeditor/jsonrpc/jsonrpc_server.h"
#include "xmlvisualeditor/services/document_service.h"
#include "xmlvisualeditor/services/service_container.h"
#include "xmlvisualeditor/services/validation_service.h"
#include "../services/xinclude_resolver.h"

#include <nlohmann/json.hpp>

#include <filesystem>
#include <stdexcept>
#include <string>

namespace xve {

void RegisterDocumentHandlers(JsonRpcServer& server) {
    server.RegisterMethod(
        "document.open", [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
            if (!params.contains("path") || !params["path"].is_string()) {
                throw std::invalid_argument("Missing required parameter: path");
            }
            auto doc_id = container.GetDocumentService()->OpenDocument(params["path"].get<std::string>());
            return {{"doc_id", doc_id}};
        });

    server.RegisterMethod(
        "document.openFromString", [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
            if (!params.contains("content") || !params["content"].is_string()) {
                throw std::invalid_argument("Missing required parameter: content");
            }
            auto doc_id = container.GetDocumentService()->OpenDocumentFromString(params["content"].get<std::string>());
            return {{"doc_id", doc_id}};
        });

    server.RegisterMethod("document.close",
                          [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
                              if (!params.contains("doc_id") || !params["doc_id"].is_string()) {
                                  throw std::invalid_argument("Missing required parameter: doc_id");
                              }
                              container.GetDocumentService()->CloseDocument(params["doc_id"].get<std::string>());
                              return {{"success", true}};
                          });

    server.RegisterMethod(
        "document.getContent", [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
            if (!params.contains("doc_id") || !params["doc_id"].is_string()) {
                throw std::invalid_argument("Missing required parameter: doc_id");
            }
            auto content = container.GetDocumentService()->GetDocumentContent(params["doc_id"].get<std::string>());
            if (!content.has_value()) {
                throw std::runtime_error("Document not found: " + params["doc_id"].get<std::string>());
            }
            return {{"content", content.value()}};
        });

    server.RegisterMethod("document.update",
                          [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
                              if (!params.contains("doc_id") || !params["doc_id"].is_string()) {
                                  throw std::invalid_argument("Missing required parameter: doc_id");
                              }
                              if (!params.contains("content") || !params["content"].is_string()) {
                                  throw std::invalid_argument("Missing required parameter: content");
                              }
                              bool success = container.GetDocumentService()->UpdateDocumentContent(
                                  params["doc_id"].get<std::string>(), params["content"].get<std::string>());
                              return {{"success", success}};
                          });

    server.RegisterMethod(
        "document.prettyPrint", [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
            if (!params.contains("doc_id") || !params["doc_id"].is_string()) {
                throw std::invalid_argument("Missing required parameter: doc_id");
            }
            auto* doc = container.GetDocumentService()->GetDocument(params["doc_id"].get<std::string>());
            if (!doc) {
                throw std::runtime_error("Document not found: " + params["doc_id"].get<std::string>());
            }
            std::string indent = "    ";
            if (params.contains("indent") && params["indent"].is_string()) {
                indent = params["indent"].get<std::string>();
            }
            return {{"content", doc->ToString(true, indent)}};
        });

    server.RegisterMethod(
        "document.linearize", [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
            if (!params.contains("doc_id") || !params["doc_id"].is_string()) {
                throw std::invalid_argument("Missing required parameter: doc_id");
            }
            auto* doc = container.GetDocumentService()->GetDocument(params["doc_id"].get<std::string>());
            if (!doc) {
                throw std::runtime_error("Document not found: " + params["doc_id"].get<std::string>());
            }
            return {{"content", doc->ToString(false)}};
        });

    server.RegisterMethod(
        "document.evaluateXPath", [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
            if (!params.contains("content") || !params["content"].is_string()) {
                throw std::invalid_argument("Missing required parameter: content");
            }
            if (!params.contains("expression") || !params["expression"].is_string()) {
                throw std::invalid_argument("Missing required parameter: expression");
            }
            int max_results = 500;
            if (params.contains("max_results") && params["max_results"].is_number_integer()) {
                max_results = params["max_results"].get<int>();
            }
            auto res = container.GetDocumentService()->EvaluateXPath(
                params["content"].get<std::string>(), params["expression"].get<std::string>(), max_results);
            auto matches = nlohmann::json::array();
            for (const auto& m : res.matches) {
                matches.push_back({{"kind", m.kind},
                                   {"nodeId", m.node_id},
                                   {"xpath", m.xpath},
                                   {"name", m.name},
                                   {"value", m.value},
                                   {"xmlSnippet", m.xml_snippet},
                                   {"line", m.line},
                                   {"column", m.column},
                                   {"attrName", m.attr_name}});
            }
            return {{"success", res.success},
                    {"resultType", res.result_type},
                    {"scalarValue", res.scalar_value},
                    {"matches", std::move(matches)},
                    {"totalMatches", res.total_matches},
                    {"truncated", res.truncated},
                    {"error", res.error}};
        });

    server.RegisterMethod(
        "document.canonicalize", [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
            if (!params.contains("content") || !params["content"].is_string()) {
                throw std::invalid_argument("Missing required parameter: content");
            }
            CanonicalizeOptions opts;
            if (params.contains("ignore_comments") && params["ignore_comments"].is_boolean()) {
                opts.ignore_comments = params["ignore_comments"].get<bool>();
            }
            if (params.contains("sort_attributes") && params["sort_attributes"].is_boolean()) {
                opts.sort_attributes = params["sort_attributes"].get<bool>();
            }
            if (params.contains("normalize_whitespace") && params["normalize_whitespace"].is_boolean()) {
                opts.normalize_whitespace = params["normalize_whitespace"].get<bool>();
            }
            if (params.contains("indent") && params["indent"].is_string()) {
                opts.indent = params["indent"].get<std::string>();
            }
            auto res = container.GetDocumentService()->CanonicalizeXml(params["content"].get<std::string>(), opts);
            return {{"success", res.success}, {"content", res.content}, {"error", res.error}};
        });

    server.RegisterMethod(
        "document.resolveXInclude", [](const nlohmann::json& params, ServiceContainer&) -> nlohmann::json {
            if (!params.contains("content") || !params["content"].is_string()) {
                throw std::invalid_argument("Missing required parameter: content");
            }
            std::filesystem::path base_dir;
            if (params.contains("base_path") && params["base_path"].is_string()) {
                std::filesystem::path p(params["base_path"].get<std::string>());
                base_dir = p.has_filename() && p.has_extension() ? p.parent_path() : p;
            }
            auto res = ResolveXInclude(params["content"].get<std::string>(), base_dir);
            auto diags = nlohmann::json::array();
            for (const auto& d : res.diagnostics) {
                diags.push_back({{"line", d.line},
                                 {"column", d.column},
                                 {"message", d.message},
                                 {"severity", d.severity},
                                 {"element_path", d.element_path}});
            }
            return {{"success", res.success},
                    {"had_includes", res.had_includes},
                    {"resolved_xml", res.resolved_xml},
                    {"included_files", res.included_files},
                    {"diagnostics", std::move(diags)}};
        });
}

void RegisterValidationHandlers(JsonRpcServer& server) {
    server.RegisterMethod("validation.validateWellFormedness",
                          [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
                              if (!params.contains("content") || !params["content"].is_string()) {
                                  throw std::invalid_argument("Missing required parameter: content");
                              }
                              auto diagnostics = container.GetValidationService()->ValidateWellFormedness(
                                  params["content"].get<std::string>());
                              auto result = nlohmann::json::array();
                              for (const auto& diag : diagnostics) {
                                  result.push_back({{"line", diag.line},
                                                    {"column", diag.column},
                                                    {"message", diag.message},
                                                    {"severity", diag.severity},
                                                    {"element_path", diag.element_path}});
                              }
                              return {{"diagnostics", result}};
                          });

    server.RegisterMethod("validation.validateSchema",
                          [](const nlohmann::json& params, ServiceContainer& container) -> nlohmann::json {
                              if (!params.contains("content") || !params["content"].is_string()) {
                                  throw std::invalid_argument("Missing required parameter: content");
                              }
                              if (!params.contains("schema_id") || !params["schema_id"].is_string()) {
                                  throw std::invalid_argument("Missing required parameter: schema_id");
                              }
                              auto diagnostics = container.GetValidationService()->ValidateAgainstSchema(
                                  params["content"].get<std::string>(), params["schema_id"].get<std::string>());
                              auto result = nlohmann::json::array();
                              for (const auto& diag : diagnostics) {
                                  result.push_back({{"line", diag.line},
                                                    {"column", diag.column},
                                                    {"message", diag.message},
                                                    {"severity", diag.severity},
                                                    {"element_path", diag.element_path}});
                              }
                              return {{"diagnostics", result}};
                          });
}

}  // namespace xve
