# 在中国大陆和海外访问极光小屋

[返回使用说明](../README.md) · [极光小屋的源码](../fjord/)

## 怎么选

- **先试游戏，预算 0 元。** 下载项目，解压并打开 `fjord/index.html`。模型、光效和音乐由手机或电脑计算。这个版本带两份模拟数据。
- **只分享玩法，预算通常也可以是 0 元。** 用 Cloudflare Pages 的免费额度放演示版。两个人各自打开，分别在浏览器里导入自己的归档。新开页面要再导入。访问者不会从网站拿到你的私有数据。
- **需要定时更新，先检查现有云任务。** 如果已有能定时执行、读取手表并写入私人看板的云任务，电脑关机也能继续。不必为了这一个任务再租机器。任务要处于启用状态，云环境里还需要可用凭据和持久化归档。
- **需要全天候运行自己的成绩站、手表服务和其他小应用**，可以先月付试腾讯云轻量应用服务器。两人低频使用，首选新加坡 2 核 2GB 的入门型。若你们常用网络到香港实测更稳，可选香港。只用一台机器也能同时服务境内外访客。

域名注册、DNS、托管和计算可以向不同服务商购买。已经在 Cloudflare 注册了域名，就有了可续费的名字和可以管理的 DNS 记录。成绩站若托管在 Pages，已有服务负责把网页发给访客。要运行本项目的 Python 常驻进程、定时取数和保存文件，还需要持续运行的环境。只把域名指向某个地址不会自动运行程序。

## 两人小站的费用

下表采用 **2026 年 12 月 13 日查到的官网公开价**。报价为 Linux 常规套餐，未计活动、税费、汇率、备份和可能的流量超额。新购和续费前请再核对购物车。

| 选择 | 计算与系统盘 | 公网流量 | 每月 | 按月价折算 12 个月 |
| --- | --- | --- | ---: | ---: |
| 腾讯云中国站，新加坡或东京 | 2 核、2GB、40GB SSD | 峰值 20 Mbps，每月 512GB 出站 | ¥30 | ¥360 |
| 腾讯云中国站，中国香港 | 2 核、2GB、40GB SSD | 峰值 20 Mbps，每月 512GB 出站 | ¥38 | ¥456 |
| AWS 全球站 Lightsail，新加坡，含公网 IPv4 | 2 vCPU、1GB、40GB SSD | 每月 2TB，按该产品双向口径计算 | US$7 | US$84 |
| AWS 全球站 Lightsail，新加坡，含公网 IPv4 | 2 vCPU、2GB、60GB SSD | 每月 3TB，按该产品双向口径计算 | US$12 | US$144 |

腾讯云上述境外入门套餐的出站超额，新加坡和东京每 GB 约 0.8 元，香港每 GB 约 1 元。两人用不值得为大流量套餐加钱。若未来分享访问量显著增加，先把公开的演示文件移到静态托管，私人 API 继续独立运行。

