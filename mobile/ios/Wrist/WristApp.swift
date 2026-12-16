import SwiftUI
import UIKit

@MainActor
final class WristDelegate: NSObject, UIApplicationDelegate {
    let store = WristStore()
    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        store.open()
        return true
    }
    func applicationProtectedDataDidBecomeAvailable(_ application: UIApplication) {
        store.open()
    }
}

@main
struct WristApp: App {
    @UIApplicationDelegateAdaptor(WristDelegate.self) private var delegate
    var body: some Scene {
        WindowGroup { ApplicationRoot(model: delegate.store) }
    }
}

private struct ApplicationRoot: View {
    @ObservedObject var model: WristStore
    @Environment(\.scenePhase) private var phase
    var body: some View {
        ZStack {
            if model.loaded {
                TabView {
                    NavigationStack { Today() }
                        .tabItem { Label("今天", systemImage: "heart.text.square.fill") }
                    NavigationStack { Training() }
                        .tabItem { Label("训练", systemImage: "dumbbell.fill") }
                    NavigationStack { Trends() }
                        .tabItem { Label("趋势", systemImage: "chart.bar.fill") }
                }
                .tint(.blue)
                .environmentObject(model)
            } else {
                ContentUnavailableView {
                    Label("腕记", systemImage: "applewatch")
                } description: {
                    Text(model.notice.isEmpty ? "正在打开本机记录…" : model.notice)
                } actions: {
                    Button("重新打开") { model.open() }
                }
            }
            if phase != .active {
                Color(uiColor: .systemGroupedBackground).ignoresSafeArea()
                    .overlay(Image(systemName: "applewatch").font(.largeTitle).foregroundStyle(.secondary))
                    .allowsHitTesting(false)
            }
        }
        .task {
            model.open()
            if phase == .active { await model.foreground() }
        }
        .onChange(of: phase) { _, newValue in
            if newValue == .active { Task { await model.foreground() } }
        }
        .onReceive(
            NotificationCenter.default.publisher(
                for: UIApplication.protectedDataDidBecomeAvailableNotification)
        ) { _ in
            Task { await model.foreground() }
        }
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.significantTimeChangeNotification))
        { _ in
            model.redraw()
        }
    }
}

struct Panel<Content: View>: View {
    @ViewBuilder let content: () -> Content
    var body: some View {
        VStack(alignment: .leading, spacing: 14) { content() }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(18)
            .background(
                Color(uiColor: .secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 23))
    }
}

struct ActionButton: View {
    var label: String
    var icon: String
    var busy = false
    var action: () -> Void
    var body: some View {
        Button(action: action) {
            Group {
                if busy { ProgressView().tint(.white) } else { Label(label, systemImage: icon) }
            }
            .font(.headline)
            .frame(maxWidth: .infinity, minHeight: 38)
        }
        .buttonStyle(.borderedProminent)
        .buttonBorderShape(.capsule)
        .disabled(busy)
    }
}

struct Arrow: View {
    var body: some View {
        Image(systemName: "chevron.right").font(.caption.bold()).foregroundStyle(.tertiary)
            .accessibilityHidden(true)
    }
}

struct TitleLabel: View {
    let title: String
    var detail = ""
    var body: some View {
        HStack {
            Text(title).font(.title3.bold()).foregroundStyle(.primary)
            Spacer()
            if !detail.isEmpty {
                Text(detail).font(.subheadline).foregroundStyle(.blue)
                Arrow()
            }
        }.contentShape(Rectangle())
    }
}

struct Datum: View {
    var label: String
    var value: String
    var detail: String = ""
    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(label).foregroundStyle(.secondary)
            Spacer()
            Text(value).fontWeight(.semibold).monospacedDigit().multilineTextAlignment(.trailing)
            if !detail.isEmpty { Text(detail).font(.caption).foregroundStyle(.secondary) }
        }
        .font(.subheadline)
        .accessibilityElement(children: .combine)
    }
}

