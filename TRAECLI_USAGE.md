# Twinny `traecli` Backend 使用说明

这份说明面向当前仓库里的最小可用版改造，目标是让 Twinny 不再只连接 Codex，也可以通过 `traecli app-server` 连接飞书。

当前实现是最小兼容方案：

- Twinny 现有的 Feishu 路由、线程管理、app-server 协议对接逻辑基本保持不变。
- 新增了 backend 分流，支持 `codex` 和 `traecli` 两种后端。
- 配置字段名暂时仍然沿用历史名字，例如 `[codex]`、`codex_home`。这只是兼容旧结构的命名保留，不代表运行时仍在使用 Codex。

## 1. 前置条件

- Node.js `22.18.0` 或更新版本。
- 已安装并登录 `traecli`。
- 已完成 Twinny 原本要求的飞书应用配置。

先确认 `traecli` 可用：

```sh
traecli --version
traecli login status
```

如果未登录，先执行：

```sh
traecli login
```

## 2. 从源码启动前的依赖安装

在仓库根目录执行：

```sh
npm install
```

如果你只是临时本地跑，不一定需要先发 npm 包；直接从源码启动即可。

## 3. 交互式安装

当前最简单的方式是直接走 Twinny 的安装向导，并显式指定 backend：

```sh
./node_modules/.bin/tsx src/main.ts install --backend traecli
```

如果你希望用自定义 home：

```sh
TWINNY_HOME="$HOME/.twinny-trae" ./node_modules/.bin/tsx src/main.ts install --backend traecli
```

安装向导在 `traecli` 模式下会做这些事：

- 检测 `traecli` binary
- 检查 `traecli login status`
- 从 `~/.trae/traecli.toml` 读取默认 model / reasoning effort
- 生成 Twinny 的 `config.toml`、`auth.json`、运行目录和服务配置

## 4. 非交互安装

如果你要让 agent 或脚本安装，可以用：

```sh
./node_modules/.bin/tsx src/main.ts install agent --backend traecli
```

例如：

```sh
TWINNY_HOME="$HOME/.twinny-trae" ./node_modules/.bin/tsx src/main.ts install agent --backend traecli --env-mode default --start true
```

## 5. 手动配置

如果你不想走安装器，也可以手动改 `TWINNY_HOME/config.toml`。

最小配置关键项如下：

```toml
[codex]
backend = "traecli"
binary = "traecli"

[profiles.host]
codex_home = "~/.trae"

[profiles.guest]
codex_home = "~/.trae"
```

注意：

- 即使 backend 是 `traecli`，配置块名字目前仍然是 `[codex]`。
- 即使 backend 是 `traecli`，profile 字段名目前仍然是 `codex_home`。
- 当 `backend = "traecli"` 时，Twinny 运行时会把这个 `codex_home` 当作 `TRAE_HOME` / `TRAE_CLI_HOME` 使用。

如果你已经有现成配置，只需要确保至少这两件事成立：

1. `[codex].backend = "traecli"`
2. `binary` 指向 `traecli`，`profiles.*.codex_home` 指向 `~/.trae` 或你自己的 Trae home

## 6. 启动方式

### 前台运行

适合先做 smoke test：

```sh
TWINNY_HOME="$HOME/.twinny-trae" ./node_modules/.bin/tsx src/main.ts run
```

### 托管服务

如果你已经走过安装器，也可以继续用 Twinny 原有命令管理服务：

```sh
TWINNY_HOME="$HOME/.twinny-trae" ./node_modules/.bin/tsx src/main.ts status
TWINNY_HOME="$HOME/.twinny-trae" ./node_modules/.bin/tsx src/main.ts start
TWINNY_HOME="$HOME/.twinny-trae" ./node_modules/.bin/tsx src/main.ts stop
TWINNY_HOME="$HOME/.twinny-trae" ./node_modules/.bin/tsx src/main.ts restart
```

## 7. 验证是否生效

先做本地检查：

```sh
TWINNY_HOME="$HOME/.twinny-trae" ./node_modules/.bin/tsx src/main.ts doctor
```

建议重点确认这些项：

- `traecli binary` 可执行
- Twinny 配置完整
- 飞书 app_secret 可读取
- startup initialization 正常

然后在飞书里做一次最短链路验证：

1. 给 bot 发一条普通消息
2. 观察 Twinny 日志中是否成功启动 thread / turn
3. 确认 bot 返回内容

如果你要直接检查 `traecli` 侧登录：

```sh
traecli login status
```

## 8. 当前最小版的已知限制

这版是最小可用实现，不是完整的多后端产品化版本。当前限制主要有：

- 内部很多类型名、模块名、数据库字段名仍保留 `codex` 前缀。
- 配置字段名还是 `[codex]` / `codex_home`，只是运行时语义已经按 backend 分流。
- 文案里仍有部分 “Codex thread” 的历史表述，没有全部重命名。
- 这版目标是让 `traecli` 跑通主链路，不是彻底把 Twinny 从 Codex 品牌语义中解耦。

## 9. 常见问题

### `traecli login status` 失败

先手动登录：

```sh
traecli login
```

然后再重新执行 Twinny 安装或启动。

### Twinny 仍然像是在读 `~/.codex`

检查 `config.toml` 是否真的设置了：

```toml
[codex]
backend = "traecli"
binary = "traecli"
```

同时确认：

```toml
[profiles.host]
codex_home = "~/.trae"
```

### 想保留 Codex 和 Trae 两套实例

建议直接使用不同的 `TWINNY_HOME`：

```sh
TWINNY_HOME="$HOME/.twinny-codex" ./node_modules/.bin/tsx src/main.ts run
TWINNY_HOME="$HOME/.twinny-trae" ./node_modules/.bin/tsx src/main.ts run
```

这样两套 Twinny 配置和状态不会互相覆盖。