[腾讯云价格与续费](https://cloud.tencent.com/document/product/1207/73452) · [腾讯云购买说明](https://cloud.tencent.com/document/product/1207/44580) · [腾讯云公网说明](https://cloud.tencent.com/document/product/1207/79254) · [Lightsail 价格](https://aws.amazon.com/lightsail/pricing/) · [Lightsail 计费问答](https://aws.amazon.com/lightsail/faq/)

## 规格和体验有什么关系

| 规格 | 它影响什么 | 本项目的选择 |
| --- | --- | --- |
| CPU 核数 | 同时处理请求、解析运动文件和压缩页面的能力 | 2 核能运行 Python 服务和 HTTPS 代理。视频转码、模型推理和大量并发需要另估。 |
| 内存 RAM | 运行时可同时展开多少数据 | 2GB 起步。大批量 FIT、Apple ZIP 解析和多个容器同时运行可能需要 4GB。常态内存紧张或频繁被系统终止时再扩容。 |
| SSD 容量 | 操作系统、镜像、日志、历史原始记录和备份 | 40GB 起步。每月检查剩余容量，尤其是有 GPS 轨迹或完整采样时。把加密备份单独存放。 |
| GPU | 3D 绘制和本地特效 | 浏览器使用终端设备的 GPU。服务器负责送出文件和计算数据，普通云主机即可。 |
| 峰值带宽 Mbps | 一次最多能多快传文件，很多人同时访问会共享 | 20 Mbps 除以 8 约为 2.5 MB/s。750 KB 文件理想传输约 0.3 秒，尚未计 DNS、握手、拥塞和渲染。 |
| 流量包 GB/月 | 全月累计传输了多少数据，超额可能计费 | 两人每天各打开 10 次，每次按 1 MB 算，30 天约 600 MB。完整看板带原始数据时可能大得多。 |
| 时延、抖动和丢包 | 等待第一屏、登录、刷新时是否顺畅 | 地理距离、运营商路由和高峰拥堵都会影响。高带宽无法消除高时延。 |
| 公网 IPv4 与 DNS | 手机是否有可达的地址，域名能否解析到主机 | 首次使用优先选含独立公网 IPv4 的套餐。未配通 IPv6 前不要添加 AAAA。 |
| 快照、备份和续费 | 出错后能否恢复，以及停止使用后是否继续收费 | 先备份并实测还原。预付费服务器一般按购买期计费，关机不等于退租。按小时计费的资源也可能在关机后继续扣款。 |

服务器在新加坡或香港可以面向全球提供服务，具体可达性取决于双方网络。腾讯云明确提示境外线路跨境的延迟和丢包风险。先在实际使用地点用家庭 Wi-Fi、手机 4G/5G 和另一人的网络，分别于白天和晚高峰测试。用浏览器看第一屏、刷新摘要和再次打开的时间。跨境卡顿时优先对比地区和线路。

大陆境内公网网站通常要先完成 ICP 备案。只在香港、新加坡等境外节点托管时，一般无需办理大陆接入商的 ICP 备案。公安联网备案、业务许可和数据合规是另外的事项，有疑问应向所在地主管部门或接入商核实。Cloudflare 的全球代理与其单独提供的中国网络有不同的覆盖和要求。域名在 Cloudflare 注册，也要区分仅由其解析和实际向其注册域名两种情形。

[腾讯云备案资源要求](https://cloud.tencent.com/document/product/243/18908) · [备案域名要求](https://cloud.tencent.com/document/product/243/19627) · [网站备案说明](https://help.aliyun.com/zh/icp-filing/basic-icp-service/user-guide/icp-filing-application-overview) · [Cloudflare 中国网络](https://developers.cloudflare.com/china-network/)

## 不租机，直接把演示版放到 Cloudflare

1. 在电脑下载项目并解压。把 `fjord` 文件夹中的 `index.html`、`style.css`、`world.js`、`health.js`、`cabin-icon.png` 和 `vendor` 文件夹放进一个干净目录。也可在项目根目录执行 `mkdir -p ../demo && python fjord.py ../demo/index.html`，直接上传生成的 `demo` 文件夹。不要带 `--archive` 或个人名字。
2. 在 Cloudflare 的 Workers & Pages 里选择创建应用，使用 Pages 的 Direct Upload 拖入演示目录或含顶层 `index.html` 的 ZIP。上传后会给出访问地址。需要域名时，在 Pages 项目的 Custom domains 里添加空闲子域名，如 `play.example.com`。不要改正在使用的成绩站根域名。
3. 用无痕窗口确认「档案」下两人均标明模拟数据，再把链接发给朋友。**公开网址的内容能被任何访问者下载。** 浏览器只在当前窗口读取你另外选择的归档文件。若是别人的网站，请先确认代码可信，私人档案优先用自己保管的离线文件打开。

[Pages 上传指南](https://developers.cloudflare.com/pages/get-started/direct-upload/) · [绑定子域名](https://developers.cloudflare.com/pages/configuration/custom-domains/) · [免费计划限制](https://developers.cloudflare.com/pages/platform/limits/)

## 租一台全天在线的主机

1. 进入 [腾讯云轻量应用服务器](https://cloud.tencent.com/product/lighthouse)，选新加坡或香港、Linux 系统镜像 Ubuntu 24.04 LTS、2 核 2GB、40GB SSD、含公网 IPv4。先买 1 个月，核对当前月价、续费价、超额单价，试用期先不勾自动续费。选择 SSH 密钥登录并妥善保存私钥。
2. 记录公网 IP。防火墙放行 TCP 80 和 443。SSH 22 尽量限制为自己的管理地址，保持云控制台可用。不要向公网开放应用内部端口 8787。按 [Docker 官方 Ubuntu 教程](https://docs.docker.com/engine/install/ubuntu/) 安装 Docker Engine 和 Compose 插件，执行 `docker compose version` 验证。
3. 在 Cloudflare 控制台选择原有域名，新增 A 记录 `watch` 指向这台机器。先用 DNS only，方便核对解析与签发证书。这会暴露源站公网 IP，需保持防火墙和安全更新。访问者直接连接 Caddy，它会申请浏览器信任的证书。后续若要经 Cloudflare 转发，先评估健康数据在代理处解密的影响，并使用 Full (strict)。
4. 登录服务器，在有权运行 Docker 的终端执行下方命令，把示例域名换成自己的。Apple 用户把末行的 `garmin` 换成 `apple` 并完成 [iPhone 授权](../README.md#apple-watch-如何自动更新)。

```sh
git clone https://github.com/leoxin99/watch-asistant.git
cd watch-asistant
sh deploy.sh garmin watch.example.com
```

5. 将新密码保存到密码管理器。手机访问 `https://watch.example.com/fjord`，沿用看板的访问保护。iPhone 在 Safari 的分享菜单选「添加到主屏幕」，安卓在浏览器菜单选同名选项。之后可点图标进入。若浏览器清掉凭据，仍可能需要重新验证。
6. 测试成功后再决定是否续费。续费前从控制台确认价格、流量和到期时间。搬家前先备份私有数据并验证恢复，切换 DNS 并确认访问正常，再按供应商规则释放旧实例及不再需要的独立资源。

[Cloudflare 代理与 DNS only](https://developers.cloudflare.com/dns/proxy-status/) · [HTTPS 严格模式](https://developers.cloudflare.com/ssl/origin-configuration/ssl-modes/full-strict/)

## 两个人怎么保护隐私

一个自托管实例连接一个数据源。服务版的第一个角色读取当前用户归档，第二个角色允许临时导入。两个角色只是同一台设备上的展示位置，能打开当前窗口的人可以切换查看。需要互相隔离时，每人用自己的设备打开一份演示文件并只导入自己的数据。需要独立长期同步时，再为每人部署独立实例、域名、数据卷与访问凭据。

已有每日任务时，首次启用另一套 Garmin 常驻程序前先确定由哪一套负责取数。两个安装各有去重状态，独立启动会造成同一天两轮读取。不要把私有游戏 HTML、导入的 JSON、FIT、GPS 轨迹、环境配置、密钥或健康截图发到公开 GitHub 或 Pages。游戏没有新增账号系统。若要在公网长期提供真实数据，就要保留访问控制，或仅在可信私网内提供服务。
