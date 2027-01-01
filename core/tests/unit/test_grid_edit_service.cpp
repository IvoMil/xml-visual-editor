#include "xmlvisualeditor/jsonrpc/jsonrpc_server.h"
#include "xmlvisualeditor/jsonrpc/jsonrpc_types.h"
#include "xmlvisualeditor/jsonrpc/method_handlers.h"
#include "xmlvisualeditor/services/document_service.h"
#include "xmlvisualeditor/services/grid_edit_service.h"
#include "xmlvisualeditor/services/schema_service.h"
#include "xmlvisualeditor/services/service_container.h"

#include <catch2/catch_test_macros.hpp>
#include <nlohmann/json.hpp>

namespace {

constexpr const char* kSampleXml = R"xml(<?xml version="1.0" encoding="UTF-8"?>
<root>
  <items>
    <item code="A1">
      <label>Alpha</label>
      <score>20</score>
    </item>
    <item code="B2">
      <label>Beta</label>
      <score>5</score>
    </item>
    <item code="C3">
      <label>Gamma</label>
      <score>100</score>
    </item>
  </items>
</root>
)xml";

constexpr const char* kSampleXsd = R"xsd(<?xml version="1.0" encoding="UTF-8"?>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
  <xs:simpleType name="OpType">
    <xs:restriction base="xs:string">
      <xs:enumeration value="Add"/>
      <xs:enumeration value="Multiply"/>
      <xs:enumeration value="Replace"/>
    </xs:restriction>
  </xs:simpleType>
  <xs:element name="root">
    <xs:complexType>
      <xs:sequence>
        <xs:element name="op" type="OpType" minOccurs="0"/>
        <xs:element name="enabled" type="xs:boolean" minOccurs="0"/>
        <xs:element name="items" minOccurs="0">
          <xs:complexType>
            <xs:sequence>
              <xs:element name="item" maxOccurs="unbounded">
                <xs:complexType>
                  <xs:sequence>
                    <xs:element name="label" type="xs:string"/>
                    <xs:element name="score" type="xs:integer" minOccurs="0"/>
                  </xs:sequence>
                  <xs:attribute name="code" type="xs:string" use="required"/>
                  <xs:attribute name="mode" type="OpType" use="optional"/>
                </xs:complexType>
              </xs:element>
            </xs:sequence>
          </xs:complexType>
        </xs:element>
      </xs:sequence>
    </xs:complexType>
  </xs:element>
</xs:schema>
)xsd";

}  // namespace

TEST_CASE("GridEditService SetCellValue updates attribute, child element, and direct text", "[grid-edit]") {
    xve::ServiceContainer c;
    c.Initialize();
    auto doc_id = c.GetDocumentService()->OpenDocumentFromString(kSampleXml);
    auto* svc = c.GetGridEditService();

    auto r1 = svc->SetCellValue(doc_id, "/root[1]/items[1]/item[1]", "/root[1]/items[1]#col/@code", "K9");
    REQUIRE(r1.success);
    REQUIRE(r1.content.find("code=\"K9\"") != std::string::npos);

    auto r2 = svc->SetCellValue(doc_id, "/root[1]/items[1]/item[2]", "/root[1]/items[1]#col/label", "UpdatedBeta");
    REQUIRE(r2.success);
    REQUIRE(r2.content.find("<label>UpdatedBeta</label>") != std::string::npos);

    auto r3 = svc->SetCellValue(doc_id, "/root[1]/items[1]/item[1]/@code", "", "M7");
    REQUIRE(r3.success);
    REQUIRE(r3.content.find("code=\"M7\"") != std::string::npos);
}

