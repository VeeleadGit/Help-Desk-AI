import { isSiteAddress, pageAddress } from './siteAddress';

describe('isSiteAddress', () => {
  const origin = 'https://contoso.sharepoint.com';
  it('accepts sites of the same SharePoint only', () => {
    expect(isSiteAddress('https://contoso.sharepoint.com/sites/helpdesk', origin)).toBe(true);
    expect(isSiteAddress('https://contoso.sharepoint.com', origin)).toBe(true);
    ['https://evil.sharepoint.com/sites/a', 'http://contoso.sharepoint.com/sites/a', 'https://contoso.sharepoint.com.evil.example/', 'https://a@contoso.sharepoint.com/',
      'https://contoso.sharepoint.com/sites/a/SitePages/Home.aspx', 'https://contoso.sharepoint.com/sites/a?x=1', 'text']
      .forEach(address => expect([address, isSiteAddress(address, origin)]).toEqual([address, false]));
  });
});

it('accepts only pages of the same SharePoint for links in messages', () => {
  const origin = 'https://contoso.sharepoint.com';
  expect(pageAddress(`${origin}/sites/help/SitePages/Desk.aspx?x=1#y`, origin)).toBe(`${origin}/sites/help/SitePages/Desk.aspx`);
  expect(pageAddress('https://evil.example/', origin)).toBeUndefined();
  expect(pageAddress(undefined, origin)).toBeUndefined();
});
