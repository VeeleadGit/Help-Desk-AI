import type { IReadonlyTheme } from '@microsoft/sp-component-base';
import { DisplayMode, Version } from '@microsoft/sp-core-library';
import { type IPropertyPaneConfiguration, PropertyPaneTextField, PropertyPaneToggle } from '@microsoft/sp-property-pane';
import { BaseClientSideWebPart } from '@microsoft/sp-webpart-base';
import * as strings from 'HelpdeskWebPartStrings';
import { product } from '../../product';
import { isSiteAddress, sharePointOrigin } from '../../shell/siteAddress';
import { showOpeningCover } from './openingCover';
import type { IStartedApp } from './startApp';

const loadApp = (): Promise<typeof import('./startApp')> => import(/* webpackChunkName: 'hd-app' */ './startApp');
/** Starts with the file of the web part, long before SharePoint asks for the web part itself. A failure is met again in `onInit`. */
const appFile = loadApp();
appFile.catch(() => undefined);

export interface IHelpdeskWebPartProps {
  /** Site that holds the data. Empty = the site of the page. */
  dataSiteUrl: string;
  /** Cover the menus of SharePoint while the page is read. Missing = as `fillsWindow` in product.json says. */
  fillWindow?: boolean;
}

/**
 * Host of the app in SharePoint and Teams. It draws only inside its own element and leaves the page, the Microsoft 365
 * bar and the console alone. While the page is read, that element can lie over the whole window (`fillWindow`); in the page
 * editor and in Teams it never does.
 */
export default class HelpdeskWebPart extends BaseClientSideWebPart<IHelpdeskWebPartProps> {
  private _app: IStartedApp | undefined;
  private _theme: IReadonlyTheme | undefined;
  private _removeCover: (() => void) | undefined;

  private get _isFull(): boolean {
    return this.properties.fillWindow ?? product.fillsWindow;
  }

  private get _canFill(): boolean {
    return this.displayMode === DisplayMode.Read && !this.context.sdks.microsoftTeams && this._isFull;
  }

  /** SharePoint shows its own waiting sign until this has finished. Where the app fills the window, the outline of the app covers it. */
  protected override async onInit(): Promise<void> {
    this._removeCover = this._canFill ? showOpeningCover(product.name) : undefined;
    try {
      const { startApp } = await appFile.catch(loadApp);
      this._app = startApp(this.domElement);
      await this._connect();
    } catch (error) {
      this._removeCover?.();
      throw error;
    }
  }

  public override render(): void {
    this._app?.render(this._theme, this._canFill);
    // Two frames later the app itself is on the screen.
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => this._removeCover?.()));
  }

  protected override onThemeChanged(theme: IReadonlyTheme | undefined): void {
    this._theme = theme;
    if (this.renderedOnce) {
      this.render();
    }
  }

  protected override onDispose(): void {
    this._removeCover?.();
    this._app?.unmount();
    this._app = undefined;
  }

  protected override get dataVersion(): Version {
    return Version.parse('1.0');
  }

  protected override get disableReactivePropertyChanges(): boolean {
    // Switching the data site while its address is being typed would open many wrong addresses.
    return true;
  }

  protected override onAfterPropertyPaneChangesApplied(): void {
    this._connect().then(() => this.render(), () => this.render());
  }

  protected override getPropertyPaneConfiguration(): IPropertyPaneConfiguration {
    return {
      pages: [
        {
          header: { description: strings.PropertyPaneDescription },
          groups: [
            {
              groupName: strings.LayoutGroupName,
              groupFields: [
                PropertyPaneToggle('fillWindow', {
                  label: strings.FillWindowLabel, onText: strings.FillWindowOn, offText: strings.FillWindowOff, checked: this._isFull
                })
              ]
            },
            {
              groupName: strings.DataGroupName,
              groupFields: [
                PropertyPaneTextField('dataSiteUrl', {
                  label: strings.DataSiteUrlLabel,
                  description: strings.DataSiteUrlDescription,
                  onGetErrorMessage: value => (!value.trim() || isSiteAddress(value, sharePointOrigin(this.context)) ? '' : strings.DataSiteUrlInvalid)
                })
              ]
            }
          ]
        }
      ]
    };
  }

  private async _connect(): Promise<void> {
    const { pageContext, sdks } = this.context;
    const isTeams = !!sdks.microsoftTeams;
    await this._app?.connect({
      context: this.context,
      appVersion: this.manifest.version,
      dataSiteUrl: this.properties.dataSiteUrl,
      // In Teams the page is an internal frame that cannot be opened from a link, so messages point to the site.
      pageUrl: isTeams ? pageContext.web.absoluteUrl : `${window.location.origin}${window.location.pathname}`,
      openedIn: isTeams ? 'teams' : 'sharepoint'
    });
  }
}
