#include <catch2/catch_test_macros.hpp>

#include "xmlvisualeditor/jsonrpc/jsonrpc_server.h"
#include "xmlvisualeditor/jsonrpc/jsonrpc_types.h"
#include "xmlvisualeditor/jsonrpc/method_handlers.h"
#include "xmlvisualeditor/services/document_service.h"
#include "xmlvisualeditor/services/helper_data_service.h"
#include "xmlvisualeditor/services/schema_graph_service.h"
#include "xmlvisualeditor/services/validation_service.h"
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
          << "  <xs:group name=\"SharedGroup\">\n"
          << "    <xs:choice>\n"
          << "      <xs:element name=\"alpha\" type=\"xs:string\"/>\n"
          << "      <xs:element name=\"beta\" type=\"xs:int\"/>\n"
          << "    </xs:choice>\n"
          << "  </xs:group>\n"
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

    // Verify file-order listEntries (import, element, group) and simpleType + group diagram roots
    const auto& list_entries = graph["overview"]["listEntries"];
    REQUIRE(list_entries.size() == 3);
    REQUIRE(list_entries[0]["kind"] == "import");
    REQUIRE(list_entries[0]["location"] == "mid.xsd");
    REQUIRE(list_entries[1]["kind"] == "element");
    REQUIRE(list_entries[1]["name"] == "top");
    REQUIRE(list_entries[2]["kind"] == "group");
    REQUIRE(list_entries[2]["name"] == "SharedGroup");
    REQUIRE(graph["overview"]["groups"].size() == 1);

    auto st_graph = container.GetSchemaGraphService()->GetGraphOverview("rec", "st:LeafCode", "simpleType");
    REQUIRE_FALSE(st_graph.contains("error"));
    REQUIRE(st_graph["rootNode"]["name"] == "LeafCode");
    REQUIRE(st_graph["rootNode"]["facets"]["enumerations"].size() == 2);

    auto grp_graph = container.GetSchemaGraphService()->GetGraphOverview("rec", "grp:SharedGroup", "group");
    REQUIRE_FALSE(grp_graph.contains("error"));
    REQUIRE(grp_graph["rootNode"]["name"] == "SharedGroup");
    REQUIRE(grp_graph["rootNode"]["compositor"]["kind"] == "choice");
    REQUIRE(grp_graph["rootNode"]["compositor"]["children"].size() == 2);

    // Targeting a complexType directly (e.g. from XSD Grid View) must open that element EXPANDED
    auto ct_focus = container.GetSchemaGraphService()->GetGraphOverview("rec", "", "element", {}, "MidType", "");
    REQUIRE_FALSE(ct_focus.contains("error"));
    REQUIRE(ct_focus["selectedNodeId"] == "el:/top");
    const auto& exp_ids = ct_focus["initialExpandedIds"];
    REQUIRE(std::find(exp_ids.begin(), exp_ids.end(), "el:/top") != exp_ids.end());

    std::filesystem::remove_all(tmp_dir);
}

