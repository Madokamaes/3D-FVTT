import { boardTool } from "./board-tool.js";

export function showReport(report) {
  document.getElementById("fvtt3d-report")?.remove();
  const root = document.createElement("section");
  root.id = "fvtt3d-report";
  root.className = "fvtt3d-panel fvtt3d-report";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", "FVTT 客户端只读诊断");
  const title = document.createElement("strong");
  title.textContent = "客户端诊断 · 加载与帧耗时";
  const previousFocus = document.activeElement;
  const dismiss = () => { root.remove(); if (previousFocus?.isConnected) previousFocus.focus?.(); };
  const close = boardTool(document, "close", "fa-xmark", "关闭诊断", { onClick: dismiss });
  const explanation = document.createElement("p");
  explanation.className = "fvtt3d-status";
  explanation.textContent = "平时跑团无需打开此窗口。报告只在本机生成，不会自动上传。帧间隔和 CPU 耗时取最近 120 帧内的样本，P95 表示 95% 的样本用时不超过该值。支持显卡计时的设备还会显示 GPU 抽样。";
  const privacy = document.createElement("p");
  privacy.className = "fvtt3d-status";
  privacy.textContent = "报告包含模组版本和部分自动化配置，分享前请自行检查。已排除密码、角色姓名、精确血量和完整角色卡。";
  const area = document.createElement("textarea");
  area.readOnly = true; area.value = JSON.stringify(report, null, 2);
  area.setAttribute("aria-label", "客户端诊断 JSON");
  const header = document.createElement("header"); header.className = "fvtt3d-header"; header.append(title, close);
  root.append(header);
  const { frame, entryDurationsMs: entry, entryPreparation: preparation } = report;
  const row = parts => {
    const values = parts.filter(([,value]) => Number.isFinite(value));
    if (!values.length) return;
    const line = document.createElement("p");
    line.className = "fvtt3d-status";
    line.textContent = values.map(([name,value,suffix=" ms"]) => name + " " + value + suffix).join(" · ");
    root.append(line);
  };
  if (entry) {
    row([[entry.openToFrame == null ? "切换至首帧" : "打开至首帧",entry.openToFrame ?? entry.sceneToFrame],["地图主体",entry.sceneToBoard],["地图就绪后等人物",entry.charactersAfterBoard],
      ["材质准备",entry.prepareMaterials],["显卡首帧确认",entry.gpuWait]]);
    row([["着色器编译",entry.compilation],["收尾贴图上传（可与编译重叠）",entry.textureUpload]]);
    if (preparation) row([["提前上传",preparation.earlyUploads," 张"],["收尾上传",preparation.uploads," 张"],
      ["首帧材质组合",preparation.materials," 组"],["提前准备后处理",preparation.postMaterials," 组"]]);
  }
  if (frame?.samples) {
    row([["帧率",frame.fps," FPS"],["帧间隔 P95",frame.frameP95Ms],["CPU P95",frame.cpuP95Ms],["GPU P95",frame.gpuP95Ms]]);
    row([["绘制调用",frame.drawCalls," 次"],["三角形",frame.triangles," 个"],["着色器程序",frame.programs," 个"]]);
  }
  root.append(explanation, privacy, area);
  root.addEventListener("keydown", e => { e.stopPropagation(); if (e.key === "Escape") { e.preventDefault(); dismiss(); } });
  root.addEventListener("keyup", e => e.stopPropagation());
  document.body.append(root); area.focus(); area.select();
}

