// Reads the choices of an existing installation from the tag on the managed identity. Used only for an update.

@description('Name of the existing managed identity.')
param identityName string

resource identity 'Microsoft.ManagedIdentity/userAssignedIdentities@2024-11-30' existing = {
  name: identityName
}

var record = json(identity.?tags.?installation ?? fail('No installation was found in this resource group. Choose the resource group and the name suffix of the first installation.'))

output location string = record.location
output monthlyQuestionCeiling int = record.ceiling
output dailyQuestionsPerUser int = record.daily
output alwaysReadyInstances int = record.ready
output logRetentionDays int = record.logDays
output dailyLogCapGb string = record.logCap
output installationRecord string = identity.?tags.?installation ?? ''
output administrators string[] = split(identity.?tags.?administrators ?? '', ',')
