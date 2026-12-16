# 一张餐图如何计费和估算

[回到首页](../README.md) · [微信云函数部署](CLOUDBASE.md) · [个人服务](SETUP.md) · [薄荷询价](PRICING.md) · [下载后离线试算](vision-cost.html)

核对时间为北京时间 2026 年 12 月 17 日。模型、别名、可用区、免费配额和价格都可能变化，上线当天请重查官方页。本项目只为指定服务各写一个适配器，不会自动切换，未以真实照片验证准确度。

## 先选哪一家

**微信小范围试用建议先用北京地域的千问**。价格较低、支持视觉输入，内地模型服务和调用数据说明可以直接核对。已有 DeepSeek 账号可用 `deepseek-flash`。优先试用免费额度可选择智谱。需要合同约定的菜品库、标准食物编码和配料表时，另向薄荷核价。不能从价格推断哪家更准。

| 提供方 | 微信云函数 | 个人服务 | 未命中缓存输入 / 输出，每百万 token | 示例 90 张/月 |
| --- | --- | --- | ---: | ---: |
| [千问 3.7 Flash](https://help.aliyun.com/zh/model-studio/model-pricing)，北京单次输入不超过 32K | `qwen` | `--provider qwen` | ¥0.20 / ¥0.80 | ¥0.0558 |
| [DeepSeek Flash](https://api-docs.deepseek.com/zh-cn/quick_start/pricing)，空闲 | `deepseek` | `--provider deepseek` | ¥1 / ¥4 | ¥0.279 |
| 同上，高峰 | 同上 | 同上 | ¥2 / ¥8 | ¥0.558 |
| [智谱 GLM-4.6V-Flash](https://docs.bigmodel.cn/cn/guide/models/free/glm-4.6v-flash) | `glm` | `--provider glm` | 当前标为免费，受平台额度限制 | 额度内 ¥0 |
| [薄荷科学 AI](https://api.boohee.com/open-interface/v1/string/market_page?title=boohee_ai_service) | 暂无 | `--provider boohee` | 个人看开通页，企业按合同 | 公开资料不足以计算 |

计算示例按每张图合计 1,500 输入 token（图像与指令）和 400 输出 token，非思考模式，未扣缓存和赠送额度。**月估算 = 张数 × (输入单价 × 1,500 + 输出单价 × 400) ÷ 1,000,000**。这是情景估计，未实测用量，也未含云函数、存储、网络、重拍及其他平台费用。两人每天各 3 张、30 天共 180 张，在默认 200 张/月的共享限额内。重拍和失败可能消耗余量。

- [DeepSeek 图像理解](https://api-docs.deepseek.com/zh-cn/guides/vision/)使用 `deepseek-flash`。官方定价页目前对应 V4.1-Flash-1214，V4 Pro 在同一页没有图像理解能力。北京时间周一至周五 09:00–12:00 和 14:00–18:00 为高峰，周末及中国法定节假日全天为空闲。
- [千问视觉](https://help.aliyun.com/zh/model-studio/vision)使用 `qwen3.7-flash`，不要混用其他区域的密钥和价格。[智谱定价](https://docs.bigmodel.cn/cn/guide/start/pricing)不保证免费模型长期供应。
- [CloudBase 标价](https://cloudbase.net/pricing)有一个免费环境、每月 3,000 资源点，需关注续期。个人版限时 ¥19.9/月。以具体微信账号的开通界面、云函数可选运行时长和资源使用为准。总成本还可能包含服务端、开发者认证和合规支出。

## 个人服务开启

先按 [SETUP.md](SETUP.md) 初始化个人服务、HTTPS 和设备配对。将整个 `mobile` 目录部署到受信任的私有环境，Python 服务复用 `cloudfunctions/wristMeal/vision.json` 与 `foods.json`。只启用一个提供方，例如

```sh
python -m service serve --enable-photo --provider qwen
```

本机终端会隐藏密钥输入。托管环境用机密管理器注入相应变量。千问为 `DASHSCOPE_API_KEY`，DeepSeek 为 `DEEPSEEK_API_KEY`，智谱为 `ZHIPU_API_KEY`，薄荷为 `BOOHEE_API_KEY`。没有 `--enable-photo` 时只提供可选档案同步。薄荷兼容原调用方式，`--checks` 仅影响薄荷异步详情查询。

两端把确认页的提供方标识随图传给网关。若服务端换了提供方，网关拒绝旧请求，需先刷新状态、重新选图。旧客户端未指定提供方时只兼容薄荷。微信云函数和独立个人服务分别计数，默认上限各自独立。只需微信识餐时不用安装 Python。

## 哪些数字值得信任

1. 相机采集单人份，客户端重绘，用户按张确认再提交。模型只接收这张图和固定指令。没有给模型任何能读写手表、操作账户或访问外部链接的工具。
2. 三家视觉模型返回中文菜名、估计可食净重和每百克营养。只接受最多 12 项、重量与营养在允许范围内的 JSON。截断回复、明显不合理的宏量营养之和、纤维超出总碳水或能量矛盾会导致拒绝。范围和能量差容差用于数据校验，不是营养学诊断。
3. 仅当菜名严格命中无油、无调味、处理方式一致的 20 种单品名称时，改用 [USDA FoodData Central SR Legacy](https://fdc.nal.usda.gov/download-datasets) 的每百克标准值。其余仍是模型估算。名称命中不能证明菜品识别正确，标准值也无法识别隐藏的油盐或保证份量。可查看 [foods.json](../cloudfunctions/wristMeal/foods.json) 中的英文定义和 FDC ID。`python scripts/nutrients.py /path/to/SR-Legacy` 可从解压的官方 CSV 重建表格。
4. 总值按各食物每 100 克数值乘以该项估计重量再求和。选填整餐可食净重后按原比例缩放，不会再调模型。缺项显示「—」，不会用零替代。识别对象或做法有误时重拍，分餐拍摄比一大桌共享菜更适合。热量和营养仅供生活记录，不能用于过敏判断、药物剂量或疾病饮食决策。
5. [2025 年饮食评估系统综述](https://doi.org/10.1017/S0007114525000522)指出样本、人群和偏倚局限。相关性不能证明某一餐准确。上线前可用 30–50 张自愿提供、去身份的称重餐图分开测单品、混合菜与外卖。固定模型版本和提示，分别报菜名正确率、拒识率、每餐热量绝对误差中位数、蛋白质等各项克数误差、缺项率与延迟。计成本时另计重拍和失败。未完成这一步前不宣称达到某个准确率。

## 照片隐私

识餐服务要联网。业务数据库不存图，托管平台日志与第三方服务的数据政策需分别确认。阿里云百炼说明不会把用户数据用于模型训练，也写明会依规存储模型与应用调用数据。确认服务条款符合自己的用途后再用。不要在这张图中包含人脸、证件、订单、屏幕或住址。

[千问说明](https://help.aliyun.com/zh/model-studio/privacy-notice) · [DeepSeek 政策](https://cdn.deepseek.com/policies/zh-CN/deepseek-privacy-policy.html) · [智谱政策](https://docs.bigmodel.cn/cn/terms/privacy-policy) · [薄荷政策](https://api.boohee.com/open-interface/v1/string/market_page?title=boohee_ai_privacy)
