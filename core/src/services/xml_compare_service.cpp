#include "xmlvisualeditor/services/document_service_impl.h"

#include "grid_edit_helpers.h"
#include "xml_compare_helpers.h"

#include <pugixml.hpp>

#include <algorithm>
#include <string>
#include <string_view>
#include <unordered_map>
#include <utility>
#include <vector>

namespace xve {

namespace {

using namespace compare_detail;

struct CompareContext {
    const XmlCompareOptions& opts;
    const std::vector<std::size_t>& left_lines;
    const std::vector<std::size_t>& right_lines;
    std::vector<XmlCompareRow> rows;
    std::vector<XmlCompareDiff> diffs;

    auto AddDiff(XmlCompareDiff d) -> int {
        const int idx = static_cast<int>(diffs.size());
        d.diff_index = idx;
        d.grid_row_index = static_cast<int>(rows.size());
        diffs.push_back(std::move(d));
        return idx;
    }

    void PushRow(XmlCompareRow r) {
        r.row_index = static_cast<int>(rows.size());
        rows.push_back(std::move(r));
    }

    void EmitSubtreeOnly(pugi::xml_node node,
                         const std::string& node_id,
                         const std::string& parent_id,
                         int insert_pos,
                         int depth,
                         bool is_left,
                         bool create_diff) {
        const std::string status = is_left ? "removed" : "added";
        const std::string kind =
            node.type() == pugi::node_comment ? "comment" : (node.type() == pugi::node_pi ? "pi" : "element");
        const std::string name =
            node.type() == pugi::node_comment ? "#comment" : std::string(node.name());
        const std::string val =
            node.type() == pugi::node_element ? ExtractDirectText(node, opts) : std::string(node.value());
        const int line = OffsetToLine(is_left ? left_lines : right_lines, node.offset_debug());

        int diff_idx = -1;
        if (create_diff) {
            XmlCompareDiff d;
            d.kind = status;
            d.node_kind = kind;
            d.path = node_id;
            if (is_left) {
                d.left_node_id = node_id;
                d.right_parent_id = parent_id;
                d.right_insert_pos = insert_pos;
                if (parent_id == "/") {
                    d.left_parent_id = parent_id;
                    d.left_insert_pos = insert_pos;
                }
                d.left_value = val;
                d.left_xml = SerializeNodeXml(node);
                d.left_line = line;
            } else {
                d.right_node_id = node_id;
                d.left_parent_id = parent_id;
                d.left_insert_pos = insert_pos;
                if (parent_id == "/") {
                    d.right_parent_id = parent_id;
                    d.right_insert_pos = insert_pos;
                }
                d.right_value = val;
                d.right_xml = SerializeNodeXml(node);
                d.right_line = line;
            }
            diff_idx = AddDiff(std::move(d));
        }

        XmlCompareRow row;
        row.depth = depth;
        row.kind = kind;
        row.status = status;
        row.diff_index = diff_idx;
        if (is_left) {
            row.left_name = name;
            row.left_value = val;
            row.left_node_id = node_id;
            row.left_line = line;
        } else {
            row.right_name = name;
            row.right_value = val;
            row.right_node_id = node_id;
            row.right_line = line;
        }
        PushRow(std::move(row));

        if (node.type() == pugi::node_element) {
            for (const auto& [ak, av] : CollectFilteredAttrs(node, opts)) {
                XmlCompareRow ar;
                ar.depth = depth + 1;
                ar.kind = "attribute";
                ar.status = status;
                ar.diff_index = diff_idx;
                if (is_left) {
                    ar.left_name = "@" + ak;
                    ar.left_value = av;
                    ar.left_node_id = node_id + "/@" + ak;
                    ar.left_line = line;
                } else {
                    ar.right_name = "@" + ak;
                    ar.right_value = av;
                    ar.right_node_id = node_id + "/@" + ak;
                    ar.right_line = line;
                }
                PushRow(std::move(ar));
            }
            for (const auto& ch : CollectChildren(node, node_id, opts)) {
                EmitSubtreeOnly(ch.node, ch.node_id, node_id, ch.elem_index, depth + 1, is_left, false);
            }
        }
    }

