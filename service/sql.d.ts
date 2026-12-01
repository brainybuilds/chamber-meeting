/** 构建时用 esbuild 的 text loader 把 .sql 文件作为字符串内联进来。 */
declare module "*.sql" {
  const content: string;
  export default content;
}
