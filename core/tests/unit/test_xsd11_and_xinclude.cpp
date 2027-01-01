#include "../../src/services/xinclude_resolver.h"
#include "xmlvisualeditor/schema/schema_parser.h"
#include "xmlvisualeditor/schema/schema_validator.h"
#include "xmlvisualeditor/services/schema_service_impl.h"

#include <catch2/catch_test_macros.hpp>

#include <algorithm>
#include <filesystem>
#include <fstream>

namespace fs = std::filesystem;

namespace {

void WriteFile(const fs::path& p, std::string_view content) {
    fs::create_directories(p.parent_path());
    std::ofstream ofs(p, std::ios::binary);
    ofs << content;
}

}  // namespace

TEST_CASE("XSD 1.1: unbounded xs:all, openContent, assertions, alternatives, and conversion hints", "[xsd11]") {
    const char* xsd = R"(<?xml version="1.0" encoding="UTF-8"?>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"
           xmlns:vc="http://www.w3.org/2007/XMLSchema-versioning"
           vc:minVersion="1.1">
  <xs:simpleType name="PositiveEven">
    <xs:restriction base="xs:integer">
      <xs:assertion test="$value mod 2 eq 0">
        <xs:annotation><xs:documentation>Must be even</xs:documentation></xs:annotation>
      </xs:assertion>
    </xs:restriction>
  </xs:simpleType>

  <xs:complexType name="GridSpec">
    <xs:openContent mode="interleave">
      <xs:any processContents="lax"/>
    </xs:openContent>
    <xs:all>
      <xs:element name="tag" type="xs:string" minOccurs="0" maxOccurs="unbounded"/>
      <xs:element name="rows" type="xs:integer"/>
      <xs:element name="columns" type="PositiveEven"/>
    </xs:all>
    <xs:assert test="rows * columns le 10000">
      <xs:annotation><xs:documentation>Max 10,000 cells</xs:documentation></xs:annotation>
    </xs:assert>
  </xs:complexType>

  <xs:element name="grid" type="GridSpec">
    <xs:alternative test="@kind = 'sparse'" type="GridSpec"/>
  </xs:element>
</xs:schema>)";

    auto parsed = xve::SchemaParser::ParseString(xsd);
    REQUIRE(parsed.has_value());
    CHECK(parsed->IsXsd11());

    // Unbounded xs:all preserves kUnbounded
    auto cm = parsed->GetContentModel("grid");
    REQUIRE(cm.has_value());
    CHECK(cm->model_type == "all");
    CHECK(cm->allows_open_content);
    CHECK(cm->open_content_mode == "interleave");
    bool found_unbounded = false;
    for (const auto& el : cm->elements) {
        if (el.name == "tag") {
            found_unbounded = (el.max_occurs == xve::kUnbounded);
        }
    }
    CHECK(found_unbounded);

    // Assertions, target element discovery, and alternatives extracted
    auto asserts = parsed->GetAllTypeAssertions();
    CHECK(asserts.size() == 2);
    auto grid_targets = parsed->GetElementsUsingType("GridSpec");
    CHECK(std::find(grid_targets.begin(), grid_targets.end(), "grid") != grid_targets.end());
    auto even_targets = parsed->GetElementsUsingType("PositiveEven");
    CHECK(std::find(even_targets.begin(), even_targets.end(), "columns") != even_targets.end());
    auto alts = parsed->GetAllElementAlternatives();
    REQUIRE(alts.size() == 1);
    CHECK(alts[0].first == "grid");
    CHECK(alts[0].second[0].type_name == "GridSpec");

    // Non-root local child element referencing a named complexType is discovered
    const char* nested_xsd = R"(<?xml version="1.0" encoding="UTF-8"?>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"
           xmlns:vc="http://www.w3.org/2007/XMLSchema-versioning"
           vc:minVersion="1.1">
  <xs:complexType name="GridDefType">
    <xs:sequence>
      <xs:element name="rows" type="xs:integer"/>
    </xs:sequence>
    <xs:assert test="rows gt 0"/>
  </xs:complexType>
  <xs:element name="grids">
    <xs:complexType>
      <xs:sequence>
        <xs:element name="regular" type="GridDefType" maxOccurs="unbounded"/>
      </xs:sequence>
    </xs:complexType>
  </xs:element>
</xs:schema>)";
    auto nested_parsed = xve::SchemaParser::ParseString(nested_xsd);
    REQUIRE(nested_parsed.has_value());
    auto regular_targets = nested_parsed->GetElementsUsingType("GridDefType");
    REQUIRE(regular_targets.size() == 1);
    CHECK(regular_targets[0] == "regular");

    // Conversion hints report repeatable (GridSpec, tag) and primitive integer types
    auto hints = parsed->GetConversionHints();
    bool has_rep_tag = false;
    for (const auto& [p, c] : hints.repeatable_elements) {
        if (c == "tag") {
            has_rep_tag = true;
        }
    }
    CHECK(has_rep_tag);
    CHECK(hints.element_types["rows"] == "integer");
    CHECK(hints.element_types["columns"] == "integer");

    // Validator accepts unordered xs:all, repeated tag, and openContent extension element
    xve::SchemaServiceImpl svc;
    REQUIRE(svc.LoadSchemaFromString("s11", xsd));
    const char* valid_xml = R"(<grid><columns>10</columns><extraMeta>ok</extraMeta><tag>a</tag><rows>5</rows><tag>b</tag></grid>)";
    auto diags = xve::SchemaValidator::Validate(valid_xml, svc, "s11");
    CHECK(diags.empty());
}