TEST_CASE("GridEditService RenameNode renames column across rows and single elements", "[grid-edit]") {
    xve::ServiceContainer c;
    c.Initialize();
    auto doc_id = c.GetDocumentService()->OpenDocumentFromString(kSampleXml);
    auto* svc = c.GetGridEditService();

    auto r1 = svc->RenameNode(doc_id, "/root[1]/items[1]", "/root[1]/items[1]#col/label", "label", "title");
    REQUIRE(r1.success);
    REQUIRE(r1.content.find("<title>Alpha</title>") != std::string::npos);
    REQUIRE(r1.content.find("<title>Beta</title>") != std::string::npos);
    REQUIRE(r1.content.find("<title>Gamma</title>") != std::string::npos);
    REQUIRE(r1.content.find("<label>") == std::string::npos);

    auto bad = svc->RenameNode(doc_id, "/root[1]/items[1]", "", "items", "bad name!");
    REQUIRE_FALSE(bad.success);
}

TEST_CASE("GridEditService PasteTsv overwrites cells and auto-creates rows and columns", "[grid-edit]") {
    xve::ServiceContainer c;
    c.Initialize();
    auto doc_id = c.GetDocumentService()->OpenDocumentFromString(kSampleXml);
    auto* svc = c.GetGridEditService();

    const std::string excel_tsv = "X2\tNewBeta\t50\tExtra1\nX3\tNewGamma\t60\tExtra2\nX4\tDelta\t70\tExtra3\n";
    const std::vector<std::string> cols = {
        "/root[1]/items[1]#col/@code",
        "/root[1]/items[1]#col/label",
        "/root[1]/items[1]#col/score",
    };

    auto res = svc->PasteTsv(
        doc_id, excel_tsv, "/root[1]/items[1]", "/root[1]/items[1]/item[2]", "/root[1]/items[1]#col/@code", cols);
    REQUIRE(res.success);
    // Row 1 untouched
    REQUIRE(res.content.find("code=\"A1\"") != std::string::npos);
    // Row 2 & 3 overwritten
    REQUIRE(res.content.find("code=\"X2\"") != std::string::npos);
    REQUIRE(res.content.find("<label>NewBeta</label>") != std::string::npos);
    REQUIRE(res.content.find("code=\"X3\"") != std::string::npos);
    REQUIRE(res.content.find("<label>NewGamma</label>") != std::string::npos);
    // Row 4 auto-created!
    REQUIRE(res.content.find("code=\"X4\"") != std::string::npos);
    REQUIRE(res.content.find("<label>Delta</label>") != std::string::npos);
    // Extra 4th column auto-created!
    REQUIRE(res.content.find("<col4>Extra3</col4>") != std::string::npos);
}

TEST_CASE("GridEditService PasteXml inserts sibling elements and replaces cells", "[grid-edit]") {
    xve::ServiceContainer c;
    c.Initialize();
    auto doc_id = c.GetDocumentService()->OpenDocumentFromString(kSampleXml);
    auto* svc = c.GetGridEditService();

    auto res = svc->PasteXml(
        doc_id,
        "<item code=\"D4\"><label>Delta</label><score>42</score></item>",
        "/root[1]/items[1]/item[3]",
        "");
    REQUIRE(res.success);
    REQUIRE(res.content.find("code=\"D4\"") != std::string::npos);
    REQUIRE(res.content.find("<label>Delta</label>") != std::string::npos);
}

