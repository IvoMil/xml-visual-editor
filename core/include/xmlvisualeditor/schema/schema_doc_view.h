#pragma once

#include <pugixml.hpp>

#include <cstddef>
#include <memory>
#include <string_view>
#include <vector>

namespace xve {

/// Read-only view into an already-parsed XSD document.
/// Holds a shared ownership token so the view stays valid even if the schema
/// is reloaded or unloaded while a graph/sample query is using it.
struct SchemaDocView {
    std::string_view file_path;
    const std::vector<std::size_t>* line_starts = nullptr;
    pugi::xml_node root;  // document_element() (<xs:schema>)
    std::shared_ptr<const void> owner;
};

}  // namespace xve
