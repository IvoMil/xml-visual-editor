#include "xmlvisualeditor/jsonrpc/jsonrpc_server.h"
#include "xmlvisualeditor/jsonrpc/jsonrpc_types.h"
#include "xmlvisualeditor/jsonrpc/method_handlers.h"
#include "xmlvisualeditor/services/document_service.h"
#include "xmlvisualeditor/services/schema_service.h"
#include "xmlvisualeditor/services/service_container.h"

#include <nlohmann/json.hpp>

#include <catch2/catch_test_macros.hpp>

#include <string>
#include <variant>

using namespace xve;

namespace {

constexpr const char* kSimpleXsd = R"xsd(<?xml version="1.0" encoding="UTF-8"?>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
  <xs:simpleType name="ColorEnum">
    <xs:restriction base="xs:string">
      <xs:enumeration value="red"/>
      <xs:enumeration value="blue"/>
    </xs:restriction>
  </xs:simpleType>
  <xs:complexType name="ItemType">
    <xs:sequence>
      <xs:element name="title" type="xs:string"/>
      <xs:element name="color" type="ColorEnum" minOccurs="0"/>
    </xs:sequence>
    <xs:attribute name="id" type="xs:string" use="required"/>
  </xs:complexType>
  <xs:element name="catalog">
    <xs:complexType>
      <xs:sequence>
        <xs:element name="item" type="ItemType" maxOccurs="unbounded"/>
      </xs:sequence>
    </xs:complexType>
  </xs:element>
</xs:schema>
)xsd";

constexpr const char* kSimpleXml = R"xml(<?xml version="1.0" encoding="UTF-8"?>
<catalog>
  <!-- note -->
  <item id="1"><title>First</title><color>red</color></item>
  <item id="2"><title>Second</title></item>
</catalog>
)xml";

auto MakeReq(const std::string& method, const nlohmann::json& params, int id = 1) -> JsonRpcRequest {
    return JsonRpcRequest{.jsonrpc = "2.0", .method = method, .params = params, .id = id};
}

void RegisterAll(JsonRpcServer& server) {
    RegisterDocumentHandlers(server);
    RegisterValidationHandlers(server);
    RegisterSchemaHandlers(server);
    RegisterHelperHandlers(server);
    RegisterGridViewHandlers(server);
    RegisterGridEditHandlers(server);
}

}  // namespace

TEST_CASE("ParseJsonRpcRequest rejects non-object params with InvalidParams", "[jsonrpc][hardening]") {
    auto r1 = ParseJsonRpcRequest(R"({"jsonrpc":"2.0","id":1,"method":"document.close","params":null})");
    REQUIRE(std::holds_alternative<JsonRpcResponse>(r1));
    CHECK(std::get<JsonRpcResponse>(r1).error->code == static_cast<int>(JsonRpcErrorCode::kInvalidParams));

    auto r2 = ParseJsonRpcRequest(R"({"jsonrpc":"2.0","id":2,"method":"document.close","params":[1,2]})");
    REQUIRE(std::holds_alternative<JsonRpcResponse>(r2));
    CHECK(std::get<JsonRpcResponse>(r2).error->code == static_cast<int>(JsonRpcErrorCode::kInvalidParams));
}

TEST_CASE("JsonRpcServer maps nlohmann::json::type_error to InvalidParams instead of InternalError",
          "[jsonrpc][hardening]") {
    ServiceContainer container;
    container.Initialize();
    JsonRpcServer server(container);
    RegisterAll(server);

    // Passing numeric schema_id where string is expected must return -32602 InvalidParams, not -32603.
    auto resp = server.HandleRequest(MakeReq("schema.getGraphOverview", {{"schema_id", 12345}}));
    REQUIRE(resp.error.has_value());
    CHECK(resp.error->code == static_cast<int>(JsonRpcErrorCode::kInvalidParams));

    container.Shutdown();
}

TEST_CASE("DocumentService upserts valid XML, rejects malformed XML, and removes on CloseDocument",
          "[services][hardening]") {
    ServiceContainer container;
    container.Initialize();
    auto* docs = container.GetDocumentService();
    REQUIRE(docs != nullptr);

    // Upsert path (used by VS Code integration via URI doc_id)
    CHECK(docs->UpdateDocumentContent("file:///upsert.xml", "<a v=\"1\"/>"));
    CHECK(docs->GetDocument("file:///upsert.xml") != nullptr);
    // Malformed XML must be rejected without clobbering existing document
    CHECK_FALSE(docs->UpdateDocumentContent("file:///upsert.xml", "<a unclosed"));
    CHECK(docs->GetDocument("file:///upsert.xml") != nullptr);
    // CloseDocument releases document cleanly
    docs->CloseDocument("file:///upsert.xml");
    CHECK(docs->GetDocument("file:///upsert.xml") == nullptr);

    container.Shutdown();
}

TEST_CASE("SchemaDocView pins parsed XSD lifetime safely across UnloadSchema", "[schema][hardening]") {
    ServiceContainer container;
    container.Initialize();
    auto* schemas = container.GetSchemaService();
    REQUIRE(schemas != nullptr);

    const std::string sid = "hardening_schema";
    REQUIRE(schemas->LoadSchemaFromString(sid, kSimpleXsd));
    auto views = schemas->GetLoadedDocViews(sid);
    REQUIRE(views.size() == 1);
    REQUIRE(views[0].owner != nullptr);

    // Unloading the schema must not invalidate already-acquired SchemaDocView snapshots.
    schemas->UnloadSchema(sid);
    CHECK_FALSE(schemas->IsSchemaLoaded(sid));
    CHECK(std::string_view(views[0].root.name()) == "xs:schema");

    container.Shutdown();
}