TEST_CASE("SchemaGraphService handles multi-file included schemas via JSON-RPC",
          "[schema-graph]") {
    auto tmp_dir = std::filesystem::temp_directory_path() / "xve_test_multifile_graph";
    std::filesystem::remove_all(tmp_dir);
    std::filesystem::create_directories(tmp_dir);

    auto shared_path = tmp_dir / "sharedTypes.xsd";
    {
        std::ofstream out(shared_path);
        out << R"(<?xml version="1.0" encoding="UTF-8"?>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"
           targetNamespace="https://example.com/app"
           xmlns:app="https://example.com/app"
           elementFormDefault="qualified">
  <xs:simpleType name="OperationType">
    <xs:restriction base="xs:string">
      <xs:enumeration value="add"/>
      <xs:enumeration value="replace"/>
    </xs:restriction>
  </xs:simpleType>
</xs:schema>)";
    }
    auto main_path = tmp_dir / "appDisplay.xsd";
    {
        std::ofstream out(main_path);
        out << R"(<?xml version="1.0" encoding="UTF-8"?>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"
           targetNamespace="https://example.com/app"
           xmlns:app="https://example.com/app"
           elementFormDefault="qualified">
  <xs:include schemaLocation="sharedTypes.xsd"/>
  <xs:element name="appDisplay" type="app:AppDisplayComplexType"/>
  <xs:complexType name="AppDisplayComplexType">
    <xs:sequence>
      <xs:element name="panelConfig" type="app:PanelConfigComplexType"/>
    </xs:sequence>
  </xs:complexType>
  <xs:complexType name="PanelConfigComplexType">
    <xs:sequence>
      <xs:element name="defaultOperation" type="app:OperationType"/>
    </xs:sequence>
  </xs:complexType>
</xs:schema>)";
    }

    xve::ServiceContainer container;
    container.Initialize();
    xve::JsonRpcServer server(container);
    xve::RegisterSchemaHandlers(server);

    REQUIRE(container.GetSchemaService()->LoadSchemaFromFile("mod", main_path.string()));

    // Request overview focused on a deep element path (e.g. from Grid View or Text View)
    xve::JsonRpcRequest req{
        .jsonrpc = "2.0",
        .method = "schema.getGraphOverview",
        .params =
            {{"schema_id", "mod"},
             {"element_path", {"appDisplay", "panelConfig", "defaultOperation"}}},
        .id = 1,
    };
    auto resp = server.HandleRequest(req);
    REQUIRE_FALSE(resp.error.has_value());
    REQUIRE(resp.result.has_value());
    const auto& res = *resp.result;
    REQUIRE(res["overview"]["defaultPrefix"] == "app");
    REQUIRE(res["overview"]["files"].size() >= 2);
    REQUIRE(res["selectedNodeId"] == "el:/appDisplay/panelConfig/defaultOperation");
    REQUIRE(res["initialExpandedIds"].size() >= 3);

    // XSD Text View cursor target (target_type + target_element) resolves shortest path from root element
    xve::JsonRpcRequest xsd_req{
        .jsonrpc = "2.0",
        .method = "schema.getGraphOverview",
        .params =
            {{"schema_id", "mod"},
             {"target_type", "PanelConfigComplexType"},
             {"target_element", "defaultOperation"}},
        .id = 2,
    };
    auto xsd_resp = server.HandleRequest(xsd_req);
    REQUIRE_FALSE(xsd_resp.error.has_value());
    REQUIRE(xsd_resp.result.has_value());
    REQUIRE((*xsd_resp.result)["selectedNodeId"] == "el:/appDisplay/panelConfig/defaultOperation");
    std::filesystem::remove_all(tmp_dir);
}

