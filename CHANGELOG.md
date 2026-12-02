# Changelog

## 1.0.0 — 2026-12-02

第一个公开版本，两个本地 bundle：

- **Privacy vault** (`privacy-vault/`) — 给工作区加密码；锁定时用全屏锁屏覆盖对话，
  PBKDF2-SHA256 验证串存在 Host 侧 `plugin-data/privacy-vault.json`，解锁窗口 15 分钟，
  忘记密码可用 `reset-vault.ps1` 清空验证记录（对话内容不受影响）。
- **Conversation purge** (`session-purge/`) — 会话右键「删除对话并清除全部内容」：
  先归档出侧边栏，再覆盖并删除会话日志、投影缓存、工具输出临时目录，以及没有被
  其他对话引用的内容寻址附件对象。

已知限制：

- 隐私锁是应用内锁，不是磁盘加密；侧边栏标题仍可见。
- 清除不可撤销，也不会写备份；运行中的对话会被拒绝。
