#include "xmlvisualeditor/core/document.h"
#include "xmlvisualeditor/schema/schema_validator.h"
#include "xmlvisualeditor/services/document_service.h"
#include "xmlvisualeditor/services/schema_service.h"
#include "xmlvisualeditor/services/validation_service_impl.h"

#include "well_formedness_checker.h"

namespace xve {

ValidationServiceImpl::ValidationServiceImpl(IDocumentService* document_service, ISchemaService* schema_service)
    : document_service_(document_service), schema_service_(schema_service) {}

auto ValidationServiceImpl::ValidateWellFormedness(std::string_view xml_content) -> std::vector<Diagnostic> {
    auto [doc, result] = Document::ParseString(xml_content);
    if (!result.diagnostics.empty()) {
        return std::move(result.diagnostics);
    }
    return CheckStrictWellFormedness(xml_content);
}

auto ValidationServiceImpl::ValidateDocument(const std::string& doc_id) -> std::vector<Diagnostic> {
    if (!document_service_) {
        return {{0, 0, "Document service not available", "error"}};
    }

    auto content = document_service_->GetDocumentContent(doc_id);
    if (!content) {
        return {{0, 0, "Document not found: " + doc_id, "error"}};
    }

    return ValidateWellFormedness(*content);
}

auto ValidationServiceImpl::ValidateAgainstSchema(std::string_view xml_content, const std::string& schema_id)
    -> std::vector<Diagnostic> {
    auto well_formedness = ValidateWellFormedness(xml_content);
    bool has_error = false;
    for (const auto& d : well_formedness) {
        if (d.severity == "error") {
            has_error = true;
            break;
        }
    }
    if (has_error) {
        return well_formedness;
    }

    if (!schema_service_ || !schema_service_->IsSchemaLoaded(schema_id)) {
        well_formedness.push_back({0, 0, "Schema not loaded: " + schema_id, "info"});
        return well_formedness;
    }

    auto schema_diags = SchemaValidator::Validate(xml_content, *schema_service_, schema_id);
    well_formedness.insert(well_formedness.end(), std::make_move_iterator(schema_diags.begin()),
                           std::make_move_iterator(schema_diags.end()));
    return well_formedness;
}

}  // namespace xve
