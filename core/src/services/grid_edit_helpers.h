#pragma once

#include <pugixml.hpp>

#include <cctype>
#include <string>
#include <string_view>
#include <vector>

namespace xve::grid_edit {

inline auto IsGroupNodeId(std::string_view raw_id) -> bool {
    constexpr std::string_view kGroup = "#group";
    return raw_id.size() >= kGroup.size() &&
           raw_id.substr(raw_id.size() - kGroup.size()) == kGroup;
}

/** Collect a contiguous same-tag sibling run starting at `first` (stopping at any
 *  different element tag or comment — matches Grid View's `groupChildSegments`). */
inline auto CollectContiguousGroupRun(pugi::xml_node first) -> std::vector<pugi::xml_node> {
    std::vector<pugi::xml_node> out;
    if (!first || first.type() != pugi::node_element) return out;
    const std::string_view tag = first.name();
    for (pugi::xml_node cur = first; cur; cur = cur.next_sibling()) {
        if (cur.type() == pugi::node_pcdata || cur.type() == pugi::node_cdata) continue;
        if (cur.type() != pugi::node_element || cur.name() != tag) break;
        out.push_back(cur);
    }
    return out;
}

inline auto ResolveTableRows(pugi::xml_node table_parent, const std::string& target_col_suffix)
    -> std::vector<pugi::xml_node> {
    std::vector<pugi::xml_node> rows;
    if (!table_parent) return rows;
    const bool is_attr = !target_col_suffix.empty() && target_col_suffix[0] == '@';
    const std::string clean_col = is_attr ? target_col_suffix.substr(1) : target_col_suffix;

    // Collect the first contiguous repeated-element run that matches target_col (or first run >= 2)
    std::vector<pugi::xml_node> current_run;
    std::vector<pugi::xml_node> first_run;
    auto flush_run = [&]() -> bool {
        if (current_run.size() >= 2) {
            if (first_run.empty()) first_run = current_run;
            if (!clean_col.empty()) {
                for (auto r : current_run) {
                    if ((is_attr && r.attribute(clean_col.c_str())) ||
                        (!is_attr && r.child(clean_col.c_str()))) {
                        rows = current_run;
                        return true;
                    }
                }
            }
        }
        current_run.clear();
        return false;
    };

    for (pugi::xml_node ch = table_parent.first_child(); ch; ch = ch.next_sibling()) {
        if (ch.type() != pugi::node_element) {
            if (ch.type() == pugi::node_comment) {
                if (flush_run()) return rows;
            }
            continue;
        }
        if (current_run.empty() || std::string_view(ch.name()) == current_run[0].name()) {
            current_run.push_back(ch);
        } else {
            if (flush_run()) return rows;
            current_run.push_back(ch);
        }
    }
    if (flush_run()) return rows;
    if (!first_run.empty()) return first_run;
    rows.push_back(table_parent);
    return rows;
}

inline auto IsAncestorOf(pugi::xml_node maybe_anc, pugi::xml_node node) -> bool {
    for (pugi::xml_node cur = node; cur; cur = cur.parent()) {
        if (cur == maybe_anc) return true;
    }
    return false;
}

inline auto StripSuffix(std::string_view id, std::string_view suffix) -> std::string_view {
    if (id.size() >= suffix.size() && id.substr(id.size() - suffix.size()) == suffix) {
        return id.substr(0, id.size() - suffix.size());
    }
    return id;
}

inline auto SplitAttrNodeId(std::string_view raw_id) -> std::pair<std::string, std::string> {
    std::string_view clean = StripSuffix(raw_id, "#group");
    clean = StripSuffix(clean, "/#text");
    const auto pos = clean.rfind("/@");
    if (pos != std::string_view::npos && pos > 0) {
        return {std::string(clean.substr(0, pos)), std::string(clean.substr(pos + 2))};
    }
    return {std::string(clean), ""};
}

inline auto ExtractColumnSuffix(std::string_view column_id) -> std::string {
    constexpr std::string_view kMarker = "#col/";
    const auto pos = column_id.find(kMarker);
    if (pos == std::string_view::npos) return {};
    return std::string(column_id.substr(pos + kMarker.size()));
}

inline auto ExtractColumnParentId(std::string_view column_id) -> std::string {
    constexpr std::string_view kMarker = "#col/";
    const auto pos = column_id.find(kMarker);
    if (pos == std::string_view::npos) return {};
    return std::string(column_id.substr(0, pos));
}

inline auto IsValidXmlName(std::string_view name) -> bool {
    if (name.empty()) return false;
    const unsigned char first = static_cast<unsigned char>(name[0]);
    if (!std::isalpha(first) && first != '_' && first != ':') return false;
    for (unsigned char ch : name) {
        if (std::isalnum(ch) || ch == '_' || ch == '-' || ch == '.' || ch == ':') continue;
        return false;
    }
    return true;
}

inline auto ResolveNodeById(pugi::xml_node root, std::string_view raw_id) -> pugi::xml_node {
    if (!root || raw_id.empty()) return {};
    auto [clean_path, attr_ignored] = SplitAttrNodeId(raw_id);
    (void)attr_ignored;
    if (clean_path.empty() || clean_path[0] != '/') return {};

    std::vector<std::pair<std::string, int>> segments;
    std::size_t pos = 1;
    while (pos < clean_path.size()) {
        std::size_t next = clean_path.find('/', pos);
        std::string seg =
            next == std::string::npos ? clean_path.substr(pos) : clean_path.substr(pos, next - pos);
        if (!seg.empty()) {
            std::string tag = seg;
            int ordinal = 1;
            const auto lb = seg.find('[');
            const auto rb = seg.rfind(']');
            if (lb != std::string::npos && rb != std::string::npos && rb > lb + 1) {
                tag = seg.substr(0, lb);
                try {
                    ordinal = std::stoi(seg.substr(lb + 1, rb - lb - 1));
                } catch (...) {
                    ordinal = 1;
                }
            }
            segments.emplace_back(std::move(tag), ordinal);
        }
        if (next == std::string::npos) break;
        pos = next + 1;
    }

    if (segments.empty()) return {};
    if (segments[0].first == "#comment" && segments.size() == 1) {
        pugi::xml_node doc_node = root.parent();
        if (!doc_node) return {};
        int count = 0;
        for (pugi::xml_node child = doc_node.first_child(); child; child = child.next_sibling()) {
            if (child.type() != pugi::node_comment) continue;
            ++count;
            if (count == segments[0].second) return child;
        }
        return {};
    }
    if (segments[0].first != root.name()) return {};

    pugi::xml_node cur = root;
    for (std::size_t i = 1; i < segments.size(); ++i) {
        const auto& [tag, target_ord] = segments[i];
        const bool want_comment = (tag == "#comment");
        int count = 0;
        pugi::xml_node matched;
        for (pugi::xml_node child = cur.first_child(); child; child = child.next_sibling()) {
            if (want_comment) {
                if (child.type() != pugi::node_comment) continue;
                ++count;
                if (count == target_ord) {
                    matched = child;
                    break;
                }
            } else {
                if (child.type() != pugi::node_element) continue;
                if (tag == child.name()) {
                    ++count;
                    if (count == target_ord) {
                        matched = child;
                        break;
                    }
                }
            }
        }
        if (!matched) return {};
        cur = matched;
    }
    return cur;
}

inline void SetElementDirectText(pugi::xml_node elem, const std::string& value) {
    if (!elem) return;
    pugi::xml_node text_node;
    for (pugi::xml_node ch = elem.first_child(); ch; ch = ch.next_sibling()) {
        if (ch.type() == pugi::node_pcdata || ch.type() == pugi::node_cdata) {
            text_node = ch;
            break;
        }
    }
    if (text_node) {
        text_node.set_value(value.c_str());
    } else if (!value.empty()) {
        elem.append_child(pugi::node_pcdata).set_value(value.c_str());
    }
}

inline auto GetElementDirectText(pugi::xml_node elem) -> std::string {
    if (!elem) return {};
    for (pugi::xml_node ch = elem.first_child(); ch; ch = ch.next_sibling()) {
        if (ch.type() == pugi::node_pcdata || ch.type() == pugi::node_cdata) {
            return ch.value();
        }
    }
    return {};
}

inline auto ParseCommentColSuffix(std::string_view col_suffix, std::string& out_anchor,
                                  int& out_slot) -> bool {
    if (col_suffix == "#comment") {
        out_anchor = "*";
        out_slot = 1;
        return true;
    }
    constexpr std::string_view kPrefix = "#comment@";
    if (col_suffix.size() < kPrefix.size() || col_suffix.substr(0, kPrefix.size()) != kPrefix) {
        return false;
    }
    std::string_view rest = col_suffix.substr(kPrefix.size());
    out_slot = 1;
    const auto lb = rest.rfind('[');
    const auto rb = rest.rfind(']');
    if (lb != std::string_view::npos && rb == rest.size() - 1 && rb > lb + 1) {
        try {
            out_slot = std::stoi(std::string(rest.substr(lb + 1, rb - lb - 1)));
        } catch (...) {
            out_slot = 1;
        }
        rest = rest.substr(0, lb);
    }
    out_anchor = std::string(rest);
    return true;
}

inline auto FindRowCommentForSuffix(pugi::xml_node row, std::string_view col_suffix) -> pugi::xml_node {
    std::string anchor;
    int target_slot = 1;
    if (!row || !ParseCommentColSuffix(col_suffix, anchor, target_slot)) return {};
    int seen = 0;
    for (pugi::xml_node ch = row.first_child(); ch; ch = ch.next_sibling()) {
        if (ch.type() != pugi::node_comment) continue;
        if (anchor == "*") {
            if (++seen == target_slot) return ch;
            continue;
        }
        std::string next_elem;
        for (pugi::xml_node nx = ch.next_sibling(); nx; nx = nx.next_sibling()) {
            if (nx.type() == pugi::node_element) {
                next_elem = nx.name();
                break;
            }
        }
        if (next_elem == anchor && ++seen == target_slot) return ch;
    }
    return {};
}

inline void SetRowCellValue(pugi::xml_node row, const std::string& col_suffix, const std::string& value) {
    if (!row) return;
    std::string anchor;
    int slot = 1;
    if (ParseCommentColSuffix(col_suffix, anchor, slot)) {
        if (pugi::xml_node existing = FindRowCommentForSuffix(row, col_suffix)) {
            existing.set_value(value.c_str());
            return;
        }
        if (!value.empty()) {
            pugi::xml_node created;
            if (!anchor.empty() && anchor != "*") {
                if (pugi::xml_node ref = row.child(anchor.c_str())) {
                    created = row.insert_child_before(pugi::node_comment, ref);
                }
            }
            if (!created) {
                created = anchor.empty() ? row.append_child(pugi::node_comment)
                                         : row.prepend_child(pugi::node_comment);
            }
            created.set_value(value.c_str());
        }
        return;
    }
    if (col_suffix.empty() || col_suffix == "(value)" || col_suffix == "Abc") {
        SetElementDirectText(row, value);
        return;
    }
    if (col_suffix[0] == '@') {
        const std::string attr_name = col_suffix.substr(1);
        pugi::xml_attribute attr = row.attribute(attr_name.c_str());
        if (!attr) attr = row.append_attribute(attr_name.c_str());
        attr.set_value(value.c_str());
        return;
    }
    pugi::xml_node child = row.child(col_suffix.c_str());
    if (!child) child = row.append_child(col_suffix.c_str());
    SetElementDirectText(child, value);
}

inline auto GetRowCellValue(pugi::xml_node row, const std::string& col_suffix) -> std::string {
    if (!row) return {};
    std::string anchor;
    int slot = 1;
    if (ParseCommentColSuffix(col_suffix, anchor, slot)) {
        const pugi::xml_node cm = FindRowCommentForSuffix(row, col_suffix);
        return cm ? std::string(cm.value()) : std::string{};
    }
    if (col_suffix.empty() || col_suffix == "(value)" || col_suffix == "Abc") {
        return GetElementDirectText(row);
    }
    if (col_suffix[0] == '@') {
        const pugi::xml_attribute attr = row.attribute(col_suffix.substr(1).c_str());
        return attr ? std::string(attr.value()) : std::string{};
    }
    const pugi::xml_node child = row.child(col_suffix.c_str());
    return child ? GetElementDirectText(child) : std::string{};
}

inline auto CloneRowSkeleton(pugi::xml_node template_row, pugi::xml_node parent, pugi::xml_node ref,
                             bool before) -> pugi::xml_node {
    if (!template_row || !parent) return {};
    pugi::xml_node created = before ? parent.insert_child_before(template_row.name(), ref)
                                    : parent.insert_child_after(template_row.name(), ref);
    for (pugi::xml_attribute attr : template_row.attributes()) {
        created.append_attribute(attr.name()).set_value("");
    }
    for (pugi::xml_node child : template_row.children()) {
        if (child.type() == pugi::node_element) {
            created.append_child(child.name());
        }
    }
    return created;
}

inline auto DetectIndent(std::string_view xml_text) -> std::string {
    std::size_t pos = 0;
    while (pos < xml_text.size()) {
        const auto nl = xml_text.find('\n', pos);
        if (nl == std::string_view::npos) break;
        std::size_t next = nl + 1;
        if (next < xml_text.size()) {
            if (xml_text[next] == '\t') return "\t";
            std::size_t spaces = 0;
            while (next + spaces < xml_text.size() && xml_text[next + spaces] == ' ') {
                ++spaces;
            }
            if (spaces > 0 && next + spaces < xml_text.size() && xml_text[next + spaces] == '<') {
                return std::string(spaces, ' ');
            }
        }
        pos = next;
    }
    return "    ";
}

inline auto ParseCsvLine(std::string_view line, char delim) -> std::vector<std::string> {
    std::vector<std::string> cells;
    std::size_t i = 0;
    while (i <= line.size()) {
        if (i < line.size() && line[i] == '"') {
            std::string cell;
            ++i;
            while (i < line.size()) {
                if (line[i] == '"' && i + 1 < line.size() && line[i + 1] == '"') {
                    cell.push_back('"');
                    i += 2;
                } else if (line[i] == '"') {
                    ++i;
                    break;
                } else {
                    cell.push_back(line[i++]);
                }
            }
            cells.push_back(std::move(cell));
            if (i < line.size() && line[i] == delim) {
                ++i;
                if (i == line.size()) cells.emplace_back();
            } else {
                break;
            }
        } else {
            std::size_t sep = line.find(delim, i);
            if (sep == std::string_view::npos) {
                cells.emplace_back(line.substr(i));
                break;
            }
            cells.emplace_back(line.substr(i, sep - i));
            i = sep + 1;
            if (i == line.size()) {
                cells.emplace_back();
                break;
            }
        }
    }
    return cells;
}

inline auto ParseTsvMatrix(std::string_view raw) -> std::vector<std::vector<std::string>> {
    std::vector<std::vector<std::string>> rows;
    if (raw.empty()) return rows;
    const bool has_tab = raw.find('\t') != std::string_view::npos;
    const char delim = has_tab ? '\t' : (raw.find(',') != std::string_view::npos ? ',' : '\0');

    std::size_t pos = 0;
    while (pos <= raw.size()) {
        std::size_t nl = raw.find('\n', pos);
        std::string_view line =
            nl == std::string_view::npos ? raw.substr(pos) : raw.substr(pos, nl - pos);
        if (!line.empty() && line.back() == '\r') line.remove_suffix(1);
        if (nl == std::string_view::npos && line.empty()) break;

        if (delim == '\t') {
            std::vector<std::string> cells;
            std::size_t cpos = 0;
            while (true) {
                std::size_t tab = line.find('\t', cpos);
                if (tab == std::string_view::npos) {
                    cells.emplace_back(line.substr(cpos));
                    break;
                }
                cells.emplace_back(line.substr(cpos, tab - cpos));
                cpos = tab + 1;
            }
            rows.push_back(std::move(cells));
        } else if (delim == ',') {
            rows.push_back(ParseCsvLine(line, ','));
        } else {
            rows.push_back({std::string(line)});
        }

        if (nl == std::string_view::npos) break;
        pos = nl + 1;
    }
    return rows;
}

}  // namespace xve::grid_edit