TEST_CASE("XSD 1.1: xs:openContent suffix rejects unknown element before declared child", "[xsd11]") {
    const char* xsd = R"(<?xml version="1.0" encoding="UTF-8"?>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
  <xs:element name="item">
    <xs:complexType>
      <xs:openContent mode="suffix"><xs:any processContents="skip"/></xs:openContent>
      <xs:sequence>
        <xs:element name="name" type="xs:string"/>
      </xs:sequence>
    </xs:complexType>
  </xs:element>
</xs:schema>)";
    xve::SchemaServiceImpl svc;
    REQUIRE(svc.LoadSchemaFromString("sfx", xsd));
    CHECK(xve::SchemaValidator::Validate("<item><name>ok</name><custom>tail</custom></item>", svc, "sfx").empty());
    CHECK(!xve::SchemaValidator::Validate("<item><custom>bad</custom><name>ok</name></item>", svc, "sfx").empty());
}

TEST_CASE("XSD 1.1: xs:override replaces base type declaration", "[xsd11]") {
    auto tmp = fs::temp_directory_path() / "xve_xsd11_override_test";
    fs::remove_all(tmp);
    WriteFile(tmp / "base.xsd", R"(<?xml version="1.0"?>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
  <xs:element name="root"><xs:complexType><xs:sequence><xs:element name="old" type="xs:string"/></xs:sequence></xs:complexType></xs:element>
</xs:schema>)");
    WriteFile(tmp / "child.xsd", R"(<?xml version="1.0"?>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
  <xs:override schemaLocation="base.xsd">
    <xs:element name="root"><xs:complexType><xs:sequence><xs:element name="updated" type="xs:string"/></xs:sequence></xs:complexType></xs:element>
  </xs:override>
</xs:schema>)");

    auto parsed = xve::SchemaParser::ParseFile(tmp / "child.xsd");
    REQUIRE(parsed.has_value());
    CHECK(parsed->IsXsd11());
    auto children = parsed->GetAllowedChildren("root");
    REQUIRE(children.size() == 1);
    CHECK(children[0] == "updated");
    fs::remove_all(tmp);
}

TEST_CASE("XInclude 1.0: XML/text includes, xpointer, fallback, cycles, and remote rejection", "[xinclude]") {
    auto tmp = fs::temp_directory_path() / "xve_xinclude_test";
    fs::remove_all(tmp);

    WriteFile(tmp / "part.xml", "<section><alpha>1</alpha><beta>2</beta></section>");
    WriteFile(tmp / "notes.txt", "plain text line");
    WriteFile(tmp / "cycle_a.xml", R"(<a xmlns:xi="http://www.w3.org/2001/XInclude"><xi:include href="cycle_b.xml"/></a>)");
    WriteFile(tmp / "cycle_b.xml", R"(<b xmlns:xi="http://www.w3.org/2001/XInclude"><xi:include href="cycle_a.xml"/></b>)");

    const char* main_xml = R"xml(<?xml version="1.0"?>
<doc xmlns:xi="http://www.w3.org/2001/XInclude">
  <xi:include href="part.xml"/>
  <xi:include href="part.xml" xpointer="xpointer(//beta)"/>
  <note><xi:include href="notes.txt" parse="text"/></note>
  <xi:include href="missing.xml"><xi:fallback><defaultItem>fallback</defaultItem></xi:fallback></xi:include>
</doc>)xml";

    auto res = xve::ResolveXInclude(main_xml, tmp);
    CHECK(res.success);
    CHECK(res.had_includes);
    CHECK(res.diagnostics.empty());
    CHECK(res.resolved_xml.find("<alpha>1</alpha>") != std::string::npos);
    CHECK(res.resolved_xml.find("plain text line") != std::string::npos);
    CHECK(res.resolved_xml.find("<defaultItem>fallback</defaultItem>") != std::string::npos);
    CHECK(res.included_files.size() == 2);

    // Cycle detection
    auto cyc = xve::ResolveXInclude(
        R"(<root xmlns:xi="http://www.w3.org/2001/XInclude"><xi:include href="cycle_a.xml"/></root>)", tmp);
    CHECK(!cyc.success);
    CHECK(!cyc.diagnostics.empty());

    // Remote URL blocked
    auto rem = xve::ResolveXInclude(
        R"(<root xmlns:xi="http://www.w3.org/2001/XInclude"><xi:include href="https://example.com/a.xml"/></root>)", tmp);
    CHECK(!rem.success);
    CHECK(!rem.diagnostics.empty());

    fs::remove_all(tmp);
}
