import SwiftUI
import UniformTypeIdentifiers

private enum Confirm: String, Identifiable {
    case pair, share, stop, replace, local, remote, unlink, wipe, erase
    var id: String { rawValue }
}

struct Preferences: View {
    @EnvironmentObject private var model: WristStore
    @State private var line = ""
    @State private var origin = ""
    @State private var confirm: Confirm?
    @State private var pickFile = false
    @State private var failure = ""

    var body: some View {
        Form {
            if model.busy { ProgressView("正在处理…") }
            if !failure.isEmpty { Text(failure).foregroundStyle(.red) }
            if !model.notice.isEmpty { Notice() }
            if !model.conflicts.isEmpty { review }
            health
            personalService
            Section("隐私与删除") {
                if model.link != nil {
                    Button("解除这台 iPhone 的配对") { confirm = .unlink }.disabled(model.busy)
                    Button("删除服务器档案及所有配对", role: .destructive) { confirm = .wipe }.disabled(model.busy)
                } else if !model.demo {
                    Button("清除本机数据并返回示例", role: .destructive) { confirm = .erase }.disabled(model.busy)
                }
                NavigationLink("数据如何使用") { Disclosure() }
                FinePrint("原始健康采样和增量查询位置仅留在本机。没有广告、第三方统计或位置轨迹。")
            }
        }
        .navigationTitle("数据与隐私")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .fileImporter(isPresented: $pickFile, allowedContentTypes: [.json]) { result in
            if case .success(let url) = result { model.importFile(url) }
        }
        .alert(item: $confirm, content: alert)
    }

    @ViewBuilder private var health: some View {
        Section("手表") {
            LabeledContent("当前来源", value: model.source)
            if model.demo {
                FinePrint("示例完全离线。连接自己的手表、配对或导入后，示例和模拟补记会移除。")
            }
            if model.demo || model.book.source != "garmin" {
                Button {
                    Task { await model.connectHealth() }
                } label: {
                    Label(
                        model.book.health == nil ? "连接 Apple 健康" : "检查 Apple 健康授权", systemImage: "heart.fill"
                    )
                    .foregroundStyle(.pink)
                }
                FinePrint("只读近 190 天的睡眠、步数、心率、运动及距离。Apple Watch 先同步给 iPhone，后台交付由系统决定。未返回可能是没有记录或未授权。")
            }
            if let time = model.book.lastRead {
                LabeledContent("上次读取", value: CN.local(time)).font(.footnote)
            }
            if model.book.health != nil {
                Button("现在刷新") { Task { await model.refresh() } }
                if model.backgroundLimited { FinePrint("部分后台更新不可用，打开应用或下拉可以刷新。") }
                Button("停止自动读取与共享") { confirm = .stop }
            } else {
                Button {
                    confirm = .replace
                } label: {
                    Label("导入个人手表归档", systemImage: "doc")
                }
                FinePrint("仅接受项目的单人 JSON 快照。每次使用一个主要来源，不会主动调用佳明或修改定时同步。")
            }
        }.disabled(!model.canEdit)
    }

    @ViewBuilder private var personalService: some View {
        if let link = model.link {
            Section("已配对 · " + (link.origin.host ?? "")) {
                LabeledContent("个人档案", value: "…" + String(link.owner.suffix(6)))
                LabeledContent("拍照识别", value: model.photoProvider?.label ?? "未启用或待刷新")
                if model.canIdentify {
                    LabeledContent(
                        "今日 / 本月可提交",
                        value: model.status["day_left"].text + " / " + model.status["month_left"].text)
                    FinePrint("此为个人服务器设置的图片提交上限，可能包含失败请求。实际费用以服务商账单为准。")
                }
                if model.book.share {
                    if let date = model.book.lastUpload {
                        LabeledContent("上次确认同步", value: CN.local(date)).font(.footnote)
                    }
                    if model.unsent { FinePrint("本机有待同步的修改。") }
                    Button("现在同步") { Task { await model.syncNow() } }
                    Button("暂停共享") { model.pauseAndKeepBoth() }
                } else {
                    Button("同步到个人服务器与微信") { confirm = .share }
                    Button("刷新识餐状态") { Task { await model.refresh() } }
                }
                FinePrint("微信小程序通过同一档案的另一枚配对码查看已同步的摘要，不直接读取 Apple 健康。暂停共享后，服务器已有记录仍会保留。")
            }.disabled(!model.canEdit)
        } else {
            Section("连接个人服务器 · 选用") {
                FinePrint("只看手表无需配对。需要拍照识餐或微信同步时，粘贴服务器生成的 iPhone 配对信息。")
                SecureField("HTTPS 地址和一次性配对码", text: $line)
                    .autocorrectionDisabled().textInputAutocapitalization(.never)
                Button("检查地址并配对") {
                    do {
                        let (url, _) = try ServiceLink.parse(line)
                        origin = url.absoluteString
                        failure = ""
                        confirm = .pair
                    } catch { failure = error.localizedDescription }
                }.disabled(line.isEmpty)
                FinePrint("不要在这里填 API 密钥或验证码。")
            }.disabled(!model.canEdit)
        }
    }

