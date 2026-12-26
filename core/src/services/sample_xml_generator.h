#pragma once

#include "schema_graph_compositor.h"
#include "xmlvisualeditor/schema/schema_doc_view.h"
#include "xmlvisualeditor/services/schema_service.h"

#include <nlohmann/json.hpp>

#include <cstddef>
#include <optional>
#include <random>
#include <sstream>
#include <string>
#include <string_view>
#include <unordered_set>
#include <vector>

namespace xve::detail {

struct SampleXmlOptions {
    std::string root_element;
    std::string choice_strategy = "first";  // "first" | "all" | "smallest"
    int repeat_count = 1;
    bool generate_optional_elements = false;
    int max_nesting_depth = 10;
    bool generate_optional_attributes = false;
    bool fill_elements_with_data = true;
    bool fill_attributes_with_data = true;
    bool nillable_as_optional = false;
    bool use_non_abstract_xsi_type = true;
    bool assign_schema = true;
    std::string schema_path_mode = "relative";  // "relative" | "absolute"
    std::string schema_location;
    std::string sample_value_mode = "first";  // "first" | "cycle" | "random"

    static auto FromJson(const nlohmann::json& j) -> SampleXmlOptions;
};

class SampleXmlBuilder {
  public:
    SampleXmlBuilder(ISchemaService* svc,
                     std::string schema_id,
                     std::string target_ns,
                     std::string default_prefix,
                     std::vector<std::string> loaded_files,
                     std::vector<SchemaDocView> doc_views,
                     SampleXmlOptions opts);

    auto Generate() -> nlohmann::json;

  private:
    ISchemaService* schema_service_;
    std::string schema_id_;
    std::string target_ns_;
    std::string default_prefix_;
    std::vector<std::string> loaded_files_;
    XsdDomIndex dom_index_;
    SampleXmlOptions opts_;
    std::mt19937 rng_;
    std::size_t sample_counter_ = 0;
    bool used_xsi_ = false;

    static auto EscapeXml(std::string_view s, bool attr) -> std::string;
    auto ResolveBuiltinBase(const std::string& type_name) -> std::string;
    auto PickEnumValue(const std::vector<std::string>& vals) -> std::string;
    auto GenerateSampleValue(const std::string& type_name,
                             const std::string& fixed_val,
                             const std::string& default_val,
                             bool fill_data) -> std::string;
    auto ComputeRepeatCount(int min_occurs, int max_occurs) const -> int;
    auto ResolveCompositor(const ElementInfo& elem,
                           const std::string& effective_type,
                           pugi::xml_node inline_node,
                           std::size_t inline_file_idx) const -> std::optional<DomCompositorNode>;
    auto EstimateItemCost(const DomChildItem& item, int depth) const -> int;
    auto EstimateCompositorCost(const DomCompositorNode& comp, int depth) const -> int;
    void EmitCompositor(const DomCompositorNode& comp,
                        int depth,
                        std::ostringstream& out,
                        std::unordered_set<std::string>& active_types);
    void EmitChildItem(const DomChildItem& item,
                       int depth,
                       std::ostringstream& out,
                       std::unordered_set<std::string>& active_types);
    auto ResolveSchemaLocationHint() const -> std::string;
    void EmitElement(const ElementInfo& elem,
                     pugi::xml_node inline_node,
                     std::size_t inline_file_idx,
                     int depth,
                     bool is_root,
                     std::ostringstream& out,
                     std::unordered_set<std::string>& active_types);
};

}  // namespace xve::detail
