#pragma once

#include <memory>

namespace xve {

class IDocumentService;
class IFileService;
class IGridEditService;
class IGridViewService;
class IValidationService;
class ISchemaService;
class ISchemaGraphService;
class IHelperDataService;

class ServiceContainer {
public:
    ServiceContainer();
    ~ServiceContainer();

    ServiceContainer(const ServiceContainer&) = delete;
    ServiceContainer& operator=(const ServiceContainer&) = delete;

    void Initialize();
    void Shutdown();
    bool IsInitialized() const;

    IDocumentService* GetDocumentService();
    IFileService* GetFileService();
    IValidationService* GetValidationService();
    ISchemaService* GetSchemaService();
    ISchemaGraphService* GetSchemaGraphService();
    IHelperDataService* GetHelperDataService();
    IGridViewService* GetGridViewService();
    IGridEditService* GetGridEditService();

private:
    struct Impl;
    std::unique_ptr<Impl> impl_;
};

}  // namespace xve
