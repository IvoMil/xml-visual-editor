#include <catch2/catch_test_macros.hpp>

#include "xmlvisualeditor/services/document_service.h"
#include "xmlvisualeditor/services/grid_edit_service.h"
#include "xmlvisualeditor/services/service_container.h"

namespace {

constexpr const char* kSampleGridsXml = R"(<?xml version="1.0" encoding="UTF-8"?>
<grids xmlns="http://www.wldelft.nl/fews">
    <regular locationId="AWRA">
        <description>AWRA Grid</description>
        <rows>61</rows>
        <columns>62</columns>
        <geoDatum>WGS 1984</geoDatum>
    </regular>
    <regular locationId="Brisbane">
        <description>Brisbane Grid</description>
        <rows>19</rows>
        <columns>14</columns>
        <geoDatum>WGS 1984</geoDatum>
    </regular>
</grids>
)";

}  // namespace

TEST_CASE("DocumentService::EvaluateXPath evaluates nodesets, attributes, predicates, and scalars", "[xpath]") {
    xve::ServiceContainer container;
    container.Initialize();
    auto* doc_svc = container.GetDocumentService();

    SECTION("Element query returns Grid-compatible nodeIds and 1-based line numbers") {
        auto res = doc_svc->EvaluateXPath(kSampleGridsXml, "//regular[rows > 50]/geoDatum");
        REQUIRE(res.success);
        REQUIRE(res.result_type == "nodeset");
        REQUIRE(res.total_matches == 1);
        REQUIRE(res.matches.size() == 1);
        CHECK(res.matches[0].kind == "element");
        CHECK(res.matches[0].name == "geoDatum");
        CHECK(res.matches[0].value == "WGS 1984");
        CHECK(res.matches[0].node_id == "/grids/regular[1]/geoDatum");
        CHECK(res.matches[0].line == 7);
    }

    SECTION("Attribute query returns parent nodeId, attrName, and exact line") {
        auto res = doc_svc->EvaluateXPath(kSampleGridsXml, "//regular/@locationId");
        REQUIRE(res.success);
        REQUIRE(res.result_type == "nodeset");
        REQUIRE(res.total_matches == 2);
        CHECK(res.matches[0].kind == "attribute");
        CHECK(res.matches[0].attr_name == "locationId");
        CHECK(res.matches[0].value == "AWRA");
        CHECK(res.matches[0].node_id == "/grids/regular[1]");
        CHECK(res.matches[0].xpath == "/grids/regular[1]/@locationId");
        CHECK(res.matches[0].line == 3);
        CHECK(res.matches[1].value == "Brisbane");
        CHECK(res.matches[1].node_id == "/grids/regular[2]");
        CHECK(res.matches[1].line == 9);
    }

    SECTION("Scalar functions return number, string, and boolean results") {
        auto num = doc_svc->EvaluateXPath(kSampleGridsXml, "count(//regular)");
        REQUIRE(num.success);
        CHECK(num.result_type == "number");
        CHECK(num.scalar_value == "2");

        auto sum = doc_svc->EvaluateXPath(kSampleGridsXml, "sum(//rows)");
        REQUIRE(sum.success);
        CHECK(sum.result_type == "number");
        CHECK(sum.scalar_value == "80");

        auto str = doc_svc->EvaluateXPath(kSampleGridsXml, "string(//regular[2]/@locationId)");
        REQUIRE(str.success);
        CHECK(str.result_type == "string");
        CHECK(str.scalar_value == "Brisbane");

        auto flag = doc_svc->EvaluateXPath(kSampleGridsXml, "count(//regular) > 1");
        REQUIRE(flag.success);
        CHECK(flag.result_type == "boolean");
        CHECK(flag.scalar_value == "true");
    }

    SECTION("Max results cap marks truncated=true while reporting totalMatches") {
        auto res = doc_svc->EvaluateXPath(kSampleGridsXml, "//regular/*", 2);
        REQUIRE(res.success);
        CHECK(res.total_matches == 8);
        CHECK(res.matches.size() == 2);
        CHECK(res.truncated);
    }

    SECTION("Invalid XPath syntax returns clean error without throwing") {
        auto res = doc_svc->EvaluateXPath(kSampleGridsXml, "//regular[");
        CHECK_FALSE(res.success);
        CHECK_FALSE(res.error.empty());
    }
}

TEST_CASE("GridEditService::ReplaceValues performs atomic scoped and whole-document replacements", "[grid-edit]") {
    xve::ServiceContainer container;
    container.Initialize();
    auto* doc_svc = container.GetDocumentService();
    auto* edit_svc = container.GetGridEditService();

    SECTION("Scoped column replacement replaces only targeted cells (case-insensitive substring)") {
        const std::string doc_id = doc_svc->OpenDocumentFromString(kSampleGridsXml);
        std::vector<xve::GridReplaceTarget> targets = {
            {"/grids/regular[1]", "/grids#col/geoDatum"},
            {"/grids/regular[2]", "/grids#col/geoDatum"},
        };
        auto res = edit_svc->ReplaceValues(doc_id, targets, "wgs 1984", "EPSG:4326", false, false);
        REQUIRE(res.success);
        CHECK(res.replaced_count == 2);
        CHECK(res.content.find("<geoDatum>EPSG:4326</geoDatum>") != std::string::npos);
        CHECK(res.content.find("WGS 1984") == std::string::npos);
        CHECK(res.content.find("AWRA Grid") != std::string::npos);
    }

    SECTION("Whole-cell mode only replaces exact cell matches and skips partial matches") {
        const std::string doc_id = doc_svc->OpenDocumentFromString(kSampleGridsXml);
        std::vector<xve::GridReplaceTarget> targets = {
            {"/grids/regular[1]", "/grids#col/description"},
            {"/grids/regular[2]", "/grids#col/description"},
        };
        auto partial = edit_svc->ReplaceValues(doc_id, targets, "Grid", "Mesh", true, true);
        REQUIRE(partial.success);
        CHECK(partial.replaced_count == 0);

        auto exact = edit_svc->ReplaceValues(doc_id, targets, "AWRA Grid", "AWRA Mesh", true, true);
        REQUIRE(exact.success);
        CHECK(exact.replaced_count == 1);
        CHECK(exact.content.find("<description>AWRA Mesh</description>") != std::string::npos);
        CHECK(exact.content.find("<description>Brisbane Grid</description>") != std::string::npos);
    }

    SECTION("Empty targets replaces across all scalar elements and non-namespace attributes") {
        const std::string doc_id = doc_svc->OpenDocumentFromString(kSampleGridsXml);
        auto res = edit_svc->ReplaceValues(doc_id, {}, "Grid", "Domain", true, false);
        REQUIRE(res.success);
        CHECK(res.replaced_count == 2);
        CHECK(res.content.find("AWRA Domain") != std::string::npos);
        CHECK(res.content.find("Brisbane Domain") != std::string::npos);
        // xmlns attribute must never be mutated
        CHECK(res.content.find("xmlns=\"http://www.wldelft.nl/fews\"") != std::string::npos);
    }
}
