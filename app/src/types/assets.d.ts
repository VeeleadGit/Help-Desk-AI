/// <reference types="@testing-library/jest-dom" />
/** Used by `npx tsc --noEmit` on a tree that has not been built. The build creates exact typings per file. */
declare module '*.module.scss' {
  const styles: Record<string, string>;
  export default styles;
}
declare module '*.png' {
  const url: string;
  export default url;
}
declare module '*.svg' {
  const url: string;
  export default url;
}
