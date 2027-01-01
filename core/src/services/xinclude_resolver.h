#pragma once

#include "xmlvisualeditor/core/document.h"

#include <filesystem>
#include <string>
#include <string_view>
#include <vector>

namespace xve {

struct XIncludeResult {
    bool success = true;
    bool had_includes = false;
    std::string resolved_xml;
    std::vector<std::string> included_files;
    std::vector<Diagnostic> diagnostics;
};

/// Resolves W3C XInclude 1.0 (`http://www.w3.org/2001/XInclude`) `<xi:include>`
/// elements recursively with cycle protection, depth cap, `<xi:fallback>`,
/// `parse="xml|text"`, simple `xpointer`, and remote URL rejection.
auto ResolveXInclude(std::string_view xml_content, const std::filesystem::path& base_dir) -> XIncludeResult;

}  // namespace xve
