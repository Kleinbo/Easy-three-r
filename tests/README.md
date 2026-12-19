# Easy 3R 本地回归

在工程根目录用 Node.js 24.24.0 和 npm 执行以下命令。依赖仅供测试，正式模块不需要安装。

```powershell
npm ci --prefix tests --ignore-scripts
npm test --prefix tests
npm run coverage --prefix tests
```

若使用工程自带的 runtime/qa-tools，直接在根目录运行以下命令即可。

```powershell
node --experimental-test-coverage --test-coverage-lines=100 --test-coverage-branches=100 --test-coverage-functions=100 --test-coverage-include="**/scripts/**" --test --test-reporter=tap "tests/*.mjs"
```

Node 测试进程隔离各测试文件。界面使用 jsdom 和原始 Handlebars 模板，D35E 导入、Foundry 文档、Hook、socket 和权限使用替身。按文件运行完整套件，部分交互用例依赖文件内的初始化顺序。实机多客户端、布局像素、世界持久化与真实掷骰不在覆盖范围内。

## 0.1.4-test 多 GM 回归

所有 GM 客户端都需要加载同一份修复版并刷新页面。D35E 3.1.0 与 3.1.3 的世界时间回调会在每个 GM 客户端调用角色的 progressTime。模组在运行时为该方法增加主 GM 判断，副 GM 直接通过宏调用该方法也会跳过。主 GM 选举期间暂停自动写入，交接后请核对未结算的时间和伤害。视觉法术的玩家代执行需当前主 GM 确认，跨场景请求会被忽略。

在专用测试世界复测时记录两个客户端的世界时间、增益剩余轮数和聊天记录。

1. 两位 GM 进入同一场景，给角色加入持续 20 轮的增益。推进 60 秒，确认只扣 10 轮。换主 GM 后再推进 6 秒，确认只扣 1 轮。
2. 移除当前战斗员或最后一个战斗员，检查控制台没有对空对象读取 round 的异常。
3. 同一角色连续施放两次隐形术，确认仅保留一个效果，续施过程中不清除隐形。普通攻击解除普通隐形，高等隐形保留。
4. PL 选中非自有目标施法，主 GM 拒绝时不改变角色。重新施法并批准时只施加一次。打开确认框后换主 GM，旧确认框不得继续写入。
5. 施放云雾术时由另一客户端同时放置模板，确认仅施法者的模板获得遮挡标记，到期清理一次。另测附近和远处的视野差异。
6. 复查两个同名未链接角色的俯卧、隐形和防御修正，检查玩家无权操作的目标未被修改。