    private var review: some View {
        Section("需要核对的版本") {
            ForEach(model.conflicts.indices, id: \.self) { i in
                let item = model.conflicts[i]
                VStack(alignment: .leading, spacing: 5) {
                    Text(item["day"].text + " · " + item["kind"].text).font(.headline)
                    Text("本机　" + item["mine"].text).font(.footnote)
                    Text("服务器　" + item["theirs"].text).font(.footnote)
                }
            }
            Button("冲突项保留本机版本") { confirm = .local }
            Button("冲突项使用服务器版本") { confirm = .remote }
            Button("暂停同步，分别保留") { model.pauseAndKeepBoth() }
        }.disabled(model.busy)
    }

    private func alert(_ action: Confirm) -> Alert {
        let choice: (String, String, String, Bool)
        switch action {
        case .pair:
            choice = ("连接你自己的服务器？", origin + "\n只发送一次性配对码。确认域名属于你且服务可信，配对完成后共享保持关闭。", "配对", false)
        case .share:
            choice = (
                "允许跨端同步？",
                "把近 190 天的睡眠、日常、运动摘要、有效工作组，以及已确认的餐食和修改，发送给 \(model.link?.origin.host ?? "个人服务")。已配对微信端可查看并修改补记。服务管理员和持密钥者能解密。照片、路线和原始心率采样不随同步上传。",
                "同意同步", false
            )
        case .stop:
            choice = ("停止读取与共享？", "保留最近保存的本机和服务器快照。可在健康 App 里撤销访问权限。", "停止", true)
        case .replace:
            choice = ("选择自己的单人归档", "导入会替换当前快照并暂停共享，正式补记会保留。只导入同一个人的同一来源。", "选择文件", false)
        case .local:
            choice = ("采用本机版本？", "本机将覆盖上面列出的冲突项。其余条目自动合并。", "采用本机", true)
        case .remote:
            choice = ("采用服务器版本？", "服务器将覆盖上面列出的冲突项。其余条目自动合并。", "采用服务器", true)
        case .unlink:
            choice = ("解除配对？", "本机与服务器记录都保留。本机将停止同步，微信配对不变。", "解除", true)
        case .wipe:
            choice = (
                "删除整个服务器档案？", "从当前服务器删除手表摘要、餐食和修正，并撤销两端配对。此操作不能撤回。iPhone 本机数据、第三方识别记录及独立备份不受影响。", "删除档案", true
            )
        case .erase:
            choice = ("清除本机记录？", "这会清空本机快照、健康缓存和所有补记，未同步部分无法恢复。不会删除 Apple 健康或服务器记录。", "清除", true)
        }
        let apply: () -> Void = { perform(action) }
        let button: Alert.Button =
            choice.3 ? .destructive(Text(choice.2), action: apply) : .default(Text(choice.2), action: apply)
        return Alert(
            title: Text(choice.0), message: Text(choice.1), primaryButton: button,
            secondaryButton: .cancel(Text("取消")))
    }
    private func perform(_ action: Confirm) {
        failure = ""
        switch action {
        case .pair:
            let value = line
            line = ""
            Task {
                do { try await model.pair(value) } catch { failure = error.localizedDescription }
            }
        case .share: Task { await model.setSharing(true) }
        case .stop: model.stopHealth()
        case .replace: pickFile = true
        case .local: Task { await model.syncNow(prefer: "local") }
        case .remote: Task { await model.syncNow(prefer: "remote") }
        case .unlink, .wipe: Task { await model.unlink(deleteServer: action == .wipe) }
        case .erase: model.eraseLocal()
        }
    }
}

private struct Disclosure: View {
    var body: some View {
        ListPage(title: "数据如何使用") {
            Panel {
                Text("手表与手机").font(.headline)
                FinePrint(
                    "腕记只读 Apple 健康中你授权的类型，在设备上计算睡眠、训练和个人趋势。原始心率序列、位置、照片和健康查询锚点不会进入共享档案。iPhone 缓存启用文件保护并从备份排除，配对信息放入本机钥匙串。"
                )
                Text("可选同步").font(.headline)
                FinePrint("授权后，个人服务器持有可解密的手表摘要与饮食记录。请仅使用自己的可信服务。配对凭据有效期 90 天，可提前撤销。可随时暂停共享或删除该服务器档案。")
                Text("识餐").font(.headline)
                FinePrint("仅在逐张确认后，个人服务器才会将重绘的餐图转发给确认页所示服务商。不会向识餐服务商提交手表记录。服务商可能按政策保留数据，删除腕记里的记录不能撤回提交。")
                ForEach(PhotoProvider.allCases, id: \.rawValue) { provider in
                    Link(provider.label + "隐私说明", destination: provider.policy)
                }
                FinePrint("仅用于个人运动与生活记录，不提供医学诊断。")
            }
        }
    }
}
