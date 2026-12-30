// Cost warning, alerts on risky changes, and protection against accidental deletion.

@description('E-mail address for alerts. Empty = no alerts and no budget.')
param alertEmail string

@description('Monthly budget in the billing currency of the subscription. 0 = no budget.')
param monthlyBudget int

@description('First day of the month in which the budget starts.')
param budgetStartDate string

@description('Prevents deletion until the lock is removed.')
param protectFromDeletion bool

@description('Short text used in resource names.')
param nameToken string

@description('Tags for the resources.')
param tags object

@description('Create the budget. False for an update, because the start date of a budget cannot be changed.')
param createBudget bool

var hasEmail = !empty(alertEmail)

resource budget 'Microsoft.Consumption/budgets@2026-06-01' = if (hasEmail && monthlyBudget > 0 && createBudget) {
  name: 'budget-${nameToken}'
  properties: {
    category: 'Cost'
    amount: monthlyBudget
    timeGrain: 'Monthly'
    timePeriod: { startDate: budgetStartDate }
    notifications: {
      actual80: {
        enabled: true
        operator: 'GreaterThanOrEqualTo'
        threshold: 80
        thresholdType: 'Actual'
        contactEmails: [alertEmail]
      }
      forecast100: {
        enabled: true
        operator: 'GreaterThanOrEqualTo'
        threshold: 100
        thresholdType: 'Forecasted'
        contactEmails: [alertEmail]
      }
    }
  }
}

resource recipients 'Microsoft.Insights/actionGroups@2023-01-01' = if (hasEmail) {
  name: 'ag-${nameToken}'
  location: 'global'
  tags: tags
  properties: {
    enabled: true
    groupShortName: 'helpdesk-ai'
    emailReceivers: [
      {
        name: 'administrator'
        emailAddress: alertEmail
        useCommonAlertSchema: true
      }
    ]
  }
}

// Whoever can deploy code or use the identity could read the questions of users, so these changes raise an alert (T14).
resource riskyChanges 'Microsoft.Insights/activityLogAlerts@2026-01-01' = if (hasEmail) {
  name: 'alert-risky-changes-${nameToken}'
  location: 'global'
  tags: tags
  properties: {
    enabled: true
    description: 'Code, settings, identity use or access rights of the helpdesk AI backend were changed.'
    scopes: [resourceGroup().id]
    condition: {
      allOf: [
        {
          field: 'category'
          equals: 'Administrative'
        }
        {
          field: 'status'
          equals: 'Succeeded'
        }
        {
          anyOf: [
            { field: 'operationName', equals: 'Microsoft.Web/sites/write' }
            { field: 'operationName', equals: 'Microsoft.Web/sites/config/write' }
            { field: 'operationName', equals: 'Microsoft.Web/sites/extensions/write' }
            { field: 'operationName', equals: 'Microsoft.ManagedIdentity/userAssignedIdentities/assign/action' }
            { field: 'operationName', equals: 'Microsoft.Authorization/roleAssignments/write' }
          ]
        }
      ]
    }
    actions: {
      actionGroups: [{ actionGroupId: recipients.id }]
    }
  }
}

resource lock 'Microsoft.Authorization/locks@2020-05-01' = if (protectFromDeletion) {
  name: 'helpdesk-do-not-delete'
  properties: {
    level: 'CanNotDelete'
    notes: 'Protects the helpdesk AI backend. Before removal: disconnect in the app, then delete this lock.'
  }
}