TEST_CASE("GridEditService SortTableColumn sorts numerically and lexicographically", "[grid-edit]") {
    xve::ServiceContainer c;
    c.Initialize();
    auto doc_id = c.GetDocumentService()->OpenDocumentFromString(kSampleXml);
    auto* svc = c.GetGridEditService();

    // Numeric sort on score: 5 < 20 < 100 (NOT lexicographical 100 < 20 < 5)
    auto asc = svc->SortTableColumn(doc_id, "/root[1]/items[1]", "/root[1]/items[1]#col/score", true);
    REQUIRE(asc.success);
    const auto p5 = asc.content.find("<score>5</score>");
    const auto p20 = asc.content.find("<score>20</score>");
    const auto p100 = asc.content.find("<score>100</score>");
    REQUIRE(p5 < p20);
    REQUIRE(p20 < p100);

    auto desc = svc->SortTableColumn(doc_id, "/root[1]/items[1]", "/root[1]/items[1]#col/label", false);
    REQUIRE(desc.success);
    REQUIRE(desc.content.find("Gamma") < desc.content.find("Beta"));
    REQUIRE(desc.content.find("Beta") < desc.content.find("Alpha"));

    // Multi-table parent: sorting second table (`irregular`) leaves first table (`regular`) order untouched
    const std::string multi_xml =
        "<?xml version=\"1.0\"?>\n"
        "<grids>\n"
        "  <regular id=\"Z\"><rows>10</rows></regular>\n"
        "  <regular id=\"A\"><rows>2</rows></regular>\n"
        "  <irregular id=\"Second\"><file>z.shp</file></irregular>\n"
        "  <irregular id=\"First\"><file>a.shp</file></irregular>\n"
        "</grids>\n";
    auto mdoc = c.GetDocumentService()->OpenDocumentFromString(multi_xml);
    auto msort = svc->SortTableColumn(mdoc, "/grids[1]", "/grids[1]#col/@id", true, "irregular");
    REQUIRE(msort.success);
    REQUIRE(msort.content.find("id=\"Z\"") < msort.content.find("id=\"A\""));
    REQUIRE(msort.content.find("id=\"First\"") < msort.content.find("id=\"Second\""));

    // Text-only repeated rows (`#col/Abc`) sort by direct element text
    const std::string text_xml =
        "<?xml version=\"1.0\"?>\n"
        "<btns><modifierId>zeta</modifierId><modifierId>alpha</modifierId><modifierId>mid</modifierId></btns>\n";
    auto tdoc = c.GetDocumentService()->OpenDocumentFromString(text_xml);
    auto tsort = svc->SortTableColumn(tdoc, "/btns[1]", "/btns[1]#col/Abc", true, "modifierId");
    REQUIRE(tsort.success);
    REQUIRE(tsort.content.find("alpha") < tsort.content.find("mid"));
    REQUIRE(tsort.content.find("mid") < tsort.content.find("zeta"));

    // Multi-column sort: primary by group ASC, secondary by score DESC (numeric)
    const std::string multi_col_xml =
        "<?xml version=\"1.0\"?>\n"
        "<rows>\n"
        "  <r id=\"B10\"><grp>B</grp><score>10</score></r>\n"
        "  <r id=\"A5\"><grp>A</grp><score>5</score></r>\n"
        "  <r id=\"A100\"><grp>A</grp><score>100</score></r>\n"
        "  <r id=\"B2\"><grp>B</grp><score>2</score></r>\n"
        "  <r id=\"A20\"><grp>A</grp><score>20</score></r>\n"
        "</rows>\n";
    auto mcdoc = c.GetDocumentService()->OpenDocumentFromString(multi_col_xml);
    auto mcsort = svc->SortTableColumns(
        mcdoc,
        "/rows[1]",
        {{"/rows[1]#col/grp", true}, {"/rows[1]#col/score", false}},
        "r");
    REQUIRE(mcsort.success);
    const auto pA100 = mcsort.content.find("id=\"A100\"");
    const auto pA20 = mcsort.content.find("id=\"A20\"");
    const auto pA5 = mcsort.content.find("id=\"A5\"");
    const auto pB10 = mcsort.content.find("id=\"B10\"");
    const auto pB2 = mcsort.content.find("id=\"B2\"");
    REQUIRE(pA100 < pA20);
    REQUIRE(pA20 < pA5);
    REQUIRE(pA5 < pB10);
    REQUIRE(pB10 < pB2);
}

