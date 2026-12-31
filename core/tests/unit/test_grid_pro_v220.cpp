#include <catch2/catch_approx.hpp>
#include <catch2/catch_test_macros.hpp>

#include "xmlvisualeditor/services/document_service.h"
#include "xmlvisualeditor/services/grid_edit_service.h"
#include "xmlvisualeditor/services/service_container.h"

namespace {

constexpr const char* kSampleGridsXml = R"(<?xml version="1.0" encoding="UTF-8"?>
<grids>
  <regular locationId="Grid_01">
    <description>AWRA</description>
    <rows>10</rows>
    <columns>20</columns>
    <geoDatum>WGS 1984</geoDatum>
  </regular>
  <regular locationId="Grid_02">
    <description>Brisbane</description>
    <rows>30</rows>
    <columns>40</columns>
    <geoDatum>WGS 1984</geoDatum>
  </regular>
  <regular locationId="Grid_03">
    <description>SeqGrid</description>
    <rows>50</rows>
    <columns>60</columns>
    <geoDatum>EPSG:3577</geoDatum>
  </regular>
</grids>
)";

}  // namespace

TEST_CASE("GridEditService regex, scoped, lookup-table replace and XPath column populate", "[grid-pro]") {
    xve::ServiceContainer container;
    container.Initialize();
    auto* doc_svc = container.GetDocumentService();
    auto* edit_svc = container.GetGridEditService();

    SECTION("Regex replace supports capture groups and tag/attr scoping, and rejects invalid regex safely") {
        const std::string doc_id = doc_svc->OpenDocumentFromString(kSampleGridsXml);
        REQUIRE_FALSE(doc_id.empty());

        auto bad = edit_svc->ReplaceValues(doc_id, {}, "([unclosed", "$1", false, false, true);
        CHECK_FALSE(bad.success);
        CHECK(bad.error.find("Invalid regular expression") != std::string::npos);

        // Scope strictly to @locationId with regex capture group $1
        auto res = edit_svc->ReplaceValues(
            doc_id, {}, R"(^Grid_(\d+)$)", "FEWS_$1", true, true, true, "", "locationId");
        REQUIRE(res.success);
        CHECK(res.replaced_count == 3);
        CHECK(res.content.find("locationId=\"FEWS_01\"") != std::string::npos);
        CHECK(res.content.find("locationId=\"FEWS_03\"") != std::string::npos);
        CHECK(res.content.find("<geoDatum>WGS 1984</geoDatum>") != std::string::npos);

        // Scope strictly to <geoDatum> tag
        auto tag_res = edit_svc->ReplaceValues(
            doc_id, {}, "WGS 1984", "EPSG:4326", true, true, false, "geoDatum", "");
        REQUIRE(tag_res.success);
        CHECK(tag_res.replaced_count == 2);
        CHECK(tag_res.content.find("<geoDatum>EPSG:4326</geoDatum>") != std::string::npos);
        CHECK(tag_res.content.find("<geoDatum>EPSG:3577</geoDatum>") != std::string::npos);
    }

    SECTION("LookupReplace performs single-pass non-chaining replacement with dry-run support") {
        const std::string doc_id = doc_svc->OpenDocumentFromString(kSampleGridsXml);
        REQUIRE_FALSE(doc_id.empty());

        // A -> B and B -> C must NOT chain A -> C!
        std::vector<xve::GridLookupMapping> mappings = {
            {"Grid_01", "Grid_02"},
            {"Grid_02", "Grid_99"},
        };

        auto dry = edit_svc->LookupReplace(doc_id, {}, mappings, true, true, "", "locationId", true);
        REQUIRE(dry.success);
        CHECK(dry.replaced_count == 2);
        CHECK(dry.content.find("locationId=\"Grid_01\"") != std::string::npos);

        auto applied = edit_svc->LookupReplace(doc_id, {}, mappings, true, true, "", "locationId", false);
        REQUIRE(applied.success);
        CHECK(applied.replaced_count == 2);
        CHECK(applied.content.find("locationId=\"Grid_02\"") != std::string::npos);
        CHECK(applied.content.find("locationId=\"Grid_99\"") != std::string::npos);
        CHECK(applied.content.find("locationId=\"Grid_01\"") == std::string::npos);
    }

    SECTION("PopulateByXPath computes virtual preview + aggregates and populates column atomically") {
        const std::string doc_id = doc_svc->OpenDocumentFromString(kSampleGridsXml);
        REQUIRE_FALSE(doc_id.empty());

        // Virtual preview of rows * columns: 200, 1200, 3000 -> sum=4400, avg=1466.6667, min=200, max=3000
        auto preview = edit_svc->PopulateByXPath(doc_id, "/grids", "regular", "", "rows * columns", true);
        REQUIRE(preview.success);
        REQUIRE(preview.rows.size() == 3);
        CHECK(preview.rows[0].next_value == "200");
        CHECK(preview.rows[1].next_value == "1200");
        CHECK(preview.rows[2].next_value == "3000");
        CHECK(preview.numeric_count == 3);
        CHECK(preview.sum == Catch::Approx(4400.0));
        CHECK(preview.min_val == Catch::Approx(200.0));
        CHECK(preview.max_val == Catch::Approx(3000.0));

        // Populate a new child element <cellCount> atomically right after <rows> (before <columns>)
        auto pop = edit_svc->PopulateByXPath(doc_id, "/grids", "regular", "cellCount", "rows * columns", false, "rows");
        REQUIRE(pop.success);
        CHECK(pop.affected_count == 3);
        const auto pos_rows = pop.content.find("</rows>");
        const auto pos_calc = pop.content.find("<cellCount>200</cellCount>");
        const auto pos_cols = pop.content.find("<columns>");
        CHECK(pos_calc != std::string::npos);
        CHECK(pos_rows < pos_calc);
        CHECK(pos_calc < pos_cols);
        CHECK(pop.content.find("<cellCount>3000</cellCount>") != std::string::npos);

        // Invalid XPath fails safely without mutating
        auto bad = edit_svc->PopulateByXPath(doc_id, "/grids", "regular", "description", "concat(((", false);
        CHECK_FALSE(bad.success);
        CHECK(bad.error.find("Invalid XPath") != std::string::npos);
    }
}