    void CompareAttributes(pugi::xml_node left,
                           const std::string& left_id,
                           pugi::xml_node right,
                           const std::string& right_id,
                           int depth) {
        auto lattrs = CollectFilteredAttrs(left, opts);
        auto rattrs = CollectFilteredAttrs(right, opts);
        const int lline = OffsetToLine(left_lines, left.offset_debug());
        const int rline = OffsetToLine(right_lines, right.offset_debug());

        if (opts.ignore_attribute_order) {
            auto cmp = [](const auto& a, const auto& b) { return a.first < b.first; };
            std::sort(lattrs.begin(), lattrs.end(), cmp);
            std::sort(rattrs.begin(), rattrs.end(), cmp);
        }

        std::unordered_map<std::string, std::size_t> rmap;
        for (std::size_t i = 0; i < rattrs.size(); ++i) {
            rmap[NormalizeName(rattrs[i].first, opts)] = i;
        }
        std::vector<bool> rused(rattrs.size(), false);

        for (std::size_t i = 0; i < lattrs.size(); ++i) {
            const auto& [lk, lv] = lattrs[i];
            const std::string nk = NormalizeName(lk, opts);
            auto it = rmap.find(nk);
            if (it != rmap.end() && !rused[it->second]) {
                rused[it->second] = true;
                const auto& [rk, rv] = rattrs[it->second];
                const bool order_diff = !opts.ignore_attribute_order && it->second != i;
                const bool val_eq = NormalizeVal(lv, opts) == NormalizeVal(rv, opts) && !order_diff;
                int diff_idx = -1;
                if (!val_eq) {
                    XmlCompareDiff d;
                    d.kind = "modified";
                    d.node_kind = "attribute";
                    d.path = left_id + "/@" + lk;
                    d.left_node_id = left_id;
                    d.right_node_id = right_id;
                    d.attr_name = lk;
                    d.left_value = lv;
                    d.right_value = rv;
                    d.left_line = lline;
                    d.right_line = rline;
                    diff_idx = AddDiff(std::move(d));
                }
                PushRow({0, depth, "attribute", val_eq ? "equal" : "modified", diff_idx,
                         "@" + lk, lv, left_id + "/@" + lk, lline,
                         "@" + rk, rv, right_id + "/@" + rk, rline});
            } else {
                XmlCompareDiff d;
                d.kind = "removed";
                d.node_kind = "attribute";
                d.path = left_id + "/@" + lk;
                d.left_node_id = left_id;
                d.right_node_id = right_id;
                d.attr_name = lk;
                d.left_value = lv;
                d.left_line = lline;
                d.right_line = rline;
                const int diff_idx = AddDiff(std::move(d));
                PushRow({0, depth, "attribute", "removed", diff_idx,
                         "@" + lk, lv, left_id + "/@" + lk, lline,
                         "", "", "", 0});
            }
        }

        for (std::size_t j = 0; j < rattrs.size(); ++j) {
            if (rused[j]) continue;
            const auto& [rk, rv] = rattrs[j];
            XmlCompareDiff d;
            d.kind = "added";
            d.node_kind = "attribute";
            d.path = right_id + "/@" + rk;
            d.left_node_id = left_id;
            d.right_node_id = right_id;
            d.attr_name = rk;
            d.right_value = rv;
            d.left_line = lline;
            d.right_line = rline;
            const int diff_idx = AddDiff(std::move(d));
            PushRow({0, depth, "attribute", "added", diff_idx,
                     "", "", "", 0,
                     "@" + rk, rv, right_id + "/@" + rk, rline});
        }
    }

