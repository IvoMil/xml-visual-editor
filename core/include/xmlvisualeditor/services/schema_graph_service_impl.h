#pragma once

#include "xmlvisualeditor/services/schema_graph_service.h"
#include "xmlvisualeditor/services/schema_service.h"

namespace xve {

class SchemaGraphServiceImpl : public ISchemaGraphService {
public:
    explicit SchemaGraphServiceImpl(ISchemaService* schema_service);

    auto GetGraphOverview(const std::string& schema_id,
                          const std::string& root_symbol = {},
                          const std::string& symbol_kind = "element",
                          const std::vector<std::string>& element_path = {},
                          const std::string& target_type = {},
                          const std::string& target_element = {}) -> nlohmann::json override;

    auto ExpandGraphNode(const std::string& schema_id,
                         const std::string& node_id,
                         const std::string& element_name,
                         const std::string& type_name = {},
                         const std::vector<std::string>& ancestor_types = {}) -> nlohmann::json override;

    auto SearchGraphSymbols(const std::string& schema_id, const std::string& query) -> nlohmann::json override;

    auto GenerateSampleXml(const std::string& schema_id, const nlohmann::json& options) -> nlohmann::json override;

private:
    ISchemaService* schema_service_;
};

}  // namespace xve
