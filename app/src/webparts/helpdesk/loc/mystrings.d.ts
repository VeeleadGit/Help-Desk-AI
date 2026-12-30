declare interface IHelpdeskWebPartStrings {
  PropertyPaneDescription: string;
  LayoutGroupName: string;
  FillWindowLabel: string;
  FillWindowOn: string;
  FillWindowOff: string;
  DataGroupName: string;
  DataSiteUrlLabel: string;
  DataSiteUrlDescription: string;
  DataSiteUrlInvalid: string;
}

declare module 'HelpdeskWebPartStrings' {
  const strings: IHelpdeskWebPartStrings;
  export = strings;
}
