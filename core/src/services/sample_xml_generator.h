#pragma once

#include "schema_graph_compositor.h"
#include "xmlvisualeditor/services/schema_service.h"

#include <nlohmann/json.hpp>

#include <algorithm>
#include <cstdint>
#include <random>
#include <sstream>
#include <string>
#include <string_view>
#include <unordered_set>
#include <vector>

namespace xve::detail {

struct SampleXmlOptions {
    std::string root_element;
    std::string choice_strategy = "first";  // "first" | "all" | "smallest"
    int repeat_count = 1;
    bool generate_optional_elements = false;
    int max_nesting_depth = 10;
    bool generate_optional_attributes = false;
    bool fill_elements_with_data = true;
    bool fill_attributes_with_data = true;
    bool nillable_as_optional = false;
    bool use_non_abstract_xsi_type = true;
    bool assign_schema = true;
    std::string schema_path_mode = "relative";  // "relative" | "absolute"
    std::string schema_location;
    std::string sample_value_mode = "first";  // "first" | "cycle" | "random"

    static auto FromJson(const nlohmann::json& j) -> SampleXmlOptions {
        SampleXmlOptions o;
        if (!j.is_object()) return o;
        o.root_element = j.value("rootElement", std::string{});
        o.choice_strategy = j.value("choiceStrategy", std::string{"first"});
        o.repeat_count = std::clamp(j.value("repeatCount", 1), 1, 20);
        o.generate_optional_elements = j.value("generateOptionalElements", false);
        o.max_nesting_depth = std::clamp(j.value("maxNestingDepth", 10), 1, 30);
        o.generate_optional_attributes = j.value("generateOptionalAttributes", false);
        o.fill_elements_with_data = j.value("fillElementsWithData", true);
        o.fill_attributes_with_data = j.value("fillAttributesWithData", true);
        o.nillable_as_optional = j.value("nillableAsOptional", false);
        o.use_non_abstract_xsi_type = j.value("useNonAbstractXsiType", true);
        o.assign_schema = j.value("assignSchema", true);
        o.schema_path_mode = j.value("schemaPathMode", std::string{"relative"});
        o.schema_location = j.value("schemaLocation", std::string{});
        o.sample_value_mode = j.value("sampleValueMode", std::string{"first"});
        return o;
    }
};

class SampleXmlBuilder {
  public:
    SampleXmlBuilder(ISchemaService* svc,
                     std::string schema_id,
                     std::string target_ns,
                     std::string default_prefix,
                     std::vector<std::string> loaded_files,
                     SampleXmlOptions opts)
        : schema_service_(svc),
          schema_id_(std::move(schema_id)),
          target_ns_(std::move(target_ns)),
          default_prefix_(std::move(default_prefix)),
          loaded_files_(std::move(loaded_files)),
          dom_index_(loaded_files_),
          opts_(std::move(opts)),
          rng_(42) {}

    auto Generate() -> nlohmann::json {
        auto roots = schema_service_->GetRootElements(schema_id_);
        std::string root_name = opts_.root_element;
        if (root_name.empty() && !roots.empty()) root_name = roots[0];
        if (root_name.empty()) {
            return {{"error", "Schema has no global root elements"}};
        }

        auto root_info = schema_service_->GetElementInfo(schema_id_, root_name);
        if (!root_info.has_value()) {
            ElementInfo fallback;
            fallback.name = root_name;
            root_info = fallback;
        }

        // Render body first into a buffer so we know whether xsi:nil / xsi:type was needed
        std::ostringstream body;
        std::unordered_set<std::string> active_types;
        EmitElement(*root_info, {}, 0, 0, true, body, active_types);

        std::ostringstream out;
        out << "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n";
        out << body.str();
        return {
            {"xml", out.str()},
            {"rootElement", root_name},
            {"targetNamespace", target_ns_},
        };
    }

  private:
    ISchemaService* schema_service_;
    std::string schema_id_;
    std::string target_ns_;
    std::string default_prefix_;
    std::vector<std::string> loaded_files_;
    XsdDomIndex dom_index_;
    SampleXmlOptions opts_;
    std::mt19937 rng_;
    std::size_t sample_counter_ = 0;
    bool used_xsi_ = false;

    static auto EscapeXml(std::string_view s, bool attr) -> std::string {
        std::string out;
        out.reserve(s.size());
        for (char c : s) {
            switch (c) {
                case '&': out += "&amp;"; break;
                case '<': out += "&lt;"; break;
                case '>': out += "&gt;"; break;
                case '"': out += (attr ? "&quot;" : "\""); break;
                default: out.push_back(c); break;
            }
        }
        return out;
    }

