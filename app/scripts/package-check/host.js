/* A small stand-in for the SharePoint page: an AMD loader, the components that SharePoint supplies, and the web part host. */
(function () {
  const modules = {};
  const waiting = [];
  const byId = {
    '0d910c1c-13b9-4e1c-9aa4-b008c5e42d7d': 'react', 'aa0a46ec-1505-43cd-a44a-93f3a5aa460a': 'react-dom',
    '3cadd7f5-5449-49c4-a153-1beb8facd90a': 'react-dom/client', 'c07208f0-ea3b-4c1a-9965-ac1b825211a6': '@microsoft/sp-http'
  };
  modules.react = window.React;
  modules['react-dom'] = window.ReactDOM;
  modules['react-dom/client'] = { createRoot: window.ReactDOM.createRoot, hydrateRoot: window.ReactDOM.hydrateRoot };
  modules['@microsoft/sp-http'] = { HttpClient: { configurations: { v1: {} } } };
  modules['@microsoft/sp-property-pane'] = { PropertyPaneTextField: (name, properties) => ({ name, properties }) };
  modules['@microsoft/sp-core-library'] = {
    Version: { parse: text => ({ toString: () => text }) },
    _getAsyncComponentLoader: () => ({
      loadComponentById: id => (byId[id] ? Promise.resolve(modules[byId[id]]) : Promise.reject(new Error(`Unknown component ${id}`)))
    })
  };
  class BaseClientSideWebPart {
    constructor() { this.renderedOnce = false; }
  }
  modules['@microsoft/sp-webpart-base'] = { BaseClientSideWebPart };

  window.define = function (name, dependencies, factory) {
    if (typeof name !== 'string') { [dependencies, factory] = [name, dependencies]; name = undefined; }
    const missing = dependencies.filter(key => !(key in modules));
    if (missing.length > 0) { throw new Error(`Not supplied by SharePoint: ${missing.join(', ')}`); }
    waiting.push(factory(...dependencies.map(key => modules[key])));
  };
  window.define.amd = {};

  window.loadComponent = (url, name) => new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = url;
    script.onerror = () => reject(new Error(`Cannot load ${url}`));
    script.onload = () => {
      const result = waiting.pop();
      if (name) { modules[name] = result; }
      resolve(result);
    };
    document.head.appendChild(script);
  });

  window.createContext = version => ({
    manifest: { version },
    pageContext: {
      web: { absoluteUrl: `${location.origin}/sites/helpdesk` },
      aadInfo: { tenantId: { toString: () => '11111111-2222-4333-8444-555555555555' } },
      cultureInfo: { currentUICultureName: 'en-US' },
      legacyPageContext: {}
    },
    sdks: {},
    httpClient: { fetch: (url, configuration, init) => window.fetch(url, init) },
    aadTokenProviderFactory: { getTokenProvider: () => Promise.resolve({ getToken: () => Promise.reject(new Error('AADSTS65001')) }) }
  });

  window.openWebPart = async (WebPart, version) => {
    const part = new WebPart();
    part.context = window.createContext(version);
    part.manifest = part.context.manifest;
    part.properties = { dataSiteUrl: '' };
    part.domElement = document.getElementById('part');
    await part.onInit();
    part.render();
    part.renderedOnce = true;
    return part;
  };
}());
