// Microsoft Foundry resource with one chat deployment. Sign-in by identity only.

@description('Azure region of the model resource. It can differ from the main region.')
param location string

@description('Name of the resource. Also used as its address.')
param name string

@description('Tags for the resource.')
param tags object

@description('Where text may be processed: inside the data zone of the region, or anywhere.')
@allowed([
  'DataZoneStandard'
  'GlobalStandard'
])
param processingScope string

@description('Chat model: name and version.')
param chatModel object

@description('Chat capacity in units of 1,000 tokens per minute.')
param chatCapacity int

@description('Name of the chat deployment.')
param chatDeploymentName string

resource account 'Microsoft.CognitiveServices/accounts@2026-09-01' = {
  name: name
  location: location
  tags: tags
  kind: 'AIServices'
  sku: { name: 'S0' }
  properties: {
    customSubDomainName: name
    disableLocalAuth: true
    publicNetworkAccess: 'Enabled'
    storedCompletionsDisabled: true
  }
}

resource chat 'Microsoft.CognitiveServices/accounts/deployments@2026-09-01' = {
  parent: account
  name: chatDeploymentName
  sku: {
    name: processingScope
    capacity: chatCapacity
  }
  properties: {
    model: {
      format: 'OpenAI'
      name: chatModel.name
      version: chatModel.version
    }
    versionUpgradeOption: 'OnceNewDefaultVersionAvailable'
  }
}
