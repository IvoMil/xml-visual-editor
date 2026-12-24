#include <catch2/catch_test_macros.hpp>

#include "test_fixture_helpers.h"
#include "xmlvisualeditor/jsonrpc/jsonrpc_server.h"
#include "xmlvisualeditor/jsonrpc/jsonrpc_types.h"
#include "xmlvisualeditor/jsonrpc/method_handlers.h"
#include "xmlvisualeditor/services/schema_graph_service.h"
#include "xmlvisualeditor/services/schema_service.h"
#include "xmlvisualeditor/services/service_container.h"

#include <filesystem>
#include <fstream>

namespace {

constexpr const char* kInlineSchema = R"(<?xml version="1.0" encoding="UTF-8"?>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"
           xmlns:tns="http://example.com/demo"
           targetNamespace="http://example.com/demo">
  <xs:element name="config" type="tns:ConfigType"/>
  <xs:complexType name="ConfigType">
    <xs:sequence>
      <xs:element name="mode" type="tns:ModeEnum" minOccurs="0">
        <xs:annotation>
          <xs:documentation>Execution mode</xs:documentation>
        </xs:annotation>
      </xs:element>
      <xs:element name="node" type="tns:RecursiveNode" minOccurs="0" maxOccurs="unbounded"/>
    </xs:sequence>
    <xs:attribute name="version" type="xs:string" use="required"/>
  </xs:complexType>
  <xs:complexType name="RecursiveNode">
    <xs:sequence>
      <xs:element name="child" type="tns:RecursiveNode" minOccurs="0" maxOccurs="unbounded"/>
    </xs:sequence>
  </xs:complexType>
  <xs:simpleType name="ModeEnum">
    <xs:restriction base="xs:string">
      <xs:enumeration value="fast"/>
      <xs:enumeration value="safe"/>
    </xs:restriction>
  </xs:simpleType>
</xs:schema>)";

}  // namespace

TEST_CASE("SchemaGraphService builds overview, resolves deep element_path, and stops circular recursion",
          "[schema-graph]") {
    xve::ServiceContainer container;
    container.Initialize();

    REQUIRE(container.GetSchemaService()->LoadSchemaFromString("demo", kInlineSchema));

    auto graph = container.GetSchemaGraphService()->GetGraphOverview("demo", "", "element", {"config", "mode"});
    REQUIRE_FALSE(graph.contains("error"));
    REQUIRE(graph["overview"]["defaultPrefix"] == "tns");
    REQUIRE(graph["rootNode"]["name"] == "config");
    REQUIRE(graph["rootNode"]["enclosureTypeName"] == "tns:ConfigType");
    REQUIRE(graph["selectedNodeId"] == "el:/config/mode");

    // Verify facets/enumerations on mode
    const auto& children = graph["rootNode"]["compositor"]["children"];
    REQUIRE(children.size() == 2);
    const auto& mode_el = children[0]["element"];
    REQUIRE(mode_el["name"] == "mode");
    REQUIRE(mode_el["documentation"] == "Execution mode");
    REQUIRE(mode_el["facets"]["enumerations"].size() == 2);
    REQUIRE(mode_el["facets"]["enumerations"][0] == "fast");

    // Verify circular recursion guard on RecursiveNode -> child -> child
    auto expanded = container.GetSchemaGraphService()->ExpandGraphNode(
        "demo", "el:/config/node", "node", "RecursiveNode", {"ConfigType"});
    REQUIRE(expanded["compositor"]["children"].size() == 1);
    const auto& recursive_child = expanded["compositor"]["children"][0]["element"];
    REQUIRE(recursive_child["name"] == "child");
    REQUIRE(recursive_child["isRecursive"] == true);
    REQUIRE(recursive_child["hasChildren"] == false);
}

