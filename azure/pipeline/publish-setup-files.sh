#!/usr/bin/env bash
# Puts the signed setup files into a storage account of the publisher, where the app and Azure can read them.
# Run it in Azure Cloud Shell (Bash):   bash publish-setup-files.sh [region]
# The files hold no secret and no customer data, but everybody who knows the address can read them. The app needs them for every installation and update of the AI services. To remove them:
#   az group delete --name rg-helpdesk-hub-setup-files
set -euo pipefail
account="__ACCOUNT__"
group="rg-helpdesk-hub-setup-files"
region="${1:-westeurope}"
cd "$(dirname "$0")"

echo "Subscription:"
az account show --query "{name:name, id:id, tenant:tenantId}" --output table
echo "This creates the resource group $group in $region with one storage account ($account) that everybody can read."
read -r -p "Type yes to continue: " answer
[ "$answer" = yes ] || { echo "Nothing was changed."; exit 1; }

az provider register --namespace Microsoft.Storage --wait
az group create --name "$group" --location "$region" --output none
az storage account create --name "$account" --resource-group "$group" --location "$region" --sku Standard_LRS --kind StorageV2 \
  --https-only true --min-tls-version TLS1_2 --allow-blob-public-access true --output none
# The app in SharePoint and the Azure portal load the files from the browser.
az storage cors clear --services b --account-name "$account" --only-show-errors
az storage cors add --services b --methods GET HEAD --origins '*' --allowed-headers '*' --exposed-headers '*' --max-age 300 --account-name "$account" --only-show-errors
for container in files index; do
  az storage container create --name "$container" --account-name "$account" --public-access blob --auth-mode key --only-show-errors --output none
done
az storage blob upload-batch --destination files --source release --pattern '*/*' --account-name "$account" --auth-mode key --overwrite true --only-show-errors --output none
# The list goes last, after its signature.
az storage blob upload --container-name index --name release.json.sig --file release/release.json.sig --content-cache no-store --account-name "$account" --auth-mode key --overwrite true --only-show-errors --output none
az storage blob upload --container-name index --name release.json --file release/release.json --content-cache no-store --content-type application/json --account-name "$account" --auth-mode key --overwrite true --only-show-errors --output none

echo "Checking from outside ..."
for file in "index/release.json" "index/release.json.sig" "files/$(basename "$(ls -d release/*/)")/azuredeploy.json"; do
  code="$(curl -s -o /dev/null -w '%{http_code}' -H 'Origin: https://portal.azure.com' "https://$account.blob.core.windows.net/$file")"
  echo "$code  $file"
  [ "$code" = 200 ] || { echo "The file cannot be read. An Azure policy may forbid public access." >&2; exit 1; }
done
echo "Ready. The setup of the AI assistant can now read the files."
