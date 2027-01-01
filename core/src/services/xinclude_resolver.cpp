#include "xinclude_resolver.h"

#include <pugixml.hpp>

#include <algorithm>
#include <fstream>
#include <iterator>
#include <sstream>
#include <unordered_set>

namespace xve {

namespace {

constexpr std::string_view kXIncludeNs = "http://www.w3.org/2001/XInclude";
constexpr int kMaxIncludeDepth = 16;

auto ReadFileBytes(const std::filesystem::path& path) -> std::optional<std::string> {
    std::ifstream ifs(path, std::ios::binary);
    if (!ifs) {
        return std::nullopt;
    }
    return std::string((std::istreambuf_iterator<char>(ifs)), std::istreambuf_iterator<char>());
}

auto LocalNameOf(std::string_view qname) -> std::string_view {
    auto colon = qname.find(':');
    return colon == std::string_view::npos ? qname : qname.substr(colon + 1);
}

auto PrefixOf(std::string_view qname) -> std::string_view {
    auto colon = qname.find(':');
    return colon == std::string_view::npos ? std::string_view{} : qname.substr(0, colon);
}

auto ResolveNamespaceUri(pugi::xml_node node, std::string_view prefix) -> std::string_view {
    const std::string attr_name = prefix.empty() ? std::string("xmlns") : ("xmlns:" + std::string(prefix));
    for (pugi::xml_node cur = node; cur; cur = cur.parent()) {
        if (cur.type() != pugi::node_element) {
            continue;
        }
        auto attr = cur.attribute(attr_name.c_str());
        if (attr) {
            return attr.value();
        }
    }
    return {};
}

bool IsXIncludeElement(pugi::xml_node node, std::string_view local_name) {
    if (node.type() != pugi::node_element) {
        return false;
    }
    if (LocalNameOf(node.name()) != local_name) {
        return false;
    }
    return ResolveNamespaceUri(node, PrefixOf(node.name())) == kXIncludeNs;
}

auto LineForOffset(const std::string& content, ptrdiff_t offset) -> int {
    if (offset <= 0) {
        return 1;
    }
    size_t limit = std::min(content.size(), static_cast<size_t>(offset));
    return 1 + static_cast<int>(std::count(content.begin(), content.begin() + static_cast<ptrdiff_t>(limit), '\n'));
}

void AddDiag(XIncludeResult& res, int line, std::string msg, std::string severity = "error") {
    Diagnostic d;
    d.line = std::max(1, line);
    d.column = 1;
    d.message = std::move(msg);
    d.severity = std::move(severity);
    if (d.severity == "error") {
        res.success = false;
    }
    res.diagnostics.push_back(std::move(d));
}

void ReplaceWithFallback(pugi::xml_node include_node,
                         pugi::xml_node parent,
                         XIncludeResult& res,
                         const std::filesystem::path& cur_dir,
                         const std::string& source_text,
                         int depth,
                         std::unordered_set<std::string>& active_stack);

auto SelectByXPointer(pugi::xml_document& doc, std::string_view xpointer) -> pugi::xpath_node_set {
    std::string_view expr = xpointer;
    if (expr.starts_with("xpointer(") && expr.ends_with(")")) {
        expr = expr.substr(9, expr.size() - 10);
        try {
            return doc.select_nodes(std::string(expr).c_str());
        } catch (...) {
            return {};
        }
    }
    if (expr.starts_with("element(") && expr.ends_with(")")) {
        std::string_view inner = expr.substr(8, expr.size() - 9);
        if (!inner.empty() && inner[0] == '/') {
            pugi::xml_node cur = doc;
            size_t pos = 1;
            while (pos < inner.size() && cur) {
                size_t slash = inner.find('/', pos);
                std::string_view seg =
                    slash == std::string_view::npos ? inner.substr(pos) : inner.substr(pos, slash - pos);
                int idx = 0;
                try {
                    idx = std::stoi(std::string(seg));
                } catch (...) {
                    return {};
                }
                if (idx <= 0) {
                    return {};
                }
                int count = 0;
                pugi::xml_node found;
                for (auto ch : cur.children()) {
                    if (ch.type() == pugi::node_element && ++count == idx) {
                        found = ch;
                        break;
                    }
                }
                cur = found;
                if (slash == std::string_view::npos) {
                    break;
                }
                pos = slash + 1;
            }
            if (cur) {
                pugi::xpath_node_set set;
                pugi::xpath_node xnode(cur);
                // Re-select via absolute numeric path using xpath_query fallback
                std::string xp = "/";
                std::vector<int> indices;
                for (pugi::xml_node n = cur; n && n.type() == pugi::node_element; n = n.parent()) {
                    int k = 1;
                    for (auto s = n.previous_sibling(); s; s = s.previous_sibling()) {
                        if (s.type() == pugi::node_element) {
                            ++k;
                        }
                    }
                    indices.push_back(k);
                }
                std::reverse(indices.begin(), indices.end());
                std::ostringstream oss;
                for (int k : indices) {
                    oss << "/*[" << k << "]";
                }
                return doc.select_nodes(oss.str().c_str());
            }
        }
    }
    try {
        return doc.select_nodes(std::string(expr).c_str());
    } catch (...) {
        return {};
    }
}

void ExpandNodeChildren(pugi::xml_node parent,
                        XIncludeResult& res,
                        const std::filesystem::path& cur_dir,
                        const std::string& source_text,
                        int depth,
                        std::unordered_set<std::string>& active_stack) {
    std::vector<pugi::xml_node> children;
    for (auto ch : parent.children()) {
        children.push_back(ch);
    }

    for (auto child : children) {
        if (child.type() != pugi::node_element) {
            continue;
        }
        if (!IsXIncludeElement(child, "include")) {
            ExpandNodeChildren(child, res, cur_dir, source_text, depth, active_stack);
            continue;
        }

        res.had_includes = true;
        const int line = LineForOffset(source_text, child.offset_debug());
        const std::string href = child.attribute("href").as_string();
        const std::string parse_mode = child.attribute("parse").as_string("xml");
        const std::string xpointer = child.attribute("xpointer").as_string();

        if (depth >= kMaxIncludeDepth) {
            AddDiag(res, line, "[XInclude] Maximum include depth (16) exceeded for '" + href + "'.");
            parent.remove_child(child);
            continue;
        }
        if (href.empty()) {
            AddDiag(res, line, "[XInclude] Missing required 'href' attribute on xi:include.");
            ReplaceWithFallback(child, parent, res, cur_dir, source_text, depth, active_stack);
            continue;
        }
        if (href.starts_with("http://") || href.starts_with("https://")) {
            AddDiag(res, line, "[XInclude] Remote URL include is disabled for security: '" + href + "'.");
            ReplaceWithFallback(child, parent, res, cur_dir, source_text, depth, active_stack);
            continue;
        }

        std::filesystem::path target =
            std::filesystem::path(href).is_absolute() ? std::filesystem::path(href) : (cur_dir / href).lexically_normal();
        std::error_code ec;
        auto canonical = std::filesystem::weakly_canonical(target, ec);
        std::string key = ec ? target.string() : canonical.string();

        if (active_stack.contains(key)) {
            AddDiag(res, line, "[XInclude] Circular xi:include cycle detected: '" + target.string() + "'.");
            parent.remove_child(child);
            continue;
        }

        auto bytes = ReadFileBytes(target);
        if (!bytes.has_value()) {
            bool has_fallback = false;
            for (auto sub : child.children()) {
                if (IsXIncludeElement(sub, "fallback")) {
                    has_fallback = true;
                    break;
                }
            }
            if (!has_fallback) {
                AddDiag(res, line, "[XInclude] Included file not found: '" + target.string() + "'.");
            }
            ReplaceWithFallback(child, parent, res, cur_dir, source_text, depth, active_stack);
            continue;
        }

        if (std::find(res.included_files.begin(), res.included_files.end(), target.string()) ==
            res.included_files.end()) {
            res.included_files.push_back(target.string());
        }

        if (parse_mode == "text") {
            auto txt = parent.insert_child_before(pugi::node_pcdata, child);
            txt.set_value(bytes->c_str());
            parent.remove_child(child);
            continue;
        }

        pugi::xml_document inc_doc;
        auto pr = inc_doc.load_buffer(bytes->data(), bytes->size(), pugi::parse_default | pugi::parse_comments);
        if (!pr) {
            AddDiag(res, line,
                    "[XInclude] Failed to parse included XML '" + target.string() + "': " + pr.description());
            ReplaceWithFallback(child, parent, res, cur_dir, source_text, depth, active_stack);
            continue;
        }

        active_stack.insert(key);
        ExpandNodeChildren(inc_doc, res, target.parent_path(), *bytes, depth + 1, active_stack);
        active_stack.erase(key);

        if (!xpointer.empty()) {
            auto selected = SelectByXPointer(inc_doc, xpointer);
            if (selected.empty()) {
                AddDiag(res, line,
                        "[XInclude] xpointer '" + xpointer + "' matched no nodes in '" + target.string() + "'.");
                ReplaceWithFallback(child, parent, res, cur_dir, source_text, depth, active_stack);
                continue;
            }
            for (const auto& xn : selected) {
                if (xn.node()) {
                    parent.insert_copy_before(xn.node(), child);
                }
            }
        } else if (inc_doc.document_element()) {
            parent.insert_copy_before(inc_doc.document_element(), child);
        }
        parent.remove_child(child);
    }
}

void ReplaceWithFallback(pugi::xml_node include_node,
                         pugi::xml_node parent,
                         XIncludeResult& res,
                         const std::filesystem::path& cur_dir,
                         const std::string& source_text,
                         int depth,
                         std::unordered_set<std::string>& active_stack) {
    for (auto sub : include_node.children()) {
        if (!IsXIncludeElement(sub, "fallback")) {
            continue;
        }
        ExpandNodeChildren(sub, res, cur_dir, source_text, depth + 1, active_stack);
        for (auto fb_child : sub.children()) {
            parent.insert_copy_before(fb_child, include_node);
        }
        break;
    }
    parent.remove_child(include_node);
}

}  // namespace

auto ResolveXInclude(std::string_view xml_content, const std::filesystem::path& base_dir) -> XIncludeResult {
    XIncludeResult res;
    if (xml_content.find(kXIncludeNs) == std::string_view::npos) {
        res.resolved_xml.assign(xml_content);
        return res;
    }

    std::string buffer(xml_content);
    pugi::xml_document doc;
    auto pr = doc.load_buffer(buffer.data(), buffer.size(),
                              pugi::parse_default | pugi::parse_comments | pugi::parse_declaration);
    if (!pr) {
        AddDiag(res, LineForOffset(buffer, pr.offset), std::string("[XInclude] XML parse error: ") + pr.description());
        res.resolved_xml = buffer;
        return res;
    }

    std::unordered_set<std::string> active_stack;
    ExpandNodeChildren(doc, res, base_dir, buffer, 0, active_stack);

    std::ostringstream oss;
    doc.save(oss, "  ");
    res.resolved_xml = oss.str();
    return res;
}

}  // namespace xve
