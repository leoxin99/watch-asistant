# watch asistant

佳明中国站手表数据同步。北京时间每天 12:00 由 Codex 云端日报运行一轮。凭据使用云环境私密配置 GARMIN_PERSONAL_API_KEY。需要 Python 3.9 或以上。

garmin_sync.py 按指定日期读取睡眠、日常摘要和训练，支持不连续的待补日期。命令输出个人健康数据，仅在私有分析环境中使用。

```sh
python garmin_sync.py --sleep 2026-12-06 --daily 2026-12-05 --activities 2026-12-05
```

日报在私人归档中按日期、数据类别保存缺项。当天起床的睡眠和截至昨天的完整日常及训练进入本轮读取。次日携带旧缺项和停跑期间漏过的日期。相邻日期合并查询，活动分页在同一轮内完成，当天不轮询。成功取得的数据按日期或活动 ID 合并。空结果和请求失败分开记录。

## 离线数据回顾

使用私人看板已归一化的 sleep、daily、activities 归档生成可交互报告。原始 API 响应需要先按看板字段及单位归一化。个人归档和生成的 HTML 请保存在仓库外的私人目录。

```sh
python render_report.py /path/to/private/archive.json /path/to/private/report.html
```
