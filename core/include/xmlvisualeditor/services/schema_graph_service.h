#pragma once

#include <nlohmann/json.hpp>

#include <string>
#include <vector>

namespace xve {

/// Service that builds lazy interactive graph payloads for the XSD Schema Viewer.
class ISchemaGraphService {
public:
    virtual ~ISchemaGraphService() = default;

    /// Build the schema overview and initial root diagram node (optionally expanded
    /// and focused along `element_path`, or targeting an XSD type/element declaration).
    virtual auto GetGraphOverview(const std::string& schema_id,
                                  const std::string& root_symbol = {},
                                  const std::string& symbol_kind = "element",
                                  const std::vector<std::string>& element_path = {},
                                  const std::string& target_type = {},
                                  const std::string& target_element = {}) -> nlohmann::json = 0;

    /// Lazily expand a single element node by resolving its compositor and attributes.
    virtual auto ExpandGraphNode(const std::string& schema_id,
                                 const std::string& node_id,
                                 const std::string& element_name,
                                 const std::string& type_name = {},
                                 const std::vector<std::string>& ancestor_types = {}) -> nlohmann::json = 0;

    /// Search across global elements, complexTypes, and simpleTypes in the loaded schema set.
    virtual auto SearchGraphSymbols(const std::string& schema_id, const std::string& query) -> nlohmann::json = 0;

    /// Generate a schema-conformant sample XML document from a loaded XSD schema.
    virtual auto GenerateSampleXml(const std::string& schema_id, const nlohmann::json& options) -> nlohmann::json = 0;
};

}  // namespace xve
