# Twinny 接入 Trae CLI 使用说明

## 文档目的

本文档用于说明如何在本地部署 Twinny，并将其默认后端从 Codex 切换为 Trae CLI，使飞书机器人消息可以通过 `traecli app-server` 路由到本地代理执行。

这份说明基于当前仓库里的最小可用版改造结果编写，目标是先跑通主链路：

- 飞书消息进入 Twinny
- Twinny 调用 `traecli app-server`
- `traecli` 返回 commentary / final answer
- Twinny 将结果回传到飞书

当前版本已经完成最小兼容改造，但仍保留了一部分历史命名，例如配置块仍然叫 `[codex]`、profile 字段仍然叫 `codex_home`。这是兼容旧结构的保留命名，不代表实际仍在连接 Codex。

## 改造结论

Twinny 当前并不是简单执行 `codex exec`，而是直接对接 app-server 协议。

Trae CLI 也提供兼容的 app-server 能力，因此可以通过最小侵入方式接入：

- 保留 Twinny 现有 Feishu 路由、线程管理、卡片、queue、goal 等逻辑
- 在配置和运行时新增 backend 分流
- 让 backend 可以在 `codex` 和 `traecli` 之间切换
- 当 backend 为 `traecli` 时，运行环境切换为 `TRAE_HOME` / `TRAE_CLI_HOME`

## 当前实现范围

当前最小版已经支持以下能力：

- 配置 `backend = "traecli"`
- 安装命令支持 `--backend traecli`
- 检测 `traecli` binary
- 检查 `traecli login status`
- 从 `~/.trae/traecli.toml` 读取默认 model / reasoning effort
- 运行时通过 `traecli app-server --listen stdio://` 启动后端
- `doctor` 检查时按 backend 显示不同 binary

已完成验证：

- `tsc --noEmit` 通过
- 配置、app-server、install-wizard 相关测试通过
- CLI `--help` 可正常工作

## 前置条件

请先确认本机满足以下条件：

### 1. Node.js 版本

需要：

```sh
node -v
```

建议使用 `22.18.0` 或更高版本。

### 2. Trae CLI 已安装

确认：

```sh
traecli --version
```

### 3. Trae CLI 已登录

确认：

```sh
traecli login status
```

如果未登录，先执行：

```sh
traecli login
```

### 4. 飞书机器人应用已配置

Twinny 仍然沿用原有的飞书应用权限、事件订阅和 bot 配置要求。

如果此前已经用 Codex 版本 Twinny 配过飞书应用，这部分通常不需要重做。

## 本地部署步骤

### 1. 安装依赖

在仓库根目录执行：

```sh
npm install
```

### 2. 交互式安装 Twinny

推荐直接指定 `traecli` backend：

```sh
./node_modules/.bin/tsx src/main.ts install --backend traecli
```

如果希望使用自定义 Twinny home：

```sh
TWINNY_HOME="$HOME/.twinny-trae" ./node_modules/.bin/tsx src/main.ts install --backend traecli
```

安装器在 `traecli` 模式下会完成这些事情：

- 检测 `traecli` 是否存在
- 检查 `traecli login status`
- 读取 `~/.trae/traecli.toml` 中的默认模型配置
- 生成 Twinny 的 `config.toml`
- 生成 `auth.json`
- 初始化运行目录
- 安装托管服务或输出前台运行方式

### 3. 非交互安装

如果要给 agent 或脚本使用，可以执行：

```sh
./node_modules/.bin/tsx src/main.ts install agent --backend traecli
```

例如：

```sh
TWINNY_HOME="$HOME/.twinny-trae" ./node_modules/.bin/tsx src/main.ts install agent --backend traecli --env-mode default --start true
```

## 手动配置方式

如果不走安装器，也可以手动修改 `config.toml`。

关键配置如下：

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

- 配置块名当前仍然是 `[codex]`
- profile 字段名当前仍然是 `codex_home`
- 当 backend 为 `traecli` 时，Twinny 会把这个 home 当作 `TRAE_HOME` / `TRAE_CLI_HOME`

