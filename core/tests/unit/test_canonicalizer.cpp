#include <catch2/catch_test_macros.hpp>

#include "xmlvisualeditor/services/document_service.h"
#include "xmlvisualeditor/services/service_container.h"

TEST_CASE("DocumentService::CanonicalizeXml normalizes attribute order, whitespace, and comments", "[canonicalize]") {
    xve::ServiceContainer container;
    container.Initialize();
    auto* doc_svc = container.GetDocumentService();

    SECTION("Semantically identical XML with different formatting and attribute order canonicalizes identically") {
        const std::string xml_a = R"(<?xml version="1.0" encoding="UTF-8"?>
<grids xsi:schemaLocation="urn:a a.xsd" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns="urn:a">
    <regular   b="2"   a="1">
        <description>  AWRA    Grid  </description>
    </regular>
</grids>)";

        const std::string xml_b =
            R"(<?xml version="1.0" encoding="UTF-8"?><grids xmlns="urn:a" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="urn:a a.xsd"><regular a="1" b="2"><description>AWRA Grid</description></regular></grids>)";

        auto res_a = doc_svc->CanonicalizeXml(xml_a);
        auto res_b = doc_svc->CanonicalizeXml(xml_b);
        REQUIRE(res_a.success);
        REQUIRE(res_b.success);
        CHECK(res_a.content == res_b.content);
        // Verify deterministic attribute ordering: xmlns, xmlns:*, xsi:*, regular alpha
        const auto pos_xmlns = res_a.content.find("xmlns=\"urn:a\"");
        const auto pos_xsi = res_a.content.find("xmlns:xsi=");
        const auto pos_loc = res_a.content.find("xsi:schemaLocation=");
        CHECK(pos_xmlns < pos_xsi);
        CHECK(pos_xsi < pos_loc);
        CHECK(res_a.content.find("a=\"1\" b=\"2\"") != std::string::npos);
    }

    SECTION("ignore_comments removes both top-level and nested comments when enabled") {
        const std::string xml = R"(<?xml version="1.0"?>
<!-- top comment -->
<root>
  <!-- inner comment -->
  <item>hello</item>
</root>)";

        xve::CanonicalizeOptions keep;
        keep.ignore_comments = false;
        auto kept = doc_svc->CanonicalizeXml(xml, keep);
        REQUIRE(kept.success);
        CHECK(kept.content.find("top comment") != std::string::npos);
        CHECK(kept.content.find("inner comment") != std::string::npos);

        xve::CanonicalizeOptions strip;
        strip.ignore_comments = true;
        auto stripped = doc_svc->CanonicalizeXml(xml, strip);
        REQUIRE(stripped.success);
        CHECK(stripped.content.find("top comment") == std::string::npos);
        CHECK(stripped.content.find("inner comment") == std::string::npos);
        CHECK(stripped.content.find("<item>hello</item>") != std::string::npos);
    }

    SECTION("Malformed XML returns error cleanly") {
        auto bad = doc_svc->CanonicalizeXml("<root><unclosed></root>");
        CHECK_FALSE(bad.success);
        CHECK_FALSE(bad.error.empty());
    }
}
