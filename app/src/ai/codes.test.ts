import { AiError, tokenError } from './errors';
import {
  buildApiResource, checkConnectionFields, createInstallCode, encodeCode, hostOf, type IConnectionCode, readConnectionCode, readInstallCode
} from './codes';
import { resourceGroupUrl } from './admin/release';
import { PLACE } from './testing/aiWorld';

const APP = '44444444-4444-4444-8444-444444444444';
const connection: IConnectionCode = {
  v: 1, endpoint: 'https://func-hd-a1b2.westeurope-01.azurewebsites.net', tenantId: PLACE.tenantId, appId: APP, siteId: PLACE.siteId, libraryId: PLACE.libraryId,
  identityId: '55555555-5555-4555-8555-555555555555', subscriptionId: '66666666-6666-4666-8666-666666666666', resourceGroup: 'rg-helpdesk_1.(test)', region: 'westeurope',
  backend: '1.0.0', contract: '1.0'
};

function problem(action: () => unknown): string {
  try {
    action();
  } catch (error) {
    return (error as AiError).problem;
  }
  return 'none';
}
const read = (text: string, place = PLACE): string => problem(() => readConnectionCode(text, place));
const readChanged = (changes: object): string => read(encodeCode('HDAI1', { ...connection, ...changes }));

describe('codes between the app and the template', () => {
  const code = encodeCode('HDAI1', connection);

  it('reads both codes back, also with spaces, line breaks and quotes', () => {
    expect(readConnectionCode(code, PLACE)).toEqual(connection);
    expect(readConnectionCode(` "${code.slice(0, 40)}\r\n ${code.slice(40)}" \n`, PLACE)).toEqual(connection);
    const install = createInstallCode(PLACE, APP);
    expect(install).toMatch(/^HDIN1\.[A-Za-z0-9+/=]{80,4000}\.\d{2,4}$/);
    expect(readInstallCode(install, PLACE)).toMatchObject({ appId: APP, origin: 'https://contoso.sharepoint.com' });
  });

  it('reads a code whose field order and letter case differ, as other programs write it', () => {
    const { contract, ...rest } = connection;
    expect(readChanged({}) + read(encodeCode('HDAI1', { contract, ...rest, tenantId: rest.tenantId.toUpperCase(), siteId: rest.siteId.toUpperCase() } as IConnectionCode))).toBe('nonenone');
  });

  it.each([
    ['', 'code_empty'], ['   ', 'code_empty'], ['hello', 'code_incomplete'], [code.slice(1), 'code_incomplete'], [code.slice(0, -1), 'code_incomplete'],
    [code.slice(0, 30) + code.slice(31), 'code_incomplete'], ['x'.repeat(1000000), 'code_too_long'], [createInstallCode(PLACE, APP), 'code_wrong_kind'],
    [code.replace('HDAI1', 'HDAI2'), 'code_version'], ['HDAI1.!!!!.4', 'code_unreadable'], ['HDAI1.W10=.4', 'code_unreadable']
  ])('names what is wrong: %#', (text, expected) => expect(read(text)).toBe(expected));

  it('refuses another version, missing fields and strange values', () => {
    expect(readChanged({ v: 2 })).toBe('code_version');
    expect(readChanged({ identityId: undefined })).toBe('code_fields');
    expect(readChanged({ resourceGroup: `rg'; Remove-Item *` })).toBe('code_fields');
    expect(readChanged({ appId: 'not-a-guid' })).toBe('code_fields');
  });

  it.each(['rg-größe', 'Équipe-IT', 'ヘルプデスク', 'Служба_поддержки', 'x'.repeat(90)])('accepts the resource group %s, as Azure does', resourceGroup => {
    expect(readConnectionCode(encodeCode('HDAI1', { ...connection, resourceGroup }), PLACE).resourceGroup).toBe(resourceGroup);
    expect(resourceGroupUrl(connection.tenantId, connection.subscriptionId, resourceGroup)).toContain(`/resourceGroups/${encodeURIComponent(resourceGroup)}/overview`);
  });

  it.each(['', 'x'.repeat(91), 'group.', 'a b', 'a/b', 'a#b', 'a\nb', `a'b`, 'a$b', 'a\ud800'])('refuses the resource group %j and names the value', resourceGroup => {
    const text = encodeCode('HDAI1', { ...connection, resourceGroup });
    let caught: unknown;
    try {
      readConnectionCode(text, PLACE);
    } catch (error) {
      caught = error;
    }
    expect(caught).toMatchObject({ problem: 'code_fields', backendCode: 'resourceGroup' });
  });

  it('refuses another tenant, site, library, SharePoint address and app', () => {
    const other = '99999999-9999-4999-8999-999999999999';
    expect(readChanged({ tenantId: other })).toBe('code_tenant');
    expect(readChanged({ siteId: `contoso.sharepoint.com,${other},${other}` })).toBe('code_site');
    expect(readChanged({ libraryId: other })).toBe('code_library');
    expect(read(code, { ...PLACE, appId: other })).toBe('code_app');
    expect(problem(() => readInstallCode(encodeCode('HDIN1', { v: 1, ...PLACE, appId: APP, origin: 'https://fabrikam.sharepoint.com' }), PLACE))).toBe('code_origin');
  });

  it.each([
    'http://a.azurewebsites.net', 'https://a.azurewebsites.net:444', 'https://a.azurewebsites.net/', 'https://a.azurewebsites.net/api', 'https://user@a.azurewebsites.net',
    'https://a.azurewebsites.net.evil.example', 'https://evilazurewebsites.net', 'https://azurewebsites.net', 'https://a.azurewebsites.net.', 'https://\u0430.azurewebsites.net',
    'https://a.azurewebsites.net?x=1', 'https://a.azurewebsites.net#x', 'https://a..azurewebsites.net\n'
  ])('refuses the address %s', endpoint => {
    expect(hostOf(endpoint)).toBeUndefined();
    expect(problem(() => checkConnectionFields({ ...connection, endpoint }, PLACE))).toBe('code_address');
  });

  it('names the API by the ID of the publisher\'s app, and nothing else', () => {
    expect(buildApiResource(APP.toUpperCase())).toBe(APP);
    ['', 'not-a-guid', `api://${APP}`].forEach(text => expect(problem(() => buildApiResource(text))).toBe('app_id_missing'));
  });
});

describe('sign-in errors', () => {
  it.each([
    ['AADSTS500011: The resource principal named api://x was not found', 'token_api_not_found'], ['invalid_grant: AADSTS65001: The user or administrator has not consented', 'token_not_approved'],
    ['AADSTS50105: not assigned to a role', 'token_user_not_allowed'], ['AADSTS53003: Access has been blocked', 'token_user_not_allowed'],
    ['interaction_required: AADSTS50076: multifactor', 'token_sign_in'], ['login_required', 'token_sign_in'], ['Something else', 'token_failed']
  ])('%s', (text, expected) => expect(tokenError(new Error(text)).problem).toBe(expected));
});
