// Least-privilege roles of the managed identity, each on one resource only.
// Also returns the address of the model, because it is the place where it is known to exist.

@description('Object ID of the managed identity.')
param principalId string

@description('Name of the storage account.')
param storageAccountName string

@description('Name of the model resource.')
param modelAccountName string

@description('Name of the Application Insights resource.')
param applicationInsightsName string

var roles = {
  // The Functions host and the code package need Owner on blobs (Microsoft's documented role for this storage).
  storageBlobDataOwner: 'b7e6dc6d-f1e8-4753-8033-0f276bb0955b'
  storageTableDataContributor: '0a9a7e1f-b9d0-4cc4-a60d-0319b160aaa3'
  cognitiveServicesOpenAIUser: '5e0bd9bd-7b93-4f28-af87-19fc36ad61bd'
  monitoringMetricsPublisher: '3913510d-42f4-4e42-8a64-420c390055eb'
}

resource storage 'Microsoft.Storage/storageAccounts@2025-08-01' existing = {
  name: storageAccountName
}

resource model 'Microsoft.CognitiveServices/accounts@2026-09-01' existing = {
  name: modelAccountName
}

resource applicationInsights 'Microsoft.Insights/components@2020-02-02' existing = {
  name: applicationInsightsName
}

resource storageRoles 'Microsoft.Authorization/roleAssignments@2022-04-01' = [
  for role in [roles.storageBlobDataOwner, roles.storageTableDataContributor]: {
    name: guid(storage.id, principalId, role)
    scope: storage
    properties: {
      principalId: principalId
      principalType: 'ServicePrincipal'
      roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', role)
    }
  }
]

resource modelRole 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(model.id, principalId, roles.cognitiveServicesOpenAIUser)
  scope: model
  properties: {
    principalId: principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId(
      'Microsoft.Authorization/roleDefinitions',
      roles.cognitiveServicesOpenAIUser
    )
  }
}

resource logRole 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(applicationInsights.id, principalId, roles.monitoringMetricsPublisher)
  scope: applicationInsights
  properties: {
    principalId: principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId(
      'Microsoft.Authorization/roleDefinitions',
      roles.monitoringMetricsPublisher
    )
  }
}

// Microsoft documents the model interface on the "openai" form of the resource address.
output modelEndpoint string = replace(model.properties.endpoint, '.cognitiveservices.', '.openai.')
output modelResourceId string = model.id