TEST_CASE("GridEditService InsertRow, InsertElement, SetAttribute, DeleteNodes, and Schema Hints", "[grid-edit]") {
    xve::ServiceContainer c;
    c.Initialize();
    REQUIRE(c.GetSchemaService()->LoadSchemaFromString("s1", kSampleXsd));
    auto doc_id = c.GetDocumentService()->OpenDocumentFromString(kSampleXml);
    auto* svc = c.GetGridEditService();

    // InsertRow clones structure
    auto ins_row = svc->InsertRow(doc_id, "/root[1]/items[1]/item[1]", "after");
    REQUIRE(ins_row.success);
    REQUIRE(ins_row.content.find("code=\"\"") != std::string::npos);

    // InsertElement respects schema order: <op> goes BEFORE <items>
    auto ins_el = svc->InsertElement(doc_id, "s1", "/root[1]", "op", "child", true);
    REQUIRE(ins_el.success);
    REQUIRE(ins_el.content.find("<op") < ins_el.content.find("<items>"));

    // SetAttribute sets & removes
    auto set_a = svc->SetAttribute(doc_id, "/root[1]/items[1]/item[1]", "mode", "Multiply", false);
    REQUIRE(set_a.success);
    REQUIRE(set_a.content.find("mode=\"Multiply\"") != std::string::npos);
    auto rm_a = svc->SetAttribute(doc_id, "/root[1]/items[1]/item[1]", "mode", "", true);
    REQUIRE(rm_a.success);
    REQUIRE(rm_a.content.find("mode=\"Multiply\"") == std::string::npos);

    // DeleteNodes clears cell block without deleting rows
    xve::GridDeleteTarget cell_del;
    cell_del.cell_range_rows = {"/root[1]/items[1]/item[1]"};
    cell_del.cell_range_cols = {"/root[1]/items[1]#col/label"};
    auto del_c = svc->DeleteNodes(doc_id, cell_del);
    REQUIRE(del_c.success);
    REQUIRE(del_c.content.find("<label>Alpha</label>") == std::string::npos);

    // GetCellSchemaHints returns enums for OpType and true/false for xs:boolean
    auto op_hints = svc->GetCellSchemaHints("s1", {"root", "op"}, "");
    REQUIRE(op_hints.enum_values.size() == 3);
    REQUIRE(op_hints.enum_values[0] == "Add");

    auto bool_hints = svc->GetCellSchemaHints("s1", {"root", "enabled"}, "");
    REQUIRE(bool_hints.is_boolean);
    REQUIRE(bool_hints.enum_values == std::vector<std::string>{"true", "false"});

    auto attr_hints = svc->GetCellSchemaHints("s1", {"root", "items", "item"}, "mode");
    REQUIRE(attr_hints.enum_values.size() == 3);

    // GetRenameSchemaHints returns allowed children & attributes for header autocomplete
    auto child_hints = svc->GetRenameSchemaHints("s1", {"root", "items", "item"}, false);
    REQUIRE(std::find(child_hints.begin(), child_hints.end(), "label") != child_hints.end());
    REQUIRE(std::find(child_hints.begin(), child_hints.end(), "score") != child_hints.end());

    auto attr_rename_hints = svc->GetRenameSchemaHints("s1", {"root", "items", "item"}, true);
    REQUIRE(std::find(attr_rename_hints.begin(), attr_rename_hints.end(), "code") != attr_rename_hints.end());
    REQUIRE(std::find(attr_rename_hints.begin(), attr_rename_hints.end(), "mode") != attr_rename_hints.end());

    // CSV paste parses commas cleanly alongside Excel TSV
    auto csv_res = svc->PasteTsv(
        doc_id,
        "N1,CsvOne\nN2,CsvTwo\n",
        "/root[1]/items[1]",
        "/root[1]/items[1]/item[1]",
        "/root[1]/items[1]#col/@code",
        {"/root[1]/items[1]#col/@code", "/root[1]/items[1]#col/label"});
    REQUIRE(csv_res.success);
    REQUIRE(csv_res.content.find("<label>CsvOne</label>") != std::string::npos);
    REQUIRE(csv_res.content.find("<label>CsvTwo</label>") != std::string::npos);
}

TEST_CASE("GridEdit JSON-RPC handlers dispatch end-to-end", "[grid-edit][jsonrpc]") {
    xve::ServiceContainer c;
    c.Initialize();
    xve::JsonRpcServer server(c);
    xve::RegisterDocumentHandlers(server);
    xve::RegisterGridEditHandlers(server);

    auto doc_id = c.GetDocumentService()->OpenDocumentFromString(kSampleXml);
    xve::JsonRpcRequest req;
    req.jsonrpc = "2.0";
    req.id = 1;
    req.method = "gridEdit.setCellValue";
    req.params = {{"documentId", doc_id},
                  {"rowNodeId", "/root[1]/items[1]/item[1]"},
                  {"columnId", "/root[1]/items[1]#col/label"},
                  {"value", "RpcAlpha"}};
    const auto resp = server.HandleRequest(req);
    REQUIRE(resp.result.has_value());
    REQUIRE((*resp.result)["success"] == true);
    REQUIRE((*resp.result)["content"].get<std::string>().find("<label>RpcAlpha</label>") != std::string::npos);
}

