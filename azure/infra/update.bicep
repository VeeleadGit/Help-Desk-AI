// Code-only update. Settings, models, limits and state stay as they are (architecture, section 15).

targetScope = 'resourceGroup'

metadata name = 'Helpdesk AI backend: code update'
metadata description = 'Replaces the code of an existing helpdesk AI backend. The previous version of this file is the way back.'

@description('Leave empty, unless a name suffix was entered at the first installation. Then enter the same text.')
@maxLength(6)
param nameSuffix string = ''

@description('Region of the resource group. Not used for new resources; code updates create none.')
param location string = resourceGroup().location

@description('Base address of this release. Leave the default.')
param _artifactsLocation string = deployment().properties.templateLink.uri

@description('Access token for the base address, if it needs one. Leave empty.')
@secure()
param _artifactsLocationSasToken string = ''

var backend = loadJsonContent('backend.json')

// The same rule as in main.bicep, so that the person who updates has no name to look up.
var nameToken = uniqueString(subscription().id, resourceGroup().id, nameSuffix)

module code 'modules/code.bicep' = {
  params: {
    functionAppName: 'func-${backend.resourcePrefix}-${nameToken}'
    packageUri: uri(_artifactsLocation, 'released-package.zip${_artifactsLocationSasToken}')
  }
}

output backendVersion string = backend.backendVersion
output region string = location
