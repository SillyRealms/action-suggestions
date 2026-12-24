# 行动建议

SillyRealms 插件 `sillyrealms/action-suggestions`。使用 `/suggest` 生成多条候选行动。打开插件设置中的输入预测后，主线成功结束时可生成一条预测，按 Tab 或空格接受。预测可能额外调用付费模型。关闭输入预测可停止后续生成，仅隐藏组件不会停止请求。

## 安装和交付

仓库根目录包含可直接安装的清单、组件和运行脚本。要求 SR 版本至少为 `0.1.0`，插件协议为 `"0.1"`。已随 SR 发行的同 ID 插件由宿主更新，不能通过 GitHub 或 ZIP 覆盖。未内置该 ID 的宿主可以从正式 Release 安装。

发布时更新 `manifest.json` 的 `version`，将相同提交标记为 `v<version>` 并创建正式 GitHub Release。首版为 `v0.0.1`。插件 ID、设置地址和存储键保持不变。离线包可在已提交的版本执行 `git archive --format=zip -o action-suggestions.zip HEAD`，保留 `licenses/` 下的许可文件。

## 开发与测试

使用 Node.js 22.23.2 或更新版本，无需安装依赖。SR 在运行时提供 React 和 SDK。修改输入预测模板、默认提示词或校验逻辑后先执行 `node tools/prepare.mjs`，一并提交生成的 `runtime/main.js`。

```sh
node tools/prepare.mjs --check
node --test tests/*.test.mjs
```

## 同步到 SR 内置发行

在已验证的版本运行 `node tools/export.mjs <新目录>`。目标目录须不存在。导出只包含运行所需文件与许可，为 SR 的发行打包工具添加文件名后缀 `.txt`。导出过程不会修改其他仓库。

审核导出结果后整目录同步到 SR 的 `distribution/sources/actions/`，同步更新 `distribution/manifest.json` 中的版本和包名。在 SR 根目录运行 `pnpm build`、`pnpm test:stage` 和 `pnpm test:release`，核验与宿主的集成和发行输入。插件的独立开发与测试不依赖本机的 SR 目录。
