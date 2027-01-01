#include "schema_xsd11.h"

namespace xve {

auto MakeXsdPrefixedTag(std::string_view prefix, std::string_view local_name) -> std::string {
    if (prefix.empty()) {
        return std::string(local_name);
    }
    std::string result;
    result.reserve(prefix.size() + 1 + local_name.size());
    result += prefix;
    result += ':';
    result += local_name;
    return result;
}

auto StripQNamePrefix(std::string_view qname) -> std::string {
    auto colon = qname.find(':');
    if (colon != std::string_view::npos) {
        return std::string(qname.substr(colon + 1));
    }
    return std::string(qname);
}

auto ExtractXsd11Assertions(
    pugi::xml_node container_node,
    std::string_view xsd_prefix,
    std::string_view tag_local_name,
    const std::function<std::pair<std::string, int>(pugi::xml_node)>& loc_fn,
    const std::function<std::string(pugi::xml_node)>& doc_fn) -> std::vector<SchemaAssertion> {
    std::vector<SchemaAssertion> out;
    const std::string tag = MakeXsdPrefixedTag(xsd_prefix, tag_local_name);
    for (auto child : container_node.children(tag.c_str())) {
        std::string test = child.attribute("test").as_string();
        if (test.empty()) {
            continue;
        }
        SchemaAssertion item;
        item.test = std::move(test);
        item.xpath_default_namespace = child.attribute("xpathDefaultNamespace").as_string();
        item.documentation = doc_fn ? doc_fn(child) : std::string{};
        if (loc_fn) {
            std::tie(item.source_file, item.source_line) = loc_fn(child);
        }
        out.push_back(std::move(item));
    }
    return out;
}

auto ExtractXsd11Alternatives(pugi::xml_node elem_node, std::string_view xsd_prefix) -> std::vector<TypeAlternative> {
    std::vector<TypeAlternative> out;
    const std::string tag = MakeXsdPrefixedTag(xsd_prefix, "alternative");
    for (auto child : elem_node.children(tag.c_str())) {
        std::string type_name = StripQNamePrefix(child.attribute("type").as_string());
        if (type_name.empty()) {
            continue;
        }
        TypeAlternative alt;
        alt.test = child.attribute("test").as_string();
        alt.type_name = std::move(type_name);
        alt.xpath_default_namespace = child.attribute("xpathDefaultNamespace").as_string();
        out.push_back(std::move(alt));
    }
    return out;
}

auto ExtractOpenContentMode(pugi::xml_node container_node, std::string_view xsd_prefix) -> std::string {
    const std::string tag = MakeXsdPrefixedTag(xsd_prefix, "openContent");
    auto oc = container_node.child(tag.c_str());
    if (!oc) {
        return {};
    }
    std::string mode = oc.attribute("mode").as_string();
    if (mode.empty()) {
        return "interleave";
    }
    return mode;
}

auto DetectSchemaDefaultOpenContent(pugi::xml_node schema_node, std::string_view xsd_prefix) -> std::string {
    const std::string tag = MakeXsdPrefixedTag(xsd_prefix, "defaultOpenContent");
    auto doc_oc = schema_node.child(tag.c_str());
    if (!doc_oc) {
        return {};
    }
    std::string mode = doc_oc.attribute("mode").as_string();
    if (mode.empty()) {
        return "interleave";
    }
    return mode;
}

namespace {

bool SubtreeContainsXsd11(pugi::xml_node node,
                          const std::string& t_assert,
                          const std::string& t_assertion,
                          const std::string& t_open,
                          const std::string& t_default_open,
                          const std::string& t_override,
                          const std::string& t_alt) {
    for (auto child : node.children()) {
        if (child.type() != pugi::node_element) {
            continue;
        }
        std::string_view name = child.name();
        if (name == t_assert || name == t_assertion || name == t_open || name == t_default_open ||
            name == t_override || name == t_alt) {
            return true;
        }
        if (SubtreeContainsXsd11(child, t_assert, t_assertion, t_open, t_default_open, t_override, t_alt)) {
            return true;
        }
    }
    return false;
}

}  // namespace

auto DetectXsd11Root(pugi::xml_node schema_node, std::string_view xsd_prefix) -> bool {
    for (auto attr : schema_node.attributes()) {
        std::string_view name = attr.name();
        if (name == "vc:minVersion" || name.ends_with(":minVersion")) {
            std::string_view val = attr.value();
            if (val == "1.1" || val.starts_with("1.1")) {
                return true;
            }
        }
    }
    return SubtreeContainsXsd11(
        schema_node,
        MakeXsdPrefixedTag(xsd_prefix, "assert"),
        MakeXsdPrefixedTag(xsd_prefix, "assertion"),
        MakeXsdPrefixedTag(xsd_prefix, "openContent"),
        MakeXsdPrefixedTag(xsd_prefix, "defaultOpenContent"),
        MakeXsdPrefixedTag(xsd_prefix, "override"),
        MakeXsdPrefixedTag(xsd_prefix, "alternative"));
}

}  // namespace xve
