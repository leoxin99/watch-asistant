import JavaScriptCore
import SceneKit
import SwiftUI

/// Adaptation of BodyParts3D (CC BY 4.0). See NOTICE.md and the in-app attribution.
private struct AtlasView: UIViewRepresentable {
    let active: Set<String>
    let selected: String
    let radians: Double

    @MainActor private static let meshes: [(String, SCNGeometry)] = {
        guard let url = Bundle.main.url(forResource: "atlas", withExtension: "js"),
            let src = try? String(contentsOf: url, encoding: .utf8), let ctx = JSContext()
        else { return [] }
        ctx.evaluateScript(src)
        guard
            let shapes = ctx.objectForKeyedSubscript("WristShapes")?.invokeMethod("native", withArguments: [])?
                .toArray()
                as? [[String: Any]]
        else { return [] }
        func vectors(_ xs: [NSNumber]) -> [SCNVector3] {
            stride(from: 0, to: xs.count, by: 3).map { j in
                SCNVector3(xs[j].floatValue, xs[j + 1].floatValue, xs[j + 2].floatValue)
            }
        }
        return shapes.compactMap { entry -> (String, SCNGeometry)? in
            guard let p = entry["p"] as? [NSNumber], let n = entry["normals"] as? [NSNumber],
                let triangles = entry["indices"] as? [NSNumber], let tag = entry["tag"] as? String,
                p.count == n.count, p.count % 3 == 0
            else { return nil }
            let sources = [SCNGeometrySource(vertices: vectors(p)), SCNGeometrySource(normals: vectors(n))]
            let elements = SCNGeometryElement(
                indices: triangles.map { $0.uint16Value }, primitiveType: .triangles)
            return (tag, SCNGeometry(sources: sources, elements: [elements]))
        }
    }()

    final class Coordinator {
        var active: Set<String>?
        var selected = ""
    }
    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> SCNView {
        let view = SCNView()
        view.isOpaque = false
        view.backgroundColor = .clear
        view.antialiasingMode = .multisampling4X
        view.isPlaying = false
        view.rendersContinuously = false
        let scene = SCNScene()
        let figure = SCNNode()
        figure.name = "figure"
        scene.rootNode.addChildNode(figure)
        for (tag, template) in Self.meshes {
            guard let geometry = template.copy() as? SCNGeometry else { continue }
            let material = SCNMaterial()
            material.isDoubleSided = true
            material.lightingModel = .blinn
            material.specular.contents = UIColor(white: 0.16, alpha: 1)
            material.shininess = 0.42
            geometry.materials = [material]
            let part = SCNNode(geometry: geometry)
            part.name = tag
            figure.addChildNode(part)
        }
        let lens = SCNCamera()
        lens.usesOrthographicProjection = true
        lens.orthographicScale = 905
        lens.zFar = 10000
        let camera = SCNNode()
        camera.camera = lens
        camera.position = SCNVector3(0, 780, 4000)
        scene.rootNode.addChildNode(camera)
        for i in 0..<2 {
            let node = SCNNode()
            let light = SCNLight()
            light.type = i == 0 ? .ambient : .directional
            light.intensity = i == 0 ? 450 : 680
            node.light = light
            node.eulerAngles = SCNVector3(-0.46, -0.56, 0)
            scene.rootNode.addChildNode(node)
        }
        view.scene = scene
        view.pointOfView = camera
        return view
    }

    func updateUIView(_ view: SCNView, context: Context) {
        guard let figure = view.scene?.rootNode.childNode(withName: "figure", recursively: false) else {
            return
        }
        figure.eulerAngles = SCNVector3(0, Float(radians), 0)
        if context.coordinator.active == active && context.coordinator.selected == selected { return }
        context.coordinator.active = active
        context.coordinator.selected = selected
        for node in figure.childNodes {
            let tag = node.name ?? ""
            let color: UIColor
            if tag == selected {
                color = UIColor(red: 1, green: 0.46, blue: 0.11, alpha: 1)
            } else if active.contains(tag) && selected.isEmpty {
                color = UIColor(red: 0.08, green: 0.53, blue: 1, alpha: 1)
            } else if active.contains(tag) {
                color = .systemTeal
            } else if tag == "base" {
                color = UIColor(red: 0.4, green: 0.51, blue: 0.6, alpha: 1)
            } else {
                color = UIColor(red: 0.78, green: 0.84, blue: 0.9, alpha: 1)
            }
            node.geometry?.firstMaterial?.diffuse.contents = color
        }
    }
}

struct MuscleFigure: View {
    var rows: [J]
    var selected = ""
    @State private var angle = -0.12
    @GestureState private var spin = 0.0
    var body: some View {
        AtlasView(active: Set(rows.map { $0["tag"].string }), selected: selected, radians: angle + spin)
            .aspectRatio(0.48, contentMode: .fit)
            .contentShape(Rectangle())
            .gesture(
                DragGesture(minimumDistance: 6)
                    .updating($spin) { p, x, _ in x = Double(p.translation.width) * 0.024 }
                    .onEnded { p in angle += Double(p.translation.width) * 0.024 }
            )
            .onTapGesture { angle += Double.pi }
            .onChange(of: selected) { _, tag in
                angle =
                    ["rear", "tri", "trap", "blade", "spine", "hip", "ham", "calf", "lat"].contains(tag)
                    ? .pi : -0.12
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("肌群示意，点按翻转正背面")
            .accessibilityValue(rows.map { $0["name"].string }.joined(separator: "、"))
            .accessibilityAddTraits(.isButton)
            .accessibilityAction { angle += .pi }
    }
}

struct MusclePage: View {
    @EnvironmentObject var model: WristStore
    @State private var selected = ""
    var body: some View {
        let training = model.view["training"]
        let rows = training["muscles"].list
        ListPage(title: "近 7 日主练肌群") {
            Panel {
                MuscleFigure(rows: rows, selected: selected)
                    .frame(maxWidth: .infinity, minHeight: 300, maxHeight: 360)
                FinePrint("横向拖动旋转。点下方肌群，查看对应日期与动作。")
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 116))]) {
                    ForEach(rows, id: \.nameID) { muscle in
                        let tag = muscle["tag"].string
                        Button(muscle["name"].string) { selected = selected == tag ? "" : tag }
                            .font(.subheadline)
                            .buttonStyle(.bordered).tint(selected == tag ? .orange : .blue)
                    }
                }
                if let selectedRow = rows.first(where: { $0["tag"].string == selected }) {
                    Divider()
                    ForEach(selectedRow["rows"].list.indices, id: \.self) { i in
                        let row = selectedRow["rows"][i]
                        NavigationLink {
                            DayPage(date: row["date"].string)
                        } label: {
                            Datum(
                                label: row["date"].text + "  " + row["label"].text,
                                value: row["sets"].text + " 组")
                        }.buttonStyle(.plain)
                    }
                }
            }
            Panel {
                ForEach(training["groups"].list, id: \.nameID) { row in
                    Datum(label: row["name"].text, value: row["count"].text + " 组")
                }
                FinePrint("按动作主类别统计工作组。同一组可涉及多个肌群，示意图不能衡量力量、损伤或恢复情况。")
                FinePrint("改编自 BodyParts3D，© The Database Center for Life Science。部分网格经过精简、镜像和着色，含示意结构。")
                HStack {
                    Link(
                        "来源",
                        destination: URL(
                            string: "https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html")!)
                    Spacer()
                    Link(
                        "CC BY 4.0", destination: URL(string: "https://creativecommons.org/licenses/by/4.0/")!)
                }.font(.footnote)
            }
        }
    }
}
