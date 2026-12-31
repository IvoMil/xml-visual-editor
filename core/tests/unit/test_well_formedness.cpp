#include "xmlvisualeditor/services/document_service.h"
#include "xmlvisualeditor/services/helper_data_service.h"
#include "xmlvisualeditor/services/schema_service.h"
#include "xmlvisualeditor/services/service_container.h"
#include "xmlvisualeditor/services/validation_service.h"

#include <catch2/catch_test_macros.hpp>

#include <string>

using namespace xve;

namespace {

auto HasDiagContaining(const std::vector<Diagnostic>& diags, const std::string& needle,
                       const std::string& expected_severity = "") -> bool {
    for (const auto& d : diags) {
        if (d.message.find(needle) != std::string::npos &&
            (expected_severity.empty() || d.severity == expected_severity)) {
            return true;
        }
    }
    return false;
}

}  // namespace

TEST_CASE("Strict well-formedness accepts valid XML 1.0 with namespaces and comments", "[validation][wellformed]") {
    ServiceContainer container;
    container.Initialize();
    auto* vs = container.GetValidationService();

    const std::string xml =
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
        "<!-- clean comment -->\n"
        "<root xmlns:ns=\"http://example.com/ns\" ns:id=\"1\">\n"
        "  <ns:child xml:lang=\"en\">hello &amp; world</ns:child>\n"
        "</root>\n";

    auto diags = vs->ValidateWellFormedness(xml);
    REQUIRE(diags.empty());
}

TEST_CASE("Strict well-formedness catches duplicate attributes, invalid comments, and multiple roots",
          "[validation][wellformed]") {
    ServiceContainer container;
    container.Initialize();
    auto* vs = container.GetValidationService();

    SECTION("Duplicate attribute on same element") {
        auto diags = vs->ValidateWellFormedness("<root id=\"1\" id=\"2\"/>");
        REQUIRE(HasDiagContaining(diags, "Duplicate attribute 'id'", "error"));
    }

    SECTION("Comment containing double hyphen") {
        auto diags = vs->ValidateWellFormedness("<root><!-- bad -- comment --></root>");
        REQUIRE(HasDiagContaining(diags, "must not contain '--'", "error"));
    }

    SECTION("Comment ending with trailing hyphen") {
        auto diags = vs->ValidateWellFormedness("<root><!-- trailing ---></root>");
        REQUIRE(HasDiagContaining(diags, "must not end with '-'", "error"));
    }

    SECTION("Misplaced XML declaration") {
        auto diags = vs->ValidateWellFormedness("\n<?xml version=\"1.0\"?><root/>");
        REQUIRE(HasDiagContaining(diags, "must appear at the start", "error"));
    }

    SECTION("Multiple root elements") {
        auto diags = vs->ValidateWellFormedness("<a/><b/>");
        REQUIRE(HasDiagContaining(diags, "Multiple root elements", "error"));
    }

    SECTION("Illegal XML 1.0 control character") {
        std::string xml = "<root>ab";
        xml.push_back('\x07');
        xml += "cd</root>";
        auto diags = vs->ValidateWellFormedness(xml);
        REQUIRE(HasDiagContaining(diags, "Illegal XML 1.0 control character (0x07)", "error"));
    }

    SECTION("Undeclared namespace prefix produces warning") {
        auto diags = vs->ValidateWellFormedness("<root><foo:bar/></root>");
        REQUIRE(HasDiagContaining(diags, "Undeclared namespace prefix 'foo'", "warning"));
    }
}

TEST_CASE("Sequence auto-reorder reorders out-of-order children and preserves comments", "[helper][reorder]") {
    ServiceContainer container;
    container.Initialize();
    auto* ds = container.GetDocumentService();
    auto* ss = container.GetSchemaService();
    auto* hs = container.GetHelperDataService();
    auto* vs = container.GetValidationService();

    const std::string xsd = R"(<?xml version="1.0" encoding="UTF-8"?>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
  <xs:element name="item">
    <xs:complexType>
      <xs:sequence>
        <xs:element name="alpha" type="xs:string"/>
        <xs:element name="beta" type="xs:string" maxOccurs="unbounded"/>
        <xs:element name="gamma" type="xs:string" minOccurs="0"/>
      </xs:sequence>
    </xs:complexType>
  </xs:element>
</xs:schema>)";

    const std::string xml =
        "<item>\n"
        "  <!-- gamma note -->\n"
        "  <gamma>g</gamma>\n"
        "  <beta>b1</beta>\n"
        "  <alpha>a</alpha>\n"
        "  <beta>b2</beta>\n"
        "</item>";

    const std::string sid = "reorder_test.xsd";
    REQUIRE(ss->LoadSchemaFromString(sid, xsd));
    auto did = ds->OpenDocumentFromString(xml);
    REQUIRE_FALSE(did.empty());

    // Validator should flag out-of-sequence diagnostics before reorder.
    auto before_diags = vs->ValidateAgainstSchema(xml, sid);
    REQUIRE(HasDiagContaining(before_diags, "out of sequence order"));

    auto res = hs->ReorderSequenceChildren(did, sid, {});
    REQUIRE(res.success);
    REQUIRE(res.changed);
    REQUIRE(res.reordered_parents == 1);

    const auto pos_alpha = res.new_content.find("<alpha>");
    const auto pos_b1 = res.new_content.find("<beta>b1</beta>");
    const auto pos_b2 = res.new_content.find("<beta>b2</beta>");
    const auto pos_comment = res.new_content.find("<!-- gamma note -->");
    const auto pos_gamma = res.new_content.find("<gamma>g</gamma>");

    REQUIRE(pos_alpha != std::string::npos);
    REQUIRE(pos_b1 != std::string::npos);
    REQUIRE(pos_b2 != std::string::npos);
    REQUIRE(pos_comment != std::string::npos);
    REQUIRE(pos_gamma != std::string::npos);
    REQUIRE(pos_alpha < pos_b1);
    REQUIRE(pos_b1 < pos_b2);
    REQUIRE(pos_b2 < pos_comment);
    REQUIRE(pos_comment < pos_gamma);

    // After reorder, zero validation diagnostics remain.
    auto after_diags = vs->ValidateAgainstSchema(res.new_content, sid);
    REQUIRE(after_diags.empty());

    ds->CloseDocument(did);
    ss->UnloadSchema(sid);
}