struct Metric: View {
    var name: String
    var icon: String
    var accent: Color
    var value: String
    var unit: String = ""
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 4) {
                Image(systemName: icon).foregroundStyle(accent)
                Text(name).foregroundStyle(.secondary)
            }.font(.caption)
            HStack(alignment: .firstTextBaseline, spacing: 2) {
                Text(value).font(.title2.bold()).monospacedDigit()
                if value != "—" { Text(unit).font(.caption2) }
            }.lineLimit(1).minimumScaleFactor(0.65)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

struct HeroNumber: View {
    let value: String
    var body: some View {
        let parts = value.components(separatedBy: " ")
        HStack(alignment: .lastTextBaseline, spacing: 3) {
            ForEach(parts.indices, id: \.self) { i in
                let isNumber = parts[i].first?.isNumber ?? true
                Text(parts[i])
                    .font(isNumber ? .system(size: 44, weight: .bold, design: .rounded) : .headline)
                    .padding(.trailing, isNumber ? 0 : 3)
            }
        }
        .lineLimit(1).minimumScaleFactor(0.62)
        .accessibilityElement(children: .ignore).accessibilityLabel(value)
    }
}

struct Notice: View {
    @EnvironmentObject var model: WristStore
    var body: some View {
        if !model.notice.isEmpty || !model.conflicts.isEmpty {
            HStack(alignment: .top) {
                Image(systemName: "info.circle.fill").foregroundStyle(.blue)
                Text(model.notice.isEmpty ? "请在设置中选择要保留的版本。" : model.notice)
                    .font(.subheadline)
                Spacer()
                if model.conflicts.isEmpty {
                    Button {
                        model.dismissNotice()
                    } label: {
                        Image(systemName: "xmark.circle.fill").foregroundStyle(.secondary)
                    }
                    .accessibilityLabel("关闭提示")
                }
            }.padding(14).background(Color.blue.opacity(0.09), in: RoundedRectangle(cornerRadius: 16))
        }
    }
}

struct Dashboard<Content: View>: View {
    @EnvironmentObject var model: WristStore
    let title: String
    let caption: String
    @ViewBuilder var content: () -> Content
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                HStack {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(caption).font(.subheadline.weight(.medium)).foregroundStyle(.secondary)
                        Text(title).font(.largeTitle.bold()).accessibilityAddTraits(.isHeader)
                    }
                    Spacer()
                    NavigationLink {
                        Preferences()
                    } label: {
                        HStack {
                            if model.busy {
                                ProgressView()
                            } else {
                                Text(model.source).font(.caption).foregroundStyle(.secondary)
                                if model.unsent { Image(systemName: "icloud.slash").font(.caption) }
                            }
                            Image(systemName: "applewatch")
                                .font(.title2).frame(width: 46, height: 46)
                                .background(Color(uiColor: .secondarySystemGroupedBackground), in: Circle())
                        }
                    }.accessibilityLabel("设置与数据来源，" + model.source)
                }
                Notice()
                content()
            }.padding(.horizontal, 18).padding(.vertical, 12)
        }
        .background(Color(uiColor: .systemGroupedBackground))
        .refreshable { await model.refresh() }
        .navigationTitle(title)
        .toolbar(.hidden, for: .navigationBar)
    }
}

struct ListPage<Content: View>: View {
    let title: String
    @ViewBuilder let content: () -> Content
    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 16) { content() }
                .padding(.horizontal, 18).padding(.vertical, 14)
        }
        .background(Color(uiColor: .systemGroupedBackground))
        .navigationTitle(title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
    }
}

struct Fields: View {
    var source: J
    var body: some View {
        DisclosureGroup("查看来源字段") {
            Text(source.pretty).font(.system(.caption, design: .monospaced)).textSelection(.enabled)
                .frame(maxWidth: .infinity, alignment: .leading).padding(.top, 8)
        }.font(.subheadline)
    }
}
struct FinePrint: View {
    let text: String
    init(_ text: String) { self.text = text }
    var body: some View {
        Text(text).font(.footnote).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}