    void CompareElements(pugi::xml_node left,
                         const std::string& left_id,
                         pugi::xml_node right,
                         const std::string& right_id,
                         int depth) {
        const std::string ltext = ExtractDirectText(left, opts);
        const std::string rtext = ExtractDirectText(right, opts);
        const bool name_eq = NormalizeName(left.name(), opts) == NormalizeName(right.name(), opts);
        const bool text_eq = opts.ignore_text || (NormalizeVal(ltext, opts) == NormalizeVal(rtext, opts));
        const int lline = OffsetToLine(left_lines, left.offset_debug());
        const int rline = OffsetToLine(right_lines, right.offset_debug());

        int diff_idx = -1;
        if (!name_eq || !text_eq) {
            XmlCompareDiff d;
            d.kind = "modified";
            d.node_kind = "element";
            d.path = left_id;
            d.left_node_id = left_id;
            d.right_node_id = right_id;
            d.left_value = ltext;
            d.right_value = rtext;
            d.left_xml = SerializeNodeXml(left);
            d.right_xml = SerializeNodeXml(right);
            d.left_line = lline;
            d.right_line = rline;
            diff_idx = AddDiff(std::move(d));
        }

        PushRow({0, depth, "element", (name_eq && text_eq) ? "equal" : "modified", diff_idx,
                 left.name(), ltext, left_id, lline,
                 right.name(), rtext, right_id, rline});

        CompareAttributes(left, left_id, right, right_id, depth + 1);

        auto lchildren = CollectChildren(left, left_id, opts);
        auto rchildren = CollectChildren(right, right_id, opts);

        // Key-aware alignment: match identical (norm_name + key_attr) first, then positional by norm_name.
        std::vector<int> match_r(lchildren.size(), -1);
        std::vector<bool> r_matched(rchildren.size(), false);

        for (std::size_t i = 0; i < lchildren.size(); ++i) {
            if (lchildren[i].key_attr.empty()) continue;
            for (std::size_t j = 0; j < rchildren.size(); ++j) {
                if (r_matched[j]) continue;
                if (lchildren[i].norm_name == rchildren[j].norm_name &&
                    lchildren[i].key_attr == rchildren[j].key_attr) {
                    match_r[i] = static_cast<int>(j);
                    r_matched[j] = true;
                    break;
                }
            }
        }

        std::size_t r_scan_floor = 0;
        for (std::size_t i = 0; i < lchildren.size(); ++i) {
            if (match_r[i] >= 0) {
                if (!opts.ignore_child_order) r_scan_floor = std::max(r_scan_floor, static_cast<std::size_t>(match_r[i] + 1));
                continue;
            }
            const std::size_t start_j = opts.ignore_child_order ? 0 : r_scan_floor;
            for (std::size_t j = start_j; j < rchildren.size(); ++j) {
                if (r_matched[j]) continue;
                if (lchildren[i].norm_name == rchildren[j].norm_name) {
                    match_r[i] = static_cast<int>(j);
                    r_matched[j] = true;
                    if (!opts.ignore_child_order) r_scan_floor = j + 1;
                    break;
                }
            }
        }

        // Emit in merged order so unmatched right children appear at their natural positions.
        std::size_t next_r = 0;
        for (std::size_t i = 0; i < lchildren.size(); ++i) {
            const int mj = match_r[i];
            if (mj >= 0) {
                while (next_r < static_cast<std::size_t>(mj)) {
                    if (!r_matched[next_r]) {
                        EmitSubtreeOnly(rchildren[next_r].node, rchildren[next_r].node_id, left_id,
                                        lchildren[i].elem_index, depth + 1, false, true);
                        r_matched[next_r] = true;
                    }
                    ++next_r;
                }
                const auto& lc = lchildren[i];
                const auto& rc = rchildren[mj];
                if (lc.node.type() == pugi::node_element && rc.node.type() == pugi::node_element) {
                    CompareElements(lc.node, lc.node_id, rc.node, rc.node_id, depth + 1);
                } else {
                    const bool eq = NormalizeVal(lc.node.value(), opts) == NormalizeVal(rc.node.value(), opts);
                    const int ll = OffsetToLine(left_lines, lc.node.offset_debug());
                    const int rl = OffsetToLine(right_lines, rc.node.offset_debug());
                    int cdiff = -1;
                    if (!eq) {
                        XmlCompareDiff d;
                        d.kind = "modified";
                        d.node_kind = lc.node.type() == pugi::node_comment ? "comment" : "pi";
                        d.path = lc.node_id;
                        d.left_node_id = lc.node_id;
                        d.right_node_id = rc.node_id;
                        d.left_value = lc.node.value();
                        d.right_value = rc.node.value();
                        d.left_line = ll;
                        d.right_line = rl;
                        cdiff = AddDiff(std::move(d));
                    }
                    PushRow({0, depth + 1, lc.node.type() == pugi::node_comment ? "comment" : "pi",
                             eq ? "equal" : "modified", cdiff,
                             lc.norm_name, lc.node.value(), lc.node_id, ll,
                             rc.norm_name, rc.node.value(), rc.node_id, rl});
                }
                if (next_r == static_cast<std::size_t>(mj)) ++next_r;
            } else {
                const int rpos = next_r < rchildren.size() ? rchildren[next_r].elem_index : -1;
                EmitSubtreeOnly(lchildren[i].node, lchildren[i].node_id, right_id, rpos, depth + 1, true, true);
            }
        }
        while (next_r < rchildren.size()) {
            if (!r_matched[next_r]) {
                EmitSubtreeOnly(rchildren[next_r].node, rchildren[next_r].node_id, left_id, -1, depth + 1, false, true);
                r_matched[next_r] = true;
            }
            ++next_r;
        }
    }

