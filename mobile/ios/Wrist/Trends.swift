import SwiftUI

struct Trends: View {
    @EnvironmentObject var model: WristStore
    @State private var selected = -1

    private func coverage(_ audit: J) -> some View {
        Panel {
            NavigationLink {
                ListPage(title: "近 7 日记录核对") {
                    Panel {
                        FinePrint("截至所选日期前一天的 7 个完整日。睡眠按起床日归类。点日期查看明细。")
                        ForEach(audit["rows"].list, id: \.dateID) { row in
                            Divider()
                            NavigationLink {
                                DayPage(date: row["date"].string)
                            } label: {
                                VStack(alignment: .leading, spacing: 5) {
                                    HStack {
                                        Text(row["label"].text).font(.headline)
                                        Spacer()
                                        Arrow()
                                    }
                                    Text("睡眠 " + row["sleep"].text + "　步数 " + row["steps"].text + "　活动 " + row["activity"].text)
                                        .font(.subheadline).monospacedDigit()
                                    if !row["flags"].string.isEmpty { FinePrint(row["flags"].string) }
                                }.frame(maxWidth: .infinity, alignment: .leading)
                            }.buttonStyle(.plain)
                        }
                        FinePrint(audit["description"].text)
                    }
                }
            } label: {
                TitleLabel(title: "近 7 日记录核对", detail: "按日查看")
            }.buttonStyle(.plain)
            FinePrint(audit["summary"].text)
        }
    }
    let labels = ["睡眠", "步数", "静息心率", "运动"]
    let colors: [Color] = [.indigo, .teal, .pink, .blue]
    var body: some View {
        let trend = model.view["trend"]
        Dashboard(title: "趋势", caption: "截至 " + trend["asOf"].text) {
            Picker("周期", selection: $model.span) {
                ForEach([7, 28, 90], id: \.self) { n in Text("\(n) 天").tag(n) }
            }.pickerStyle(.segmented)
            Panel {
                NavigationLink {
                    ListPage(title: trend["title"].text + " · 每日记录") {
                        Panel {
                            Datum(
                                label: "前 \(trend["span"].text) 天 · \(trend["previousN"].text) 天有效",
                                value: trend["previous"].text)
                            ForEach(trend["bars"].list.reversed(), id: \.dateID) { b in
                                Divider()
                                NavigationLink {
                                    DayPage(date: b["date"].string)
                                } label: {
                                    HStack {
                                        Datum(label: b["day"].text, value: b["value"].text)
                                        Arrow()
                                    }
                                }.buttonStyle(.plain)
                            }
                        }
                    }
                } label: {
                    TitleLabel(
                        title: trend["title"].text + " · 日均",
                        detail: trend["n"].text + " / " + trend["span"].text + " 天有效")
                }.buttonStyle(.plain)
                HeroNumber(value: trend["mean"].text)
                FinePrint(trend["comparison"].text)
                if !trend["dayScope"].string.isEmpty {
                    FinePrint(trend["dayScope"].text)
                }
                bars(trend)
                Picker("指标", selection: $model.metric) {
                    ForEach(labels.indices, id: \.self) { i in Text(labels[i]).tag(i) }
                }.pickerStyle(.segmented)
            }
            Panel {
                Label("近 \(trend["pairSpan"].text) 日 · 力量训练与睡眠", systemImage: "moon.fill")
                    .font(.subheadline.bold()).foregroundStyle(.indigo)
                Text(trend["insight"].text).font(.headline)
                ForEach(trend["comparisons"].list, id: \.groupID) { row in
                    Datum(label: row["group"].text + " · " + row["n"].text + " 晚", value: row["value"].text)
                }
                DisclosureGroup("核对样本与方法") {
                    VStack(alignment: .leading, spacing: 12) {
                        FinePrint("按当日最后一场力量训练结束时间分组，只纳入其后开始、次日起床的睡眠。每组至少 5 晚才比较。20 点为观察分界，不能据此判断因果。")
                        if trend["partial"].flag { FinePrint("Apple 健康仅显示已授权且可见的活动，可能遗漏训练。") }
                        ForEach(trend["paired"].list, id: \.dateID) { pair in
                            NavigationLink {
                                DayPage(date: pair["date"].string)
                            } label: {
                                HStack {
                                    Datum(label: pair["label"].text, value: pair["value"].text)
                                    Arrow()
                                }
                            }.buttonStyle(.plain)
                        }
                    }.padding(.top, 10)
                }.font(.subheadline)
                FinePrint("个人观察，仅供参考。")
            }
            coverage(trend["audit"])
        }
        .onChange(of: model.metric) { _, _ in
            selected = -1
            model.redraw()
        }
        .onChange(of: model.span) { _, _ in
            selected = -1
            model.redraw()
        }
    }
    @ViewBuilder private func bars(_ trend: J) -> some View {
        let list = trend["bars"].list
        let count = max(1, list.count)
        let target = list.indices.contains(selected) ? selected : count - 1
        let tight = count > 7
        GeometryReader { g in
            let width = g.size.width / CGFloat(count)
            ZStack(alignment: .bottomLeading) {
                VStack {
                    ForEach(0..<4) { _ in
                        Divider()
                        Spacer()
                    }
                }.padding(.vertical, 20)
                HStack(alignment: .bottom, spacing: 0) {
                    ForEach(list.indices, id: \.self) { i in
                        let b = list[i]
                        let value = CGFloat(b["fraction"].number ?? 0)
                        let tint: Color =
                            b["missing"].flag
                            ? Color.secondary.opacity(0.25)
                            : i == target ? .blue : colors[model.metric].opacity(0.77)
                        VStack(spacing: 5) {
                            if !tight {
                                Text(b["tiny"].text).font(.system(size: 10)).lineLimit(1).minimumScaleFactor(
                                    0.65)
                            }
                            RoundedRectangle(cornerRadius: tight ? 1.2 : 5)
                                .fill(tint).frame(
                                    width: max(1, width * (tight ? 0.76 : 0.61)), height: max(3, value * 98))
                            if !tight { Text(b["label"].text).font(.caption) }
                        }.frame(width: width).foregroundStyle(.secondary)
                    }
                }
            }
            .contentShape(Rectangle())
            .gesture(
                DragGesture(minimumDistance: 0).onChanged { p in
                    selected = max(0, min(count - 1, Int(p.location.x / max(1, width))))
                })
        }
        .frame(height: 147)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("趋势柱图，点上方有效天数查看完整列表")
        .accessibilityValue(trend["mean"].text)
        if list.indices.contains(target) {
            let entry = list[target]
            NavigationLink {
                DayPage(date: entry["date"].string)
            } label: {
                HStack {
                    Datum(label: entry["day"].text, value: entry["missing"].flag ? "未记录" : entry["value"].text)
                    Arrow()
                }.frame(minHeight: 32)
            }.buttonStyle(.plain)
        }
    }
}