TEST_CASE("Sequence validation and reorder handle nested xs:choice groups and repeating choices",
          "[validation][helper][reorder]") {
    ServiceContainer container;
    container.Initialize();
    auto* ds = container.GetDocumentService();
    auto* ss = container.GetSchemaService();
    auto* hs = container.GetHelperDataService();
    auto* vs = container.GetValidationService();

    const std::string xsd = R"(<?xml version="1.0" encoding="UTF-8"?>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
  <xs:element name="regular">
    <xs:complexType>
      <xs:sequence>
        <xs:element name="description" type="xs:string" minOccurs="0"/>
        <xs:element name="rows" type="xs:int"/>
        <xs:element name="columns" type="xs:int"/>
        <xs:choice>
          <xs:element name="geoDatum" type="xs:string"/>
          <xs:element name="utm" type="xs:string"/>
        </xs:choice>
        <xs:element name="gridCorners" minOccurs="0">
          <xs:complexType>
            <xs:sequence>
              <xs:element name="geoDatum" type="xs:string" minOccurs="0"/>
              <xs:choice>
                <xs:sequence>
                  <xs:element name="upperLeft" type="xs:string"/>
                  <xs:element name="lowerRight" type="xs:string"/>
                </xs:sequence>
                <xs:sequence>
                  <xs:element name="lowerLeft" type="xs:string"/>
                  <xs:element name="upperRight" type="xs:string"/>
                </xs:sequence>
              </xs:choice>
            </xs:sequence>
          </xs:complexType>
        </xs:element>
        <xs:choice minOccurs="0" maxOccurs="unbounded">
          <xs:element name="tagA" type="xs:string"/>
          <xs:element name="tagB" type="xs:string"/>
        </xs:choice>
      </xs:sequence>
    </xs:complexType>
  </xs:element>
</xs:schema>)";

    const std::string sid = "nested_choice_seq.xsd";
    REQUIRE(ss->LoadSchemaFromString(sid, xsd));

    SECTION("Detects and reorders swapped rows/columns and swapped upperLeft/lowerRight") {
        const std::string bad_xml =
            "<regular>\n"
            "  <columns>62</columns>\n"
            "  <rows>61</rows>\n"
            "  <description>AWRA</description>\n"
            "  <geoDatum>WGS 1984</geoDatum>\n"
            "  <gridCorners>\n"
            "    <lowerRight>LR</lowerRight>\n"
            "    <upperLeft>UL</upperLeft>\n"
            "  </gridCorners>\n"
            "</regular>";

        auto diags = vs->ValidateAgainstSchema(bad_xml, sid);
        REQUIRE(HasDiagContaining(diags, "Element 'rows' is out of sequence order in 'regular'"));
        REQUIRE(HasDiagContaining(diags, "Element 'description' is out of sequence order in 'regular'"));
        REQUIRE(HasDiagContaining(diags, "Element 'upperLeft' is out of sequence order in 'gridCorners'"));

        auto did = ds->OpenDocumentFromString(bad_xml);
        auto res = hs->ReorderSequenceChildren(did, sid, {});
        REQUIRE(res.success);
        REQUIRE(res.changed);
        REQUIRE(res.reordered_parents == 2);

        auto after_diags = vs->ValidateAgainstSchema(res.new_content, sid);
        REQUIRE(after_diags.empty());
        ds->CloseDocument(did);
    }

    SECTION("Allows free interleaving inside repeating choice maxOccurs=unbounded") {
        const std::string ok_xml =
            "<regular>\n"
            "  <rows>10</rows>\n"
            "  <columns>20</columns>\n"
            "  <geoDatum>WGS 1984</geoDatum>\n"
            "  <tagB>1</tagB>\n"
            "  <tagA>2</tagA>\n"
            "  <tagB>3</tagB>\n"
            "</regular>";
        auto diags = vs->ValidateAgainstSchema(ok_xml, sid);
        REQUIRE(diags.empty());
    }

    ss->UnloadSchema(sid);
}
