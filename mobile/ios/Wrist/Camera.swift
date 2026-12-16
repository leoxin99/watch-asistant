import ImageIO
import SwiftUI
import UIKit

enum Photo {
    static let maximum = 15 * 1024 * 1024

    static func prepare(_ bytes: Data) throws -> Data {
        guard bytes.count <= maximum,
            let source = CGImageSourceCreateWithData(bytes as CFData, nil)
        else {
            throw WristError("请用相机拍一张，或选择 15 MiB 以内的餐图。")
        }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: 1440,
        ]
        guard let thumbnail = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else {
            throw WristError("无法读取照片，请换一张。")
        }
        return try prepare(UIImage(cgImage: thumbnail))
    }

    static func prepare(_ picture: UIImage) throws -> Data {
        let s = picture.size
        guard s.width > 0, s.height > 0 else { throw WristError("照片尺寸无效。") }
        let scale = min(1, 1440 / max(s.width, s.height))
        let size = CGSize(width: (s.width * scale).rounded(), height: (s.height * scale).rounded())
        guard min(size.width, size.height) >= 32 else { throw WristError("图片太小，请重新拍摄。") }
        let format = UIGraphicsImageRendererFormat()
        format.opaque = true
        format.scale = 1
        format.preferredRange = .standard
        let redraw = UIGraphicsImageRenderer(size: size, format: format).image { context in
            UIColor.white.setFill()
            context.fill(CGRect(origin: .zero, size: size))
            picture.draw(in: CGRect(origin: .zero, size: size))
        }
        for quality: CGFloat in [0.88, 0.75, 0.60] {
            if let bytes = redraw.jpegData(compressionQuality: quality), bytes.count <= 2 * 1024 * 1024 {
                return try JPEG.clean(bytes)
            }
        }
        throw WristError("压缩后仍超过 2 MiB，请重新拍摄。")
    }
}

struct Camera: UIViewControllerRepresentable {
    let onFinish: (UIImage?) -> Void
    func makeCoordinator() -> Coordinator { Coordinator(onFinish: onFinish) }
    func makeUIViewController(context: Context) -> UIImagePickerController {
        let controller = UIImagePickerController()
        controller.sourceType = .camera
        controller.cameraCaptureMode = .photo
        controller.delegate = context.coordinator
        return controller
    }
    func updateUIViewController(_ uiViewController: UIImagePickerController, context: Context) {}
    final class Coordinator: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        let onFinish: (UIImage?) -> Void
        init(onFinish: @escaping (UIImage?) -> Void) { self.onFinish = onFinish }
        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) { onFinish(nil) }
        func imagePickerController(
            _ picker: UIImagePickerController,
            didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]
        ) {
            onFinish(info[.originalImage] as? UIImage)
        }
    }
}
