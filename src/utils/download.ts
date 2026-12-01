/**
 * 浏览器侧的「另存为」下载。
 *
 * 宿主只提供写文本文件的能力（`writeFile` 是写进项目、不是下载），
 * 所以下载走浏览器原生的 `<a download>`：生成对象地址后点一下即落盘，
 * 用完再释放，避免长期占用内存。
 */

/** 触发一次下载：Blob 存成本地文件，文件名由调用方按「标题-名称（日期）.扩展名」拼好。 */
export function saveBlob(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.rel = "noopener";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // 立刻回收会让部分浏览器来不及取数据：留一点时间再释放
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** 文本文件下载；统一按 UTF-8 落盘，中文不会乱码。 */
export function saveText(name: string, text: string, mime = "text/plain;charset=utf-8"): void {
  saveBlob(name, new Blob([text], { type: mime }));
}

/** 文件名里不能出现的字符统一替换掉，避免下载被路径分隔符截断。 */
export function safeFileName(name: string): string {
  const cleaned = name.replace(/[\\/:*?"<>|\r\n\t]/g, "_").trim();
  return cleaned || "未命名会议";
}

/** Blob → base64（去掉 `data:…,` 前缀）。分片上传时按片转换，复用同一份实现。 */
export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("读取文件内容失败"));
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== "string") {
        reject(new Error("读取文件内容失败"));
        return;
      }
      resolve(result.slice(result.indexOf(",") + 1));
    };
    reader.readAsDataURL(blob);
  });
}