    void CompareDocumentComments(pugi::xml_document& ldoc,
                                 pugi::xml_node lroot,
                                 pugi::xml_document& rdoc,
                                 pugi::xml_node rroot,
                                 bool pre_root) {
        if (opts.ignore_comments) return;

        auto collect = [&](pugi::xml_document& doc, pugi::xml_node root) {
            std::vector<std::pair<pugi::xml_node, std::string>> list;
            bool seen_root = false;
            int idx = 0;
            for (auto ch = doc.first_child(); ch; ch = ch.next_sibling()) {
                if (ch == root) {
                    seen_root = true;
                    continue;
                }
                if (ch.type() != pugi::node_comment) continue;
                if (pre_root && !seen_root) {
                    ++idx;
                    list.emplace_back(ch, "/#comment[" + std::to_string(idx) + "]");
                } else if (!pre_root && seen_root) {
                    ++idx;
                    list.emplace_back(ch, "/#comment[" + std::to_string(idx) + "]");
                }
            }
            return list;
        };

        auto llist = collect(ldoc, lroot);
        auto rlist = collect(rdoc, rroot);
        const int insert_pos = pre_root ? 0 : -1;
        const std::size_t common = std::min(llist.size(), rlist.size());

        for (std::size_t i = 0; i < common; ++i) {
            const auto& [ln, lid] = llist[i];
            const auto& [rn, rid] = rlist[i];
            const bool eq = NormalizeVal(ln.value(), opts) == NormalizeVal(rn.value(), opts);
            const int ll = OffsetToLine(left_lines, ln.offset_debug());
            const int rl = OffsetToLine(right_lines, rn.offset_debug());
            int cdiff = -1;
            if (!eq) {
                XmlCompareDiff d;
                d.kind = "modified";
                d.node_kind = "comment";
                d.path = lid;
                d.left_node_id = lid;
                d.right_node_id = rid;
                d.left_parent_id = "/";
                d.right_parent_id = "/";
                d.left_insert_pos = insert_pos;
                d.right_insert_pos = insert_pos;
                d.left_value = ln.value();
                d.right_value = rn.value();
                d.left_line = ll;
                d.right_line = rl;
                cdiff = AddDiff(std::move(d));
            }
            PushRow({0, 0, "comment", eq ? "equal" : "modified", cdiff,
                     "#comment", ln.value(), lid, ll,
                     "#comment", rn.value(), rid, rl});
        }
        for (std::size_t i = common; i < llist.size(); ++i) {
            EmitSubtreeOnly(llist[i].first, llist[i].second, "/", insert_pos, 0, true, true);
        }
        for (std::size_t i = common; i < rlist.size(); ++i) {
            EmitSubtreeOnly(rlist[i].first, rlist[i].second, "/", insert_pos, 0, false, true);
        }
    }
};

}  // namespace

auto DocumentServiceImpl::CompareXml(std::string_view left_xml,
                                     std::string_view right_xml,
                                     const XmlCompareOptions& options) -> XmlCompareResult {
    XmlCompareResult res;
    unsigned int flags = pugi::parse_minimal | pugi::parse_pi | pugi::parse_comments |
                         pugi::parse_cdata | pugi::parse_declaration | pugi::parse_doctype |
                         pugi::parse_eol | pugi::parse_wconv_attribute;
    if (options.resolve_entities) flags |= pugi::parse_escapes;

    pugi::xml_document ldoc;
    const auto lparse = ldoc.load_buffer(left_xml.data(), left_xml.size(), flags);
    if (!lparse) {
        res.error = std::string("Left XML parse error: ") + lparse.description();
        return res;
    }

    pugi::xml_document rdoc;
    const auto rparse = rdoc.load_buffer(right_xml.data(), right_xml.size(), flags);
    if (!rparse) {
        res.error = std::string("Right XML parse error: ") + rparse.description();
        return res;
    }

    pugi::xml_node lroot = ldoc.document_element();
    pugi::xml_node rroot = rdoc.document_element();
    if (!lroot || !rroot) {
        res.error = "Both XML documents must have a root element.";
        return res;
    }

    const auto llines = BuildLineStarts(left_xml);
    const auto rlines = BuildLineStarts(right_xml);
    CompareContext ctx{options, llines, rlines, {}, {}};
    ctx.CompareDocumentComments(ldoc, lroot, rdoc, rroot, true);
    ctx.CompareElements(lroot, "/" + std::string(lroot.name()), rroot, "/" + std::string(rroot.name()), 0);
    ctx.CompareDocumentComments(ldoc, lroot, rdoc, rroot, false);

    res.success = true;
    res.grid_rows = std::move(ctx.rows);
    res.diffs = std::move(ctx.diffs);
    res.left_text = std::string(left_xml);
    res.right_text = std::string(right_xml);
    return res;
}

}  // namespace xve
