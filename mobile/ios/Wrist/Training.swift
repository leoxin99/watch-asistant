import SwiftUI

struct Training: View {
    @EnvironmentObject var model: WristStore
    @State private var filter = 0
    var body: some View {
        let stats = model.view["training"]
        let sessions = model.view["sessions"].list
        let visible = sessions.filter { r in
            filter == 0 || (filter == 1 && r["kind"].string == "strength")
                || (filter == 2 && r["kind"].string == "run")
                || (filter == 3 && !["run", "strength"].contains(r["kind"].string))
        }
        Dashboard(title: "训练", caption: "近 7 日 · " + stats["start"].text + " – " + stats["end"].text) {
            Panel {
                HStack {
                    VStack(alignment: .leading, spacing: 14) {
                        Label("力量训练", systemImage: "dumbbell.fill").font(.headline).foregroundStyle(.blue)
                        HeroNumber(value: stats["total"].text + " 组")
                        ForEach(stats["top"].list, id: \.nameID) { group in
                            VStack(spacing: 6) {
                                Datum(label: group["name"].text, value: group["count"].text + " 组")
                                ProgressView(value: group["fraction"].number ?? 0)
                            }
                        }
                        if stats["top"].list.isEmpty { FinePrint("有工作组记录后显示主练部位。") }
                        NavigationLink {
                            MusclePage()
                        } label: {
                            Label("查看肌群", systemImage: "figure.arms.open").font(.subheadline)
                        }
                    }
                    Spacer()
                    MuscleFigure(rows: stats["muscles"].list)
                        .frame(minWidth: 92, idealWidth: 114, maxWidth: 146, minHeight: 222, maxHeight: 300)
                }
                if (stats["unknown"].int ?? 0) > 0 || (stats["unclassified"].int ?? 0) > 0 {
                    FinePrint("另有 \(stats["unknown"].text) 场组数未知，\(stats["unclassified"].text) 组待分类。")
                }
            }
            FinePrint("统计截至昨天的 7 个完整日。按已记录动作归类，拖动人体查看背面。")
            TitleLabel(title: "近期训练")
            Picker("类型", selection: $filter) {
                Text("全部").tag(0)
                Text("力量").tag(1)
                Text("跑步").tag(2)
                Text("其他").tag(3)
            }.pickerStyle(.segmented)
            if visible.isEmpty {
                Panel { FinePrint("还没有这类训练记录。") }
            } else {
                LazyVStack(spacing: 0) {
                    ForEach(visible.indices, id: \.self) { i in
                        if i > 0 { Divider() }
                        ActivityRow(row: visible[i]).padding(.vertical, 13)
                    }
                }.padding(.horizontal, 16)
                    .background(
                        Color(uiColor: .secondarySystemGroupedBackground),
                        in: RoundedRectangle(cornerRadius: 22))
            }
        }
    }
}

struct LiftRoute: Identifiable {
    let id = UUID()
    let session: J
    let index: Int
}

