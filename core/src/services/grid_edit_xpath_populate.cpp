#include "xmlvisualeditor/services/grid_edit_service_impl.h"

#include "grid_edit_helpers.h"
#include "xmlvisualeditor/core/document.h"
#include "xmlvisualeditor/services/document_service.h"

#include <cmath>
#include <iomanip>
#include <limits>
#include <sstream>
#include <string>

namespace xve {

namespace {

auto FormatEvalNumber(double val) -> std::string {
    if (!std::isfinite(val)) return "";
    const double rounded = std::round(val);
    if (std::fabs(val - rounded) < 1e-9 && std::fabs(rounded) < 1e15) {
        return std::to_string(static_cast<long long>(rounded));
    }
    std::ostringstream oss;
    oss << std::setprecision(12) << val;
    return oss.str();
}

auto TryParseNumber(const std::string& s, double& out) -> bool {
    if (s.empty()) return false;
    try {
        std::size_t idx = 0;
        const double v = std::stod(s, &idx);
        if (idx != s.size() || !std::isfinite(v)) return false;
        out = v;
        return true;
    } catch (...) {
        return false;
    }
}

auto EvaluateRowXPath(const pugi::xpath_query& query, pugi::xml_node row) -> std::string {
    switch (query.return_type()) {
        case pugi::xpath_type_number:
            return FormatEvalNumber(query.evaluate_number(row));
        case pugi::xpath_type_boolean:
            return query.evaluate_boolean(row) ? "true" : "false";
        case pugi::xpath_type_string:
        case pugi::xpath_type_node_set:
        default:
            return query.evaluate_string(row);
    }
}

auto StripLeadingSlash(const std::string& id) -> std::string {
    if (!id.empty() && id.back() == '/') return id.substr(0, id.size() - 1);
    return id;
}

}  // namespace

auto GridEditServiceImpl::PopulateByXPath(const std::string& doc_id,
                                          const std::string& table_parent_id,
                                          const std::string& row_tag_name,
                                          const std::string& target_column_suffix,
                                          const std::string& xpath_expr,
                                          bool dry_run,
                                          const std::string& insert_after_col) -> GridXPathPopulateResult {
    GridXPathPopulateResult res;
    if (xpath_expr.empty()) {
        res.error = "XPath expression cannot be empty";
        return res;
    }
    if (row_tag_name.empty()) {
        res.error = "Row tag name cannot be empty";
        return res;
    }

    auto* doc = document_service_->GetDocument(doc_id);
    if (!doc || !doc->Root()) {
        res.error = "Document not found";
        return res;
    }

    pugi::xml_node root = doc->Root().PugiNode();
    pugi::xml_node parent = grid_edit::ResolveNodeById(root, table_parent_id);
    if (!parent) {
        res.error = "Table parent element not found: " + table_parent_id;
        return res;
    }

    pugi::xpath_query query;
    try {
        query = pugi::xpath_query(xpath_expr.c_str());
    } catch (const pugi::xpath_exception& ex) {
        res.error = std::string("Invalid XPath expression: ") + ex.what();
        return res;
    }

    const std::string clean_parent = StripLeadingSlash(table_parent_id);
    const std::string clean_suffix = target_column_suffix.find("#col/") != std::string::npos
                                         ? grid_edit::ExtractColumnSuffix(target_column_suffix)
                                         : target_column_suffix;
    double min_v = std::numeric_limits<double>::infinity();
    double max_v = -std::numeric_limits<double>::infinity();
    double sum_v = 0.0;
    int num_count = 0;

    int row_idx = 0;
    for (auto ch = parent.first_child(); ch; ch = ch.next_sibling()) {
        if (ch.type() != pugi::node_element || row_tag_name != ch.name()) continue;
        ++row_idx;
        const std::string row_id = clean_parent + "/" + row_tag_name + "[" + std::to_string(row_idx) + "]";
        const std::string cur_val = clean_suffix.empty() ? "" : grid_edit::GetRowCellValue(ch, clean_suffix);
        const std::string next_val = EvaluateRowXPath(query, ch);

        double parsed_num = 0.0;
        if (TryParseNumber(next_val, parsed_num)) {
            ++num_count;
            sum_v += parsed_num;
            if (parsed_num < min_v) min_v = parsed_num;
            if (parsed_num > max_v) max_v = parsed_num;
        }

        const bool will_change = !clean_suffix.empty() && cur_val != next_val;
        if (will_change) {
            ++res.affected_count;
            if (!dry_run) {
                const bool is_new_elem = !clean_suffix.starts_with("@") && !ch.child(clean_suffix.c_str());
                const std::string anchor_tag =
                    !insert_after_col.empty() && !insert_after_col.starts_with("@") ? insert_after_col : "";
                if (is_new_elem && !anchor_tag.empty()) {
                    if (auto anchor = ch.child(anchor_tag.c_str())) {
                        auto inserted = ch.insert_child_after(clean_suffix.c_str(), anchor);
                        grid_edit::SetElementDirectText(inserted, next_val);
                    } else {
                        grid_edit::SetRowCellValue(ch, clean_suffix, next_val);
                    }
                } else {
                    grid_edit::SetRowCellValue(ch, clean_suffix, next_val);
                }
            }
        }
        res.rows.push_back({row_id, cur_val, next_val});
    }

    res.numeric_count = num_count;
    if (num_count > 0) {
        res.sum = sum_v;
        res.avg = sum_v / static_cast<double>(num_count);
        res.min_val = min_v;
        res.max_val = max_v;
    }

    if (dry_run || clean_suffix.empty() || res.affected_count == 0) {
        auto current = document_service_->GetDocumentContent(doc_id);
        res.success = true;
        res.content = current.value_or("");
        return res;
    }

    auto synced = SerializeAndSync(doc_id);
    res.success = synced.success;
    res.content = std::move(synced.content);
    res.error = std::move(synced.error);
    return res;
}

}  // namespace xve
