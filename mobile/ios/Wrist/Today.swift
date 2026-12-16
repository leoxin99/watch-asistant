import SwiftUI

struct Today: View {
    @EnvironmentObject var model: WristStore
    @State private var meal: MealRoute?
    var body: some View {
        let v = model.view
        let day = v["yesterday"]
        let food = v["food"]
        let night = v["night"]
        Dashboard(title: "今天", caption: v["dayLabel"].text) {
            NavigationLink {
                ListPage(title: "睡眠与基线") {
                    SleepPanel(night: night)
                    Panel {
                        Datum(label: "此前有效夜晚均值", value: night["baseline"].text)
                        FinePrint("不含本次睡眠。最多取之前 7 个有记录的夜晚，按北京时间起床日归档。")
                        ForEach(night["sample"].list, id: \.dateID) { row in
                            NavigationLink {
                                DayPage(date: row["date"].string)
                            } label: {
                                HStack {
                                    Datum(label: row["label"].text, value: row["value"].text)
                                    Arrow()
                                }
                            }.buttonStyle(.plain)
                        }
                    }
                }
            } label: {
                VStack(alignment: .leading, spacing: 9) {
                    HStack {
                        Label(v["day"].string == model.mealDay ? "昨夜睡眠" : "快照当夜", systemImage: "moon.fill")
                            .font(.headline)
                        Spacer()
                        Image(systemName: "chevron.right").font(.caption.bold())
                    }
                    HeroNumber(value: night["title"].text)
                    Text(night["note"].text).font(.subheadline).fixedSize(horizontal: false, vertical: true)
                }
                .foregroundStyle(.white)
                .frame(maxWidth: .infinity, minHeight: 134, alignment: .leading)
                .padding(.horizontal, 20).padding(.vertical, 16)
                .background {
                    Image("Fjord").resizable().scaledToFill()
                        .overlay(
                            LinearGradient(
                                colors: [.black.opacity(0.18), .clear], startPoint: .leading,
                                endPoint: .trailing))
                }.clipShape(RoundedRectangle(cornerRadius: 24))
            }.buttonStyle(.plain)
            if model.demo {
                NavigationLink {
                    Preferences()
                } label: {
                    Label("正在查看示例，接入我的 Apple 健康", systemImage: "applewatch")
                        .font(.subheadline.weight(.medium)).frame(maxWidth: .infinity, alignment: .leading)
                }
            }
            if v["day"].string != model.mealDay {
                FinePrint("手表摘要截至 " + v["day"].text + "。请下拉刷新或更新归档。")
            }
            NavigationLink {
                DayPage(date: day["date"].string)
            } label: {
                TitleLabel(title: v["day"].string == model.mealDay ? "昨天" : "快照前日", detail: day["label"].text)
            }.buttonStyle(.plain)
            Panel {
                Summary(day: day)
                Divider()
                ActivityRows(day: day)
            }
            NavigationLink {
                FoodHistory()
            } label: {
                TitleLabel(title: "今日饮食", detail: "已记 " + food["count"].text + " 餐")
            }.buttonStyle(.plain)
            if !food["meals"].list.isEmpty {
                Panel {
                    Button {
                        meal = MealRoute(id: food["meals"][0]["id"].string)
                    } label: {
                        HStack(spacing: 12) {
                            SymbolBadge(symbol: "fork.knife", tint: .orange)
                            VStack(alignment: .leading, spacing: 4) {
                                Text(
                                    food["calories"].text == "—"
                                        ? "热量待补" : "约 " + food["calories"].text + " 千卡"
                                )
                                .font(.headline)
                                let first = food["meals"][0]
                                Text(
                                    first["slotTitle"].text + " · " + first["title"].text
                                        + (food["meals"].list.count > 1 ? " 等" : "")
                                )
                                .font(.footnote).foregroundStyle(.secondary).lineLimit(2)
                            }
                            Spacer()
                            Arrow()
                        }.contentShape(Rectangle())
                    }.buttonStyle(.plain)
                    if food["meals"].list.count > 1 {
                        Divider()
                        Nutrients(data: food)
                    }
                }
            }
            ActionButton(label: "拍照记餐", icon: "camera") { meal = MealRoute() }
                .disabled(!model.canEdit)
            if let last = model.book.lastRead, !model.demo {
                FinePrint("手表快照截至 " + v["day"].text + "  ·  最近读取 " + CN.local(last))
            }
        }
        .sheet(item: $meal) { route in MealEditor(route: route) }
    }
}