    auto ResolveBuiltinBase(const std::string& type_name) -> std::string {
        std::string cur = type_name;
        std::unordered_set<std::string> seen;
        while (!cur.empty() && !IsBuiltinXsdType(cur) && seen.insert(cur).second) {
            auto ti = schema_service_->GetTypeInfo(schema_id_, cur);
            if (!ti || ti->base_type.empty()) break;
            cur = ti->base_type;
        }
        return cur;
    }

    auto PickEnumValue(const std::vector<std::string>& vals) -> std::string {
        if (vals.empty()) return {};
        if (opts_.sample_value_mode == "random") {
            std::uniform_int_distribution<std::size_t> dist(0, vals.size() - 1);
            return vals[dist(rng_)];
        }
        if (opts_.sample_value_mode == "cycle") {
            return vals[(sample_counter_++) % vals.size()];
        }
        return vals[0];
    }

    auto GenerateSampleValue(const std::string& type_name,
                             const std::string& fixed_val,
                             const std::string& default_val,
                             bool fill_data) -> std::string {
        if (!fixed_val.empty()) return fixed_val;
        if (!fill_data) return {};
        if (!default_val.empty()) return default_val;

        std::optional<TypeInfo> ti;
        if (!type_name.empty()) {
            ti = schema_service_->GetTypeInfo(schema_id_, type_name);
            if (ti && !ti->enumerations.empty()) {
                return PickEnumValue(ti->enumerations);
            }
            auto enums = schema_service_->GetEnumerationValues(schema_id_, type_name);
            if (!enums.empty()) return PickEnumValue(enums);
        }

        const std::string base = ResolveBuiltinBase(type_name);
        if (base == "boolean") {
            if (opts_.sample_value_mode == "cycle") return ((sample_counter_++) % 2 == 0) ? "true" : "false";
            return "true";
        }
        if (base == "int" || base == "integer" || base == "long" || base == "short" || base == "byte" ||
            base == "nonNegativeInteger" || base == "unsignedInt" || base == "unsignedLong" ||
            base == "unsignedShort" || base == "unsignedByte") {
            if (ti && ti->restrictions.min_inclusive.has_value()) return *ti->restrictions.min_inclusive;
            return "0";
        }
        if (base == "positiveInteger") {
            if (ti && ti->restrictions.min_inclusive.has_value()) return *ti->restrictions.min_inclusive;
            return "1";
        }
        if (base == "negativeInteger" || base == "nonPositiveInteger") return "-1";
        if (base == "double" || base == "float" || base == "decimal") {
            if (ti && ti->restrictions.min_inclusive.has_value()) return *ti->restrictions.min_inclusive;
            return "0.0";
        }
        if (base == "date") return "2026-01-01";
        if (base == "dateTime") return "2026-01-01T00:00:00Z";
        if (base == "time") return "00:00:00";
        if (base == "duration") return "P1D";
        if (base == "gYear") return "2026";
        if (base == "gYearMonth") return "2026-01";
        if (base == "anyURI") return "http://example.com";
        if (base == "hexBinary") return "00";
        if (base == "base64Binary") return "AA==";
        if (base == "ID") return "ID_" + std::to_string(++sample_counter_);
        if (base == "NCName" || base == "Name" || base == "NMTOKEN" || base == "QName") return "Name";

        std::string text = "String";
        if (ti && ti->restrictions.min_length.has_value() &&
            static_cast<int>(text.size()) < *ti->restrictions.min_length) {
            text.append(static_cast<std::size_t>(*ti->restrictions.min_length - static_cast<int>(text.size())), 'a');
        }
        if (ti && ti->restrictions.max_length.has_value() && *ti->restrictions.max_length >= 0 &&
            static_cast<int>(text.size()) > *ti->restrictions.max_length) {
            text.resize(static_cast<std::size_t>(*ti->restrictions.max_length));
        }
        return text;
    }

    auto ComputeRepeatCount(int min_occurs, int max_occurs) const -> int {
        if (min_occurs == 0 && !opts_.generate_optional_elements) return 0;
        if (max_occurs == kUnbounded) return std::max(min_occurs, opts_.repeat_count);
        if (max_occurs > 1) return std::min(max_occurs, std::max(min_occurs, opts_.repeat_count));
        return std::max(1, min_occurs);
    }

