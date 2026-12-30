// Helpdesk AI backend: complete installation in the customer's own subscription, one resource group.
// The app starts it with the rights of the signed-in administrator and reads the result by itself. Nobody copies a code.

targetScope = 'resourceGroup'

metadata name = 'Helpdesk AI backend'
metadata description = 'Installs or updates the helpdesk AI backend. Needs Owner, or Contributor plus a role that can assign roles, on the resource group.'

// ---------- Parameters ----------

@description('New = first installation or a repeat of it. Update = keep region, model and limits of the existing installation.')
@allowed([
  'New'
  'Update'
])
param installationType string = 'New'

@description('Organization, site and API of this installation. The app creates it. It starts with HDIN1 and holds no secret.')
@minLength(100)
param installCode string

@description('Main Azure region: function app, storage, logs and identity.')
param location string = resourceGroup().location

@description('Region of the model resource. Only regions from the table in regions.json are tested.')
param modelLocation string = resourceGroup().location

@description('Where questions and article text may be processed. DataZoneStandard = inside the zone (US, EU or Asia Pacific) of the model region. GlobalStandard = any region. No default, because it is a data protection decision.')
param processingScope string

@description('Chat model. gpt-6-luna is the default; gpt-5-mini is the choice for subscriptions without quota for it.')
param chatModel string = 'gpt-6-luna'

@description('Chat capacity in units of 1,000 tokens per minute.')
@minValue(1)
@maxValue(1000)
param chatCapacity int = 50

@description('Largest number of questions per month. The helpdesk administrator can lower the limit in the app, but never raise it above this value.')
@minValue(0)
@maxValue(1000000)
param monthlyQuestionCeiling int = 1000

@description('Starting value for questions per user and day. The helpdesk administrator can change it in the app.')
@minValue(1)
@maxValue(200)
param dailyQuestionsPerUser int = 30

@description('Function instances that always run. 0 costs least; 1 avoids the slow first answer.')
@minValue(0)
@maxValue(5)
param alwaysReadyInstances int = 0

@description('Days to keep technical logs.')
@minValue(30)
@maxValue(730)
param logRetentionDays int = 30

@description('Largest log volume per day in GB. When it is reached, logging stops until the next day.')
param dailyLogCapGb string = '0.5'

@description('E-mail address for budget and security alerts. Leave empty for none.')
param alertEmail string = ''

@description('Monthly budget in the billing currency. It sends an e-mail; it does not stop spending. 0 = none.')
@minValue(0)
@maxValue(9999999)
param monthlyBudget int = 0

@description('First day of the current month. Leave the default.')
param budgetStartDate string = utcNow('yyyy-MM-01')

@description('Add a lock against accidental deletion of the resource group content.')
param protectFromDeletion bool = true

@description('Optional short text that makes the resource names different. Needed when you reinstall in the same resource group within 48 hours after removal.')
@maxLength(6)
param nameSuffix string = ''

@description('Base address of this release. Leave the default.')
param _artifactsLocation string = deployment().properties.templateLink.uri

@description('Access token for the base address, if it needs one. Leave empty.')
@secure()
param _artifactsLocationSasToken string = ''

// ---------- Fixed values ----------

var backend = loadJsonContent('backend.json')

// Regions of each data zone. The list of the default model holds every region that the form offers for a zone.
var dataZones = loadJsonContent('regions.json', '$.chatModels[\'gpt-6-luna\'].dataZone')

var isUpdate = installationType == 'Update'

// The install code is <prefix>.<base64 of JSON>.<length of the middle part>. Each fault stops before anything is created.
var codeParts = split(trim(installCode), '.')
var codeIsComplete = length(codeParts) == 3 && codeParts[0] == 'HDIN1' && codeParts[?2] == string(length(codeParts[?1] ?? ''))
var decodedCode = codeIsComplete
  ? base64ToJson(codeParts[1])
  : fail('The install code is not complete. Copy it again from the app: it starts with HDIN1 and ends with a number.')
var install = toLower(decodedCode.tenantId) != toLower(tenant().tenantId)
  ? fail('The install code belongs to another Microsoft Entra tenant. Choose a subscription in the same tenant as your SharePoint.')
  : !startsWith(toLower(decodedCode.origin), 'https://') || !endsWith(toLower(decodedCode.origin), '.sharepoint.com')
      ? fail('The SharePoint address in the install code is not valid. Create a new install code in the app.')
      : decodedCode

// Every resource name depends on the check above, so a wrong code stops the deployment before anything is created.
var nameToken = empty(install.tenantId) ? '' : uniqueString(subscription().id, resourceGroup().id, nameSuffix)
var prefix = backend.resourcePrefix
var names = {
  applicationInsights: 'appi-${prefix}-${nameToken}'
  functionApp: 'func-${prefix}-${nameToken}'
  identity: 'id-${prefix}-${nameToken}'
  model: 'ai-${prefix}-${nameToken}'
  plan: 'plan-${prefix}-${nameToken}'
  storage: 'st${take(replace(prefix, '-', ''), 8)}${nameToken}'
  workspace: 'log-${prefix}-${nameToken}'
}
var chatDeploymentName = 'chat'

// The person who installs may change the settings of the assistant in the app. An update adds the person who runs it.
var administrator = toLower(deployer().objectId)

var tags = { product: backend.productTag }

