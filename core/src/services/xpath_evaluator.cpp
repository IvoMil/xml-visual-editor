#include "xmlvisualeditor/services/document_service_impl.h"

#include <pugixml.hpp>

#include <algorithm>
#include <cmath>
#include <sstream>
#include <string>
#include <string_view>
#include <vector>

namespace xve {

namespace {

auto BuildLineStarts(std::string_view text) -> std::vector<std::size_t> {
    std::vector<std::size_t> starts;
    starts.push_back(0);
    for (std::size_t i = 0; i < text.size(); ++i) {
        if (text[i] == '\n') {
            starts.push_back(i + 1);
        }
    }
    return starts;
}

auto OffsetToLineCol(const std::vector<std::size_t>& line_starts, std::ptrdiff_t offset)
    -> std::pair<int, int> {
    if (offset < 0 || line_starts.empty()) {
        return {1, 1};
    }
    const auto uoff = static_cast<std::size_t>(offset);
    auto it = std::upper_bound(line_starts.begin(), line_starts.end(), uoff);
    if (it != line_starts.begin()) {
        --it;
    }
    const int line = static_cast<int>(it - line_starts.begin()) + 1;
    const int col = static_cast<int>(uoff - *it) + 1;
    return {line, col};
}

auto ComputeNodeId(pugi::xml_node node) -> std::string {
    if (!node) return {};
    if (node.type() == pugi::node_element) {
        return Element(node).GetPath();
    }
    if (node.type() == pugi::node_comment) {
        pugi::xml_node parent = node.parent();
        std::string prefix = (parent && parent.type() == pugi::node_element) ? Element(parent).GetPath() : "";
        int idx = 0;
        for (auto c = parent.first_child(); c; c = c.next_sibling()) {
            if (c.type() == pugi::node_comment) {
                ++idx;
                if (c == node) break;
            }
        }
        return prefix + "/#comment[" + std::to_string(std::max(1, idx)) + "]";
    }
    if (node.parent() && node.parent().type() == pugi::node_element) {
        return Element(node.parent()).GetPath();
    }
    return {};
}

auto SerializeCompact(pugi::xml_node node) -> std::string {
    std::ostringstream oss;
    node.print(oss, "", pugi::format_raw);
    std::string out = oss.str();
    if (out.size() > 2000) {
        out.resize(2000);
        out.append("...");
    }
    return out;
}

auto ExtractTextPreview(pugi::xml_node node) -> std::string {
    std::string val = node.text().as_string();
    if (val.empty() && node.type() != pugi::node_element) {
        val = node.value();
    }
    // Trim surrounding whitespace for display
    const auto first = val.find_first_not_of(" \t\r\n");
    if (first == std::string::npos) return {};
    const auto last = val.find_last_not_of(" \t\r\n");
    val = val.substr(first, last - first + 1);
    if (val.size() > 240) {
        val.resize(240);
        val.append("...");
    }
    return val;
}

auto FindAttributeOffset(std::string_view xml, std::ptrdiff_t elem_offset, std::string_view attr_name)
    -> std::ptrdiff_t {
    if (elem_offset < 0 || static_cast<std::size_t>(elem_offset) >= xml.size()) {
        return elem_offset;
    }
    const auto start = static_cast<std::size_t>(elem_offset);
    const auto gt = xml.find('>', start);
    const auto end = gt == std::string_view::npos ? xml.size() : gt;
    std::size_t pos = start;
    while (pos < end) {
        pos = xml.find(attr_name, pos);
        if (pos == std::string_view::npos || pos >= end) break;
        const bool boundary_before = pos == start || std::isspace(static_cast<unsigned char>(xml[pos - 1]));
        const std::size_t after = pos + attr_name.size();
        const bool boundary_after =
            after < end && (xml[after] == '=' || std::isspace(static_cast<unsigned char>(xml[after])));
        if (boundary_before && boundary_after) {
            return static_cast<std::ptrdiff_t>(pos);
        }
        pos += attr_name.size();
    }
    return elem_offset;
}

auto FormatNumber(double value) -> std::string {
    if (std::isnan(value)) return "NaN";
    if (std::isinf(value)) return value < 0 ? "-Infinity" : "Infinity";
    if (std::floor(value) == value && std::abs(value) < 1e15) {
        return std::to_string(static_cast<long long>(value));
    }
    std::ostringstream oss;
    oss << value;
    return oss.str();
}

}  // namespace

auto DocumentServiceImpl::EvaluateXPath(std::string_view xml_content,
                                        std::string_view expression,
                                        int max_results) -> XPathEvalResult {
    XPathEvalResult res;
    if (expression.empty()) {
        res.error = "XPath expression is empty.";
        return res;
    }

    pugi::xml_document doc;
    const unsigned int flags = pugi::parse_default | pugi::parse_comments | pugi::parse_pi;
    const pugi::xml_parse_result parse_res = doc.load_buffer(xml_content.data(), xml_content.size(), flags);
    if (!parse_res) {
        res.error = std::string("XML parse error: ") + parse_res.description();
        return res;
    }

    try {
        const std::string expr_str(expression);
        pugi::xpath_query query(expr_str.c_str());
        const auto ret_type = query.return_type();

        if (ret_type == pugi::xpath_type_boolean) {
            res.success = true;
            res.result_type = "boolean";
            res.scalar_value = query.evaluate_boolean(doc) ? "true" : "false";
            return res;
        }
        if (ret_type == pugi::xpath_type_number) {
            res.success = true;
            res.result_type = "number";
            res.scalar_value = FormatNumber(query.evaluate_number(doc));
            return res;
        }
        if (ret_type == pugi::xpath_type_string) {
            res.success = true;
            res.result_type = "string";
            res.scalar_value = query.evaluate_string(doc);
            return res;
        }

        res.success = true;
        res.result_type = "nodeset";
        pugi::xpath_node_set nodes = query.evaluate_node_set(doc);
        nodes.sort();
        res.total_matches = static_cast<int>(nodes.size());
        const int limit = std::max(1, max_results);
        res.truncated = res.total_matches > limit;

        const auto line_starts = BuildLineStarts(xml_content);
        int count = 0;
        for (const auto& xn : nodes) {
            if (count >= limit) break;
            ++count;
            XPathMatch m;
            if (xn.attribute()) {
                pugi::xml_node parent = xn.parent();
                pugi::xml_attribute attr = xn.attribute();
                m.kind = "attribute";
                m.node_id = ComputeNodeId(parent);
                m.attr_name = attr.name();
                m.name = std::string("@") + attr.name();
                m.xpath = m.node_id + "/@" + attr.name();
                m.value = attr.value();
                m.xml_snippet = std::string(attr.name()) + "=\"" + attr.value() + "\"";
                const auto off = FindAttributeOffset(xml_content, parent.offset_debug(), attr.name());
                auto [line, col] = OffsetToLineCol(line_starts, off);
                m.line = line;
                m.column = col;
            } else if (xn.node()) {
                pugi::xml_node n = xn.node();
                m.node_id = ComputeNodeId(n);
                m.xpath = m.node_id;
                switch (n.type()) {
                    case pugi::node_element:
                        m.kind = "element";
                        m.name = n.name();
                        m.value = ExtractTextPreview(n);
                        m.xml_snippet = SerializeCompact(n);
                        break;
                    case pugi::node_comment:
                        m.kind = "comment";
                        m.name = "#comment";
                        m.value = ExtractTextPreview(n);
                        m.xml_snippet = std::string("<!--") + n.value() + "-->";
                        break;
                    case pugi::node_pcdata:
                    case pugi::node_cdata:
                        m.kind = "text";
                        m.name = "#text";
                        m.value = ExtractTextPreview(n);
                        m.xml_snippet = n.value();
                        break;
                    default:
                        m.kind = "other";
                        m.name = n.name();
                        m.value = n.value();
                        m.xml_snippet = SerializeCompact(n);
                        break;
                }
                const auto off = n.offset_debug() >= 0 ? n.offset_debug() : n.parent().offset_debug();
                auto [line, col] = OffsetToLineCol(line_starts, off);
                m.line = line;
                m.column = col;
            }
            res.matches.push_back(std::move(m));
        }
    } catch (const pugi::xpath_exception& ex) {
        res.success = false;
        res.error = ex.what();
    } catch (const std::exception& ex) {
        res.success = false;
        res.error = ex.what();
    }
    return res;
}

}  // namespace xve