struct SessionPage: View {
    @EnvironmentObject var model: WristStore
    let row: J
    @State private var lift: LiftRoute?
    @State private var reset = false
    @State private var message = ""
    var body: some View {
        let session = model.activity(row)
        ListPage(title: row["title"].text) {
            if session == .null {
                FinePrint("这条记录已更新或不再可见。请返回训练列表。")
            } else {
                if !message.isEmpty { FinePrint(message) }
                Panel {
                    FinePrint(
                        session["date"].text + "  " + session["start"].text
                            + (session["manual"].flag ? " · 器械补录" : " · " + model.source))
                    HStack {
                        Metric(name: "计时", icon: "timer", accent: .blue, value: session["duration"].text)
                        Metric(name: "平均心率", icon: "heart.fill", accent: .pink, value: session["avgHR"].text)
                        Metric(name: "最高心率", icon: "heart.fill", accent: .pink, value: session["maxHR"].text)
                    }.fixedSize(horizontal: false, vertical: true)
                    if session["distance"].text != "—" { Datum(label: "距离", value: session["distance"].text) }
                    if !session["pace"].string.isEmpty {
                        Datum(label: "平均配速 · 按计时", value: session["pace"].text)
                    }
                    if !session["hint"].string.isEmpty { FinePrint(session["hint"].text) }
                    FinePrint("心率单位为次/分。缺项保留为空。")
                }
                if session["kind"].string == "strength" { movements(session) }
                Panel { Fields(source: session["source"]) }
            }
        }
        .sheet(item: $lift) { route in LiftEditor(route: route) }
        .alert("恢复这场训练的原始记录？", isPresented: $reset) {
            Button("恢复", role: .destructive) {
                do {
                    try model.change(["action": "reset", "id": session["id"], "expected": session["expected"]])
                } catch { message = error.localizedDescription }
            }
            Button("取消", role: .cancel) {}
        } message: {
            Text("仅移除腕记中的修正和补记。手表记录保留。")
        }
    }
    @ViewBuilder private func movements(_ session: J) -> some View {
        let moves = session["rows"].list
        let enabled = !session["id"].string.isEmpty && !session["stale"].flag && model.canEdit
        Panel {
            HStack {
                Text("工作组").font(.headline)
                Spacer()
                Text(session["sets"].text + " 组").font(.headline)
            }
            if session["stale"].flag {
                Text("手表更新了原始记录，旧修正已暂停。核对后可恢复原值再修改。")
                    .font(.subheadline).foregroundStyle(.orange)
                reference("待核对的修正", rows: session["suspended"].list)
            }
            if moves.isEmpty {
                FinePrint("设备只提供了训练摘要。可补记实际完成的动作、组数和负重。")
            }
            ForEach(moves.indices, id: \.self) { i in
                Divider()
                Button {
                    lift = LiftRoute(session: session, index: i)
                } label: {
                    HStack {
                        VStack(alignment: .leading, spacing: 5) {
                            Text(moves[i]["title"].text).font(.headline)
                            Text(moves[i]["text"].text).font(.subheadline).foregroundStyle(.secondary)
                        }
                        Spacer()
                        if moves[i]["edited"].flag { Text("已改").font(.caption).foregroundStyle(.blue) }
                        Arrow()
                    }.contentShape(Rectangle())
                }.buttonStyle(.plain).disabled(!enabled)
            }
            if (session["ungrouped"].int ?? 0) > 0 {
                FinePrint(session["ungrouped"].text + " 组缺少动作，补记时将优先认领这些组。")
            }
            if session["id"].string.isEmpty {
                FinePrint("这场训练没有稳定标识，暂时只能查看。")
            } else {
                Button {
                    lift = LiftRoute(session: session, index: moves.count)
                } label: {
                    Label("补记动作", systemImage: "plus.circle.fill")
                }.disabled(!enabled)
            }
            if session["changed"].flag || session["stale"].flag {
                Divider()
                reference("手表工作组", rows: session["original"].list)
                Button("恢复这场的手表记录", role: .destructive) { reset = true }.disabled(!model.canEdit)
            }
            FinePrint("仅修改腕记中的展示与统计，手表和 Apple 健康中的原值不变。")
        }
    }
    private func reference(_ title: String, rows: [J]) -> some View {
        DisclosureGroup(title) {
            ForEach(rows.indices, id: \.self) { i in
                Datum(label: rows[i]["title"].text, value: rows[i]["text"].text).padding(.vertical, 5)
            }
        }.font(.subheadline)
    }
}

struct LiftEditor: View {
    @EnvironmentObject var model: WristStore
    @Environment(\.dismiss) private var dismiss
    let route: LiftRoute
    @State private var group: Int
    @State private var selectedMove: J
    @State private var sets: String
    @State private var reps: String
    @State private var kg: String
    @State private var weightless: Bool
    @State private var which = -1
    @State private var errorMessage = ""
    @State private var confirmDelete = false

    init(route: LiftRoute) {
        self.route = route
        let r = route.session["rows"][route.index]
        _group = State(initialValue: r["group"].int ?? 0)
        _selectedMove = State(initialValue: r["move"] == .null ? .null : r)
        _sets = State(initialValue: String(r["sets"].int ?? 1))
        _reps = State(initialValue: r["reps"] == .null ? "" : r["reps"].text)
        _kg = State(initialValue: r["kg"] == .null ? "" : r["kg"].text)
        _weightless = State(initialValue: r["bw"].flag)
    }