TEST_CASE("SchemaParser resolves recursive multi-file xs:include/xs:import with line-number provenance",
          "[schema-graph]") {
    auto tmp_dir = std::filesystem::temp_directory_path() / "xve_test_recursive_xsd";
    std::filesystem::create_directories(tmp_dir);

    {
        std::ofstream f(tmp_dir / "leaf.xsd");
        f << "<?xml version=\"1.0\"?>\n"
          << "<xs:schema xmlns:xs=\"http://www.w3.org/2001/XMLSchema\">\n"
          << "  <xs:simpleType name=\"LeafCode\">\n"
          << "    <xs:restriction base=\"xs:string\">\n"
          << "      <xs:enumeration value=\"A\"/>\n"
          << "      <xs:enumeration value=\"B\"/>\n"
          << "    </xs:restriction>\n"
          << "  </xs:simpleType>\n"
          << "</xs:schema>\n";
    }
    {
        std::ofstream f(tmp_dir / "mid.xsd");
        f << "<?xml version=\"1.0\"?>\n"
          << "<xs:schema xmlns:xs=\"http://www.w3.org/2001/XMLSchema\">\n"
          << "  <xs:include schemaLocation=\"leaf.xsd\"/>\n"
          << "  <xs:complexType name=\"MidType\">\n"
          << "    <xs:sequence>\n"
          << "      <xs:element name=\"code\" type=\"LeafCode\"/>\n"
          << "    </xs:sequence>\n"
          << "  </xs:complexType>\n"
          << "</xs:schema>\n";
    }
    {
        std::ofstream f(tmp_dir / "root.xsd");
        f << "<?xml version=\"1.0\"?>\n"
          << "<xs:schema xmlns:xs=\"http://www.w3.org/2001/XMLSchema\">\n"
          << "  <xs:import schemaLocation=\"mid.xsd\"/>\n"
          << "  <xs:element name=\"top\" type=\"MidType\"/>\n"
          << "</xs:schema>\n";
    }

    xve::ServiceContainer container;
    container.Initialize();
    REQUIRE(container.GetSchemaService()->LoadSchemaFromFile("rec", (tmp_dir / "root.xsd").string()));

    auto files = container.GetSchemaService()->GetLoadedFiles("rec");
    REQUIRE(files.size() == 3);

    auto graph = container.GetSchemaGraphService()->GetGraphOverview("rec", "", "element", {"top", "code"});
    REQUIRE(graph["selectedNodeId"] == "el:/top/code");
    const auto& code_el = graph["rootNode"]["compositor"]["children"][0]["element"];
    REQUIRE(code_el["source"]["file"] == "mid.xsd");
    REQUIRE(code_el["source"]["line"] == 6);
    REQUIRE(code_el["facets"]["enumerations"].size() == 2);

    std::filesystem::remove_all(tmp_dir);
}

TEST_CASE("SchemaGraphService handles real Delft-FEWS modifierDisplay.xsd + sharedTypes.xsd via JSON-RPC",
          "[schema-graph]") {
    auto xsd_path = xve::test::FindFixture("resources/Delft_FEWS_schemas/modifierDisplay.xsd");
    if (xsd_path.empty()) {
        WARN("Skipping modifierDisplay.xsd integration test (fixture not reachable)");
        return;
    }

    xve::ServiceContainer container;
    container.Initialize();
    xve::JsonRpcServer server(container);
    xve::RegisterSchemaHandlers(server);

    REQUIRE(container.GetSchemaService()->LoadSchemaFromFile("mod", xsd_path.string()));

    // Request overview focused on a deep element path (e.g. from Grid View or Text View)
    xve::JsonRpcRequest req{
        .jsonrpc = "2.0",
        .method = "schema.getGraphOverview",
        .params =
            {{"schema_id", "mod"},
             {"element_path", {"modifierDisplay", "timeSeriesModifiersDisplayConfig", "defaultOperationType"}}},
        .id = 1,
    };
    auto resp = server.HandleRequest(req);
    REQUIRE_FALSE(resp.error.has_value());
    REQUIRE(resp.result.has_value());
    const auto& res = *resp.result;
    REQUIRE(res["overview"]["defaultPrefix"] == "fews");
    REQUIRE(res["overview"]["files"].size() >= 2);
    REQUIRE(res["selectedNodeId"] == "el:/modifierDisplay/timeSeriesModifiersDisplayConfig/defaultOperationType");
    REQUIRE(res["initialExpandedIds"].size() >= 4);

    // XSD Text View cursor target (target_type + target_element) resolves shortest path from root element
    xve::JsonRpcRequest xsd_req{
        .jsonrpc = "2.0",
        .method = "schema.getGraphOverview",
        .params =
            {{"schema_id", "mod"},
             {"target_type", "TimeSeriesModifiersDisplayConfigComplexType"},
             {"target_element", "defaultOperationType"}},
        .id = 2,
    };
    auto xsd_resp = server.HandleRequest(xsd_req);
    REQUIRE_FALSE(xsd_resp.error.has_value());
    REQUIRE(xsd_resp.result.has_value());
    REQUIRE((*xsd_resp.result)["selectedNodeId"] ==
            "el:/modifierDisplay/timeSeriesModifiersDisplayConfig/defaultOperationType");
}
