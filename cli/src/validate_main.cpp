#include "xmlvisualeditor/services/file_service.h"
#include "xmlvisualeditor/services/schema_service.h"
#include "xmlvisualeditor/services/service_container.h"
#include "xmlvisualeditor/services/validation_service.h"

#include <filesystem>
#include <iostream>
#include <string>

int main(int argc, char* argv[]) {
    if (argc < 2) {
        std::cerr << "Usage: xve-validate <file.xml> [--schema <file.xsd>]" << std::endl;
        return 2;
    }

    std::filesystem::path xml_path = argv[1];
    std::filesystem::path schema_path;

    for (int i = 2; i < argc; ++i) {
        std::string arg = argv[i];
        if (arg == "--schema" && i + 1 < argc) {
            schema_path = argv[++i];
        } else {
            std::cerr << "Unknown argument: " << arg << std::endl;
            std::cerr << "Usage: xve-validate <file.xml> [--schema <file.xsd>]" << std::endl;
            return 2;
        }
    }

    xve::ServiceContainer container;
    container.Initialize();
    auto* file_service = container.GetFileService();
    auto* schema_service = container.GetSchemaService();
    auto* val_service = container.GetValidationService();

    auto xml_content = file_service->ReadFile(xml_path);
    if (!xml_content) {
        std::cerr << "Error: " << xml_content.error() << std::endl;
        container.Shutdown();
        return 2;
    }

    std::vector<xve::Diagnostic> diagnostics;
    if (!schema_path.empty()) {
        const std::string schema_id = "cli_schema";
        if (!schema_service->LoadSchemaFromFile(schema_id, schema_path.string())) {
            std::cerr << "Error: Failed to load XSD schema: " << schema_path.string() << std::endl;
            container.Shutdown();
            return 2;
        }
        diagnostics = val_service->ValidateAgainstSchema(*xml_content, schema_id);
    } else {
        diagnostics = val_service->ValidateWellFormedness(*xml_content);
    }

    bool has_error = false;
    for (const auto& d : diagnostics) {
        if (d.severity == "error") {
            has_error = true;
        }
        std::cerr << xml_path.string() << ":" << d.line << ":" << d.column << ": "
                  << d.severity << ": " << d.message << std::endl;
    }

    container.Shutdown();
    if (has_error) {
        return 1;
    }
    std::cout << "OK: " << xml_path.string() << std::endl;
    return 0;
}