TEST_CASE("GridEditService #group DeleteNodes and PasteXml operate on entire sibling run", "[grid-edit]") {
    xve::ServiceContainer c;
    c.Initialize();
    const char* xml = R"xml(<grids>
  <regular locationId="R1"><xCellSize>0.1</xCellSize><yCellSize>0.0</yCellSize></regular>
  <regular locationId="R2"><xCellSize>0.2</xCellSize><yCellSize>0.0</yCellSize></regular>
  <regular locationId="R3"><xCellSize>0.3</xCellSize><yCellSize>0.0</yCellSize></regular>
  <irregular locationId="I1"><esriShapeFile>a.shp</esriShapeFile></irregular>
  <irregular locationId="I2"><esriShapeFile>b.shp</esriShapeFile></irregular>
</grids>)xml";
    auto doc_id = c.GetDocumentService()->OpenDocumentFromString(xml);
    auto* svc = c.GetGridEditService();

    // 1. Pasting 3 scalar <xCellSize> XML elements onto top cell of yCellSize overwrites first 3 rows of yCellSize!
    auto r_col = svc->PasteXml(
        doc_id,
        "<xCellSize>0.1</xCellSize>\n<xCellSize>0.2</xCellSize>\n<xCellSize>0.3</xCellSize>",
        "/grids[1]/regular[1]",
        "/grids[1]#col/yCellSize",
        "before");
    REQUIRE(r_col.success);
    REQUIRE(r_col.content.find("<yCellSize>0.1</yCellSize>") != std::string::npos);
    REQUIRE(r_col.content.find("<yCellSize>0.2</yCellSize>") != std::string::npos);
    REQUIRE(r_col.content.find("<yCellSize>0.3</yCellSize>") != std::string::npos);

    // 2. Pasting both <irregular> elements before #group inserts BOTH before I1
    auto r_grp = svc->PasteXml(
        doc_id,
        "<irregular locationId=\"I1_copy\"><esriShapeFile>a.shp</esriShapeFile></irregular>"
        "<irregular locationId=\"I2_copy\"><esriShapeFile>b.shp</esriShapeFile></irregular>",
        "/grids[1]/irregular[1]#group",
        "",
        "before");
    REQUIRE(r_grp.success);
    REQUIRE(r_grp.content.find("I1_copy") < r_grp.content.find("I2_copy"));
    REQUIRE(r_grp.content.find("I2_copy") < r_grp.content.find("locationId=\"I1\""));

    // 3. Deleting #group removes ALL contiguous <irregular> siblings at once!
    xve::GridDeleteTarget del;
    del.row_node_ids = {"/grids[1]/irregular[1]#group"};
    auto r_del = svc->DeleteNodes(doc_id, del);
    REQUIRE(r_del.success);
    REQUIRE(r_del.content.find("<irregular") == std::string::npos);

    // 4. Add Child on a #group creates a NEW row element with the child instead of mutating row 1!
    auto r_add = svc->InsertElement(doc_id, "", "/grids[1]/regular[1]#group", "description", "child", false);
    REQUIRE(r_add.success);
    const auto r3_pos = r_add.content.find("locationId=\"R3\"");
    const auto new_reg_pos = r_add.content.find("<regular>", r3_pos);
    const auto desc_pos = r_add.content.find("<description", new_reg_pos);
    REQUIRE(r3_pos != std::string::npos);
    REQUIRE(new_reg_pos != std::string::npos);
    REQUIRE(desc_pos != std::string::npos);
    REQUIRE(new_reg_pos > r3_pos);
    REQUIRE(desc_pos > new_reg_pos);

    // 5. InsertElement(..., "after") on #group inserts AFTER the last member of the run!
    auto r_after = svc->InsertElement(doc_id, "", "/grids[1]/regular[1]#group", "note", "after", false);
    REQUIRE(r_after.success);
    const auto note_pos = r_after.content.find("<note");
    const auto last_reg_end = r_after.content.rfind("</regular>");
    REQUIRE(note_pos != std::string::npos);
    REQUIRE(last_reg_end != std::string::npos);
    REQUIRE(note_pos > last_reg_end);

    // 6. RenameNode on #group renames ALL contiguous members of the section!
    auto r_ren = svc->RenameNode(doc_id, "/grids[1]/regular[1]#group", "", "regular", "gridDef");
    REQUIRE(r_ren.success);
    REQUIRE(r_ren.content.find("<regular") == std::string::npos);
    REQUIRE(r_ren.content.find("<gridDef locationId=\"R1\"") != std::string::npos);
    REQUIRE(r_ren.content.find("<gridDef locationId=\"R2\"") != std::string::npos);
    REQUIRE(r_ren.content.find("<gridDef locationId=\"R3\"") != std::string::npos);
}