var newInstallationRecord = string({
  location: location
  ceiling: monthlyQuestionCeiling
  daily: dailyQuestionsPerUser
  ready: alwaysReadyInstances
  logDays: logRetentionDays
  logCap: dailyLogCapGb
})

// ---------- Resources ----------

module record 'modules/record.bicep' = if (isUpdate) {
  params: { identityName: names.identity }
}

var choices = isUpdate
  ? {
      location: record!.outputs.location
      monthlyQuestionCeiling: record!.outputs.monthlyQuestionCeiling
      dailyQuestionsPerUser: record!.outputs.dailyQuestionsPerUser
      alwaysReadyInstances: record!.outputs.alwaysReadyInstances
      logRetentionDays: record!.outputs.logRetentionDays
      dailyLogCapGb: record!.outputs.dailyLogCapGb
      installationRecord: record!.outputs.installationRecord
      // Six object IDs are the most that fit into one tag.
      administrators: take(union([administrator], record!.outputs.administrators), 6)
    }
  : {
      location: location
      monthlyQuestionCeiling: monthlyQuestionCeiling
      dailyQuestionsPerUser: dailyQuestionsPerUser
      alwaysReadyInstances: alwaysReadyInstances
      logRetentionDays: logRetentionDays
      dailyLogCapGb: dailyLogCapGb
      installationRecord: newInstallationRecord
      administrators: [administrator]
    }

module identity 'modules/identity.bicep' = {
  params: {
    location: choices.location
    name: names.identity
    tags: tags
    installationRecord: choices.installationRecord
    administrators: choices.administrators
  }
}

module monitoring 'modules/monitoring.bicep' = {
  params: {
    location: choices.location
    workspaceName: names.workspace
    applicationInsightsName: names.applicationInsights
    tags: tags
    retentionDays: choices.logRetentionDays
    dailyCapGb: choices.dailyLogCapGb
  }
}

module storage 'modules/storage.bicep' = {
  params: {
    location: choices.location
    name: names.storage
    tags: tags
  }
}

// An update leaves the model deployments alone, so it can never put back an older model version (az-6).
module model 'modules/model.bicep' = if (!isUpdate) {
  params: {
    location: modelLocation
    name: names.model
    tags: tags
    processingScope: processingScope
    chatModel: { name: chatModel, version: backend.chatModels[chatModel] }
    chatCapacity: chatCapacity
    chatDeploymentName: chatDeploymentName
  }
}

module access 'modules/access.bicep' = {
  params: {
    principalId: identity.outputs.principalId
    storageAccountName: storage.outputs.name
    modelAccountName: names.model
    applicationInsightsName: monitoring.outputs.applicationInsightsName
  }
  dependsOn: [model]
}

module functionApp 'modules/function.bicep' = {
  params: {
    location: choices.location
    name: names.functionApp
    planName: names.plan
    tags: tags
    install: install
    allowedClientIds: backend.allowedClientIds
    administrators: choices.administrators
    identityId: identity.outputs.id
    identityClientId: identity.outputs.clientId
    storageAccountName: storage.outputs.name
    tableEndpoint: storage.outputs.tableEndpoint
    packageContainerUrl: storage.outputs.packageContainerUrl
    modelEndpoint: access.outputs.modelEndpoint
    modelResourceId: access.outputs.modelResourceId
    chatDeploymentName: chatDeploymentName
    applicationInsightsConnectionString: monitoring.outputs.connectionString
    monthlyQuestionCeiling: choices.monthlyQuestionCeiling
    dailyQuestionsPerUser: choices.dailyQuestionsPerUser
    alwaysReadyInstances: choices.alwaysReadyInstances
  }
}

module code 'modules/code.bicep' = {
  params: {
    functionAppName: functionApp.outputs.name
    packageUri: uri(_artifactsLocation, 'released-package.zip${_artifactsLocationSasToken}')
  }
}

module guard 'modules/guard.bicep' = {
  params: {
    alertEmail: alertEmail
    monthlyBudget: monthlyBudget
    budgetStartDate: budgetStartDate
    protectFromDeletion: protectFromDeletion
    nameToken: nameToken
    tags: tags
    createBudget: !isUpdate
  }
  dependsOn: [code]
}

// ---------- Result ----------

var connection = base64(string({
  v: 1
  endpoint: 'https://${functionApp.outputs.hostName}'
  tenantId: install.tenantId
  appId: install.appId
  siteId: install.siteId
  libraryId: install.libraryId
  identityId: identity.outputs.principalId
  subscriptionId: subscription().subscriptionId
  resourceGroup: resourceGroup().name
  region: choices.location
  backend: backend.backendVersion
  contract: backend.contractVersion
}))

@description('The app reads this text by itself and writes it to its settings. It holds no secret.')
output connectionCode string = 'HDAI1.${connection}.${length(connection)}'

@description('Address of the backend.')
output endpoint string = 'https://${functionApp.outputs.hostName}'

@description('Name of the function app, needed for code updates.')
output functionAppName string = functionApp.outputs.name

@description('Where questions may be processed: eu, us, apac, global or unknown. The app reads it, so that nobody has to choose it twice.')
output processingArea string = isUpdate
  ? 'unknown'
  : processingScope == 'GlobalStandard'
      ? 'global'
      : first(map(filter(items(dataZones), zone => contains(zone.value, toLower(modelLocation))), zone => zone.key)) ?? 'unknown'