    var body: some View {
        let original = route.session["rows"][route.index]
        let n = original["sets"].int ?? 1
        let choices = route.session["choices"].list
        NavigationStack {
            Form {
                Section {
                    NavigationLink {
                        List {
                            Picker("部位", selection: $group) {
                                ForEach(choices.indices, id: \.self) { i in
                                    Text(choices[i]["name"].text).tag(i)
                                }
                            }.pickerStyle(.segmented).listRowInsets(EdgeInsets())
                            ForEach(
                                choices.indices.contains(group) ? choices[group]["values"].list : [],
                                id: \.titleID
                            ) { option in
                                Choice(option: option, value: $selectedMove)
                            }
                        }.navigationTitle("按部位选动作").navigationBarTitleDisplayMode(.inline)
                    } label: {
                        Datum(label: "动作", value: selectedMove == .null ? "请选择" : selectedMove["title"].text)
                    }
                    if n > 1 {
                        Picker("修改范围", selection: $which) {
                            Text("全部 \(n) 组").tag(-1)
                            ForEach(0..<n, id: \.self) { i in Text("只改第 \(i + 1) 组").tag(i) }
                        }
                    }
                    if which < 0 {
                        LabeledContent("组数") {
                            TextField("组", text: $sets).keyboardType(.numberPad).multilineTextAlignment(
                                .trailing)
                        }
                    }
                    LabeledContent("每组次数") {
                        TextField("选填", text: $reps).keyboardType(.numberPad).multilineTextAlignment(.trailing)
                    }
                    Toggle("自重", isOn: $weightless)
                    if !weightless {
                        LabeledContent("重量 · kg") {
                            TextField("选填", text: $kg).keyboardType(.decimalPad).multilineTextAlignment(
                                .trailing)
                        }
                    }
                } footer: {
                    Text("只改一组时会拆分前后记录，整场总组数不变。空白表示未知。")
                }
                if !errorMessage.isEmpty { Text(errorMessage).foregroundStyle(.red) }
                if original["edited"].flag && original["indexes"].list.isEmpty {
                    Button("删除这条补记", role: .destructive) { confirmDelete = true }
                }
            }
            .navigationTitle(original == .null ? "补记动作" : "修正动作")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("取消") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("保存") { commit(remove: false) }.disabled(!model.canEdit)
                }
            }
            .alert("删除这条补记？", isPresented: $confirmDelete) {
                Button("删除", role: .destructive) { commit(remove: true) }
                Button("取消", role: .cancel) {}
            }
        }.presentationDetents([.large])
    }

    private func commit(remove: Bool) {
        do {
            var mutation: J = [
                "id": route.session["id"], "index": J(route.index), "expected": route.session["expected"],
                "base": route.session["base"], "action": remove ? "drop" : "lift",
            ]
            if !remove {
                guard selectedMove != .null else { throw WristError("请先选择动作。") }
                let count = try Input.positiveInt(which < 0 ? sets : "1", max: 100)
                let repeats = try Input.positiveInt(reps, max: 1000, optional: true)
                let weight: J = weightless ? .null : try Input.weight(kg)
                mutation["row"] = [
                    "move": selectedMove["move"], "specific": selectedMove["specific"], "sets": count,
                    "reps": repeats, "kg": weight, "bw": .bool(weightless),
                ]
                mutation["which"] = J(which)
            }
            try model.change(mutation)
            dismiss()
        } catch { errorMessage = error.localizedDescription }
    }
}

private struct Choice: View {
    @Environment(\.dismiss) private var dismiss
    let option: J
    @Binding var value: J
    var body: some View {
        Button {
            value = option
            dismiss()
        } label: {
            HStack {
                Text(option["title"].text)
                Spacer()
                Text(option["source"].text).font(.caption).foregroundStyle(.secondary)
                if value["title"] == option["title"] {
                    Image(systemName: "checkmark").foregroundStyle(.blue)
                }
            }.frame(minHeight: 35)
        }.buttonStyle(.plain)
    }
}
