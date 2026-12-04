---
name: libtv-short-drama-workflow
description: 使用 ourship 的工作流 manifest 制作竖屏 AI 短剧，并在用户已安装官方 LibTV Skill 时提供可追溯的剧本、资产、分镜、I2V 与合成交接。
---

# ourship 竖屏短剧工作流

从包含 `workflows/` 与 `assets/` 的工程根目录开始。YAML 定义制作流程、数据契约和阶段依赖。平台执行通过用户安装的官方 [LibTV Skill](https://github.com/libtv-labs/libtv-skills) 发起，实际花费、模型参数与输出以平台回执为准。

## 使用顺序

1. 读取 `workflows/libtv-short-drama-skill.yaml`，按 `nodes` 的五个阶段执行并保留每阶段验证证据。
2. 以 `workflows/moyuan-ep01-storyboard.json` 为镜头数据源，CSV 用于表格协作与导入。
3. 生成角色目标帧时，使用 `assets/studio/character-turnaround.png` 与下方 ComfyUI 画布锁定 CH-MY-01。
4. 场景角度引用 SC-TM-01-01 至 SC-TM-01-09。高潮与修补参考 `assets/studio/` 下的 `key-scene-climax.png`、`inpaint-before.png` 和 `inpaint-after.png`。
5. Seedance 2.5、Kling I2V 与剪映均为计划工具。只有真实运行后才能填写实际模型版本、任务 ID、耗时、seed、输出时长与通过状态。

## ComfyUI 输入与模型

1. 安装 [PuLID_ComfyUI](https://github.com/cubiq/PuLID_ComfyUI) 和 [ComfyUI ControlNet Auxiliary Preprocessors](https://github.com/Fannovel16/comfyui_controlnet_aux)，确认 InsightFace 可在 CPU 运行。按扩展说明准备 PuLID SDXL、EVA-CLIP、InsightFace 与预处理器权重。
2. 将工程包内的 `comfy-input/moyuan/` 复制到 `ComfyUI/input/`。目录包含从角色设定图裁出的单人脸参考、原始坏帧及红通道软蒙版，白色区域重绘。
3. 将 [SDXL Base 1.0](https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0) 的 `sd_xl_base_1.0.safetensors` 放入 `models/checkpoints/`。将 [SDXL Depth Control-LoRA](https://huggingface.co/stabilityai/control-lora) 的 `control-lora-depth-rank256.safetensors` 与 [xinsir SDXL OpenPose](https://huggingface.co/xinsir/controlnet-openpose-sdxl-1.0) 的 `diffusion_pytorch_model.safetensors` 放入 `models/controlnet/`，后者命名为 `xinsir-openpose-sdxl.safetensors`。
4. 在 ComfyUI 打开 `workflows/comfyui-character-consistency-pulid.json`，检查加载器中的文件名，核对两个输出节点，再以单帧运行。替换输入时保持原帧和蒙版分辨率一致。
5. 对照图用于展示修复目标。记录本机真正跑出的帧、耗时与模型修订号，按授权信息核对交付用途。

## 记录与验收

- `i2v.duration`、`targetResolution`、`renderFps` 记录生成目标。`editorTrim` 记录剪映时间线计划。
- `FF-...-TARGET` 与 `LF-...-TARGET` 是待生成资产 ID，生成后在镜头记录中登记实际文件。
- 放映厅中的既有视频为独立作品样片。EP01 的渲染、性能与授权证据随本次生产记录提供。
- 通过 YAML 中的 `rightsQa` 与 `versionQa` 后，再将交付物标记为可发布。