extension J {
    var dateID: String { self["date"].string }
    var mealID: String { self["id"].string }
    var titleID: String { self["title"].string }
    var nameID: String { self["name"].string }
    var groupID: String { self["group"].string }
}

struct SymbolBadge: View {
    let symbol: String
    let tint: Color
    var body: some View {
        Image(systemName: symbol).font(.system(size: 19, weight: .semibold))
            .foregroundStyle(tint).frame(width: 42, height: 42)
            .background(tint.opacity(0.1), in: RoundedRectangle(cornerRadius: 14))
            .accessibilityHidden(true)
    }
}

struct Summary: View {
    @Environment(\.dynamicTypeSize) private var type
    let day: J
    var body: some View {
        let layout =
            type.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading)) : AnyLayout(HStackLayout())
        layout {
            Metric(name: "步数", icon: "figure.walk", accent: .teal, value: day["steps"].text)
            Divider()
            Metric(name: "静息心率", icon: "heart.fill", accent: .pink, value: day["rest"].text, unit: "次/分")
            Divider()
            Metric(name: "运动", icon: "timer", accent: .blue, value: day["minutes"].text, unit: "分")
        }.fixedSize(horizontal: false, vertical: true)
    }
}
struct ActivityRows: View {
    let day: J
    var body: some View {
        let rows = day["activities"].list
        ForEach(rows.indices, id: \.self) { i in
            if i > 0 { Divider() }
            ActivityRow(row: rows[i])
        }
        if rows.isEmpty || day["partial"].flag { FinePrint(day["note"].text) }
    }
}
struct ActivityRow: View {
    let row: J
    var icon: String {
        switch row["kind"].string {
        case "strength": return "dumbbell.fill"
        case "run": return "figure.run"
        case "walk": return "figure.walk"
        default: return "figure.mixed.cardio"
        }
    }
    var body: some View {
        NavigationLink {
            SessionPage(row: row)
        } label: {
            HStack(spacing: 10) {
                SymbolBadge(symbol: icon, tint: row["kind"].string == "strength" ? .blue : .teal)
                VStack(alignment: .leading, spacing: 4) {
                    Text(row["title"].text).font(.headline).lineLimit(2)
                    Text(
                        row["day"].text + "  " + row["start"].text
                            + (row["stale"].flag ? " · 待核对" : row["changed"].flag ? " · 已改" : "")
                    )
                    .font(.caption).foregroundStyle(.secondary)
                }
                Spacer()
                Text(row["detail"].text).font(.subheadline).foregroundStyle(.secondary).multilineTextAlignment(
                    .trailing)
                Arrow()
            }.contentShape(Rectangle())
        }.buttonStyle(.plain)
    }
}
struct SleepPanel: View {
    let night: J
    private let colors: [Color] = [.indigo, .blue, .cyan, .orange]
    var body: some View {
        Panel {
            Label("睡眠", systemImage: "moon.fill").font(.headline).foregroundStyle(.indigo)
            HeroNumber(value: night["title"].text)
            FinePrint(night["range"].text)
            if night["showBar"].flag {
                GeometryReader { g in
                    HStack(spacing: 0) {
                        ForEach(0..<4, id: \.self) { i in
                            colors[i].frame(
                                width: g.size.width * CGFloat(night["stages"][i]["fraction"].number ?? 0))
                        }
                    }.clipShape(Capsule())
                }.frame(height: 12).accessibilityHidden(true)
            }
            ForEach(night["stages"].list.indices, id: \.self) { i in
                HStack {
                    Circle().fill(colors[i]).frame(width: 9, height: 9)
                    Datum(label: night["stages"][i]["name"].text, value: night["stages"][i]["value"].text)
                }
            }
            if night["score"].text != "—" { Datum(label: "设备评分", value: night["score"].text) }
            FinePrint("手表分期为估算，横条表示各阶段合计占比。未记录的字段显示为 —。")
        }
    }
}
struct DayPage: View {
    @EnvironmentObject var model: WristStore
    let date: String
    var body: some View {
        let detail = model.day(date)
        ListPage(title: date) {
            SleepPanel(night: detail["sleep"])
            Panel {
                Summary(day: detail)
                Divider()
                Datum(
                    label: "日内最低 / 最高心率", value: detail["low"].text + " / " + detail["high"].text,
                    detail: "次/分")
                if detail["pressure"].text != "—" {
                    Datum(label: "平均压力", value: detail["pressure"].text)
                }
                Divider()
                ActivityRows(day: detail)
            }
            if !detail["food"]["meals"].list.isEmpty { FoodCard(food: detail["food"]) }
            Panel { Fields(source: detail["source"]) }
        }
    }
}
