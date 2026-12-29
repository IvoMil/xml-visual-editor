#pragma once

#include "xmlvisualeditor/services/xml_compare_types.h"

#include <filesystem>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

namespace xve {

class Document;

struct XPathMatch {
    std::string kind;         // "element" | "attribute" | "text" | "comment" | "other"
    std::string node_id;      // Grid-compatible nodeId (e.g. "/grids/regular[2]/rows")
    std::string xpath;        // Canonical XPath (e.g. "/grids/regular[2]/@locationId")
    std::string name;         // Element or attribute name
    std::string value;        // Text or attribute value preview
    std::string xml_snippet;  // Compact XML serialization for Copy XML
    int line = 0;             // 1-based line number
    int column = 0;           // 1-based column number
    std::string attr_name;    // Set when kind == "attribute"
};

struct XPathEvalResult {
    bool success = false;
    std::string result_type;   // "nodeset" | "string" | "number" | "boolean"
    std::string scalar_value;  // Non-empty for scalar XPath expressions
    std::vector<XPathMatch> matches;
    int total_matches = 0;
    bool truncated = false;
    std::string error;
};

struct CanonicalizeOptions {
    bool ignore_comments = false;
    bool sort_attributes = true;
    bool normalize_whitespace = true;
    std::string indent = "  ";
};

struct CanonicalizeResult {
    bool success = false;
    std::string content;
    std::string error;
};

class IDocumentService {
public:
    virtual ~IDocumentService() = default;

    virtual auto OpenDocument(const std::filesystem::path& path) -> std::string = 0;
    virtual auto OpenDocumentFromString(std::string_view xml_content) -> std::string = 0;
    virtual auto GetDocumentContent(const std::string& doc_id) -> std::optional<std::string> = 0;
    virtual auto UpdateDocumentContent(const std::string& doc_id, std::string_view xml_content) -> bool = 0;
    virtual void CloseDocument(const std::string& doc_id) = 0;
    virtual auto GetDocument(const std::string& doc_id) -> Document* = 0;
    virtual auto EvaluateXPath(std::string_view xml_content,
                               std::string_view expression,
                               int max_results = 500) -> XPathEvalResult = 0;
    virtual auto CanonicalizeXml(std::string_view xml_content,
                                 const CanonicalizeOptions& options = {}) -> CanonicalizeResult = 0;
    virtual auto CompareXml(std::string_view left_xml,
                            std::string_view right_xml,
                            const XmlCompareOptions& options = {}) -> XmlCompareResult = 0;
    virtual auto MergeXmlDiff(std::string_view target_xml,
                              const XmlCompareDiff& diff,
                              bool left_to_right) -> XmlMergeResult = 0;
};

}  // namespace xve
