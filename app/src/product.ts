/**
 * Name, publisher and release details of the product. `product.json` is THE place to change them:
 * run `npm run sync-product` afterwards to copy the values to package-solution.json and the web part manifest.
 *
 * `apiName` is the display name of the publisher's app registration. It can never change after the first submission.
 */
import config from './product.json';

export interface IProduct {
  name: string;
  /** True until the sponsor has chosen the final name and publisher. The release check refuses to pass while it is true. */
  nameIsPlaceholder: boolean;
  shortDescription: string;
  /** Simple HTML for the "About" page of the app. */
  longDescription: string;
  apiName: string;
  apiScope: string;
  /** Application ID of the publisher's app registration, the same for all organizations. `null` until it exists: AI cannot be set up then, and the release check refuses. */
  apiAppId: string | null;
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
  /** Public page with the dated Azure cost estimate. `null` until it exists: the app then says that there is none, and the release check refuses. */
  costEstimateUrl: string | null;
  /** Folder with release.json and the versioned Azure files. */
  releaseBaseUrl: string;
  /** Public key that signs release.json. `null` until the publisher has created one: the release check then refuses. */
  releasePublicKeyJwk: JsonWebKey | null;
  minimumBackendVersion: string;
  contractVersion: string;
}

export const product: IProduct = {
  name: config.name,
  nameIsPlaceholder: config.nameIsPlaceholder,
  shortDescription: config.shortDescription,
  longDescription: config.longDescription,
  apiName: config.apiName,
  apiScope: config.apiScope,
  apiAppId: config.apiAppId,
  publisher: config.publisher,
  fillsWindow: config.fillsWindow,
  costEstimateUrl: config.costEstimateUrl,
  releaseBaseUrl: config.releaseBaseUrl,
  releasePublicKeyJwk: config.releasePublicKeyJwk as JsonWebKey | null,
  minimumBackendVersion: config.minimumBackendVersion,
  contractVersion: config.contractVersion
};
