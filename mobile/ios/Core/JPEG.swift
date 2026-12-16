import Foundation

/// Strip optional APP1...APP15 and comment segments from an already redrawn JPEG.
/// The API independently decodes and rebuilds the pixels.
enum JPEG {
    static func clean(_ bytes: Data) throws -> Data {
        let src = [UInt8](bytes)
        let bad = WristError("餐图编码失败，请重新选择。")
        guard src.count >= 8, src[0] == 255, src[1] == 216, src.suffix(2).elementsEqual([255, 217]) else {
            throw bad
        }
        var output = Data([255, 216])
        var i = 2
        while i < src.count - 3 {
            let start = i
            guard src[i] == 255 else { throw bad }
            while i < src.count && src[i] == 255 { i += 1 }
            guard i + 2 < src.count else { throw bad }
            let code = src[i]
            i += 1
            if code == 218 {
                output.append(contentsOf: src[start...])
                return output
            }
            let length = Int(src[i]) * 256 + Int(src[i + 1])
            guard length >= 2, i + length <= src.count else { throw bad }
            i += length
            if code != 254 && !(225...239).contains(code) {
                output.append(contentsOf: src[start..<i])
            }
        }
        throw bad
    }
}
