#include "xmlvisualeditor/schema/schema_parser.h"
#include "schema_xsd11.h"

#include <algorithm>
#include <charconv>
#include <fstream>
#include <iterator>

namespace xve {

namespace {

/// Parse an xs:minOccurs / xs:maxOccurs attribute value.
int ParseOccurs(pugi::xml_attribute attr, int default_val) {
    if (!attr)
        return default_val;
    std::string_view value = attr.as_string();
    if (value.empty())
        return default_val;
    if (value == "unbounded")
        return kUnbounded;
    int result = default_val;
    std::from_chars(value.data(), value.data() + value.size(), result);
    return result;
}

auto ComputeLineStarts(const std::string& text) -> std::vector<size_t> {
    std::vector<size_t> starts;
    starts.push_back(0);
    for (size_t i = 0; i < text.size(); ++i) {
        if (text[i] == '\n') {
            starts.push_back(i + 1);
        }
    }
    return starts;
}

auto FindTargetNamespacePrefix(pugi::xml_node schema_node, std::string_view target_ns) -> std::string {
    if (target_ns.empty())
        return {};
    for (auto attr : schema_node.attributes()) {
        std::string_view attr_name = attr.name();
        if (attr_name.starts_with("xmlns:") && std::string_view(attr.value()) == target_ns) {
            return std::string(attr_name.substr(6));
        }
    }
    return {};
}

auto MakePrefixedName(std::string_view prefix, std::string_view local) -> std::string {
    if (prefix.empty())
        return std::string(local);
    std::string result;
    result.reserve(prefix.size() + 1 + local.size());
    result += prefix;
    result += ':';
    result += local;
    return result;
}

auto ReadFileBytes(const std::filesystem::path& path) -> std::optional<std::string> {
    std::ifstream ifs(path, std::ios::binary);
    if (!ifs)
        return std::nullopt;
    return std::string((std::istreambuf_iterator<char>(ifs)), std::istreambuf_iterator<char>());
}

}  // namespace

// ============================================================================
// Utilities
// ============================================================================

auto SchemaParser::FindXsdPrefix(pugi::xml_node schema_node) -> std::string {
    for (auto attr : schema_node.attributes()) {
        std::string_view attr_name = attr.name();
        if (attr_name.starts_with("xmlns:") && std::string_view(attr.value()) == "http://www.w3.org/2001/XMLSchema") {
            return std::string(attr_name.substr(6));
        }
        // Default namespace is XSD namespace (no prefix)
        if (attr_name == "xmlns" && std::string_view(attr.value()) == "http://www.w3.org/2001/XMLSchema") {
            return {};
        }
    }
    return "xs";
}

auto SchemaParser::XsdName(std::string_view local_name) const -> std::string {
    return MakePrefixedName(xsd_prefix_, local_name);
}

auto SchemaParser::XsdNameFor(pugi::xml_node node, std::string_view local_name) const -> std::string {
    auto root = node.root();
    if (auto it = doc_lookup_.find(root.internal_object()); it != doc_lookup_.end()) {
        return MakePrefixedName(it->second->xsd_prefix, local_name);
    }
    return MakePrefixedName(xsd_prefix_, local_name);
}

auto SchemaParser::ResolveSourceLocation(pugi::xml_node node) const -> std::pair<std::string, int> {
    auto root = node.root();
    auto it = doc_lookup_.find(root.internal_object());
    if (it == doc_lookup_.end())
        return {{}, 0};
    const auto* loaded = it->second;
    ptrdiff_t offset = node.offset_debug();
    if (offset < 0 || loaded->line_starts.empty())
        return {loaded->file_path, 0};
    auto pos = std::upper_bound(loaded->line_starts.begin(), loaded->line_starts.end(), static_cast<size_t>(offset));
    int line = static_cast<int>(std::distance(loaded->line_starts.begin(), pos));
    return {loaded->file_path, std::max(1, line)};
}

void SchemaParser::RegisterLoadedDoc(std::unique_ptr<LoadedSchemaDoc> loaded) {
    auto shared = std::shared_ptr<LoadedSchemaDoc>(std::move(loaded));
    const void* key = shared->doc->internal_object();
    const LoadedSchemaDoc* raw = shared.get();
    loaded_docs_.push_back(std::move(shared));
    doc_lookup_[key] = raw;
}

auto SchemaParser::StripPrefix(std::string_view qualified_name) const -> std::string {
    if (qualified_name.empty())
        return {};
    auto colon = qualified_name.find(':');
    if (colon != std::string_view::npos) {
        return std::string(qualified_name.substr(colon + 1));
    }
    return std::string(qualified_name);
}

auto SchemaParser::ExtractDocumentation(pugi::xml_node node) const -> std::string {
    auto annotation = node.child(XsdNameFor(node, "annotation").c_str());
    if (!annotation)
        return {};
    auto documentation = annotation.child(XsdNameFor(node, "documentation").c_str());
    if (!documentation)
        return {};
    return documentation.text().as_string();
}

auto SchemaParser::ExtractAppinfo(pugi::xml_node node) const -> std::string {
    auto annotation = node.child(XsdNameFor(node, "annotation").c_str());
    if (!annotation)
        return {};
    auto appinfo = annotation.child(XsdNameFor(node, "appinfo").c_str());
    if (!appinfo)
        return {};
    return appinfo.text().as_string();
}

// ============================================================================
// Static factory methods
// ============================================================================

auto SchemaParser::ParseString(std::string_view xsd_content) -> std::expected<SchemaParser, std::string> {
    SchemaParser parser;
    auto loaded = std::make_unique<LoadedSchemaDoc>();
    loaded->content.assign(xsd_content);
    loaded->line_starts = ComputeLineStarts(loaded->content);
    loaded->doc = std::make_unique<pugi::xml_document>();
    auto result =
        loaded->doc->load_buffer(loaded->content.data(), loaded->content.size(), pugi::parse_default | pugi::parse_comments);
    if (!result) {
        return std::unexpected(std::string("Failed to parse XSD: ") + result.description());
    }
    auto schema_node = loaded->doc->document_element();
    if (!schema_node) {
        return std::unexpected(std::string("XSD document has no root element"));
    }
    loaded->xsd_prefix = FindXsdPrefix(schema_node);
    parser.xsd_prefix_ = loaded->xsd_prefix;
    parser.target_namespace_ = schema_node.attribute("targetNamespace").as_string();
    parser.default_prefix_ = FindTargetNamespacePrefix(schema_node, parser.target_namespace_);
    parser.is_xsd11_ = DetectXsd11Root(schema_node, parser.xsd_prefix_);
    parser.default_open_content_mode_ = DetectSchemaDefaultOpenContent(schema_node, parser.xsd_prefix_);
    parser.RegisterLoadedDoc(std::move(loaded));
    parser.ParseSchema(schema_node);
    return parser;
}

auto SchemaParser::ParseFile(const std::filesystem::path& path) -> std::expected<SchemaParser, std::string> {
    SchemaParser parser;
    auto content = ReadFileBytes(path);
    if (!content.has_value()) {
        return std::unexpected(std::string("Failed to load XSD file '") + path.string() + "': file not found");
    }
    auto loaded = std::make_unique<LoadedSchemaDoc>();
    loaded->file_path = path.string();
    loaded->content = std::move(*content);
    loaded->line_starts = ComputeLineStarts(loaded->content);
    loaded->doc = std::make_unique<pugi::xml_document>();
    auto result =
        loaded->doc->load_buffer(loaded->content.data(), loaded->content.size(), pugi::parse_default | pugi::parse_comments);
    if (!result) {
        return std::unexpected(std::string("Failed to load XSD file '") + path.string() + "': " + result.description());
    }
    auto schema_node = loaded->doc->document_element();
    if (!schema_node) {
        return std::unexpected(std::string("XSD document has no root element"));
    }
    loaded->xsd_prefix = FindXsdPrefix(schema_node);
    parser.xsd_prefix_ = loaded->xsd_prefix;
    parser.target_namespace_ = schema_node.attribute("targetNamespace").as_string();
    parser.default_prefix_ = FindTargetNamespacePrefix(schema_node, parser.target_namespace_);
    parser.is_xsd11_ = DetectXsd11Root(schema_node, parser.xsd_prefix_);
    parser.default_open_content_mode_ = DetectSchemaDefaultOpenContent(schema_node, parser.xsd_prefix_);
    parser.base_dir_ = path.parent_path();
    parser.RegisterLoadedDoc(std::move(loaded));
    parser.ParseSchema(schema_node);
    return parser;
}

// ============================================================================
// Schema traversal (recursive xs:include & xs:import with cycle protection)
// ============================================================================

void SchemaParser::IndexSchemaFileRecursive(pugi::xml_node schema_node,
                                            const std::filesystem::path& current_dir,
                                            const std::string& xsd_prefix,
                                            std::unordered_set<std::string>& visited_files) {
    // Stage 1: Recursively load xs:include, xs:import, and XSD 1.1 xs:override schemas first.
    if (!current_dir.empty()) {
        const std::string include_tag = MakePrefixedName(xsd_prefix, "include");
        const std::string import_tag = MakePrefixedName(xsd_prefix, "import");
        const std::string override_tag = MakePrefixedName(xsd_prefix, "override");
        for (auto child : schema_node.children()) {
            std::string_view child_name = child.name();
            if (child_name != include_tag && child_name != import_tag && child_name != override_tag)
                continue;
            if (child_name == override_tag) is_xsd11_ = true;
            std::string schema_location = child.attribute("schemaLocation").as_string();
            if (schema_location.empty() || schema_location.starts_with("http://") ||
                schema_location.starts_with("https://")) {
                continue;
            }
            auto include_path = (current_dir / schema_location).lexically_normal();
            std::error_code ec;
            auto canonical = std::filesystem::weakly_canonical(include_path, ec);
            std::string visit_key = ec ? include_path.string() : canonical.string();
            if (visited_files.contains(visit_key))
                continue;
            visited_files.insert(visit_key);

            auto bytes = ReadFileBytes(include_path);
            if (!bytes.has_value())
                continue;
            auto inc_loaded = std::make_unique<LoadedSchemaDoc>();
            inc_loaded->file_path = include_path.string();
            inc_loaded->content = std::move(*bytes);
            inc_loaded->line_starts = ComputeLineStarts(inc_loaded->content);
            inc_loaded->doc = std::make_unique<pugi::xml_document>();
            if (!inc_loaded->doc->load_buffer(inc_loaded->content.data(), inc_loaded->content.size(),
                                              pugi::parse_default | pugi::parse_comments))
                continue;
            auto inc_schema = inc_loaded->doc->document_element();
            if (!inc_schema)
                continue;
            inc_loaded->xsd_prefix = FindXsdPrefix(inc_schema);
            std::string inc_prefix = inc_loaded->xsd_prefix;
            RegisterLoadedDoc(std::move(inc_loaded));
            IndexSchemaFileRecursive(inc_schema, include_path.parent_path(), inc_prefix, visited_files);
        }
    }

    // Stage 2: Index global symbols (plus XSD 1.1 xs:override child declarations).
    const std::string ct_tag = MakePrefixedName(xsd_prefix, "complexType");
    const std::string st_tag = MakePrefixedName(xsd_prefix, "simpleType");
    const std::string el_tag = MakePrefixedName(xsd_prefix, "element");
    const std::string grp_tag = MakePrefixedName(xsd_prefix, "group");
    const std::string agrp_tag = MakePrefixedName(xsd_prefix, "attributeGroup");
    const std::string ovr_tag = MakePrefixedName(xsd_prefix, "override");
    auto index_decl = [&](pugi::xml_node node) {
        std::string name = node.attribute("name").as_string();
        if (name.empty()) return;
        std::string_view n = node.name();
        if (n == ct_tag) {
            if (!type_nodes_.contains(name)) global_complex_types_.push_back(name);
            type_nodes_[name] = node;
        } else if (n == st_tag) {
            if (!type_nodes_.contains(name)) global_simple_types_.push_back(name);
            type_nodes_[name] = node;
        } else if (n == el_tag) {
            if (!element_nodes_.contains(name)) root_elements_.push_back(name);
            element_nodes_[name] = node;
        } else if (n == grp_tag) {
            group_nodes_[name] = node;
        } else if (n == agrp_tag) {
            attribute_group_nodes_[name] = node;
        }
    };
    for (auto child : schema_node.children()) {
        if (std::string_view(child.name()) == ovr_tag) {
            for (auto ovr_child : child.children()) index_decl(ovr_child);
        } else {
            index_decl(child);
        }
    }
}

void SchemaParser::ParseSchema(pugi::xml_node schema_node) {
    std::unordered_set<std::string> visited;
    if (!loaded_docs_.empty() && !loaded_docs_[0]->file_path.empty()) {
        std::error_code ec;
        auto canonical = std::filesystem::weakly_canonical(loaded_docs_[0]->file_path, ec);
        visited.insert(ec ? loaded_docs_[0]->file_path : canonical.string());
    }
    IndexSchemaFileRecursive(schema_node, base_dir_, xsd_prefix_, visited);

    // Process all global elements (referenced types are resolved on demand).
    for (const auto& name : root_elements_) {
        EnsureElementProcessed(name);
    }
}

void SchemaParser::EnsureTypeProcessed(const std::string& type_name) {
    if (type_cache_.contains(type_name))
        return;
    auto it = type_nodes_.find(type_name);
    if (it == type_nodes_.end())
        return;
    auto node = it->second;
    if (std::string_view(node.name()) == XsdNameFor(node, "complexType")) {
        ProcessComplexType(node, type_name);
    } else {
        ProcessSimpleType(node, type_name);
    }
}

void SchemaParser::EnsureElementProcessed(const std::string& element_name) {
    if (element_cache_.contains(element_name))
        return;
    auto it = element_nodes_.find(element_name);
    if (it == element_nodes_.end())
        return;
    auto elem = ProcessElement(it->second);
    element_cache_[element_name] = std::move(elem);
}

// ============================================================================
// Element processing
// ============================================================================

auto SchemaParser::ProcessElement(pugi::xml_node elem_node) -> ElementInfo {
    ElementInfo info;
    auto [src_file, src_line] = ResolveSourceLocation(elem_node);
    info.source_file = src_file;
    info.source_line = src_line;

    // Handle ref attribute (e.g. <xs:element ref="otherElement"/>).
    auto ref_attr = elem_node.attribute("ref");
    if (ref_attr) {
        std::string ref_name = StripPrefix(ref_attr.as_string());
        EnsureElementProcessed(ref_name);
        if (auto cache_it = element_cache_.find(ref_name); cache_it != element_cache_.end()) {
            info = cache_it->second;
        } else {
            info.name = ref_name;
        }
        info.min_occurs = ParseOccurs(elem_node.attribute("minOccurs"), info.min_occurs);
        info.max_occurs = ParseOccurs(elem_node.attribute("maxOccurs"), info.max_occurs);
        return info;
    }

    info.name = elem_node.attribute("name").as_string();
    info.min_occurs = ParseOccurs(elem_node.attribute("minOccurs"), 1);
    info.max_occurs = ParseOccurs(elem_node.attribute("maxOccurs"), 1);
    info.nillable = elem_node.attribute("nillable").as_bool(false);
    info.is_abstract = elem_node.attribute("abstract").as_bool(false);
    info.substitution_group = StripPrefix(elem_node.attribute("substitutionGroup").as_string());
    info.default_value = elem_node.attribute("default").as_string();
    info.fixed_value = elem_node.attribute("fixed").as_string();
    info.documentation = ExtractDocumentation(elem_node);
    info.appinfo = ExtractAppinfo(elem_node);
    info.alternatives = ExtractXsd11Alternatives(elem_node, xsd_prefix_);
    if (!info.alternatives.empty()) {
        is_xsd11_ = true;
        for (const auto& alt : info.alternatives) {
            EnsureTypeProcessed(alt.type_name);
        }
    }

    // Resolve referenced type name.
    auto type_attr = elem_node.attribute("type");
    if (type_attr) {
        info.type_name = StripPrefix(type_attr.as_string());
        EnsureTypeProcessed(info.type_name);
    }

    // Inline complex type definition.
    auto inline_ct = elem_node.child(XsdNameFor(elem_node, "complexType").c_str());
    if (inline_ct) {
        ProcessComplexType(inline_ct, info.name);
        if (info.type_name.empty())
            info.type_name = info.name;
    }

    // Inline simple type definition.
    auto inline_st = elem_node.child(XsdNameFor(elem_node, "simpleType").c_str());
    if (inline_st) {
        ProcessSimpleType(inline_st, info.name);
        if (info.type_name.empty())
            info.type_name = info.name;
    }

    // Cache the element info so GetElementInfo() can find child elements.
    if (!info.name.empty() && !element_cache_.contains(info.name)) {
        element_cache_[info.name] = info;
    }

    return info;
}

}  // namespace xve
