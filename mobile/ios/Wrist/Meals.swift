import AVFoundation
import PhotosUI
import SwiftUI

struct MealRoute: Identifiable {
    var id = ""
}
struct Nutrients: View {
    let data: J
    @Environment(\.dynamicTypeSize) private var type
    private let colors: [Color] = [.blue, .orange, .pink, .teal]
    var body: some View {
        let layout = Array(repeating: GridItem(.flexible()), count: type.isAccessibilitySize ? 2 : 4)
        LazyVGrid(columns: layout, alignment: .leading, spacing: 12) {
            ForEach(data["macros"].list.indices, id: \.self) { index in
                let item = data["macros"][index]
                VStack(alignment: .leading, spacing: 6) {
                    Text(item["title"].text).font(.caption).foregroundStyle(.secondary)
                    HStack(alignment: .firstTextBaseline, spacing: 2) {
                        Text(item["value"].text).font(.headline).foregroundStyle(colors[index % 4])
                        Text(item["unit"].string).font(.caption2)
                    }.lineLimit(1).minimumScaleFactor(0.65)
                }.accessibilityElement(children: .combine)
            }
        }
        if data["incomplete"].flag {
            FinePrint("分量或成分缺失时，对应营养素和合计留空。")
        }
    }
}

struct FoodCard: View {
    var food: J
    @State private var route: MealRoute?
    var body: some View {
        Panel {
            Datum(label: food["date"].text, value: food["calories"].text, detail: "千卡 · 估算")
            Nutrients(data: food)
            ForEach(food["meals"].list, id: \.mealID) { m in
                Divider()
                Button {
                    route = MealRoute(id: m["id"].string)
                } label: {
                    HStack {
                        VStack(alignment: .leading, spacing: 6) {
                            Text(m["title"].text).font(.headline)
                            FinePrint(m["slotTitle"].text + " · " + m["weight"].text)
                        }
                        Spacer()
                        Text(m["calories"].text + " 千卡").font(.subheadline).layoutPriority(1)
                        Arrow()
                    }.contentShape(Rectangle())
                }.buttonStyle(.plain)
            }
        }.sheet(item: $route) { route in MealEditor(route: route) }
    }
}

struct FoodHistory: View {
    @EnvironmentObject var model: WristStore
    @State private var route: MealRoute?
    var body: some View {
        ListPage(title: "饮食记录") {
            ActionButton(label: "拍照记餐", icon: "camera") { route = MealRoute() }
                .disabled(!model.canEdit)
            let today = model.view["food"]
            if !today["meals"].list.isEmpty { FoodCard(food: today) } else { FinePrint("今天还没有确认的餐食。") }
            ForEach(model.view["foodDates"].list.map(\.string), id: \.self) { date in
                PastFood(date: date)
            }
        }.sheet(item: $route) { route in MealEditor(route: route) }
    }
}
private struct PastFood: View {
    @EnvironmentObject var model: WristStore
    let date: String
    var body: some View { FoodCard(food: model.day(date)["food"]) }
}

struct MealEditor: View {
    @EnvironmentObject var model: WristStore
    @Environment(\.dismiss) private var dismiss
    let route: MealRoute
    @State private var photo: Data?
    @State private var confirmedVendor: PhotoProvider?
    @State private var photoLink: ServiceLink?
    @State private var selected: PhotosPickerItem?
    @State private var showCamera = false
    @State private var delete = false
    @State private var weightShown = false
    @State private var isSending = false
    @State private var loaded = false
    @State private var message = ""
    @State private var number = ""
    @State private var grams = ""
    @State private var draft: J = .null
    @State private var original: J = .null
    @State private var display: J = .null
    @State private var operation = ""
    @State private var submitted = false
    @State private var slot = 1
    private let slots = ["早餐", "午餐", "晚餐", "加餐"]
    private var editing: Bool { !route.id.isEmpty }
    private var hasResult: Bool { display != .null }

