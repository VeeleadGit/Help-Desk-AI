/**
 * Name and publisher of the product. `product.json` is THE place to change them:
 * run `npm run sync-product` afterwards to copy the values to package-solution.json and the web part manifest.
 */
import config from './product.json';

export interface IProduct {
  name: string;
  /** True until the sponsor has chosen the final name and publisher. The release check refuses to pass while it is true. */
  nameIsPlaceholder: boolean;
  shortDescription: string;
  /** Simple HTML for the "About" page of the app. */
  longDescription: string;
  publisher: {
    name: string;
    websiteUrl: string;
    privacyUrl: string;
    termsOfUseUrl: string;
    supportUrl: string;
    mpnId: string;
  };
  /** The app covers the menus of SharePoint while a page is read. Microsoft's checklist wants a web part to stay in its place, so the release check asks for `false`. */
  fillsWindow: boolean;
}

export const product: IProduct = {
  name: config.name,
  nameIsPlaceholder: config.nameIsPlaceholder,
  shortDescription: config.shortDescription,
  longDescription: config.longDescription,
  publisher: config.publisher,
  fillsWindow: config.fillsWindow
};
