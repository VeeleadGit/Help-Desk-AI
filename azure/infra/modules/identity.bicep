// The one managed identity of the backend.
// Its tags record the choices of the first installation and the administrators, so an update asks nothing.

@description('Azure region of the identity.')
param location string

@description('Name of the identity.')
param name string

@description('Tags for the resource.')
param tags object

@description('Installation record, a JSON text of at most 256 characters without any secret.')
@maxLength(256)
param installationRecord string

@description('Object IDs of the administrators, at most six: a tag holds 256 characters.')
@maxLength(6)
param administrators string[]

resource identity 'Microsoft.ManagedIdentity/userAssignedIdentities@2024-11-30' = {
  name: name
  location: location
  tags: union(tags, { installation: installationRecord, administrators: join(administrators, ',') })
}

output id string = identity.id
output principalId string = identity.properties.principalId
output clientId string = identity.properties.clientId