    var body: some View {
        NavigationStack {
            ListPage(title: editing ? "餐食详情" : "拍照记餐") {
                if !message.isEmpty {
                    Text(message).font(.subheadline).foregroundStyle(.red).accessibilityLabel("提示，" + message)
                }
                if hasResult {
                    review
                } else if !editing {
                    if model.demo {
                        example
                    } else if !model.canIdentify {
                        setup
                    } else if let photo {
                        consent(photo)
                    } else {
                        choose
                    }
                }
            }
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("取消") { dismiss() }.disabled(isSending) }
            }
            .safeAreaInset(edge: .bottom) {
                if hasResult {
                    ActionButton(label: editing ? "保存修改" : "记入" + slots[slot], icon: "checkmark") { save() }
                        .disabled(!model.canEdit)
                        .padding().background(.regularMaterial)
                }
            }
            .onAppear {
                if !loaded && editing {
                    loaded = true
                    guard let m = model.book.notes["meals"].list.first(where: { $0["id"].string == route.id })
                    else {
                        message = "该餐食已被删除，请返回。"
                        return
                    }
                    original = m
                    populate(m)
                }
            }
            .onChange(of: selected) { _, item in
                guard let item else { return }
                Task {
                    do {
                        guard let bytes = try await item.loadTransferable(type: Data.self) else {
                            throw WristError("请重新选图。")
                        }
                        accept(try Photo.prepare(bytes))
                    } catch { message = "无法读取照片，请换用 15 MiB 以内的餐图。" }
                    selected = nil
                }
            }
            .fullScreenCover(isPresented: $showCamera) {
                Camera { image in
                    showCamera = false
                    guard let image else { return }
                    do { accept(try Photo.prepare(image)) } catch { message = error.localizedDescription }
                }.ignoresSafeArea()
            }
            .alert("从饮食记录中删除这一餐？", isPresented: $delete) {
                Button("确认删除", role: .destructive) {
                    do {
                        try model.change(["action": "deleteMeal", "id": .str(route.id), "expected": original])
                        dismiss()
                    } catch { message = error.localizedDescription }
                }
                Button("取消", role: .cancel) {}
            } message: {
                Text("已上传的识别请求无法撤回。")
            }
            .sheet(isPresented: $weightShown) { weightPanel }
        }.interactiveDismissDisabled(isSending)
    }

    private var sampleImage: some View {
        Group {
            if let path = Bundle.main.path(forResource: "meal", ofType: "webp"),
                let image = UIImage(contentsOfFile: path)
            {
                Image(uiImage: image).resizable().aspectRatio(contentMode: .fill)
            } else {
                Image(systemName: "fork.knife.circle").font(.largeTitle)
            }
        }.frame(maxWidth: .infinity).frame(height: 244).clipShape(RoundedRectangle(cornerRadius: 24))
            .accessibilityLabel("示例照片，鸡腿肉、米饭和西蓝花")
    }
    private var example: some View {
        VStack(spacing: 18) {
            sampleImage
            Text("试记一份午餐").font(.title2.bold())
            FinePrint("当前为示例。使用内置餐图和估算结果，不开相机，不上传。")
            Button {
                do { create(try model.rules.call("sampleMeal")["items"], at: Date(), sample: true) } catch {
                    message = error.localizedDescription
                }
            } label: {
                Circle().fill(Color.blue).frame(width: 68, height: 68)
                    .overlay(Circle().strokeBorder(.white, lineWidth: 3).padding(5))
                    .overlay(Image(systemName: "camera.fill").font(.title2).foregroundStyle(.white))
            }.accessibilityLabel("使用示例餐图")
            NavigationLink("接入自己的识餐服务") { Preferences() }
        }
    }
    private var setup: some View {
        Panel {
            Label("先连接识餐服务", systemImage: "camera").font(.headline)
            FinePrint("真实识别需要已开启识餐的个人服务器。只配对就可以记餐，健康摘要同步另行选择。")
            NavigationLink("配对与用量") { Preferences() }
        }
    }
    private var choose: some View {
        Panel {
            Label("拍下自己要吃的一份", systemImage: "fork.knife").font(.title3.bold())
            FinePrint("尽量露出餐具边缘，避开人脸、证件、二维码。图片将在确认后交给\(model.photoProvider?.label ?? "指定服务商")。")
            if UIImagePickerController.isSourceTypeAvailable(.camera) {
                ActionButton(label: "现在拍照", icon: "camera") {
                    Task {
                        if await AVCaptureDevice.requestAccess(for: .video) {
                            showCamera = true
                        } else {
                            message = "相机不可用，可从相册选择，或在系统设置中允许相机。"
                        }
                    }
                }
            }
            PhotosPicker(selection: $selected, matching: .images) {
                Label("从相册选择", systemImage: "photo").frame(maxWidth: .infinity, minHeight: 42)
            }
            FinePrint("选择照片不会自动上传。")
        }
    }
    @ViewBuilder private func consent(_ bytes: Data) -> some View {
        if let image = UIImage(data: bytes) {
            Image(uiImage: image).resizable().scaledToFit().frame(maxHeight: 305)
                .clipShape(RoundedRectangle(cornerRadius: 22))
        }
        if let vendor = confirmedVendor, let recipient = photoLink {
        Panel {
            Text("仅识别这张照片").font(.headline)
            FinePrint(
                "由 \(recipient.origin.host ?? "你的服务器") 转交\(vendor.label)，估算食物、分量与营养。手表记录不会一起发送。服务商可能按政策保留数据，提交或重拍可能收费。"
            )
            Link(vendor.label + "隐私说明", destination: vendor.policy)
            .font(.footnote)
            if !submitted || isSending {
                ActionButton(label: "同意发送给" + vendor.label, icon: "arrow.up", busy: isSending) {
                    guard !submitted else { return }
                    let when = Date()
                    isSending = true
                    submitted = true
                    Task {
                        defer { isSending = false }
                        do {
                            let items = try await model.recognize(bytes, op: operation, provider: vendor, recipient: recipient)
                            create(items, at: when, sample: false)
                            photo = nil
                        } catch { message = error.localizedDescription }
                    }
                }.disabled(model.busy)
            }
            Button("重新选图") { resetPhoto() }.disabled(isSending)
        }
        } else { Button("核对接收方并重新选图") { resetPhoto() } }
    }

    @ViewBuilder private var review: some View {
        Panel {
            FinePrint(draft["date"].text + (draft["sample"].flag ? "  ·  示例餐食" : "  ·  估算"))
            Text(display["title"].text).font(.title.bold())
            Picker("餐次", selection: $slot) {
                ForEach(slots.indices, id: \.self) { i in Text(slots[i]).tag(i) }
            }.pickerStyle(.segmented)
            HStack(alignment: .firstTextBaseline) {
                Text(display["calories"].text).font(.largeTitle.bold()).monospacedDigit()
                Text("千卡").font(.subheadline)
            }
            Nutrients(data: display)
            Divider()
            Button {
                number = grams
                weightShown = true
            } label: {
                HStack {
                    Label("整餐净重", systemImage: "scalemass")
                    Spacer()
                    Text(display["weight"].text)
                    Arrow()
                }.font(.subheadline).frame(minHeight: 42)
            }
        }
        Panel {
            Text("识别内容").font(.headline)
            ForEach(display["detail"].list.indices, id: \.self) { i in
                Datum(label: display["detail"][i]["name"].text, value: display["detail"][i]["grams"].text)
            }
            FinePrint("油、调味汁和食材比例会影响估算。不能用于过敏原筛查或医疗饮食。")
            if editing {
                Button("删除这餐", role: .destructive) { delete = true }.disabled(!model.canEdit)
            } else if !model.demo {
                Button("认错了，重新拍摄") { resetPhoto() }
            }
        }
    }
    private var weightPanel: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("可食部分，克", text: $number).keyboardType(.decimalPad)
                    Button("使用照片估重") {
                        number = ""
                        revise()
                    }
                } footer: {
                    Text("扣掉盘子和剩余部分。按原有分量比例重算，无需再上传。")
                }
                if !message.isEmpty { Text(message).foregroundStyle(.red) }
            }
            .navigationTitle("整餐净重 · 选填")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("取消") {
                        message = ""
                        weightShown = false
                    }
                }
                ToolbarItem(placement: .confirmationAction) { Button("完成") { revise() } }
            }
        }.presentationDetents([.medium, .large])
    }
    private func accept(_ bytes: Data) {
        message = ""
        submitted = false
        operation = UUID().uuidString
        confirmedVendor = model.photoProvider
        photoLink = model.link
        photo = bytes
    }
    private func resetPhoto() {
        photo = nil
        confirmedVendor = nil
        photoLink = nil
        draft = .null
        display = .null
        message = ""
        submitted = false
    }
    private func create(_ items: J, at time: Date, sample: Bool) {
        let date = sample ? model.mealDay : CN.day(time)
        let hour = CN.calendar.component(.hour, from: time)
        let guess: J = (try? model.rules.call("slot", ["hour": J(hour)])["slot"]) ?? 1
        populate([
            "id": .str(UUID().uuidString), "date": .str(date), "slot": sample ? 1 : guess,
            "items": items, "sample": .bool(sample), "net": .null,
        ])
    }
    private func populate(_ row: J) {
        do {
            display = try model.rules.call("mealView", ["meal": row])
            draft = row
            slot = row["slot"].int ?? 1
            grams = row["net"] == .null ? "" : row["net"].text
            message = ""
        } catch { message = error.localizedDescription }
    }
    private func revise() {
        do {
            let text = number.replacingOccurrences(of: ",", with: ".")
            let net = try model.rules.call("net", ["text": .str(text)])["grams"]
            let next = draft.adding(["net": net])
            display = try model.rules.call("mealView", ["meal": next])
            grams = text
            draft = next
            message = ""
            weightShown = false
        } catch { message = error.localizedDescription }
    }
    private func save() {
        do {
            try model.change(draft.adding(["action": "meal", "slot": J(slot), "expected": original]))
            dismiss()
        } catch { message = error.localizedDescription }
    }
}