TEST_CASE("SchemaGraphService preserves nested choice/sequence compositors and named group refs", "[schema-graph]") {
    auto tmp_dir = std::filesystem::temp_directory_path() / "xve_test_nested_compositors";
    std::filesystem::create_directories(tmp_dir);

    {
        std::ofstream f(tmp_dir / "grids_nested.xsd");
        f << R"(<?xml version="1.0"?>
<schema xmlns:fews="http://www.wldelft.nl/fews" xmlns="http://www.w3.org/2001/XMLSchema"
        targetNamespace="http://www.wldelft.nl/fews">
  <element name="grids" type="fews:GridsComplexType"/>
  <complexType name="GridsComplexType">
    <choice maxOccurs="unbounded">
      <element name="regular" type="fews:RegularGridComplexType"/>
    </choice>
  </complexType>
  <complexType name="RegularGridComplexType">
    <sequence>
      <element name="rows" type="int"/>
      <choice>
        <group ref="fews:GridFirstCellCenterAndCellSize"/>
        <element name="gridCorners" type="fews:GridCornersComplexType"/>
      </choice>
      <choice>
        <sequence>
          <element name="z" type="double" minOccurs="0"/>
          <element name="zTop" type="double" minOccurs="0"/>
        </sequence>
        <sequence>
          <element name="zMapLayerName" type="string" minOccurs="0"/>
          <element name="zTopMapLayerName" type="string" minOccurs="0"/>
        </sequence>
      </choice>
    </sequence>
    <attribute name="locationId" type="string" use="required"/>
  </complexType>
  <group name="GridFirstCellCenterAndCellSize">
    <sequence>
      <element name="firstCellCenter" type="string"/>
      <choice>
        <element name="xCellSize" type="double"/>
        <element name="columnWidth" type="double" minOccurs="2" maxOccurs="unbounded"/>
      </choice>
      <choice>
        <element name="yCellSize" type="double"/>
        <element name="rowHeight" type="double" minOccurs="2" maxOccurs="unbounded"/>
      </choice>
    </sequence>
  </group>
  <complexType name="GridCornersComplexType">
    <sequence>
      <element name="geoDatum" type="string" minOccurs="0"/>
      <choice>
        <sequence>
          <element name="upperLeft" type="string"/>
          <element name="lowerRight" type="string"/>
        </sequence>
        <sequence>
          <element name="lowerLeft" type="string"/>
          <element name="upperRight" type="string"/>
        </sequence>
      </choice>
    </sequence>
  </complexType>
</schema>
)";
    }

    xve::ServiceContainer container;
    container.Initialize();
    REQUIRE(container.GetSchemaService()->LoadSchemaFromFile("gn", (tmp_dir / "grids_nested.xsd").string()));

    // 1. GridCornersComplexType must preserve choice -> 2 sequence compositors (NOT 4 flat elements)
    auto corners = container.GetSchemaGraphService()->ExpandGraphNode(
        "gn", "el:/grids/regular/gridCorners", "gridCorners", "GridCornersComplexType",
        {"GridsComplexType", "RegularGridComplexType"});
    REQUIRE_FALSE(corners.contains("error"));
    const auto& corners_seq = corners["compositor"];
    REQUIRE(corners_seq["kind"] == "sequence");
    REQUIRE(corners_seq["children"].size() == 2);
    REQUIRE(corners_seq["children"][0]["element"]["name"] == "geoDatum");
    REQUIRE(corners_seq["children"][1]["itemKind"] == "compositor");
    const auto& corners_choice = corners_seq["children"][1]["compositor"];
    REQUIRE(corners_choice["kind"] == "choice");
    REQUIRE(corners_choice["children"].size() == 2);
    REQUIRE(corners_choice["children"][0]["itemKind"] == "compositor");
    REQUIRE(corners_choice["children"][0]["compositor"]["kind"] == "sequence");
    REQUIRE(corners_choice["children"][0]["compositor"]["children"].size() == 2);
    REQUIRE(corners_choice["children"][0]["compositor"]["children"][0]["element"]["name"] == "upperLeft");
    REQUIRE(corners_choice["children"][0]["compositor"]["children"][1]["element"]["name"] == "lowerRight");
    REQUIRE(corners_choice["children"][1]["itemKind"] == "compositor");
    REQUIRE(corners_choice["children"][1]["compositor"]["kind"] == "sequence");
    REQUIRE(corners_choice["children"][1]["compositor"]["children"][0]["element"]["name"] == "lowerLeft");
    REQUIRE(corners_choice["children"][1]["compositor"]["children"][1]["element"]["name"] == "upperRight");

    // 2. RegularGridComplexType must preserve choice -> (group pill -> sequence -> 2 choices, gridCorners)
    auto reg = container.GetSchemaGraphService()->GetGraphOverview(
        "gn", "", "element", {"grids", "regular", "gridCorners"});
    REQUIRE_FALSE(reg.contains("error"));
    REQUIRE(reg["selectedNodeId"] == "el:/grids/regular/gridCorners");
    const auto& regular_node = reg["rootNode"]["compositor"]["children"][0]["element"];
    const auto& reg_children = regular_node["compositor"]["children"];
    REQUIRE(reg_children.size() == 3);

    // First choice: group ref GridFirstCellCenterAndCellSize + element gridCorners
    REQUIRE(reg_children[1]["itemKind"] == "compositor");
    const auto& choice1 = reg_children[1]["compositor"];
    REQUIRE(choice1["kind"] == "choice");
    REQUIRE(choice1["children"].size() == 2);
    REQUIRE(choice1["children"][0]["itemKind"] == "compositor");
    const auto& grp_pill = choice1["children"][0]["compositor"];
    REQUIRE(grp_pill["kind"] == "group");
    REQUIRE(grp_pill["label"] == "fews:GridFirstCellCenterAndCellSize");
    REQUIRE(grp_pill["children"].size() == 1);
    const auto& grp_seq = grp_pill["children"][0]["compositor"];
    REQUIRE(grp_seq["kind"] == "sequence");
    REQUIRE(grp_seq["children"].size() == 3);
    REQUIRE(grp_seq["children"][0]["element"]["name"] == "firstCellCenter");
    REQUIRE(grp_seq["children"][1]["compositor"]["kind"] == "choice");
    REQUIRE(grp_seq["children"][1]["compositor"]["children"].size() == 2);
    REQUIRE(grp_seq["children"][2]["compositor"]["kind"] == "choice");
    REQUIRE(grp_seq["children"][2]["compositor"]["children"].size() == 2);
    REQUIRE(choice1["children"][1]["element"]["name"] == "gridCorners");

    // Second choice: 2 sequence branches (z/zTop and zMapLayerName/zTopMapLayerName)
    REQUIRE(reg_children[2]["itemKind"] == "compositor");
    const auto& choice2 = reg_children[2]["compositor"];
    REQUIRE(choice2["kind"] == "choice");
    REQUIRE(choice2["children"].size() == 2);
    REQUIRE(choice2["children"][0]["compositor"]["kind"] == "sequence");
    REQUIRE(choice2["children"][1]["compositor"]["kind"] == "sequence");

    // 3. HelperDataService reads exact sibling attribute value for indexed path {"grids", "regular[3]"}
    const std::string xml_doc = R"(<?xml version="1.0"?>
