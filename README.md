# 行动建议

SillyRealms 插件 `sillyrealms/action-suggestions`。手动提交 `/suggest` 时展开叙事附属区并选中「行动建议」，随即生成多条候选行动。自动预测和读取已有建议不会展开附属区。打开插件设置中的输入预测后，主线成功结束时可生成一条预测，按 Tab 或空格接受。预测可能额外调用付费模型。关闭输入预测可停止后续生成，仅隐藏组件不会停止请求。

## 从 GitHub 安装

v0.0.8 需要插件清单协议 0.4、前端 SDK 0.4.0 和 Frame 14。设置入口通过 `pages.settings` 声明，默认不固定。可在插件管理中固定到导航栏，点击后直接打开插件设置。旧版 SR 使用 Frame 13 时请安装 [v0.0.7](https://github.com/SillyRealms/action-suggestions/releases/tag/v0.0.7)。使用前端 SDK 0.3 的 SR 请安装 [v0.0.6](https://github.com/SillyRealms/action-suggestions/releases/tag/v0.0.6)。要求 SR 支持 Agent Definition `1.1` 和 `useSRUI().reveal`。使用旧协议 `0.2` 的 SR 请安装 [v0.0.5](https://github.com/SillyRealms/action-suggestions/releases/tag/v0.0.5)。在支持 GitHub 安装的 SR 中打开「插件」→「安装插件」，粘贴以下仓库地址，核对来源、版本和风险提示后确认安装。

```text
https://github.com/SillyRealms/action-suggestions
```

安装后在插件详情中手动启用。可随时停用、更新或卸载。无需把插件添加到叙事预设。

手动生成建议时，包内 `sillyrealms/action-suggestions#suggestions` 读取主线对话，不装载世界能力或其他插件。上下文上限为 32768 Token，输出上限为 512 Token。它不会安装到用户预设库。点击发送会使用输入框当前选中的叙事预设。切换预设、模型、思考等级或主线轮次后，过期建议不再展示。

## 开发与测试

使用 Node.js 22.23.2 或更新版本，无需安装依赖。SR 在运行时提供 React 和 SDK。修改输入预测模板、默认提示词或校验逻辑后先执行 `node tools/prepare.mjs`，一并提交生成的 `runtime/main.js`。

```sh
node tools/prepare.mjs --check
node --test tests/*.test.mjs
```

## 发布与离线安装

更新 `manifest.json` 的 `version`，将通过测试的提交标记为 `v<version>` 并创建正式 GitHub Release。SR 根据标签定位提交，读取根清单和源码归档。`.gitattributes` 排除开发文件并保留第三方许可。

执行 `git archive --format=zip -o action-suggestions.zip HEAD` 可生成离线包。要检查打包内容，可用 `node tools/export.mjs <新目录>` 导出运行文件与许可。通过 ZIP 安装的插件标为「本地」，需手动更新。

## 许可

本仓库的原创代码和默认配置采用 [Apache-2.0](LICENSE)。编辑器和图标分别保留[编辑器许可](licenses/editor-licenses.txt)和[图标许可](licenses/icon-license.txt)。离线导出和 GitHub 归档均须保留这些文件。此声明适用于含本许可的源码版本。已有发行归档以各自附带的声明及另行取得的授权为准。

提交贡献前阅读 [DCO 1.1](https://developercertificate.org/)，用 `git commit -s` 确认有权按本仓库许可提交。签署行会公开姓名和邮箱。第三方代码需注明来源并保留原许可。