    auto ResolveCompositor(const ElementInfo& elem,
                           const std::string& effective_type,
                           pugi::xml_node inline_node,
                           std::size_t inline_file_idx) const -> std::optional<DomCompositorNode> {
        if (auto dom = dom_index_.BuildCompositorFor(elem.name, effective_type, inline_node, inline_file_idx,
                                                     default_prefix_, schema_service_, schema_id_);
            dom && !dom->children.empty()) {
            return dom;
        }
        std::optional<ContentModelInfo> cm;
        if (!effective_type.empty()) cm = schema_service_->GetContentModelByType(schema_id_, effective_type);
        if (!cm) cm = schema_service_->GetContentModel(schema_id_, elem.name);
        if (cm && !cm->elements.empty()) return BuildFallbackCompositor(*cm);
        return std::nullopt;
    }

    auto EstimateItemCost(const DomChildItem& item, int depth) const -> int {
        if (depth > 6) return 1;
        if (!item.is_compositor) {
            if (item.element.min_occurs == 0 && !opts_.generate_optional_elements) return 0;
            int cost = std::max(1, item.element.min_occurs);
            if (auto sub = ResolveCompositor(item.element, item.element.type_name, item.inline_xml_node,
                                             item.inline_file_idx)) {
                cost += EstimateCompositorCost(*sub, depth + 1);
            }
            return cost;
        }
        return EstimateCompositorCost(item.compositor, depth + 1);
    }

    auto EstimateCompositorCost(const DomCompositorNode& comp, int depth) const -> int {
        if (comp.min_occurs == 0 && !opts_.generate_optional_elements) return 0;
        if (comp.kind == "choice") {
            int best = 1000000;
            for (const auto& ch : comp.children) {
                best = std::min(best, EstimateItemCost(ch, depth + 1));
            }
            return best == 1000000 ? 0 : best;
        }
        int total = 0;
        for (const auto& ch : comp.children) total += EstimateItemCost(ch, depth + 1);
        return total;
    }

    void EmitCompositor(const DomCompositorNode& comp,
                        int depth,
                        std::ostringstream& out,
                        std::unordered_set<std::string>& active_types) {
        int reps = ComputeRepeatCount(comp.min_occurs, comp.max_occurs);
        if (reps <= 0 || comp.children.empty()) return;

        for (int r = 0; r < reps; ++r) {
            if (comp.kind == "choice") {
                if (opts_.choice_strategy == "all") {
                    for (const auto& ch : comp.children) EmitChildItem(ch, depth, out, active_types);
                } else if (opts_.choice_strategy == "smallest") {
                    std::size_t best_idx = 0;
                    int best_cost = EstimateItemCost(comp.children[0], 0);
                    for (std::size_t i = 1; i < comp.children.size(); ++i) {
                        int c = EstimateItemCost(comp.children[i], 0);
                        if (c < best_cost) {
                            best_cost = c;
                            best_idx = i;
                        }
                    }
                    EmitChildItem(comp.children[best_idx], depth, out, active_types);
                } else {
                    EmitChildItem(comp.children[0], depth, out, active_types);
                }
            } else {
                for (const auto& ch : comp.children) EmitChildItem(ch, depth, out, active_types);
            }
        }
    }

    void EmitChildItem(const DomChildItem& item,
                       int depth,
                       std::ostringstream& out,
                       std::unordered_set<std::string>& active_types) {
        if (item.is_compositor) {
            EmitCompositor(item.compositor, depth, out, active_types);
            return;
        }
        if (item.element.is_wildcard || item.element.name.empty()) return;
        int reps = ComputeRepeatCount(item.element.min_occurs, item.element.max_occurs);
        for (int r = 0; r < reps; ++r) {
            EmitElement(item.element, item.inline_xml_node, item.inline_file_idx, depth, false, out, active_types);
        }
    }

    auto ResolveSchemaLocationHint() const -> std::string {
        if (!opts_.schema_location.empty()) return opts_.schema_location;
        if (loaded_files_.empty()) return schema_id_;
        if (opts_.schema_path_mode == "absolute") return loaded_files_[0];
        return Basename(loaded_files_[0]);
    }

