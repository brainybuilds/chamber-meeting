import { mountApp, refreshMeetingBar } from "./app/shell";
import { disposeHost, initHost } from "./openchamber/host";
import { initDirectService } from "./openchamber/service";
import { adoptActiveCapture, disposeRecorder } from "./services/recorder";
import { loadMinutesConfig } from "./state/minutes-config";
import { loadModelConfig } from "./state/model-config";

const BOOT_DELAY_MS = 700;

let booted = false;

function boot(): void {
  if (booted) return;
  booted = true;
  mountApp();
}

initHost(() => {
  refreshMeetingBar();
  // 宿主就绪后才能读到挂在服务器上的扩展存储。
  void loadModelConfig();
});

// 预览环境（未连接宿主）先读本地缓存，保证界面有值。
void loadModelConfig();

/*
 * 独立访问：先接上直连通道再挂载界面。
 *
 * 页面由本地服务托管时用注入信息；用自建 web 服务托管时探测固定端口
 * （`http://127.0.0.1:41933`），用户开过「允许本机网页访问」就直接可用。
 * 探测本身很快（连不上会立刻被拒），因此放在挂载前等它是值得的。
 */
void initDirectService().then(async () => {
  // 页面重载前若本地服务仍在录音，先把它接回业务状态：
  // 录音属于长生命周期资源，不随页面销毁，界面也不该说「没在录」。
  await adoptActiveCapture().catch(() => undefined);
  // 纪要模型与提示词存在本地服务里：接上通道后再读，界面才能给出准确的就绪状态。
  await loadMinutesConfig().catch(() => undefined);
  window.setTimeout(boot, BOOT_DELAY_MS);
});

window.addEventListener("beforeunload", () => {
  disposeRecorder();
  disposeHost();
});