TEST_CASE("GridEditService PasteColumns, MoveNodes, MoveColumns, and MoveCellBlock", "[grid-edit]") {
    xve::ServiceContainer c;
    c.Initialize();
    auto doc_id = c.GetDocumentService()->OpenDocumentFromString(kSampleXml);
    auto* svc = c.GetGridEditService();

    // 1. PasteColumns inserts a copied column (header + values) before target column
    xve::GridColumnPayload col;
    col.name = "score";
    col.is_attr = false;
    col.values = {"20", "5", "100"};
    auto r_pcol = svc->PasteColumns(doc_id, "/root[1]/items[1]", "/root[1]/items[1]#col/label", "before", {col});
    REQUIRE(r_pcol.success);
    REQUIRE(r_pcol.content.find("<score_copy>20</score_copy>") < r_pcol.content.find("<label>Alpha</label>"));

    // 2. MoveColumns reorders <score> before <label> across all rows
    auto r_mcol = svc->MoveColumns(
        doc_id, "/root[1]/items[1]", {"/root[1]/items[1]#col/score"}, "/root[1]/items[1]#col/label", "before", false);
    REQUIRE(r_mcol.success);
    REQUIRE(r_mcol.content.find("<score>20</score>") < r_mcol.content.find("<label>Alpha</label>"));

    // 3. MoveNodes drags item[3] before item[1]
    auto r_mrow = svc->MoveNodes(doc_id, {"/root[1]/items[1]/item[3]"}, "/root[1]/items[1]/item[1]", "before", false);
    REQUIRE(r_mrow.success);
    REQUIRE(r_mrow.content.find("code=\"C3\"") < r_mrow.content.find("code=\"A1\""));

    // 4. MoveCellBlock moves 2x1 cells cleanly
    const std::vector<std::string> col_order = {
        "/root[1]/items[1]#col/@code",
        "/root[1]/items[1]#col/score_copy",
        "/root[1]/items[1]#col/score",
        "/root[1]/items[1]#col/label",
    };
    auto r_mblk = svc->MoveCellBlock(
        doc_id,
        "/root[1]/items[1]",
        {"/root[1]/items[1]/item[1]", "/root[1]/items[1]/item[2]"},
        {"/root[1]/items[1]#col/score"},
        "/root[1]/items[1]/item[1]",
        "/root[1]/items[1]#col/label",
        col_order,
        true);
    REQUIRE(r_mblk.success);
    REQUIRE(r_mblk.content.find("<label>100</label>") != std::string::npos);
    REQUIRE(r_mblk.content.find("<label>20</label>") != std::string::npos);
}

