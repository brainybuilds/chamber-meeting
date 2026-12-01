/** 构建时用 esbuild 的 base64 loader 把内置模板作为 base64 字符串内联进来。 */
declare module "*.docx" {
  const content: string;
  export default content;
}
