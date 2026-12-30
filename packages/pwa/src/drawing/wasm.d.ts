/** What the build puts beside the code is imported as its path. */
declare module '*.wasm' {
  const path: string;
  export default path;
}
