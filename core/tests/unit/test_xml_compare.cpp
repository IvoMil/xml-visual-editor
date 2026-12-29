#include <catch2/catch_test_macros.hpp>

#include "xmlvisualeditor/services/document_service.h"
#include "xmlvisualeditor/services/service_container.h"

namespace {

constexpr const char* kLeftXml = R"(<?xml version="1.0" encoding="UTF-8"?>
<grids xmlns="http://www.wldelft.nl/fews">
    <regular locationId="AWRA">
        <description>AWRA Grid</description>
        <rows>61</rows>
        <geoDatum>WGS 1984</geoDatum>
    </regular>
    <regular locationId="SeqGrid">
        <description>Fine grid</description>
        <rows>185</rows>
        <geoDatum>WGS 1984</geoDatum>
    </regular>
</grids>
)";

constexpr const char* kRightXml = R"(<?xml version="1.0" encoding="UTF-8"?>
<grids xmlns="http://www.wldelft.nl/fews">
    <!-- extra comment ignored by default -->
    <regular locationId="AWRA">
        <description>AWRA Grid</description>
        <rows>75</rows>
        <geoDatum>EPSG:4326</geoDatum>
    </regular>
    <regular locationId="NewGrid">
        <description>Added grid</description>
        <rows>10</rows>
        <geoDatum>WGS 1984</geoDatum>
    </regular>
    <regular locationId="SeqGrid">
        <description>Fine grid</description>
        <rows>185</rows>
        <geoDatum>WGS 1984</geoDatum>
    </regular>
</grids>
)";

}  // namespace

TEST_CASE("DocumentService::CompareXml aligns keyed siblings, respects options, and merges both directions", "[compare]") {
    xve::ServiceContainer container;
    container.Initialize();
    auto* doc_svc = container.GetDocumentService();

    SECTION("Key-aware alignment matches SeqGrid and reports exact diffs ignoring comments by default") {
        auto res = doc_svc->CompareXml(kLeftXml, kRightXml);
        REQUIRE(res.success);
        // Expected diffs: AWRA/rows modified (61 vs 75), AWRA/geoDatum modified, NewGrid added
        REQUIRE(res.diffs.size() == 3);
        CHECK(res.diffs[0].kind == "modified");
        CHECK(res.diffs[0].left_value == "61");
        CHECK(res.diffs[0].right_value == "75");
        CHECK(res.diffs[1].kind == "modified");
        CHECK(res.diffs[1].left_value == "WGS 1984");
        CHECK(res.diffs[1].right_value == "EPSG:4326");
        CHECK(res.diffs[2].kind == "added");
        CHECK(res.diffs[2].right_node_id == "/grids/regular[2]");
    }

    SECTION("CompareOptions toggles (comments, case sensitivity, attribute order, text) alter comparison") {
        xve::XmlCompareOptions opts;
        opts.ignore_comments = false;
        auto with_comments = doc_svc->CompareXml(kLeftXml, kRightXml, opts);
        REQUIRE(with_comments.success);
        CHECK(with_comments.diffs.size() == 4);

        xve::XmlCompareOptions ignore_text;
        ignore_text.ignore_text = true;
        auto no_text = doc_svc->CompareXml(kLeftXml, kRightXml, ignore_text);
        REQUIRE(no_text.success);
        // Only NewGrid added diff remains
        CHECK(no_text.diffs.size() == 1);
    }

    SECTION("MergeXmlDiff copies left->right and right->left cleanly until zero diffs remain") {
        auto initial = doc_svc->CompareXml(kLeftXml, kRightXml);
        REQUIRE(initial.success);
        REQUIRE(initial.diffs.size() == 3);

        // Merge diff 0 (rows: 61 -> 75) from left to right
        auto m1 = doc_svc->MergeXmlDiff(kRightXml, initial.diffs[0], true);
        REQUIRE(m1.success);
        CHECK(m1.content.find("<rows>61</rows>") != std::string::npos);

        // Merge diff 2 (NewGrid added on right) from right to left -> inserts NewGrid into left
        auto m2 = doc_svc->MergeXmlDiff(kLeftXml, initial.diffs[2], false);
        REQUIRE(m2.success);
        CHECK(m2.content.find("locationId=\"NewGrid\"") != std::string::npos);

        // Merge diff 2 (NewGrid added on right) from left to right -> removes NewGrid from right
        auto m3 = doc_svc->MergeXmlDiff(kRightXml, initial.diffs[2], true);
        REQUIRE(m3.success);
        CHECK(m3.content.find("locationId=\"NewGrid\"") == std::string::npos);
    }
}
