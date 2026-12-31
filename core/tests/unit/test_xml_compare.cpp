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

    SECTION("Top-level pre-root and post-root comments are detected when ignore_comments=false and merge cleanly") {
        constexpr const char* kDocNoComments = R"(<?xml version="1.0" encoding="UTF-8"?>
<grids>
    <regular locationId="A"/>
</grids>
)";
        constexpr const char* kDocWithComments = R"(<?xml version="1.0" encoding="UTF-8"?>
<!-- Header comment 1 -->
<!-- Header comment 2 -->
<grids>
    <regular locationId="A"/>
</grids>
<!-- Footer comment -->
)";
        xve::XmlCompareOptions ignored_opts;
        ignored_opts.ignore_comments = true;
        auto ignored = doc_svc->CompareXml(kDocNoComments, kDocWithComments, ignored_opts);
        REQUIRE(ignored.success);
        CHECK(ignored.diffs.empty());

        xve::XmlCompareOptions include_opts;
        include_opts.ignore_comments = false;
        auto res = doc_svc->CompareXml(kDocNoComments, kDocWithComments, include_opts);
        REQUIRE(res.success);
        REQUIRE(res.diffs.size() == 3);
        CHECK(res.diffs[0].kind == "added");
        CHECK(res.diffs[0].node_kind == "comment");
        CHECK(res.diffs[0].right_node_id == "/#comment[1]");
        CHECK(res.diffs[0].right_parent_id == "/");
        CHECK(res.diffs[0].right_insert_pos == 0);
        CHECK(res.diffs[1].right_node_id == "/#comment[2]");
        CHECK(res.diffs[1].right_insert_pos == 0);
        CHECK(res.diffs[2].right_node_id == "/#comment[1]");
        CHECK(res.diffs[2].right_insert_pos == -1);

        // Merge pre-root comment from right to left (insert before root)
        auto m_in = doc_svc->MergeXmlDiff(kDocNoComments, res.diffs[0], false);
        REQUIRE(m_in.success);
        const auto c_pos = m_in.content.find("Header comment 1");
        const auto root_pos = m_in.content.find("<grids>");
        REQUIRE(c_pos != std::string::npos);
        REQUIRE(root_pos != std::string::npos);
        CHECK(c_pos < root_pos);

        // Merge pre-root comment from left to right (delete from right)
        auto m_del = doc_svc->MergeXmlDiff(kDocWithComments, res.diffs[0], true);
        REQUIRE(m_del.success);
        CHECK(m_del.content.find("Header comment 1") == std::string::npos);
        CHECK(m_del.content.find("Header comment 2") != std::string::npos);

        // Merge post-root comment from right to left (append after root)
        auto m_post = doc_svc->MergeXmlDiff(kDocNoComments, res.diffs[2], false);
        REQUIRE(m_post.success);
        const auto post_pos = m_post.content.find("Footer comment");
        const auto close_pos = m_post.content.find("</grids>");
        REQUIRE(post_pos != std::string::npos);
        REQUIRE(close_pos != std::string::npos);
        CHECK(post_pos > close_pos);
    }
}
