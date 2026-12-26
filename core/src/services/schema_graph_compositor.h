#pragma once

#include "xmlvisualeditor/schema/schema_doc_view.h"
#include "xmlvisualeditor/services/schema_service.h"

#include <pugixml.hpp>

#include <cstddef>
#include <optional>
#include <string>
#include <string_view>
#include <unordered_map>
#include <unordered_set>
#include <vector>

namespace xve::detail {

struct DomChildItem;

struct DomCompositorNode {
    std::string kind;   // "sequence", "choice", "all", "group"
    std::string label;  // non-empty for kind == "group" (e.g. "fews:GridProjection")
    int min_occurs = 1;
    int max_occurs = 1;
    std::vector<DomChildItem> children;
};

struct DomChildItem {
    bool is_compositor = false;
    ElementInfo element;
    pugi::xml_node inline_xml_node;
    std::size_t inline_file_idx = 0;
    DomCompositorNode compositor;
};

struct XsdNodeRef {
    pugi::xml_node node;
    std::size_t file_idx = 0;
};

/// Non-owning symbol index built directly over SchemaParser's already-parsed DOM documents.
class XsdDomIndex {
  public:
    explicit XsdDomIndex(std::vector<SchemaDocView> doc_views);

    auto BuildCompositorFor(const std::string& elem_name,
                            const std::string& type_name,
                            pugi::xml_node inline_elem_node,
                            std::size_t inline_file_idx,
                            const std::string& default_prefix,
                            ISchemaService* schema_service,
                            const std::string& schema_id) const -> std::optional<DomCompositorNode>;

    auto HasComplexStructure(const std::string& elem_name,
                             const std::string& type_name,
                             pugi::xml_node inline_elem_node) const -> bool;

    auto IsAbstractType(const std::string& type_name) const -> bool;
    auto FindNonAbstractSubtype(const std::string& base_type_name) const -> std::string;

  private:
    std::vector<SchemaDocView> doc_views_;
    std::unordered_map<std::string, XsdNodeRef> complex_types_;
    std::unordered_map<std::string, XsdNodeRef> groups_;
    std::unordered_map<std::string, XsdNodeRef> global_elements_;

    auto BuildFromComplexType(pugi::xml_node ct_node,
                              std::size_t file_idx,
                              const std::string& default_prefix,
                              ISchemaService* schema_service,
                              const std::string& schema_id,
                              std::unordered_set<std::string>& visited_types,
                              std::unordered_set<std::string>& visited_groups) const
        -> std::optional<DomCompositorNode>;

    auto BuildGroupBody(pugi::xml_node group_node,
                        std::size_t file_idx,
                        const std::string& default_prefix,
                        ISchemaService* schema_service,
                        const std::string& schema_id,
                        std::unordered_set<std::string>& visited_groups) const -> std::optional<DomCompositorNode>;

    auto ParseGroupRefNode(pugi::xml_node ref_node,
                           std::size_t file_idx,
                           const std::string& default_prefix,
                           ISchemaService* schema_service,
                           const std::string& schema_id,
                           std::unordered_set<std::string>& visited_groups) const -> std::optional<DomCompositorNode>;

    auto ParseElementNode(pugi::xml_node el_node,
                          std::size_t file_idx,
                          ISchemaService* schema_service,
                          const std::string& schema_id) const -> DomChildItem;

    auto ParseCompositorNode(pugi::xml_node comp_node,
                             std::size_t file_idx,
                             const std::string& default_prefix,
                             ISchemaService* schema_service,
                             const std::string& schema_id,
                             std::unordered_set<std::string>& visited_groups) const -> DomCompositorNode;
};

bool DomCompositorContainsElement(const DomCompositorNode& comp, std::string_view target_name);

/// Fallback compositor tree built from `ContentModelInfo` when DOM views are unavailable.
auto BuildFallbackCompositor(const ContentModelInfo& cm) -> DomCompositorNode;

}  // namespace xve::detail
