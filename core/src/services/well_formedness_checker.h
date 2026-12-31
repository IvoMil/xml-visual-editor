#pragma once

#include "xmlvisualeditor/core/document.h"

#include <string_view>
#include <vector>

namespace xve {

/**
 * Runs strict XML 1.0 well-formedness checks that pugixml does not enforce
 * by default: illegal control characters, misplaced/duplicate XML declarations,
 * invalid "--" or trailing "-" inside comments, duplicate attributes on the
 * same element, multiple root elements, and undeclared namespace prefixes.
 */
auto CheckStrictWellFormedness(std::string_view xml_content) -> std::vector<Diagnostic>;

}  // namespace xve