TEST_CASE("Helper, GridView raw fast-path, Schema Graph, and GridEdit JSON-RPC handlers round-trip cleanly",
          "[jsonrpc][integration]") {
    ServiceContainer container;
    container.Initialize();
    JsonRpcServer server(container);
    RegisterAll(server);

    const std::string doc_id = container.GetDocumentService()->OpenDocumentFromString(kSimpleXml);
    const std::string schema_id = "integration_schema";
    REQUIRE_FALSE(doc_id.empty());
    REQUIRE(container.GetSchemaService()->LoadSchemaFromString(schema_id, kSimpleXsd));

    // 1. helper.* handlers (all 5)
    auto el_panel = server.HandleRequest(MakeReq("helper.getElementsPanelData", {
        {"schema_id", schema_id},
        {"doc_id", doc_id},
        {"element_name", "item"},
        {"element_path", {"catalog", "item"}},
    }));
    REQUIRE(el_panel.result.has_value());
    CHECK(el_panel.result->contains("content_model"));

    auto attr_panel = server.HandleRequest(MakeReq("helper.getAttributesPanelData", {
        {"schema_id", schema_id},
        {"doc_id", doc_id},
        {"element_name", "item"},
        {"element_path", {"catalog", "item"}},
    }));
    REQUIRE(attr_panel.result.has_value());
    CHECK(attr_panel.result->contains("attributes"));

    auto node_details = server.HandleRequest(MakeReq("helper.getNodeDetails", {
        {"schema_id", schema_id},
        {"doc_id", doc_id},
        {"element_name", "color"},
        {"element_path", {"catalog", "item", "color"}},
    }));
    REQUIRE(node_details.result.has_value());
    CHECK((*node_details.result)["name"] == "color");

    auto ins_el = server.HandleRequest(MakeReq("helper.insertElement", {
        {"doc_id", doc_id},
        {"schema_id", schema_id},
        {"parent_path", {"catalog"}},
        {"element_name", "item"},
    }));
    REQUIRE(ins_el.result.has_value());
    CHECK((*ins_el.result)["success"] == true);
    CHECK(ins_el.result->contains("content"));

    auto ins_req = server.HandleRequest(MakeReq("helper.insertRequiredChildren", {
        {"doc_id", doc_id},
        {"schema_id", schema_id},
        {"element_path", {"catalog", "item"}},
    }));
    REQUIRE(ins_req.result.has_value());
    CHECK((*ins_req.result)["success"] == true);
    CHECK(ins_req.result->contains("new_content"));

    // 2. gridView.getTreeData raw fast-path
    auto grid_tree = server.HandleRequest(MakeReq("gridView.getTreeData", {{"documentId", doc_id}}));
    REQUIRE(grid_tree.result.has_value());
    CHECK((*grid_tree.result)["name"] == "catalog");

    // 3. schema.* graph & enum handlers
    auto enums = server.HandleRequest(MakeReq("schema.getEnumerationValues", {
        {"schema_id", schema_id},
        {"type_name", "ColorEnum"},
    }));
    REQUIRE(enums.result.has_value());
    CHECK((*enums.result)["values"].size() == 2);

    auto search = server.HandleRequest(MakeReq("schema.searchGraphSymbols", {
        {"schema_id", schema_id},
        {"query", "ItemType"},
    }));
    REQUIRE(search.result.has_value());
    CHECK_FALSE((*search.result)["hits"].empty());

    auto init_sample = server.HandleRequest(MakeReq("schema.getSampleXmlInitData", {
        {"schema_id", schema_id},
    }));
    REQUIRE(init_sample.result.has_value());
    CHECK((*init_sample.result)["rootElements"].size() == 1);

    // 4. gridEdit.* handlers: comment "--" sanitization & paste with <?xml ...?> declaration
    auto edit_comment = server.HandleRequest(MakeReq("gridEdit.setCellValue", {
        {"documentId", doc_id},
        {"rowNodeId", "/catalog/#comment[1]"},
        {"columnId", ""},
        {"value", "bad--comment-"},
    }));
    REQUIRE(edit_comment.result.has_value());
    CHECK((*edit_comment.result)["success"] == true);
    const std::string after_comment = (*edit_comment.result)["content"].get<std::string>();
    CHECK(after_comment.find("bad--comment") == std::string::npos);

    auto paste_decl = server.HandleRequest(MakeReq("gridEdit.pasteXml", {
        {"documentId", doc_id},
        {"xmlText", "<?xml version=\"1.0\" encoding=\"UTF-8\"?><item id=\"3\"><title>Third</title></item>"},
        {"targetRowNodeId", "/catalog/item[2]"},
        {"targetColumnId", ""},
        {"position", "after"},
    }));
    REQUIRE(paste_decl.result.has_value());
    CHECK((*paste_decl.result)["success"] == true);
    CHECK((*paste_decl.result)["content"].get<std::string>().find("Third") != std::string::npos);

    auto hints = server.HandleRequest(MakeReq("gridEdit.getCellSchemaHints", {
        {"schemaId", schema_id},
        {"elementPath", {"catalog", "item", "color"}},
        {"attrName", ""},
    }));
    REQUIRE(hints.result.has_value());
    CHECK((*hints.result)["enumValues"].size() == 2);

    container.Shutdown();
}
