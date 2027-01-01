#pragma once

#include "xmlvisualeditor/schema/schema_types.h"

#include <pugixml.hpp>

#include <functional>
#include <string>
#include <string_view>
#include <vector>

namespace xve {

/// Helpers for targeted W3C XSD 1.1 constructs (zero extra native dependencies).
auto MakeXsdPrefixedTag(std::string_view prefix, std::string_view local_name) -> std::string;

auto StripQNamePrefix(std::string_view qname) -> std::string;

auto ExtractXsd11Assertions(
    pugi::xml_node container_node,
    std::string_view xsd_prefix,
    std::string_view tag_local_name,
    const std::function<std::pair<std::string, int>(pugi::xml_node)>& loc_fn,
    const std::function<std::string(pugi::xml_node)>& doc_fn) -> std::vector<SchemaAssertion>;

auto ExtractXsd11Alternatives(pugi::xml_node elem_node, std::string_view xsd_prefix) -> std::vector<TypeAlternative>;

/// Returns "", "interleave", "suffix", or "none".
auto ExtractOpenContentMode(pugi::xml_node container_node, std::string_view xsd_prefix) -> std::string;

/// Returns "", "interleave", or "suffix" from <xs:defaultOpenContent>.
auto DetectSchemaDefaultOpenContent(pugi::xml_node schema_node, std::string_view xsd_prefix) -> std::string;

/// Returns true if the schema declares vc:minVersion="1.1" or uses any XSD 1.1 construct.
auto DetectXsd11Root(pugi::xml_node schema_node, std::string_view xsd_prefix) -> bool;

}  // namespace xve
