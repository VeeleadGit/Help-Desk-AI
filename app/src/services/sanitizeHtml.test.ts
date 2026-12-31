import { isEmptyHtml, sanitizeHtml, sanitizeWithReport, textToHtml } from './sanitizeHtml';

describe('sanitizeHtml', () => {
  it.each([
    ['<img src=x onerror=alert(1)>', ''],
    ['<svg><script>alert(1)</script></svg>', ''],
    ['<a href=" javascript:alert(1)">x</a>', '<a>x</a>'],
    ['<a href="//evil.example/x">x</a>', '<a>x</a>'],
    ['<iframe src="https://evil.example"></iframe>ok', 'ok'],
    ['<p style="position:fixed" class="ms-Button" id="a">x</p>', '<p>x</p>'],
    ['<form action="https://evil.example"><input name="a"></form>', ''],
    ['<a href="data:text/html,x">x</a>', '<a>x</a>']
  ])('cleans %s', (dirty, clean) => {
    expect(sanitizeHtml(dirty)).toBe(clean);
  });

  it('opens links in a new tab without a reference to the app', () => {
    expect(sanitizeHtml('<a href="https://contoso.com">x</a>')).toBe('<a href="https://contoso.com" target="_blank" rel="noopener noreferrer">x</a>');
  });

  it('turns pictures from other websites into links and reports it', () => {
    const own = { imageOrigin: 'https://contoso.sharepoint.com' };
    expect(sanitizeWithReport('<img src="https://track.example/p.png" alt="logo">', own)).toEqual({
      html: '<a href="https://track.example/p.png" target="_blank" rel="noopener noreferrer">External image: logo</a>', removedImages: true
    });
    // Cleaned twice, on writing and on reading, the link stays.
    expect(sanitizeHtml(sanitizeHtml('<img src="https://track.example/p.png">'))).toContain('>External image</a>');
    expect(sanitizeWithReport('<img src="https://contoso.sharepoint.com/a.png">', own).removedImages).toBe(false);
    expect(sanitizeWithReport('<img src="https://contoso.sharepoint.com.evil.example/a.png">', own).removedImages).toBe(true);
    expect(sanitizeWithReport('<img src="data:image/svg+xml;base64,AAAA">', own).removedImages).toBe(true);
  });

  it.each([
    '/\\evil.example/x.png', '/\t/evil.example/x.png', '/\n/evil.example/x.png', '\\\\evil.example/x.png', '//evil.example/x.png', '/\\/evil.example/x.png',
    'https:\\\\evil.example/x.png', '\t/\\evil.example/x.png'
  ])('sees that %j leads to another website', address => {
    const holder = document.createElement('div');
    const image = holder.appendChild(document.createElement('img'));
    image.setAttribute('src', address);
    image.setAttribute('alt', 'x');
    const result = sanitizeWithReport(holder.innerHTML);
    expect(result.removedImages).toBe(true);
    expect(result.html).not.toContain('<img');
    if (/^\s*https/.test(address)) {
      return;
    }
    const link = document.createElement('a');
    link.setAttribute('href', address);
    link.textContent = 'x';
    expect(sanitizeHtml(link.outerHTML)).toBe('<a>x</a>');
  });

  it('trusts no address on a page that was opened as a file', () => {
    expect(sanitizeWithReport('<img src="/\\evil.example/x.png">', { imageOrigin: 'file://' }).html).toBe('');
  });

  it('keeps pictures and links of the own site, but loads no service page as a picture', () => {
    expect(sanitizeHtml('<img src="/sites/helpdesk/SiteAssets/a_b.png">')).toBe('<img src="/sites/helpdesk/SiteAssets/a_b.png">');
    expect(sanitizeHtml('<a href="/sites/helpdesk">x</a>')).toContain('href="/sites/helpdesk"');
    ['/_layouts/15/SignOut.aspx', '/sites/x/_LAYOUTS/15/SignOut.aspx', '/%5Flayouts/15/SignOut.aspx', '/sites/x/_api/web', `${location.origin}/_layouts/15/SignOut.aspx`, '/%']
      .forEach(address => expect(sanitizeHtml(`<img src="${address}">`)).not.toContain('<img'));
  });

  it('allows only basic formatting for the entries of the history', () => {
    expect(sanitizeHtml('<p>See <a href="https://x.example">here</a> <strong>now</strong><img src="/a.png"></p>', { basicOnly: true })).toBe('<p>See here <strong>now</strong></p>');
  });

  it('knows an empty text and turns plain text into safe HTML', () => {
    expect(isEmptyHtml('<p>&nbsp;<br></p>')).toBe(true);
    expect(isEmptyHtml('<p>a</p>')).toBe(false);
    expect(textToHtml('a <b>\nc')).toBe('<p>a &lt;b&gt;</p><p>c</p>');
  });
});
