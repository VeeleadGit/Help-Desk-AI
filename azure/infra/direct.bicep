// Installation from a link ("Deploy to Azure"): a short form in the Azure portal, and nothing to copy from the app.
// It calls main.bicep, so both ways create the same resources. Afterwards the administrator selects
// "Use the existing installation" in the app, which reads the addresses from this deployment.

targetScope = 'resourceGroup'

@description('Address of your SharePoint, for example https://contoso.sharepoint.com. The address of the helpdesk site works too.')
@minLength(20)
param sharePointAddress string

@description('Azure region for all services. Questions are processed only inside the zone of this region: Asia Pacific, EU or US.')
@allowed([
  'australiaeast'
  'japaneast'
  'koreacentral'
  'southeastasia'
  'southindia'
  'francecentral'
  'germanywestcentral'
  'italynorth'
  'polandcentral'
  'spaincentral'
  'swedencentral'
  'westeurope'
  'centralus'
  'eastus'
  'eastus2'
  'northcentralus'
  'southcentralus'
  'westus'
  'westus3'
])
param aiServicesRegion string

@description('Largest number of questions per month. It limits the cost of the AI model.')
@minValue(0)
@maxValue(1000000)
param questionsPerMonth int = 1000

@description('E-mail address for budget and security alerts. Leave empty for none.')
param alertEmail string = ''

@description('Monthly budget in the billing currency. It sends an e-mail; it does not stop spending. 0 = none.')
@minValue(0)
@maxValue(9999999)
param monthlyBudget int = 0

@description('Add a lock against accidental deletion.')
param protectFromDeletion bool = true

var direct = loadJsonContent('direct.json')

var host = split(replace(toLower(trim(sharePointAddress)), 'https://', ''), '/')[0]
var sharePointHost = endsWith(host, '.sharepoint.com') && length(split(host, '.')) == 3 && !endsWith(host, '-admin.sharepoint.com')
  ? host
  : fail('The SharePoint address is not valid. Enter it like https://contoso.sharepoint.com.')

// Zeros instead of a site and a library: the installation serves every helpdesk site of this SharePoint. The app knows this form.
var none = '00000000-0000-0000-0000-000000000000'
var installData = base64(string({
  v: 1
  tenantId: tenant().tenantId
  appId: direct.apiAppId
  siteId: '${sharePointHost},${none},${none}'
  libraryId: none
  origin: 'https://${sharePointHost}'
}))

module installation 'main.bicep' = {
  params: {
    // The compiler cannot know the length of the encoded text; it is always about 300 characters.
    #disable-next-line BCP334
    installCode: 'HDIN1.${installData}.${length(installData)}'
    location: aiServicesRegion
    modelLocation: aiServicesRegion
    processingScope: 'DataZoneStandard'
    monthlyQuestionCeiling: questionsPerMonth
    alertEmail: trim(alertEmail)
    monthlyBudget: monthlyBudget
    protectFromDeletion: protectFromDeletion
    _artifactsLocation: direct.filesUrl
    _artifactsLocationSasToken: ''
  }
}

@description('Address of the backend. The app finds it by itself: AI assistant > Use the existing installation.')
output endpoint string = installation.outputs.endpoint
