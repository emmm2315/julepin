# 聚乐拼持续集成与部署

## 发布规则

- GitHub 托管环境执行 `.github/workflows/ci.yml`。推送到 main、向 main 提交可合并的 PR 或手动触发，都可以运行检查。仓库权限只读。Linux 使用 Playwright 配套的 Chromium，Windows 本机仍使用 Edge。
- 检查包括 npm 锁定安装、类型检查、前端构建、Go 依赖校验、静态检查、竞态测试、Linux 和 Windows 编译、独立 PostgreSQL 浏览器回归以及进程重启验证。
- 部署端每隔约三分钟轮询一次。只有本仓库 main 上精确匹配当前提交、来源为 push 且结果成功的 CI 才能发布。PR、手动检查和其他分支的结果均不会触发部署。应用发布前会再次核对 main。
- 服务器使用公共只读 Git 和 GitHub API 拉取代码。锁文件依赖预取禁止 npm 生命周期脚本。单独的非特权、断网容器运行前端构建、Go 测试及编译。应用使用专用数据库角色和持久化卷，网页仅映射服务器回环端口 18681，数据库端口不映射到主机。
- 程序先在临时端口检查首页、脚本和 API，再替换在线进程。切换时可能短暂断开。替换失败会尝试重启上一版。切换前会生成数据库快照并检查备份目录清单。现有数据库和新旧程序必须兼容，程序回滚不会自动恢复数据库。

## 安装和升级部署工具

以下命令在受信任的 Linux 主机上执行。需要 systemd、Docker、Git、curl、jq、tar、openssl、flock、ss 和 GNU coreutils。仓库脚本固定同步 emmm2315/julepin 的 main。其他仓库需调整后自行审查。预先准备 node:24-alpine、golang:1.25-alpine、postgres:17-alpine 和 nginx:alpine 镜像。运行时只借用最后一个镜像的文件系统，入口为聚乐拼 Go 程序。服务不会自行拉取新基础镜像。

从已审查的版本取出本目录，确认服务器没有其他应用使用 /opt/julepin 或端口 18681。若依赖源需要代理，可由管理员在主机的 /etc/default/julepin-sync 中设置 JULEPIN_BUILD_PROXY。不要在仓库中加入服务器凭据。根权限脚本不从后续推送中自动更新，运维工具变更需重新审查并手动安装。

```bash
cd ops/deploy
sudo bash install
sudo systemctl start julepin-sync.service
sudo journalctl -u julepin-sync.service -n 25 --no-pager
sudo readlink /opt/julepin/current
curl -fsS http://127.0.0.1:18681/api/v1/events
sudo systemctl enable --now julepin-sync.timer
```

如果日志显示正在等待成功的 CI，先核对 Actions，再运行一次服务。首次安装生成的数据库配置只保存在 /opt/julepin/private，需独立妥善备份。数据库卷为 julepin-pg。宿主机不需要开放新公网端口。

## 访问与故障处理

将已验证身份的 SSH 主机别名填入命令，在本机建立转发后打开 http://localhost:18682/host。同一台电脑用另一个浏览器或无痕会话模拟第二位成员。这个本机链接不能直接发给其他设备。服务器版与 Windows 离线版使用独立数据。

```bash
ssh -N -T -o StrictHostKeyChecking=yes -o ExitOnForwardFailure=yes -L 127.0.0.1:18682:127.0.0.1:18681 YOUR_SSH_ALIAS
```

检查当前版本、上一个版本与后台任务。

```bash
sudo systemctl list-timers julepin-sync.timer
sudo journalctl -u julepin-sync.service -n 30 --no-pager
sudo readlink /opt/julepin/current
sudo readlink /opt/julepin/previous
sudo docker ps --filter label=org.julepin.project=julepin
sudo du -sh /opt/julepin/{backups,cache,releases}
```

执行 `sudo /opt/julepin/bin/sync rollback` 会校验上版程序并暂停自动切换。确认 main 已修正后，用 `sudo unlink /opt/julepin/paused` 解除暂停，再运行 `sudo systemctl start julepin-sync.service`。首次部署没有上版可回退。切换前的快照位于 /opt/julepin/backups，恢复前先在独立环境验证。历史快照与程序版本会保留，定期核查磁盘用量。磁盘可用空间不足 2 GiB 时不会构建新的版本。