如果你已经有一套 Twinny 配置，只需要重点确认：

### 必要项

```toml
[codex]
backend = "traecli"
binary = "traecli"
```

### 推荐项

```toml
[profiles.host]
codex_home = "~/.trae"

[profiles.guest]
codex_home = "~/.trae"
```

## 启动方式

### 前台运行

建议第一次先用前台运行做 smoke test：

```sh
TWINNY_HOME="$HOME/.twinny-trae" ./node_modules/.bin/tsx src/main.ts run
```

### 服务方式运行

如果已经通过安装器安装服务，可以继续使用：

```sh
TWINNY_HOME="$HOME/.twinny-trae" ./node_modules/.bin/tsx src/main.ts status
TWINNY_HOME="$HOME/.twinny-trae" ./node_modules/.bin/tsx src/main.ts start
TWINNY_HOME="$HOME/.twinny-trae" ./node_modules/.bin/tsx src/main.ts stop
TWINNY_HOME="$HOME/.twinny-trae" ./node_modules/.bin/tsx src/main.ts restart
```

## 验证方法

### 1. 本地配置验证

先执行：

```sh
TWINNY_HOME="$HOME/.twinny-trae" ./node_modules/.bin/tsx src/main.ts doctor
```

建议重点看以下结果：

- `traecli binary`
- `config`
- `lark app_secret`
- `startup initialization`

### 2. 飞书链路验证

在飞书中向 bot 发送一条普通消息，观察：

- Twinny 前台日志或服务日志中是否出现 thread / turn 启动
- bot 是否返回结果
- 是否能正常回传 commentary 和 final answer

### 3. 后端登录验证

如果怀疑是 Trae CLI 登录问题，直接执行：

```sh
traecli login status
```

## 推荐使用方式

为了避免和 Codex 版本实例混淆，建议为 `traecli` 版本单独使用一个 `TWINNY_HOME`：

```sh
TWINNY_HOME="$HOME/.twinny-trae"
```

如果同时保留 Codex 版和 Trae CLI 版，建议分别使用：

```sh
TWINNY_HOME="$HOME/.twinny-codex"
TWINNY_HOME="$HOME/.twinny-trae"
```

这样两套配置、数据库和运行状态不会相互覆盖。

## 当前版本限制

当前实现是最小可用版，不是完整的“去 Codex 化”重构。已知限制如下：

- 内部模块名和类型名仍大量保留 `codex` 前缀
- 配置字段仍叫 `[codex]` 和 `codex_home`
- 部分用户可见文案仍会出现 “Codex thread” 等历史表述
- 当前目标是跑通 `traecli` 主链路，不是把所有历史命名一起彻底重构

## 常见问题

### 1. `traecli login status` 失败

先手动登录：

```sh
traecli login
```

然后重新运行 Twinny 安装或启动命令。

### 2. Twinny 看起来仍然在读 `~/.codex`

优先检查 `config.toml` 是否已经设置：

```toml
[codex]
backend = "traecli"
binary = "traecli"
```

同时确认 profile home 是否指向 Trae：

```toml
[profiles.host]
codex_home = "~/.trae"
```

### 3. 想直接用源码调试

可以直接前台运行：

```sh
npm install
TWINNY_HOME="$HOME/.twinny-trae" ./node_modules/.bin/tsx src/main.ts run
```

### 4. 安装完成但飞书没有响应

按顺序检查：

1. `traecli login status`
2. `doctor`
3. 飞书应用权限和事件订阅
4. Twinny 日志中是否出现 app-server 启动失败

## 建议的最短落地路径

如果目标只是尽快跑通，建议按下面顺序执行：

```sh
npm install
traecli login
TWINNY_HOME="$HOME/.twinny-trae" ./node_modules/.bin/tsx src/main.ts install --backend traecli
TWINNY_HOME="$HOME/.twinny-trae" ./node_modules/.bin/tsx src/main.ts doctor
TWINNY_HOME="$HOME/.twinny-trae" ./node_modules/.bin/tsx src/main.ts run
```

然后在飞书里给 bot 发消息做第一轮验证。