<grids xmlns="http://www.wldelft.nl/fews">
  <regular locationId="a"><rows>0</rows></regular>
  <regular locationId="AWRA"><rows>61</rows></regular>
  <regular locationId="STEPS_BriM"><rows>256</rows></regular>
</grids>)";
    std::string doc_id = container.GetDocumentService()->OpenDocumentFromString(xml_doc);
    REQUIRE_FALSE(doc_id.empty());
    auto attrs3 = container.GetHelperDataService()->ComputeAttributesPanelData(
        "gn", "regular", {"grids", "regular[3]"}, doc_id);
    REQUIRE(attrs3.has_value());
    REQUIRE(attrs3->attributes.size() == 1);
    REQUIRE(attrs3->attributes[0].name == "locationId");
    REQUIRE(attrs3->attributes[0].current_value == "STEPS_BriM");

    std::filesystem::remove_all(tmp_dir);
}

TEST_CASE("SampleXmlGenerator produces valid XML honoring choice strategies, optionals, nillable, abstract xsi:type, and schema binding",
          "[schema-graph][sample-xml]") {
    auto tmp_dir = std::filesystem::temp_directory_path() / "xve_test_sample_xml";
    std::filesystem::create_directories(tmp_dir);

    {
        std::ofstream f(tmp_dir / "sample_test.xsd");
        f << R"(<?xml version="1.0"?>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"
           xmlns:tns="http://example.com/sample"
           targetNamespace="http://example.com/sample"
           elementFormDefault="qualified">
  <xs:element name="root" type="tns:RootType"/>
  <xs:complexType name="RootType">
    <xs:sequence>
      <xs:element name="choiceHost" type="tns:ChoiceHostType"/>
      <xs:element name="item" type="xs:string" maxOccurs="unbounded"/>
      <xs:element name="optNote" type="xs:string" minOccurs="0"/>
      <xs:element name="nilVal" type="xs:int" nillable="true"/>
      <xs:element name="shape" type="tns:AbstractShape"/>
    </xs:sequence>
    <xs:attribute name="reqAttr" type="tns:ModeEnum" use="required"/>
    <xs:attribute name="optAttr" type="xs:boolean" use="optional"/>
  </xs:complexType>
  <xs:complexType name="ChoiceHostType">
    <xs:choice>
      <xs:sequence>
        <xs:element name="a1" type="xs:string"/>
        <xs:element name="a2" type="xs:int"/>
      </xs:sequence>
      <xs:element name="shortBranch" type="xs:double"/>
    </xs:choice>
  </xs:complexType>
  <xs:complexType name="AbstractShape" abstract="true">
    <xs:sequence>
      <xs:element name="name" type="xs:string"/>
    </xs:sequence>
  </xs:complexType>
  <xs:complexType name="CircleShape">
    <xs:complexContent>
      <xs:extension base="tns:AbstractShape">
        <xs:sequence>
          <xs:element name="radius" type="xs:double"/>
        </xs:sequence>
      </xs:extension>
    </xs:complexContent>
  </xs:complexType>
  <xs:simpleType name="ModeEnum">
    <xs:restriction base="xs:string">
      <xs:enumeration value="alpha"/>
      <xs:enumeration value="beta"/>
    </xs:restriction>
  </xs:simpleType>
</xs:schema>
)";
    }

    xve::ServiceContainer container;
    container.Initialize();
    xve::JsonRpcServer server(container);
    xve::RegisterSchemaHandlers(server);
    REQUIRE(container.GetSchemaService()->LoadSchemaFromFile("sx", (tmp_dir / "sample_test.xsd").string()));

    // 1. Default options: first choice branch, 1 repeat, no optionals, data filled, non-abstract xsi:type, relative schema
    auto r1 = container.GetSchemaGraphService()->GenerateSampleXml(
        "sx", {{"rootElement", "root"}, {"choiceStrategy", "first"}, {"repeatCount", 1}});
    REQUIRE_FALSE(r1.contains("error"));
    const std::string xml1 = r1["xml"].get<std::string>();
    REQUIRE(xml1.find("xmlns=\"http://example.com/sample\"") != std::string::npos);
    REQUIRE(xml1.find("xsi:schemaLocation=\"http://example.com/sample sample_test.xsd\"") != std::string::npos);
    REQUIRE(xml1.find("reqAttr=\"alpha\"") != std::string::npos);
    REQUIRE(xml1.find("optAttr=") == std::string::npos);
    REQUIRE(xml1.find("<a1>String</a1>") != std::string::npos);
    REQUIRE(xml1.find("<a2>0</a2>") != std::string::npos);
    REQUIRE(xml1.find("<shortBranch>") == std::string::npos);
    REQUIRE(xml1.find("<optNote>") == std::string::npos);
    REQUIRE(xml1.find("xsi:type=\"CircleShape\"") != std::string::npos);
    REQUIRE(xml1.find("<radius>0.0</radius>") != std::string::npos);

    // 2. Smallest choice branch + repeatCount=2 + optionals + nillableAsOptional
    auto r2 = container.GetSchemaGraphService()->GenerateSampleXml(
        "sx", {{"rootElement", "root"},
               {"choiceStrategy", "smallest"},
               {"repeatCount", 2},
               {"generateOptionalElements", false},
               {"generateOptionalAttributes", true},
               {"nillableAsOptional", true},
               {"assignSchema", false}});
    const std::string xml2 = r2["xml"].get<std::string>();
    REQUIRE(xml2.find("<shortBranch>0.0</shortBranch>") != std::string::npos);
    REQUIRE(xml2.find("<a1>") == std::string::npos);
    REQUIRE(xml2.find("optAttr=\"true\"") != std::string::npos);
    REQUIRE(xml2.find("xsi:nil=\"true\"") != std::string::npos);
    REQUIRE(xml2.find("schemaLocation") == std::string::npos);
    // Two <item> elements generated
    auto first_item = xml2.find("<item>");
    REQUIRE(first_item != std::string::npos);
    REQUIRE(xml2.find("<item>", first_item + 6) != std::string::npos);

    // 3. All choice branches + optional elements + empty data; assignSchema=false with nested xsi:type still declares xmlns:xsi
    auto r3 = container.GetSchemaGraphService()->GenerateSampleXml(
        "sx", {{"rootElement", "root"},
               {"choiceStrategy", "all"},
               {"generateOptionalElements", true},
               {"fillElementsWithData", false},
               {"fillAttributesWithData", false},
               {"assignSchema", false}});
    const std::string xml3 = r3["xml"].get<std::string>();
    REQUIRE(xml3.find("xmlns:xsi=\"http://www.w3.org/2001/XMLSchema-instance\"") != std::string::npos);
    REQUIRE(xml3.find("xsi:type=\"CircleShape\"") != std::string::npos);
    REQUIRE(xml3.find("<a1/>") != std::string::npos);
    REQUIRE(xml3.find("<shortBranch/>") != std::string::npos);
    REQUIRE(xml3.find("<optNote/>") != std::string::npos);
    REQUIRE(xml3.find("reqAttr=\"\"") != std::string::npos);

    // 4. Inline namespaced schema via JSON-RPC generates 100% XSD-valid XML
    const std::string stations_xsd = R"(<?xml version="1.0" encoding="UTF-8"?>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"
           targetNamespace="https://example.com/stations"
           xmlns:stn="https://example.com/stations"
           elementFormDefault="qualified">
  <xs:element name="stations">
    <xs:complexType>
      <xs:sequence>
        <xs:element name="station" maxOccurs="unbounded">
          <xs:complexType>
            <xs:attribute name="id" type="xs:string" use="required"/>
          </xs:complexType>
        </xs:element>
      </xs:sequence>
    </xs:complexType>
  </xs:element>
