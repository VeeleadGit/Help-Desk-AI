// Loads one released code package into the function app. Changes nothing else.

@description('Name of the function app.')
param functionAppName string

@description('Address of released-package.zip. Secure, because it can carry an access token.')
@secure()
param packageUri string

resource app 'Microsoft.Web/sites@2025-03-01' existing = {
  name: functionAppName
}

resource code 'Microsoft.Web/sites/extensions@2025-03-01' = {
  parent: app
  name: 'onedeploy'
  #disable-next-line BCP187 // Documented for this plan; the type description lacks the property.
  properties: {
    packageUri: packageUri
    remoteBuild: false
  }
}
