#include "well_formedness_checker.h"

#include <cctype>
#include <cstdio>
#include <string>
#include <unordered_set>
#include <vector>

namespace xve {
namespace {

struct LineCol {
    int line = 1;
    int col = 1;
};

auto ComputeLineCol(std::string_view text, size_t offset) -> LineCol {
    LineCol lc;
    const size_t limit = offset < text.size() ? offset : text.size();
    for (size_t i = 0; i < limit; ++i) {
        if (text[i] == '\n') {
            lc.line++;
            lc.col = 1;
        } else {
            lc.col++;
        }
    }
    return lc;
}

auto IsNameStartChar(unsigned char ch) -> bool {
    return std::isalpha(ch) != 0 || ch == '_' || ch == ':' || ch >= 0x80;
}

auto IsNameChar(unsigned char ch) -> bool {
    return std::isalnum(ch) != 0 || ch == '_' || ch == '-' || ch == '.' || ch == ':' || ch >= 0x80;
}

void CheckControlChars(std::string_view xml, std::vector<Diagnostic>& diags) {
    for (size_t i = 0; i < xml.size(); ++i) {
        const auto byte = static_cast<unsigned char>(xml[i]);
        if (byte < 0x20 && byte != 0x09 && byte != 0x0A && byte != 0x0D) {
            auto lc = ComputeLineCol(xml, i);
            char hex[8];
            std::snprintf(hex, sizeof(hex), "0x%02X", static_cast<unsigned int>(byte));
            diags.push_back(
                {lc.line, lc.col, std::string("Illegal XML 1.0 control character (") + hex + ")", "error"});
            if (diags.size() >= 10) {
                return;
            }
        }
    }
}

auto IsPrefixDeclared(const std::vector<std::unordered_set<std::string>>& scopes, const std::string& prefix) -> bool {
    if (prefix.empty() || prefix == "xml" || prefix == "xmlns") {
        return true;
    }
    for (auto it = scopes.rbegin(); it != scopes.rend(); ++it) {
        if (it->count(prefix) > 0) {
            return true;
        }
    }
    return false;
}

auto ExtractPrefix(std::string_view qname) -> std::string {
    const auto colon = qname.find(':');
    if (colon == std::string_view::npos) {
        return {};
    }
    return std::string(qname.substr(0, colon));
}

}  // namespace

auto CheckStrictWellFormedness(std::string_view xml_content) -> std::vector<Diagnostic> {
    std::vector<Diagnostic> diags;
    if (xml_content.empty()) {
        return diags;
    }

    CheckControlChars(xml_content, diags);

    // Strip optional UTF-8 BOM offset for declaration position check.
    size_t start_pos = 0;
    if (xml_content.size() >= 3 && static_cast<unsigned char>(xml_content[0]) == 0xEF &&
        static_cast<unsigned char>(xml_content[1]) == 0xBB && static_cast<unsigned char>(xml_content[2]) == 0xBF) {
        start_pos = 3;
    }

    bool seen_xml_decl = false;
    int root_count = 0;
    int depth = 0;
    std::vector<std::unordered_set<std::string>> ns_scopes;

    size_t i = start_pos;
    const size_t n = xml_content.size();

    while (i < n) {
        const size_t lt = xml_content.find('<', i);
        if (lt == std::string_view::npos) {
            break;
        }

        // Comment: <!-- ... -->
        if (lt + 3 < n && xml_content.substr(lt, 4) == "<!--") {
            const size_t end = xml_content.find("-->", lt + 4);
            if (end == std::string_view::npos) {
                break;
            }
            const std::string_view body = xml_content.substr(lt + 4, end - (lt + 4));
            const size_t bad_dash = body.find("--");
            if (bad_dash != std::string_view::npos) {
                auto lc = ComputeLineCol(xml_content, lt + 4 + bad_dash);
                diags.push_back({lc.line, lc.col, "XML comment must not contain '--'", "error"});
            } else if (!body.empty() && body.back() == '-') {
                auto lc = ComputeLineCol(xml_content, end - 1);
                diags.push_back({lc.line, lc.col, "XML comment must not end with '-'", "error"});
            }
            i = end + 3;
            continue;
        }

        // CDATA: <![CDATA[ ... ]]>
        if (lt + 8 < n && xml_content.substr(lt, 9) == "<![CDATA[") {
            const size_t end = xml_content.find("]]>", lt + 9);
            if (end == std::string_view::npos) {
                break;
            }
            i = end + 3;
            continue;
        }

        // DOCTYPE / declaration: <! ... >
        if (lt + 1 < n && xml_content[lt + 1] == '!') {
            size_t pos = lt + 2;
            int bracket_depth = 0;
            char quote = '\0';
            while (pos < n) {
                char c = xml_content[pos];
                if (quote != '\0') {
                    if (c == quote) quote = '\0';
                } else if (c == '"' || c == '\'') {
                    quote = c;
                } else if (c == '[') {
                    bracket_depth++;
                } else if (c == ']') {
                    if (bracket_depth > 0) bracket_depth--;
                } else if (c == '>' && bracket_depth == 0) {
                    pos++;
                    break;
                }
                pos++;
            }
            i = pos;
            continue;
        }

        // Processing instruction / XML declaration: <? ... ?>
        if (lt + 1 < n && xml_content[lt + 1] == '?') {
            const size_t end = xml_content.find("?>", lt + 2);
            if (end == std::string_view::npos) {
                break;
            }
            const std::string_view target_slice = xml_content.substr(lt + 2, end - (lt + 2));
            size_t tlen = 0;
            while (tlen < target_slice.size() && !std::isspace(static_cast<unsigned char>(target_slice[tlen]))) {
                tlen++;
            }
            const std::string_view target = target_slice.substr(0, tlen);
            if (target == "xml" || target == "XML" || target == "Xml") {
                if (seen_xml_decl) {
                    auto lc = ComputeLineCol(xml_content, lt);
                    diags.push_back({lc.line, lc.col, "Duplicate XML declaration '<?xml ...?>'", "error"});
                } else if (lt != start_pos) {
                    auto lc = ComputeLineCol(xml_content, lt);
                    diags.push_back(
                        {lc.line, lc.col, "XML declaration '<?xml ...?>' must appear at the start of the document",
                         "error"});
                }
                seen_xml_decl = true;
            }
            i = end + 2;
            continue;
        }

        // Closing tag: </name>
        if (lt + 1 < n && xml_content[lt + 1] == '/') {
            const size_t gt = xml_content.find('>', lt + 2);
            if (gt == std::string_view::npos) {
                break;
            }
            if (depth > 0) {
                depth--;
                if (!ns_scopes.empty()) {
                    ns_scopes.pop_back();
                }
            }
            i = gt + 1;
            continue;
        }

        // Opening tag: <name attr="val" ...>
        size_t pos = lt + 1;
        if (pos >= n || !IsNameStartChar(static_cast<unsigned char>(xml_content[pos]))) {
            i = lt + 1;
            continue;
        }
        const size_t name_start = pos;
        while (pos < n && IsNameChar(static_cast<unsigned char>(xml_content[pos]))) {
            pos++;
        }
        const std::string_view elem_name = xml_content.substr(name_start, pos - name_start);

        if (depth == 0) {
            root_count++;
            if (root_count > 1) {
                auto lc = ComputeLineCol(xml_content, lt);
                diags.push_back(
                    {lc.line, lc.col,
                     "Multiple root elements found ('" + std::string(elem_name) +
                         "'): an XML document must have a single root element",
                     "error"});
            }
        }

        std::unordered_set<std::string> seen_attrs;
        std::unordered_set<std::string> current_ns;
        std::vector<std::pair<std::string, size_t>> attr_prefix_checks;
        bool self_closing = false;

        while (pos < n) {
            while (pos < n && std::isspace(static_cast<unsigned char>(xml_content[pos]))) {
                pos++;
            }
            if (pos >= n) break;
            if (xml_content[pos] == '>') {
                pos++;
                break;
            }
            if (xml_content[pos] == '/' && pos + 1 < n && xml_content[pos + 1] == '>') {
                self_closing = true;
                pos += 2;
                break;
            }
            if (!IsNameStartChar(static_cast<unsigned char>(xml_content[pos]))) {
                pos++;
                continue;
            }

            const size_t attr_start = pos;
            while (pos < n && IsNameChar(static_cast<unsigned char>(xml_content[pos]))) {
                pos++;
            }
            const std::string attr_name(xml_content.substr(attr_start, pos - attr_start));

            if (!seen_attrs.insert(attr_name).second) {
                auto lc = ComputeLineCol(xml_content, attr_start);
                diags.push_back({lc.line, lc.col,
                                 "Duplicate attribute '" + attr_name + "' on element '" + std::string(elem_name) + "'",
                                 "error"});
            }

            if (attr_name.starts_with("xmlns:") && attr_name.size() > 6) {
                current_ns.insert(attr_name.substr(6));
            } else {
                const auto prefix = ExtractPrefix(attr_name);
                if (!prefix.empty() && prefix != "xml" && prefix != "xmlns") {
                    attr_prefix_checks.emplace_back(attr_name, attr_start);
                }
            }

            while (pos < n && std::isspace(static_cast<unsigned char>(xml_content[pos]))) {
                pos++;
            }
            if (pos < n && xml_content[pos] == '=') {
                pos++;
                while (pos < n && std::isspace(static_cast<unsigned char>(xml_content[pos]))) {
                    pos++;
                }
                if (pos < n && (xml_content[pos] == '"' || xml_content[pos] == '\'')) {
                    const char quote = xml_content[pos++];
                    const size_t close_q = xml_content.find(quote, pos);
                    if (close_q == std::string_view::npos) {
                        pos = n;
                        break;
                    }
                    pos = close_q + 1;
                }
            }
        }

        ns_scopes.push_back(std::move(current_ns));

        // Check element and attribute namespace prefixes against active scopes.
        const auto elem_prefix = ExtractPrefix(elem_name);
        if (!IsPrefixDeclared(ns_scopes, elem_prefix)) {
            auto lc = ComputeLineCol(xml_content, name_start);
            diags.push_back({lc.line, lc.col,
                             "Undeclared namespace prefix '" + elem_prefix + "' on element '" +
                                 std::string(elem_name) + "'",
                             "warning"});
        }
        for (const auto& [attr_name, attr_offset] : attr_prefix_checks) {
            const auto ap = ExtractPrefix(attr_name);
            if (!IsPrefixDeclared(ns_scopes, ap)) {
                auto lc = ComputeLineCol(xml_content, attr_offset);
                diags.push_back({lc.line, lc.col,
                                 "Undeclared namespace prefix '" + ap + "' on attribute '" + attr_name + "'",
                                 "warning"});
            }
        }

        if (self_closing) {
            ns_scopes.pop_back();
        } else {
            depth++;
        }

        i = pos;
    }

    return diags;
}

}  // namespace xve