</xs:schema>)";
    REQUIRE(container.GetSchemaService()->LoadSchemaFromString("stations_sx", stations_xsd));
    xve::JsonRpcRequest req_s{
        .jsonrpc = "2.0",
        .method = "schema.generateSampleXml",
        .params = {{"schema_id", "stations_sx"}, {"options", {{"rootElement", "stations"}, {"choiceStrategy", "first"}}}},
        .id = 99,
    };
    auto resp_s = server.HandleRequest(req_s);
    REQUIRE_FALSE(resp_s.error.has_value());
    REQUIRE(resp_s.result.has_value());
    const std::string stn_xml = (*resp_s.result)["xml"].get<std::string>();
    REQUIRE(stn_xml.find("<stations ") != std::string::npos);
    REQUIRE(stn_xml.find("<station id=") != std::string::npos);
    auto stn_diags = container.GetValidationService()->ValidateAgainstSchema(stn_xml, "stations_sx");
    REQUIRE(stn_diags.empty());

    xve::JsonRpcRequest init_req{
        .jsonrpc = "2.0",
        .method = "schema.getSampleXmlInitData",
        .params = {{"schema_id", "stations_sx"}},
        .id = 100,
    };
    auto init_resp = server.HandleRequest(init_req);
    REQUIRE_FALSE(init_resp.error.has_value());
    REQUIRE(init_resp.result.has_value());
    REQUIRE((*init_resp.result)["targetNamespace"] == "https://example.com/stations");
    REQUIRE((*init_resp.result)["rootElements"].size() == 1);
    REQUIRE((*init_resp.result)["rootElements"][0] == "stations");

    // 5. In-memory LoadSchemaFromString with leading comment uses cached SchemaDocView for listEntries & group pills
    const std::string mem_xsd = R"(<?xml version="1.0"?>
<!-- Leading schema comment -->
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
  <!-- Section comment -->
  <xs:element name="doc" type="DocType"/>
  <xs:group name="SharedGrp">
    <xs:sequence>
      <xs:element name="alpha" type="xs:string"/>
    </xs:sequence>
  </xs:group>
  <xs:complexType name="DocType">
    <xs:sequence>
      <xs:group ref="SharedGrp"/>
    </xs:sequence>
  </xs:complexType>
</xs:schema>)";
    REQUIRE(container.GetSchemaService()->LoadSchemaFromString("mem_sx", mem_xsd));
    auto mem_ov = container.GetSchemaGraphService()->GetGraphOverview("mem_sx");
    REQUIRE_FALSE(mem_ov.contains("error"));
    REQUIRE(mem_ov["overview"]["listEntries"].size() >= 4);
    REQUIRE(mem_ov["rootNode"]["compositor"]["children"][0]["compositor"]["kind"] == "group");
    REQUIRE(mem_ov["rootNode"]["compositor"]["children"][0]["compositor"]["label"] == "SharedGrp");

    std::filesystem::remove_all(tmp_dir);
}