TEST_CASE("GridEditService InsertComment, comment edit, move, and delete", "[grid-edit][comments]") {
    xve::ServiceContainer c;
    c.Initialize();
    const char* xml = R"xml(<grids>
  <regular locationId="a"><rows>0</rows></regular>
  <regular locationId="AWRA"><description>AWRA Grid</description><rows>61</rows></regular>
</grids>)xml";
    auto doc_id = c.GetDocumentService()->OpenDocumentFromString(xml);
    auto* svc = c.GetGridEditService();

    // 1. InsertComment on <description> cell AND <columns> cell places two distinct comments
    auto r_ins_cell = svc->InsertComment(doc_id, "/grids[1]/regular[2]", "/grids[1]#col/description", "first note");
    REQUIRE(r_ins_cell.success);
    auto r_ins_cell2 = svc->InsertComment(doc_id, "/grids[1]/regular[2]", "/grids[1]#col/rows", "second note");
    REQUIRE(r_ins_cell2.success);
    const auto c1 = r_ins_cell2.content.find("<!--first note-->");
    const auto dpos = r_ins_cell2.content.find("<description>AWRA Grid</description>");
    const auto c2 = r_ins_cell2.content.find("<!--second note-->");
    const auto rpos = r_ins_cell2.content.find("<rows>61</rows>");
    REQUIRE(c1 != std::string::npos);
    REQUIRE(c2 != std::string::npos);
    REQUIRE(c1 < dpos);
    REQUIRE(dpos < c2);
    REQUIRE(c2 < rpos);

    // 2. SetCellValue updates ONLY the targeted comment slot (#col/#comment@rows) without touching first note
    auto r_edit_cell = svc->SetCellValue(doc_id, "/grids[1]/regular[2]", "/grids[1]#col/#comment@rows", "updated second");
    REQUIRE(r_edit_cell.success);
    REQUIRE(r_edit_cell.content.find("<!--first note-->") != std::string::npos);
    REQUIRE(r_edit_cell.content.find("<!--updated second-->") != std::string::npos);

    // 3. DeleteNodes on cell range with #col/#comment@rows removes ONLY the second comment
    xve::GridDeleteTarget del_cell;
    del_cell.cell_range_rows = {"/grids[1]/regular[2]"};
    del_cell.cell_range_cols = {"/grids[1]#col/#comment@rows"};
    auto r_del_cell = svc->DeleteNodes(doc_id, del_cell);
    REQUIRE(r_del_cell.success);
    REQUIRE(r_del_cell.content.find("<!--first note-->") != std::string::npos);
    REQUIRE(r_del_cell.content.find("<!--updated second-->") == std::string::npos);

    // Delete remaining first comment cleanly
    del_cell.cell_range_cols = {"/grids[1]#col/#comment@description"};
    auto r_del_cell1 = svc->DeleteNodes(doc_id, del_cell);
    REQUIRE(r_del_cell1.success);
    REQUIRE(r_del_cell1.content.find("<!--") == std::string::npos);

    // 4. InsertComment before element row, edit by /#comment[1], move, and delete
    auto r_ins_row = svc->InsertComment(doc_id, "/grids[1]/regular[2]", "", "between rows");
    REQUIRE(r_ins_row.success);
    REQUIRE(r_ins_row.content.find("<!--between rows-->") < r_ins_row.content.find("locationId=\"AWRA\""));

    auto r_edit_row = svc->SetCellValue(doc_id, "/grids[1]/#comment[1]", "", "edited sibling");
    REQUIRE(r_edit_row.success);
    REQUIRE(r_edit_row.content.find("<!--edited sibling-->") != std::string::npos);

    auto r_move_cm = svc->MoveNodes(doc_id, {"/grids[1]/#comment[1]"}, "/grids[1]/regular[1]", "before", false);
    REQUIRE(r_move_cm.success);
    REQUIRE(r_move_cm.content.find("<!--edited sibling-->") < r_move_cm.content.find("locationId=\"a\""));

    xve::GridDeleteTarget del_row;
    del_row.row_node_ids = {"/grids[1]/#comment[1]"};
    auto r_del_row = svc->DeleteNodes(doc_id, del_row);
    REQUIRE(r_del_row.success);
    REQUIRE(r_del_row.content.find("<!--") == std::string::npos);
}