    void EmitElement(const ElementInfo& elem,
                     pugi::xml_node inline_node,
                     std::size_t inline_file_idx,
                     int depth,
                     bool is_root,
                     std::ostringstream& out,
                     std::unordered_set<std::string>& active_types) {
        const std::string indent(static_cast<std::size_t>(depth) * 2, ' ');

        std::string effective_type = elem.type_name;
        std::string xsi_type_attr;
        if (opts_.use_non_abstract_xsi_type && !effective_type.empty() && dom_index_.IsAbstractType(effective_type)) {
            std::string concrete = dom_index_.FindNonAbstractSubtype(effective_type);
            if (!concrete.empty()) {
                effective_type = concrete;
                xsi_type_attr = concrete;
                used_xsi_ = true;
            }
        }

        // Resolve content BEFORE emitting the root opening tag so nested xsi:type / xsi:nil
        // accurately trigger `xmlns:xsi` on the root element even when assign_schema is false.
        bool treat_nillable_empty = !is_root && elem.nillable && opts_.nillable_as_optional &&
                                    !opts_.generate_optional_elements;
        if (treat_nillable_empty) {
            used_xsi_ = true;
        }

        std::string child_xml;
        std::string leaf_text;
        bool has_complex_body = false;
        if (!treat_nillable_empty) {
            bool can_descend = depth < opts_.max_nesting_depth &&
                               (effective_type.empty() || !active_types.contains(effective_type));
            auto comp =
                can_descend ? ResolveCompositor(elem, effective_type, inline_node, inline_file_idx) : std::nullopt;
            if (comp.has_value() && !comp->children.empty()) {
                has_complex_body = true;
                bool inserted = !effective_type.empty() && active_types.insert(effective_type).second;
                std::ostringstream child_buf;
                EmitCompositor(*comp, depth + 1, child_buf, active_types);
                if (inserted) active_types.erase(effective_type);
                child_xml = child_buf.str();
            } else {
                leaf_text = GenerateSampleValue(effective_type, elem.fixed_value, elem.default_value,
                                                opts_.fill_elements_with_data);
            }
        }

        // Collect attributes
        std::vector<std::pair<std::string, std::string>> attrs;
        if (is_root) {
            if (!target_ns_.empty()) {
                attrs.emplace_back("xmlns", target_ns_);
            }
            if (opts_.assign_schema || used_xsi_) {
                attrs.emplace_back("xmlns:xsi", "http://www.w3.org/2001/XMLSchema-instance");
            }
            if (opts_.assign_schema) {
                std::string hint = ResolveSchemaLocationHint();
                if (!hint.empty()) {
                    if (!target_ns_.empty()) {
                        attrs.emplace_back("xsi:schemaLocation", target_ns_ + " " + hint);
                    } else {
                        attrs.emplace_back("xsi:noNamespaceSchemaLocation", hint);
                    }
                }
            }
        }
        if (!xsi_type_attr.empty()) {
            attrs.emplace_back("xsi:type", xsi_type_attr);
        }

        auto schema_attrs = !effective_type.empty()
                                ? schema_service_->GetAllowedAttributesByType(schema_id_, effective_type)
                                : schema_service_->GetAllowedAttributes(schema_id_, elem.name);
        if (schema_attrs.empty() && !effective_type.empty()) {
            schema_attrs = schema_service_->GetAllowedAttributes(schema_id_, elem.name);
        }
        std::vector<AttributeInfo> sorted_attrs;
        sorted_attrs.reserve(schema_attrs.size());
        for (const auto& [_, a] : schema_attrs) {
            if (!a.is_wildcard && a.use != "prohibited") sorted_attrs.push_back(a);
        }
        std::sort(sorted_attrs.begin(), sorted_attrs.end(), [](const AttributeInfo& a, const AttributeInfo& b) {
            if (a.required != b.required) return a.required > b.required;
            return a.name < b.name;
        });
        for (const auto& a : sorted_attrs) {
            bool is_req = a.required || a.use == "required";
            if (!is_req && !opts_.generate_optional_attributes) continue;
            std::string aval =
                GenerateSampleValue(a.type_name, a.fixed_value, a.default_value, opts_.fill_attributes_with_data);
            attrs.emplace_back(a.name, std::move(aval));
        }

        if (treat_nillable_empty) {
            attrs.emplace_back("xsi:nil", "true");
        }

        out << indent << "<" << elem.name;
        for (const auto& [k, v] : attrs) {
            out << " " << k << "=\"" << EscapeXml(v, true) << "\"";
        }

        if (treat_nillable_empty) {
            out << "/>\n";
            return;
        }
        if (has_complex_body) {
            if (child_xml.empty()) {
                out << "/>\n";
            } else {
                out << ">\n" << child_xml << indent << "</" << elem.name << ">\n";
            }
            return;
        }
        if (leaf_text.empty()) {
            out << "/>\n";
        } else {
            out << ">" << EscapeXml(leaf_text, false) << "</" << elem.name << ">\n";
        }
    }
};

}  // namespace xve::detail
